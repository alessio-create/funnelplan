import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, ExternalLink, Eye, EyeOff, Plus, RotateCcw, Square, X, Zap } from 'lucide-react';
import { AiIcon } from './claudeMark.tsx';
import { AgentMark } from './agentMarks.tsx';
import { agentIn, authorLetter, authorName } from './agents.ts';
import {
  BRIEF, FIELDS, KIND_WORDS, SECTION_NAMES, compact, noteLook, SECTION_TYPES, dateText, dayLabel, hasCalendar, hasSections, isoDay, isWritten, sitePages, stepText, takesContent, wordsOf,
  type AppEdge, type AppNode, type Brief, type Comment, type Section, type SectionType, type StepData, type StepNode,
} from './model.ts';
import { emailChain, notesOn } from './flow.ts';

/** The next posts of an organic channel, from today on: what it publishes is its content. */
const nextPosts = (posts: StepData['posts'] = [], n = 3) => { const today = isoDay(new Date()); return posts.filter((p) => p.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, n); };
import { standardPages } from './library.ts';
import { previewText } from './studio.ts';
import { CardActions } from './nodes.tsx';
import { PagePreview } from './Feed.tsx';
import { KeepOnMap, SectionEditor } from './Site.tsx';

/** Claude's answer waiting for Keep: one text, or three variants. `section`: written for one block of the page. */
export type Draft = { id: string; section?: string; instruction: string; variants: boolean; texts: string[]; done: boolean };
export type WriteOpts = { section?: string; variants?: boolean };

/** What every step editor needs from the app, shared by the Feed's cards and the side panel. */
export type EditorApi = {
  nodes: AppNode[]; edges: AppEdge[];
  mapName: string;
  saved: boolean;
  busy: boolean; writing: string | null; todoBusy: string | null; briefBusy: string | null;
  draft: Draft | null;
  focusReq: { id: string; at: number; title?: boolean } | null; // title: a step just added, its name ready to be typed over
  focused: () => void; // the request was served: a later remount (back to the Feed, the panel reopened) must not take the cursor again
  onData: (id: string, patch: Partial<StepData> & { label?: string }) => void;
  write: (id: string, instruction: string, opts?: WriteOpts) => void;
  keep: (i: number) => void; discard: () => void; retry: () => void; stop: () => void;
  todo: (id: string) => void;
  /** Claude fills the step's brief: the empty lines, or all four once all are written. */
  brief: (id: string) => void;
  /** Why Claude cannot run now (null when it can): the Claude buttons are off and the editor says why, with the way to the chat. */
  claudeOff: string | null; openChat: () => void;
  /** A request from a step that failed: at is "brief:id", "todo:id" or "write:id"; it shows there with Try again. */
  fail: { at: string; message: string; instruction?: string; opts?: WriteOpts } | null; dismissFail: () => void;
  nextEmail: (id: string) => void;
  go: (id: string) => void;
  openSite: (id: string) => void;
  setActive: (id: string) => void;
};
export const EditorContext = createContext<EditorApi | null>(null);

/** A request to Claude that failed: its message where it was asked, with Try again, until it is dismissed. */
export function Failed({ message, busy, onRetry, onDismiss }: { message: string; busy: boolean; onRetry: () => void; onDismiss: () => void }) {
  return (
    <div className="ai-fail" role="alert">
      <span>{message}</span>
      <button type="button" className="ghost small" disabled={busy} onClick={onRetry}><RotateCcw size={13} /> Try again</button>
      <button type="button" className="ghost icon small" aria-label="Dismiss this error" onClick={onDismiss}><X size={14} /></button>
    </div>
  );
}
/** Why the Claude buttons near it cannot run, and the way to the chat, which shows how to connect Claude. */
export function ClaudeOff({ why, onOpen }: { why: string; onOpen: () => void }) {
  return (
    <p className="ai-off" role="note">
      <AiIcon size={13} /><span>{why} The Claude buttons wait until it runs.</span>
      <button type="button" className="ghost small" onClick={onOpen}>Open the chat</button>
    </p>
  );
}

/**
 * A day field that reads "16 Dec 2026" in every browser (a date input writes the browser's own order, 12/16/2026 in US
 * English). The input is the browser's, with its picker, which a click anywhere on it opens; only its text is drawn here.
 */
export function DateField({ value, onChange, empty = '', title }: { value: string; onChange: (day: string) => void; empty?: string; title?: string }) {
  return (
    <span className="date-field" title={title}>
      <input type="date" min="2000-01-01" max="2199-12-31" value={value} onChange={(e) => onChange(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* the picker is already open */ } }} />
      <span className={value ? 'date-text' : 'date-text empty'} aria-hidden="true">{value ? dateText(value) : empty}</span>
    </span>
  );
}

export const QUICK_ASKS = ['Make it shorter', 'Make it more persuasive', 'Add a clear call to action', 'Write 3 variants to choose from'];
const BUTTONS = ['Learn more', 'Sign up', 'Book now', 'Get offer', 'Download', 'Contact us'];
const firstLines = (s: string | undefined, n = 2) => (s ?? '').trim().split('\n').filter((l) => l.trim()).slice(0, n).join('\n');

/**
 * A textarea that grows with its text. While typing at the end, it keeps the caret above the floating Claude bar
 * (the Feed scrolls under it).
 */
export function AutoText({ value, onChange, placeholder, className, onKeyDown, label, first }: {
  value: string; onChange: (v: string) => void; placeholder: string; className?: string;
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void; label?: string; first?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
    if (document.activeElement !== el || el.selectionEnd !== el.value.length) return;
    const bar = document.querySelector('.studio')?.getBoundingClientRect();
    const limit = (bar ? bar.top : innerHeight) - 28; // a line of air above the bar
    const below = el.getBoundingClientRect().bottom - limit;
    if (below > 0) el.closest('.feed-doc, .d-body-scroll')?.scrollBy({ top: below });
  }, [value]);
  return <textarea ref={ref} rows={1} className={className} value={value} placeholder={placeholder} aria-label={label} data-first={first || undefined}
    onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} />;
}

/**
 * One editor for a step, used by the Feed's open step and as the side panel's body, in this order: title, description, the
 * content (fields, body or the page's sections) with its word count, Claude's preview and the Claude row, How to do it,
 * comments. In the panel it is the Content part, beside Flow, Numbers and Style. In the Feed the content sits on a sheet that reads
 * as the thing itself (an email with its From and To, an ad with its headline and button under the text): the same fields, framed.
 */
export function StepEditor({ node, mode }: { node: StepNode; mode: 'feed' | 'panel' }) {
  const x = useContext(EditorContext)!;
  const { openCalendar } = useContext(CardActions);
  const { id, data: d } = node;
  const set = (patch: Partial<StepData> & { label?: string }) => x.onData(id, patch);
  const root = useRef<HTMLDivElement>(null);
  const [instruction, setInstruction] = useState('');
  const [copied, setCopied] = useState(false);
  const writing = x.writing === id;
  const draft = x.draft?.id === id ? x.draft : null;
  const content = takesContent(d.kind) || !!d.body || !!d.fields;

  // Asked to take the cursor (an add, prev / next, Alt+arrows): the first content field, in view.
  useEffect(() => {
    if (x.focusReq?.id !== id) return;
    const el = (x.focusReq.title ? null : root.current?.querySelector<HTMLElement>('[data-first]')) ?? root.current?.querySelector<HTMLTextAreaElement | HTMLInputElement>('textarea, input');
    if (!el) return;
    if (x.focusReq.title) (el as HTMLInputElement).select();
    if (mode === 'panel') { el.closest('.d-body-scroll')?.scrollTo({ top: 0 }); el.focus({ preventScroll: true }); }
    else { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' }); }
    x.focused();
  }, [x.focusReq]);

  const run = () => { if (!x.busy) { x.write(id, instruction.trim(), { variants: /\b3 variants\b/i.test(instruction) }); setInstruction(''); } };
  const toContent = () => root.current?.querySelector<HTMLElement>('[data-first]')?.focus();
  const ctrlEnter = (e: KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } };
  const copy = async () => {
    try { await navigator.clipboard.writeText(stepText(d)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked: nothing to say */ }
  };

  const title = <textarea className={mode === 'panel' ? 'd-title' : 'feed-title'} rows={1} value={d.label} onChange={(e) => set({ label: e.target.value })} aria-label="Title" />;
  if (d.kind === 'start') return <div className="se" ref={root} data-step={id}>{title}</div>;

  return (
    <div className={`se k-${d.kind}`} ref={root} data-step={id} onFocus={() => x.setActive(id)}>
      {title}
      <AutoText className={mode === 'panel' ? 'd-desc' : 'feed-desc'} value={d.note ?? ''} placeholder="One line: what happens here" label="Description"
        onChange={(v) => set({ note: v.replace(/\n/g, ' ') || undefined })}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const b = root.current?.querySelector<HTMLElement>('.se-brief textarea'); if (b) b.focus(); else toContent(); } }} />
      {x.claudeOff && <ClaudeOff why={x.claudeOff} onOpen={x.openChat} />}
      {takesContent(d.kind) && <BriefBlock id={id} brief={d.brief} onChange={(brief) => set({ brief })} onDone={toContent} />}
      {/* An organic channel's next posts, each a way into its calendar. The calendar's and the budget's own buttons sit in the panel's top bar (App.tsx). */}
      {hasCalendar(d.kind) && nextPosts(d.posts).length > 0 && (
        <div className="se-posts">
          {nextPosts(d.posts).map((p) => (
            <button key={p.id} className="se-post" onClick={() => openCalendar?.(id)} title="Open it on the calendar">
              <span className="num">{dayLabel(p.date)}</span><span className="se-post-title">{p.title || 'Untitled post'}</span>
            </button>
          ))}
        </div>
      )}

      {(content || hasSections(d.kind)) && (
        <section className="se-content" onKeyDown={ctrlEnter} aria-label="Content">
          {hasSections(d.kind) ? <PageContent node={node} mode={mode} />
            : <>
              {d.kind === 'email' && <PreviousEmail id={id} />}
              <div className="se-sheet">
              {d.kind === 'email' && mode === 'feed' && <MailHead id={id} own={d.lead === true} />}
              {FIELDS[d.kind]?.map((f, i) => (
                <label key={f.key} className="se-field">
                  <span>{f.name}<span className={`num${(d.fields?.[f.key]?.length ?? 0) > f.soft ? ' over' : ''}`}>{d.fields?.[f.key]?.length ?? 0} / {f.soft}</span></span>
                  <input value={d.fields?.[f.key] ?? ''} data-first={i === 0 || undefined} list={f.key === 'button' && d.kind === 'ad' ? 'se-buttons' : undefined}
                    placeholder={f.key === 'button' ? 'Learn more, Sign up, Book now…' : f.key === 'preview' ? 'The line inboxes show after the subject' : ''}
                    onChange={(e) => set({ fields: { ...d.fields, [f.key]: e.target.value } })} />
                </label>
              ))}
              {d.kind === 'ad' && <datalist id="se-buttons">{BUTTONS.map((b) => <option key={b} value={b} />)}</datalist>}
              <div className={`feed-body${writing && !draft ? ' streaming' : ''}`}>
                <AutoText value={d.body ?? ''} first={!FIELDS[d.kind]} label={d.kind === 'ad' ? 'Primary text' : 'Content'}
                  placeholder={KIND_WORDS[d.kind].write}
                  onChange={(v) => set({ body: v || undefined })} />
              </div>
              </div>
              {d.kind === 'email' && <Sequence id={id} />}
            </>}
          <div className="se-meta">
            {/* Nothing written is no news: an untouched step never says "0 words · Saved". */}
            <span className="num">{wordsOf(d) ? `${wordsOf(d)} words · ` : ''}{x.saved ? (wordsOf(d) ? 'Saved' : '') : 'Saving…'}</span>
            {isWritten(d) && <button className="ghost icon small" aria-label="Copy content" title="Copy the content" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />}</button>}
          </div>
          {draft && !draft.section && <Preview draft={draft} />}
          <div className="se-claude">
            <input value={instruction} onChange={(e) => setInstruction(e.target.value)} disabled={(x.busy && !writing) || !!x.claudeOff} aria-label="Instruction for Claude"
              placeholder="Ask Claude…" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); run(); } }} />
            {writing
              ? <button className="claude-btn" onClick={x.stop}><Square size={13} /> Stop</button>
              : <button className="claude-btn" disabled={x.busy || !!x.claudeOff} onClick={run} title={x.claudeOff ?? `${isWritten(d) ? 'Improve' : 'Write'} with Claude (Ctrl Enter in the content)`}>
                <AiIcon size={14} /> {isWritten(d) ? 'Improve' : 'Write'}
              </button>}
          </div>
          {x.fail?.at === `write:${id}` && <Failed message={x.fail.message} busy={x.busy} onRetry={() => x.write(id, x.fail!.instruction ?? '', x.fail!.opts)} onDismiss={x.dismissFail} />}
          {isWritten(d) && !x.busy && !x.claudeOff && (
            <div className="quick">
              {QUICK_ASKS.map((q) => <button key={q} className="pill link" onClick={() => x.write(id, q, { variants: q === QUICK_ASKS[3] })}>{q}</button>)}
            </div>
          )}
        </section>
      )}

      <Todo id={id} list={d.todo} onChange={(todo) => set({ todo })} />
      {(takesContent(d.kind) || !!d.fires?.length) && <Fires data={d} open={mode === 'panel' && (!!d.fires?.length || fireIdeas(d).length > 0)} onChange={(fires) => set({ fires })} />}
      <CommentsBlock id={id} list={d.comments ?? []} mode={mode} onChange={(list) => set({ comments: list.length ? list : undefined })} />
    </div>
  );
}

/** Claude's text, streaming in, then Keep / Discard / Try again; three variants come as three choices. */
export function Preview({ draft }: { draft: Draft }) {
  const x = useContext(EditorContext)!;
  return (
    <div className="se-preview" role="region" aria-label="Claude's draft" aria-live="polite">
      <div className="se-preview-head">
        <AiIcon size={13} /> {draft.done ? (draft.texts.length > 1 ? `${draft.texts.length} variants: keep one` : 'Claude’s draft: nothing changes until you keep it') : 'Claude is writing…'}
        <span className="spacer" />
        {!draft.done && <button className="ghost small" onClick={x.stop}><Square size={12} /> Stop</button>}
      </div>
      {draft.texts.map((t, i) => (
        <div key={i} className={`se-choice${draft.done ? '' : ' streaming'}`}>
          <p>{previewText(t) || '…'}</p>
          {draft.done && draft.texts.length > 1 && <button className="ghost small" onClick={() => x.keep(i)}><Check size={13} /> Keep this one</button>}
        </div>
      ))}
      {draft.done && (
        <div className="se-preview-actions">
          {draft.texts.length === 1 && <button className="primary small" onClick={() => x.keep(0)}><Check size={13} /> Keep</button>}
          <button className="ghost small" onClick={x.discard}><X size={13} /> Discard</button>
          <button className="ghost small" disabled={x.busy} onClick={x.retry}><RotateCcw size={13} /> Try again</button>
        </div>
      )}
    </div>
  );
}

/**
 * An email's From and To, from what the map says and nothing else: the map's name, and the steps that lead to this email
 * (or "a list you own" where the email is marked as reaching one). No names, no addresses, no time.
 */
function MailHead({ id, own }: { id: string; own: boolean }) {
  const x = useContext(EditorContext)!;
  const from = x.edges.filter((e) => e.target === id && !e.data?.dashed).map((e) => x.nodes.find((n) => n.id === e.source))
    .flatMap((n) => (n?.type === 'step' || n?.type === 'decision' ? [n.data.label.replace(/\s+/g, ' ').trim()] : []));
  const to = own ? 'A list you own' : from.length ? `People coming from ${from.join(', ')}` : '';
  return (
    <dl className="se-mailhead">
      <div><dt>From</dt><dd>{x.mapName || 'Untitled map'}</dd></div>
      {to && <div><dt>To</dt><dd>{to}</dd></div>}
    </dl>
  );
}

/** The email before this one in its sequence, read-only, so the next one follows on. */
function PreviousEmail({ id }: { id: string }) {
  const x = useContext(EditorContext)!;
  const chain = emailChain(x.nodes, x.edges, id);
  const prev = x.nodes.find((n) => n.id === chain[chain.indexOf(id) - 1]);
  if (prev?.type !== 'step') return null;
  return (
    <button className="se-prev" onClick={() => x.go(prev.id)} title="Open the email before this one">
      <span className="num">Before this · {chain.indexOf(id)}</span>
      <b>{prev.data.fields?.subject || prev.data.label}</b>
      {prev.data.body && <span>{firstLines(prev.data.body)}</span>}
    </button>
  );
}

/** The sequence strip: every email chained to this one, and the next one to add. */
function Sequence({ id }: { id: string }) {
  const x = useContext(EditorContext)!;
  const chain = emailChain(x.nodes, x.edges, id);
  // Every chip carries its card's name; the subject, where one is written, is what pointing at it adds.
  const email = (e: string) => { const n = x.nodes.find((m) => m.id === e); return n?.type === 'step' ? n.data : undefined; };
  return (
    <nav className="se-seq" aria-label="Email sequence">
      {chain.length > 1 && chain.map((e, i) => (
        <button key={e} className={`pill link${e === id ? ' on' : ''}`} aria-current={e === id || undefined} title={email(e)?.fields?.subject ? `Subject: ${email(e)!.fields!.subject}` : undefined} onClick={() => e !== id && x.go(e)}>
          <span className="num">{i + 1}</span> {email(e)?.label.replace(/\s+/g, ' ')}
        </button>
      ))}
      <button className="pill link" onClick={() => x.nextEmail(chain[chain.length - 1])}><Plus size={12} /> Next email</button>
    </nav>
  );
}

/** A page's content is its sections: each one opens to its words, with Claude per section. Old page text shows as Notes. */
function PageContent({ node, mode }: { node: StepNode; mode: 'feed' | 'panel' }) {
  const x = useContext(EditorContext)!;
  const { id, data: d } = node;
  const [openSec, setOpenSec] = useState<string | null>(null);
  const [showPage, setShowPage] = useState(mode === 'panel');
  const sections = d.sections ?? [];
  // Where a button can go: the pages of this page's site, then the site's standard pages.
  const site = sitePages(x.nodes, id).map((p) => p.node);
  const pages = [...site.map((n) => ({ id: n.id, title: n.data.label })), ...(site[0] ? standardPages(site[0]) : []).map((p) => ({ id: p.id, title: p.title }))];
  const setSections = (fn: (s: Section[]) => Section[]) => x.onData(id, { sections: fn(sections) });
  const add = (type: SectionType) => {
    const sid = crypto.randomUUID().slice(0, 8);
    setSections((s) => (s.length >= 40 ? s : [...s, { id: sid, type, title: SECTION_NAMES[type] }]));
    setOpenSec(sid); // its Headline takes the cursor
  };
  // A form is built of the same blocks as a page, and says so in a form's words. The site board is for a page (it has a site, or can start one) and for a form that is a page of a site.
  const form = d.kind === 'form';
  const part = form ? 'part' : 'section';
  return (
    <>
      <div className="se-sections">
        {sections.map((s, i) => (
          <SectionEditor key={s.id} s={s} inline first={i === 0} last={i === sections.length - 1} open={openSec === s.id} pages={pages}
            typeName={!form ? undefined : s.type === 'form' ? 'Fields' : s.type === 'custom' ? 'Part' : undefined}
            onOpen={() => setOpenSec(openSec === s.id ? null : s.id)}
            onChange={(patch) => setSections((list) => list.map((y) => (y.id === s.id ? { ...y, ...patch } : y)))}
            onMove={(dir) => setSections((list) => { const l = [...list]; [l[i], l[i + dir]] = [l[i + dir], l[i]]; return l; })}
            onRemove={() => setSections((list) => list.filter((y) => y.id !== s.id))}>
            {x.draft?.id === id && x.draft.section === s.id
              ? <Preview draft={x.draft} />
              : <button className="ghost small se-write-sec" disabled={x.busy || !!x.claudeOff} title={x.claudeOff ?? undefined} onClick={() => x.write(id, '', { section: s.id })}><AiIcon size={13} /> Write this {part}</button>}
          </SectionEditor>
        ))}
        {!sections.length && <p className="d-empty">{form
          ? 'No parts yet. Add what this form shows, top to bottom (its questions, its button), or let Claude write it.'
          : 'No sections yet. Add the blocks of this page top to bottom, open the site to lay it out, or let Claude write it.'}</p>}
      </div>
      <div className="se-page-tools">
        <select value="" aria-label={`Add a ${part}`} data-first={!sections.length || undefined} onChange={(e) => e.target.value && add(e.target.value as SectionType)}>
          <option value="">+ Add a {part}…</option>
          {SECTION_TYPES.map((t) => <option key={t} value={t}>{SECTION_NAMES[t]}</option>)}
        </select>
      </div>
      {mode === 'panel' && <KeepOnMap node={node} nodes={x.nodes} edges={x.edges} onData={x.onData} />}
      {d.body !== undefined && (
        <label className="se-field">
          <span>Notes</span>
          <div className="feed-body"><AutoText value={d.body} placeholder={KIND_WORDS[d.kind].write} label="Notes" onChange={(v) => x.onData(id, { body: v || undefined })} /></div>
        </label>
      )}
      <div className="se-live">
        <input type="url" value={d.url ?? ''} placeholder={`https://… the ${form ? 'form' : 'page'}, once it is online`} aria-label={form ? 'Form address' : 'Page address'}
          onChange={(e) => x.onData(id, { url: e.target.value.trim() || undefined })} />
        {d.url && /^https?:\/\//.test(d.url) && <>
          <button className="ghost small" aria-expanded={showPage} onClick={() => setShowPage(!showPage)}>{showPage ? <EyeOff size={13} /> : <Eye size={13} />} {showPage ? 'Hide' : 'Show'}</button>
          <a className="ghost small" href={d.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open</a>
        </>}
      </div>
      {showPage && d.url && /^https?:\/\//.test(d.url) && <PagePreview url={d.url} />}
    </>
  );
}

/**
 * A short list typed one line at a time: Enter adds a line (up to `max`), Backspace on an empty one removes it, and
 * leaving the list drops its empty lines. `focus`: the first line takes the cursor when the list appears.
 */
function Lines({ list, onChange, name, placeholder, max, len, focus }: {
  list?: string[]; onChange: (l: string[] | undefined) => void; name: string; placeholder: string; max: number; len: number; focus: boolean;
}) {
  const [focusAt, setFocusAt] = useState<number | null>(focus ? 0 : null);
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (focusAt === null) return;
    box.current?.querySelectorAll('input')[focusAt]?.focus();
    setFocusAt(null);
  }, [focusAt]);
  const lines = list?.length ? list : [''];
  const save = (next: string[]) => onChange(next.some((l) => l.trim()) || next.length > 1 ? next : undefined);
  const key = (e: KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key === 'Enter') { e.preventDefault(); if (lines.length < max) { save([...lines.slice(0, i + 1), '', ...lines.slice(i + 1)]); setFocusAt(i + 1); } }
    else if (e.key === 'Backspace' && !lines[i] && lines.length > 1) { e.preventDefault(); save(lines.filter((_, j) => j !== i)); setFocusAt(Math.max(0, i - 1)); }
  };
  // Leaving the list tidies it: empty lines go.
  const tidy = (e: React.FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node) && list?.some((l) => !l.trim())) onChange(list.filter((l) => l.trim()).length ? list.filter((l) => l.trim()) : undefined); };
  return (
    <ol ref={box} onBlur={tidy}>
      {lines.map((l, i) => (
        <li key={i}><input value={l} maxLength={len} aria-label={`${name}, line ${i + 1}`} placeholder={i === 0 ? placeholder : ''}
          onChange={(e) => save(lines.map((y, j) => (j === i ? e.target.value : y)))} onKeyDown={(e) => key(e, i)} /></li>
      ))}
    </ol>
  );
}

/**
 * The brief, at the top of a step: its job, the moment people are in, what stops them, the one action it asks. Four
 * one-line rows, a label beside each; Enter goes to the next row, then to the content. Claude reads it before it writes.
 */
function BriefBlock({ id, brief, onChange, onDone }: { id: string; brief?: Brief; onChange: (b: Brief | undefined) => void; onDone: () => void }) {
  const x = useContext(EditorContext)!;
  const asking = x.briefBusy === id;
  const set = (key: keyof Brief, v: string) => {
    const next = compact({ ...brief, [key]: v.replace(/\n/g, ' ') || undefined });
    onChange(Object.keys(next).length ? next : undefined);
  };
  const filled = BRIEF.filter((f) => brief?.[f.key]?.trim()).length;
  return (
    <section className="se-brief" aria-label="Brief">
      <div className="se-brief-head">
        <span>Brief{filled ? <span className="num"> · {filled}/4</span> : null}</span>
        <button type="button" className="ghost small se-brief-ai" disabled={x.busy || !!x.claudeOff} onClick={() => x.brief(id)}
          title={x.claudeOff ?? (filled === 4 ? 'Claude writes a new brief: Undo brings yours back' : filled ? 'Claude fills the empty lines and keeps yours' : 'Claude writes the brief from the map')}>
          <AiIcon size={13} /> {asking ? 'Claude is writing…' : filled === 4 ? 'Rewrite with Claude' : filled ? 'Fill the rest with Claude' : 'Fill with Claude'}
        </button>
      </div>
      {x.fail?.at === `brief:${id}` && <Failed message={x.fail.message} busy={x.busy} onRetry={() => x.brief(id)} onDismiss={x.dismissFail} />}
      {BRIEF.map((f) => (
        <div key={f.key} className="se-brief-row">
          <span className="se-brief-name" aria-hidden="true">{f.name}</span>
          <AutoText className="se-brief-field" value={brief?.[f.key] ?? ''} placeholder={f.hint} label={f.name} onChange={(v) => set(f.key, v)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const next = e.currentTarget.closest('.se-brief-row')?.nextElementSibling?.querySelector('textarea');
              if (next) next.focus(); else onDone();
            }} />
        </div>
      ))}
    </section>
  );
}

/** How to do it: one line per step. Every piece has one, so it waits folded until asked for, with its count once it has lines. */
function Todo({ id, list, onChange }: { id: string; list?: string[]; onChange: (l: string[] | undefined) => void }) {
  const x = useContext(EditorContext)!;
  const filled = list?.filter((l) => l.trim()).length ?? 0;
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false); // opened by hand while empty: the first line takes the cursor
  const busy = x.todoBusy === id;
  return (
    <section className="se-todo">
      <button className="se-fold" aria-expanded={open} onClick={() => { setOpen(!open); setAsked(!open && !filled); }}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} How to do it{filled ? <span className="num"> · {filled}</span> : null}
      </button>
      {open && <>
        <Lines list={list} onChange={onChange} name="How to do it" placeholder="First thing to do: Enter adds the next" max={10} len={300} focus={asked} />
        <button className="ghost small" disabled={x.busy || !!x.claudeOff} title={x.claudeOff ?? undefined} onClick={() => x.todo(id)}>
          <AiIcon size={13} /> {busy ? 'Claude is writing…' : filled ? 'Rewrite them with Claude' : 'Write them with Claude'}
        </button>
        {x.fail?.at === `todo:${id}` && <Failed message={x.fail.message} busy={x.busy} onRetry={() => x.todo(id)} onDismiss={x.dismissFail} />}
      </>}
    </section>
  );
}

// What usually fires on these pieces: real event names to start from, one tap each. Never a number.
const FIRE_IDEAS = {
  thanks: ['Meta Pixel: Lead', 'Google Ads: conversion', 'CRM: save the contact', 'Email sequence starts'],
  form: ['Meta Pixel: Lead', 'CRM: save the contact', 'Email sequence starts', 'Notify the team'],
  payment: ['Meta Pixel: Purchase', 'Google Ads: conversion', 'CRM: mark as customer', 'Receipt email sent'],
  booking: ['Meta Pixel: Schedule', 'Google Ads: conversion', 'CRM: save the booking', 'Reminder emails start'],
};
/** The suggestions for a piece: a form, a payment, a booking, or a page that thanks or confirms. */
export const fireIdeas = (d: StepData): string[] =>
  d.kind === 'form' || d.kind === 'payment' || d.kind === 'booking' ? FIRE_IDEAS[d.kind]
    : d.kind === 'page' && /thank|confirm|grazie|conferma/i.test(`${d.page?.kind ?? ''} ${d.label}`) ? FIRE_IDEAS.thanks : [];

/**
 * What fires here: what is tracked or triggered when someone gets to this piece (a pixel event, a conversion, a contact
 * saved, a sequence started). A note for whoever builds it: it changes no simulation number. At most 8 lines of 80 characters.
 */
export function Fires({ data: d, open: startOpen = false, onChange }: { data: StepData; open?: boolean; onChange: (l: string[] | undefined) => void }) {
  const list = d.fires;
  const filled = list?.filter((l) => l.trim()).length ?? 0;
  const [open, setOpen] = useState(startOpen);
  const [asked, setAsked] = useState(false);
  const ideas = fireIdeas(d).filter((x) => !list?.includes(x));
  return (
    <section className="se-todo se-fires">
      <button className="se-fold" aria-expanded={open} onClick={() => { setOpen(!open); setAsked(!open && !filled); }}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} <Zap size={12} /> What fires here{filled ? <span className="num"> · {filled}</span> : null}
      </button>
      {open && <>
        <Lines list={list} onChange={onChange} name="What fires here" placeholder="Add what fires here" max={8} len={80} focus={asked} />
        {ideas.length > 0 && (list?.length ?? 0) < 8 && (
          <div className="quick">
            {ideas.map((x) => <button key={x} className="pill link" onClick={() => onChange([...(list ?? []).filter((l) => l.trim()), x])}><Plus size={11} /> {x}</button>)}
          </div>
        )}
      </>}
    </section>
  );
}

/** Comments: always open in the panel; in the Feed folded to their count until opened. */
function CommentsBlock({ id, list, mode, onChange }: { id: string; list: Comment[]; mode: 'feed' | 'panel'; onChange: (l: Comment[]) => void }) {
  const x = useContext(EditorContext)!;
  const [open, setOpen] = useState(mode === 'panel');
  // The sticky notes that sit on this card on the map.
  const stuck = (notesOn(x.nodes).get(id) ?? []).flatMap((nid) => { const n = x.nodes.find((m) => m.id === nid); return n?.type === 'note' ? [n] : []; });
  const total = list.length + stuck.length;
  const body = (
    <>
      {stuck.length > 0 && (
        <ul className="se-stuck" aria-label="Sticky notes on this card">
          {stuck.map((n) => (
            <li key={n.id} style={{ '--n': noteLook(n.data).fill } as CSSProperties}>
              <span className="se-stuck-dot" aria-hidden="true" />
              <span className="se-stuck-text">{n.data.text.trim() || 'An empty sticky note'}</span>
              {mode === 'panel' && <button type="button" className="ghost small" onClick={() => x.go(n.id)}>On the map</button>}
            </li>
          ))}
        </ul>
      )}
      <Comments list={list} onChange={onChange} autoFocus={mode === 'feed' && !total} hasStuck={stuck.length > 0} />
    </>
  );
  if (mode === 'panel') return <section className="d-comments"><h3>Notes {total ? <span className="muted">{total}</span> : null}</h3>{body}</section>;
  return (
    <section className="se-comments" data-step-comments={id}>
      <button className="se-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {total ? `${total} note${total > 1 ? 's' : ''}` : 'Notes'}
      </button>
      {open && body}
    </section>
  );
}

const ago = (at: number) => {
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

/** Comments on a piece: notes for yourself or your team, kept with the map. */
export function Comments({ list, onChange, autoFocus, hasStuck }: { list: Comment[]; onChange: (list: Comment[]) => void; autoFocus?: boolean; hasStuck?: boolean }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (!t) return;
    onChange([...list, { id: crypto.randomUUID().slice(0, 8), text: t, at: Date.now() }]);
    setText('');
  };
  return (
    <section className="comments">
      {!list.length && !hasStuck && <p className="d-empty">No notes yet. Write one here, or press N with this card selected on the map to stick a note on it.</p>}
      {list.map((c) => {
        const a = agentIn(c); // an agent's comment: its mark beside its name (src/agentMarks.tsx); an imported one: muted words, no mark
        return (
        <div key={c.id} className="comment" data-agent={a}>
          <div className="comment-head">{a ? <span className="avatar agent"><AgentMark agent={a} size={12} /></span> : <span className="avatar">{authorLetter(c)}</span>}<b className={c.imported ? 'muted' : undefined}>{authorName(c)}</b><span className="muted">{ago(c.at)}</span>
            <button className="ghost icon small" aria-label="Delete note" onClick={() => onChange(list.filter((y) => y.id !== c.id))}><X size={12} /></button>
          </div>
          <p>{c.text}</p>
        </div>
        );
      })}
      <div className="comment-new">
        <textarea rows={2} value={text} placeholder="Write a note… (Ctrl Enter adds it)" autoFocus={autoFocus} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } }} aria-label="New comment" />
        <button className="primary small" disabled={!text.trim()} onClick={add}>Add note</button>
      </div>
    </section>
  );
}

