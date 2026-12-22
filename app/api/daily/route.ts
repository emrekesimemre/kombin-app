import { authOptions } from '@/lib/auth';
import { dayKey } from '@/lib/calendar';
import { GeminiRpmError } from '@/lib/geminiGuard';
import { connectDB } from '@/lib/mongodb';
import { generateOutfit } from '@/lib/outfit';
import { DailyLimitError } from '@/lib/usage';
import { parseWeather } from '@/lib/weather';
import { User } from '@/models/User';
import { getServerSession } from 'next-auth';

export async function POST(request: Request) {
  const email = (await getServerSession(authOptions))?.user?.email;
  if (!email) return Response.json({}, { status: 401 });
  const body = await request.json().catch(() => null);
  const weather = parseWeather(body?.weather);
  if (weather === null) return Response.json({ error: 'Geçersiz hava durumu.' }, { status: 400 });
  await connectDB();
  const refresh = body?.refresh === true;
  const day = dayKey();
  const now = new Date();
  const unlocked = { $or: [{ 'daily.lockUntil': null }, { 'daily.lockUntil': { $lte: now } }] };

  if (body?.lookupOnly === true) {
    const cached = await User.findOne({ email, 'daily.day': day, ...unlocked }).select('daily');
    if (!cached?.daily) return new Response(null, { status: 204 });
    return Response.json({
      day: cached.daily.day,
      ids: cached.daily.ids,
      explanation: cached.daily.explanation,
    });
  }

  const lockUntil = new Date(now.getTime() + 45_000);
  const owner = { email, 'daily.lockUntil': lockUntil };

  // Atomically claim generation across tabs and devices. An abandoned claim expires.
  const before = await User.findOneAndUpdate({
    email,
    ...(refresh ? {} : { 'daily.day': { $ne: day } }),
    ...unlocked,
  }, { $set: { 'daily.lockUntil': lockUntil } }, { returnDocument: 'before' }).select('daily');

  if (!before) {
    const user = await User.findOne({ email }).select('daily');
    if (!user) return Response.json({}, { status: 401 });
    const daily = user.daily;
    if (daily?.day === day && (!daily.lockUntil || daily.lockUntil <= new Date())) {
      return Response.json({ day, ids: daily.ids, explanation: daily.explanation });
    }
    return Response.json({ pending: true }, { status: 202 });
  }

  let completed = false;
  try {
    // The current look is stored separately, including on accounts without history.
    const shown: string[][] = before.daily?.day === day && before.daily.ids?.length
      ? [...(before.daily.history ?? []), before.daily.ids]
      : [];
    const result = await generateOutfit(email, 'Günlük', weather, {
      previous: before.daily?.ids,
      shown,
      usage: refresh && before.daily?.day === day ? 'refresh' : 'automatic',
    });
    if (result) {
      const daily = { day, ids: result.outfit.map(item => item._id), explanation: result.explanation };
      const saved = await User.updateOne(owner, { $set: { daily: { ...daily, history: shown } } });
      completed = true;
      if (saved.matchedCount) return Response.json(daily);
      return Response.json({}, { status: 409 });
    }
    if (shown.length) {
      return Response.json({ error: 'Bugün için farklı bir kombin bulamadım. Son önerin korunuyor.' }, { status: 409 });
    }
    return Response.json({ error: 'Dolabın boş.' }, { status: 400 });
  } catch (error) {
    if (error instanceof DailyLimitError || error instanceof GeminiRpmError) {
      return error.response();
    }
    throw error;
  } finally {
    if (!completed) await User.updateOne(owner, { $unset: { 'daily.lockUntil': 1 } });
  }
}
