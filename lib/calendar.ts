const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
});

export const dayKey = (date = new Date()) => calendar.format(date);

export function wearLabel(count = 0, last?: string) {
  if (!count || !last) return 'Henüz giyilmedi';
  const days = Math.round((Date.parse(dayKey()) - Date.parse(dayKey(new Date(last)))) / 86400000);
  return `${count} kez giyildi · Son: ${days <= 0 ? 'Bugün' : days + ' gün önce'}`;
}

export const outfitKey = (ids: string[]) => [...new Set(ids)].sort().join(',');
