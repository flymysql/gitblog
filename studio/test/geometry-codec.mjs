import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { decodeGeometry, encodeGeometry } from '../src/geometry-codec.js';

function asset(name) {
  const bytes = gunzipSync(readFileSync(new URL('../assets/' + name + '.bin', import.meta.url)));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

test('the packed room restores the original Blender export byte for byte', () => {
  const packed = asset('geometry');
  assert.equal(Buffer.from(packed, 0, 4).toString(), 'GLD1');
  const room = decodeGeometry(packed.slice(0));
  // Digest of the original unfiltered studio.glb. Update only for a model change.
  assert.equal(createHash('sha256').update(new Uint8Array(room)).digest('hex'),
    'd6e5d762b347c888ac7d46ed10bc64036aebb8c811ac505529cb617acebdb057');
  assert.deepEqual(encodeGeometry(room), packed);
});

test('ordinary GLBs pass through unchanged and repeated calls are harmless', () => {
  const person = asset('person');
  const original = person.slice(0);
  assert.equal(decodeGeometry(person), person);
  assert.deepEqual(person, original);
  encodeGeometry(person);
  encodeGeometry(person);
  assert.deepEqual(decodeGeometry(decodeGeometry(person)), original);
  assert.throws(() => decodeGeometry(new ArrayBuffer(24)), /Expected GLB/);
});
