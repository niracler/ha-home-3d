import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  decideNextFrameSchedule,
  disposeObjectResources,
  haRgbToLinearColor,
  isTargetOccludedByHits,
  resolveMagneticBinding,
  resolvePickedBinding,
} from '../src/scene/engine.ts';

test('haRgbToLinearColor converts sRGB 0-255 values into linear working space matching hex colors', () => {
  const linearMidGray = haRgbToLinearColor([128, 128, 128]);
  const hexMidGray = new THREE.Color(0x808080);

  assert.ok(Math.abs(linearMidGray.r - hexMidGray.r) < 1e-4);
  assert.ok(Math.abs(linearMidGray.g - hexMidGray.g) < 1e-4);
  assert.ok(Math.abs(linearMidGray.b - hexMidGray.b) < 1e-4);
  // sRGB 128/255 (~0.502) converts to ~0.216 in linear space, NOT 0.502.
  assert.ok(linearMidGray.r > 0.21 && linearMidGray.r < 0.22);
});

test('resolvePickedBinding blocks picks behind opaque occluders while passing through clipped walls and glass', () => {
  const wallClipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.22);
  const wallMat = new THREE.MeshStandardMaterial({ clippingPlanes: [wallClipPlane] });
  const glassMat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.22 });
  const lampMat = new THREE.MeshStandardMaterial();

  const geo = new THREE.BoxGeometry(1, 1, 1);
  const wallMesh = new THREE.Mesh(geo, wallMat);
  const glassMesh = new THREE.Mesh(geo, glassMat);
  const lampMesh = new THREE.Mesh(geo, lampMat);

  const bindingMap = new Map<THREE.Object3D, string>([[lampMesh, 'floor_lamp']]);

  // 1. Unclipped opaque wall in front of lamp blocks pick
  const blocked = resolvePickedBinding(
    [
      { distance: 2, point: new THREE.Vector3(0, 0.15, 0), object: wallMesh },
      { distance: 4, point: new THREE.Vector3(0, 0.8, 0), object: lampMesh },
    ],
    bindingMap,
  );
  assert.equal(blocked, null);

  // 2. Clipped upper portion of wall (y > 0.22) is skipped so lamp behind it is picked
  const throughCutaway = resolvePickedBinding(
    [
      { distance: 2, point: new THREE.Vector3(0, 1.4, 0), object: wallMesh },
      { distance: 4, point: new THREE.Vector3(0, 0.8, 0), object: lampMesh },
    ],
    bindingMap,
  );
  assert.equal(throughCutaway, 'floor_lamp');

  // 3. Semi-transparent window glass does not occlude indoor lamp behind it
  const throughGlass = resolvePickedBinding(
    [
      { distance: 2, point: new THREE.Vector3(0, 1.1, 0), object: glassMesh },
      { distance: 4, point: new THREE.Vector3(0, 0.8, 0), object: lampMesh },
    ],
    bindingMap,
  );
  assert.equal(throughGlass, 'floor_lamp');

  disposeObjectResources(null, [geo], [wallMat, glassMat, lampMat]);
});

test('disposeObjectResources disposes model textures and closes ImageBitmap sources once without touching env map', () => {
  let bitmapCloses = 0;
  const fakeBitmap = {
    width: 64,
    height: 64,
    close: () => {
      bitmapCloses += 1;
    },
  };

  let diffuseDisposes = 0;
  const diffuseTex = new THREE.Texture(fakeBitmap as unknown as TexImageSource);
  const origDiffuseDispose = diffuseTex.dispose.bind(diffuseTex);
  diffuseTex.dispose = () => {
    diffuseDisposes += 1;
    origDiffuseDispose();
  };

  let envDisposes = 0;
  const envTex = new THREE.Texture();
  const origEnvDispose = envTex.dispose.bind(envTex);
  envTex.dispose = () => {
    envDisposes += 1;
    origEnvDispose();
  };

  const originalMat = new THREE.MeshStandardMaterial({ map: diffuseTex, envMap: envTex });
  const clonedMat = originalMat.clone();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.Mesh(geo, clonedMat);
  const group = new THREE.Group();
  group.add(mesh);

  disposeObjectResources(group, [], [originalMat, clonedMat], envTex);

  assert.equal(diffuseDisposes, 1, 'shared model texture should be disposed exactly once');
  assert.equal(bitmapCloses, 1, 'ImageBitmap source should be closed exactly once');
  assert.equal(envDisposes, 0, 'excluded scene environment texture must not be disposed');

  origEnvDispose();
});

test('isTargetOccludedByHits blocks occluded devices behind solid walls while allowing cutaway and glass', () => {
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.25);
  const wallMat = new THREE.MeshStandardMaterial({ clippingPlanes: [clipPlane] });
  const glassMat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 });
  const lampMat = new THREE.MeshStandardMaterial();
  const geo = new THREE.BoxGeometry(1, 1, 1);

  const wallMesh = new THREE.Mesh(geo, wallMat);
  const glassMesh = new THREE.Mesh(geo, glassMat);
  const lampMesh = new THREE.Mesh(geo, lampMat);
  const bindingMap = new Map<THREE.Object3D, string>([[lampMesh, 'desk_lamp']]);

  // Solid unclipped wall in front of the lamp blocks magnetic picking
  assert.equal(
    isTargetOccludedByHits(
      [{ distance: 2.0, point: new THREE.Vector3(0, 0.1, 0), object: wallMesh }],
      bindingMap,
      'desk_lamp',
      3.5,
    ),
    true,
  );

  // Clipped upper wall + glass pane do not block the lamp behind them
  assert.equal(
    isTargetOccludedByHits(
      [
        { distance: 2.0, point: new THREE.Vector3(0, 1.5, 0), object: wallMesh },
        { distance: 2.5, point: new THREE.Vector3(0, 1.0, 0), object: glassMesh },
        { distance: 3.4, point: new THREE.Vector3(0, 0.9, 0), object: lampMesh },
      ],
      bindingMap,
      'desk_lamp',
      3.5,
    ),
    false,
  );

  // Wall behind the lamp (farther than targetDistance) does not occlude it
  assert.equal(
    isTargetOccludedByHits(
      [{ distance: 3.8, point: new THREE.Vector3(0, 0.1, 0), object: wallMesh }],
      bindingMap,
      'desk_lamp',
      3.5,
    ),
    false,
  );

  disposeObjectResources(null, [geo], [wallMat, glassMat, lampMat]);
});

test('resolveMagneticBinding selects the closest unoccluded candidate within radius and breaks ties by depth', () => {
  const candidates = [
    { bindingId: 'hidden_behind_wall', screenX: 101, screenY: 100, cameraDistance: 2.0, occluded: true },
    { bindingId: 'far_lamp', screenX: 140, screenY: 100, cameraDistance: 3.0, occluded: false },
    { bindingId: 'desk_lamp', screenX: 112, screenY: 106, cameraDistance: 4.0, occluded: false },
    { bindingId: 'monitor', screenX: 112, screenY: 106, cameraDistance: 3.2, occluded: false },
  ];

  // Ignores closer occluded candidate and out-of-radius candidate, breaks screen tie by closer cameraDistance
  assert.equal(resolveMagneticBinding(100, 100, candidates, 28), 'monitor');

  // Returns null when every unoccluded candidate is outside maxRadiusPx
  assert.equal(resolveMagneticBinding(10, 10, candidates, 28), null);
});

test('decideNextFrameSchedule stops when hidden/idle, paces ambient-only motion, and keeps active transitions immediate', () => {
  // Hidden tab or offscreen card always stops completely (0% CPU/GPU)
  assert.equal(
    decideNextFrameSchedule({
      visible: false,
      needsRender: true,
      activeAnimating: true,
      ambientAnimating: true,
    }),
    'stop',
  );

  // Visible with no motion stops completely on demand
  assert.equal(
    decideNextFrameSchedule({
      visible: true,
      needsRender: false,
      activeAnimating: false,
      ambientAnimating: false,
    }),
    'stop',
  );

  // Visible with only steady-state ambient motion (rotors/airflow/mist) throttles to ambient cadence
  assert.equal(
    decideNextFrameSchedule({
      visible: true,
      needsRender: false,
      activeAnimating: false,
      ambientAnimating: true,
    }),
    'ambient',
  );

  // Any active camera/wall/door/light/tap transition or explicit render wakes immediately at full fps
  assert.equal(
    decideNextFrameSchedule({
      visible: true,
      needsRender: false,
      activeAnimating: true,
      ambientAnimating: true,
    }),
    'immediate',
  );
  assert.equal(
    decideNextFrameSchedule({
      visible: true,
      needsRender: true,
      activeAnimating: false,
      ambientAnimating: true,
    }),
    'immediate',
  );
});
