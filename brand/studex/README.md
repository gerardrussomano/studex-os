Studex helps students from Spain study in the Netherlands — choosing a degree and university, Studielink, the motivation letter, DUO and allowances, housing. The brand is a calm, editorial academic consultancy run by people who made the same move: _By students, for students._ Pages read like a well-set university prospectus — serif headlines, quiet paper ground, hairline rules, one navy and one sky blue.

## Content fundamentals

- **Voice.** First person plural for Studex, _tú_ for the reader: “Te acompañamos de la primera duda al primer día de clase.” Warm, direct, practical; no hype, no exclamation marks in headings.
- **Honesty over promise.** Say what is real: “decirte con honestidad qué opciones tienes, sin falsas expectativas.” Never guarantee admission or grants.
- **Concrete numbers and dates.** Fees, deadlines and costs are stated exactly with their year and source: “2.694 € por curso en 2026-27”, “15 de enero de 2027”. Spanish formatting: `2.694 €`, `0 €`, non-breaking space before `€`; dates written out (“1 de mayo de 2027”), short form in timelines (“15 ene 2027”).
- **Casing.** Sentence case for headings, buttons and nav. Headings end with a full stop when they are a sentence (“Un proceso claro, en cuatro pasos.”), not when they are a label (“Preguntas frecuentes”). Eyebrows, section indexes, categories and table heads are UPPERCASE via `text-transform`, never typed in caps.
- **Dutch terms stay Dutch** and are explained once: _numerus fixus_, _Studielink_, _WO / HBO_, _DUO_, _zorgtoeslag_, _huurtoeslag_, _introweek_, _BSN_.
- **Buttons** start with a verb and say what happens: “Reserva tu consulta gratuita”, “Ver universidades”, “Enviar consulta”, “Calcula tu caso”. The free first consultation is the one conversion goal — repeat it, in varied words.
- **Languages.** The site ships in ES (default), CA and EN, switched with `ES · CA · EN` in the header. Keep copy parallel across the three.
- **No emoji** anywhere on the site. Social content can be looser, but the site never decorates with emoji.

## Visual foundations

**Colour.** Ground is `paper` (warm off-white), with `paper-2` for tinted bands and `white` for raised panels (cards, forms, calendar). Headings and titles in `navy-ink`, body in `text`, secondary in `muted` — use `muted` on `white` or at 18.66px+ on `paper`, since small `muted` on `paper` is 4.38:1. `navy` fills primary buttons, CTA bands and pressed chips; `navy-900` is the dark section and footer. `sky` is the logo's accent and is **decorative only on light grounds** (dots, rules, timeline markers, the big quote mark); when the accent must be read — eyebrows, numbers, links, icons — use `sky-ink`. On `navy-900`, `sky` may be text (7.3:1). Text on dark grounds is `white` for headings, `on-dark` for copy, `on-dark-muted` for secondary.

**Type.** Two families: `serif` (Newsreader, optical sizes) for everything that reads as a headline, number or title — `display`, `heading`, `title`, `subtitle`, `quote`, `stat`, `numeral` — always weight 400 with slight negative tracking; italics only for an emphasised phrase inside the h1. `sans` (Hanken Grotesk 400/500/600) for `body`, `lead`, `heading-sans` (h3), `button`, `nav`, `label`, `small`, `caption`, `eyebrow`. Numerals are lining; tabular in tables, counters and countdowns. Headline sizes are fluid `clamp()`s — the style values are their maxima.

**Layout.** Content sits in a `container` (1200px) with a fluid `gutter`; each band is a `.section` with fluid `section` padding. Section headers (`.sh`) sit on a 12-column grid: a numbered index (“01 Por qué Holanda”) over a `line-strong` rule in columns 1–3, the h2 in 4–11. Two-column splits use 5/7 or 7/5 fractions; aside columns go sticky below `header-h`. The sticky header is translucent `paper` with backdrop blur and hides on scroll down.

**Lines, not boxes.** Structure is drawn with hairlines: `line` between list rows and grid columns, `line-strong` for the top rule of an index, the steps row and form controls, `line-dark` on dark grounds. Lists (services, why-reasons, cities, guides, FAQ, quotes) are open rows with top and bottom hairlines — not cards.

**Cards and radii.** Panels that hold a task — form, calendar, uni-card, guide-card, type-card, deadline card, CTA band — use `radius-lg` (10px) and a 1px `line` border. Buttons and inputs use `radius` (6px); photos `radius-sm` (4px); chips and the WhatsApp pill `radius-pill`.

**Shadows.** Almost none. `shadow-card` only on the deadline card floating over the hero photo; `shadow-float` only on the WhatsApp pill; `shadow-focus` as the glow around a focused field.

**Imagery.** Full-bleed or 4:5 photographs of Dutch cities — canals, bikes, the Dom tower at dusk — never stock people or offices. The hero photo bleeds off the right edge with a navy-900 gradient at the foot and a small uppercase place tag. Photo credits sit under the image in `caption`. Uni-cards use 16:9 crops on a `paper-2` placeholder.

**Motion.** One easing, `cubic-bezier(.2, .7, .2, 1)`, 200–500ms. Hover moves are small and directional: arrows nudge up-right 2px, ghost buttons fill bottom-up with navy, link underlines draw from the left, city rows indent 12px. Sections fade in on reveal; a university marquee scrolls at 70s and pauses on hover. Everything stops under `prefers-reduced-motion`.

**States.** Hover darkens primary to `navy-900`; light button goes to `sky-50`. Focus is a solid 2px `sky-ink` outline offset 3px (6.1:1 on white); fields instead take a `sky-ink` border plus `shadow-focus`. Pressed chips fill `navy`. Past timeline items drop to 55% opacity; the next one gets a `sky` dot with a `sky-50` halo and a “Próximo plazo” tag.

## Iconography

One brand glyph does most of the work: the **up-right arrow** from the logo mark (`assets/Icons/arrow.svg`, a 170×171 path), used at 0.7em after every button and link-arrow label and at the end of list rows, in `sky-ink` (white inside primary buttons). Interface glyphs are 24px, 1.6px-stroke, round-capped lines (`menu`, `close`). Third-party marks (WhatsApp, Instagram, TikTok) appear only on contact channels and footer socials, at 17–22px. No icon font, no emoji, no illustrative icons — list items carry a serif number (`01`, `1`) instead of an icon. Small round dots in `sky` separate inline tags and marquee items.

## Logo

Use the vector logo: `assets/Logos/studex-logo-navy.svg` (navy wordmark “studex”, sky arrow and “academic consulting”) on light grounds, `assets/Logos/studex-logo-white.svg` (white wordmark) on `navy`, `navy-900` and photos. In the header the visible logo is 40px tall (34px under 960px). `assets/Logos/studex-logo.png` is the original raster version, kept for places that can't take SVG; on dark grounds it is inverted to white (`filter: brightness(0) invert(1)`). `studex-mark.svg` — the sky arrow on a navy rounded square — is the favicon and app icon; use it where the wordmark won't fit.

## Using the components

The site is plain HTML + CSS — no framework. `components/bundle.css` carries every component's rules and loads the two Google fonts; wrap a page (or snippet) in `.sx` to get the base type and colours. Each component's README gives the markup and when to use it.
