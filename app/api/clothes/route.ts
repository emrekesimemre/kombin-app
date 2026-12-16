import { DailyLimitError, reserveUsage } from '@/lib/usage';
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Cloth } from "@/models/Cloth";
import { Favorite } from "@/models/Favorite";
import { isObjectIdOrHexString } from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

import { Type, type Schema } from '@google/genai';
import { geminiErrorInfo, generateJson, stringList } from '@/lib/gemini';
import { categories, isCategory } from '@/lib/categories';

const listFields = ['colors', 'season', 'moods', 'tags'] as const;
const analysisSchema: Schema = {
  type: Type.OBJECT,
  required: ['category', ...listFields],
  properties: {
    category: { type: Type.STRING, enum: categories.map(({ id }) => id) },
    colors: stringList,
    season: stringList,
    moods: stringList,
    tags: stringList,
  },
};

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email)
      return NextResponse.json({ error: "Giriş yapmalısın" }, { status: 401 });

    await connectDB();
    // SADECE BU E-POSTAYA AİT KIYAFETLERİ GETİR:
    const clothes = await Cloth.find({ userEmail: session.user.email }).sort({
      createdAt: -1,
    });

    return NextResponse.json({ success: true, data: clothes });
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
    const image = typeof imageBase64 === 'string'
      ? /^data:(image\/(?:jpeg|png|webp|heic|heif));base64,([a-zA-Z0-9+/]+={0,2})$/i.exec(imageBase64)
      : null;
    if (!image || image[2].length % 4 !== 0) {
      return NextResponse.json({ error: 'Geçerli bir kıyafet fotoğrafı seçmelisin.' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({ error: 'Fotoğraf analizi şu anda kullanılamıyor.' }, { status: 503 });
    }

    await connectDB();
    await reserveUsage(session.user.email, 'photo');
    let analysis;
    try {
      analysis = await generateJson(apiKey, [
        { text: 'Kıyafeti analiz et. Kategoriyi şemadan seç. Renkleri, mevsimleri, uygun ruh hallerini ve kısa stil etiketlerini Türkçe yaz. Elbise veya tulumu top olarak sınıflandır ve tags dizisine mutlaka elbise veya tulum etiketini ekle.' },
        { inlineData: { mimeType: image[1].toLowerCase(), data: image[2] } },
      ], analysisSchema);

      if (!isCategory(analysis.category)) {
        throw new Error('Geçersiz kategori');
      }
      for (const field of listFields) {
        const values = analysis[field];
        if (!Array.isArray(values) || !values.every((value) => typeof value === 'string')) {
          throw new Error(`Geçersiz analiz alanı: ${field}`);
        }
      }
    } catch (error) {
      const info = geminiErrorInfo(error, apiKey, image[2]);
      console.error('[clothes:POST] Gemini error:', JSON.stringify(info, null, 2));
      if (info.status === 429) {
        return NextResponse.json({ error: 'Analiz kotası doldu. Daha sonra tekrar dene.' },
          { status: 429, headers: { 'Retry-After': '10' } });
      }
      return NextResponse.json(
        { error: 'Fotoğraf analiz edilemedi. Kıyafet kaydedilmedi, lütfen tekrar dene.' },
        { status: 502 },
      );
    }

    const newCloth = await Cloth.create({
      userEmail: session.user.email,
      imageUrl: imageBase64,
      category: analysis.category,
      colors: analysis.colors,
      season: analysis.season,
      moods: analysis.moods,
      tags: analysis.tags,
    });

    return NextResponse.json({ success: true, data: newCloth });
  } catch (error) {
    if (error instanceof DailyLimitError) return error.response();
    console.error("Clothes POST error:", error instanceof Error ? error.name : "Unknown");
    return NextResponse.json(
      { error: "Kıyafet eklenemedi veya analiz edilemedi" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: Request) {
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
    const deleted = await Cloth.findOneAndDelete({ _id: id, userEmail }).select("_id");
    if (!deleted) {
      return NextResponse.json({ error: "Kıyafet bulunamadı" }, { status: 404 });
    }

    await Favorite.updateMany(
      { userEmail, clothIds: deleted._id },
      { $pull: { clothIds: deleted._id } },
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Clothes DELETE error:", error);
    return NextResponse.json({ error: "Silinemedi" }, { status: 500 });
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
    const allowed = new Set(['id', 'category', ...fields]);
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some(key => !allowed.has(key))) {
      return NextResponse.json({ error: 'Geçersiz düzenleme alanı.' }, { status: 400 });
    }

    const changes: Record<string, string | string[]> = {};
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
      changes[field] = [...new Set(values.map((value: string) => value.trim()))];
    }
    if (!Object.keys(changes).length) {
      return NextResponse.json({ error: 'Güncellenecek alan bulunamadı.' }, { status: 400 });
    }

    await connectDB();
    const updated = await Cloth.findOneAndUpdate(
      { _id: id, userEmail: session.user.email },
      { $set: changes },
      { returnDocument: 'after', runValidators: true },
    ).select('_id category colors season tags');
    if (!updated) {
      return NextResponse.json({ error: 'Kıyafet bulunamadı.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated });
  } catch {
    return NextResponse.json({ error: 'Kıyafet güncellenemedi.' }, { status: 500 });
  }
}
