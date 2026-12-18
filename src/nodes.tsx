import { createContext, memo, useContext, useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { EdgeLabelRenderer, Handle, NodeResizer, Position, ViewportPortal, useNodesStore, useReactFlow, type NodeProps } from '@xyflow/react';
import {
  AppWindow, AtSign, Banknote, CalendarCheck, CalendarClock, CalendarDays, Check, ClipboardList, Cog, DatabaseZap, ListTodo, Mail, Megaphone,
  CircleDashed, List, ListFilter, StickyNote, MessageSquareText, Newspaper, PanelsTopLeft, PenLine, Plus, PhoneCall, Rocket, Trophy, UserPlus, UsersRound, Wallet, Zap, type LucideIcon,
} from 'lucide-react';
import { useSim } from './simStore.ts';
import './calendar.css';
import { platformOf } from './platforms.ts';
import { POST, TAB_UP, frames as frameBoxes, laneTitleShift, sizeOf, type Box } from './flow.ts';
import { standardPages } from './library.ts';
import { budgetLine } from './planText.ts';
import { originOf, type Origin } from './fromSite.ts';
import { AGENTS, agentIn } from './agents.ts';
import { COLORS, UTILITY_NAMES, capturesLead, dateText, cardDesc, cardHook, channelName, hasSections, noteLook, postsLine, stepState, trafficOf, type AppNode, type DecisionNode, type Kind, type LaneNode, type NoteNode, type Plan, type Post, type Priority, type StepData, type StepNode, PRIORITIES } from './model.ts';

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
  openBudget?: (ids: string[]) => void; plan?: Pick<Plan, 'currency' | 'days' | 'start'>;
  /** The "+" on a card: addAfter opens the insert menu for the step after it; down: the flow leaves this card downwards; adding: the card whose menu is open. */
  addAfter?: (id: string, opener: HTMLElement) => void; down?: (id: string) => boolean; adding?: string | null;
  /** The sticky notes that sit on each card (flow.ts notesOn): they count with the card's own notes. */
  notes?: Map<string, string[]>;
}>({});

/**
 * What a card says of a step. A channel (an ad, social, content) is named by its channel, with the traffic first in its
 * kind line ("Organic · Social"); the person's own label, where it says more, leads its description (model.ts: cardDesc).
 * Every other step keeps its label, with the platform after its kind ("Form · Typeform").
 */
export function cardText(d: StepData) {
  const traffic = trafficOf(d.kind);
  const brand = d.emoji ? undefined : platformOf(d)?.name;
  return traffic
    ? { title: channelName(d), kind: `${traffic} · ${KINDS[d.kind].name}`, desc: cardDesc(d) }
    : { title: d.label, kind: `${KINDS[d.kind].name}${d.auto ? ` · ${d.kind === 'email' || d.kind === 'message' ? 'Sent automatically' : 'Automatic'}` : brand ? ` · ${brand}` : ''}`, desc: cardDesc(d) };
}
/** A share as the card says it: 0.125 is "12.5%". */
const pct = (rate: number) => `${Math.round(rate * 1000) / 10}%`;

/** A fact in the card's footer: a small quiet mark, an icon and a figure, with its tooltip and its name. A press on it never drags the card. */
function Mark({ icon: Icon, name, tip, children }: { icon?: LucideIcon; name: string; tip: string; children?: ReactNode }) {
  return <span className="nodrag card-mark" role="img" aria-label={name} title={tip}>{Icon && <Icon size={12} />}{children}</span>;
}

/** An organic channel's calendar in one small line, on its row in the Plan: how many posts, and the next one. It opens the calendar. */
export function PostsLine({ id, posts, win }: { id: string; posts?: Post[]; win?: Pick<Plan, 'start' | 'days'> }) {
  const { openCalendar } = useContext(CardActions);
  const line = postsLine(posts, undefined, win);
  const outside = line.endsWith('in the window');
  return (
    <button className={`nodrag posts-line${outside ? ' outside' : ''}`} title={outside ? 'Some posts fall outside the plan\'s window, so the forecast does not count them. Open the calendar' : 'Open the calendar'} onClick={(e) => { e.stopPropagation(); openCalendar?.(id); }}>
      <CalendarDays size={11} /> {line}
    </button>
  );
}

/**
 * Where a step stands, as its chip: "To write" dashed, "40 words" or "Done" in green; for an organic channel its posts,
 * "7 posts in plan" in green or "No posts yet" dashed. The card's footer and the Feed's open step show the same one.
 * onOpen: on a card the posts chip is the way into the calendar, so it is a button there.
 */
export function StateChip({ state, onOpen }: { state: NonNullable<ReturnType<typeof stepState>>; onOpen?: () => void }) {
  const Icon = state.posts ? (state.is === 'todo' ? CalendarDays : CalendarCheck) : state.is === 'todo' ? CircleDashed : state.is === 'done' ? Check : PenLine;
  const tone = `status ${state.is === 'todo' ? 'todo' : 'written'}`;
  const tip = state.posts ? 'The posts that go out inside the plan\'s window are the ones the forecast counts' : undefined;
  return onOpen
    ? <button className={`nodrag ${tone}`} title={`Open the calendar. ${tip ?? ''}`} onClick={(e) => { e.stopPropagation(); onOpen(); }}><Icon size={11} /> <span>{state.text}</span></button>
    : <span className={tone} title={tip}><Icon size={11} /> <span>{state.text}</span></span>;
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
function SimBadge({ id, goal, channel }: { id: string; goal?: boolean; channel?: boolean }) {
  const { counts, noRate } = useSim();
  if (!counts) return null;
  const n = counts.get(id) ?? 0;
  // Views but no click rate (organic posts mostly): nobody goes on from here. Its 0 is amber, and the Simulate bar names it.
  if (noRate?.has(id)) return <span className="sim-badge zero norate" title="This channel has views but no click rate: none typed and none published, so nobody goes on from here. Type its click rate in its row of the Plan.">0</span>;
  // A channel at 0 sends nobody on: most often it has views but no click rate yet, which the Plan asks for.
  const why = channel && !n ? 'Nobody went on from this channel: a channel sends people only once its click rate (or a budget with a cost per click) is in its row of the Plan.' : undefined;
  return <span className={`sim-badge${goal ? ' goal' : ''}${n ? '' : ' zero'}`} title={why}>{n.toLocaleString()}</span>;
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
/** A proposal's turn in the plan: Now, Next or Later. The one that is on, clicked again, clears it. */
export function PriorityPick({ value, onPick }: { value?: Priority; onPick: (p: Priority | undefined) => void }) {
  return (
    <span className="seg priority" role="radiogroup" aria-label="When to do it">
      {PRIORITIES.map((p) => (
        <button key={p} type="button" role="radio" aria-checked={value === p} className={value === p ? 'on' : ''} onClick={() => onPick(value === p ? undefined : p)}>{p[0].toUpperCase() + p.slice(1)}</button>
      ))}
    </span>
  );
}

export function KindChip({ kind, emoji, size = 15 }: { kind: Kind; emoji?: string; size?: number }) {
  const Icon = KINDS[kind].icon;
  return <span className="chip">{emoji ? <span className="emoji">{emoji}</span> : <Icon size={size} strokeWidth={1.9} />}</span>;
}

/** A map drawn from a website: the tag before a card's kind, and what it means. */
const ORIGIN_TAG: Record<Origin, [string, string]> = {
  found: ['Found', 'Seen on the website: the description says where'],
  said: ['Said', 'You said this step exists: not seen on the website'],
  proposed: ['Proposed', 'Proposed by Claude: not seen on the website'],
};

export const Step = memo(function Step({ id, data, selected }: NodeProps<StepNode>) {
  const { updateNodeData } = useReactFlow();
  const n = useContext(OrderContext).get(id);
  const actions = useContext(CardActions);
  const says = cardText(data);
  const origin = originOf(data.note); // a map drawn from a website: seen on the site, or proposed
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
  const lastBy = last && agentIn(last); // on the card only the initial: no agent's mark on the map (DESIGN.md)
  const hook = cardHook(data);
  const state = stepState(data, actions.plan);
  const budget = trafficOf(data.kind) === 'Paid' && budgetLine(data, actions.plan);
  const fires = data.fires ?? [];
  const leadsIn = capturesLead({ type: 'step', data });
  const stuck = actions.notes?.get(id)?.length ?? 0;
  const comments = (data.comments?.length ?? 0) + stuck;
  const rate = data.rate === undefined ? '' : `${pct(data.rate)} on`;
  // The footer is one line of 234px in an 11px mono (6.6px a character), so what fits is known before it is drawn:
  // the state chip (34px around its words), then each mark (16px and its figure) 10px apart. "Leads" is spelled out while the line has room.
  const figures = [fires.length ? String(fires.length) : '', comments ? String(comments) : ''].filter(Boolean);
  const taken = (state ? 34 + state.text.length * 6.6 : 0) + figures.reduce((w, f) => w + 26 + f.length * 6.6, 0) + (rate ? 10 + rate.length * 6.6 : 0);
  const leadsWord = taken + 26 + 5 * 6.6 <= 234;
  return (
    <div className={`card${selected ? ' selected' : ''}${data.done ? ' done' : ''}`} style={accent(COLORS[data.color])}>
      <Handles id={id} />
      <SimBadge id={id} goal={data.kind === 'goal'} channel={!!trafficOf(data.kind)} />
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
          <div className="card-kind">{origin && <span className={`origin ${origin}`} title={ORIGIN_TAG[origin][1]}>{ORIGIN_TAG[origin][0]}{origin === 'proposed' && data.priority ? ` · ${data.priority}` : ''}</span>}{says.kind}</div>
        </div>
        {n !== undefined && <span className="num tag" title="Its place in the order people meet the pieces, counting from the start">{pad(n)}</span>}
      </div>
      {(hook.text || says.desc) && (
        <div className="card-say">
          {hook.text && <div className="card-hook" title={`${hook.what}: ${hook.text}`}>{hook.day && <span className="num">{hook.day}</span>}{hook.text}</div>}
          {says.desc && <div className="card-desc">{origin === 'proposed' || origin === 'said' ? says.desc.replace(/^(Proposed|Said):\s*/, '') : says.desc}</div>}
        </div>
      )}
      {hasSections(data.kind) && (data.sections?.length || std.length) ? (
        <div className="card-sections">
          <span title={data.sections?.map((s) => s.title).join(' · ')}>{data.sections?.map((s) => s.title).join(' · ')}</span>
          {std.length > 0 && (
            <button className="nodrag" title={`Open the standard pages on the site board: ${std.map((p) => p.title || UTILITY_NAMES[p.utility]).join(', ')}`}
              onClick={(e) => { e.stopPropagation(); actions.openSite?.(id, std[0].id); }}>+{std.length} standard</button>
          )}
        </div>
      ) : null}
      {budget && <div className="card-posts"><BudgetLine id={id} text={budget} /></div>}
      {(state || leadsIn || fires.length > 0 || comments > 0 || rate) && (
        <div className="card-foot">
          {state && <StateChip state={state} onOpen={state.posts && (() => actions.openCalendar?.(id))} />}
          <span className="card-marks">
            {leadsIn && <Mark icon={UserPlus} name="Leads come in here" tip="People leave their contact here and become leads">{leadsWord && 'Leads'}</Mark>}
            {fires.length > 0 && <Mark icon={Zap} name={`${fires.length} fire here: ${fires.join(', ')}`} tip={`Fires here:\n${fires.join('\n')}`}>{fires.length}</Mark>}
            {comments > 0 && <Mark icon={StickyNote} name={`${comments} note${comments === 1 ? '' : 's'}`} tip={`${comments} note${comments === 1 ? '' : 's'}${stuck ? `, ${stuck} of them on the map beside it` : ''}: open the step to read them`}>{comments}</Mark>}
            {rate && <Mark name={`${pct(data.rate!)} go on`} tip={`${pct(data.rate!)} of the people who get here go on: the number you typed`}>{rate}</Mark>}
          </span>
        </div>
      )}
      {last && (
        <div className="card-comment">
          <span className="avatar" title={lastBy ? AGENTS[lastBy].name : 'You'} aria-label={lastBy ? AGENTS[lastBy].name : 'You'}>{lastBy ? AGENTS[lastBy].letter : 'Y'}</span>
          <span className="card-comment-text">{last.text}</span>
        </div>
      )}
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
        {data.rate !== undefined && ip.editing !== id && <span className="num decision-rate" title={`${pct(data.rate)} answer yes: the number you typed`}>{pct(data.rate)} yes</span>}
      </div>
    </div>
  );
});

export const Lane = memo(function Lane({ id, data, selected }: NodeProps<LaneNode>) {
  const ip = useContext(InPlace);
  // The title is never under a card or a note: it moves along the lane's top strip, then above its edge (flow.ts: laneTitleShift).
  const shift = useNodesStore((s) => {
    const me = s.nodes.find((n) => n.id === id);
    if (!me) return '0px, 0px';
    const lane = { x: me.position.x, y: me.position.y, ...sizeOf(me as AppNode) };
    const near = s.nodes.filter((n) => n.type !== 'lane' && !n.hidden).map((n) => ({ x: n.position.x, y: n.position.y, ...sizeOf(n as AppNode) }))
      .filter((b) => b.y < lane.y + 60 && b.y + b.h > lane.y - 60 && b.x < lane.x + lane.w && b.x + b.w > lane.x);
    const p = laneTitleShift(lane, data.label, near);
    return `${p.x}px, ${p.y}px`;
  });
  return (
    <>
      <NodeResizer isVisible={selected} minWidth={160} minHeight={80} color={COLORS[data.color]} />
      <div className={`lane${selected ? ' selected' : ''}`} style={accent(COLORS[data.color])}>
        <div className="lane-title" style={{ transform: `translate(${shift})` }}>
          {ip.editing === id
            ? <InlineText className="lane-label lane-edit" value={data.label} label="Lane title" onChange={(label) => ip.patch(id, { label })} onDone={() => ip.edit(null)} />
            : <div className="lane-label">{data.label}</div>}
        </div>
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

/**
 * The planned posts of an organic channel, under it (Display: Organic contents): date and format, then the title, two to
 * a line. Every card opens the channel's calendar.
 */
export type PostRowData = { posts: Post[]; more: number; open: () => void };
const PostRow = memo(function PostRow({ data }: NodeProps) {
  const { posts, more, open } = data as PostRowData;
  const day = (d: string) => dateText(d, false);
  return (
    <div className="post-row" style={{ '--ph': `${POST.h}px`, '--pg': `${POST.gap}px`, '--pu': `${POST.up}px` } as CSSProperties}>
      {posts.map((p) => (
        <button key={p.id} className="post-card nodrag nopan" onClick={open} title={`${p.title || 'Untitled post'}: open the calendar`}>
          <span className="post-meta">{day(p.date)}{p.format && <> · {p.format[0].toUpperCase() + p.format.slice(1)}</>}</span>
          <span className="post-title">{p.title || 'Untitled post'}</span>
        </button>
      ))}
      {more > 0 && <button className="post-card more nodrag nopan" onClick={open} title={`${more} more: open the calendar`}><span className="post-meta">+{more} more</span><span className="post-title">Open the calendar</span></button>}
    </div>
  );
});

export const nodeTypes = { step: Step, decision: Decision, lane: Lane, note: Note, posts: PostRow };

/** A frame: a quiet box behind a set of cards, and on its top edge a tab that names it, counts its cards and holds the one way in. */
type Frame = { id: string; box: Box & { up: number }; kind: 'site' | 'traffic'; name: string; count: string; icon: LucideIcon; action: string; label: string; open: () => void; fold?: { icon: LucideIcon; action: string; label: string; run: () => void } };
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
  const boxes = frameBoxes(nodes);
  const frames: Frame[] = [
    ...boxes.sites.map((b): Frame => {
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
    // One card wide, the tab's button is its icon (its words are its tooltip): the name and the count always show whole, at every zoom.
    ...boxes.channels.map((b): Frame => (b.traffic === 'Organic'
      ? { id: b.id, box: b, kind: 'traffic', name: 'Organic', count: channels(b.ids.length), icon: CalendarDays, action: b.w < TIGHT ? '' : 'Open calendar', label: 'Open the calendar of the organic channels', open: () => onCalendar(b.ids[0]) }
      : { id: b.id, box: b, kind: 'traffic', name: 'Paid', count: channels(b.ids.length), icon: Banknote, action: b.w < TIGHT ? '' : 'Open budget', label: 'Open the budget of the paid channels', open: () => onBudget(b.ids) })),
  ];
  return (
    <>
      <ViewportPortal>
        {frames.map((f) => <div key={f.id} className={`site-outline ${f.kind}`} style={{ transform: `translate(${f.box.x}px, ${f.box.y}px)`, width: f.box.w, height: f.box.h }} />)}
      </ViewportPortal>
      <EdgeLabelRenderer>
        {frames.map(({ id, box, kind, name, count, icon: Icon, action, label, open, fold }) => (
          <div key={id} className={`site-outline-tab ${kind}${box.up < TAB_UP ? ' legend' : ''} nodrag nopan`} style={{ transform: `translate(${box.x + TAB_IN}px, ${box.y - box.up}px) scale(var(--tab-k, 1))`, maxWidth: `calc(${box.w - 2 * TAB_IN}px / var(--tab-k, 1))` }}>
            {name && <span className="site-outline-name">{name}</span>}
            <span className="num">{count}</span>
            {fold && <button onClick={fold.run} aria-label={fold.label} title={fold.label}><fold.icon size={12} /> {fold.action}</button>}
            <button onClick={open} aria-label={label} title={action ? undefined : label}><Icon size={12} />{action && ` ${action}`}</button>
          </div>
        ))}
      </EdgeLabelRenderer>
    </>
  );
}

