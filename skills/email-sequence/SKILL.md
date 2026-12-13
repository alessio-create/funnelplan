---
name: email-sequence
description: Plan and write an email sequence inside a Sitemap Studio journey: how many emails, when each one goes out, and the first emails written in full, each serving the map's goal. Use when the user asks for an email sequence, a nurture or onboarding flow, follow-up emails, or "how many emails should I send".
when_to_use: 'Phrases such as email sequence, nurture emails, onboarding emails, follow-up, how many emails, sequenza email, email di benvenuto'
allowed-tools: mcp__plugin_sitemap-studio_sitemap-studio__*
---

# Plan and write an email sequence

1. **Read the journey.** `get_map`. Find where the sequence starts (usually after a form or a sign-up) and the goal it must lead to. If the brief (goal, topic) is missing, ask for it and save it with `set_brief`.
2. **Decide how many, and why.** Propose a count and a schedule in days from the trigger (for example 5 emails on days 0, 1, 3, 6, 10), each with one job: deliver what was promised, get the first use, show the key feature, handle the common objection, ask. Say it is a judgment, not a benchmark. Wait for an OK if the person wants to choose.
3. **Add them in a chain.** One email step each with `add_step` (kind `email`, `after` the previous one), the label "Email N · <its job>", a one-line description with its day.
4. **Write the first three in full** with `write_content`: a subject line under 50 characters, a preview line, then a short plain-text body that sounds like a person, one link, one ask, signed by the sender. The rest get their subject and description, marked to write.
5. **Branch where it matters.** If the goal can happen mid-sequence, add a decision after the email where it usually does ("Booked a call?"): Yes to the goal, No to the next email.
6. **Check it.** `check_map`; fix dead ends. Report the schedule as a short table and what is left to write.

Rules: no invented results, numbers or testimonials; no false urgency; plain text, no long dashes.
