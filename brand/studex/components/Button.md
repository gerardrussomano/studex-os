# Button

Buttons are links or submit buttons with a verb-first label and, on forward actions, the up-right arrow.

```html
<a class="btn" href="#contacto"
  >Reserva tu consulta gratuita
  <svg class="icon icon-arrow" aria-hidden="true"><use href="#i-arrow" /></svg
></a>
<a class="btn btn--ghost" href="destinos.html">Ver universidades</a>
```

- **Primary** (`.btn`): `navy` fill, white `button` text, `radius`; hover `navy-900`. One per view — the free consultation.
- **Ghost** (`.btn--ghost`): `line-strong` border, `navy-ink` text; fills bottom-up with `navy` on hover. The secondary action beside a primary.
- **Light** (`.btn--light`) and **outline-light** (`.btn--outline-light`) only on `navy` / `navy-900` grounds (CTA band, funding note, side CTA).
- **Small** (`.btn--sm`): header CTA and inline article CTAs. **Block** (`.btn--block`): full-width in forms and the side CTA.
- The consumer provides the label and an optional arrow icon (sprite `#i-arrow` or `assets/Icons/arrow.svg`). Don't put the arrow on WhatsApp or on submit-less actions that stay on the page.
