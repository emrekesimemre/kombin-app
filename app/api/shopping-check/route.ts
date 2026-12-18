import { signAnalysis } from '@/lib/shoppingProof';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { loadWardrobe } from '@/lib/outfit';
import { analyzePhoto, parsePhoto } from '@/lib/photo';
import { MIN_SHOPPING_WARDROBE, shoppingAdvice } from '@/lib/shopping';
import { DailyLimitError, releaseUsage, reserveUsage } from '@/lib/usage';

export async function POST(request: Request) {
  const email = (await getServerSession(authOptions))?.user?.email;
  if (!email) return Response.json({ error: 'Giriş yapmalısın.' }, { status: 401 });
  try {
    await connectDB();
    const photoIds = new Map<string, string>();
    const wardrobe = await loadWardrobe(email, photoIds);
    if (wardrobe.length < MIN_SHOPPING_WARDROBE) {
      return Response.json({ error: `Uyumu kontrol etmek için önce dolabına en az ${MIN_SHOPPING_WARDROBE} parça ekle.` }, { status: 400 });
    }
    const body = await request.json().catch(() => null);
    const image = parsePhoto(body?.imageBase64);
    if (!image) return Response.json({ error: 'Geçerli bir ürün fotoğrafı seç.' }, { status: 400 });
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) return Response.json({ error: 'Fotoğraf analizi şu anda kullanılamıyor.' }, { status: 503 });
    const reservedDay = await reserveUsage(email, 'shoppingCheck');
    let completed = false;
    try {
      const analysis = await analyzePhoto(key, image);
      const data = await shoppingAdvice(key, analysis, wardrobe, photoIds);
      const proof = signAnalysis(email, body.imageBase64, analysis);
      completed = true;
      return Response.json({ success: true, data: { ...data, proof } });
    } finally {
      if (!completed) {
        await releaseUsage(email, 'shoppingCheck', reservedDay);
      }
    }
  } catch (error) {
    if (error instanceof DailyLimitError) return error.response();
    return Response.json({ error: 'Ürün değerlendirilemedi. Lütfen daha sonra tekrar dene.' }, { status: 502 });
  }
}
