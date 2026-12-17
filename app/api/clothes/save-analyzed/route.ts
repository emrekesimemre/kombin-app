import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { cleanAnalysis, parsePhoto } from '@/lib/photo';
import { verifyAnalysis } from '@/lib/shoppingProof';
import { storeCloth } from '@/lib/storeCloth';

export async function POST(request: Request) {
  const userEmail = (await getServerSession(authOptions))?.user?.email;
  if (!userEmail) return Response.json({ error: 'Giriş yapmalısın.' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const analysis = cleanAnalysis(body?.analysis);
  if (!analysis || !parsePhoto(body?.imageUrl)) {
    return Response.json({ error: 'Ürün bilgileri geçersiz veya fotoğraf 1 MB sınırını aşıyor.' }, { status: 400 });
  }
  try {
    if (!verifyAnalysis(userEmail, body.imageUrl, analysis, body.proof)) {
      return Response.json({ error: 'Analiz doğrulanamadı veya süresi doldu. Ürünü tekrar kontrol et.' }, { status: 403 });
    }
    await connectDB();
    const data = await storeCloth(userEmail, body.imageUrl, analysis, body.proof);
    return Response.json({ success: true, data });
  } catch {
    return Response.json({ error: 'Parça dolabına eklenemedi.' }, { status: 500 });
  }
}
