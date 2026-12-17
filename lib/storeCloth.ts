import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { Cloth } from '@/models/Cloth';
import { User } from '@/models/User';
import { destroyPhoto, presentPhoto, uploadPhoto } from './cloudinary';
import type { Analysis } from './photo';

export async function storeCloth(userEmail: string, image: string, analysis: Analysis, proof?: string) {
  // Retrying a successful shopping save must not create another stored image.
  const _id = proof ? createHash('sha256').update(proof).digest('hex').slice(0, 24) : undefined;
  if (_id) {
    const existing = await Cloth.findOne({ _id, userEmail });
    if (existing) return presentPhoto(existing.toObject());
  }
  const publicId = await uploadPhoto(image);
  try {
    const saved = await mongoose.connection.transaction(async session => {
      // Serialize a concurrent account deletion with this new wardrobe entry.
      const user = await User.updateOne({ email: userEmail }, { $currentDate: { updatedAt: true } },
        { session, timestamps: false });
      if (!user.matchedCount) throw new Error('Account no longer exists');
      const [item] = await Cloth.create([{ _id, ...analysis, publicId, userEmail }], { session });
      return item.toObject();
    });
    return presentPhoto(saved);
  } catch (error) {
    await destroyPhoto(publicId);
    throw error;
  }
}
