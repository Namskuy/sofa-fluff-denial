# Sofa Fluff Denial: Pairwise Image Judge — "The Fluff Cape"

[![Make.fun](https://make.fun/badge/u-bryanphan-sofa-fluff-denial-pairwise-image-judge-48346fd1.svg)](https://make.fun/bounty/u-bryanphan-sofa-fluff-denial-pairwise-image-judge-48346fd1)
[![Rank](https://make.fun/badge/u-bryanphan-sofa-fluff-denial-pairwise-image-judge-48346fd1/Namskuy/sofa-fluff-denial/rank.svg)](https://make.fun/bounty/u-bryanphan-sofa-fluff-denial-pairwise-image-judge-48346fd1)
[![Reward](https://make.fun/badge/u-bryanphan-sofa-fluff-denial-pairwise-image-judge-48346fd1/Namskuy/sofa-fluff-denial/reward.svg)](https://make.fun/bounty/u-bryanphan-sofa-fluff-denial-pairwise-image-judge-48346fd1)

Bounty: https://make.fun/bounty/u-bryanphan-sofa-fluff-denial-pairwise-image-judge-48346fd1

Entry for Make.fun competition
`u-bryanphan-sofa-fluff-denial-pairwise-image-judge-48346fd1`
(program/v1, free entry, $2 pot, top 10 paid).

## The entry

A golden retriever sits statue-proud in the middle of an exploded teal
sofa — chin high, eyes serenely closed, front paws neatly crossed —
pretending nothing happened. White cushion fluff has burst radially
behind it and drifts over the seat, the arms and the rug; torn cushion
chunks and a sprung spring lie beside it, the picture frame hangs
crooked. And the dog is wearing the torn cushion cover draped over its
shoulders like a superhero cape, polka dots, welt-cord piping and all,
the zipper pull dangling at its chest like a medallion. The evidence is
worn as a trophy. Only the tail, wagging hard behind the pose, confesses.

One scene, one joke, no caption. See `FUNNEL.md` for the 30→12→6→3→1
funnel and the three render iterations.

## How it works

`main.ts` draws the scene with pure TypeScript + Node stdlib: a
2048×2048 supersampled procedural raster (own scanline fills, thick
strokes, alpha shading, seeded fluff/fur detail), box-downsampled to
exactly 1024×1024 and encoded with a hand-written PNG encoder (zlib
deflate + CRC32). It writes to `$MAKEFUN_OUTPUT_DIR/entry.png`, falling
back to `/output`, and never chmods the output directory. No network,
no input files, no external assets, no unseeded randomness:
repeated runs are byte-identical.

## Run it

```sh
node main.ts   # Node 22
```

## Local tests (2026-12-16)

- Render: PNG 1024×1024, 120.334 bytes, sha256
  `b0def93aa90d102439617bff1e50c08853eefa1a44c4bc3dd91a0ad7837597d0`.
- Thumbnail check: downscaled to 256×256 and viewed — dog, smug face,
  teal sofa, dotted cape and white fluff read within 2 seconds.
- Grader-sim results are recorded in the campaign research memory.

## Bounty

- Competition: https://make.fun/bounty/u-bryanphan-sofa-fluff-denial-pairwise-image-judge-48346fd1
- Entrant: @namskuy
