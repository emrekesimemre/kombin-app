import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { DailyLimitError } from "@/lib/usage";
import { generateOutfit, type WeatherInput } from "@/lib/outfit";
import { acquireRequestLock, GeminiRpmError, releaseRequestLock } from "@/lib/geminiGuard";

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
    let weather: WeatherInput | undefined;
    if (rawWeather !== undefined) {
      const { temp, condition } = (rawWeather ?? {}) as Record<string, unknown>;
      if ((temp === undefined && condition === undefined) ||
          (temp !== undefined && (typeof temp !== "number" || !Number.isFinite(temp) || temp < -100 || temp > 70)) ||
          (condition !== undefined && (typeof condition !== "string" || !condition.trim() || condition.length > 100))) {
        return NextResponse.json({ error: "Geçersiz hava durumu." }, { status: 400 });
      }
      weather = { temp, condition: condition?.trim() };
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
