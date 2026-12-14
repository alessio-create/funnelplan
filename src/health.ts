import { answerOf, isThankYou, stepState, takesContent, treeLinks, type AppEdge, type AppNode, type Kind, type Plan } from './model.ts';
import { leadSteps } from './sim.ts';

/*
 * Map health: the checks a strategist would run on a journey before trusting it.
 * Built for maps drawn by Claude or generated in code as much as for hand-drawn ones:
 * each issue names the pieces it is about, so the overview can jump straight to them.
 */
export type Level = 'high' | 'medium' | 'low';
export type Issue = { level: Level; title: string; why: string; ids: string[]; content?: boolean };
export type Health = {
  score: number | null; // structure only; null = a board without arrows, not a journey
  content: { written: number; total: number }; // steps with their content written, start and goal aside
  path: boolean; // some entry reaches a goal: the simulation has something to count
  issues: Issue[];
  stats: { pieces: number; steps: number; decisions: number; loops: number; lanes: number; written: number; kinds: number };
};

// A journey may stop at these without it being a mistake.
const ENDINGS: Kind[] = ['goal', 'data'];
const COST: Record<Level, number> = { high: 20, medium: 8, low: 3 };

type Piece = Extract<AppNode, { type: 'step' | 'decision' }>;

/** plan, today: the plan's window, which says when an organic channel is written (model.ts: stepState). */
export function checkMap(nodes: AppNode[], edges: AppEdge[], plan?: Pick<Plan, 'start' | 'days'>, today?: string): Health {
  const pieces = nodes.filter((n): n is Piece => n.type === 'step' || n.type === 'decision');
  const steps = pieces.filter((n) => n.type === 'step');
  const written = (n: (typeof steps)[number]) => stepState(n.data, plan, today)?.is === 'written';
  const ids = new Set(pieces.map((n) => n.id));
  const real = edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  const stats = {
    pieces: pieces.length,
    steps: steps.length,
    decisions: pieces.length - steps.length,
    loops: real.filter((e) => e.data?.dashed).length,
    lanes: nodes.filter((n) => n.type === 'lane').length,
    written: steps.filter(written).length,
    kinds: new Set(steps.map((n) => n.data.kind)).size,
  };
  const writable = steps.filter((n) => takesContent(n.data.kind));
  const content = { written: writable.filter(written).length, total: writable.length };
  if (!pieces.length) return { score: null, content, path: false, issues: [], stats };
  if (!real.length) {
    return {
      score: null, content, path: false, stats,
      issues: [{ level: 'low', title: 'This map has no arrows', why: 'It reads as a board. Connect the pieces to turn it into a journey the feed and the simulation can follow.', ids: [] }],
    };
  }

  const outs = new Map<string, AppEdge[]>();
  const ins = new Map<string, AppEdge[]>();
  for (const e of real) {
    (outs.get(e.source) ?? outs.set(e.source, []).get(e.source)!).push(e);
    (ins.get(e.target) ?? ins.set(e.target, []).get(e.target)!).push(e);
  }
  const kindOf = (n: Piece) => (n.type === 'step' ? n.data.kind : null);
  const issues: Issue[] = [];
  const add = (level: Level, title: string, why: string, list: Piece[]) => {
    if (list.length) issues.push({ level, title, why, ids: list.map((n) => n.id) });
  };

  const starts = steps.filter((n) => n.data.kind === 'start');
  const goals = steps.filter((n) => n.data.kind === 'goal');
  if (!goals.length) issues.push({ level: 'high', title: 'No goal', why: 'Add the outcome the map is for (a sale, a booked call, a signed client), so conversion has something to count.', ids: [] });
  if (!starts.length) issues.push({ level: 'low', title: 'No start piece', why: 'Mark where people enter. Without it, every piece with nothing before it counts as an entry.', ids: [] });

  // A page that hangs from a site is held by its site, arrows or not.
  const held = new Set(treeLinks(nodes).map((l) => l.target));
  const loose = pieces.filter((n) => !outs.has(n.id) && !ins.has(n.id) && !held.has(n.id));
  add('medium', `${loose.length} ${loose.length === 1 ? 'piece is' : 'pieces are'} not connected`, 'Nobody reaches them and they lead nowhere: connect them or remove them.', loose);

  const deadEnds = pieces.filter((n) => ins.has(n.id) && !outs.has(n.id) && !ENDINGS.includes(kindOf(n) as Kind));
  add('medium', `${deadEnds.length} ${deadEnds.length === 1 ? 'piece leads' : 'pieces lead'} nowhere`, 'People who get here have no next step. Add an arrow onward, or make it a goal if it is the outcome.', deadEnds);

  const yes = (e: AppEdge) => answerOf(e.label) === 'yes';
  const no = (e: AppEdge) => answerOf(e.label) === 'no';
  const badDecisions = pieces.filter((n) => n.type === 'decision' && !((outs.get(n.id) ?? []).some(yes) && (outs.get(n.id) ?? []).some(no)));
  add('medium', `${badDecisions.length} ${badDecisions.length === 1 ? 'decision is' : 'decisions are'} missing a Yes or a No`, 'Each decision needs one arrow labelled Yes and one labelled No, so both answers go somewhere.', badDecisions);

  // Reachable from any entry: a start, or any piece nothing points to.
  const entries = pieces.filter((n) => (n.type === 'step' && n.data.kind === 'start') || !ins.has(n.id));
  const seen = new Set(entries.map((n) => n.id));
  const queue = [...seen];
  while (queue.length) {
    for (const e of outs.get(queue.shift()!) ?? []) if (!seen.has(e.target)) { seen.add(e.target); queue.push(e.target); }
  }
  const unreachable = pieces.filter((n) => !seen.has(n.id) && !loose.includes(n));
  add('medium', `${unreachable.length} ${unreachable.length === 1 ? 'piece' : 'pieces'} can't be reached`, 'They only point at each other in a closed loop: no path from an entry leads in.', unreachable);

  /*
   * Leads: an email, a message or a call only reaches someone who left their contact. Follow the people who have not,
   * from every entry along the plain arrows (a dashed loop back is not a way in). They stop being strangers at a step
   * that captures leads or at a list the person owns; the first email, message or call they can still get to is the
   * problem, named with the step they come from. They go no further: the emails after it are not blamed twice.
   */
  const { lists, gated, captures } = leadSteps(nodes, edges);
  const plainIn = new Set(real.filter((e) => !e.data?.dashed).map((e) => e.target));
  const cameFrom = new Map<string, string | null>(pieces.filter((n) => kindOf(n) === 'start' || !plainIn.has(n.id)).map((n) => [n.id, null]));
  const strangers = [...cameFrom.keys()];
  while (strangers.length) {
    const id = strangers.shift()!;
    if (lists.has(id) || gated.has(id) || captures.has(id)) continue;
    for (const e of outs.get(id) ?? []) if (!e.data?.dashed && !cameFrom.has(e.target)) { cameFrom.set(e.target, id); strangers.push(e.target); }
  }
  const nameOf = (id: string) => pieces.find((n) => n.id === id)?.data.label.replace(/\s+/g, ' ').trim() || 'an untitled step';
  for (const n of steps) {
    const before = gated.has(n.id) && cameFrom.get(n.id);
    if (!before) continue;
    const word = n.data.kind;
    issues.push({
      level: 'high', title: `This ${word} can reach people who never left their address`, ids: [n.id, before],
      why: `It can be reached through ${nameOf(before)} without an opt-in. ${word[0].toUpperCase()}${word.slice(1)}s only go to leads: put a form, a booking or a thank-you page before it, or move the arrow.`,
    });
  }
  const noWayIn = steps.filter((n) => isThankYou(n) && !plainIn.has(n.id) && !loose.includes(n));
  add('low', noWayIn.length === 1 ? 'Nothing leads to this thank-you page' : `Nothing leads to ${noWayIn.length} thank-you pages`, 'People get here after sending a form: connect the form to it, and it to what comes next.', noWayIn);

  const noNote = steps.filter((n) => !n.data.note && n.data.kind !== 'start' && n.data.kind !== 'goal');
  add('low', `${noNote.length} ${noNote.length === 1 ? 'step has' : 'steps have'} no description`, 'One line on what happens there makes the map readable to someone else.', noNote);
  // Content is counted on its own line (content.written / content.total), so it never props up or drags down the structure score.
  const noBody = writable.filter((n) => !written(n));
  if (noBody.length) issues.push({ level: 'low', content: true, title: `${noBody.length} ${noBody.length === 1 ? 'step has' : 'steps have'} no content yet`, why: 'Write the email, the ad, the page in the Feed, or let Claude draft it. An organic channel is written by its posts: put one on its calendar, inside the plan\'s window.', ids: noBody.map((n) => n.id) });

  const order: Level[] = ['high', 'medium', 'low'];
  issues.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  const score = Math.max(0, 100 - issues.reduce((sum, i) => sum + (i.content ? 0 : COST[i.level]), 0));
  const path = goals.some((g) => seen.has(g.id));
  return { score, content, path, issues, stats };
}
