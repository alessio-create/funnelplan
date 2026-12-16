// "Start from a website": an address, whose site it is, what its pages prove (each finding with its proof), the ticks,
// then a new map (src/fromSite.ts). Reading a site needs the local server (POST /api/scan in server/bridge.ts).
import { useEffect, useRef, useState } from 'react';
import { Globe } from 'lucide-react';
import { asModal } from './Bar.tsx';
import { AiIcon } from './claudeMark.tsx';
import { BRIEF_FIELDS, GROUPS, RIVALS, domainOf, groupOf, keepBrief, placeOf, readBrief, siteMap, tickedFirst, type Brief, type Whose } from './fromSite.ts';
import type { MapDoc } from './model.ts';
import type { Scan } from './scan.ts';

type State = { at: 'ask' } | { at: 'reading'; since: number } | { at: 'failed'; error: string } | { at: 'read'; scan: Scan };
const HOSTED = 'Reading a website needs Funnelplan running on your computer.';

/** POST /api/scan: the scan, or a plain error. A copy with no local server answers no JSON: then it says what is needed. */
async function readSite(url: string, signal: AbortSignal): Promise<Scan> {
  let res: Response;
  try {
    res = await fetch('/api/scan', { method: 'POST', headers: { 'content-type': 'application/json', 'x-sitemap-studio': '1' }, body: JSON.stringify({ url }), signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new Error('The request did not go through. Is Funnelplan still running?');
  }
  const body = (res.headers.get('content-type') ?? '').includes('json') ? await res.json().catch(() => null) : null;
  if (!body) throw new Error(HOSTED);
  if (!res.ok || body.error) throw new Error(body.error ?? `The site could not be read (${res.status}).`);
  return body as Scan;
}

/**
 * onStrategy: "Draw a strategy with Claude", from the scan, the ticks and the brief (strategyPrompt in fromSite.ts): the
 * button opens a second step, the brief, kept in this browser per site and filled in again next time. claudeOff: why
 * Claude cannot run now, said beside the button it turns off; null when it can. For your site or a client's, the brief
 * takes up to two competitors: they are read when the strategy is drawn, and passed as `rivals`.
 */
export function SiteScanDialog({ hosted, claudeOff, onClose, onBuild, onStrategy }: {
  hosted: boolean; claudeOff: string | null; onClose: () => void; onBuild: (d: MapDoc) => void;
  onStrategy: (scan: Scan, picked: string[], whose: Whose, brief: Brief, rivals: Scan[]) => void;
}) {
  const [url, setUrl] = useState('');
  const [whose, setWhose] = useState<Whose>('mine');
  const [state, setState] = useState<State>({ at: 'ask' });
  const [picked, setPicked] = useState<string[]>([]);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [briefOpen, setBriefOpen] = useState(false);
  // Reading the competitors, after Draw the strategy: since when, or why it failed.
  const [rivalRead, setRivalRead] = useState<{ since: number } | { error: string } | null>(null);
  const [, tick] = useState(0);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  // The progress line counts the seconds while a site is read.
  const rivalsBusy = !!rivalRead && 'since' in rivalRead;
  const counting = state.at === 'reading' || rivalsBusy;
  useEffect(() => {
    if (!counting) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [counting]);

  const read = async () => {
    if (!url.trim()) return;
    stop.current?.abort();
    const ctrl = new AbortController();
    stop.current = ctrl;
    setState({ at: 'reading', since: Date.now() });
    try {
      const scan = await readSite(url.trim(), ctrl.signal);
      setPicked(tickedFirst(scan.findings));
      setBrief(readBrief(localStorage, scan.site, scan.questions));
      setBriefOpen(false);
      setState({ at: 'read', scan });
    } catch (e) {
      if (!ctrl.signal.aborted) setState({ at: 'failed', error: e instanceof Error ? e.message : 'The site could not be read.' });
    }
  };
  const flip = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const scan = state.at === 'read' ? state.scan : null;
  // Every change is kept at once: a brief typed and then cancelled is there next time.
  const edit = (b: Brief) => { setBrief(b); if (scan) keepBrief(localStorage, scan.site, b); };
  const said = scan && briefOpen ? brief : null;
  const busy = state.at === 'reading';
  // Draw the strategy: the competitors typed are read first (side by side); one that cannot be read stops it, said why.
  const draw = async (scan: Scan, said: Brief) => {
    const addrs = whose === 'competitor' ? [] : said.rivals.map((r) => r.trim()).filter(Boolean);
    if (!addrs.length) return onStrategy(scan, picked, whose, said, []);
    stop.current?.abort();
    const ctrl = new AbortController();
    stop.current = ctrl;
    setRivalRead({ since: Date.now() });
    const got = await Promise.allSettled(addrs.map((a) => readSite(a, ctrl.signal)));
    if (ctrl.signal.aborted) return;
    const bad = got.findIndex((g) => g.status === 'rejected');
    if (bad >= 0) {
      const why = (got[bad] as PromiseRejectedResult).reason;
      return setRivalRead({ error: `${addrs[bad]}: ${why instanceof Error ? why.message : 'the site could not be read.'}` });
    }
    setRivalRead(null);
    onStrategy(scan, picked, whose, said, got.map((g) => (g as PromiseFulfilledResult<Scan>).value));
  };
  const host = (() => { try { return domainOf(/^[a-z][a-z0-9+.-]*:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`); } catch { return url.trim(); } })();

  return (
    <dialog ref={asModal} className="modal-back" aria-label="Start from a website" onClose={onClose} onClick={onClose}>
      <form className="modal wide scan" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (said) return; if (scan) onBuild(siteMap(scan, picked, whose)); else if (!busy && !hosted) read(); }}>
        {scan && said ? <>
        <h2><AiIcon size={18} /> {whose === 'competitor' ? 'Your business' : whose === 'client' ? "The client's brief" : 'The brief'}</h2>
        <p>{whose === 'competitor' ? `About your own business: the strategy is how to win against ${domainOf(scan.site)}. ` : whose === 'client' ? 'What the client tells you about their business. ' : ''}What you write here is what a website cannot prove. Claude builds on it and never contradicts it. Leave blank what you do not know.</p>
        <div className="scan-body">
          <div className="scan-group">
            {BRIEF_FIELDS.map(([k, label, hint], i) => (
              <label key={k} className="brief-field">{label}
                <textarea rows={1} autoFocus={i === 0} value={said[k]} placeholder={hint} onChange={(e) => edit({ ...said, [k]: e.target.value })} />
              </label>
            ))}
          </div>
          {scan.questions.length > 0 && <div className="scan-group">
            <div className="scan-legend">What the site cannot show</div>
            {scan.questions.map((q) => (
              <label key={q} className="brief-field">{q}
                <textarea rows={1} value={said.answers[q] ?? ''} placeholder="Your answer, or leave it blank" onChange={(e) => edit({ ...said, answers: { ...said.answers, [q]: e.target.value } })} />
              </label>
            ))}
            <small className="scan-hint">A question left blank becomes a sticky note beside the map.</small>
          </div>}
          {whose !== 'competitor' && <div className="scan-group">
            <div className="scan-legend">Compare with competitors</div>
            {Array.from({ length: RIVALS }, (_, i) => (
              <input key={i} type="text" inputMode="url" className="rival" value={said.rivals[i] ?? ''} placeholder="competitor.com" aria-label={`Competitor ${i + 1}`} disabled={rivalsBusy}
                onChange={(e) => { const r = [...said.rivals]; r[i] = e.target.value; edit({ ...said, rivals: r }); setRivalRead(null); }} />
            ))}
            <small className="scan-hint">Each is read like this site. The map gets a note of what they have that {whose === 'client' ? 'the client lacks' : 'you lack'}, and the proposals name them.</small>
          </div>}
        </div>
        {rivalRead && 'since' in rivalRead && <p className="scan-progress mono" role="status">Reading the competitors ·{Math.round((Date.now() - rivalRead.since) / 1000)} s</p>}
        {rivalRead && 'error' in rivalRead && <div className="scan-error" role="alert"><span>{rivalRead.error}</span></div>}
        {claudeOff && <p className="scan-hint">{claudeOff}</p>}
        <div className="row">
          <button type="button" className="ghost" onClick={() => { stop.current?.abort(); setRivalRead(null); setBriefOpen(false); }}>Back</button>
          <span className="spacer" />
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="claude-btn" disabled={!!claudeOff || rivalsBusy} title={claudeOff ?? undefined} onClick={() => draw(scan, said)}>
            <AiIcon size={15} /> {rivalsBusy ? 'Reading…' : 'Draw the strategy'}
          </button>
        </div>
        </> : <>
        <h2><Globe size={18} /> Start from a website</h2>
        <p>Funnelplan reads the site's own pages and lists what they prove, each with its proof. Tick what to keep: only that becomes a card. What a website cannot show becomes a question beside the map.</p>
        <div className="scan-ask">
          <input autoFocus type="text" inputMode="url" value={url} placeholder="example.com" aria-label="Website address" disabled={busy || hosted}
            onChange={(e) => { setUrl(e.target.value); if (state.at !== 'reading') setState({ at: 'ask' }); }} />
          <div className="seg" role="radiogroup" aria-label="Whose site">
            {([['mine', 'Yours'], ['client', "A client's"], ['competitor', 'A competitor']] as const).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={whose === v} className={whose === v ? 'on' : ''} onClick={() => setWhose(v)}>{label}</button>
            ))}
          </div>
        </div>
        {hosted && <p className="scan-note">{HOSTED}</p>}
        {busy && <p className="scan-progress mono" role="status">Reading {host}: home page, sitemap, the pages that matter ·{Math.round((Date.now() - state.since) / 1000)} s</p>}
        {state.at === 'failed' && (
          <div className="scan-error" role="alert"><span>{state.error}</span><button type="button" className="ghost small" onClick={read}>Try again</button></div>
        )}
        {scan && (
          <div className="scan-body">
            {scan.limits.length > 0 && <ul className="scan-limits">{scan.limits.map((l) => <li key={l}>{l}</li>)}</ul>}
            {!scan.findings.length && <p>No channel, form, booking, chat, shop or tag was found on the pages read.</p>}
            {GROUPS.map(([g, title]) => {
              const rows = scan.findings.filter((f) => groupOf(f) === g);
              return rows.length > 0 && (
                <fieldset key={g} className="scan-group">
                  <legend>{title}</legend>
                  {rows.map((f) => (
                    <label key={f.id} className="scan-row">
                      <input type="checkbox" checked={picked.includes(f.id)} onChange={() => flip(f.id)} />
                      <span className="scan-what">
                        <b>{f.label}</b>
                        <code className="scan-proof">{f.proof}</code>
                        <small>seen on {f.pages.length} page{f.pages.length === 1 ? '' : 's'} · first on {placeOf(f.where, scan.site)}</small>
                      </span>
                    </label>
                  ))}
                </fieldset>
              );
            })}
            {scan.questions.length > 0 && <div className="scan-group">
              <div className="scan-legend">What the site cannot show</div>
              <ul className="scan-questions">{scan.questions.map((q) => <li key={q}>{q}</li>)}</ul>
              <small className="scan-hint">Each one becomes a sticky note beside the map.</small>
            </div>}
          </div>
        )}
        {scan && <p className="scan-hint">{claudeOff ?? 'Build the map keeps only what the site proves. Draw a strategy with Claude first asks what you know about the business, then adds the missing steps of the funnel: marked Said when you told it they exist, Proposed when they are new.'}</p>}
        <div className="row">
          <span className="spacer" />
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          {scan && (
            <button type="button" className="claude-btn" disabled={!!claudeOff} title={claudeOff ?? undefined} onClick={() => setBriefOpen(true)}>
              <AiIcon size={15} /> Draw a strategy with Claude
            </button>
          )}
          {scan
            ? <button type="submit" className="primary">Build the map</button>
            : <button type="submit" className="primary" disabled={busy || hosted || !url.trim()}>{busy ? 'Reading…' : 'Read site'}</button>}
        </div>
        </>}
      </form>
    </dialog>
  );
}
