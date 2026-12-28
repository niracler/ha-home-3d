import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CUTAWAY_HEIGHT,
  computeOrthoHalfHeight,
  computePerspectiveFitDistance,
  evaluateCutawayStates,
  inferWallOutwardNormal,
  stepWallOpenness,
  type CutawayWallDescriptor,
} from '../src/scene/cutaway-math.ts';

const FOUR_WALLS: CutawayWallDescriptor[] = [
  { id: 'Wall_North', outwardNormal: { x: 0, z: -1 }, fullHeight: 2.5, cutawayHeight: DEFAULT_CUTAWAY_HEIGHT },
  { id: 'Wall_South', outwardNormal: { x: 0, z: 1 }, fullHeight: 2.5, cutawayHeight: DEFAULT_CUTAWAY_HEIGHT },
  { id: 'Wall_East', outwardNormal: { x: 1, z: 0 }, fullHeight: 2.5, cutawayHeight: DEFAULT_CUTAWAY_HEIGHT },
  { id: 'Wall_West', outwardNormal: { x: -1, z: 0 }, fullHeight: 2.5, cutawayHeight: DEFAULT_CUTAWAY_HEIGHT },
];

test('inferWallOutwardNormal prefers explicit normal, then cardinal suffix, then radial direction', () => {
  assert.deepEqual(inferWallOutwardNormal('Wall_Custom', { x: 2, z: 0 }, { x: 0, z: 0 }, [0, 0, -1]), {
    x: 0,
    z: -1,
  });
  assert.deepEqual(inferWallOutwardNormal('Wall_South', { x: 0, z: 0 }, { x: 0, z: 0 }), { x: 0, z: 1 });
  assert.deepEqual(inferWallOutwardNormal('Wall_North', { x: 0, z: 0 }, { x: 0, z: 0 }), { x: 0, z: -1 });
  const radial = inferWallOutwardNormal('Wall_Outer', { x: 3, z: 4 }, { x: 0, z: 0 });
  assert.ok(Math.abs(radial.x - 0.6) < 1e-6);
  assert.ok(Math.abs(radial.z - 0.8) < 1e-6);
});

test('evaluateCutawayStates cuts camera-facing walls in 3D and restores all walls in 2D and high overview', () => {
  const target = { x: 0, y: 0.5, z: 0 };

  // Low-angle South-East camera: South (+Z) and East (+X) walls face camera and get cut
  const se = evaluateCutawayStates(FOUR_WALLS, { x: 6, y: 4.5, z: 6 }, target, '3d', {}, false);
  assert.equal(se.cutawayActive, true);
  assert.equal(se.cutById.Wall_South, true);
  assert.equal(se.cutById.Wall_East, true);
  assert.equal(se.cutById.Wall_North, false);
  assert.equal(se.cutById.Wall_West, false);

  // Rotating to North-West flips cutaway cleanly to North and West walls
  const nw = evaluateCutawayStates(FOUR_WALLS, { x: -6, y: 4.5, z: -6 }, target, '3d', se.cutById, true);
  assert.equal(nw.cutById.Wall_North, true);
  assert.equal(nw.cutById.Wall_West, true);
  assert.equal(nw.cutById.Wall_South, false);
  assert.equal(nw.cutById.Wall_East, false);

  // High bird's-eye overview restores all walls
  const high = evaluateCutawayStates(FOUR_WALLS, { x: 0.5, y: 12, z: 1.0 }, target, '3d', se.cutById, true);
  assert.equal(high.cutawayActive, false);
  assert.equal(high.cutById.Wall_South, false);
  assert.equal(high.cutById.Wall_East, false);

  // 2D floorplan mode always keeps all four walls standing
  const twoD = evaluateCutawayStates(FOUR_WALLS, { x: 6, y: 4.5, z: 6 }, target, '2d', se.cutById, true);
  assert.equal(twoD.cutawayActive, false);
  assert.equal(twoD.cutById.Wall_South, false);
  assert.equal(twoD.cutById.Wall_East, false);
});

test('stepWallOpenness settles crisply within ~150ms and snaps cleanly to target', () => {
  let openness = 1;
  for (let i = 0; i < 10; i++) {
    openness = stepWallOpenness(openness, 0, 1 / 60);
  }
  assert.ok(openness < 0.05, `Expected crisp settle (< 0.05) within 167ms, got ${openness}`);
  const final = stepWallOpenness(0.001, 0, 1 / 60);
  assert.equal(final, 0);
});

test('computeOrthoHalfHeight fits both width and depth across landscape and portrait viewports', () => {
  const modelWidth = 5.4;
  const modelDepth = 4.4;

  // Portrait 1:2 container: horizontal span (2 * halfHeight * aspect) must fully contain modelWidth
  const portraitHalfH = computeOrthoHalfHeight(modelWidth, modelDepth, 0.5);
  const portraitVisibleWidth = portraitHalfH * 2 * 0.5;
  const portraitVisibleDepth = portraitHalfH * 2;
  assert.ok(portraitVisibleWidth > modelWidth, `Expected width ${portraitVisibleWidth} > ${modelWidth}`);
  assert.ok(portraitVisibleDepth > modelDepth, `Expected depth ${portraitVisibleDepth} > ${modelDepth}`);

  // Landscape 16:10 container: vertical span must fit modelDepth and horizontal span must fit modelWidth
  const landscapeHalfH = computeOrthoHalfHeight(modelWidth, modelDepth, 1.6);
  assert.ok(landscapeHalfH * 2 > modelDepth);
  assert.ok(landscapeHalfH * 2 * 1.6 > modelWidth);
});

test('computePerspectiveFitDistance widens distance in portrait viewports so horizontal span stays framed', () => {
  const radius = Math.hypot(5.4, 4.4) * 0.5;
  const fovDeg = 28;
  const tanHalfV = Math.tan(((fovDeg * Math.PI) / 180) * 0.5);

  const landscapeDist = computePerspectiveFitDistance(radius, fovDeg, 1.6);
  const portraitDist = computePerspectiveFitDistance(radius, fovDeg, 0.5);

  assert.ok(portraitDist > landscapeDist * 2, `Expected portrait distance ${portraitDist} >> landscape ${landscapeDist}`);
  // Half-width visible at target plane = dist * tan(vfov / 2) * aspect; must exceed radius
  const portraitVisibleHalfWidth = portraitDist * tanHalfV * 0.5;
  assert.ok(portraitVisibleHalfWidth > radius, `Expected half-width ${portraitVisibleHalfWidth} > ${radius}`);
});
