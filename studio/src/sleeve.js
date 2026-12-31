import * as T from 'three';

// Leave the grip and the gathered cuff rigid. Carry the wide part of the
// sleeve round the elbow and behind the camera, even for a high shelf.
export function rigSleeve(hand, side) {
  const mesh = findSleeve(hand);
  if (!mesh) return () => {};
  const geometry = mesh.geometry = mesh.geometry.clone();
  const {position, normal, uv} = geometry.attributes;
  const axis = new T.Vector3(-125, -205, 155).normalize();
  const wrist = new T.Vector3(-.065, -.085, .065);
  const start = .128, length = .402 - start;
  const seam = wrist.clone().addScaledVector(axis, start);
  const rings = new Map();
  for (let i = 0; i < position.count; i++) {
    const offset = new T.Vector3().fromBufferAttribute(position, i).sub(wrist);
    const s = offset.dot(axis);
    if (s <= start) continue;
    const t = Math.min(1, (s - start) / length);
    // Preserve small axial wrinkles and share transforms within each band.
    const band = Math.round(t * 100) / 100;
    if (!rings.has(band)) rings.set(band, []);
    rings.get(band).push({
      i, offset:offset.addScaledVector(axis, -start - band * length),
      normal:new T.Vector3().fromBufferAttribute(normal, i), v:uv.getY(i)
    });
  }
  const cameraToArm = new T.Matrix4();
  const elbow = new T.Vector3(), shoulder = new T.Vector3();
  const centre = new T.Vector3(), tangent = new T.Vector3(), tmp = new T.Vector3();
  const turn = new T.Quaternion();
  const curve = new T.CubicBezierCurve3(seam, seam.clone().addScaledVector(axis, .14), elbow, shoulder);
  mesh.frustumCulled = false;
  return camera => {
    if (!hand.visible) return;
    mesh.updateWorldMatrix(true, false);
    cameraToArm.copy(mesh.matrixWorld).invert().multiply(camera.matrixWorld);
    shoulder.set(side * .224, -.235, .115).applyMatrix4(cameraToArm);
    elbow.set(side * .32, -.37, -.235).applyMatrix4(cameraToArm);
    const extra = seam.distanceTo(shoulder) - length;
    for (const [t, vertices] of rings) {
      curve.getPoint(t, centre);
      curve.getTangent(t, tangent);
      turn.setFromUnitVectors(axis, tangent);
      for (const v of vertices) {
        tmp.copy(v.offset).applyQuaternion(turn).add(centre);
        position.setXYZ(v.i, tmp.x, tmp.y, tmp.z);
        tmp.copy(v.normal).applyQuaternion(turn);
        normal.setXYZ(v.i, tmp.x, tmp.y, tmp.z);
        uv.setY(v.i, v.v + extra * t / .042);
      }
    }
    position.needsUpdate = normal.needsUpdate = uv.needsUpdate = true;
  };
}

function findSleeve(hand) {
  let sleeve;
  hand.traverse(o => { if (o.isMesh && o.material.name === 'pullover') sleeve = o; });
  return sleeve;
}
