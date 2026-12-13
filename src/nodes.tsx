import { createContext, memo, useContext, type CSSProperties } from 'react';
import { Handle, NodeResizer, Position, useReactFlow, type NodeProps } from '@xyflow/react';
import {
  AppWindow, AtSign, CalendarClock, Check, ClipboardList, Cog, DatabaseZap, ListTodo, Mail, Megaphone,
  CircleDashed, MessageCircle, MessageSquareText, Newspaper, PenLine, Plus, PhoneCall, Rocket, Trophy, UsersRound, Wallet, type LucideIcon,
} from 'lucide-react';
import { useSim } from './simStore.ts';
import { platformOf } from './platforms.ts';
import { COLORS, hasSections, rootSections, takesContent, type DecisionNode, type Kind, type LaneNode, type NoteNode, type StepNode } from './model.ts';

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

/** Actions a card can start (set by the app). */
export const CardActions = createContext<{ addNextEmail?: (id: string) => void }>({});

/** Step number of each piece in reading order, shared by the map and the feed. */
export const OrderContext = createContext<Map<string, number>>(new Map());
export const pad = (n: number) => String(n).padStart(2, '0');
const accent = (c: string) => ({ '--a': c }) as CSSProperties;
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** Live count of people who reached this piece, shown while the simulation runs. */
function SimBadge({ id, goal }: { id: string; goal?: boolean }) {
  const { counts } = useSim();
  if (!counts) return null;
  const n = counts.get(id) ?? 0;
  return <span className={`sim-badge${goal ? ' goal' : ''}${n ? '' : ' zero'}`}>{n.toLocaleString()}</span>;
}

// Four handles per node; the canvas runs in loose mode so any handle can start or end an arrow.
function Handles() {
  return (
    <>
      <Handle id="t" type="source" position={Position.Top} />
      <Handle id="r" type="source" position={Position.Right} />
      <Handle id="b" type="source" position={Position.Bottom} />
      <Handle id="l" type="source" position={Position.Left} />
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
  const channel = data.emoji ? undefined : platformOf(data);
  if (data.kind === 'start') {
    return (
      <div className={`card mini${selected ? ' selected' : ''}`} style={accent(COLORS[data.color])}>
        <Handles />
        <SimBadge id={id} />
        <div className="card-head"><KindChip kind={data.kind} emoji={data.emoji} size={15} /><div className="card-title"><span>{data.label || 'Start'}</span></div></div>
      </div>
    );
  }
  const last = data.comments?.[data.comments.length - 1];
  return (
    <div className={`card${selected ? ' selected' : ''}${data.done ? ' done' : ''}`} style={accent(COLORS[data.color])}>
      <Handles />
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
            <span>{data.label || 'Untitled'}</span>
          </div>
          <div className="card-kind">{KINDS[data.kind].name}{channel ? ` · ${channel.name}` : ''}</div>
        </div>
        {n !== undefined && <span className="num tag">{pad(n)}</span>}
      </div>
      {data.note && <div className="card-desc">{data.note}</div>}
      {hasSections(data.kind) && rootSections(data).length ? <div className="card-sections">{rootSections(data).map((s) => s.title).join(' · ')}</div> : null}
      {last && (
        <div className="card-comment">
          <span className="avatar">{last.by === 'claude' ? 'C' : 'Y'}</span>
          <span className="card-comment-text">{last.text}</span>
          {data.comments!.length > 1 && <span className="card-comment-more">+{data.comments!.length - 1}</span>}
        </div>
      )}
      {data.kind === 'email' && actions.addNextEmail && (
        <button className="nodrag add-next" title="Add the next email of this sequence" aria-label="Add the next email"
          onClick={(e) => { e.stopPropagation(); actions.addNextEmail!(id); }}><Plus size={14} /></button>
      )}
      <div className="card-meta">
        {data.body
          ? <span className="status written"><PenLine size={11} /> {words(data.body)} words</span>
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
  return (
    <div className={`decision${selected ? ' selected' : ''}`}>
      <Handles />
      <SimBadge id={id} />
      <div className="diamond" />
      <div className="decision-label">
        {n !== undefined && <span className="num">{pad(n)}</span>}
        <span className="decision-text">{data.label || '?'}</span>
      </div>
    </div>
  );
});

export const Lane = memo(function Lane({ data, selected }: NodeProps<LaneNode>) {
  return (
    <>
      <NodeResizer isVisible={selected} minWidth={160} minHeight={80} color={COLORS[data.color]} />
      <div className={`lane${selected ? ' selected' : ''}`} style={accent(COLORS[data.color])}>
        <div className="lane-label">{data.label}</div>
      </div>
    </>
  );
});

export const Note = memo(function Note({ data, selected }: NodeProps<NoteNode>) {
  return (
    <>
      <NodeResizer isVisible={selected} minWidth={120} minHeight={50} color={COLORS.yellow} />
      <div className={`sticky${selected ? ' selected' : ''}`}>{data.text || ' '}</div>
    </>
  );
});

export const nodeTypes = { step: Step, decision: Decision, lane: Lane, note: Note };
