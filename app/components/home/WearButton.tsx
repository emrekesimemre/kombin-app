import { Check, Shirt } from 'lucide-react';
import { outfitKey } from '@/lib/calendar';
import type { Activity } from '@/app/hooks/useActivity';

export function WearButton({ ids, activity }: { ids: string[]; activity: Activity }) {
  const worn = activity.stats?.worn.includes(outfitKey(ids));
  return (
    <button className="primary wear" disabled={activity.saving || worn} onClick={() => activity.wear(ids)}>
      {worn ? <><Check />Bugün giyildi</> : <><Shirt />Bugün Bunu Giydim</>}
    </button>
  );
}
