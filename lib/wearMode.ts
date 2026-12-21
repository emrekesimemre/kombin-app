import { categoryName, normalizeCategory } from './categories';

export const topLengths = ['short', 'regular', 'long'] as const;
export type TopLength = typeof topLengths[number];

export function isTopLength(value: unknown): value is TopLength {
  return topLengths.some(length => length === value);
}

export const wearModes = ['top', 'one_piece', 'layerable'] as const;
export type WearMode = typeof wearModes[number];
export type CoveragePreference = 'standard' | 'modest';

export function isWearMode(value: unknown): value is WearMode {
  return wearModes.some(mode => mode === value);
}

type Piece = { category: string; wearMode?: WearMode; topLength?: TopLength; tags?: readonly string[]; description?: string };

export function normalizeTag(tag: string) {
  return tag.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/\b(?:tunika|tunic)\b/gi, 'tunik');
}

function lowerTag(value: string) {
  return normalizeTag(value).toLocaleLowerCase('tr-TR');
}

function details(item: Piece) {
  return lowerTag([...(item.tags ?? []), item.description].join(' '));
}

const tunicCut = /kavisli etek|yan(?:dan)? yırtmaç|yanları yırtmaç/;

function looksLikeTunic(text: string) {
  return /tunik/.test(text) || (/gömlek/.test(text) && tunicCut.test(text));
}

export function resolveWearMode(item: Piece): WearMode | undefined {
  if (normalizeCategory(item.category) !== 'top') return;
  if (isWearMode(item.wearMode)) return item.wearMode;
  const text = details(item);
  if (!/tunik/.test(text) && /gömlek elbise/.test(text) && isLongDress(item, text)) return 'one_piece';
  if (looksLikeTunic(text)) return 'top';
  if (isLongDress(item, text) || /tulum|abiye elbise/.test(text)) return 'one_piece';
  if (/elbise/.test(text)) {
    if (/m[iı]n[iı](?!\p{L})|kısa(?! kollu)|diz üstü|gömlek elbise/u.test(text)) return 'layerable';
    return 'one_piece';
  }
}

function isLongDress(item: Piece, text: string) {
  return /(?:uzun|maksi) (?:gömlek )?elbise/.test(text) ||
    (text.includes('elbise') && item.tags?.some(tag => /^(uzun|maksi)$/.test(lowerTag(tag))) === true);
}

export function isLongTop(item: Piece) {
  if (normalizeCategory(item.category) !== 'top') return false;
  if (item.topLength) return item.topLength === 'long';
  const text = details(item);
  return looksLikeTunic(text) || isLongDress(item, text) ||
    /uzun (?:gömlek|bluz|kazak|tişört)/.test(text) || !!item.tags?.some(tag => lowerTag(tag) === 'uzun');
}

export function pieceLabel(item: Piece) {
  const mode = resolveWearMode(item);
  if (mode === 'one_piece') return details(item).includes('tulum') ? 'Tulum' : 'Elbise';
  if (mode === 'layerable') return 'Tunik / Elbise';
  if (mode === 'top' && item.topLength !== 'short' && item.topLength !== 'regular') {
    const text = details(item);
    if (looksLikeTunic(text) || /elbise|uzun gömlek/.test(text)) return 'Tunik';
  }
  return categoryName(item.category);
}
