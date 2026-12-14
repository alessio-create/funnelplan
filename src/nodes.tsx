import { createContext, memo, useContext, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { EdgeLabelRenderer, Handle, NodeResizer, Position, ViewportPortal, useNodesStore, useReactFlow, type NodeProps } from '@xyflow/react';
import {
  AppWindow, AtSign, Banknote, CalendarClock, CalendarDays, Check, ClipboardList, Cog, DatabaseZap, ListTodo, Mail, Megaphone,
  CircleDashed, List, ListFilter, MessageCircle, MessageSquareText, Newspaper, PanelsTopLeft, PenLine, Plus, PhoneCall, Rocket, Trophy, UserPlus, UsersRound, Wallet, Zap, type LucideIcon,
} from 'lucide-react';
import { useSim } from './simStore.ts';
import './calendar.css';
import { platformOf } from './platforms.ts';
import { TAB_UP, channelBoxes, siteBoxes, type Box } from './flow.ts';
import { standardPages } from './library.ts';
import { budgetLine } from './planText.ts';
import { COLORS, UTILITY_NAMES, capturesLead, channelName, hasCalendar, hasSections, isWritten, noteLook, ownLabel, postsLine, takesContent, trafficOf, wordsOf, type AppNode, type DecisionNode, type Kind, type LaneNode, type NoteNode, type Plan, type Post, type StepData, type StepNode } from './model.ts';

// Swap the illustration set here: one icon and one name per touchpoint kind.
export const KINDS: Record<Kind, { name: string; icon: LucideIcon }> = {
  start: { name: 'Start', icon: Rocket },
  ad: { name: 'Ad', icon: Megaphone },
  social: { name: 'Social', icon: AtSign },
  content: { name: 'Content', icon: Newspaper },
  email: { name: 'Email', icon: Mail },
  message: { name: 'Message', icon: MessageSquareText },
  page: { name: 'Page', icon: AppWindow },
  form: { name: 'Form', icon: ClipboardList },
  call: { name: 'Call', icon: PhoneCall },
  booking: { name: 'Booking', icon: CalendarClock },
  payment: { name: 'Payment', icon: Wallet },
  community: { name: 'Community', icon: UsersRound },
  data: { name: 'List', icon: DatabaseZap },
  system: { name: 'System', icon: Cog },
  task: { name: 'Task', icon: ListTodo },
  goal: { name: 'Goal', icon: Trophy },
};

/**
 * Actions a card can start (set by the app). openSite: the site board of a page's site, on that page or on one of its standard pages.
 * openCalendar: the editorial calendar of an organic channel. openBudget: the Plan, on the rows of these paid channels.
 * plan: the window and the currency a paid channel's budget is shown with.
 */
export const CardActions = createContext<{
  openSite?: (id: string, page?: string) => void; openCalendar?: (id: string) => void;
  openBudget?: (ids: string[]) => void; plan?: Pick<Plan, 'currency' | 'days'>;
  /** The "+" on a card: addAfter opens the insert menu for the step after it; down: the flow leaves this card downwards; adding: the card whose menu is open. */
  addAfter?: (id: string, opener: HTMLElement) => void; down?: (id: string) => boolean; adding?: string | null;
}>({});

/**
 * What a card says of a step. A channel (an ad, social, content) is named by its channel, with the traffic first in its
 * kind line ("Organic · Social"); the person's own label, where it says more, shows as the description when there is none.
 * Every other step keeps its label, with the platform after its kind ("Form · Typeform").
 */
export function cardText(d: StepData) {
  const traffic = trafficOf(d.kind);
  const brand = d.emoji ? undefined : platformOf(d)?.name;
  return traffic
    ? { title: channelName(d), kind: `${traffic} · ${KINDS[d.kind].name}`, desc: d.note || ownLabel(d) }
    : { title: d.label, kind: `${KINDS[d.kind].name}${brand ? ` · ${brand}` : ''}`, desc: d.note ?? '' };
}

/** An organic channel's calendar in one small line: how many posts, and the next one. It opens the calendar. */
export function PostsLine({ id, posts }: { id: string; posts?: Post[] }) {
  const { openCalendar } = useContext(CardActions);
  return (
    <button className="nodrag posts-line" title="Open the calendar" onClick={(e) => { e.stopPropagation(); openCalendar?.(id); }}>
      <CalendarDays size={11} /> {postsLine(posts)}
    </button>
  );
}

/** A paid channel's budget in one small line, once the person typed one: "€1,500 over 30 days". It opens its row in the Plan. */
function BudgetLine({ id, text }: { id: string; text: string }) {
  const { openBudget } = useContext(CardActions);
  return (
    <button className="nodrag posts-line" title="Open its budget in the Plan" onClick={(e) => { e.stopPropagation(); openBudget?.([id]); }}>
      <Banknote size={11} /> {text}
    </button>
  );
}

/**
 * Decisions, lanes and notes are written where they stand, never in the side panel: `editing` is the one whose text
 * is open, `patch` changes its words, `grow` makes a note tall enough for them.
 */
export const InPlace = createContext<{
  editing: string | null; edit: (id: string | null) => void; patch: (id: string, data: { label?: string; text?: string }) => void; grow: (id: string, height: number) => void;
}>({ editing: null, edit: () => {}, patch: () => {}, grow: () => {} });

/** The text of a decision, lane or note while it is edited. Enter ends it (Shift+Enter is a new line), so do Escape and a click away. */
function InlineText({ value, onChange, onDone, label, placeholder, multiline = false, className }: {
  value: string; onChange: (v: string) => void; onDone: () => void; label: string; placeholder?: string; multiline?: boolean; className: string;
}) {
  // A piece just added is hidden until React Flow has measured it, and a hidden field takes no focus: try for a few frames.
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    let tries = 0, raf = 0;
    const go = () => { ref.current?.focus(); if (document.activeElement !== ref.current && tries++ < 10) raf = requestAnimationFrame(go); };
    go();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <textarea ref={ref} className={`nodrag nopan nowheel inline-text ${className}`} value={value} aria-label={label} placeholder={placeholder} rows={1}
      onFocus={(e) => e.currentTarget.select()} onChange={(e) => onChange(e.target.value)} onBlur={onDone}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !multiline) { e.preventDefault(); e.currentTarget.blur(); } }} />
  );
}

/** Step number of each piece in reading order, shared by the map and the feed. */
export const OrderContext = createContext<Map<string, number>>(new Map());
export const pad = (n: number) => String(n).padStart(2, '0');
const accent = (c: string) => ({ '--a': c }) as CSSProperties;

/** Live count of people who reached this piece, shown while the simulation runs. */
function SimBadge({ id, goal }: { id: string; goal?: boolean }) {
  const { counts } = useSim();
  if (!counts) return null;
  const n = counts.get(id) ?? 0;
  return <span className={`sim-badge${goal ? ' goal' : ''}${n ? '' : ' zero'}`}>{n.toLocaleString()}</span>;
}

/*
 * Four dots per node; the canvas runs in loose mode so an arrow can start or end on any of them. "body" covers the whole
 * card and only ever ends an arrow: let go anywhere on a card, the arrow joins it (the app picks the side).
 * The dot on the side the flow leaves by is a "+", as in Miro or Whimsical: a click opens the insert menu for the next
 * step, already connected; a drag draws an arrow from it like from any other dot.
 */
const DOTS = [['t', Position.Top], ['r', Position.Right], ['b', Position.Bottom], ['l', Position.Left]] as const;
function Handles({ id }: { id: string }) {
  const { addAfter, down, adding } = useContext(CardActions);
  const out = down?.(id) ? 'b' : 'r';
  return (
    <>
      <Handle id="body" type="target" position={Position.Left} isConnectableStart={false} className="h-body" />
      {DOTS.map(([side, position]) => (side === out && addAfter ? (
        <Handle key={side} id={side} type="source" position={position}>
          <button className="add-next" title="Click to add the next step, connected (A). Drag to connect to another card." aria-label="Add the next step, connected"
            aria-haspopup="dialog" aria-expanded={adding === id} onClick={(e) => { e.stopPropagation(); addAfter(id, e.currentTarget); }}><Plus size={14} strokeWidth={2.2} /></button>
        </Handle>
      ) : <Handle key={side} id={side} type="source" position={position} title="Drag to another card to connect them" />))}
    </>
  );
}

/** The piece's mark: its emoji, else the touchpoint icon. */
export function KindChip({ kind, emoji, size = 15 }: { kind: Kind; emoji?: string; size?: number }) {
  const Icon = KINDS[kind].icon;
  return <span className="chip">{emoji ? <span className="emoji">{emoji}</span> : <Icon size={size} strokeWidth={1.9} />}</span>;
}

export const Step = memo(function Step({ id, data, selected }: NodeProps<StepNode>) {
  const { updateNodeData } = useReactFlow();
  const n = useContext(OrderContext).get(id);
  const actions = useContext(CardActions);
  const says = cardText(data);
  // A site's home lists its four standard pages once the site has a second page, or one of them was edited (library.ts: shownStandard).
  const home = hasSections(data.kind) && !data.page?.site;
  const pages = useNodesStore((s) => home && s.nodes.some((n) => n.type === 'step' && (n.data as StepNode['data']).page?.site === id));
  const std = home && (pages || data.site?.standard?.length) ? standardPages({ id, data }) : [];
  if (data.kind === 'start') {
    return (
      <div className={`card mini${selected ? ' selected' : ''}`} style={accent(COLORS[data.color])}>
        <Handles id={id} />
        <SimBadge id={id} />
        <div className="card-head"><KindChip kind={data.kind} emoji={data.emoji} size={15} /><div className="card-title"><span>{data.label || 'Start'}</span></div></div>
      </div>
    );
  }
  const last = data.comments?.[data.comments.length - 1];
  const leadsIn = capturesLead({ type: 'step', data });
  const budget = trafficOf(data.kind) === 'Paid' && budgetLine(data, actions.plan);
  return (
    <div className={`card${selected ? ' selected' : ''}${data.done ? ' done' : ''}`} style={accent(COLORS[data.color])}>
      <Handles id={id} />
      <SimBadge id={id} goal={data.kind === 'goal'} />
      <div className="card-head">
        {data.kind === 'task' ? (
          <button className="nodrag chip check" aria-label={data.done ? 'Mark as not done' : 'Mark as done'}
            onClick={() => updateNodeData(id, { done: !data.done })}>
            {data.done && <Check size={13} strokeWidth={3} />}
          </button>
        ) : <KindChip kind={data.kind} emoji={data.emoji} size={16} />}
        <div className="card-name">
          <div className="card-title">
            <span>{says.title || 'Untitled'}</span>
          </div>
          <div className="card-kind">{says.kind}</div>
        </div>
        {n !== undefined && <span className="num tag" title="Its place in the order people meet the pieces, counting from the start">{pad(n)}</span>}
      </div>
      {says.desc && <div className="card-desc">{says.desc}</div>}
      {hasSections(data.kind) && data.sections?.length ? <div className="card-sections">{data.sections.map((s) => s.title).join(' · ')}</div> : null}
      {std.length ? (
        <div className="card-std" aria-label="Standard pages">
          {std.map((p) => (
            <button key={p.id} className="nodrag std-chip" title={`Open ${p.title || UTILITY_NAMES[p.utility]} on the site board`}
              onClick={(e) => { e.stopPropagation(); actions.openSite?.(id, p.id); }}>{UTILITY_NAMES[p.utility]}</button>
          ))}
        </div>
      ) : null}
      {last && (
        <div className="card-comment">
          <span className="avatar">{last.by === 'claude' ? 'C' : 'Y'}</span>
          <span className="card-comment-text">{last.text}</span>
          {data.comments!.length > 1 && <span className="card-comment-more">+{data.comments!.length - 1}</span>}
        </div>
      )}
      {leadsIn || data.fires?.length ? (
        <div className="card-signals">
          {leadsIn && <span className="card-lead" title="People leave their contact here and become leads"><UserPlus size={11} /> Leads in</span>}
          {data.fires?.length ? (
            <div className="card-fires" title={data.fires.join('\n')}>
              <Zap size={11} /><span>{data.fires[0]}</span>{data.fires.length > 1 && <b>+{data.fires.length - 1}</b>}
            </div>
          ) : null}
        </div>
      ) : null}
      {hasCalendar(data.kind) ? <div className="card-posts"><PostsLine id={id} posts={data.posts} /></div>
        : budget && <div className="card-posts"><BudgetLine id={id} text={budget} /></div>}
      <div className="card-meta">
        {isWritten(data)
          ? <span className="status written"><PenLine size={11} /> {wordsOf(data)} words</span>
          : data.kind === 'task' ? (data.done && <span className="status written"><Check size={11} /> Done</span>)
          : takesContent(data.kind) && <span className="status todo"><CircleDashed size={11} /> To write</span>}
        {data.comments?.length ? <span className="status"><MessageCircle size={11} /> {data.comments.length}</span> : null}
        {data.rate !== undefined && <span className="status">{Math.round(data.rate * 1000) / 10}% on</span>}
      </div>
    </div>
  );
});

export const Decision = memo(function Decision({ id, data, selected }: NodeProps<DecisionNode>) {
  const n = useContext(OrderContext).get(id);
  const ip = useContext(InPlace);
  return (
    <div className={`decision${selected ? ' selected' : ''}`}>
      <Handles id={id} />
      <SimBadge id={id} />
      <div className="diamond" />
      <div className="decision-label">
        {n !== undefined && <span className="num" title="Its place in the order people meet the pieces, counting from the start">{pad(n)}</span>}
        {ip.editing === id
          ? <InlineText className="decision-edit" value={data.label} label="Question" onChange={(label) => ip.patch(id, { label })} onDone={() => ip.edit(null)} />
          : <span className="decision-text">{data.label || '?'}</span>}
      </div>
    </div>
  );
});

export const Lane = memo(function Lane({ id, data, selected }: NodeProps<LaneNode>) {
  const ip = useContext(InPlace);
  return (
    <>
      <NodeResizer isVisible={selected} minWidth={160} minHeight={80} color={COLORS[data.color]} />
      <div className={`lane${selected ? ' selected' : ''}`} style={accent(COLORS[data.color])}>
        {ip.editing === id
          ? <InlineText className="lane-label lane-edit" value={data.label} label="Lane title" onChange={(label) => ip.patch(id, { label })} onDone={() => ip.edit(null)} />
          : <div className="lane-label">{data.label}</div>}
      </div>
    </>
  );
});

/** A sticky note as in Snail: a pastel square, nearly flat, with who wrote it at its foot. It grows to show all its words. */
export const Note = memo(function Note({ id, data, selected, height }: NodeProps<NoteNode>) {
  const ip = useContext(InPlace);
  const editing = ip.editing === id;
  const look = noteLook(data);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (el && height && el.scrollHeight > el.clientHeight + 1) ip.grow(id, Math.ceil(el.scrollHeight / 10) * 10);
  }, [data.text, height, editing]);
  return (
    <>
      <NodeResizer isVisible={selected && !editing} minWidth={120} minHeight={80} color="#d6d6d6" />
      <div ref={box} className={`sticky${selected ? ' selected' : ''}`} style={{ background: look.fill, color: look.text }}>
        {editing
          ? <InlineText className="sticky-text" multiline value={data.text} label="Note" placeholder="Type anything" onChange={(text) => ip.patch(id, { text })} onDone={() => ip.edit(null)} />
          : <div className={`sticky-text${data.text ? '' : ' empty'}`}>{data.text || 'Type anything'}</div>}
        <span className="sticky-by" aria-hidden="true">{look.by}</span>
      </div>
    </>
  );
});

export const nodeTypes = { step: Step, decision: Decision, lane: Lane, note: Note };

/** A frame: a quiet box behind a set of cards, and on its top edge a tab that names it, counts its cards and holds the one way in. */
type Frame = { id: string; box: Box; kind: 'site' | 'traffic'; name: string; count: string; icon: LucideIcon; action: string; label: string; open: () => void; fold?: { icon: LucideIcon; action: string; label: string; run: () => void } };
const TAB_IN = 14; // the tab starts this far in from the frame's left edge, and ends as far from its right one
const TIGHT = 380; // a frame one card wide: its tab has no room for the name next to a count and two buttons

/**
 * The frames of the map. A site with more than one page: its name (its home's title), how many pages it has and a way
 * into its board. The organic channels and the paid ones, each set of neighbours in a frame of its own: the traffic, how
 * many channels, and a way into the calendar or the budget. Frames are drawn from where the cards are: nothing of them
 * is stored, picked or moved.
 * A site with side pages (`folds`: the pages no arrow touches and nobody marked to stay) has one more button on its tab:
 * "Main pages" folds it to its entry page and the pages of the journey, and the count then reads "3 of 9 pages";
 * "All pages" is the way back.
 * The boxes lie under everything. The tabs lie in the layer of the arrows' labels, over the lines and under the cards:
 * a line that passes a tab goes behind it, as it does behind a label, and no card is ever covered.
 */
export function Outlines({ nodes, folds = [], onFold, onSite, onCalendar, onBudget }: {
  nodes: AppNode[]; folds?: { id: string; folded: boolean }[]; onFold?: (id: string, on: boolean) => void;
  onSite: (id: string) => void; onCalendar: (id: string) => void; onBudget: (ids: string[]) => void;
}) {
  const channels = (n: number) => `${n} channel${n === 1 ? '' : 's'}`;
  const frames: Frame[] = [
    ...siteBoxes(nodes).map((b): Frame => {
      const f = folds.find((x) => x.id === b.id);
      // One card wide, the tab keeps the count and the two buttons: the name is the title of the entry card right under it.
      const tight = !!f && b.w < TIGHT;
      return {
        id: b.id, box: b, kind: 'site', name: tight ? '' : b.name, count: b.shown < b.pages ? `${b.shown} of ${b.pages}${tight ? '' : ' pages'}` : `${b.pages} pages`,
        icon: PanelsTopLeft, action: 'Open site', label: `Open the site ${b.name}`, open: () => onSite(b.id),
        fold: !f ? undefined : f.folded
          ? { icon: List, action: 'All pages', label: `Show all ${b.pages} pages of ${b.name} on the map`, run: () => onFold?.(b.id, false) }
          : { icon: ListFilter, action: 'Main pages', label: `Show only the main pages of ${b.name} on the map: its entry page, the pages an arrow touches and the ones marked to stay`, run: () => onFold?.(b.id, true) },
      };
    }),
    ...channelBoxes(nodes).map((b): Frame => (b.traffic === 'Organic'
      ? { id: b.id, box: b, kind: 'traffic', name: 'Organic', count: channels(b.ids.length), icon: CalendarDays, action: 'Open calendar', label: 'Open the calendar of the organic channels', open: () => onCalendar(b.ids[0]) }
      : { id: b.id, box: b, kind: 'traffic', name: 'Paid', count: channels(b.ids.length), icon: Banknote, action: 'Open budget', label: 'Open the budget of the paid channels', open: () => onBudget(b.ids) })),
  ];
  return (
    <>
      <ViewportPortal>
        {frames.map((f) => <div key={f.id} className={`site-outline ${f.kind}`} style={{ transform: `translate(${f.box.x}px, ${f.box.y}px)`, width: f.box.w, height: f.box.h }} />)}
      </ViewportPortal>
      <EdgeLabelRenderer>
        {frames.map(({ id, box, kind, name, count, icon: Icon, action, label, open, fold }) => (
          <div key={id} className={`site-outline-tab ${kind} nodrag nopan`} style={{ transform: `translate(${box.x + TAB_IN}px, ${box.y - TAB_UP}px)`, maxWidth: box.w - 2 * TAB_IN }}>
            {name && <span className="site-outline-name">{name}</span>}
            <span className="num">{count}</span>
            {fold && <button onClick={fold.run} aria-label={fold.label} title={fold.label}><fold.icon size={12} /> {fold.action}</button>}
            <button onClick={open} aria-label={label}><Icon size={12} /> {action}</button>
          </div>
        ))}
      </EdgeLabelRenderer>
    </>
  );
}

