# DeadlineCard

A floating white card announcing the next application deadline with a live day count.

```html
<div class="deadline">
  <p class="deadline-label">Próximo plazo</p>
  <p class="deadline-date">15 de enero de 2027</p>
  <p class="deadline-text">Cierre en Studielink de los grados con numerus fixus</p>
  <p class="deadline-count">Faltan <strong>79</strong> días</p>
</div>
```

- Sits over the hero photo, overlapping its left edge; the only element with `shadow-card`.
- Label: `sky-ink` uppercase with a `sky` dot in a `sky-50` halo. Date in serif `navy-ink`; count in `muted` with a tabular `strong`.
- The consumer provides the date, description and count (the site computes “Faltan {n} días” / “Es hoy”).
