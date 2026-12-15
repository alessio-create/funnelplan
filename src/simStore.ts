import { useSyncExternalStore } from 'react';

// The animation clock lives outside React state, so 60 frames a second only redraws
// the cards and dots that read it, not the whole app.
// noRate: the channels whose views send nobody on (no click rate), so their card says why it stays at 0.
type SimState = { t: number; counts: Map<string, number> | null; entered: number; converted: number; leads: number; noRate?: Set<string> };
let state: SimState = { t: 0, counts: null, entered: 0, converted: 0, leads: 0 };
const subs = new Set<() => void>();

export const simStore = {
  get: () => state,
  set(patch: Partial<SimState>) { state = { ...state, ...patch }; subs.forEach((f) => f()); },
  sub(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
export const useSim = () => useSyncExternalStore(simStore.sub, simStore.get);
