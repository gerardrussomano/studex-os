import { type OfficeWho } from "@/lib/office/constants";
import { Pixels } from "@/lib/office/pixels";
import { Confetti, Disco, Notes, Prop, PROPS } from "./props";

/** One office, in pixels. */
export const ROOM = { width: 160, height: 128 } as const;
const HORIZON = 58;
const canvas = () => new Pixels(ROOM.width, ROOM.height);

// --- The Hague, through the window ------------------------------------------------
function cloud(p: Pixels, x: number, y: number, w: number) {
  p.rect("white", x + 7, y, 6, 1)
    .rect("white", x + 5, y + 1, 10, 1)
    .rect("white", x + 4, y + 2, w - 9, 1)
    .rect("white", x + 1, y + 3, w - 3, 1)
    .rect("white", x, y + 4, w, 1);
}
function tree(p: Pixels, x: number, size: number) {
  const y = HORIZON - size - 3;
  p.rect("art-wood-dark", x + size / 2 - 1, HORIZON - 4, 1, 4)
    .rect("art-leaf", x + 1, y, size - 2, size)
    .rect("art-leaf", x, y + 1, size, size - 2)
    .rect("art-leaf-dark", x + size - 3, y + 2, 2, size - 3)
    .rect("art-leaf-dark", x + 2, y + size - 2, size - 4, 1);
}
/** Sky and water, the same height in both windows: one view. */
function sky(p: Pixels) {
  p.rect("sky-50", 0, 0, ROOM.width, ROOM.height).rect("art-sky", 0, 0, ROOM.width, 27);
  p.row("art-sky", 6, 29, 17, 1, 4, 41).row("art-sky", 27, 32, 9, 1, 4, 41);
}
/** The Hofvijver, with whatever stands behind it mirrored in broken lines. */
function water(p: Pixels, reflections: [color: string, x: number, w: number][]) {
  p.rect("art-stone-dark", 0, HORIZON, ROOM.width, 2);
  p.rect("art-water", 0, HORIZON + 2, ROOM.width, 20);
  for (const [color, x, w] of reflections)
    for (let j = 0; j < 4; j++) {
      const cut = 2 + ((x + j * 7) % 5) + 2 * j;
      p.rect(color, x + cut, HORIZON + 3 + 2 * j, Math.max(3, w - 2 * cut), 1);
    }
  for (let i = 0; i < 12; i++) p.rect("art-sky", (i * 29) % 157, HORIZON + 5 + ((i * 7) % 9), 5, 1);
}

/** The Binnenhof on the pond, with the ministries behind it. */
function binnenhof(p: Pixels) {
  sky(p);
  cloud(p, 20, 15, 26);
  cloud(p, 112, 11, 22);
  // The two ministry towers with their slanted tops, and the Hoftoren
  p.rect("art-glass", 101, 26, 11, 32).rect("art-glass", 115, 22, 11, 36);
  for (let i = 0; i < 5; i++) {
    p.rect("art-glass", 101 + 2 * i, 25 - i, 11 - 2 * i, 1);
    p.rect("art-glass", 115, 21 - i, 11 - 2 * i, 1);
  }
  for (let y = 27; y < 56; y += 3)
    p.row("white", 102, y, 1, 1, 5, 2).row("white", 116, y, 1, 1, 5, 2);
  p.rect("art-slate", 131, 24, 12, 34)
    .rect("art-slate", 133, 20, 9, 4)
    .rect("art-slate", 136, 17, 5, 3);
  for (let y = 25; y < 56; y += 4) p.row("art-glass", 132, y, 2, 2, 4, 3);
  // The long wing on the water
  p.roof("art-slate", 10, 35, 52, 7, 46).rect("art-brick", 12, 42, 48, 16);
  p.rect("art-stone", 12, 42, 48, 1).rect("art-brick-dark", 12, 56, 48, 2);
  p.row("white", 15, 45, 3, 4, 8, 6).row("white", 15, 52, 3, 4, 8, 6);
  p.row("navy", 16, 46, 1, 3, 8, 6).row("navy", 16, 53, 1, 3, 8, 6);
  p.row("art-brick", 20, 32, 2, 4, 3, 14);
  // The Torentje, the prime minister's little tower
  p.roof("art-slate", 42, 26, 13, 12).rect("art-tulip", 48, 24, 1, 3);
  p.rect("art-brick", 43, 38, 11, 20).rect("art-brick-dark", 51, 38, 3, 20);
  p.rect("art-stone", 43, 38, 11, 1);
  p.row("white", 45, 42, 2, 4, 2, 4).row("white", 45, 50, 2, 4, 2, 4);
  p.row("navy", 46, 43, 1, 3, 2, 4).row("navy", 46, 51, 1, 3, 2, 4);
  // The Ridderzaal: gable, rose window and two slim towers
  p.roof("art-brick", 65, 22, 31, 19)
    .rect("art-brick", 66, 41, 29, 17)
    .rect("art-tulip", 80, 20, 1, 3);
  p.sprite(76, 32, ["..www..", ".wnwnw.", "wnwwwnw", "wwwnwww", "wnwwwnw", ".wnwnw.", "..www.."], {
    w: "white",
    n: "navy",
  });
  p.row("art-stone", 70, 43, 3, 8, 5, 5).row("navy", 71, 44, 1, 6, 5, 5);
  for (const x of [61, 94]) {
    p.roof("art-slate", x, 18, 7, 11).rect("art-brick", x + 1, 29, 5, 29);
    p.rect("art-brick-dark", x + 4, 29, 2, 29)
      .rect("art-stone", x + 1, 29, 5, 1)
      .rect("navy", x + 3, 34, 1, 4);
  }
  tree(p, 100, 10);
  tree(p, 112, 8);
  tree(p, 122, 12);
  tree(p, 136, 9);
  water(p, [
    ["art-brick", 12, 46],
    ["art-brick", 62, 38],
    ["art-leaf-dark", 101, 9],
    ["art-leaf-dark", 123, 11],
  ]);
  // The fountain
  p.sprite(
    126,
    51,
    [
      ".....w.....",
      "....www....",
      "..ww.w.ww..",
      ".w...w...w.",
      ".w...w...w.",
      "w....w....w",
      "w....w....w",
      "w....w....w",
      "w....w....w",
      ".....w.....",
      ".wwwwwwwww.",
      "...wwwww...",
    ],
    { w: "white" },
  );
}

/** The Mauritshuis, the Peace Palace, the Grote Kerk and the Haagse Toren. */
function peacePalace(p: Pixels) {
  sky(p);
  cloud(p, 71, 16, 24);
  cloud(p, 14, 13, 24);
  // The Haagse Toren, thin as an iron
  for (let i = 0; i < 6; i++) p.rect("art-glass", 131 + 2 * i, 21 - i, 12 - 2 * i, 1);
  p.rect("art-glass", 131, 22, 12, 36).rect("art-slate", 140, 17, 3, 41);
  for (let y = 24; y < 56; y += 3) p.rect("white", 132, y, 7, 1);
  // The Grote Kerk
  p.roof("art-slate", 113, 16, 9, 14)
    .rect("art-tulip", 117, 14, 1, 3)
    .rect("art-stone", 113, 30, 9, 5);
  p.rect("art-brick", 112, 35, 11, 23)
    .rect("art-brick-dark", 119, 35, 4, 23)
    .rect("art-stone", 112, 35, 11, 1);
  p.sprite(115, 38, [".ttt.", "tnttt", "tnntt", "ttttt", ".ttt."], { t: "art-tulip", n: "navy" });
  p.rect("navy", 116, 47, 3, 6);
  // The Mauritshuis
  p.roof("art-slate", 17, 33, 34, 8, 18).rect("art-stone", 18, 41, 32, 17);
  p.rect("art-brick", 23, 31, 2, 5).rect("art-brick", 43, 31, 2, 5);
  p.roof("art-stone", 26, 36, 16, 5).rect("art-stone-dark", 18, 41, 32, 1);
  p.row("art-stone-dark", 20, 42, 1, 16, 6, 6)
    .row("navy", 22, 44, 2, 4, 5, 6)
    .row("navy", 22, 51, 2, 5, 5, 6);
  // The Peace Palace and its tall tower
  p.roof("art-slate", 64, 30, 36, 11, 24).rect("art-brick", 66, 41, 34, 17);
  p.rect("art-stone", 66, 41, 34, 1);
  p.row("art-stone", 69, 49, 5, 9, 4, 6).row("navy", 70, 50, 3, 8, 4, 6);
  p.row("art-stone", 70, 44, 3, 3, 4, 6).row("navy", 71, 44, 1, 3, 4, 6);
  p.roof("art-slate", 92, 24, 7, 11).rect("art-brick", 93, 35, 5, 23);
  p.rect("art-brick-dark", 96, 35, 2, 23).row("navy", 94, 38, 1, 4, 1, 1);
  p.rect("art-tulip", 62, 11, 1, 3)
    .roof("art-slate", 58, 13, 9, 13)
    .rect("art-stone", 58, 26, 9, 1);
  p.rect("art-brick", 58, 27, 9, 31).rect("art-brick-dark", 64, 27, 3, 31);
  p.sprite(60, 29, [".www.", "wwnww", "wwnnw", "wwwww", ".www."], { w: "white", n: "navy" });
  p.row("navy", 60, 37, 1, 5, 2, 3).row("navy", 60, 46, 1, 5, 2, 3);
  tree(p, 7, 10);
  tree(p, 48, 8);
  tree(p, 103, 9);
  tree(p, 122, 11);
  water(p, [
    ["art-stone", 28, 24],
    ["art-brick", 59, 44],
    ["art-brick", 112, 11],
    ["art-glass", 131, 12],
  ]);
  // A stork, the bird on the city's arms, on a bit of land in the pond
  p.rect("art-leaf-dark", 16, 71, 26, 4).rect("art-leaf", 18, 70, 20, 1);
  p.sprite(
    23,
    59,
    [
      ".......ww....",
      "......wnwrrrr",
      "......www....",
      "......ww.....",
      ".wwwwwww.....",
      "wwwwwwww.....",
      "nnwwwwww.....",
      "nnnwwww......",
      "....r.r......",
      "....r.r......",
      "....r.r......",
    ],
    { w: "white", n: "navy-900", r: "status-error" },
  );
}

// --- The rooms ----------------------------------------------------------------------
const PANE = { x: 12, y: 9, w: 136, h: 64 };
function room(p: Pixels, wall: string, view: (p: Pixels) => void) {
  p.rect(wall, 0, 0, ROOM.width, 104).rect("white", 0, 0, ROOM.width, 3);
  p.rect("white", 0, 99, ROOM.width, 5).rect("art-stone-dark", 0, 98, ROOM.width, 1);
  // Floorboards
  p.rect("art-wood", 0, 104, ROOM.width, 24);
  for (let y = 104, i = 0; y < 128; y += 6, i++)
    p.rect("art-wood-dark", 0, y, ROOM.width, 1).row(
      "art-wood-dark",
      14 + ((i * 17) % 40),
      y,
      1,
      6,
      4,
      40,
    );
  // The window, its frame and its sill
  p.rect("white", PANE.x - 3, PANE.y - 3, PANE.w + 6, PANE.h + 6);
  p.within(PANE.x, PANE.y, PANE.w, PANE.h, () => view(p));
  p.rect("white", 56, PANE.y, 2, PANE.h).rect("white", 102, PANE.y, 2, PANE.h);
  p.rect("white", 6, 76, 148, 3).rect("art-stone-dark", 7, 79, 146, 1);
}
function chair(p: Pixels) {
  p.rect("navy-900", 63, 101, 34, 3).rect("navy-900", 79, 104, 3, 9);
  p.rect("navy-900", 69, 113, 23, 2)
    .rect("navy-900", 69, 115, 3, 2)
    .rect("navy-900", 79, 115, 3, 2)
    .rect("navy-900", 89, 115, 3, 2);
}
function desk(p: Pixels) {
  p.rect("art-wood", 30, 92, 100, 4).rect("art-wood-dark", 30, 96, 100, 1);
  p.rect("art-wood-dark", 34, 97, 4, 23).rect("art-wood-dark", 122, 97, 4, 23);
}
function laptop(p: Pixels, lid: string, mark: (p: Pixels) => void) {
  p.rect(lid, 67, 78, 26, 13).rect("on-dark-muted", 67, 78, 26, 1).rect("navy-900", 65, 91, 30, 1);
  mark(p);
}

interface Scene {
  back: Pixels;
  body: Pixels;
  front: Pixels;
  laptop: Pixels;
  hands: string;
}
const SCENES: Record<OfficeWho, Scene> = {
  claude: (() => {
    const back = canvas();
    room(back, "sky-50", binnenhof);
    // Bookcase
    back
      .rect("art-wood-dark", 4, 84, 24, 36)
      .rect("navy-900", 6, 86, 20, 9)
      .rect("navy-900", 6, 97, 20, 9)
      .rect("navy-900", 6, 108, 20, 10);
    back.sprite(
      6,
      87,
      [
        "ab.cc.a.bb.d",
        "ab.cc.a.bb.d",
        "ab.cc.a.bb.d",
        "ab.cc.a.bb.d",
        "ab.cc.a.bb.d",
        "ab.cc.a.bb.d",
        "ab.cc.a.bb.d",
        "ab.cc.a.bb.d",
      ].map((r) => r + "acca.b".slice(0, 8)),
      { a: "sky", b: "art-clay", c: "paper", d: "art-tulip" },
    );
    back.sprite(
      7,
      99,
      [
        "cc.aa.d.b.cc",
        "cc.aa.d.b.cc",
        "cc.aa.d.b.cc",
        "cc.aa.d.b.cc",
        "cc.aa.d.b.cc",
        "cc.aa.d.b.cc",
        "cc.aa.d.b.cc",
      ],
      { a: "art-leaf", b: "sky", c: "art-clay", d: "paper" },
    );
    back.rect("art-stone", 8, 111, 9, 7).rect("sky", 19, 110, 5, 8);
    chair(back);
    // Plant
    back.rect("art-clay-dark", 138, 108, 14, 11).rect("art-clay", 137, 105, 16, 3);
    for (const [x, top, w] of [
      [136, 90, 3],
      [139, 80, 4],
      [144, 74, 4],
      [148, 84, 4],
      [152, 92, 3],
    ]) {
      back.rect("art-leaf", x, top + 2, w, 105 - top - 2).rect("art-leaf", x + 1, top, w - 2, 2);
      back.rect("art-leaf-dark", x + w - 1, top + 3, 1, 105 - top - 3);
      for (let y = top + 6; y < 104; y += 5) back.rect("art-leaf-dark", x + 1, y, w - 2, 1);
    }
    const body = canvas();
    // Claude: the little creature from Claude Code
    body.rect("art-clay", 62, 62, 36, 38).rect("art-clay-dark", 62, 97, 36, 1);
    body.row("art-clay", 65, 100, 4, 8, 2, 7).row("art-clay", 84, 100, 4, 8, 2, 7);
    const front = canvas();
    desk(front);
    const lid = canvas();
    laptop(lid, "navy", (p) =>
      p.sprite(
        76,
        81,
        ["...c...", ".c.c.c.", "..ccc..", "ccccccc", "..ccc..", ".c.c.c.", "...c..."],
        { c: "art-clay" },
      ),
    );
    // Mug, papers
    front
      .rect("white", 44, 86, 6, 6)
      .rect("white", 42, 87, 2, 1)
      .rect("white", 42, 88, 1, 2)
      .rect("white", 42, 90, 2, 1)
      .rect("sky", 44, 88, 6, 2);
    front
      .rect("white", 108, 90, 15, 2)
      .rect("sky-ink", 109, 88, 13, 2)
      .rect("art-tulip", 108, 86, 13, 2);
    return { back, body, front, laptop: lid, hands: "art-clay" };
  })(),
  muse: (() => {
    const back = canvas();
    room(back, "paper-2", peacePalace);
    // Lamp
    back
      .rect("navy", 17, 86, 1, 30)
      .rect("navy", 11, 116, 13, 2)
      .roof("art-tulip", 9, 78, 17, 10, 9);
    // A lyre, of course
    back.sprite(
      133,
      92,
      [
        ".ww.........ww.",
        "w..w.......w..w",
        "w..ww.....ww..w",
        ".w..w.....w..w.",
        "...wwwwwwwww...",
        "...w.s.s.s.w...",
        "..ww.s.s.s.ww..",
        "..w..s.s.s..w..",
        "..w..s.s.s..w..",
        "..w..s.s.s..w..",
        "..w..s.s.s..w..",
        "..ww.s.s.s.ww..",
        "...w.s.s.s.w...",
        "...wwwwwwwww...",
        "..wwwwwwwwwww..",
        "..wwwwwwwwwww..",
        "...wwwwwwwww...",
        "....wwwwwww....",
        ".....wwwww.....",
        "....wwwwwww....",
        "...wwwwwwwww...",
      ],
      { w: "art-tulip", s: "art-wood-dark" },
    );
    chair(back);
    const body = canvas();
    // Muse: rounder, with a laurel wreath
    body
      .rect("sky", 64, 60, 32, 1)
      .rect("sky", 62, 61, 36, 1)
      .rect("sky", 61, 62, 38, 35)
      .rect("sky-ink", 62, 97, 36, 1);
    body.row("sky", 66, 100, 5, 8, 1, 1).rect("sky", 89, 100, 5, 8);
    const laurel = [
      "......l....l.....",
      ".l...ll...ll...l.",
      ".ll..ld..lld..ll.",
      ".lld.ld.lld..lld.",
      "..lldddllddlldd..",
      ".ldddddddddddd...",
      "llddllddllddll...",
      ".ll..ll..ll......",
    ];
    const leaves = { l: "art-leaf", d: "art-leaf-dark" };
    body.sprite(59, 55, laurel, leaves);
    body.sprite(
      84,
      55,
      laurel.map((r) => [...r].reverse().join("")),
      leaves,
    );
    const front = canvas();
    desk(front);
    const lid = canvas();
    laptop(lid, "white", (p) =>
      p
        .rect("navy", 77, 82, 6, 1)
        .rect("navy", 77, 82, 1, 5)
        .rect("navy", 82, 82, 1, 5)
        .rect("navy", 75, 86, 3, 2)
        .rect("navy", 80, 86, 3, 2),
    );
    // Tulips
    front.sprite(
      109,
      74,
      [
        "..t...t....",
        ".ttt.ttt.t.",
        ".ttt.tttttt",
        ".ttt..l.ttt",
        "..l...l..l.",
        "..l.l.l.ll.",
        "..ll..l.l..",
        "...l.ll.l..",
        "...lll.l...",
        "..wwwwwww..",
        "..wbbbbbw..",
        "..wwwwwww..",
        "..wbwbwbw..",
        "..wwwwwww..",
        "..wbbbbbw..",
        "..wwwwwww..",
        "...wwwww...",
        "...wwwww...",
      ],
      { t: "status-error", l: "art-leaf-dark", w: "white", b: "sky-ink" },
    );
    return { back, body, front, laptop: lid, hands: "sky" };
  })(),
};

const Layer = ({ pixels }: { pixels: Pixels }) =>
  pixels
    .paths()
    .map(({ color, d }) => <path key={color} d={d} style={{ fill: `var(--${color})` }} />);

/**
 * One office. An ancestor says what happens in it: data-working="true" types,
 * data-act has a break (lib/office/breaks.ts). Everything is drawn once and
 * moves by CSS (app/globals.css).
 */
export function Room({ who }: { who: OfficeWho }) {
  const { back, body, front, laptop, hands } = SCENES[who];
  const { held, hat } = PROPS[who];
  const fill = { fill: `var(--${hands})` };
  // At a party they mirror each other.
  const beat = who === "muse" ? { animationDelay: "-600ms" } : undefined;
  return (
    <svg
      viewBox={`0 3 ${ROOM.width} 120`}
      // A narrower box sees less of the sides, never less of who sits there.
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="absolute inset-0 size-full"
    >
      <Layer pixels={back} />
      <Prop during="party">
        <Disco />
      </Prop>
      <g className="office-self" style={beat}>
        <Layer pixels={body} />
        <g className="office-eyes" style={{ fill: "var(--navy-900)" }}>
          <path d="M70 67h3v7h-3zM87 67h3v7h-3z" />
        </g>
        <Prop during="sing">
          <path className="office-mouth" d="M77 74h6v5h-6z" style={{ fill: "var(--navy-900)" }} />
        </Prop>
        <Prop during="party">
          <Layer pixels={hat} />
        </Prop>
      </g>
      <Layer pixels={front} />
      <g className="office-laptop">
        <Layer pixels={laptop} />
      </g>
      <Prop during="dance sing party">
        <path d="M65 90h30v2h-30z" style={{ fill: "var(--navy-900)" }} />
      </Prop>
      <Prop during="lunch">
        <path d="M66 90h28v1h-28zM69 91h22v1h-22z" style={{ fill: "var(--white)" }} />
      </Prop>
      <g className="office-self office-holds" style={beat}>
        <Prop during="lunch">
          {held.lunch.map((bite, i) => (
            <g key={i} className={`office-bite office-bite-${i + 1}`}>
              <Layer pixels={bite} />
            </g>
          ))}
        </Prop>
        <Prop during="sing">
          <Layer pixels={held.sing} />
        </Prop>
        <path className="office-hand" style={fill} d="M56 85h9v6h-9z" />
        <path className="office-hand office-hand-right" style={fill} d="M95 85h9v6h-9z" />
      </g>
      <Prop during="dance sing party">
        <Notes />
      </Prop>
      <Prop during="party">
        <Confetti />
      </Prop>
    </svg>
  );
}
