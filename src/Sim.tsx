import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ViewportPortal, useReactFlow, useViewport } from '@xyflow/react';
import { ArrowLeft, Ellipsis, FlaskConical, History, Info, Pause, Play, RotateCcw, X } from 'lucide-react';
import { simStore, useSim } from './simStore.ts';
import { noClicks, visitsAt, type SimResult } from './sim.ts';
import { count } from './planText.ts';

// The whole time window plays in about 20 seconds at 1x.
const PLAY_MS = 20000;
// A step that takes a few hours would flash by; keep each dot on screen at least this long.
const MIN_VISIBLE_MS = 700;

export function resetSim(result: SimResult | null) {
  if (!result) return simStore.set({ t: 0, counts: null, entered: 0, converted: 0, leads: 0, noRate: undefined });
  const v = visitsAt(result, 0);
  simStore.set({ t: 0, counts: v.seen, entered: v.entered, converted: v.converted, leads: v.leads, noRate: new Set(noClicks(result)) });
}

export function SimClock({ result, days, playing, speed, onEnd }: { result: SimResult; days: number; playing: boolean; speed: number; onEnd: () => void }) {
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const t = Math.min(days, simStore.get().t + ((now - last) / PLAY_MS) * days * speed);
      last = now;
      const v = visitsAt(result, t);
      simStore.set({ t, counts: v.seen, entered: v.entered, converted: v.converted, leads: v.leads });
      if (t >= days) return onEnd();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, result, days, speed, onEnd]);
  return null;
}

/**
 * The counts on the cards stay readable when the map is zoomed out: a badge is never drawn smaller than it is at 100%
 * (its 11px mono, the app's floor for small type), as a lane's name floats at a fixed size. The canvas carries the
 * factor; the badge grows from the corner it hangs on (plan.css).
 */
export function SimZoom() {
  const { zoom } = useViewport();
  useEffect(() => {
    const canvas = document.querySelector<HTMLElement>('.canvas');
    canvas?.style.setProperty('--sim-badge', String(Math.max(1, 1 / zoom)));
    return () => { canvas?.style.removeProperty('--sim-badge'); };
  }, [zoom]);
  return null;
}

/** People as dots travelling along the arrows actually drawn on the map. */
export function SimDots({ result, days, colorOf }: { result: SimResult; days: number; colorOf: (id: string) => string }) {
  const { t } = useSim();
  const rf = useReactFlow();
  // Everyone who gets past the first steps, then a spread of the rest: the story is in the people who go deep.
  const sample = useMemo(() => {
    const deep = result.journeys.filter((j) => j.hops.length >= 3).slice(0, 160);
    const rest = result.journeys.filter((j) => j.hops.length > 0 && j.hops.length < 3);
    const every = Math.max(1, Math.floor(rest.length / 140));
    return [...deep, ...rest.filter((_, i) => i % every === 0).slice(0, 140)];
  }, [result]);
  // Where a person leaves the journey: just under the card they drop out of.
  const dropAt = (id: string) => {
    const n = rf.getInternalNode(id);
    if (!n) return null;
    const p = n.internals.positionAbsolute;
    return { x: p.x + (n.measured.width ?? 264) / 2, y: p.y + (n.measured.height ?? 90) };
  };
  const paths = useRef(new Map<string, SVGPathElement>());
  useEffect(() => paths.current.clear(), [result]);
  const pathOf = (id: string) => {
    let p = paths.current.get(id);
    if (!p || !p.isConnected) {
      p = document.querySelector<SVGPathElement>(`.react-flow__edge[data-id="${CSS.escape(id)}"] path.react-flow__edge-path`) ?? undefined;
      if (p) paths.current.set(id, p);
    }
    return p;
  };
  const minDays = (MIN_VISIBLE_MS / PLAY_MS) * days;
  const dots = [];
  for (let i = 0; i < sample.length; i++) {
    const j = sample[i];
    let hop = null;
    for (const h of j.hops) {
      const end = Math.max(h.t1, h.t0 + minDays);
      if (h.t0 <= t && t < end) hop = h; // latest hop still on screen
    }
    if (!hop) {
      // A leak: a small red puff that falls off the card where this person dropped out.
      if (!j.dropped) continue;
      const last = j.hops[j.hops.length - 1];
      const at = last ? last.t1 : j.entered;
      const k = (t - at) / minDays;
      if (k < 0 || k >= 1) continue;
      const q = dropAt(last ? last.to : j.start);
      if (!q) continue;
      dots.push(
        <div key={i} className="sim-dot leak" style={{ transform: `translate(${q.x + ((i % 7) - 3) * 9}px, ${q.y + 6 + k * 34}px)`, opacity: 1 - k } as React.CSSProperties} />,
      );
      continue;
    }
    const path = pathOf(hop.edge);
    if (!path) continue;
    const span = Math.max(hop.t1 - hop.t0, minDays);
    const p = path.getPointAtLength(path.getTotalLength() * Math.min(1, (t - hop.t0) / span));
    dots.push(
      <div key={i} className="sim-dot" style={{ transform: `translate(${p.x}px, ${p.y}px)`, '--a': colorOf(hop.from) } as React.CSSProperties} />,
    );
  }
  return <ViewportPortal>{dots}</ViewportPortal>;
}

/** The people a run starts with when the plan has no budget and no posts to work them out from: an example, and marked as one. */
export const EXAMPLE_PEOPLE = 10000;

/** How a finished run ended: the people who converted, of those who came in, in how many days, and the step most of them left at. */
/** far: with no one converted, the step furthest along that anyone reached, and how many did. */
export type SimEnd = { converted: number; entered: number; days: number | null; drop?: { id: string; label: string; left: number; reached: number }; far?: { id: string; label: string; reached: number } };

type BarProps = {
  /** The numbers in use, and whether the person typed them (else they are examples, and say so). */
  people: number; ownPeople: boolean; days: number; ownDays: boolean; speed: number; playing: boolean;
  onPeople: (n: number | undefined) => void; onDays: (n: number | undefined) => void; onSpeed: (n: number) => void;
  onPlay: () => void; onReset: () => void; onClose: () => void;
  blocked?: string; // why there is nothing to simulate: the bar is that one line and the way back to the Map
  fromPlan?: { views: number; clicks: number; noRate: string[] }; // the people come from the plan's budgets and posts: People is read-only; noRate: channels with views that send nobody on
  onPlan?: () => void;
  /** Zoom and fit: the map's edit bar is put away in Simulate, these stay. */
  tools?: ReactNode;
  /** The run's result, kept in the bar once the last day has played. */
  end?: SimEnd;
  /** Show the step most people left at. */
  onDrop?: (id: string) => void;
  /** The runs kept with the map, newest first: replay one (its people and what-if), or forget it. */
  runs?: RunRow[]; onReplay?: (id: string) => void; onForget?: (id: string) => void;
  /** What if: the step changed for this run and the steps that can be; diff: converted with it, minus without it. */
  whatIf?: { id: string; rate: number }; steps?: WhatIfStep[]; onWhatIf?: (w: { id: string; rate: number } | undefined) => void; diff?: number | null;
};
export type RunRow = { id: string; at: number; people: number; own: boolean; days: number; entered: number; leads: number; converted: number; whatIf?: { name: string; rate: number }; drop?: string; diff: number | null };
export type WhatIfStep = { id: string; name: string; rate: number; from: 'yours' | 'benchmark' | 'example' | 'automatic'; decision: boolean };

/** A panel that opens above its chip and closes on Escape or a press outside it. */
function usePop() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', out, true);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  return { open, setOpen, ref };
}
const pctText = (r: number) => `${Math.round(r * 1000) / 10}%`;
const FROM = { yours: 'yours', benchmark: 'published', example: 'example', automatic: 'automatic' } as const;

/** What if: one step's share changed for the next run only. The chip says which; its panel picks the step and the share. */
function WhatIfChip({ whatIf, steps, onWhatIf }: { whatIf?: { id: string; rate: number }; steps: WhatIfStep[]; onWhatIf: (w: { id: string; rate: number } | undefined) => void }) {
  const pop = usePop();
  const on = whatIf && steps.find((x) => x.id === whatIf.id);
  const [pick, setPick] = useState(whatIf?.id ?? steps[0]?.id ?? '');
  const step = steps.find((x) => x.id === pick);
  const [val, setVal] = useState('');
  const openIt = () => { const id = whatIf?.id ?? pick ?? steps[0]?.id; const st = steps.find((x) => x.id === id); setPick(id); setVal(String(Math.round(((whatIf?.id === id ? whatIf.rate : st?.rate) ?? 0) * 1000) / 10)); pop.setOpen(true); };
  const num = Number(val);
  const ok = val.trim() !== '' && Number.isFinite(num) && num >= 0 && num <= 100;
  return (
    <div className="sim-pop-at" ref={pop.ref}>
      {on ? (
        <span className="sim-chip sim-whatif on">
          <button type="button" className="sim-whatif-open" onClick={openIt} title="Change the what-if"><FlaskConical size={13} /> What if <b>{on.name}</b> {pctText(whatIf!.rate)}</button>
          <button type="button" className="sim-whatif-x" aria-label="Back to the map's own numbers" title="Back to the map's own numbers" onClick={() => onWhatIf(undefined)}><X size={12} /></button>
        </span>
      ) : (
        <button type="button" className="sim-chip sim-whatif" onClick={openIt} disabled={!steps.length} aria-expanded={pop.open}><FlaskConical size={13} /> What if</button>
      )}
      {pop.open && (
        <div className="sim-pop" role="dialog" aria-label="What if">
          <b className="sim-pop-h">What if one step did better, or worse?</b>
          <label className="sim-pop-row"><span>Step</span>
            <select value={pick} onChange={(e) => { const st = steps.find((x) => x.id === e.target.value); setPick(e.target.value); setVal(String(Math.round((st?.rate ?? 0) * 1000) / 10)); }}>
              {steps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label className="sim-pop-row"><span>{step?.decision ? 'Say yes' : 'Go on'}</span>
            <span className="sim-pop-num"><input type="number" min={0} max={100} step={0.5} value={val} autoFocus onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && ok) { onWhatIf({ id: pick, rate: num / 100 }); pop.setOpen(false); } }} />%</span>
          </label>
          {step && <p className="sim-pop-note">Now {pctText(step.rate)}, {FROM[step.from]}. The map keeps its own number: only this run changes, and the result says what it did.</p>}
          <div className="sim-pop-actions">
            <button type="button" className="primary small" disabled={!ok || !step} onClick={() => { onWhatIf({ id: pick, rate: num / 100 }); pop.setOpen(false); }}>Try it</button>
            <button type="button" className="ghost small" onClick={() => pop.setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

const when = (at: number) => {
  const d = new Date(at), now = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${time}`;
};

/** The runs kept with this journey, newest first: what was run, what came out, the change from the run before; Replay and Forget. */
function RunsChip({ runs, onReplay, onForget }: { runs: RunRow[]; onReplay: (id: string) => void; onForget: (id: string) => void }) {
  const pop = usePop();
  return (
    <div className="sim-pop-at end" ref={pop.ref}>
      <button type="button" className="sim-chip" onClick={() => pop.setOpen(!pop.open)} aria-expanded={pop.open} title="The runs kept with this journey"><History size={13} /> Runs <b>{runs.length}</b></button>
      {pop.open && (
        <div className="sim-pop sim-runs" role="dialog" aria-label="Runs of this journey">
          <b className="sim-pop-h">Runs of this journey<span> · the last 12, kept with the map</span></b>
          {!runs.length && <p className="sim-pop-note">None yet. A run that plays to its last day is kept here.</p>}
          <ol>
            {runs.map((r) => (
              <li key={r.id}>
                <div className="sim-run-top">
                  <span className="mono">{when(r.at)}</span>
                  <span>{count(r.people)} people{r.own ? '' : ' (example)'} · {r.days} days{r.whatIf ? <> · what if <b>{r.whatIf.name}</b> {pctText(r.whatIf.rate)}</> : null}</span>
                </div>
                <div className="sim-run-out">
                  <span><b className="ok">{count(r.converted)}</b> converted ({share(r.entered ? (r.converted / r.entered) * 100 : 0)}%) · {count(r.leads)} leads{r.drop ? ` · most leave at ${r.drop}` : ''}</span>
                  {r.diff !== null && r.diff !== 0 && <span className={`sim-diff ${r.diff > 0 ? 'up' : 'down'}`} title="Converted, against the run before it">{r.diff > 0 ? '+' : ''}{count(r.diff)}</span>}
                  <button type="button" className="ghost small" onClick={() => { onReplay(r.id); pop.setOpen(false); }}><Play size={12} /> Replay</button>
                  <button type="button" className="ghost icon small" aria-label="Forget this run" title="Forget this run" onClick={() => onForget(r.id)}><X size={12} /></button>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

/** A number of the run: the person's own, or empty with the example in use shown in it and marked in amber. */
function Field({ label, value, example, min, max, step, onChange }: { label: string; value: number | undefined; example: number; min: number; max: number; step?: number; onChange: (n: number | undefined) => void }) {
  return (
    <label className={`sim-chip sim-field${value === undefined ? ' example' : ''}`} title={value === undefined ? `An example: type your own ${label.toLowerCase()}` : `Your own ${label.toLowerCase()}: clear it to use the example`}>
      <span className="k">{label}</span>
      <input type="number" min={min} max={max} step={step} value={value ?? ''} placeholder={count(example)} aria-label={`${label}${value === undefined ? `, example ${example}` : ''}`}
        style={{ width: `${Math.max(2, String(value ?? example).length + 1)}ch` }}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Math.max(min, Math.min(max, Math.round(Number(e.target.value)) || min)))} />
    </label>
  );
}
const share = (pct: number) => (pct < 1 ? pct.toFixed(2) : pct < 10 ? pct.toFixed(1) : String(Math.round(pct)));

/**
 * The one bar of Simulate: play, the run's numbers, the speed, zoom and fit, and under them the reading, which becomes
 * the result when the run ends and stays until it is run again.
 */
export function SimBar({ people, ownPeople, days, ownDays, speed, playing, onPeople, onDays, onSpeed, onPlay, onReset, onClose, blocked, fromPlan, onPlan, tools, end, onDrop, runs, onReplay, onForget, whatIf, steps, onWhatIf, diff }: BarProps) {
  const { t, entered, converted, leads } = useSim();
  const tip = useId();
  // On a phone the bar is one row (play, the reading, More, close): More shows the rest under it (plan.css).
  const [more, setMore] = useState(false);
  if (blocked) return (
    <div className="simwrap">
      <div className="studio simbar blocked" role="status">
        <span className="sim-line">{blocked}</span>
        <button type="button" className="ghost" onClick={onClose}><ArrowLeft size={15} /> Back to the Map</button>
      </div>
    </div>
  );
  const pct = entered ? (converted / entered) * 100 : 0;
  const done = !!end && !playing && t >= days;
  return (
    <div className="simwrap">
      <div className={`studio simbar${more ? ' more' : ''}`} role="group" aria-label="Simulation">
        <button type="button" className="send" onClick={onPlay} aria-label={playing ? 'Pause' : done ? 'Run again' : 'Play'} title={done ? 'Run again' : undefined}>{playing ? <Pause size={15} /> : done ? <RotateCcw size={15} /> : <Play size={15} />}</button>
        {!done && <button type="button" className="ghost icon" onClick={onReset} aria-label="Restart"><RotateCcw size={15} /></button>}
        {fromPlan
          ? <button type="button" className="sim-plan" onClick={onPlan} title={fromPlan.noRate.length ? 'Open the plan. A channel with views but no click rate (none typed, none published) sends nobody on: type its click rate in its row.' : 'Open the plan'}>
            <span>From the plan: <b>{count(fromPlan.views)}</b> views, <b>{count(fromPlan.clicks)}</b> clicks</span>
            {fromPlan.noRate.length > 0 && <span className="sim-norate">No click rate: {fromPlan.noRate.join(', ')}</span>}
          </button>
          : <Field label="People" value={ownPeople ? people : undefined} example={people} min={10} max={20000} step={100} onChange={onPeople} />}
        <Field label="Days" value={ownDays ? days : undefined} example={days} min={1} max={365} onChange={onDays} />
        {!done && (
          <select value={speed} onChange={(e) => onSpeed(Number(e.target.value))} aria-label="Speed">
            {[0.5, 1, 2, 4].map((s) => <option key={s} value={s}>{s}x</option>)}
          </select>
        )}
        {onWhatIf && <WhatIfChip whatIf={whatIf} steps={steps ?? []} onWhatIf={onWhatIf} />}
        {done ? (
          <div className="sim-read done" role="status">
            <span className="sim-stat"><b className="ok">{count(end.converted)}</b>/{count(end.entered)}&nbsp;converted · {share(end.entered ? (end.converted / end.entered) * 100 : 0)}%{end.days !== null && ` · ~${Math.max(1, Math.round(end.days))} ${Math.max(1, Math.round(end.days)) === 1 ? 'day' : 'days'}`}{diff != null && <span className={`sim-diff ${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}`} title="Converted with the what-if, against the map's own numbers"> {diff > 0 ? '+' : diff < 0 ? '' : '±'}{count(diff)} vs map</span>}</span>
            {end.converted === 0 && end.far ? (
              <button type="button" className="sim-stat sim-drop" onClick={() => onDrop?.(end.far!.id)} title={`No one reached the goal: the furthest anyone got is "${end.far.label}", where ${end.far.reached} arrived. Show this step and its numbers${end.drop ? `. Most leave at "${end.drop.label}"` : ''}`}>
                <span>Got as far as <b>{end.far.label}</b> · {count(end.far.reached)}</span>
              </button>
            ) : end.drop && (
              <button type="button" className="sim-stat sim-drop" onClick={() => onDrop?.(end.drop!.id)} title={`Most leave at "${end.drop.label}": ${end.drop.left} of ${end.drop.reached}. Show this step and its numbers`}>
                <span>Most leave at <b>{end.drop.label}</b></span>
              </button>
            )}
          </div>
        ) : (
          <div className="sim-read" role="status">
            <span className="sim-stat mono">Day <b>{Math.floor(t)}</b>/{days}</span>
            <span className="sim-stat sim-in" title="People in, and those who left their contact: only they can get an email, a message or a call"><b>{count(entered)}</b>&nbsp;in · <b>{count(leads)}</b>&nbsp;leads</span>
            <span className="sim-stat sim-conv"><b>{count(converted)}</b>&nbsp;converted · {share(pct)}%</span>
          </div>
        )}
        <span className="spacer" />
        {runs && onReplay && onForget && <RunsChip runs={runs} onReplay={onReplay} onForget={onForget} />}
        {tools}
        <button type="button" className="tool sim-info" aria-label="Where these numbers come from" aria-describedby={tip}>
          <Info size={16} strokeWidth={1.9} />
          <span id={tip} role="tooltip" className="sim-tip">{fromPlan ? 'The people come from the plan. Each rate is yours, a published figure or an example: the Plan says which.' : 'Each rate is yours, a published figure or an example. Set budgets and posts in Plan to start from real inputs.'}</span>
        </button>
        <div className="sim-track"><div className="sim-progress" style={{ width: `${(t / days) * 100}%` }} /></div>
        <button type="button" className="ghost icon sim-more" onClick={() => setMore(!more)} aria-expanded={more} aria-label={more ? 'Fewer controls' : 'More controls: the run\'s numbers, speed, what if, runs'}><Ellipsis size={15} /></button>
        <button type="button" className="ghost icon" onClick={onClose} aria-label="Close simulation"><X size={15} /></button>
      </div>
    </div>
  );
}
