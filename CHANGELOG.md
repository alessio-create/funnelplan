# Changelog

## Unreleased

## 0.4.2 (2026-12-22)

- **Claude's last line is never lost:** Claude Code sends its answer as one JSON event a line, and the reader took only whole lines. When the last event, the one that holds the answer, came with no line break after it, the answer was dropped and the chat said Claude Code ended without an answer. The reader (`eventReader` in `src/chatText.ts`) now also reads what is left when the stream closes. (#67)
- **Agents with their marks:** Funnelplan knows which agent writes through its MCP server (Claude Code, Codex, Gemini CLI, Cursor, VS Code with Copilot, Windsurf, or another one), from the name its client gives when it connects. A step's notes show each agent's comment with the agent's logo beside its name; a sticky note names its agent in words, and on a card the latest comment shows the agent's own letter (no logo on the map). "Codex updated the map" says who changed it. Comments and notes from before read as Claude's, as they were. (#66)
- **The Agents panel:** **Agents** in the map menu lists every agent with its logo, whether it has connected to this computer and when it was last seen, and the line that connects it, with this computer's path to the MCP server (and `FUNNELPLAN_HOME` when you set it), ready to copy. ChatGPT is listed as what it is: it reaches only an MCP server on the web, so the panel points to Codex. (#66)
- **The app cannot sign as an agent:** the MCP server keeps its own record of what each agent wrote (`agent-items.json`: on which map, on which card, with which words). A comment or note is an agent's only where that record says so: one the app sends as an agent's, one moved to another card or map, and a note you rewrite are yours. Delete an agent's comment and bring it back with Undo: it is the agent's again. A map new to this computer (a share link, a file, a duplicate, another computer) shows its agents' items as "Imported · says Codex", muted, with no logo and no agent letter: never as the agent's own words, never as yours. A map file that cannot be read for a moment refuses the save, which the app sends again, instead of being checked against nothing. Undo keeps every change made while a save answered. (#66)

## 0.4.1 (2026-12-16)

- **Time limits:** reading a website stops at 60 seconds and gives what it read by then, saying the rest was left out; before, a slow site could take about four minutes. A Claude request stops at 10 minutes and says so, instead of running until the tab closes. (#64)
- **The app and Claude take turns saving:** when both change the map in the same instant, neither change is lost and the map's revision never goes back; one waits a few milliseconds for the other. (#63)

## 0.4.0 (2026-12-16)

### License

- **License: GNU AGPL 3.0.** From this version Funnelplan is under the AGPL-3.0-only, not MIT: anyone who shares a changed copy, or runs one for others as a website or service, must publish its full source under the same license. 0.3.0 and earlier stay under MIT. (#61)

### Strategy from a website

- **The brief:** Draw a strategy with Claude first asks what a website cannot prove: the goal, what is sold and its price, who it is for, the ad budget, the time each week, and an answer to each question the site leaves open. Claude builds on it and never contradicts it: no ad budget means no paid channel proposed, little time means fewer, automated steps. The goal and audience go into the map, the brief is a note beside it, and it is kept per website in this browser. (#54)
- **Said, next to Found and Proposed:** on a map drawn from a website, a step you say exists (in the brief, or with **It exists** in its panel) is tagged Said, not Proposed, and has its own Display switch. (#57)
- **Client mode:** read **A client's** site and draw the strategy from the client's brief, written for the client to read. For your site or a client's, add up to two competitors: they are read the same way, the map gets a note of what only they have, what only you have and what you both have, and a proposal taken from a competitor names it. (#58)
- **What to do first:** on a map drawn from a website, every Proposed card gets a turn, now, next or later, set by Claude from your brief and changed in the card's panel. The tag says it ("Proposed · now"), and the Plan lists the proposals by turn, each with its reason. Claude can set it too over MCP. (#60)

### Reading a website

- **More of what a site runs is found:** restaurant booking on OpenTable, Tock and Toast Tables; the X, Reddit and Pinterest ad pixels; Google tag containers (GT-) and the Google Analytics inside them; and Google Analytics a site loads in its own code after cookie consent, marked "after cookie consent". (#51)

### The map

- **No start screen before the map:** opening the app, or a share link, no longer shows the start screen (or the last map) for a second before the map it opens. (#56)
- **A map opens readable:** never under 80% zoom, its first pieces against the left edge and the next ones in view; a card is the same at every zoom, its section line included. (#36)
- **The score says what it measures:** the top bar reads "Structure 100 · 0/20 written". (#37)
- **Frame tabs show whole:** a one-card Organic or Paid frame keeps its name and count, its button as an icon. (#38)
- **The view tabs stay put** when the score fills in. (#40)
- **The start screen has a main heading** for screen readers. (#43)

### Plan and Simulate

- **The Plan opens on its channels and their total;** the project's fields are at the end. (#42)
- **Dates read "16 Dec 2026"** in the Plan and the Calendar, whatever the browser's language. (#41)
- **A page's published conversion counts once, where people convert:** the landing-page figure (Unbounce 2024, the share who send a form, book or buy) is now used only on a page with a form or one that leads to a form, a booking, a payment or the goal. A page that only leads to another page moves people on at the example rate, and a form, a booking or a payment reached only from such pages lets everyone on, marked "counted on the page". Before, every page applied it again, so a funnel with two pages before its form forecast about ten times fewer leads (a €1,500 Google Ads budget on a map drawn from calendly.com: 0.3 leads, now 3). (#53)
- **A loop back takes whoever does not go on:** in Simulate, people who pass a step take its plain arrows, and a dashed loop beside them (retargeting, try again) takes the people who leave. Before, half of those who went on could be sent back along the loop. Someone who fails a form and loops back is no lead. (#55)

### Phones

- **On a phone:** Play no longer covers the day, the Plan's verdict takes two lines, the view tabs are 40px tall, and Export is in the bar. (#39)
- **On a phone, the website address field is full height** in Start from a website. (#58)

### Docs

- **README pictures of 0.3.0:** a new demo (read calendly.com, Claude draws, Found and Proposed, a budget and its source, Simulate), sharper and at 12 fps; every screenshot retaken; two new ones for Start from a website and Found/Proposed. (#59)

## 0.3.0 (2026-12-16)

### Start from a website

- **A map from a real website:** type the address of your own site or a competitor's, on the start screen or under New map. Funnelplan reads its home page, its sitemap, the pages that matter and its Tag Manager containers, and lists what they prove (social profiles, ad tags, email forms, booking links, chats, a shop, analytics), each with its proof and how many pages it was seen on. Tick what to keep and **Build the map**: every card says where its proof is, and what a site cannot show becomes a sticky note. Only public websites are read. (#29)
- **Sites built in the browser are read too:** such a page is opened in the Chrome or Edge on your computer, headless with an empty profile, and read as it shows. Each page read gets a short summary. (#30)
- **Draw a strategy with Claude:** from a scan, a whole funnel as a new map. Found things keep their proof; every step the site does not prove starts with "Proposed:". (#30)
- **Found and Proposed tags:** on a map drawn from a website, each card says whether the site proves it or Claude proposed it, and two Display switches fade one group or the other. Deleting "Proposed:" from a card's description accepts it. (#31)

### Share and live copy

- **Share links open on GitHub Pages:** a link shared from your computer opens the map at https://alessio-create.github.io/funnelplan/, the app without Claude, rebuilt from `main` on every merge. The same address is the live demo. (#33)

### The map

- **Display is always there:** its Lines settings (weight, gap from the card, Reset) are back, and the switches under "On the map" show only when the map has something for them. (#28)
- **The step's board in the panel:** a page has **Site board**, an organic channel **Calendar** and a paid channel **Budget**, as one button at the top of its panel. (#28)
- **A card while Claude draws a map:** it shows the map's name, the steps as they arrive, the time and Stop, over any view. The browser tab's title says when the map is ready. (#28)
- **Organic channels in Simulate:** with no published click rate they send nobody on, so their 0 is amber and the Simulate bar names them. (#27)

### Plan and calendar

- **A forecast of 0 says what is missing:** the Plan names the channels with no budget, no posts or no people reached. (#27)
- **Posts outside the plan's window** are faded and marked "not counted" on the calendar, and the Plan says how many posts fall inside it. (#27)

### Claude

- **Claude not connected:** the chat shows how to connect it, the Claude buttons are off and say why, and a failed request stays under its button with Try again. (#27)
- **Real dialogs:** "How a map works" and "Describe your map" keep the focus inside, and Esc or a click outside closes them. (#27)

### Fixes

- **Frames:** a channel on its own gets no frame, and the "Organic" and "Paid" tabs are never cut short. (#27)
- **Easier to read:** the Feed shows step names in full, the minimap is off while the side panel is open, a card's section line hides when zoomed out without changing the card's size, and on a phone the Simulate bar fits one row. (#27)
- **Panel counter:** the side panel's step counter stays on one line. (#28)
- **Your map is never saved over by a broken read:** the app and Claude saving at the same moment no longer leave a half-written map file, and a map file that cannot be read is refused instead of being replaced by an empty map. (#32)
- **The local server stays up** when Claude Code quits before reading a long request, or when a request has an empty body. (#32)
- **Dialogs stay open under `npm run dev`:** Start from a website, Describe your map, How a map works and Keyboard shortcuts closed as they opened in development. (#32)
- **Phones:** Display is in the top bar as its eye, so its switches and Lines can be reached; the zoom note no longer covers the tools; the panel header keeps its next-piece arrows in view. (#32)
- **The website scan refuses more private addresses** written in IPv6 forms (IPv4-compatible, NAT64, 6to4). (#32)

### Docs

- **A README and guides for the launch:** getting started, using the map, how it works, privacy and security, is it safe, troubleshooting and development, plus issue and pull request templates. The shortcut list's Redo line is fixed. (#26)

## 0.2.0 (2026-12-15)

- **Sitemap Studio is now Funnelplan.** The repository moved to github.com/alessio-create/funnelplan (the old address redirects), the plugin and its MCP server are called `funnelplan`, and maps live in `~/.funnelplan`. A computer that already has `~/.sitemap-studio` keeps using it, so no map moves.

### Plan and forecast

- **A Plan view:** one page for the project, its goal and target, topic, audience, niche, time window and currency, with one row per channel and totals against the target. Claude can draft the strategy from the plan's own numbers. (#7)
- **Numbers with their source:** budgets and posts bring people in, and where you have no number of your own the app starts from a published figure and names its source, period and region. Where nothing is published, the field stays empty. (#7)
- **A brief for every map and every step:** a map has a goal and a topic, each step has three instructions for whoever carries it out and a short brief at the top, and Claude reads all of them when it writes. Claude can also fill a step's brief. (#1, #18, #19)

### The map

- **A floating bar:** select and hand tools, add a step, decision, note or lane, undo and redo, zoom, arrange and help, all in one bar at the bottom. Decisions, notes and lanes are edited in place. (#6)
- **Easier connecting:** the "+" on a card adds the next step already connected, an arrow dropped on the empty canvas opens the add menu there, the "+" on an arrow puts a step between its two ends, and an arrow's ends can be moved. (#16)
- **Lines like a metro map:** new routing, each line in the colour of the card it leaves, arrowheads attached to their lines, and lines that go around cards, notes and lanes. (#11, #14)
- **Organic and Paid frames:** a card is the channel itself ("Instagram", "Meta"), and neighbouring channels of the same traffic share a frame with a link to their calendar or their budget. (#12, #16)
- **Leads:** an email, a message or a call only reaches people who left their contact, and Health names the step people come from when they can reach one without opting in. (#9)
- **Automatic steps:** an email or a page that goes out by itself is marked "Sent automatically" or "Automatic" and lets everyone through in the simulation. Tracking and scoring are listed under what fires on a step, not drawn as steps. (#21)
- **Notes on cards:** a card's Comment is now Notes, and a sticky note placed on a card shows up in that card's notes. Decisions, notes and lanes follow the pointer and land where you click. (#20)
- **Display:** at most two switches, each shown only when the map has something for it: Site pages folds every site to its main pages, and Organic contents shows the planned posts as cards under each organic channel. (#22, #24, #25)
- **Readable when zoomed out:** frame tabs and Yes/No tags stay on their frames and arrows, and a goal card is green. (#17, #18)

### Channels and the editorial calendar

- **A calendar for every organic channel:** a month with the plan's window tinted, posts you drag between days, and a post editor for hook, format, status, caption and live address. "All organic" puts every organic channel on one calendar. Claude can write a post or propose a schedule. (#12)
- **The forecast counts the calendar:** the posts inside the plan's window are the posts the forecast uses, unless you type a number. (#12)

### Sites and pages

- **The site board:** a page card opens the website behind it as a tree of pages, each section drawn as a small mockup, with the four standard pages (404, privacy, cookies, terms). Claude can plan a site's pages and sections. (#2, #13)
- **Libraries of ready pages:** start a site from a project type (website, landing page, lead magnet, webinar, sales or VSL, quiz, booking funnel) and an industry. (#3)
- **Every page is a card on the journey map:** the thank-you page sits between the landing page and the first email, joined by arrows. A big site can fold to its main pages. (#8, #16)
- **The live page inside the map:** give a page its address and see the real page in the side panel and the Feed. (#1, #13)

### Feed and writing

- **One step editor:** named fields for emails, ads and page sections, typing that is never lost on a view switch, and Claude's drafts in a preview you keep, discard or try again. (#5)
- **A better Feed:** an outline in the order people meet each step, the open step shown as what it is, rows that show their kind, and dragging a row reorders the map. (#16, #19)

### Simulate

- **Simulation from budgets and posts:** the crowd is the people your channels bring in. (#7)
- **Saved runs and a what-if:** runs are kept with the map, and a what-if changes one step's share for a single run. The bar stays on one line. (#19, #20)
- **A run that converts no one explains itself:** it names the furthest step anyone reached. (#21)

### Claude

- **Chat in the right panel:** ask a question, ask for a change (with Undo) or ask for the words of a step, next to the map. The tab is called Chat and shows Claude's mark when it is connected. (#13, #15)
- **Answers that read like the work:** formatted answers, drafts shaped like an email or an ad, a status line while Claude works, and Shorter, Another angle and 3 variants on a draft. (#17)

### Maps and files

- **Every map is kept:** the menu under the map's name lists every map you made, with rename, duplicate, download and delete. A new map, a template, a file or a share link opens as a map of its own. (#10)

### Claude Code

- **A Claude Code plugin:** the map tools plus four skills (`journey-map`, `site-plan`, `email-sequence`, `map-review`). (#4)
- **19 MCP tools:** `plan_posts` joins the tools that read and build the map. (#12)

## 0.1.0 (2026-12-13)

- **First public version:** a journey map with Feed, Health and Simulate, Claude through the local Claude Code CLI, and an MCP server for Claude Code.
- **A loop back is the way back for whoever does not go on:** people who move on from a step take its plain arrows; a dashed loop beside them (Retarget, Try again) now takes the people who leave instead, and someone who loops back from a form is not counted a lead. A loop that is a step's only way out still works as before. On the calendly.com map, half of the Pricing page's converters used to go down "Retarget non-signups": 3 leads, now 5 (277 clicks x 30% x 6.6%).
