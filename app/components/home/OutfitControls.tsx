import { Hand, Sparkles } from 'lucide-react';
import type { GenerateMode } from './types';

const moodSuggestions = ['Neşeli', 'Ciddi', 'Rahat', 'Enerjik', 'Şık', 'Nişan', 'Düğün', 'Davet', 'İş Görüşmesi', 'Doğum Günü'];

export function ModeSelector({ generateMode, onModeChange }: {
  generateMode: GenerateMode;
  onModeChange: (mode: GenerateMode) => void;
}) {
  return (
    <div className="modes row">
      <button aria-pressed={generateMode === 'ai'} onClick={() => onModeChange('ai')}>
        <Sparkles size={17} />Yapay zekâ
      </button>
      <button aria-pressed={generateMode === 'manual'} onClick={() => onModeChange('manual')}>
        <Hand size={17} />Kendim seç
      </button>
    </div>
  );
}

export function MoodSelector({ mood, onMoodChange }: { mood: string; onMoodChange: (value: string) => void }) {
  return (
    <>
      <label>Nasıl hissediyorsun?
        <input maxLength={160} value={mood} onChange={event => onMoodChange(event.target.value)}
          placeholder="Örn. rahat, sportif, şık" />
      </label>
      <div className="choices">
        {moodSuggestions.map(label => (
          <button key={label} aria-pressed={label === mood} onClick={() => onMoodChange(label)}>{label}</button>
        ))}
      </div>
    </>
  );
}
