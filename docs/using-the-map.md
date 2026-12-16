# Using the map

Press `?` anywhere in the app for the list of shortcuts. On a Mac, read `Ctrl` as `⌘`.

## The top bar

From left to right:

- **The map's name.** Click it for the map menu (below). Double-click it to rename the map where it stands.
- **The view switch:** **Plan** (`P`), **Map** (`M`), **Feed** (`F`) and **Simulate** (`S`).
- **Structure** (`O`): the Health check's score for how the map holds together (goal, arrows, decisions, opt-ins), and how many steps are written ("Structure 92 · 3/14 written"). It opens the Overview. On an empty map it reads **Overview**.
- **Display:** always there.
  - **On the map:** switches that each show only when the map has something for them.
    - **Site pages:** every page of each site. Off, each site shows its main pages only. Saved in the map.
    - **Organic contents:** the planned posts of each organic channel, as cards under it. Click a post card to open its channel's calendar. Kept per browser, off until you turn it on.
    - **Found on the site**, **Said by you** and **Proposed:** on a map drawn from a website, the cards the site proves, the steps you confirmed exist, and the cards Claude proposed. Off fades those cards and their arrows, so the other groups stand out. Said by you shows once the map has a Said card. Kept per browser.
  - **Lines:** **Weight** (1 to 6px) and **Gap from the card** (0 to 10px), with **Reset**. Kept per browser.
- **Export:**
  - **Copy as prompt:** the pages, in the order visitors reach them, with their sections and copy, where each one sits in its site and what fires on it, ready to paste into Lovable, v0, Bolt or Cursor.
  - **Image:** PNG at 2x.
  - **Vector:** SVG.
  - **Map file:** the map as `.json`.
- **Share:** copies a link that holds the whole map. See [Share links](how-it-works.md#share-links).

## The map menu

Under the map's name:

- **This map:** its name and description, edited in place, and a count of its pieces, decisions and written steps.
- **Your maps:** every map you made, the most recently edited first, the open one marked. Open any of them, rename it, duplicate it, download it as `.json` or delete it (you confirm in the row). Past 8 maps, a search field appears.
- **New map:** a **Blank map**, **From a template**, **Describe it to Claude** (Claude draws the map from your words), **Start from a website** (below), or **Open a .json**.

A new map, a template, a drawing by Claude, a website, a `.json` file and a share link each open as a map of their own. Nothing replaces the map you had.

While Claude draws a map, a card under the top bar shows the progress over any view: the map's name once Claude has written it, how many steps so far with the last four by name, then the arrows being joined, the time taken and **Stop**. The browser tab's title says "Drawing your map" with the step count, and reads "Map ready" if the map was finished while you were in another tab.

### Start from a website

On the start screen or under **New map**. Type an address, say whether it is **Yours**, **A client's** or **A competitor**, and press **Read site**. Funnelplan reads the home page, the sitemap, up to five pages that matter (contact, booking, pricing, signup, shop, about) and any Tag Manager or Google tag (GT-) container, then lists what those pages prove. When no Google Analytics is seen there, it also reads up to three of the site's own scripts, where a site often adds it in its own code after cookie consent.

- **Channels:** social profiles linked from the site, and ad tags (Meta, Google Ads, LinkedIn, TikTok, X, Reddit, Pinterest).
- **Capture:** email forms and list tools, booking links and widgets (Calendly, Cal.com, Acuity, HubSpot, Google Calendar, and for restaurants OpenTable, Tock and Toast Tables), chats.
- **Shop:** a shop or a checkout.
- **Measured on the site:** Google Analytics, Tag Manager and Google tag containers. Analytics that waits for cookie consent (a script held back by Cookiebot, iubenda, CookieYes, OneTrust or Complianz, or added by the site's own code after consent) is listed with "loads after cookie consent" in its proof, never as firing on every visit.

Each finding has a checkbox and shows its proof as found (the link, the tag, the form) and on how many pages it was seen. Channels, Capture and Shop start ticked; what is measured starts unticked. At the top, what the read could not see. Under the findings, **What the site cannot show**: the questions the site leaves open. Tick what to keep, then **Build the map**: only ticked findings become cards, and each card's description says where its proof is. What is measured becomes a line in "What fires here" of the page it was on. What a website cannot show (whether ads run, what happens after a signup, where customers come from) becomes sticky notes beside the map, never cards. A competitor's map is named "Competitor: <domain>".

A page built in the browser (a React or similar app) is opened in the Chrome or Edge on your computer, headless, and read as it shows; the list at the top says so. With no browser found, set `FUNNELPLAN_BROWSER` to one.

**Draw a strategy with Claude**, beside Build the map, turns the scan into a whole funnel, from the first touch to the goal, as a new map named "<domain> strategy". Each ticked finding keeps a card that starts with its proof ("Linked from…", "Found:…"). Every step the site does not prove starts with "Proposed:" and says why: the app adds "Proposed:" to any card that has no proof from the scan, and removes cards for what is only measured. For a competitor, Claude drafts what they appear to run and the gaps you could use, all marked Proposed. Claude is told never to invent numbers, prices, results or testimonials.

When you wrote a brief (what you say about the business, or your answers to what the site cannot show), a step you say already exists starts with "Said:" and a few words of what you said, such as "Said: a welcome email goes out after each order". The site does not prove it, but it is not Claude's idea either. With an empty brief there is nothing you said, so the app turns any "Said:" card into "Proposed:".

**For a client.** Pick **A client's** before reading the site: the brief is called "The client's brief", and Claude writes the map for the client to read, so you can send it with **Share**. The map is named after the site, as for your own.

**Compare with competitors.** For your site or a client's, the brief takes up to two competitors' addresses, kept with the brief. **Draw the strategy** reads them first, the same way as the site; if one cannot be read, it says which and why, and nothing is drawn. The map gets an orange note under the brief, "Compared with …": what only they have and who, what only you have, and what you both have, from what each site's pages prove. Claude sees the same comparison: a proposal taken from a competitor names it ("Proposed: rival.com takes bookings on WhatsApp"), and nothing a competitor has counts as found on your site.

On a map drawn from a website, a card shows a small tag before its kind: **Found** (solid outline) when its description starts with its proof ("Found:", "Linked from"), **Said** (solid outline, muted words) when it starts with "Said:", **Proposed** (dashed) when it starts with "Proposed:". The card hides the words "Said:" and "Proposed:", since the tag says it; the panel shows the full text. When you know a proposed step already exists, click **It exists** at the top of its panel: it becomes Said. **Back to proposed**, on a Said step, does the reverse, and undo works on both. To accept a proposal as part of the plan, delete "Proposed:" from the start of the card's description: its tag goes away. The Display menu's **Found on the site**, **Said by you** and **Proposed** switches fade one group or another.

**What to do first.** Claude gives every proposal a turn: **now** for the few steps the funnel cannot work without (within the time and budget of your brief), **next** for what follows, **later** for what can wait. The tag on the card says it ("Proposed · now"). To change it, open the card: under its top bar, **When to do it** has Now, Next and Later; click the one that is on to clear it. The Plan lists every proposal under **What to do first**, grouped by turn in the order of the journey, with its reason and the same three buttons. Once a step exists, click **It exists**: it leaves the list. A card that is found or Said has no turn.

It needs Funnelplan running on your computer: the site is read from there, and only public websites (nothing on your own network).

## Plan

One page for what the plan says, and under it what it rests on. It opens on the channels and their total.

- **What to do first**, under the channels: on a map drawn from a website, Claude's proposals by turn (Now, Next, Later, then those not sorted yet), each with why and its turn to change. Only when the map has proposals.
- **Channels:** the total of every channel against your target first, then every channel that brings people in, one row each.
  - An **ad** gets a budget. A paid card on the map shows the budget for the plan's window ("€1,500 over 30 days"), and nothing until you type one.
  - An **organic channel** gets your followers. Its posts are the ones on its calendar inside the plan's window, unless you type a number: yours wins.
  - A **list** gets the people it reaches.
  - Each row shows its views, its clicks, how many become leads, how many reach the goal and what each one costs.
- **Strategy:** write it yourself, or let Claude draft it from the plan's own numbers.
- **The project:** what it is, the goal and how many people should get there in how many days, the topic, the audience, the niche, when the window starts, and the currency.

Where you have no number of your own, a tag under each number opens the published figure it comes from, with its period, its region and its source page. Every other default is an example and says so in amber. Where nothing is published, the field stays empty. See [Where the numbers come from](how-it-works.md#where-the-numbers-come-from).

## Map

A dark canvas with 16 touchpoint types (start, ad, social, content, email, message, page, form, call, booking, payment, community, data, system, task, goal), yes/no decisions, lanes, sticky notes and dashed loops back.

- **Select a piece** and its path lights up.
- **Lines** are drawn like a metro map, each in the colour of the card it leaves. They pass behind no card or note, and go around the lanes they do not belong to.
- **Cards** keep their size at every zoom, and their text never spills out.
- **Hover a card** for a peek at what it holds.

### The floating bar

At the bottom of the map:

| Button | What it does | Key |
|---|---|---|
| Select | Drag draws a selection box | `V` |
| Hand | Drag moves the map | `H` |
| + Step | Opens the add menu. With a card selected, the new step comes after it, connected | `A` |
| Decision | A question with a Yes way and a No way. It follows the pointer, and a click puts it | `D` |
| Sticky note | Placed the same way. With a card selected, it lands on that card | `N` |
| Lane | Placed the same way | `L` |
| Undo, Redo | Through the map's history | `Ctrl Z`, `Ctrl Shift Z` (also `Ctrl Y`) |
| Zoom out, Zoom in, Fit | Fit shows the whole map | `-`, `+`, `.` |
| Arrange | Lays out the whole map **Left to right** or **Top to bottom** | |
| Help | **Shortcuts**, **How a map works**, **README on GitHub** | `?` |

### Adding steps and arrows

- **The "+" on a card.** Point at a card and the dot on the side its arrows leave by is a "+". Click it (or press `A` with the card selected), pick what comes next, and the new card lands beside it, already connected, its name ready to be typed.
- **The add menu.** A search field with the cursor in it, what usually follows that kind of card first, then every kind with its number key. `↑` `↓` move, `Enter` adds the one marked, `1` to `0` add their kind, `Esc` closes it.
- **Number keys.** `1` to `0` add Start, Ad, Social, Page, Form, Email, Message, Call, Booking and Goal.
- **Drawing an arrow.** Drag from any dot onto another card, anywhere on it. Let go on the empty canvas and the add menu opens there, for a card at that spot.
- **The "+" on an arrow.** Point at an arrow for the "+" that puts a step between its two ends. The cards after it move along to make room.
- **Moving an arrow.** Select it, then drag one of its ends to another card.

### Editing in place

Decisions, lanes and sticky notes are edited where they stand: double-click one, or select it and press `Enter`. A selected decision also shows **Arrows** (its connections) and the share of people who answer **Yes**, for the simulation.

### Frames

- **Organic and Paid.** An ad, social or content card is the channel itself: its title is the channel ("Instagram", "Meta"), and its kind line says whether the traffic is paid or organic ("Organic · Social", "Paid · Ad"). Channels of the same traffic share a frame when they are neighbours and nothing else stands between them. The Organic frame's tab has **Open calendar**, the Paid frame's tab **Open budget**.
- **Sites.** A site of more than one page gets a quiet outline with its name. Dotted lines show which page hangs from which. **Main pages** folds it to its entry page, the pages an arrow touches and the ones you marked to stay ("3 of 9 pages"). **All pages** brings the rest back. **Open site** opens the site board. Nothing is deleted when a site is folded.

### Double-click on a card

- A **page** or **form** opens its site board.
- An **organic channel** opens its calendar.
- A **paid channel** opens its row in the Plan.

`Enter` on a selected card does the same.

## The side panel

Select a card and its panel opens on the right, with its place in the order ("4 of 14") and arrows to the previous and next piece.

- **The step's board,** one filled button at the top of the panel: **Site board** on a page (and on a form that is one page of a bigger site), with the site's page count; **Calendar** on an organic channel, with its post count; **Budget** on a paid channel, which reads "none" until a budget is set and opens its row in the Plan.

Four tabs:

- **Content:** what the step says, in named fields (an email's subject and preview line, an ad's headline and button, a page's sections). Also:
  - **Write** or **Improve** with Claude (`Ctrl Enter` in the content), streamed in place;
  - the step's **brief** and its three instructions for whoever carries it out (**Write them with Claude** fills them);
  - **What fires here:** a pixel event, a conversion, a contact saved in the CRM, an email sequence that starts. A thank-you page, a form, a payment and a booking suggest the usual ones in one tap. It is a note for whoever builds it and changes no simulation number;
  - **Notes**, including the sticky notes placed on the card;
  - for a page or form, its address and a live preview of the real page.
- **Flow:** the arrows in and out, with a way to add, label or remove one.
- **Numbers:** the step's numbers for the simulation, each with its source. Here you also switch on **People leave their contact here** (the step makes leads) and mark a step as automatic.
- **Style:** the touchpoint type, an emoji icon, the platform and the colour.

The second tab of the panel is **Chat**.

## Feed

The same map as an outline, in the order a person meets each piece: one way to its end before the next, the whole "If yes" way before the "If no" way, and ways side by side grouped as "3 ways in".

- **Pick a row** and the step opens beside it, shown as what it is: an email with its subject and preview line, an ad with its headline and button, a page as its sections. Write it in place, with Claude's Write in reach.
- **Drag a row** and the map follows: siblings trade places, any other step is taken out of its chain and put where you dropped it, the arrows rewired, as one undo step. **Move up** and **Move down** do the same (`Alt ↑`, `Alt ↓`).
- **Filter** the outline to what is still to write. **Write all with Claude** writes every step that has no content yet, one after another.
- `J` and `K` (or `↓` and `↑`) move between steps. `Enter` puts the cursor in the open step's first field.

## The site board

Open a site (double-click any of its pages, or **Open site** on its outline) to see its pages as a tree.

- Each section is drawn as a small mockup with its copy, visual notes and button.
- Add a section from the foot of any page card, open one with its expand icon, and drag one by its grip to reorder.
- Under the tree sit the four standard pages every site has (404, privacy, cookies, terms), each starting from a short outline you make yours.
- **Start from a library** builds a site from a project type (website, landing page, lead magnet, webinar, sales or VSL, quiz, booking funnel) and an industry (law firm, SaaS, coach, local business, e-commerce, agency). Every page arrives with its sections, and each section says how to write it. A funnel arrives with its pages already joined by arrows. **"+ Page"** suggests what usually comes next.
- It zooms and pans like the map (wheel, pinch, keys, any mouse button, minimap). It is a view of the map's own cards: a page added there is a card on the map, and undo covers both.
- The chat opens there too: describe the site and Claude plans its pages and sections.
- `Esc` closes the open page, then goes back. `.` fits the whole site.

## The editorial calendar

Open an organic channel (double-click its card, press `Enter` on it, click its posts line, or click one of its post cards).

- A month, Monday first, today marked, the plan's window tinted.
- Drag a post to another day, double-click a day to add one, and open a post to write its hook, format, status, caption and live address.
- **This channel** or **All organic:** every organic channel's posts on one calendar, each with its channel's colour and name. A paid channel is never there.
- Claude writes a post from the map's goal, topic and audience, or **Plan posts with Claude** proposes a schedule for the window as dashed posts you keep (**Keep all**) or discard.
- The posts inside the plan's window are what the forecast counts.
- Arrow keys move between days, `Enter` opens the day, `N` adds a post, `Delete` removes the open post (it asks first), `Esc` goes back.

## Simulate

Send a crowd through the map. Dots travel along the arrows, each step lets a share of people through, every card counts who reached it, and red puffs show where people drop out.

- With a budget or posts in the plan, the crowd is the people who clicked. With none, it is a number you choose.
- Every rate is yours, a published figure or an example, and says which.
- Whoever is not a lead stops at an email, a message or a call. The readout counts the leads next to the people who convert.
- An automatic step (an email sent by itself, a results page) lets everyone through unless you type a share.
- **Runs:** runs that play to the end are kept with the map (the last 12), each with **Replay** and **Forget**.
- **What if:** change one step's share for one run, and the result says how it compares with the map's own numbers.
- A run that converts no one names the furthest step anyone reached.

## Health and the Overview

Press `O` or click the Structure pill. The Overview shows the goal and topic, a structure score, and **What to fix**:

- no goal;
- pieces nobody reaches;
- dead ends;
- decisions missing a Yes or a No;
- an email, a message or a call people can reach without leaving their contact (it names the step they come from);
- a thank-you page nothing leads to.

Content is counted on its own line ("0/14 written").

### Leads

An email, a message or a call can only reach someone who left their contact. People become leads at a form, a booking, a payment, a page with a form section, a thank-you page (the card says "Leads in"), or any step you switch on in its Numbers tab. An email that opens the journey, or one with the people it reaches typed in, is a list you already own: its people are leads from the start.

## Chat

**Chat** (`/`, or the Chat pill at the bottom right) opens in the right panel, next to the map. It needs the app running on your computer with Claude Code (see [Getting started](getting-started.md#connect-claude)).

- **Describe a strategy** on an empty map and Claude draws it.
- **Ask a question** and Claude answers without touching anything.
- **Ask for a change** and it lands as one undo step, with a card that says what changed and an **Undo**.
- **Ask for the words of a step** and the draft waits in the chat until you **Keep** it. Rework a draft with Shorter, Another angle or 3 variants.
- **Click a card** while you chat and it becomes what you are talking about.
- Write the next message while Claude works: it is sent when Claude is done.
- The switch next to Send turns Claude on or off. **Clear chat** empties the chat and leaves the map as it is.

## All shortcuts

| Keys | What they do |
|---|---|
| `1` to `0` | Add Start, Ad, Social, Page, Form, Email, Message, Call, Booking, Goal |
| `A` | Add a step: after the selected card, already connected; on a selected arrow, between its two ends; with nothing selected, on its own |
| `↑` `↓` | In the add menu: move through the steps; type to search, `Enter` adds the one marked, `Esc` closes it |
| `D` | Place a decision: it follows the pointer, a click puts it |
| `L` | Place a lane the same way |
| `N` | Place a sticky note (with a card selected: on that card) |
| `V`, `H` | Select (drag draws a box) or Hand (drag moves the map) |
| `P`, `M`, `F`, `S` | Plan, Map, Feed or Simulate |
| `O` | Overview and map health |
| `/` | Open the chat |
| `Enter` | Send to Claude; on a selected page, open its site; on a decision, lane or note, edit its text |
| `.` | Fit the whole map; on a site board, the whole site |
| `+`, `-` | Zoom in or out (so do the wheel, a pinch, and a drag of the board with any button) |
| `Esc` | Clear the selection, then close the chat; on a site, close the page, then go back |
| `Delete` | Delete what is selected |
| `Ctrl Z` | Undo |
| `Ctrl Shift Z`, `Ctrl Y` | Redo |
| `Ctrl Enter` | In a step's content: write or improve it with Claude. In Notes: add the note |
| `Ctrl D` | Duplicate |
| `Ctrl S` | Save as `.json` |
| `?` | The list of shortcuts |
| `J`, `K` | In the Feed: the next or the previous step (also `↓` and `↑`); `Enter` puts the cursor in its first field |
| `Alt ↑`, `Alt ↓` | In the Feed: move the open step one place up or down |
| `←` `→` `↑` `↓` | In a calendar: move between days; `Enter` opens the day, `N` adds a post, `Delete` removes the open post, `Esc` goes back |
