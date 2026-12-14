import type { Color, DecisionNode, Kind, LaneNode, MapDoc, NoteNode, StepNode } from './model.ts';
import { compact, makeEdge, toSections } from './model.ts';

// A channel (an ad, social, content) is named by its channel: "Meta", "Google Ads", "Instagram". An organic one's posts go on its calendar.
// Templates were drawn on a grid for smaller cards; scale it so 220px cards never touch.
const X = (v: number) => Math.round(v * 1.5);
const Y = (v: number) => Math.round(v * 1.55);
const s = (id: string, x: number, y: number, label: string, kind: Kind, color: Color, note?: string): StepNode =>
  ({ id, type: 'step', position: { x: X(x), y: Y(y) }, data: compact({ label, kind, color, note }) });
// A decision sat centered on a card column; keep it centered on the wider card.
const d = (id: string, x: number, y: number, label: string): DecisionNode =>
  ({ id, type: 'decision', position: { x: X(x - 30) + 72, y: Y(y) + 4 }, data: { label } });
const note = (id: string, x: number, y: number, text: string, width = 200): NoteNode =>
  ({ id, type: 'note', position: { x: X(x), y: Y(y) }, width: X(width), data: { text } });
type EdgeOpts = { sh?: string; th?: string; label?: string; dashed?: boolean };
const e = (source: string, target: string, o: EdgeOpts = {}) =>
  makeEdge({ id: `${source}-${target}`, source, target, sourceHandle: o.sh ?? 'r', targetHandle: o.th ?? 'l', label: o.label, dashed: o.dashed });

function systemMap(): MapDoc {
  const dest = ['Funnels', 'Website', 'Portfolio', 'Skool free', 'Skool paid', 'Gumroad', 'Notion'];
  return {
    version: 1,
    name: 'Acquisition system map',
    description: 'How attention becomes a proposal: two machines feed the places people land, and every place leads to the same questionnaire, call and proposal.',
    nodes: [
      s('aw', 0, 290, 'Awareness', 'start', 'pink'),
      s('br', 240, 290, 'Brand', 'system', 'gray'),
      s('am', 480, 90, 'Acquisition machine', 'system', 'gray'),
      s('cm', 480, 480, 'Content machine', 'system', 'gray'),
      s('cc', 760, 0, 'Cold calling', 'call', 'orange', 'SOP'),
      s('ce', 960, 0, 'Cold emailing', 'email', 'orange', 'SOP'),
      s('dm', 1160, 0, 'DM automation', 'message', 'orange', 'SOP'),
      s('ps', 960, 150, 'Paid social', 'ad', 'orange', 'SOP'),
      s('yt', 760, 350, 'YouTube', 'social', 'yellow', 'Strategy'),
      s('li', 960, 350, 'LinkedIn', 'social', 'yellow', 'Strategy'),
      s('tt', 1160, 350, 'TikTok', 'social', 'yellow', 'Strategy'),
      s('ig', 760, 490, 'Instagram', 'social', 'yellow', 'Strategy'),
      s('fb', 960, 490, 'Facebook', 'social', 'yellow', 'Strategy'),
      s('md', 760, 680, 'Medium', 'content', 'gray', 'Strategy'),
      s('ss', 960, 680, 'Substack', 'content', 'gray', 'Strategy'),
      s('loc', 1440, 290, 'Locations', 'system', 'gray'),
      ...dest.map((label, i) => s(`d${i}`, 1700, i * 122 - 76, label, i < 3 ? 'page' : 'community', 'yellow')),
      s('com', 1440, 640, 'Community', 'community', 'pink'),
      s('rh', 1440, 780, 'Resource hub', 'content', 'gray'),
      s('q', 1960, 290, 'Questionnaire page', 'form', 'red', 'Typeform'),
      s('cal', 2200, 290, 'Calendar page', 'booking', 'red', 'Cal'),
      s('pr', 2440, 290, 'Proposal', 'goal', 'green', 'Gamma'),
    ],
    edges: [
      e('aw', 'br'), e('br', 'am'), e('br', 'cm'),
      e('am', 'cc', { label: 'Primary' }), e('am', 'ps', { label: 'Secondary' }),
      e('cc', 'ce'), e('ce', 'dm'),
      e('cm', 'yt', { label: 'Primary' }), e('cm', 'ig', { label: 'Secondary' }),
      e('yt', 'li'), e('li', 'tt'), e('ig', 'fb'),
      e('cm', 'md', { sh: 'b', label: 'Other' }), e('md', 'ss'),
      e('dm', 'loc'), e('ps', 'loc'), e('tt', 'loc'), e('fb', 'loc'), e('ss', 'loc'),
      ...dest.map((_, i) => e('loc', `d${i}`)),
      ...dest.map((_, i) => e(`d${i}`, 'q')),
      e('com', 'd3'), e('com', 'd4'), e('rh', 'd5'), e('rh', 'd6'),
      e('q', 'cal'), e('cal', 'pr'),
    ],
  };
}

function launchFlow(): MapDoc {
  const v = { sh: 'b', th: 't' };
  return {
    version: 1,
    name: 'Pre-launch growth engine',
    description: 'Four channels push people to one waiting-list page. Who clicks gets the questionnaire, who does not gets retargeted, and qualified leads pre-order.',
    nodes: [
      s('st', 660, 0, 'Start sequence', 'start', 'green'),
      s('hl', -260, 0, 'House email list', 'data', 'blue'),
      s('hr', 20, 180, 'Hand-raised email campaign', 'email', 'blue'),
      s('meta', 280, 180, 'Meta', 'ad', 'blue'),
      s('gads', 480, 180, 'Google Ads', 'ad', 'blue'),
      s('lads', 680, 180, 'LinkedIn', 'ad', 'blue'),
      s('oli', 940, 180, 'LinkedIn', 'social', 'blue'),
      s('ofb', 1140, 180, 'Facebook', 'social', 'blue'),
      s('oig', 1340, 180, 'Instagram', 'social', 'blue'),
      s('sn', 1600, 180, 'Sales Navigator', 'message', 'blue'),
      s('pls', 20, 380, 'Pre-launch sequence', 'email', 'blue'),
      s('lp1', 660, 480, 'Landing page', 'page', 'yellow', 'Subscribe to the waiting list'),
      d('cta', 690, 640, 'CTA clicked?'),
      s('rt', 1100, 660, 'Retargeting campaign', 'ad', 'blue'),
      s('qp', 660, 830, 'Questionnaire page', 'form', 'yellow', 'Typeform'),
      s('fu', 240, 830, 'Follow-up automation', 'email', 'blue'),
      d('ql', 690, 1000, 'Qualified?'),
      s('po', 660, 1180, 'Pre-order', 'goal', 'green', '€€€'),
    ],
    edges: [
      e('st', 'hr', v), e('st', 'meta', v), e('st', 'oli', v), e('st', 'sn', v),
      e('hr', 'pls', v), e('pls', 'lp1'),
      e('meta', 'lp1', v), e('gads', 'lp1', v), e('lads', 'lp1', v),
      e('oli', 'lp1', v), e('ofb', 'lp1', v), e('oig', 'lp1', v), e('sn', 'lp1', { sh: 'b', th: 'r' }),
      e('lp1', 'cta', v),
      e('cta', 'qp', { ...v, label: 'Yes' }), e('cta', 'rt', { label: 'No' }),
      e('rt', 'lp1', { sh: 't', th: 'r', dashed: true }),
      e('qp', 'fu', { sh: 'l', th: 'r', label: 'No' }), e('fu', 'lp1', { sh: 't', th: 'l', dashed: true }),
      e('qp', 'rt', { th: 'b', label: 'No' }),
      e('qp', 'ql', { ...v, label: 'Yes' }),
      e('ql', 'hl', { sh: 'l', th: 'b', label: 'No' }), e('ql', 'rt', { th: 'b', label: 'No' }),
      e('ql', 'po', { ...v, label: 'Yes' }),
    ],
  };
}

/*
 * The launch plan as a journey, read left to right: one lane for each phase, and in it the steps that phase runs. What
 * a phase must achieve is the description of the step that achieves it, and the tasks of a step are its "how to do it"
 * (NOTES, HOW and SECTIONS below). The two email sequences of the launch are one sequence for the simulation: who
 * clicks an email goes to the application page, who clicks none gets the next one, down to the not-purchasers sequence.
 */
function launchPlan(): MapDoc {
  const phase = (id: string, x: number, width: number, label: string): LaneNode =>
    ({ id, type: 'lane', position: { x: X(x), y: 0 }, zIndex: -1, width: X(width), height: Y(460), data: { label, color: 'gray' } });
  const top = 80, low = 280;
  return {
    version: 1,
    name: 'Launch plan in 3 phases',
    description: 'A launch read left to right: what each phase must achieve, and what each channel does before, during and after the launch window.',
    nodes: [
      phase('pre', 240, 696, 'Pre-launch · 4 weeks'),
      phase('launch', 1020, 936, 'Launch · 8 weeks'),
      phase('post', 2040, 696, 'Post-launch · 4 weeks'),
      s('st', 0, 222, 'Start', 'start', 'green'),
      s('os', 260, top, 'Organic social', 'social', 'pink'),
      s('meta', 260, low, 'Meta', 'ad', 'blue'),
      s('wl', 500, top, 'Waiting-list page', 'form', 'yellow'),
      s('ws', 740, top, 'Welcome sequence', 'email', 'blue'),
      s('ba', 1040, top, 'Big announcement sequence', 'email', 'blue'),
      s('ap', 1280, top, 'Application page', 'form', 'yellow'),
      s('lt', 1280, low, 'Last touch (reminders) sequence', 'email', 'blue'),
      s('pay', 1520, top, 'Payment', 'payment', 'green'),
      s('won', 1760, top, 'Paying clients', 'goal', 'green'),
      s('ps', 2060, top, 'Purchasers sequence', 'email', 'blue'),
      s('com', 2300, top, 'Community', 'community', 'pink'),
      s('in', 2540, top, 'Buyers onboarded', 'goal', 'green'),
      s('np', 2060, low, 'Not-purchasers sequence', 'email', 'blue'),
      s('nx', 2300, low, 'Next-opening page', 'form', 'yellow'),
      note('side', 0, 320, 'Webinars / lives (live sessions and webinars) and Google (traffic from search) have no task in any phase yet. Add a card in the phase where you plan one.', 120),
    ],
    edges: [
      e('st', 'os'), e('st', 'meta'), e('os', 'wl'), e('meta', 'wl'), e('wl', 'ws'), e('ws', 'ba'),
      e('ba', 'ap'), e('ba', 'lt', { sh: 'b', th: 'l' }), e('lt', 'ap', { sh: 't', th: 'b' }), e('ap', 'pay'), e('pay', 'won'),
      e('won', 'ps'), e('ps', 'com'), e('com', 'in'),
      e('lt', 'np'), e('np', 'nx'), e('nx', 'wl', { sh: 'b', th: 'b', label: 'Next opening', dashed: true }),
    ],
  };
}

function touchpointMap(): MapDoc {
  return {
    version: 1,
    name: 'From ad to booked call',
    description: 'Every path a stranger can take from an ad, a search or a LinkedIn message to a discovery call.',
    nodes: [
      s('st', 0, 230, 'Start', 'start', 'green'),
      // The channels alternate paid and organic down one column: each has its own frame, so they stand a tab apart.
      s('ga', 240, -56, 'Google Ads', 'ad', 'blue'),
      s('os', 240, 104, 'Google', 'content', 'green'),
      s('ma', 240, 260, 'Meta', 'ad', 'blue'),
      s('li', 240, 460, 'LinkedIn', 'social', 'green'),
      s('bp', 480, 104, 'Blog post', 'page', 'yellow'),
      s('dm', 480, 460, 'Outreach messages', 'message', 'blue'),
      s('ws', 720, 260, 'Website', 'page', 'yellow'),
      s('oi', 960, 260, 'Opt-in page', 'form', 'yellow'),
      s('rt', 960, 440, 'Retargeting ads', 'ad', 'blue'),
      s('ld', 1200, 260, 'Lead', 'data', 'gray'),
      s('wl', 1440, 120, 'Welcome sequence', 'email', 'blue'),
      s('bk', 1680, 260, 'Booking page', 'booking', 'yellow'),
      s('mb', 1920, 260, 'Meeting booked', 'booking', 'green'),
      s('ty', 1920, 100, 'Thank-you page', 'page', 'yellow'),
      s('dc', 2160, 260, 'Discovery call', 'goal', 'green'),
    ],
    edges: [
      e('st', 'ga'), e('st', 'os'), e('st', 'ma'), e('st', 'li'),
      e('ga', 'ws'), e('os', 'bp'), e('bp', 'ws'), e('ma', 'ws'),
      e('ws', 'oi', { label: 'Click' }), e('ws', 'rt', { sh: 'b', th: 'l', label: 'No opt-in' }),
      e('rt', 'oi', { sh: 't', th: 'b', dashed: true }),
      e('oi', 'ld'), e('ld', 'wl'), e('ld', 'bk', { label: 'Books now' }), e('wl', 'bk'),
      e('bk', 'mb'), e('mb', 'ty', { sh: 't', th: 'b' }), e('ty', 'dc', { sh: 'r', th: 't' }), e('mb', 'dc'),
      e('li', 'dm'), e('dm', 'mb', { sh: 'b', th: 'b', label: 'Schedules' }),
    ],
  };
}

function deliveryTracker(): MapDoc {
  const phases: [string, Color, string[]][] = [
    ['Onboarding', 'blue', ['Kick-off call', 'Questionnaire sent to client', 'Welcome email with next steps']],
    ['Setup', 'green', ['Collect accounts and access', 'Set up tracking']],
    ['Pre-launch', 'orange', ['Brand review', 'Copy review', 'Ads account setup', 'Assets delivered', 'Quality check']],
    ['Launch', 'yellow', ['Campaigns live', 'Dashboard shared with client', 'Progress check', 'Launch']],
    ['Post-launch', 'red', ['Performance snapshot sent', 'Share first wins', 'Feedback call', 'Testimonial request']],
  ];
  const nodes = phases.flatMap(([label, color, steps], p) =>
    steps.map((t, i) => (p === phases.length - 1 && i === steps.length - 1
      ? s(`p${p}s${i}`, 30 + i * 230, p * 150, t, 'goal', 'green', label)
      : s(`p${p}s${i}`, 30 + i * 230, p * 150, t, 'task', color, label))));
  const edges = phases.flatMap(([, , steps], p) => [
    ...steps.slice(1).map((_, i) => e(`p${p}s${i}`, `p${p}s${i + 1}`)),
    ...(p < phases.length - 1 ? [e(`p${p}s${steps.length - 1}`, `p${p + 1}s0`, { sh: 'b', th: 't' })] : []),
  ]);
  return { version: 1, name: 'Client delivery tracker', description: 'Every step from kick-off to testimonial. Tick each task as it is done.', nodes, edges };
}

// A one-line description for every piece, kept apart from the layout above.
const NOTES: Record<string, Record<string, string>> = {
  "system": {
    "aw": "People hear about you for the first time",
    "br": "What you stand for, and how it looks and sounds",
    "am": "Outbound work that starts conversations",
    "cm": "Content that builds trust before the first call",
    "cc": "Calls to a target list, run from a written SOP",
    "ce": "Short personal emails to a target list, from an SOP",
    "dm": "Automated messages that open conversations, from an SOP",
    "ps": "Paid ads on social to a chosen audience, from an SOP",
    "yt": "Long videos that teach and build trust",
    "li": "Posts that reach decision makers in their feed",
    "tt": "Short videos for reach",
    "ig": "Reels and carousels for reach",
    "fb": "Posts and groups for warm audiences",
    "md": "Articles that rank and get shared",
    "ss": "A newsletter that keeps readers close",
    "loc": "Every place people land after a channel",
    "d0": "Landing pages built around one offer",
    "d1": "The main site with the full story",
    "d2": "Past work and results as proof",
    "d3": "A free community to try the method",
    "d4": "The paid community with the full program",
    "d5": "Paid templates and resources",
    "d6": "Free guides and resources",
    "com": "Where members help each other",
    "rh": "The library of guides and templates",
    "q": "A few questions to check the fit, on Typeform",
    "cal": "Picks a time for the call, on Cal.com",
    "pr": "The offer, sent after the call"
  },
  "flow": {
    "st": "The launch begins",
    "hl": "Everyone already on your email list",
    "hr": "One email asking who wants in",
    "meta": "Meta ads to cold audiences",
    "gads": "Google Ads on searches for the problem",
    "lads": "Ads to decision makers by job title",
    "oli": "Posts about the launch, from your profile",
    "ofb": "Facebook posts and groups",
    "oig": "Instagram reels and stories",
    "sn": "Personal messages to a target list",
    "pls": "A short series building up to launch day",
    "lp1": "Subscribe to the waiting list",
    "rt": "Ads to people who visited but did not join",
    "qp": "A few questions to check the fit, on Typeform",
    "fu": "Reminders to finish the questionnaire",
    "po": "Pays to secure a seat before launch"
  },
  "plan": {
    "os": "Posts that need no budget. Build buzz and anticipation",
    "meta": "Paid social: Meta ads with a budget behind them",
    "wl": "Closed → sign up to the waiting list. Get leads",
    "ws": "Emails sent in order. Position the program as valuable",
    "ba": "Build urgency through pricing",
    "ap": "Opening → apply now",
    "lt": "Build scarcity through limited seats",
    "pay": "Convert warm leads into paying clients",
    "ps": "Onboard the buyers",
    "com": "Where members talk",
    "np": "Nurture those who did not buy",
    "nx": "Closing → stay updated for the next opening"
  },
  "touch": {
    "st": "A stranger who has never heard of you",
    "ga": "Google Ads on searches for the problem",
    "os": "Google results that are not ads",
    "ma": "Meta ads in the feed",
    "li": "Posts and profile visits on LinkedIn",
    "bp": "An article that answers their question",
    "dm": "Personal messages to the right people",
    "ws": "The main site",
    "oi": "A free resource in exchange for an email",
    "rt": "Ads to visitors who left without opting in",
    "ld": "Now on the list",
    "wl": "Emails that build trust over a week",
    "bk": "Picks a time, on Calendly",
    "mb": "The call is in the calendar",
    "ty": "Confirms the call and what to prepare",
    "dc": "The first conversation"
  }
};
// The sections of every page and form, top to bottom: what a site builder needs to lay each page out.
const SECTIONS: Record<string, Record<string, string[]>> = {
  system: {
    d0: ['Hero with the offer', 'Who it is for', 'What you get', 'Proof', 'FAQ', 'Call to action'],
    d1: ['Hero', 'Services', 'How it works', 'Proof', 'About', 'Contact'],
    d2: ['Intro', 'Case studies', 'Results', 'Call to action'],
    q: ['Intro', 'Questions', 'Next step'],
  },
  flow: {
    lp1: ['Hero with the promise', 'What you get', 'Who it is for', 'How the waiting list works', 'FAQ', 'Join the waiting list'],
    qp: ['Intro', 'Questions', 'Thank you and next step'],
  },
  plan: {
    wl: ['Hero with the promise', 'What you get', 'How the waiting list works', 'Sign up to the waiting list'],
    ap: ['Hero with the offer', 'What you get', 'Pricing', 'Seats left', 'FAQ', 'Application form'],
    nx: ['Applications are closed', 'When it opens again', 'Sign up for the next opening'],
  },
  touch: {
    bp: ['Headline and intro', 'The answer', 'An example', 'Next step: the free resource'],
    ws: ['Hero', 'The problem', 'How it works', 'Results', 'About', 'Book a call'],
    oi: ['Headline', 'What is inside the resource', 'Form', 'Privacy note'],
    ty: ['Confirmation', 'What to prepare', 'What happens on the call', 'Add it to your calendar'],
  },
};
// How to carry a step out: its tasks, in order.
const HOW: Record<string, Record<string, string[]>> = {
  plan: {
    os: ['Editorial calendar', 'Editorial plan', 'Keep both going in all three phases'],
    meta: ['Meta ads, in all three phases'],
    ps: ['Course flow', 'Instructions', 'Access details'],
    np: ['Temporary wait-list opening'],
    com: ['Encourage new members to introduce themselves, share their goal and get to know other members'],
  },
};
// Outreach to a list the person already owns (a target list, their connections): its people are contacts from the start.
const OWN_LISTS: Record<string, string[]> = { system: ['cc'], touch: ['dm'] };
const described = (id: string, build: () => MapDoc) => (): MapDoc => {
  const doc = build();
  const notes = NOTES[id] ?? {};
  const sections = SECTIONS[id] ?? {};
  const lists = OWN_LISTS[id] ?? [];
  const how = HOW[id] ?? {};
  return {
    ...doc,
    nodes: doc.nodes.map((n) => (n.type === 'step' && (notes[n.id] || sections[n.id])
      ? { ...n, data: { ...n.data, ...(notes[n.id] && { note: notes[n.id] }), ...(sections[n.id] && { sections: toSections(sections[n.id].map((title) => ({ title }))) }), ...(lists.includes(n.id) && { lead: true }), ...(how[n.id] && { todo: how[n.id] }) } } : n)),
  };
};

export const TEMPLATES: { id: string; name: string; build: () => MapDoc }[] = [
  { id: 'system', name: 'Acquisition system map', build: described('system', systemMap) },
  { id: 'flow', name: 'Pre-launch growth engine', build: described('flow', launchFlow) },
  { id: 'plan', name: 'Launch plan in 3 phases', build: described('plan', launchPlan) },
  { id: 'touch', name: 'From ad to booked call', build: described('touch', touchpointMap) },
  { id: 'delivery', name: 'Client delivery tracker', build: deliveryTracker },
];
