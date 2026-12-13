import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
// Where share links open when the app runs on this computer, and where its code lives.
const SHARE_BASE = 'https://sitemapstudio.xyz/';
export const REPO_URL = 'https://github.com/alessio-create/sitemap-studio';
const PREVIOUS_KEY = 'sitemap-studio:previous';
import {
  Background, BackgroundVariant, ConnectionMode, ControlButton, Controls, MiniMap, Panel, ReactFlow, ReactFlowProvider, addEdge,
  getNodesBounds, useEdgesState, useNodesInitialized, useNodesState, useReactFlow, useViewport, useViewportStore, type Connection,
} from '@xyflow/react';
import { toPng, toSvg } from 'html-to-image';
import {
  Activity, ArrowDown, History, Rocket, ArrowRight, Check, ChevronDown, Eye, Gauge, ChevronLeft, ChevronRight, Columns3, Copy, CopyPlus, Diamond, Ellipsis, FileImage,
  FileJson, FilePlus2, FolderOpen, GitBranch, Keyboard, LayoutList, Link2, ListChecks, Map as MapIcon, Network,
  PanelsTopLeft, PenTool, Redo2, Route, Rows3, Save, Sparkles, Square, StickyNote, Trash2, Undo2, WandSparkles, X, type LucideIcon,
} from 'lucide-react';
import {
  COLORS, KIND_COLOR, KIND_KEYS, SECTION_NAMES, answerOf, hasSections, makeEdge, rootSections, sanitize, takesContent,
  type AppEdge, type AppNode, type Color, type Comment, type Kind, type MapDoc, type StepData, type StepNode,
} from './model.ts';
import { CardActions, KINDS, KindChip, OrderContext, nodeTypes, pad } from './nodes.tsx';
import { TEMPLATES } from './templates.ts';
import { decodeMap, encodeMap } from './share.ts';
import { toPrompt } from './prompt.ts';
import { arrange, feedOrder, freeSpot, untangle, type Direction } from './flow.ts';
import { useSmoothZoom } from './smoothZoom.ts';
import { PLATFORMS, detectPlatform, platformById, platformOf } from './platforms.ts';
import { StudioError, claudeStatus, drawMap, drawSite, writeStep, writeTodo } from './studio.ts';
import { SectionMock, SiteBoard, type SiteView } from './Site.tsx';
import Feed, { PagePreview } from './Feed.tsx';
import { EXAMPLE_DAYS, EXAMPLE_RATE, EXAMPLE_YES, biggestDrop, simulate } from './sim.ts';
import { SimBar, SimClock, SimDots, resetSim } from './Sim.tsx';
import { simStore } from './simStore.ts';
import { checkMap } from './health.ts';
import Overview, { Peek, healthTone } from './Overview.tsx';

const STORAGE_KEY = 'sitemap-studio:map';
// The touchpoints most maps need; the rest sit behind "More".
const PALETTE: Kind[] = ['start', 'ad', 'social', 'page', 'form', 'email', 'message', 'call', 'booking', 'goal'];
// Number keys add the palette touchpoints in order: 1 = Start ... 0 = Goal.
const KIND_HOTKEY = new Map(PALETTE.map((k, i) => [String((i + 1) % 10), k]));
const hotkeyOf = (k: Kind) => [...KIND_HOTKEY].find(([, v]) => v === k)?.[0];
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
const SHORTCUTS: [string, string][] = [
  ['1 0', 'Add Start, Ad, Social, Page, Form, Email, Message, Call, Booking, Goal (1 to 0)'],
  ['D', 'Add a decision'], ['L', 'Add a lane'], ['N', 'Add a sticky note'],
  ['M F S', 'Map, Feed or Simulate'], ['O', 'Overview and map health'], ['/', 'Ask Claude'], ['Enter', 'Send to Claude; on a selected page, open its site'], ['.', 'Fit the whole map'], ['+ -', 'Zoom in or out'],
  ['Esc', 'Clear the selection; on a site, close the page, then go back'], ['Delete', 'Delete what is selected'],
  [`${MOD} Z`, 'Undo'], [`${MOD} Shift Z`, 'Redo (also ${MOD} Y)'], [`${MOD} Enter`, 'Post a comment'], [`${MOD} D`, 'Duplicate'], [`${MOD} S`, 'Save as .json'], ['?', 'This list'],
];
// The three ways to look at a map: one switch in the middle of the top bar.
const VIEWS = [['map', 'Map', MapIcon, 'M'], ['feed', 'Feed', LayoutList, 'F'], ['sim', 'Simulate', Activity, 'S']] as const;
type View = (typeof VIEWS)[number][0];
const TEMPLATE_ICON: Record<string, LucideIcon> = { system: Network, flow: GitBranch, plan: Columns3, touch: Route, delivery: ListChecks };
const PANEL_TABS = [['flow', 'Flow'], ['sim', 'Simulation'], ['style', 'Style']] as const;
type PanelTab = (typeof PANEL_TABS)[number][0];
// Leave room for the palette (left) and the Claude bar (bottom).
const READABLE = 0.55; // automatic fits never zoom out further: cards stay readable
const PANEL = 380; // the side panel width (.detail in styles.css)
const FIT = { padding: { top: '40px', right: '40px', bottom: '100px', left: '130px' } } as const;
// What can be hidden on the map (Display menu), kept per browser.
const DISPLAY_KEY = 'sitemap-studio:display';
const DISPLAY_ITEMS = [
  ['lanes', 'Lanes', 'Groups around channels or phases'],
  ['notes', 'Sticky notes', 'Your own notes on the canvas'],
  ['numbers', 'Step numbers', 'The order people meet each piece, from the start'],
  ['desc', 'Descriptions', 'The line under each title'],
  ['status', 'Status row', 'Words written and simulation rate'],
  ['labels', 'Arrow labels', 'Yes, No and other labels'],
  ['minimap', 'Minimap', 'The small map, bottom right'],
] as const;
type DisplayKey = (typeof DISPLAY_ITEMS)[number][0];
type Display = Record<DisplayKey, boolean>;
const ALL_SHOWN: Display = { lanes: true, notes: true, numbers: true, desc: true, status: true, labels: true, minimap: true };
function loadDisplay(): Display {
  try { return { ...ALL_SHOWN, ...JSON.parse(localStorage.getItem(DISPLAY_KEY) ?? '{}') }; } catch { return ALL_SHOWN; }
}
// Quick asks for Claude once a step has content.
const QUICK_ASKS = ['Make it shorter', 'Make it more persuasive', 'Add a clear call to action', 'Write 3 variants to choose from'];

function loadSaved(): MapDoc {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) { const d = sanitize(JSON.parse(raw)); return { ...d, nodes: untangle(d.nodes) }; }
  } catch { /* fall through to an empty map: the start screen takes it from there */ }
  return { version: 1, name: 'Untitled map', nodes: [], edges: [] };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map';
const words = (s?: string) => (s ?? '').trim().split(/\s+/).filter(Boolean).length;

function download(href: string, filename: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.click();
}

type Busy = { kind: 'map'; chars: number } | { kind: 'write'; id: string } | { kind: 'todo'; id: string } | { kind: 'site' } | null;

function Editor() {
  const [initial] = useState(loadSaved);
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? '');
  const [goal, setGoal] = useState(initial.goal ?? '');
  const [topic, setTopic] = useState(initial.topic ?? '');
  const [nodes, setNodes, onNodesChange] = useNodesState<AppNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<AppEdge>(initial.edges);
  const [view, setView] = useState<View>('map');
  const simOn = view === 'sim';
  const [tab, setTab] = useState<PanelTab>('flow');
  const [newOpen, setNewOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [display, setDisplay] = useState<Display>(loadDisplay);
  useEffect(() => { localStorage.setItem(DISPLAY_KEY, JSON.stringify(display)); }, [display]);
  const [peek, setPeek] = useState<{ id: string; x: number; y: number } | null>(null);
  const peekTimer = useRef<number | undefined>(undefined);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [ask, setAsk] = useState('');
  // Claude runs through Claude Code on this computer, on the person's own subscription.
  const [claudeOn, setClaudeOn] = useState(() => localStorage.getItem('sitemap-studio:claude') !== 'off');
  const [claude, setClaude] = useState<{ connected: boolean; version?: string; local: boolean } | null>(null);
  const hosted = claude?.local === false;
  useEffect(() => { localStorage.setItem('sitemap-studio:claude', claudeOn ? 'on' : 'off'); }, [claudeOn]);
  useEffect(() => { claudeStatus().then(setClaude); }, []);
  const [moreOpen, setMoreOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const askInput = useRef<HTMLInputElement>(null);
  const [simPeople, setSimPeople] = useState(10000);
  const [simDays, setSimDays] = useState(30);
  const [simSpeed, setSimSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const rf = useReactFlow<AppNode, AppEdge>();
  const canvasRef = useRef<HTMLDivElement>(null);

  const flash = useCallback((msg: string, ms = 3200) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? '' : t)), ms);
  }, []);

  const doc = useCallback((): MapDoc => ({ version: 1, name, description: description || undefined, goal: goal || undefined, topic: topic || undefined, nodes, edges }), [name, description, goal, topic, nodes, edges]);

  const loadDoc = useCallback((d: MapDoc) => {
    setName(d.name);
    setDescription(d.description ?? '');
    setGoal(d.goal ?? '');
    setTopic(d.topic ?? '');
    setNodes(untangle(d.nodes));
    setEdges(d.edges);
    fitSoon.current = true;
  }, [rf, setEdges, setNodes]);

  // A shared link (#m=...) opens straight away on an empty map; over your own map it asks first.
  const [incoming, setIncoming] = useState<MapDoc | null>(null);
  useEffect(() => {
    const code = new URLSearchParams(location.hash.slice(1)).get('m');
    if (!code) return;
    decodeMap(code)
      .then((d) => { if (initial.nodes.length) setIncoming(d); else { loadDoc(d); flash('Opened a shared map'); } })
      .catch(() => flash('This share link is broken'))
      .finally(() => history.replaceState(null, '', location.pathname));
  }, [flash, loadDoc]);

  // Autosave in this browser.
  useEffect(() => {
    const t = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitize(doc()))); } catch { /* storage full or blocked */ }
    }, 400);
    return () => clearTimeout(t);
  }, [doc]);

  // Undo history: a snapshot each time the map settles (selection and hover are not changes).
  const hist = useRef({ past: [] as string[], future: [] as string[], last: '', skip: false });
  const [, setHistoryTick] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      const h = hist.current;
      const snap = JSON.stringify(sanitize({ nodes, edges }));
      if (h.skip) { h.skip = false; h.last = snap; return; }
      if (snap === h.last) return;
      if (h.last) h.past = [...h.past.slice(-99), h.last];
      h.future = [];
      h.last = snap;
      setHistoryTick((n) => n + 1);
    }, 300);
    return () => clearTimeout(t);
  }, [nodes, edges]);
  const travel = useCallback((dir: 'undo' | 'redo') => {
    const h = hist.current;
    const from = dir === 'undo' ? h.past : h.future;
    if (!from.length) return;
    const target = from[from.length - 1];
    if (dir === 'undo') { h.past = h.past.slice(0, -1); h.future = [...h.future, h.last]; }
    else { h.future = h.future.slice(0, -1); h.past = [...h.past, h.last]; }
    h.skip = true;
    h.last = target;
    const d = sanitize(JSON.parse(target));
    setNodes(d.nodes);
    setEdges(d.edges);
    setHistoryTick((n) => n + 1);
  }, [setEdges, setNodes]);

  const duplicate = useCallback(() => {
    const picked = nodes.filter((n) => n.selected);
    if (!picked.length) return;
    const ids = new Map(picked.map((n) => [n.id, crypto.randomUUID().slice(0, 8)]));
    const copies = picked.map((n) => ({ ...n, id: ids.get(n.id)!, position: { x: n.position.x + 40, y: n.position.y + 40 }, selected: true }) as AppNode);
    const inner = edges.filter((e) => ids.has(e.source) && ids.has(e.target)).map((e) => makeEdge({
      source: ids.get(e.source)!, target: ids.get(e.target)!, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle,
      label: typeof e.label === 'string' ? e.label : '', dashed: e.data?.dashed,
    }));
    setNodes((ns) => [...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), ...copies]);
    setEdges((es) => [...es, ...inner]);
  }, [edges, nodes, setEdges, setNodes]);

  // Shared with Claude: the app saves to ~/.sitemap-studio/map.json through the local server and
  // picks up what Claude changes there (MCP server), without moving the view.
  const shared = useRef({ rev: -1, last: '' });
  const applyShared = useCallback((s: { rev: number; by: string; doc: MapDoc }, note?: string) => {
    shared.current.rev = s.rev;
    const d = sanitize(s.doc);
    shared.current.last = JSON.stringify(d);
    setName(d.name);
    setDescription(d.description ?? '');
    setGoal(d.goal ?? '');
    setTopic(d.topic ?? '');
    setNodes(untangle(d.nodes));
    setEdges(d.edges);
    if (note) flash(note);
  }, [flash, setEdges, setNodes]);
  useEffect(() => {
    const H = { 'x-sitemap-studio': '1' };
    let alive = true;
    fetch('/api/map', { headers: H }).then((r) => (r.ok ? r.json() : null)).then((s) => {
      if (!alive || !s) return;
      if (s.rev > 0 && s.doc?.nodes?.length && !location.hash.includes('m=')) {
        applyShared(s);
        fitSoon.current = true;
      } else shared.current.rev = s.rev;
    }).catch(() => {});
    const t = setInterval(() => {
      if (shared.current.rev < 0) return;
      fetch('/api/map', { headers: H }).then((r) => (r.ok ? r.json() : null)).then((s) => {
        if (s && s.rev > shared.current.rev && s.by === 'claude') applyShared(s, 'Claude updated the map');
      }).catch(() => {});
    }, 1500);
    return () => { alive = false; clearInterval(t); };
    // Once per page load: `rf` changes each time the canvas mounts (Feed -> Map), and re-reading the file then
    // replaced what was typed in the last half second (not yet saved there) with the file's older copy.
  }, [applyShared]);
  useEffect(() => {
    if (shared.current.rev < 0) return;
    const t = setTimeout(() => {
      const body = JSON.stringify(sanitize(doc()));
      if (body === shared.current.last) return;
      shared.current.last = body;
      fetch('/api/map', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-sitemap-studio': '1' }, body: JSON.stringify({ doc: JSON.parse(body), baseRev: shared.current.rev }) })
        .then(async (r) => {
          if (r.status === 409) applyShared(await r.json(), 'Claude changed the map meanwhile: showing its version');
          else if (r.ok) shared.current.rev = (await r.json()).rev;
        }).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [doc, applyShared]);

  const order = useMemo(() => feedOrder(nodes, edges), [nodes, edges]);
  const orderMap = useMemo(() => new Map(order.map((id, i) => [id, i + 1])), [order]);

  const health = useMemo(() => checkMap(nodes, edges), [nodes, edges]);
  useSmoothZoom(canvasRef, rf, view !== 'feed');

  // Lay the whole map out left to right or top to bottom (undo brings the old layout back).
  const arrangeMap = (dir: Direction) => {
    const next = arrange(rf.getNodes(), edges, dir);
    setNodes(next.nodes);
    setEdges(next.edges);
    requestAnimationFrame(() => fitToRead(450));
  };

  const onConnect = useCallback((c: Connection) => setEdges((es) => {
    let label: string | undefined;
    if (rf.getNode(c.source)?.type === 'decision') {
      const given = es.filter((e) => e.source === c.source).map((e) => answerOf(e.label));
      label = !given.includes('yes') ? 'Yes' : !given.includes('no') ? 'No' : undefined;
    }
    return addEdge(makeEdge({ ...c, label }), es);
  }), [setEdges, rf]);

  const select = useCallback((id: string | null) => {
    setNodes((ns) => ns.map((n) => (n.selected === (n.id === id) ? n : { ...n, selected: n.id === id })));
    setEdges((es) => es.map((e) => (e.selected ? { ...e, selected: false } : e)));
  }, [setEdges, setNodes]);

  const atFit = useRef(true); // the view shows the whole map, as fitView left it
  const dragging = useRef(false);
  const fitAll = useCallback((duration: number) => { atFit.current = true; rf.fitView({ ...FIT, duration }); }, [rf]);
  /*
   * Automatic fits (opening a map, a template, the side panel) keep cards readable: if the whole map would be
   * smaller than READABLE, show its first pieces in reading order instead. "." still shows everything.
   */
  const fitToRead = useCallback((duration: number) => {
    atFit.current = true;
    const box = document.querySelector('.canvas')?.getBoundingClientRect();
    const all = rf.getNodes().filter((n) => n.type === 'step' || n.type === 'decision');
    if (!box || !all.length) return void rf.fitView({ ...FIT, duration });
    const zoomFor = (ns: typeof all) => { const b = getNodesBounds(ns); return Math.min((box.width - 170) / b.width, (box.height - 140) / b.height); };
    if (zoomFor(all) >= READABLE) return void rf.fitView({ ...FIT, duration });
    const byId = new Map(all.map((n) => [n.id, n]));
    const ordered = feedOrder(rf.getNodes() as AppNode[], rf.getEdges() as AppEdge[]).map((id) => byId.get(id)!).filter(Boolean);
    let k = Math.min(3, ordered.length);
    while (k < ordered.length && zoomFor(ordered.slice(0, k + 1)) >= READABLE) k++;
    rf.fitView({ ...FIT, duration, nodes: ordered.slice(0, k).map((n) => ({ id: n.id })) });
    if (!hinted.current) { hinted.current = true; flash(`Showing the first ${k} of ${ordered.length} pieces, readable. Press . to see the whole map.`); }
  }, [rf, flash]);
  const hinted = useRef(false);
  const fitSoon = useRef(true); // fit as soon as the cards on screen are measured
  const measured = useNodesInitialized();
  useEffect(() => {
    if (measured && fitSoon.current) { fitSoon.current = false; fitToRead(400); }
  }, [measured, fitToRead]);

  const focus = useCallback((id: string) => {
    atFit.current = false;
    select(id);
    setTimeout(() => {
      const n = rf.getNode(id);
      if (n) rf.setCenter(n.position.x + (n.measured?.width ?? 264) / 2, n.position.y + (n.measured?.height ?? 100) / 2, { zoom: Math.max(rf.getZoom(), 0.9), duration: 500 });
    }, 60);
  }, [rf, select]);

  // The detail panel narrows the canvas: keep the clicked piece in view.
  const keepInView = useCallback((id: string) => {
    setTimeout(() => {
      const n = rf.getNode(id);
      const box = document.querySelector('.canvas')?.getBoundingClientRect();
      if (!n || !box) return;
      const w = n.measured?.width ?? 264;
      const h = n.measured?.height ?? 100;
      const tl = rf.flowToScreenPosition(n.position);
      const br = rf.flowToScreenPosition({ x: n.position.x + w, y: n.position.y + h });
      if (tl.x < box.left + 120 || br.x > box.right - 20 || tl.y < box.top || br.y > box.bottom - 90) {
        rf.setCenter(n.position.x + w / 2, n.position.y + h / 2, { zoom: rf.getZoom(), duration: 350 });
      }
    }, 30);
  }, [rf]);

  const patchData = useCallback((id: string, patch: Partial<StepData> & { label?: string; text?: string }) =>
    setNodes((ns) => ns.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...patch } } as AppNode) : n))), [setNodes]);

  // The site board: a page card opens into its website, edited through patchData so undo covers it.
  const [site, setSite] = useState<SiteView | null>(null);
  const siteAsk = useRef<HTMLInputElement>(null);
  const siteStep = site ? nodes.find((n): n is StepNode => n.id === site.step && n.type === 'step' && hasSections(n.data.kind)) : undefined;
  useEffect(() => { if (site && !siteStep) setSite(null); }, [site, siteStep]);
  useEffect(() => { if (view !== 'map') setSite(null); }, [view]);
  const openSite = (id: string) => { onPeekLeave(); setView('map'); setSite({ step: id, page: null, picker: false }); };
  const closeSite = () => { const id = site?.step; setSite(null); if (id) setTimeout(() => focus(id), 60); };

  const addNode = (node: Omit<AppNode, 'id' | 'position'>) => {
    const box = document.querySelector('.canvas')?.getBoundingClientRect();
    const mid = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const c = rf.screenToFlowPosition(mid);
    const center = freeSpot(rf.getNodes() as AppNode[], { x: Math.round((c.x - 132) / 10) * 10, y: Math.round((c.y - 70) / 10) * 10 });
    const id = crypto.randomUUID().slice(0, 8);
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { ...node, id, position: center, selected: true } as AppNode]);
  };

  // The "+" on an email card: the next email of the sequence, right after it in the flow.
  const addNextEmail = useCallback((id: string) => {
    const src = rf.getNode(id);
    if (!src || src.type !== 'step') return;
    const nid = crypto.randomUUID().slice(0, 8);
    const m = /(\d+)\s*$/.exec(src.data.label);
    const label = m ? src.data.label.replace(/(\d+)\s*$/, String(Number(m[1]) + 1)) : `${src.data.label} 2`;
    const next: AppNode = {
      id: nid, type: 'step', selected: true,
      position: { x: src.position.x + (src.measured?.width ?? 264) + 60, y: src.position.y },
      data: { label, kind: 'email', color: src.data.color, note: src.data.note },
    };
    setNodes((ns) => untangle([...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), next]));
    setEdges((es) => [
      ...es.map((e) => (e.source === id && !e.data?.dashed ? makeEdge({ id: e.id, source: nid, target: e.target, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle, label: typeof e.label === 'string' ? e.label : '', dashed: false }) : e)),
      makeEdge({ source: id, target: nid, sourceHandle: 'r', targetHandle: 'l' }),
    ]);
  }, [rf, setEdges, setNodes]);
  const cardActions = useMemo(() => ({ addNextEmail }), [addNextEmail]);

  const addStep = (k: Kind) => addNode({ type: 'step', data: { label: KINDS[k].name, kind: k, color: KIND_COLOR[k] } });

  const keepPrevious = () => { if (nodes.length) try { localStorage.setItem(PREVIOUS_KEY, JSON.stringify(sanitize(doc()))); } catch { /* storage full */ } };
  const confirmReplace = () => {
    if (nodes.length === 0) return true;
    if (!confirm('Replace the current map? It stays one click away: Map menu, "Bring back the previous map".')) return false;
    keepPrevious();
    return true;
  };
  const previous = (() => { try { const raw = localStorage.getItem(PREVIOUS_KEY); return raw ? sanitize(JSON.parse(raw)) : null; } catch { return null; } })();
  const bringBack = () => {
    if (!previous) return;
    keepPrevious();
    setView('map');
    loadDoc(previous);
  };
  const openIncoming = () => {
    if (!incoming) return;
    keepPrevious();
    setView('map');
    loadDoc(incoming);
    setIncoming(null);
    flash('Opened the shared map. Yours is in the Map menu.');
  };

  const openTemplate = (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id);
    if (t && confirmReplace()) { setView('map'); loadDoc(t.build()); }
  };

  const saveFile = () => {
    const blob = new Blob([JSON.stringify(sanitize(doc()), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    download(url, `${slug(name)}.json`);
    URL.revokeObjectURL(url);
  };

  const openFile = async (file: File | undefined) => {
    if (!file || !confirmReplace()) return;
    try { loadDoc(sanitize(JSON.parse(await file.text()))); } catch (err) { flash(err instanceof Error ? err.message : 'Could not open this file'); }
  };

  const exportImage = async (format: 'png' | 'svg') => {
    if (view === 'feed') setView('map');
    await new Promise((r) => requestAnimationFrame(r));
    const all = rf.getNodes();
    const el = document.querySelector<HTMLElement>('.react-flow__viewport');
    if (!all.length || !el) return;
    select(null);
    await new Promise((r) => requestAnimationFrame(r));
    const b = getNodesBounds(all);
    const pad = 64;
    const width = Math.ceil(b.width + pad * 2);
    const height = Math.ceil(b.height + pad * 2);
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    const options = {
      backgroundColor: bg, width, height, pixelRatio: 2,
      style: { width: `${width}px`, height: `${height}px`, transform: `translate(${pad - b.x}px, ${pad - b.y}px) scale(1)` },
    };
    download(format === 'png' ? await toPng(el, options) : await toSvg(el, options), `${slug(name)}.${format}`);
  };

  // The pages of the map, with sections and copy, as a prompt to paste into a vibe-coding tool.
  const copyPrompt = async () => {
    const text = toPrompt(doc(), order);
    if (!text) return flash('Add a page or a form first: the prompt describes the pages to build.');
    try { await navigator.clipboard.writeText(text); flash('Prompt copied: paste it into Lovable, v0, Bolt or Cursor.'); } catch { prompt('Copy this prompt', text); }
  };

  const share = async () => {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const url = `${local ? SHARE_BASE : location.origin + location.pathname}#m=${await encodeMap(doc())}`;
    try { await navigator.clipboard.writeText(url); flash('Link copied: it holds the whole map'); } catch { prompt('Copy this link', url); }
  };

  // ---------- Keyboard ----------
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    const typing = el.closest('input, textarea, select, [contenteditable="true"]');
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 's') { e.preventDefault(); saveFile(); return; }
    if (typing) { if (e.key === 'Escape') (el as HTMLElement).blur(); return; }
    if (mod && k === 'z') { e.preventDefault(); travel(e.shiftKey ? 'redo' : 'undo'); return; }
    if (mod && k === 'y') { e.preventDefault(); travel('redo'); return; }
    if (mod && k === 'd') { e.preventDefault(); duplicate(); return; }
    if (mod || e.altKey) return;
    if (site) {
      if (e.key === 'Escape') { if (keysOpen) setKeysOpen(false); else if (site.picker) setSite({ ...site, picker: false }); else if (site.page) setSite({ ...site, page: null }); else closeSite(); return; }
      if (e.key === '/') { e.preventDefault(); siteAsk.current?.focus(); return; }
      if (e.key === '?') { setKeysOpen((o) => !o); return; }
      if (k === 'f') return setView('feed');
      if (k === 's') return setView('sim');
      return; // the journey's shortcuts would act on the map behind the board
    }
    if (e.key === 'Enter' && view === 'map' && node?.type === 'step' && hasSections(node.data.kind) && !el.closest('button, a')) return openSite(node.id);
    if (e.key === 'Escape') { setKeysOpen(false); setMoreOpen(false); select(null); return; }
    if (e.key === '?') { setKeysOpen((o) => !o); return; }
    if (e.key === '/') { e.preventDefault(); askInput.current?.focus(); return; }
    if (k === 'm') return setView('map');
    if (k === 'f') return setView('feed');
    if (k === 's') return setView('sim');
    if (k === 'o') return setOverviewOpen((o) => !o);
    if (view === 'feed') return;
    if (e.key === '.') return void fitAll(400);
    if (e.key === '+' || e.key === '=') { atFit.current = false; return void rf.zoomIn({ duration: 200 }); }
    if (e.key === '-' || e.key === '_') { atFit.current = false; return void rf.zoomOut({ duration: 200 }); }
    if (KIND_HOTKEY.has(e.key)) return addStep(KIND_HOTKEY.get(e.key)!);
    if (k === 'd') return addNode({ type: 'decision', data: { label: 'Yes or no?' } });
    if (k === 'l') return addNode({ type: 'lane', width: 480, height: 220, zIndex: -1, data: { label: 'Lane', color: 'gray' } });
    if (k === 'n') return addNode({ type: 'note', width: 200, data: { text: '' } });
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // ---------- Studio (Claude) ----------
  const needKey = () => {
    if (hosted) { flash('Claude works when you run Sitemap Studio on your computer: see the README.'); return true; }
    if (!claudeOn) { flash('Claude is off: turn it on in the bar at the bottom.'); return true; }
    if (claude && !claude.connected) { flash('Claude Code is not set up on this computer: install it, sign in with "claude", then reload.'); return true; }
    return false;
  };

  const stop = () => abort.current?.abort();

  // Three instructions for one step, from the map's goal and topic.
  const runTodo = async (id: string) => {
    if (needKey() || busy) return;
    if (!goal && !topic) flash('Tip: set the goal and topic in the Map menu, so the instructions serve them.');
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ kind: 'todo', id });
    try {
      patchData(id, { todo: await writeTodo(doc(), id, ctrl.signal) });
    } catch (err) {
      if (!ctrl.signal.aborted) flash(err instanceof StudioError ? err.message : 'Something went wrong while writing.');
    } finally {
      setBusy(null);
    }
  };

  const runWrite = async (id: string, instruction = '') => {
    if (needKey() || busy) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ kind: 'write', id });
    try {
      await writeStep(doc(), id, instruction, ctrl.signal, (full) => patchData(id, { body: full }));
      return true;
    } catch (err) {
      flash(err instanceof StudioError ? err.message : 'Something went wrong while writing.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const writeAll = async () => {
    const todo = order.filter((id) => { const n = nodes.find((x) => x.id === id); return n?.type === 'step' && takesContent(n.data.kind) && !n.data.body; });
    if (!todo.length) return flash(order.length ? 'Every step already has content.' : 'No steps yet: add some first.');
    if (needKey() || !confirm(`Let Claude write ${todo.length} pieces, one after another? It uses your Claude subscription.`)) return;
    for (const id of todo) {
      document.getElementById(`feed-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (!(await runWrite(id))) break;
    }
  };

  // fresh = draw a new map from the words; otherwise Claude changes the current one.
  const runMap = async (prompt: string, fresh: boolean) => {
    const change = !fresh;
    if (needKey() || busy || (fresh && !confirmReplace())) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ kind: 'map', chars: 0 });
    try {
      const d = await drawMap(prompt, change ? doc() : null, ctrl.signal, (chars) => setBusy({ kind: 'map', chars }));
      if (view === 'feed') setView('map');
      loadDoc(d);
      setAsk('');
      flash(change ? 'Map updated' : 'Map drawn');
    } catch (err) {
      flash(err instanceof StudioError ? err.message : 'Something went wrong while drawing.');
    } finally {
      setBusy(null);
    }
  };

  // Claude plans the website behind the open page card.
  const runSite = async (prompt: string) => {
    if (!site || needKey() || busy) return false;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ kind: 'site' });
    try {
      patchData(site.step, { site: await drawSite(doc(), site.step, prompt, ctrl.signal) });
      flash('Site planned: undo brings the previous one back');
      return true;
    } catch (err) {
      if (!ctrl.signal.aborted) flash(err instanceof StudioError ? err.message : 'Something went wrong while planning.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const selectedNodes = nodes.filter((n) => n.selected);
  const selectedEdges = edges.filter((e) => e.selected);
  const node = selectedNodes.length === 1 && selectedEdges.length === 0 ? selectedNodes[0] : null;
  const edge = selectedEdges.length === 1 && selectedNodes.length === 0 ? selectedEdges[0] : null;
  const writeTarget = view !== 'feed' && node?.type === 'step' && takesContent(node.data.kind) ? node : null;

  const submitAsk = async () => {
    const text = ask.trim();
    if (writeTarget) { if (text && await runWrite(writeTarget.id, text)) setAsk(''); return; }
    if (text) runMap(text, order.length === 0);
  };

  // ---------- Path highlight: the selected piece, what leads to it and where it goes ----------
  const focusId = node && (node.type === 'step' || node.type === 'decision') ? node.id : null;
  const simKey = JSON.stringify([
    nodes.map((n) => (n.type === 'step' ? [n.id, n.data.kind, n.data.rate, n.data.days] : n.type === 'decision' ? [n.id, n.data.rate] : 0)),
    edges.map((e) => [e.source, e.target, e.label, e.data?.dashed]),
  ]);
  const simResult = useMemo(() => (simOn && health.path ? simulate(nodes, edges, { people: simPeople, days: simDays }) : null), [simOn, simKey, simPeople, simDays, health.path]);
  useEffect(() => { setPlaying(false); resetSim(simResult); }, [simResult]);
  const simEnd = useCallback(() => {
    setPlaying(false);
    const r = simResult;
    if (!r) return;
    const pct = r.entered ? (r.converted / r.entered) * 100 : 0;
    const drop = biggestDrop(r);
    const at = drop && nodes.find((n) => n.id === drop.id);
    const where = at && (at.type === 'step' || at.type === 'decision')
      ? ` Most people leave at "${at.data.label.replace(/\s+/g, ' ')}": ${drop!.left.toLocaleString()} of the ${drop!.reached.toLocaleString()} who got there.` : '';
    flash(`${r.converted.toLocaleString()} of ${r.entered.toLocaleString()} converted (${pct < 1 ? pct.toFixed(2) : pct.toFixed(1)}%)${r.medianDays !== null ? `, typically in ${Math.max(1, Math.round(r.medianDays))} days` : ''}.${where}`, 8000);
  }, [simResult, flash, nodes]);
  const colorOfPiece = useCallback((id: string) => {
    const n = nodes.find((x) => x.id === id);
    return n?.type === 'step' ? COLORS[n.data.color] : COLORS.yellow;
  }, [nodes]);

  // Arrows take the color of the piece they leave; Yes / No labels become colored pills.
  const { shownNodes, shownEdges } = useMemo(() => {
    const near = new Set(focusId ? [focusId] : []);
    const lit = new Set<string>();
    if (focusId) {
      for (const e of edges) {
        if (e.source === focusId || e.target === focusId) { lit.add(e.id); near.add(e.source); near.add(e.target); }
      }
    }
    const tone = (label: unknown) => ({ yes: COLORS.green, no: COLORS.red, null: null })[String(answerOf(label)) as 'yes' | 'no' | 'null'];
    const nameOf = (id: string) => {
      const n = nodes.find((x) => x.id === id);
      return n && (n.type === 'step' || n.type === 'decision') ? n.data.label.replace(/\s+/g, ' ') : 'a piece';
    };
    const shownEdges = edges.map((e) => {
      const on = lit.has(e.id);
      const stroke = on ? '#e6e6e6' : '#3d3d3d';
      const t = tone(e.label);
      return {
        ...e,
        // On the canvas a label is a short tag; the full text stays in the panel and the spoken name.
        label: display.labels ? (typeof e.label === 'string' && e.label.length > 24 ? e.label.slice(0, 23).trimEnd() + '…' : e.label) : undefined,
        ariaLabel: `Arrow from ${nameOf(e.source)} to ${nameOf(e.target)}${e.label ? `, ${e.label}` : ''}`,
        className: focusId ? (on ? 'lit' : 'dim') : undefined,
        animated: on || undefined,
        style: { ...e.style, stroke },
        markerEnd: { type: 'arrowclosed' as const, width: 16, height: 16, color: stroke },
        labelBgPadding: [7, 4] as [number, number],
        labelBgBorderRadius: 6,
        labelStyle: t ? { fill: t } : undefined,
        // Solid background: the arrow never shows through the text.
        labelBgStyle: t ? { fill: 'var(--surface)', stroke: `${t}80` } : { fill: 'var(--surface)' },
      };
    });
    shownEdges.sort((a, b) => Number(lit.has(a.id)) - Number(lit.has(b.id)));
    const hide = (n: AppNode) => ((n.type === 'lane' && !display.lanes) || (n.type === 'note' && !display.notes) ? { ...n, hidden: true } : n);
    const total = order.length;
    const spoken = (n: AppNode): AppNode => {
      const at = orderMap.get(n.id);
      const place = at ? `Step ${pad(at)} of ${total}, ` : '';
      if (n.type === 'step') {
        const brand = platformOf(n.data)?.name;
        const state = n.data.kind === 'task' ? (n.data.done ? ', done' : ', not done') : !takesContent(n.data.kind) ? '' : n.data.body ? ', written' : ', to write';
        return { ...n, ariaLabel: `${place}${KINDS[n.data.kind].name}${brand ? ` on ${brand}` : ''}: ${n.data.label.replace(/\s+/g, ' ')}${state}` };
      }
      if (n.type === 'decision') return { ...n, ariaLabel: `${place}Decision: ${n.data.label}` };
      return n;
    };
    const lit2 = focusId ? nodes.map((n) => (near.has(n.id) || n.type === 'lane' || n.type === 'note' ? n : { ...n, className: 'dim' })) : nodes;
    const named = lit2.map(spoken).sort((a, b) => (orderMap.get(a.id) ?? 1e9) - (orderMap.get(b.id) ?? 1e9));
    return { shownNodes: display.lanes && display.notes ? named : named.map(hide), shownEdges };
  }, [focusId, nodes, edges, display, order, orderMap]);

  // Hover preview, after a short pause so moving across the map stays calm.
  const panelOpen = view !== 'feed' && !site && (!!node || !!edge || overviewOpen);
  /*
   * The side panel takes 380px from the canvas when it opens. If the whole map was on screen, it is fitted
   * again into the space left. If you had zoomed in, your zoom stays and the view slides by half the panel, so what
   * was in the middle stays in the middle. Never while a card is being dragged: then it waits for the drop.
   */
  const panelWas = useRef(panelOpen);
  const pendingShift = useRef(0);
  const recenter = (shift: number) => {
    if (atFit.current) { fitPending.current = true; return; } // done once React Flow has the new width, below
    const vp = rf.getViewport();
    rf.setViewport({ ...vp, x: vp.x + shift });
  };
  const fitPending = useRef(false);
  const flowWidth = useViewportStore((st) => st.width);
  useEffect(() => {
    if (fitPending.current) { fitPending.current = false; fitToRead(300); }
  }, [flowWidth, fitToRead]);
  useLayoutEffect(() => {
    if (panelWas.current === panelOpen) return;
    panelWas.current = panelOpen;
    const shift = panelOpen ? -PANEL / 2 : PANEL / 2;
    if (dragging.current) pendingShift.current += shift;
    else recenter(shift);
  });
  const onPeekEnter = (e: React.MouseEvent, n: AppNode) => {
    if (n.type !== 'step' && n.type !== 'decision') return;
    window.clearTimeout(peekTimer.current);
    const el = (e.target as HTMLElement).closest('.react-flow__node');
    peekTimer.current = window.setTimeout(() => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const room = window.innerWidth - (panelOpen ? PANEL : 0);
      const x = r.right + 330 < room ? r.right + 14 : Math.max(8, r.left - 314);
      const y = Math.min(Math.max(64, r.top - 6), window.innerHeight - 300);
      setPeek({ id: n.id, x, y });
    }, 320);
  };
  const onPeekLeave = () => { window.clearTimeout(peekTimer.current); setPeek(null); };

  // Previous / next piece in reading order, for the panel arrows.
  const step = (dir: 1 | -1) => {
    if (!node) return;
    const i = order.indexOf(node.id);
    const next = order[i + dir];
    if (next) focus(next);
  };
  const copyBody = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { flash('Could not copy'); }
  };

  const templateInfo = useMemo(() => TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.build().description ?? '' })), []);
  const newBlank = () => {
    if (!confirmReplace()) return;
    if (view === 'feed') setView('map');
    loadDoc({ version: 1, name: 'Untitled map', nodes: [], edges: [] });
  };
  const decisionTab: PanelTab = tab === 'sim' ? 'sim' : 'flow';

  return (
    <OrderContext.Provider value={orderMap}>
    <CardActions.Provider value={cardActions}>
      <div className="app">
        <header className="bar">
          <div className="bar-left">
            <span className="brand" title="Sitemap Studio"><Logo /></span>
            <span className="crumb">/</span>
            <Popover className="map-menu" label={<><span className="map-name">{name || 'Untitled map'}</span><ChevronDown size={14} /></>}>
              {(close) => (
                <>
                  <div className="pop-section">
                    <div className="pop-label">This map</div>
                    <input className="pop-name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Map name" />
                    <textarea className="pop-desc" rows={2} value={description} placeholder="What this map is for, in a sentence or two."
                      onChange={(e) => setDescription(e.target.value)} aria-label="Map description" />
                    <label className="pop-brief"><span>Goal</span><input value={goal} placeholder="The outcome this journey is for" onChange={(e) => setGoal(e.target.value)} /></label>
                    <label className="pop-brief"><span>Topic</span><input value={topic} placeholder="What it is about, and for whom" onChange={(e) => setTopic(e.target.value)} /></label>
                    <div className="pop-meta">{health.stats.pieces} pieces · {health.stats.decisions} decisions · {health.content.written} written</div>
                  </div>
                  <div className="pop-section">
                    {previous && (
                      <button className="pop-item" onClick={() => { close(); bringBack(); }}>
                        <span className="pop-icon"><History size={16} /></span>
                        <span className="pop-text"><b>Bring back the previous map</b><small>{previous.name}: the map you had before this one</small></span>
                      </button>
                    )}
                    <div className="pop-label">New map</div>
                    <button className="pop-item" onClick={() => { close(); newBlank(); }}>
                      <span className="pop-icon"><FilePlus2 size={16} /></span>
                      <span className="pop-text"><b>Blank map</b><small>Start from an empty canvas</small></span>
                    </button>
                    <button className="pop-item" onClick={() => { close(); setNewOpen(true); }}>
                      <span className="pop-icon claude"><WandSparkles size={16} /></span>
                      <span className="pop-text"><b>Describe it to Claude</b><small>Claude draws the map from your words</small></span>
                    </button>
                    <div className="pop-label sub">From a template</div>
                    {templateInfo.map((t) => {
                      const Icon = TEMPLATE_ICON[t.id] ?? Network;
                      return (
                        <button key={t.id} className="pop-item" onClick={() => { close(); openTemplate(t.id); }}>
                          <span className="pop-icon"><Icon size={16} /></span>
                          <span className="pop-text"><b>{t.name}</b><small>{t.description}</small></span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="pop-section pop-row">
                    <button className="pop-item compact" onClick={() => { close(); fileInput.current?.click(); }}><FolderOpen size={15} /> Open .json</button>
                    <button className="pop-item compact" onClick={() => { close(); saveFile(); }}><Save size={15} /> Save .json <kbd>{MOD} S</kbd></button>
                  </div>
                </>
              )}
            </Popover>
          </div>

          <div className="seg views" role="tablist" aria-label="View">
            {VIEWS.map(([v, label, Icon, key]) => (
              <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} title={`${label} (${key})`} onClick={() => setView(v)}>
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>

          <div className="bar-right">
            <button className={`health-pill${overviewOpen ? ' on' : ''}`} style={{ '--a': healthTone(health) } as React.CSSProperties}
              onClick={() => setOverviewOpen(!overviewOpen)} title={health.score === null ? "Overview (O)" : `Structure ${health.score} / 100 · Content ${health.content.written} of ${health.content.total} steps written (O)`}>
              <Gauge size={15} /> {health.score === null ? 'Overview' : <><span className="pill-word">Structure </span><span className="pill-short">Health </span><b>{health.score}</b>{health.content.total > 0 && <><span className="pill-sep">·</span><span className="pill-word">Content </span><b>{health.content.written}/{health.content.total}</b><span className="pill-short"> written</span></>}</>}
            </button>
            <Popover align="right" className="display-menu" label={<><Eye size={15} /> Display <ChevronDown size={13} /></>}>
              {(close) => (
                <>
                <div className="pop-section">
                  <div className="pop-label">On the map</div>
                  {DISPLAY_ITEMS.map(([k, label, hint]) => (
                    <label key={k} className="pop-toggle">
                      <span className="pop-text"><b>{label}</b><small>{hint}</small></span>
                      <input type="checkbox" className="switch" checked={display[k]} onChange={(e) => setDisplay({ ...display, [k]: e.target.checked })} />
                    </label>
                  ))}
                </div>
                </>
              )}
            </Popover>
            <Popover align="right" label={<><FileImage size={15} /> Export <ChevronDown size={13} /></>}>
              {(close) => (
                <div className="pop-section">
                  <button className="pop-item compact" onClick={() => { close(); copyPrompt(); }}><Sparkles size={15} /> Copy as prompt <small>Lovable, v0, Bolt…</small></button>
                  <button className="pop-item compact" onClick={() => { close(); exportImage('png'); }}><FileImage size={15} /> Image <small>PNG, 2x</small></button>
                  <button className="pop-item compact" onClick={() => { close(); exportImage('svg'); }}><PenTool size={15} /> Vector <small>SVG</small></button>
                  <button className="pop-item compact" onClick={() => { close(); saveFile(); }}><FileJson size={15} /> Map file <small>.json</small></button>
                </div>
              )}
            </Popover>
            <button className="primary" onClick={share}><Link2 size={15} /> Share</button>
          </div>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden
            onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ''; }} />
        </header>

        <main className={`main${panelOpen ? ' has-detail' : ''}`}>
          {view !== 'feed' ? (
            <div ref={canvasRef} onWheelCapture={() => { atFit.current = false; }} className={`canvas${display.numbers ? '' : ' no-num'}${display.desc ? '' : ' no-desc'}${display.status ? '' : ' no-status'}`}>
              <ReactFlow
                nodes={shownNodes} edges={shownEdges} nodeTypes={nodeTypes} edgesFocusable={false}
                onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
                onNodeClick={(_, n) => { onPeekLeave(); keepInView(n.id); }}
                onNodeDoubleClick={(_, n) => { if (n.type === 'step' && hasSections(n.data.kind)) openSite(n.id); }}
                onNodeMouseEnter={onPeekEnter} onNodeMouseLeave={onPeekLeave} onMoveStart={(e) => { onPeekLeave(); if (e) atFit.current = false; }}
                onNodeDragStart={() => { onPeekLeave(); dragging.current = true; }}
                onNodeDragStop={() => { dragging.current = false; if (pendingShift.current) { const sh = pendingShift.current; pendingShift.current = 0; recenter(sh); } }}
                zoomOnScroll={false}
                connectionMode={ConnectionMode.Loose} deleteKeyCode={['Backspace', 'Delete']}
                forceColorMode="dark" minZoom={0.1} maxZoom={2}
                snapToGrid snapGrid={[10, 10]} proOptions={{ hideAttribution: true }}
              >
                <Background variant={BackgroundVariant.Dots} gap={20} size={1.1} color="#2b2b2b" />
                <GroupNames nodes={shownNodes} />
                <Controls position="top-right" showInteractive={false} fitViewOptions={FIT}
                  onFitView={() => { atFit.current = true; }} onZoomIn={() => { atFit.current = false; }} onZoomOut={() => { atFit.current = false; }}>
                  <ControlButton onClick={() => arrangeMap('LR')} title="Arrange left to right" aria-label="Arrange left to right"><ArrowRight /></ControlButton>
                  <ControlButton onClick={() => arrangeMap('TB')} title="Arrange top to bottom" aria-label="Arrange top to bottom"><ArrowDown /></ControlButton>
                </Controls>
                {display.minimap && (
                  <MiniMap position="bottom-right" pannable zoomable maskColor="var(--mask)"
                    nodeColor={(n) => (n.type === 'step' || n.type === 'lane' ? COLORS[(n.data as { color: Color }).color] : 'var(--muted)')} />
                )}
                {simOn && simResult && (
                  <>
                    <SimClock result={simResult} days={simDays} playing={playing} speed={simSpeed} onEnd={simEnd} />
                    <SimDots result={simResult} days={simDays} colorOf={colorOfPiece} />
                  </>
                )}

                <Panel position="center-left" className="palette" aria-label="Add a piece">
                  {PALETTE.map((k) => (
                    <Tool key={k} icon={KINDS[k].icon} name={KINDS[k].name} label={`Add ${KINDS[k].name}`} hint={hotkeyOf(k)}
                      color={COLORS[KIND_COLOR[k]]} onClick={() => addStep(k)} />
                  ))}
                  <Tool icon={Ellipsis} name="All touchpoints" label="More touchpoints" active={moreOpen} onClick={() => setMoreOpen(!moreOpen)} />
                  {moreOpen && (
                    <div className="more" role="menu">
                      {KIND_KEYS.map((k) => (
                        <button key={k} role="menuitem" style={{ '--a': COLORS[KIND_COLOR[k]] } as React.CSSProperties} onClick={() => { addStep(k); setMoreOpen(false); }}>
                          <KindChip kind={k} size={14} /> {KINDS[k].name}
                        </button>
                      ))}
                    </div>
                  )}
                  <hr />
                  <Tool icon={Diamond} name="Decision" label="Add decision" hint="D" color={COLORS.yellow} onClick={() => addNode({ type: 'decision', data: { label: 'Yes or no?' } })} />
                  <Tool icon={Rows3} name="Lane" label="Add lane" hint="L" onClick={() => addNode({ type: 'lane', width: 480, height: 220, zIndex: -1, data: { label: 'Lane', color: 'gray' } })} />
                  <Tool icon={StickyNote} name="Sticky note" label="Add sticky note" hint="N" color={COLORS.yellow} onClick={() => addNode({ type: 'note', width: 200, data: { text: '' } })} />
                  <hr />
                  <Tool icon={Undo2} name="Undo" hint={`${MOD} Z`} disabled={!hist.current.past.length} onClick={() => travel('undo')} />
                  <Tool icon={Redo2} name="Redo" hint={`${MOD} ⇧ Z`} disabled={!hist.current.future.length} onClick={() => travel('redo')} />
                  <Tool icon={Keyboard} name="Shortcuts" label="Keyboard shortcuts" hint="?" active={keysOpen} onClick={() => setKeysOpen(!keysOpen)} />
                </Panel>
              </ReactFlow>
            </div>
          ) : (
            <Feed nodes={nodes} edges={edges} order={order} writing={busy?.kind === 'write' ? busy.id : null}
              header={
                <div className="feed-head">
                  <div className="overview">
                    <input className="ov-title" value={name} onChange={(e) => setName(e.target.value)} aria-label="Map name" />
                    <textarea className="ov-desc" rows={2} value={description} placeholder="What this map is for, in a sentence or two."
                      onChange={(e) => setDescription(e.target.value)} aria-label="Map description" />
                    <div className="feed-brief">
                      <label><span>Goal</span><input value={goal} placeholder="The outcome this journey is for" onChange={(e) => setGoal(e.target.value)} /></label>
                      <label><span>Topic</span><input value={topic} placeholder="What it is about, and for whom" onChange={(e) => setTopic(e.target.value)} /></label>
                    </div>
                  </div>
                  <button className="primary" disabled={!!busy} onClick={writeAll}><Sparkles size={15} /> Write all with Claude</button>
                </div>
              }
              onData={patchData} onWrite={(id) => runWrite(id)} onStop={stop}
              onOpenInMap={(id) => { setView('map'); setTimeout(() => focus(id), 60); }} onOpenSite={openSite} />
          )}

          {site && siteStep && (
            <SiteBoard step={siteStep} view={site} setView={setSite} onData={(patch) => patchData(siteStep.id, patch)} onBack={closeSite}
              onAsk={runSite} onStop={stop} busy={busy?.kind === 'site'} askRef={siteAsk}
              undo={{ can: hist.current.past.length > 0, run: () => travel('undo') }} redo={{ can: hist.current.future.length > 0, run: () => travel('redo') }} />
          )}

          {view !== 'feed' && !site && (node || edge) && (
            <aside className="detail" aria-label="Details">
              <div className="d-head">
                {node?.type === 'step' ? (
                  <span className="d-kind" style={{ '--a': COLORS[node.data.color] } as React.CSSProperties}>
                    <KindChip kind={node.data.kind} emoji={node.data.emoji} size={17} />
                    <span className="kind">{KINDS[node.data.kind].name}{platformOf(node.data) ? ` · ${platformOf(node.data)!.name}` : ''}</span>
                  </span>
                ) : node?.type === 'decision' ? (
                  <span className="d-kind"><span className="chip"><span className="diamond-chip" /></span><span className="kind">Decision</span></span>
                ) : <span className="kind">{node?.type === 'lane' ? 'Lane' : node?.type === 'note' ? 'Sticky note' : 'Arrow'}</span>}
                <span className="spacer" />
                {node && orderMap.has(node.id) && (
                  <span className="d-nav">
                    <button className="ghost icon" aria-label="Previous piece" disabled={order.indexOf(node.id) === 0} onClick={() => step(-1)}><ChevronLeft size={16} /></button>
                    <span className="num" title="Its place in the order people meet the pieces">{orderMap.get(node.id)} of {order.length}</span>
                    <button className="ghost icon" aria-label="Next piece" disabled={order.indexOf(node.id) === order.length - 1} onClick={() => step(1)}><ChevronRight size={16} /></button>
                  </span>
                )}
                <button className="ghost icon" onClick={() => select(null)} aria-label="Close details"><X size={16} /></button>
              </div>

              <div className="d-body-scroll">
                {node?.type === 'step' && (
                  <>
                    <textarea className="d-title" rows={1} value={node.data.label} onChange={(e) => patchData(node.id, { label: e.target.value })} aria-label="Title" />
                    {node.data.kind !== 'start' && (
                      <textarea className="d-desc" rows={2} value={node.data.note ?? ''} placeholder="One line: what happens here"
                        onChange={(e) => patchData(node.id, { note: e.target.value || undefined })} aria-label="Description" />
                    )}
                    {hasSections(node.data.kind) && (
                      <section className="d-sections">
                        <h3>Sections <span className="muted">{rootSections(node.data).length || ''}</span></h3>
                        {rootSections(node.data).length ? (
                          <ol className="d-sec-list">{rootSections(node.data).map((s) => (
                            <li key={s.id}><SectionMock type={s.type} /><span className="sec-text"><small>{SECTION_NAMES[s.type]}</small><b>{s.title || SECTION_NAMES[s.type]}</b></span></li>
                          ))}</ol>
                        ) : <p className="d-empty">No sections yet. Open the site to lay the page out block by block, add more pages, or let Claude plan it.</p>}
                        <button className="claude-btn" onClick={() => openSite(node.id)}>
                          <PanelsTopLeft size={15} /> Open the site{(node.data.site?.pages.length ?? 0) > 1 && <span className="num">{node.data.site!.pages.length} pages</span>}
                        </button>
                      </section>
                    )}
                    {hasSections(node.data.kind) && (
                      <section className="d-live">
                        <h3>Live page {node.data.url && <a className="ghost small" href={node.data.url} target="_blank" rel="noreferrer">Open</a>}</h3>
                        <input type="url" value={node.data.url ?? ''} placeholder="https://… the page, once it is online"
                          onChange={(e) => patchData(node.id, { url: e.target.value.trim() || undefined })} aria-label="Page address" />
                        {node.data.url && /^https?:\/\//.test(node.data.url) && <PagePreview url={node.data.url} />}
                      </section>
                    )}
                    {node.data.kind !== 'start' && (
                      <section className="d-todo">
                        <h3>How to do it</h3>
                        <textarea rows={Math.max(3, (node.data.todo?.length ?? 0) + 1)} value={(node.data.todo ?? []).join('\n')}
                          placeholder={'Three steps to carry it out, one per line'} aria-label="How to do it, one step per line"
                          onChange={(e) => patchData(node.id, { todo: e.target.value.split('\n').some((l) => l.trim()) ? e.target.value.split('\n') : undefined })}
                          onBlur={(e) => { const list = e.target.value.split('\n').map((l) => l.trim()).filter(Boolean); patchData(node.id, { todo: list.length ? list : undefined }); }} />
                        <button className="ghost small" disabled={!!busy} onClick={() => runTodo(node.id)}>
                          <Sparkles size={13} /> {busy?.kind === 'todo' && busy.id === node.id ? 'Claude is writing…' : node.data.todo?.length ? 'Rewrite them with Claude' : 'Write them with Claude'}
                        </button>
                      </section>
                    )}
                    <Tabs value={tab} onChange={setTab}
                      items={node.data.kind === 'start' ? PANEL_TABS.filter(([v]) => v !== 'sim') : PANEL_TABS} />
                    {tab === 'flow' && <section><Connections id={node.id} nodes={nodes} edges={edges} onPick={focus} onConnect={onConnect} onEdit={patchEdge} onRemove={(eid) => setEdges((es) => es.filter((x) => x.id !== eid))} /></section>}
                    {tab === 'sim' && (
                      <section className="d-sim">
                        <p className="d-empty">How many people move on from here, and how long they stay. Empty fields use the example numbers shown.</p>
                        <div className="grid2">
                          <label>Moves on (%)
                            <input type="number" min={0} max={100} step={0.5} placeholder={String(EXAMPLE_RATE[node.data.kind] * 100)}
                              value={node.data.rate === undefined ? '' : +(node.data.rate * 100).toFixed(2)}
                              onChange={(e) => patchData(node.id, { rate: e.target.value === '' ? undefined : Math.max(0, Math.min(100, Number(e.target.value))) / 100 })} />
                          </label>
                          <label>Days here
                            <input type="number" min={0} max={365} step={0.5} placeholder={String(EXAMPLE_DAYS[node.data.kind])}
                              value={node.data.days ?? ''}
                              onChange={(e) => patchData(node.id, { days: e.target.value === '' ? undefined : Math.max(0, Math.min(365, Number(e.target.value))) })} />
                          </label>
                        </div>
                        {!simOn && <button className="ghost" onClick={() => setView('sim')}><Activity size={14} /> Run the simulation</button>}
                      </section>
                    )}
                    {tab === 'style' && (
                      <section className="d-style">
                        <div className="grid2">
                          <label>Touchpoint
                            <select value={node.data.kind} onChange={(e) => patchData(node.id, { kind: e.target.value as Kind })}>
                              {KIND_KEYS.map((k) => <option key={k} value={k}>{KINDS[k].name}</option>)}
                            </select>
                          </label>
                          <label>Icon (emoji)<input maxLength={8} value={node.data.emoji ?? ''} placeholder="Optional" onChange={(e) => patchData(node.id, { emoji: e.target.value || undefined })} /></label>
                        </div>
                        <label>Platform
                          <select value={node.data.platform ?? ''} onChange={(e) => patchData(node.id, { platform: e.target.value || undefined })}>
                            <option value="">Automatic{(() => { const d = platformById(detectPlatform(`${node.data.label} ${node.data.note ?? ''}`)); return d ? ` (${d.name})` : ' (none found)'; })()}</option>
                            <option value="none">None</option>
                            {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </label>
                        <label>Color</label>
                        <Swatches value={node.data.color} onChange={(color) => patchData(node.id, { color })} />
                      </section>
                    )}
                    {takesContent(node.data.kind) && (
                      <section className="d-content">
                        <h3>Content</h3>
                        <div className="d-sub">
                          <span>{words(node.data.body)} words</span>
                          {node.data.body && <button className="ghost icon small" aria-label="Copy content" onClick={() => copyBody(node.data.body!)}>{copied ? <Check size={13} /> : <Copy size={13} />}</button>}
                        </div>
                        <textarea className={`d-body${busy?.kind === 'write' && busy.id === node.id ? ' streaming' : ''}`} rows={10} value={node.data.body ?? ''}
                          placeholder={`The ${KINDS[node.data.kind].name.toLowerCase()} itself: write it here, or let Claude draft it.`}
                          onChange={(e) => patchData(node.id, { body: e.target.value || undefined })} />
                        <div className="d-claude">
                          {busy?.kind === 'write' && busy.id === node.id
                            ? <button className="claude-btn" onClick={stop}><Square size={13} /> Stop writing</button>
                            : <button className="claude-btn" disabled={!!busy} onClick={() => runWrite(node.id)}><Sparkles size={14} /> {node.data.body ? 'Improve with Claude' : 'Write with Claude'}</button>}
                          {node.data.body && !busy && (
                            <div className="quick">
                              {QUICK_ASKS.map((q) => <button key={q} className="pill link" onClick={() => runWrite(node.id, q)}>{q}</button>)}
                            </div>
                          )}
                        </div>
                      </section>
                    )}
                    {node.data.kind !== 'start' && (
                      <section className="d-comments">
                        <h3>Comments {node.data.comments?.length ? <span className="muted">{node.data.comments.length}</span> : null}</h3>
                        <Comments list={node.data.comments ?? []} onChange={(list) => patchData(node.id, { comments: list.length ? list : undefined })} />
                      </section>
                    )}
                  </>
                )}
                {node?.type === 'decision' && (
                  <>
                    <textarea className="d-title" rows={1} value={node.data.label} onChange={(e) => patchData(node.id, { label: e.target.value })} aria-label="Question" />
                    <Tabs value={decisionTab} items={[['flow', 'Flow'], ['sim', 'Simulation']] as const} onChange={setTab} />
                    {decisionTab === 'flow' && <section><Connections id={node.id} nodes={nodes} edges={edges} onPick={focus} onConnect={onConnect} onEdit={patchEdge} onRemove={(eid) => setEdges((es) => es.filter((x) => x.id !== eid))} /></section>}
                    {decisionTab === 'sim' && (
                      <section className="d-sim">
                        <label>Share that answers Yes (%)
                          <input type="number" min={0} max={100} step={1} placeholder={String(EXAMPLE_YES * 100)}
                            value={node.data.rate === undefined ? '' : +(node.data.rate * 100).toFixed(2)}
                            onChange={(e) => patchData(node.id, { rate: e.target.value === '' ? undefined : Math.max(0, Math.min(100, Number(e.target.value))) / 100 })} />
                        </label>
                      </section>
                    )}
                  </>
                )}
                {node?.type === 'lane' && (
                  <>
                    <textarea className="d-title" rows={2} value={node.data.label} onChange={(e) => patchData(node.id, { label: e.target.value })} aria-label="Lane title" />
                    <section className="d-style"><label>Color</label><Swatches value={node.data.color} onChange={(color) => patchData(node.id, { color })} /></section>
                  </>
                )}
                {node?.type === 'note' && (
                  <textarea className="d-body" rows={8} value={node.data.text} onChange={(e) => patchData(node.id, { text: e.target.value })} aria-label="Note" />
                )}
                {edge && (
                  <section>
                    <label>Label<input value={typeof edge.label === 'string' ? edge.label : ''} onChange={(e) => patchEdge(edge.id, { label: e.target.value })} /></label>
                    <div className="row">
                      <button className="ghost" onClick={() => patchEdge(edge.id, { label: 'Yes' })}>Yes</button>
                      <button className="ghost" onClick={() => patchEdge(edge.id, { label: 'No' })}>No</button>
                      <label className="inline"><input type="checkbox" checked={!!edge.data?.dashed} onChange={(e) => patchEdge(edge.id, { dashed: e.target.checked })} /> Dashed (loop back)</label>
                    </div>
                  </section>
                )}
              </div>

              <div className="d-foot">
                {node && <button className="ghost" onClick={duplicate}><CopyPlus size={14} /> Duplicate</button>}
                <span className="spacer" />
                <button className="ghost danger" onClick={() => rf.deleteElements({ nodes: selectedNodes.map(({ id }) => ({ id })), edges: selectedEdges.map(({ id }) => ({ id })) })}>
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            </aside>
          )}

          {view !== 'feed' && !site && !node && !edge && overviewOpen && (
            <Overview name={name} description={description} goal={goal} topic={topic} health={health} nodes={nodes} simOn={simOn}
              onPick={focus} onSim={() => setView('sim')} onClose={() => setOverviewOpen(false)} />
          )}

          {site ? null : simOn ? (
            <SimBar people={simPeople} days={simDays} speed={simSpeed} playing={playing && health.path}
              blocked={health.path ? undefined : health.stats.pieces ? 'Nothing to simulate yet: connect a start to a goal with arrows, so people have a path to follow.' : 'Nothing to simulate yet: add a start, a goal and the steps between them.'}
              onPeople={setSimPeople} onDays={setSimDays} onSpeed={setSimSpeed}
              onPlay={() => { if (!playing && simStore.get().t >= simDays) resetSim(simResult); setPlaying(!playing); }}
              onReset={() => { setPlaying(false); resetSim(simResult); }} onClose={() => setView('map')} />
          ) : (
            hosted ? (
              <div className="studio hosted">
                <Sparkles size={17} className="studio-icon" />
                <span>Claude draws and writes maps when Sitemap Studio runs on your computer.</span>
                <a className="ghost small" href={`${REPO_URL}#quick-start`} target="_blank" rel="noreferrer">How to run it</a>
              </div>
            ) :
            <form className={`studio${busy ? ' busy' : ''}`} onSubmit={(e) => { e.preventDefault(); submitAsk(); }}>
              <Sparkles size={17} className="studio-icon" />
              {writeTarget && (
                <span className="studio-tag">Writing <b>{writeTarget.data.label}</b><button type="button" aria-label="Stop writing for this step" onClick={() => select(null)}><X size={12} /></button></span>
              )}
              <input ref={askInput} value={ask} onChange={(e) => setAsk(e.target.value)} disabled={!!busy || !claudeOn}
                placeholder={busy?.kind === 'map' ? `Claude is drawing your map… ${busy.chars ? `${Math.round(busy.chars / 4)} tokens` : ''}`
                  : busy?.kind === 'write' ? 'Claude is writing…'
                  : writeTarget ? `What should this ${KINDS[writeTarget.data.kind].name.toLowerCase()} say? Claude writes it`
                  : order.length ? 'Ask Claude to change this map: "add a retargeting loop after the landing page"'
                  : 'Describe a strategy and Claude draws the map'} aria-label="Ask Claude" />
              <label className={`claude-toggle${claudeOn && claude?.connected ? ' on' : ''}${claudeOn && claude && !claude.connected ? ' off' : ''}`}
                title={claude?.connected ? `Connected to Claude through Claude Code ${claude.version ?? ''} on this computer, using your subscription` : 'Claude Code was not found on this computer'}>
                <span className="dot" aria-hidden="true" />
                <span>{!claudeOn ? 'Claude off' : !claude ? 'Checking…' : claude.connected ? 'Claude' : 'Not connected'}</span>
                <input type="checkbox" className="switch" checked={claudeOn} onChange={(e) => setClaudeOn(e.target.checked)} aria-label="Use Claude" />
              </label>
              {busy
                ? <button type="button" className="send" onClick={stop} aria-label="Stop"><Square size={14} /></button>
                : <button type="submit" className="send" aria-label="Send"><ArrowRight size={16} /></button>}
            </form>
          )}
        </main>

        {order.length === 0 && !busy && !incoming && (
          <div className="start-screen">
            <h2>Map a customer journey</h2>
            <p>Each piece is a touchpoint people meet: an ad, a page, an email, a call. Connect them in order, write what each one says, then see how the journey converts.</p>
            <div className="start-choices">
              <button onClick={() => openTemplate('touch')}>
                <Network size={18} /><b>Open an example</b><small>From ad to booked call, 16 pieces to look at and change</small>
              </button>
              <button onClick={() => { if (!needKey()) setNewOpen(true); }}>
                <WandSparkles size={18} /><b>Describe it to Claude</b><small>{hosted ? 'Needs Sitemap Studio running on your computer' : 'Claude draws the map from a few sentences'}</small>
              </button>
              <button onClick={() => { setView('map'); addStep('start'); }}>
                <Rocket size={18} /><b>Start from scratch</b><small>Adds the start piece; then press 1 to 0 for touchpoints</small>
              </button>
            </div>
          </div>
        )}
        {incoming && (
          <div className="modal-back" onClick={() => setIncoming(null)}>
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="incoming-title" onClick={(e) => e.stopPropagation()}>
              <h2 id="incoming-title"><Link2 size={18} /> A map was shared with you</h2>
              <p><b>{incoming.name}</b>, {incoming.nodes.filter((n) => n.type === 'step' || n.type === 'decision').length} pieces. Opening it replaces the map on screen; yours stays in the Map menu under "Bring back the previous map".</p>
              <div className="row">
                <span className="spacer" />
                <button className="ghost" onClick={() => setIncoming(null)}>Keep mine</button>
                <button className="primary" autoFocus onClick={openIncoming}>Open the shared map</button>
              </div>
            </div>
          </div>
        )}
        {newOpen && <NewMapDialog onClose={() => setNewOpen(false)} onDraw={(text) => { setNewOpen(false); runMap(text, true); }} />}
        {keysOpen && (
          <div className="modal-back" onClick={() => setKeysOpen(false)}>
            <div className="modal keys" role="dialog" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
              <h2><Keyboard size={18} /> Shortcuts<span className="spacer" /><button className="ghost icon small" aria-label="Close shortcuts" onClick={() => setKeysOpen(false)}><X size={15} /></button></h2>
              <dl>{SHORTCUTS.map(([k, what]) => <div key={k}><dt>{k.split(' ').map((p) => <kbd key={p}>{p}</kbd>)}</dt><dd>{what}</dd></div>)}</dl>
            </div>
          </div>
        )}
        {peek && view !== 'feed' && !site && (() => {
          const n = nodes.find((x) => x.id === peek.id);
          return n && !n.selected ? <Peek node={n} num={orderMap.get(n.id)} total={order.length} nodes={nodes} edges={edges} x={peek.x} y={peek.y} /> : null;
        })()}
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </CardActions.Provider>
    </OrderContext.Provider>
  );

  function patchEdge(id: string, patch: { label?: string; dashed?: boolean }) {
    setEdges((es) => es.map((e) => (e.id === id ? {
      ...makeEdge({
        id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle,
        label: patch.label ?? (typeof e.label === 'string' ? e.label : ''), dashed: patch.dashed ?? e.data?.dashed,
      }),
      selected: e.selected,
    } : e)));
  }
}

/*
 * Zoomed out (under 50%), cards stay exactly as they are and simply get smaller. What stays readable is the
 * name of each lane, drawn over the canvas at a fixed size, like frame names in Figma. A name that would
 * cover another one waits until there is room. Arrow labels hide at that zoom (styles: .canvas.zoomed-out).
 */
const FAR = 0.5;
function GroupNames({ nodes }: { nodes: AppNode[] }) {
  const { x, y, zoom } = useViewport();
  const far = zoom < FAR;
  useEffect(() => { document.querySelector('.canvas')?.classList.toggle('zoomed-out', far); }, [far]);
  if (!far) return null;
  const taken: { l: number; t: number; r: number; b: number }[] = [];
  const names: { id: string; left: number; top: number; label: string; color: string }[] = [];
  for (const n of nodes) {
    if (n.type !== 'lane' || n.hidden) continue;
    const label = n.data.label.split('\n')[0].trim();
    if (!label) continue;
    const left = n.position.x * zoom + x + 6;
    const top = n.position.y * zoom + y + 6;
    const box = { l: left, t: top, r: left + Math.min(240, label.length * 7.4 + 26), b: top + 24 };
    if (taken.some((o) => box.l < o.r && o.l < box.r && box.t < o.b && o.t < box.b)) continue;
    taken.push(box);
    names.push({ id: n.id, left, top, label, color: COLORS[n.data.color] });
  }
  return (
    <div className="group-names" aria-hidden="true">
      {names.map((g) => (
        <span key={g.id} className="group-name" style={{ left: g.left, top: g.top, '--a': g.color } as React.CSSProperties}>{g.label}</span>
      ))}
    </div>
  );
}

function Connections({ id, nodes, edges, onPick, onConnect, onEdit, onRemove }: {
  id: string; nodes: AppNode[]; edges: AppEdge[]; onPick: (id: string) => void; onConnect: (c: Connection) => void;
  onEdit: (id: string, patch: { label?: string; dashed?: boolean }) => void; onRemove: (id: string) => void;
}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const piece = (nid: string) => { const n = byId.get(nid); return n && (n.type === 'step' || n.type === 'decision') ? n : null; };
  const from = edges.filter((e) => e.target === id && piece(e.source));
  const to = edges.filter((e) => e.source === id && piece(e.target));
  // The keyboard way to draw an arrow: pick where this piece leads. It leaves and enters on the sides that face each other.
  const facing = (s: string, t: string): Connection => {
    const a = byId.get(s)!.position, b = byId.get(t)!.position;
    const dx = b.x - a.x, dy = b.y - a.y;
    const [sh, th] = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? ['r', 'l'] : ['l', 'r']) : dy >= 0 ? ['b', 't'] : ['t', 'b'];
    return { source: s, target: t, sourceHandle: sh, targetHandle: th };
  };
  const targets = nodes.filter((n): n is Extract<AppNode, { type: 'step' | 'decision' }> => (n.type === 'step' || n.type === 'decision') && n.id !== id && !to.some((e) => e.target === n.id));
  const connect = targets.length > 0 && (
    <label className="connect-to">
      <span>Add an arrow to</span>
      <select value="" onChange={(e) => e.target.value && onConnect(facing(id, e.target.value))}>
        <option value="">Choose a piece…</option>
        {targets.map((n) => <option key={n.id} value={n.id}>{n.data.label.replace(/\s+/g, ' ')}</option>)}
      </select>
    </label>
  );
  if (!from.length && !to.length) return <section><p className="d-empty">Not connected yet. Drag from a dot on the card to another piece, or pick one here.</p>{connect}</section>;
  const row = (e: AppEdge, other: string, outgoing = false) => {
    const n = piece(other)!;
    const color = n.type === 'step' ? COLORS[n.data.color] : COLORS.yellow;
    const label = typeof e.label === 'string' ? e.label : '';
    const answer = answerOf(label);
    const name = n.data.label.replace(/\s+/g, ' ');
    return (
      <div key={e.id} className="conn-row">
        <button className="conn" style={{ '--a': color } as React.CSSProperties} onClick={() => onPick(other)}>
          {n.type === 'step' ? <KindChip kind={n.data.kind} emoji={n.data.emoji} size={13} /> : <span className="chip"><span className="diamond-chip" /></span>}
          <span className="conn-label">{n.data.label}</span>
          {!outgoing && label ? <span className="pill">{label}</span> : null}
          {!outgoing && e.data?.dashed && <span className="pill">loop</span>}
        </button>
        {outgoing && (
          <div className="conn-tools">
            <select value={answer ?? (label ? 'other' : '')} aria-label={`Answer on the arrow to ${name}`}
              onChange={(ev) => onEdit(e.id, { label: ev.target.value === 'yes' ? 'Yes' : ev.target.value === 'no' ? 'No' : '' })}>
              <option value="">No label</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
              {label && !answer && <option value="other">{label}</option>}
            </select>
            <button className={`ghost small${e.data?.dashed ? ' on' : ''}`} aria-pressed={!!e.data?.dashed} title="A loop back: drawn dashed"
              onClick={() => onEdit(e.id, { dashed: !e.data?.dashed })}>Loop</button>
            <button className="ghost icon small" aria-label={`Remove the arrow to ${name}`} onClick={() => onRemove(e.id)}><X size={13} /></button>
          </div>
        )}
      </div>
    );
  };
  return (
    <section>
      {from.length > 0 && <><h3>Comes from</h3>{from.map((e) => row(e, e.source))}</>}
      {to.length > 0 && <><h3>Leads to</h3>{to.map((e) => row(e, e.target, true))}</>}
      {connect}
    </section>
  );
}

function Swatches({ value, onChange }: { value: Color; onChange: (c: Color) => void }) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Color">
      {(Object.keys(COLORS) as Color[]).map((c) => (
        <button key={c} role="radio" aria-checked={c === value} aria-label={c} title={c}
          className={c === value ? 'on' : ''} style={{ background: COLORS[c] }} onClick={() => onChange(c)} />
      ))}
    </div>
  );
}


const ago = (at: number) => {
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** Comments on a piece: notes for yourself or your team, kept with the map. */
function Comments({ list, onChange }: { list: Comment[]; onChange: (list: Comment[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (!t) return;
    onChange([...list, { id: crypto.randomUUID().slice(0, 8), text: t, at: Date.now() }]);
    setText('');
  };
  return (
    <section className="comments">
      {!list.length && <p className="d-empty">No comments yet. Leave a note on this step: a question, a decision, something to check.</p>}
      {list.map((c) => (
        <div key={c.id} className="comment">
          <div className="comment-head"><span className="avatar">{c.by === 'claude' ? 'C' : 'Y'}</span><b>{c.by === 'claude' ? 'Claude' : 'You'}</b><span className="muted">{ago(c.at)}</span>
            <button className="ghost icon small" aria-label="Delete comment" onClick={() => onChange(list.filter((x) => x.id !== c.id))}><X size={12} /></button>
          </div>
          <p>{c.text}</p>
        </div>
      ))}
      <div className="comment-new">
        <textarea rows={2} value={text} placeholder="Write a comment…" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } }} aria-label="New comment" />
        <button className="primary small" disabled={!text.trim()} onClick={add}>Comment</button>
      </div>
    </section>
  );
}

/** A button in the left rail: icon, name and key shown on hover. */
function Tool({ icon: Icon, name, label, hint, color, active, disabled, onClick }: {
  icon: LucideIcon; name: string; label?: string; hint?: string; color?: string; active?: boolean; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button className={`tool${active ? ' on' : ''}`} style={color ? ({ '--a': color } as React.CSSProperties) : undefined}
      aria-label={label ?? name} disabled={disabled} onClick={onClick}>
      <Icon size={17} strokeWidth={1.9} />
      <span className="tip">{name}{hint && <kbd>{hint}</kbd>}</span>
    </button>
  );
}

/** A top-bar menu that closes on a click outside or Escape. */
function Popover({ label, children, align = 'left', className = '' }: {
  label: React.ReactNode; children: (close: () => void) => React.ReactNode; align?: 'left' | 'right'; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className={`pop ${className}`} ref={ref}>
      <button className={`ghost pop-trigger${open ? ' on' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open && <div className={`pop-panel ${align}`} role="menu">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Tabs<T extends string>({ value, items, onChange }: { value: T; items: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {items.map(([v, label]) => (
        <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

const NEW_MAP_EXAMPLES = [
  'A webinar funnel for a business coach: Meta ads to a free webinar, replay email for no-shows, then a sales call',
  'How a law firm turns LinkedIn posts into booked consultations',
  'An e-commerce launch: waiting list, launch week emails, abandoned cart recovery',
];

function NewMapDialog({ onClose, onDraw }: { onClose: () => void; onDraw: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <div className="modal-back" onClick={onClose}>
      <form className="modal wide" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (text.trim()) onDraw(text.trim()); }}>
        <h2><WandSparkles size={18} /> Describe your map</h2>
        <p>Say who it is for, where people come from and where you want them to end up. Claude draws every step, the decisions and the loops back.</p>
        <textarea autoFocus rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="A funnel for…" aria-label="Describe the map" />
        <div className="examples">
          {NEW_MAP_EXAMPLES.map((x) => <button type="button" key={x} className="pill link" onClick={() => setText(x)}>{x}</button>)}
        </div>
        <div className="row">
          <span className="spacer" />
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={!text.trim()}><Sparkles size={15} /> Draw the map</button>
        </div>
      </form>
    </div>
  );
}

function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="2" y="11" width="10" height="10" rx="3" fill="#ececec" />
      <rect x="20" y="2" width="10" height="10" rx="3" fill="#8a8a8a" />
      <rect x="20" y="20" width="10" height="10" rx="3" fill="#5a5a5a" />
      <path d="M12 16h4v-9h4M16 16v9h4" stroke="currentColor" strokeWidth="1.8" fill="none" />
    </svg>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  );
}
