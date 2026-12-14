import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import { COLORS, KIND_COLOR, type Kind } from './model.ts';
import { USUALLY_NEXT } from './flow.ts';
import { KINDS, KindChip } from './nodes.tsx';
import './insert.css';

/*
 * The insert menu: one menu wherever a step is added. "+ Step" on the floating bar, the "+" on a card, an arrow let go
 * on the empty canvas and the "+" on an arrow all open it. A search field has the cursor; what usually follows the card
 * comes first; every kind is below, grouped, with its number key.
 */

// The touchpoints most maps need: each has a number key, 1 = Start ... 0 = Goal. They work on the map and in this menu.
const PALETTE: Kind[] = ['start', 'ad', 'social', 'page', 'form', 'email', 'message', 'call', 'booking', 'goal'];
export const KIND_HOTKEY = new Map(PALETTE.map((k, i) => [String((i + 1) % 10), k]));
const hotkeyOf = (k: Kind) => [...KIND_HOTKEY].find(([, v]) => v === k)?.[0];
// Every touchpoint, grouped by what it does.
const STEP_GROUPS: [string, Kind[]][] = [
  ['Start and end', ['start', 'goal']], ['Reach', ['ad', 'social', 'content', 'community']], ['Pages', ['page', 'form']],
  ['Conversations', ['email', 'message', 'call']], ['Convert', ['booking', 'payment']], ['Behind the scenes', ['data', 'system', 'task']],
];

/** What the menu hands back: a kind of step, a decision, or the next email of the sequence the card is in. */
export type Pick = Kind | 'decision' | 'next-email';
/** Where the menu opens: beside this box of the window (a point when it has no size), or above it, centred (the bar). */
export type Where = { x: number; y: number; w?: number; h?: number; above?: boolean };

const NAMES: Record<'decision' | 'next-email', [string, string]> = {
  decision: ['Decision', 'A yes or no question'],
  'next-email': ['Next email in the sequence', 'It takes over the arrows that leave this one'],
};
const PHONE = '(max-width: 640px)';

/**
 * after: the card the new step follows (the menu then starts with what usually comes next). onto: the card the arrow
 * goes on to, when the step goes between two. choice: opened from the bar with a card picked, so the person chooses
 * between "After it" (the default) and "On its own". opener: what opened it, which takes the focus back on Escape.
 */
export function InsertMenu({ where, after, onto, choice, opener, onPick, onClose }: {
  where: Where; after?: { name: string; kind: Kind | 'decision' }; onto?: string; choice?: boolean; opener?: Element | null;
  onPick: (pick: Pick, own: boolean) => void; onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [own, setOwn] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<CSSProperties>({ visibility: 'hidden' });

  const q = query.trim().toLowerCase();
  const follow = after && !own ? after : null;
  const nextEmail = follow?.kind === 'email' && !onto;
  const usual = (follow && USUALLY_NEXT[follow.kind]) || [];
  const hit = (name: string, more = '') => !q || `${name} ${more}`.toLowerCase().includes(q);
  // Searching, the first row steps aside: a kind shows once, in its group.
  const quick: Pick[] = !q && (usual.length || nextEmail) ? [...(nextEmail ? ['next-email' as const] : []), ...usual, 'decision'] : [];
  const groups = STEP_GROUPS.map(([g, kinds]) => [g, kinds.filter((k) => hit(KINDS[k].name, g))] as const).filter(([, kinds]) => kinds.length);
  const lines: Pick[] = quick.length ? [] : [...(q && nextEmail && hit(...NAMES['next-email']) ? ['next-email' as const] : []), ...(hit(NAMES.decision[0], `${NAMES.decision[1]} branch if split`) ? ['decision' as const] : [])];
  const items: Pick[] = [...quick, ...groups.flatMap(([, kinds]) => kinds), ...lines];
  const at = Math.min(active, items.length - 1);

  const close = (refocus = false) => { onClose(); if (refocus && opener instanceof HTMLElement) opener.focus(); };
  const pick = (p: Pick) => onPick(p, !follow);

  // Once it is placed (hidden, it takes no focus). On a phone the keyboard would cover half the sheet: the field takes the cursor only where there is a real keyboard.
  useEffect(() => { if (place.visibility !== 'hidden' && !matchMedia('(pointer: coarse)').matches) field.current?.focus(); }, [place]);
  useEffect(() => {
    const away = (e: Event) => { const t = e.target as Node; if (!root.current?.contains(t) && !opener?.contains(t)) onClose(); };
    // On the way down (capture): the canvas keeps a press on the map to itself (as Bar.tsx's Popover).
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [onClose, opener]);
  // Beside what opened it, inside the window, under the top bar. On a phone it is a sheet (insert.css).
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || matchMedia(PHONE).matches) return setPlace({});
    // Opened from a card's "+" (a dot on its edge): the menu keeps clear of the whole card, not only of the dot.
    const card = opener?.closest('.react-flow__node')?.getBoundingClientRect();
    const { y, h = 0, above } = where;
    const x = card && !above ? card.left : where.x, w = card && !above ? card.width : where.w ?? 0;
    const [mw, mh, edge] = [el.offsetWidth, el.offsetHeight, 8];
    const fit = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
    if (above) return setPlace({ left: fit(x + w / 2 - mw / 2, edge, innerWidth - mw - edge), bottom: innerHeight - y + 14 });
    // The room on the right ends at the side panel when one is open (it covers the map there), else at the window.
    const panel = document.querySelector('aside.detail')?.getBoundingClientRect();
    const wall = (panel && panel.width && panel.left > x + w ? panel.left : innerWidth) - edge;
    const right = x + w + 10, left = x - mw - 10;
    // Right of the card when it fits there (nudged in by the gap at most, so it never covers the card); else left of it
    // when it fits there; else on the side with more room, kept inside the window.
    const side = right + mw <= wall + 10 ? Math.min(right, wall - mw) : left >= edge ? left : wall - right >= x - edge ? fit(right, edge, wall - mw) : edge;
    setPlace({ left: side, top: fit(y + h / 2 - 30, 62, innerHeight - mh - edge) });
  }, []);

  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation(); // the map's own keys stay out of the menu
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (items.length) setActive((at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length); }
    else if (e.key === 'Enter' && !(e.target as Element).closest('button')) { e.preventDefault(); if (items[at]) pick(items[at]); }
    // No kind has a digit in its name, so a number is never part of a search: it adds its kind, as it does on the map.
    else if (plain && KIND_HOTKEY.has(e.key)) { e.preventDefault(); pick(KIND_HOTKEY.get(e.key)!); }
  };

  let n = 0;
  const tile = (p: Pick, cls = '') => {
    const i = n++;
    const kind = p === 'next-email' ? 'email' : p === 'decision' ? null : p;
    return (
      <button key={p} id={`ins-${i}`} role="option" aria-selected={i === at} tabIndex={-1} className={`step-tile${i === at ? ' on' : ''}${cls}`}
        style={{ '--a': kind ? COLORS[KIND_COLOR[kind]] : COLORS.yellow } as CSSProperties} onMouseMove={() => setActive(i)} onClick={() => pick(p)}>
        {kind ? <KindChip kind={kind} size={14} /> : <span className="chip"><span className="diamond-chip" /></span>}
        <span>{kind && p !== 'next-email' ? KINDS[kind].name : NAMES[p as 'decision'][0]}</span>
        {kind && p !== 'next-email' ? hotkeyOf(kind) && <kbd>{hotkeyOf(kind)}</kbd> : cls && <small>{NAMES[p as 'decision'][1]}</small>}
      </button>
    );
  };

  return (
    <div ref={root} className="ins" style={place} role="dialog" aria-label={onto ? 'Add a step on this arrow' : follow ? `Add a step after ${follow.name}` : 'Add a step'} onKeyDown={onKey}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && !opener?.contains(e.relatedTarget)) onClose(); }}>
      {choice && after ? (
        <div className="seg ins-where" role="radiogroup" aria-label="Where the new step goes">
          <button role="radio" aria-checked={!own} className={own ? '' : 'on'} onClick={() => { setOwn(false); setActive(0); field.current?.focus(); }}>After <b>{after.name}</b></button>
          <button role="radio" aria-checked={own} className={own ? 'on' : ''} onClick={() => { setOwn(true); setActive(0); field.current?.focus(); }}>On its own</button>
        </div>
      ) : after ? (
        <p className="ins-where">{onto ? <>Between <b>{after.name}</b> and <b>{onto}</b></> : <>After <b>{after.name}</b></>}</p>
      ) : null}
      <label className="ins-search">
        <Search size={15} />
        <input ref={field} value={query} placeholder="Search steps" aria-label="Search steps" role="combobox" aria-expanded aria-controls="ins-list" aria-activedescendant={items.length ? `ins-${at}` : undefined}
          autoComplete="off" spellCheck={false} onChange={(e) => { setQuery(e.target.value); setActive(0); }} />
        <kbd>Esc</kbd>
      </label>
      <div id="ins-list" role="listbox" aria-label="Steps">
        {quick.length > 0 && (
          <section className="ins-quick" role="group" aria-label="Usually next">
            <span className="pop-label">Usually next</span>
            {quick.map((p) => tile(p, p === 'next-email' ? ' wide' : ''))}
          </section>
        )}
        <div className="step-grid">
          {groups.map(([group, kinds]) => (
            <section key={group} role="group" aria-label={group}>
              <span className="pop-label">{group}</span>
              {kinds.map((k) => tile(k))}
            </section>
          ))}
        </div>
        {lines.length > 0 && <div className="ins-lines">{lines.map((p) => tile(p, ' wide'))}</div>}
        {!items.length && <p className="ins-none">No step is called “{query.trim()}”. Try ad, page, email or call.</p>}
      </div>
    </div>
  );
}
