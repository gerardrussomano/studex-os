# Logos

- `studex-logo-white.svg` — the full logo as a vector: white “studex” wordmark, sky (`#5EB4CA`) arrow and “academic consulting”. For dark grounds (`navy`, `navy-900`, photos). The preferred logo file; scales to any size.
- `studex-logo-navy.svg` — the same vector with the wordmark in `navy` (`#172E50`); arrow and “academic consulting” stay sky. For light grounds (`paper`, `paper-2`, `white`).
- Both SVGs have a 635×320 viewBox with empty space above and below the mark: the drawing fills roughly the middle 70% of the height, so size the image ~1.4× the visible logo height you want.
- `studex-logo.png` — the original raster logo (sky arrow + navy “studex” wordmark + “academic consulting”), 480×145, transparent. Header at 40px tall (34px under 960px). On `navy-900` invert it to white with `filter: brightness(0) invert(1)`. Inks: navy `#102a4f` wordmark, sky `#5eb5cb` arrow (raster values; tokens `navy` / `sky`). Copied byte-for-byte from studexconsulting.eu/assets/img/studex-logo.png.
- `studex-mark.svg` — the favicon: sky (`#5EB4CA`) arrow on a navy (`#172E50`) square with 14/64 corner radius. Use as app icon, avatar or where the wordmark won't fit. Copied from /assets/img/favicon.svg.
- Keep clear space of at least the arrow's height around the logo. Never recolour, stretch or set the wordmark in another font. Prefer the SVGs over the PNG; use the white SVG on dark grounds instead of inverting the PNG.
