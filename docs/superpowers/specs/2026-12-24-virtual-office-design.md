# Virtual office: design

Approved in conversation on 24 December 2026, with two changes by the founder: clicking Muse opens Muse in a new tab, and the office is on the home page instead of a page of its own.

**Changed later that day**, at the founder's request: Claude runs in each founder's own Claude account instead of through the API or Neon, and both take breaks between jobs. The parts below say how it is now.

## Intent

The home page of the ERP shows the Studex office in The Hague, with Claude (the Claude Code character) and Muse at their desks. The founders see at a glance who is working on what, and hand out work without leaving the ERP.

## What it does

- **Scene.** On the home page, under the greeting; no menu entry. Pixel art: two offices side by side, one view of The Hague (Hofvijver, Binnenhof, the towers, the Peace Palace) running through both windows. On phones they stay side by side, cropped around the characters. When the chat opens, the offices make room for it (on phones it opens below them).
- **Characters.** Claude is the Claude Code character. Muse gets one of our own in the same style. They type while they work, and sit and blink while they don't. Nothing moves under `prefers-reduced-motion`.
- **Bubble.** "Estoy trabajando en …" in the reader's language, for jobs from the office and for work done from their own apps. Both founders see it. It names the kind of work, never a person. When idle they take turns at a break: a joke, a song, a dance, lunch (12:00-15:00), or a party together.
- **Click Claude:** a chat opens beside the scene. Claude does the job in the founder's own account, with the assistants' existing tools, and answers here; links to what it saved appear under the answer, and the rest of the home page is refreshed.
- **Click Muse:** opens https://muse.ai/ in a new tab.

## Rules

- Same access as every assistant (DECISIONS 79-86): look up, add and edit; never delete, send, issue or pay. "Only looks" in Settings also holds here.
- One job at a time per founder, 50 requests a day per founder. Not collected within 5 minutes or not answered within 20, it is closed.
- Each founder sees their own chat. Chats are erased after 30 days, and at once when someone they mention is anonymised.
- What is typed goes to Anthropic, under the founder's personal plan. The chat, Settings and the sub-processors page say so.

## Non-goals

Claude can't see chats from its own apps. The bubble can't show work outside the ERP. No calls to Muse from the ERP.

## Approaches

1. **The ERP calls Claude through the API.** At once and in view, but pay per use on top of the plan. Built first, then dropped.
2. **The ERP starts a scheduled task in the founder's Claude account (chosen).** Covered by the plan, and the answer still arrives in the office. It takes a moment to start, and Anthropic calls it experimental.
3. **Clicking Claude opens claude.ai**, like Muse. Nothing to set up, but the work leaves the ERP. It stays as a second link while an account isn't connected.

Signing in to Claude from the ERP with a personal plan isn't allowed: Anthropic keeps that for its own apps.

## Connection

- The founder creates the task with our instructions, an API trigger and only the Studex connector, and pastes its address and token in Settings. Only the task's id is kept from the address; the token is encrypted.
- "Pedir" saves the request and starts the task, with an empty message.
- Two tools for Claude only: `get_office_request` hands over the request that waits for that founder, once, with their last exchanges; `answer_office_request` puts the answer in the chat.
- Meanwhile every tool call of that founder's Claude shows in the bubble, and links to what it saves are collected.
- If it can't start, the text goes back into the field with the reason. While it works or when it stops, a link opens the session on claude.ai.

## Left to the builder

The drawing, the exact wording, and how often the page asks for news (every 2 s while someone works, every 20 s otherwise, never in a hidden tab).
