// Shared framing protocol for QR-video file transfer.
// Wire format (all multi-byte fields big-endian):
//
// Metadata frame (frameIndex 0xFFFFFFFF marks it, sent looped like any other frame):
//   [0]      u8   FRAME_TYPE_META (0x4D = 'M')
//   [1..4]   u32  fileSize (bytes)
//   [5..8]   u32  chunkCount
//   [9..10]  u16  chunkPayloadSize (bytes per data frame, last frame may be shorter)
//   [11..14] u32  crc32 of whole file
//   [15]     u8   nameLen
//   [16..]   name bytes (UTF-8)
//
// Data frame:
//   [0]      u8   FRAME_TYPE_DATA (0x44 = 'D')
//   [1..4]   u32  chunkIndex
//   [5..]    payload bytes
//
// Frames are packed into a JS string (one char code 0-255 per byte) so they can be
// fed straight into the qrcode-generator library's 'Byte' mode without any text
// encoding (base64/UTF-8) inflating the payload.

const FRAME_TYPE_META = 0x4d;
const FRAME_TYPE_DATA = 0x44;
const META_HEADER_LEN = 16; // bytes before the filename

function crc32(bytes) {
  let crc = ~0;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (~crc) >>> 0;
}

function u32(n) {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}
function readU32(bytes, offset) {
  return (
    (bytes[offset] << 24) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  ) >>> 0;
}
function u16(n) {
  return [(n >>> 8) & 0xff, n & 0xff];
}
function readU16(bytes, offset) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function bytesToBinaryString(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}
function binaryStringToBytes(s) {
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff;
  return bytes;
}

// Splits `fileBytes` into a metadata frame + N data frames, each frame
// already encoded as a binary string ready for qrcode.addData(frame, 'Byte').
function buildFrames(fileBytes, fileName, chunkPayloadSize) {
  const chunkCount = Math.max(1, Math.ceil(fileBytes.length / chunkPayloadSize));
  const nameBytes = Array.from(new TextEncoder().encode(fileName)).slice(0, 255);

  const meta = [
    FRAME_TYPE_META,
    ...u32(fileBytes.length),
    ...u32(chunkCount),
    ...u16(chunkPayloadSize),
    ...u32(crc32(fileBytes)),
    nameBytes.length,
    ...nameBytes,
  ];

  const frames = [bytesToBinaryString(new Uint8Array(meta))];

  for (let i = 0; i < chunkCount; i++) {
    const start = i * chunkPayloadSize;
    const end = Math.min(start + chunkPayloadSize, fileBytes.length);
    const header = [FRAME_TYPE_DATA, ...u32(i)];
    const frameBytes = new Uint8Array(header.length + (end - start));
    frameBytes.set(header, 0);
    frameBytes.set(fileBytes.subarray(start, end), header.length);
    frames.push(bytesToBinaryString(frameBytes));
  }

  return frames;
}

// Incrementally collects decoded frame strings and reports completion.
class FrameCollector {
  constructor() {
    this.meta = null; // { fileSize, chunkCount, chunkPayloadSize, crc32, fileName }
    this.chunks = new Map(); // index -> Uint8Array
  }

  // Returns true if this frame was new information (for UI feedback).
  ingest(frameString) {
    const bytes = binaryStringToBytes(frameString);
    if (bytes.length === 0) return false;
    const type = bytes[0];

    if (type === FRAME_TYPE_META) {
      if (this.meta) return false;
      const fileSize = readU32(bytes, 1);
      const chunkCount = readU32(bytes, 5);
      const chunkPayloadSize = readU16(bytes, 9);
      const crc = readU32(bytes, 11);
      const nameLen = bytes[15];
      const nameBytes = bytes.subarray(META_HEADER_LEN, META_HEADER_LEN + nameLen);
      const fileName = new TextDecoder().decode(nameBytes) || 'received.bin';
      this.meta = { fileSize, chunkCount, chunkPayloadSize, crc32: crc, fileName };
      return true;
    }

    if (type === FRAME_TYPE_DATA) {
      const index = readU32(bytes, 1);
      if (this.chunks.has(index)) return false;
      this.chunks.set(index, bytes.subarray(5));
      return true;
    }

    return false;
  }

  get receivedCount() {
    return this.chunks.size;
  }

  isComplete() {
    return !!this.meta && this.chunks.size === this.meta.chunkCount;
  }

  // Returns { fileName, bytes } if complete and checksum matches, else throws.
  assemble() {
    if (!this.isComplete()) throw new Error('not complete');
    const total = new Uint8Array(this.meta.fileSize);
    let offset = 0;
    for (let i = 0; i < this.meta.chunkCount; i++) {
      const chunk = this.chunks.get(i);
      total.set(chunk, offset);
      offset += chunk.length;
    }
    const actualCrc = crc32(total);
    if (actualCrc !== this.meta.crc32) {
      throw new Error(`checksum mismatch: expected ${this.meta.crc32.toString(16)}, got ${actualCrc.toString(16)}`);
    }
    return { fileName: this.meta.fileName, bytes: total };
  }
}

const QRFileProtocol = { buildFrames, FrameCollector, crc32, bytesToBinaryString, binaryStringToBytes };

if (typeof module !== 'undefined' && module.exports) {
  module.exports = QRFileProtocol;
}
