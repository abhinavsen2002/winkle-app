import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { READY_TOTAL } from '../config';
import { customCity, loadCityIndex, searchCities, type IndexedCity } from '../lib/cities';
import type { City } from '../types';
import { IconBack, IconHeart, IconPin, IconTick, IconUser } from './icons';

/* ---------- layout bits ---------- */

export function Steps({ step, of }: { step: number; of: number }) {
  return (
    <div className="steps" role="img" aria-label={`Step ${step} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < step ? 'on' : ''} />
      ))}
    </div>
  );
}

export function BackButton({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return (
    <button className="back" onClick={onClick} type="button">
      <IconBack size={20} /> {label}
    </button>
  );
}

export function Check({ checked, onChange, children, id }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; id?: string }) {
  return (
    <label className="check">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="box"><IconTick /></span>
      <span>{children}</span>
    </label>
  );
}

/* ---------- bottom sheet ---------- */

const backStack: (() => void)[] = [];

/** Android back button: closes the top-most sheet. Returns true if it handled the press. */
export function handleBack(): boolean {
  const top = backStack[backStack.length - 1];
  if (!top) return false;
  top();
  return true;
}

export function Sheet({ title, onClose, children }: { title?: string; onClose: () => void; children: ReactNode }) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const fn = () => latest.current();
    backStack.push(fn);
    return () => {
      const i = backStack.lastIndexOf(fn);
      if (i >= 0) backStack.splice(i, 1);
    };
  }, []);
  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="grab" />
        {children}
      </div>
    </>
  );
}

/* ---------- tab bar ---------- */

export type Tab = 'city' | 'about' | 'you';

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const items: [Tab, string, ReactNode][] = [
    ['city', 'Your city', <IconPin key="c" />],
    ['about', 'About', <IconHeart key="a" />],
    ['you', 'You', <IconUser key="y" />],
  ];
  return (
    <nav className="tabs" aria-label="Main">
      {items.map(([t, label, icon]) => (
        <button key={t} className="tab" aria-current={tab === t ? 'page' : undefined} onClick={() => onChange(t)}>
          {icon}
          {label}
        </button>
      ))}
    </nav>
  );
}

/* ---------- toast ---------- */

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [text, onDone]);
  return <div className="toast" role="status">{text}</div>;
}

/* ---------- counters ---------- */

export function useCountUp(target: number, ms = 800): number {
  const [val, setVal] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = Math.round(a + (target - a) * eased);
      setVal(v);
      from.current = v;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return val;
}

/** One dot per person, up to the number we need to open a city. */
export function DotGrid({ count }: { count: number }) {
  return (
    <div className="dots" aria-hidden="true">
      {Array.from({ length: READY_TOTAL }, (_, i) => (
        <i key={i} className={i < count ? 'on' : ''} style={i < count ? { animationDelay: `${i * 9}ms` } : undefined} />
      ))}
    </div>
  );
}

/* ---------- city picker ---------- */

export function CityPicker({ value, onChange }: { value: City | null; onChange: (c: City | null) => void }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<IndexedCity[] | null>(null);
  const [open, setOpen] = useState(false);
  const listId = useId();

  useEffect(() => {
    loadCityIndex().then(setIndex);
  }, []);

  const results = useMemo(() => (index ? searchCities(index, query) : []), [index, query]);
  const custom = useMemo(() => customCity(query), [query]);

  if (value) {
    return (
      <div className="picked" data-testid="picked-city">
        <span>
          <b>{value.name}</b>
          <span className="muted small">{value.label.slice(value.name.length)}</span>
        </span>
        <button
          type="button"
          className="link small"
          onClick={() => {
            onChange(null);
            setQuery('');
          }}
        >
          Change
        </button>
      </div>
    );
  }

  const pick = (c: City) => {
    onChange(c);
    setOpen(false);
  };

  return (
    <div className="picker">
      <input
        className="input"
        type="text"
        role="combobox"
        aria-expanded={open && query.length >= 2}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        autoCapitalize="words"
        placeholder="Start typing your city…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        data-testid="city-input"
      />
      {open && query.trim().length >= 2 && (
        <div className="suggest" id={listId} role="listbox">
          {results.map((c) => (
            <button key={c.id} type="button" role="option" aria-selected={false} onClick={() => pick(c)}>
              {c.name}
              <span className="sub">{c.label.slice(c.name.length).replace(/^, /, '')}</span>
            </button>
          ))}
          {custom && (
            <button type="button" role="option" aria-selected={false} onClick={() => pick(custom)} data-testid="city-custom">
              {results.length ? "Can't find it? " : 'Use '}“{custom.name}”
              <span className="sub">We&rsquo;ll add your town to the map</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
