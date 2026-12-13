---
name: site-plan
description: Plan the website behind a page in Sitemap Studio, as a tree of pages each with its sections (hero, features, FAQ, form...), starting from a library of project types and industries. Use when the user asks for a sitemap, the pages of a site or a funnel, the sections of a landing page, or to plan a website before building it in Lovable, v0, Bolt or Cursor.
when_to_use: 'Phrases such as plan the site, sitemap, which pages do I need, sections of the landing page, website structure, struttura del sito, pagine del sito'
allowed-tools: mcp__plugin_sitemap-studio_sitemap-studio__*
---

# Plan a site

A page or form step on the journey map stands for a website. Its site is a tree of pages; each page has typed sections. The person sees it by opening that card's site in the app.

1. **Find the page.** `get_map`, then pick the page or form step the site belongs to (ask if there are several). `get_site` shows what it already holds.
2. **Start from the library when it fits.** `list_library` gives the project types (website, landing page, lead magnet, webinar, sales or VSL, quiz, booking) and industries (general, law firm, SaaS, coach or creator, local business, e-commerce, agency). Ask which ones match, then `start_site`. Industries carry their rules: a law firm site leaves out testimonials, comparisons and promised results; keep it that way.
3. **Shape it to the person's business.** Adjust with `plan_site`: rename pages, add or remove pages (parent by title or id), and give each page its sections top to bottom with a type, a short block name and, when known, the copy. Standard pages (404, privacy, cookies, terms) stay at the bottom of the tree.
4. **Write only what is known.** Section copy comes from the brief and what the person told you; testimonials and numbers stay as placeholders that say to add real ones.
5. **Check and hand off.** `get_site` to read it back, then tell the person: the pages in order, what each page must get done, and that Export > Copy as prompt turns the plan into a prompt for their site builder.
