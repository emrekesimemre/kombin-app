import { GeminiUsage } from '@/models/GeminiUsage';
import { User } from '@/models/User';
import { dayKey } from './calendar';

const limits = {
  photo: { max: 25, label: 'fotoğraf analizi' },
  outfit: { max: 5, label: 'kombin oluşturma' },
  shoppingCheck: { max: 3, label: 'alışveriş kontrolü' },
  refresh: { max: 2, label: 'günün kombinini yenileme' },
} as const;
type Usage = keyof typeof limits;

export class DailyLimitError extends Error {
  response() {
    return Response.json({ code: 'DAILY_LIMIT', error: this.message }, { status: 429 });
  }
}

// Reserve before starting work. A provider failure may still incur a charge.
export async function reserveUsage(email: string, kind: Usage) {
  const day = dayKey();
  const { max, label } = limits[kind];
  const path = 'usage.' + kind;
  const date = path + '.day';
  const count = path + '.count';

  // Check, reset on rollover and increment in one atomic write. A delayed
  // request from yesterday must never roll today's counter backwards.
  const result = await User.updateOne({
    email,
    $or: [
      { [date]: null },
      { [date]: { $lt: day } },
      { [date]: day, [count]: { $lt: max } },
    ],
  }, [{
    $set: {
      [path]: {
        day,
        count: { $cond: [{ $eq: ['$' + date, day] }, { $add: ['$' + count, 1] }, 1] },
      },
    },
  }], { updatePipeline: true, timestamps: false });

  if (!result.matchedCount) {
    throw new DailyLimitError(
      `Günlük ${max} ${label} hakkını kullandın. Türkiye saatiyle 00.00’dan sonra tekrar deneyebilirsin.`,
    );
  }
  return day;
}

export async function releaseUsage(email: string, kind: Usage, day = dayKey()) {
  const path = 'usage.' + kind;
  await User.updateOne(
    { email, [path + '.day']: day, [path + '.count']: { $gt: 0 } },
    { $inc: { [path + '.count']: -1 } },
    { timestamps: false },
  ).catch(() => undefined);
}

const pacific = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
});

// A unique document per Pacific day prevents a late request resetting another day.
export async function reserveGeminiRequest(now = new Date()) {
  const _id = pacific.format(now);
  const filter = { _id, count: { $lt: 450 } };
  const update = { $inc: { count: 1 } };
  try {
    await GeminiUsage.updateOne(filter, update, { upsert: true });
  } catch (error) {
    // A full counter and a concurrent first insert both produce duplicate _id.
    if (!(error instanceof Error) || !('code' in error) || error.code !== 11000) throw error;
    const retry = await GeminiUsage.updateOne(filter, update);
    if (!retry.matchedCount) {
      throw new DailyLimitError('Bugünkü yoğunluk sınırına ulaşıldı, lütfen daha sonra tekrar dene.');
    }
  }
}
