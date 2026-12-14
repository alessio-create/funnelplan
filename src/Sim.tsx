import { useEffect, useMemo, useRef } from 'react';
import { ViewportPortal, useReactFlow } from '@xyflow/react';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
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

type BarProps = {
  people: number; days: number; speed: number; playing: boolean;
  onPeople: (n: number) => void; onDays: (n: number) => void; onSpeed: (n: number) => void;
  onPlay: () => void; onReset: () => void; onClose: () => void;
  blocked?: string; // why there is nothing to simulate; Play stays off
  fromPlan?: { views: number; clicks: number }; // the people come from the plan's budgets and posts: People is read-only
  onPlan?: () => void;
};

export function SimBar({ people, days, speed, playing, onPeople, onDays, onSpeed, onPlay, onReset, onClose, blocked, fromPlan, onPlan }: BarProps) {
  const { t, entered, converted, leads } = useSim();
  const pct = entered ? (converted / entered) * 100 : 0;
  return (
    <div className="simwrap">
      <div className={`sim-note${blocked ? " blocked" : ""}`} role={blocked ? "status" : undefined}>{blocked ?? (fromPlan ? 'The people come from the plan. Each rate is yours, a published figure or an example: the Plan says which.' : 'Each rate is yours, a published figure or an example. Set budgets and posts in Plan to start from real inputs.')}</div>
      <div className="studio simbar">
        <button type="button" className="send" onClick={onPlay} disabled={!!blocked} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>
        <button type="button" className="ghost icon" onClick={onReset} aria-label="Restart"><RotateCcw size={15} /></button>
        {fromPlan
          ? <button type="button" className="sim-plan" onClick={onPlan} title="Open the plan">From the plan: <b>{count(fromPlan.views)}</b> views, <b>{count(fromPlan.clicks)}</b> clicks</button>
          : <label className="sim-field">People<input type="number" min={10} max={20000} step={100} value={people} onChange={(e) => onPeople(Math.max(10, Math.min(20000, Number(e.target.value) || 10)))} /></label>}
        <label className="sim-field">Days<input type="number" min={1} max={365} value={days} onChange={(e) => onDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))} /></label>
        <select value={speed} onChange={(e) => onSpeed(Number(e.target.value))} aria-label="Speed">
          {[0.5, 1, 2, 4].map((s) => <option key={s} value={s}>{s}x</option>)}
        </select>
        {!blocked && <div className="sim-read">
          <span className="mono">Day {Math.floor(t)} / {days}</span>
          <span><b>{entered.toLocaleString()}</b> in</span>
          <span title="People who left their contact: only they can get an email, a message or a call"><b>{leads.toLocaleString()}</b> leads</span>
          <span className="sim-conv"><b>{converted.toLocaleString()}</b> converted · {pct < 1 ? pct.toFixed(2) : pct < 10 ? pct.toFixed(1) : Math.round(pct)}%</span>
        </div>}
        <div className="sim-progress" style={{ width: `${(t / days) * 100}%` }} />
        <button type="button" className="ghost icon" onClick={onClose} aria-label="Close simulation"><X size={15} /></button>
      </div>
    </div>
  );
}
