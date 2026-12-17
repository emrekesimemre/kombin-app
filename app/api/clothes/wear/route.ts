import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { dayKey, outfitKey } from '@/lib/calendar';
import { storedPhoto } from '@/lib/cloudinary';
import { Cloth } from '@/models/Cloth';
import { Wear } from '@/models/Wear';

export async function PATCH(request: Request) {
  const userEmail = (await getServerSession(authOptions))?.user?.email;
  if (!userEmail) return Response.json({}, { status: 401 });
  const ids = (await request.json().catch(() => null))?.clothIds;
  if (!Array.isArray(ids) || !ids.length ||
      !ids.every(id => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id))) {
    return Response.json({ error: 'Geçersiz kombin.' }, { status: 400 });
  }

  const now = new Date();
  const day = dayKey(now);
  const outfit = outfitKey(ids.map(id => id.toLowerCase()));
  const pieces = outfit.split(',');
  const filter = { userEmail, ...storedPhoto, _id: { $in: pieces } };
  const _id = createHash('sha256').update(JSON.stringify([userEmail, day, outfit])).digest('hex');

  const items = await mongoose.connection.transaction(async session => {
    if (await Cloth.countDocuments(filter).session(session) !== pieces.length) return null;
    const event = await Wear.updateOne({ _id }, { $setOnInsert: { userEmail, day, outfit } },
      { session, upsert: true });
    if (event.upsertedCount) {
      await Cloth.updateMany(filter, { $inc: { wearCount: 1 }, $max: { lastWornAt: now } }, { session });
    }
    return Cloth.find(filter).select('_id wearCount lastWornAt').session(session).lean();
  });
  if (!items) return Response.json({ error: 'Parçalar dolabında bulunamadı.' }, { status: 403 });
  return Response.json({ items, day });
}
