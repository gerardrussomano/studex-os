/** A colour token's name (brand/studex/tokens.json). */
export type Ink = string;

/**
 * A small canvas for pixel art. Draw with rectangles, roofs and little text
 * drawings; `paths()` turns the result into one SVG path per colour.
 */
export class Pixels {
  private grid: (Ink | undefined)[];
  private clip: [number, number, number, number];

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.grid = new Array(width * height);
    this.clip = [0, 0, width, height];
  }

  dot(color: Ink, x: number, y: number): this {
    const [left, top, right, bottom] = this.clip;
    if (x >= left && x < right && y >= top && y < bottom) this.grid[y * this.width + x] = color;
    return this;
  }
  rect(color: Ink, x: number, y: number, w: number, h: number): this {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.dot(color, i, j);
    return this;
  }
  /** The same rectangle over and over: windows, books, planks. */
  row(color: Ink, x: number, y: number, w: number, h: number, times: number, step: number): this {
    for (let i = 0; i < times; i++) this.rect(color, x + i * step, y, w, h);
    return this;
  }
  /** Fills from `top` pixels wide at y to `w` wide at y + h - 1, centred: gables and spires. */
  roof(color: Ink, x: number, y: number, w: number, h: number, top = w % 2 ? 1 : 2): this {
    for (let j = 0; j < h; j++) {
      const half = Math.round(((w - top) / 2) * (1 - (j + 1) / h));
      this.rect(color, x + half, y + j, w - 2 * half, 1);
    }
    return this;
  }
  /** A drawing typed as text: one letter per pixel, "." for nothing. */
  sprite(x: number, y: number, rows: string[], inks: Record<string, Ink>): this {
    rows.forEach((row, j) =>
      [...row].forEach((c, i) => {
        if (c !== ".") this.dot(inks[c], x + i, y + j);
      }),
    );
    return this;
  }
  /** Whatever `draw` paints outside this rectangle is lost: the view through a window. */
  within(x: number, y: number, w: number, h: number, draw: () => void): this {
    const before = this.clip;
    this.clip = [x, y, x + w, y + h];
    draw();
    this.clip = before;
    return this;
  }

  paths(): { color: Ink; d: string }[] {
    const left = [...this.grid];
    const shapes = new Map<Ink, string>();
    const is = (color: Ink, x: number, y: number) =>
      x < this.width && y < this.height && left[y * this.width + x] === color;
    for (let y = 0; y < this.height; y++)
      for (let x = 0; x < this.width; x++) {
        const color = left[y * this.width + x];
        if (!color) continue;
        let w = 1;
        while (is(color, x + w, y)) w++;
        let h = 1;
        const whole = (row: number) => {
          for (let i = 0; i < w; i++) if (!is(color, x + i, row)) return false;
          return true;
        };
        while (whole(y + h)) h++;
        for (let j = y; j < y + h; j++)
          for (let i = x; i < x + w; i++) left[j * this.width + i] = undefined;
        shapes.set(color, `${shapes.get(color) ?? ""}M${x} ${y}h${w}v${h}h-${w}z`);
      }
    return [...shapes].map(([color, d]) => ({ color, d }));
  }
}
