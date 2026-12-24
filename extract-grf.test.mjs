// Tests for extract-grf.mjs pure parsers. Run with: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { deflateSync, gzipSync } from "node:zlib";
import { join, dirname } from "node:path";
import {
  LuaTable,
  parseAegisMap,
  parseLuaConstants,
  jtIdsFromConstants,
  jobLabelsFromConstants,
  projectJobs,
  projectItems,
  projectPackages,
  projectSkills,
  resolveUnnamedSkills,
  skillFollowUps,
  withSkidAdditions,
  projectStatus,
  runChunk,
  projectRandomOpt,
  RAW_LANGS,
  langLubPath,
  langLubGlobal,
  parseJobMsgNames,
  UNNAMED_SKILL_NAMES,
  UNNAMED_SKILL_NAMES_I18N,
  SAME_NAME_SUFFIXES,
  FOLLOW_UP_OVERRIDES,
  paletteSwatches,
  parseFogTable,
  parseRsw,
  expandStrFiles,
  effectStrKey,
  effectStrPath,
  effectMaxKey,
  resolveStr,
  effectStrRefs,
  decodeSprFrames,
  parseActFrames,
  compositeActFrame,
  parseWav,
  encodeWavPcm,
  decodeImaAdpcm,
  toPlayableWav,
  decodeClientString,
  decodeTableString,
  parseFileTableV2,
  reportUnrepairedCyrillic,
  actDrawsNothing,
  hatEffectSprite,
  hatEffectIndex,
  hatEffectsByResource,
  hatEffectCandidates,
  pickHatEffectAsset,
  effectSpriteBase,
  effectHatItemSet,
  footprintRow,
  FOOTPRINT_DEFAULTS,
  STONE_HAT_EFFECT,
  effectKey,
  sprEffectCandidates,
  parseCardIllustTable,
  pickCardIllust,
  decodeFilenameV1,
  v1EncryptionFlags,
  parseFileTableV1,
  openTree,
  readRgz,
  rgzData,
  ROBE_INDEX_VERSION,
  buildRobeIndex,
  decodeGrfEntry,
  fileTableLayout,
  grfEntrySpan,
  robePrunePlan,
  robeTemplateHashes,
  sanitizePath,
} from "./extract-grf.mjs";

// The 2026-09-15 Baby Shark patch shipped mixed-case names; unfolded, the
// renderer's lowercase lookups missed every one of them on the box's disk.
test("sanitizePath folds data/ to lowercase and leaves loose client files alone", () => {
  assert.equal(
    sanitizePath("Data\\sprite\\악세사리\\남\\남_C_CLB_BS_Hood_B.Spr"),
    "data/sprite/악세사리/남/남_c_clb_bs_hood_b.spr",
  );
  assert.equal(sanitizePath("data/LuaFiles514/Lua Files/datainfo/accname.lub"), "data/luafiles514/lua files/datainfo/accname.lub");
  assert.equal(sanitizePath("System/itemInfo.lua"), "System/itemInfo.lua");
  assert.equal(sanitizePath("BGM/998.mp3"), "BGM/998.mp3");
  assert.equal(sanitizePath("dataX/Foo.txt"), "dataX/Foo.txt");
  assert.equal(sanitizePath("data/../System/x"), null);
});

// The real data/fogparametertable.txt lays out each record across five
// "#"-terminated lines, with the colour as a packed 0xAARRGGBB D3DCOLOR.
test("parseFogTable parses the official multi-line / 0xAARRGGBB layout", () => {
  const table = [
    "//--- brazil localizing data",
    "bra_fild01.rsw#",
    "0.1#",
    "0.6#",
    "0xff638f1e#",
    "0.3#",
  ].join("\r\n");
  const fog = parseFogTable(Buffer.from(table, "latin1"));

  assert.deepEqual(fog.get("bra_fild01"), {
    near: 0.1,
    far: 0.6,
    // alpha byte (ff) dropped; RGB = 63 8f 1e
    color: [0x63 / 255, 0x8f / 255, 0x1e / 255],
    factor: 0.3,
  });
});

test("parseFogTable also accepts the single-line / bare-RRGGBB layout", () => {
  const fog = parseFogTable(Buffer.from("prontera#0.6#1.8#c79e8c#1.0#", "latin1"));
  assert.deepEqual(fog.get("prontera"), {
    near: 0.6,
    far: 1.8,
    color: [0xc7 / 255, 0x9e / 255, 0x8c / 255],
    factor: 1.0,
  });
});

test("parseFogTable normalizes the map key (suffix + case) and keeps @-maps", () => {
  const fog = parseFogTable(
    Buffer.from(["1@nyd.rsw#0.1#0.8#0x5548d1cc#0.7#", "ALBERTA.GAT#0.3#1.2#0xff000000#0.5#"].join("\n"), "latin1"),
  );
  assert.ok(fog.has("1@nyd"));
  assert.ok(fog.has("alberta"));
  assert.deepEqual(fog.get("alberta").color, [0, 0, 0]);
});

test("parseFogTable stays aligned past a malformed record", () => {
  const fog = parseFogTable(
    Buffer.from(
      [
        "badcolor#0.1#0.6#nothex#0.3#", // bad colour → skipped, grouping preserved
        "goodmap#0.2#0.9#0x00abcdef#0.5#",
      ].join("\n"),
      "latin1",
    ),
  );
  assert.equal(fog.size, 1);
  assert.deepEqual(fog.get("goodmap"), {
    near: 0.2,
    far: 0.9,
    color: [0xab / 255, 0xcd / 255, 0xef / 255],
    factor: 0.5,
  });
});

// --- RSW in-world effect (.str) extraction ------------------------------------

// Build a minimal-but-valid RSW 2.1 carrying `effects` type-4 objects, exercising
// the same field path the real client maps (e.g. iz_dun03) hit. Each effect is
// name(80) + pos[3] + id + delay + param[4]; positions are written ×5 so the
// parser's ÷5 yields the input coordinates.
function buildRsw21(effects) {
  const buf = Buffer.alloc(4096);
  let p = 0;
  const wStr = (s, n) => { buf.write(s, p, "latin1"); p += n; };
  const wI8 = (v) => { buf.writeInt8(v, p); p += 1; };
  const wI32 = (v) => { buf.writeInt32LE(v, p); p += 4; };
  const wF32 = (v) => { buf.writeFloatLE(v, p); p += 4; };
  wStr("GRSW", 4);
  wI8(2); wI8(1); // version 2.1
  wStr("", 40); wStr("", 40); wStr("", 40); // ini/gnd/gat
  wStr("", 40); // src (>=1.4)
  wF32(0); // water level (>=1.3)
  wI32(3); wF32(0); wF32(0); wF32(0); // waterType=3 + wave fields (>=1.8)
  wI32(0); // animSpeed (>=1.9)
  wI32(0); wI32(0); wF32(0); wF32(0); wF32(0); wF32(0); wF32(0); wF32(0); // lon/lat + diffuse + ambient (>=1.5)
  wF32(0); // opacity (>=1.7)
  wI32(0); wI32(0); wI32(0); wI32(0); // ground bounds (>=1.6)
  wI32(effects.length); // object count
  for (const e of effects) {
    wI32(4); // type 4
    wStr(e.name || "", 80);
    wF32(e.pos[0] * 5); wF32(e.pos[1] * 5); wF32(e.pos[2] * 5);
    wI32(e.id);
    wF32(e.delay);
    wF32(e.param[0]); wF32(e.param[1]); wF32(e.param[2]); wF32(e.param[3]);
  }
  return new Uint8Array(buf.subarray(0, p));
}

test("parseRsw reads type-4 effects: id, ÷5 pos, delay, param[4]", () => {
  const bytes = buildRsw21([
    { name: "bubble", id: 109, pos: [100, -22.5, -34.25], delay: 0, param: [0, 0, 0, 0] },
    { name: "firefly", id: 45, pos: [10, 1, 2], delay: 500, param: [0.1, 0.1, 0, 0] },
  ]);
  const { waterType, effects } = parseRsw(bytes);
  assert.equal(waterType, 3);
  assert.equal(effects.length, 2);
  assert.deepEqual(effects[0], { id: 109, pos: [100, -22.5, -34.25], delay: 0, param: [0, 0, 0, 0] });
  assert.equal(effects[1].id, 45);
  assert.equal(effects[1].delay, 500);
});

test("expandStrFiles expands %d over rand, else takes the file verbatim", () => {
  assert.deepEqual(expandStrFiles({ file: "bubble%d", rand: [1, 4] }), ["bubble1", "bubble2", "bubble3", "bubble4"]);
  // bare rand without %d is a render hint we ignore (e.g. quagmire)
  assert.deepEqual(expandStrFiles({ file: "quagmire", rand: [1, 4] }), ["quagmire"]);
  assert.deepEqual(expandStrFiles({ file: "freezing" }), ["freezing"]);
});

test("effectStrKey is the URL-safe basename, null for non-ASCII", () => {
  assert.equal(effectStrKey("bubble1"), "bubble1");
  assert.equal(effectStrKey("RL_C_MAKER/cm"), "cm");
  assert.equal(effectStrKey("ach_complete/ppring3"), "ppring3");
  assert.equal(effectStrKey("빨간포션"), null);
});

test("effectStrPath folds ../ under data/texture/effect/", () => {
  assert.equal(effectStrPath("bubble1"), "data/texture/effect/bubble1.str");
  assert.equal(effectStrPath("../npc/hydra_atk"), "data/texture/npc/hydra_atk.str");
  assert.equal(effectStrPath("RL_C_MAKER/cm"), "data/texture/effect/rl_c_maker/cm.str");
});

test("effectStrRefs resolves EF_BUBBLE (109) to bubble1..4 and skips non-STR ids", () => {
  const refs = effectStrRefs(109);
  assert.deepEqual(refs.map((r) => r.key), ["bubble1", "bubble2", "bubble3", "bubble4"]);
  assert.equal(refs[0].path, "data/texture/effect/bubble1.str");
  assert.deepEqual(effectStrRefs(45), []); // EF_FIREFLY is a FUNC — not in the table
  assert.deepEqual(effectStrRefs(204), []); // Korean-named potion — unservable key
});

// robeTemplateHashes takes folder -> per-job sprite entries and reports the
// contents so many folders share that they can only be template leftovers.
// `sprites` below is written the way the real tree reads: a garment's own bank is
// unique to it, a leftover repeats verbatim across unrelated costumes.
function robeIndex(sprites) {
  return new Map(
    Object.entries(sprites).map(([folder, hashes]) => [folder, hashes.map((hash) => ({ hash }))]),
  );
}

test("robeTemplateHashes picks the widely-shared contents, not the per-folder banks", () => {
  const spread = (n, hash) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`c_g${i}`, ["own" + i, hash]]));
  // "bag" sits in 12 folders next to each one's own sprite; only "bag" is shared.
  const hits = robeTemplateHashes(robeIndex(spread(12, "bag")), 10);
  assert.deepEqual([...hits], ["bag"]);
});

test("robeTemplateHashes leaves art a couple of sibling folders share alone", () => {
  // The client also ships small families (a costume under its Korean and English
  // folder name, the four angel-wing variants) whose art is legitimately equal.
  // Those must survive — the threshold is what separates them from the template.
  const idx = robeIndex({
    thanatos_sword: ["sword", "hilt"],
    "타나토스의검": ["sword", "hilt"],
    c_cat_fork: ["sword", "fork"],
  });
  assert.deepEqual([...robeTemplateHashes(idx, 10)], []);
});

test("robeTemplateHashes counts folders, not files", () => {
  // One folder repeating a content across all its job slots is the normal case
  // for a garment with a single image bank — it is not evidence of a template.
  const idx = robeIndex({ c_solo: Array(300).fill("same") });
  assert.deepEqual([...robeTemplateHashes(idx, 10)], []);
});

// A minimal SPR (v2.1) carrying a single 1x2 truecolor (RGBA) frame. Each pixel
// is stored as 4 bytes in ABGR order (the order the sprite map-effects use).
function buildSprRgba(version, pixelsABGR, width, height) {
  const head = Buffer.alloc(8);
  head[0] = 0x53; head[1] = 0x50; // "SP"
  head[2] = Math.round((version % 1) * 10); // minor
  head[3] = Math.floor(version); // major
  head.writeUInt16LE(0, 4); // 0 palette frames
  head.writeUInt16LE(1, 6); // 1 rgba frame
  const dim = Buffer.alloc(4);
  dim.writeUInt16LE(width, 0);
  dim.writeUInt16LE(height, 2);
  return new Uint8Array(Buffer.concat([head, dim, Buffer.from(pixelsABGR)]));
}

test("decodeSprFrames reads truecolor frames and swizzles ABGR → RGBA", () => {
  // two pixels: ABGR (0x80,0x10,0x20,0x30) and (0x00,0x01,0x02,0x03)
  const spr = buildSprRgba(2.1, [0x80, 0x10, 0x20, 0x30, 0x00, 0x01, 0x02, 0x03], 1, 2);
  const frames = decodeSprFrames(spr);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].width, 1);
  assert.equal(frames[0].height, 2);
  // R=byte3, G=byte2, B=byte1, A=byte0
  assert.deepEqual([...frames[0].rgba], [0x30, 0x20, 0x10, 0x80, 0x03, 0x02, 0x01, 0x00]);
});

// Build a v2.3 ACT with one action whose motions reference the given layer-0
// sprite indices, and a single per-action delay (stored as delay/25). Exercises
// the corrected 2.x layer layout: 4-byte packed colour (not 4 floats) and the
// 16-byte attach points, plus the trailing events + delays sections.
function buildAct23(indices, delayMs, alpha = 255) {
  const parts = [];
  const i32 = (v) => { const b = Buffer.alloc(4); b.writeInt32LE(v); return b; };
  const f32 = (v) => { const b = Buffer.alloc(4); b.writeFloatLE(v); return b; };
  const header = Buffer.alloc(16);
  header[0] = 0x41; header[1] = 0x43; // "AC"
  header[2] = 3; header[3] = 2; // version 2.3
  header.writeUInt16LE(1, 4); // 1 action
  parts.push(header);
  parts.push(i32(indices.length)); // motion count
  for (const idx of indices) {
    parts.push(Buffer.alloc(32)); // range1[4] + range2[4]
    parts.push(i32(1)); // one layer
    parts.push(i32(0), i32(0)); // x, y
    parts.push(i32(idx)); // sprite index
    parts.push(i32(0)); // mirror
    parts.push(Buffer.from([255, 255, 255, alpha])); // packed colour (4 bytes)
    parts.push(f32(1)); // scaleX (scaleY copied at 2.3)
    parts.push(i32(0), i32(0)); // rotation, sprite type
    parts.push(i32(-1)); // event id
    parts.push(i32(0)); // 0 attach points
  }
  parts.push(i32(0)); // 0 sound events
  parts.push(f32(delayMs / 25)); // single per-action delay
  return new Uint8Array(Buffer.concat(parts));
}

test("parseActFrames reads the 2.x layer layout, events and per-action delays", () => {
  const act = buildAct23([5, 6, 5], 100);
  const { actions, delays } = parseActFrames(act);
  // One action of three single-layer frames; each layer carries full placement.
  assert.equal(actions.length, 1);
  assert.deepEqual(
    actions[0].map((frame) => frame.map((l) => l.index)),
    [[5], [6], [5]],
  );
  assert.deepEqual(actions[0][0][0], {
    x: 0, y: 0, index: 5, sprType: 0, mirror: 0,
    color: [255, 255, 255, 255], scaleX: 1, scaleY: 1, rotation: 0,
  });
  assert.deepEqual(delays, [100]); // stored value (4.0) × 25
});

// compositeActFrame bakes a frame's layer stack into one image and reports the
// centre of that image relative to the act origin. Two 2x2 RGBA layers offset on
// the y axis (centres at y=-10 and y=10) span y∈[-11,11] → a 4x22 image centred
// at (0, 0); the upper layer sits in the top rows, the lower in the bottom.
test("compositeActFrame composites layers and reports the image centre offset", () => {
  const solid = (r, g, b) => ({
    width: 2, height: 2, type: 1,
    rgba: new Uint8Array([r, g, b, 255, r, g, b, 255, r, g, b, 255, r, g, b, 255]),
  });
  const framesByType = [[], [solid(10, 20, 30), solid(40, 50, 60)]];
  const layer = (index, y) => ({
    x: 0, y, index, sprType: 1, mirror: 0,
    color: [255, 255, 255, 255], scaleX: 1, scaleY: 1, rotation: 0,
  });
  const out = compositeActFrame(framesByType, [layer(0, -10), layer(1, 10)]);
  assert.equal(out.width, 2);
  assert.equal(out.height, 22);
  assert.deepEqual(out.offset, [0, 0]);
  // Top row is the y=-10 layer (10,20,30); bottom row is the y=10 layer (40,50,60).
  assert.deepEqual([...out.rgba.slice(0, 4)], [10, 20, 30, 255]);
  const last = (out.width * out.height - 1) * 4;
  assert.deepEqual([...out.rgba.slice(last, last + 4)], [40, 50, 60, 255]);
});

// --- sound extraction: WAV muxing + ADPCM transcode -------------------------

// Build a minimal WAV: fmt (with optional extra bytes) + data chunk.
function makeWav({ audioFormat, channels, sampleRate, blockAlign, bits, ext = Buffer.alloc(0), data }) {
  const fmtBody = Buffer.alloc(16 + ext.length);
  fmtBody.writeUInt16LE(audioFormat, 0);
  fmtBody.writeUInt16LE(channels, 2);
  fmtBody.writeUInt32LE(sampleRate, 4);
  fmtBody.writeUInt32LE(sampleRate * blockAlign, 8);
  fmtBody.writeUInt16LE(blockAlign, 12);
  fmtBody.writeUInt16LE(bits, 14);
  ext.copy(fmtBody, 16);
  const chunk = (id, body) => {
    const h = Buffer.alloc(8);
    h.write(id, 0, "ascii");
    h.writeUInt32LE(body.length, 4);
    return Buffer.concat([h, body, body.length & 1 ? Buffer.from([0]) : Buffer.alloc(0)]);
  };
  const body = Buffer.concat([Buffer.from("WAVE", "ascii"), chunk("fmt ", fmtBody), chunk("data", data)]);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0, "ascii");
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}

test("encodeWavPcm/parseWav round-trip preserves the format and samples", () => {
  const pcm = Buffer.from(Int16Array.from([0, 1000, -1000, 32767, -32768]).buffer);
  const wav = encodeWavPcm(pcm, 1, 22050, 16);
  const parsed = parseWav(wav);
  assert.equal(parsed.fmt.audioFormat, 1);
  assert.equal(parsed.fmt.channels, 1);
  assert.equal(parsed.fmt.sampleRate, 22050);
  assert.equal(parsed.fmt.bits, 16);
  assert.equal(parsed.data.len, pcm.length);
  assert.deepEqual(wav.subarray(parsed.data.offset, parsed.data.offset + parsed.data.len), pcm);
});

test("toPlayableWav passes standard PCM through verbatim", () => {
  const pcm = Buffer.from(Int16Array.from([1, 2, 3, 4]).buffer);
  const wav = makeWav({ audioFormat: 1, channels: 1, sampleRate: 22050, blockAlign: 2, bits: 16, data: pcm });
  const r = toPlayableWav(wav);
  assert.equal(r.transcoded, false);
  assert.equal(r.format, 1);
  assert.deepEqual(r.bytes, wav); // byte-for-byte, no re-muxing
});

test("toPlayableWav transcodes IMA ADPCM to PCM (first sample = block predictor)", () => {
  // One mono IMA block: predictor=1234, stepIndex=0, reserved=0, then 4 data bytes.
  const block = Buffer.alloc(8);
  block.writeInt16LE(1234, 0);
  block[2] = 0; // step index
  block[3] = 0; // reserved
  block[4] = 0x00; block[5] = 0x11; block[6] = 0x22; block[7] = 0x33; // 8 nibbles
  const wav = makeWav({ audioFormat: 17, channels: 1, sampleRate: 22050, blockAlign: 8, bits: 4, data: block });
  const r = toPlayableWav(wav);
  assert.equal(r.transcoded, true);
  assert.equal(r.format, 17);
  const out = parseWav(r.bytes);
  assert.equal(out.fmt.audioFormat, 1); // now standard PCM
  assert.equal(out.fmt.bits, 16);
  // 1 header sample + 8 nibble samples = 9 samples (18 bytes).
  assert.equal(out.data.len, 18);
  const first = r.bytes.readInt16LE(out.data.offset);
  assert.equal(first, 1234); // IMA's first emitted sample is the stored predictor
});

test("decodeImaAdpcm keeps every decoded sample in int16 range", () => {
  const block = Buffer.alloc(12);
  block.writeInt16LE(-5000, 0);
  block[2] = 40; // a large step index — exercises growth/clamping
  block.fill(0xff, 4); // max-magnitude nibbles
  const pcm = decodeImaAdpcm(block, { channels: 1, blockAlign: 12 }, { offset: 0, len: 12 });
  assert.equal(pcm.length % 2, 0);
  for (let i = 0; i < pcm.length; i += 2) {
    const s = pcm.readInt16LE(i);
    assert.ok(s >= -32768 && s <= 32767, `sample ${s} out of range`);
  }
});

// ---------------------------------------------------------------------------
// Raw data tables (--raw)
// ---------------------------------------------------------------------------

// data/itemmoveinfov5.txt puts the real item_db aegis name in a trailing
// comment, but only on most lines — the early rows carry prose or Korean, and
// taking those would put junk in items.json's aegisName.
test("parseAegisMap keeps only clean aegis tokens from the trailing comment", () => {
  const txt = [
    "// header comment, not a record",
    "501\t0\t0\t0\t// Red_Potion",
    "1101\t1\t0\t0\t// Sword",
    "999\t0\t0\t0\t// cash item, tradable", // prose (spaces) — rejected
    "998\t0\t0\t0\t// 빨간포션", // Korean — rejected
    "997\t0\t0\t0\t// lowercase", // no underscore and no capital — rejected
    "996\t0\t0\t0\t// E_Illusion_Armor_A",
  ].join("\r\n");

  const map = parseAegisMap(txt);
  assert.deepEqual([...map.entries()].sort((a, b) => a[0] - b[0]), [
    [501, "Red_Potion"],
    [996, "E_Illusion_Armor_A"],
    [1101, "Sword"],
  ]);
});

// Build a minimal but structurally complete Lua 5.1 chunk, so the constant-pool
// walk is exercised against real offsets rather than a hand-waved buffer.
function luaChunk({ constants = [], protos = [], code = [], codeCount = code.length, lineInfo = 0, locals = [], upvalues = [] } = {}) {
  const parts = [];
  const u32 = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n);
    return b;
  };
  const str = (s) => (s === null ? u32(0) : Buffer.concat([u32(s.length + 1), Buffer.from(`${s}\0`, "latin1")]));

  parts.push(str("@test.lua"));
  parts.push(u32(0), u32(0)); // linedefined, lastlinedefined
  parts.push(Buffer.from([0, 0, 0, 2])); // nups, numparams, is_vararg, maxstacksize
  const codeBuf = Buffer.alloc(codeCount * 4);
  code.forEach((word, i) => codeBuf.writeUInt32LE(word >>> 0, i * 4));
  parts.push(u32(codeCount), codeBuf); // code
  parts.push(u32(constants.length));
  for (const k of constants) {
    if (k === null) parts.push(Buffer.from([0]));
    else if (typeof k === "boolean") parts.push(Buffer.from([1, k ? 1 : 0]));
    else if (typeof k === "number") {
      const b = Buffer.alloc(9);
      b[0] = 3;
      b.writeDoubleLE(k, 1);
      parts.push(b);
    } else parts.push(Buffer.concat([Buffer.from([4]), str(k)]));
  }
  parts.push(u32(protos.length), ...protos);
  parts.push(u32(lineInfo), Buffer.alloc(lineInfo * 4));
  parts.push(u32(locals.length), ...locals.map((n) => Buffer.concat([str(n), u32(0), u32(0)])));
  parts.push(u32(upvalues.length), ...upvalues.map(str));

  const body = Buffer.concat(parts);
  const header = Buffer.from([0x1b, 0x4c, 0x75, 0x61, 0x51, 0, 1, 4, 4, 4, 8, 0]);
  return Buffer.concat([header, body]);
}

// Lua 5.1 instruction encoders, so the branch tests below read as the ops they
// assemble rather than as magic numbers.
const iABC = (op, a, b, c) => (op | (a << 6) | (c << 14) | (b << 23)) >>> 0;
const iABx = (op, a, bx) => (op | (a << 6) | (bx << 14)) >>> 0;
const iAsBx = (op, a, sbx) => iABx(op, a, sbx + 131071);
const OP = { LOADK: 1, GETGLOBAL: 5, SETGLOBAL: 7, NEWTABLE: 10, JMP: 22, TEST: 26, RETURN: 30, TFORLOOP: 33 };

// SkillInfoList_data.lub ends with `if <table> then for k,v in pairs(<table>) do
// … end end`, the only data chunk with real control flow — and the one the skill
// max levels come from. TEST has to fall *into* the body for a table that
// exists, and the generic for has to end (its iterator comes from a call, and
// calls are no-ops here) instead of jumping back into itself forever.
test("the VM follows a guarded pairs() loop: enters the body, ends the loop", () => {
  const globals = runChunk(
    luaChunk({
      constants: ["SkillInfoList_data", "entered", "pairs"],
      code: [
        iABC(OP.NEWTABLE, 0, 0, 0),
        iABx(OP.SETGLOBAL, 0, 0), // SkillInfoList_data = {}
        iABx(OP.GETGLOBAL, 1, 0), // R1 = SkillInfoList_data — a table, so true
        iABC(OP.TEST, 1, 0, 0), //   if it: step over the jump that skips the body
        iAsBx(OP.JMP, 0, 2), //      (skipped) past the loop
        iABC(OP.NEWTABLE, 2, 0, 0),
        iABx(OP.SETGLOBAL, 2, 1), // entered = {} — only reached inside the body
        iABx(OP.GETGLOBAL, 3, 2), // R3 = pairs — nothing this VM can call
        iABC(OP.TFORLOOP, 3, 0, 1),
        iAsBx(OP.JMP, 0, -5), //     (skipped) back into the loop body
        iABC(OP.RETURN, 0, 1, 0),
      ],
    }),
  );

  assert.ok(globals.get("SkillInfoList_data") instanceof LuaTable);
  assert.ok(globals.get("entered") instanceof LuaTable);
});

// The mirror case: a nil condition must take the jump and skip the body. Lua
// truthiness is the point — only nil and false are false, so a JS `if (R[a])`
// would wrongly skip a body guarded by 0 or "".
test("the VM jumps over a guarded body when the condition is nil", () => {
  const globals = runChunk(
    luaChunk({
      constants: ["missing", "entered"],
      code: [
        iABx(OP.GETGLOBAL, 0, 0), // R0 = missing — nil
        iABC(OP.TEST, 0, 0, 0),
        iAsBx(OP.JMP, 0, 2), //      taken: past the body
        iABC(OP.NEWTABLE, 1, 0, 0),
        iABx(OP.SETGLOBAL, 1, 1), // entered = {} — must not run
        iABC(OP.RETURN, 0, 1, 0),
      ],
    }),
  );

  assert.equal(globals.get("entered"), undefined);
});

test("the VM treats 0 and \"\" as true, the way Lua does", () => {
  for (const zero of [0, ""]) {
    const globals = runChunk(
      luaChunk({
        constants: [zero, "entered"],
        code: [
          iABx(OP.LOADK, 0, 0), // R0 = 0 / "" — false in JS, true in Lua
          iABC(OP.TEST, 0, 0, 0),
          iAsBx(OP.JMP, 0, 2),
          iABC(OP.NEWTABLE, 1, 0, 0),
          iABx(OP.SETGLOBAL, 1, 1),
          iABC(OP.RETURN, 0, 1, 0),
        ],
      }),
    );
    assert.ok(globals.get("entered") instanceof LuaTable, `${JSON.stringify(zero)} should be truthy`);
  }
});

// Regression: every section is length-prefixed, so a walker that advances by the
// payload size but forgets the count it just read lands 4 bytes short and starts
// reading a length as a constant tag. The non-zero code/lineinfo/local/upvalue
// counts here are what make that failure observable.
test("parseLuaConstants walks past code, protos and the debug sections", () => {
  const nested = luaChunk({ constants: ["JT_NOVICE", 0], codeCount: 3 });
  const consts = parseLuaConstants(
    luaChunk({
      constants: ["pcJobTbl", "JT_SWORDMAN", 1, true, null],
      protos: [nested.subarray(12)], // a proto is a bare function body, no header
      codeCount: 7,
      lineInfo: 5,
      locals: ["i", "v"],
      upvalues: ["_ENV"],
    }),
  );

  assert.deepEqual(consts, [
    { type: "string", value: "pcJobTbl" },
    { type: "string", value: "JT_SWORDMAN" },
    { type: "number", value: 1 },
    { type: "bool", value: true },
    { type: "nil" },
    // the nested proto's pool follows the parent's
    { type: "string", value: "JT_NOVICE" },
    { type: "number", value: 0 },
  ]);
});

test("parseLuaConstants rejects anything that isn't a little-endian Lua 5.1 chunk", () => {
  assert.equal(parseLuaConstants(Buffer.from("not a lua chunk at all")), null);
  const wrongVersion = luaChunk();
  wrongVersion[4] = 0x52; // Lua 5.2
  assert.equal(parseLuaConstants(wrongVersion), null);
  const bigEndian = luaChunk();
  bigEndian[6] = 0;
  assert.equal(parseLuaConstants(bigEndian), null);
});

// pcidentity.lub stores each JT_ name immediately followed by its id, and
// aliases some names onto ids already taken — first one wins.
test("jtIdsFromConstants pairs each JT_ name with the number after it, first id winning", () => {
  const ids = jtIdsFromConstants([
    { type: "string", value: "pcJobTbl" },
    { type: "string", value: "JT_NOVICE" },
    { type: "number", value: 0 },
    { type: "string", value: "JT_SWORDMAN" },
    { type: "number", value: 1 },
    { type: "string", value: "JT_NOVICE" }, // alias, ignored
    { type: "number", value: 4001 },
    { type: "string", value: "JT_ORPHAN" }, // no number follows
  ]);

  assert.deepEqual([...ids.entries()], [
    ["JT_NOVICE", 0],
    ["JT_SWORDMAN", 1],
  ]);
});

// pcjobnamegender.lub stores the label after the JT_ key, but the table names it
// also holds as constants sit in between and must not be mistaken for labels.
test("jobLabelsFromConstants skips the table-name constants and stops at the next JT_", () => {
  const labels = jobLabelsFromConstants([
    { type: "string", value: "JT_NOVICE" },
    { type: "string", value: "PCJobNameTableMan" },
    { type: "string", value: "Aprendiz" },
    { type: "string", value: "JT_SWORDMAN" },
    { type: "number", value: 99 }, // non-strings are skipped over
    { type: "string", value: "Espadachim" },
    { type: "string", value: "JT_UNLABELLED" },
    { type: "string", value: "JT_MAGICIAN" }, // next key — the one before has no label
    { type: "string", value: "Mago" },
  ]);

  assert.equal(labels.get("JT_NOVICE"), "Aprendiz");
  assert.equal(labels.get("JT_SWORDMAN"), "Espadachim");
  assert.equal(labels.get("JT_MAGICIAN"), "Mago");
  assert.equal(labels.has("JT_UNLABELLED"), false);
});

// The two id universes only partly overlap: a class can be named by pcidentity
// with no party icon (unreleased here) or ship an icon the name table misses.
test("projectJobs unions the named classes with the icon-only ones", () => {
  const jobs = projectJobs(
    [
      { type: "string", value: "JT_NOVICE" },
      { type: "number", value: 0 },
      { type: "string", value: "JT_SWORDMAN" },
      { type: "number", value: 1 },
      { type: "string", value: "JT_FUTURE" },
      { type: "number", value: 4302 },
    ],
    [
      { type: "string", value: "JT_NOVICE" },
      { type: "string", value: "Aprendiz" },
      { type: "string", value: "JT_SWORDMAN" },
      { type: "string", value: "Espadachim" },
    ],
    new Set([0, 1, 99]),
  );

  assert.deepEqual(jobs, [
    { id: 0, jt: "JT_NOVICE", name: "Aprendiz", hasIcon: true },
    { id: 1, jt: "JT_SWORDMAN", name: "Espadachim", hasIcon: true },
    // named but unreleased — no icon ships for it
    { id: 4302, jt: "JT_FUTURE", name: null, hasIcon: false },
    // icon-only: nothing names it, but /icons/job/99.png exists
    { id: 99, jt: null, name: null, hasIcon: true },
  ].sort((a, b) => a.id - b.id));
});

// Build a Lua table from a plain object/array, the way the client's chunks come
// out of the VM (numeric keys for the id-keyed tables).
function luaTable(entries) {
  const t = new LuaTable();
  for (const [k, v] of entries) t.set(k, v);
  return t;
}
function luaRecord(obj) {
  return luaTable(Object.entries(obj));
}

test("projectItems trims the trailing spaces some client names carry", () => {
  const items = projectItems(
    luaTable([
      [300239, luaRecord({ identifiedDisplayName: "Carta Maya Silente       " })],
      [1, luaRecord({ identifiedDisplayName: "   " })], // nothing left: unnamed
    ]),
  );
  assert.deepEqual(items.map((i) => i.name), [null, "Carta Maya Silente"]);
});

test("projectItems keeps the bare name and slot count apart, sorted by id", () => {
  const items = projectItems(
    luaTable([
      [1101, luaRecord({ identifiedDisplayName: "Espada", slotCount: 3, ClassNum: 2, identifiedResourceName: "sword" })],
      [501, luaRecord({ identifiedDisplayName: "Poção Vermelha", identifiedResourceName: "red_potion" })],
    ]),
    new Map([[1101, "Sword"]]),
  );

  assert.deepEqual(items.map((i) => i.id), [501, 1101]);
  // the "[3]" suffix is the client's display convention, not part of the name
  assert.equal(items[1].name, "Espada");
  assert.equal(items[1].slots, 3);
  assert.equal(items[1].view, 2);
  assert.equal(items[1].aegisName, "Sword");
  // no move-info row for 501 — aegisName stays null and the consumer falls back
  assert.equal(items[0].aegisName, null);
  assert.equal(items[0].resourceName, "red_potion");
  assert.equal(items[0].slots, 0);
  assert.equal(items[0].view, 0);
});

// item-views.json covers ~640 more items than any named table does, so dropping
// unnamed rows here would lose sprite ids the paper-doll needs.
test("projectItems keeps rows with no display name so their view survives", () => {
  const items = projectItems(
    luaTable([[2000, luaRecord({ ClassNum: 7, identifiedResourceName: "mystery" })]]),
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].name, null);
  assert.equal(items[0].view, 7);
});

test("projectItems reads the equip slots and costume flag off the description", () => {
  const desc = luaTable([[1, "Equipa em: ^777777Topo, Meio e Baixo^000000"]]);
  const [item] = projectItems(
    luaTable([[5000, luaRecord({ identifiedDisplayName: "Capuz", identifiedDescriptionName: desc, costume: true })]]),
  );
  assert.deepEqual(item.equipSlots, ["top", "mid", "low"]);
  assert.equal(item.costume, true);
  assert.equal(item.description, "Equipa em: ^777777Topo, Meio e Baixo^000000");
});

test("projectPackages keys drop lists by the box's id, keeping prob and group raw", () => {
  const packages = projectPackages(
    luaTable([
      [
        107912,
        luaTable([
          [1, luaRecord({ id: 1000274, prob: 10, name: "Cupom da Kachua", group: 0 })],
          [2, luaRecord({ id: 23047, prob: 1400, name: "[Evento] Bênção de Tyr 5", group: 6 })],
        ]),
      ],
      ["nope", luaTable([[1, luaRecord({ id: 1, prob: 1, group: 0 })]])], // non-numeric box id
      [9999, luaTable([[1, luaRecord({ prob: 5, group: 0 })]])], // no drop id — nothing left to keep
    ]),
  );

  assert.deepEqual([...packages.keys()], [107912]);
  assert.deepEqual(packages.get(107912), [
    { id: 1000274, prob: 10, group: 0 },
    { id: 23047, prob: 1400, group: 6 },
  ]);
});

test("projectItems hangs the box contents off the box's own row", () => {
  const items = projectItems(
    luaTable([
      [107912, luaRecord({ identifiedDisplayName: "[Evento] Artefato Oval Noturno" })],
      [501, luaRecord({ identifiedDisplayName: "Poção Vermelha" })],
    ]),
    new Map(),
    null,
    new Map([[107912, [{ id: 23047, prob: 1400, group: 6 }]]]),
  );

  assert.deepEqual(items[1].contains, [{ id: 23047, prob: 1400, group: 6 }]);
  // a row that is not a box leaves the key out entirely rather than carrying an
  // empty array — the key is absent, not present-and-undefined
  assert.ok(!("contains" in items[0]));
  assert.deepEqual(Object.keys(items[0]).filter((k) => k === "contains"), []);
});

test("projectSkills and projectRandomOpt key by numeric id and drop nameless rows", () => {
  const skills = projectSkills(
    luaTable([
      [2, luaRecord({ SkillName: "Cura" })],
      [1, luaRecord({ SkillName: "Habilidades Básicas" })],
      [3, luaRecord({})], // no SkillName — skipped
    ]),
  );
  assert.deepEqual(skills, [
    { id: 1, name: "Habilidades Básicas", maxLevel: null, description: null, delay: null },
    { id: 2, name: "Cura", maxLevel: null, description: null, delay: null },
  ]);

  assert.deepEqual(projectRandomOpt(luaTable([[1, "HP máx. +%d"], ["VAR_MAXHP", "ignored"]])), [
    { id: 1, name: "HP máx. +%d" },
  ]);
});

// SKILL_DESCRIPT is a second table keyed by the same ids; its lines are joined
// verbatim (colour codes and breaks kept), and a skill it has no entry for stays
// listed with a null description rather than dropping out of skills.json.
test("projectSkills joins the SKILL_DESCRIPT lines and keeps undescribed skills", () => {
  const skills = projectSkills(
    luaTable([
      [28, luaRecord({ SkillName: "Cura" })],
      [1, luaRecord({ SkillName: "Habilidades Básicas" })],
    ]),
    luaTable([
      [28, luaTable([[1, "Cura"], [2, "Tipo: ^777777Ativa^000000"], [3, ""]])],
    ]),
  );
  assert.deepEqual(skills, [
    { id: 1, name: "Habilidades Básicas", maxLevel: null, description: null, delay: null },
    { id: 28, name: "Cura", maxLevel: null, description: "Cura\nTipo: ^777777Ativa^000000\n", delay: null },
  ]);
});

// SKILL_DELAY_LIST is the third table keyed by the same ids — the client's
// "Conjuração e Espera" window. Its per-level arrays go out verbatim (trailing
// zeros kept, nothing padded to a max level), and a column the client omits
// stays null so it can't be read as a zero delay.
test("projectSkills publishes the cast/delay arrays verbatim, per column", () => {
  const skills = projectSkills(
    luaTable([
      [155, luaRecord({ SkillName: "Grito de Guerra" })],
      [28, luaRecord({ SkillName: "Cura" })],
      [1, luaRecord({ SkillName: "Habilidades Básicas" })],
    ]),
    null,
    luaTable([
      [
        155,
        luaRecord({
          SkillCastFixedDelay: luaTable([[1, 300], [2, 0], [3, 0]]),
          SkillCastStatDelay: luaTable([[1, 1000], [2, 0], [3, 0]]),
          SkillGlobalPostDelay: luaTable([[1, 1000], [2, 0], [3, 0]]),
          SkillSinglePostDelay: luaTable([[1, 30000], [2, 0], [3, 0]]),
        }),
      ],
      // only one column, and a flag list this VM can't resolve
      [28, luaRecord({ SkillFlag: luaTable([]), SkillGlobalPostDelay: luaTable([[1, 500], [2, 500]]) })],
      // a row the client left empty is the same as no row at all
      [1, luaRecord({ SkillFlag: luaTable([]) })],
    ]),
  );

  assert.deepEqual(skills[2].delay, {
    castFixed: [300, 0, 0],
    castVariable: [1000, 0, 0],
    afterCast: [1000, 0, 0],
    cooldown: [30000, 0, 0],
  });
  assert.deepEqual(skills[1].delay, {
    castFixed: null,
    castVariable: null,
    afterCast: [500, 500],
    cooldown: null,
  });
  assert.equal(skills[0].delay, null);
});

// maxLevel comes from a fourth table (SkillInfoList_data), and the arrays above
// are not a substitute for it: the client pads and truncates them freely, so a
// skill can carry ten entries for one level.
test("projectSkills reads maxLevel off the info table, not off the delay arrays", () => {
  const skills = projectSkills(
    luaTable([
      [155, luaRecord({ SkillName: "Grito de Guerra" })],
      [89, luaRecord({ SkillName: "Nevasca" })],
      [700, luaRecord({ SkillName: "Grito Ameaçador" })],
    ]),
    null,
    luaTable([[155, luaRecord({ SkillCastFixedDelay: luaTable([[1, 300], [2, 0], [3, 0]]) })]]),
    luaTable([
      [155, luaRecord({ MaxLv: 1, SpAmount: luaTable([[1, 8]]) })],
      [89, luaRecord({ MaxLv: 10 })],
      // a row with no MaxLv is the same as no row: null, never 0
      [700, luaRecord({})],
    ]),
  );

  assert.deepEqual(skills.map((s) => [s.id, s.maxLevel]), [[89, 10], [155, 1], [700, null]]);
  assert.equal(skills[1].delay.castFixed.length, 3); // padded past its one level
});

const names = (entries) => luaTable(entries.map(([id, name]) => [id, luaRecord({ SkillName: name })]));

// A follow-up hit is named after its parent from the SKID constants alone, so a
// new element or _ATK id needs no table entry — only the pairs the constants
// get wrong do.
test("projectSkills names the follow-up hits the client leaves unnamed after their parent", () => {
  const skid = new Map([
    ["WL_TETRAVORTEX", 2217],
    ["WL_TETRAVORTEX_FIRE", 2218],
    ["WL_SUMMONSTONE", 2229],
    ["WL_SUMMON_ATK_GROUND", 2228], // no stem: paired by FOLLOW_UP_OVERRIDES
    ["AG_CRIMSON_ARROW", 5235],
    ["AG_CRIMSON_ARROW_ATK", 5236], // derived parent, overridden suffix
    ["SU_PICKYPECK", 5033],
    ["SU_PICKYPECK_DOUBLE_ATK", 5034], // not read as _ATK
    ["RK_DRAGONBREATH", 2008],
    ["RK_DRAGONBREATH_WATER", 5004], // matches the rule, is its own skill
    ["NPC_MAXPAIN", 716],
    ["NPC_MAXPAIN_ATK", 717], // parent unnamed everywhere: nothing to build on
  ]);
  const skills = projectSkills(
    names([
      [2217, "Tetra Vortex"],
      [2229, "Invocar Esfera de Terra"],
      [5235, "Flecha Escarlate"],
      [5033, "Chilique de Picky"],
      [2008, "Sopro do Dragão"],
      [5004, "Bafo do Dragão"],
    ]),
    null,
    null,
    null,
    skid,
  );
  const row = (id) => skills.find((s) => s.id === id);

  assert.deepEqual(row(2218), { id: 2218, name: "Tetra Vortex (fogo)", maxLevel: null, description: null, delay: null, parent: 2217 });
  assert.deepEqual([row(2228).name, row(2228).parent], ["Invocar Esfera de Terra (ataque)", 2229]);
  assert.deepEqual([row(5236).name, row(5236).parent], ["Flecha Escarlate (explosão)", 5235]);
  assert.deepEqual([row(5034).name, row(5034).parent], ["Chilique de Picky (ataque duplo)", 5033]);
  assert.ok(!("parent" in row(5004)));
  assert.ok(!("parent" in row(2217)));
  assert.equal(row(717), undefined);
});

// Client names always win, from the first patch that ships one. The parent is a
// fact about the constant, so it survives the rename — otherwise a patch naming
// a follow-up would silently double what a consumer counts for it.
test("a client name overrides ours, and a named follow-up keeps its parent", () => {
  const skid = new Map([
    ["WL_TETRAVORTEX", 2217],
    ["WL_TETRAVORTEX_FIRE", 2218],
    ["NPC_KILLING_AURA", 783],
    ["NPC_RANDOMBREAK", 777],
  ]);
  const client = names([
    [2217, "Tetra Vortex"],
    [2218, "Vórtice de Fogo"],
    [783, "Aura Letal"],
  ]);
  const skills = projectSkills(client, null, null, null, skid);
  assert.deepEqual(
    skills.map((s) => [s.id, s.name, s.parent ?? null]),
    [
      [777, "Quebra Aleatória", null],
      [783, "Aura Letal", null],
      [2217, "Tetra Vortex", null],
      [2218, "Vórtice de Fogo", 2217],
    ],
  );

  const { report } = resolveUnnamedSkills(skid, new Map(projectSkills(client).map((s) => [s.id, s.name])));
  assert.deepEqual(report.shadowed, ["NPC_KILLING_AURA"]);
});

// { sameAs } copies a name — the client's, or one this file gave — and never a
// parent: these are casts of their own. Range markers are not reported as
// unnamed skills, and an id nothing names stays out of the table.
test("sameAs entries copy a name without a parent, and markers are not reported", () => {
  const skid = new Map([
    ["AB_CHEAL", 2043],
    ["NPC_CHEAL", 729],
    ["NPC_DEADLYCURSE", 776],
    ["NPC_DEADLYCURSE2", 779],
    ["NPC_BLEEDING", 660],
    ["NPC_BLEEDING2", 764],
    ["NPC_KEEPING", 201],
    ["WL_STARTMARK", 2200],
    ["NPC_LAST", 785],
  ]);
  const client = names([
    [2043, "Sopro Divino"],
    [779, "Praga Mortal"],
  ]);
  const skills = projectSkills(client, null, null, null, skid);
  assert.deepEqual(
    skills.map((s) => [s.id, s.name, s.parent ?? null]),
    [
      [660, "Sangramento", null],
      [729, "Sopro Divino", null],
      [764, "Sangramento", null],
      [776, "Praga Mortal", null],
      [779, "Praga Mortal", null],
      [2043, "Sopro Divino", null],
    ],
  );

  const { report } = resolveUnnamedSkills(skid, new Map(projectSkills(client).map((s) => [s.id, s.name])));
  assert.deepEqual(report.unnamed, ["201 NPC_KEEPING"]);
});

// Vigília Noturna's gun modes are the client's own rows under the base skill's
// exact name. They are suffixed while that stays true, never given a parent (the
// use arrives under their id), and left alone once a patch names them apart.
test("same-name modes are suffixed only while the client names them like the base skill", () => {
  const skid = new Map([
    ["NW_THE_VIGILANTE_AT_NIGHT", 5405],
    ["NW_THE_VIGILANTE_AT_NIGHT_GUN_GATLING", 5496],
    ["NW_THE_VIGILANTE_AT_NIGHT_GUN_SHOTGUN", 5497],
  ]);
  const skills = projectSkills(
    names([
      [5405, "Vigília Noturna "], // trailing space, as the client ships some
      [5496, "Vigília Noturna"],
      [5497, "Rajada de Espingarda"],
    ]),
    null,
    null,
    null,
    skid,
  );
  assert.deepEqual(
    skills.map((s) => [s.id, s.name, s.parent ?? null]),
    [
      [5405, "Vigília Noturna", null],
      [5496, "Vigília Noturna (metralhadora)", null],
      [5497, "Rajada de Espingarda", null],
    ],
  );
});

// An id skillid.lub does not define at all is added under its kRO constant, but
// only while the client defines neither: a real entry always replaces it.
test("withSkidAdditions adds a missing skill id only while the client has no entry for it", () => {
  const client = new Map([["AG_DESTRUCTIVE_HURRICANE", 5215]]);
  const skills = projectSkills(names([[5215, "Tufão Destrutivo"]]), null, null, null, withSkidAdditions(client));
  assert.deepEqual(skills[1], {
    id: 5306,
    name: "Tufão Destrutivo (bônus)",
    maxLevel: null,
    description: null,
    delay: null,
    parent: 5215,
  });

  const taken = new Map([...client, ["SOMETHING_ELSE", 5306]]);
  assert.equal(withSkidAdditions(taken).has("AG_DESTRUCTIVE_HURRICANE_BUFF"), false);
});

// --icons borrows a parent's icon for exactly these pairs, so the relation has
// to be computable from skillid.lub alone.
test("skillFollowUps reads the parent of every follow-up off the constants", () => {
  const followUps = skillFollowUps(
    new Map([
      ["AB_DUPLELIGHT", 2054],
      ["AB_DUPLELIGHT_MELEE", 2055],
      ["GN_FIRE_EXPANSION", 2486],
      ["GN_FIRE_EXPANSION_ACID", 2489],
      ["BO_ACIDIFIED_ZONE_FIRE", 5343], // stem is not a skill
    ]),
  );
  assert.deepEqual(
    [...followUps].map(([id, f]) => [id, f.parentId, f.suffix]),
    [
      [2055, 2054, "corpo a corpo"],
      [2489, 2486, "ácido"],
    ],
  );
});

// descript[1] is the tooltip title: sometimes a bare string, sometimes a
// { text, colour } pair — both have to yield the same name.
test("projectStatus reads the title whether it is a string or a text/colour pair", () => {
  const status = projectStatus(
    luaTable([
      [0, luaRecord({ descript: luaTable([[1, "Provocar"]]) })],
      [1, luaRecord({ descript: luaTable([[1, luaTable([[1, "Impacto"], [2, "0xffff00"]])]]) })],
      [2, luaRecord({})], // no descript — skipped
    ]),
  );
  assert.deepEqual(status, [
    { id: 0, name: "Provocar" },
    { id: 1, name: "Impacto" },
  ]);
});

// ---------------------------------------------------------------------------
// Localization (--raw <table>_en.json / _es.json)
// ---------------------------------------------------------------------------

// A locale that ships the row but leaves its title empty keeps the pt-BR
// wording, so status_en and status.json stay indexable by the same ids. The
// fallback never *adds* a name the locale already has, and never invents one.
test("projectStatus keeps the pt-BR title for a status the locale leaves untitled", () => {
  const list = luaTable([
    [0, luaRecord({ descript: luaTable([[1, "Provoke"]]) })],
    [1, luaRecord({ descript: luaTable([[1, ""]]) })], // shipped, untitled
    [2, luaRecord({})], // no descript at all
  ]);
  const ptbr = new Map([
    [0, "Provocar"],
    [1, "Impacto"],
    [2, "Aguentar"],
  ]);
  assert.deepEqual(projectStatus(list, ptbr), [
    { id: 0, name: "Provoke" },
    { id: 1, name: "Impacto" },
    { id: 2, name: "Aguentar" },
  ]);
  // Without the fallback the untitled rows are dropped, exactly as before.
  assert.deepEqual(projectStatus(list), [{ id: 0, name: "Provoke" }]);
  assert.deepEqual(projectRandomOpt(luaTable([[1, "Max HP + %d"]]), new Map([[2, "ATQM +%d"]])), [
    { id: 1, name: "Max HP + %d" },
    { id: 2, name: "ATQM +%d" },
  ]);
});

// The localized trees ship only the stale un-suffixed SkillInfoList, which is
// four ids short of the pt-BR table. Those keep the pt-BR name rather than
// disappearing; everything the locale does name wins.
test("projectSkills fills the ids a locale's name table leaves out from pt-BR", () => {
  const skills = projectSkills(names([[5, "Bash"]]), null, null, null, null, {
    lang: "en",
    fallbackNames: new Map([
      [5, "Impacto"],
      [318, "Piada Infame"],
    ]),
  });
  assert.deepEqual(
    skills.map((s) => [s.id, s.name]),
    [
      [5, "Bash"],
      [318, "Piada Infame"],
    ],
  );
});

// The curated half of skills.json — the ids the client leaves unnamed — has to
// be written in each locale too, or an English consumer gets Portuguese names
// for every monster skill. `lang` picks the wording for the plain names, the
// follow-up suffixes and the same-name suffixes alike; a `sameAs` keeps copying
// the client's name, which is already in the right language.
test("the curated skill names follow the locale", () => {
  const skid = new Map([
    ["NPC_RANDOMBREAK", 777],
    ["NPC_BO_HELL_HOWLING", 5349],
    ["WL_TETRAVORTEX", 2217],
    ["WL_TETRAVORTEX_FIRE", 2218],
    ["AB_CHEAL", 2043],
    ["NPC_CHEAL", 729],
  ]);
  const of = (lang, client) =>
    new Map(projectSkills(client, null, null, null, skid, { lang }).map((s) => [s.id, s.name]));

  const pt = of("ptbr", names([[2217, "Tetra Vortex"], [2043, "Sopro Divino"]]));
  assert.equal(pt.get(777), "Quebra Aleatória");
  assert.equal(pt.get(5349), "Uivo Infernal (Árvore Infernal)");
  assert.equal(pt.get(2218), "Tetra Vortex (fogo)");
  assert.equal(pt.get(729), "Sopro Divino");

  const en = of("en", names([[2217, "Tetra Vortex"], [2043, "Coluceo Heal"]]));
  assert.equal(en.get(777), "Random Break");
  assert.equal(en.get(5349), "Hell Howling (Hell Tree)");
  assert.equal(en.get(2218), "Tetra Vortex (fire)");
  assert.equal(en.get(729), "Coluceo Heal"); // sameAs copies the client's own name

  const es = of("es", names([[2217, "Tetra Vórtice"], [2043, "Curación Coluceo"]]));
  assert.equal(es.get(777), "Rotura Aleatoria");
  assert.equal(es.get(5349), "Aullido Infernal (Árbol del Infierno)");
  assert.equal(es.get(2218), "Tetra Vórtice (fuego)");
  assert.equal(es.get(729), "Curación Coluceo");
});

// A name added to the pt-BR table without a translation would silently ship
// Portuguese to the other two locales, so the overlays must cover it. They must
// also not name a constant the base table doesn't — that names nothing.
test("the skill-name overlays cover exactly the pt-BR table's plain-string keys", () => {
  const wanted = Object.entries(UNNAMED_SKILL_NAMES)
    .filter(([, v]) => typeof v === "string")
    .map(([k]) => k)
    .sort();
  for (const lang of ["en", "es"]) {
    assert.deepEqual(
      Object.keys(UNNAMED_SKILL_NAMES_I18N[lang]).sort(),
      wanted,
      `UNNAMED_SKILL_NAMES_I18N.${lang} has drifted from UNNAMED_SKILL_NAMES`,
    );
    for (const [konst, name] of Object.entries(UNNAMED_SKILL_NAMES_I18N[lang])) {
      assert.ok(name && name.trim() === name, `${lang} ${konst}: empty or untrimmed`);
    }
  }
  // Every per-locale suffix table carries all three locales too.
  const langs = Object.keys(RAW_LANGS);
  const covers = (what, v) => {
    for (const l of langs) assert.ok(v[l], `${what}: no ${l} wording`);
  };
  for (const [konst, { suffix }] of Object.entries(SAME_NAME_SUFFIXES)) covers(konst, suffix);
  for (const [konst, { suffix }] of Object.entries(FOLLOW_UP_OVERRIDES)) covers(konst, suffix);
});

// Each locale reads a different file for the tables that carry text, and the
// same file for the ones that don't. The skill names are the trap: the localized
// trees have no _<lang> copy, only the un-suffixed one, under another global.
test("langLubPath and langLubGlobal route each locale to its own tables", () => {
  assert.equal(langLubPath("ptbr", "skillinfolist"), "data/luafiles514/lua files/skillinfoz/skillinfolist_ptbr.lub");
  assert.equal(
    langLubPath("en", "skillinfolist"),
    "data/english/luafiles514/lua files/skillinfoz/skillinfolist.lub",
  );
  assert.equal(
    langLubPath("es", "skilldescript"),
    "data/spanish/luafiles514/lua files/skillinfoz/skilldescript.lub",
  );
  // Language-independent tables: one path for every locale.
  for (const key of ["skillid", "skilldelay", "skillinfodata", "pcidentity", "enumvar", "efstids"]) {
    assert.equal(langLubPath("en", key), langLubPath("ptbr", key), key);
    assert.equal(langLubPath("es", key), langLubPath("ptbr", key), key);
  }
  assert.equal(langLubGlobal("ptbr", "skillinfolist", "SkillInfoList_string"), "SkillInfoList_string");
  assert.equal(langLubGlobal("en", "skillinfolist", "SkillInfoList_string"), "SKILL_INFO_LIST");
  assert.equal(langLubGlobal("es", "stateiconinfo", "StateIconList"), "StateIconList");
});

// msgstringtable_ml.csv holds every locale at once, so the column is the only
// thing that changes — and an untranslated cell falls back to English, never to
// an empty name.
test("parseJobMsgNames takes the locale's column and falls back to English", () => {
  const b64 = (s) => Buffer.from(s, "utf-8").toString("base64");
  const row = (key, ko, en, pt, es) =>
    [b64(key), b64(ko), b64(en), "", "", "", "", pt ? b64(pt) : "", "", es ? b64(es) : ""].join(",");
  const csv = [
    row("MSI_JOB_NOVICE", "초보자", "Novice", "Aprendiz", "Principiante"),
    row("MSI_JOB_RUNE_KNIGHT", "룬나이트", "Rune Knight", null, null), // untranslated
    row("MSI_NOT_A_JOB", "x", "x", "x", "x"),
  ].join("\n");

  for (const [lang, novice] of [
    ["ptbr", "Aprendiz"],
    ["en", "Novice"],
    ["es", "Principiante"],
  ]) {
    const got = parseJobMsgNames(csv, RAW_LANGS[lang].msgCol);
    assert.equal(got.get("NOVICE"), novice, lang);
    assert.equal(got.get("RUNE_KNIGHT"), "Rune Knight", `${lang} falls back to English`);
    assert.equal(got.has("NOT_A_JOB"), false);
  }
  assert.equal(parseJobMsgNames(csv).get("NOVICE"), "Aprendiz", "pt-BR is the default column");
});

// The equip-slot line is worded differently in each locale, and each locale's
// item table carries a scatter of the other two's wording — so one union of
// labels and slot words reads all three. The pt-BR reading is unchanged.
test("parseSlots reads the equip-slot line in all three locales", () => {
  const slotsOf = (line) => {
    const [item] = projectItems(
      luaTable([[1, luaRecord({ identifiedDisplayName: "x", identifiedDescriptionName: luaTable([[1, line]]) })]]),
    );
    return item.equipSlots;
  };
  assert.deepEqual(slotsOf("Equipa em: ^777777Topo, Meio e Baixo^000000"), ["top", "mid", "low"]);
  assert.deepEqual(slotsOf("Posição : ^777777Capa^000000"), ["garment"]);
  assert.deepEqual(slotsOf("Equip on: ^777777Upper and Mid^000000"), ["top", "mid"]);
  assert.deepEqual(slotsOf("Equips on: ^777777Middle and Lower^000000"), ["mid", "low"]);
  assert.deepEqual(slotsOf("Location: ^777777Garment^000000"), ["garment"]);
  assert.deepEqual(slotsOf("Equipar en: ^777777Superior, Centro y Inferior^000000"), ["top", "mid", "low"]);
  assert.deepEqual(slotsOf("Se Equipar en: ^777777Manto^000000"), ["garment"]);
  assert.deepEqual(slotsOf("Posición : ^777777Superioro ^000000"), ["top"], "a typo the Spanish table carries");
  // A label that only prefixes the bare "Equip" alternative is not a slot line,
  // and neither is a weapon/armour slot in any locale.
  assert.deepEqual(slotsOf("Nível do Equip.: ^7777774^000000"), []);
  assert.deepEqual(slotsOf("Equip Level: ^7777774^000000"), []);
  assert.deepEqual(slotsOf("Equipa em: ^777777Armadura^000000"), []);
  assert.deepEqual(slotsOf("Peso: ^7777771^000000"), []);
});

// A .pal is 256 RGBA entries covering the whole sprite, so the dye region has to
// be inferred from what CHANGES between a class's numbered palettes. These build
// palettes that share a fixed "skin"/outline block and differ only in a known
// slice, so the sampled swatch is predictable.
function palette({ dye, dyeFrom = 1, dyeCount = 8 }) {
  const p = Buffer.alloc(1024);
  // index 0 is the transparency key; the client stores it magenta
  p[0] = 255; p[1] = 0; p[2] = 255;
  // a fixed block every palette shares — skin and outlines, never the dye
  for (let i = 1; i < 256; i++) {
    p[i * 4] = 60; p[i * 4 + 1] = 60; p[i * 4 + 2] = 60; p[i * 4 + 3] = 255;
  }
  for (let i = dyeFrom; i < dyeFrom + dyeCount; i++) {
    p[i * 4] = dye[0]; p[i * 4 + 1] = dye[1]; p[i * 4 + 2] = dye[2]; p[i * 4 + 3] = 255;
  }
  return p;
}

test("paletteSwatches samples the region that varies between a class's palettes", () => {
  const swatches = paletteSwatches([
    palette({ dye: [60, 60, 60] }), // identical to the shared block — the reference
    palette({ dye: [200, 30, 30] }), // red
    palette({ dye: [30, 30, 200] }), // blue
  ]);

  assert.equal(swatches.length, 3);
  assert.equal(swatches[1], "#c81e1e");
  assert.equal(swatches[2], "#1e1ec8");
  // The reference has no region of its own, so it samples the union of the
  // others' — i.e. the undyed colour of the area everyone else retints.
  assert.equal(swatches[0], "#3c3c3c");
});

test("paletteSwatches returns null per palette rather than shifting the array", () => {
  // index-alignment with the palette ids the renderer takes is the contract
  const swatches = paletteSwatches([
    palette({ dye: [60, 60, 60] }),
    null,
    Buffer.alloc(16), // present but too short to be a palette
    palette({ dye: [200, 30, 30] }),
  ]);
  assert.equal(swatches.length, 4);
  assert.equal(swatches[1], null);
  assert.equal(swatches[2], null);
  assert.equal(swatches[3], "#c81e1e");
});

test("paletteSwatches gives up when there is nothing to diff against", () => {
  assert.deepEqual(paletteSwatches([palette({ dye: [200, 30, 30] })]), [null]);
  // every palette identical — no dye region exists, so no swatch can be inferred
  assert.deepEqual(paletteSwatches([palette({ dye: [60, 60, 60] }), palette({ dye: [60, 60, 60] })]), [null, null]);
});

// Newer costumes ship ClassNum 0 and keep their real view only in the client's
// accessory/robe name tables. `view` stays the literal client field so consumers
// that want it aren't guessing; `spriteView` is what the renderer draws with.
test("projectItems recovers spriteView when ClassNum is 0, leaving view alone", () => {
  const views = {
    resolveView: (slots, res) => (res === "recovered_hat" && slots.includes("top") ? 199 : undefined),
    spriteKind: (view) => (view === 199 ? "headgear" : undefined),
    drawsNothing: (view) => view === 42, // the effect-costume placeholder
  };
  const desc = luaTable([[1, "Equipa em: Topo"]]);
  const items = projectItems(
    luaTable([
      [1, luaRecord({ identifiedDisplayName: "Chapéu", ClassNum: 42, identifiedResourceName: "plain_hat", identifiedDescriptionName: desc })],
      [2, luaRecord({ identifiedDisplayName: "Orelhas", identifiedResourceName: "recovered_hat", identifiedDescriptionName: desc })],
      [3, luaRecord({ identifiedDisplayName: "Nada", identifiedResourceName: "unknown", identifiedDescriptionName: desc })],
    ]),
    new Map(),
    views,
  );

  // ClassNum present: view and spriteView agree, nothing was recovered
  assert.equal(items[0].view, 42);
  assert.equal(items[0].spriteView, 42);
  // ...and that view's sprite is blank, so a catalogue must not draw it
  assert.equal(items[0].spriteBlank, true);
  assert.equal(items[1].spriteBlank, false);
  // ClassNum 0 but the name tables know it — this is the row that would
  // otherwise vanish from a costume catalogue
  assert.equal(items[1].view, 0);
  assert.equal(items[1].spriteView, 199);
  assert.equal(items[1].viewKind, "headgear");
  // nothing knows it: both stay 0 rather than becoming null/undefined
  assert.equal(items[2].view, 0);
  assert.equal(items[2].spriteView, 0);
  assert.equal(items[2].viewKind, null);
});

test("projectItems works without a view resolver", () => {
  const [item] = projectItems(luaTable([[1, luaRecord({ identifiedDisplayName: "X", ClassNum: 7 })]]));
  assert.equal(item.spriteView, 7);
  assert.equal(item.viewKind, null);
  assert.equal(item.spriteBlank, false);
});


// The Lua VM hands strings over as latin1, so decodeClientString has to pick the
// charset from the bytes. The client mixes both in the same table, and — this is
// the trap — a CP1252 accent pair is usually a valid EUC-KR double byte too, so
// "decodes cleanly" is not enough to go on either way.
test("decodeClientString reads a Korean name that carries an ASCII prefix", () => {
  // AccNameTable[1500] = "_C홍염의폭렬파동": ASCII "_C" then EUC-KR Hangul. The
  // ASCII letter must not stop the EUC-KR reading — CP1252 would yield
  // "_CÈ«¿°ÀÇÆø·ÄÆÄµ¿", whose normalized form matches no item resource name, and
  // the costume silently loses its sprite view.
  const bytes = [0x5f, 0x43, 0xc8, 0xab, 0xbf, 0xb0, 0xc0, 0xc7, 0xc6, 0xf8, 0xb7, 0xc4, 0xc6, 0xc4, 0xb5, 0xbf];
  assert.equal(decodeClientString(Buffer.from(bytes).toString("latin1")), "_C홍염의폭렬파동");

  // Same shape, but every CP1252 byte happens to be a letter ("_CÀüÅõÀÇÈçÀû") —
  // the run of them is what gives it away as Korean.
  const combat = [0x5f, 0x43, 0xc0, 0xfc, 0xc5, 0xf5, 0xc0, 0xc7, 0xc8, 0xe7, 0xc0, 0xfb];
  assert.equal(decodeClientString(Buffer.from(combat).toString("latin1")), "_C전투의흔적");
});

test("decodeClientString reads a pure EUC-KR name", () => {
  const bytes = [0xc0, 0xce, 0xba, 0xf1, 0xc1, 0xf6, 0xba, 0xed, 0xc4, 0xb8]; // 인비지블캡
  assert.equal(decodeClientString(Buffer.from(bytes).toString("latin1")), "인비지블캡");
});

test("decodeClientString leaves accented Portuguese alone", () => {
  // "AÇÃO" is C7 C3 — a perfectly valid Hangul double byte (것), so a decoder
  // that trusts a clean EUC-KR read turns the client's pt-BR text into Korean.
  const cases = [
    [[0x41, 0xc7, 0xc3, 0x4f], "AÇÃO"],
    [[0x4d, 0x41, 0x4c, 0x44, 0x49, 0xc7, 0xd5, 0x45, 0x53], "MALDIÇÕES"],
    [[0x50, 0x6f, 0xe7, 0xe3, 0x6f, 0x20, 0x64, 0x65, 0x20, 0x43, 0x75, 0x72, 0x61], "Poção de Cura"],
  ];
  for (const [bytes, want] of cases) {
    assert.equal(decodeClientString(Buffer.from(bytes).toString("latin1")), want);
  }
});

test("decodeClientString keeps UTF-8 (the patched iteminfo) as-is", () => {
  assert.equal(decodeClientString(Buffer.from("Poção de Cura", "utf8").toString("latin1")), "Poção de Cura");
});

// A few LATAM item strings reach us with every Portuguese accent replaced by a
// Cyrillic letter from KS X 1001 row 12 (lead 0xAC). They arrive UTF-8-encoded,
// so the UTF-8 branch decodes them cleanly and hands back the wrong letters;
// the repair runs on the decoded text.
test("decodeClientString repairs LATAM accents encoded as row-0xAC Cyrillic", () => {
  const utf8 = (s) => Buffer.from(s, "utf8").toString("latin1");
  const cases = [
    ["Tipo: ^777777Equip. para Cabe\u0443a^000000", "Tipo: ^777777Equip. para Cabeça^000000"],
    ["N\u044cvel necess\u0440rio: ^7777771^000000", "Nível necessário: ^7777771^000000"],
    ["Chap\u0436u feito com apar\u0416ncia", "Chapéu feito com aparência"],
    ["A\u0443\u0441o de Gra\u0443as", "Ação de Graças"],
    ["a combina\u0443\u0441o perfeita", "a combinação perfeita"],
    ["Item n\u0441o identificado.", "Item não identificado."],
  ];
  for (const [broken, want] of cases) {
    assert.equal(decodeClientString(utf8(broken)), want);
  }
});

// Only six cells of row 0xAC are attested, and there is nothing to derive the
// other sixty from — the client's own fonts carry no accented Latin at all. So a
// Cyrillic letter outside the table means either genuine Cyrillic or a cell
// nobody has pinned down, and a half-applied substitution would corrupt both.
test("decodeClientString leaves Cyrillic it cannot account for untouched", () => {
  const utf8 = (s) => Buffer.from(s, "utf8").toString("latin1");
  // Genuine Cyrillic, no Latin letters at all.
  assert.equal(decodeClientString(utf8("Русский")), "Русский");
  // A mapped letter next to an unmapped one (\u0448 sha): all or nothing.
  assert.equal(decodeClientString(utf8("Cabe\u0443\u0448a")), "Cabe\u0443\u0448a");
});

// The guard is the whole reason it is safe to map only six of row 0xAC's cells,
// so it has to actually fire — a silent one would just restore the old bug with
// a clear conscience.
test("reportUnrepairedCyrillic names the Cyrillic a table still carries", () => {
  const said = [];
  const real = console.error;
  console.error = (m) => said.push(m);
  try {
    reportUnrepairedCyrillic("items.json", [{ id: 1, description: "Cabeшa" }]);
    reportUnrepairedCyrillic("jobs.json", [{ id: 2, name: "Cabeça", nested: [{ d: "Nível" }] }]);
  } finally {
    console.error = real;
  }
  assert.match(said[0], /items\.json/);
  assert.match(said[0], /U\+0448/);
  assert.match(said[0], /x1/);
  // One finding, reported as a line naming it and a line saying what to do.
  assert.equal(said.length, 2);
  // Text that came out repaired must not trip it, at any nesting depth.
  assert.equal(said.filter((m) => m.includes("jobs.json")).length, 0);
});

// Effect costumes ship an accessory sprite that is there but deliberately blank:
// every layer tinted alpha 0. That is how the client says "the visual is an
// effect" — so the extractor must not mistake such a view for a renderable one.
test("actDrawsNothing spots the all-alpha-0 effect-costume placeholder", () => {
  assert.equal(actDrawsNothing(buildAct23([0, 1, 0], 100, 0)), true);
  assert.equal(actDrawsNothing(buildAct23([0, 1, 0], 100, 255)), false);
  assert.equal(actDrawsNothing(buildAct23([0, 1, 0], 100, 1)), false); // barely visible still counts
});

// ...except when the blank accessory is a hat effect: the costume's real visual
// is a separate looping sprite named after the same resource, which the renderer
// composites at the character's head. The name is the whole link — the accessory
// table's leading underscore goes, the rest is the resource name plus "_이펙트".
// The ported effect table carries roBrowser's file names, and not all of them are
// a plain child of the effect folder. Effect 1130 is the same flame the costume
// above plays — the client's chain reaches it as HAT_EF_BAKURETSU_HADOU → 1130 —
// but under the Korean resource name, so the id has to be redirected or the
// bundle never builds and the replay viewer has nothing to play for it.
test("sprEffectCandidates redirects the ids whose ported name is another client's", () => {
  assert.deepEqual(sprEffectCandidates("1130", "bakuretsu_hadou/bakuretsu_hadou"), [
    "data/sprite/아이템/c홍염의폭렬파동_이펙트",
  ]);
  // Numeric keys reach the same entry (Object.entries hands them over as strings).
  assert.deepEqual(sprEffectCandidates(1130, "bakuretsu_hadou/bakuretsu_hadou"), [
    "data/sprite/아이템/c홍염의폭렬파동_이펙트",
  ]);
  // Everything else keeps the table's own name under the effect sprite folder.
  assert.deepEqual(sprEffectCandidates("666", "어스퀘이크"), ["data/sprite/이팩트/어스퀘이크"]);
});

// A "../npc/x" name walks out of the effect folder. The GRF is a flat name list,
// so the ".." has to be collapsed or the path matches nothing at all; and this
// client keeps only two of those six sprites under npc/, the rest under the
// Korean monster folder, so both are offered in order.
test("sprEffectCandidates resolves the ../npc names out of the effect folder", () => {
  assert.deepEqual(sprEffectCandidates("ef_mandragora_attack", "../npc/mandragora_atk"), [
    "data/sprite/npc/mandragora_atk",
    "data/sprite/몬스터/mandragora_atk",
  ]);
  // A sub-path that stays inside the folder keeps it, and gets no monster fallback.
  assert.deepEqual(sprEffectCandidates("1240", "digital_space/digital_space"), [
    "data/sprite/이팩트/digital_space/digital_space",
  ]);
});

test("hatEffectSprite names the sprite a hat-effect costume plays", () => {
  assert.equal(hatEffectSprite("_C홍염의폭렬파동"), "data/sprite/아이템/c홍염의폭렬파동_이펙트");
  // Backslashes and case come from the client table the same way normRes takes them.
  assert.equal(hatEffectSprite("C홍염의폭렬파동"), "data/sprite/아이템/c홍염의폭렬파동_이펙트");
  // No accessory name, nothing to look for.
  assert.equal(hatEffectSprite(""), "");
  assert.equal(hatEffectSprite(undefined), "");
});


// The costumes whose effect folder is romanized can't be reached from the
// resource name, so STR_OVERRIDE names the .str by hand. The picks come from the
// client's own HatEffectInfo table (HAT_EF_* → resourceFileName), which is also
// what settles the folders holding more than one .str — pinning them here keeps
// a future "cleanup" from silently swapping in the wrong sibling file.
test("STR_OVERRIDE resolves the romanized costumes to the .str the client plays", () => {
  const index = [
    "data/texture/effect/efst_maple_falls/maple_falls.str",
    "data/texture/effect/efst_maple_falls/dandan1.str",
    "data/texture/effect/efst_blossom_fluttering/sakura.str",
    "data/texture/effect/efst_gold_shower/coin2.str",
    "data/texture/effect/efst_decoration_of_music/note_1.str",
    "data/texture/effect/efst_rabbit_aura/toto.str",
    "data/texture/effect/efst_alice_tea/alice02.str",
    "data/texture/effect/efst_glowofnewyear/halo.str",
    "data/texture/effect/efst_flutterbutterfly_bl/flutter_butterfly.str",
    "data/texture/effect/efst_flutter_butterfly/flutter_butterfly.str",
  ];
  const cases = [
    ["흩날리는낙엽", "efst_maple_falls/maple_falls.str"], //        HAT_EF_Maple_Falls, not dandan1.str
    ["흩날리는벚꽃", "efst_blossom_fluttering/sakura.str"], //      HAT_EF_Blossom_Fluttering
    ["C골드샤워", "efst_gold_shower/coin2.str"], //                 HAT_EF_gold_shower
    ["음계의오오라", "efst_decoration_of_music/note_1.str"], //     HAT_EF_decoration_of_music
    ["토끼리본모자", "efst_rabbit_aura/toto.str"], //               HAT_EF_rabbit_aura
    ["Teaparty_Wonderland", "efst_alice_tea/alice02.str"], //      HAT_EF_alice_tea
    ["MCircle_Wonderland", "efst_rabbit_aura/toto.str"], //        HAT_EF_rabbit_aura, not an efst_magiccircle one
    ["새해의빛", "efst_glowofnewyear/halo.str"], //                  HAT_EF_Glow_Of_New_Year
    ["C나비의날갯짓", "efst_flutter_butterfly/flutter_butterfly.str"], // HAT_EF_Flutter_Butterfly, not the _bl folder
  ];
  for (const [res, want] of cases) {
    assert.equal(resolveStr(index, res)?.str, "data/texture/effect/" + want, res);
  }
});

// The bundle key is a URL segment the gateway only serves as [a-z0-9_], so a
// Korean-named costume has to come out under its romanized folder.
test("effectKey gives the overridden costumes a servable key", () => {
  assert.equal(effectKey("MCircle_Wonderland", "data/texture/effect/efst_rabbit_aura/toto.str"), "mcircle_wonderland");
  assert.equal(effectKey("새해의빛", "data/texture/effect/efst_glowofnewyear/halo.str"), "glowofnewyear");
  assert.equal(
    effectKey("C나비의날갯짓", "data/texture/effect/efst_flutter_butterfly/flutter_butterfly.str"),
    "flutter_butterfly",
  );
});

// toto.str (the rabbit aura) is the one effect in the client whose header maxKey
// is garbage. Taken at face value the viewer would loop over 1.8 billion frames
// and the effect would never appear to move.
test("effectMaxKey falls back to the last keyframe only when the header is absurd", () => {
  const layers = [{ anims: [{ frame: 0 }, { frame: 90 }] }, { anims: [{ frame: 180 }] }];
  assert.equal(effectMaxKey(1835102790, layers), 180);
  assert.equal(effectMaxKey(-1, layers), 180);
  // plausible headers are kept verbatim, including ones past the last keyframe
  // (an effect may hold after its final key) and 0
  assert.equal(effectMaxKey(360, layers), 360);
  assert.equal(effectMaxKey(180, layers), 180);
  assert.equal(effectMaxKey(0, layers), 0);
});

// data/num2cardillustnametable.txt is EUC-KR: "4001#포링카드#" is the Poring
// card's 300x400 illustration. The bytes below are that exact line from the
// live client, so the decode is tested against real client encoding rather than
// a re-encoding of it.
const CARD_TABLE_BYTES = Buffer.from(
  "2f2f206361726473" + "0d0a" + // "// cards" comment line
    "3430303123c6f7b8b5c4abb5e523" + "0d0a" + // 4001#포링카드#
    "3430303223" + "6d795f63617264" + "23" + "0d0a" + // 4002#my_card#  (ASCII name)
    "34303032230d0a" + // 4002## — empty name, ignored
    "6a756e6b" + "0d0a" + // "junk" — no id, ignored
    "3430303223" + "736f727279" + "23", // 4002#sorry#
  "hex",
);

test("parseCardIllustTable reads EUC-KR names and keeps every name per id", () => {
  const table = parseCardIllustTable(CARD_TABLE_BYTES);
  assert.deepEqual([...table.keys()], ["4001", "4002"]);
  assert.deepEqual(table.get("4001"), ["포링카드"]);
  assert.deepEqual(table.get("4002"), ["my_card", "sorry"]);
});

// The table's trailing block re-points ~190 ids at the "sorry" placeholder,
// sometimes over a name whose art is still shipped (the 마신의정수 cards), and
// some ids name art that was never shipped before naming art that was (4557).
// So: first name that resolves to real art wins, placeholder never does.
test("pickCardIllust takes the first shipped name and never the placeholder", () => {
  const shipped = (...names) => (n) => names.includes(n);
  assert.equal(pickCardIllust(["마신의정수카드1", "sorry"], shipped("마신의정수카드1", "sorry")), "마신의정수카드1");
  assert.equal(pickCardIllust(["sorry", "마신의정수카드1"], shipped("마신의정수카드1", "sorry")), "마신의정수카드1");
  assert.equal(pickCardIllust(["약화된펜릴카드", "펜릴카드_"], shipped("펜릴카드_")), "펜릴카드_");
  assert.equal(pickCardIllust(["sorry"], shipped("sorry")), null); // placeholder only
  assert.equal(pickCardIllust(["SLD_Gioia_Card"], shipped()), null); // never shipped
});

// ---------------------------------------------------------------------------
// GRF v1 (0x100/0x101/0x102) — the format of every LATAM .gpf patch archive.
//
// These build the table by hand rather than shipping a .gpf: this project
// distributes no Ragnarok Online game assets, and a patch archive is game data.
// The one real datum used is a single verified (ciphertext, plaintext) pair,
// which is a property of the keyless cipher rather than of any content.
// ---------------------------------------------------------------------------

// Verified against a real archive: this 8-byte block decrypts to "data\Lua".
// The cipher is keyless ECB, so one known block is enough to exercise the whole
// nibble-swap-then-DES path.
const V1_NAME_CIPHER = Buffer.from([0x03, 0x56, 0x47, 0x52, 0x80, 0x90, 0x02, 0x43]);
// String.raw so the lone backslash in the GRF path survives review and editing.
const V1_NAME_PLAIN = String.raw`data\Lua`;

test("decodeFilenameV1 nibble-swaps then DES-decrypts a v1 entry name", () => {
  const got = decodeFilenameV1(Buffer.from(V1_NAME_CIPHER));
  assert.equal(got.toString("latin1"), V1_NAME_PLAIN);
});

test("decodeFilenameV1 leaves a trailing partial block alone", () => {
  // Names are padded to a multiple of 8; anything shorter than a full block at
  // the end is not part of the ciphertext and must not be touched.
  const buf = Buffer.concat([V1_NAME_CIPHER, Buffer.from([1, 2, 3])]);
  const got = decodeFilenameV1(Buffer.from(buf));
  assert.equal(got.subarray(0, 8).toString("latin1"), V1_NAME_PLAIN);
  assert.deepEqual([...got.subarray(8)], [1, 2, 3]);
});

// The flags byte in a v1 entry always reads as a plain 0x01 — it does not say
// which DES pass the payload took, so the extension has to.
test("v1EncryptionFlags derives the DES pass from the extension", () => {
  for (const name of ["a.gnd", "a.gat", "a.act", "a.str", "A.ACT"]) {
    assert.equal(v1EncryptionFlags(name, 0x01), 0x05, `${name} should be header-only`);
  }
  for (const name of ["a.spr", "a.bmp", "a.lub", "a.rsw", "a.txt", "noext"]) {
    assert.equal(v1EncryptionFlags(name, 0x01), 0x03, `${name} should be mixed`);
  }
});

test("v1EncryptionFlags leaves directory entries alone", () => {
  // Directory entries carry no payload; every consumer skips them on the file
  // bit, and they must not be given a decryption mode.
  assert.equal(v1EncryptionFlags("data\sprite", 0x00), 0x00);
});

// Builds one v1 table entry. Layout is
// [u32 len][2 pad][name: len-6][4 pad][u32 raw1][u32 raw2][u32 uncomp][u8 flags][u32 offset],
// where len spans the 2 pad + name + 4 pad.
function v1Entry({ cipher, compSize, compSizeAligned, uncompSize, flags, offset }) {
  const len = cipher.length + 6;
  const head = Buffer.alloc(4 + len);
  head.writeUInt32LE(len, 0);
  cipher.copy(head, 4 + 2);
  const meta = Buffer.alloc(17);
  // The three size fields are stored offset, not raw.
  meta.writeUInt32LE(compSize + uncompSize + 715, 0);
  meta.writeUInt32LE(compSizeAligned + 37579, 4);
  meta.writeUInt32LE(uncompSize, 8);
  meta.writeUInt8(flags, 12);
  meta.writeUInt32LE(offset, 13);
  return Buffer.concat([head, meta]);
}

// fileTableLayout is the version -> layout dispatch, exported so a second tool
// reading a table (over the network, say) cannot drift from this one.
//
// 0x103 is the case with history: it was read by its own unencrypted-name
// reader, which produced garbage names on every real archive, because iRO and
// jRO — the only two clients that ship 0x103 — encrypt names exactly as v1
// does. Measured over their patch histories: 2,554 archives at 0x103, 302,317
// table entries, none empty, and every sampled file decoding. 0x101 had the
// same bug before it, pointing the other way.
test("fileTableLayout maps 0x100-0x103 to the v1 layout", () => {
  for (const v of [0x100, 0x101, 0x102, 0x103]) {
    assert.equal(fileTableLayout(v), "v1", `0x${v.toString(16)} is a v1 table`);
  }
});

test("fileTableLayout keeps v0x200 and the 0x300 forks apart", () => {
  assert.equal(fileTableLayout(0x200), "v200");
  // The custom forks differ from v0x200 only in the table gap and the entry
  // trailer, so they need their own answer rather than v200's.
  assert.equal(fileTableLayout(0x300), "v300");
});

test("fileTableLayout returns null for a version this reader does not know", () => {
  for (const v of [0, 0x99, 0x104, 0x201, 0x301, 0x400]) {
    assert.equal(fileTableLayout(v), null, `0x${v.toString(16)} is not supported`);
  }
});

// ---------------------------------------------------------------------------
// v0x200 / v0x300 file table, from a buffer.
//
// Split out of the fd reader so tools/multiserver can parse a table it read
// over the network — the same reason readGrfEntry was split into grfEntrySpan
// and decodeGrfEntry. These tests build the table rather than mocking a file,
// which is also what the remote caller hands it.
// ---------------------------------------------------------------------------

// One v2 entry: name, NUL, then the fixed trailer.
function v2Entry({ name, compSize, compSizeAligned, uncompSize, flags, offset, trailer = 17 }) {
  const nameBytes = Buffer.from(name, "latin1");
  const buf = Buffer.alloc(nameBytes.length + 1 + trailer);
  nameBytes.copy(buf, 0);
  buf.writeUInt32LE(compSize, nameBytes.length + 1);
  buf.writeUInt32LE(compSizeAligned, nameBytes.length + 5);
  buf.writeUInt32LE(uncompSize, nameBytes.length + 9);
  buf.writeUInt8(flags, nameBytes.length + 13);
  buf.writeUInt32LE(offset % 0x100000000, nameBytes.length + 14);
  if (trailer >= 21) buf.writeUInt32LE(Math.floor(offset / 0x100000000), nameBytes.length + 18);
  return buf;
}

// The table block as it sits in the archive: [u32 compressed][u32 raw][deflate].
function v2Table(entries) {
  const table = Buffer.concat(entries);
  const deflated = deflateSync(table);
  const head = Buffer.alloc(8);
  head.writeUInt32LE(deflated.length, 0);
  head.writeUInt32LE(table.length, 4);
  return Buffer.concat([head, deflated]);
}

test("parseFileTableV2 inflates the table and reads every entry", () => {
  const files = parseFileTableV2(
    v2Table([
      v2Entry({
        name: String.raw`data\sprite\one.spr`,
        compSize: 100,
        compSizeAligned: 104,
        uncompSize: 400,
        flags: 0x01,
        offset: 0x30,
      }),
      v2Entry({
        name: String.raw`data\sprite\two.act`,
        compSize: 7,
        compSizeAligned: 8,
        uncompSize: 9,
        flags: 0x01,
        offset: 0x1000,
      }),
    ]),
  );
  assert.equal(files.length, 2);
  assert.deepEqual(
    files.map((f) => [f.filename, f.compSize, f.compSizeAligned, f.uncompSize, f.flags, f.offset]),
    [
      [String.raw`data\sprite\one.spr`, 100, 104, 400, 0x01, 0x30],
      [String.raw`data\sprite\two.act`, 7, 8, 9, 0x01, 0x1000],
    ],
  );
});

test("parseFileTableV2 reads a v0x300 entry's 64-bit offset", () => {
  // Past 4 GB, which is where the recent patches in a merged client sit: with a
  // 17-byte trailer the high word is not read and the offset wraps.
  const offset = 0x1_0000_0030;
  const [f] = parseFileTableV2(
    v2Table([
      v2Entry({
        name: String.raw`data\big.gnd`,
        compSize: 1,
        compSizeAligned: 8,
        uncompSize: 2,
        flags: 0x80,
        offset,
        trailer: 21,
      }),
    ]),
    21,
  );
  assert.equal(f.offset, offset);
  assert.equal(f.flags, 0x80);
});

test("parseFileTableV2 decodes an EUC-KR entry name", () => {
  // "data\무.spr" — a Korean syllable in the middle of an archive path,
  // which is how every sprite path in a real client is spelled.
  const name = Buffer.from([0x64, 0x61, 0x74, 0x61, 0x5c, 0xb9, 0xab, 0x2e, 0x73, 0x70, 0x72]);
  const [f] = parseFileTableV2(
    v2Table([
      v2Entry({
        name: name.toString("latin1"),
        compSize: 1,
        compSizeAligned: 8,
        uncompSize: 2,
        flags: 0x01,
        offset: 0,
      }),
    ]),
  );
  assert.equal(f.filename, String.raw`data\무.spr`);
});

test("parseFileTableV2 ignores bytes past the compressed table", () => {
  // The remote reader asks for "everything from the table offset to the end of
  // the file", so the buffer it passes carries the 17-byte archive trailer too.
  const block = v2Table([
    v2Entry({
      name: String.raw`data\one.spr`,
      compSize: 1,
      compSizeAligned: 8,
      uncompSize: 2,
      flags: 0x01,
      offset: 0,
    }),
  ]);
  const files = parseFileTableV2(Buffer.concat([block, Buffer.alloc(17, 0xff)]));
  assert.equal(files.length, 1);
  assert.equal(files[0].filename, String.raw`data\one.spr`);
});

// ---------------------------------------------------------------------------
// decodeTableString — resource-name tables, which are never UTF-8.
// ---------------------------------------------------------------------------

test("decodeTableString reads an EUC-KR name whose bytes are valid UTF-8", () => {
  // AccNameTable view 14: "_캡" is 5F C4 B8, and C4 B8 is a legal UTF-8
  // sequence for U+0138, so decodeClientString's UTF-8-first ladder hands back
  // "_ĸ" — a name that matches no sprite in any client. Every one of the
  // seven official clients ships this row.
  const cap = Buffer.from([0x5f, 0xc4, 0xb8]).toString("latin1");
  assert.equal(decodeTableString(cap), "_캡");
  assert.equal(decodeClientString(cap), "_ĸ"); // the reason this function exists
});

test("decodeTableString reads a name outside Hangul", () => {
  // iRO's ItemDBNameTbl has "C_Ｇhostring_Tall_Hat" — a fullwidth G, EUC-KR
  // A3 C7, which reads as "£Ç" in CP1252. A display-name decoder asks
  // whether the Korean reading contains Hangul; a resource name reaches well
  // outside it, so the only question is whether the Latin reading is text.
  const bytes = Buffer.from([0x43, 0x5f, 0xa3, 0xc7, 0x68, 0x61, 0x74]).toString("latin1");
  assert.equal(decodeTableString(bytes), "C_Ｇhat");
});

test("decodeTableString keeps an ASCII name and a Korean one with an ASCII prefix", () => {
  assert.equal(decodeTableString("_c_chained_bear"), "_c_chained_bear");
  const korean = [0x5f, 0x43, 0xc0, 0xfc, 0xc5, 0xeb, 0xc0, 0xc7, 0xc8, 0xe6, 0xc0, 0xfb];
  assert.equal(decodeTableString(Buffer.from(korean).toString("latin1")), "_C전통의흑적");
});

test("decodeTableString still prefers plausible accented Latin over Hangul", () => {
  // The tie-break decodeClientCharset needs for the same reason: an uppercase
  // Portuguese pair is a valid Hangul double byte too.
  const bytes = Buffer.from("AÇÃO", "latin1").toString("latin1");
  assert.equal(decodeTableString(bytes), "AÇÃO");
});

test("parseFileTableV1 decrypts the name and un-offsets the three size fields", () => {
  const buf = v1Entry({
    cipher: V1_NAME_CIPHER,
    compSize: 1234,
    compSizeAligned: 1240,
    uncompSize: 4096,
    flags: 0x01,
    offset: 0x2a,
  });
  const [f] = parseFileTableV1(buf, 1);
  assert.equal(f.filename, V1_NAME_PLAIN);
  assert.equal(f.compSize, 1234);
  assert.equal(f.compSizeAligned, 1240);
  assert.equal(f.uncompSize, 4096);
  assert.equal(f.offset, 0x2a);
  assert.equal(f.flags, 0x03); // no header-only extension → ENC_MIXED
});

test("parseFileTableV1 stops at the entry count and reads them in order", () => {
  const one = v1Entry({
    cipher: V1_NAME_CIPHER,
    compSize: 1,
    compSizeAligned: 8,
    uncompSize: 2,
    flags: 0x01,
    offset: 10,
  });
  const two = v1Entry({
    cipher: V1_NAME_CIPHER,
    compSize: 3,
    compSizeAligned: 8,
    uncompSize: 4,
    flags: 0x01,
    offset: 20,
  });
  const buf = Buffer.concat([one, two]);
  assert.equal(parseFileTableV1(buf, 2).length, 2);
  assert.deepEqual(
    parseFileTableV1(buf, 2).map((f) => f.offset),
    [10, 20],
  );
  // A count lower than what the buffer holds must not over-read.
  assert.equal(parseFileTableV1(buf, 1).length, 1);
});

test("parseFileTableV1 stops cleanly on a truncated table", () => {
  const full = v1Entry({
    cipher: V1_NAME_CIPHER,
    compSize: 1,
    compSizeAligned: 8,
    uncompSize: 2,
    flags: 0x01,
    offset: 10,
  });
  // A patch that is cut short mid-entry should yield what parsed, not throw:
  // the extractor reports a partial archive far more usefully than a stack trace.
  for (const cut of [1, 4, 10, full.length - 1]) {
    assert.doesNotThrow(() => parseFileTableV1(full.subarray(0, cut), 1));
  }
  assert.equal(parseFileTableV1(full.subarray(0, full.length - 1), 1).length, 0);
});

test("parseFileTableV1 rejects an impossibly short entry length", () => {
  // len < 6 would make the name slice negative; the reader must stop, not wrap.
  const buf = Buffer.alloc(4 + 17);
  buf.writeUInt32LE(3, 0);
  assert.doesNotThrow(() => parseFileTableV1(buf, 1));
  assert.equal(parseFileTableV1(buf, 1).length, 0);
});

// ---------------------------------------------------------------------------
// openTree — a mirrored client directory standing in for an opened archive.
// ---------------------------------------------------------------------------

function tmpTree(files) {
  const root = mkdtempSync(join(tmpdir(), "ragassets-tree-"));
  for (const [rel, body] of Object.entries(files)) {
    const dest = join(root, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, body);
  }
  return root;
}

test("openTree lists files under GRF-style backslash names", () => {
  const root = tmpTree({
    "data/sprite/a.spr": "one",
    "data/texture/effect/b.bmp": "two",
  });
  try {
    const tree = openTree({ root });
    const names = tree.files.map((f) => f.filename).sort();
    assert.deepEqual(names, [
      String.raw`data\sprite\a.spr`,
      String.raw`data\texture\effect\b.bmp`,
    ]);
    // Every entry must carry the file bit: each mode filters on flags & 0x01,
    // and an entry without it is silently skipped.
    assert.ok(tree.files.every((f) => f.flags & 0x01));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("openTree reads an entry's bytes", () => {
  const root = tmpTree({ "data/sprite/a.spr": "hello" });
  try {
    const tree = openTree({ root });
    assert.equal(Buffer.from(tree.read(tree.files[0])).toString(), "hello");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("openTree names the path when a file is not hydrated", () => {
  // A partially hydrated mirror is an expected state for the update pipeline,
  // so the error has to say which path is missing rather than just failing.
  const root = tmpTree({ "data/sprite/a.spr": "x" });
  try {
    const tree = openTree({ root, index: ["data/sprite/a.spr", "data/sprite/missing.spr"] });
    assert.equal(tree.files.length, 2);
    assert.throws(
      () => tree.read(tree.files[1]),
      (err) => err.message.includes("not hydrated") && err.message.includes("missing.spr"),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("openTree's index exposes the real client list, not just what is on disk", () => {
  // The point of the index: modes enumerate and resolve against the whole
  // client even when only part of it has been fetched, so --icons and friends
  // make the same decisions the merged archive would.
  const root = tmpTree({ "data/a.txt": "x" });
  try {
    const tree = openTree({ root, index: ["data/a.txt", "data/b.txt", "data/c.txt"] });
    assert.deepEqual(
      tree.files.map((f) => f.filename),
      [String.raw`data\a.txt`, String.raw`data\b.txt`, String.raw`data\c.txt`],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("openTree walks nested directories and ignores empty ones", () => {
  const root = tmpTree({ "data/x/y/z/deep.txt": "d" });
  mkdirSync(join(root, "data/empty/dir"), { recursive: true });
  try {
    const tree = openTree({ root });
    assert.deepEqual(
      tree.files.map((f) => f.filename),
      [String.raw`data\x\y\z\deep.txt`],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("openTree close is a no-op and safe to call", () => {
  const root = tmpTree({ "data/a.txt": "x" });
  try {
    const tree = openTree({ root });
    assert.doesNotThrow(() => tree.close());
    assert.doesNotThrow(() => tree.close());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// .rgz — the loose-file half of a patch set (System/**, RagHash.dat, Ragexe).
//
// Built synthetically: the container is a plain record stream, so a real patch
// adds nothing a hand-built one does not cover, and this project ships no game
// data.
// ---------------------------------------------------------------------------

const RGZ_D = 0x64;
const RGZ_F = 0x66;
const RGZ_E = 0x65;

// nameLen counts the trailing NUL, which is what makes the off-by-one here easy
// to get wrong in both directions.
function rgzRecord(type, name, payload = null) {
  const nameBuf = Buffer.concat([Buffer.from(name, "latin1"), Buffer.from([0])]);
  const head = Buffer.from([type, nameBuf.length]);
  if (type !== RGZ_F) return Buffer.concat([head, nameBuf]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(payload.length, 0);
  return Buffer.concat([head, nameBuf, size, payload]);
}

function rgzStream(...records) {
  return gzipSync(Buffer.concat(records));
}

test("readRgz parses directory, file and end records", () => {
  const buf = rgzStream(
    rgzRecord(RGZ_D, String.raw`System`),
    rgzRecord(RGZ_F, String.raw`System\iteminfo_new.lub`, Buffer.from("ITEM")),
    rgzRecord(RGZ_F, "RagHash.dat", Buffer.from("HASH!")),
    rgzRecord(RGZ_E, "end"),
  );
  const parsed = readRgz(buf);
  assert.equal(parsed.truncated, false);
  assert.deepEqual(
    parsed.entries.map((e) => [e.type, e.name, e.size]),
    [
      ["dir", String.raw`System`, 0],
      ["file", String.raw`System\iteminfo_new.lub`, 4],
      ["file", "RagHash.dat", 5],
    ],
  );
  assert.equal(rgzData(parsed, parsed.entries[1]).toString(), "ITEM");
  assert.equal(rgzData(parsed, parsed.entries[2]).toString(), "HASH!");
});

test("rgzData returns nothing for a directory record", () => {
  const parsed = readRgz(rgzStream(rgzRecord(RGZ_D, "System"), rgzRecord(RGZ_E, "end")));
  assert.equal(rgzData(parsed, parsed.entries[0]).length, 0);
});

test("readRgz stops at the end sentinel and ignores what follows", () => {
  // Real patches pad after the sentinel; anything past it is not a record.
  const buf = rgzStream(
    rgzRecord(RGZ_F, "a.txt", Buffer.from("A")),
    rgzRecord(RGZ_E, "end"),
    Buffer.from([0xff, 0xff, 0xff, 0xff]),
  );
  const parsed = readRgz(buf);
  assert.equal(parsed.entries.length, 1);
  assert.equal(parsed.entries[0].name, "a.txt");
});

test("readRgz decodes EUC-KR names the same way the GRF reader does", () => {
  // Korean asset directories appear EUC-KR encoded in both containers, and a
  // path has to come out identical whichever one delivered it.
  const euckr = Buffer.from([0xb8, 0xd3, 0xb8, 0xae, 0xc5, 0xeb]); // 머리통
  // String.fromCharCode(92) rather than an escape: a raw template literal cannot
  // end in a backslash, and a cooked one hides the character under test.
  const sep = String.fromCharCode(92);
  const name = Buffer.concat([Buffer.from("data" + sep, "latin1"), euckr]);
  const nameBuf = Buffer.concat([name, Buffer.from([0])]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(1, 0);
  const rec = Buffer.concat([
    Buffer.from([RGZ_F, nameBuf.length]),
    nameBuf,
    size,
    Buffer.from([7]),
  ]);
  const parsed = readRgz(gzipSync(Buffer.concat([rec, rgzRecord(RGZ_E, "end")])));
  assert.equal(parsed.entries[0].name, String.raw`data\머리통`);
});

test("readRgz reports a truncated stream instead of throwing", () => {
  // A partially downloaded patch is worth reporting precisely — the pipeline
  // retries it — so this must not look like a corrupt archive.
  // The file record is 20 bytes (type, nameLen, "a.txt\0", u32 size, 8 payload).
  // Every cut below lands inside it — after the type, mid-name, before the size
  // field, and mid-payload — so each exercises a different guard.
  const full = rgzRecord(RGZ_F, "a.txt", Buffer.from("ABCDEFGH"));
  assert.equal(full.length, 20, "record layout changed; revisit the cuts below");
  for (const cut of [1, 2, 5, 10, 15]) {
    const parsed = readRgz(gzipSync(full.subarray(0, cut)));
    assert.equal(parsed.truncated, true, `cut at ${cut} should report truncated`);
  }
});

test("readRgz does not call a complete stream truncated", () => {
  // The counterpart to the cuts above: a stream whose last record is whole is
  // fine even if the end sentinel is clipped, so `truncated` stays a signal
  // about lost data rather than firing on every well-formed patch.
  const whole = Buffer.concat([
    rgzRecord(RGZ_F, "a.txt", Buffer.from("ABCDEFGH")),
    rgzRecord(RGZ_E, "end"),
  ]);
  assert.equal(readRgz(gzipSync(whole)).truncated, false);
  assert.equal(readRgz(gzipSync(whole.subarray(0, whole.length - 4))).truncated, false);
});

test("readRgz keeps a truncated file's entry so the caller sees what was cut", () => {
  const full = Buffer.concat([rgzRecord(RGZ_F, "a.txt", Buffer.from("ABCDEFGH"))]);
  const parsed = readRgz(gzipSync(full.subarray(0, full.length - 4)));
  assert.equal(parsed.truncated, true);
  assert.equal(parsed.entries.length, 1);
  assert.equal(parsed.entries[0].name, "a.txt");
  assert.equal(parsed.entries[0].size, 8); // declared size, not what survived
});

test("readRgz throws on an unknown record type", () => {
  // Anything other than d/f/e means the stream is not what we think it is;
  // guessing past it would silently produce wrong files.
  const buf = gzipSync(Buffer.concat([Buffer.from([0x7a, 2]), Buffer.from("x\0")]));
  assert.throws(() => readRgz(buf), /unknown record type 0x7a/);
});

// ---------------------------------------------------------------------------
// Robe pruning: the decision, separated from the pruning.
//
// Gravity builds each robe folder by copying the adventurer's backpack folder,
// replaces the per-job .act files and the folder-root .spr, and leaves the
// per-job .spr files behind as the backpack's. A leftover is identified by
// CONTENT — a sprite content shared by ten or more distinct folders cannot be
// any one garment's artwork — never by position, because plenty of folders ship
// genuine per-job image banks that must survive.
//
// These build the tree that bug produces, so the rule is tested against the
// shape it exists for rather than against a fixture.
// ---------------------------------------------------------------------------

const ROBE = "로브"; // 로브
const MALE = "남"; // 남

function robeTree({ folders, backpackIn, rootSpriteIn = [] }) {
  const root = mkdtempSync(join(tmpdir(), "ragassets-robe-"));
  const backpack = Buffer.from("BACKPACK-CONTENT");
  for (const folder of folders) {
    const gdir = join(root, "data", "sprite", ROBE, folder, MALE);
    mkdirSync(gdir, { recursive: true });
    // Every folder gets one genuine per-job sprite, unique to it.
    writeFileSync(join(gdir, "swordman.spr"), Buffer.from(`REAL-${folder}`));
    if (backpackIn.includes(folder)) {
      writeFileSync(join(gdir, "priest.spr"), backpack);
    }
    if (rootSpriteIn.includes(folder)) {
      writeFileSync(join(root, "data", "sprite", ROBE, folder, `${folder}.spr`), Buffer.from("ROOT"));
    }
  }
  return root;
}

test("robePrunePlan removes content shared by >= 10 folders and keeps the rest", () => {
  const folders = Array.from({ length: 12 }, (_, i) => `g${String(i + 1).padStart(2, "0")}`);
  const backpackIn = folders.slice(0, 11); // 11 folders share it — over the threshold
  const root = robeTree({ folders, backpackIn, rootSpriteIn: folders });
  try {
    const plan = robePrunePlan(buildRobeIndex(root));
    assert.equal(plan.leftoverHashes, 1);
    assert.equal(plan.remove.length, 11);
    // Only the shared content goes; every folder's genuine sprite survives.
    assert.ok(plan.remove.every((p) => p.endsWith("priest.spr")), plan.remove.join());
    assert.equal(plan.folders.length, 11);
    assert.ok(plan.folders.every((f) => f.survivors === 1));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("robePrunePlan leaves a content shared by too few folders alone", () => {
  // The guard that matters in the other direction: several garments genuinely
  // ship the same per-job bank, and removing those would delete real artwork.
  const folders = Array.from({ length: 12 }, (_, i) => `g${String(i + 1).padStart(2, "0")}`);
  const root = robeTree({ folders, backpackIn: folders.slice(0, 9), rootSpriteIn: folders });
  try {
    const plan = robePrunePlan(buildRobeIndex(root));
    assert.equal(plan.leftoverHashes, 0);
    assert.deepEqual(plan.remove, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("robePrunePlan reports folders left with no artwork at all", () => {
  // A folder whose only sprite was a leftover, and which ships no root sprite,
  // has no artwork anywhere in the client — its costume is a .str world effect.
  // Surfacing that is how c_snow_powder was found.
  const folders = Array.from({ length: 11 }, (_, i) => `g${String(i + 1).padStart(2, "0")}`);
  const root = mkdtempSync(join(tmpdir(), "ragassets-robe-"));
  try {
    const backpack = Buffer.from("BACKPACK-CONTENT");
    for (const folder of folders) {
      const gdir = join(root, "data", "sprite", ROBE, folder, MALE);
      mkdirSync(gdir, { recursive: true });
      writeFileSync(join(gdir, "priest.spr"), backpack); // its ONLY sprite
    }
    // Give one folder a root sprite: it still has artwork, so it is not emptied.
    writeFileSync(join(root, "data", "sprite", ROBE, folders[0], `${folders[0]}.spr`), Buffer.from("ROOT"));

    const plan = robePrunePlan(buildRobeIndex(root));
    assert.equal(plan.remove.length, 11);
    assert.equal(plan.emptied.length, 10);
    assert.ok(!plan.emptied.includes(folders[0]));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("robePrunePlan paths are forward-slashed and relative to the resources root", () => {
  // They double as object keys for the pipeline's delete list, so the form is
  // part of the contract rather than incidental.
  const folders = Array.from({ length: 11 }, (_, i) => `g${String(i + 1).padStart(2, "0")}`);
  const root = robeTree({ folders, backpackIn: folders, rootSpriteIn: folders });
  try {
    for (const p of robePrunePlan(buildRobeIndex(root)).remove) {
      assert.ok(!p.includes("\\"), `path should be forward-slashed: ${p}`);
      assert.ok(p.startsWith(`data/sprite/${ROBE}/`), `path should be root-relative: ${p}`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// The same mistake with a rarer donor: Gravity built c_pitaya_r_bag by copying
// c_pitaya_g_bag's folder, so the red basket's per-job slots hold the green one.
function writeSpr(root, rel, content) {
  const p = join(root, "data", "sprite", ROBE, ...rel.split("/"));
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, Buffer.from(content));
}

test("robePrunePlan removes a garment's copy of another garment's artwork", () => {
  const root = mkdtempSync(join(tmpdir(), "ragassets-robe-"));
  try {
    // green: root art GREEN, per-job bank of GREEN plus a body variant GREEN-ALT.
    writeSpr(root, "green/green.spr", "GREEN");
    writeSpr(root, `green/${MALE}/swordman.spr`, "GREEN");
    writeSpr(root, `green/${MALE}/priest.spr`, "GREEN-ALT");
    // red: its own root art RED, but copied from green — only the new body is red.
    writeSpr(root, "red/red.spr", "RED");
    writeSpr(root, `red/${MALE}/swordman.spr`, "GREEN");
    writeSpr(root, `red/${MALE}/priest.spr`, "GREEN-ALT");
    writeSpr(root, `red/${MALE}/druid.spr`, "RED");

    const plan = robePrunePlan(buildRobeIndex(root));
    assert.deepEqual(plan.remove.sort(), [
      `data/sprite/${ROBE}/red/${MALE}/priest.spr`,
      `data/sprite/${ROBE}/red/${MALE}/swordman.spr`,
    ]);
    assert.deepEqual(plan.folders, [{ folder: "red", removed: 2, survivors: 1, copiedFrom: ["green"] }]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("robePrunePlan never treats folders sharing one root artwork as copies", () => {
  // Two garments with the same root .spr are the same artwork, and a folder with
  // no root .spr has nothing to fall back to — neither may lose a sprite.
  const root = mkdtempSync(join(tmpdir(), "ragassets-robe-"));
  try {
    writeSpr(root, "a/a.spr", "SAME");
    writeSpr(root, `a/${MALE}/swordman.spr`, "SAME");
    writeSpr(root, "b/b.spr", "SAME");
    writeSpr(root, `b/${MALE}/swordman.spr`, "SAME");
    writeSpr(root, `rootless/${MALE}/swordman.spr`, "SAME");
    assert.deepEqual(robePrunePlan(buildRobeIndex(root)).remove, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("robePrunePlan refuses an index of an unknown version", () => {
  // A stale index must fail loudly: a wrong prune list deletes real artwork.
  assert.throws(() => robePrunePlan({ version: 99, folders: {} }), /rebuild it/);
  assert.throws(() => robePrunePlan({ folders: {} }), /rebuild it/);
});

test("buildRobeIndex records the root sprite and every per-job hash", () => {
  const root = robeTree({ folders: ["a", "b"], backpackIn: ["a"], rootSpriteIn: ["b"] });
  try {
    const index = buildRobeIndex(root);
    assert.equal(index.version, 2);
    assert.equal(index.folders.a.root, false);
    assert.equal(index.folders.a.rootHash, null);
    assert.equal(index.folders.b.root, true);
    assert.match(index.folders.b.rootHash, /^[0-9a-f]{32}$/);
    assert.equal(index.folders.a.sprites.length, 2); // genuine + backpack
    assert.equal(index.folders.b.sprites.length, 1);
    assert.ok(index.folders.a.sprites.every((s) => /^[0-9a-f]{32}$/.test(s.hash)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


// ---------------------------------------------------------------------------
// Graphic stones (--effects → stones.json)
// ---------------------------------------------------------------------------

// A HatEFID name reaches one of three fates, and the stones pass branches on
// exactly this: a .str to extract, an executable-compiled id with no asset, or
// a footprint (a per-step decal built from four .str, not one looping effect).
// A name declared and then never given a row is a fourth — the client draws
// nothing for it either, so it must not look like a built-in.
test("hatEffectIndex separates .str effects, built-ins, footprints and dead names", () => {
  const tbl = (obj) => {
    const t = new LuaTable();
    for (const [k, v] of Object.entries(obj)) t.set(Number.isNaN(Number(k)) ? k : Number(k), v);
    return t;
  };
  const ids = tbl({
    HAT_EF_LJOSALFAR: 4,
    HAT_EF_Shrink: 17,
    FOOTPRINT_EF_phoenix: 287,
    HAT_EF_Golden_Aura_TW: 278,
  });
  const table = tbl({
    // the client writes Windows separators and mixed case; both are normalized
    4: tbl({ resourceFileName: "efst_Ljosalfar\\ljosalfar.str" }),
    17: tbl({ hatEffectID: 421 }),
  });
  const foot = tbl({ 287: tbl({ Type: 4, StrFile_Bottom_Left: "footprint_phoenix\\a.str" }) });
  const idx = hatEffectIndex(ids, table, foot);

  assert.deepEqual(idx.get("hat_ef_ljosalfar"), {
    id: 4,
    str: "data/texture/effect/efst_ljosalfar/ljosalfar.str",
    builtin: null,
    footprint: null,
  });
  assert.deepEqual(idx.get("hat_ef_shrink"), { id: 17, str: null, builtin: 421, footprint: null });
  const phoenix = idx.get("footprint_ef_phoenix");
  assert.equal(phoenix.str, null);
  assert.equal(phoenix.builtin, null);
  assert.equal(phoenix.footprint.bottomLeft, "data/texture/effect/footprint_phoenix/a.str");
  // declared, never given a row: nothing to draw, and not a built-in either
  assert.deepEqual(idx.get("hat_ef_golden_aura_tw"), { id: 278, str: null, builtin: null, footprint: null });

  // Lookup is by lowercased name because rAthena's script constants and the
  // client's own HatEFID casing disagree (HAT_EF_VALHALLA_IDOL vs _Valhalla_Idol).
  assert.equal(idx.get("HAT_EF_LJOSALFAR"), undefined);

  assert.equal(hatEffectIndex(null, table, foot), null);
  assert.equal(hatEffectIndex(ids, undefined, foot), null);
});

// A footprint row is read for two things at once: the four .str it stamps, and
// the numbers that place them. Both have traps. An absent field is NOT zero —
// the client's accessors substitute their own literals, and a row that leaves
// out Stride walks 50 apart rather than stamping every print on one spot — and
// an empty-string file is a deliberate "this footprint has no such half"
// (several are a puff with no ground mark) rather than a missing asset.
test("footprintRow normalizes the four .str and fills the client's own defaults", () => {
  const tbl = (obj) => {
    const t = new LuaTable();
    for (const [k, v] of Object.entries(obj)) t.set(k, v);
    return t;
  };

  // A fully-specified row: every path normalized, every number passed through.
  const full = footprintRow(
    tbl({
      Type: 4,
      StrFile_Bottom_Left: "footprint_DogFoot\\bottom_L.str",
      StrFile_Bottom_Right: "footprint_DogFoot\\bottom_R.str",
      StrFile_Top_Left: "footprint\\top_fire.str",
      StrFile_Top_Right: "footprint\\top_fire.str",
      Scale_Bottom: 0.1,
      Scale_Top: 0,
      Height_Top: 9,
      Stride: 35,
      Gap: 2,
      IsAdjustAngle: true,
    }),
  );
  assert.deepEqual(full, {
    type: 4,
    bottomLeft: "data/texture/effect/footprint_dogfoot/bottom_l.str",
    bottomRight: "data/texture/effect/footprint_dogfoot/bottom_r.str",
    topLeft: "data/texture/effect/footprint/top_fire.str",
    topRight: "data/texture/effect/footprint/top_fire.str",
    scaleBottom: 0.1,
    scaleTop: 0,
    heightTop: 9,
    stride: 35,
    gap: 2,
    adjustAngle: true,
  });
  // Scale_Top: 0 is the row's own number, not a hole to fill with the default.
  assert.equal(full.scaleTop, 0);

  // A bare row: the ground mark is genuinely absent (empty string), the right
  // foot reuses the left, and every number comes from the client's accessors.
  const bare = footprintRow(
    tbl({ Type: 4, StrFile_Bottom_Left: "", StrFile_Top_Left: "footprint_bud\\bud.str" }),
  );
  assert.equal(bare.bottomLeft, null);
  assert.equal(bare.bottomRight, null);
  assert.equal(bare.topRight, "data/texture/effect/footprint_bud/bud.str");
  assert.deepEqual(
    { s: bare.scaleBottom, h: bare.heightTop, st: bare.stride, g: bare.gap, a: bare.adjustAngle },
    { s: 0.05, h: 0, st: 50, g: 2, a: false },
  );
  assert.equal(bare.stride, FOOTPRINT_DEFAULTS.stride);

  assert.equal(footprintRow(undefined), null);
  assert.equal(footprintRow({ Stride: 1 }), null);
});

// The stone → HAT_EF_* link is the one part of the chain the client does not
// own (the server runs the enchant's hateffect script), so it is transcribed by
// hand and nothing downstream can catch a typo. Pin its shape: the 29 stones
// the Loja Fashion sells, every value a constant name the client could declare,
// and the six garment stones the footprint ones.
test("STONE_HAT_EFFECT covers the 29 graphic stones with well-formed effect names", () => {
  const ids = Object.keys(STONE_HAT_EFFECT).map(Number);
  assert.equal(ids.length, 29);
  assert.ok(ids.every((id) => Number.isInteger(id) && id > 0));
  for (const [id, name] of Object.entries(STONE_HAT_EFFECT)) {
    assert.match(name, /^(HAT_EF|FOOTPRINT_EF)_[A-Za-z0-9_]+$/, `stone ${id}`);
  }
  // The garment stones are the footprints — the client only draws them while
  // the character walks, and they are the ones stones.json deliberately omits.
  const footprints = ids.filter((id) => STONE_HAT_EFFECT[id].startsWith("FOOTPRINT_EF_"));
  assert.deepEqual(footprints.sort((a, b) => a - b), [1001907, 1001908, 1001909, 1002239, 1002240, 1002642]);
});

// A stone has no resource name to key on, so its bundle key comes from the .str
// folder alone — the same fallback effectKey already takes for the Korean-named
// costumes. That is what makes a stone reuse a costume's bundle when both play
// the same .str, instead of writing a second copy under a second key.
test("effectKey falls back to the .str folder when there is no resource name", () => {
  assert.equal(effectKey("", "data/texture/effect/efst_ljosalfar/ljosalfar.str"), "ljosalfar");
  assert.equal(effectKey("", "data/texture/effect/efst_c_ghost_effect/c_ghost_effect.str"), "c_ghost_effect");
  // an unprefixed folder is kept as-is
  assert.equal(effectKey("", "data/texture/effect/c_swirling_flame/vortexf2.str"), "c_swirling_flame");
  // a resource name still wins when it is servable
  assert.equal(effectKey("C_Popping_Poring_Aura", "data/texture/effect/efst_x/y.str"), "c_popping_poring_aura");
});

// ---------------------------------------------------------------------------
// Hat-effect costumes
// ---------------------------------------------------------------------------

const luaTbl = (obj) => {
  const t = new LuaTable();
  for (const [k, v] of Object.entries(obj)) t.set(Number.isNaN(Number(k)) ? k : Number(k), v);
  return t;
};

// hatEffectIndex collapses the table onto one row per lowercased name, which is
// right for a stone (it names one exact constant) but loses one of a pair for a
// costume: this client declares both HAT_EF_BLACK_THUNDER and
// HAT_EF_black_thunder, two different effects whose names differ only in case.
// The by-resource projection has to keep both, or the costume side can only ever
// see whichever the table happens to list last.
test("hatEffectsByResource keeps every row a resource name can reach", () => {
  const ids = luaTbl({
    HAT_EF_BLACK_THUNDER: 159,
    HAT_EF_black_thunder: 219,
    HAT_EF_Atque_Poenitentia: 247,
    HAT_EF_Atque_Poenitentia2: 249,
    HAT_EF_c_sakura_fubuki: 90,
  });
  const table = luaTbl({
    159: luaTbl({ hatEffectID: 2346 }),
    219: luaTbl({ resourceFileName: "efst_black_thunder\\ros2023_f.str" }),
    247: luaTbl({ hatEffectID: 2428 }),
    249: luaTbl({ resourceFileName: "efst_Atque_Poenitentia2\\caeffect.str" }),
    90: luaTbl({ resourceFileName: "efst_c_sakura_fubuki\\sakura_fubuki.str" }),
  });
  const byRes = hatEffectsByResource(ids, table);

  assert.deepEqual(byRes.get("black_thunder"), [
    { name: "HAT_EF_BLACK_THUNDER", id: 159, str: null, builtin: 2346 },
    { name: "HAT_EF_black_thunder", id: 219, str: "data/texture/effect/efst_black_thunder/ros2023_f.str", builtin: null },
  ]);
  // The costume prefix is dropped on both sides, so "C_Sakura_Fubuki" and
  // "HAT_EF_c_sakura_fubuki" meet on the same key.
  assert.equal(byRes.get("sakura_fubuki").length, 1);

  // The revision the client writes as a trailing digit is reachable from the
  // bare resource name, and the bare match is offered first.
  const cands = hatEffectCandidates(byRes, "Atque_Poenitentia");
  assert.deepEqual(cands.map((c) => c.name), ["HAT_EF_Atque_Poenitentia", "HAT_EF_Atque_Poenitentia2"]);
  assert.deepEqual(hatEffectCandidates(byRes, "C_Black_Thunder").map((c) => c.id), [159, 219]);
  assert.deepEqual(hatEffectCandidates(byRes, "Nothing_Like_This"), []);
  assert.deepEqual(hatEffectCandidates(null, "Atque_Poenitentia"), []);

  assert.equal(hatEffectsByResource(null, table), null);
  assert.equal(hatEffectsByResource(ids, undefined), null);
});

// What a costume's hat effect plays is decided by what this client ships, not by
// which constant looks newer — the two real cases pull in opposite directions.
// 420382 [Visual] Escudo Poenitentia has both a built-in row and a .str row, and
// the .str is here, so the .str wins. 400149 [Visual] Aura de Betelgeuse has the
// same shape, but its .str (a kRO 2023 file) was never shipped to LATAM, so what
// is left is the played sprite the built-in row draws.
test("pickHatEffectAsset prefers a shipped .str, then the played sprite", () => {
  const poen = [
    { name: "HAT_EF_Atque_Poenitentia", id: 247, str: null, builtin: 2428 },
    { name: "HAT_EF_Atque_Poenitentia2", id: 249, str: "data/texture/effect/efst_atque_poenitentia2/caeffect.str", builtin: null },
  ];
  const thunder = [
    { name: "HAT_EF_BLACK_THUNDER", id: 159, str: null, builtin: 2346 },
    { name: "HAT_EF_black_thunder", id: 219, str: "data/texture/effect/efst_black_thunder/ros2023_f.str", builtin: null },
  ];
  // This client: Poenitentia's .str and its effect sprite both ship; black
  // thunder's .str does not, but its effect sprite does.
  const shipped = new Set([
    "data/texture/effect/efst_atque_poenitentia2/caeffect.str",
    effectSpriteBase("Atque_Poenitentia") + ".spr",
    effectSpriteBase("Atque_Poenitentia") + ".act",
    effectSpriteBase("C_Black_Thunder") + ".spr",
    effectSpriteBase("C_Black_Thunder") + ".act",
  ]);
  const has = (p) => shipped.has(p);

  assert.deepEqual(pickHatEffectAsset("Atque_Poenitentia", poen, has), {
    str: "data/texture/effect/efst_atque_poenitentia2/caeffect.str",
    hatEf: "HAT_EF_Atque_Poenitentia2",
  });
  // The bundle key comes back with the path rather than being sliced off it
  // again: it is the folder the client keeps the sprite in.
  assert.deepEqual(pickHatEffectAsset("C_Black_Thunder", thunder, has), {
    sprite: effectSpriteBase("C_Black_Thunder"),
    key: "black_thunder",
    hatEf: "HAT_EF_BLACK_THUNDER",
    builtin: 2346,
  });

  // Nothing shipped: a built-in row is the client drawing it from code (there is
  // no asset to publish and never will be), which is a different answer from a
  // name that resolves to no row at all.
  assert.deepEqual(pickHatEffectAsset("C_Black_Thunder", thunder, () => false), {
    builtin: 2346,
    hatEf: "HAT_EF_BLACK_THUNDER",
  });
  assert.equal(pickHatEffectAsset("X", [{ name: "HAT_EF_X", id: 1, str: null, builtin: null }], () => false), null);
  assert.equal(pickHatEffectAsset("X", [], () => true), null);

  // Two shipped .str for one costume is reported, not guessed at. No client has
  // shipped that yet; one that does needs a human to pick.
  const both = pickHatEffectAsset("X", [
    { name: "HAT_EF_X", id: 1, str: "a.str", builtin: null },
    { name: "HAT_EF_X2", id: 2, str: "b.str", builtin: null },
  ], () => true);
  assert.deepEqual(both, { ambiguous: ["a.str", "b.str"] });
});

// The sprite path is the one link the client leaves for an effect it compiles
// into its executable: a folder of the resource's own name, holding a .spr/.act
// of that name again. The costume prefix is dropped, the same way the HatEFID
// constants drop it.
test("effectSpriteBase names the played sprite from the resource name", () => {
  assert.equal(effectSpriteBase("C_Black_Thunder"), "data/sprite/이팩트/black_thunder/black_thunder");
  assert.equal(effectSpriteBase("Atque_Poenitentia"), "data/sprite/이팩트/atque_poenitentia/atque_poenitentia");
  assert.equal(effectSpriteBase(""), "");
  assert.equal(effectSpriteBase(undefined), "");
});

// effectHatItemTable is the client's own answer to "does this item have an
// effect" (IsEffectHatItem reads it, and it is what /effect hides). It carries
// no asset, so it corroborates the resource-name join rather than driving it.
test("effectHatItemSet reads the client's effect-hat item list as a set", () => {
  const set = effectHatItemSet(luaTbl({ 1: 20522, 2: 400149, 3: 0, 4: "nope" }));
  assert.deepEqual([...set].sort((a, b) => a - b), [20522, 400149]);
  assert.equal(effectHatItemSet(undefined), null);
});

// grfEntrySpan / decodeGrfEntry — the split that lets a caller read one entry's
// bytes over the network (a range request) instead of downloading the archive.
test("grfEntrySpan places an entry past the 0x2e header", () => {
  assert.deepEqual(grfEntrySpan({ offset: 0, compSizeAligned: 16 }), { start: 0x2e, length: 16 });
  assert.deepEqual(grfEntrySpan({ offset: 1000, compSizeAligned: 256 }), {
    start: 1046,
    length: 256,
  });
});

test("decodeGrfEntry inflates a deflated entry", () => {
  const real = Buffer.from("spr bytes".repeat(40));
  const comp = deflateSync(real);
  const got = decodeGrfEntry(Buffer.from(comp), {
    flags: 0x01,
    compSize: comp.length,
    compSizeAligned: comp.length,
    uncompSize: real.length,
  });
  assert.deepEqual(Buffer.from(got), real);
});

test("decodeGrfEntry returns a stored entry untouched", () => {
  // Stored when the compressed size equals the real size; inflating would throw.
  const real = Buffer.from([1, 2, 3, 4]);
  const got = decodeGrfEntry(Buffer.from(real), {
    flags: 0x01,
    compSize: 4,
    compSizeAligned: 4,
    uncompSize: 4,
  });
  assert.deepEqual(Buffer.from(got), real);
});

test("decodeGrfEntry gives a directory entry no bytes", () => {
  // flags without the file bit is a directory record, not a zero-length file.
  assert.equal(decodeGrfEntry(Buffer.alloc(8), { flags: 0x02, compSizeAligned: 8 }).length, 0);
});

test("decodeGrfEntry round-trips through the header-encrypted path", () => {
  // flags 0x04 scrambles only the leading blocks, so the decode must undo it
  // before inflating. Build the ciphertext by running the same pass over the
  // plaintext: desDecodeHeader is its own inverse on the bytes it touches.
  const real = Buffer.from("x".repeat(600));
  const comp = deflateSync(real);
  const aligned = Buffer.alloc(Math.ceil(comp.length / 8) * 8);
  comp.copy(aligned);
  const entry = {
    flags: 0x04,
    compSize: comp.length,
    compSizeAligned: aligned.length,
    uncompSize: real.length,
  };
  // Encrypt: feeding the plaintext through the decoder yields the ciphertext,
  // and feeding that back yields the plaintext again.
  const scrambled = Buffer.from(aligned);
  decodeGrfEntry(scrambled, { ...entry, uncompSize: aligned.length, compSize: aligned.length });
  const back = Buffer.from(scrambled);
  decodeGrfEntry(back, { ...entry, uncompSize: aligned.length, compSize: aligned.length });
  assert.deepEqual(back, aligned, "the header pass must be its own inverse");
});

// --min-folders: the threshold is absolute, so a partial robe tree shares the
// same template across proportionally fewer folders and the default of 10 finds
// nothing there. Measured on a 59-folder subset assembled from selected
// patches: 8 contents in 8 folders each, and all 8 absent from a pruned full
// tree, which is what proves they were leftovers.
test("robeTemplateHashes finds a subset's template once the threshold suits the tree", () => {
  const spread = (n, hash) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`c_g${i}`, ["own" + i, hash]]));
  const idx = robeIndex(spread(8, "bag"));
  assert.deepEqual([...robeTemplateHashes(idx, 10)], [], "the default misses it on a subset");
  assert.deepEqual([...robeTemplateHashes(idx, 5)], ["bag"], "a measured threshold finds it");
});

test("robePrunePlan honours the threshold the index was built with", () => {
  const folders = {};
  for (let i = 0; i < 8; i++) {
    folders[`c_g${i}`] = {
      root: true,
      rootHash: `root${i}`,
      sprites: [
        { path: `data/sprite/robe/c_g${i}/m/own.spr`, hash: `own${i}` },
        { path: `data/sprite/robe/c_g${i}/m/bag.spr`, hash: "bag" },
      ],
    };
  }
  const at10 = robePrunePlan({ version: ROBE_INDEX_VERSION, minFolders: 10, folders });
  assert.equal(at10.remove.length, 0);
  const at5 = robePrunePlan({ version: ROBE_INDEX_VERSION, minFolders: 5, folders });
  assert.equal(at5.remove.length, 8, "one leftover per folder");
  assert.ok(
    at5.remove.every((p) => p.endsWith("bag.spr")),
    "only the shared content goes",
  );
});
