import { useEffect, useId, useMemo, useRef, type ReactNode } from 'react';
import { ViewportPortal, useReactFlow, useViewport } from '@xyflow/react';
import { ArrowLeft, Info, Pause, Play, RotateCcw, X } from 'lucide-react';
import { simStore, useSim } from './simStore.ts';
import { visitsAt, type SimResult } from './sim.ts';
import { count } from './planText.ts';

// The whole time window plays in about 20 seconds at 1x.
const PLAY_MS = 20000;
// A step that takes a few hours would flash by; keep each dot on screen at least this long.
const MIN_VISIBLE_MS = 700;

export function resetSim(result: SimResult | null) {
  if (!result) return simStore.set({ t: 0, counts: null, entered: 0, converted: 0, leads: 0 });
  const v = visitsAt(result, 0);
  simStore.set({ t: 0, counts: v.seen, entered: v.entered, converted: v.converted, leads: v.leads });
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
export type SimEnd = { converted: number; entered: number; days: number | null; drop?: { id: string; label: string; left: number; reached: number } };

type BarProps = {
  /** The numbers in use, and whether the person typed them (else they are examples, and say so). */
  people: number; ownPeople: boolean; days: number; ownDays: boolean; speed: number; playing: boolean;
  onPeople: (n: number | undefined) => void; onDays: (n: number | undefined) => void; onSpeed: (n: number) => void;
  onPlay: () => void; onReset: () => void; onClose: () => void;
  blocked?: string; // why there is nothing to simulate: the bar is that one line and the way back to the Map
  fromPlan?: { views: number; clicks: number }; // the people come from the plan's budgets and posts: People is read-only
  onPlan?: () => void;
  /** Zoom and fit: the map's edit bar is put away in Simulate, these stay. */
  tools?: ReactNode;
  /** The run's result, kept in the bar once the last day has played. */
  end?: SimEnd;
  /** Show the step most people left at. */
  onDrop?: (id: string) => void;
};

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
export function SimBar({ people, ownPeople, days, ownDays, speed, playing, onPeople, onDays, onSpeed, onPlay, onReset, onClose, blocked, fromPlan, onPlan, tools, end, onDrop }: BarProps) {
  const { t, entered, converted, leads } = useSim();
  const tip = useId();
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
      <div className="studio simbar" role="group" aria-label="Simulation">
        <button type="button" className="send" onClick={onPlay} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>
        {!done && <button type="button" className="ghost icon" onClick={onReset} aria-label="Restart"><RotateCcw size={15} /></button>}
        {fromPlan
          ? <button type="button" className="sim-plan" onClick={onPlan} title="Open the plan">From the plan: <b>{count(fromPlan.views)}</b> views, <b>{count(fromPlan.clicks)}</b> clicks</button>
          : <Field label="People" value={ownPeople ? people : undefined} example={people} min={10} max={20000} step={100} onChange={onPeople} />}
        <Field label="Days" value={ownDays ? days : undefined} example={days} min={1} max={365} onChange={onDays} />
        <select value={speed} onChange={(e) => onSpeed(Number(e.target.value))} aria-label="Speed">
          {[0.5, 1, 2, 4].map((s) => <option key={s} value={s}>{s}x</option>)}
        </select>
        {done ? (
          <div className="sim-read done" role="status">
            <span className="sim-stat"><b className="ok">{count(end.converted)}</b>/{count(end.entered)}&nbsp;converted · {share(end.entered ? (end.converted / end.entered) * 100 : 0)}%{end.days !== null && ` · ~${Math.max(1, Math.round(end.days))} ${Math.max(1, Math.round(end.days)) === 1 ? 'day' : 'days'}`}</span>
            {end.drop && (
              <button type="button" className="sim-stat sim-drop" onClick={() => onDrop?.(end.drop!.id)} title={`Most leave at "${end.drop.label}": ${end.drop.left} of ${end.drop.reached}. Show this step and its numbers`}>
                <span>Most leave at <b>{end.drop.label}</b></span>
              </button>
            )}
            <button type="button" className="ghost small" onClick={onPlay}><RotateCcw size={13} /> Run again</button>
          </div>
        ) : (
          <div className="sim-read" role="status">
            <span className="sim-stat mono">Day <b>{Math.floor(t)}</b>/{days}</span>
            <span className="sim-stat"><b>{count(entered)}</b>&nbsp;in</span>
            <span className="sim-stat" title="People who left their contact: only they can get an email, a message or a call"><b>{count(leads)}</b>&nbsp;leads</span>
            <span className="sim-stat sim-conv"><b>{count(converted)}</b>&nbsp;converted · {share(pct)}%</span>
          </div>
        )}
        <span className="spacer" />
        {tools}
        <button type="button" className="tool sim-info" aria-label="Where these numbers come from" aria-describedby={tip}>
          <Info size={16} strokeWidth={1.9} />
          <span id={tip} role="tooltip" className="sim-tip">{fromPlan ? 'The people come from the plan. Each rate is yours, a published figure or an example: the Plan says which.' : 'Each rate is yours, a published figure or an example. Set budgets and posts in Plan to start from real inputs.'}</span>
        </button>
        <div className="sim-track"><div className="sim-progress" style={{ width: `${(t / days) * 100}%` }} /></div>
        <button type="button" className="ghost icon" onClick={onClose} aria-label="Close simulation"><X size={15} /></button>
      </div>
    </div>
  );
}
