import { useEffect, type RefObject } from 'react';
import type { ReactFlowInstance } from '@xyflow/react';

/*
 * How a board zooms and pans: the journey map and a site board take all of it from here, so a hand finds the same on both.
 *
 * Eased wheel zoom, ported from the original Sitemap Studio canvas: each wheel tick moves a
 * target zoom, and every frame the view glides a share of the way there, keeping the point
 * under the cursor still. Fast flicks are clamped so the view never overshoots.
 */
const SENSITIVITY = 0.0024; // per pixel of wheel movement
const PINCH = 0.012; // trackpad pinch arrives as ctrl + wheel with small deltas
const MAX_DELTA = 60;
const EASE = 0.3; // share of the remaining distance covered each frame
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 2;
/** What a board hands React Flow: the limits, and no wheel zoom of its own (the wheel is `useSmoothZoom`'s). */
export const BOARD_ZOOM = { minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, zoomOnScroll: false } as const;
/** The hand: a drag on the board moves it, with the left, the middle or the right button. */
export const HAND_PAN = [0, 1, 2];

/** The zoom keys of a board: `.` fits, `+` zooms in, `-` zooms out. True when the key was one of them. */
export function zoomKey(e: KeyboardEvent, rf: ReactFlowInstance<any, any>, fit: () => void): boolean {
  if (e.key === '.') fit();
  else if (e.key === '+' || e.key === '=') rf.zoomIn({ duration: 200 });
  else if (e.key === '-' || e.key === '_') rf.zoomOut({ duration: 200 });
  else return false;
  return true;
}

export function useSmoothZoom(ref: RefObject<HTMLElement | null>, rf: ReactFlowInstance<any, any>, active: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    let target: number | null = null;
    let focal = { x: 0, y: 0 };
    let raf = 0;
    const frame = () => {
      if (target === null) return;
      const vp = rf.getViewport();
      const next = vp.zoom + (target - vp.zoom) * EASE;
      const done = Math.abs(target - next) / target < 0.002;
      const z = done ? target : next;
      // The flow point under the cursor stays under the cursor.
      const fx = (focal.x - vp.x) / vp.zoom;
      const fy = (focal.y - vp.y) / vp.zoom;
      rf.setViewport({ x: focal.x - fx * z, y: focal.y - fy * z, zoom: z });
      if (done) { target = null; return; }
      raf = requestAnimationFrame(frame);
    };
    const onWheel = (e: WheelEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('.react-flow__panel, textarea, input, select, .peek')) return;
      e.preventDefault();
      e.stopPropagation();
      const box = el.getBoundingClientRect();
      focal = { x: e.clientX - box.left, y: e.clientY - box.top };
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      const delta = Math.max(-MAX_DELTA, Math.min(MAX_DELTA, e.deltaY * unit));
      if (Math.abs(delta) < 0.5) return;
      const live = rf.getViewport().zoom;
      let next = (target ?? live) * Math.exp(-delta * (e.ctrlKey ? PINCH : SENSITIVITY));
      next = Math.max(live / 1.6, Math.min(live * 1.6, next));
      target = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    };
    el.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => { el.removeEventListener('wheel', onWheel, { capture: true }); cancelAnimationFrame(raf); };
  }, [ref, rf, active]);
}
