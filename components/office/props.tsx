import type { ReactNode } from "react";
import type { Act } from "@/lib/office/breaks";
import type { OfficeWho } from "@/lib/office/constants";
import { Pixels } from "@/lib/office/pixels";

/** What comes out during a break: a sandwich, a lyre, a disco ball. */
const canvas = () => new Pixels(160, 128);
const Layer = ({ pixels }: { pixels: Pixels }) =>
  pixels
    .paths()
    .map(({ color, d }) => <path key={color} d={d} style={{ fill: `var(--${color})` }} />);

/** Only there during these breaks. */
export const Prop = ({
  during,
  children,
}: {
  during: Act | `${Act} ${string}`;
  children: ReactNode;
}) => (
  <g className="office-prop" data-during={during}>
    {children}
  </g>
);

/** The same food before the first bite and after each one. */
const eaten = (x: number, y: number, rows: string[], inks: Record<string, string>) =>
  [0, 5, 8].map((bite) =>
    canvas().sprite(
      x,
      y,
      rows.map((row, j) =>
        [...row]
          .map((c, i) => (Math.hypot(i + 0.5 - row.length / 2, j + 0.5) < bite ? "." : c))
          .join(""),
      ),
      inks,
    ),
  );

function hat(x: number, y: number, a: string, b: string) {
  const p = canvas();
  for (let j = 0; j < 13; j++) {
    const w = 1 + 2 * Math.floor(j / 2);
    p.rect(j % 4 < 2 ? a : b, x - (w - 1) / 2, y + j, w, 1);
  }
  return p.rect("white", x - 1, y - 2, 3, 2);
}

export const PROPS: Record<OfficeWho, { held: { lunch: Pixels[]; sing: Pixels }; hat: Pixels }> = {
  claude: {
    held: {
      // Bread and cheese: a Dutch lunch
      lunch: eaten(
        69,
        81,
        [
          "...bbbbbbbbbbbbbbbb...",
          ".bbbbbwbbbbwbbbwbbbbb.",
          "bbbbbbbbbbbbbbbbbbbbbb",
          "gggggggggggggggggggggg",
          "cccccccccccccccccccccc",
          "cccccccccccccccccccccc",
          ".cc.ddddcccdddddcdddd.",
          "dddddddddddddddddddddd",
          ".dddddddddddddddddddd.",
        ],
        {
          b: "art-wood",
          w: "art-stone",
          g: "art-leaf",
          c: "art-tulip",
          d: "art-wood-dark",
        },
      ),
      // A microphone
      sing: canvas()
        .sprite(84, 76, [".sss.", "sgsgs", "sssss", "sgsgs", ".sss."], {
          s: "art-slate",
          g: "art-glass",
        })
        .rect("navy-900", 85, 81, 3, 9),
    },
    hat: hat(80, 49, "art-tulip", "status-error"),
  },
  muse: {
    held: {
      // Herring with onions, flag included
      lunch: eaten(
        67,
        77,
        [
          "...............nrrrr......",
          "...............nwwww......",
          "...............nbbbb......",
          "...............n..........",
          "....w.sswsswsssn........ss",
          "..sssssssssssssssss...sss.",
          ".snsssssssssssssssssssss..",
          "ssssssssssssssssssssssss..",
          ".ggggggggggggggggggg..sss.",
          "...ggggggggggggg........ss",
        ],
        {
          s: "art-slate",
          g: "art-glass",
          n: "navy-900",
          r: "status-error",
          w: "white",
          b: "navy",
        },
      ),
      // The small lyre
      sing: canvas().sprite(
        73,
        78,
        [
          ".ww.......ww.",
          "w..w.....w..w",
          "...w.....w...",
          "..wwwwwwwww..",
          "..w.s.s.s.w..",
          "..w.s.s.s.w..",
          "..w.s.s.s.w..",
          "..ww.s.s.ww..",
          "...w.s.s.w...",
          "...wwwwwww...",
          "..wwwwwwwww..",
          "...wwwwwww...",
        ],
        { w: "art-tulip", s: "art-wood-dark" },
      ),
    },
    hat: hat(80, 47, "art-clay", "white"),
  },
};

const ball = (turned: boolean) => {
  const p = canvas();
  for (let y = 0; y < 17; y++)
    for (let x = 0; x < 17; x++) {
      if (Math.hypot(x - 8, y - 8) > 8.3) continue;
      const light = (Math.floor(x / 3) + Math.floor(y / 3) + (turned ? 1 : 0)) % 2;
      p.dot(light ? "white" : x > 10 ? "art-slate" : "art-glass", 72 + x, 10 + y);
    }
  return p;
};
const BALL = [ball(false), ball(true)];
/** The one on the party button. */
export const DiscoBall = () => (
  <svg viewBox="72 10 17 17" shapeRendering="crispEdges" aria-hidden="true" className="size-5">
    <circle cx="80.5" cy="18.5" r="8.5" style={{ fill: "var(--navy-900)" }} />
    <g transform="translate(80.5 18.5) scale(0.88) translate(-80.5 -18.5)">
      <Layer pixels={BALL[0]} />
    </g>
  </svg>
);
/** Coloured light on the wall, in two sets that take turns. */
const LIGHTS = [0, 1].map((set) => {
  const p = canvas();
  const colors = ["art-tulip", "sky", "art-clay", "white", "art-leaf"];
  for (let i = set; i < 44; i += 2)
    p.rect(colors[(i * 3) % 5], (i * 47 + 5) % 154, 8 + ((i * 29) % 108), 5, 4);
  return p;
});
export const Disco = () => (
  <>
    <path d="M0 0h160v128H0z" style={{ fill: "var(--navy-900)", opacity: 0.55 }} />
    {LIGHTS.map((pixels, i) => (
      <g key={i} className={`office-flash office-flash-${i + 1}`} style={{ opacity: 0.7 }}>
        <Layer pixels={pixels} />
      </g>
    ))}
    <path d="M80 0h1v10h-1z" style={{ fill: "var(--white)" }} />
    <Layer pixels={BALL[0]} />
    <g className="office-flash office-flash-1">
      <Layer pixels={BALL[1]} />
    </g>
  </>
);

const NOTE = {
  single: ["..nn.", "..nnn", "..n.n", "..n..", "nnn..", "nnn.."],
  double: [".nnnnnn", ".nnnnnn", ".n....n", ".n....n", "nn...nn", "nn...nn"],
};
const NOTES = [
  canvas().sprite(47, 58, NOTE.double, { n: "white" }),
  canvas().sprite(106, 62, NOTE.single, { n: "art-tulip" }),
  canvas().sprite(39, 70, NOTE.single, { n: "art-tulip" }),
  canvas().sprite(114, 72, NOTE.double, { n: "white" }),
];
export const Notes = () =>
  NOTES.map((pixels, i) => (
    <g key={i} className="office-note" style={{ animationDelay: `${-i * 700}ms` }}>
      <Layer pixels={pixels} />
    </g>
  ));

/** Two sheets of confetti that fall at their own pace. Each is drawn twice, so it never runs out. */
const PAPER = [0, 1].map((sheet) => {
  const p = canvas();
  const colors = ["art-tulip", "art-clay", "white", "sky", "art-leaf"];
  for (let i = 0; i < 22; i++) {
    const wide = i % 2;
    p.rect(
      colors[i % 5],
      (i * 61 + sheet * 23) % 157,
      (i * 37 + sheet * 11) % 118,
      1 + wide,
      2 - wide,
    );
  }
  return p;
});
export const Confetti = () =>
  PAPER.map((pixels, i) => (
    <g key={i} className={`office-confetti office-confetti-${i + 1}`}>
      <g transform="translate(0 3)">
        <Layer pixels={pixels} />
      </g>
      <g transform="translate(0 -117)">
        <Layer pixels={pixels} />
      </g>
    </g>
  ));
