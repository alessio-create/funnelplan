import { capturesLead, channelName, planWindow, postsInWindow, postsOf, type Currency, type MapDoc, type Niche, type Plan, type Post, type StepData, type StepNode } from './model.ts';
import { NICHE_NAMES, bench } from './benchmarks.ts';
import { platformOf } from './platforms.ts';
import { EXAMPLE_DAYS, forecast, isChannel, rateOf, reachMode, reachOf, simulate, sourceOf, type Field, type Forecast, type Rate } from './sim.ts';

/** People and views: whole from 1 up (nobody is half a person), one figure under 1 (0.4 is a forecast, not a head count). */
export const count = (n: number) => (n >= 1 ? Math.round(n) : +n.toPrecision(1)).toLocaleString('en-US');
/** How far a forecast is under its target, in the people as count() shows them: the three numbers on screen add up. 0 = on track. */
export const shortBy = (target: number, reached: number) => Math.max(0, +(target - +count(reached).replace(/,/g, '')).toFixed(1));
/** A shortfall as shortBy gives it: whole when the forecast is, else with the one decimal that makes the line add up. */
export const shortText = (short: number) => short.toLocaleString('en-US');
/**
 * What would close the gap to the target, worked out only from numbers already in the plan, with every rate as it is:
 * the budget at the paid channels' own cost per result, and the clicks at the share of clicks that reaches the goal today.
 * With nothing reaching the goal yet there is nothing to scale: it says what to type. Null with no target, or on track.
 */
export function gapLine(f: Forecast, cur: Currency = '€'): string | null {
  if (f.target === null) return null;
  const { views, clicks, reached } = f.total;
  const short = shortBy(f.target, reached);
  if (!short) return null;
  if (!views && !clicks) return 'Nothing to scale yet: give a channel a budget, posts or the people it reaches.';
  if (!clicks) return 'Nothing to scale yet: type a click rate for a channel that has views.';
  if (!reached) return 'Nobody reaches the goal yet: check on the Map that the channels with clicks have a path to the goal.';
  const paid = f.rows.filter((r) => r.cost > 0 && r.reached > 0);
  const cost = paid.reduce((a, r) => a + r.cost, 0) / paid.reduce((a, r) => a + r.reached, 0);
  const per = clicks / reached; // the clicks it takes for one person to reach the goal
  const byClicks = `${count(f.target * per)} clicks instead of ${count(clicks)} (1 click in ${count(per)} reaches the goal)`;
  return `To close the gap at today's rates: ${paid.length ? `about ${money(short * cost, cur)} more budget (at ${money(cost, cur)} per result), or ` : 'about '}${byClicks}.`;
}
/** Names in a sentence: "A", "A and B", "A, B and C". */
export const listed = (xs: string[]) => (xs.length < 2 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/**
 * Why a forecast is 0: the inputs the channels still lack, each with the channels that lack it, in the order they are
 * typed (what brings views, then what turns views into clicks). Empty when every channel has what it needs.
 * A channel whose posts all fall outside the window says so: they are on its calendar, but not counted.
 */
export function missingInputs(channels: StepNode[], niche: Niche = 'all', win?: Pick<Plan, 'start' | 'days'>): { input: string; names: string[] }[] {
  const by = new Map<string, string[]>(['no budget', 'no cost per click', 'no cost per 1,000 views', 'no posts', 'every post outside the window', 'no views per post', 'no number of people reached', 'no click rate'].map((k) => [k, []]));
  const add = (input: string, name: string) => (by.get(input) ?? by.set(input, []).get(input)!).push(name);
  for (const n of channels) {
    const r = n.data.reach ?? {};
    const o = reachOf(n, niche, win);
    const name = n.data.label.replace(/\s+/g, ' ').trim() || 'Untitled';
    const mode = reachMode(n.data.kind);
    if (mode === 'ad') {
      if (!r.budget) add('no budget', name);
      if (!o.cost) add(o.byClick ? 'no cost per click' : 'no cost per 1,000 views', name);
    } else if (mode === 'posts') {
      const posts = r.posts ?? o.calendar;
      if (!posts && r.views === undefined) add(postsOf(n.data).length ? 'every post outside the window' : 'no posts', name);
      else if (posts && !o.perPost) add('no views per post', name);
    } else if (r.views === undefined) add('no number of people reached', name);
    if (o.rateGap) add('no click rate', name);
  }
  return [...by].filter(([, names]) => names.length).map(([input, names]) => ({ input, names }));
}
/** missingInputs in one line, for the Plan's verdict: "no budget on Meta and Google Ads; no click rate on LinkedIn". */
export const missingLine = (m: ReturnType<typeof missingInputs>) => m.map((x) => `${x.input} on ${listed(x.names)}`).join('; ');
/** Money as shown: the plan's currency sign, whole from 100 up. Nothing is converted. */
export const money = (n: number, c: Currency = '€') => `${c}${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2)}`;
export const pct = (v: number) => `${+(v * 100).toFixed(2)}%`;
/** A paid channel's budget in a few words, for its card: "€1,500 over 30 days". Only a number the person typed: empty when there is none. */
export const budgetLine = (d: Pick<StepData, 'reach'>, plan: Pick<Plan, 'currency' | 'days'> = {}) =>
  (d.reach?.budget === undefined ? '' : `${money(d.reach.budget, plan.currency)} over ${plan.days ?? 30} days`);

/** Where a number comes from, in words. */
export function origin(x: Field | Rate | undefined, asked: Niche = 'all'): string {
  if (!x) return 'no published figure';
  if (x.from === 'yours') return 'yours';
  if (x.from === 'automatic') return 'automatic: everyone goes on';
  if (x.from === 'page') return 'counted on the page before: its published figure is the share who send it';
  if (x.from !== 'benchmark' || !x.bench) return 'example assumption';
  const b = x.bench;
  return `published: ${b.source.short}${asked !== 'all' && b.niche === 'all' && !b.category ? ', all industries' : ''}${b.flag ? `, ${b.flag}` : ''}`;
}

/** A post in one line: its day, format, title, status when it is past an idea, and its id (to change it by). */
export const postLine = (p: Post, id = true) => `${p.date}${p.format ? ` ${p.format}` : ''}: ${p.title.replace(/\s+/g, ' ').trim() || '(no title yet)'}${p.status ? ` (${p.status})` : ''}${id ? ` [${p.id}]` : ''}`;

/**
 * The editorial calendar in plain lines: every organic channel that has posts, with the ones dated inside the plan's window
 * (the ones the forecast counts) and how many it has in all. Empty when no channel has a post. For Claude: get_map and
 * the strategy draft.
 */
export function calendarLines(doc: MapDoc, today?: string): string[] {
  const win = planWindow(doc.plan, today);
  const channels = doc.nodes.filter((n): n is StepNode => n.type === 'step' && postsOf(n.data).length > 0);
  if (!channels.length) return [];
  const out = ['', `Editorial calendar, the posts inside the window (${win.start} to ${win.last}):`];
  for (const n of channels) {
    const inside = postsInWindow(n.data, doc.plan, today).sort((a, b) => a.date.localeCompare(b.date));
    out.push(`- ${channelName(n.data)} (organic) [${n.id}]: ${inside.length} inside the window, ${postsOf(n.data).length} on its calendar in all`, ...inside.map((p) => `  - ${postLine(p)}`));
  }
  return out;
}

/**
 * The plan in plain lines, every number with where it comes from: the project, each channel with its inputs and its
 * forecast row, the totals against the target, and the rest of the journey. For Claude: the strategy draft and get_map.
 * brief: false leaves out the name, description, goal and topic (get_map prints those itself).
 */
export function planLines(doc: MapDoc, { brief = true } = {}): { lines: string[]; forecast: Forecast } {
  const plan = doc.plan ?? {};
  const niche = plan.niche ?? 'all';
  const days = plan.days ?? 30;
  const cur = plan.currency ?? '€';
  const result = simulate(doc.nodes, doc.edges, { people: 0, days, niche, start: plan.start });
  const f = forecast(result, doc.nodes, plan);
  const lines = [
    brief && `Project: ${doc.name}`,
    brief && doc.description && `What it is: ${doc.description}`,
    brief && doc.goal && `Goal: ${doc.goal}`,
    plan.target !== undefined && `Target: ${count(plan.target)} people reach the goal in ${days} days`,
    brief && doc.topic && `Topic: ${doc.topic}`,
    plan.audience && `Audience: ${plan.audience}`,
    `Niche: ${NICHE_NAMES[niche]}. Window: ${days} days. Money shown in ${cur} (published figures are in USD, used as is).`,
  ].filter((x): x is string => !!x);

  const channels = doc.nodes.filter((n) => isChannel(n, doc.nodes, doc.edges));
  lines.push('', `Channels, over ${days} days:`);
  if (!channels.length) lines.push('(none yet)');
  for (const n of channels) {
    const r = n.data.reach ?? {};
    const out = reachOf(n, niche, plan);
    const src = sourceOf(n, doc.nodes, doc.edges, niche, plan);
    const row = f.rows.find((x) => x.id === n.id);
    const where = platformOf(n.data)?.name;
    const mode = reachMode(n.data.kind);
    const parts = [
      mode === 'ad' && `budget ${r.budget === undefined ? 'not set' : money(r.budget, cur)}`,
      mode === 'ad' && `${out.byClick ? 'cost per click' : 'cost per 1,000 views'} ${out.cost ? out.cost.value : 'unknown'} (${origin(out.cost, niche)})`,
      mode === 'posts' && `posts ${r.posts ?? (out.calendar ? `${out.calendar} (on its calendar, inside the window)` : 'not set')}${r.posts !== undefined && out.calendar ? ` (yours; its calendar has ${out.calendar} inside the window)` : ''}`,
      mode === 'posts' && r.followers !== undefined && `followers ${count(r.followers)}`,
      mode === 'posts' && `views per post ${out.perPost ? count(out.perPost.value) : 'unknown'} (${!out.perPost && r.followers === undefined && bench('views', { platform: platformOf(n.data)?.id, followers: 10_000 }) ? 'published by follower bracket: followers not set' : origin(out.perPost, niche)})`,
      mode === 'list' && `people reached ${r.views === undefined ? 'not set' : count(r.views)}`,
      mode !== 'list' && `views ${count(src.views)}`,
      out.rateGap ? 'click rate unknown (no published figure, none typed: it adds no clicks to the forecast)' : `click rate ${pct(out.rate.value)} (${origin(out.rate, niche)})`,
      `clicks ${count(src.clicks)}${src.emails > 1 ? ` across the ${src.emails} emails of its sequence` : ''}`,
      row && `reach the goal ${count(row.reached)}`,
      row?.perResult != null && `cost per result ${money(row.perResult, cur)}`,
    ].filter(Boolean);
    lines.push(`- ${n.data.label} (${n.data.kind}${where ? ` on ${where}` : ''}): ${parts.join('; ')}`);
  }
  if (f.rows.length) {
    lines.push(`Totals: views ${count(f.total.views)}; clicks ${count(f.total.clicks)}; reach the goal ${count(f.total.reached)}; cost ${money(f.total.cost, cur)}${f.total.perResult === null ? '' : `; cost per result ${money(f.total.perResult, cur)}`}`);
    if (f.target !== null) { const short = shortBy(f.target, f.total.reached); lines.push(`Against the target of ${count(f.target)}: ${short ? `short by ${shortText(short)}` : 'on track'}`); }
    const at = doc.nodes.filter((n) => capturesLead(n)).map((n) => (n.data as { label: string }).label);
    lines.push(at.length
      ? `Leads (people who leave their contact: only they can get an email, a message or a call): ${count(f.total.leads)} in ${days} days${f.rows.length > 1 ? `, by channel: ${f.rows.map((r) => `${r.label} ${count(r.leads)}`).join('; ')}` : ''}. Captured at: ${at.join(', ')}.`
      : 'Leads: 0. No step captures a contact yet (a form, a booking, a payment or a thank-you page).');
  }

  lines.push(...calendarLines(doc));

  const taken = new Set(channels.map((n) => n.id));
  const rest = doc.nodes.filter((n) => (n.type === 'step' || n.type === 'decision') && !taken.has(n.id) && !(n.type === 'step' && (n.data.kind === 'start' || n.data.kind === 'goal')));
  if (rest.length) lines.push('', 'The rest of the journey (share that moves on; days spent there):');
  for (const n of rest) {
    if (n.type === 'decision') { const x = rateOf(n, niche, doc); lines.push(`- Decision "${n.data.label}": ${pct(x.value)} answer yes (${origin(x, niche)})`); continue; }
    if (n.type !== 'step') continue;
    const x = rateOf(n, niche, doc);
    lines.push(`- ${n.data.label} (${n.data.kind}): ${pct(x.value)} (${origin(x, niche)}); ${n.data.days ?? EXAMPLE_DAYS[n.data.kind]} days (${n.data.days === undefined ? 'example assumption' : 'yours'})`);
  }
  return { lines, forecast: f };
}
