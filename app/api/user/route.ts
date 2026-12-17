import { destroyPhoto } from '@/lib/cloudinary';
import mongoose from 'mongoose';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { dayKey } from '@/lib/calendar';
import { Cloth } from '@/models/Cloth';
import { Favorite } from '@/models/Favorite';
import { User } from '@/models/User';
import { Wear } from '@/models/Wear';

export async function GET() {
  const userEmail = (await getServerSession(authOptions))?.user?.email;
  if (!userEmail) return Response.json({}, { status: 401 });
  const day = dayKey();
  const [favorites, month, worn] = await Promise.all([
    Favorite.countDocuments({ userEmail }),
    Wear.countDocuments({ userEmail, day: { $gte: day.slice(0, 7) + '-01', $lte: day } }),
    Wear.distinct('outfit', { userEmail, day }),
  ]);
  return Response.json({ day, favorites, month, worn });
}

export async function DELETE() {
  const userEmail = (await getServerSession(authOptions))?.user?.email;
  if (!userEmail) return Response.json({}, { status: 401 });
  const photoIds = await Cloth.distinct('publicId', { userEmail }) as string[];
  // Keep the identifiers for retry until all remote deletes are confirmed.
  for (let index = 0; index < photoIds.length; index += 6) {
    const batch = await Promise.allSettled(photoIds.slice(index, index + 6).map(destroyPhoto));
    if (batch.some(result => result.status === 'rejected')) {
      return Response.json({ error: 'Bazı görseller silinemedi. Hesabın açık kaldı. Silmeyi tamamlamak için tekrar dene.' },
        { status: 502 });
    }
  }
  try {
    await mongoose.connection.transaction(async session => {
      await User.deleteOne({ email: userEmail }, { session });
      const added = await Cloth.exists({ userEmail, publicId: { $exists: true, $nin: photoIds } }).session(session);
      if (added) throw new Error('Concurrent upload');
      await Favorite.deleteMany({ userEmail }, { session });
      await Cloth.deleteMany({ userEmail }, { session });
      await Wear.deleteMany({ userEmail }, { session });
    });
    return Response.json({ success: true });
  } catch {
    console.error('Account deletion transaction failed');
    return Response.json({ error: 'Görseller silindi ancak hesap silme tamamlanamadı. Lütfen tekrar dene.' }, { status: 500 });
  }
}
