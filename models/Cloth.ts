import { topLengths, wearModes } from '../lib/wearMode';
import { Schema, model, models } from 'mongoose';

const ClothSchema = new Schema({
  userEmail: { type: String, required: true }, // <-- Kıyafeti kim eklediyse onun e-postası
  publicId: { type: String, required: true },
  category: String,
  topLength: { type: String, enum: topLengths },
  wearMode: { type: String, enum: wearModes },
  description: String,
  colors: [String],
  season: [String],
  moods: [String],
  tags: [String],
  wearCount: { type: Number, default: 0 },
  lastWornAt: Date,
}, { timestamps: true });

ClothSchema.index({ userEmail: 1, createdAt: -1 });

export const Cloth = models.Cloth || model('Cloth', ClothSchema);