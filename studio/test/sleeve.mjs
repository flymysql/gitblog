import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {rigSleeve} from '../src/sleeve.js';

test('both sleeves follow the eye past the near plane without moving the cuff', async () => {
  const bytes = gunzipSync(readFileSync(new URL('../assets/person.bin', import.meta.url)));
  const {scene} = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), '');
  const model = scene.children.find(item => item.userData.spot === 'hand');
  const camera = new T.PerspectiveCamera(80, 390/844, .041, 150);
  camera.position.set(-2.91,1.63,1.2);
  camera.lookAt(-4,1.54,1.2);
  camera.updateMatrixWorld(true);
  const axis = new T.Vector3(-125,-205,155).normalize();
  const wrist = new T.Vector3(-.065,-.085,.065);
  for (const side of [-1,1]) {
    const hand = model.clone();
    hand.scale.x = -side;
    hand.rotation.y = Math.PI/2;
    const sleeve = hand.children.find(item => item.material?.name === 'pullover');
    const original = sleeve.geometry.attributes.position;
    const pose = rigSleeve(hand,side);
    const {position, normal, uv} = sleeve.geometry.attributes;
    assert.notEqual(original,position);
    for (const height of [2.13, .68, 1.58, 2.13]) {
      hand.position.set(-4.03,height,1.2-side*.11);
      pose(camera);
      let end = 0, cuff = 0;
      for (let i=0; i<position.count; i++) {
        const start = new T.Vector3().fromBufferAttribute(original,i);
        const s = axis.dot(start.clone().sub(wrist));
        const p = new T.Vector3().fromBufferAttribute(position,i);
        if (s <= .128) {
          assert.ok(start.equals(p));
          cuff++;
        }
        if (s > .4) {
          p.applyMatrix4(sleeve.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
          assert.ok(p.z>0, 'upper sleeve should end behind the viewer');
          end++;
        }
      }
      assert.ok(end>=48 && cuff>=192);
      for(const attr of [position,normal,uv])assert.ok(attr.array.every(Number.isFinite));
    }
  }
});
