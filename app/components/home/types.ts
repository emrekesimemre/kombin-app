import type { WearMode, TopLength } from '@/lib/wearMode';
import type { Category } from '@/lib/categories';

export type Tab = 'add' | 'generate' | 'wardrobe' | 'today' | 'profile';
export type GenerateMode = 'ai' | 'manual';

export type ClothItem = {
  _id: string;
  imageUrl: string;
  detailUrl?: string;
  wearCount?: number;
  lastWornAt?: string;
  category: string;
  description?: string;
  wearMode?: WearMode;
  topLength?: TopLength;
  colors?: string[];
  season?: string[];
  moods?: string[];
  tags?: string[];
};

export type OutfitResult = {
  explanation: string;
  outfit: Omit<ClothItem, 'imageUrl'>[];
};

export type WeatherDay = {
  temp: number;
  icon: string;
  condition: string;
};

export type WeatherData = {
  location: string;
  today: WeatherDay;
  tomorrow: WeatherDay;
};

export type FavoriteItem = {
  _id: string;
  mood: string;
  explanation: string;
  clothIds: ClothItem[];
};

export type ClothChanges = {
  wearMode?: WearMode | null;
  topLength?: TopLength | null;
  category: Category;
  colors: string[];
  season: string[];
  tags: string[];
};
