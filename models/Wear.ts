import { Schema, model, models } from 'mongoose';

const WearSchema = new Schema({
  _id: String,
  userEmail: { type: String, required: true },
  day: { type: String, required: true },
  outfit: { type: String, required: true },
});
WearSchema.index({ userEmail: 1, day: 1 });

export const Wear = models.Wear || model('Wear', WearSchema);
