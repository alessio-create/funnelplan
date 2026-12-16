import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, UserPlus } from 'lucide-react';
import { AiIcon } from './claudeMark.tsx';
import {
  COLORS, CURRENCIES, KIND_COLOR, NICHES, capturesLead, compact, hasCalendar, makeEdge, needsLead, postsInWindow, trafficOf, validDay,
  type AppEdge, type AppNode, type Currency, type Kind, type MapDoc, type Niche, type Plan, type StepData, type StepNode,
} from './model.ts';
import { NICHE_NAMES } from './benchmarks.ts';
import { forecast, isChannel, rateOf, reachOf, simulate } from './sim.ts';
import { count, gapLine, listed, missingInputs, missingLine, money, shortBy, shortText } from './planText.ts';
import { platformOf } from './platforms.ts';
import { freeSpot } from './flow.ts';
import { StudioError, draftStrategy } from './studio.ts';
import { AutoText, ClaudeOff, DateField, EditorContext, Failed, Preview, type Draft } from './StepEditor.tsx';
import { KINDS, KindChip, PostsLine, PriorityPick, cardText } from './nodes.tsx';
import { originOf } from './fromSite.ts';
import { Out, RateDays, ReachFields } from './Reach.tsx';

type Props = {
  name: string; description: string; goal: string; topic: string;
  onName: (v: string) => void; onDescription: (v: string) => void; onGoal: (v: string) => void; onTopic: (v: string) => void;
  plan: Plan; onPlan: (p: Plan) => void;
  nodes: AppNode[]; edges: AppEdge[]; order: string[];
  onData: (id: string, patch: Partial<StepData>) => void;
  /** A new channel on the map, with its arrow from the start when there is one. */
  onAdd: (node: StepNode, edge?: AppEdge) => void;
  /** Back to the view the Plan was opened from (`from` names it), like the calendar and the site board. */
  onBack: () => void; from: string;
  /** Show a step on the Map, with its panel. */
  onOpen: (id: string) => void;
  /** The rows to show and mark: the paid channels whose budget was asked for on the Map. at: when, so asking again marks again. */
  mark?: { ids: string[]; at: number } | null;
  /** Claude: ready() says why not when it cannot run; busy while any request is out; off: why it cannot run now. */
  claude: { ready: () => boolean; busy: boolean; setBusy: (on: boolean) => void; off: string | null; chat: () => void };
  doc: () => MapDoc;
};

/** The groups of "What to do first", in order: a proposal with no turn yet comes last. */
const TURNS = [['now', 'Now'], ['next', 'Next'], ['later', 'Later'], ['', 'Not sorted yet']] as const;

// The channels offered by "Add a channel": each becomes a step on the map, named by its channel (an organic one's posts go on its calendar).
// label: the new step's title; a channel with no platform starts with its kind's name, as one added from the bar does.
const CHANNELS: { label: string; kind: Kind; platform?: string }[] = [
  { label: 'Meta', kind: 'ad', platform: 'meta' }, { label: 'LinkedIn', kind: 'ad', platform: 'linkedin' },
  { label: 'TikTok', kind: 'ad', platform: 'tiktok' }, { label: 'Google Ads', kind: 'ad', platform: 'googleads' }, { label: 'Ad', kind: 'ad' },
  { label: 'Instagram', kind: 'social', platform: 'instagram' }, { label: 'TikTok', kind: 'social', platform: 'tiktok' },
  { label: 'Facebook', kind: 'social', platform: 'facebook' }, { label: 'LinkedIn', kind: 'social', platform: 'linkedin' }, { label: 'Social', kind: 'social' },
  { label: 'Email list', kind: 'email' }, { label: 'Messages', kind: 'message' },
];
/** A choice as the menu names it: "Instagram · Organic", "Meta · Paid", "Another paid channel". */
const choice = (c: (typeof CHANNELS)[number]) => {
  const traffic = trafficOf(c.kind);
  return !traffic ? c.label : c.platform ? `${c.label} · ${traffic}` : `Another ${traffic.toLowerCase()} channel`;
};
type Piece = Extract<AppNode, { type: 'step' | 'decision' }>;

/**
 * The plan, in the order it is read: the channels that bring people in, their total and forecast first, then each with
 * its budget or posts; the rest of the journey with its rates; the strategy; and at the end the project's fields (what it
 * is and what it must reach). Every number is the person's own, a published figure (with its source next to it) or an
 * example, and says which.
 */
export default function PlanView(p: Props) {
  const x = useContext(EditorContext)!;
  const { plan, nodes, edges } = p;
  const niche = plan.niche ?? 'all';
  const days = plan.days ?? 30;
  const cur = plan.currency ?? '€';
  const set = (patch: Partial<Plan>) => p.onPlan(compact({ ...plan, ...patch }));

  // Run again only when a number the simulation reads changes, not on every word typed elsewhere.
  const key = JSON.stringify([niche, days,
    nodes.map((n) => (n.type === 'step' ? [n.id, n.data.kind, n.data.rate, n.data.days, n.data.reach, platformOf(n.data)?.id, n.data.lead, capturesLead(n), n.data.page?.kind, postsInWindow(n.data, plan).length] : n.type === 'decision' ? [n.id, n.data.rate] : 0)),
    edges.map((e) => [e.source, e.target, e.label, e.data?.dashed])]);
  const result = useMemo(() => simulate(nodes, edges, { people: 0, days, niche, start: plan.start }), [key]);
  const f = useMemo(() => forecast(result, nodes, plan), [result, plan.target]);

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pieces = p.order.map((id) => byId.get(id)).filter((n): n is Piece => n?.type === 'step' || n?.type === 'decision');
  const channels = pieces.filter((n) => isChannel(n, nodes, edges));
  // On a path to the goal: the goal can be reached from it along the arrows.
  const toGoal = new Set(result.goals);
  for (let grew = true; grew;) {
    grew = false;
    for (const e of edges) if (toGoal.has(e.target) && !toGoal.has(e.source)) { toGoal.add(e.source); grew = true; }
  }
  const rest = pieces.filter((n) => !channels.includes(n as StepNode) && toGoal.has(n.id) && !(n.type === 'step' && (n.data.kind === 'start' || n.data.kind === 'goal')));

  // A channel just added: its row comes into view with the cursor in its first number (the row sits where the map's order puts it).
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => {
    const el = fresh && document.getElementById(`plan-row-${fresh}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.querySelector('input')?.focus({ preventScroll: true });
    setFresh(null);
  }, [fresh, nodes]);
  // Rows asked for from the Map (a paid card, a Paid frame): the first comes into view with the cursor in its budget, and each is marked for a moment.
  const [marked, setMarked] = useState<string[]>([]);
  useEffect(() => {
    if (!p.mark) return;
    const el = document.getElementById(`plan-row-${p.mark.ids[0]}`);
    el?.scrollIntoView({ block: 'center' });
    el?.querySelector('input')?.focus({ preventScroll: true });
    setMarked(p.mark.ids);
    const t = setTimeout(() => setMarked([]), 1800);
    return () => clearTimeout(t);
  }, [p.mark]);
  const add = (i: number) => {
    const c = CHANNELS[i];
    if (!c) return;
    const start = nodes.find((n) => n.type === 'step' && n.data.kind === 'start');
    const id = crypto.randomUUID().slice(0, 8);
    const position = freeSpot(nodes, start ? { x: start.position.x + 330, y: start.position.y } : { x: 0, y: 0 });
    p.onAdd({ id, type: 'step', position, data: compact({ label: c.label, kind: c.kind, color: KIND_COLOR[c.kind], platform: c.platform }) },
      start && makeEdge({ source: start.id, target: id, sourceHandle: 'r', targetHandle: 'l' }));
    setFresh(id);
  };

  // The strategy draft: Claude's text waits in a preview; the person's text changes only on Keep.
  const [draft, setDraft] = useState<Draft | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const [fail, setFail] = useState<string | null>(null); // a draft that failed: its message under the button, with Try again
  const run = async () => {
    if (!p.claude.ready()) return;
    setFail(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    p.claude.setBusy(true);
    setDraft({ id: 'plan', instruction: '', variants: false, texts: [''], done: false });
    try {
      const full = await draftStrategy(p.doc(), ctrl.signal, (t) => setDraft((d) => d && { ...d, texts: [t] }));
      setDraft((d) => d && { ...d, texts: [full.trim()], done: true });
    } catch (err) {
      if (!ctrl.signal.aborted) setFail(err instanceof StudioError ? err.message : 'Something went wrong while writing.');
      // Stopped half way: what came so far stays in the preview, to keep or discard.
      setDraft((d) => (d && d.texts[0].trim() ? { ...d, done: true } : null));
    } finally {
      p.claude.setBusy(false);
    }
  };
  const preview = { ...x, busy: p.claude.busy, stop: () => abort.current?.abort(), discard: () => setDraft(null), retry: run,
    keep: () => { if (draft) set({ strategy: draft.texts[0].trim() || undefined }); setDraft(null); } };

  const num = (v: string, min: number, max: number) => (v === '' ? undefined : Math.max(min, Math.min(max, Math.round(Number(v) || 0))));
  const title = (n: Piece) => n.data.label.replace(/\s+/g, ' ') || 'Untitled';
  const total = f.total;
  // What the forecast still rests on that nobody published and nobody typed.
  const gapNames = channels.filter((n) => { const o = reachOf(n, niche, plan); return o.rateGap && !o.byClick && o.views > 0; }).map(title);
  const gaps = gapNames.length;
  const examples = rest.filter((n) => rateOf(n, niche, { nodes, edges }).from === 'example').length;
  // A forecast of 0 because inputs are missing says which, not a bare 0 (Simulate meanwhile runs example people).
  const missing = count(total.reached) === '0' ? missingLine(missingInputs(channels, niche, plan)) : '';
  // The verdict in the people shown (whole from 1 up), so target, forecast and shortfall add up.
  const short = f.target === null ? 0 : shortBy(f.target, total.reached);
  const verdict = missing ? <>Forecast 0: <span className="short">{missing}</span></>
    : f.target === null ? <>Forecast {count(total.reached)} in {days} days</>
    : <>Target {count(f.target)} · forecast {count(total.reached)} · {short ? <span className="short">short by {shortText(short)}</span> : <span className="ok">on track</span>}</>;
  const gap = gapLine(f, cur);
  // What the forecast still rests on, one sentence each: they sit behind one amber line with their count.
  const weak = [
    !result.seen.size && 'No channel has views yet. Give one a budget, posts or the people it reaches: the forecast starts there.',
    gaps > 0 && `${listed(gapNames)} ${gaps === 1 ? 'has' : 'have'} views but no click rate, so ${gaps === 1 ? 'it adds' : 'they add'} nothing to the forecast yet. No figure is published for ${gaps === 1 ? 'it' : 'them'}: type yours in ${gaps === 1 ? 'its' : 'their'} row below.`,
    examples > 0 && `${examples === 1 ? 'One step' : `${examples} steps`} after the click still ${examples === 1 ? 'uses' : 'use'} an example number (in amber below): replace ${examples === 1 ? 'it' : 'them'} with yours.`,
  ].filter((x): x is string => !!x);
  const totals = useRef<HTMLDivElement>(null);
  // Claude's proposals on a map drawn from a website, in the order of the journey (steps off it last). The start and the goal are no task.
  const at = (id: string) => { const i = p.order.indexOf(id); return i < 0 ? Infinity : i; };
  const proposals = nodes.filter((n): n is StepNode => n.type === 'step' && n.data.kind !== 'start' && n.data.kind !== 'goal' && originOf(n.data.note) === 'proposed').sort((a, b) => at(a.id) - at(b.id));

  return (
    <div className="plan">
      {/* The verdict first: one line that stays under the top bar and leads to the totals it sums up. */}
      <div className="plan-verdict">
        <div className="plan-verdict-row">
        <button type="button" className="ghost plan-back" onClick={p.onBack}><ArrowLeft size={15} /> Back to {p.from}</button>
        {channels.length > 0
          ? <button type="button" onClick={() => totals.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })} title="Go to the totals">
            <span className="plan-verdict-text">{verdict}{f.target === null && !missing && <span className="plan-verdict-hint"> · no target set</span>}</span>
            <span className="plan-verdict-go">Totals <ArrowDown size={13} /></span>
          </button>
          : <p>No forecast yet: add a channel that brings people in.</p>}
        </div>
      </div>
      <div className="plan-inner">
        <section aria-label="Channels">
          <h2 className="plan-h">Channels · over {days} days</h2>
          {!channels.length && <p className="plan-note">No channel yet. Add the ads, the posts or the list that bring people in: each one becomes a step on the map.</p>}
          {channels.length > 0 && (
            <div className="plan-total" ref={totals}>
              <h3 className="plan-h">Total</h3>
              <dl className="rf-out">
                <Out label="Views" value={count(total.views)} />
                <Out label="Clicks" value={count(total.clicks)} />
                <Out label="Leads" value={count(total.leads)} how="The people who leave their contact: only they can get an email, a message or a call" />
                <Out label="Reach the goal" value={count(total.reached)} />
                <Out label="Cost" value={money(total.cost, cur)} />
                <Out label="Cost per result" value={total.perResult === null ? '–' : money(total.perResult, cur)} />
              </dl>
              <p className="plan-target" role="status">{verdict}</p>
              {gap && <p className="plan-note">{gap}</p>}
              {f.target === null && <p className="plan-note">Set how many people should reach the goal, in The project at the end of this page, to see the forecast against it.</p>}
              {weak.length > 0 && (
                <details className="plan-weak">
                  <summary>{weak.length === 1 ? '1 thing weakens' : `${weak.length} things weaken`} this forecast</summary>
                  <ul>{weak.map((w) => <li key={w}>{w}</li>)}</ul>
                </details>
              )}
              <p className="plan-note">A forecast from published averages and your own numbers, not a promise.{examples > 0 ? '' : ' Every number in it is yours or names its source.'}</p>
            </div>
          )}
          <ol className="plan-rows">
            {channels.map((n) => {
              const row = f.rows.find((r) => r.id === n.id);
              const says = cardText(n.data);
              return (
                <li key={n.id} id={`plan-row-${n.id}`} className={`plan-row${marked.includes(n.id) ? ' marked' : ''}`} style={{ '--a': COLORS[n.data.color] } as React.CSSProperties}>
                  <div className="plan-row-head">
                    <KindChip kind={n.data.kind} emoji={n.data.emoji} />
                    <button className="plan-open" onClick={() => p.onOpen(n.id)} title="Open this step on the Map">{says.title.replace(/\s+/g, ' ') || 'Untitled'}</button>
                    {hasCalendar(n.data.kind) && <PostsLine id={n.id} posts={n.data.posts} win={plan} />}
                    <span className="kind">{says.kind}</span>
                  </div>
                  <ReachFields node={n} nodes={nodes} edges={edges} plan={plan} onData={(patch) => p.onData(n.id, patch)}>
                    <Out label="Leads" value={row && row.clicks > 0 && !needsLead(n) ? count(row.leads) : '–'}
                      how={needsLead(n) ? 'A list you own: its people are leads already, so it makes no new ones' : `Of its clicks, the people who leave their contact within ${days} days: at a form, a booking, a payment or a thank-you page`} />
                    <Out label="Reach the goal" value={row && row.clicks > 0 ? count(row.reached) : '–'} how={`Of its clicks, the people who get to the goal within ${days} days`} />
                    <Out label="Cost per result" value={row && row.perResult !== null ? money(row.perResult, cur) : '–'} how="Budget / people who reach the goal" />
                  </ReachFields>
                  {!toGoal.has(n.id) && <p className="plan-note">No path from here to the goal yet: draw its arrows on the Map.</p>}
                </li>
              );
            })}
          </ol>
          <label className="plan-add">
            <select value="" aria-label="Add a channel" onChange={(e) => add(Number(e.target.value))}>
              <option value="">+ Add a channel…</option>
              {CHANNELS.map((c, i) => <option key={choice(c)} value={i}>{choice(c)}</option>)}
            </select>
          </label>
        </section>

        {proposals.length > 0 && (
          <section aria-label="What to do first">
            <h2 className="plan-h">What to do first</h2>
            <p className="plan-note">Claude's proposals, by when to do them. Once one exists, click It exists on its card: it leaves this list.</p>
            {TURNS.map(([turn, name]) => {
              const rows = proposals.filter((n) => (n.data.priority ?? '') === turn);
              return rows.length > 0 && (
                <div key={turn || 'none'} className="plan-turn">
                  <h3 className="plan-h">{name} · {rows.length}</h3>
                  <ol className="plan-steps">
                    {rows.map((n) => (
                      <li key={n.id} className="plan-step" style={{ '--a': COLORS[n.data.color] } as React.CSSProperties}>
                        <div className="plan-step-name">
                          <KindChip kind={n.data.kind} emoji={n.data.emoji} />
                          <button className="plan-open" onClick={() => p.onOpen(n.id)} title="Open this step on the Map">{title(n)}</button>
                          <span className="kind">{KINDS[n.data.kind].name}</span>
                        </div>
                        <div className="plan-why">
                          <span>{(n.data.note ?? '').replace(/^Proposed:\s*/, '')}</span>
                          <PriorityPick value={n.data.priority} onPick={(priority) => p.onData(n.id, { priority })} />
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              );
            })}
          </section>
        )}

        {rest.length > 0 && (
          <section aria-label="The rest of the journey">
            <h2 className="plan-h">The rest of the journey</h2>
            <p className="plan-note">Every other step between a channel and the goal: the share of people that moves on, and the days they spend there.</p>
            <ol className="plan-steps">
              {rest.map((n) => (
                <li key={n.id} className="plan-step" style={{ '--a': n.type === 'step' ? COLORS[n.data.color] : COLORS.yellow } as React.CSSProperties}>
                  <div className="plan-step-name">
                    {n.type === 'step' ? <KindChip kind={n.data.kind} emoji={n.data.emoji} /> : <span className="chip"><span className="diamond-chip" /></span>}
                    <button className="plan-open" onClick={() => p.onOpen(n.id)} title="Open this step on the Map">{title(n)}</button>
                    <span className="kind">{n.type === 'step' ? KINDS[n.data.kind].name : 'Decision'}</span>
                    {capturesLead(n) && <span className="leads-in" title="People leave their contact here and become leads"><UserPlus size={11} /> leads in</span>}
                  </div>
                  <RateDays node={n} nodes={nodes} edges={edges} niche={niche} onData={(patch) => p.onData(n.id, patch)} />
                </li>
              ))}
            </ol>
          </section>
        )}

        <section className="plan-strategy" aria-label="Strategy">
          <h2 className="plan-h">Strategy</h2>
          <div className="feed-body">
            <AutoText value={plan.strategy ?? ''} label="Strategy" onChange={(v) => set({ strategy: v || undefined })}
              placeholder="What each channel is for, why the budget is split this way, the content rhythm, what to measure each week." />
          </div>
          {draft && <EditorContext.Provider value={preview}><Preview draft={draft} /></EditorContext.Provider>}
          {p.claude.off && <ClaudeOff why={p.claude.off} onOpen={p.claude.chat} />}
          {fail && <Failed message={fail} busy={p.claude.busy} onRetry={run} onDismiss={() => setFail(null)} />}
          <button className="claude-btn" disabled={p.claude.busy || !!p.claude.off} title={p.claude.off ?? undefined} onClick={run}><AiIcon size={14} /> Draft the strategy with Claude</button>
        </section>

        <section aria-label="The project">
          <h2 className="plan-h">The project</h2>
          <input className="plan-name" value={p.name} onChange={(e) => p.onName(e.target.value)} aria-label="Project name" placeholder="Untitled map" />
          <div className="plan-fields">
            <label><span>What it is</span>
              <textarea rows={1} value={p.description} placeholder="What this project is, in a sentence or two." onChange={(e) => p.onDescription(e.target.value)} />
            </label>
            <label className="c8"><span>Goal</span><input value={p.goal} placeholder="The outcome this journey is for" onChange={(e) => p.onGoal(e.target.value)} /></label>
            <label className="c4"><span>How many in {days} days</span>
              <input type="number" min={0} value={plan.target ?? ''} placeholder="People who reach the goal" onChange={(e) => set({ target: num(e.target.value, 0, 1e9) })} />
            </label>
            <label><span>Topic</span><input value={p.topic} placeholder="What it is about" onChange={(e) => p.onTopic(e.target.value)} /></label>
            <label><span>Audience</span><input value={plan.audience ?? ''} placeholder="Who it is for" onChange={(e) => set({ audience: e.target.value || undefined })} /></label>
            <label className="c4"><span>Niche</span>
              <select value={niche} onChange={(e) => set({ niche: e.target.value as Niche })}>
                {NICHES.map((n) => <option key={n} value={n}>{NICHE_NAMES[n]}</option>)}
              </select>
            </label>
            <label className="c3"><span>Window starts</span>
              <DateField value={plan.start ?? ''} empty="Today" title="Empty: the window opens today" onChange={(v) => set({ start: validDay(v) })} />
            </label>
            <label className="c3"><span>Window (days)</span>
              <input type="number" min={1} max={365} value={plan.days ?? ''} placeholder="30" onChange={(e) => set({ days: num(e.target.value, 1, 365) })} />
            </label>
            <label className="c2"><span>Currency</span>
              <select value={cur} onChange={(e) => set({ currency: e.target.value as Currency })}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <p className="plan-note">The niche picks the published figures used where a number is empty. The currency is how money is shown: nothing is converted. The window is what the forecast covers: with no first day it opens today, and the posts on a channel's calendar inside it are the ones counted.</p>
        </section>
      </div>
    </div>
  );
}
