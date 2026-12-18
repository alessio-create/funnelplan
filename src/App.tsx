import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
// Where share links open when the app runs on this computer, and where its code lives.
// The copy on GitHub Pages (.github/workflows/pages.yml), rebuilt on every merge: a link shared from a computer opens there.
const SHARE_BASE = 'https://alessio-create.github.io/funnelplan/';
export const REPO_URL = 'https://github.com/alessio-create/funnelplan';
import {
  Background, BackgroundVariant, ConnectionMode, MiniMap, NodeToolbar, Panel, Position, ReactFlow, ReactFlowProvider, addEdge,
  getNodesBounds, getViewportForBounds, useEdgesState, useNodesInitialized, useNodesState, useReactFlow, useViewport, useViewportStore, type Connection, type OnConnectEnd, type Viewport,
} from '@xyflow/react';
import { toPng, toSvg } from 'html-to-image';
import {
  Activity, ArrowDown, Rocket, ArrowRight, ChevronDown, CircleQuestionMark, ExternalLink, Eye, Gauge, ChevronLeft, ChevronRight, CopyPlus, Diamond, FileImage,
  FileJson, GitBranch, Globe, Hand, Keyboard, LayoutList, Link2, Map as MapIcon, MousePointer2, Network,
  PenTool, Pencil, Plus, Redo2, Rows3, Sparkles, StickyNote, Trash2, Undo2, WandSparkles, Waypoints, X,
} from 'lucide-react';
import {
  COLORS, KIND_COLOR, KIND_KEYS, KIND_WORDS, NOTE_COLORS, answerOf, hasSections, isPage, isWritten, makeEdge, newMapId, noteLook, sanitize, siteFolds, sitePages, stepState, treeLinks, unhook, withFold, wordsOf,
  type AppEdge, type AppNode, type Color, type DecisionData, type Kind, type LaneData, type MapDoc, type NoteColor, type NoteData, type StepData, type StepNode,
} from './model.ts';
import { CardActions, InPlace, KINDS, KindChip, OrderContext, PriorityPick, Outlines, cardText, nodeTypes, pad } from './nodes.tsx';
import { EdgeActions, LineSettings, edgeTypes, useLines, withRoutes } from './Edge.tsx';
import { InsertMenu, KIND_HOTKEY, type Pick, type Where } from './Insert.tsx';
import { BarButton, BarSep, FloatBar, Popover, ZoomTools, asModal, blurOnBoard, bottomRoom } from './Bar.tsx';
import { SiteScanDialog } from './SiteScan.tsx';
import { domainOf, markProposed, originOf, strategyPrompt, swapOrigin, type Origin } from './fromSite.ts';
import { TEMPLATES } from './templates.ts';
import { addMap, byRecent, count, fileOpen, isBlank, leaveMap, openLibrary, type MapInfo, type MapLibrary } from './mapLibrary.ts';
import MapMenu, { NameField } from './MapMenu.tsx';
import { decodeMap, encodeMap, fromElsewhere } from './share.ts';
import { whoSaved } from './agents.ts';
import AgentsPanel from './AgentsPanel.tsx';
import { toPrompt } from './prompt.ts';
import { addAt, addNext, addPage, arrange, facing, feedOrder, flowDir, folded, frames, freeSpot, insertOnEdge, moveStep, nextAnswer, nextEmail, notesOn, planSite, withPostRows, sizeOf, untangle, type Direction } from './flow.ts';
import { buildSite, libraryPage } from './library.ts';
import { BOARD_ZOOM, HAND_PAN, useSmoothZoom, zoomKey } from './smoothZoom.ts';
import { PLATFORMS, detectPlatform, platformById, platformOf } from './platforms.ts';
import { StudioError, capTurns, chat, chatKey, claudeStatus, describeChange, drawMap, keepRest, parseDraft, readTurns, splitVariants, storedTurns, toDoc, writeBrief, writeStep, writeTodo, type ChatTurn } from './studio.ts';
import { EditorContext, StepEditor, type Draft, type EditorApi, type WriteOpts } from './StepEditor.tsx';
import { drawProgress, type DrawProgress } from './chatText.ts';
import { AskPill, Chat, DrawingCard, PanelTabs, type PanelTab as SideTab, type Starter, type Refine } from './Chat.tsx';
import { AiConnected, AiIcon } from './claudeMark.tsx';
import { SiteBoard, type SiteView } from './Site.tsx';
import Feed from './Feed.tsx';
import { EXAMPLE_YES, biggestDrop, furthest, noClicks, rateOf, simulate } from './sim.ts';
import { EXAMPLE_PEOPLE, SimBar, SimClock, SimDots, SimZoom, resetSim } from './Sim.tsx';
import { simStore } from './simStore.ts';
import { checkMap } from './health.ts';
import Overview, { PEEK_NEAR, Peek, healthTone } from './Overview.tsx';
// The Plan view and the reach fields it shares with the panel's Numbers tab.
import { Banknote, CalendarDays, Check, PanelsTopLeft, Target } from 'lucide-react';
import { RUNS_KEPT, type Plan, type SimRun, type WhatIf } from './model.ts';
import { BRIEF, capturesLead, compact, hasCalendar, postsInWindow, postsLine, postsOf, trafficOf, withAuthors } from './model.ts';
import { budgetLine } from './planText.ts';
import { CalendarBoard } from './Calendar.tsx';
import PlanView from './Plan.tsx';
import { SimTab } from './Reach.tsx';

const STORAGE_KEY = 'sitemap-studio:map';
const BRIDGE = { 'x-sitemap-studio': '1' }; // the header the local server asks of its own page
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
const SHORTCUTS: [string, string][] = [
  ['1 0', 'Add Start, Ad, Social, Page, Form, Email, Message, Call, Booking, Goal (1 to 0)'],
  ['A', 'Add a step: after the selected card, already connected (as the + on the card); on a selected arrow, between its two ends; with nothing selected, on its own'],
  ['↑ ↓', 'In the menu that adds a step: type to search, move through the steps, Enter adds the one marked, 1 to 0 add their kind, Esc closes it'],
  ['Drag', 'A dot of a card onto another card, anywhere on it, draws an arrow; let go on the empty canvas to add a step there. Click an arrow, then drag one of its ends to another card to move it'],
  ['D', 'Place a decision: it follows the pointer, a click puts it'], ['L', 'Place a lane the same way'], ['N', 'Place a sticky note (with a card selected: on that card)'], ['V H', 'Select (drag draws a box) or Hand (drag moves the map)'],
  ['P M F S', 'Plan, Map, Feed or Simulate'], ['O', 'Overview and map health'], ['/', 'Open the chat'],
  ['Enter', 'Send to Claude; on a selected page, open its site; on a decision, lane or note, edit its text'], ['.', 'Fit the whole map; on a site board, the whole site'], ['+ -', 'Zoom in or out, on the map and on a site board alike (so do the wheel, a pinch, and a drag of the board with any button)'],
  ['Esc', 'Clear the selection, then close the chat; on a site, close the page, then go back'], ['Delete', 'Delete what is selected'],
  [`${MOD} Z`, 'Undo'], [`${MOD} Shift Z`, `Redo (also ${MOD} Y)`], [`${MOD} Enter`, "In a step's content: write or improve it with Claude. In Notes: add the note"], [`${MOD} D`, 'Duplicate'], [`${MOD} S`, 'Save as .json'], ['?', 'This list'],
  ['J K', 'In the Feed: the next or the previous step (also ↓ and ↑); Enter puts the cursor in its first field'],
  ['Alt ↑ ↓', 'In the Feed: move the open step one place up or down (or drag its row in the outline)'],
  ['← → ↑ ↓', 'In a calendar (Enter or a double-click on an organic channel card opens it; on a paid one they open its budget in the Plan): move between days; Enter opens the day, N adds a post there, Delete removes the open post, Esc goes back'],
];
// "How a map works", from the bar's help menu: the five things a map is made of, one line each.
const HOW_IT_WORKS: [string, string][] = [
  ['Steps', 'Each card is one thing people meet: an ad, a page, an email, a call. A decision is a question with a Yes way and a No way.'],
  ['Arrows', 'An arrow says what comes next. Drag from a dot of a card onto another card. A dashed arrow is a loop back.'],
  ['The +', 'The + on a card adds the next step, already connected. The + on an arrow puts a step between its two cards.'],
  ['Frames', 'Channels that stand next to each other share a frame: Organic, with their calendar, or Paid, with their budget. The pages of a site share one too.'],
  ['The Feed', 'The same journey as an outline, in the order people meet it. Pick a step there to write what it says.'],
];
// The four ways to look at a map: one switch in the middle of the top bar.
const VIEWS = [['plan', 'Plan', Target, 'P'], ['map', 'Map', MapIcon, 'M'], ['feed', 'Feed', LayoutList, 'F'], ['sim', 'Simulate', Activity, 'S']] as const;
type View = (typeof VIEWS)[number][0];
// The four parts of a step, side by side under the panel's header: what it says, where it leads, its numbers for the simulation, how it looks.
const PANEL_TABS = [['content', 'Content'], ['flow', 'Flow'], ['sim', 'Numbers'], ['style', 'Style']] as const;
type PanelTab = (typeof PANEL_TABS)[number][0];
const DELETE_KEYS = ['Backspace', 'Delete'];
const READABLE = 0.8; // automatic fits never zoom out further: a card's smallest type (10.5px) stays above 8px
const PANEL = 380; // the side panel width (.detail in styles.css)
const MARGIN = 24; // the least room between a card brought into view and what borders the canvas
/** Fits leave room for the floating bar at the bottom, measured, so it never covers a card (nor does the note above its zoom figure). */
const fitPad = () => ({ side: 40, bottom: bottomRoom(document.querySelector('.canvas')) + 8 });
/** What the opening fit says when it shows the first cards of a map too big to read whole. The one place for these words. */
const fitHint = (shown: number, all: number) => `Showing the first ${shown} of ${all} pieces, readable. ${matchMedia('(hover: none)').matches ? 'Tap Fit' : 'Press .'} to see the whole map.`;
const sameView = (a: Viewport, b: Viewport) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.zoom - b.zoom) < 0.001;
const px = (n: number) => `${n}px` as const;
const fitOptions = () => { const p = fitPad(); return { padding: { top: px(p.side), right: px(p.side), bottom: px(p.bottom), left: px(p.side) } }; };
// What can be hidden on the map (Display menu), kept per browser.
const DISPLAY_KEY = 'sitemap-studio:display';
/**
 * Display, kept per browser. posts: the planned posts under their channels, off until it is turned on.
 * found / said / proposed: on a map drawn from a website, the cards seen on the site, the ones the person says exist and
 * the ones Claude proposed; off fades them. Each is on unless it was turned off (a value kept before "said" reads it as on).
 */
type Display = { posts: boolean } & Record<Origin, boolean>;
function loadDisplay(): Display {
  let d: Record<string, unknown> = {};
  try { d = JSON.parse(localStorage.getItem(DISPLAY_KEY) ?? '{}') ?? {}; } catch { /* a bad value reads as the defaults */ }
  return { posts: d.posts === true, found: d.found !== false, said: d.said !== false, proposed: d.proposed !== false };
}

/**
 * The map this browser had open, or an empty one (the start screen takes it from there). A map with no id yet (saved
 * before maps had ids, or the first empty one) gets its id here and it is written down at once, so a reload before the
 * first autosave does not give the same map a second id.
 */
function loadSaved(): MapDoc & { id: string } {
  let d: MapDoc = { version: 1, name: 'Untitled map', nodes: [], edges: [] };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) d = sanitize(JSON.parse(raw));
  } catch { /* not a map: the empty one stays */ }
  const open = { ...d, id: d.id ?? newMapId(), nodes: untangle(folded(d.nodes, d.edges)) };
  if (!d.id) try { localStorage.setItem(STORAGE_KEY, JSON.stringify(open)); } catch { /* storage full or blocked */ }
  return open;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map';

function download(href: string, filename: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.click();
}

type Busy = { kind: 'map'; chars: number; prompt: string; from: number; progress: DrawProgress } | { kind: 'chat'; chars: number; phase: string } | { kind: 'write'; id: string } | { kind: 'todo'; id: string } | { kind: 'brief'; id: string } | { kind: 'plan' } | null;
const BASE_TITLE = document.title; // index.html's, put back once a map is drawn
const tokens = (chars: number) => (chars ? ` ${Math.round(chars / 4)} tokens` : '');
// Under 640px a side panel (the step, the chat, the overview) is a sheet over the board (styles.css): then it takes no width from the canvas.
const PHONE = '(max-width: 640px)';
const usePhone = () => useSyncExternalStore((on) => { const m = matchMedia(PHONE); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, () => matchMedia(PHONE).matches);

function Editor() {
  const [initial] = useState(loadSaved);
  // Every map is kept in the library (mapLibrary.ts); this is the id of the one that is open.
  const [mapId, setMapId] = useState(initial.id);
  const openId = useRef(initial.id); // the same id, read where a save or an answer lands after another map was opened
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? '');
  const [goal, setGoal] = useState(initial.goal ?? '');
  const [topic, setTopic] = useState(initial.topic ?? '');
  const [plan, setPlan] = useState<Plan>(initial.plan ?? {});
  // The finished runs of Simulate, kept with the map (not in the undo history), and the what-if of the next run.
  const [runs, setRuns] = useState<SimRun[]>(initial.runs ?? []);
  const [whatIf, setWhatIf] = useState<WhatIf>();
  const [nodes, setNodes, onNodesChange] = useNodesState<AppNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<AppEdge>(initial.edges);
  const [view, setView] = useState<View>('map');
  const simOn = view === 'sim';
  // The part of the step panel that is open, and the kind of card it was picked on: it stays for the next card of that kind, another kind opens on Content.
  const [tabAt, setTabAt] = useState<{ kind: Kind; tab: PanelTab } | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false); // Start from a website
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [display, setDisplay] = useState(loadDisplay);
  useEffect(() => { localStorage.setItem(DISPLAY_KEY, JSON.stringify(display)); }, [display]);
  const show = (k: keyof Display, on: boolean) => setDisplay((d) => ({ ...d, [k]: on }));
  const [peek, setPeek] = useState<{ id: string; x: number; y: number; up?: boolean } | null>(null); // up: y is measured from the bottom of the window
  const peekTimer = useRef<number | undefined>(undefined);
  const peekFor = useRef<string | null>(null); // the card the pause is running for, or whose preview is open
  const pointer = useRef({ x: -1, y: -1 }); // where the pointer last was on the canvas
  const parked = useRef<{ x: number; y: number } | null>(null); // where it was when the camera last moved
  const lastView = useRef<Viewport | undefined>(undefined); // the view the map last had, for a canvas that is built again
  const [toast, setToast] = useState<{ text: string; map?: boolean; act?: { label: string; run: () => void } }>({ text: '' });
  const [busy, setBusy] = useState<Busy>(null);
  // A step whose first content field should take the cursor (after an add, prev/next, Alt+arrows).
  const [focusReq, setFocusReq] = useState<{ id: string; at: number; title?: boolean } | null>(null);
  // Claude runs through Claude Code on this computer, on the person's own subscription.
  const [claudeOn, setClaudeOn] = useState(() => localStorage.getItem('sitemap-studio:claude') !== 'off');
  const [claude, setClaude] = useState<{ connected: boolean; version?: string; local: boolean } | null>(null);
  const hosted = claude?.local === false;
  useEffect(() => { localStorage.setItem('sitemap-studio:claude', claudeOn ? 'on' : 'off'); }, [claudeOn]);
  useEffect(() => { claudeStatus().then(setClaude); }, []);
  const recheckClaude = () => { setClaude(null); claudeStatus().then(setClaude); };
  // Why Claude cannot run now, for the buttons that ask it (they say so where they are); null when it can, or while it is checked.
  const claudeWhy = hosted ? 'Claude works when Funnelplan runs on your computer.' : !claudeOn ? 'Claude is off: turn it on with the switch in the chat.'
    : claude && !claude.connected ? 'Claude Code was not found on this computer.' : null;
  // A Claude request from a step that failed: its message stays where it was asked (the brief, How to do it, the Write row), with Try again.
  const [fail, setFail] = useState<{ at: string; message: string; instruction?: string; opts?: WriteOpts } | null>(null);
  const failed = (at: string, err: unknown, more?: { instruction: string; opts: WriteOpts }) => setFail({ at, message: err instanceof StudioError ? err.message : 'Something went wrong while writing.', ...more });
  const [keysOpen, setKeysOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false); // "How a map works", from the bar's help menu
  const [agentsOpen, setAgentsOpen] = useState(false); // the Agents panel, from the map menu
  // Hand: a drag on the canvas moves the map (as before). Select: it draws a box around pieces.
  const [tool, setTool] = useState<'select' | 'hand'>('hand');
  // The decision, lane or note whose text is open on the canvas.
  const [editing, setEditing] = useState<string | null>(null);
  /*
   * The right panel has two tabs: Step (what is selected) and Claude (the chat). `side` is the tab it is held open on;
   * null: it opens only for a selection, on Step. On the map and the site board "Chat" is a pill, bottom right,
   * that opens the panel on Claude, and so it is in the Feed, where the panel holds the chat alone.
   */
  const [side, setSide] = useState<SideTab | null>(null);
  const [chatText, setChatText] = useState('');
  // Messages written while Claude works: they go in order once it is free (see the effect after sendChat).
  const [queue, setQueue] = useState<{ id: string; text: string }[]>([]);
  const [chatFocus, setChatFocus] = useState(0);
  const [simPeople, setSimPeople] = useState<number>(); // the person's own number; empty, the run uses the example and says so
  const simDays = plan.days ?? 30; // the plan's window
  const [simSpeed, setSimSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const abort = useRef<AbortController | null>(null);
  /*
   * The tab's title while Claude draws a map, so it reads from another tab too: "Drawing your map (7 steps)…", then
   * "Map ready" if the map was finished while the tab was away, until the person is back on it.
   */
  const readyTitle = useRef(false);
  useEffect(() => {
    if (busy?.kind === 'map') {
      const n = busy.progress.steps.length;
      document.title = `Drawing your map${n ? ` (${n} step${n === 1 ? '' : 's'})` : ''}… · Funnelplan`;
      return;
    }
    if (!readyTitle.current) { document.title = BASE_TITLE; return; }
    document.title = 'Map ready · Funnelplan';
    const back = () => { if (!document.hidden) { readyTitle.current = false; document.title = BASE_TITLE; } };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [busy]);
  const fileInput = useRef<HTMLInputElement>(null);
  const rf = useReactFlow<AppNode, AppEdge>();
  const canvasRef = useRef<HTMLDivElement>(null);

  /** mapOnly: about what the canvas shows, so never shown over the Feed. act: a button in the toast, for where there is no key to press. */
  const flash = useCallback((msg: string, ms = 3200, mapOnly = false, act?: { label: string; run: () => void }) => {
    setToast({ text: msg, map: mapOnly, act });
    setTimeout(() => setToast((t) => (t.text === msg ? { text: '' } : t)), ms);
  }, []);

  const doc = useCallback((): MapDoc => ({ version: 1, id: mapId, name, description: description || undefined, goal: goal || undefined, topic: topic || undefined, plan, runs: runs.length ? runs : undefined, nodes, edges }), [mapId, name, description, goal, topic, plan, runs, nodes, edges]);
  const docNow = useRef(doc); // the map as it is on screen, for what runs outside a render (a switch, Claude's own map arriving)
  docNow.current = doc;

  // The chat is kept in this browser per map, under the map's id: another map taking the screen shows its own thread, a new map an empty one.
  const chatId = chatKey(doc());
  const [talk, setTalk] = useState(() => ({ key: chatId, turns: readTurns(chatId) }));
  if (talk.key !== chatId) setTalk({ key: chatId, turns: readTurns(chatId) });
  const turns = talk.key === chatId ? talk.turns : [];
  const setTurns = (fn: (t: ChatTurn[]) => ChatTurn[], key = chatId) => setTalk((c) => (c.key === key ? { key, turns: capTurns(fn(c.turns)) } : c));
  // An empty chat keeps no entry: every map has its own key now, and most maps never get a chat.
  useEffect(() => { try { if (talk.turns.length) localStorage.setItem(talk.key, JSON.stringify(storedTurns(talk.turns))); else localStorage.removeItem(talk.key); } catch { /* storage full or blocked */ } }, [talk]);

  /** New content for the open map (Claude changed it). Another map taking the screen goes through openDoc, below. */
  const loadDoc = useCallback((d: MapDoc) => {
    setName(d.name);
    setDescription(d.description ?? '');
    setGoal(d.goal ?? '');
    setTopic(d.topic ?? '');
    setPlan(d.plan ?? {});
    setRuns(d.runs ?? []);
    setWhatIf(undefined);
    setNodes(untangle(folded(d.nodes, d.edges)));
    setEdges(d.edges);
    fitSoon.current = true;
  }, [rf, setEdges, setNodes]);

  // The library: every map the person has made (files through the local server, this browser's storage on the hosted
  // copy). `maps` is its listing, for the map menu. It is ready a moment after the page loads (the start-up below).
  const lib = useRef<MapLibrary | null>(null);
  const [maps, setMaps] = useState<MapInfo[]>([]);
  const refreshMaps = useCallback(() => { lib.current?.list().then(setMaps).catch(() => {}); }, []);
  const unfiled = useRef(false); // the last save to the library failed: said once, not at every keystroke
  // The open map as this tab last read it from the library or saved it there. Only a change is filed, so a tab left
  // open in the background never puts its older copy over what another tab saved. '' = not known to be in the library.
  const filed = useRef('');
  /** The open map goes to its own entry with every change. A save that lands after another map was opened is skipped. */
  const file = useCallback((d: MapDoc) => {
    const json = JSON.stringify(d);
    if (!lib.current || d.id !== openId.current || json === filed.current) return;
    filed.current = json;
    lib.current.put(d).then((info) => {
      unfiled.current = false;
      setMaps((ms) => [info, ...ms.filter((m) => m.id !== info.id)].sort(byRecent));
    }).catch(() => {
      if (filed.current === json) filed.current = '';
      if (!unfiled.current) flash('This map could not be saved to your maps. Download it as .json to keep it.', 6000);
      unfiled.current = true;
    });
  }, [flash]);
  /** The open map as it leaves the screen: filed if this tab changed it, dropped while it is still blank. */
  const leave = useCallback(async (l: MapLibrary) => {
    const d = sanitize(docNow.current());
    if (isBlank(d) || JSON.stringify(d) !== filed.current) await leaveMap(l, d);
  }, []);

  // Autosave in this browser and in the library. `saved` drives the "Saved / Saving…" under each piece's content.
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    setSaved(false);
    const t = setTimeout(() => {
      const d = sanitize(doc());
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); setSaved(true); } catch { /* storage full or blocked */ }
      file(d);
    }, 400);
    return () => clearTimeout(t);
  }, [doc, file]);

  // Undo history: a snapshot each time the map settles (selection and hover are not changes).
  // seq: a mark that moves with every step of the history (it starts at the clock, so a mark kept from an earlier visit never matches).
  const hist = useRef({ past: [] as string[], future: [] as string[], last: '', skip: false, seq: Date.now() });
  const histFrom = useRef(hist.current.seq); // the mark this history starts from: a change in the chat with an older one is out of undo's reach
  const [, setHistoryTick] = useState(0);
  const live = useRef({ nodes, edges });
  live.current = { nodes, edges };
  /*
   * Folding a site (model.ts: siteFolds): the pages it keeps off the map carry `hidden`, worked out from the map after
   * every change and never saved, so the lines, a new card, the frames and the minimap all leave them out. A page that
   * comes back onto a card placed meanwhile takes the nearest free place (flow.ts: folded).
   */
  useLayoutEffect(() => { setNodes((ns) => folded(ns, edges)); }, [nodes, edges, setNodes]);
  const folds = useMemo(() => siteFolds(nodes, edges), [nodes, edges]);
  const foldable = folds.filter((s) => s.side.length); // a site whose pages are all main ones has nothing to fold
  /** These sites show their main pages only, or all their pages again: saved on each site's home, so it travels with the map. */
  const foldSites = useCallback((ids: string[], on: boolean) =>
    setNodes((ns) => ns.map((n) => (n.type === 'step' && ids.includes(n.id) ? { ...n, data: withFold(n.data, on) } : n))), [setNodes]);
  /** Take the snapshot now: before Keep (so typing and Claude's text are two undo steps) and before undo or redo. */
  const record = useCallback(() => {
    const h = hist.current;
    const snap = JSON.stringify(sanitize(live.current));
    if (h.skip) { h.skip = false; h.last = snap; return; }
    if (snap === h.last) return;
    if (h.last) h.past = [...h.past.slice(-99), h.last];
    h.future = [];
    h.last = snap;
    h.seq++;
    setHistoryTick((n) => n + 1);
  }, []);
  useEffect(() => {
    const t = setTimeout(record, 300);
    return () => clearTimeout(t);
  }, [nodes, edges, record]);
  const travel = useCallback((dir: 'undo' | 'redo') => {
    if (!hist.current.skip) record();
    const h = hist.current;
    const from = dir === 'undo' ? h.past : h.future;
    if (!from.length) return;
    const target = from[from.length - 1];
    if (dir === 'undo') { h.past = h.past.slice(0, -1); h.future = [...h.future, h.last]; }
    else { h.future = h.future.slice(0, -1); h.past = [...h.past, h.last]; }
    h.skip = true;
    h.last = target;
    h.seq++;
    const d = sanitize(JSON.parse(target));
    setNodes(d.nodes);
    setEdges(d.edges);
    setHistoryTick((n) => n + 1);
  }, [record, setEdges, setNodes]);
  /** A change Claude made from the chat, as one undo step. The mark it returns is what its card's Undo checks: still the last thing that happened? */
  const commit = useCallback((next: { nodes: AppNode[]; edges: AppEdge[] }) => {
    record(); // what was done by hand just before is its own undo step
    live.current = next;
    record();
    setNodes(next.nodes);
    setEdges(next.edges);
    return hist.current.seq;
  }, [record, setEdges, setNodes]);

  const duplicate = useCallback(() => {
    const picked = nodes.filter((n) => n.selected);
    if (!picked.length) return;
    const ids = new Map(picked.map((n) => [n.id, crypto.randomUUID().slice(0, 8)]));
    // A site copied with its home is a site of its own: its pages follow the copy of their home and of their parent.
    const moved = (n: AppNode) => (n.type === 'step' && n.data.page ? { ...n.data, page: { ...n.data.page, site: ids.get(n.data.page.site!) ?? n.data.page.site, parent: ids.get(n.data.page.parent!) ?? n.data.page.parent } } : n.data);
    const copies = picked.map((n) => ({ ...n, id: ids.get(n.id)!, data: moved(n), position: { x: n.position.x + 40, y: n.position.y + 40 }, selected: true }) as AppNode);
    const inner = edges.filter((e) => ids.has(e.source) && ids.has(e.target)).map((e) => makeEdge({
      source: ids.get(e.source)!, target: ids.get(e.target)!, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle,
      label: typeof e.label === 'string' ? e.label : '', dashed: e.data?.dashed,
    }));
    setNodes((ns) => [...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), ...copies]);
    setEdges((es) => [...es, ...inner]);
  }, [edges, nodes, setEdges, setNodes]);

  /** Another map takes the screen, with its own id and its own undo history (as opening another file does). inLibrary: it was just read from the library or filed there. */
  const openDoc = useCallback((d: MapDoc, inLibrary = true) => {
    const id = d.id ?? newMapId();
    openId.current = id;
    setMapId(id);
    filed.current = inLibrary ? JSON.stringify(sanitize({ ...d, id })) : '';
    hist.current = { past: [], future: [], last: '', skip: false, seq: hist.current.seq + 1 }; // the mark moves on: an Undo on a card of the map that left never matches
    histFrom.current = hist.current.seq;
    // What pointed into the map that leaves: a draft by Claude, a site board, a text being edited, the step in focus.
    kept.current = null;
    setDraft(null);
    setSite(null);
    setEditing(null);
    setActive(null);
    loadDoc(d);
  }, [loadDoc]);

  // Shared with Claude: the app saves to ~/.funnelplan/map.json through the local server and
  // picks up what Claude changes there (MCP server), without moving the view.
  const shared = useRef({ rev: -1, last: '' });
  /** keep: the map on screen is filed before another one takes its place (not at start-up: there the file is the newer copy). */
  const applyShared = useCallback((s: { rev: number; by: string; agent?: string; doc: MapDoc }, note?: string, keep = true) => {
    shared.current.rev = s.rev;
    const d = sanitize(s.doc);
    shared.current.last = JSON.stringify(d);
    // Another id: Claude started a map of its own (new_map). The one on screen goes to the library, never away.
    if (d.id && d.id !== openId.current) {
      if (keep && lib.current) leave(lib.current).then(refreshMaps, () => {});
      openDoc(d, false); // the next save files it
      if (!d.nodes.length) fitSoon.current = false; // an empty map by Claude fills up step by step: the view stays put, as it always has
      if (note) { hinted.current = true; flash(`${whoSaved(s.agent)} is working on another map: "${d.name}". The one you had open is in the map menu.`, 6000); }
      return;
    }
    setName(d.name);
    setDescription(d.description ?? '');
    setGoal(d.goal ?? '');
    setTopic(d.topic ?? '');
    setPlan(d.plan ?? {});
    setRuns(d.runs ?? []);
    setWhatIf(undefined);
    setNodes(untangle(folded(d.nodes, d.edges)));
    setEdges(d.edges);
    if (note) flash(note);
  }, [flash, leave, openDoc, refreshMaps, setEdges, setNodes]);

  /**
   * A new map, a template, a file, a share link, a drawing by Claude: each becomes a map of its own and opens. The one
   * that was open stays in the library. from: the open map when the screen does not show it yet (start-up).
   */
  const createMap = useCallback(async (l: MapLibrary, d: MapDoc, from?: MapDoc) => {
    await (from ? leaveMap(l, from) : leave(l));
    openDoc(await addMap(l, d));
    setView('map');
  }, [leave, openDoc]);

  /*
   * Start-up, once per page load: `rf` changes each time the canvas mounts (Feed -> Map), and re-reading the file then
   * replaced what was typed in the last half second (not yet saved there) with the file's older copy.
   * In order: the library opens, map.json says which map is open, that map is filed, then a share link adds its map.
   */
  const started = useRef(false);
  // Until the first load ends (map.json, the library, a share link), the open map is not known yet: the start screen
  // waits, and with a share link so does the canvas, or the start screen or the last map would show for a second first.
  const [booting, setBooting] = useState(true);
  const sharing = useRef(new URLSearchParams(location.hash.slice(1)).has('m'));
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const l = await openLibrary(localStorage);
      let open: MapDoc = initial;
      const s: { rev: number; by: string; doc: MapDoc } | null = await fetch('/api/map', { headers: BRIDGE }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      // map.json is the open map: it wins over this browser's copy when it holds pieces, or when it is another map.
      try {
        if (s && s.rev > 0 && (s.doc?.nodes?.length || (s.doc?.id && s.doc.id !== initial.id))) {
          applyShared(s, undefined, false);
          fitSoon.current = true;
          open = { ...sanitize(s.doc), id: openId.current };
        } else if (s) shared.current.rev = s.rev;
      } catch { /* not a map: this browser's copy stays the open one */ }
      try {
        // This browser's copy was another map and the library never got it: it is kept too.
        if (open.id !== initial.id && !isBlank(initial) && !(await l.get(initial.id))) await l.put(initial);
        await fileOpen(l, localStorage, open);
        filed.current = JSON.stringify(sanitize(open));
      } catch { /* the library cannot save: the next save says so */ }
      lib.current = l;
      // A shared link (#m=...) carries a whole map: it is added to the library and opened. Nothing is replaced.
      const code = new URLSearchParams(location.hash.slice(1)).get('m');
      if (code) {
        hinted.current = true; // what happened to the link is the one thing to say now: the tip about the fit would cover it
        const got = await decodeMap(code).catch(() => null);
        history.replaceState(null, '', location.pathname);
        if (!got) flash('This share link is broken');
        else await createMap(l, got, open).then(() => flash(`Opened as a new map: ${got.name}`, 5000), () => flash('The shared map could not be saved to your maps, so it was not opened.', 6000));
      }
      refreshMaps();
    })().finally(() => setBooting(false));
  }, [applyShared, createMap, flash, initial, refreshMaps]);
  useEffect(() => {
    const t = setInterval(() => {
      if (shared.current.rev < 0) return;
      fetch('/api/map', { headers: BRIDGE }).then((r) => (r.ok ? r.json() : null)).then((s) => {
        if (s && s.rev > shared.current.rev && s.by === 'claude') applyShared(s, `${whoSaved(s.agent)} updated the map`);
      }).catch(() => {});
    }, 1500);
    return () => clearInterval(t);
  }, [applyShared]);
  /**
   * The authors the server saved (its answer to a save: server/store.ts vouch) on the screen and in every undo step, so
   * taking them is no step of its own and Undo never brings back a name the server dropped. Nothing else is touched.
   */
  const takeAuthors = useCallback((saved: MapDoc) => {
    const h = hist.current;
    const fix = (snap: string) => { const d = JSON.parse(snap) as MapDoc; return JSON.stringify(sanitize({ ...d, nodes: withAuthors(d.nodes, saved) })); };
    h.past = h.past.map(fix);
    h.future = h.future.map(fix);
    if (h.last) h.last = fix(h.last);
    setNodes((ns) => withAuthors(ns, saved));
  }, [setNodes]);
  const [retry, setRetry] = useState(0); // a save the server refused (a map file it could not read) is sent again
  useEffect(() => {
    if (shared.current.rev < 0) return;
    const t = setTimeout(() => {
      const body = JSON.stringify(sanitize(doc()));
      if (body === shared.current.last) return;
      shared.current.last = body;
      const sentFor = openId.current; // an answer that lands after another map opened is not laid on it
      fetch('/api/map', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-sitemap-studio': '1' }, body: JSON.stringify({ doc: JSON.parse(body), baseRev: shared.current.rev }) })
        .then(async (r) => {
          if (r.status === 409) { const s = await r.json(); applyShared(s, `${whoSaved(s.agent)} changed the map meanwhile: showing its version`); }
          else if (r.ok) {
            const s: { rev: number; doc?: MapDoc } = await r.json();
            shared.current.rev = s.rev;
            // The server keeps an agent's name only where its record says so (server/store.ts vouch): show who it saved.
            if (s.doc && JSON.stringify(s.doc) !== body && openId.current === sentFor) takeAuthors(s.doc);
          } else if (r.status >= 500 && shared.current.last === body) { shared.current.last = ''; setTimeout(() => setRetry((n) => n + 1), 2000); }
        }).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [doc, applyShared, takeAuthors, retry]);

  const order = useMemo(() => feedOrder(nodes, edges), [nodes, edges]);
  const orderMap = useMemo(() => new Map(order.map((id, i) => [id, i + 1])), [order]);

  const health = useMemo(() => checkMap(nodes, edges, plan), [nodes, edges, plan.start, plan.days]);
  useSmoothZoom(canvasRef, rf, view !== 'feed');

  // Lay the whole map out left to right or top to bottom (undo brings the old layout back).
  const arrangeMap = (dir: Direction) => {
    const next = arrange(rf.getNodes(), edges, dir);
    setNodes(next.nodes);
    setEdges(next.edges);
    requestAnimationFrame(() => fitToRead(450));
  };

  /*
   * Connecting by hand. An arrow can be let go on a dot or anywhere on a card (the card's "body" handle, nodes.tsx): then
   * it takes the side that faces the other card. A card is never joined to itself, and two cards get one arrow each way.
   */
  const [linking, setLinking] = useState(false); // an arrow is being dragged: the cards show they can take it
  const rewiring = useRef<string | null>(null); // the arrow whose end is being dragged to another card
  /** The two cards of a connection and the sides its arrow uses; null when it joins a card to itself or to nothing. */
  const ends = (c: Connection) => {
    const a = live.current.nodes.find((n) => n.id === c.source), b = live.current.nodes.find((n) => n.id === c.target);
    if (!a || !b || a === b) return null;
    const [out, into] = facing(a, b);
    const side = (h: string | null | undefined, or: string) => (h && h !== 'body' ? h : or);
    return { a, sourceHandle: side(c.sourceHandle, out), targetHandle: side(c.targetHandle, into) };
  };
  const canLink = useCallback((c: { source: string; target: string }) =>
    c.source !== c.target && !live.current.edges.some((e) => e.id !== rewiring.current && e.source === c.source && e.target === c.target), []);
  const onConnect = useCallback((c: Connection) => {
    const to = ends(c);
    if (!to) return;
    if (!canLink(c)) return flash('These two are already connected.');
    const edge = makeEdge({ source: c.source, target: c.target, sourceHandle: to.sourceHandle, targetHandle: to.targetHandle, label: to.a.type === 'decision' ? nextAnswer(live.current.edges, c.source) : undefined });
    setEdges((es) => addEdge(edge, es));
  }, [canLink, flash, setEdges]);
  /** An end of an arrow put on another card: the arrow keeps its label, its dashes and its place in the list. */
  const onReconnect = useCallback((old: { id: string }, c: Connection) => {
    const to = ends(c);
    if (to) setEdges((es) => es.map((e) => (e.id === old.id ? {
      ...makeEdge({ id: e.id, source: c.source, target: c.target, sourceHandle: to.sourceHandle, targetHandle: to.targetHandle, label: typeof e.label === 'string' ? e.label : '', dashed: e.data?.dashed }),
      selected: e.selected,
    } : e)));
  }, [setEdges]);

  const select = useCallback((id: string | null) => {
    setNodes((ns) => ns.map((n) => (n.selected === (n.id === id) ? n : { ...n, selected: n.id === id })));
    setEdges((es) => es.map((e) => (e.selected ? { ...e, selected: false } : e)));
  }, [setEdges, setNodes]);

  // The view is as a fit left it: 'all' the whole map ("."), 'read' the automatic fit (the whole map, or its first pieces). false once the person moves it.
  const atFit = useRef<false | 'all' | 'read'>('read');
  const dragging = useRef(false);
  /*
   * A panel opened for a selection does not move the map more than the selected piece needs (keepInView, below), and
   * closing it puts the view back. `held` is that way back: the view as it was (back, fit), and where this code last
   * put it (at, reached by `until`). Anything else that moves the view drops it: then the view stays where it is.
   */
  const held = useRef<{ back: Viewport; fit: false | 'all' | 'read'; at: Viewport; until: number } | null>(null);
  const [fitNote, setFitNote] = useState(''); // what the opening fit left out, said by the zoom figure until the view moves
  /** The person moved the view (a drag, the wheel, a zoom key or button): no fit holds any more, and there is no way back to keep. */
  const moved = useCallback(() => { atFit.current = false; held.current = null; setFitNote(''); }, []);
  /** The view that holds these cards, set here and now from their own measures: fitView waits for the next round of the nodes, and until then the map is seen as it was (unfitted, when it has just opened). */
  const fitTo = useCallback((ns: AppNode[], duration: number) => {
    const box = document.querySelector('.canvas')?.getBoundingClientRect();
    if (!box || !ns.length) return void rf.fitView({ ...fitOptions(), duration });
    rf.setViewport(getViewportForBounds(getNodesBounds(ns), box.width, box.height, BOARD_ZOOM.minZoom, BOARD_ZOOM.maxZoom, fitOptions().padding), { duration });
  }, [rf]);
  const fitAll = useCallback((duration: number) => { moved(); atFit.current = 'all'; fitTo(rf.getNodes().filter((n) => !n.hidden), duration); }, [rf, moved, fitTo]);
  /*
   * Automatic fits (opening a map, a template, the side panel) keep cards readable: if the whole map would be
   * smaller than READABLE, show its first pieces in reading order instead. "." still shows everything.
   */
  const fitToRead = useCallback((duration: number) => {
    held.current = null;
    atFit.current = 'read';
    setFitNote(''); // what an earlier fit said is no longer what the view shows
    const box = document.querySelector('.canvas')?.getBoundingClientRect();
    const all = rf.getNodes().filter((n) => n.type === 'step' || n.type === 'decision');
    if (!box || !all.length) return void rf.fitView({ ...fitOptions(), duration });
    const pad = fitPad();
    const zoomFor = (ns: typeof all) => { const b = getNodesBounds(ns); return Math.min((box.width - 2 * pad.side) / b.width, (box.height - pad.side - pad.bottom) / b.height); };
    if (zoomFor(all) >= READABLE) return fitTo(rf.getNodes().filter((n) => !n.hidden), duration);
    const byId = new Map(all.map((n) => [n.id, n]));
    const ordered = feedOrder(rf.getNodes() as AppNode[], live.current.edges).map((id) => byId.get(id)!).filter(Boolean); // the arrows, not the tree lines drawn with them
    let k = 1; // on a phone one card can be all that fits readable
    while (k < ordered.length && zoomFor(ordered.slice(0, k + 1)) >= READABLE) k++;
    // At the readable zoom, the first pieces against the left edge (where reading starts), the ones after them in view on their right.
    const first = ordered.slice(0, k), b = getNodesBounds(first), zoom = Math.min(READABLE, zoomFor(first));
    rf.setViewport({ x: pad.side - b.x * zoom, y: pad.side + (box.height - pad.side - pad.bottom - b.height * zoom) / 2 - b.y * zoom, zoom }, { duration });
    if (!hinted.current) { hinted.current = true; const note = fitHint(k, ordered.length); setFitNote(note); setTimeout(() => setFitNote((t) => (t === note ? '' : t)), 9000); } // said once, the first time, for a few seconds
  }, [rf, fitTo]);
  const hinted = useRef(false);
  const fitSoon = useRef(true); // fit as soon as the cards on screen are measured
  const measured = useNodesInitialized();
  // A map that opens is fitted before it is painted: it is never seen unfitted, with a card against the top bar or an edge.
  useLayoutEffect(() => {
    if (measured && fitSoon.current) { fitSoon.current = false; fitToRead(0); }
  }, [measured, fitToRead]);
  // Cards Claude added from the chat come into view once they are measured, never smaller than readable.
  const showSoon = useRef<string[] | null>(null);
  useEffect(() => {
    if (!measured || !showSoon.current) return;
    const ids = showSoon.current;
    showSoon.current = null;
    moved();
    rf.fitView({ ...fitOptions(), nodes: ids.map((id) => ({ id })), duration: 400, minZoom: READABLE, maxZoom: 1 });
  }, [measured, rf, moved]);

  /** Nothing but this code has moved the view since the panel opened: the way back still leads where the person was. */
  const unmoved = useCallback(() => !!held.current && (Date.now() < held.current.until || sameView(rf.getViewport(), held.current.at)), [rf]);
  /*
   * A box on the screen comes clear of the side panel, the floating bar and the edges (MARGIN), at the zoom the person
   * has: the map slides no further than that takes. far: a box wholly out of sight lands in the middle of the room
   * instead (a jump from a list to a card somewhere else on the map).
   */
  const intoView = useCallback((l: number, t: number, r: number, b: number, far = false) => {
    const box = document.querySelector('.canvas')?.getBoundingClientRect();
    if (!box) return;
    const room = { l: box.left + MARGIN, t: box.top + MARGIN, r: box.right - MARGIN, b: box.bottom - fitPad().bottom };
    if (room.r - room.l < 80 || room.b - room.t < 80) return; // no map to speak of beside the panel (a phone): nothing to bring into view
    // Wider or taller than the room: its start shows.
    const slide = (lo: number, hi: number, from: number, to: number) => (hi - lo > to - from || lo < from ? from - lo : hi > to ? to - hi : 0);
    const out = r < box.left || l > box.right || b < box.top || t > box.bottom;
    const dx = far && out ? (room.l + room.r - l - r) / 2 : slide(l, r, room.l, room.r);
    const dy = far && out ? (room.t + room.b - t - b) / 2 : slide(t, b, room.t, room.b);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    const v = rf.getViewport();
    const at = { x: v.x + dx, y: v.y + dy, zoom: v.zoom };
    if (held.current) held.current = unmoved() ? { ...held.current, at, until: Date.now() + 400 } : null;
    rf.setViewport(at, { duration: 350, interpolate: 'linear' }); // a straight slide: the default path zooms out and back in on the way
  }, [rf, unmoved]);
  /**
   * Run once a card or an arrow is selected and its panel has taken its width: the selection lands a frame or more
   * after the click that asked for it. If it is no longer selected by then (an Escape right after), nothing runs.
   */
  const onceSelected = useCallback((id: string, run: () => void, tries = 90) => {
    const is = () => [...live.current.nodes, ...live.current.edges].some((x) => x.id === id && x.selected);
    requestAnimationFrame(() => {
      if (is()) requestAnimationFrame(() => { if (is()) run(); });
      else if (tries > 0) onceSelected(id, run, tries - 1);
    });
  }, []);
  /** The selected piece, brought into view. */
  const keepInView = useCallback((id: string, far = false) => onceSelected(id, () => {
    const n = rf.getNode(id);
    if (!n) return;
    const tl = rf.flowToScreenPosition(n.position);
    const br = rf.flowToScreenPosition({ x: n.position.x + (n.measured?.width ?? 264), y: n.position.y + (n.measured?.height ?? 100) });
    intoView(tl.x, tl.y, br.x, br.y, far);
  }), [rf, intoView, onceSelected]);

  /** A piece picked from somewhere else (a list, the chat, the arrows of the panel, another view): selected, and in view at the zoom the person has. */
  const focus = useCallback((id: string) => {
    // A page its folded site keeps off the map: unfold that site first, so whatever led here (the Feed, a pick in the
    // Overview or the health list, the panel's arrows, Claude) never lands on nothing. One click on the tab folds it back.
    const target = rf.getNode(id) as AppNode | undefined;
    const home = target?.hidden && target.type === 'step' ? target.data.page?.site : undefined;
    if (home) setNodes((ns) => ns.map((n) => (n.id === home && n.type === 'step' ? { ...n, data: withFold(n.data, false) } : n)));
    select(id);
    keepInView(id, true);
  }, [rf, select, keepInView, setNodes]);

  const patchData = useCallback((id: string, patch: Partial<StepData> | Partial<DecisionData> | Partial<LaneData> | Partial<NoteData>) =>
    setNodes((ns) => ns.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...patch } } as AppNode) : n))), [setNodes]);

  /*
   * The site board: a view of the page cards of one site (site.step is its home). It edits the same cards as the map,
   * through the same updates, so undo and the shared map cover it.
   */
  const [site, setSite] = useState<SiteView | null>(null);
  const siteStep = site ? nodes.find((n) => n.id === site.step && isPage(n)) : undefined;
  useEffect(() => { if (site && !siteStep) setSite(null); }, [site, siteStep]);
  useEffect(() => { if (view !== 'map') setSite(null); }, [view]);
  // The Plan lies over the canvas: nothing stays selected behind it (no panel, no "Writing" tag in the bar).
  useEffect(() => { if (view === 'plan') select(null); }, [view, select]);
  // "Back to the journey" returns to the view the site was opened from, on the page it was opened from.
  const siteFrom = useRef<{ view: View; id: string }>({ view: 'map', id: '' });
  /** Any page of a site opens its board, on that page; `page` opens it on another one (a standard page from a card's chip). */
  const openSite = useCallback((id: string, page?: string) => {
    const home = sitePages(live.current.nodes, id)[0]?.node.id;
    if (!home) return;
    onPeekLeave();
    siteFrom.current = { view, id };
    setView('map');
    setSite({ step: home, page: page ?? (id === home ? null : id), picker: false });
  }, [view]);
  const closeSite = () => {
    const { view: from, id } = siteFrom.current;
    setSite(null);
    if (!nodes.some((n) => n.id === id)) return;
    if (from === 'feed') { setView('feed'); setActive(id); setFocusReq({ id, at: Date.now() }); }
    else setTimeout(() => focus(id), 60);
  };
  /*
   * The editorial calendar of an organic channel (social, content): it lies over the view it was opened from, so Back shows
   * that view again. It edits the posts on the channel's card through the same updates, so undo and the shared map cover it.
   * all: it opens on every organic channel at once (an Organic frame's "Open calendar"). A paid channel has no calendar.
   */
  const [cal, setCal] = useState<{ step: string; all: boolean } | null>(null);
  const calStep = cal ? nodes.find((n) => n.id === cal.step && n.type === 'step' && hasCalendar(n.data.kind)) : undefined;
  useEffect(() => { if (cal && !calStep) setCal(null); }, [cal, calStep]);
  useEffect(() => setCal(null), [view]);
  const openCalendar = useCallback((id: string, all = false) => { onPeekLeave(); setCal({ step: id, all }); }, []);
  // A paid channel opens its budget: the Plan, on its row (a Paid frame: on its rows), marked there for a moment.
  const [budget, setBudget] = useState<{ ids: string[]; at: number } | null>(null);
  useEffect(() => { if (view !== 'plan') setBudget(null); }, [view]);
  // The view the Plan was opened from: its Back returns there.
  const prevView = useRef<View>(view);
  const planFrom = useRef<Exclude<View, 'plan'>>('map');
  useEffect(() => { if (view === 'plan' && prevView.current !== 'plan') planFrom.current = prevView.current; prevView.current = view; }, [view]);
  const openBudget = useCallback((ids: string[]) => { onPeekLeave(); setView('plan'); setBudget({ ids, at: Date.now() }); }, []);
  /** A page added on the site board is a card on the map, under its parent; a library kind arrives with its sections in the site's industry words. */
  const addSitePage = (parentId: string, kind?: string) => {
    const ns = live.current.nodes;
    const lp = kind ? libraryPage(kind as Parameters<typeof libraryPage>[0], sitePages(ns, parentId)[0]?.node.data.site?.industry) : undefined;
    const id = crypto.randomUUID().slice(0, 8);
    const next = addPage(ns, parentId, id, { title: lp?.title ?? 'New page', kind, sections: lp?.sections });
    if (!next) { flash('A site holds 60 pages at most.'); return null; }
    setNodes(next);
    return id;
  };
  const removeNode = (id: string) => {
    setNodes((ns) => unhook(ns.filter((n) => n.id !== id), ns.filter((n) => n.id === id)));
    setEdges((es) => es.filter((e) => e.source !== id && e.target !== id));
  };
  /** A whole site from the library, or from Claude's plan: its pages land on the map as cards. */
  const applySite = (next: { nodes: AppNode[]; edges: AppEdge[] } | null) => {
    if (!next) return;
    setNodes(untangle(next.nodes));
    setEdges(next.edges);
  };

  const addNode = (node: Omit<AppNode, 'id' | 'position'>, at?: { x: number; y: number }) => {
    const box = document.querySelector('.canvas')?.getBoundingClientRect();
    const mid = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const c = rf.screenToFlowPosition(mid);
    const center = at ?? freeSpot(rf.getNodes() as AppNode[], { x: Math.round((c.x - 132) / 10) * 10, y: Math.round((c.y - 70) / 10) * 10 });
    const id = crypto.randomUUID().slice(0, 8);
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { ...node, id, position: center, selected: true } as AppNode]);
    return id;
  };

  // The "+" on an email card: the next email of the sequence, right after it in the flow.
  const addNextEmail = useCallback((id: string) => {
    const src = rf.getNode(id) ?? nodes.find((n) => n.id === id); // the Feed has no canvas: fall back to the state
    if (!src || src.type !== 'step') return;
    const nid = crypto.randomUUID().slice(0, 8);
    const next = nextEmail(src, edges, nid);
    setNodes((ns) => untangle([...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), next.node]));
    setEdges(next.edges);
    setActive(nid); // in the Feed the new email is the open step
    setTabAt(null); // in the panel it opens on its Content
    setFocusReq({ id: nid, at: Date.now() });
  }, [rf, nodes, edges, setEdges, setNodes]);

  const addStep = (k: Kind) => addNode({ type: 'step', data: { label: KINDS[k].name, kind: k, color: KIND_COLOR[k] } });
  // A new decision, lane or note opens its text straight away: there is no panel to type in.
  // Decision, Lane and Note start a placing: the piece follows the pointer as a ghost and lands where the person clicks (PlaceGhost).
  const addDecision = () => setPlacing((k) => (k === 'decision' ? null : 'decision'));

  /*
   * The insert menu (Insert.tsx), wherever it is opened from. card: the step follows this card (its "+", or the bar
   * with the card selected: then `choice` also offers "On its own"). drop: where an arrow dragged out of `card`, from
   * its side `handle`, was let go on the canvas (`from`: where it started, in the window, so the arrow stays drawn while
   * the menu is open). edge: the step goes on this arrow. None of them: the bar, on its own.
   */
  const [insert, setInsert] = useState<{ where: Where; opener?: HTMLElement; card?: string; choice?: boolean; handle?: string | null; drop?: { x: number; y: number }; from?: { x: number; y: number }; edge?: string } | null>(null);
  const closeInsert = useCallback(() => setInsert(null), []);
  /** What opened the menu closes it when pressed again. */
  const openInsert = (next: NonNullable<typeof insert>) => { onPeekLeave(); setInsert((cur) => (cur?.opener && cur.opener === next.opener ? null : next)); };
  const boxOf = (el: Element): Where => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const addAfter = useCallback((id: string, opener: HTMLElement) => openInsert({ where: boxOf(opener), opener, card: id }), []);
  const addOnEdge = useCallback((id: string, opener: HTMLElement) => openInsert({ where: boxOf(opener), opener, edge: id }), []);
  useEffect(() => setInsert(null), [view, site, cal]); // the menu belongs to the map: another view, a site board or a calendar closes it
  // The card or the arrow the menu is about went away meanwhile (deleted, undone, another map): the menu goes too.
  useEffect(() => {
    if (insert && ((insert.card && !nodes.some((n) => n.id === insert.card)) || (insert.edge && !edges.some((e) => e.id === insert.edge)))) setInsert(null);
  }, [insert, nodes, edges]);
  /** An arrow let go on the empty canvas: the menu opens there, for a step at that point, connected. Let go on a card it cannot join, it says why. */
  const onConnectEnd: OnConnectEnd = useCallback((ev, state) => {
    setLinking(false);
    if (state.toHandle) { if (!state.isValid && state.toNode?.id !== state.fromNode?.id) flash('These two are already connected.'); return; }
    if (rewiring.current) return; // an end of an arrow let go on nothing goes back where it was
    const at = 'changedTouches' in ev ? ev.changedTouches[0] : ev;
    const under = document.elementFromPoint(at.clientX, at.clientY);
    // Let go on the card it started from (a press on its "+" that slipped a few px): the click on the "+" opens the menu, not this.
    if (!state.fromNode || !state.to || !under?.closest('.react-flow__renderer') || under.closest<HTMLElement>('.react-flow__node')?.dataset.id === state.fromNode.id) return;
    openInsert({ where: { x: at.clientX, y: at.clientY }, card: state.fromNode.id, handle: state.fromHandle?.id, drop: state.to, from: rf.flowToScreenPosition(state.from) });
  }, [flash]);
  /** What the menu picked goes on the map: after its card, where the arrow was let go, on its arrow, or on its own. One undo step; the new card is selected, its name ready to be typed over. */
  const insertPick = (pick: Pick, own: boolean) => {
    const from = insert;
    setInsert(null);
    if (!from) return;
    const source = own ? undefined : from.card;
    if (pick === 'next-email') return void (source && addNextEmail(source));
    const id = crypto.randomUUID().slice(0, 8);
    const card = (pick === 'decision' ? { id, type: 'decision', position: { x: 0, y: 0 }, data: { label: 'Yes or no?' } }
      : { id, type: 'step', position: { x: 0, y: 0 }, data: { label: KINDS[pick].name, kind: pick, color: KIND_COLOR[pick] } }) as AppNode;
    const { nodes: ns, edges: es } = live.current;
    const next = from.edge ? insertOnEdge(ns, es, from.edge, card) : !source ? null : from.drop ? addAt(ns, es, source, from.handle, from.drop, card) : addNext(ns, es, source, card);
    // Until its name is typed, Ctrl+Z in that field takes the new card back (the keyboard's `kept`).
    const named = (nid: string) => { kept.current = nid; setTabAt(null); /* a new card opens on its Content */ if (pick === 'decision') setEditing(nid); else setFocusReq({ id: nid, at: Date.now(), title: true }); };
    if (!next) return from.edge || source ? undefined : named(pick === 'decision' ? addNode({ type: 'decision', data: card.data }) : addStep(pick)); // on its own, as the number keys add it
    commit({ nodes: next.nodes.map((n) => (!!n.selected === (n.id === id) ? n : { ...n, selected: n.id === id })), edges: next.edges.map((e) => (e.selected ? { ...e, selected: false } : e)) });
    named(id);
    keepInView(id);
  };
  // The side each card's "+" is on: the way its arrows run (flow.ts: flowDir). Positions only matter through the map's shape.
  const shape = useMemo(() => flowDir(nodes, []), [nodes]);
  const flowsDown = useMemo(() => new Set(nodes.filter((n) => (n.type === 'step' || n.type === 'decision') && flowDir(nodes, edges, n.id) === 'TB').map((n) => n.id)), [edges, shape, nodes.length]);
  // The sticky notes on each card: where each note sits says which card it is about.
  const stuckNotes = useMemo(() => notesOn(nodes), [nodes]);
  const cardActions = useMemo(() => ({ notes: stuckNotes, openSite, openCalendar, openBudget, plan: { currency: plan.currency, days: plan.days, start: plan.start }, addAfter, down: (id: string) => flowsDown.has(id), adding: insert?.opener && insert.card && !insert.choice ? insert.card : null }),
    [stuckNotes, openSite, openCalendar, openBudget, plan.currency, plan.days, plan.start, addAfter, flowsDown, insert]);
  const edgeActions = useMemo(() => ({ insert: addOnEdge, adding: insert?.edge ?? null }), [addOnEdge, insert]);
  const addLane = () => setPlacing((k) => (k === 'lane' ? null : 'lane'));
  const [placing, setPlacing] = useState<Placing | null>(null);
  const placeAt = (kind: Placing, at: { x: number; y: number }) => {
    const { w, h } = PLACE[kind];
    const spot = { x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2) };
    setEditing(addNode(kind === 'note' ? { type: 'note', width: 180, height: 180, data: { text: '', by: 'you' } }
      : kind === 'decision' ? { type: 'decision', data: { label: 'Yes or no?' } }
      : { type: 'lane', width: 480, height: 220, zIndex: -1, data: { label: 'Lane', color: 'gray' } }, spot));
    setPlacing(null);
  };
  const addNote = () => {
    const on = node ?? nodes.find((n) => n.selected && n.type === 'decision');
    // With no card selected, the note is placed by hand like a decision or a lane.
    if (!on) return setPlacing((k) => (k === 'note' ? null : 'note'));
    const id = addNode({ type: 'note', width: 180, height: 180, data: { text: '', by: 'you' } });
    if (on) {
      // On the card's top right corner, its bottom 8px over the card's top edge: it belongs to that card (flow.ts notesOn).
      // A note is as tall as its words, so it is placed once it has been measured.
      const box = sizeOf(on);
      const place = (w: number, h: number) => setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, position: { x: on.position.x + box.w - w + 16, y: on.position.y + 8 - h } } : n)));
      place(180, 180);
      requestAnimationFrame(() => requestAnimationFrame(() => { const m = rf.getNode(id)?.measured; if (m?.width && m.height) place(m.width, m.height); }));
    }
    setEditing(id);
  };

  // ---------- Your maps: open another, make one, rename, duplicate, download, delete (the map menu) ----------
  const moving = useRef(false);
  /**
   * One move at a time. One that takes the open map off the screen (away) waits while Claude works on it: its answer
   * would land on another map. If the library cannot save, nothing moves and the open map stays open.
   */
  const move = async (run: (l: MapLibrary) => Promise<unknown>, away = true) => {
    const l = lib.current;
    if (!l || moving.current) return;
    if (away && busy) return flash('Claude is still working on this map: stop it or wait, then try again.');
    moving.current = true;
    try { await run(l); } catch { flash('Your maps could not be saved, so nothing was changed. The open map stays open.', 6000); }
    moving.current = false;
    refreshMaps();
  };
  const newMap = (d: MapDoc) => move((l) => createMap(l, d));
  const openMap = (id: string) => move(async (l) => {
    if (id === openId.current) return;
    const next = await l.get(id);
    if (!next) return flash('That map is no longer in your maps.');
    await leave(l);
    openDoc(next.doc);
  });
  const renameMap = (id: string, to: string) => {
    if (id === openId.current) return setName(to);
    // A new name is no edit of the map: it keeps its place in the list.
    move(async (l) => { const e = await l.get(id); if (e) await l.put({ ...e.doc, name: to }, e.updatedAt); }, false);
  };
  const duplicateMap = (id: string) => move(async (l) => {
    const d = id === openId.current ? sanitize(docNow.current()) : (await l.get(id))?.doc;
    if (!d) return;
    const copy = await addMap(l, { ...d, id: undefined, name: `${d.name} copy`.slice(0, 120) });
    flash(`Duplicated as "${copy.name}"`);
  }, false);
  const deleteMap = (id: string) => move(async (l) => {
    if (id === openId.current) {
      // The open map goes: the most recently edited of the others takes the screen first. The only map stays.
      const next = (await l.list()).find((m) => m.id !== id);
      const e = next && (await l.get(next.id));
      if (!e) return;
      openDoc(e.doc);
    }
    await l.remove(id);
    localStorage.removeItem(chatKey({ id })); // its chat goes with it
  }, id === openId.current);

  const openTemplate = (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id);
    if (t) newMap(t.build());
  };

  const saveFile = (d: MapDoc = sanitize(doc())) => {
    const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    download(url, `${slug(d.name)}.json`);
    URL.revokeObjectURL(url);
  };
  const downloadMap = async (id: string) => {
    const d = id === openId.current ? sanitize(doc()) : (await lib.current?.get(id).catch(() => null))?.doc;
    if (d) saveFile(d); else flash('That map is no longer in your maps.');
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    try { newMap(fromElsewhere(JSON.parse(await file.text()))); } catch (err) { flash(err instanceof Error ? err.message : 'Could not open this file'); }
  };

  const exportImage = async (format: 'png' | 'svg') => {
    if (view === 'feed') setView('map');
    await new Promise((r) => requestAnimationFrame(r));
    const all = rf.getNodes().filter((n) => !n.hidden); // what is displayed: no page a folded site keeps off the map, no lane or note switched off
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
    if (e.altKey && !mod && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !site) {
      e.preventDefault();
      const by = e.key === 'ArrowDown' ? 1 : -1;
      // In the Feed the open step moves one place (its row in the outline); on the map the next step's text opens.
      if (view !== 'feed') jumpStep(by);
      else if (picked && order[order.indexOf(picked) + by]) moveInFeed(picked, by < 0 ? order[order.indexOf(picked) - 1] : order[order.indexOf(picked) + 2] ?? null);
      return;
    }
    // Right after Keep, Ctrl+Z in that step's fields takes Claude's text back (the browser's own undo cannot: React set the value).
    // The same right after a card was added from the insert menu: its name has the cursor, and Ctrl+Z there takes the card back.
    if (typing && mod && k === 'z' && !e.shiftKey && kept.current && (el.closest('[data-step]')?.getAttribute('data-step') ?? el.closest<HTMLElement>('.react-flow__node')?.dataset.id) === kept.current) {
      e.preventDefault();
      kept.current = null;
      travel('undo');
      return;
    }
    if (typing) { if (e.key === 'Escape') (el as HTMLElement).blur(); return; }
    if (howOpen) { if (e.key === 'Escape') setHowOpen(false); return; } // the dialog is read: no key acts on the map behind it
    if (agentsOpen) { if (e.key === 'Escape') setAgentsOpen(false); return; }
    if (insert && e.key === 'Escape') return setInsert(null); // the menu without the cursor in it (a phone)
    if (mod && k === 'z') { e.preventDefault(); travel(e.shiftKey ? 'redo' : 'undo'); return; }
    if (mod && k === 'y') { e.preventDefault(); travel('redo'); return; }
    if (mod && k === 'd') { e.preventDefault(); duplicate(); return; }
    if (mod || e.altKey) return;
    // The calendar has its own keys (the map's would act behind it). An Esc that closes the shortcuts list is marked as used, so it does not also close the calendar.
    if (cal) { if (e.key === 'Escape' && keysOpen) { e.preventDefault(); setKeysOpen(false); } return; }
    if (site) {
      if (e.key === 'Escape') { if (keysOpen) setKeysOpen(false); else if (site.picker) setSite({ ...site, picker: false }); else if (site.page) setSite({ ...site, page: null }); else if (side) setSide(null); else closeSite(); return; }
      if (e.key === '/') { e.preventDefault(); openChat(); return; }
      if (e.key === '?') { setKeysOpen((o) => !o); return; }
      if (k === 'f') return setView('feed');
      if (k === 's') return setView('sim');
      return; // the journey's shortcuts would act on the map behind the board
    }
    if (e === fresh.current) return; // this press selected the card it was on (below): it does nothing more
    if (e.key === 'Enter' && view === 'map' && node?.type === 'step' && hasSections(node.data.kind) && !el.closest('button, a')) return openSite(node.id);
    if (e.key === 'Enter' && view === 'map' && node?.type === 'step' && trafficOf(node.data.kind) && !el.closest('button, a')) return hasCalendar(node.data.kind) ? openCalendar(node.id) : openBudget([node.id]);
    if (e.key === 'Enter' && view === 'map' && node && (node.type === 'decision' || node.type === 'lane' || node.type === 'note') && !el.closest('button, a')) { e.preventDefault(); return setEditing(node.id); }
    // Escape clears the selection; with nothing selected it closes the panel held open for the chat.
    if (e.key === 'Escape') { setKeysOpen(false); if (keysOpen || selectedNodes.length || selectedEdges.length) select(null); else setSide(null); return; }
    if (e.key === '?') { setKeysOpen((o) => !o); return; }
    if (e.key === '/') { e.preventDefault(); if (view !== 'plan') openChat(); return; }
    if (k === 'm') return setView('map');
    if (k === 'f') return setView('feed');
    if (k === 's') return setView('sim');
    if (k === 'p') return setView('plan');
    if (view === 'plan') return; // the map's own shortcuts would act on the canvas behind the plan
    if (k === 'o') return setOverviewOpen((o) => !o);
    if (view === 'feed') return; // the Feed has its own keys for its outline (J, K, the arrows, Enter)
    if (zoomKey(e, rf, () => (simOn ? simFit : fitAll)(400))) { if (e.key !== '.') moved(); return; } // the same keys as the site board (smoothZoom.ts)
    if (k === 'v') return setTool('select');
    if (k === 'h') return setTool('hand');
    if (KIND_HOTKEY.has(e.key)) return addStep(KIND_HOTKEY.get(e.key)!);
    if (k === 'a') {
      e.preventDefault(); // the key must not land in the search field it opens
      // The same "+" a click would press: on the selected arrow, on the selected card, else the bar's.
      const plus = edge ? `.react-flow__edge-toolbar[data-id="${CSS.escape(edge.id)}"] .ed-plus` : node?.type === 'step' || node?.type === 'decision' ? `.react-flow__node[data-id="${CSS.escape(node.id)}"] .add-next` : '';
      return void (document.querySelector<HTMLElement>(plus || '.fb-step') ?? document.querySelector<HTMLElement>('.fb-step'))?.click();
    }
    if (k === 'd') { e.preventDefault(); return addDecision(); } // the key must not land in the text it opens
    if (k === 'l') { e.preventDefault(); return addLane(); }
    if (k === 'n') { e.preventDefault(); return addNote(); }
  };
  /*
   * A key on a card that has the focus and is not selected. React Flow selects such a card on Enter, on Space and on
   * Escape too, and its update lands before the handler above runs, which then met the card as already selected: one
   * Enter selected a page and opened its site, one Escape selected a card and cleared it again (its panel opened for a
   * frame). So, before React Flow hears the key: Escape never selects, and an Enter or a Space that selects does only that.
   */
  const fresh = useRef<KeyboardEvent | null>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    const first = (e: KeyboardEvent) => {
      const card = e.target instanceof HTMLElement && !e.target.closest('input, textarea, select, [contenteditable="true"]') ? e.target.closest<HTMLElement>('.react-flow__node') : null; // typing in a card is no key on the card
      if (!card || live.current.nodes.find((n) => n.id === card.dataset.id)?.selected) return;
      if (e.key === 'Escape') { e.stopPropagation(); on(e); }
      else if (e.key === 'Enter' || e.key === ' ') fresh.current = e;
    };
    window.addEventListener('keydown', on);
    window.addEventListener('keydown', first, true);
    return () => { window.removeEventListener('keydown', on); window.removeEventListener('keydown', first, true); };
  }, []);

  // ---------- Studio (Claude) ----------
  const needKey = () => {
    if (hosted) { flash('Claude works when you run Funnelplan on your computer: see the README.'); return true; }
    if (!claudeOn) { flash('Claude is off: turn it on with its switch (press /).'); return true; }
    if (claude && !claude.connected) { flash('Claude Code is not set up on this computer: install it, sign in with "claude", then reload.'); return true; }
    return false;
  };

  const stop = () => abort.current?.abort();

  // A step's brief from Claude: the empty lines filled, the person's kept; with all four written, a new brief (Undo brings them back).
  const runBrief = async (id: string) => {
    if (needKey() || busy) return;
    setFail(null);
    const n = live.current.nodes.find((m) => m.id === id);
    const all = n?.type === 'step' && BRIEF.every((f) => n.data.brief?.[f.key]);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ kind: 'brief', id });
    try {
      patchData(id, { brief: await writeBrief(doc(), id, ctrl.signal, all) });
    } catch (err) {
      if (!ctrl.signal.aborted) failed(`brief:${id}`, err);
    } finally {
      setBusy(null);
    }
  };
  // Three instructions for one step, from the map's goal and topic.
  const runTodo = async (id: string) => {
    if (needKey() || busy) return;
    if (!goal && !topic) flash('Tip: set the goal and topic in Plan, so the instructions serve them.');
    setFail(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ kind: 'todo', id });
    try {
      patchData(id, { todo: await writeTodo(doc(), id, ctrl.signal) });
    } catch (err) {
      if (!ctrl.signal.aborted) failed(`todo:${id}`, err);
    } finally {
      setBusy(null);
    }
  };

  /*
   * Claude writes into a preview under the field (the draft); the person's text changes only on Keep, as one undo step.
   * direct: "Write all" fills empty pieces straight away (nothing of the person's is there to replace; undo covers it).
   */
  const [draft, setDraft] = useState<Draft | null>(null);
  const kept = useRef<string | null>(null); // the step Claude's text was just kept on, or the card just added: Ctrl+Z in its fields undoes that
  const runWrite = async (id: string, instruction = '', opts: WriteOpts & { direct?: boolean } = {}) => {
    if (needKey() || busy) return false;
    const variants = opts.variants ?? /\b3 variants\b/i.test(instruction);
    setFail(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ kind: 'write', id });
    if (!opts.direct) setDraft({ id, section: opts.section, instruction, variants, texts: [''], done: false });
    try {
      const full = await writeStep(doc(), id, instruction, ctrl.signal, (t) => { if (!opts.direct) setDraft((dr) => dr && { ...dr, texts: [t] }); }, { section: opts.section, variants });
      if (opts.direct) {
        const n = live.current.nodes.find((x) => x.id === id);
        if (n?.type === 'step') patchData(id, parseDraft(n.data, full, opts.section));
      } else setDraft((dr) => dr && { ...dr, texts: variants && splitVariants(full).length > 1 ? splitVariants(full) : [full.trim()], done: true });
      return true;
    } catch (err) {
      if (!ctrl.signal.aborted) failed(`write:${id}`, err, { instruction, opts: { section: opts.section, variants: opts.variants } });
      // Stopped half way: what came so far stays in the preview, to keep or discard.
      setDraft((dr) => (dr && dr.texts[0].trim() ? { ...dr, done: true } : null));
      return false;
    } finally {
      setBusy(null);
    }
  };
  const keepDraft = (i: number) => {
    const n = draft && live.current.nodes.find((x) => x.id === draft.id);
    if (!draft || n?.type !== 'step') return setDraft(null);
    record(); // what was typed before is its own undo step
    patchData(draft.id, parseDraft(n.data, draft.texts[i], draft.section));
    kept.current = draft.id;
    setDraft(null);
  };
  const retryDraft = () => { if (draft) runWrite(draft.id, draft.instruction, { section: draft.section, variants: draft.variants }); };
  /** Edits made by the person: after one, Ctrl+Z in a field is the field's own undo again. */
  const editData = useCallback((id: string, patch: Partial<StepData> & { label?: string }) => {
    if (kept.current === id) kept.current = null;
    patchData(id, patch);
  }, [patchData]);

  const toWrite = () => order.filter((id) => { const n = nodes.find((x) => x.id === id); return n?.type === 'step' && !hasCalendar(n.data.kind) && stepState(n.data, plan)?.is === 'todo' && !isWritten(n.data); });
  /** What Write all cannot do: organic channels with no post in the plan's window. Their posts are planned on their calendar. */
  const noPosts = () => nodes.filter((n) => n.type === 'step' && hasCalendar(n.data.kind) && stepState(n.data, plan)?.is === 'todo').length;
  const nothingToWrite = () => { const c = noPosts(); return !order.length ? 'No steps yet: add some first.' : c ? `Every step has its words. ${c === 1 ? 'One channel has' : `${c} channels have`} no post in the plan yet: plan ${c === 1 ? 'it' : 'them'} on ${c === 1 ? 'its' : 'their'} calendar.` : 'Every step already has content.'; };
  const writeAll = async () => {
    const todo = toWrite();
    if (!todo.length) return flash(nothingToWrite(), 6000);
    if (needKey()) return; // the Feed has asked first, in its own words
    for (const id of todo) {
      setActive(id); // the step being written is the open one
      if (!(await runWrite(id, '', { direct: true }))) break;
    }
  };

  // Claude draws a new map from the words: a map of its own, the one that was open stays in the library. (A change to the open map is asked for in the chat.)
  // show: what the drawing card says was asked (a long built prompt is not shown); finish: a last pass on the map drawn.
  const runMap = async (prompt: string, { show = prompt, finish }: { show?: string; finish?: (d: MapDoc) => MapDoc } = {}) => {
    if (needKey() || busy) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const from = Date.now();
    setBusy({ kind: 'map', chars: 0, prompt: show, from, progress: drawProgress('') });
    try {
      const drawn = await drawMap(prompt, null, ctrl.signal, (chars, text) => setBusy({ kind: 'map', chars, prompt: show, from, progress: drawProgress(text) }));
      const d = finish ? finish(drawn) : drawn;
      readyTitle.current = document.hidden; // drawn while the tab was away: its title says so until the person is back
      if (view === 'feed') setView('map');
      if (!lib.current) loadDoc(d);
      else await createMap(lib.current, d).catch(() => { throw new StudioError('The map was drawn, but your maps could not be saved, so it was not opened.'); });
      flash('Map drawn');
    } catch (err) {
      flash(err instanceof StudioError ? err.message : 'Something went wrong while drawing.');
    } finally {
      setBusy(null);
    }
  };

  const selectedNodes = nodes.filter((n) => n.selected);
  const selectedEdges = edges.filter((e) => e.selected);
  const node = selectedNodes.length === 1 && selectedEdges.length === 0 ? selectedNodes[0] : null;
  const edge = selectedEdges.length === 1 && selectedNodes.length === 0 ? selectedEdges[0] : null;
  // The Feed's open step: the row picked in its outline; the first one until a row is picked, or once the picked one is gone (an undo).
  const [active, setActive] = useState<string | null>(null);
  const picked = view !== 'feed' ? null : active && order.includes(active) ? active : order[0] ?? null;
  // The chat is about the open step, until its "About" chip is closed: then it is about the whole map, until another row is picked.
  const [askMap, setAskMap] = useState(false);
  const pickStep = (id: string) => { setActive(id); setAskMap(false); };
  /** A row moved in the Feed's outline: the map changes as one undo step, or a line says why it cannot. */
  const moveInFeed = (id: string, beforeId: string | null) => {
    const { nodes: ns, edges: es } = live.current;
    const was = feedOrder(ns, es);
    const r = moveStep(ns, es, id, beforeId);
    if ('refused' in r) return flash(r.refused, 5000);
    if (r.nodes === ns && r.edges === es) return;
    commit({ nodes: untangle(r.nodes), edges: r.edges });
    pickStep(id);
    // Branches read side by side, so a row cannot always sit where it was dropped: say where its arrows put it.
    const now = feedOrder(r.nodes, r.edges);
    const i = now.indexOf(id);
    // Say what changed, with Undo: a drop can rewire arrows, and the map is not on screen to show it.
    const title = (nid?: string) => { const n = nid ? r.nodes.find((x) => x.id === nid) : undefined; return n && (n.type === 'step' || n.type === 'decision') ? `"${n.data.label.replace(/\s+/g, ' ').trim() || 'Untitled'}"` : ''; };
    const rewired = r.edges.length !== es.length || r.edges.some((e) => !es.some((o) => o.source === e.source && o.target === e.target));
    const where = now[i - 1] && now[i + 1] ? `between ${title(now[i - 1])} and ${title(now[i + 1])}` : now[i - 1] ? `after ${title(now[i - 1])}` : `before ${title(now[i + 1])}`;
    const off = now[i - 1] !== was[(beforeId === null ? was.length : was.indexOf(beforeId)) - 1] && now[i + 1] !== beforeId;
    flash(`${title(id)} now reads ${where}${rewired ? ': its arrows were rewired' : ''}${off ? `, as ${i + 1} of ${now.length}, where its arrows put it` : ''}.`, 6000, false, { label: 'Undo', run: () => travel('undo') });
  };
  // ---------- The chat (the right panel's Claude tab, on the map and on the site board) ----------
  const uid = () => crypto.randomUUID().slice(0, 8);
  const openChat = () => { setOverviewOpen(false); setSide('claude'); setChatFocus(Date.now()); };
  useEffect(() => { if (overviewOpen) setSide(null); }, [overviewOpen]); // the overview takes the panel's place
  /** The card the chat is about: the step selected on the map, the step open in the Feed, or the page open on the site board. */
  const aboutNode: StepNode | null = (() => { const n = site ? nodes.find((m) => m.id === site.page) : view === 'feed' ? (askMap ? undefined : nodes.find((m) => m.id === picked)) : node; return n?.type === 'step' ? n : null; })();
  const patchTurn = (id: string, patch: Partial<Extract<ChatTurn, { role: 'claude' }>>, key?: string) =>
    setTurns((ts) => ts.map((t) => (t.id === id && t.role === 'claude' ? { ...t, ...patch } : t)), key);
  /*
   * Everything typed in the chat is one request. Claude always says something. A map (or a site plan) it returns lands
   * as one undo step, with a card that says what changed; a step it writes waits in the thread for Keep, so the
   * person's text is never written over. `again`: answer that turn anew, from the message before it.
   */
  const sendChat = async (message: string, again?: string, aboutId?: string) => {
    const text = message.trim();
    if (!text || busy || hosted || !claudeOn) return;
    const key = chatId;
    const mapWas = openId.current;
    // A rework of a draft is about the draft's step, whatever is selected now.
    const named = aboutId ? nodes.find((n): n is StepNode => n.id === aboutId && n.type === 'step') : undefined;
    const about = named ?? aboutNode;
    const at = Date.now();
    const id = again ?? uid();
    const said = again ? turns.slice(0, Math.max(0, turns.findIndex((t) => t.id === again) - 1)) : turns;
    const blank: ChatTurn = { id, role: 'claude', text: '', at, state: 'working' };
    setTurns((ts) => (again ? ts.map((t) => (t.id === again ? blank : t))
      : [...ts, { id: uid(), role: 'you', text, at, ...(about && { about: { id: about.id, label: about.data.label.replace(/\s+/g, ' ') } }) }, blank]), key);
    if (claude && !claude.connected) return patchTurn(id, { state: 'error', text: 'Claude Code is not set up on this computer: install it, sign in with "claude", then reload.' }, key);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ kind: 'chat', chars: 0, phase: 'Reading the map' });
    try {
      const a = await chat(doc(), said, text, about?.id ?? null, ctrl.signal, (p) => { setBusy({ kind: 'chat', chars: p.chars, phase: p.phase }); if (p.say) patchTurn(id, { text: p.say }, key); }, { site: site?.step });
      if (openId.current !== mapWas) return; // another map took the screen meanwhile (Claude Code started one): the answer is not laid on it
      const now = live.current;
      let next = now;
      if (a.map) {
        // Laid over the open map, never in its place: its goal, its topic and its plan stay as they are.
        const d = keepRest(doc(), toDoc(a.map, now.nodes));
        if (d.nodes.some((n) => n.type === 'step' || n.type === 'decision')) {
          if (a.map.name?.trim()) setName(d.name);
          if (d.description) setDescription(d.description);
          next = { nodes: untangle(folded(d.nodes, d.edges)), edges: d.edges };
        }
      }
      if (a.site && site) {
        const planned = planSite(next.nodes, next.edges, site.step, a.site);
        if (planned) next = { nodes: untangle(planned.nodes), edges: planned.edges };
      }
      const summary = describeChange(now, next);
      const change = summary ? { summary, undo: commit(next) } : undefined;
      // A map drawn on an empty board is fitted; cards added to a map come into view (they land to the right of it).
      const had = new Set(now.nodes.map((n) => n.id));
      const fresh = next.nodes.filter((n) => !had.has(n.id)).map((n) => n.id);
      if (change && !site && fresh.length) {
        if (!now.nodes.some((n) => n.type === 'step' || n.type === 'decision')) fitSoon.current = true;
        else showSoon.current = fresh;
      }
      // The step it wrote: the one it names (it may be new on the map), else the card in context.
      const target = a.write && (next.nodes.find((n) => n.id === a.write!.step && n.type === 'step') ?? next.nodes.find((n) => n.id === about?.id));
      const texts = a.write && /\bvariants\b/i.test(text) ? splitVariants(a.write.text) : [];
      const draft: Draft | undefined = a.write && target ? { id: target.id, instruction: text, variants: texts.length > 1, texts: texts.length > 1 ? texts : [a.write.text], done: true } : undefined;
      const lost = a.write && !target ? 'The text it wrote was for a step that is not on the map: click the card and ask again.' : '';
      patchTurn(id, { text: [a.say || (change ? 'Done.' : draft ? 'Here is a draft.' : lost ? '' : 'Claude had nothing to add.'), lost].filter(Boolean).join('\n\n'), state: 'done', change, draft, took: Date.now() - at }, key);
    } catch (err) {
      if (ctrl.signal.aborted) patchTurn(id, { state: 'stopped' }, key);
      else patchTurn(id, { state: 'error', text: err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.' }, key);
    } finally {
      setBusy(null);
    }
  };
  // The queue: the next message goes once Claude is free; after an error or a Stop it waits for its own Send.
  useEffect(() => { setQueue([]); }, [chatId]);
  useEffect(() => {
    if (busy || !queue.length || !claudeOn) return;
    const last = turns[turns.length - 1];
    if (last?.role === 'claude' && (last.state === 'error' || last.state === 'stopped')) return;
    setQueue((q) => q.slice(1));
    sendChat(queue[0].text);
  }, [busy, queue]); // eslint-disable-line react-hooks/exhaustive-deps
  const sendQueued = (qid: string) => {
    const q = queue.find((m) => m.id === qid);
    if (!q || busy) return;
    setQueue((list) => list.filter((m) => m.id !== qid));
    sendChat(q.text);
  };
  /** The quick reworks of a draft, sent as plain messages about its step, so the thread says what was asked. */
  const refineDraft = (turnId: string, how: Refine) => {
    const t = turns.find((x) => x.id === turnId);
    const dr = t?.role === 'claude' ? t.draft : undefined;
    const n = dr && nodes.find((x) => x.id === dr.id);
    if (!dr || n?.type !== 'step') return;
    const name = n.data.label.replace(/\s+/g, ' ').trim();
    const msg = { shorter: `Make the draft for "${name}" shorter: the same point in a third fewer words.`, angle: `Write the draft for "${name}" from another angle: a new hook and opening, the same offer.`, variants: `Write 3 variants of the draft for "${name}".` }[how];
    if (busy) setQueue((q) => [...q, { id: uid(), text: msg }]);
    else sendChat(msg, undefined, dr.id);
  };
  /** Try again: the answer to that turn is asked for anew. */
  const retryTurn = (turnId: string) => {
    const before = turns[turns.findIndex((t) => t.id === turnId) - 1];
    if (before?.role === 'you') sendChat(before.text, turnId);
  };
  /** Keep on a draft in the chat: the text goes on its step as one undo step, and the thread says so, with Undo. */
  const keepChatDraft = (turnId: string, i: number) => {
    const t = turns.find((x) => x.id === turnId);
    const dr = t?.role === 'claude' ? t.draft : undefined;
    const n = dr && live.current.nodes.find((x) => x.id === dr.id);
    if (!dr || n?.type !== 'step') return patchTurn(turnId, { draft: undefined });
    const data = { ...n.data, ...parseDraft(n.data, dr.texts[i], dr.section) };
    const undo = commit({ nodes: live.current.nodes.map((m) => (m.id === n.id ? ({ ...n, data } as AppNode) : m)), edges: live.current.edges });
    kept.current = dr.id;
    setTurns((ts) => [...ts.map((x) => (x.id === turnId && x.role === 'claude' ? { ...x, draft: undefined } : x)),
      { id: uid(), role: 'claude', text: '', at: Date.now(), state: 'done', change: { summary: `Kept on ${n.data.label.replace(/\s+/g, ' ')}: ${wordsOf(data)} words`, undo } }]);
  };
  /** Undo on a change's card: only while that change is still the last thing that happened to the map. */
  const undoChat = (turnId: string) => {
    const t = turns.find((x) => x.id === turnId);
    if (t?.role !== 'claude' || !t.change || t.change.undo !== hist.current.seq) return;
    travel('undo');
    patchTurn(turnId, { change: { ...t.change, undo: -1 } });
  };
  /** "Write every empty step": the Feed's Write all, told in the thread. The chat has asked first, in its own words. */
  const chatWriteAll = async () => {
    if (busy) return;
    const todo = toWrite();
    const id = uid();
    const off = claude && !claude.connected;
    const none = !todo.length ? nothingToWrite() : '';
    setTurns((ts) => [...ts, { id: uid(), role: 'you', text: 'Write every empty step', at: Date.now() },
      { id, role: 'claude', at: Date.now(), ...(off ? { state: 'error', text: 'Claude Code is not set up on this computer: install it, sign in with "claude", then reload.' } : none ? { state: 'done', text: none } : { state: 'working', text: '' }) }]);
    if (off || none) return;
    let done = 0;
    for (const sid of todo) {
      const n = live.current.nodes.find((x) => x.id === sid);
      patchTurn(id, { text: `Writing ${done + 1} of ${todo.length}: ${n?.type === 'step' ? n.data.label.replace(/\s+/g, ' ') : ''}` });
      if (!(await runWrite(sid, '', { direct: true }))) break;
      done++;
    }
    patchTurn(id, done === todo.length ? { state: 'done', text: `Wrote ${done} ${done === 1 ? 'step' : 'steps'}. ${MOD} Z takes them back, one at a time.` } : { state: 'stopped', text: `Wrote ${done} of ${todo.length}.` });
  };

  // ---------- Path highlight: the selected piece, what leads to it and where it goes ----------
  const focusId = node && (node.type === 'step' || node.type === 'decision') ? node.id : null;
  const simKey = JSON.stringify([
    nodes.map((n) => (n.type === 'step' ? [n.id, n.data.kind, n.data.rate, n.data.days, n.data.reach, platformOf(n.data)?.id, n.data.lead, capturesLead(n), n.data.page?.kind, postsInWindow(n.data, plan).length] : n.type === 'decision' ? [n.id, n.data.rate] : 0)),
    edges.map((e) => [e.source, e.target, e.label, e.data?.dashed]),
  ]);
  // What if: the one step whose share is changed for this run, on a copy of the map. A step that is gone ends it.
  const tried = whatIf && nodes.some((n) => n.id === whatIf.id) ? whatIf : undefined;
  const simNodes = useMemo(() => (tried ? nodes.map((n) => (n.id === tried.id && (n.type === 'step' || n.type === 'decision') ? ({ ...n, data: { ...n.data, rate: tried.rate } } as AppNode) : n)) : nodes), [nodes, tried]);
  const simParams = { people: simPeople ?? EXAMPLE_PEOPLE, days: simDays, niche: plan.niche, start: plan.start };
  const simResult = useMemo(() => (simOn && health.path ? simulate(simNodes, edges, simParams) : null), [simOn, simKey, simPeople, simDays, plan.niche, health.path, tried?.id, tried?.rate]); // eslint-disable-line react-hooks/exhaustive-deps
  const simBase = useMemo(() => (simOn && health.path && tried ? simulate(nodes, edges, simParams) : null), [simOn, simKey, simPeople, simDays, plan.niche, health.path, !!tried]); // eslint-disable-line react-hooks/exhaustive-deps
  // With a budget or posts on the map the people come from the plan, not from the People number.
  // noRate: the channels whose views send nobody on (no click rate), named so their 0 does not read as a fault.
  const simFromPlan = simResult?.seen.size ? { views: [...simResult.seen.values()].reduce((a, b) => a + b, 0), clicks: [...simResult.clicks.values()].reduce((a, b) => a + b, 0),
    noRate: noClicks(simResult).map((id) => { const n = nodes.find((m) => m.id === id); return n?.type === 'step' ? n.data.label.replace(/\s+/g, ' ').trim() || 'Untitled' : 'Untitled'; }) } : undefined;
  const replaying = useRef(false);
  useEffect(() => { setPlaying(replaying.current); replaying.current = false; resetSim(simResult); }, [simResult]);
  // The run's result stays in the simulation bar once the last day has played (no toast): who converted, and the step most people left at.
  const runNow = useRef<Omit<SimRun, 'id' | 'at'> | null>(null);
  const simEnd = useCallback(() => {
    setPlaying(false);
    const r = runNow.current;
    if (!r) return;
    const same = (a: Omit<SimRun, 'id' | 'at'>, b: Omit<SimRun, 'id' | 'at'>) => a.people === b.people && a.days === b.days && a.whatIf?.id === b.whatIf?.id && a.whatIf?.rate === b.whatIf?.rate
      && a.entered === b.entered && a.leads === b.leads && a.converted === b.converted;
    setRuns((list) => (list.length && same(list[list.length - 1], r) ? list : [...list, compact({ id: uid(), at: Date.now(), ...r })].slice(-RUNS_KEPT)));
  }, []);
  const simDrop = useMemo(() => simResult && biggestDrop(simResult), [simResult]);
  const simLeft = simDrop && nodes.find((n) => n.id === simDrop.id);
  const simFar = useMemo(() => (simResult && !simResult.converted ? furthest(simResult, nodes, edges) : null), [simResult]); // eslint-disable-line react-hooks/exhaustive-deps
  const simDone = simResult ? {
    converted: simResult.converted, entered: simResult.entered, days: simResult.medianDays,
    drop: simDrop && simLeft && (simLeft.type === 'step' || simLeft.type === 'decision') ? { ...simDrop, label: simLeft.data.label.replace(/\s+/g, ' ') || 'Untitled' } : undefined,
    far: simFar ? { ...simFar, label: (() => { const n = nodes.find((m) => m.id === simFar.id); return n && (n.type === 'step' || n.type === 'decision') ? n.data.label.replace(/\s+/g, ' ') || 'Untitled' : 'Untitled'; })() } : undefined,
  } : undefined;
  runNow.current = simResult && { people: simPeople, days: simDays, whatIf: tried, entered: simResult.entered, leads: simResult.leads, converted: simResult.converted, drop: simDrop?.id };
  const pieceName = (id: string) => { const n = nodes.find((m) => m.id === id); return n && (n.type === 'step' || n.type === 'decision') ? n.data.label.replace(/\s+/g, ' ').trim() || 'Untitled' : undefined; };
  const runRows = runs.map((r, i) => ({
    id: r.id, at: r.at, people: r.people ?? EXAMPLE_PEOPLE, own: r.people !== undefined, days: r.days, entered: r.entered, leads: r.leads, converted: r.converted,
    whatIf: r.whatIf && pieceName(r.whatIf.id) ? { name: pieceName(r.whatIf.id)!, rate: r.whatIf.rate } : undefined, drop: r.drop ? pieceName(r.drop) : undefined,
    diff: i ? r.converted - runs[i - 1].converted : null,
  })).reverse();
  // The steps a what-if can change: every step people pass through (not the start, not a goal), in the order they meet them, with its share now.
  const whatIfSteps = useMemo(() => (simOn ? feedOrder(nodes, edges).flatMap((id) => {
    const n = nodes.find((m) => m.id === id);
    if (!n || (n.type !== 'step' && n.type !== 'decision') || (n.type === 'step' && (n.data.kind === 'start' || n.data.kind === 'goal'))) return [];
    const r = rateOf(n, plan.niche, { nodes, edges });
    return [{ id, name: pieceName(id)!, rate: r.value, from: r.from, decision: n.type === 'decision' }];
  }) : []), [simOn, nodes, edges, plan.niche]); // eslint-disable-line react-hooks/exhaustive-deps
  const replayRun = (id: string) => {
    const r = runs.find((x) => x.id === id);
    if (!r) return;
    replaying.current = true;
    setSimPeople(r.people);
    setWhatIf(r.whatIf && nodes.some((n) => n.id === r.whatIf!.id) ? r.whatIf : undefined);
    resetSim(simResult);
    setPlaying(true);
  };
  /*
   * Simulate shows the whole map, clear of its bar: the bar's own height is in the fit's padding, so no card sits under it.
   * auto: on entering the view. A map that would come out under 20% (a long journey on a phone) is left as the Map
   * showed it: its cards would be specks. Fit, in the bar, still shows it whole.
   */
  const simFit = useCallback((duration: number, auto = false) => {
    const box = canvasRef.current?.getBoundingClientRect();
    const bar = document.querySelector('.simwrap')?.getBoundingClientRect();
    const bottom = box && bar ? Math.round(box.bottom - bar.top) + 24 : 120;
    const all = getNodesBounds(rf.getNodes().filter((n) => !n.hidden));
    if (auto && box && Math.min((box.width - 80) / all.width, (box.height - 40 - bottom) / all.height) < 0.2) return;
    atFit.current = 'all'; // Simulate's fit shows the whole map
    rf.fitView({ padding: { top: px(40), right: px(40), left: px(40), bottom: px(bottom) }, duration });
  }, [rf]);
  useEffect(() => {
    if (!simOn) return;
    const frame = requestAnimationFrame(() => simFit(400, true)); // once the bar is on screen to be measured
    return () => cancelAnimationFrame(frame);
  }, [simOn, simFit]);
  const colorOfPiece = useCallback((id: string) => {
    const n = nodes.find((x) => x.id === id);
    return n?.type === 'step' ? COLORS[n.data.color] : COLORS.yellow;
  }, [nodes]);

  // Arrows take the color of the piece they leave; Yes / No labels become colored pills.
  const lines = useLines();
  // Display "All organic contents": the posts' rows, and the map with room made for them (flow.ts). The view only.
  const hasPosts = useMemo(() => nodes.some((n) => n.type === 'step' && postsOf(n.data).length > 0), [nodes]);
  const showPosts = display.posts && hasPosts;
  // Display "Found on the site" / "Proposed": shown when the map was drawn from a website.
  const origins = useMemo(() => new Set(nodes.flatMap((n) => (n.type === 'step' ? [originOf(n.data.note)] : []))), [nodes]);
  const laid = useMemo(() => (showPosts ? withPostRows(nodes) : { nodes, rows: [] }), [showPosts, nodes]);
  const { shownNodes, shownEdges } = useMemo(() => {
    const nodes = laid.nodes;
    const near = new Set(focusId ? [focusId] : []);
    const lit = new Set<string>();
    if (focusId) {
      for (const e of edges) {
        if (e.source === focusId || e.target === focusId) { lit.add(e.id); near.add(e.source); near.add(e.target); }
      }
    }
    // A card whose Display switch is off is faded, and so are its arrows.
    const faded = new Set(nodes.filter((n) => { const o = n.type === 'step' && originOf(n.data.note); return !!o && !display[o]; }).map((n) => n.id));
    const nameOf = (id: string) => {
      const n = nodes.find((x) => x.id === id);
      return n && (n.type === 'step' || n.type === 'decision') ? n.data.label.replace(/\s+/g, ' ') : 'a piece';
    };
    // How a line looks (its colours, its Yes / No tone, its arrowhead) is Edge.tsx's: here, only its words and its state.
    const shownEdges = edges.map((e) => ({
      ...e,
      // On the canvas a label is a short tag; the full text stays in the panel, the spoken name and the line when pointed at.
      label: typeof e.label === 'string' && e.label.length > 24 ? e.label.slice(0, 23).trimEnd() + '…' : e.label,
      ariaLabel: `Arrow from ${nameOf(e.source)} to ${nameOf(e.target)}${e.label ? `, ${e.label}` : ''}`,
      className: [focusId ? (lit.has(e.id) ? 'lit' : 'dim') : '', faded.has(e.source) || faded.has(e.target) ? 'faded' : ''].filter(Boolean).join(' ') || undefined,
      data: { dashed: !!e.data?.dashed, full: typeof e.label === 'string' ? e.label : undefined },
      reconnectable: !!e.selected, // the ends of a selected arrow can be put on another card (Edge.tsx draws the two grips)
    }));
    shownEdges.sort((a, b) => Number(lit.has(a.id)) - Number(lit.has(b.id)));
    /*
     * Tree lines: a thin dotted connector from each page of a site to the page it hangs from, where no arrow already
     * joins the two. Derived on every draw, so never stored, picked, deleted or simulated. Pages stacked in a column
     * beside their parent are reached from its side, pages in a row from below (or above): the way the map is laid out.
     */
    const mid = new Map(nodes.map((n) => { const z = sizeOf(n); return [n.id, { x: n.position.x + z.w / 2, y: n.position.y + z.h / 2 }]; }));
    const links = treeLinks(nodes, edges, true);
    const treeLines = links.map(({ source, target }) => {
      const a = mid.get(source)!, b = mid.get(target)!;
      const kids = links.filter((l) => l.source === source).map((l) => mid.get(l.target)!);
      const spread = (k: 'x' | 'y') => Math.max(...kids.map((p) => p[k])) - Math.min(...kids.map((p) => p[k]));
      const column = kids.length > 1 ? spread('y') > spread('x') : Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
      const [sourceHandle, targetHandle] = column ? (b.x >= a.x ? ['r', 'l'] : ['l', 'r']) : b.y >= a.y ? ['b', 't'] : ['t', 'b'];
      return {
        id: `tree-${source}-${target}`, source, target, sourceHandle, targetHandle, className: 'tree', data: { dashed: false },
        selectable: false, focusable: false, deletable: false, reconnectable: false, interactionWidth: 0,
      };
    });
    const total = order.length;
    const spoken = (n: AppNode): AppNode => {
      const at = orderMap.get(n.id);
      const place = at ? `Step ${pad(at)} of ${total}, ` : '';
      if (n.type === 'step') {
        const brand = platformOf(n.data)?.name;
        const st = stepState(n.data, plan);
        const state = st ? (st.is === 'todo' ? ', to write' : `, ${st.is}`) : n.data.kind === 'task' ? ', not done' : '';
        return { ...n, ariaLabel: `${place}${KINDS[n.data.kind].name}${brand ? ` on ${brand}` : ''}: ${n.data.label.replace(/\s+/g, ' ')}${state}` };
      }
      if (n.type === 'decision') return { ...n, ariaLabel: `${place}Decision: ${n.data.label}` };
      return n;
    };
    const lit2 = nodes.map((n) => {
      const c = [focusId && !near.has(n.id) && n.type !== 'lane' && n.type !== 'note' ? 'dim' : '', faded.has(n.id) ? 'faded' : ''].filter(Boolean).join(' ');
      return c ? { ...n, className: c } : n;
    });
    const named = lit2.map(spoken).sort((a, b) => (orderMap.get(a.id) ?? 1e9) - (orderMap.get(b.id) ?? 1e9));
    const rows = laid.rows.map((r) => ({
      id: `posts-${r.channel}`, type: 'posts', position: { x: r.x, y: r.y }, data: { posts: r.posts, more: r.more, open: () => openCalendar(r.channel) },
      width: r.w, height: r.h, measured: { width: r.w, height: r.h }, // its size is known: React Flow shows a node once it has one
      draggable: false, selectable: false, focusable: false, deletable: false, connectable: false,
    }) as unknown as AppNode);
    return { shownNodes: [...named, ...rows], shownEdges: withRoutes(nodes, [...treeLines, ...shownEdges], lines) }; // lines keep off the lanes and notes that show
  }, [focusId, laid, edges, order, orderMap, lines, plan.start, plan.days, openCalendar, display]);

  // Hover preview, after a short pause so moving across the map stays calm.
  // Only steps and arrows open the side panel; a decision, lane or note is edited where it stands (its bar floats above it).
  const panelNode = node?.type === 'step' ? node : null;
  const tab: PanelTab = panelNode && tabAt?.kind === panelNode.data.kind ? tabAt.tab : 'content';
  // A step asked to take the cursor in its content while another part of it is open: that part stays, and the request is not kept for later.
  useEffect(() => { if (focusReq && focusReq.id === panelNode?.id && tab !== 'content') setFocusReq(null); }, [focusReq, panelNode?.id, tab]);
  const pick = node && node.type !== 'step' && view !== 'feed' && view !== 'plan' && !site ? node : null;
  // The right panel shows for a selection (on Step) or while it is held open (the chat, or Step with nothing selected).
  const showSide = view === 'feed' ? side === 'claude' : view !== 'plan' && !site && (side !== null || !!panelNode || !!edge); // the Feed's own step is open in the middle: its panel is the chat
  const tabNow: SideTab = side === 'claude' ? 'claude' : 'step';
  const chatShown = tabNow === 'claude' && (showSide || !!site);
  const phone = usePhone();
  const panelOpen = view !== 'feed' && view !== 'plan' && !site && !phone && (showSide || overviewOpen); // on a phone a side panel is a sheet over the board: it takes no width from the canvas
  /*
   * What a board covers cannot be reached with Tab or read by a screen reader: while the calendar, the site board, the Plan
   * or (under 640px) a side panel's sheet is up, everything else in the main area is inert. The focus that was under it
   * comes back when the board goes.
   */
  const mainRef = useRef<HTMLElement>(null);
  const focusWas = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const kids = [...main.children] as HTMLElement[];
    const board = kids.find((el) => el.matches('.cal-board')) ?? (phone ? kids.find((el) => el.matches('.detail')) : undefined) ?? kids.find((el) => el.matches('.site-board, .plan'));
    const under = kids.filter((el) => board && el !== board);
    const siteCanvas = main.querySelector<HTMLElement>(':scope > .site-board > .site-canvas'); // its own page panel is a sheet over it on a phone
    if (siteCanvas && phone && siteCanvas.nextElementSibling) under.push(siteCanvas);
    for (const el of [...kids, siteCanvas]) {
      if (!el) continue;
      const off = under.includes(el);
      if (off && !el.inert && el.contains(document.activeElement)) focusWas.current = document.activeElement as HTMLElement;
      el.inert = off;
    }
    const back = focusWas.current;
    if (back && !back.closest('[inert]')) {
      focusWas.current = null;
      if (back.isConnected && (!document.activeElement || document.activeElement === document.body)) back.focus({ preventScroll: true });
    }
  });
  /*
   * The side panel takes 380px from the canvas when it opens.
   * Opened for a selection (a card, an arrow), the map stays where it is, at its zoom: only the selected piece is
   * brought clear of the panel (keepInView), and closing the panel puts the view back if nothing else moved it.
   * Opened for anything else (the chat, the overview): if the whole map was on screen, it is fitted again into the
   * space left, the way it was fitted. If you had zoomed in, your zoom stays and the view slides by half the panel, so
   * what was in the middle stays in the middle. Never while a card is being dragged: then it waits for the drop.
   */
  const panelWas = useRef(panelOpen);
  const slid = useRef(false); // this opening moved the view by half the panel (or fitted it again): closing does the same, the other way
  const pendingShift = useRef(0);
  const recenter = (shift: number) => {
    if (atFit.current) { fitPending.current = true; return; } // done once React Flow has the new width, below
    const vp = rf.getViewport();
    rf.setViewport({ ...vp, x: vp.x + shift });
  };
  const fitPending = useRef(false);
  const flowWidth = useViewportStore((st) => st.width);
  useEffect(() => {
    if (!fitPending.current) return;
    fitPending.current = false;
    if (atFit.current === 'all') fitAll(300); else if (atFit.current) fitToRead(300);
  }, [flowWidth, fitAll, fitToRead]);
  useLayoutEffect(() => {
    if (panelWas.current === panelOpen) return;
    panelWas.current = panelOpen;
    fitPending.current = false; // a fit asked for by an opening whose width never came (a phone's sheet) is not owed any more
    if (panelOpen) {
      slid.current = !panelNode && !edge;
      if (!slid.current) { const at = rf.getViewport(); held.current = { back: at, fit: atFit.current, at, until: 0 }; return; }
    } else if (!slid.current) {
      if (unmoved()) { atFit.current = held.current!.fit; rf.setViewport(held.current!.back, { duration: 300, interpolate: 'linear' }); }
      held.current = null;
      return;
    }
    const shift = panelOpen ? -PANEL / 2 : PANEL / 2;
    if (dragging.current) pendingShift.current += shift;
    else recenter(shift);
  });
  /*
   * The pointer on a card (as it comes in, and as it moves over it) opens the card's preview after a short pause. A card
   * that slides under a pointer that stands still is not being pointed at: after the camera moves, nothing opens until
   * the pointer itself has moved. On a readable map the preview sits under the card, or above it when there is no room
   * under: beside it is where the next card of the flow stands (for a flow that runs down it is the other way round).
   */
  const onPeekOver = (e: React.MouseEvent, n: AppNode) => {
    if (linking || (n.type !== 'step' && n.type !== 'decision') || peekFor.current === n.id) return;
    if (parked.current && Math.hypot(e.clientX - parked.current.x, e.clientY - parked.current.y) < 4) return;
    parked.current = null;
    peekFor.current = n.id;
    window.clearTimeout(peekTimer.current);
    const el = (e.target as HTMLElement).closest('.react-flow__node');
    peekTimer.current = window.setTimeout(() => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const room = window.innerWidth - (panelOpen ? PANEL : 0);
      if (rf.getZoom() >= PEEK_NEAR && !flowsDown.has(n.id)) {
        const floor = window.innerHeight - fitPad().bottom; // the floating bar starts here
        const up = floor - r.bottom < 230 && r.top - 64 > floor - r.bottom;
        return setPeek({ id: n.id, x: Math.max(8, Math.min(r.left, room - 308)), y: up ? window.innerHeight - r.top + 10 : r.bottom + 10, up });
      }
      const x = r.right + 330 < room ? r.right + 14 : Math.max(8, r.left - 314);
      const y = Math.min(Math.max(64, r.top - 6), window.innerHeight - 300);
      setPeek({ id: n.id, x, y });
    }, 320);
  };
  const onPeekLeave = () => { window.clearTimeout(peekTimer.current); peekFor.current = null; setPeek(null); };

  // Previous / next piece in reading order, for the panel arrows: it opens at the top, the cursor in its content.
  const step = (dir: 1 | -1) => {
    if (!node) return;
    const i = order.indexOf(node.id);
    const next = order[i + dir];
    if (next) { focus(next); setFocusReq({ id: next, at: Date.now() }); }
  };
  /** Alt+Down / Alt+Up on the map: the next or previous step's content, in the panel. */
  const jumpStep = (dir: 1 | -1) => {
    const steps = order.filter((id) => nodes.find((n) => n.id === id)?.type === 'step');
    const i = node ? steps.indexOf(node.id) : -1;
    const next = steps[i < 0 ? 0 : i + dir];
    if (!next) return;
    focus(next);
    setFocusReq({ id: next, at: Date.now() });
  };
  /** In the Feed, a step becomes the open one; on the map, it is selected and its panel opens. */
  const goToStep = (id: string) => {
    if (view === 'feed') pickStep(id); else focus(id);
    setFocusReq({ id, at: Date.now() });
  };
  const inPlace = useMemo(() => ({
    editing, edit: setEditing, patch: (id: string, data: { label?: string; text?: string }) => { if (kept.current === id) kept.current = null; patchData(id, data); },
    grow: (id: string, height: number) => setNodes((ns) => ns.map((n) => (n.id === id && (n.height ?? 0) < height ? { ...n, height } : n))),
  }), [editing, patchData, setNodes]);
  // A piece no longer picked (deleted, undone, another one clicked) closes its text.
  useEffect(() => { if (editing && !nodes.some((n) => n.id === editing)) setEditing(null); }, [editing, nodes]);
  const editor: EditorApi = {
    nodes, edges, mapName: name, saved, busy: !!busy, writing: busy?.kind === 'write' ? busy.id : null, todoBusy: busy?.kind === 'todo' ? busy.id : null, briefBusy: busy?.kind === 'brief' ? busy.id : null,
    draft, focusReq, focused: () => setFocusReq(null), onData: editData,
    write: (id, instruction, opts) => { runWrite(id, instruction, opts); },
    keep: keepDraft, discard: () => setDraft(null), retry: retryDraft, stop,
    todo: runTodo, brief: runBrief, claudeOff: claudeWhy, openChat, fail, dismissFail: () => setFail(null), nextEmail: addNextEmail, go: goToStep, openSite, setActive: (id) => { if (view === 'feed') setActive(id); },
  };

  // What the chat offers before the first message, by what is on screen, and what its field and the pill say.
  const starters: Starter[] = site ? [{ label: 'Plan this site: its pages and the sections of each', act: 'send' }, { label: 'What is this site missing?', act: 'send' }]
    : order.length ? [{ label: 'What is missing in this map?', act: 'send' }, { label: 'Where could people drop out?', act: 'send' }, { label: 'Write every empty step', act: 'writeAll' }, { label: 'Add a follow-up sequence after the form', act: 'send' }]
    : NEW_MAP_EXAMPLES.map((label) => ({ label, act: 'fill' }));
  const busyLabel = !busy ? null : busy.kind === 'map' ? `Claude is drawing your map…${tokens(busy.chars)}` : busy.kind === 'chat' ? `${busy.phase}…` : 'Claude is writing…';
  const chatEl = (
    <Chat turns={turns} text={chatText} onText={setChatText} busy={!!busy} working={busy?.kind === 'chat' ? busy : null}
      elsewhere={busy && busy.kind !== 'chat' && !turns.some((t) => t.role === 'claude' && t.state === 'working') ? busyLabel : null}
      about={aboutNode && { id: aboutNode.id, label: aboutNode.data.label.replace(/\s+/g, ' ') }} onAboutClear={() => (site ? setSite({ ...site, page: null }) : view === 'feed' ? setAskMap(true) : select(null))}
      placeholder={site ? 'Describe the site, or ask about it'
        : aboutNode && KIND_WORDS[aboutNode.data.kind].ask ? KIND_WORDS[aboutNode.data.kind].ask!
        : order.length ? 'Ask a question, or ask for a change' : 'Describe a strategy and Claude draws the map'}
      intro={site ? 'Ask about this site, or describe it and Claude plans its pages and sections.'
        : order.length ? 'Ask a question, ask for a change to the map, or ask for the words of a step. A change shows here with Undo, and what Claude writes waits for you to keep it.'
        : 'Describe a strategy and Claude draws the map. An example to start from:'}
      starters={starters} emptySteps={toWrite().length} claude={{ on: claudeOn, state: claude, toggle: setClaudeOn, recheck: recheckClaude }} hostedLink={hosted ? `${REPO_URL}#quick-start` : null}
      setupLink={`${REPO_URL}/blob/main/docs/getting-started.md#connect-claude`}
      mark={hist.current.seq} since={histFrom.current} undoKeys={`${MOD} Z`} focusAt={chatFocus}
      onSend={(t) => { sendChat(t); }} onStop={stop} onRetry={retryTurn} onUndo={undoChat} onKeep={keepChatDraft} onDiscard={(id) => patchTurn(id, { draft: undefined })}
      onClear={() => setTurns(() => [])} onWriteAll={chatWriteAll} onRefine={refineDraft}
      queue={queue} onQueue={(t) => setQueue((q) => [...q, { id: uid(), text: t }])} onUnqueue={(qid) => setQueue((q) => q.filter((m) => m.id !== qid))} onSendQueued={sendQueued}
      onShow={(id) => { if (view === 'feed') pickStep(id); else if (!site) focus(id); else if (sitePages(nodes, site.step).some((x) => x.node.id === id)) setSite({ ...site, page: id }); }} />
  );
  const pill = <AskPill busy={busy?.kind === 'map' ? null : busyLabel /* a map being drawn has its own card */} keyHint={!hosted} onOpen={openChat} onStop={stop} />;

  const templateInfo = useMemo(() => TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.build().description ?? '' })), []);
  const newBlank = () => newMap({ version: 1, name: 'Untitled map', nodes: [], edges: [] });
  const [renaming, setRenaming] = useState(false); // the name in the top bar is a field (double-click)

  return (
    <AiConnected.Provider value={claudeOn && !!claude?.connected}>
    <OrderContext.Provider value={orderMap}>
    <CardActions.Provider value={cardActions}>
    <EdgeActions.Provider value={edgeActions}>
    <EditorContext.Provider value={editor}>
      <div className="app">
        <header className="bar">
          <div className="bar-left">
            <span className="brand" title="Funnelplan"><Logo /></span>
            <span className="crumb">/</span>
            {renaming ? (
              <NameField className="bar-name" autoFocus value={name} onSave={setName} onDone={() => setRenaming(false)} label="Map name" />
            ) : (
              <Popover className="map-menu" label={<><span className="map-name" title="Double-click to rename" onDoubleClick={() => setRenaming(true)}>{name || 'Untitled map'}</span><ChevronDown size={14} /></>}>
                {(close) => (
                  <MapMenu close={close} name={name} description={description} onName={setName} onDescription={setDescription}
                    stats={`${count(health.stats.pieces, 'piece')} · ${count(health.stats.decisions, 'decision')} · ${health.content.written} written`}
                    maps={maps} openId={mapId} pieces={health.stats.pieces} saveKey={`${MOD} S`} onShown={refreshMaps}
                    onOpen={openMap} onRename={renameMap} onDuplicate={duplicateMap} onDownload={downloadMap} onDelete={deleteMap}
                    templates={templateInfo} onBlank={newBlank} onDescribe={() => setNewOpen(true)} onWebsite={() => setScanOpen(true)} onTemplate={openTemplate} onOpenFile={() => fileInput.current?.click()}
                    onAgents={hosted ? undefined : () => setAgentsOpen(true)} />
                )}
              </Popover>
            )}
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
              <Gauge size={15} /> {health.score === null ? 'Overview' : <>Structure <b>{health.score}</b>{health.content.total > 0 && <><span className="pill-sep">·</span><b className={`count${health.content.written === 0 ? ' none' : health.content.written === health.content.total ? ' all' : ''}`}>{health.content.written}/{health.content.total}</b><span className="pill-short"> written</span></>}</>}
            </button>
            {/* Always there: the Lines settings, and two switches that show only when the map has something for them (a site with pages to fold, posts planned on a channel). */}
            <Popover align="right" className="display-menu" label={<><Eye size={15} /> Display <ChevronDown size={13} /></>}>
              {() => (
                <>
                {(foldable.length > 0 || hasPosts || origins.has('found') || origins.has('said') || origins.has('proposed')) && (
                <div className="pop-section">
                  <div className="pop-label">On the map</div>
                  {/* Saved in the map: one line for every site at once (each site's own is on its frame's tab). */}
                  {foldable.length > 0 && (
                    <label className="pop-toggle">
                      <span className="pop-text"><b>Site pages</b><small>Every page of each site. Off: its main pages only</small></span>
                      <input type="checkbox" className="switch" checked={!foldable.some((s) => s.folded)} onChange={(e) => foldSites(foldable.map((s) => s.id), !e.target.checked)} />
                    </label>
                  )}
                  {hasPosts && (
                    <label className="pop-toggle">
                      <span className="pop-text"><b>Organic contents</b><small>The planned posts of each organic channel, as cards under it</small></span>
                      <input type="checkbox" className="switch" checked={display.posts} onChange={(e) => show('posts', e.target.checked)} />
                    </label>
                  )}
                  {origins.has('found') && (
                    <label className="pop-toggle">
                      <span className="pop-text"><b>Found on the site</b><small>Cards the website scan saw, with the proof. Off: faded</small></span>
                      <input type="checkbox" className="switch" checked={display.found} onChange={(e) => show('found', e.target.checked)} />
                    </label>
                  )}
                  {origins.has('said') && (
                    <label className="pop-toggle">
                      <span className="pop-text"><b>Said by you</b><small>Steps you confirmed exist, not seen on the site. Off: faded</small></span>
                      <input type="checkbox" className="switch" checked={display.said} onChange={(e) => show('said', e.target.checked)} />
                    </label>
                  )}
                  {origins.has('proposed') && (
                    <label className="pop-toggle">
                      <span className="pop-text"><b>Proposed</b><small>Cards Claude added, not seen on the site. Off: faded</small></span>
                      <input type="checkbox" className="switch" checked={display.proposed} onChange={(e) => show('proposed', e.target.checked)} />
                    </label>
                  )}
                </div>
                )}
                <LineSettings />
                </>
              )}
            </Popover>
            <Popover align="right" className="export-menu" label={<><FileImage size={15} /> Export <ChevronDown size={13} /></>}>
              {(close) => (
                <div className="pop-section">
                  <button className="pop-item compact" onClick={() => { close(); copyPrompt(); }}><Sparkles size={15} /> Copy as prompt <small>Lovable, v0, Bolt…</small></button>
                  <button className="pop-item compact" onClick={() => { close(); exportImage('png'); }}><FileImage size={15} /> Image <small>PNG, 2x</small></button>
                  <button className="pop-item compact" onClick={() => { close(); exportImage('svg'); }}><PenTool size={15} /> Vector <small>SVG</small></button>
                  <button className="pop-item compact" onClick={() => { close(); saveFile(); }}><FileJson size={15} /> Map file <small>.json</small></button>
                </div>
              )}
            </Popover>
            <button className="ghost" onClick={share}><Link2 size={15} /> Share</button>
          </div>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden
            onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ''; }} />
        </header>
        {busy?.kind === 'map' && <DrawingCard prompt={busy.prompt} progress={busy.progress} from={busy.from} onStop={stop} />}

        <main ref={mainRef} className={`main${panelOpen ? ' has-detail' : ''}${simOn ? ' sim' : ''}${booting && sharing.current ? ' booting' : ''}`}>
          {view !== 'feed' ? (
            <div ref={canvasRef} onWheelCapture={() => { moved(); setInsert(null); }} onPointerMoveCapture={(e) => { pointer.current = { x: e.clientX, y: e.clientY }; }}
              onPointerDownCapture={blurOnBoard} className={`canvas tool-${tool}${linking ? ' linking' : ''}`}>
              {placing && <PlaceGhost kind={placing} onPlace={placeAt} onCancel={() => setPlacing(null)} />}
              <InPlace.Provider value={inPlace}>
              <ReactFlow
                nodes={shownNodes} edges={shownEdges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} edgesFocusable={false} nodesDraggable={!showPosts /* the view moves cards to make room: a drag would save that place */}
                onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} isValidConnection={canLink}
                onConnectStart={() => { onPeekLeave(); setLinking(true); }} onConnectEnd={onConnectEnd} connectOnClick={false /* a stray click on a dot would turn the next click on any card into an arrow */}
                onReconnect={onReconnect} onReconnectStart={(_, e) => { rewiring.current = e.id; }} onReconnectEnd={() => { rewiring.current = null; }}
                onNodesDelete={(gone) => {
                  // Pages left behind keep a place: under the page above the deleted one, or on their own when a home goes.
                  const ids = new Set(gone.map((g) => g.id));
                  const freed = live.current.nodes.filter((n) => n.type === 'step' && !ids.has(n.id) && ids.has(n.data.page?.site ?? '')).length;
                  setNodes((ns) => unhook(ns, gone));
                  const std = gone.some((g) => g.type === 'step' && g.data.site?.standard?.length);
                  if (freed) flash(`That page was a site's home: its ${freed === 1 ? 'page stays, on its own' : `${freed} pages stay, each on its own`}${std ? ', and its standard pages went with it' : ''}. Undo brings the site back.`, 6000);
                }}
                onNodeClick={(_, n) => {
                  onPeekLeave();
                  if (n.type !== 'step') return;
                  keepInView(n.id);
                  if (chatShown) setChatFocus(Date.now()); // a card clicked while chatting is what the chat is about: the message field keeps the cursor
                }}
                onNodeDoubleClick={(_, n) => {
                  if (n.type === 'step' && hasSections(n.data.kind)) openSite(n.id);
                  else if (n.type === 'step' && hasCalendar(n.data.kind)) openCalendar(n.id);
                  else if (n.type === 'step' && trafficOf(n.data.kind)) openBudget([n.id]);
                  else if (n.type !== 'step') setEditing(n.id);
                }}
                panOnDrag={tool === 'hand' ? HAND_PAN : [1, 2]} selectionOnDrag={tool === 'select'}
                onEdgeClick={(e, picked) => onceSelected(picked.id, () => intoView(e.clientX - 40, e.clientY - 40, e.clientX + 40, e.clientY + 40)) /* the arrow stays in sight beside its panel */}
                onNodeMouseEnter={onPeekOver} onNodeMouseMove={onPeekOver} onNodeMouseLeave={onPeekLeave}
                onMoveStart={(e) => { onPeekLeave(); if (e) { moved(); setInsert(null); } }} onMove={(_, v) => { parked.current = pointer.current; lastView.current = v; }}
                defaultViewport={lastView.current /* the Feed takes the canvas down: back on the map, the view is where it was, not at its origin at 100% */}
                onNodeDragStart={() => { onPeekLeave(); dragging.current = true; }}
                onNodeDragStop={() => { dragging.current = false; if (pendingShift.current) { const sh = pendingShift.current; pendingShift.current = 0; recenter(sh); } }}
                connectionMode={ConnectionMode.Loose} deleteKeyCode={cal ? null : DELETE_KEYS /* in a calendar Delete is for a post, never for the card selected behind it */}
                forceColorMode="dark" {...BOARD_ZOOM}
                snapToGrid snapGrid={[10, 10]} proOptions={{ hideAttribution: true }}
              >
                <Background variant={BackgroundVariant.Dots} gap={20} size={1.1} color="#2b2b2b" />
                <GroupNames nodes={shownNodes} />
                <Outlines nodes={laid.nodes} folds={foldable} onFold={(id, on) => foldSites([id], on)} onSite={openSite} onCalendar={(id) => openCalendar(id, true)} onBudget={openBudget} />
                {!phone && order.length > 0 && !showSide && ( // not on a phone, not over the three ways to start an empty map, and not beside the open panel, where it would cover cards
                  <MiniMap position="bottom-right" pannable zoomable maskColor="var(--mask)" nodeClassName={(n) => n.type ?? ''}
                    nodeColor={(n) => `color-mix(in oklab, ${n.type === 'step' ? COLORS[(n.data as { color: Color }).color] : n.type === 'decision' ? COLORS.yellow : COLORS.gray} 42%, #1f1f1f)`} />
                )}
                {simOn && simResult && (
                  <>
                    <SimZoom />
                    <SimClock result={simResult} days={simDays} playing={playing} speed={simSpeed} onEnd={simEnd} />
                    <SimDots result={simResult} days={simDays} colorOf={colorOfPiece} />
                  </>
                )}

                <Panel position="bottom-center" className="floatdock">
                  <FloatBar label="Map tools">
                    <BarButton icon={MousePointer2} name="Select" label="Select: drag draws a box" hint="V" active={tool === 'select'} onClick={() => setTool('select')} />
                    <BarButton icon={Hand} name="Hand" label="Hand: drag moves the map" hint="H" active={tool === 'hand'} onClick={() => setTool('hand')} />
                    <BarSep />
                    {/* With one card selected the menu offers the step after it, connected, or on its own. */}
                    <button className={`tool fb-step${insert && !insert.edge && (!insert.card || insert.choice) ? ' on' : ''}`} aria-label="Add a step" aria-haspopup="dialog" aria-expanded={!!insert && !insert.edge && (!insert.card || !!insert.choice)}
                      onClick={(e) => openInsert({ where: { ...boxOf(e.currentTarget.closest('.floatbar') ?? e.currentTarget), above: true }, opener: e.currentTarget, card: node?.type === 'step' || node?.type === 'decision' ? node.id : undefined, choice: true })}>
                      <Plus size={16} strokeWidth={2.1} /> Step<span className="tip">Add a step<kbd>A</kbd></span>
                    </button>
                    <BarButton icon={Diamond} name="Decision" label="Add a decision" hint="D" onClick={addDecision} />
                    <BarButton icon={StickyNote} name="Sticky note" label="Add a sticky note" hint="N" onClick={addNote} />
                    <BarButton icon={Rows3} name="Lane" label="Add a lane" hint="L" onClick={addLane} />
                    <BarSep />
                    <BarButton icon={Undo2} name="Undo" hint={`${MOD} Z`} disabled={!hist.current.past.length} onClick={() => travel('undo')} />
                    <BarButton icon={Redo2} name="Redo" hint={`${MOD} ⇧ Z`} disabled={!hist.current.future.length} onClick={() => travel('redo')} />
                    <BarSep />
                    <ZoomTools onFit={() => fitAll(400)} onManual={moved} note={fitNote} />
                    <Popover className="up" align="right" trigger="tool" title="Arrange" label={<Waypoints size={17} strokeWidth={1.9} />}>
                      {(close) => (
                        <div className="pop-section">
                          <div className="pop-label">Arrange the whole map</div>
                          <button className="pop-item compact" onClick={() => { close(); arrangeMap('LR'); }}><ArrowRight size={15} /> Left to right</button>
                          <button className="pop-item compact" onClick={() => { close(); arrangeMap('TB'); }}><ArrowDown size={15} /> Top to bottom</button>
                        </div>
                      )}
                    </Popover>
                    <BarSep />
                    <Popover className="up" align="right" trigger="tool" title="Help" label={<CircleQuestionMark size={17} strokeWidth={1.9} />}>
                      {(close) => (
                        <div className="pop-section">
                          <button className="pop-item compact" onClick={() => { close(); setKeysOpen(true); }}><Keyboard size={15} /> Shortcuts <kbd>?</kbd></button>
                          <button className="pop-item compact" onClick={() => { close(); setHowOpen(true); }}><Waypoints size={15} /> How a map works</button>
                          <a className="pop-item compact" href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer" onClick={close}><ExternalLink size={15} /> README on GitHub</a>
                        </div>
                      )}
                    </Popover>
                  </FloatBar>
                </Panel>

                {pick && !editing && (
                  <NodeToolbar nodeId={pick.id} isVisible position={Position.Top} offset={12} className="item-bar" aria-label={`${pick.type === 'note' ? 'Sticky note' : pick.type === 'lane' ? 'Lane' : 'Decision'} tools`}>
                    <button className="ghost small" onClick={() => setEditing(pick.id)} title="Or double-click it, or press Enter">
                      <Pencil size={13} /> {pick.type === 'decision' ? 'Edit question' : pick.type === 'lane' ? 'Edit title' : 'Edit text'}
                    </button>
                    {pick.type === 'decision' && (
                      <>
                        <Popover className="ib-arrows" trigger="ghost small" label={<><GitBranch size={13} /> Arrows <span className="num">{edges.filter((e) => e.source === pick.id || e.target === pick.id).length}</span></>}>
                          {() => <div className="detail ib-flow"><Connections id={pick.id} nodes={nodes} edges={edges} onPick={focus} onConnect={onConnect} onInsert={addOnEdge} onEdit={patchEdge} onRemove={(eid) => setEdges((es) => es.filter((x) => x.id !== eid))} /></div>}
                        </Popover>
                        <label className="ib-rate" title="For the simulation: the share of people who answer Yes. Empty uses the example number.">
                          Yes
                          <input type="number" min={0} max={100} step={1} placeholder={String(EXAMPLE_YES * 100)} aria-label="Share that answers Yes (%)"
                            value={pick.data.rate === undefined ? '' : +(pick.data.rate * 100).toFixed(2)}
                            onChange={(e) => patchData(pick.id, { rate: e.target.value === '' ? undefined : Math.max(0, Math.min(100, Number(e.target.value))) / 100 })} />
                          %
                        </label>
                        {orderMap.has(pick.id) && (
                          <span className="d-nav">
                            <button className="ghost icon small" aria-label="Previous piece" disabled={order.indexOf(pick.id) === 0} onClick={() => step(-1)}><ChevronLeft size={14} /></button>
                            <span className="num" title="Its place in the order people meet the pieces">{orderMap.get(pick.id)} of {order.length}</span>
                            <button className="ghost icon small" aria-label="Next piece" disabled={order.indexOf(pick.id) === order.length - 1} onClick={() => step(1)}><ChevronRight size={14} /></button>
                          </span>
                        )}
                      </>
                    )}
                    {pick.type === 'lane' && <Swatches value={pick.data.color} onChange={(color) => patchData(pick.id, { color })} />}
                    {pick.type === 'note' && (
                      <div className="swatches note-swatches" role="radiogroup" aria-label="Note colour">
                        {(Object.keys(NOTE_COLORS) as NoteColor[]).map((c) => (
                          <button key={c} role="radio" aria-checked={NOTE_COLORS[c].fill === noteLook(pick.data).fill} aria-label={c} title={c}
                            className={NOTE_COLORS[c].fill === noteLook(pick.data).fill ? 'on' : ''} style={{ background: NOTE_COLORS[c].fill }}
                            onClick={() => patchData(pick.id, { color: c })} />
                        ))}
                      </div>
                    )}
                    <span className="fb-sep" aria-hidden="true" />
                    <button className="ghost icon small" aria-label="Duplicate" title={`Duplicate (${MOD} D)`} onClick={duplicate}><CopyPlus size={14} /></button>
                    <button className="ghost icon small danger" aria-label="Delete" title="Delete" onClick={() => rf.deleteElements({ nodes: [{ id: pick.id }] })}><Trash2 size={14} /></button>
                  </NodeToolbar>
                )}
              </ReactFlow>
              </InPlace.Provider>
            </div>
          ) : (
            <Feed nodes={nodes} edges={edges} order={order} picked={picked} onPick={pickStep} onMove={moveInFeed} plan={plan}
              name={name} onName={setName} goal={goal} topic={topic} onPlan={() => setView('plan')}
              counts={{ ...health.content, steps: health.stats.steps, decisions: health.stats.decisions, todo: toWrite().length }} busy={!!busy} onWriteAll={writeAll}
              onOpenInMap={(id) => { setView('map'); setTimeout(() => focus(id), 60); }} paused={keysOpen || !!cal}
              onStart={(how) => { if (how === 'example') return void openTemplate('touch'); setView('map'); if (how === 'claude') openChat(); else addStep('start'); }} />
          )}

          {view === 'plan' && (
            <PlanView name={name} description={description} goal={goal} topic={topic} onName={setName} onDescription={setDescription} onGoal={setGoal} onTopic={setTopic}
              plan={plan} onPlan={setPlan} nodes={nodes} edges={edges} order={order} onData={patchData} doc={doc}
              onAdd={(n, e) => { setNodes((ns) => [...ns, n]); if (e) setEdges((es) => [...es, e]); }}
              onOpen={(id) => { setView('map'); setTimeout(() => focus(id), 60); }} mark={budget}
              onBack={() => setView(planFrom.current)} from={{ map: 'the Map', feed: 'the Feed', sim: 'Simulate' }[planFrom.current]}
              claude={{ ready: () => !needKey() && !busy, busy: !!busy, setBusy: (on) => setBusy(on ? { kind: 'plan' } : null), off: claudeWhy, chat: () => { setView('map'); openChat(); } }} />
          )}

          {cal && calStep && (
            <CalendarBoard step={calStep.id} all={cal.all} nodes={nodes} edges={edges} plan={plan} onPlan={setPlan} onData={patchData} onBack={() => setCal(null)}
              from={view === 'sim' ? 'Simulate' : `the ${VIEWS.find(([v]) => v === view)![1]}`} paused={keysOpen} onError={flash} doc={doc}
              claude={{ ready: () => !needKey() && !busy, busy: !!busy, setBusy: (on) => setBusy(on ? { kind: 'plan' } : null), off: claudeWhy, chat: () => { setCal(null); if (view === 'plan') setView('map'); openChat(); } }}
              undo={{ can: hist.current.past.length > 0, run: () => travel('undo') }} redo={{ can: hist.current.future.length > 0, run: () => travel('redo') }} onKeys={() => setKeysOpen((o) => !o)} />
          )}

          {site && siteStep && (
            <SiteBoard nodes={nodes} edges={edges} view={site} onData={patchData} onBack={closeSite} from={siteFrom.current.view === 'feed' ? 'the Feed' : 'the Map'}
              setView={(v) => { setSite(v); if (chatShown && v.page && v.page !== site.page) setChatFocus(Date.now()); }}
              onAddPage={addSitePage} onRemovePage={removeNode} onStart={(project, industry) => applySite(buildSite(nodes, edges, siteStep.id, project, industry))}
              busy={!!busy} minimap side={side} onSide={(t) => (t === 'claude' ? openChat() : setSide(t))} chat={chatEl} pill={pill}
              undo={{ can: hist.current.past.length > 0, run: () => travel('undo') }} redo={{ can: hist.current.future.length > 0, run: () => travel('redo') }} onKeys={() => setKeysOpen((o) => !o)} />
          )}

          {showSide && !(cal && calStep) && ( // the calendar covers the whole area: the panel waits, and is back as it was when the calendar closes
            <aside className={`detail${tabNow === 'claude' ? ' on-claude' : ''}`} aria-label="Details">
              <PanelTabs tab={tabNow} first={view === 'feed' ? '' : 'Step'} closeLabel={view === 'feed' ? 'Close the chat' : 'Close details'} onTab={(t) => (t === 'claude' ? openChat() : setSide(side && 'step'))} onClose={() => { select(null); setSide(null); }} />
              {tabNow === 'claude' ? chatEl : !panelNode && !edge ? <div className="d-body-scroll"><p className="d-empty">Select a card to edit it.</p></div> : <>
              <div className="d-head">
                {node?.type === 'step' ? (
                  <span className="d-kind" style={{ '--a': COLORS[node.data.color] } as React.CSSProperties}>
                    <KindChip kind={node.data.kind} emoji={node.data.emoji} size={17} />
                    <span className="kind">{cardText(node.data).kind /* the card's own words: "Organic · Social", "Payment · Stripe" */}</span>
                  </span>
                ) : <span className="kind">Arrow</span>}
                <span className="spacer" />
                {/* A map drawn from a website: a proposal the person knows exists becomes Said, and back. Quiet buttons: the filled one is the board's. */}
                {node?.type === 'step' && originOf(node.data.note) === 'proposed' && (
                  <button className="ghost small" title="You confirm this step exists: it becomes Said" onClick={() => patchData(node.id, { note: swapOrigin(node.data.note, 'said') })}>
                    <Check size={13} /> It exists
                  </button>
                )}
                {node?.type === 'step' && originOf(node.data.note) === 'said' && (
                  <button className="ghost small" title="Not confirmed after all: it becomes Proposed again" onClick={() => patchData(node.id, { note: swapOrigin(node.data.note, 'proposed') })}>
                    Back to proposed
                  </button>
                )}
                {/*
                  * The step's own board, in the panel's top bar: one filled button, the same for each. A page opens its site board (a form
                  * only when it is one page of a bigger site), an organic channel its calendar, a paid one its row in the Plan.
                  */}
                {node?.type === 'step' && hasSections(node.data.kind) && (node.data.kind !== 'form' || sitePages(nodes, node.id).length > 1) && (
                  <button className="d-go" onClick={() => openSite(node.id)} title="Open the site board: every page of this site, laid out">
                    <PanelsTopLeft size={14} /> Site board{sitePages(nodes, node.id).length > 1 && <span className="num">{sitePages(nodes, node.id).length}</span>}
                  </button>
                )}
                {node?.type === 'step' && trafficOf(node.data.kind) && (hasCalendar(node.data.kind) ? (
                  <button className="d-go" onClick={() => openCalendar(node.id)} title={`Open the calendar of ${node.data.label.replace(/\s+/g, ' ')}: ${postsLine(node.data.posts, undefined, plan)}`}>
                    <CalendarDays size={14} /> Calendar{postsOf(node.data).length > 0 && <span className="num">{postsOf(node.data).length}</span>}
                  </button>
                ) : (
                  <button className="d-go" onClick={() => openBudget([node.id])} title={`Open its row in the Plan: ${budgetLine(node.data, plan) || 'no budget yet'}`}>
                    <Banknote size={14} /> Budget{budgetLine(node.data, plan) ? null : <span className="num">none</span>}
                  </button>
                ))}
                {node && orderMap.has(node.id) && (
                  <span className="d-nav">
                    <button className="ghost icon" aria-label="Previous piece" disabled={order.indexOf(node.id) === 0} onClick={() => step(-1)}><ChevronLeft size={16} /></button>
                    <span className="num" title="Its place in the order people meet the pieces">{orderMap.get(node.id)} of {order.length}</span>
                    <button className="ghost icon" aria-label="Next piece" disabled={order.indexOf(node.id) === order.length - 1} onClick={() => step(1)}><ChevronRight size={16} /></button>
                  </span>
                )}
              </div>
              {/* A proposal's turn in the plan, on its own row: the top bar is full. */}
              {node?.type === 'step' && originOf(node.data.note) === 'proposed' && (
                <div className="d-turn"><span>When to do it</span><PriorityPick value={node.data.priority} onPick={(priority) => patchData(node.id, { priority })} /></div>
              )}

              {node?.type === 'step' && (
                <div className="d-parts">
                  <Tabs label="Parts of this step" value={tab} onChange={(t) => setTabAt({ kind: node.data.kind, tab: t })}
                    items={node.data.kind === 'start' ? PANEL_TABS.filter(([v]) => v !== 'sim') : PANEL_TABS} />
                </div>
              )}
              <div className="d-body-scroll" key={`${node?.id ?? edge?.id} ${tab}` /* another card, or another part of it, opens at its top */}>
                {node?.type === 'step' && (
                  <>
                    {tab === 'content' && <StepEditor key={node.id} node={node} mode="panel" />}
                    {tab === 'flow' && <section><Connections id={node.id} nodes={nodes} edges={edges} onPick={focus} onConnect={onConnect} onInsert={addOnEdge} onEdit={patchEdge} onRemove={(eid) => setEdges((es) => es.filter((x) => x.id !== eid))} /></section>}
                    {tab === 'sim' && <SimTab node={node} nodes={nodes} edges={edges} plan={plan} onData={(patch) => patchData(node.id, patch)} simOn={simOn} onSim={() => setView('sim')} />}
                    {tab === 'style' && (
                      <section className="d-style">
                        <div className="grid2">
                          <label>Touchpoint
                            <select value={node.data.kind} onChange={(e) => { const kind = e.target.value as Kind; patchData(node.id, { kind }); setTabAt({ kind, tab: 'style' }); /* its new kind keeps this part open */ }}>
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
                  </>
                )}
                {edge && (() => {
                  const answer = answerOf(edge.label);
                  // Which arrow this is: the two cards it joins, each a way to that card.
                  const end = (id: string) => {
                    const n = nodes.find((x) => x.id === id);
                    if (n?.type !== 'step' && n?.type !== 'decision') return <span className="d-empty">A piece that is no longer on the map</span>;
                    return (
                      <button className="conn" style={{ '--a': n.type === 'step' ? COLORS[n.data.color] : COLORS.yellow } as React.CSSProperties} onClick={() => focus(id)} title="Select this card">
                        {n.type === 'step' ? <KindChip kind={n.data.kind} emoji={n.data.emoji} size={13} /> : <span className="chip"><span className="diamond-chip" /></span>}
                        <span className="conn-label">{n.data.label.replace(/\s+/g, ' ')}</span>
                      </button>
                    );
                  };
                  return (
                    <section>
                      <div className="conn-ends"><span>From</span>{end(edge.source)}<span>To</span>{end(edge.target)}</div>
                      <label>Label<input value={typeof edge.label === 'string' ? edge.label : ''} onChange={(e) => patchEdge(edge.id, { label: e.target.value })} /></label>
                      <div className="se-field"><span>Answer</span>
                        <div className="tabs" role="radiogroup" aria-label="The answer this arrow stands for">
                          {([['', 'None'], ['yes', 'Yes'], ['no', 'No']] as const).map(([v, word]) => (
                            <button key={v} role="radio" aria-checked={(answer ?? '') === v} className={(answer ?? '') === v ? 'on' : ''}
                              onClick={() => { if (v) patchEdge(edge.id, { label: word }); else if (answer) patchEdge(edge.id, { label: '' }); }}>{word}</button>
                          ))}
                        </div>
                      </div>
                      <label className="d-switch">
                        <span>Loop back<small>Drawn dashed</small></span>
                        <input type="checkbox" className="switch" checked={!!edge.data?.dashed} onChange={(e) => patchEdge(edge.id, { dashed: e.target.checked })} />
                      </label>
                    </section>
                  );
                })()}
              </div>

              <div className="d-foot">
                {node && <button className="ghost" onClick={duplicate}><CopyPlus size={14} /> Duplicate</button>}
                <span className="spacer" />
                <button className="ghost danger" onClick={() => rf.deleteElements({ nodes: selectedNodes.map(({ id }) => ({ id })), edges: selectedEdges.map(({ id }) => ({ id })) })}>
                  <Trash2 size={14} /> Delete
                </button>
              </div>
              </>}
            </aside>
          )}

          {view !== 'feed' && !site && !showSide && overviewOpen && (
            <Overview name={name} description={description} goal={goal} topic={topic} health={health} nodes={nodes} simOn={simOn}
              onPick={focus} onSim={() => setView('sim')} onClose={() => setOverviewOpen(false)} />
          )}

          {site ? null : simOn ? (
            <SimBar people={simPeople ?? EXAMPLE_PEOPLE} ownPeople={simPeople !== undefined} days={simDays} ownDays={plan.days !== undefined} speed={simSpeed} playing={playing && health.path}
              tools={<ZoomTools compact onFit={() => simFit(400)} onManual={() => { atFit.current = false; }} />} end={simDone}
              onDrop={(id) => { focus(id); const k = nodes.find((n) => n.id === id); if (k?.type === 'step') setTabAt({ kind: k.data.kind, tab: 'sim' }); }}
              blocked={health.path ? undefined : health.stats.pieces ? 'Nothing to simulate yet: connect a start to a goal with arrows, so people have a path to follow.' : 'Nothing to simulate yet: add a start, a goal and the steps between them.'}
              onPeople={setSimPeople} onDays={(n) => setPlan((p) => compact({ ...p, days: n }))} onSpeed={setSimSpeed} fromPlan={simFromPlan} onPlan={() => setView('plan')}
              onPlay={() => { if (!playing && simStore.get().t >= simDays) resetSim(simResult); setPlaying(!playing); }}
              runs={runRows} onReplay={replayRun} onForget={(id) => setRuns((list) => list.filter((r) => r.id !== id))}
              whatIf={tried} steps={whatIfSteps} onWhatIf={(w) => { setPlaying(false); setWhatIf(w); }} diff={simBase && simResult ? simResult.converted - simBase.converted : null}
              onReset={() => { setPlaying(false); resetSim(simResult); }} onClose={() => setView('map')} />
          ) : (
            // On the map and in the Feed: the pill that opens the chat; it steps aside while the panel shows the chat. The Plan has no chat.
            (view === 'map' || (view === 'feed' && order.length > 0)) && !chatShown ? pill : null
          )}
        </main>

        {order.length === 0 && !booting && !busy && !chatShown && view !== 'feed' && (
          <div className="start-screen">
            <h1>Map a customer journey</h1>
            <p>Each piece is a touchpoint people meet: an ad, a page, an email, a call. Connect them in order, write what each one says, then see how the journey converts.</p>
            <div className="start-choices">
              <button onClick={() => openTemplate('touch')}>
                <Network size={18} /><b>Open an example</b><small>From ad to booked call, 16 pieces to look at and change</small>
              </button>
              <button onClick={() => { setView('map'); openChat(); }}>
                <WandSparkles size={18} /><b>Describe it to Claude</b><small>{hosted ? 'Needs Funnelplan running on your computer' : 'Claude draws the map from a few sentences'}</small>
              </button>
              <button onClick={() => setScanOpen(true)}>
                <Globe size={18} /><b>Start from a website</b><small>{hosted ? 'Needs Funnelplan running on your computer' : 'What a site proves, each finding with its proof'}</small>
              </button>
              <button onClick={() => { setView('map'); addStep('start'); }}>
                <Rocket size={18} /><b>Start from scratch</b><small>Adds the start; the + on a card adds each next step</small>
              </button>
            </div>
          </div>
        )}
        {insert && (view === 'map' || view === 'sim') && !site && !cal && (() => {
          const on = insert.edge ? edges.find((e) => e.id === insert.edge) : undefined;
          const piece = (id?: string) => { const n = nodes.find((x) => x.id === id); return n?.type === 'step' || n?.type === 'decision' ? n : undefined; };
          const name = (n?: ReturnType<typeof piece>) => n?.data.label.replace(/\s+/g, ' ').trim() || 'Untitled';
          const src = piece(on ? on.source : insert.card);
          return <>
            {insert.from && <svg className="ins-ghost" aria-hidden="true"><line x1={insert.from.x} y1={insert.from.y} x2={insert.where.x} y2={insert.where.y} /><circle cx={insert.where.x} cy={insert.where.y} r={4} /></svg>}
            <InsertMenu where={insert.where} opener={insert.opener} choice={insert.choice} onto={on && name(piece(on.target))}
            after={src && { name: name(src), kind: src.type === 'step' ? src.data.kind : 'decision' }} onPick={insertPick} onClose={closeInsert} />
          </>;
        })()}
        {newOpen && <NewMapDialog onClose={() => setNewOpen(false)} onDraw={(text) => { setNewOpen(false); runMap(text); }} />}
        {scanOpen && (
          <SiteScanDialog hosted={hosted} claudeOff={claudeWhy} onClose={() => setScanOpen(false)} onBuild={(d) => { setScanOpen(false); newMap(d); }}
            onStrategy={(scan, picked, whose, brief, rivals) => {
              setScanOpen(false);
              runMap(strategyPrompt(scan, picked, whose, brief, rivals), { show: `A strategy from ${domainOf(scan.site)}`, finish: (d) => markProposed(d, scan, picked, whose, brief, rivals) });
            }} />
        )}
        {howOpen && (
          <dialog ref={asModal} className="modal-back" aria-label="How a map works" onClose={() => setHowOpen(false)} onClick={() => setHowOpen(false)}>
            <div className="modal keys how" onClick={(e) => e.stopPropagation()}>
              <h2><CircleQuestionMark size={18} /> How a map works<span className="spacer" /><button className="ghost icon small" aria-label="Close" autoFocus onClick={() => setHowOpen(false)}><X size={15} /></button></h2>
              <dl>{HOW_IT_WORKS.map(([k, what]) => <div key={k}><dt>{k}</dt><dd>{what}</dd></div>)}</dl>
            </div>
          </dialog>
        )}
        {agentsOpen && <AgentsPanel onClose={() => setAgentsOpen(false)} />}
        {keysOpen && (
          <dialog ref={asModal} className="modal-back" aria-label="Keyboard shortcuts" onClose={() => setKeysOpen(false)} onClick={() => setKeysOpen(false)}>
            <div className="modal keys" onClick={(e) => e.stopPropagation()}>
              <h2><Keyboard size={18} /> Shortcuts<span className="spacer" /><button className="ghost icon small" aria-label="Close shortcuts" onClick={() => setKeysOpen(false)}><X size={15} /></button></h2>
              <dl>{SHORTCUTS.map(([k, what]) => <div key={k}><dt>{k.split(' ').map((p) => <kbd key={p}>{p}</kbd>)}</dt><dd>{what}</dd></div>)}</dl>
            </div>
          </dialog>
        )}
        {peek && view !== 'feed' && !site && (() => {
          const n = nodes.find((x) => x.id === peek.id);
          return n && !n.selected ? <Peek node={n} num={orderMap.get(n.id)} total={order.length} nodes={nodes} edges={edges} x={peek.x} y={peek.y} up={peek.up} /> : null;
        })()}
        {toast.text && !(toast.map && (view === 'feed' || view === 'plan' || !!site || !!cal || (phone && (showSide || overviewOpen)))) && ( // on a phone a panel's sheet covers the map the toast is about
          <div className="toast" role="status">{toast.text}{toast.act && <button type="button" onClick={() => { toast.act!.run(); setToast({ text: '' }); }}>{toast.act.label}</button>}</div>
        )}
      </div>
    </EditorContext.Provider>
    </EdgeActions.Provider>
    </CardActions.Provider>
    </OrderContext.Provider>
    </AiConnected.Provider>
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
 * Zoomed out (under 50%), cards stay exactly as they are and simply get smaller. What stays readable is the name of
 * each lane and of each frame (a site, the organic channels, the paid ones), drawn over the canvas at a fixed size,
 * like frame names in Figma: small mono caps in the muted ink, just above the top edge of what they name. Where a card
 * or another name is in the way there, the name sits on the edge itself, as a legend does; where that is taken too, it
 * waits until there is room. A name never covers a card. Arrow labels hide at that zoom (styles: .canvas.zoomed-out).
 */
const FAR = 0.5;
function GroupNames({ nodes }: { nodes: AppNode[] }) {
  const { x, y, zoom } = useViewport();
  const far = zoom < FAR;
  useEffect(() => { document.querySelector('.canvas')?.classList.toggle('zoomed-out', far); }, [far]);
  useEffect(() => { (document.querySelector('.canvas') as HTMLElement | null)?.style.setProperty('--zoom', String(zoom)); }, [zoom]);
  // The dots and the "+" of a card keep their size on screen down to 50% zoom (insert.css: --grow).
  useEffect(() => { document.querySelector<HTMLElement>('.canvas')?.style.setProperty('--grow', String(Math.min(2, Math.max(1, 1 / zoom)))); }, [zoom]);
  if (!far) return null;
  const taken = nodes.filter((n) => n.type === 'step' || n.type === 'decision').map((n) => {
    const z = sizeOf(n);
    return { l: n.position.x * zoom + x, t: n.position.y * zoom + y, r: (n.position.x + z.w) * zoom + x, b: (n.position.y + z.h) * zoom + y };
  });
  const names: { id: string; left: number; top: number; label: string }[] = [];
  /** `at`: the top left corner of what is named, on the map, and how wide it is. Past what is in its way the name slides right, along the edge. */
  const place = (id: string, label: string, at: { x: number; y: number }, wide: number) => {
    // A frame one card wide is narrower than its name from afar: the name may run on past its right edge.
    const w = Math.min(240, label.length * 7.3 + 8), edge = at.y * zoom + y, end = Math.max((at.x + wide) * zoom + x - 8, at.x * zoom + x + 8 + w);
    // Just above the edge first; when cards take that room (stacked frames), on the edge line itself, where the tab is.
    for (let top = edge - 18; top <= edge + 2; top += 2) {
      for (let left = at.x * zoom + x + 8, tries = 0; left + w <= end && tries < 6; tries++) {
        const hit = taken.find((o) => left < o.r && o.l < left + w && top < o.b && o.t < top + 16);
        if (hit) { left = hit.r + 6; continue; }
        taken.push({ l: left, t: top, r: left + w, b: top + 16 });
        names.push({ id, left, top, label });
        return;
      }
    }
  };
  for (const n of nodes) if (n.type === 'lane' && !n.hidden && n.data.label.trim()) place(n.id, n.data.label.trim().split('\n')[0], n.position, n.width ?? 0);
  const drawn = frames(nodes);
  for (const s of [...drawn.sites, ...drawn.channels.map((b) => ({ ...b, name: b.traffic }))]) place(`frame-${s.id}`, 'shown' in s && s.shown < s.pages ? `${s.name} · ${s.shown} of ${s.pages}` : s.name, s, s.w);
  return (
    <div className="group-names" aria-hidden="true">
      {names.map((g) => <span key={g.id} className="group-name" style={{ left: g.left, top: g.top }}>{g.label}</span>)}
    </div>
  );
}

function Connections({ id, nodes, edges, onPick, onConnect, onInsert, onEdit, onRemove }: {
  id: string; nodes: AppNode[]; edges: AppEdge[]; onPick: (id: string) => void; onConnect: (c: Connection) => void; onInsert: (edge: string, opener: HTMLElement) => void;
  onEdit: (id: string, patch: { label?: string; dashed?: boolean }) => void; onRemove: (id: string) => void;
}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const piece = (nid: string) => { const n = byId.get(nid); return n && (n.type === 'step' || n.type === 'decision') ? n : null; };
  const from = edges.filter((e) => e.target === id && piece(e.source));
  const to = edges.filter((e) => e.source === id && piece(e.target));
  // The keyboard way to draw an arrow: pick where this piece leads. It leaves and enters on the sides that face each other (the app's onConnect picks them).
  const targets = nodes.filter((n): n is Extract<AppNode, { type: 'step' | 'decision' }> => (n.type === 'step' || n.type === 'decision') && n.id !== id && !to.some((e) => e.target === n.id));
  const connect = targets.length > 0 && (
    <label className="connect-to">
      <span>Add an arrow to</span>
      <select value="" onChange={(e) => e.target.value && onConnect({ source: id, target: e.target.value, sourceHandle: null, targetHandle: null })}>
        <option value="">Choose a piece…</option>
        {targets.map((n) => <option key={n.id} value={n.id}>{n.data.label.replace(/\s+/g, ' ')}</option>)}
      </select>
    </label>
  );
  if (!from.length && !to.length) return <section><p className="d-empty">Not connected yet. Drag from a dot on the card onto another card, press its + for the next step, or pick a card here.</p>{connect}</section>;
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
            {/* The keyboard way to the "+" on the arrow: a step between this piece and that one. */}
            <button className="ghost icon small" aria-label={`Add a step on the arrow to ${name}`} title="Add a step on this arrow" onClick={(ev) => onInsert(e.id, ev.currentTarget)}><Plus size={13} /></button>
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


/** Tabs side by side. The open one is the tab stop; the left and right arrows (Home, End) open and focus its neighbours. */
function Tabs<T extends string>({ value, items, onChange, label }: { value: T; items: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  const keys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = items.findIndex(([v]) => v === value);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const at = (to + items.length) % items.length;
    onChange(items[at][0]);
    (e.currentTarget.children[at] as HTMLElement).focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={keys}>
      {items.map(([v, word]) => (
        <button key={v} role="tab" aria-selected={value === v} tabIndex={value === v ? 0 : -1} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{word}</button>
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
    <dialog ref={asModal} className="modal-back" aria-label="Describe your map" onClose={onClose} onClick={onClose}>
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
          <button type="submit" className="primary" disabled={!text.trim()}><AiIcon size={15} /> Draw the map</button>
        </div>
      </form>
    </dialog>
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

/** The pieces placed by hand, and their size in the flow: the ghost's size, and the box the click centres. A note is as tall as a short one. */
const PLACE = { note: { w: 180, h: 120 }, decision: { w: 132, h: 132 }, lane: { w: 480, h: 220 } } as const;
type Placing = keyof typeof PLACE;
const PLACE_WORD: Record<Placing, string> = { note: 'the note', decision: 'the decision', lane: 'the lane' };

/**
 * A piece being placed: its ghost follows the pointer at half strength, at the size it will have; a click on the board
 * puts it there. A note's ghost says which card it will stick on. Esc or a right click cancels; the wheel still zooms.
 */
function PlaceGhost({ kind, onPlace, onCancel }: { kind: Placing; onPlace: (kind: Placing, at: { x: number; y: number }) => void; onCancel: () => void }) {
  const rf = useReactFlow();
  const { zoom } = useViewport();
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const board = document.querySelector<HTMLElement>('.canvas');
    if (!board) return;
    const ui = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('.react-flow__panel, .floatdock, .simwrap, .studio, .detail, .item-bar');
    const move = (e: PointerEvent) => setAt(ui(e.target) ? null : { x: e.clientX, y: e.clientY });
    const down = (e: PointerEvent) => {
      if (ui(e.target)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.button === 0) onPlace(kind, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })); else onCancel();
    };
    const menu = (e: MouseEvent) => { if (!ui(e.target)) e.preventDefault(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); } };
    board.classList.add('placing');
    board.addEventListener('pointermove', move);
    board.addEventListener('pointerdown', down, true);
    board.addEventListener('contextmenu', menu);
    window.addEventListener('keydown', key, true);
    return () => {
      board.classList.remove('placing');
      board.removeEventListener('pointermove', move);
      board.removeEventListener('pointerdown', down, true);
      board.removeEventListener('contextmenu', menu);
      window.removeEventListener('keydown', key, true);
    };
  }, [kind, onPlace, onCancel, rf]);
  if (!at) return <div className="place-hint" role="status">Click on the board to place {PLACE_WORD[kind]} · Esc cancels</div>;
  const { w, h } = PLACE[kind];
  // A note sticks on the card it lands on: the ghost says which.
  let on = '';
  if (kind === 'note') {
    const c = rf.screenToFlowPosition(at);
    const probe = { id: '__ghost', type: 'note', position: { x: c.x - w / 2, y: c.y - h / 2 }, width: w, height: h, data: { text: '' } } as AppNode;
    const all = [...(rf.getNodes() as AppNode[]).filter((n) => n.type === 'step' || n.type === 'decision'), probe];
    const card = [...notesOn(all).entries()].find(([, ids]) => ids.includes('__ghost'))?.[0];
    const n = card && all.find((m) => m.id === card);
    on = n && (n.type === 'step' || n.type === 'decision') ? n.data.label.replace(/\s+/g, ' ').trim() : '';
  }
  return (
    <>
      <div className={`place-ghost ${kind}`} aria-hidden="true" style={{ left: at.x, top: at.y, width: w * zoom, height: h * zoom }} />
      <div className="place-hint at" role="status" style={{ left: at.x, top: at.y - (h * zoom) / 2 - 36 }}>
        {on ? <>Sticks on <b>{on}</b></> : <>Click to place {PLACE_WORD[kind]}</>} · Esc
      </div>
    </>
  );
}
