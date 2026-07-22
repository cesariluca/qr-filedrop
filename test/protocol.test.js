const assert = require('assert');
const crypto = require('crypto');
const QRFileProtocol = require('../js/protocol.js');

function randomBytes(n, seed) {
  // deterministic pseudo-random so failures are reproducible
  const out = new Uint8Array(n);
  let x = seed >>> 0;
  for (let i = 0; i < n; i++) {
    x = (x * 1664525 + 1013904223) >>> 0;
    out[i] = x & 0xff;
  }
  return out;
}

function shuffle(arr, seed) {
  let x = seed >>> 0;
  const rand = () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 0xffffffff;
  };
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function runCase(name, size, chunkSize, seed) {
  const data = randomBytes(size, seed);
  const frames = QRFileProtocol.buildFrames(data, 'my file (v2)é.bin', chunkSize);

  // simulate a lossy/out-of-order camera loop: shuffle, duplicate some frames,
  // and loop the whole sequence twice (mirrors the real looping QR video)
  const shuffled = shuffle(frames, seed + 1);
  const withDupes = shuffled.concat(shuffled.slice(0, 3), shuffled);

  const collector = new QRFileProtocol.FrameCollector();
  let newFrameCount = 0;
  for (const f of withDupes) {
    if (collector.ingest(f)) newFrameCount++;
    if (collector.isComplete()) break;
  }

  assert.strictEqual(newFrameCount, frames.length, `${name}: expected ${frames.length} unique frames ingested, got ${newFrameCount}`);
  assert.ok(collector.isComplete(), `${name}: collector should report complete`);

  const result = collector.assemble();
  assert.strictEqual(result.fileName, 'my file (v2)é.bin', `${name}: filename mismatch`);
  assert.strictEqual(Buffer.compare(Buffer.from(result.bytes), Buffer.from(data)), 0, `${name}: reassembled bytes differ from original`);

  const expectedHash = crypto.createHash('sha256').update(Buffer.from(data)).digest('hex');
  const actualHash = crypto.createHash('sha256').update(Buffer.from(result.bytes)).digest('hex');
  assert.strictEqual(actualHash, expectedHash, `${name}: sha256 mismatch`);

  console.log(`ok - ${name} (size=${size}, chunk=${chunkSize}, frames=${frames.length})`);
}

runCase('tiny file, 1 chunk', 50, 400, 1);
runCase('exact multiple of chunk size', 1200, 400, 2);
runCase('typical mid-size file', 250_000, 700, 3);
runCase('empty-ish (1 byte)', 1, 400, 4);
runCase('large file, small chunks', 900_000, 300, 5);

// corruption should be caught, not silently accepted
{
  const data = randomBytes(5000, 42);
  const frames = QRFileProtocol.buildFrames(data, 'corrupt.bin', 500);
  const collector = new QRFileProtocol.FrameCollector();
  for (const f of frames) collector.ingest(f);
  assert.ok(collector.isComplete());
  // flip a byte inside one already-ingested chunk to simulate a misdecode that
  // still produced a structurally valid frame
  collector.chunks.get(0)[0] ^= 0xff;
  assert.throws(() => collector.assemble(), /checksum mismatch/, 'corrupted data should fail checksum');
  console.log('ok - checksum catches corrupted chunk');
}

console.log('\nAll protocol tests passed.');
