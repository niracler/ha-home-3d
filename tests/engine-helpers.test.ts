import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  disposeObjectResources,
  haRgbToLinearColor,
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
