/*
 * How Claude's words read in the chat: blocks (paragraphs, lists, short labels) and bold spans, from the little
 * markdown its prompt allows. Nothing else is read as markup, so a stray "#" or "*" shows as typed.
 */

export type Block = { kind: 'p' | 'label' | 'ul' | 'ol'; lines: string[] };

const BULLET = /^\s*[-•*]\s+/;
const NUMBER = /^\s*\d{1,2}[.)]\s+/;

/** The blocks of an answer: a blank line ends a paragraph, a line "- " or "1. " a list item, a short line ending in ":" a label. */
export function blocksOf(text: string): Block[] {
  const out: Block[] = [];
  const push = (kind: Block['kind'], line: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind !== 'label') last.lines.push(line);
    else out.push({ kind, lines: [line] });
  };
  let gap = true;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { gap = true; continue; }
    if (BULLET.test(line)) push('ul', line.replace(BULLET, ''));
    else if (NUMBER.test(line)) push('ol', line.replace(NUMBER, ''));
    else if (line.length <= 60 && /:$/.test(line.trim())) push('label', line.trim().replace(/:$/, ''));
    else {
      const last = out[out.length - 1];
      // A line straight under a paragraph continues it; after a list or a label it starts a new one.
      if (!gap && last?.kind === 'p') last.lines.push(line.trim());
      else out.push({ kind: 'p', lines: [line.trim()] });
    }
    gap = false;
  }
  return out;
}

/** A line cut into plain text and **bold** spans: [text, bold, text, …], bold at the odd places. */
export const spansOf = (line: string): string[] => {
  // A bold still being streamed ("**Intake fo", "**Intake form*") shows as plain text until it closes.
  const open = (line.match(/\*\*/g) ?? []).length % 2 === 1;
  return (open ? line.replace(/\*\*([^*]*)\*?$/, '$1') : line).split(/\*\*(.+?)\*\*/);
};

/**
 * What Claude is doing, read from its answer as it streams (the keys come in the schema's order: say, map, write, site).
 * The last part that has started wins.
 */
export function phaseOf(raw: string): string {
  if (/"site"\s*:\s*\[/.test(raw)) return 'Planning the pages';
  if (/"write"\s*:\s*\{/.test(raw)) return 'Writing the piece';
  if (/"map"\s*:\s*\{/.test(raw)) return 'Drawing the map';
  if (/"say"\s*:\s*"./.test(raw) || (raw.trim() && !/^\s*[{`]/.test(raw))) return 'Answering';
  return 'Reading the map';
}

/**
 * How far Claude is in drawing a map, read from its answer as it streams in (a JSON map: name, description, nodes, edges).
 * name: the map's name once it is written; steps: the names of the steps so far, in order; arrows: the arrows have begun.
 */
export type DrawProgress = { name: string; steps: string[]; arrows: boolean };
export function drawProgress(raw: string): DrawProgress {
  const text = (s: string) => { try { return JSON.parse(`"${s}"`) as string; } catch { return s; } };
  const name = /"name"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw)?.[1];
  const at = raw.search(/"nodes"\s*:/);
  const end = raw.search(/"edges"\s*:/); // arrows have labels too: only the nodes' count
  const steps = at < 0 ? [] : [...raw.slice(at, end > at ? end : undefined).matchAll(/"label"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => text(m[1]).replace(/\s+/g, ' ').trim()).filter(Boolean);
  return { name: name ? text(name) : '', steps, arrows: /"edges"\s*:\s*\[\s*\{/.test(raw) };
}

/** How long Claude worked, said short: "4 s", "1 min 12 s". */
export const tookText = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
};

/**
 * Reads Claude Code's stream (--output-format stream-json): one JSON event a line, cut into chunks anywhere. `push` a
 * chunk as it comes: each text delta goes to `onText`, and with a schema the JSON of the one tool call as it streams
 * (so the app can count it and the chat can show its words as they come). `end` when the stream closes: it reads what
 * is left after the last line break too (the last event can come without one, and it is the one that holds the
 * answer), then says the answer (`result`) or what went wrong (`failure`); both null when Claude Code said neither.
 */
export function eventReader(onText: (chunk: string) => void) {
  let buf = '', result: { text: string; structured?: unknown } | null = null, failure: string | null = null;
  const take = (raw: string) => {
    const line = raw.trim();
    if (!line) return;
    let ev: Record<string, any>;
    try { ev = JSON.parse(line); } catch { return; }
    if (ev.type === 'stream_event' && ev.event?.delta?.type === 'text_delta') onText(ev.event.delta.text);
    if (ev.type === 'stream_event' && ev.event?.delta?.type === 'input_json_delta') onText(ev.event.delta.partial_json ?? '');
    if (ev.type === 'result') {
      if (ev.is_error) failure = String(ev.result ?? ev.subtype ?? 'Claude returned an error');
      else result = { text: String(ev.result ?? ''), structured: ev.structured_output };
    }
  };
  return {
    push(chunk: string) {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i)); buf = buf.slice(i + 1); }
    },
    end() { take(buf); buf = ''; return { result, failure }; },
  };
}
