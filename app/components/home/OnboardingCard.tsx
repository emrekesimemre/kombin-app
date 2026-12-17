import { Plus } from 'lucide-react';
import { getOnboardingState } from '@/lib/wardrobeInsights';
import type { ClothItem } from './types';

export function OnboardingCard({ clothes, onAdd }: {
  clothes: readonly ClothItem[];
  onAdd: () => void;
}) {
  const state = getOnboardingState(clothes);
  if (!state.show) return null;

  return (
    <article className="panel flow onboarding-card" aria-label="Dolap başlangıç ilerlemesi">
      <div>
        <p className="eyebrow">Başlangıç</p>
        <h2>{state.title}</h2>
        <p className="muted">{state.description}</p>
      </div>
      <div className="onboarding-progress" aria-label={`İlerleme: ${state.count} / ${state.target}`}>
        <span className="progress-dots" aria-hidden="true">
          {Array.from({ length: state.target }, (_, index) => (
            <span key={index} className={index < state.count ? 'progress-dot done' : 'progress-dot'} />
          ))}
        </span>
        <span className="progress-count">{state.count} / {state.target}</span>
      </div>
      <button type="button" className="primary" onClick={onAdd}>
        <Plus size={18} />Fotoğraf Ekle
      </button>
    </article>
  );
}
