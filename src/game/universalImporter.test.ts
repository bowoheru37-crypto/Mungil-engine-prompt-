import assert from 'node:assert/strict';
import test from 'node:test';

import { crc32Bytes } from '../engine/binaryFoundation.ts';
import {
  analyzeBatScriptStatic,
  parseGlbBinary,
  parsePngHeader,
  parseRetroRomOrIso,
  parseUniversalAssetBytes,
  sanitizeSvgMarkup,
} from '../engine/universalAssetImporter.ts';

function buildSyntheticGlb(): Uint8Array {
  // One triangle in normalized space
  const positions = new Float32Array([
    0, 0, 0,
    1, 0, 0,
    0, 2, 0,
  ]);
  const indices = new Uint16Array([0, 1, 2]);
  // Pad BIN chunk to 4-byte boundary: 36 bytes positions + 6 bytes indices + 2 pad = 44 bytes
  const binChunk = new Uint8Array(44);
  binChunk.set(new Uint8Array(positions.buffer), 0);
  binChunk.set(new Uint8Array(indices.buffer), 36);

  const gltfJson = JSON.stringify({
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'TestNode' }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.2, 0.8, 0.5, 1.0] } }],
    meshes: [
      {
        name: 'CrystalPrism',
        primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }],
      },
    ],
    buffers: [{ byteLength: binChunk.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 6 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 2, 0] },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
  });

  const enc = new TextEncoder();
  const jsonRaw = enc.encode(gltfJson);
  const jsonPadLen = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = new Uint8Array(jsonRaw.length + jsonPadLen);
  jsonChunk.set(jsonRaw, 0);
  for (let i = jsonRaw.length; i < jsonChunk.length; i++) jsonChunk[i] = 0x20; // space pad

  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);

  let off = 12;
  view.setUint32(off, jsonChunk.length, true);
  view.setUint32(off + 4, 0x4e4f534a, true); // 'JSON'
  out.set(jsonChunk, off + 8);
  off += 8 + jsonChunk.length;

  view.setUint32(off, binChunk.length, true);
  view.setUint32(off + 4, 0x004e4942, true); // 'BIN\0'
  out.set(binChunk, off + 8);

  return out;
}

function buildMinimalZip(entries: Array<{ name: string; content: Uint8Array }>): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const lfh = new Uint8Array(30 + nameBytes.length + e.content.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // stored (method 0)
    lv.setUint32(14, crc32Bytes(e.content), true);
    lv.setUint32(18, e.content.length, true);
    lv.setUint32(22, e.content.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);
    lfh.set(e.content, 30 + nameBytes.length);
    parts.push(lfh);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc32Bytes(e.content), true);
    cv.setUint32(20, e.content.length, true);
    cv.setUint32(24, e.content.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    centralParts.push(cd);

    offset += lfh.length;
  }

  const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const all = [...parts, ...centralParts, eocd];
  const total = all.reduce((s, p) => s + p.length, 0);
  const res = new Uint8Array(total);
  let pos = 0;
  for (const p of all) {
    res.set(p, pos);
    pos += p.length;
  }
  return res;
}

test('sanitizeSvgMarkup strips script, foreignObject, inline event handlers, and javascript URIs', () => {
  const dirty = `<svg viewBox="0 0 64 64"><script>alert(1)</script><foreignObject><div>x</div></foreignObject><a href="javascript:evil()"><circle onclick="hack()" cx="32" cy="32" r="20"/></a></svg>`;
  const res = sanitizeSvgMarkup(dirty);
  assert.ok(res.strippedCount >= 4);
  assert.equal(res.width, 64);
  assert.equal(res.height, 64);
  assert.ok(!/<script/i.test(res.sanitized));
  assert.ok(!/<foreignObject/i.test(res.sanitized));
  assert.ok(!/onclick=/i.test(res.sanitized));
  assert.ok(!/javascript:/i.test(res.sanitized));
});

test('parsePngHeader & parseGlbBinary decode binary headers & normalized triangle geometry', () => {
  const pngHeader = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x01, 0x00, // width 256
    0x00, 0x00, 0x00, 0x80, // height 128
    8, 6, 0, 0, 0, // 8-bit RGBA
  ]);
  const pngInfo = parsePngHeader(pngHeader);
  assert.ok(pngInfo);
  assert.equal(pngInfo.width, 256);
  assert.equal(pngInfo.height, 128);
  assert.equal(pngInfo.colorType, 'RGBA');

  const glbBytes = buildSyntheticGlb();
  const { info: glbInfo } = parseGlbBinary(glbBytes);
  assert.ok(glbInfo);
  assert.equal(glbInfo.version, 2);
  assert.equal(glbInfo.totalVertices, 3);
  assert.equal(glbInfo.totalTriangles, 1);
  assert.ok(glbInfo.primaryMesh, 'Primary GLB mesh should extract vertex positions & indices');
  assert.equal(glbInfo.primaryMesh.name, 'CrystalPrism');
  assert.ok(glbInfo.primaryMesh.positions.length === 9);
  assert.ok(glbInfo.primaryMesh.positions[1] >= 0, 'Normalized GLB Y should stay grounded >= 0');
});

test('parseUniversalAssetBytes inspects ZIP/APK containers, blocks path traversal, and audits BAT scripts statically', () => {
  const apkBytes = buildMinimalZip([
    { name: 'AndroidManifest.xml', content: new Uint8Array([0x03, 0x00, 0x08, 0x00, 0, 0, 0, 0]) },
    { name: 'classes.dex', content: new Uint8Array([0x64, 0x65, 0x78, 0x0a]) },
    { name: 'lib/arm64-v8a/libmungil.so', content: new Uint8Array([0x7f, 0x45, 0x4c, 0x46]) },
    { name: '../../evil/escape.txt', content: new Uint8Array([1, 2, 3]) },
  ]);
  const parsedApk = parseUniversalAssetBytes('game_release.apk', apkBytes);
  assert.equal(parsedApk.category, 'android_apk');
  assert.equal(parsedApk.archiveInfo?.rejectedUnsafePaths, 1);
  assert.equal(parsedApk.archiveInfo?.apkInfo?.manifestBinaryXmlValid, true);
  assert.ok(parsedApk.archiveInfo?.apkInfo?.nativeAbis.includes('arm64-v8a'));

  const batAudit = analyzeBatScriptStatic('@echo off\necho Starting\nreg delete HKCU\\Test /f\ndel /f /q C:\\temp\\x\n');
  assert.equal(batAudit.overallRisk, 'restricted');
  assert.equal(batAudit.executionBlocked, true);
  assert.ok(batAudit.commands.some((c) => c.risk === 'restricted'));
});

test('parseRetroRomOrIso decodes iNES NES ROMs and ISO-9660 primary volume descriptors statically', () => {
  // iNES header (16B) + 16KB PRG + 8KB CHR
  const nesBytes = new Uint8Array(16 + 16384 + 8192);
  nesBytes[0] = 0x4e; // N
  nesBytes[1] = 0x45; // E
  nesBytes[2] = 0x53; // S
  nesBytes[3] = 0x1a;
  nesBytes[4] = 1; // 1x16KB PRG
  nesBytes[5] = 1; // 1x8KB CHR
  nesBytes[6] = 0x10; // Mapper 1
  nesBytes[16 + 16384] = 0xff; // non-empty CHR pattern row

  const nesInfo = parseRetroRomOrIso(nesBytes, 'nes');
  assert.equal(nesInfo.format, 'nes');
  assert.equal(nesInfo.prgKb, 16);
  assert.equal(nesInfo.chrKb, 8);
  assert.equal(nesInfo.mapperId, 1);
  assert.equal(nesInfo.chrTileGrid?.length, 8);

  // ISO-9660 PVD at sector 16 (0x8000)
  const isoBytes = new Uint8Array(0x8800);
  isoBytes[0x8000] = 1;
  isoBytes[0x8001] = 67; // C
  isoBytes[0x8002] = 68; // D
  isoBytes[0x8003] = 48; // 0
  isoBytes[0x8004] = 48; // 0
  isoBytes[0x8005] = 49; // 1
  const volId = new TextEncoder().encode('MUNGIL_DISC');
  isoBytes.set(volId, 0x8028);

  const isoInfo = parseRetroRomOrIso(isoBytes, 'iso');
  assert.equal(isoInfo.format, 'iso9660');
  assert.match(isoInfo.title, /MUNGIL_DISC/);
});
