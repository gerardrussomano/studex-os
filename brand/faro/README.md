Faro builds websites for small businesses in the Netherlands and Catalonia: a short intake, an AI-drafted first pass, a human review, live in days. The identity rests on one idea: **every business has its own light.** At night, sailors recognise a lighthouse by its _character_, its own rhythm of flashes, written on every nautical chart (Faro's is `Fl(2) R 6s`: two red flashes every six seconds). Everything here comes from that chart: its precision, its colour code, its notation. Nothing is decoration.

Build every Faro surface from these rules. Where a rule names a token, use the token, never its value.

## The logo

The mark is the word **faró**: lowercase Familjen Grotesk, tracked −3%, with the chart's symbol for a lighthouse, a teardrop _flare_, rising from the final o at 55°. It reads as the accent of _faró_, Catalan for a beacon, and as light leaving the lens.

- Use `faro-logo-day.svg` on `surface` by day and `faro-logo-night.svg` on night grounds. The flare is always `beam`; the word follows `text`.
- On a red ground, or in one-colour print, use `faro-logo-mono-night.svg` or `faro-logo-mono-white.svg`.
- Use the symbol alone (the ó, `faro-symbol-day.svg`, `faro-symbol-night.svg`) only where the name is already present: avatars, stamps, card backs. `faro-app-icon.svg` and `faro-favicon.svg` put it on a `night-900` tile.
- In product UI, inline the logo so it follows the theme (see SiteHeader).
- Keep clear space equal to the height of the o on every side. Minimum: 20px tall on screen, 8mm in print; symbol 16px.
- Never retype the word, change the flare's angle or colour, add a stroke or shadow, or set the logo in title case.

## Colour

The palette is a nautical chart's: **night** (the sea after dark), **chart white** (deep water), **shallows** (pale water, the North Sea side), **buff** (land, the Mediterranean side), and the **red** and **green** of sector lights. Each has a ten-step ramp; build components only from the semantic roles.

- Ground pages on `surface`; raise panels, selected rows and table hovers to `surface-raised`, one step only. Invert a band (footer, a featured section) to `surface-inverse` with `text-inverse`.
- Set text in `text`; anything skimmable in `text-muted`. Both pass 4.5:1 on every surface in both themes.
- Red has two jobs and no others: `action` fills the one primary button per view, and `beam` is the light itself (the flare, character bars, lights that are on). Inline links use `link`. Never red text for emphasis, never red backgrounds for sections.
- `positive` means live or done, `caution` means waiting on the client, `critical` means an error. Each always comes with a word; red and green also differ in lightness.
- Use `surface-info` (shallows) for information and `surface-note` (buff) for guidance and tips. They hold the two coasts in one palette on purpose.
- Lines: `line` for decorative hairlines, `line-strong` for edges that carry meaning (fields, quiet buttons, table rules). `focus` draws every focus ring.
- The **Night chart** theme is designed, not inverted: action lightens to red-400 with dark labels, links to red-300, and panels step up to night-800. Check new pairings in both themes.

## Typography

Two voices and one notation, each with a job.

- **Familjen Grotesk** sets everything people read: display, headings, body, labels. It is also the logo's face, so the brand speaks with one voice. Its single-storey a and sharp terminals carry the character; don't add more.
- **Newsreader** is for long-form only: case studies, journal articles (`article`) and clients' words (`quote`). It's the logbook's voice. Never use it for headings or UI.
- **IBM Plex Mono** is chart notation: light characters, coordinates, dates, step numbers, table heads (`annotation`, `figure`). Sentence case, no tracking games. If a mono line doesn't carry information, delete it.
- Scale: `display-xl` 96 · `display` 64 · `h1` 48 · `h2` 40 · `h3` 32 · `h4` 24 · `lead` 20 · `body` 16 · `label` 15 · `small` 14 · `annotation` 12. Headings are weight 600, never bold-italic, never all caps.
- Tighten tracking as size grows (−3.5% at 96, −1% at 24, 0 at 16); loosen line height as it shrinks (0.94 at display, 1.5 for body, 1.6 for articles).
- Keep body and articles within `measure` (66 characters). Use tabular lining figures for prices, dates and tables. Use real quotes and apostrophes (“ ” ’), hang opening quotes in pull quotes.
- Every style is tested in Dutch (ij), Catalan (l·l, à, ç), Spanish and English. Set `lang` on any passage in another language.

## Layout and space

- Lay pages on 12 columns (`layout-margin` 48, `layout-gutter` 24, `layout-max` 1280); 8 columns on tablet; 4 on phones (`layout-margin-phone` 20, `layout-gutter-phone` 16).
- Compose asymmetrically: a hero headline across 8 columns with its lead aligned to the bottom of the last 4; content in 7 with an aside in 4 and one column of air. Never centre a whole page.
- Take every gap from the spacing scale (`space-1` 4 … `space-10` 128). Pad sections `space-9` on desktop and `space-8` on phones; leave `space-7` between a heading and what it introduces; group related items at `space-4` to `space-6`.
- One focal point per view. Let whitespace separate before a line does; let a line separate before a box does.

## Shape and line

- Everything is square (`radius-none`): buttons, fields, cards, images, sections, like a chart.
- Only things that mean light are round (`radius-light`): status lights, radios, the light in a sector diagram, the current stage in a tracker. If it's round, it's a light.
- Structure comes from 1px hairlines. No drop shadows, except `shadow-overlay` on menus and dialogs. No gradients, no blur, no glass.

## Accessibility

- Text meets 4.5:1 and meaningful edges 3:1 in both themes; the pairs are checked in the colour notes.
- Every interactive element shows a 2px `focus` ring at 2px offset. Hit areas are at least 44px.
- State is never colour alone: lights come with words, errors with a written fix.
- Motion respects Reduce Motion: flashing lights and arrow nudges stop, things sit where they end.

## Components

Each is drawn from the tokens and the shared stylesheet `components/bundle.css`.

- **Button** · **Field** · **Choice**: square controls; radios are lights.
- **Notice** · **StatusLight**: messages and states, each led by a light.
- **CharacterBars**: the signature device, and progress.
- **ProjectLight** · **IntakeStep** · **Packages** · **CaseCard** · **Testimonial**: the screens Faro's clients actually see.
- **SiteHeader** · **Footer**: the frame of every page.
