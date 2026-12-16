// Sofa Fluff Denial: Pairwise Image Judge
//
// "The Fluff Cape" — one editorial-cartoon frame, no caption. A golden
// retriever sits statue-proud in the middle of an exploded teal sofa:
// chin high, eyes closed in smug innocence, front paws neatly crossed,
// wearing the torn cushion cover draped over its shoulders like a
// superhero cape, the zipper pull dangling at its chest like a medallion.
// White fluff has exploded radially behind it and drifts over the seat,
// the arms and the floor. The evidence is literally worn as a trophy
// while the dog pretends nothing happened.
//
// Pure TypeScript + Node stdlib. The scene is drawn procedurally on a
// 2048x2048 supersampled raster (own scanline fills, thick strokes,
// alpha shading, seeded fluff/fur detail), box-downsampled to exactly
// 1024x1024, and encoded with a hand-written PNG encoder (zlib deflate
// + CRC32). No network, no input files, no external assets, no
// unseeded randomness: repeated runs are byte-identical.
//
// Output: $MAKEFUN_OUTPUT_DIR/entry.png, falling back to /output.
// The output directory itself is never chmodded.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

// ---------------------------------------------------------------- canvas
const SS = 2; // supersample factor
const W = 1024 * SS;
const H = 1024 * SS;
const px = new Uint8Array(W * H * 4);

type RGB = [number, number, number];
const hex = (s: string): RGB => [
  parseInt(s.slice(1, 3), 16),
  parseInt(s.slice(3, 5), 16),
  parseInt(s.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

// Seeded RNG (mulberry32): fluff and fur detail are placed the same way
// on every run, in every environment.
let seed = 0x50fa2026;
const rnd = (): number => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rr = (lo: number, hi: number): number => lo + rnd() * (hi - lo);

// Alpha-blend one supersampled pixel. Coordinates are in output space
// (1024) and scaled here, so all scene code reads in final pixels.
function blend(x: number, y: number, c: RGB, a: number): void {
  const ix = Math.round(x * SS);
  const iy = Math.round(y * SS);
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
  const i = (iy * W + ix) * 4;
  px[i] = Math.round(c[0] * a + px[i] * (1 - a));
  px[i + 1] = Math.round(c[1] * a + px[i + 1] * (1 - a));
  px[i + 2] = Math.round(c[2] * a + px[i + 2] * (1 - a));
  px[i + 3] = 255;
}

// Fill a horizontal span on one output-space row (both supersample rows).
function span(y: number, x0: number, x1: number, c: RGB, a = 1): void {
  const iy = Math.round(y * SS);
  const ix0 = Math.max(0, Math.round(x0 * SS));
  const ix1 = Math.min(W - 1, Math.round(x1 * SS));
  for (let dy = 0; dy < SS; dy++) {
    const row = iy + dy;
    if (row < 0 || row >= H) continue;
    let i = (row * W + ix0) * 4;
    for (let ix = ix0; ix <= ix1; ix++, i += 4) {
      if (a >= 1) {
        px[i] = c[0];
        px[i + 1] = c[1];
        px[i + 2] = c[2];
      } else {
        px[i] = Math.round(c[0] * a + px[i] * (1 - a));
        px[i + 1] = Math.round(c[1] * a + px[i + 1] * (1 - a));
        px[i + 2] = Math.round(c[2] * a + px[i + 2] * (1 - a));
      }
      px[i + 3] = 255;
    }
  }
}

type Pt = [number, number];

// Even-odd scanline polygon fill, optional vertical gradient.
function poly(pts: Pt[], c: RGB, a = 1, gradTo?: RGB): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(1023, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    const yc = y + 0.5;
    const xs: number[] = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > yc !== yj > yc) {
        xs.push(xi + ((yc - yi) / (yj - yi)) * (xj - xi));
      }
    }
    xs.sort((p, q) => p - q);
    const col = gradTo ? mix(c, gradTo, (y - minY) / Math.max(1, maxY - minY)) : c;
    for (let k = 0; k + 1 < xs.length; k += 2) span(y, xs[k], xs[k + 1], col, a);
  }
}

// Filled ellipse (rotatable), optional vertical gradient.
function ell(
  cx: number, cy: number, rx: number, ry: number,
  c: RGB, a = 1, rot = 0, gradTo?: RGB,
): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const ext = Math.sqrt(rx * rx + ry * ry);
  const y0 = Math.max(0, Math.floor(cy - ext));
  const y1 = Math.min(1023, Math.ceil(cy + ext));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    // Solve the rotated ellipse for x at this row.
    const A = (cos * cos) / (rx * rx) + (sin * sin) / (ry * ry);
    const B = 2 * dy * sin * cos * (1 / (rx * rx) - 1 / (ry * ry));
    const C = (dy * dy * sin * sin) / (rx * rx) +
      (dy * dy * cos * cos) / (ry * ry) - 1;
    const disc = B * B - 4 * A * C;
    if (disc < 0) continue;
    const sq = Math.sqrt(disc);
    const col = gradTo
      ? mix(c, gradTo, (y - (cy - ry)) / Math.max(1, 2 * ry))
      : c;
    span(y, cx + (-B - sq) / (2 * A), cx + (-B + sq) / (2 * A), col, a);
  }
}

const circ = (cx: number, cy: number, r: number, c: RGB, a = 1): void =>
  ell(cx, cy, r, r, c, a);

// Thick polyline with round caps/joins, drawn as stamped discs.
function stroke(pts: Pt[], width: number, c: RGB, a = 1): void {
  const r = width / 2;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len / Math.max(1, r * 0.6)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      circ(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, c, a);
    }
  }
}

// Quadratic bezier flattened to points.
function quad(p0: Pt, p1: Pt, p2: Pt, n = 24): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return out;
}

// Cubic bezier flattened to points.
function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 32): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] +
        3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] +
        3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

// Ellipse outline as a point ring (for cartoon ink strokes).
function ring(
  cx: number, cy: number, rx: number, ry: number,
  a0 = 0, a1 = Math.PI * 2, rot = 0, n = 72,
): Pt[] {
  const out: Pt[] = [];
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n;
    const ex = Math.cos(t) * rx;
    const ey = Math.sin(t) * ry;
    out.push([cx + ex * cos - ey * sin, cy + ex * sin + ey * cos]);
  }
  return out;
}

// Rounded rectangle as a point ring.
function rrect(x: number, y: number, w: number, h: number, r: number): Pt[] {
  const out: Pt[] = [];
  const corners: [number, number, number][] = [
    [x + w - r, y + r, -Math.PI / 2],
    [x + w - r, y + h - r, 0],
    [x + r, y + h - r, Math.PI / 2],
    [x + r, y + r, Math.PI],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= 10; i++) {
      const t = a0 + (i / 10) * (Math.PI / 2);
      out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]);
    }
  }
  return out;
}

// ---------------------------------------------------------------- palette
const INK = hex("#4a2c17"); // warm cartoon ink
const WALL_TOP = hex("#f8ecd2");
const WALL_BOT = hex("#f0d9ac");
const FLOOR = hex("#b57a42");
const FLOOR_D = hex("#9a6534");
const TEAL = hex("#1f7a78");
const TEAL_L = hex("#2b9691");
const TEAL_D = hex("#155e5c");
const TEAL_XD = hex("#0e4442");
const GOLD = hex("#e8a83e");
const GOLD_L = hex("#f6c15c");
const GOLD_D = hex("#c97f24");
const CREAM = hex("#fdf0d5");
const FLUFF = hex("#ffffff");
const FLUFF_SH = hex("#d9e4ea");
const NOSE = hex("#3a2418");
const PINK = hex("#f2a0a0");

// One fluff puff: a cluster of overlapping white discs with a soft
// blue-grey underside, so drifts read as stuffing, not soap foam.
function puff(cx: number, cy: number, r: number, a = 1): void {
  ell(cx, cy + r * 0.34, r * 0.92, r * 0.55, FLUFF_SH, 0.85 * a);
  const lobes = 5;
  for (let i = 0; i < lobes; i++) {
    const t = (i / lobes) * Math.PI * 2 + rr(-0.3, 0.3);
    circ(
      cx + Math.cos(t) * r * 0.48,
      cy + Math.sin(t) * r * 0.3,
      r * rr(0.42, 0.6),
      FLUFF,
      a,
    );
  }
  circ(cx, cy - r * 0.12, r * 0.58, FLUFF, a);
}

// A drift of fluff along a horizontal band.
function drift(x0: number, x1: number, y: number, r: number, n: number): void {
  for (let i = 0; i < n; i++) {
    puff(rr(x0, x1), y + rr(-r * 0.4, r * 0.4), r * rr(0.7, 1.25));
  }
}

// ------------------------------------------------------------------- room
// Wall with a warm vertical falloff, skirting board, plank floor.
poly([[0, 0], [1024, 0], [1024, 806], [0, 806]], WALL_TOP, 1, WALL_BOT);
poly([[0, 806], [1024, 806], [1024, 1024], [0, 1024]], FLOOR, 1, FLOOR_D);
for (let i = 0; i < 7; i++) {
  const y = 830 + i * 30;
  stroke([[0, y], [1024, y]], 3, FLOOR_D, 0.55);
}
for (let i = 0; i < 9; i++) {
  const x = 60 + i * 118;
  stroke([[x, 806], [x - 26, 1024]], 3, FLOOR_D, 0.4);
}
poly([[0, 788], [1024, 788], [1024, 808], [0, 808]], hex("#e6c491"));

// Crooked picture frame on the wall, knocked askew by the explosion:
// a tiny house-and-sun doodle inside, hanging by one corner.
{
  const cx = 836;
  const cy = 168;
  const rot = 0.21;
  const frame: Pt[] = [[-96, -74], [96, -74], [96, 74], [-96, 74]].map(
    ([x, y]): Pt => [
      cx + x * Math.cos(rot) - y * Math.sin(rot),
      cy + x * Math.sin(rot) + y * Math.cos(rot),
    ],
  );
  poly(frame, hex("#8a5a2b"));
  const inner: Pt[] = [[-78, -56], [78, -56], [78, 56], [-78, 56]].map(
    ([x, y]): Pt => [
      cx + x * Math.cos(rot) - y * Math.sin(rot),
      cy + x * Math.sin(rot) + y * Math.cos(rot),
    ],
  );
  poly(inner, hex("#cfe8ef"));
  circ(cx + 44, cy - 26, 17, hex("#f6c15c")); // sun
  poly(
    [[cx - 52, cy + 34], [cx - 8, cy - 16], [cx + 36, cy + 34]],
    hex("#e07856"),
  ); // roof
  poly(
    [[cx - 40, cy + 34], [cx + 24, cy + 34], [cx + 24, cy + 52], [cx - 40, cy + 52]],
    hex("#fdf0d5"),
  );
  stroke(frame.concat([frame[0]]), 5, INK, 0.8);
  // Dangling nail + string remnant above the low corner.
  stroke([[cx - 70, cy - 96], [cx - 88, cy - 62]], 3, INK, 0.6);
  circ(cx - 70, cy - 98, 5, INK, 0.8);
}

// Small round wall clock, hands at the moment of the crime, also tilted.
{
  circ(168, 158, 56, hex("#fdf6e3"));
  stroke(ring(168, 158, 56, 56), 7, hex("#8a5a2b"));
  stroke([[168, 158], [168, 118]], 6, INK);
  stroke([[168, 158], [196, 172]], 6, INK);
  circ(168, 158, 6, INK);
  for (let i = 0; i < 12; i++) {
    const t = (i / 12) * Math.PI * 2;
    circ(168 + Math.cos(t) * 44, 158 + Math.sin(t) * 44, 3, INK, 0.7);
  }
}

// Oval rug under the sofa, deep red to anchor the warm/cool contrast.
ell(512, 948, 470, 86, hex("#a83e32"));
ell(512, 944, 430, 72, hex("#bc4a3a"));
ell(512, 942, 372, 56, hex("#a83e32"), 0.8);

// ------------------------------------------------------------------- sofa
// Soft shadow the sofa throws on the floor.
ell(512, 902, 452, 52, hex("#6e4520"), 0.45);

// Backrest: big teal rounded slab with a lighter top roll and button
// tufts. The middle is where the cushion exploded, so tufts sit wide.
poly(rrect(96, 318, 832, 330, 92), TEAL, 1, TEAL_D);
stroke(rrect(96, 318, 832, 330, 92).concat([rrect(96, 318, 832, 330, 92)[0]]), 7, INK, 0.85);
ell(512, 356, 392, 46, TEAL_L, 0.75);
// (No button tufts: v2's buttons read as eyes staring from the sofa.)

// Torn-open middle of the backrest: dark cavity with a jagged rim,
// exposed springs and stuffing bursting out behind where the dog sits.
{
  const cavity: Pt[] = [];
  const cx = 512;
  const cy = 470;
  for (let i = 0; i < 26; i++) {
    const t = (i / 26) * Math.PI * 2;
    const jag = i % 2 === 0 ? 1 : rr(0.8, 0.9);
    cavity.push([
      cx + Math.cos(t) * 252 * jag,
      cy + Math.sin(t) * 158 * jag,
    ]);
  }
  poly(cavity, TEAL_XD);
  stroke(cavity.concat([cavity[0]]), 6, INK, 0.7);
  // Zigzag springs glinting inside the cavity, left and right of the dog.
  for (const sx of [318, 706]) {
    const zig: Pt[] = [];
    for (let i = 0; i <= 8; i++) {
      zig.push([sx + (i % 2 === 0 ? -17 : 17), 428 + i * 13]);
    }
    stroke(zig, 6, hex("#9fb6bd"));
    stroke(zig, 2.5, hex("#e8f2f4"));
  }
}

// Radial fluff explosion halo behind the dog's head: a ring of puffs
// bursting outward, with speed strands, so the blast reads at thumbnail
// size as a white starburst around a golden head.
for (let i = 0; i < 16; i++) {
  const t = (i / 16) * Math.PI * 2 + rr(-0.12, 0.12);
  const rad = rr(232, 292);
  puff(512 + Math.cos(t) * rad, 392 + Math.sin(t) * rad * 0.8, rr(42, 66));
}
for (let i = 0; i < 22; i++) {
  const t = rr(0, Math.PI * 2);
  const r0 = rr(150, 190);
  const r1 = r0 + rr(46, 96);
  stroke(
    [
      [512 + Math.cos(t) * r0, 392 + Math.sin(t) * r0 * 0.82],
      [512 + Math.cos(t) * r1, 392 + Math.sin(t) * r1 * 0.82],
    ],
    5,
    FLUFF,
    0.9,
  );
}

// Seat base and the two seat cushions: left one battered but whole,
// right one ripped open with its cover flaps peeled back.
poly(rrect(112, 612, 800, 196, 48), TEAL_D, 1, TEAL_XD);
stroke(rrect(112, 612, 800, 196, 48).concat([rrect(112, 612, 800, 196, 48)[0]]), 7, INK, 0.85);
poly(rrect(150, 596, 330, 104, 40), TEAL, 1, TEAL_D);
stroke(rrect(150, 596, 330, 104, 40).concat([rrect(150, 596, 330, 104, 40)[0]]), 6, INK, 0.8);
ell(315, 622, 140, 24, TEAL_L, 0.65);
// Right cushion: foam core exposed, cover flaps curling away.
poly(rrect(544, 596, 330, 104, 40), hex("#f3e3bb"), 1, hex("#e2c98f"));
stroke(rrect(544, 596, 330, 104, 40).concat([rrect(544, 596, 330, 104, 40)[0]]), 6, INK, 0.8);
poly(
  [[560, 606], [660, 576], [700, 624], [612, 656], [566, 640]],
  TEAL_L,
);
stroke([[560, 606], [660, 576], [700, 624], [612, 656], [566, 640], [560, 606]], 5, INK, 0.75);
poly(
  [[856, 612], [782, 580], [748, 632], [820, 664], [862, 644]],
  TEAL,
);
stroke([[856, 612], [782, 580], [748, 632], [820, 664], [862, 644], [856, 612]], 5, INK, 0.75);
drift(580, 850, 640, 34, 9);

// Chunky sofa arms with rolled tops, fluff already settled on them.
for (const ax of [118, 906]) {
  poly(rrect(ax - 66, 486, 132, 330, 58), TEAL, 1, TEAL_D);
  stroke(
    rrect(ax - 66, 486, 132, 330, 58).concat([rrect(ax - 66, 486, 132, 330, 58)[0]]),
    7, INK, 0.85,
  );
  ell(ax, 512, 56, 34, TEAL_L, 0.8);
  ell(ax, 660, 44, 120, TEAL_D, 0.55);
  puff(ax + rr(-16, 16), 486, 34);
  puff(ax + rr(-30, 30), 500, 24);
}
// Short turned wooden feet.
for (const fx of [176, 848]) {
  poly([[fx - 20, 806], [fx + 20, 806], [fx + 13, 856], [fx - 13, 856]], hex("#7a4a22"));
  stroke([[fx - 20, 806], [fx + 20, 806], [fx + 13, 856], [fx - 13, 856], [fx - 20, 806]], 5, INK, 0.8);
}

// ------------------------------------------------------------- the cape
// THE TWIST: the torn cushion cover, worn as a superhero cape. It flows
// from the dog's neck out over both seat cushions, teal like the sofa so
// the eye links hero to wreck in one glance. Torn wavy hem, lighter
// lining stripe, zipper teeth along the collar.
{
  const cape: Pt[] = [
    ...cubic([452, 428], [330, 470], [252, 580], [238, 712]),
    [300, 688], [330, 738], [392, 700], [430, 752], [492, 712],
    [540, 758], [596, 706], [646, 748], [688, 696], [740, 730],
    ...cubic([786, 712], [772, 580], [694, 470], [572, 428]),
    ...quad([572, 428], [512, 470], [452, 428]),
  ];
  // Cape shadow on the seat, then the cape itself.
  poly(cape.map(([x, y]): Pt => [x + 8, y + 16]), TEAL_XD, 0.5);
  poly(cape, TEAL_L, 1, TEAL_D);
  stroke(cape.concat([cape[0]]), 7, INK, 0.85);
  // Fold shading: long soft darker sweeps from neck to hem.
  for (const [x0, x1] of [[452, 300], [486, 420], [538, 606], [572, 724]] as Pt[]) {
    stroke(cubic([x0, 452], [x0 - 30, 560], [x1, 640], [x1, 712]), 17, TEAL_D, 0.5);
    stroke(cubic([x0 + 16, 452], [x0 - 8, 560], [x1 + 22, 640], [x1 + 22, 706]), 8, TEAL_L, 0.65);
  }
  // Lining stripe near the hem + a stitched patch (the cover's label side).
  stroke(
    [[268, 676], [330, 700], [392, 664], [430, 712], [492, 674], [540, 718],
     [596, 668], [646, 708], [688, 660], [736, 692]],
    9, hex("#f6c15c"), 0.9,
  );
  // Cream piping down both outer edges, like a cushion cover's welt cord.
  stroke(cubic([452, 440], [340, 482], [268, 588], [256, 700]), 8, CREAM, 0.9);
  stroke(cubic([572, 440], [684, 482], [756, 588], [768, 700]), 8, CREAM, 0.9);
  // Cream polka dots: this is cushion-cover fabric, not sofa upholstery —
  // the pattern separates cape from sofa where their teals would merge.
  for (const [dx, dy] of [
    [330, 560], [392, 616], [318, 648], [664, 540], [724, 620],
    [700, 664], [428, 556], [606, 556], [366, 520], [668, 496],
  ] as Pt[]) {
    circ(dx, dy, 13, CREAM, 0.85);
  }
  poly(rrect(648, 596, 74, 54, 8), hex("#f3e3bb"));
  stroke(rrect(648, 596, 74, 54, 8).concat([rrect(648, 596, 74, 54, 8)[0]]), 4, INK, 0.7);
  stroke([[660, 614], [710, 614]], 4, hex("#b5793f"));
  stroke([[660, 630], [696, 630]], 4, hex("#b5793f"));
}

// ------------------------------------------------------------------- tail
// The tail betrays everything: wagging hard at the right, stirring the
// fluff, with motion arcs. Feathery golden plume.
{
  const tail = cubic([668, 796], [806, 812], [884, 730], [862, 612]);
  stroke(tail, 72, GOLD_D);
  stroke(tail, 54, GOLD);
  stroke(cubic([676, 784], [800, 792], [864, 718], [850, 630]), 28, GOLD_L);
  stroke(cubic([668, 796], [806, 812], [884, 730], [862, 612]), 5, INK, 0.35);
  for (let i = 0; i < 16; i++) {
    const t = rr(0.1, 1);
    const p = cubic([668, 796], [788, 806], [852, 736], [838, 636], 40)[
      Math.floor(t * 40)
    ];
    stroke(
      quad(p, [p[0] + rr(6, 30), p[1] + rr(-16, 6)], [p[0] + rr(18, 44), p[1] + rr(-4, 26)], 8),
      5, GOLD_D, 0.75,
    );
  }
  stroke(ring(838, 700, 74, 104, -0.9, 0.7), 7, INK, 0.45);
  stroke(ring(838, 700, 102, 136, -0.8, 0.6), 6, INK, 0.3);
  puff(866, 612, 30);
  puff(812, 574, 22);
}

// ------------------------------------------------------------------- body
// Sitting statue pose: wide haunches, upright chest, front legs straight
// down like columns. The dog is the biggest mass in the frame.
ell(512, 856, 238, 42, hex("#0e4442"), 0.4); // contact shadow on seat
ell(512, 706, 212, 172, GOLD, 1, 0, GOLD_D); // haunches + torso mass
stroke(ring(512, 706, 212, 172, 0.15, Math.PI - 0.15), 7, INK, 0.8);
ell(388, 756, 104, 118, GOLD, 1, 0.35, GOLD_D); // left haunch
ell(636, 756, 104, 118, GOLD, 1, -0.35, GOLD_D); // right haunch
stroke(ring(388, 756, 104, 118, 1.9, 4.4, 0.35), 6, INK, 0.65);
stroke(ring(636, 756, 104, 118, -1.3, 1.2, -0.35), 6, INK, 0.65);
// Hind paws peeking out at the base, toes up, utterly relaxed.
for (const [hx, rot] of [[330, 0.5], [694, -0.5]] as [number, number][]) {
  ell(hx, 862, 56, 30, GOLD, 1, rot);
  stroke(ring(hx, 862, 56, 30, 0, Math.PI * 2, rot), 6, INK, 0.8);
  for (let i = -1; i <= 1; i++) {
    stroke(
      [[hx + i * 26, 842], [hx + i * 26, 862]],
      5, GOLD_D, 0.9,
    );
  }
}
// Cream chest bib, proud and puffed.
poly(
  [
    ...cubic([448, 486], [428, 600], [442, 720], [478, 806]),
    ...quad([478, 806], [512, 828], [546, 806]),
    ...cubic([546, 806], [582, 720], [596, 600], [576, 486]),
    ...quad([576, 486], [512, 524], [448, 486]),
  ],
  CREAM,
);
for (let i = 0; i < 12; i++) {
  const y = rr(540, 780);
  const x = 512 + rr(-44, 44) * (1 - Math.abs(y - 660) / 320);
  stroke(quad([x, y], [x + rr(-8, 8), y + 16], [x + rr(-14, 14), y + 32], 8), 5, hex("#ecd9ae"), 0.9);
}
// Front legs: straight columns, then the punchline of the pose —
// paws neatly CROSSED, one over the other, like a portrait sitter.
for (const lx of [462, 562]) {
  poly(rrect(lx - 34, 624, 68, 216, 32), GOLD, 1, GOLD_D);
  stroke(rrect(lx - 34, 624, 68, 216, 32).concat([rrect(lx - 34, 624, 68, 216, 32)[0]]), 6, INK, 0.8);
  ell(lx - 12, 720, 13, 92, GOLD_L, 0.7);
}
ell(556, 846, 56, 28, GOLD, 1, -0.42); // right paw underneath, angled in
stroke(ring(556, 846, 56, 28, 0, Math.PI * 2, -0.42), 6, INK, 0.8);
ell(472, 868, 62, 30, GOLD_L, 1, 0.42); // left paw crossed OVER it, lower
stroke(ring(472, 868, 62, 30, 0, Math.PI * 2, 0.42), 7, INK, 0.9);
for (const [tx, ty] of [[438, 850], [464, 860], [492, 868]] as Pt[]) {
  stroke([[tx, ty], [tx - 6, ty + 18]], 5, GOLD_D);
}
// Body fur strokes along the flanks.
for (let i = 0; i < 26; i++) {
  const side = i % 2 === 0 ? -1 : 1;
  const y = rr(560, 820);
  const x = 512 + side * rr(120, 186) * (1 - Math.abs(y - 700) / 420);
  stroke(
    quad([x, y], [x + side * 10, y + 20], [x + side * rr(2, 16), y + 42], 8),
    5, GOLD_D, 0.65,
  );
}

// ------------------------------------------------------- collar + medallion
// The cape's collar band with zipper teeth, and the zipper pull hanging
// at the chest like a hero's medallion.
stroke(quad([438, 452], [512, 512], [586, 452]), 34, TEAL_D);
stroke(quad([438, 446], [512, 506], [586, 446]), 8, TEAL_L, 0.8);
for (let i = 0; i <= 12; i++) {
  const t = i / 12;
  const p = quad([446, 462], [512, 518], [578, 462], 24)[Math.round(t * 24)];
  circ(p[0], p[1], 4.5, hex("#cfd8dc"));
}
stroke([[512, 498], [512, 530]], 8, hex("#90a4ae")); // pull link
stroke(ring(512, 544, 17, 17), 8, hex("#b0bec5")); // pull ring
poly(rrect(495, 558, 34, 52, 14), hex("#cfd8dc")); // pull tab
stroke(rrect(495, 558, 34, 52, 14).concat([rrect(495, 558, 34, 52, 14)[0]]), 5, INK, 0.75);
circ(512, 576, 7, TEAL);

// ------------------------------------------------------------------- head
// Huge head, chin lifted. Floppy ears frame the face; the expression is
// the joke: eyes serenely closed, brows raised, tiny smug smirk.
for (const side of [-1, 1]) {
  const ex = 512 + side * 150;
  ell(ex, 402, 54, 130, GOLD_D, 1, side * 0.36, hex("#a8661a"));
  stroke(ring(ex, 402, 54, 130, 0, Math.PI * 2, side * 0.36), 7, INK, 0.85);
  ell(ex - side * 6, 412, 28, 90, hex("#b06f1e"), 0.85, side * 0.36);
  for (let i = 0; i < 9; i++) {
    const y = rr(268, 448);
    const x = ex + rr(-30, 30);
    stroke(quad([x, y], [x + side * 8, y + 24], [x + side * rr(0, 14), y + 48], 8), 5, hex("#8f5714"), 0.7);
  }
}
ell(512, 336, 152, 140, GOLD, 1, 0, GOLD_D); // skull
stroke(ring(512, 336, 152, 140, Math.PI * 0.95, Math.PI * 2.05), 7, INK, 0.85);
ell(512, 262, 118, 62, GOLD_L, 0.85); // forehead light
// Cheek fluff points, retriever feathering at the jaw.
for (const side of [-1, 1]) {
  poly(
    [
      [512 + side * 116, 396], [512 + side * 152, 446],
      [512 + side * 104, 448], [512 + side * 132, 492],
      [512 + side * 82, 470],
    ],
    GOLD,
  );
  stroke(
    [[512 + side * 116, 396], [512 + side * 152, 446], [512 + side * 104, 448],
     [512 + side * 132, 492], [512 + side * 82, 470]],
    4, GOLD_D, 0.55,
  );
}
// Muzzle: broad cream snout held high.
ell(512, 414, 92, 66, CREAM, 1, 0, hex("#ecd9ae"));
stroke(ring(512, 414, 92, 66, 0.25, Math.PI - 0.25), 6, INK, 0.75);
ell(512, 384, 52, 30, hex("#fff8e8"), 0.9);
// Nose: big, dark, glossy, one fluff ball stuck to its tip.
ell(512, 380, 37, 27, NOSE);
ell(498, 369, 13, 8, hex("#7a5a44"), 0.95, -0.5);
stroke([[512, 404], [512, 426]], 6, INK, 0.85);
// Smug smirk: mouth curves up more on one side, chin dimple below.
stroke(quad([512, 426], [478, 448], [452, 434]), 7, INK, 0.9);
stroke(quad([512, 426], [548, 452], [578, 430]), 7, INK, 0.9);
circ(584, 426, 5, INK, 0.9); // smirk dimple dot
stroke(quad([486, 470], [512, 480], [538, 470]), 5, hex("#d9bd8a"), 0.9);
// Eyes serenely CLOSED in proud innocence: thick contented arcs,
// raised brows above them, lash flicks at the outer corners.
for (const side of [-1, 1]) {
  const ex = 512 + side * 72;
  stroke(quad([ex - 38, 330], [ex, 306], [ex + 38, 330]), 11, INK);
  stroke(quad([ex - 34, 344], [ex, 326], [ex + 34, 344]), 5, GOLD_D, 0.8);
  stroke(
    [[ex + side * 38, 330], [ex + side * 52, 320]],
    7, INK,
  );
  stroke(quad([ex - 40, 282], [ex, 262], [ex + 40, 280]), 9, hex("#8f5714"));
  // Blush of shameless delight.
  ell(ex + side * 34, 392, 30, 17, PINK, 0.55, side * 0.2);
}
// Forehead fur strokes + a proud fluff tuft worn like a tiny crown,
// and the single puff stuck on the nose.
puff(512, 200, 30);
puff(470, 216, 19);
puff(554, 216, 19);
puff(540, 362, 17);

// ------------------------------------------------------- foreground fluff
// Drifts burying the seat front and spilling onto the rug and floor:
// the wreck must read even where the dog does not cover it.
// Torn cushion chunks flung to both sides of the seat: jagged teal cover
// fabric with cream foam bursting out and a sprung spring — the wreckage
// evidence that stays visible beside the dog.
for (const [cx, flip] of [[232, 1], [792, -1]] as [number, number][]) {
  const chunkPts: Pt[] = [
    [cx - 62 * flip, 700], [cx - 30 * flip, 640], [cx + 6 * flip, 668],
    [cx + 34 * flip, 628], [cx + 58 * flip, 676], [cx + 66 * flip, 716],
    [cx + 10 * flip, 736], [cx - 44 * flip, 730],
  ];
  poly(chunkPts, TEAL);
  stroke(chunkPts.concat([chunkPts[0]]), 6, INK, 0.85);
  ell(cx, 686, 38, 26, hex("#f3e3bb"), 1, flip * 0.3);
  puff(cx + 18 * flip, 656, 26);
  const zig: Pt[] = [];
  for (let i = 0; i <= 6; i++) {
    zig.push([cx + flip * (30 + i * 9), 700 + (i % 2 === 0 ? -13 : 13)]);
  }
  stroke(zig, 6, hex("#9fb6bd"));
  stroke(zig, 2.5, hex("#e8f2f4"));
}
// Sparse, low drifts only: v1's dense bands buried the crossed paws and
// read as rows of clouds. The pose must stay visible; fluff frames it.
drift(150, 330, 716, 30, 5);
drift(700, 880, 716, 30, 5);
drift(170, 380, 800, 32, 6);
drift(650, 860, 800, 32, 6);
drift(120, 360, 902, 36, 6);
drift(670, 920, 902, 36, 6);
drift(110, 330, 968, 32, 5);
drift(700, 940, 968, 32, 5);
puff(150, 812, 44);
puff(884, 820, 46);
puff(220, 930, 40);
puff(812, 938, 42);
puff(512, 946, 34);
// Floating puffs still settling, with tiny shadows on the wall/floor.
for (const [fx, fy, fr] of [
  [196, 300, 30], [150, 430, 24], [852, 392, 28], [892, 520, 22],
  [268, 196, 22], [742, 210, 24], [118, 612, 26], [922, 656, 26],
  [330, 120, 18], [676, 118, 19],
] as [number, number, number][]) {
  puff(fx, fy, fr);
}
// Loose strands drifting in the air.
for (let i = 0; i < 16; i++) {
  const x = rr(70, 954);
  const y = rr(80, 560);
  if (Math.hypot(x - 512, y - 400) < 250) continue;
  stroke(
    quad([x, y], [x + rr(6, 16), y + rr(-6, 6)], [x + rr(14, 28), y + rr(-3, 10)], 8),
    4, FLUFF, 0.75,
  );
}
// A few fluff balls ON the dog: shoulders, crossed paws, ear tip.
puff(396, 520, 26);
puff(628, 516, 24);
puff(470, 838, 22);
puff(646, 262, 20);

// (No vignette: v1's ring shading read as a strange arch over the sofa.)

// ------------------------------------------------------------- PNG output
// Box-downsample the supersampled raster to exactly 1024x1024.
const out = new Uint8Array(1024 * 1024 * 4);
for (let y = 0; y < 1024; y++) {
  for (let x = 0; x < 1024; x++) {
    const si = ((y * SS) * W + x * SS) * 4;
    const di = (y * 1024 + x) * 4;
    for (let ch = 0; ch < 4; ch++) {
      out[di + ch] = Math.round(
        (px[si + ch] + px[si + 4 + ch] +
          px[si + W * 4 + ch] + px[si + W * 4 + 4 + ch]) / 4,
      );
    }
  }
}

// Hand-written PNG encoder: IHDR + one IDAT (zlib) + IEND, CRC32 table.
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, data.length);
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  const crc = new Uint8Array(4);
  new DataView(crc.buffer).setUint32(0, crc32(body));
  const all = new Uint8Array(4 + body.length + 4);
  all.set(len, 0);
  all.set(body, 4);
  all.set(crc, 4 + body.length);
  return all;
}
const ihdr = new Uint8Array(13);
{
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, 1024);
  dv.setUint32(4, 1024);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
}
// Scanlines with filter byte 0; the flat cartoon shapes deflate well
// inside the 1 MiB gate.
const raw = new Uint8Array(1024 * (1 + 1024 * 4));
for (let y = 0; y < 1024; y++) {
  raw[y * (1 + 1024 * 4)] = 0;
  raw.set(out.subarray(y * 1024 * 4, (y + 1) * 1024 * 4), y * (1 + 1024 * 4) + 1);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", new Uint8Array(0)),
]);
if (png.length > 1024 * 1024) {
  throw new Error(`entry.png exceeds 1 MiB gate: ${png.length} bytes`);
}
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
console.log(`entry.png written: ${png.length} bytes, 1024x1024`);
