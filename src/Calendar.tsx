import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import {
  ArrowLeft, Check, ChevronLeft, ChevronRight, CircleDashed, Clapperboard, ExternalLink, FileText, GalleryHorizontalEnd, Image, Keyboard, Megaphone,
  MessagesSquare, Plus, Redo2, RotateCcw, Smartphone, Square, Trash2, TriangleAlert, Type, Undo2, Video, X, type LucideIcon,
} from 'lucide-react';
import { AiIcon } from './claudeMark.tsx';
import { BarButton, BarSep, FloatBar } from './Bar.tsx';
import {
  COLORS, POST_FORMATS, POST_STATUSES, addDays, channelName, compact, dateOf, dayLabel, hasCalendar, isoDay, mergePosts, monthDays, planWindow, postsInWindow, trafficOf, validDay,
  type AppEdge, type AppNode, type MapDoc, type Plan, type Post, type PostFormat, type PostStatus, type StepData, type StepNode,
} from './model.ts';
import { reachOf, sourceOf } from './sim.ts';
import { count } from './planText.ts';
import { StudioError, parsePost, planPosts, writePost } from './studio.ts';
import { KINDS, KindChip } from './nodes.tsx';
import { AutoText, ClaudeOff, EditorContext, Preview, type Draft } from './StepEditor.tsx';
import './calendar.css';

const FORMATS: Record<PostFormat, { name: string; icon: LucideIcon }> = {
  reel: { name: 'Reel', icon: Clapperboard }, carousel: { name: 'Carousel', icon: GalleryHorizontalEnd }, image: { name: 'Image', icon: Image },
  text: { name: 'Text post', icon: Type }, video: { name: 'Video', icon: Video }, story: { name: 'Story', icon: Smartphone },
  thread: { name: 'Thread', icon: MessagesSquare }, article: { name: 'Article', icon: FileText }, ad: { name: 'Ad', icon: Megaphone },
};
const STATUS_NAMES: Record<PostStatus, string> = { idea: 'Idea', draft: 'Draft', ready: 'Ready', out: 'Out' };
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/**
 * A day's cell shows the posts it has room for at 24px each (calendar.css): two where the row is short, three where it
 * is tall, and "+N" beside the day's number for the rest. One post, or two in a tall row, read on two lines.
 */
const LIMIT = 3;

const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
const addMonths = (first: string, n: number) => { const d = dateOf(first); d.setMonth(d.getMonth() + n); return isoDay(d); };
const monthName = (first: string) => dateOf(first).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const longDay = (day: string) => dateOf(day).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = (day: string) => dateOf(day).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
const newId = () => crypto.randomUUID().slice(0, 8);

/** A post on the calendar: the post, the channel it is on, and whether it is only proposed (Claude's plan, not kept yet). */
type Item = { p: Post; n: StepNode; ghost?: boolean };
type Sel = { step: string; id: string };

type Props = {
  /** The organic channel the calendar was opened from: new posts go on it. */
  step: string;
  /** It opens on every organic channel at once (from an Organic frame on the map). */
  all?: boolean;
  nodes: AppNode[]; edges: AppEdge[];
  plan: Plan; onPlan: (p: Plan) => void;
  onData: (id: string, patch: Partial<StepData>) => void;
  onBack: () => void;
  /** The view it was opened from, as Back names it: "the Plan", "the Map". */
  from: string;
  /** A dialog of the app is open over the calendar: its keys wait. */
  paused: boolean;
  onError: (message: string) => void;
  undo: { can: boolean; run: () => void };
  redo: { can: boolean; run: () => void };
  onKeys: () => void;
  /** The map as Claude is given it. */
  doc: () => MapDoc;
  /** Claude: ready() says why not when it cannot run; busy while any request is out. */
  claude: { ready: () => boolean; busy: boolean; setBusy: (on: boolean) => void; off: string | null; chat: () => void };
};

/**
 * The editorial calendar of an organic channel: its posts on their days, a month at a time, with the plan's window tinted.
 * It reads and writes the posts on the channel's own card through the editor's card updates, so undo, redo and the
 * shared map cover it. "All organic" lays every organic channel's posts on the one calendar. A paid channel is never
 * here: it has a budget in the Plan, and posts a map saved on one are not shown or counted.
 */
export function CalendarBoard({ step, all: openOnAll = false, nodes, edges, plan, onPlan, onData, onBack, from, paused, onError, undo, redo, onKeys, doc, claude }: Props) {
  const x = useContext(EditorContext)!;
  const channels = useMemo(() => nodes.filter((n): n is StepNode => n.type === 'step' && hasCalendar(n.data.kind)), [nodes]);
  const node = channels.find((n) => n.id === step)!;
  const today = isoDay(new Date());
  const win = planWindow(plan, today);
  const [all, setAll] = useState(openOnAll && channels.length > 1); // with one organic channel, "all" is that channel
  const [month, setMonth] = useState(() => monthOf(win.start <= today && today <= win.last ? today : win.start));
  // The day the keyboard is on: arrows move it, N adds a post there.
  const [focus, setFocus] = useState(() => (monthOf(today) === month ? today : win.start));
  const [sel, setSel] = useState<Sel | null>(null);
  const [dayList, setDayList] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Sel | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const drag = useRef<Sel | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLTextAreaElement>(null);
  const toCell = useRef(true); // the focused day takes the keyboard focus: on opening, and after an arrow key
  const fresh = useRef<string | null>(null); // a post just added: its title takes the cursor

  // Claude: a post's draft waits in the preview, a plan of posts as ghost chips. Nothing changes until it is kept.
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftFor = useRef<Sel | null>(null);
  const [instruction, setInstruction] = useState('');
  const [ghost, setGhost] = useState<Post[] | null>(null);
  const [planning, setPlanning] = useState(false);
  // A request to Claude that failed: its real message stays where it was asked (the bar for a plan, the post's Claude row), with the way to ask again, until it is dismissed.
  const [fail, setFail] = useState<({ plan: true } | { plan?: undefined; s: Sel; text: string }) & { message: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const shown = all ? channels : [node];
  const byDay = new Map<string, Item[]>();
  for (const n of shown) for (const p of n.data.posts ?? []) byDay.set(p.date, [...(byDay.get(p.date) ?? []), { p, n }]);
  for (const p of ghost ?? []) byDay.set(p.date, [...(byDay.get(p.date) ?? []), { p, n: node, ghost: true }]);
  const days = monthDays(month);
  const inMonth = (day: string) => monthOf(day) === month;

  const selNode = sel ? channels.find((n) => n.id === sel.step) : undefined;
  const selPost = sel ? selNode?.data.posts?.find((p) => p.id === sel.id) : undefined;
  useEffect(() => { if (sel && !selPost) setSel(null); }, [sel, selPost]); // gone (undo, or deleted through Claude): its panel closes
  useEffect(() => {
    if (toCell.current) { toCell.current = false; grid.current?.querySelector<HTMLElement>(`[data-day="${focus}"]`)?.focus({ preventScroll: false }); }
  }, [focus, month]);
  useEffect(() => {
    if (fresh.current && fresh.current === selPost?.id) { fresh.current = null; title.current?.focus(); }
  }, [selPost?.id]);

  // ---------- Changes: every one is an update of the channel's card ----------
  const setPosts = (id: string, fn: (posts: Post[]) => Post[]) => {
    const n = channels.find((x) => x.id === id);
    if (!n) return;
    const next = fn(n.data.posts ?? []);
    onData(id, { posts: next.length ? next : undefined });
  };
  const patchPost = (s: Sel, patch: Partial<Post>) => setPosts(s.step, (ps) => ps.map((p) => (p.id === s.id ? compact({ ...p, ...patch }) : p)));
  const addPost = (day: string) => {
    if ((node.data.posts?.length ?? 0) >= 400) return onError('A calendar holds 400 posts at most.');
    const id = newId();
    setPosts(node.id, (ps) => [...ps, { id, date: day, title: '' }]);
    fresh.current = id;
    setFocus(day);
    setDayList(null);
    setSel({ step: node.id, id });
  };
  const removePost = (s: Sel) => { setPosts(s.step, (ps) => ps.filter((p) => p.id !== s.id)); setConfirm(null); setSel(null); };
  const go = (first: string) => { setMonth(first); setFocus(monthOf(today) === first ? today : first); };
  const open = (it: Item) => { if (it.ghost) return; setDayList(null); setFocus(it.p.date); setSel({ step: it.n.id, id: it.p.id }); };

  // ---------- Claude: write the open post; plan the posts of the window ----------
  const stop = () => abort.current?.abort();
  const runWrite = async (s: Sel, text: string) => {
    if (!claude.ready()) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    claude.setBusy(true);
    draftFor.current = s;
    setInstruction('');
    setFail(null);
    setDraft({ id: s.id, instruction: text, variants: false, texts: [''], done: false });
    try {
      const full = await writePost(doc(), s.step, s.id, text, ctrl.signal, (t) => setDraft((d) => d && { ...d, texts: [t] }));
      setDraft((d) => d && { ...d, texts: [full.trim()], done: true });
    } catch (err) {
      if (!ctrl.signal.aborted) setFail({ s, text, message: err instanceof StudioError ? err.message : 'Something went wrong while writing.' });
      // Stopped half way: what came so far stays in the preview, to keep or discard.
      setDraft((d) => (d && d.texts[0].trim() ? { ...d, done: true } : null));
    } finally {
      claude.setBusy(false);
    }
  };
  const keepDraft = () => {
    const s = draftFor.current;
    const p = s && channels.find((n) => n.id === s.step)?.data.posts?.find((q) => q.id === s.id);
    if (s && p && draft) patchPost(s, parsePost(p, draft.texts[0]));
    setDraft(null);
  };
  const preview = { ...x, busy: claude.busy, stop, discard: () => setDraft(null), keep: keepDraft, retry: () => { if (draftFor.current && draft) runWrite(draftFor.current, draft.instruction); } };
  const runPlan = async () => {
    if (!claude.ready()) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    claude.setBusy(true);
    setPlanning(true);
    setGhost(null);
    setFail(null);
    try {
      const list = await planPosts(doc(), node.id, ctrl.signal, today);
      setGhost(list);
      if (!list.some((p) => monthOf(p.date) === month)) go(monthOf(list[0].date)); // the month where the plan starts
    } catch (err) {
      if (!ctrl.signal.aborted) setFail({ plan: true, message: err instanceof StudioError ? err.message : 'Something went wrong while planning.' });
    } finally {
      claude.setBusy(false);
      setPlanning(false);
    }
  };
  /** Keep all: the proposed posts land on the channel's calendar as one change (one undo takes them back). */
  const keepPlan = () => { if (ghost) setPosts(node.id, (ps) => mergePosts(ps, ghost).posts); setGhost(null); };

  // ---------- Keyboard: arrows move between days, Enter opens, N adds, Delete removes, Esc goes back ----------
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const el = e.target as HTMLElement;
    // A key the app already used (Esc closing its shortcuts list) is not for the calendar. A field keeps its keys; Esc there only leaves the field.
    if (e.defaultPrevented || paused || e.ctrlKey || e.metaKey || e.altKey || el.closest('input, textarea, select')) return;
    if (e.key === 'Escape') { if (confirm) setConfirm(null); else if (dayList) setDayList(null); else if (sel) setSel(null); else onBack(); return; }
    if (confirm || dayList) return;
    const by = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    if (by) {
      e.preventDefault();
      const next = addDays(focus, by);
      toCell.current = true;
      setFocus(next);
      if (!days.includes(next) || !inMonth(next)) setMonth(monthOf(next));
      return;
    }
    if (e.key === 'Enter' && !el.closest('button, a')) {
      const items = (byDay.get(focus) ?? []).filter((it) => !it.ghost);
      if (items.length === 1) open(items[0]); else if (items.length) setDayList(focus);
      return;
    }
    if (e.key.toLowerCase() === 'n') { e.preventDefault(); return addPost(focus); } // the key must not land in the title it opens
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) return setConfirm(sel);
    if (e.key === '?') onKeys();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // ---------- The header's numbers: the posts inside the window and, where the Plan has numbers, their forecast ----------
  const niche = plan.niche ?? 'all';
  const sum = shown.map((n) => {
    const out = reachOf(n, niche, plan);
    const src = sourceOf(n, nodes, edges, niche, plan);
    return { posts: postsInWindow(n.data, plan).length, outside: (n.data.posts?.length ?? 0) - postsInWindow(n.data, plan).length, views: src.views, clicks: out.rateGap && !out.byClick ? 0 : src.clicks };
  }).reduce((a, b) => ({ posts: a.posts + b.posts, outside: a.outside + b.outside, views: a.views + b.views, clicks: a.clicks + b.clicks }), { posts: 0, outside: 0, views: 0, clicks: 0 });
  const typed = all ? undefined : node.data.reach?.posts;
  const says = [
    `${sum.posts} post${sum.posts === 1 ? '' : 's'} in the window${sum.outside ? `, ${sum.outside} outside it (not counted)` : ''}`,
    typed !== undefined && `the Plan counts ${typed}, typed there`,
    sum.views > 0 && `forecast ${count(sum.views)} views${sum.clicks > 0 ? `, ${count(sum.clicks)} clicks` : ''}`,
  ].filter(Boolean).join(' · ');

  const chip = (it: Item, more = '') => {
    const { p, n } = it;
    const Icon = p.format ? FORMATS[p.format].icon : CircleDashed;
    const status = p.status ?? 'idea';
    const on = sel?.id === p.id && sel.step === n.id;
    // A post outside the plan's window is on the calendar but not in the forecast: faded, and its label says so.
    const outside = p.date < win.start || p.date > win.last;
    const label = `${p.title || 'Untitled post'}${p.format ? `, ${FORMATS[p.format].name}` : ''}, ${STATUS_NAMES[status]}${all ? `, on ${channelName(n.data)}` : ''}${outside ? ', outside the plan\'s window: not counted' : ''}`;
    // Proposed by Claude, not on the calendar yet: dashed ("not yet"), and nothing to open or drag.
    if (it.ghost) return (
      <span key={`ghost-${p.id}`} className={`cal-chip ghost${more}`} title={`Proposed by Claude: ${label}`}>
        <Icon size={12} strokeWidth={1.9} /><span className="cal-title">{p.title}</span>
      </span>
    );
    return (
      <button key={`${n.id}-${p.id}`} className={`cal-chip${on ? ' on' : ''}${outside ? ' outside' : ''}${more}`} title={label} aria-label={label} aria-pressed={on}
        draggable onDragStart={(e) => { drag.current = { step: n.id, id: p.id }; e.dataTransfer.setData('text/plain', p.title); e.dataTransfer.effectAllowed = 'move'; }}
        onDragEnd={() => { drag.current = null; setOver(null); }}
        onClick={(e) => { e.stopPropagation(); open(it); }}>
        {all && <i className="cal-dot" style={{ background: COLORS[n.data.color] }} />}
        {all && <span className="cal-who">{channelName(n.data)}</span>}
        <Icon size={12} strokeWidth={1.9} />
        <span className={`cal-title${p.title ? '' : ' empty'}`}>{p.title || 'Untitled post'}</span>
        <i className={`cal-st ${status}`} />
      </button>
    );
  };
  const dropOn = (day: string) => ({
    onDragOver: (e: DragEvent) => { if (!drag.current) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== day) setOver(day); },
    onDrop: (e: DragEvent) => { e.preventDefault(); if (drag.current) patchPost(drag.current, { date: day }); drag.current = null; setOver(null); },
  });
  const listed = dayList ? byDay.get(dayList) ?? [] : [];

  return (
    // nokey: the map's canvas stays mounted underneath, and React Flow leaves alone the keys pressed inside an element of this class.
    <div className={`cal-board nokey${all ? ' all' : ''}`}>
      <div className="cal-main">
        <div className="cal-scroll">
        <header className="cal-head">
          <div className="cal-row">
            <button className="ghost" onClick={onBack}><ArrowLeft size={15} /> Back to {from}</button>
            <span className="cal-name" style={{ '--a': COLORS[node.data.color] } as CSSProperties}>
              {!all && <KindChip kind={node.data.kind} emoji={node.data.emoji} size={14} />}
              <b>{all ? 'All organic channels' : channelName(node.data) || 'Untitled'}</b>
              <span className="kind">{all ? `${channels.length} channel${channels.length === 1 ? '' : 's'}` : `${trafficOf(node.data.kind)} · ${KINDS[node.data.kind].name}`}</span>
            </span>
            <span className="cal-stats" role="status">{says}</span>
            {/* What the dot at the end of a post means. With a post open its panel names the four, so the legend steps aside. */}
            <span className="cal-legend" role="group" aria-label="The status of a post">
              {POST_STATUSES.map((s) => <span key={s}><i className={`cal-st ${s}`} /> {STATUS_NAMES[s]}</span>)}
            </span>
          </div>
          <div className="cal-row">
            <div className="cal-nav">
              <button className="ghost icon" aria-label="Previous month" onClick={() => go(addMonths(month, -1))}><ChevronLeft size={16} /></button>
              <h2 className="cal-month" aria-live="polite">{monthName(month)}</h2>
              <button className="ghost icon" aria-label="Next month" onClick={() => go(addMonths(month, 1))}><ChevronRight size={16} /></button>
              <button className="ghost small" onClick={() => go(monthOf(today))}>Today</button>
            </div>
            <div className="seg" role="tablist" aria-label="Which posts the calendar shows">
              <button role="tab" aria-selected={!all} className={all ? '' : 'on'} onClick={() => { setAll(false); if (sel && sel.step !== node.id) setSel(null); }}>This channel</button>
              <button role="tab" aria-selected={all} className={all ? 'on' : ''} title="Every organic channel on the one calendar. A paid channel has a budget in the Plan, not posts." onClick={() => setAll(true)}>All organic</button>
            </div>
            <span className="spacer" />
            <div className="cal-win" title="The plan's window: the posts dated inside it are the ones the forecast counts">
              <label>Window from
                <input type="date" value={win.start} min="2000-01-01" max="2199-12-31" onChange={(e) => { const start = validDay(e.target.value); if (start) onPlan({ ...plan, start }); }} />
              </label>
              <span className="mark">to {shortDay(win.last)}, {plan.days ?? 30} days</span>
              {plan.start && plan.start !== today
                ? <button className="ghost small" title="The window opens today again, and moves with it" onClick={() => onPlan(compact({ ...plan, start: undefined }))}>Use today</button>
                : <span className="mark">from today</span>}
            </div>
          </div>
        </header>

        <div className="cal-weekdays" aria-hidden="true">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
        <div className="cal-grid" role="grid" aria-label={`${monthName(month)}, ${all ? 'all organic channels' : channelName(node.data)}`} ref={grid}>
          {Array.from({ length: days.length / 7 }, (_, w) => (
            <div key={w} role="row" className="cal-week">
              {days.slice(w * 7, w * 7 + 7).map((day) => {
                const items = byDay.get(day) ?? [];
                const more = (shown: number) => items.length > shown && (
                  <button className={`cal-more m${shown}`} aria-label={`${items.length - shown} more post${items.length - shown === 1 ? '' : 's'} on ${longDay(day)}: open the day`} onClick={() => setDayList(day)}>+{items.length - shown}</button>
                );
                const edge = day === win.start ? 'Plan starts' : day === win.last ? 'Plan ends' : '';
                return (
                  <div key={day} role="gridcell" data-day={day} tabIndex={day === focus ? 0 : -1}
                    className={`cal-day${inMonth(day) ? '' : ' out'}${day === today ? ' today' : ''}${day >= win.start && day <= win.last ? ' in' : ''}${items.length ? ` has p${Math.min(items.length, LIMIT)}` : ''}${day === over ? ' over' : ''}${day === focus ? ' focus' : ''}`}
                    aria-label={`${longDay(day)}${day === today ? ', today' : ''}${edge ? `, the ${edge.toLowerCase()}` : ''}, ${items.length} post${items.length === 1 ? '' : 's'}`}
                    onFocus={() => setFocus(day)} onDoubleClick={(e) => { if (!(e.target as Element).closest('button')) addPost(day); }} {...dropOn(day)}>
                    <div className="cal-day-head">
                      <span className="cal-wd">{dayLabel(day).split(' ')[0]}</span>
                      {/* A day of another month says which: its number is as readable as the others. */}
                      <span className="cal-num">{inMonth(day) ? dateOf(day).getDate() : shortDay(day)}</span>
                      {edge && <span className="cal-edge">{edge}</span>}
                      <span className="spacer" />
                      {more(LIMIT - 1)}{more(LIMIT)}
                      <button className="cal-add" aria-label={`Add a post on ${longDay(day)}`} title="Add a post here" onClick={() => addPost(day)}><Plus size={12} /></button>
                    </div>
                    {items.map((it, i) => chip(it, i >= LIMIT ? ' more' : i === LIMIT - 1 ? ' third' : ''))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {!days.some((d) => inMonth(d) && byDay.has(d)) && <p className="cal-empty">No posts in {monthName(month)} yet. Add one from the bar below.</p>}
        </div>

        <div className="cal-dock">
          {/* While Claude's plan waits, its question takes the bar's place: keep the posts, or not. */}
          {fail?.plan ? (
            <div className="cal-proposal cal-fail" role="alert">
              <TriangleAlert size={14} />
              <span className="cal-proposal-text">{fail.message}</span>
              <span className="cal-proposal-actions">
                <button className="ghost small" disabled={claude.busy} onClick={runPlan}><RotateCcw size={13} /> Try again</button>
                <button className="ghost icon small" aria-label="Dismiss this error" onClick={() => setFail(null)}><X size={14} /></button>
              </span>
            </div>
          ) : planning || ghost ? (
            <div className="cal-proposal" role="region" aria-label="Claude's plan of posts" aria-live="polite">
              <AiIcon size={14} />
              <span className="cal-proposal-text">
                {ghost
                  ? `Claude proposes ${ghost.length} post${ghost.length === 1 ? '' : 's'} for ${channelName(node.data)}${ghost.every((p) => monthOf(p.date) === month) ? '' : `, ${ghost.filter((p) => monthOf(p.date) === month).length} of them in ${monthName(month)}`}, dashed on their days. Nothing is added until you keep them.`
                  : `Claude is planning the posts of ${channelName(node.data)} for the window…`}
              </span>
              <span className="cal-proposal-actions">
                {ghost ? <>
                  <button className="primary small" onClick={keepPlan}><Check size={13} /> Keep all</button>
                  <button className="ghost small" onClick={() => setGhost(null)}><X size={13} /> Discard</button>
                  <button className="ghost small" disabled={claude.busy} onClick={runPlan}><RotateCcw size={13} /> Try again</button>
                </> : <button className="ghost small" onClick={stop}><Square size={12} /> Stop</button>}
              </span>
            </div>
          ) : (
          <FloatBar label="Calendar tools">
            {/* With every organic channel on screen, a new post still goes on one: the tip says which. */}
            <button className="tool fb-step" onClick={() => addPost(focus)} aria-label={`Add a post on ${longDay(focus)}${all ? `, on ${channelName(node.data)}` : ''}`}>
              <Plus size={16} strokeWidth={2.1} /> Post<span className="tip">On {dayLabel(focus)}{all ? `, on ${channelName(node.data)}` : ''}<kbd>N</kbd></span>
            </button>
            <button className="tool fb-step" disabled={claude.busy || !!claude.off} onClick={runPlan} aria-label={`Plan the posts of ${channelName(node.data)} with Claude`}>
              <AiIcon size={15} /> Plan posts with Claude<span className="tip">{claude.off ?? 'A schedule for the window, to keep or discard'}</span>
            </button>
            <BarSep />
            <BarButton icon={Undo2} name="Undo" disabled={!undo.can} onClick={undo.run} />
            <BarButton icon={Redo2} name="Redo" disabled={!redo.can} onClick={redo.run} />
            <BarSep />
            <BarButton icon={Keyboard} name="Shortcuts" label="Keyboard shortcuts" hint="?" onClick={onKeys} />
          </FloatBar>
          )}
        </div>
      </div>

      {sel && selNode && selPost && (
        <aside className="detail cal-detail" aria-label="Post details">
          <div className="d-head">
            <span className="d-kind" style={{ '--a': COLORS[selNode.data.color] } as CSSProperties}>
              <KindChip kind={selNode.data.kind} emoji={selNode.data.emoji} size={17} />
              <span className="kind">{channelName(selNode.data)} · {trafficOf(selNode.data.kind)}</span>
            </span>
            <span className="spacer" />
            <button className="ghost icon" onClick={() => setSel(null)} aria-label="Close post details"><X size={16} /></button>
          </div>
          <div className="d-body-scroll">
            <div className="se">
              <textarea ref={title} className="d-title" rows={1} maxLength={140} value={selPost.title} placeholder="The hook or working title" aria-label="Post title"
                onChange={(e) => patchPost(sel, { title: e.target.value.replace(/\n/g, ' ') })} />
              <div className="grid2">
                <label className="se-field"><span>Day</span>
                  <input type="date" value={selPost.date} min="2000-01-01" max="2199-12-31" onChange={(e) => { const date = validDay(e.target.value); if (date) { patchPost(sel, { date }); setFocus(date); if (!days.includes(date)) setMonth(monthOf(date)); } }} />
                </label>
                <label className="se-field"><span>Format</span>
                  <select value={selPost.format ?? ''} onChange={(e) => patchPost(sel, { format: (e.target.value || undefined) as PostFormat | undefined })}>
                    <option value="">Not chosen</option>
                    {POST_FORMATS.map((f) => <option key={f} value={f}>{FORMATS[f].name}</option>)}
                  </select>
                </label>
              </div>
              <div className="se-field"><span>Status</span>
                <div className="tabs" role="radiogroup" aria-label="Status">
                  {POST_STATUSES.map((s) => (
                    <button key={s} role="radio" aria-checked={(selPost.status ?? 'idea') === s} className={(selPost.status ?? 'idea') === s ? 'on' : ''}
                      onClick={() => patchPost(sel, { status: s === 'idea' ? undefined : s })}><i className={`cal-st ${s}`} /> {STATUS_NAMES[s]}</button>
                  ))}
                </div>
              </div>
              <section className="se-content" aria-label="Caption or script">
                <div className="feed-body">
                  <AutoText value={selPost.body ?? ''} label="Caption or script" placeholder="The caption or the script: write it here, or let Claude draft it."
                    onChange={(v) => patchPost(sel, { body: v.slice(0, 5000) || undefined })} />
                </div>
                <div className="se-meta"><span className="num">{(selPost.body ?? '').split(/\s+/).filter(Boolean).length} words · {(selPost.body ?? '').length.toLocaleString('en-US')} of 5,000 characters</span></div>
                {draft?.id === selPost.id && <EditorContext.Provider value={preview}><Preview draft={draft} /></EditorContext.Provider>}
                {fail && !fail.plan && fail.s.id === selPost.id && (
                  <div className="cal-fail" role="alert">
                    <span className="cal-fail-text">{fail.message}</span>
                    <button className="ghost small" disabled={claude.busy} onClick={() => runWrite(fail.s, fail.text)}><RotateCcw size={13} /> Try again</button>
                    <button className="ghost icon small" aria-label="Dismiss this error" onClick={() => setFail(null)}><X size={14} /></button>
                  </div>
                )}
                {claude.off && <ClaudeOff why={claude.off} onOpen={claude.chat} />}
                <div className="se-claude">
                  <input value={instruction} onChange={(e) => setInstruction(e.target.value)} disabled={claude.busy || !!claude.off} aria-label="Instruction for Claude"
                    placeholder="Ask Claude…" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); runWrite(sel, instruction.trim()); } }} />
                  {draft?.id === selPost.id && !draft.done
                    ? <button className="claude-btn" onClick={stop}><Square size={13} /> Stop</button>
                    : <button className="claude-btn" disabled={claude.busy || !!claude.off} onClick={() => runWrite(sel, instruction.trim())} title={claude.off ?? "From the map's goal, topic and audience, and this channel"}>
                      <AiIcon size={14} /> {selPost.body?.trim() ? 'Improve' : 'Write it'}
                    </button>}
                </div>
              </section>
              <div className="se-live">
                <input type="url" value={selPost.url ?? ''} placeholder="https://… the post, once it is out" aria-label="Live address"
                  onChange={(e) => patchPost(sel, { url: e.target.value.trim() || undefined })} />
                {selPost.url && /^https:\/\/\S{3,}/.test(selPost.url) && <a className="ghost small" href={selPost.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open</a>}
              </div>
            </div>
          </div>
          <div className="d-foot">
            <span className="d-empty">On {longDay(selPost.date)}</span>
            <span className="spacer" />
            <button className="ghost danger" onClick={() => setConfirm(sel)}><Trash2 size={14} /> Delete post</button>
          </div>
        </aside>
      )}

      {dayList && (
        <div className="modal-back" onClick={() => setDayList(null)}>
          <div className="modal cal-list" role="dialog" aria-modal="true" aria-labelledby="cal-list-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="cal-list-title">{longDay(dayList)}<span className="spacer" />
              <button className="ghost icon small" aria-label="Close" onClick={() => setDayList(null)}><X size={15} /></button></h2>
            <div className="cal-list-rows">{listed.map((it) => chip(it))}</div>
            <div className="row"><button className="ghost" autoFocus onClick={() => addPost(dayList)}><Plus size={14} /> Add a post on this day</button></div>
          </div>
        </div>
      )}

      {confirm && (() => {
        const p = channels.find((n) => n.id === confirm.step)?.data.posts?.find((x) => x.id === confirm.id);
        return (
          <div className="modal-back" onClick={() => setConfirm(null)}>
            <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="cal-del-title" onClick={(e) => e.stopPropagation()}>
              <h2 id="cal-del-title"><Trash2 size={18} /> Delete this post?</h2>
              <p>"{p?.title || 'Untitled post'}"{p ? `, on ${longDay(p.date)},` : ''} leaves the calendar. Undo brings it back.</p>
              <div className="row">
                <span className="spacer" />
                <button className="ghost" onClick={() => setConfirm(null)}>Keep it</button>
                <button className="ghost danger cal-delete" autoFocus onClick={() => removePost(confirm)}><Trash2 size={14} /> Delete</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
