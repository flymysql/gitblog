// GLD1 is a reversible prefilter for gzip. Only mesh index buffer views
// change. The vertex data, metadata and all GLB offsets stay in place.
const GLB = 0x676c5446; // glTF
const DELTA = 0x474c4431; // GLD1
const ELEMENT_ARRAY_BUFFER = 34963;

function transform(buffer, encode) {
  const header = new DataView(buffer);
  const magic = header.getUint32(0);
  if (magic === (encode ? DELTA : GLB)) return buffer;
  if (magic !== (encode ? GLB : DELTA) || header.getUint32(4, true) !== 2) {
    throw new Error('Expected GLB 2.0 geometry');
  }
  const jsonSize = header.getUint32(12, true);
  const json = new TextDecoder().decode(new Uint8Array(buffer, 20, jsonSize));
  const binary = 20 + jsonSize + 8; // skip the second chunk header
  for (const view of JSON.parse(json).bufferViews) {
    if (view.target !== ELEMENT_ARRAY_BUFFER || view.buffer !== 0) continue;
    // Work once per view, even when several primitives share it. Difference
    // adjacent 16-bit words modulo 65536, leaving any odd final byte alone.
    const words = new DataView(buffer, binary + (view.byteOffset ?? 0), view.byteLength);
    const size = words.byteLength - words.byteLength % 2;
    if (encode) {
      for (let i = size - 2; i >= 2; i -= 2) {
        words.setUint16(i, words.getUint16(i, true) - words.getUint16(i - 2, true), true);
      }
    } else {
      for (let i = 2; i < size; i += 2) {
        words.setUint16(i, words.getUint16(i, true) + words.getUint16(i - 2, true), true);
      }
    }
  }
  header.setUint32(0, encode ? DELTA : GLB);
  return buffer;
}

// Both functions consume and return the same ArrayBuffer.
export const encodeGeometry = buffer => transform(buffer, true);
export const decodeGeometry = buffer => transform(buffer, false);
