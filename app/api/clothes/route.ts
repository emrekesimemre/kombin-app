import { isTopLength, isWearMode, normalizeTag } from '@/lib/wearMode';
import mongoose from 'mongoose';
import { destroyPhoto, presentPhoto, storageReady, storedPhoto } from '@/lib/cloudinary';
import { storeCloth } from '@/lib/storeCloth';
import { DailyLimitError, releaseUsage, reserveUsage } from '@/lib/usage';
import { acquirePhotoLock, GeminiRpmError, releasePhotoLock } from '@/lib/geminiGuard';
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Cloth } from "@/models/Cloth";
import { Favorite } from "@/models/Favorite";
import { isObjectIdOrHexString } from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

import { geminiErrorInfo } from '@/lib/gemini';
import { isCategory } from '@/lib/categories';
import { analyzePhoto, parsePhoto } from '@/lib/photo';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email)
      return NextResponse.json({ error: "Giriş yapmalısın" }, { status: 401 });

    await connectDB();
    const clothes = await Cloth.find({ userEmail: session.user.email, ...storedPhoto })
      .select('_id publicId category wearMode topLength description colors season moods tags wearCount lastWornAt createdAt')
      .sort({ createdAt: -1 }).lean<Array<{ publicId: string }>>();
    return NextResponse.json({ success: true, data: clothes.map(presentPhoto) });
  } catch (error) {
    console.error("Clothes GET error:", error);
    return NextResponse.json(
      { error: "Kıyafetler getirilemedi" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Giriş yapmalısın' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const imageBase64 = body?.imageBase64;
    const image = parsePhoto(imageBase64);
    if (!image) {
      return NextResponse.json({ error: 'Geçerli bir kıyafet fotoğrafı seçmelisin.' }, { status: 400 });
    }

    if (!storageReady()) {
      return NextResponse.json({ error: 'Fotoğraf depolama şu anda kullanılamıyor.' }, { status: 503 });
    }
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({ error: 'Fotoğraf analizi şu anda kullanılamıyor.' }, { status: 503 });
    }

    await connectDB();

    const lockToken = await acquirePhotoLock(session.user.email);
    if (!lockToken) {
      return NextResponse.json(
        { error: 'Önceki fotoğraf hâlâ analiz ediliyor, birkaç saniye bekle.' },
        { status: 409 },
      );
    }

    let reservedDay: Awaited<ReturnType<typeof reserveUsage>> | undefined;
    let saved = false;
    try {
      reservedDay = await reserveUsage(session.user.email, 'photo');

      let analysis;
      try {
        analysis = await analyzePhoto(apiKey, image);
      } catch (error) {
        if (error instanceof DailyLimitError || error instanceof GeminiRpmError) throw error;
        const info = geminiErrorInfo(error, apiKey, image[2]);
        console.error('[clothes:POST] Gemini error:', JSON.stringify(info, null, 2));
        if (info.status === 429) {
          return NextResponse.json(
            { error: 'Analiz kotası şu an dolu, biraz sonra tekrar dene.' },
            { status: 429, headers: { 'Retry-After': '20' } },
          );
        }
        if (info.status === 503 || info.googleError?.status === 'UNAVAILABLE') {
          return NextResponse.json(
            { error: 'Yapay zekâ şu an yoğun. Kıyafet kaydedilmedi, birkaç saniye sonra tekrar dene.' },
            { status: 503 },
          );
        }
        return NextResponse.json(
          { error: 'Fotoğraf analiz edilemedi. Kıyafet kaydedilmedi, lütfen tekrar dene.' },
          { status: 502 },
        );
      }

      const newCloth = await storeCloth(session.user.email, imageBase64, analysis);
      saved = true;
      return NextResponse.json({ success: true, data: newCloth });
    } finally {
      const cleanup: Promise<unknown>[] = [
        releasePhotoLock(session.user.email, lockToken).catch(lockError => {
          console.error(
            '[clothes:POST] releasePhotoLock error:',
            lockError instanceof Error ? lockError.name : 'Unknown',
          );
        }),
      ];
      if (!saved && reservedDay !== undefined) {
        cleanup.push(
          releaseUsage(session.user.email, 'photo', reservedDay).catch(releaseError => {
            console.error(
              '[clothes:POST] releaseUsage error:',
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
    console.error("Clothes POST error:", error instanceof Error ? error.name : "Unknown");
    return NextResponse.json(
      { error: "Kıyafet eklenemedi veya analiz edilemedi" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: Request) {
  let photoDeleted = false;
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email)
      return NextResponse.json({ error: "Giriş yapmalısın" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const ids = searchParams.getAll("id");
    const [id] = ids;
    if (ids.length !== 1 || !isObjectIdOrHexString(id)) {
      return NextResponse.json({ error: "Geçersiz kıyafet kimliği" }, { status: 400 });
    }

    await connectDB();
    const userEmail = session.user.email;
    const owned = await Cloth.findOne({ _id: id, userEmail }).select('publicId');
    if (!owned) {
      return NextResponse.json({ error: "Kıyafet bulunamadı" }, { status: 404 });
    }
    if (owned.publicId) {
      try {
        await destroyPhoto(owned.publicId);
        photoDeleted = true;
      } catch {
        return NextResponse.json({ error: 'Fotoğraf silinemedi. Kayıt korundu, lütfen tekrar dene.' }, { status: 502 });
      }
    }
    await mongoose.connection.transaction(async session => {
      await Cloth.deleteOne({ _id: id, userEmail }, { session });
      await Favorite.updateMany({ userEmail, clothIds: owned._id },
        { $pull: { clothIds: owned._id } }, { session });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Clothes DELETE error:", error);
    return NextResponse.json({ error: photoDeleted
      ? 'Fotoğraf silindi ancak kayıt silinemedi. Lütfen tekrar dene.'
      : 'Kıyafet silinemedi. Lütfen tekrar dene.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Giriş yapmalısın' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const ids = new URL(req.url).searchParams.getAll('id');
    const id = ids[0] ?? body?.id;
    if (ids.length > 1 || typeof id !== 'string' || !isObjectIdOrHexString(id) ||
        (body?.id !== undefined && body.id !== id)) {
      return NextResponse.json({ error: 'Geçersiz kıyafet kimliği.' }, { status: 400 });
    }

    const fields = ['colors', 'season', 'tags'] as const;
    const allowed = new Set(['id', 'category', 'wearMode', 'topLength', ...fields]);
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some(key => !allowed.has(key))) {
      return NextResponse.json({ error: 'Geçersiz düzenleme alanı.' }, { status: 400 });
    }

    const changes: Record<string, string | string[]> = {};
    const unset: Record<string, 1> = {};
    const topFields = ['wearMode', 'topLength'] as const;
    const changingAwayFromTop = 'category' in body && body.category !== 'top';
    for (const field of topFields) {
      const value = body[field];
      if (value === null || (changingAwayFromTop && value === undefined)) {
        unset[field] = 1;
      } else if (value !== undefined) {
        const valid = field === 'wearMode' ? isWearMode(value) : isTopLength(value);
        if (changingAwayFromTop || !valid) {
          return NextResponse.json({ error: 'Geçersiz kullanım biçimi veya boy.' }, { status: 400 });
        }
        changes[field] = value;
      }
    }
    if ('category' in body) {
      if (!isCategory(body.category)) {
        return NextResponse.json({ error: 'Geçerli bir kategori seç.' }, { status: 400 });
      }
      changes.category = body.category;
    }
    for (const field of fields) {
      if (!(field in body)) continue;
      const values = body[field];
      if (!Array.isArray(values) || values.length > 30 ||
          !values.every(value => typeof value === 'string' && value.trim() && value.trim().length <= 80)) {
        return NextResponse.json({ error: 'Her alana en fazla 30 değer gir. Her değer 1–80 karakter olmalı.' }, { status: 400 });
      }
      changes[field] = [...new Set(values.map(value => field === 'tags' ? normalizeTag(value) : value.trim()))];
    }
    const update = {
      ...(Object.keys(changes).length && { $set: changes }),
      ...(Object.keys(unset).length && { $unset: unset }),
    };
    if (!Object.keys(update).length) {
      return NextResponse.json({ error: 'Güncellenecek alan bulunamadı.' }, { status: 400 });
    }

    await connectDB();
    const topOnly = !body.category && topFields.some(field => field in changes || field in unset);
    const updated = await Cloth.findOneAndUpdate(
      { _id: id, userEmail: session.user.email, ...(topOnly ? { category: 'top' } : {}) },
      update,
      { returnDocument: 'after', runValidators: true },
    ).select('_id category wearMode topLength description colors season tags');
    if (!updated) {
      return NextResponse.json({ error: 'Kıyafet bulunamadı.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated });
  } catch {
    console.error('PATCH /api/clothes failed');
    return NextResponse.json({ error: 'Kıyafet güncellenemedi.' }, { status: 500 });
  }
}