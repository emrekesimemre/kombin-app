import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { after, NextResponse } from 'next/server';
import { findAccount, normalizeEmail } from '@/lib/account';
import { connectDB } from '@/lib/mongodb';
import { User } from '@/models/User';

const lifetime = 15 * 60_000;
const resendDelay = 60_000;

async function issueCode(email: string, apiKey: string | undefined) {
  const user = await findAccount(email);
  if (!user) return;

  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
  const hash = await bcrypt.hash(code, 10);
  const now = Date.now();
  const result = await User.updateOne({
    _id: user._id,
    $or: [
      { resetCodeExpires: null },
      { resetCodeExpires: { $lte: new Date(now + lifetime - resendDelay) } },
    ],
  }, {
    $set: { resetCodeHash: hash, resetCodeExpires: new Date(now + lifetime), resetAttempts: 0 },
  });
  if (!result.modifiedCount) return;

  if (!apiKey) {
    if (process.env.NODE_ENV === 'development') console.info('Şifre sıfırlama kodu:', code);
    return;
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL?.trim() || 'Dijital Gardırobum <onboarding@resend.dev>',
        to: [user.email.trim()],
        subject: 'Dijital Gardırobum | Şifre sıfırlama kodun',
        text: `Şifre sıfırlama kodun: ${code}\nBu kod 15 dakika geçerlidir. Kodu kimseyle paylaşma. Bu isteği sen yapmadıysan e-postayı yok sayabilirsin.`,
      }),
    });
    if (!response.ok) throw new Error('Gönderim başarısız');
  } catch {
    await User.updateOne({ _id: user._id, resetCodeHash: hash }, {
      $unset: { resetCodeHash: 1, resetCodeExpires: 1, resetAttempts: 1 },
    });
    console.error('Şifre sıfırlama e-postası gönderilemedi.');
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  if (!email) {
    return NextResponse.json({ error: 'Geçerli bir e-posta adresi gir.' }, { status: 400 });
  }
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey && process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Şifre sıfırlama şu anda kullanılamıyor.' }, { status: 503 });
  }

  // Keep account lookup and mail delivery out of the public response timing.
  after(async () => {
    try {
      await connectDB();
      await issueCode(email, apiKey);
    } catch {
      console.error('Şifre sıfırlama isteği işlenemedi.');
    }
  });
  return NextResponse.json({
    success: true,
    message: 'Bu adresle bir hesap varsa şifre sıfırlama kodu gönderilecek.',
  });
}
