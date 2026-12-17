import { Schema, model, models } from 'mongoose';

const schema = new Schema({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
}, { versionKey: false });

export const GeminiUsage = models.GeminiUsage || model('GeminiUsage', schema);
