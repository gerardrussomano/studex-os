# Chip

Toggle chips filter a list (type of university, city) in place; the pressed one is filled navy.

```html
<div class="filter-row" role="group" aria-label="Filtrar por tipo">
  <span>Tipo</span>
  <button class="chip" type="button" aria-pressed="true">Todas</button>
  <button class="chip" type="button" aria-pressed="false">Investigación (WO)</button>
</div>
```

- State lives in `aria-pressed`; styling follows it (`navy` fill, white text). Unpressed: `line-strong` border, `navy-ink` text, `radius-pill`.
- The row label is an `eyebrow`-style span in `muted`; put a `.filter-count` (“6 universidades”) after the last row.
- Use only for filters; never as tags or badges.
