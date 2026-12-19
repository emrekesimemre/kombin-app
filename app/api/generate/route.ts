import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { DailyLimitError } from "@/lib/usage";
import { generateOutfit, type WeatherInput } from "@/lib/outfit";
import { GeminiRpmError } from "@/lib/geminiGuard";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Giriş yapmalısın" }, { status: 401 });
    }

    const {
      mood,
      weather,
      anchorClothId,
    }: { mood?: unknown; anchorClothId?: unknown; weather?: WeatherInput } =
      (await req.json().catch(() => null)) ?? {};
    if (typeof mood !== "string" || !mood.trim()) {
      return NextResponse.json(
        { error: "Mood alanı zorunlu." },
        { status: 400 },
      );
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
    const result = await generateOutfit(session.user.email, mood, weather, {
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
  }
}
