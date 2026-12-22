import { Schema, model, models } from 'mongoose';

const counter = new Schema({ day: String, count: Number }, { _id: false });

const UserSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: String,
  plan: { type: String, enum: ['free', 'pro'], default: 'free' },
  coveragePreference: { type: String, enum: ['standard', 'modest'], default: 'standard' },
  includeHeadscarf: { type: Boolean, default: false },
  usage: {
    photo: counter,
    outfit: counter,
    refresh: counter,
    shoppingCheck: counter,
  },
  daily: {
    day: String,
    ids: { type: [String], default: undefined },
    history: { type: [[String]], default: undefined },
    explanation: String,
    lockUntil: Date,
  },
  provider: { type: String, enum: ['credentials', 'google'], default: 'credentials' },
  resetCodeHash: { type: String, select: false },
  resetCodeExpires: { type: Date, select: false },
  resetAttempts: { type: Number, select: false },
}, { timestamps: true });

export const User = models.User || model('User', UserSchema);
