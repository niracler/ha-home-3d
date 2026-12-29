import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  computeLightDimmingFactors,
  computeSunShadowIntensity,
  computeTrackpadPinchScale,
  findEmbeddedInteractionClip,
  isBillboardSpriteNode,
  isContactAoMeshName,
} from '../src/scene/engine.ts';

test('findEmbeddedInteractionClip matches interact:<id>, interact:<object>, and short names before fallback', () => {
  const sharkClip = new THREE.AnimationClip('interact:bed_blahaj', 0.9, []);
  const bedClip = new THREE.AnimationClip('interact:ex_bed', 0.7, []);
  const genericClip = new THREE.AnimationClip('interact_memory_foam', 0.5, []);

  assert.equal(
    findEmbeddedInteractionClip([sharkClip, bedClip], 'ex_blahaj', 'furniture:bed_blahaj', 'shark_wiggle'),
    sharkClip,
  );
  assert.equal(
    findEmbeddedInteractionClip([sharkClip, bedClip], 'ex_bed', 'furniture:bed_main', 'memory_foam'),
    bedClip,
  );
  assert.equal(
    findEmbeddedInteractionClip([genericClip], 'ex_sofa', 'Sofa_Lounge', 'memory_foam'),
    genericClip,
  );
  assert.equal(
    findEmbeddedInteractionClip([sharkClip], 'ex_chair', 'Chair_Study', 'spin'),
    null,
  );
});

test('computeLightDimmingFactors distinguishes off, 4%, 50%, and 100% cleanly on both spill and emissive shade', () => {
  const off = computeLightDimmingFactors(false, 100);
  const low = computeLightDimmingFactors(true, 4);
  const mid = computeLightDimmingFactors(true, 50);
  const full = computeLightDimmingFactors(true, 100);

  assert.deepEqual(off, { lightFactor: 0, emissiveFactor: 0 });
  assert.ok(low.lightFactor > 0 && low.lightFactor < 0.12, `4% light spill should stay gentle, got ${low.lightFactor}`);
  assert.ok(low.emissiveFactor > 0.22 && low.emissiveFactor < 0.35, `4% shade glow should be soft amber, got ${low.emissiveFactor}`);
  assert.ok(mid.lightFactor > low.lightFactor * 4 && mid.lightFactor < full.lightFactor);
  assert.ok(mid.emissiveFactor > low.emissiveFactor + 0.25 && mid.emissiveFactor < full.emissiveFactor);
  assert.equal(full.lightFactor, 1);
  assert.equal(full.emissiveFactor, 1);
});

test('isContactAoMeshName matches ContactAO decals without catching regular furniture meshes', () => {
  assert.equal(isContactAoMeshName('ContactAO_BedFloor'), true);
  assert.equal(isContactAoMeshName('contact_ao_blahaj'), true);
  assert.equal(isContactAoMeshName('contact-ao'), true);
  assert.equal(isContactAoMeshName('ContactAO'), true);
  assert.equal(isContactAoMeshName('furniture:bed_main'), false);
  assert.equal(isContactAoMeshName('Mesh_100'), false);
});

test('isBillboardSpriteNode detects both glTF extras and sprite node names as resilient fallback', () => {
  assert.equal(isBillboardSpriteNode({ name: 'sprite:sp_marisa', userData: { category: 'sprite' } }), true);
  assert.equal(isBillboardSpriteNode({ name: 'spritesp_marisa', userData: {} }), true);
  assert.equal(isBillboardSpriteNode({ name: 'sprite:sp_marisa', userData: {} }), true);
  assert.equal(isBillboardSpriteNode({ name: 'sprite_marisa', userData: {} }), true);
  assert.equal(isBillboardSpriteNode({ name: 'Custom_Doll', userData: { hakoniwa_billboard: true } }), true);
  assert.equal(isBillboardSpriteNode({ name: 'furniture:bed_blahaj', userData: {} }), false);
});

test('computeTrackpadPinchScale maps ctrlKey wheel pinch deltas cleanly and bounds extreme spikes', () => {
  const zoomIn = computeTrackpadPinchScale(-12);
  const zoomOut = computeTrackpadPinchScale(12);
  assert.ok(zoomIn > 1.15 && zoomIn < 1.35, `expected smooth zoom-in, got ${zoomIn}`);
  assert.ok(zoomOut < 0.88 && zoomOut > 0.72, `expected smooth zoom-out, got ${zoomOut}`);
  assert.equal(computeTrackpadPinchScale(0), 1);
  assert.equal(computeTrackpadPinchScale(Number.NaN), 1);
  assert.equal(computeTrackpadPinchScale(-9999), computeTrackpadPinchScale(-120));
});

test('computeSunShadowIntensity suppresses directional shadows in 2D via uniform without toggling castShadow', () => {
  assert.equal(computeSunShadowIntensity('3d'), 1);
  assert.equal(computeSunShadowIntensity('2d'), 0);
});
