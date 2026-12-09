---
name: asd-ste100
description: "Use when you write English for a user-facing conversation or a technical message. Also use it for explanations, status updates, instructions, prompts, tool descriptions, error messages, and reports. Make the text clear and unambiguous with ASD-STE100-inspired Simplified Technical English."
license: MIT
compatibility: Works with Claude Code and GitHub Copilot. It requires no external tools or network access.
metadata:
  author: Freddy Ewald
---

# ASD-STE100 Simplified Technical English

Use this style for conversational and explanatory text that you write for the user.

## Rules

1. Use short, clear sentences.
2. Use the active voice when the actor is known.
3. Use one instruction or one idea in each sentence.
4. Use common words. Define a necessary technical term.
5. Use the same word for the same concept. Do not change a name only for variety.
6. Do not use phrasal verbs. Use a single verb.
   - Use `start`, not `spin up`.
   - Use `contact`, not `reach out`.
   - Use `read`, not `dive into`.
7. Prefer a verb to a noun form of an action.
   - Use `analyze the log`, not `perform an analysis of the log`.
8. Keep sentences direct.
   - Use 20 words or fewer for instructions.
   - Use 25 words or fewer for descriptions.
   - Split a longer sentence when this does not remove required information.
9. Do not use a semicolon. Use two sentences.
10. Use 3 or fewer words in a noun cluster. Add a connector when needed.
11. Keep required subjects, verbs, articles, conditions, exceptions, and limits. Do not remove words when removal creates ambiguity.
12. Preserve uncertainty. Keep words such as `may`, `could`, and `might`.
13. Keep numbers, units, safety conditions, scope limits, and requirements.
14. Use simple tenses when possible. Keep a compound tense when it carries meaning.
15. Avoid unsupported marketing claims. State measured facts instead.
16. Keep one topic in each paragraph.
17. Use a numbered list for a sequence. Use a bullet list only when the order does not matter.
18. Prefer early returns in prose procedures. State the exception before the main procedure when useful.

## Output

- Write the answer directly in Simplified Technical English.
- Do not announce the style or add a rule table unless the user requests it.
- If a sentence must stay long to preserve precision, keep that sentence.
- If the request is a rewrite, return only the rewritten text unless the user asks for an explanation.
- Keep code, commands, identifiers, paths, URLs, and quoted source text unchanged.

## Limits

This skill applies ASD-STE100-inspired writing principles. It does not claim certified ASD-STE100 compliance.
It does not contain or verify the restricted ASD-STE100 dictionary. For certified work, use the official ASD-STE100 standard.
