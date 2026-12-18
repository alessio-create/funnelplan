import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, Copy, CornerDownLeft, PenLine, RotateCcw, Square, Undo2, X } from 'lucide-react';
import { ChatIcon, ClaudeMark } from './claudeMark.tsx';
import { FIELDS, type Kind } from './model.ts';
import { GUIDE, parseDraft, type ChatTurn } from './studio.ts';
import { blocksOf, spansOf, tookText, type DrawProgress } from './chatText.ts';
import { EditorContext } from './StepEditor.tsx';

export type PanelTab = 'step' | 'claude';

/** The two tabs at the top of the right panel: what is selected (a step on the map, a page on the site board) and the chat. */
export function PanelTabs({ tab, first, onTab, onClose, closeLabel }: { tab: PanelTab; first: string; onTab: (t: PanelTab) => void; onClose: () => void; closeLabel: string }) {
  return (
    <div className="d-tabs">
      <div className="tabs" role="tablist" aria-label="Panel">
        {first && <button role="tab" aria-selected={tab === 'step'} className={tab === 'step' ? 'on' : ''} onClick={() => onTab('step')}>{first}</button>}
        <button role="tab" aria-selected={tab === 'claude'} className={tab === 'claude' ? 'on' : ''} onClick={() => onTab('claude')}><ChatIcon size={13} /> Chat</button>
      </div>
      <span className="spacer" />
      <button className="ghost icon" onClick={onClose} aria-label={closeLabel}><X size={16} /></button>
    </div>
  );
}

/**
 * The "Chat" pill at the bottom right of a board: it opens the chat in the right panel. While Claude works with
 * the panel closed (a step being written, a map being drawn) it says so instead, with Stop.
 */
export function AskPill({ busy, keyHint, onOpen, onStop }: { busy: string | null; keyHint: boolean; onOpen: () => void; onStop: () => void }) {
  if (busy) {
    return (
      <div className="studio docked busy" role="status">
        <ChatIcon size={17} className="studio-icon" />
        <button type="button" className="ask-status" onClick={onOpen} title="Open the chat">{busy}</button>
        <button type="button" className="send" onClick={onStop} aria-label="Stop"><Square size={14} /></button>
      </div>
    );
  }
  return (
    <button type="button" className="studio docked folded" onClick={onOpen} aria-keyshortcuts="/">
      <ChatIcon size={17} className="studio-icon" /><span className="ask-label">Chat</span>{keyHint && <kbd>/</kbd>}
    </button>
  );
}

export type Starter = { label: string; act: 'send' | 'fill' | 'writeAll' };
/** The quick ways to rework a draft, each sent as a message of its own. */
export type Refine = 'shorter' | 'angle' | 'variants';
const REFINES: [Refine, string][] = [['shorter', 'Shorter'], ['angle', 'Another angle'], ['variants', '3 variants']];

type Props = {
  turns: ChatTurn[];
  /** What is typed and not sent yet: kept by the app, so it survives a look at the Step tab. */
  text: string; onText: (t: string) => void;
  /** Claude is at work, here or elsewhere: what is sent now waits in the queue. */
  busy: boolean;
  /** Claude is answering here: how much has streamed so far, and what it is doing. */
  working: { chars: number; phase: string } | null;
  /** Claude is busy with something started elsewhere (a step's own Write, a new map): its status line. */
  elsewhere: string | null;
  /** The card the chat is about: the one selected on the map, or the page open on the site board. */
  about: { id: string; label: string } | null; onAboutClear: () => void;
  placeholder: string; intro: string; starters: Starter[];
  /** How many steps have no content: "Write every empty step" asks before it writes them. */
  emptySteps: number;
  claude: { on: boolean; state: { connected: boolean; version?: string } | null; toggle: (on: boolean) => void; recheck: () => void };
  /** A hosted copy has no Claude: where its page says how to run the app. */
  hostedLink: string | null;
  /** Where the docs say how to connect Claude Code, for the card shown while it is not found. */
  setupLink: string;
  /** The map's history mark now: a change can be undone from its card while its own mark is still this one. */
  mark: number; undoKeys: string;
  /**
   * The mark the undo history starts from. A change with an older mark is out of its reach (the page was loaded again,
   * another map was opened in between). Not given: when this page loaded, which is where the marks of a visit start.
   */
  since?: number;
  /** Changes when the message field should take the cursor. */
  focusAt: number;
  /** Messages written while Claude works: each goes, in order, once it is free. They wait after an error or a Stop. */
  queue: { id: string; text: string }[]; onQueue: (text: string) => void; onUnqueue: (id: string) => void; onSendQueued: (id: string) => void;
  onSend: (text: string) => void; onStop: () => void; onRetry: (turn: string) => void; onUndo: (turn: string) => void;
  onKeep: (turn: string, i: number) => void; onDiscard: (turn: string) => void; onClear: () => void; onWriteAll: () => void;
  onRefine: (turn: string, how: Refine) => void;
  onShow: (step: string) => void;
};

/** A Copy button that says Copied for a moment. */
export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1400); return () => clearTimeout(t); }, [done]);
  return (
    <button type="button" className={`ghost small chat-copy${done ? ' done' : ''}`} aria-label={done ? 'Copied' : label}
      onClick={() => { navigator.clipboard?.writeText(text).then(() => setDone(true), () => {}); }}>
      {done ? <Check size={13} /> : <Copy size={13} />}{done ? 'Copied' : label}
    </button>
  );
}

/**
 * Claude's words as they read: paragraphs, short labels, lists, bold. A bold name that is a card of the map is a link
 * that shows the card.
 */
function Rich({ text, cards, onShow }: { text: string; cards: Map<string, string>; onShow: (id: string) => void }) {
  const line = (l: string, key: number) => (
    <span key={key}>{spansOf(l).map((s, i) => {
      if (i % 2 === 0) return s;
      const id = cards.get(s.replace(/\s+/g, ' ').trim().toLowerCase());
      return id ? <button key={i} type="button" className="chat-ref" onClick={() => onShow(id)} title="Show this card">{s}</button> : <b key={i}>{s}</b>;
    })}</span>
  );
  return (
    <>
      {blocksOf(text).map((b, i): ReactNode => {
        if (b.kind === 'label') return <p key={i} className="chat-label">{line(b.lines[0], 0)}</p>;
        if (b.kind === 'p') return <p key={i}>{b.lines.map((l, j) => [j > 0 && <br key={`b${j}`} />, line(l, j)])}</p>;
        const List = b.kind === 'ol' ? 'ol' : 'ul';
        return <List key={i}>{b.lines.map((l, j) => <li key={j}>{line(l, j)}</li>)}</List>;
      })}
    </>
  );
}

/** A field with its length against what a reader takes in at a glance (amber past it). */
function Count({ n, soft }: { n: number; soft: number }) {
  return <span className={`chat-count${n > soft ? ' over' : ''}`} title={n > soft ? `Over ${soft} characters: it may be cut` : `${soft} characters fit`}>{n}/{soft}</span>;
}

/**
 * One text Claude wrote for a step, shaped like the thing itself: an email as it sits in an inbox (subject, preview line,
 * then the body), an ad with its headline on top and its button under the text. Any other piece reads as formatted text.
 */
function DraftText({ kind, text, cards, onShow }: { kind: Kind; text: string; cards: Map<string, string>; onShow: (id: string) => void }) {
  const got = FIELDS[kind] ? parseDraft({ label: '', kind, color: 'gray' }, text) : {};
  const f = got.fields ?? {};
  const soft = (key: string) => FIELDS[kind]?.find((x) => x.key === key)?.soft ?? 0;
  const body = (got.body ?? text).trim();
  if (kind === 'email' && (f.subject || f.preview)) {
    return (
      <div className="chat-mail">
        <div className="chat-mail-head">
          {f.subject && <div className="chat-mail-subject"><b>{f.subject}</b><Count n={f.subject.length} soft={soft('subject')} /></div>}
          {f.preview && <div className="chat-mail-preview"><span>{f.preview}</span><Count n={f.preview.length} soft={soft('preview')} /></div>}
        </div>
        {body && <div className="chat-rich">{<Rich text={body} cards={cards} onShow={onShow} />}</div>}
      </div>
    );
  }
  if (kind === 'ad' && (f.headline || f.button)) {
    return (
      <div className="chat-ad">
        {body && <div className="chat-rich">{<Rich text={body} cards={cards} onShow={onShow} />}</div>}
        <div className="chat-ad-foot">
          {f.headline && <span className="chat-ad-headline"><b>{f.headline}</b><Count n={f.headline.length} soft={soft('headline')} /></span>}
          {f.button && <span className="chat-ad-button">{f.button}</span>}
        </div>
      </div>
    );
  }
  // A page's blocks open with "## id | type | name": each reads as its name, a label over its lines.
  const shown = body.replace(/^##\s+[^|\n]*\|[^|\n]*\|\s*(.*)$/gm, '\n$1:');
  return <div className="chat-rich">{shown ? <Rich text={shown} cards={cards} onShow={onShow} /> : <p>…</p>}</div>;
}

const wordCount = (s: string) => (s.match(/\S+/g) ?? []).length;
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * Claude drawing a new map, shown under the top bar whatever is open (a view, a board, the panel), until the map opens:
 * a small map whose cards light up in turn, what was asked, and the work as it arrives (the map's name, its steps by name,
 * then the arrows), with the time and a way to stop.
 */
export function DrawingCard({ prompt, progress, from, onStop }: { prompt: string; progress: DrawProgress; from: number; onStop: () => void }) {
  const { name, steps, arrows } = progress;
  const line = arrows ? `Joining the arrows between ${steps.length} steps`
    : steps.length ? `${steps.length} step${steps.length === 1 ? '' : 's'} so far`
    : name ? 'Naming the steps' : 'Reading what you asked';
  return (
    <div className="drawing" role="status" aria-live="polite">
      <div className="drawing-mark" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.18}s` }} />)}</div>
      <div className="drawing-text">
        <b>{name ? <>Drawing <q>{name}</q></> : 'Claude is drawing your map'}</b>
        <span className="drawing-line">{line}<span className="chat-elapsed-sep"> · </span><Elapsed from={from} /></span>
        {steps.length > 0 && <span className="drawing-steps">{steps.slice(-4).join(' · ')}</span>}
        {!name && <span className="drawing-ask">{prompt.length > 90 ? `${prompt.slice(0, 89).trimEnd()}…` : prompt}</span>}
      </div>
      <button type="button" className="ghost small" onClick={onStop}><Square size={12} /> Stop</button>
    </div>
  );
}

/** Seconds since a moment, ticking while it is shown. */
function Elapsed({ from }: { from: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return <span className="chat-elapsed">{tookText(Math.max(0, now - from))}</span>;
}

/**
 * The chat with Claude, the right panel's second tab: the thread (your messages in a tonal box, Claude's as formatted
 * text under its mark, a card for each change with Undo, one card for each step it wrote), then the message field.
 */
export function Chat({ since = performance.timeOrigin, ...p }: Props) {
  const x = useContext(EditorContext)!;
  const thread = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // Asked inside the app, never with the browser's own box.
  const [confirm, setConfirm] = useState<{ text: string; yes: string; run: () => void } | null>(null);
  const { busy } = p;
  const { on, state } = p.claude;
  const tone = on && state?.connected ? ' on' : on && state ? ' off' : '';
  // Claude Code was not found: the chat shows how to connect it instead of prompts that can only fail.
  const missing = on && !!state && !state.connected && !p.hostedLink;
  // The cards of the map by name, so a bold name in an answer can show its card.
  const cards = new Map(x.nodes.flatMap((n) => (n.type === 'step' || n.type === 'decision' ? [[n.data.label.replace(/\s+/g, ' ').trim().toLowerCase(), n.id] as const] : [])));

  useEffect(() => { const el = thread.current; if (el) el.scrollTop = el.scrollHeight; }, [p.turns, p.working?.chars, p.queue.length]);
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, [p.focusAt]);

  // Sent while Claude works, a message waits its turn instead of being refused.
  const send = () => { const t = p.text.trim(); if (!t || !on || missing) return; if (busy) p.onQueue(t); else p.onSend(t); p.onText(''); };
  const start = (s: Starter) => {
    if (s.act === 'fill') { p.onText(s.label); field.current?.focus(); }
    else if (s.act === 'send') p.onSend(s.label);
    else if (p.emptySteps) setConfirm({ text: `Let Claude write ${p.emptySteps} ${p.emptySteps === 1 ? 'piece' : 'pieces, one after another'}? It uses your Claude subscription.`, yes: 'Write them', run: p.onWriteAll });
    else p.onWriteAll();
  };
  const step = (id: string) => { const n = x.nodes.find((m) => m.id === id); return n?.type === 'step' ? n.data : undefined; };
  const last = p.turns[p.turns.length - 1];
  const stalled = !busy && p.queue.length > 0 && last?.role === 'claude' && (last.state === 'error' || last.state === 'stopped');

  return (
    <div className="chat">
      <div className="chat-thread" ref={thread} role="log" aria-label="Chat with Claude">
        {p.hostedLink ? (
          <div className="chat-empty">
            <p>Claude draws and writes maps when Funnelplan runs on your computer.</p>
            <a className="ghost small" href={p.hostedLink} target="_blank" rel="noreferrer">How to run it</a>
          </div>
        ) : !p.turns.length && !missing && (
          <div className="chat-empty">
            <p>{p.intro}</p>
            {p.starters.map((s) => <button key={s.label} className="chat-starter" disabled={busy || !on} onClick={() => start(s)}>{s.label}</button>)}
          </div>
        )}
        {p.turns.map((t) => (t.role === 'you' ? (
          <div key={t.id} className="chat-you" title={clock(t.at)}>
            {t.about && <small>About {t.about.label}</small>}
            {t.text}
          </div>
        ) : (
          <div key={t.id} className="chat-claude">
            <ChatIcon size={14} className={`chat-mark${t.state === 'working' ? ' pulse' : ''}`} />
            <div className="chat-body">
              {t.text && (t.state === 'error'
                ? <p className="chat-text err">{t.text}</p>
                : <div className={`chat-text chat-rich${t.state === 'working' ? ' live' : ''}`}><Rich text={t.text} cards={cards} onShow={p.onShow} /></div>)}
              {t.state === 'working' && (
                <div className="chat-progress" role="status">
                  <span className="chat-phase">{p.working?.phase ?? 'Working'}<span className="chat-dots" aria-hidden="true" /></span>
                  <Elapsed from={t.at} />
                  <button className="ghost small" onClick={p.onStop}><Square size={12} /> Stop</button>
                </div>
              )}
              {t.state === 'stopped' && <span className="chat-note">Stopped.</span>}
              {t.state === 'error' && <button className="ghost small chat-retry" disabled={busy} onClick={() => p.onRetry(t.id)}><RotateCcw size={13} /> Try again</button>}
              {t.change && (
                <div className="chat-change">
                  <Check size={14} className="chat-change-tick" aria-hidden="true" />
                  <span>{t.change.summary}</span>
                  {t.change.undo === -1 ? <small>Undone</small>
                    : t.change.undo === p.mark ? <button className="ghost small" onClick={() => p.onUndo(t.id)}><Undo2 size={13} /> Undo</button>
                    : t.change.undo < since ? <small>Part of the map now</small>
                    : <small>Changed since: use {p.undoKeys}</small>}
                </div>
              )}
              {t.draft && (() => {
                const d = step(t.draft.id);
                const kind = d?.kind ?? 'task';
                const many = t.draft.texts.length > 1;
                return (
                  <div className="chat-draft" role="region" aria-label="Claude's draft">
                    <div className="chat-draft-head">
                      <button className="chat-for" onClick={() => p.onShow(t.draft!.id)} title="Show this step">For <b>{d?.label.replace(/\s+/g, ' ') ?? 'a step'}</b></button>
                      <span>{many ? `${t.draft.texts.length} variants: keep one` : `${wordCount(t.draft.texts[0])} words · nothing changes until you keep it`}</span>
                      {GUIDE[kind] && <span className="chat-guide" title="What Claude wrote it to">Guide: {GUIDE[kind]}</span>}
                    </div>
                    {t.draft.texts.map((text, i) => (
                      <div key={i} className="chat-draft-text">
                        {many && <span className="chat-variant">Variant {i + 1}</span>}
                        <DraftText kind={kind} text={text} cards={cards} onShow={p.onShow} />
                        <div className="chat-draft-row">
                          {many && <button className="ghost small" onClick={() => p.onKeep(t.id, i)}><Check size={13} /> Keep this one</button>}
                          <CopyButton text={text} />
                        </div>
                      </div>
                    ))}
                    <div className="chat-draft-actions">
                      {!many && <button className="primary small" onClick={() => p.onKeep(t.id, 0)}><Check size={13} /> Keep</button>}
                      <button className="ghost small" onClick={() => p.onDiscard(t.id)}><X size={13} /> Discard</button>
                      <span className="chat-refine" role="group" aria-label="Rework it">
                        {REFINES.map(([how, label]) => <button key={how} className="ghost small" disabled={busy} onClick={() => p.onRefine(t.id, how)}>{label}</button>)}
                        <button className="ghost small" disabled={busy} onClick={() => p.onRetry(t.id)} aria-label="Try again"><RotateCcw size={13} /></button>
                      </span>
                    </div>
                  </div>
                );
              })()}
              {t.state === 'done' && (t.text || t.took) && (
                <div className="chat-meta">
                  <span>{clock(t.at)}{t.took ? ` · worked ${tookText(t.took)}` : ''}</span>
                  {t.text && <CopyButton text={t.text} />}
                </div>
              )}
            </div>
          </div>
        )))}
        {missing && (
          <div className="chat-connect" role="note" aria-label="Connect Claude Code">
            <b>Connect Claude Code</b>
            <p>The chat and every Claude button run on Claude Code on this computer, with your Claude subscription. It was not found.</p>
            <ol>
              <li>Install <a href="https://code.claude.com/docs/en/overview" target="_blank" rel="noreferrer">Claude Code</a>.</li>
              <li>Sign in once, in a terminal: <code>claude</code> <CopyButton text="claude" /></li>
              <li>Check again here.</li>
            </ol>
            <div className="chat-connect-row">
              <button type="button" className="primary small" onClick={p.claude.recheck}><RotateCcw size={13} /> Check again</button>
              <a className="ghost small" href={p.setupLink} target="_blank" rel="noreferrer">Getting started</a>
            </div>
          </div>
        )}
      </div>

      {!p.hostedLink && (
        <form className="chat-foot" onSubmit={(e) => { e.preventDefault(); send(); }}>
          {confirm && (
            <div className="chat-confirm" role="alertdialog" aria-label={confirm.text}>
              <span>{confirm.text}</span>
              <button type="button" className="primary small" autoFocus onClick={() => { setConfirm(null); confirm.run(); }}>{confirm.yes}</button>
              <button type="button" className="ghost small" onClick={() => setConfirm(null)}>Cancel</button>
            </div>
          )}
          {p.elsewhere && (
            <div className="chat-progress" role="status">
              <span>{p.elsewhere}</span>
              <button type="button" className="ghost small" onClick={p.onStop}><Square size={12} /> Stop</button>
            </div>
          )}
          {p.queue.length > 0 && (
            <div className="chat-queue" aria-label="Waiting to be sent">
              <span className="chat-queue-head">{stalled ? 'Waiting: the last answer did not finish' : `Next, once Claude is done`}</span>
              {p.queue.map((q) => (
                <div key={q.id} className="chat-queued">
                  <CornerDownLeft size={13} aria-hidden="true" />
                  <span>{q.text}</span>
                  {stalled && <button type="button" className="ghost small" onClick={() => p.onSendQueued(q.id)}>Send</button>}
                  <button type="button" className="ghost icon small" aria-label="Edit it" title="Edit it" onClick={() => { p.onUnqueue(q.id); p.onText(q.text); field.current?.focus(); }}><PenLine size={13} /></button>
                  <button type="button" className="ghost icon small" aria-label="Remove it" title="Remove it" onClick={() => p.onUnqueue(q.id)}><X size={13} /></button>
                </div>
              ))}
            </div>
          )}
          {p.about && (
            <span className="chat-about">
              <span>About: <b>{p.about.label}</b></span>
              <button type="button" aria-label={`Stop talking about ${p.about.label}`} onClick={p.onAboutClear}><X size={12} /></button>
            </span>
          )}
          <textarea ref={field} rows={1} value={p.text} disabled={!on || missing} aria-label="Message to Claude"
            placeholder={!on ? 'Claude is off: turn it on to chat' : missing ? 'Connect Claude Code to chat' : busy ? 'Write the next one: it goes when Claude is done' : p.placeholder}
            onChange={(e) => p.onText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <div className="chat-row">
            <label className={`claude-toggle${tone}`}
              title={state?.connected ? `Connected to Claude through Claude Code ${state.version ?? ''} on this computer, using your subscription` : 'Claude Code was not found on this computer'}>
              <span className="dot" aria-hidden="true" />
              {on && state?.connected && <ClaudeMark size={13} />}
              <span>{!on ? 'Claude off' : !state ? 'Checking…' : state.connected ? 'Claude' : 'Not connected'}</span>
              <input type="checkbox" className="switch" checked={on} onChange={(e) => p.claude.toggle(e.target.checked)} aria-label="Use Claude" />
            </label>
            {p.turns.length > 0 && <button type="button" className="ghost small" disabled={busy} onClick={() => setConfirm({ text: 'Clear this chat? The map stays as it is.', yes: 'Clear', run: p.onClear })}>Clear chat</button>}
            <span className="spacer" />
            {busy && p.text.trim()
              ? <button type="submit" className="send" aria-label="Send when Claude is done" title="Send when Claude is done"><CornerDownLeft size={15} /></button>
              : busy
                ? <button type="button" className="send" onClick={p.onStop} aria-label="Stop"><Square size={14} /></button>
                : <button type="submit" className="send" disabled={!p.text.trim() || !on || missing} aria-label="Send"><ArrowRight size={16} /></button>}
          </div>
        </form>
      )}
    </div>
  );
}
