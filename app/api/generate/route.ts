import { authOptions } from "@/lib/auth";
import { acquireRequestLock, GeminiRpmError, releaseRequestLock } from "@/lib/geminiGuard";
import { connectDB } from "@/lib/mongodb";
import { generateOutfit } from "@/lib/outfit";
import { DailyLimitError } from "@/lib/usage";
import { parseWeather } from "@/lib/weather";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  let lock: { id: string; token: string } | undefined;
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Giriş yapmalısın" }, { status: 401 });
    }

    const {
      mood,
      weather: rawWeather,
      anchorClothId,
    }: { mood?: unknown; anchorClothId?: unknown; weather?: unknown } =
      (await req.json().catch(() => null)) ?? {};
    if (typeof mood !== "string" || !mood.trim()) {
      return NextResponse.json(
        { error: "Mood alanı zorunlu." },
        { status: 400 },
      );
    }

    if (mood.trim().length > 160) {
      return NextResponse.json({ error: "En fazla 160 karakter girebilirsin." }, { status: 400 });
    }
    const weather = parseWeather(rawWeather);
    if (weather === null) {
      return NextResponse.json({ error: "Geçersiz hava durumu." }, { status: 400 });
    }

    if (
      anchorClothId !== undefined &&
      (typeof anchorClothId !== "string" ||
        !/^[a-f0-9]{24}$/i.test(anchorClothId))
    ) {
      return NextResponse.json(
        { error: "Geçersiz sabit parça." },
        { status: 400 },
      );
    }
    await connectDB();
    const id = `generate:${session.user.email}`;
    const token = await acquireRequestLock(id, 45_000);
    if (!token) {
      return NextResponse.json({ error: "Önceki kombin hâlâ hazırlanıyor." }, { status: 409 });
    }
    lock = { id, token };
    const result = await generateOutfit(session.user.email, mood.trim(), weather, {
      anchorClothId: anchorClothId?.toLowerCase(),
    });
    if (!result && anchorClothId) {
      return NextResponse.json(
        { error: "Sabit parça dolabında bulunamadı." },
        { status: 404 },
      );
    }
    if (!result) {
      return NextResponse.json(
        { error: "Önce dolabına en az bir parça eklemelisin." },
        { status: 400 },
      );
    }
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof DailyLimitError || error instanceof GeminiRpmError) {
      return error.response();
    }
    console.error("Generate outfit error:", error);
    return NextResponse.json(
      { error: "Kombin oluşturulamadı" },
      { status: 500 },
    );
  } finally {
    if (lock) {
      await releaseRequestLock(lock.id, lock.token).catch(() => console.error("Generate lock cleanup failed"));
    }
  }
}
