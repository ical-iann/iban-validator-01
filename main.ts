// Fastest Bulk IBAN Checksum Validator — single byte pass, no strings per line.
// Reads the one /input/<id>.in file, writes /output/<id>.out: "<CC> VALID" or
// "<CC> INVALID" per input line (XX when the first two non-space characters
// are not both ASCII letters). Spaces are stripped, letters upper-cased, an
// IBAN is valid iff its stripped length is 15..34, it matches
// /^[A-Z]{2}\d{2}[A-Z0-9]+$/, and the rearranged mod-97 remainder is 1.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Output is at most 11 bytes per line; start from the input size (lines are
// at least a newline, realistically far longer) and grow only if needed.
let out = Buffer.allocUnsafe(n > 1024 ? n : 1024);
let o = 0;
const stripped = new Uint8Array(34);

// Byte classification in one lookup: NORM[c] is the upper-cased byte when c
// is ASCII alphanumeric, else 0. Digits normalize to 48..57 and letters to
// 65..90, so position checks reduce to a single comparison against the
// normalized value instead of upper-casing plus separate letter/digit
// range tests for every byte.
const NORM = new Uint8Array(256);
for (let c = 48; c <= 57; c++) NORM[c] = c;
for (let c = 65; c <= 90; c++) NORM[c] = c;
for (let c = 97; c <= 122; c++) NORM[c] = c - 32;

let i = 0;
while (i < n) {
  let len = 0; // stripped length so far (capped storage at 34)
  let bad = false;
  // Scan one line.
  while (i < n) {
    const c = buf[i++];
    if (c === 10) break; // LF ends the line
    if (c === 32) continue; // spaces are stripped
    const u = NORM[c];
    // Positions 0-1 must be letters (u >= 65), 2-3 digits (u <= 57, and
    // nonzero), the rest alphanumeric (u nonzero).
    if (u === 0 || (len < 2 ? u < 65 : len < 4 && u > 57)) {
      bad = true;
      // CC is already decided (XX if the failure is within the first two
      // characters); skip the rest of the line natively.
      const nl = buf.indexOf(10, i);
      i = nl === -1 ? n : nl + 1;
      break;
    }
    if (len === 34) {
      bad = true; // stripped length over 34
      const nl = buf.indexOf(10, i);
      i = nl === -1 ? n : nl + 1;
      break;
    }
    stripped[len++] = u;
  }

  let valid = false;
  if (!bad && len >= 15) {
    // Mod-97 over the rearrangement: characters 4..end, then 0..3.
    // Digits contribute one decimal digit, letters two (A=10 .. Z=35).
    // Deferred reduction: only take r mod 97 once it grows past 1e8 (the
    // next step multiplies by at most 100, far inside exact-integer range),
    // so the expensive remainder runs every few characters, not every one.
    let r = 0;
    for (let k = 4; k < len; k++) {
      const u = stripped[k];
      r = u <= 57 ? r * 10 + u - 48 : r * 100 + u - 55;
      if (r > 100000000) r %= 97;
    }
    for (let k = 0; k < 4; k++) {
      const u = stripped[k];
      r = u <= 57 ? r * 10 + u - 48 : r * 100 + u - 55;
      if (r > 100000000) r %= 97;
    }
    valid = r % 97 === 1;
  }

  if (o + 11 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger);
    out = bigger;
  }
  // CC: first two stripped characters when both are letters (guaranteed
  // stored when len >= 2 and the pattern held that far), else XX. When the
  // line failed inside its first two characters, len < 2 here.
  if (len >= 2) {
    out[o++] = stripped[0];
    out[o++] = stripped[1];
  } else {
    out[o++] = 88; // X
    out[o++] = 88;
  }
  out[o++] = 32;
  if (valid) {
    out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73; out[o++] = 68;
  } else {
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68;
  }
  out[o++] = 10;
}

const outPath = outDir + '/' + name.slice(0, -3) + '.out';
try {
  writeFileSync(outPath, out.subarray(0, o));
} catch {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, out.subarray(0, o));
}
