import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { categories, type Category } from '@/lib/categories';

export function CategorySelect({ value, onChange }: {
  value: string;
  onChange: (category: Category) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const selected = categories.findIndex(item => item.id === value);
  const open = active !== null;

  useEffect(() => {
    if (!open) return;
    root.current?.scrollIntoView({ block: 'nearest' });
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setActive(null);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function choose(index: number) {
    onChange(categories[index].id);
    setActive(null);
    trigger.current?.focus({ preventScroll: true });
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    const last = categories.length - 1;
    switch (event.key) {
      case 'ArrowDown': setActive(open ? Math.min(active + 1, last) : Math.max(selected, 0)); break;
      case 'ArrowUp': setActive(open ? Math.max(active - 1, 0) : selected < 0 ? last : selected); break;
      case 'Home': setActive(0); break;
      case 'End': setActive(last); break;
      case 'Enter':
      case ' ':
        if (!open) return;
        choose(active);
        break;
      case 'Escape':
        if (!open) return;
        setActive(null);
        break;
      default: return;
    }
    event.preventDefault();
  }

  return (
    <div className="category-select" ref={root}>
      <span id={id}>Kategori</span>
      <button type="button" role="combobox" ref={trigger} aria-labelledby={id} aria-required="true"
        aria-expanded={open} aria-controls={id + '-list'}
        aria-activedescendant={open ? id + '-' + active : undefined}
        onBlur={() => setActive(null)} onKeyDown={handleKey}
        onClick={() => {
          trigger.current?.focus({ preventScroll: true });
          setActive(open ? null : Math.max(selected, 0));
        }}>
        {categories[selected]?.label ?? 'Kategori seç'}<ChevronDown size={18} />
      </button>
      <ul id={id + '-list'} role="listbox" aria-labelledby={id} hidden={!open}>
        {categories.map((item, index) => (
          <li role="option" id={id + '-' + index} key={item.id} aria-selected={selected === index}
            data-active={active === index} onMouseDown={event => event.preventDefault()}
            onClick={() => choose(index)}>
            {item.label}{selected === index && <Check size={18} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
