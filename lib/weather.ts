import type { WeatherInput } from './outfit';

// Omitted weather is valid. Null indicates an invalid payload.
export function parseWeather(value: unknown): WeatherInput | undefined | null {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { temp, condition } = value as Record<string, unknown>;
  if (temp === undefined && condition === undefined) return null;
  if (temp !== undefined && (typeof temp !== 'number' || !Number.isFinite(temp) || temp < -100 || temp > 70)) return null;
  if (condition !== undefined && (typeof condition !== 'string' || !condition.trim() || condition.length > 100)) return null;
  return { temp, condition: condition?.trim() };
}
