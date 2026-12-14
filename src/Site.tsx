import { memo, useEffect, useMemo, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Background, BackgroundVariant, Handle, Panel, Position, ReactFlow, ReactFlowProvider, getNodesBounds, useReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Files, Keyboard, ListPlus, Plus, Redo2, Sparkles, Square, Trash2, Undo2, X } from 'lucide-react';
import { BarButton, BarSep, FloatBar, ZoomTools, blurOnBoard, bottomRoom } from './Bar.tsx';
import {
  COLORS, SECTION_NAMES, SECTION_TYPES, UTILITY_KINDS, UTILITY_NAMES, compact, sitePages, treeLinks,
  type AppNode, type Section, type SectionType, type StandardPage, type StepData, type StepNode, type UtilityKind,
} from './model.ts';
import { KINDS, KindChip } from './nodes.tsx';
import { edgeTypes } from './Edge.tsx';
import { layout } from './flow.ts';
import { PagePreview } from './Feed.tsx';
import { Fires } from './StepEditor.tsx';
import {
  FUNNEL_KINDS, INDUSTRIES, INDUSTRY_IDS, PAGE_KINDS, PROJECTS, PROJECT_IDS, SECTION_ADVICE, WEBSITE_KINDS,
  blueprint, kindLabel, leftOut, libraryPage, nextKinds, type IndustryId, type PageKindId, type ProjectId,
} from './library.ts';

/**
 * What the site board shows: whose site (the home's card id), the page open in the panel (a page card's id or a standard
 * page's), and which picker is up (true: sections, 'page': pages).
 */
export type SiteView = { step: string; page: string | null; picker: boolean | 'page' };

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
function utilityPage(kind: UtilityKind, homeId: string): StandardPage {
  const u = UTILITY[kind];
  return { id: newId(), title: u.title, utility: kind,
    sections: u.sections.map((s) => ({ ...s, id: newId(), ...(s.cta && { cta: { ...s.cta, to: homeId } }) })) };
}

// ---------- Page cards on the board: fixed width, one 52px row per section ----------
// The head (top), the tray and the bar (bottom) float over the board: fits leave room for them, measured.
const fitOptions = () => ({ padding: { top: '80px', right: '60px', bottom: `${bottomRoom(document.querySelector('.site-canvas'), 150)}px`, left: '40px' }, maxZoom: 1 }) as const;
const READABLE = 0.55; // the journey map's floor for automatic fits
const CARD_W = 264;
const ROW = 52;
const cardHeight = (n: number) => 12 + 40 + 6 + Math.max(1, n) * (ROW + 6) - 6 + 12;
/** The page a card of the board stands for: a page card of the journey map, drawn with its sections. */
type PageData = { d: StepData; root: boolean };
type PageNode = Node<PageData, 'sitePage'>;

const PageCard = memo(function PageCard({ data, selected }: NodeProps<PageNode>) {
  const { d, root } = data;
  const sections = d.sections ?? [];
  return (
    <div className={`card site-card${selected ? ' selected' : ''}`} style={{ '--a': COLORS[d.color], height: cardHeight(sections.length) } as CSSProperties}>
      <Handle id="t" type="target" position={Position.Top} isConnectable={false} />
      <Handle id="b" type="source" position={Position.Bottom} isConnectable={false} />
      <div className="card-head">
        <KindChip kind={d.kind} emoji={d.emoji} size={16} />
        <div className="card-name">
          <div className="site-card-title">{d.label || 'Untitled page'}</div>
          <div className="card-kind">{root ? 'Entry page' : kindLabel(d.page?.kind) || KINDS[d.kind].name} · {sections.length} section{sections.length === 1 ? '' : 's'}</div>
        </div>
      </div>
      {sections.length ? sections.map((s) => (
        <div key={s.id} className="sec-row">
          <SectionMock type={s.type} />
          <span className="sec-text"><small>{SECTION_NAMES[s.type]}</small><b>{s.title || SECTION_NAMES[s.type]}</b></span>
        </div>
      )) : <div className="sec-row empty">No sections yet</div>}
    </div>
  );
});
const pageTypes = { sitePage: PageCard };

/**
 * The board is a view of the map's own page cards: it reads the cards of one site and writes through the editor's
 * card updates, so undo, redo and the shared map cover it. A page added here is a card on the journey map.
 */
type Props = {
  nodes: AppNode[];
  view: SiteView;
  setView: (v: SiteView) => void;
  onData: (id: string, patch: Partial<StepData>) => void;
  /** Adds a page card under `parentId` (a library kind arrives with its sections) and returns its id; null when the site is full. */
  onAddPage: (parentId: string, kind?: PageKindId) => string | null;
  onRemovePage: (id: string) => void;
  onStart: (project: ProjectId, industry: IndustryId) => void;
  onBack: () => void;
  onAsk: (text: string) => Promise<boolean>;
  onStop: () => void;
  busy: boolean;
  askRef: RefObject<HTMLInputElement | null>;
  undo: { can: boolean; run: () => void };
  redo: { can: boolean; run: () => void };
  onKeys: () => void;
};

export function SiteBoard(props: Props) {
  return <ReactFlowProvider><Board {...props} /></ReactFlowProvider>;
}

function Board({ nodes: cards, view, setView, onData, onAddPage, onRemovePage, onStart, onBack, onAsk, onStop, busy, askRef, undo, redo, onKeys }: Props) {
  // The site's page cards, home first; a page card on its own is a site of one.
  const tree = sitePages(cards, view.step).map((t) => t.node);
  const home = tree[0];
  const d = home.data;
  const site = d.site ?? {};
  const standard = site.standard ?? [];
  const setStandard = (list: StandardPage[]) => onData(home.id, { site: { ...site, standard: list.length ? list : undefined } });
  const [openSec, setOpenSec] = useState<string | null>(null);
  const [trayOpen, setTrayOpen] = useState(true);
  const [ask, setAsk] = useState('');
  // The Claude bar folds to an "Ask Claude" pill, bottom right, as on the map.
  const [askFocus, setAskFocus] = useState(false);
  const folded = !askFocus && !ask.trim() && !busy;
  // The library a blank site starts from: project type and industry, remembered on the site once started.
  const [lib, setLib] = useState<{ project: ProjectId; industry: IndustryId }>({
    project: PROJECT_IDS.find((x) => x === site.project) ?? 'website', industry: INDUSTRY_IDS.find((x) => x === site.industry) ?? 'general' });
  const [skipStart, setSkipStart] = useState(false);
  const rf = useReactFlow();

  const { nodes, edges } = useMemo(() => {
    const links = treeLinks(cards).filter((l) => tree.some((n) => n.id === l.target));
    const height = (n: StepNode) => cardHeight(n.data.sections?.length ?? 0);
    const pos = layout(tree.map((n) => ({ id: n.id, w: CARD_W, h: height(n) })), links, 'TB');
    const nodes: PageNode[] = tree.map((n) => ({
      id: n.id, type: 'sitePage', position: pos[n.id], width: CARD_W, height: height(n),
      selected: view.page === n.id, draggable: false, connectable: false,
      data: { d: n.data, root: n === home },
    }));
    const edges: Edge[] = links.map((l) => ({ id: `${l.source}>${l.target}`, ...l, sourceHandle: 'b', targetHandle: 't', type: 'route', data: { dashed: false, tree: true }, selectable: false, focusable: false }));
    return { nodes, edges };
  }, [cards, view.step, view.page]);
  // Fit the tree when pages or sections come or go; typing inside a page leaves the view alone.
  const shape = tree.map((n) => n.data.sections?.length ?? 0).join();
  // Like the journey map, a fit never shrinks cards below readable: then it shows the page being edited, or the entry page.
  useEffect(() => {
    const t = setTimeout(() => {
      const box = document.querySelector('.site-canvas')?.getBoundingClientRect();
      const all = rf.getNodes();
      const b = all.length ? getNodesBounds(all) : null;
      const FIT = fitOptions();
      const readable = !box || !b || Math.min((box.width - 100) / b.width, (box.height - 80 - parseInt(FIT.padding.bottom)) / b.height) >= READABLE;
      const focus = all.find((n) => n.id === view.page) ?? all.find((n) => n.id === home.id);
      rf.fitView({ ...FIT, duration: 300, ...(!readable && focus && { nodes: [{ id: focus.id }] }) });
    }, 40);
    return () => clearTimeout(t);
  }, [shape, rf]);

  // The page open in the panel: a page card of the site, or one of the standard pages kept on the home.
  const card = tree.find((n) => n.id === view.page);
  const std = card ? undefined : standard.find((p) => p.id === view.page);
  const page = card ? { id: card.id, title: card.data.label, sections: card.data.sections ?? [], url: card.data.url }
    : std ? { id: std.id, title: std.title, sections: std.sections, url: std.url } : null;
  const target = page ?? { id: home.id, title: d.label, sections: d.sections ?? [] };
  const setStd = (id: string, patch: Partial<StandardPage>) => setStandard(standard.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const setSections = (id: string, fn: (s: Section[]) => Section[]) => {
    const n = tree.find((x) => x.id === id);
    if (n) onData(id, { sections: fn(n.data.sections ?? []) });
    else setStd(id, { sections: fn(standard.find((p) => p.id === id)?.sections ?? []) });
  };
  const parentPage = card ?? home;
  /** A page of a library kind arrives with its sections, in the site's industry words; no kind is a blank page. */
  const addPage = (kind?: PageKindId) => {
    const id = onAddPage(parentPage.id, kind);
    if (id) setView({ ...view, page: id, picker: false });
  };
  const showStart = tree.length === 1 && !d.sections?.length && !skipStart && !busy;
  const plan = blueprint(lib.project, lib.industry);
  const addSection = (type: SectionType) => {
    if (target.sections.length >= 40) return;
    const id = newId();
    setSections(target.id, (s) => [...s, { id, type, title: SECTION_NAMES[type] }]);
    setOpenSec(id);
    setView({ ...view, page: target.id, picker: false });
  };
  const removePage = (id: string) => {
    if (std) setStandard(standard.filter((p) => p.id !== id));
    else onRemovePage(id);
    setView({ ...view, page: null });
  };
  const addUtility = (k: UtilityKind) => {
    const p = utilityPage(k, home.id);
    setStandard([...standard, p]);
    setView({ ...view, page: p.id, picker: false });
  };
  // Where a button can go: every page of the site, then its standard pages.
  const targets = [...tree.map((n) => ({ id: n.id, title: n.data.label })), ...standard.map((p) => ({ id: p.id, title: p.title }))];
  const submit = async () => { const t = ask.trim(); if (t && await onAsk(t)) setAsk(''); };

  return (
    <div className="site-board">
      <div className="site-canvas" onPointerDownCapture={blurOnBoard}>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={pageTypes} edgeTypes={edgeTypes} fitView fitViewOptions={fitOptions()}
          onNodeClick={(_, n) => setView({ ...view, page: n.id })} onPaneClick={() => setView({ ...view, page: null })}
          nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} deleteKeyCode={null}
          forceColorMode="dark" minZoom={0.1} maxZoom={2} proOptions={{ hideAttribution: true }}>
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.1} color="#2b2b2b" />
          <Panel position="bottom-center" className="floatdock">
            <FloatBar label="Site tools">
              <button className="tool fb-step" onClick={() => setView({ ...view, picker: 'page' })} aria-label={`Add a page under ${parentPage.data.label}`}>
                <Plus size={16} strokeWidth={2.1} /> Page<span className="tip">Under {parentPage.data.label || 'this page'}</span>
              </button>
              <button className="tool fb-step" onClick={() => setView({ ...view, page: target.id, picker: true })} aria-label={`Add a section to ${target.title}`}>
                <ListPlus size={16} /> Section<span className="tip">To {target.title || 'this page'}</span>
              </button>
              <BarButton icon={Files} name="Standard pages" label="Standard pages: 404, privacy, cookies, terms" active={trayOpen && !showStart} onClick={() => setTrayOpen(!trayOpen)} />
              <BarSep />
              <BarButton icon={Undo2} name="Undo" disabled={!undo.can} onClick={undo.run} />
              <BarButton icon={Redo2} name="Redo" disabled={!redo.can} onClick={redo.run} />
              <BarSep />
              <ZoomTools onFit={() => rf.fitView({ ...fitOptions(), duration: 300 })} />
              <BarSep />
              <BarButton icon={Keyboard} name="Shortcuts" label="Keyboard shortcuts" hint="?" onClick={onKeys} />
            </FloatBar>
          </Panel>
        </ReactFlow>

        <div className="site-head">
          <button className="ghost" onClick={onBack}><ArrowLeft size={15} /> Back to the journey</button>
          <span className="site-name">{d.label || 'Untitled page'}</span>
          <span className="num">{tree.length + standard.length} page{tree.length + standard.length === 1 ? '' : 's'}</span>
        </div>

        {trayOpen && !showStart && (
          <div className="site-tray" aria-label="Standard pages">
            <span className="pop-label">Standard pages</span>
            {UTILITY_KINDS.map((k) => {
              const p = standard.find((x) => x.utility === k);
              return p
                ? <button key={k} className={`tray-chip${view.page === p.id ? ' on' : ''}`} onClick={() => setView({ ...view, page: p.id, picker: false })}>{UTILITY_NAMES[k]}</button>
                : <button key={k} className="tray-chip missing" title={`Add a ${UTILITY[k].title.toLowerCase()} page`} onClick={() => addUtility(k)}>+ {UTILITY_NAMES[k]}</button>;
            })}
          </div>
        )}

        <form className={`studio site-bar docked${busy ? ' busy' : ''}${folded ? ' folded' : ''}`} onSubmit={(e) => { e.preventDefault(); submit(); }}
          onFocus={() => setAskFocus(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Element | null)) setAskFocus(false); }}
          onMouseDown={(e) => { if (folded) { e.preventDefault(); askRef.current?.focus(); } }}>
          <Sparkles size={16} className="studio-icon" />
          {folded && <><span className="ask-label">Ask Claude</span><kbd>/</kbd></>}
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
            <span className="d-kind" style={{ '--a': COLORS[(card ?? home).data.color] } as CSSProperties}>
              <KindChip kind={card ? card.data.kind : 'page'} emoji={card?.data.emoji} size={17} />
              <span className="kind">{card === home ? 'Entry page' : std ? 'Standard page' : KINDS[card!.data.kind].name}</span>
            </span>
            <span className="spacer" />
            <button className="ghost icon" onClick={() => setView({ ...view, page: null })} aria-label="Close page details"><X size={16} /></button>
          </div>
          <div className="d-body-scroll">
            <textarea className="d-title" rows={1} value={page.title} aria-label="Page title"
              onChange={(e) => (card ? onData(card.id, { label: e.target.value }) : setStd(page.id, { title: e.target.value }))} />
            <section className="site-fields">
              {card && <label>Kind<input value={card.data.page?.kind ?? ''} placeholder="landing, about, pricing, contact…"
                onChange={(e) => { const ref = compact({ ...card.data.page, kind: e.target.value || undefined }); onData(card.id, { page: Object.keys(ref).length ? ref : undefined }); }} /></label>}
              {card && <label>Goal<input value={card.data.note ?? ''} placeholder="What this page must get done" onChange={(e) => onData(card.id, { note: e.target.value || undefined })} /></label>}
              <label>Live address
                <input type="url" value={page.url ?? ''} placeholder="https://… the page, once it is online"
                  onChange={(e) => { const url = e.target.value.trim() || undefined; if (card) onData(card.id, { url }); else setStd(page.id, { url }); }} />
                {page.url && /^https?:\/\/\S{3,}/.test(page.url) && <PagePreview url={page.url} />}
              </label>
            </section>
            <section>
              <h3>Sections <span className="muted">{page.sections.length || ''}</span></h3>
              {!page.sections.length && <p className="d-empty">No sections yet. Add the blocks of this page, top to bottom.</p>}
              {page.sections.map((s, i) => (
                <SectionEditor key={s.id} s={s} first={i === 0} last={i === page.sections.length - 1} open={openSec === s.id} pages={targets}
                  onOpen={() => setOpenSec(openSec === s.id ? null : s.id)}
                  onChange={(patch) => setSections(page.id, (list) => list.map((x) => (x.id === s.id ? { ...x, ...patch } : x)))}
                  onMove={(dir) => setSections(page.id, (list) => { const l = [...list]; [l[i], l[i + dir]] = [l[i + dir], l[i]]; return l; })}
                  onRemove={() => setSections(page.id, (list) => list.filter((x) => x.id !== s.id))} />
              ))}
              <button className="ghost" disabled={page.sections.length >= 40} onClick={() => setView({ ...view, picker: true })}><ListPlus size={14} /> Add a section</button>
            </section>
            {card && <Fires data={card.data} open onChange={(fires) => onData(card.id, { fires })} />}
          </div>
          <div className="d-foot">
            {card === home
              ? <span className="d-empty">The site starts here. Delete this page on the journey map.</span>
              : <><span className="spacer" /><button className="ghost danger" onClick={() => removePage(page.id)}><Trash2 size={14} /> Delete page</button></>}
          </div>
        </aside>
      )}

      {showStart && (
        <div className="lib-start" role="region" aria-label="Start from a library">
          <h2>Start from a library</h2>
          <p>Pick what you are building and for whom. Every page arrives with its sections, ready to write.</p>
          <div className="lib-projects" role="radiogroup" aria-label="Project type">
            {PROJECT_IDS.map((id) => (
              <button key={id} role="radio" aria-checked={lib.project === id} className={`lib-project${lib.project === id ? ' on' : ''}`} onClick={() => setLib({ ...lib, project: id })}>
                <span className="lib-name"><TreeIcon parents={blueprint(id, lib.industry).map((x) => x.parent)} /><b>{PROJECTS[id].label}</b></span><small>{PROJECTS[id].description}</small>
              </button>
            ))}
          </div>
          <div className="lib-industries" role="radiogroup" aria-label="Industry">
            {INDUSTRY_IDS.map((id) => (
              <button key={id} role="radio" aria-checked={lib.industry === id} className={`tray-chip${lib.industry === id ? ' on' : ''}`} onClick={() => setLib({ ...lib, industry: id })}>{INDUSTRIES[id].label}</button>
            ))}
          </div>
          {INDUSTRIES[lib.industry].note && (INDUSTRIES[lib.industry].short
            ? <details className="lib-note"><summary>{INDUSTRIES[lib.industry].short}</summary><p>{INDUSTRIES[lib.industry].note}</p></details>
            : <p className="lib-note">{INDUSTRIES[lib.industry].note}</p>)}
          <div className="lib-go">
            <span className="num lib-preview">{PAGE_KINDS[plan[0].kind].label}{plan.length > 1 && ` + ${plan.length - 1} page${plan.length > 2 ? 's' : ''}`}, {plan.reduce((n, x) => n + x.sections.length, 0)} sections</span>
            <span className="spacer" />
            <button className="ghost" onClick={() => { setSkipStart(true); askRef.current?.focus(); }}><Sparkles size={14} /> Describe it to Claude</button>
            <button className="ghost" onClick={() => setSkipStart(true)}>Start empty</button>
            <button className="primary" onClick={() => onStart(lib.project, lib.industry)}>Start</button>
          </div>
        </div>
      )}

      {view.picker === 'page' && (
        <div className="modal-back" onClick={() => setView({ ...view, picker: false })}>
          <div className="modal wide site-picker" role="dialog" aria-modal="true" aria-labelledby="page-picker-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="page-picker-title">Add a page under {parentPage.data.label || 'this page'}<span className="spacer" />
              <button className="ghost icon small" aria-label="Close" onClick={() => setView({ ...view, picker: false })}><X size={15} /></button></h2>
            <div className="kind-scroll">
              {([['Suggested', nextKinds(parentPage.data.page?.kind, site.project)], ['Website', WEBSITE_KINDS], ['Funnel', FUNNEL_KINDS]] as const)
                .map(([group, list]) => [group, list.filter((k) => !leftOut(site.industry).includes(k))] as const).filter(([, list]) => list.length).map(([group, list], g) => (
                <section key={group}>
                  <span className="pop-label">{group}</span>
                  <div className="kind-grid">
                    {list.map((k, i) => {
                      const lp = libraryPage(k, site.industry);
                      return (
                        <button key={k} className="kind-tile" autoFocus={!g && !i} onClick={() => addPage(k)}>
                          <b>{lp.title}</b><small>{PAGE_KINDS[k].description}</small>
                          <span className="kind-mocks">{lp.sections.map((x, j) => <span key={j} className="mk-mini"><SectionMock type={x.type} /></span>)}</span>
                        </button>
                      );
                    })}
                    {group === 'Website' && <button className="kind-tile" onClick={() => addPage()}><b>Blank page</b><small>An empty page: add its sections yourself.</small></button>}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}

      {view.picker === true && (
        <div className="modal-back" onClick={() => setView({ ...view, picker: false })}>
          <div className="modal wide site-picker" role="dialog" aria-modal="true" aria-labelledby="picker-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="picker-title">Add a section to {target.title || 'this page'}<span className="spacer" />
              <button className="ghost icon small" aria-label="Close" onClick={() => setView({ ...view, picker: false })}><X size={15} /></button></h2>
            <div className="picker-grid">
              {SECTION_TYPES.filter((t) => !(INDUSTRY_IDS.includes(site.industry as IndustryId) && INDUSTRIES[site.industry as IndustryId].hideSections?.includes(t))).map((t, i) => (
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

/**
 * One section: a row with its mockup, opening to its words (headline, subhead, body, button and where it goes). On the
 * site board it also has its type, its block name and visual notes; `inline` (a step's content) keeps to the words, with
 * `children` (Claude) under them.
 */
export function SectionEditor({ s, first, last, open, pages, onOpen, onChange, onMove, onRemove, inline, children }: {
  s: Section; first: boolean; last: boolean; open: boolean; pages: { id: string; title: string }[];
  onOpen: () => void; onChange: (patch: Partial<Section>) => void; onMove: (dir: 1 | -1) => void; onRemove: () => void;
  inline?: boolean; children?: ReactNode;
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
          {!inline && <>
            <label>Type
              <select value={s.type} onChange={(e) => onChange({ type: e.target.value as SectionType })}>
                {SECTION_TYPES.map((t) => <option key={t} value={t}>{SECTION_NAMES[t]}</option>)}
              </select>
            </label>
            <label>Block name<input value={s.title} onChange={(e) => onChange({ title: e.target.value })} /></label>
          </>}
          <label>Headline<input autoFocus value={s.headline ?? ''} placeholder="The first thing people read here" onChange={(e) => onChange({ headline: e.target.value || undefined })} /></label>
          <label>Subhead<input value={s.subhead ?? ''} placeholder="The line under it" onChange={(e) => onChange({ subhead: e.target.value || undefined })} /></label>
          <label>Body<textarea rows={inline ? 3 : 4} value={s.copy ?? ''} placeholder="The words of this block" onChange={(e) => onChange({ copy: e.target.value || undefined })} /></label>
          {!inline && <>
            <Advice title="How to write it" tips={SECTION_ADVICE[s.type].copy} />
            <label>Visual notes<textarea rows={2} value={s.visual ?? ''} placeholder="Image, layout, style" onChange={(e) => onChange({ visual: e.target.value || undefined })} /></label>
            <Advice title="How to show it" tips={SECTION_ADVICE[s.type].visual} />
          </>}
          <div className="grid2">
            <label>Button<input value={s.cta?.text ?? ''} placeholder="Button text" onChange={(e) => setCta({ text: e.target.value })} /></label>
            <label>Goes to
              <select value={isUrl ? 'url' : to} onChange={(e) => setCta({ to: e.target.value === 'url' ? 'https://' : e.target.value || undefined })}>
                <option value="">Nowhere yet</option>
                {pages.map((p) => <option key={p.id} value={p.id}>{p.title || 'Untitled page'}</option>)}
                <option value="url">A web address…</option>
              </select>
            </label>
          </div>
          {isUrl && <input type="url" value={to} aria-label="Button address" placeholder="https://…" onChange={(e) => setCta({ to: e.target.value.trim() || undefined })} />}
          {children}
        </div>
      )}
    </div>
  );
}

/** Tips for a section, folded away until asked for. */
const Advice = ({ title, tips }: { title: string; tips: string[] }) => (
  <details className="advice"><summary>{title}</summary><ul>{tips.map((x) => <li key={x}>{x}</li>)}</ul></details>
);

/** A project's page tree drawn tiny: one row of boxes per level. */
function TreeIcon({ parents }: { parents: (number | null)[] }) {
  const depth: number[] = [];
  parents.forEach((p, i) => { depth[i] = p === null ? 0 : depth[p] + 1; });
  const rows: number[] = [];
  for (const d of depth) rows[Math.min(d, 2)] = (rows[Math.min(d, 2)] ?? 0) + 1;
  return <span className="lib-tree" aria-hidden="true">{rows.map((n, r) => <span key={r}>{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>)}</span>;
}
