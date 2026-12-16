import { User } from '@/models/User';

export function normalizeEmail(value: unknown) {
  if (typeof value !== 'string') return '';
  const email = value.toLowerCase().trim();
  return email.length <= 254 && /^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(email) ? email : '';
}

export async function findAccount(email: string) {
  const account = await User.findOne({ email });
  if (account) return account;

  // Older wardrobes use the original spelling of the account email as their owner key.
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const candidates = await User.find({ email: new RegExp('^\\s*' + escaped + '\\s*$', 'i') }).limit(2);
  if (candidates.length > 1) throw new Error('E-posta birden fazla hesapla eşleşti.');
  const legacy = candidates[0];
  return legacy && normalizeEmail(legacy.email) === email ? legacy : null;
}
