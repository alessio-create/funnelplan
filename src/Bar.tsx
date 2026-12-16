import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useReactFlow, useViewport } from '@xyflow/react';
import { Maximize, Minus, PanelBottomOpen, Plus, X, type LucideIcon } from 'lucide-react';

/**
 * A dialog of the browser's own, opened as a modal: Tab stays inside it, and when it goes the focus is back where it was.
 * It is closed only once it has really left the page: React's StrictMode (npm run dev) runs this cleanup once on a
 * dialog that stays, and closing it there fired onClose, so every dialog shut as it opened.
 */
export const asModal = (d: HTMLDialogElement | null) => {
  if (d && !d.open) d.showModal();
  return () => queueMicrotask(() => { if (d && !d.isConnected && d.open) d.close(); });
};

/** A menu that closes on a click outside or Escape: the top bar's menus, and the floating bar's (they open upward there). */
export function Popover({ label, children, align = 'left', className = '', trigger = 'ghost pop-trigger', title }: {
  label: ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right' | 'center'; className?: string; trigger?: string; title?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    // On the way down (capture): the canvas keeps a press on the map to itself, so a click there never reached a listener on the way up and left the menu open.
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className={`pop ${className}`} ref={ref}>
      <button className={`${trigger}${open ? ' on' : ''}`} aria-expanded={open} aria-label={title} onClick={() => setOpen(!open)}>
        {label}{title && <span className="tip">{title}</span>}
      </button>
      {open && <div className={`pop-panel ${align}`} role="menu">{children(() => setOpen(false))}</div>}
    </div>
  );
}

/** A button on the floating bar: an icon, with its name and key shown above it on hover. */
export function BarButton({ icon: Icon, name, label, hint, active, disabled, onClick }: {
  icon: LucideIcon; name: string; label?: string; hint?: string; active?: boolean; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button className={`tool${active ? ' on' : ''}`} aria-label={label ?? name} aria-pressed={active} disabled={disabled} onClick={onClick}>
      <Icon size={17} strokeWidth={1.9} />
      <span className="tip">{name}{hint && <kbd>{hint}</kbd>}</span>
    </button>
  );
}

export const BarSep = () => <span className="fb-sep" aria-hidden="true" />;

/**
 * The floating bar at the bottom of a board, one pill (the live Funnelplan's pattern). Under 640px it folds to
 * one round button that opens it.
 */
export function FloatBar({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`floatbar${open ? ' open' : ''}`} role="toolbar" aria-label={label}>
      <button className="fb-toggle" aria-label={open ? 'Fold the tools' : 'Tools'} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <X size={18} /> : <PanelBottomOpen size={18} />}
      </button>
      {children}
    </div>
  );
}

/**
 * Zoom out, the zoom (a click goes back to 100%), zoom in, and fit. onManual: the view was moved by hand.
 * note: a line about what the view shows, kept above the zoom figure for as long as it is given.
 */
/** compact: the zoom figure and Fit only (Simulate's bar, short of room); - and + stay on the keys and the wheel. */
export function ZoomTools({ onFit, onManual, note, compact }: { onFit: () => void; onManual?: () => void; note?: string; compact?: boolean }) {
  const rf = useReactFlow();
  const { zoom } = useViewport();
  const step = { duration: 200 };
  return (
    <>
      {!compact && <BarButton icon={Minus} name="Zoom out" hint="-" onClick={() => { onManual?.(); rf.zoomOut(step); }} />}
      <button className="tool fb-zoom" aria-label={`Zoom ${Math.round(zoom * 100)}%, back to 100%`} onClick={() => { onManual?.(); rf.zoomTo(1, step); }}>
        {Math.round(zoom * 100)}%{note ? <span className="tip fb-note" role="status">{note}</span> : <span className="tip">Back to 100%</span>}
      </button>
      {!compact && <BarButton icon={Plus} name="Zoom in" hint="+" onClick={() => { onManual?.(); rf.zoomIn(step); }} />}
      <BarButton icon={Maximize} name="Fit" hint="." onClick={onFit} />
    </>
  );
}

/**
 * Room the floating chrome takes at the bottom of a board: a fit leaves this much below the cards, so the bar
 * never covers one.
 */
export function bottomRoom(board: Element | null, fallback = 100) {
  const box = board?.getBoundingClientRect();
  const tops = [...(board?.querySelectorAll('.floatbar') ?? [])].map((el) => el.getBoundingClientRect()).filter((r) => r.height).map((r) => r.top);
  return box && tops.length ? Math.max(60, Math.round(box.bottom - Math.min(...tops) + 24)) : fallback;
}

/** A press on a board ends typing in a field (a note's text, the Claude bar): React Flow keeps the focus from moving there. */
export function blurOnBoard(e: React.PointerEvent) {
  const a = document.activeElement;
  if (a instanceof HTMLElement && a.matches('input, textarea') && !a.contains(e.target as Node) && !(e.target as Element).closest('.item-bar, .floatbar, .studio')) a.blur();
}
