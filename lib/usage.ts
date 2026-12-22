import { GeminiUsage } from '@/models/GeminiUsage';
import { User } from '@/models/User';
import { dayKey } from './calendar';

export type Plan = 'free' | 'pro';

const limits = {
  photo: { free: 25, pro: 150, label: 'fotoğraf analizi' },
  outfit: { free: 5, pro: 50, label: 'kombin oluşturma' },
  shoppingCheck: { free: 3, pro: 30, label: 'alışveriş kontrolü' },
  refresh: { free: 2, pro: 20, label: 'günün kombinini yenileme' },
} as const satisfies Record<string, Record<Plan, number> & { label: string }>;
type Usage = keyof typeof limits;

export class DailyLimitError extends Error {
  response() {
    return Response.json({ code: 'DAILY_LIMIT', error: this.message }, { status: 429 });
  }
}

// Reserve before starting work. A provider failure may still incur a charge.
export async function reserveUsage(email: string, kind: Usage) {
  const user = await User.findOne({ email }).select('plan').lean<{ plan?: Plan } | null>();
  const plan: Plan = user?.plan === 'pro' ? 'pro' : 'free';
  const day = dayKey();
  const { [plan]: max, label } = limits[kind];
  const path = 'usage.' + kind;
  const date = path + '.day';
  const count = path + '.count';

  // Check, reset on rollover and increment in one atomic write. A delayed
  // request from yesterday must never roll today's counter backwards.
  const result = await User.updateOne({
    email,
    plan: plan === 'pro' ? 'pro' : { $ne: 'pro' },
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
