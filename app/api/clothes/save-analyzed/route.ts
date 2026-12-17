import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { cleanAnalysis, parsePhoto } from '@/lib/photo';
import { Cloth } from '@/models/Cloth';

export async function POST(request: Request) {
  const userEmail = (await getServerSession(authOptions))?.user?.email;
  if (!userEmail) return Response.json({ error: 'Giriş yapmalısın.' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const analysis = cleanAnalysis(body?.analysis);
  if (!analysis || !parsePhoto(body?.imageUrl)) {
    return Response.json({ error: 'Ürün bilgileri geçersiz veya fotoğraf 1 MB sınırını aşıyor.' }, { status: 400 });
  }
  try {
    await connectDB();
    const data = await Cloth.create({ ...analysis, imageUrl: body.imageUrl, userEmail });
    return Response.json({ success: true, data });
  } catch {
    return Response.json({ error: 'Parça dolabına eklenemedi.' }, { status: 500 });
  }
}
