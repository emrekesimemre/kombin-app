import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { User } from "@/models/User";
import { findAccount, normalizeEmail } from "@/lib/account";
import bcrypt from "bcryptjs";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const email = normalizeEmail(body?.email);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const password = body?.password;
    if (!name || !email || typeof password !== 'string' || password.length < 6) {
      return NextResponse.json({ error: "İsim, geçerli bir e-posta ve en az 6 karakterli şifre gerekli." }, { status: 400 });
    }
    await connectDB();

    // Bu e-posta ile kayıtlı biri var mı kontrol et
    const existingUser = await findAccount(email);
    if (existingUser) {
      return NextResponse.json({ error: "Bu e-posta zaten kullanımda!" }, { status: 400 });
    }

    // Şifreyi güvenli hale getir (hash)
    const hashedPassword = await bcrypt.hash(password, 10);

    // Kullanıcıyı kaydet
    await User.create({ name, email, password: hashedPassword });

    return NextResponse.json({ success: true, message: "Kayıt başarılı!" });
  } catch {
    return NextResponse.json({ error: "Kayıt olurken bir hata oluştu." }, { status: 500 });
  }
}