---
name: site-plan
description: Plan the website behind a page in Sitemap Studio, as a tree of pages each with its sections (hero, features, FAQ, form...), starting from a library of project types and industries. Use when the user asks for a sitemap, the pages of a site or a funnel, the sections of a landing page, or to plan a website before building it in Lovable, v0, Bolt or Cursor.
when_to_use: 'Phrases such as plan the site, sitemap, which pages do I need, sections of the landing page, website structure, struttura del sito, pagine del sito'
allowed-tools: mcp__plugin_sitemap-studio_sitemap-studio__*
---

# Plan a site

Every page of a site is a card on the journey map, joined to the ads and emails around it by arrows. A site is a home page card and the page cards that hang from it; each page has typed sections. The person sees the pages on the map, inside a quiet outline, and as a tree by opening the site.

1. **Find the site.** `get_map`, then pick the page or form step the site starts from, its home (ask if there are several). A line that says "home of a website" or "a page of the website" already belongs to one. `get_site` takes the id of any page of the site and shows the whole tree, with each page's card id.
2. **Start from the library when it fits.** `list_library` gives the project types (website, landing page, lead magnet, webinar, sales or VSL, quiz, booking) and industries (general, law firm, SaaS, coach or creator, local business, e-commerce, agency). Ask which ones match, then `start_site`. A funnel arrives with its pages already joined by arrows in the order people meet them; a website hangs in its tree only. Industries carry their rules: a law firm site leaves out testimonials, comparisons and promised results; keep it that way.
3. **Shape it to the person's business.** Adjust with `plan_site`: the first page is the home, every other page names its parent by id or title. Give a page the id `get_site` showed to keep its card and everything on it; leave the id out for a new page; a page left out is removed with its arrows. Each page gets its sections top to bottom with a type, a short block name and, when known, the copy. To change one page only, use `update_step` on its card id. Every site has its four standard pages (404, privacy, cookies, terms) already: they are not cards, and `get_site` lists them.
4. **Join the pages to the journey.** A page takes arrows like any step: `connect` the landing page to its thank-you page, and the thank-you page to the first email. On the page where something is tracked or triggered, say so with `update_step` and `fires`, one short line each ("Meta Pixel: Lead", "CRM: save the contact", "Email sequence starts"). Only name tools the person uses.
5. **Write only what is known.** Section copy comes from the brief and what the person told you; testimonials and numbers stay as placeholders that say to add real ones.
6. **Check and hand off.** `get_site` to read it back, `arrange` if the new cards crowd the map, then tell the person: the pages in order, what each page must get done, what fires where, and that Export > Copy as prompt turns the plan into a prompt for their site builder.
