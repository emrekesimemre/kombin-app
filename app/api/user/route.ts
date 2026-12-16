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
  await mongoose.connection.transaction(async session => {
    await Favorite.deleteMany({ userEmail }, { session });
    await Cloth.deleteMany({ userEmail }, { session });
    await Wear.deleteMany({ userEmail }, { session });
    await User.deleteOne({ email: userEmail }, { session });
  });
  return Response.json({ success: true });
}
