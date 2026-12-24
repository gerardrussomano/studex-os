# Virtual office: design

Approved in conversation on 24 December 2026, with two changes by the founder: clicking Muse opens Muse in a new tab, and the office is on the home page instead of a page of its own.

## Intent

The home page of the ERP shows the Studex office in The Hague, with Claude (the Claude Code character) and Muse at their desks. The founders see at a glance who is working on what, and hand out work without leaving the ERP.

## What it does

- **Scene.** On the home page, under the greeting; no menu entry. Pixel art: two offices side by side, one view of The Hague (Hofvijver, Binnenhof, the towers, the Peace Palace) running through both windows. On phones they stay side by side, cropped around the characters. When the chat opens, the offices make room for it (on phones it opens below them).
- **Characters.** Claude is the Claude Code character. Muse gets one of our own in the same style. They type while they work, and sit and blink while they don't. Nothing moves under `prefers-reduced-motion`.
- **Bubble.** "Estoy trabajando en …" in the reader's language, for jobs from the office and for work done from their own apps. Both founders see it. It names the kind of work, never a person. No bubble when idle.
- **Click Claude:** a chat opens beside the scene. Claude does the job with the assistants' existing tools and answers; links to what it saved appear under the answer, and the rest of the home page is refreshed.
- **Click Muse:** opens https://muse.ai/ in a new tab.

## Rules

- Same access as every assistant (DECISIONS 79-86): look up, add and edit; never delete, send, issue or pay. "Only looks" in Settings also holds here.
- One job at a time per founder, 50 requests a day per founder, at most 25 steps and 4 minutes a job.
- Each founder sees their own chat. Chats are erased after 30 days, and at once when someone they mention is anonymised.
- What is typed goes to Anthropic. Through Neon's AI service it passes through Neon too. The chat and the sub-processors page say so.

## Non-goals

Claude can't see chats from its own apps. The bubble can't show work outside the ERP. No calls to Muse from the ERP.

## Approaches

1. **The ERP runs Claude itself (chosen).** Work happens at once, in view. Pay per use.
2. **A note on the desk** that the assistant picks up in its own app. Free, but nothing happens until someone opens that app.

Within 1, the app calls the Messages API and runs the tools in its own process. The tools, their checks and their log already live there, and Neon's service offers only that API.

## Connection

- `ANTHROPIC_API_KEY`: direct, `claude-opus-5-6`.
- Otherwise `NEON_AI_GATEWAY_TOKEN` and `NEON_AI_GATEWAY_BASE_URL` (already on Vercel): `claude-opus-5-5`, because Neon doesn't list 5.6 on 24 December 2026. It needs prepaid credit in Neon (at least $5; it stops below $2).
- Neither: the chat says Claude isn't connected and what to do.

## Left to the builder

The drawing, the exact wording, and how often the page asks for news (every 2 s while someone works, every 20 s otherwise, never in a hidden tab).
