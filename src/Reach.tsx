import { useContext, useId, useRef, type ReactNode, type ToggleEvent } from 'react';
import { CardActions } from './nodes.tsx';
import { Activity, ExternalLink } from 'lucide-react';
import { AUTO_KINDS, capturesLead, compact, isThankYou, type AppEdge, type AppNode, type DecisionNode, type Kind, type Niche, type Plan, type Reach, type StepData, type StepNode } from './model.ts';
import { NICHE_NAMES, bench, type Bench } from './benchmarks.ts';
import { EXAMPLE_DAYS, REACH_KINDS, rateOf, reachMode, reachOf, sourceOf, type Field, type Rate } from './sim.ts';
import { count, pct } from './planText.ts';
import { platformOf } from './platforms.ts';
import './plan.css';

/** A published figure as its source states it: a rate in percent, money in USD (unless the source does not say), views as a count. */
const figure = (b: Bench) => (b.unit === '%' ? pct(b.value) : b.unit === 'views' ? count(b.value) : /currency not stated/.test(b.flag ?? '') ? b.value.toFixed(2) : `${b.value.toFixed(2)} USD`);

/**
 * The tag under a number that comes from a published figure. It opens the figure itself: what it measures, the niche,
 * region and period it is for, the researcher's note, the source page, and any other published figure with "Use this"
 * (which types it in as the person's own number).
 */
export function SourceTag({ b, asked, onUse }: { b: Bench; asked: Niche; onUse?: (value: number) => void }) {
  const id = useId();
  const tag = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  /*
   * Placed by hand, whole and inside the window, never over its own tag: under the tag, else above it, else beside it
   * (right, then left). On a screen with room for none of those it takes the taller of under and above and scrolls
   * inside. Measured once open (hidden until then, so it never jumps); a scroll of the page puts it away.
   */
  const width = () => Math.min(360, innerWidth - 16);
  const hide = (e: ToggleEvent<HTMLDivElement>) => { if (e.newState === 'open') Object.assign(e.currentTarget.style, { visibility: 'hidden', width: `${width()}px`, maxHeight: `${innerHeight - 16}px`, left: '8px', top: '8px' }); };
  const place = (e: ToggleEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (e.newState !== 'open' || !tag.current) return;
    const r = tag.current.getBoundingClientRect();
    const w = width(), h = el.offsetHeight, gap = 6, edge = 8;
    const under = innerHeight - r.bottom - gap - edge, over = r.top - gap - edge;
    const x = Math.max(edge, Math.min(r.left, innerWidth - w - edge));
    const y = Math.max(edge, Math.min(r.top - 24, innerHeight - h - edge));
    const spot = h <= under ? { left: x, top: r.bottom + gap }
      : h <= over ? { left: x, top: r.top - gap - h }
      : r.right + gap + w <= innerWidth - edge ? { left: r.right + gap, top: y }
      : r.left - gap - w >= edge ? { left: r.left - gap - w, top: y }
      : under >= over ? { left: x, top: r.bottom + gap, max: under } : { left: x, top: edge, max: over };
    Object.assign(el.style, { left: `${spot.left}px`, top: `${spot.top}px`, maxHeight: `${spot.max ?? innerHeight - 2 * edge}px`, visibility: 'visible' });
    const away = (ev: Event) => { if (ev.target === el) return; el.hidePopover(); removeEventListener('scroll', away, true); };
    addEventListener('scroll', away, true);
  };
  const fallback = asked !== 'all' && b.niche === 'all';
  const niche = b.niche === 'all'
    ? `${b.category ? `${b.category} data: the only figure published` : 'All industries'}${fallback && !b.category ? `. The source has none for ${NICHE_NAMES[asked].toLowerCase()}.` : ''}`
    : `${NICHE_NAMES[b.niche]}${b.category ? `, published as "${b.category}"` : ''}`;
  return (
    // Escape closes the figure; it must not also clear the selection behind it.
    <span className="src" onKeyDown={(e) => { if (e.key === 'Escape' && pop.current?.matches(':popover-open')) e.stopPropagation(); }}>
      <button ref={tag} type="button" className={`src-tag${b.flag ? ' flagged' : ''}`} popoverTarget={id} title="Where this number comes from">{b.source.short}</button>
      {fallback && <span className="src-all">{b.category ? `${b.category.toLowerCase()} data` : 'all industries'}</span>}
      <div ref={pop} id={id} popover="auto" className="src-pop" onBeforeToggle={hide} onToggle={place} role="dialog" aria-label={`Source: ${b.source.name}`}>
        <div className="src-fig">{figure(b)}</div>
        <p>{b.what}.</p>
        <dl>
          <div><dt>Niche</dt><dd>{niche}</dd></div>
          <div><dt>Region</dt><dd>{b.region}</dd></div>
          <div><dt>Period</dt><dd>{b.period}</dd></div>
          <div><dt>Published</dt><dd>{b.source.published}</dd></div>
        </dl>
        {b.flag && <p className="src-flag">Caution: {b.flag}.</p>}
        <p className="src-note">{b.note}</p>
        {b.unit === 'USD' && <p className="src-note">Figure in USD, used as is.</p>}
        <a href={b.source.url} target="_blank" rel="noreferrer">{b.source.name} <ExternalLink size={12} /></a>
        {onUse && b.alternatives.length > 0 && (
          <div className="src-alts">
            <div className="src-alts-h">Other published figures</div>
            {b.alternatives.map((a) => (
              <div key={`${a.alt}${a.value}`} className="src-alt">
                <span><b>{figure(a)}</b> {a.alt}{a.flag ? ` (${a.flag})` : ''}</span>
                <button type="button" className="ghost small" onClick={() => { onUse(a.value); pop.current?.hidePopover(); }}>Use this</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </span>
  );
}

/** Where a number comes from: yours, a published source (its tag opens the figure), an example in amber, or nothing published. */
export function Mark({ of, asked, onUse, gap = 'no published figure: type yours' }: { of: Field | Rate | undefined; asked: Niche; onUse?: (value: number) => void; gap?: string }) {
  if (!of) return <span className="mark gap">{gap}</span>;
  if (of.from === 'yours') return <span className="mark">yours</span>;
  if (of.from === 'benchmark' && of.bench) return <SourceTag b={of.bench} asked={asked} onUse={onUse} />;
  if (of.from === 'page') return <span className="mark" title="The page before carries the published landing-page figure: the share who send this. Counted once, there.">counted on the page</span>;
  return <span className="mark example">example</span>;
}

/** A number to type; empty shows the number in use as its placeholder. children: where that number comes from. */
function In({ label, value, placeholder, onChange, step = 1, max, whole, children }: {
  label: string; value: number | undefined; placeholder?: string; onChange: (v: number | undefined) => void; step?: number; max: number; whole?: boolean; children?: ReactNode;
}) {
  return (
    <div className="rf-cell">
      <label>
        <span className="rf-label">{label}</span>
        <input type="number" inputMode="decimal" min={0} max={max} step={step} value={value ?? ''} placeholder={placeholder}
          onChange={(e) => { const v = Math.max(0, Math.min(max, Number(e.target.value) || 0)); onChange(e.target.value === '' ? undefined : whole ? Math.round(v) : v); }} />
      </label>
      <div className="rf-sub">{children}</div>
    </div>
  );
}
/** A number the app works out. how: the sum behind it, shown on hover. */
export function Out({ label, value, how, children }: { label: string; value: string; how?: string; children?: ReactNode }) {
  return <div title={how}><dt>{label}</dt><dd>{value}{children}</dd></div>;
}
const shown = (v: number) => String(+v.toFixed(2));

/**
 * What a step brings in by itself, as fields: an ad by its budget and its cost per 1,000 views (or per click), posts by
 * their number, followers and views per post, a list by the people it reaches; then the views, the click rate and the
 * clicks. One component for a row of the Plan and for the step panel's Simulation tab.
 * The numbers to type sit in a grid; the numbers worked out sit in a strip under them. children: more results for the strip.
 */
export function ReachFields({ node, nodes, edges, plan, onData, children }: {
  node: StepNode; nodes: AppNode[]; edges: AppEdge[]; plan: Plan; onData: (patch: Partial<StepData>) => void; children?: ReactNode;
}) {
  const niche = plan.niche ?? 'all';
  const cur = plan.currency ?? '€';
  const { openCalendar } = useContext(CardActions);
  const d = node.data;
  const r = d.reach ?? {};
  const out = reachOf(node, niche, plan);
  const src = sourceOf(node, nodes, edges, niche, plan);
  const mode = reachMode(d.kind);
  const platform = platformOf(d)?.id;
  const set = (patch: Reach) => { const next = compact({ ...r, ...patch }); onData({ reach: Object.keys(next).length ? next : undefined }); };
  const open = d.kind === 'email' ? bench('open', { niche }) : undefined;
  const cost = out.byClick ? 'CPC' : 'CPM';
  // Views per post are published by follower bracket, for some platforms only: say which piece is missing.
  const noViews = !bench('views', { platform, followers: 10_000 }) ? undefined
    : r.followers === undefined ? 'type your followers for the published figure'
    : 'nothing published under 1,000 or over 1,000,000 followers: type yours';
  return (
    <>
    <div className="rf">
      {mode === 'ad' && <>
        <In label={`Budget (${cur})`} value={r.budget} max={1e9} onChange={(v) => set({ budget: v })} />
        <In label={`${cost} (${cur})`} value={out.byClick ? r.cpc : r.cpm} placeholder={out.cost?.from === 'benchmark' ? shown(out.cost.value) : undefined} step={0.01} max={1e5}
          onChange={(v) => set(out.byClick ? { cpc: v } : { cpm: v })}>
          <Mark of={out.cost} asked={niche} onUse={(v) => set(out.byClick ? { cpc: v } : { cpm: v })} />
        </In>
      </>}
      {mode === 'posts' && <>
        <In label="Posts" value={r.posts} placeholder={out.calendar ? String(out.calendar) : undefined} max={1e5} whole onChange={(v) => set({ posts: v })}>
          {/* The calendar is where the posts are: its count inside the window is the number in use until one is typed. */}
          {r.posts !== undefined && <span className="mark">yours</span>}
          <button type="button" className="mark link" title="Open this channel's calendar" onClick={() => openCalendar?.(node.id)}>
            {r.posts !== undefined ? (out.calendar ? `the calendar has ${out.calendar}` : 'open the calendar') : out.calendar ? 'from the calendar' : 'add posts'}
          </button>
        </In>
        <In label="Followers" value={r.followers} step={100} max={1e10} whole onChange={(v) => set({ followers: v })} />
        <In label="Views per post" value={r.views} placeholder={out.perPost?.from === 'benchmark' ? shown(out.perPost.value) : undefined} step={10} max={1e10} onChange={(v) => set({ views: v })}>
          <Mark of={out.perPost} asked={niche} gap={noViews} />
        </In>
      </>}
      {mode === 'list' && <In label="People reached" value={r.views} step={10} max={1e10} whole onChange={(v) => set({ views: v })} />}
      <In label="Click rate (%)" value={d.rate === undefined ? undefined : +(d.rate * 100).toFixed(2)} placeholder={out.rateGap ? undefined : shown(out.rate.value * 100)} step={0.1} max={100}
        onChange={(v) => onData({ rate: v === undefined ? undefined : v / 100 })}>
        <Mark of={out.rateGap ? undefined : out.rate} asked={niche} onUse={(v) => onData({ rate: v })} gap="no published click rate: type yours" />
      </In>
    </div>
    <dl className="rf-out">
      {mode !== 'list' && <Out label="Views" value={count(src.views)} how={mode === 'posts' ? (r.posts === undefined && out.calendar ? 'Posts on the calendar inside the window x views per post' : 'Posts x views per post') : out.byClick ? 'Clicks / click rate' : `Budget / ${cost} x 1,000`} />}
      <Out label="Clicks" value={out.rateGap && !out.byClick ? '–' : count(src.clicks)} how={out.byClick ? `Budget / ${cost}` : src.emails > 1 ? 'The people who click any email of the sequence' : 'Views x click rate'}>
        {src.emails > 1 && <span className="mark">across {src.emails} emails</span>}
      </Out>
      {children}
    </dl>
    {open && (
      <p className="rf-info">Open rate <b>{pct(open.value)}</b> <SourceTag b={open} asked={niche} /> {open.flag}. Shown for information: the simulation counts clicks.</p>
    )}
    </>
  );
}

/** The share that moves on from a piece and the days spent there, each saying where its number comes from. */
export function RateDays({ node, nodes, edges, niche, onData, rate = true }: {
  node: StepNode | DecisionNode; nodes: AppNode[]; edges: AppEdge[]; niche: Niche; onData: (patch: { rate?: number; days?: number }) => void; rate?: boolean;
}) {
  const x = rateOf(node, niche, { nodes, edges });
  return (
    <div className="rf">
      {rate && (
        <In label={node.type === 'decision' ? 'Answers Yes (%)' : 'Moves on (%)'} value={node.data.rate === undefined ? undefined : +(node.data.rate * 100).toFixed(2)}
          placeholder={shown(x.value * 100)} step={0.5} max={100} onChange={(v) => onData({ rate: v === undefined ? undefined : v / 100 })}>
          <Mark of={x} asked={niche} onUse={(v) => onData({ rate: v })} />
        </In>
      )}
      {node.type === 'step' && (
        <In label="Days here" value={node.data.days} placeholder={String(EXAMPLE_DAYS[node.data.kind])} step={0.5} max={365} onChange={(v) => onData({ days: v })}>
          <span className={`mark${node.data.days === undefined ? ' example' : ''}`}>{node.data.days === undefined ? 'example' : 'yours'}</span>
        </In>
      )}
    </div>
  );
}

// The steps where people can leave their contact: these get the switch (a list too: the people on it are contacts once
// it is on). An email, a message or a call needs a lead instead.
const LEAD_SWITCH: Kind[] = ['page', 'form', 'booking', 'payment', 'community', 'data'];
const KIND_WORD: Partial<Record<Kind, string>> = { data: 'list' };
/**
 * "People leave their contact here": on or off, with the default for this step under it. Choosing the default again
 * clears the step's own choice, so the step follows its default from then on (a page that gets a form section, say).
 */
function LeadSwitch({ node, onData }: { node: StepNode; onData: (patch: Partial<StepData>) => void }) {
  const d = node.data;
  const usual = capturesLead({ type: 'step', data: { ...d, lead: undefined } });
  const what = d.kind === 'page' ? (isThankYou(node) ? 'a thank-you page' : usual ? 'a page with a form section' : 'a page') : `a ${KIND_WORD[d.kind] ?? d.kind}`;
  return (
    <div className="lead-switch">
      <label>
        <span><b>People leave their contact here</b><small>They become leads: only a lead can get an email, a message or a call.</small></span>
        <input type="checkbox" className="switch" checked={capturesLead(node)} onChange={(e) => onData({ lead: e.target.checked === usual ? undefined : e.target.checked })} />
      </label>
      <span className="mark">{d.lead === undefined ? `${usual ? 'on' : 'off'}: the default for ${what}` : `yours · the default for ${what} is ${usual ? 'on' : 'off'}`}</span>
    </div>
  );
}

/** "It happens by itself": sent, shown or done by your system after the step before, so everyone who gets it goes on. */
function AutoSwitch({ node, onData }: { node: StepNode; onData: (patch: Partial<StepData>) => void }) {
  const d = node.data;
  const sent = d.kind === 'email' || d.kind === 'message';
  return (
    <div className="lead-switch">
      <label>
        <span><b>{sent ? 'Sent automatically' : 'Happens by itself'}</b><small>{sent ? 'It goes out by itself after the step before (a confirmation, results, a reminder): nobody has to click it to go on.' : 'Your system shows or does it after the step before: nobody has to act on it to go on.'}</small></span>
        <input type="checkbox" className="switch" checked={!!d.auto} onChange={(e) => onData({ auto: e.target.checked || undefined })} />
      </label>
      <span className="mark">{d.auto ? (d.rate === undefined ? 'on: everyone who gets it goes on' : 'on, but the share you typed is used') : 'off: people go on at the share above'}</span>
    </div>
  );
}

/** The Simulation tab of the side panel: what the piece brings in (when it can), what moves on, how long it takes. */
export function SimTab({ node, nodes, edges, plan, onData, simOn, onSim }: {
  node: StepNode | DecisionNode; nodes: AppNode[]; edges: AppEdge[]; plan: Plan; onData: (patch: Partial<StepData>) => void; simOn: boolean; onSim: () => void;
}) {
  const niche = plan.niche ?? 'all';
  if (node.type === 'decision') return <section className="d-sim"><RateDays node={node} nodes={nodes} edges={edges} niche={niche} onData={onData} /></section>;
  const channel = REACH_KINDS.includes(node.data.kind);
  return (
    <section className="d-sim">
      <p className="d-empty">
        {channel ? `What this step brings in over the plan's ${plan.days ?? 30} days, and how long people stay here.` : 'How many people move on from here, and how long they stay.'}
        {' '}An empty field uses the number shown in it; the line under it says where that number comes from.
      </p>
      {channel && <ReachFields node={node} nodes={nodes} edges={edges} plan={plan} onData={onData} />}
      <RateDays node={node} nodes={nodes} edges={edges} niche={niche} onData={onData} rate={!channel} />
      {AUTO_KINDS.includes(node.data.kind) && <AutoSwitch node={node} onData={onData} />}
      {LEAD_SWITCH.includes(node.data.kind) && <LeadSwitch node={node} onData={onData} />}
      {!simOn && <button className="ghost" onClick={onSim}><Activity size={14} /> Run the simulation</button>}
    </section>
  );
}
