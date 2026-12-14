import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Background, BackgroundVariant, Handle, MiniMap, Panel, Position, ReactFlow, ReactFlowProvider, getNodesBounds, useReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { ArrowDown, ArrowLeft, ArrowUp, GripVertical, Keyboard, ListPlus, Maximize2, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react';
import { AiIcon } from './claudeMark.tsx';
import { BarButton, BarSep, FloatBar, ZoomTools, blurOnBoard, bottomRoom } from './Bar.tsx';
import { PanelTabs, type PanelTab } from './Chat.tsx';
import {
  COLORS, SECTION_NAMES, SECTION_TYPES, UTILITY_NAMES, compact, sitePages, treeLinks,
  type AppEdge, type AppNode, type Section, type SectionType, type StandardPage, type StepData, type StepNode,
} from './model.ts';
import { BOARD_ZOOM, HAND_PAN, useSmoothZoom, zoomKey } from './smoothZoom.ts';
import { KINDS, KindChip } from './nodes.tsx';
import { edgeTypes } from './Edge.tsx';
import { layout } from './flow.ts';
import { PagePreview } from './Feed.tsx';
import { Fires } from './StepEditor.tsx';
import {
  FUNNEL_KINDS, INDUSTRIES, INDUSTRY_IDS, PAGE_KINDS, PROJECTS, PROJECT_IDS, SECTION_ADVICE, WEBSITE_KINDS,
  blueprint, kindLabel, leftOut, libraryPage, nextKinds, standardPages, type IndustryId, type PageKindId, type ProjectId,
} from './library.ts';

/**
 * What the site board shows: whose site (the home's card id), the page open in the panel (a page card's id or a standard
 * page's), and which picker is up (true: sections, 'page': pages).
 */
export type SiteView = { step: string; page: string | null; picker: boolean | 'page' };

// ---------- Section mockups: each type drawn with bars, boxes and pills, in greys only ----------
const I = ({ k = 'b', w, h, s }: { k?: string; w?: number | string; h?: number; s?: CSSProperties }) => <i className={k} style={{ width: w, height: h, ...s }} />;
const times = (n: number, f: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => <div key={i} className="mk-cell">{f(i)}</div>);
const MOCKS: Record<SectionType, ReactNode> = {
  hero: <div className="r f"><div className="c f mid"><I k="b t" w="90%" /><I w="70%" /><I w="50%" /><I k="p" w={12} s={{ marginTop: 2 }} /></div><I k="x" w={16} /></div>,
  features: <div className="r f">{times(3, () => <div className="c mid"><I k="x" w={6} h={6} /><I w="100%" /><I w="60%" /></div>)}</div>,
  testimonials: <div className="r f">{times(2, () => <div className="x c pad"><div className="r"><I k="o" w={5} h={5} /><I w="50%" /></div><I w="100%" /><I w="70%" /></div>)}</div>,
  cta: <div className="c f mid ctr"><I k="b t" w="70%" /><I w="45%" /><I k="p" w={18} h={6} /></div>,
  pricing: <div className="r f">{times(3, (i) => <div className={`x c pad${i === 1 ? ' hi' : ''}`}><I w="50%" /><I k="b t" w="70%" /><I w="100%" /><I w="100%" /></div>)}</div>,
  faq: <div className="c f">{times(3, () => <div className="x r pad mid"><I w="60%" /><span className="f" /><I k="b t" w={3} h={3} /></div>)}</div>,
  form: <div className="x c f pad mid"><I k="b t" w="70%" /><I w="45%" /><div className="r"><I k="x f" h={7} /><I k="p" w={14} h={7} /></div></div>,
  video: <div className="x f ctr-grid"><I k="play" /><I k="b bar" /></div>,
  steps: <div className="c f mid"><div className="r mid">{[0, 1, 2].map((i) => <span key={i} className="r mid f">{i > 0 && <I k="line f" />}<I k="o" w={8} h={8} /></span>)}</div><div className="r"><I k="b f" /><I k="b f" /><I k="b f" /></div></div>,
  stats: <div className="r f">{times(3, () => <div className="x c pad mid ctr"><I k="b t" w="60%" h={6} /><I w="80%" /></div>)}</div>,
  comparison: <div className="g3 f">{Array.from({ length: 9 }, (_, i) => <I key={i} k={`x${i % 3 === 2 ? ' hi' : ''}`} />)}</div>,
  'before-after': <div className="r f">{times(2, (i) => <div className={`x c pad${i ? ' hi' : ''}`}><I k={i ? 'b t' : 'b'} w="60%" /><I w="100%" /><I w="70%" /></div>)}</div>,
  'logo-ticker': <div className="c f mid ctr"><I w="40%" /><div className="r">{[0, 1, 2, 3].map((i) => <I key={i} k="x" w={9} h={6} />)}</div></div>,
  gallery: <div className="g3 f">{Array.from({ length: 6 }, (_, i) => <I key={i} k="x" />)}</div>,
  team: <div className="r f mid">{times(4, () => <div className="c mid ctr"><I k="o" w={9} h={9} /><I w="80%" /></div>)}</div>,
  'blog-list': <div className="c f">{times(3, () => <div className="r mid"><I k="x" w={10} h={7} /><div className="c f"><I w="80%" /><I w="50%" /></div></div>)}</div>,
  contact: <div className="r f"><div className="c f mid"><I k="b t" w="70%" /><I w="100%" /><I w="70%" /></div><div className="c f mid"><I k="x" h={6} /><I k="x" h={6} /><I k="p" w="60%" h={5} /></div></div>,
  countdown: <div className="c f mid"><div className="r ctr">{[0, 1, 2, 3].map((i) => <I key={i} k="x" w={10} h={12} />)}</div><div className="r ctr">{[0, 1, 2, 3].map((i) => <I key={i} w={10} />)}</div></div>,
  banner: <div className="c f mid"><div className="x hi r pad mid"><I k="b f" /><I k="p" w={12} /></div></div>,
  footer: <div className="c f end"><I k="line" w="100%" /><div className="r">{times(4, () => <div className="c"><I k="b t" w="70%" /><I w="100%" h={2} /><I w="60%" h={2} /></div>)}</div></div>,
  custom: <div className="c f mid"><I w="100%" /><I w="75%" /><I w="50%" /></div>,
};

/** A section drawn small: what kind of block it is, at a glance. */
export function SectionMock({ type, big }: { type: SectionType; big?: boolean }) {
  const mock = <div className="mk" aria-hidden="true">{MOCKS[type]}</div>;
  return big ? <div className="mk-big">{mock}</div> : mock;
}

const newId = () => crypto.randomUUID().slice(0, 8);

// ---------- Page cards on the board: fixed width, one 52px row per section, then "+ Add section" ----------
const READABLE = 0.55; // the journey map's floor for automatic fits
const OPEN_ZOOM = 0.7; // the board never opens smaller than this: section names stay readable
const CARD_W = 264;
const ROW = 52;
const STEP = ROW + 6; // a row and the gap under it
const cardHeight = (n: number) => 2 + 24 + 40 + 6 + n * STEP + 28; // the border, the padding, the head, each row, the button
/** The page a card of the board stands for: a page card of the journey map, drawn with its sections. */
type PageData = { d: StepData; root: boolean };
type PageNode = Node<PageData, 'sitePage'>;
/** What a page card can do on the board: add a section to that page, open one of its sections in the panel, move one to another place. */
const CardActions = createContext<{ add: (page: string) => void; open: (page: string, section: string) => void; move: (page: string, from: number, to: number) => void } | null>(null);

const PageCard = memo(function PageCard({ id, data, selected }: NodeProps<PageNode>) {
  const { d, root } = data;
  const sections = d.sections ?? [];
  const act = useContext(CardActions)!;
  const rf = useReactFlow();
  // A section held by its grip: where it started and how far it has gone, in the card's own pixels.
  const [drag, setDrag] = useState<{ from: number; y: number; dy: number } | null>(null);
  const reach = (from: number, dy: number) => Math.max(-from * STEP, Math.min((sections.length - 1 - from) * STEP, dy));
  const to = drag ? drag.from + Math.round(drag.dy / STEP) : -1;
  const drop = () => { if (drag && to !== drag.from) act.move(id, drag.from, to); setDrag(null); };
  // The rows between where it was and where it is step aside by one place.
  const shift = (i: number) => (!drag ? 0 : i === drag.from ? drag.dy : drag.from < i && i <= to ? -STEP : to <= i && i < drag.from ? STEP : 0);
  return (
    <div className={`card site-card${selected ? ' selected' : ''}`} style={{ '--a': COLORS[d.color], height: cardHeight(sections.length) } as CSSProperties}>
      <Handle id="t" type="target" position={Position.Top} isConnectable={false} />
      <Handle id="b" type="source" position={Position.Bottom} isConnectable={false} />
      <div className="card-head">
        <KindChip kind={d.kind} emoji={d.emoji} size={16} />
        <div className="card-name">
          <div className="site-card-title">{d.label || 'Untitled page'}</div>
          <div className="card-kind">{root ? 'Entry page' : kindLabel(d.page?.kind) || KINDS[d.kind].name} · {sections.length} section{sections.length === 1 ? '' : 's'}</div>
        </div>
      </div>
      {sections.map((s, i) => {
        const name = s.title || SECTION_NAMES[s.type];
        return (
          <div key={s.id} className={`sec-row${drag?.from === i ? ' held' : ''}`} style={shift(i) ? { transform: `translateY(${shift(i)}px)` } : undefined}>
            {/* nodrag, nopan: the grip moves the section, not the card or the board. For the keyboard, the panel has Move up and Move down. */}
            <span className="sec-grip nodrag nopan" aria-hidden="true" title="Drag to reorder"
              onPointerDown={(e) => { if (sections.length < 2) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setDrag({ from: i, y: e.clientY, dy: 0 }); }}
              onPointerMove={(e) => { if (drag) setDrag({ ...drag, dy: reach(drag.from, (e.clientY - drag.y) / rf.getZoom()) }); }}
              onPointerUp={drop} onPointerCancel={() => setDrag(null)} onClick={(e) => e.stopPropagation()}>
              <GripVertical size={13} />
            </span>
            <SectionMock type={s.type} />
            <span className="sec-text"><small>{SECTION_NAMES[s.type]}</small><b>{name}</b></span>
            <button className="sec-open nodrag nopan" aria-label={`Open ${name}`} title="Open this section" onClick={(e) => { e.stopPropagation(); act.open(id, s.id); }}><Maximize2 size={12} /></button>
          </div>
        );
      })}
      <button className="sec-add nodrag nopan" onClick={(e) => { e.stopPropagation(); act.add(id); }}><Plus size={13} /> Add section</button>
    </div>
  );
});

// ---------- Standard pages on the board: under the page tree, a divider, then one small card each ----------
const STD_W = 140;
const STD_H = 84;
const STD_GAP = 24;
const DIVIDER_H = 25; // the dashed line, then what it divides off
type StdNode = Node<{ name: string }, 'stdPage'>;
type DividerNode = Node<Record<string, never>, 'stdDivider'>;
const StdCard = memo(function StdCard({ data, selected }: NodeProps<StdNode>) {
  return (
    <div className={`std-card${selected ? ' selected' : ''}`}>
      <span className="std-dots" aria-hidden="true"><i /><i /><i /></span>
      <b>{data.name}</b>
      <small>site-wide</small>
    </div>
  );
});
const Divider = () => <div className="std-divider"><i /><span>Standard pages · on every site</span></div>;
const pageTypes = { sitePage: PageCard, stdPage: StdCard, stdDivider: Divider };

/**
 * The board is a view of the map's own page cards: it reads the cards of one site and writes through the editor's
 * card updates, so undo, redo and the shared map cover it. A page added here is a card on the journey map.
 */
type Props = {
  nodes: AppNode[];
  /** The map's arrows: a page one of them touches always stays on the map (KeepOnMap). */
  edges: AppEdge[];
  view: SiteView;
  setView: (v: SiteView) => void;
  onData: (id: string, patch: Partial<StepData>) => void;
  /** Adds a page card under `parentId` (a library kind arrives with its sections) and returns its id; null when the site is full. */
  onAddPage: (parentId: string, kind?: PageKindId) => string | null;
  onRemovePage: (id: string) => void;
  onStart: (project: ProjectId, industry: IndustryId) => void;
  onBack: () => void;
  /** Where Back leads, as the calendar says it: "the Map", "the Feed". */
  from?: string;
  /** Claude is at work: the library start steps aside. */
  busy: boolean;
  /** The small map, bottom right, as on the journey map: the same Display switch shows it on both. */
  minimap: boolean;
  /** The right panel's tab, as on the journey map: Page (the page picked) or Claude (the same chat). null: it opens only for a page. */
  side: PanelTab | null;
  onSide: (t: PanelTab | null) => void;
  chat: ReactNode;
  /** The "Ask Claude" pill, bottom right. */
  pill: ReactNode;
  undo: { can: boolean; run: () => void };
  redo: { can: boolean; run: () => void };
  onKeys: () => void;
};

export function SiteBoard(props: Props) {
  return <ReactFlowProvider><Board {...props} /></ReactFlowProvider>;
}

function Board({ nodes: cards, edges: arrows, view, setView, onData, onAddPage, onRemovePage, onStart, onBack, from = 'the Map', busy, minimap, side, onSide, chat, pill, undo, redo, onKeys }: Props) {
  // The site's page cards, home first; a page card on its own is a site of one.
  const tree = sitePages(cards, view.step).map((t) => t.node);
  const home = tree[0];
  const d = home.data;
  const site = d.site ?? {};
  // Every site has the four standard pages; the home stores only the ones that were edited.
  const standard = standardPages(home);
  const [openSec, setOpenSec] = useState<string | null>(null);
  // The library a blank site starts from: project type and industry, remembered on the site once started.
  const [lib, setLib] = useState<{ project: ProjectId; industry: IndustryId }>({
    project: PROJECT_IDS.find((x) => x === site.project) ?? 'website', industry: INDUSTRY_IDS.find((x) => x === site.industry) ?? 'general' });
  const [skipStart, setSkipStart] = useState(false);
  const rf = useReactFlow();
  // The board zooms and pans as the journey map does, from the same code (smoothZoom.ts): the eased wheel and pinch, the limits, the buttons that pan, the keys.
  const canvas = useRef<HTMLDivElement>(null);
  useSmoothZoom(canvas, rf, true);

  const { nodes, edges } = useMemo(() => {
    const links = treeLinks(cards).filter((l) => tree.some((n) => n.id === l.target));
    const height = (n: StepNode) => cardHeight(n.data.sections?.length ?? 0);
    const pos = layout(tree.map((n) => ({ id: n.id, w: CARD_W, h: height(n) })), links, 'TB');
    const pages: PageNode[] = tree.map((n) => ({
      id: n.id, type: 'sitePage', position: pos[n.id], width: CARD_W, height: height(n),
      selected: view.page === n.id, draggable: false, connectable: false,
      data: { d: n.data, root: n === home },
    }));
    /*
     * Under the lowest page: a dashed line as wide as the tree, "Standard pages · on every site" under it, then the four
     * standard pages as small cards in a centred row. They are part of the board: they move and zoom with it and count in a fit.
     */
    const left = Math.min(...pages.map((n) => n.position.x)), right = Math.max(...pages.map((n) => n.position.x)) + CARD_W;
    const bottom = Math.max(...pages.map((n) => n.position.y + n.height!));
    const row = standard.length * STD_W + (standard.length - 1) * STD_GAP;
    const wide = Math.max(right - left, row), mid = (left + right) / 2;
    const divider: DividerNode = { id: 'std-divider', type: 'stdDivider', position: { x: mid - wide / 2, y: bottom + 40 }, width: wide, height: DIVIDER_H, data: {}, draggable: false, selectable: false, focusable: false, connectable: false };
    const minis: StdNode[] = standard.map((p, i) => ({
      id: p.id, type: 'stdPage', position: { x: mid - row / 2 + i * (STD_W + STD_GAP), y: bottom + 40 + DIVIDER_H + 24 }, width: STD_W, height: STD_H,
      selected: view.page === p.id, draggable: false, connectable: false, data: { name: UTILITY_NAMES[p.utility] }, ariaLabel: `${p.title}, a standard page of the whole site`,
    }));
    const edges: Edge[] = links.map((l) => ({ id: `${l.source}>${l.target}`, ...l, sourceHandle: 'b', targetHandle: 't', type: 'route', data: { dashed: false, tree: true }, selectable: false, focusable: false }));
    return { nodes: [...pages, divider, ...minis] as Node[], edges };
  }, [cards, view.step, view.page]);
  /** The room a card has on the board: between the head and the floating bar, measured, so nothing ends up under the bar. */
  const room = () => {
    const box = document.querySelector('.site-canvas')?.getBoundingClientRect();
    if (!box || !nodes.length) return null;
    const pad = { top: 80, side: 40, bottom: bottomRoom(document.querySelector('.site-canvas'), 110) };
    return { box, pad, w: box.width - 2 * pad.side, h: box.height - pad.top - pad.bottom };
  };
  /*
   * Fit (the button) shows the whole height of the board: the tree, the divider, the standard pages. Sideways it shows
   * everything when that leaves the cards readable; a site wider than that keeps the page being edited (or the entry
   * page) in the middle. The board opens the same way while that reads (70% or more); a taller site opens at 70% or
   * more on its entry page and the pages right under it, and the rest is a pan away.
   */
  const fitBoard = (duration: number, whole = true) => {
    const r = room();
    if (!r) return;
    const { box, pad, w, h } = r;
    const b = getNodesBounds(nodes);
    const all = Math.max(0.1, Math.min(1, h / b.height, Math.max(w / b.width, READABLE)));
    const top = getNodesBounds(nodes.filter((n) => n.id === home.id || (n.type === 'sitePage' && edges.some((e) => e.source === home.id && e.target === n.id))));
    const reads = whole || all >= OPEN_ZOOM;
    const zoom = reads ? all : Math.min(1, Math.max(OPEN_ZOOM, Math.min(h / top.height, w / top.width)));
    const focus = nodes.find((n) => n.id === view.page && n.type === 'sitePage') ?? nodes[0];
    const centred = pad.side + (w - b.width * zoom) / 2 - b.x * zoom;
    // Wider than the window: the page in focus in the middle, without showing empty board past either end.
    const onFocus = Math.max(box.width - pad.side - (b.x + b.width) * zoom, Math.min(pad.side - b.x * zoom, box.width / 2 - (focus.position.x + CARD_W / 2) * zoom));
    rf.setViewport({ x: b.width * zoom <= w ? centred : onFocus, y: reads ? pad.top + (h - b.height * zoom) / 2 - b.y * zoom : pad.top - b.y * zoom, zoom }, { duration });
  };
  /** Bring a card into view at the zoom the person has: a slide, never a fit. A card larger than the room is left where it is while any of it shows. */
  const reveal = (id: string, duration = 300) => {
    const r = room(), n = nodes.find((x) => x.id === id);
    if (!r || !n) return;
    const v = rf.getViewport();
    const slide = (at: number, size: number, lo: number, hi: number) => (size > hi - lo ? (at > hi || at + size < lo ? lo - at : 0) : at < lo ? lo - at : at + size > hi ? hi - at - size : 0);
    const dx = slide(n.position.x * v.zoom + v.x, n.width! * v.zoom, r.pad.side, r.pad.side + r.w);
    const dy = slide(n.position.y * v.zoom + v.y, n.height! * v.zoom, r.pad.top, r.pad.top + r.h);
    if (dx || dy) rf.setViewport({ x: v.x + dx, y: v.y + dy, zoom: v.zoom }, { duration });
  };
  /*
   * The board opens readable, on the page it was opened for. After that the zoom is the person's: when pages or sections
   * come or go, or the panel opens for a page, the page being edited slides into view; with no page picked, the board
   * shows its opening view again. Typing inside a page, and closing the panel, leave the view alone.
   */
  const shape = tree.map((n) => n.data.sections?.length ?? 0).join();
  const fitted = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => {
      const first = !fitted.current;
      if (first || !view.page) fitBoard(first ? 0 : 300, false);
      if (view.page) reveal(view.page, first ? 0 : 300);
      fitted.current = true;
    }, 40);
    return () => clearTimeout(t);
  }, [shape, rf]);
  useEffect(() => {
    if (!view.page || !fitted.current) return;
    const t = setTimeout(() => reveal(view.page!), 40);
    return () => clearTimeout(t);
  }, [view.page]);

  const zoomKeys = useRef<(e: KeyboardEvent) => void>(() => {});
  zoomKeys.current = (e) => {
    if (view.picker || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
    zoomKey(e, rf, () => fitBoard(300));
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => zoomKeys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // The page open in the panel: a page card of the site, or one of its standard pages.
  const card = tree.find((n) => n.id === view.page);
  const std = card ? undefined : standard.find((p) => p.id === view.page);
  const page = card ? { id: card.id, title: card.data.label, sections: card.data.sections ?? [], url: card.data.url }
    : std ? { id: std.id, title: std.title, sections: std.sections, url: std.url } : null;
  const target = page ?? { id: home.id, title: d.label, sections: d.sections ?? [] };
  /** An edit to a standard page stores it on the home, next to the ones edited before, in their usual order. */
  const setStd = (id: string, patch: Partial<StandardPage>) => {
    const kept = standard.flatMap((p) => (p.id === id ? [{ ...p, ...patch }] : site.standard?.includes(p) ? [p] : []));
    onData(home.id, { site: { ...site, standard: kept } });
  };
  const setSections = (id: string, fn: (s: Section[]) => Section[]) => {
    const n = tree.find((x) => x.id === id);
    if (n) onData(id, { sections: fn(n.data.sections ?? []) });
    else setStd(id, { sections: fn(standard.find((p) => p.id === id)?.sections ?? []) });
  };
  // What a page card does from the board: "+ Add section" opens the picker for that page; the expand icon opens a section in the panel; the grip moves one.
  const cardActions = {
    add: (pageId: string) => setView({ ...view, page: pageId, picker: true }),
    open: (pageId: string, section: string) => { setOpenSec(section); setView({ ...view, page: pageId, picker: false }); if (side === 'claude') onSide('step'); },
    move: (pageId: string, from: number, to: number) => setSections(pageId, (list) => { const l = [...list]; l.splice(to, 0, ...l.splice(from, 1)); return l; }),
  };
  const parentPage = card ?? home;
  /** A page of a library kind arrives with its sections, in the site's industry words; no kind is a blank page. */
  const addPage = (kind?: PageKindId) => {
    const id = onAddPage(parentPage.id, kind);
    if (id) setView({ ...view, page: id, picker: false });
  };
  const showStart = tree.length === 1 && !d.sections?.length && !skipStart && !busy;
  const plan = blueprint(lib.project, lib.industry);
  const addSection = (type: SectionType) => {
    if (target.sections.length >= 40) return;
    const id = newId();
    setSections(target.id, (s) => [...s, { id, type, title: SECTION_NAMES[type] }]);
    setOpenSec(id);
    setView({ ...view, page: target.id, picker: false });
  };
  const removePage = (id: string) => { onRemovePage(id); setView({ ...view, page: null }); };
  // Where a button can go: every page of the site, then its standard pages.
  const targets = [...tree.map((n) => ({ id: n.id, title: n.data.label })), ...standard.map((p) => ({ id: p.id, title: p.title }))];
  const tab: PanelTab = side === 'claude' ? 'claude' : 'step';

  return (
    <div className="site-board">
      <div className="site-canvas" ref={canvas} onPointerDownCapture={blurOnBoard}>
        <CardActions.Provider value={cardActions}>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={pageTypes} edgeTypes={edgeTypes} onInit={() => fitBoard(0, false)}
          onNodeClick={(_, n) => { if (n.type !== 'stdDivider') setView({ ...view, page: n.id }); }} onPaneClick={() => setView({ ...view, page: null })}
          nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} deleteKeyCode={null} panOnDrag={HAND_PAN}
          forceColorMode="dark" {...BOARD_ZOOM} proOptions={{ hideAttribution: true }}>
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.1} color="#2b2b2b" />
          {minimap && <MiniMap position="bottom-right" pannable zoomable maskColor="var(--mask)" nodeColor={(n) => (n.type === 'stdDivider' ? 'transparent' : n.type === 'sitePage' ? COLORS[(n.data as PageData).d.color] : 'var(--muted)')} />}
          <Panel position="bottom-center" className="floatdock">
            <FloatBar label="Site tools">
              <button className="tool fb-step" onClick={() => setView({ ...view, picker: 'page' })} aria-label={`Add a page under ${parentPage.data.label}`}>
                <Plus size={16} strokeWidth={2.1} /> Page<span className="tip">Under {parentPage.data.label || 'this page'}</span>
              </button>
              <button className="tool fb-step" onClick={() => setView({ ...view, page: target.id, picker: true })} aria-label={`Add a section to ${target.title}`}>
                <ListPlus size={16} /> Section<span className="tip">To {target.title || 'this page'}</span>
              </button>
              <BarSep />
              <BarButton icon={Undo2} name="Undo" disabled={!undo.can} onClick={undo.run} />
              <BarButton icon={Redo2} name="Redo" disabled={!redo.can} onClick={redo.run} />
              <BarSep />
              <ZoomTools onFit={() => fitBoard(300)} />
              <BarSep />
              <BarButton icon={Keyboard} name="Shortcuts" label="Keyboard shortcuts" hint="?" onClick={onKeys} />
            </FloatBar>
          </Panel>
        </ReactFlow>
        </CardActions.Provider>

        <div className="site-head">
          <button className="ghost" onClick={onBack}><ArrowLeft size={15} /> Back to {from}</button>
          <span className="site-name">{d.label || 'Untitled page'}</span>
          <span className="num">{tree.length} page{tree.length === 1 ? '' : 's'}</span>
        </div>

        {tab !== 'claude' && pill}
      </div>

      {(page || side) && (
        <aside className={`detail site-detail${tab === 'claude' ? ' on-claude' : ''}`} aria-label="Page details">
          <PanelTabs tab={tab} first="Page" closeLabel="Close page details" onTab={(t) => onSide(t === 'claude' ? t : side && 'step')} onClose={() => { setView({ ...view, page: null }); onSide(null); }} />
          {tab === 'claude' ? chat : !page ? <div className="d-body-scroll"><p className="d-empty">Select a page to edit it.</p></div> : <>
          <div className="d-head">
            <span className="d-kind" style={{ '--a': COLORS[(card ?? home).data.color] } as CSSProperties}>
              <KindChip kind={card ? card.data.kind : 'page'} emoji={card?.data.emoji} size={17} />
              <span className="kind">{card === home ? 'Entry page' : std ? 'Standard page' : KINDS[card!.data.kind].name}</span>
            </span>
          </div>
          <div className="d-body-scroll">
            <textarea className="d-title" rows={1} value={page.title} aria-label="Page title"
              onChange={(e) => (card ? onData(card.id, { label: e.target.value }) : setStd(page.id, { title: e.target.value }))} />
            <section className="site-fields">
              {card && <label>Kind of page
                <select value={card.data.page?.kind ?? ''}
                  onChange={(e) => { const ref = compact({ ...card.data.page, kind: e.target.value || undefined }); onData(card.id, { page: Object.keys(ref).length ? ref : undefined }); }}>
                  <option value="">Not set</option>
                  {/* A kind typed when this was a text field (or sent by Claude) stays as it is, under its own words. */}
                  {card.data.page?.kind && !Object.hasOwn(PAGE_KINDS, card.data.page.kind) && <option value={card.data.page.kind}>{card.data.page.kind}</option>}
                  <optgroup label="Website">{WEBSITE_KINDS.map((k) => <option key={k} value={k}>{PAGE_KINDS[k].label}</option>)}</optgroup>
                  <optgroup label="Funnel">{FUNNEL_KINDS.map((k) => <option key={k} value={k}>{PAGE_KINDS[k].label}</option>)}</optgroup>
                </select>
              </label>}
              {card && <label>What it is for<input value={card.data.note ?? ''} placeholder="What this page must get done" onChange={(e) => onData(card.id, { note: e.target.value || undefined })} /></label>}
              <label>Live address
                <input type="url" value={page.url ?? ''} placeholder="https://… the page, once it is online"
                  onChange={(e) => { const url = e.target.value.trim() || undefined; if (card) onData(card.id, { url }); else setStd(page.id, { url }); }} />
              </label>
              {page.url && /^https?:\/\/\S{3,}/.test(page.url) && <PagePreview url={page.url} />}
            </section>
            <section>
              <h3>Sections <span className="muted">{page.sections.length || ''}</span></h3>
              {!page.sections.length && <p className="d-empty">No sections yet. Add the blocks of this page, top to bottom.</p>}
              {page.sections.map((s, i) => (
                <SectionEditor key={s.id} s={s} first={i === 0} last={i === page.sections.length - 1} open={openSec === s.id} pages={targets}
                  onOpen={() => setOpenSec(openSec === s.id ? null : s.id)}
                  onChange={(patch) => setSections(page.id, (list) => list.map((x) => (x.id === s.id ? { ...x, ...patch } : x)))}
                  onMove={(dir) => setSections(page.id, (list) => { const l = [...list]; [l[i], l[i + dir]] = [l[i + dir], l[i]]; return l; })}
                  onRemove={() => setSections(page.id, (list) => list.filter((x) => x.id !== s.id))} />
              ))}
              <button className="ghost" disabled={page.sections.length >= 40} onClick={() => setView({ ...view, picker: true })}><ListPlus size={14} /> Add a section</button>
            </section>
            {card && <KeepOnMap node={card} nodes={cards} edges={arrows} onData={onData} />}
            {card && <Fires data={card.data} open onChange={(fires) => onData(card.id, { fires })} />}
          </div>
          <div className="d-foot">
            {card === home
              ? <span className="d-empty">The site starts here. Delete this page on the journey map.</span>
              : std ? <span className="d-empty">Every site has this page. It starts from an outline: make it yours.</span>
              : <><span className="spacer" /><button className="ghost danger" onClick={() => removePage(page.id)}><Trash2 size={14} /> Delete page</button></>}
          </div>
          </>}
        </aside>
      )}

      {showStart && (
        <div className="lib-start" role="region" aria-label="Start from a library">
          <h2>Start from a library</h2>
          <p>Pick what you are building and for whom. Every page arrives with its sections, ready to write.</p>
          <div className="lib-projects" role="radiogroup" aria-label="Project type">
            {PROJECT_IDS.map((id) => (
              <button key={id} role="radio" aria-checked={lib.project === id} className={`lib-project${lib.project === id ? ' on' : ''}`} onClick={() => setLib({ ...lib, project: id })}>
                <span className="lib-name"><TreeIcon parents={blueprint(id, lib.industry).map((x) => x.parent)} /><b>{PROJECTS[id].label}</b></span><small>{PROJECTS[id].description}</small>
              </button>
            ))}
          </div>
          <div className="lib-industries" role="radiogroup" aria-label="Industry">
            {INDUSTRY_IDS.map((id) => (
              <button key={id} role="radio" aria-checked={lib.industry === id} className={`tray-chip${lib.industry === id ? ' on' : ''}`} onClick={() => setLib({ ...lib, industry: id })}>{INDUSTRIES[id].label}</button>
            ))}
          </div>
          {INDUSTRIES[lib.industry].note && (INDUSTRIES[lib.industry].short
            ? <details className="lib-note"><summary>{INDUSTRIES[lib.industry].short}</summary><p>{INDUSTRIES[lib.industry].note}</p></details>
            : <p className="lib-note">{INDUSTRIES[lib.industry].note}</p>)}
          <div className="lib-go">
            <span className="num lib-preview">{PAGE_KINDS[plan[0].kind].label}{plan.length > 1 && ` + ${plan.length - 1} page${plan.length > 2 ? 's' : ''}`}, {plan.reduce((n, x) => n + x.sections.length, 0)} sections</span>
            <span className="spacer" />
            <button className="ghost" onClick={() => { setSkipStart(true); onSide('claude'); }}><AiIcon size={14} /> Describe it to Claude</button>
            <button className="ghost" onClick={() => setSkipStart(true)}>Start empty</button>
            <button className="primary" onClick={() => onStart(lib.project, lib.industry)}>Start</button>
          </div>
        </div>
      )}

      {view.picker === 'page' && (
        <div className="modal-back" onClick={() => setView({ ...view, picker: false })}>
          <div className="modal wide site-picker" role="dialog" aria-modal="true" aria-labelledby="page-picker-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="page-picker-title">Add a page under {parentPage.data.label || 'this page'}<span className="spacer" />
              <button className="ghost icon small" aria-label="Close" onClick={() => setView({ ...view, picker: false })}><X size={15} /></button></h2>
            <div className="kind-scroll">
              {([['Suggested', nextKinds(parentPage.data.page?.kind, site.project)], ['Website', WEBSITE_KINDS], ['Funnel', FUNNEL_KINDS]] as const)
                .map(([group, list]) => [group, list.filter((k) => !leftOut(site.industry).includes(k))] as const).filter(([, list]) => list.length).map(([group, list], g) => (
                <section key={group}>
                  <span className="pop-label">{group}</span>
                  <div className="kind-grid">
                    {list.map((k, i) => {
                      const lp = libraryPage(k, site.industry);
                      return (
                        <button key={k} className="kind-tile" autoFocus={!g && !i} onClick={() => addPage(k)}>
                          <b>{lp.title}</b><small>{PAGE_KINDS[k].description}</small>
                          <span className="kind-mocks">{lp.sections.map((x, j) => <span key={j} className="mk-mini"><SectionMock type={x.type} /></span>)}</span>
                        </button>
                      );
                    })}
                    {group === 'Website' && <button className="kind-tile" onClick={() => addPage()}><b>Blank page</b><small>An empty page: add its sections yourself.</small></button>}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}

      {view.picker === true && (
        <div className="modal-back" onClick={() => setView({ ...view, picker: false })}>
          <div className="modal wide site-picker" role="dialog" aria-modal="true" aria-labelledby="picker-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="picker-title">Add a section to {target.title || 'this page'}<span className="spacer" />
              <button className="ghost icon small" aria-label="Close" onClick={() => setView({ ...view, picker: false })}><X size={15} /></button></h2>
            <div className="picker-grid">
              {SECTION_TYPES.filter((t) => !(INDUSTRY_IDS.includes(site.industry as IndustryId) && INDUSTRIES[site.industry as IndustryId].hideSections?.includes(t))).map((t, i) => (
                <button key={t} className="picker-tile" autoFocus={i === 0} onClick={() => addSection(t)}>
                  <SectionMock type={t} big /><span>{SECTION_NAMES[t]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * A page's own switch, in its panel on the map and on the site board: "Keep on the map when the site is folded".
 * On and locked, with the reason, for the page a folded site always shows: its entry page, and a page an arrow touches.
 * A page on its own has no site to fold, and no switch.
 */
export function KeepOnMap({ node, nodes, edges, onData }: { node: StepNode; nodes: AppNode[]; edges: { source: string; target: string }[]; onData: (id: string, patch: Partial<StepData>) => void }) {
  const site = sitePages(nodes, node.id);
  if (site.length < 2) return null;
  const always = site[0].node.id === node.id ? 'Always on: the entry page of a site stays.'
    : edges.some((e) => e.source === node.id || e.target === node.id) ? 'Always on: an arrow touches this page, so it is part of the journey.' : '';
  return (
    <label className={`pop-toggle keep-on-map${always ? ' locked' : ''}`}>
      <span className="pop-text"><b>Keep on the map when the site is folded</b><small>{always || 'Folded, a site shows its entry page, the pages an arrow touches and the pages kept here.'}</small></span>
      <input type="checkbox" className="switch" checked={!!always || !!node.data.page?.keep} disabled={!!always}
        onChange={(e) => onData(node.id, { page: compact({ ...node.data.page, keep: e.target.checked || undefined }) })} />
    </label>
  );
}

/**
 * One section: a row with its mockup, opening to its words (headline, subhead, body, button and where it goes). On the
 * site board it also has its type, its block name and visual notes; `inline` (a step's content) keeps to the words, with
 * `children` (Claude) under them.
 */
export function SectionEditor({ s, first, last, open, pages, onOpen, onChange, onMove, onRemove, inline, typeName, children }: {
  s: Section; first: boolean; last: boolean; open: boolean; pages: { id: string; title: string }[];
  onOpen: () => void; onChange: (patch: Partial<Section>) => void; onMove: (dir: 1 | -1) => void; onRemove: () => void;
  inline?: boolean; typeName?: string /* what the block's type is called where it is not a page's (a form's parts) */; children?: ReactNode;
}) {
  const to = s.cta?.to ?? '';
  const isUrl = to.startsWith('http');
  const setCta = (patch: { text?: string; to?: string }) => {
    const next = { text: s.cta?.text ?? '', ...s.cta, ...patch };
    onChange({ cta: next.text || next.to ? next : undefined });
  };
  return (
    <div className={`sec-edit${open ? ' open' : ''}`}>
      <div className="sec-edit-head">
        <button className="sec-edit-toggle" aria-expanded={open} onClick={onOpen}>
          <SectionMock type={s.type} />
          {/* In a step's own editor a section reads as on the page: its headline, with the subhead under it while it is folded. */}
          <span className="sec-text">
            <small>{typeName ?? SECTION_NAMES[s.type]}{inline && s.headline && s.title && s.title !== SECTION_NAMES[s.type] ? ` · ${s.title}` : ''}</small>
            <b>{(inline && s.headline) || s.title || SECTION_NAMES[s.type]}</b>
            {inline && !open && s.subhead && <span className="sec-sub">{s.subhead}</span>}
            {inline && !open && s.cta?.text && <span className="sec-cta">{s.cta.text}</span>}
          </span>
        </button>
        <button className="ghost icon small" aria-label="Move up" disabled={first} onClick={() => onMove(-1)}><ArrowUp size={13} /></button>
        <button className="ghost icon small" aria-label="Move down" disabled={last} onClick={() => onMove(1)}><ArrowDown size={13} /></button>
        <button className="ghost icon small" aria-label={`Remove ${s.title || SECTION_NAMES[s.type]}`} onClick={onRemove}><X size={13} /></button>
      </div>
      {open && (
        <div className="sec-fields">
          {!inline && <>
            <label>Type
              <select value={s.type} onChange={(e) => onChange({ type: e.target.value as SectionType })}>
                {SECTION_TYPES.map((t) => <option key={t} value={t}>{SECTION_NAMES[t]}</option>)}
              </select>
            </label>
            <label>Block name<input value={s.title} onChange={(e) => onChange({ title: e.target.value })} /></label>
          </>}
          <label>Headline<input autoFocus value={s.headline ?? ''} placeholder="The first thing people read here" onChange={(e) => onChange({ headline: e.target.value || undefined })} /></label>
          <label>Subhead<input value={s.subhead ?? ''} placeholder="The line under it" onChange={(e) => onChange({ subhead: e.target.value || undefined })} /></label>
          <label>Body<textarea rows={inline ? 3 : 4} value={s.copy ?? ''} placeholder="The words of this block" onChange={(e) => onChange({ copy: e.target.value || undefined })} /></label>
          {!inline && <>
            <Advice title="How to write it" tips={SECTION_ADVICE[s.type].copy} />
            <label>Visual notes<textarea rows={2} value={s.visual ?? ''} placeholder="Image, layout, style" onChange={(e) => onChange({ visual: e.target.value || undefined })} /></label>
            <Advice title="How to show it" tips={SECTION_ADVICE[s.type].visual} />
          </>}
          <div className="grid2">
            <label>Button<input value={s.cta?.text ?? ''} placeholder="Button text" onChange={(e) => setCta({ text: e.target.value })} /></label>
            <label>Goes to
              <select value={isUrl ? 'url' : to} onChange={(e) => setCta({ to: e.target.value === 'url' ? 'https://' : e.target.value || undefined })}>
                <option value="">Nowhere yet</option>
                {pages.map((p) => <option key={p.id} value={p.id}>{p.title || 'Untitled page'}</option>)}
                <option value="url">A web address…</option>
              </select>
            </label>
          </div>
          {isUrl && <input type="url" value={to} aria-label="Button address" placeholder="https://…" onChange={(e) => setCta({ to: e.target.value.trim() || undefined })} />}
          {children}
        </div>
      )}
    </div>
  );
}

/** Tips for a section, folded away until asked for. */
const Advice = ({ title, tips }: { title: string; tips: string[] }) => (
  <details className="advice"><summary>{title}</summary><ul>{tips.map((x) => <li key={x}>{x}</li>)}</ul></details>
);

/** A project's page tree drawn tiny: one row of boxes per level. */
function TreeIcon({ parents }: { parents: (number | null)[] }) {
  const depth: number[] = [];
  parents.forEach((p, i) => { depth[i] = p === null ? 0 : depth[p] + 1; });
  const rows: number[] = [];
  for (const d of depth) rows[Math.min(d, 2)] = (rows[Math.min(d, 2)] ?? 0) + 1;
  return <span className="lib-tree" aria-hidden="true">{rows.map((n, r) => <span key={r}>{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>)}</span>;
}
