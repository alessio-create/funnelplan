import { useContext, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, RotateCcw, Square, Undo2, X } from 'lucide-react';
import { ChatIcon, ClaudeMark } from './claudeMark.tsx';
import { FIELDS, type Kind } from './model.ts';
import { parseDraft, previewText, type ChatTurn } from './studio.ts';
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

type Props = {
  turns: ChatTurn[];
  /** What is typed and not sent yet: kept by the app, so it survives a look at the Step tab. */
  text: string; onText: (t: string) => void;
  /** Claude is at work, here or elsewhere: nothing new can be sent. */
  busy: boolean;
  /** Claude is answering here: how much has streamed so far. */
  working: { chars: number } | null;
  /** Claude is busy with something started elsewhere (a step's own Write, a new map): its status line. */
  elsewhere: string | null;
  /** The card the chat is about: the one selected on the map, or the page open on the site board. */
  about: { id: string; label: string } | null; onAboutClear: () => void;
  placeholder: string; intro: string; starters: Starter[];
  /** How many steps have no content: "Write every empty step" asks before it writes them. */
  emptySteps: number;
  claude: { on: boolean; state: { connected: boolean; version?: string } | null; toggle: (on: boolean) => void };
  /** A hosted copy has no Claude: where its page says how to run the app. */
  hostedLink: string | null;
  /** The map's history mark now: a change can be undone from its card while its own mark is still this one. */
  mark: number; undoKeys: string;
  /**
   * The mark the undo history starts from. A change with an older mark is out of its reach (the page was loaded again,
   * another map was opened in between). Not given: when this page loaded, which is where the marks of a visit start.
   */
  since?: number;
  /** Changes when the message field should take the cursor. */
  focusAt: number;
  onSend: (text: string) => void; onStop: () => void; onRetry: (turn: string) => void; onUndo: (turn: string) => void;
  onKeep: (turn: string, i: number) => void; onDiscard: (turn: string) => void; onClear: () => void; onWriteAll: () => void;
  onShow: (step: string) => void;
};

/**
 * One text Claude wrote for a step, as it will sit on the step: an email's subject and preview line, an ad's headline
 * and button under their names (the step's own fields), then the body. Any other step shows its text as it is.
 */
function DraftText({ kind, text }: { kind: Kind; text: string }) {
  const got = FIELDS[kind] ? parseDraft({ label: '', kind, color: 'gray' }, text) : {};
  const fields = (FIELDS[kind] ?? []).filter((f) => got.fields?.[f.key]);
  if (!fields.length) return <p>{previewText(text) || '…'}</p>;
  return (
    <>
      <dl>{fields.map((f) => <div key={f.key}><dt>{f.name}</dt><dd>{got.fields![f.key]}</dd></div>)}</dl>
      {got.body && <p>{got.body}</p>}
    </>
  );
}

/**
 * The chat with Claude, the right panel's second tab: the thread (your messages in a tonal box, Claude's as plain
 * text under its mark, a card for each change with Undo, one box for each step it wrote), then the message field.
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

  useEffect(() => { const el = thread.current; if (el) el.scrollTop = el.scrollHeight; }, [p.turns, p.working?.chars]);
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, [p.focusAt]);

  const send = () => { const t = p.text.trim(); if (t && !busy && on) { p.onSend(t); p.onText(''); } };
  const start = (s: Starter) => {
    if (s.act === 'fill') { p.onText(s.label); field.current?.focus(); }
    else if (s.act === 'send') p.onSend(s.label);
    else if (p.emptySteps) setConfirm({ text: `Let Claude write ${p.emptySteps} ${p.emptySteps === 1 ? 'piece' : 'pieces, one after another'}? It uses your Claude subscription.`, yes: 'Write them', run: p.onWriteAll });
    else p.onWriteAll();
  };
  const step = (id: string) => { const n = x.nodes.find((m) => m.id === id); return n?.type === 'step' ? n.data : undefined; };

  return (
    <div className="chat">
      <div className="chat-thread" ref={thread} role="log" aria-label="Chat with Claude">
        {p.hostedLink ? (
          <div className="chat-empty">
            <p>Claude draws and writes maps when Sitemap Studio runs on your computer.</p>
            <a className="ghost small" href={p.hostedLink} target="_blank" rel="noreferrer">How to run it</a>
          </div>
        ) : !p.turns.length && (
          <div className="chat-empty">
            <p>{p.intro}</p>
            {p.starters.map((s) => <button key={s.label} className="chat-starter" disabled={busy || !on} onClick={() => start(s)}>{s.label}</button>)}
          </div>
        )}
        {p.turns.map((t) => (t.role === 'you' ? (
          <div key={t.id} className="chat-you">
            {t.about && <small>About {t.about.label}</small>}
            {t.text}
          </div>
        ) : (
          <div key={t.id} className="chat-claude">
            <ChatIcon size={14} className={`chat-mark${t.state === 'working' ? ' pulse' : ''}`} />
            <div className="chat-body">
              {t.text && <p className={`chat-text${t.state === 'error' ? ' err' : ''}`}>{t.text}</p>}
              {t.state === 'working' && (
                <div className="chat-progress" role="status">
                  <span>Claude is working…{p.working?.chars ? ` ${Math.round(p.working.chars / 4)} tokens` : ''}</span>
                  <button className="ghost small" onClick={p.onStop}><Square size={12} /> Stop</button>
                </div>
              )}
              {t.state === 'stopped' && <span className="chat-note">Stopped.</span>}
              {t.state === 'error' && <button className="ghost small chat-retry" disabled={busy} onClick={() => p.onRetry(t.id)}><RotateCcw size={13} /> Try again</button>}
              {t.change && (
                <div className="chat-change">
                  <span>{t.change.summary}</span>
                  {t.change.undo === -1 ? <small>Undone</small>
                    : t.change.undo === p.mark ? <button className="ghost small" onClick={() => p.onUndo(t.id)}><Undo2 size={13} /> Undo</button>
                    : t.change.undo < since ? <small>Part of the map now</small>
                    : <small>Changed since: use {p.undoKeys}</small>}
                </div>
              )}
              {t.draft && (
                <div className="chat-draft" role="region" aria-label="Claude's draft">
                  <div className="chat-draft-head">
                    <button className="chat-for" onClick={() => p.onShow(t.draft!.id)} title="Show this step">For <b>{step(t.draft.id)?.label.replace(/\s+/g, ' ') ?? 'a step'}</b></button>
                    <span>{t.draft.texts.length > 1 ? `${t.draft.texts.length} variants: keep one` : 'A draft: nothing changes until you keep it'}</span>
                  </div>
                  {t.draft.texts.map((text, i) => (
                    <div key={i} className="chat-draft-text">
                      <DraftText kind={step(t.draft!.id)?.kind ?? 'task'} text={text} />
                      {t.draft!.texts.length > 1 && <button className="ghost small" onClick={() => p.onKeep(t.id, i)}><Check size={13} /> Keep this one</button>}
                    </div>
                  ))}
                  <div className="chat-draft-actions">
                    {t.draft.texts.length === 1 && <button className="primary small" onClick={() => p.onKeep(t.id, 0)}><Check size={13} /> Keep</button>}
                    <button className="ghost small" onClick={() => p.onDiscard(t.id)}><X size={13} /> Discard</button>
                    <button className="ghost small" disabled={busy} onClick={() => p.onRetry(t.id)}><RotateCcw size={13} /> Try again</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )))}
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
          {p.about && (
            <span className="chat-about">
              <span>About: <b>{p.about.label}</b></span>
              <button type="button" aria-label={`Stop talking about ${p.about.label}`} onClick={p.onAboutClear}><X size={12} /></button>
            </span>
          )}
          <textarea ref={field} rows={1} value={p.text} disabled={!on} placeholder={on ? p.placeholder : 'Claude is off: turn it on to chat'} aria-label="Message to Claude"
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
            {busy
              ? <button type="button" className="send" onClick={p.onStop} aria-label="Stop"><Square size={14} /></button>
              : <button type="submit" className="send" disabled={!p.text.trim() || !on} aria-label="Send"><ArrowRight size={16} /></button>}
          </div>
        </form>
      )}
    </div>
  );
}
