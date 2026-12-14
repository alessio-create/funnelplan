---
name: journey-map
description: Map a customer journey or funnel in Sitemap Studio, step by step, from the goal and topic down to every touchpoint, decision and loop. Use when the user asks for a customer journey, a funnel map, a marketing plan as a flow, the steps that bring someone from a channel to a sale or a booked call, or "map this in Sitemap Studio".
when_to_use: 'Phrases such as map my funnel, customer journey, touchpoints, how do people get from the ad to the call, draw it in Sitemap Studio, mappa del funnel, customer journey map'
allowed-tools: mcp__plugin_sitemap-studio_sitemap-studio__*
---

# Map a customer journey

You build the map with the Sitemap Studio tools; the person watches it appear in the open app (`npm run dev` in the Sitemap Studio folder, then http://localhost:5173). The map they have open is the one you change: read it first.

1. **Read what is there.** Call `get_map`. If it already holds a journey, ask whether to extend it or start a new one (`new_map` starts another map and opens it; the one that was open stays in the person's maps).
2. **Settle the brief.** Ask for, or infer and confirm in one line: the goal (the outcome the journey is for, such as a booked call, a sale, an install) and the topic (what it is about, for whom). Save them with `set_brief`. Every later step serves them.
3. **Draw the spine first.** One `start` step (who the people are), then the main path to one `goal` step, with `add_step` and `after` so each step connects to the one before. Labels are 2 to 5 words; each description is one plain sentence on what happens there. Set `platform` when a step happens on a named channel.
4. **Add the branches.** Channels that feed the same landing page, a yes/no `add_decision` where people split (both answers must go somewhere), and loops back (retargeting, reminders) with `connect` and `dashed: true`. An ad, social or content step is a channel, never a single post: label it with the channel's name alone ("Instagram", "Meta", "Google Ads") and set its `platform`; the same platform used paid and organic is two steps. Posts belong to the organic channels (social, content): their single posts go on the channel's calendar, not on the map. Lay them on their days with `plan_posts` when the person asks for a content calendar (a date, a hook as the title, a format; never an invented result), and read them back with `get_map`. A paid channel (an ad) has no calendar and `plan_posts` refuses it: it has a budget, set with `update_step` (`reach.budget`) only from a number the person gave.
5. **Pages and forms get sections.** For every page or form step, pass its sections top to bottom (Hero, Features, FAQ...). A thank-you page is a step of its own, between the page and what follows it. An email, a message or a call comes only after a step where people leave their contact (a form, a booking, a payment, a thank-you page): only leads get them, and `check_map` flags the ones people can reach without an opt-in. Where something is tracked or triggered (a pixel event, a contact saved, a sequence started), say so with `update_step` and `fires`. For the other pages of a whole website, each one a card hanging from its home, use the site-plan skill.
6. **Instructions.** For each step, three short imperative lines on how to carry it out (`update_step` with `todo`), serving the goal and topic.
7. **Lay it out and check it.** Call `arrange`, then `check_map`. Fix every structural issue it lists (dead ends, unreachable pieces, decisions missing a Yes or a No) before you finish.
8. **Report** in a few lines: the goal, the main path in order, what is still to write, and what you could not decide.

Rules: never invent prices, results, numbers or testimonials; if something must be measured, write what to measure, not a number. Keep the person's existing pieces unless they ask to remove them.
