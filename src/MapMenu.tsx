// The map menu, under the map's name in the top bar: this map (its name and description, edited where they stand),
// every map the person has made (open, rename, duplicate, download, delete), and one "New map" button that opens the
// ways to start one as a second level of the same menu. Last, Agents: the agents that work on the open map through
// Funnelplan's MCP server, and how to connect one (AgentsPanel.tsx). It sits here, not in Display: Display only changes
// what the map shows, and an agent, like the list of maps, is about the whole app on this computer.
import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Columns3, CopyPlus, Download, Ellipsis, FilePlus2, FolderOpen, GitBranch, Globe, ListChecks, Network, Pencil, Plus, Route, Search,
  Trash2, WandSparkles, type LucideIcon,
} from 'lucide-react';
import { byRecent, count, editedAgo, type MapInfo } from './mapLibrary.ts';
import { AgentsEntry } from './AgentsPanel.tsx';
import './maps.css';

const TEMPLATE_ICON: Record<string, LucideIcon> = { system: Network, flow: GitBranch, plan: Columns3, touch: Route, delivery: ListChecks };

/**
 * A name (or a short text) edited where it stands: it reads as text and shows its field on hover and on focus.
 * Enter or leaving the field saves, Escape puts back what was there. An emptied name is no name: the old one stays.
 */
export function NameField({ value, onSave, onDone, label, className = '', placeholder, multiline, hint, autoFocus }: {
  value: string; onSave: (v: string) => void; onDone?: () => void; label: string; className?: string; placeholder?: string;
  multiline?: boolean; hint?: boolean; autoFocus?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const el = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const cancelled = useRef(false);
  const now = useRef({ draft, onSave }); // read when the field goes away, outside a render
  now.current = { draft, onSave };
  const sent = useRef(value); // the text as given or as last saved: nothing is saved twice
  useEffect(() => { setDraft(value); sent.current = value; }, [value]); // renamed elsewhere (Claude, the Plan) while this one is on screen
  useEffect(() => { if (autoFocus) { el.current?.focus(); el.current?.select(); } }, [autoFocus]);
  /** Save what is typed, if it changed and is something to save. */
  const save = () => {
    const next = now.current.draft.trim();
    if (next === sent.current || !(next || multiline)) return false;
    sent.current = next;
    now.current.onSave(next);
    return true;
  };
  const finish = () => {
    // Put back what was there (Escape, an emptied name, nothing changed): at once in `now` too, because the field may
    // go away before it draws again (the row closes, the bar gets its button back) and must not save what was dropped.
    if (cancelled.current || !save()) { setDraft(sent.current); now.current.draft = sent.current; }
    cancelled.current = false;
    onDone?.();
  };
  // The menu closed around the field (a click outside it): the field goes away with no blur, and what was typed is saved all the same.
  useEffect(() => () => { if (!cancelled.current) save(); }, []);
  const props = {
    ref: el, className: `name-field ${className}`, value: draft, placeholder, 'aria-label': label, onBlur: finish,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !(multiline && e.shiftKey)) { e.preventDefault(); e.currentTarget.blur(); }
      // Escape here puts the text back: it must not also close the menu around the field.
      if (e.key === 'Escape') { e.stopPropagation(); cancelled.current = true; e.currentTarget.blur(); }
    },
  };
  const field = multiline ? <textarea rows={1} maxLength={600} {...props} /> : <input maxLength={120} {...props} />;
  return hint ? <span className="name-wrap">{field}<Pencil size={12} aria-hidden="true" /></span> : field;
}

type Act = { id: string; mode: 'more' | 'rename' | 'delete' } | null;

export default function MapMenu(p: {
  close: () => void;
  name: string; description: string; onName: (v: string) => void; onDescription: (v: string) => void; stats: string;
  maps: MapInfo[]; openId: string; pieces: number; saveKey: string; onShown: () => void;
  onOpen: (id: string) => void; onRename: (id: string, name: string) => void; onDuplicate: (id: string) => void;
  onDownload: (id: string) => void; onDelete: (id: string) => void;
  templates: { id: string; name: string; description: string }[];
  onBlank: () => void; onDescribe: () => void; onWebsite: () => void; onTemplate: (id: string) => void; onOpenFile: () => void;
  /** Opens the Agents panel; left out where no MCP server can run (the hosted copy). */
  onAgents?: () => void;
}) {
  const [level, setLevel] = useState<'main' | 'new'>('main');
  const [act, setAct] = useState<Act>(null);
  const [query, setQuery] = useState('');
  const { onShown } = p;
  useEffect(() => { onShown(); }, []); // once, when the menu opens: the list may have changed in another tab

  if (level === 'new') {
    const pick = (run: () => void) => () => { p.close(); run(); };
    return (
      <>
        <div className="pop-section">
          <button className="pop-item compact map-back" autoFocus onClick={() => setLevel('main')}><ChevronLeft size={15} /> Back</button>
          <div className="pop-label">New map</div>
          <button className="pop-item" onClick={pick(p.onBlank)}>
            <span className="pop-icon"><FilePlus2 size={16} /></span>
            <span className="pop-text"><b>Blank map</b><small>Start from an empty canvas</small></span>
          </button>
          <button className="pop-item" onClick={pick(p.onDescribe)}>
            <span className="pop-icon claude"><WandSparkles size={16} /></span>
            <span className="pop-text"><b>Describe it to Claude</b><small>Claude draws the map from your words</small></span>
          </button>
          <button className="pop-item" onClick={pick(p.onWebsite)}>
            <span className="pop-icon"><Globe size={16} /></span>
            <span className="pop-text"><b>Start from a website</b><small>What a site proves: you tick what becomes a card</small></span>
          </button>
          <div className="pop-label sub">From a template</div>
          {p.templates.map((t) => {
            const Icon = TEMPLATE_ICON[t.id] ?? Network;
            return (
              <button key={t.id} className="pop-item" onClick={pick(() => p.onTemplate(t.id))}>
                <span className="pop-icon"><Icon size={16} /></span>
                <span className="pop-text"><b>{t.name}</b><small>{t.description}</small></span>
              </button>
            );
          })}
        </div>
        <div className="pop-section">
          <button className="pop-item" onClick={pick(p.onOpenFile)}>
            <span className="pop-icon"><FolderOpen size={16} /></span>
            <span className="pop-text"><b>Open a .json</b><small>A map saved as a file: it joins your maps</small></span>
          </button>
        </div>
      </>
    );
  }

  // The open map shows as it is now (its entry in the library is a moment behind); the rest as they were filed.
  const filed = p.maps.find((m) => m.id === p.openId);
  const all = [{ id: p.openId, name: p.name || 'Untitled map', pieces: p.pieces, updatedAt: filed?.updatedAt ?? Date.now() }, ...p.maps.filter((m) => m.id !== p.openId)].sort(byRecent);
  const q = query.trim().toLowerCase();
  const rows = all.length > 8 && q ? all.filter((m) => m.name.toLowerCase().includes(q)) : all;
  return (
    <>
      <div className="pop-section">
        <div className="pop-label">This map</div>
        <NameField className="map-title" value={p.name} onSave={p.onName} label="Map name" placeholder="Untitled map" hint />
        <NameField className="map-about" multiline value={p.description} onSave={p.onDescription} label="Map description" placeholder="What this map is for, in a sentence or two." />
        <div className="pop-meta">{p.stats}</div>
      </div>
      <div className="pop-section map-maps">
        <div className="pop-label">Your maps<span className="num">{all.length}</span></div>
        {all.length > 8 && (
          <label className="map-search">
            <Search size={14} aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your maps" aria-label="Search your maps" />
          </label>
        )}
        <div className="map-list">
          {rows.map((m) => {
            const open = m.id === p.openId;
            const mode = act?.id === m.id ? act.mode : null;
            const meta = `${count(m.pieces, 'piece')}${editedAgo(m.updatedAt) && ` · ${editedAgo(m.updatedAt)}`}`;
            if (mode === 'delete') return (
              <div key={m.id} className="map-row asking" role="group" aria-label={`Delete ${m.name}?`}
                onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAct(null); } }}>
                <span className="map-ask">Delete <b>{m.name}</b>?</span>
                <button className="ghost small danger" onClick={() => { setAct(null); p.onDelete(m.id); }}>Delete</button>
                <button className="ghost small" autoFocus onClick={() => setAct(null)}>Keep</button>
              </div>
            );
            return (
              <div key={m.id} className={`map-row${open ? ' on' : ''}`}>
                {mode === 'rename' ? (
                  <span className="map-open">
                    <NameField autoFocus value={m.name} label={`New name for ${m.name}`} onSave={(v) => p.onRename(m.id, v)} onDone={() => setAct(null)} />
                    <small>{meta}</small>
                  </span>
                ) : (
                  <button className="map-open" aria-current={open || undefined} title={open ? 'The map on screen' : `Open ${m.name}`}
                    onClick={() => { p.close(); if (!open) p.onOpen(m.id); }}>
                    <b>{m.name}</b>
                    <small>{meta}</small>
                  </button>
                )}
                {open && <span className="map-mark">Open</span>}
                <button className={`ghost icon small${mode === 'more' ? ' on' : ''}`} aria-label={`More for ${m.name}`} aria-expanded={mode === 'more'}
                  onClick={() => setAct(mode === 'more' ? null : { id: m.id, mode: 'more' })}><Ellipsis size={16} /></button>
                {mode === 'more' && (
                  <div className="map-more" ref={(el) => { el?.scrollIntoView({ block: 'nearest' }); }}>
                    <button className="pop-item compact" onClick={() => setAct({ id: m.id, mode: 'rename' })}><Pencil size={14} /> Rename</button>
                    <button className="pop-item compact" onClick={() => { setAct(null); p.onDuplicate(m.id); }}><CopyPlus size={14} /> Duplicate</button>
                    <button className="pop-item compact" onClick={() => { setAct(null); p.onDownload(m.id); }}><Download size={14} /> Download as .json{open && <kbd>{p.saveKey}</kbd>}</button>
                    <button className="pop-item compact danger" disabled={all.length === 1} onClick={() => setAct({ id: m.id, mode: 'delete' })}>
                      <Trash2 size={14} /> Delete{all.length === 1 && <small>your only map stays</small>}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {!rows.length && <p className="map-none">No map with that in its name.</p>}
        </div>
      </div>
      <div className="pop-section">
        <button className="pop-item map-new" onClick={() => setLevel('new')}>
          <span className="pop-icon"><Plus size={16} /></span>
          <span className="pop-text"><b>New map</b><small>Blank, drawn by Claude, from a website, a template or a .json file</small></span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
        {p.onAgents && <AgentsEntry onOpen={() => { p.close(); p.onAgents!(); }} />}
      </div>
    </>
  );
}
