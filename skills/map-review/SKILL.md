---
name: map-review
description: Review a customer journey in Sitemap Studio like a strategist: run the health check, find dead ends, missing decisions, steps with no content or no instructions, pages with no sections, and say what to fix first. Use when the user asks to check, review, audit or improve their funnel or journey map.
when_to_use: 'Phrases such as check my funnel, review the map, what is missing, is this journey complete, controlla il funnel, cosa manca'
allowed-tools: mcp__plugin_sitemap-studio_sitemap-studio__*
---

# Review a journey map

1. `get_map` and `check_map`.
2. Read it against its brief (goal and topic). If there is no brief, say so first: without a goal the review can only check structure.
3. Report, most important first, at most seven lines:
   - structure: what `check_map` flags (no goal, dead ends, unreachable pieces, decisions missing a Yes or a No, an email, message or call that people reach without leaving their contact);
   - the path: does every channel reach the goal, and is there a way back for people who do not convert (a dashed loop);
   - content: steps still to write, pages with no sections (`get_site`), steps with no "how to do it";
   - one sentence on the weakest step and why.
4. Offer to fix the structural issues directly (`connect`, `add_decision`, `update_step`), and ask before writing content or changing the brief.

Never grade with invented benchmarks: the app's simulation rates are example assumptions, and so are yours.
