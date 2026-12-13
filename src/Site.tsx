import { memo, useEffect, useMemo, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Background, BackgroundVariant, Controls, Handle, Position, ReactFlow, ReactFlowProvider, getNodesBounds, useReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, FilePlus2, ListPlus, Redo2, Sparkles, Square, Trash2, Undo2, X } from 'lucide-react';
import {
  COLORS, SECTION_NAMES, SECTION_TYPES, UTILITY_KINDS, UTILITY_NAMES, siteRoot, treeOrder,
  type Section, type SectionType, type Site, type SitePage, type StepData, type StepNode, type UtilityKind,
} from './model.ts';
import { KindChip } from './nodes.tsx';
import { layout } from './flow.ts';
import { PagePreview } from './Feed.tsx';

/** What the site board shows: whose site, the page open in the panel, and whether the section picker is up. */
export type SiteView = { step: string; page: string | null; picker: boolean };

// ---------- Section mockups: each type drawn with bars, boxes and pills, in greys only ----------
const I = ({ k = 'b', w, h, s }: { k?: string; w?: number | string; h?: number; s?: CSSProperties }) => <i className={k} style={{ width: w, height: h, ...s }} />;
const times = (n: number, f: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => <div key={i} className="mk-cell">{f(i)}</div>);
const MOCKS: Record<SectionType, ReactNode> = {
  hero: <div className="r f"><div className="c f mid"><I k="b t" w="90%" /><I w="70%" /><I w="50%" /><I k="p" w={12} s={{ marginTop: 2 }} /></div><I k="x" w={16} /></div>,
  features: <div className="r f">{times(3, () => <div className="c mid"><I k="x" w={6} h={6} /><I w="100%" /><I w="60%" /></div>)}</div>,
  testimonials: <div className="r f">{times(2, () => <div className="x c pad"><div className="r"><I k="o" w={5} h={5} /><I w="50%" /></div><I w="100%" /><I w="70%" /></div>)}</div>,
  cta: <div className="c f mid ctr"><I k="b t" w="70%" /><I w="45%" /><I k="p" w={18} h={6} /></div>,
  pricing: <div className="r f">{times(3, (i) => <div className={`x c pad${i === 1 ? ' hi' : ''}`}><I w="50%" /><I k="b t" w="70%" /><I w="100%" /><I w="100%" /></div>)}</div>,
  faq: <div className="c f">{times(3, () => <div className="x r pad mid"><I w="60%" /><span className="f" /><I k="b t" w={3} h={3} /></div>)}</div>,
  form: <div className="x c f pad mid"><I k="b t" w="70%" /><I w="45%" /><div className="r"><I k="x f" h={7} /><I k="p" w={14} h={7} /></div></div>,
  video: <div className="x f ctr-grid"><I k="play" /><I k="b bar" /></div>,
  steps: <div className="c f mid"><div className="r mid">{[0, 1, 2].map((i) => <span key={i} className="r mid f">{i > 0 && <I k="line f" />}<I k="o" w={8} h={8} /></span>)}</div><div className="r"><I k="b f" /><I k="b f" /><I k="b f" /></div></div>,
  stats: <div className="r f">{times(3, () => <div className="x c pad mid ctr"><I k="b t" w="60%" h={6} /><I w="80%" /></div>)}</div>,
  comparison: <div className="g3 f">{Array.from({ length: 9 }, (_, i) => <I key={i} k={`x${i % 3 === 2 ? ' hi' : ''}`} />)}</div>,
  'before-after': <div className="r f">{times(2, (i) => <div className={`x c pad${i ? ' hi' : ''}`}><I k={i ? 'b t' : 'b'} w="60%" /><I w="100%" /><I w="70%" /></div>)}</div>,
  'logo-ticker': <div className="c f mid ctr"><I w="40%" /><div className="r">{[0, 1, 2, 3].map((i) => <I key={i} k="x" w={9} h={6} />)}</div></div>,
  gallery: <div className="g3 f">{Array.from({ length: 6 }, (_, i) => <I key={i} k="x" />)}</div>,
  team: <div className="r f mid">{times(4, () => <div className="c mid ctr"><I k="o" w={9} h={9} /><I w="80%" /></div>)}</div>,
  'blog-list': <div className="c f">{times(3, () => <div className="r mid"><I k="x" w={10} h={7} /><div className="c f"><I w="80%" /><I w="50%" /></div></div>)}</div>,
  contact: <div className="r f"><div className="c f mid"><I k="b t" w="70%" /><I w="100%" /><I w="70%" /></div><div className="c f mid"><I k="x" h={6} /><I k="x" h={6} /><I k="p" w="60%" h={5} /></div></div>,
  countdown: <div className="c f mid"><div className="r ctr">{[0, 1, 2, 3].map((i) => <I key={i} k="x" w={10} h={12} />)}</div><div className="r ctr">{[0, 1, 2, 3].map((i) => <I key={i} w={10} />)}</div></div>,
  banner: <div className="c f mid"><div className="x hi r pad mid"><I k="b f" /><I k="p" w={12} /></div></div>,
  footer: <div className="c f end"><I k="line" w="100%" /><div className="r">{times(4, () => <div className="c"><I k="b t" w="70%" /><I w="100%" h={2} /><I w="60%" h={2} /></div>)}</div></div>,
  custom: <div className="c f mid"><I w="100%" /><I w="75%" /><I w="50%" /></div>,
};

/** A section drawn small: what kind of block it is, at a glance. */
export function SectionMock({ type, big }: { type: SectionType; big?: boolean }) {
  const mock = <div className="mk" aria-hidden="true">{MOCKS[type]}</div>;
  return big ? <div className="mk-big">{mock}</div> : mock;
}

// ---------- Standard pages: a short starting outline, never legal advice ----------
const OUTLINE = 'An outline to start from: have the final text checked by whoever handles your legal matters before you publish.';
const UTILITY: Record<UtilityKind, { title: string; sections: Omit<Section, 'id'>[] }> = {
  'not-found': { title: 'Page not found', sections: [{ type: 'hero', title: 'This page does not exist', copy: 'The link may be old or mistyped.', cta: { text: 'Back to the home page' } }] },
  privacy: { title: 'Privacy policy', sections: [
    { type: 'custom', title: 'Who runs this site', copy: `The name and contact details of whoever is responsible for your data. ${OUTLINE}` },
    { type: 'custom', title: 'What data is collected and why', copy: 'What people type in forms, what is measured on visits, and what each is used for.' },
    { type: 'custom', title: 'How long it is kept and who receives it', copy: 'The tools that process the data (email, analytics, payments) and for how long.' },
    { type: 'custom', title: 'Your rights', copy: 'How to see, correct or delete your data, and whom to write to.' },
  ] },
  cookies: { title: 'Cookie policy', sections: [
    { type: 'custom', title: 'What cookies are', copy: `Small files a site stores in the browser. ${OUTLINE}` },
    { type: 'custom', title: 'Which cookies this site uses', copy: 'Each tool that sets cookies, what for, and for how long.' },
    { type: 'custom', title: 'How to change your choice', copy: 'Where to reopen the cookie settings, and how to clear cookies in the browser.' },
  ] },
  terms: { title: 'Terms of use', sections: [
    { type: 'custom', title: 'Who runs this site', copy: `Name and contact details. ${OUTLINE}` },
    { type: 'custom', title: 'Using the site', copy: 'What visitors may and may not do with the site and its content.' },
    { type: 'custom', title: 'Purchases, if you sell here', copy: 'Payments, delivery, cancellations and refunds.' },
    { type: 'custom', title: 'Changes and contact', copy: 'How these terms change and how to reach you.' },
  ] },
};
const newId = () => crypto.randomUUID().slice(0, 8);
function utilityPage(kind: UtilityKind, rootId: string): SitePage {
  const u = UTILITY[kind];
  return { id: newId(), title: u.title, parentId: null, utility: kind,
    sections: u.sections.map((s) => ({ ...s, id: newId(), ...(s.cta && { cta: { ...s.cta, to: rootId } }) })) };
}

// ---------- Page cards on the board: fixed width, one 52px row per section ----------
// The head (top), the tray and the bar (bottom) float over the board: fits leave room for them.
const FIT = { padding: { top: '80px', right: '60px', bottom: '150px', left: '40px' }, maxZoom: 1 } as const;
const READABLE = 0.55; // the journey map's floor for automatic fits
const CARD_W = 264;
const ROW = 52;
const cardHeight = (n: number) => 12 + 40 + 6 + Math.max(1, n) * (ROW + 6) - 6 + 12;
type PageData = { page: SitePage; title: string; root: boolean; chip: StepData };
type PageNode = Node<PageData, 'sitePage'>;

const PageCard = memo(function PageCard({ data, selected }: NodeProps<PageNode>) {
  const { page, title, root, chip } = data;
  return (
    <div className={`card site-card${selected ? ' selected' : ''}`} style={{ '--a': COLORS[chip.color], height: cardHeight(page.sections.length) } as CSSProperties}>
      <Handle id="t" type="target" position={Position.Top} isConnectable={false} />
      <Handle id="b" type="source" position={Position.Bottom} isConnectable={false} />
      <div className="card-head">
        <KindChip kind={root ? chip.kind : 'page'} emoji={root ? chip.emoji : undefined} size={16} />
        <div className="card-name">
          <div className="site-card-title">{title || 'Untitled page'}</div>
          <div className="card-kind">{root ? 'Entry page' : page.kind || 'Page'} · {page.sections.length} section{page.sections.length === 1 ? '' : 's'}</div>
        </div>
      </div>
      {page.sections.length ? page.sections.map((s) => (
        <div key={s.id} className="sec-row">
          <SectionMock type={s.type} />
          <span className="sec-text"><small>{SECTION_NAMES[s.type]}</small><b>{s.title || SECTION_NAMES[s.type]}</b></span>
        </div>
      )) : <div className="sec-row empty">No sections yet</div>}
    </div>
  );
});
const pageTypes = { sitePage: PageCard };

type Props = {
  step: StepNode;
  view: SiteView;
  setView: (v: SiteView) => void;
  onData: (patch: Partial<StepData>) => void;
  onBack: () => void;
  onAsk: (text: string) => Promise<boolean>;
  onStop: () => void;
  busy: boolean;
  askRef: RefObject<HTMLInputElement | null>;
  undo: { can: boolean; run: () => void };
  redo: { can: boolean; run: () => void };
};

export function SiteBoard(props: Props) {
  return <ReactFlowProvider><Board {...props} /></ReactFlowProvider>;
}

function Board({ step, view, setView, onData, onBack, onAsk, onStop, busy, askRef, undo, redo }: Props) {
  const d = step.data;
  // A page card without a site yet opens as one empty page: the first edit saves it.
  const site: Site = d.site ?? { pages: [{ id: 'home', title: d.label, parentId: null, sections: [] }] };
  const root = siteRoot(site)!;
  const titleOf = (p: SitePage) => (p.id === root.id ? d.label : p.title);
  const setPages = (fn: (pages: SitePage[]) => SitePage[]) => onData({ site: { pages: fn(site.pages) } });
  const [openSec, setOpenSec] = useState<string | null>(null);
  const [trayOpen, setTrayOpen] = useState(true);
  const [ask, setAsk] = useState('');
  const rf = useReactFlow();

  const tree = treeOrder(site);
  const { nodes, edges } = useMemo(() => {
    const links = tree.filter((t) => t.page.parentId).map((t) => ({ source: t.page.parentId!, target: t.page.id }));
    const pos = layout(tree.map((t) => ({ id: t.page.id, w: CARD_W, h: cardHeight(t.page.sections.length) })), links, 'TB');
    const nodes: PageNode[] = tree.map(({ page }) => ({
      id: page.id, type: 'sitePage', position: pos[page.id], width: CARD_W, height: cardHeight(page.sections.length),
      selected: view.page === page.id, draggable: false, connectable: false,
      data: { page, title: titleOf(page), root: page.id === root.id, chip: d },
    }));
    const edges: Edge[] = links.map((l) => ({ id: `${l.source}>${l.target}`, ...l, sourceHandle: 'b', targetHandle: 't', type: 'smoothstep', selectable: false, focusable: false }));
    return { nodes, edges };
  }, [site, view.page, d]);
  // Fit the tree when pages or sections come or go; typing inside a page leaves the view alone.
  const shape = tree.map((t) => t.page.sections.length).join();
  // Like the journey map, a fit never shrinks cards below readable: then it shows the page being edited, or the entry page.
  useEffect(() => {
    const t = setTimeout(() => {
      const box = document.querySelector('.site-canvas')?.getBoundingClientRect();
      const all = rf.getNodes();
      const b = all.length ? getNodesBounds(all) : null;
      const readable = !box || !b || Math.min((box.width - 100) / b.width, (box.height - 230) / b.height) >= READABLE;
      const focus = all.find((n) => n.id === view.page) ?? all.find((n) => n.id === root.id);
      rf.fitView({ ...FIT, duration: 300, ...(!readable && focus && { nodes: [{ id: focus.id }] }) });
    }, 40);
    return () => clearTimeout(t);
  }, [shape, rf]);

  const page = site.pages.find((p) => p.id === view.page) ?? null;
  const target = page ?? root;
  const updatePage = (id: string, patch: Partial<SitePage>) => setPages((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const setSections = (id: string, fn: (s: Section[]) => Section[]) => setPages((ps) => ps.map((p) => (p.id === id ? { ...p, sections: fn(p.sections) } : p)));
  const addPage = () => {
    if (site.pages.length >= 60) return;
    const parent = page && !page.utility ? page.id : root.id;
    const id = newId();
    setPages((ps) => [...ps, { id, title: 'New page', parentId: parent, sections: [] }]);
    setView({ ...view, page: id, picker: false });
  };
  const addSection = (type: SectionType) => {
    if (target.sections.length >= 40) return;
    const id = newId();
    setSections(target.id, (s) => [...s, { id, type, title: SECTION_NAMES[type] }]);
    setOpenSec(id);
    setView({ ...view, page: target.id, picker: false });
  };
  const removePage = (p: SitePage) => {
    setPages((ps) => ps.filter((x) => x.id !== p.id).map((x) => (x.parentId === p.id ? { ...x, parentId: p.parentId ?? root.id } : x)));
    setView({ ...view, page: null });
  };
  const addUtility = (k: UtilityKind) => {
    const p = utilityPage(k, root.id);
    setPages((ps) => [...ps, p]);
    setView({ ...view, page: p.id, picker: false });
  };
  const submit = async () => { const t = ask.trim(); if (t && await onAsk(t)) setAsk(''); };

  return (
    <div className="site-board">
      <div className="site-canvas">
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={pageTypes} fitView fitViewOptions={FIT}
          onNodeClick={(_, n) => setView({ ...view, page: n.id })} onPaneClick={() => setView({ ...view, page: null })}
          nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} deleteKeyCode={null}
          forceColorMode="dark" minZoom={0.1} maxZoom={2} proOptions={{ hideAttribution: true }}>
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.1} color="#2b2b2b" />
          <Controls position="top-right" showInteractive={false} fitViewOptions={FIT} />
        </ReactFlow>

        <div className="site-head">
          <button className="ghost" onClick={onBack}><ArrowLeft size={15} /> Back to the journey</button>
          <span className="site-name">{d.label || 'Untitled page'}</span>
          <span className="num">{site.pages.length} page{site.pages.length === 1 ? '' : 's'}</span>
          <button className="ghost icon small" aria-label="Undo" title="Undo" disabled={!undo.can} onClick={undo.run}><Undo2 size={14} /></button>
          <button className="ghost icon small" aria-label="Redo" title="Redo" disabled={!redo.can} onClick={redo.run}><Redo2 size={14} /></button>
        </div>

        {trayOpen && (
          <div className="site-tray" aria-label="Standard pages">
            <span className="pop-label">Standard pages</span>
            {UTILITY_KINDS.map((k) => {
              const p = site.pages.find((x) => x.utility === k);
              return p
                ? <button key={k} className={`tray-chip${view.page === p.id ? ' on' : ''}`} onClick={() => setView({ ...view, page: p.id, picker: false })}>{UTILITY_NAMES[k]}</button>
                : <button key={k} className="tray-chip missing" title={`Add a ${UTILITY[k].title.toLowerCase()} page`} onClick={() => addUtility(k)}>+ {UTILITY_NAMES[k]}</button>;
            })}
          </div>
        )}

        <form className={`studio site-bar${busy ? ' busy' : ''}`} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <button type="button" className="ghost small" onClick={addPage} title={`Add a page under ${titleOf(page && !page.utility ? page : root)}`}><FilePlus2 size={14} /> Page</button>
          <button type="button" className="ghost small" onClick={() => setView({ ...view, page: target.id, picker: true })} title={`Add a section to ${titleOf(target)}`}><ListPlus size={14} /> Section</button>
          <button type="button" className={`ghost small${trayOpen ? ' on' : ''}`} aria-pressed={trayOpen} onClick={() => setTrayOpen(!trayOpen)}>Standard pages</button>
          <span className="bar-sep" />
          <Sparkles size={16} className="studio-icon" />
          <input ref={askRef} value={ask} onChange={(e) => setAsk(e.target.value)} disabled={busy} aria-label="Ask Claude to plan the site"
            placeholder={busy ? 'Claude is planning the site…' : 'Describe the site and Claude plans its pages and sections'} />
          {busy
            ? <button type="button" className="send" onClick={onStop} aria-label="Stop"><Square size={14} /></button>
            : <button type="submit" className="send" aria-label="Send"><ArrowRight size={16} /></button>}
        </form>
      </div>

      {page && (
        <aside className="detail site-detail" aria-label="Page details">
          <div className="d-head">
            <span className="d-kind" style={{ '--a': COLORS[d.color] } as CSSProperties}>
              <KindChip kind={page.id === root.id ? d.kind : 'page'} size={17} />
              <span className="kind">{page.id === root.id ? 'Entry page' : page.utility ? 'Standard page' : 'Page'}</span>
            </span>
            <span className="spacer" />
            <button className="ghost icon" onClick={() => setView({ ...view, page: null })} aria-label="Close page details"><X size={16} /></button>
          </div>
          <div className="d-body-scroll">
            <textarea className="d-title" rows={1} value={titleOf(page)} aria-label="Page title"
              onChange={(e) => (page.id === root.id
                ? onData({ label: e.target.value, site: { pages: site.pages.map((p) => (p.id === root.id ? { ...p, title: e.target.value } : p)) } })
                : updatePage(page.id, { title: e.target.value }))} />
            <section className="site-fields">
              {!page.utility && <label>Kind<input value={page.kind ?? ''} placeholder="landing, about, pricing, contact…" onChange={(e) => updatePage(page.id, { kind: e.target.value || undefined })} /></label>}
              <label>Goal<input value={page.goal ?? ''} placeholder="What this page must get done" onChange={(e) => updatePage(page.id, { goal: e.target.value || undefined })} /></label>
              {(() => {
                const url = page.id === root.id ? d.url : page.url;
                const set = (v: string) => (page.id === root.id ? onData({ url: v || undefined }) : updatePage(page.id, { url: v || undefined }));
                return (
                  <label>Live address
                    <input type="url" value={url ?? ''} placeholder="https://… the page, once it is online" onChange={(e) => set(e.target.value.trim())} />
                    {url && /^https?:\/\/\S{3,}/.test(url) && <PagePreview url={url} />}
                  </label>
                );
              })()}
            </section>
            <section>
              <h3>Sections <span className="muted">{page.sections.length || ''}</span></h3>
              {!page.sections.length && <p className="d-empty">No sections yet. Add the blocks of this page, top to bottom.</p>}
              {page.sections.map((s, i) => (
                <SectionEditor key={s.id} s={s} first={i === 0} last={i === page.sections.length - 1} open={openSec === s.id}
                  pages={[...tree.map((t) => t.page), ...site.pages.filter((p) => p.utility)]} titleOf={titleOf}
                  onOpen={() => setOpenSec(openSec === s.id ? null : s.id)}
                  onChange={(patch) => setSections(page.id, (list) => list.map((x) => (x.id === s.id ? { ...x, ...patch } : x)))}
                  onMove={(dir) => setSections(page.id, (list) => { const l = [...list]; [l[i], l[i + dir]] = [l[i + dir], l[i]]; return l; })}
                  onRemove={() => setSections(page.id, (list) => list.filter((x) => x.id !== s.id))} />
              ))}
              <button className="ghost" disabled={page.sections.length >= 40} onClick={() => setView({ ...view, picker: true })}><ListPlus size={14} /> Add a section</button>
            </section>
          </div>
          <div className="d-foot">
            {page.id === root.id
              ? <span className="d-empty">The page of the journey card.</span>
              : <><span className="spacer" /><button className="ghost danger" onClick={() => removePage(page)}><Trash2 size={14} /> Delete page</button></>}
          </div>
        </aside>
      )}

      {view.picker && (
        <div className="modal-back" onClick={() => setView({ ...view, picker: false })}>
          <div className="modal wide site-picker" role="dialog" aria-modal="true" aria-labelledby="picker-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="picker-title">Add a section to {titleOf(target) || 'this page'}<span className="spacer" />
              <button className="ghost icon small" aria-label="Close" onClick={() => setView({ ...view, picker: false })}><X size={15} /></button></h2>
            <div className="picker-grid">
              {SECTION_TYPES.map((t, i) => (
                <button key={t} className="picker-tile" autoFocus={i === 0} onClick={() => addSection(t)}>
                  <SectionMock type={t} big /><span>{SECTION_NAMES[t]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** One section in the panel: a row with its mockup, opening to type, title, copy, visual notes and button. */
function SectionEditor({ s, first, last, open, pages, titleOf, onOpen, onChange, onMove, onRemove }: {
  s: Section; first: boolean; last: boolean; open: boolean; pages: SitePage[]; titleOf: (p: SitePage) => string;
  onOpen: () => void; onChange: (patch: Partial<Section>) => void; onMove: (dir: 1 | -1) => void; onRemove: () => void;
}) {
  const to = s.cta?.to ?? '';
  const isUrl = to.startsWith('http');
  const setCta = (patch: { text?: string; to?: string }) => {
    const next = { text: s.cta?.text ?? '', ...s.cta, ...patch };
    onChange({ cta: next.text || next.to ? next : undefined });
  };
  return (
    <div className={`sec-edit${open ? ' open' : ''}`}>
      <div className="sec-edit-head">
        <button className="sec-edit-toggle" aria-expanded={open} onClick={onOpen}>
          <SectionMock type={s.type} />
          <span className="sec-text"><small>{SECTION_NAMES[s.type]}</small><b>{s.title || SECTION_NAMES[s.type]}</b></span>
        </button>
        <button className="ghost icon small" aria-label="Move up" disabled={first} onClick={() => onMove(-1)}><ArrowUp size={13} /></button>
        <button className="ghost icon small" aria-label="Move down" disabled={last} onClick={() => onMove(1)}><ArrowDown size={13} /></button>
        <button className="ghost icon small" aria-label={`Remove ${s.title || SECTION_NAMES[s.type]}`} onClick={onRemove}><X size={13} /></button>
      </div>
      {open && (
        <div className="sec-fields">
          <label>Type
            <select value={s.type} onChange={(e) => onChange({ type: e.target.value as SectionType })}>
              {SECTION_TYPES.map((t) => <option key={t} value={t}>{SECTION_NAMES[t]}</option>)}
            </select>
          </label>
          <label>Title<input value={s.title} onChange={(e) => onChange({ title: e.target.value })} /></label>
          <label>Copy<textarea rows={4} value={s.copy ?? ''} placeholder="The words of this block" onChange={(e) => onChange({ copy: e.target.value || undefined })} /></label>
          <label>Visual notes<textarea rows={2} value={s.visual ?? ''} placeholder="Image, layout, style" onChange={(e) => onChange({ visual: e.target.value || undefined })} /></label>
          <div className="grid2">
            <label>Button<input value={s.cta?.text ?? ''} placeholder="Button text" onChange={(e) => setCta({ text: e.target.value })} /></label>
            <label>Goes to
              <select value={isUrl ? 'url' : to} onChange={(e) => setCta({ to: e.target.value === 'url' ? 'https://' : e.target.value || undefined })}>
                <option value="">Nowhere yet</option>
                {pages.map((p) => <option key={p.id} value={p.id}>{titleOf(p) || 'Untitled page'}</option>)}
                <option value="url">A web address…</option>
              </select>
            </label>
          </div>
          {isUrl && <input type="url" value={to} aria-label="Button address" placeholder="https://…" onChange={(e) => setCta({ to: e.target.value.trim() || undefined })} />}
        </div>
      )}
    </div>
  );
}
