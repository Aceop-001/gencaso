/**
 * Packs the word vectors Ask Gencaso uses to match casual wording to a topic.
 * Source: minishlab/potion-base-4M (MIT), revision 9b3cff4. Keeps plain a-z/0-9 pieces and stores each vector
 * as 8-bit numbers plus one scale, so visitors download a few MB.
 * Usage: node scripts/build-words.mjs <folder with model.safetensors and tokenizer.json> [words to leave out]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dir, ...without] = process.argv.slice(2);
const model = readFileSync(join(dir, "model.safetensors"));
const start = 8 + Number(model.readBigUInt64LE(0));
const { vocab } = JSON.parse(readFileSync(join(dir, "tokenizer.json"), "utf8")).model;
const DIM = 128;
const kept = Object.entries(vocab).filter(([w]) => /^(##)?[a-z0-9]+$/.test(w) && !without.includes(w));
const scales = new Float32Array(kept.length);
const vectors = new Int8Array(kept.length * DIM);
kept.forEach(([, id], row) => {
  const v = Array.from({ length: DIM }, (_, i) => model.readFloatLE(start + (id * DIM + i) * 4));
  const max = Math.max(...v.map(Math.abs)) || 1;
  scales[row] = max / 127;
  v.forEach((x, i) => (vectors[row * DIM + i] = Math.round((x / max) * 127)));
});
writeFileSync("public/words/vectors.bin", Buffer.concat([Buffer.from(scales.buffer), Buffer.from(vectors.buffer)]));
writeFileSync("public/words/words.txt", kept.map(([w]) => w).join("\n"));
console.log(kept.length, "words");
