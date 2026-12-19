import { signAnalysis } from '@/lib/shoppingProof';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { geminiErrorInfo } from '@/lib/gemini';
import { acquirePhotoLock, GeminiRpmError, releasePhotoLock } from '@/lib/geminiGuard';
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

    const lockToken = await acquirePhotoLock(email, 60_000);
    if (!lockToken) {
      return Response.json(
        { error: 'Önceki fotoğraf hâlâ analiz ediliyor, birkaç saniye bekle.' },
        { status: 409 },
      );
    }

    let reservedDay: Awaited<ReturnType<typeof reserveUsage>> | undefined;
    let completed = false;
    try {
      reservedDay = await reserveUsage(email, 'shoppingCheck');

      let analysis;
      try {
        analysis = await analyzePhoto(key, image);
      } catch (error) {
        if (error instanceof DailyLimitError || error instanceof GeminiRpmError) throw error;
        const info = geminiErrorInfo(error, key, image[2]);
        console.error('[shopping:POST] Gemini error:', JSON.stringify(info, null, 2));
        if (info.status === 429) {
          return Response.json(
            { error: 'Analiz kotası şu an dolu, biraz sonra tekrar dene.' },
            { status: 429, headers: { 'Retry-After': '20' } },
          );
        }
        if (info.status === 503 || info.googleError?.status === 'UNAVAILABLE') {
          return Response.json(
            { error: 'Yapay zekâ şu an yoğun, birkaç saniye sonra tekrar dene.' },
            { status: 503 },
          );
        }
        throw error;
      }

      const data = await shoppingAdvice(key, analysis, wardrobe, photoIds);
      const proof = signAnalysis(email, body.imageBase64, analysis);
      completed = true;
      return Response.json({ success: true, data: { ...data, proof } });
    } finally {
      const cleanup: Promise<unknown>[] = [
        releasePhotoLock(email, lockToken).catch(lockError => {
          console.error(
            '[shopping:POST] releasePhotoLock error:',
            lockError instanceof Error ? lockError.name : 'Unknown',
          );
        }),
      ];
      if (!completed && reservedDay !== undefined) {
        cleanup.push(
          releaseUsage(email, 'shoppingCheck', reservedDay).catch(releaseError => {
            console.error(
              '[shopping:POST] releaseUsage error:',
              releaseError instanceof Error ? releaseError.name : 'Unknown',
            );
          }),
        );
      }
      await Promise.allSettled(cleanup);
    }
  } catch (error) {
    if (error instanceof DailyLimitError || error instanceof GeminiRpmError) {
      return error.response();
    }
    return Response.json({ error: 'Ürün değerlendirilemedi. Lütfen daha sonra tekrar dene.' }, { status: 502 });
  }
}