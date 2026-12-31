import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Box3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {decodeGeometry} from '../src/geometry-codec.js';

const asset = name => readFileSync(new URL('../assets/' + name + '.bin', import.meta.url));
async function load(bytes) {
  const raw = gunzipSync(bytes);
  const glb = decodeGeometry(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return (await new GLTFLoader().parseAsync(glb, '')).scene.children;
}
const bytes = asset('entry');
const [entry, full] = await Promise.all([load(bytes), load(asset('geometry'))]);

test('entry fits the budget and retains room groups, hotspots and baked surfaces', () => {
  assert.ok(bytes.length <= 280 * 1024);
  assert.deepEqual(entry.map(n => n.userData), full.map(n => n.userData));
  for (const [i, group] of entry.entries()) {
    if (group.userData.baked) {
      const a = new Box3().setFromObject(group), b = new Box3().setFromObject(full[i]);
      assert.ok(a.min.distanceTo(b.min) < .006 && a.max.distanceTo(b.max) < .006, group.name);
      assert.equal(group.children.length, full[i].children.length);
    }
    for (const {geometry: g} of group.children) {
      const count = g.attributes.position.count;
      assert.ok(g.index.count && g.index.count % 3 === 0 && g.index.array.every(i => i < count));
      for (const attr of Object.values(g.attributes)) {
        assert.equal(attr.count, count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      if (group.userData.baked) assert.ok(g.attributes.uv1, group.name);
    }
  }
});

test('letters, displays, photos and printed labels retain all triangles and vertex data', () => {
  const labels = new Set(['monitor','terminal','photo0','photo1','photo2','shelfPhoto',
    'keyAtlas','spineAtlas','pinboard','calendar','rackBadge','mailplate']);
  for (const [i, group] of full.entries()) {
    for (const {material, geometry} of group.children) {
      if (group.userData.spot !== 'letters' && !labels.has(material.name)) continue;
      const match = entry[i].children.find(m => m.material.name === material.name);
      assert.ok(match, material.name);
      assert.deepEqual(match.geometry.index.array, geometry.index.array);
      for (const [key, attr] of Object.entries(geometry.attributes)) {
        assert.deepEqual(match.geometry.attributes[key].array, attr.array);
      }
    }
  }
});
