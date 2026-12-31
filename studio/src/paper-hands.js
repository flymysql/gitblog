import * as T from 'three';

// A letter is flat in reading mode. Bake both grips once, with the paper
// writing depth only, then let the sheet's own CSS transform carry them.
export function mountPaperHands(hand, sheet) {
  if (!hand || !sheet || sheet.querySelector('.sl-hand')) return;

  const resources = new Set();
  const own = item => { resources.add(item); return item; };
  let renderer;
  try {
    const scene = new T.Scene();
    const grip = hand.clone();
    grip.visible = true;
    grip.position.set(0, 0, 0);
    grip.rotation.set(0, 0, 0);
    grip.traverse(mesh => {
      if (!mesh.isMesh) return;
      // The walking rig owns its original geometry and materials.
      mesh.geometry = own(mesh.geometry.clone());
      mesh.material = own(mesh.material.clone());
      if (mesh.material.name !== 'pullover') return;
      // Continue the last sleeve rings along the forearm. Even on a large
      // monitor the cuffs lead offscreen, instead of ending at the elbow.
      const {position:p, uv} = mesh.geometry.attributes;
      const axis = new T.Vector3(-125, -205, 155).normalize();
      const wrist = new T.Vector3(-.065, -.085, .065);
      const pt = new T.Vector3();
      for (let i = 0; i < p.count; i++) {
        pt.fromBufferAttribute(p, i).sub(wrist);
        const length = Math.max(0, pt.dot(axis) - .175);
        if (length) {
          pt.addScaledVector(axis, 3.4 * length).add(wrist);
          p.setXYZ(i, pt.x, pt.y, pt.z);
          if (uv) uv.setY(i, uv.getY(i) + 3.4 * length / .042);
        }
      }
      mesh.geometry.computeBoundingSphere();
    });
    const paper = new T.Mesh(
      own(new T.PlaneGeometry(.6, 2)),
      own(new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true }))
    );
    paper.renderOrder = -10;
    const key = new T.DirectionalLight(0xfff3ec, 1.95);
    key.position.set(-.45, .95, .86);
    const bounce = new T.DirectionalLight(0xffeae1, .66);
    bounce.position.set(.85, -.12, .5);
    const rim = new T.DirectionalLight(0xddeaff, 1.15);
    rim.position.set(-.6, .7, -.54);
    scene.add(grip, paper, key, bounce, rim, new T.HemisphereLight(0xfffaf4, 0xe1c0b3, 1.38));

    // The grip point is 10% down, 10% in from the inner edge. Match the
    // offsets in letter.css exactly, so the depth cut meets the paper edge.
    const camera = new T.OrthographicCamera(-.54, .06, .09, -.81, .01, 3);
    const width = matchMedia('(max-width:620px)').matches ? 640 : 1024;
    renderer = new T.WebGLRenderer({alpha: true, antialias: true, powerPreference: 'low-power'});
    renderer.setSize(width, width * 1.5, false);
    renderer.setClearColor(0x000000, 0);
    const images = [];
    for (const side of ['left', 'right']) {
      const left = side === 'left';
      grip.scale.set(left ? 1 : -1, 1, 1);
      grip.rotation.z = (left ? 1 : -1) * .33;
      paper.position.x = left ? .3 : -.3;
      camera.position.set(left ? 0 : .48, 0, 1.25);
      renderer.render(scene, camera);
      const image = document.createElement('canvas');
      image.width = renderer.domElement.width;
      image.height = renderer.domElement.height;
      image.className = 'sl-hand sl-hand-' + side;
      image.setAttribute('aria-hidden', 'true');
      image.getContext('2d').drawImage(renderer.domElement, 0, 0);
      images.push(image);
    }
    sheet.append(...images);
    sheet.classList.add('sl-held');
  } catch (error) {
    // Reading stays available if the browser cannot allocate a second context.
    console.warn('Letter grip preview unavailable', error);
  } finally {
    for (const resource of resources) resource.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}
