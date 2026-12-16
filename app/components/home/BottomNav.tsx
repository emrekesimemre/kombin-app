import { Sun, LayoutGrid, Plus, Sparkles, UserRound } from 'lucide-react';
import type { Tab } from './types';

const items = [
  { tab: 'today', icon: Sun, label: 'Bugün' },
  { tab: 'wardrobe', icon: LayoutGrid, label: 'Dolabım' },
  { tab: 'add', icon: Plus, label: 'Ekle' },
  { tab: 'generate', icon: Sparkles, label: 'Kombin' },
  { tab: 'profile', icon: UserRound, label: 'Profil' },
] as const;

export default function BottomNav({ activeTab, onChange }: {
  activeTab: Tab;
  onChange: (tab: Tab) => void;
}) {
  return (
    <nav className="dock" aria-label="Ana menü">
      <div>
        {items.map(({ tab, icon: Icon, label }) => (
          <button key={tab} className={tab === 'add' ? 'dock-add' : undefined} aria-label={label} aria-current={activeTab === tab ? 'page' : undefined}
            onClick={() => onChange(tab)}>
            <Icon size={tab === 'add' ? 26 : 20} />{tab !== 'add' && label}
          </button>
        ))}
      </div>
    </nav>
  );
}
