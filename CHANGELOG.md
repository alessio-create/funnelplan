# Changelog

## Unreleased

- **Start from a website reads sites built in the browser:** such a page is opened in the Chrome or Edge on your computer, headless with an empty profile, and read as it shows. Each page read gets a short summary.
- **Draw a strategy with Claude:** from a scan, a whole funnel as a new map. Found things keep their proof; every step the site does not prove starts with "Proposed:".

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
