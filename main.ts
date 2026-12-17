// Sofa Fluff Denial v2 — "The Fluff Cape", storybook edition.
// Bismillah. A golden retriever sits statue-proud in the middle
// of an exploded teal sofa: chin high, eyes smugly closed, front
// paws crossed, wearing the torn cushion cover as a flowing cape
// with the zipper pull as a medallion. White stuffing erupts
// everywhere, tufts still floating mid-air, one tuft on its nose,
// tail wagging behind the statue pose. The evidence is worn as
// a trophy while the dog pretends nothing happened.
// v1 was procedural canvas (rank ~5,995/6,286, outside reward);
// v2 is a generated storybook-gouache image, 3 visual iterations
// (crossed paws, nose tuft, floating fluff + tail motion),
// quantized PNG 1024x1024 beside this file as entry.png.
// This program copies entry.png byte-for-byte to the output
// directory after checking size and dimensions.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const candidates = [join(here, "entry.png"), join(process.cwd(), "entry.png")];
const source = candidates.find((p) => existsSync(p));
if (!source) throw new Error("entry.png not found beside main.ts or in cwd");

const bytes = readFileSync(source);
if (bytes.length > 1024 * 1024) throw new Error(`entry.png is ${bytes.length} bytes, over 1 MiB`);
const width = bytes.readUInt32BE(16);
const height = bytes.readUInt32BE(20);
if (width !== 1024 || height !== 1024) throw new Error(`entry.png is ${width}x${height}, gate is 1024x1024`);
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), bytes);
console.log(`wrote entry.png: ${bytes.length} bytes`);
