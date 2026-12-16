import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { findAccount, normalizeEmail } from '@/lib/account';
import { connectDB } from '@/lib/mongodb';
import { User } from '@/models/User';

function invalidCode() {
  return NextResponse.json({ error: 'Kod geçersiz veya süresi dolmuş. Gerekirse yeni kod iste.' }, { status: 400 });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  const { code, newPassword } = body ?? {};
  if (!email || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: 'Geçerli bir e-posta ve 6 haneli kod gir.' }, { status: 400 });
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    return NextResponse.json({ error: 'Yeni şifren en az 6 karakter olmalı.' }, { status: 400 });
  }

  try {
    await connectDB();
    const user = await findAccount(email);
    if (!user) return invalidCode();

    // Reserve one of five attempts before comparing, even for concurrent requests.
    const attempt = await User.findOneAndUpdate({
      _id: user._id,
      resetCodeExpires: { $gt: new Date() },
      resetAttempts: { $lt: 5 },
    }, { $inc: { resetAttempts: 1 } }, { returnDocument: 'after' }).select('+resetCodeHash');

    if (!attempt?.resetCodeHash || !(await bcrypt.compare(code, attempt.resetCodeHash))) {
      return invalidCode();
    }

    const password = await bcrypt.hash(newPassword, 10);
    const result = await User.updateOne({
      _id: user._id,
      resetCodeHash: attempt.resetCodeHash,
      resetCodeExpires: { $gt: new Date() },
    }, {
      $set: { password },
      $unset: { resetCodeHash: 1, resetCodeExpires: 1, resetAttempts: 1 },
    });
    if (!result.modifiedCount) return invalidCode();

    return NextResponse.json({ success: true, message: 'Şifren güncellendi. Yeni şifrenle giriş yapabilirsin.' });
  } catch {
    return NextResponse.json({ error: 'Şifre güncellenemedi. Lütfen tekrar dene.' }, { status: 500 });
  }
}
