import { User } from '@/models/User';
import { dayKey } from './calendar';

const limits = {
  photo: { max: 30, label: 'fotoğraf analizi' },
  outfit: { max: 20, label: 'kombin oluşturma' },
  shoppingCheck: { max: 5, label: 'alışveriş kontrolü' },
  refresh: { max: 5, label: 'günün kombinini yenileme' },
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
}
