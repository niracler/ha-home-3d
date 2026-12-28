import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSunLighting, kelvinToHex, solarToWorldDirection } from '../src/scene/lighting.ts';

test('solarToWorldDirection maps True North to -Z at north_angle=0 and rotates clockwise', () => {
  const [nx, ny, nz] = solarToWorldDirection(0, 0, 0);
  assert.ok(Math.abs(nx) < 1e-6);
  assert.ok(Math.abs(ny) < 1e-6);
  assert.ok(Math.abs(nz + 1) < 1e-6);

  const [ex, ey, ez] = solarToWorldDirection(0, 90, 0);
  assert.ok(Math.abs(ex - 1) < 1e-6);
  assert.ok(Math.abs(ey) < 1e-6);
  assert.ok(Math.abs(ez) < 1e-6);

  // When north_angle = 90 (+X is North), a North sun (azimuth 0) shines from +X
  const [rx, , rz] = solarToWorldDirection(0, 0, 90);
  assert.ok(Math.abs(rx - 1) < 1e-6);
  assert.ok(Math.abs(rz) < 1e-6);
});

test('computeSunLighting derives day, golden, twilight, and night phases from HA sun.sun attributes', () => {
  const day = computeSunLighting(
    { entity_id: 'sun.sun', state: 'above_horizon', attributes: { elevation: 52, azimuth: 165 } },
    180,
  );
  assert.equal(day.phase, 'day');
  assert.ok(day.sunIntensity > 1.7);
  assert.ok(day.direction[1] > 0.5);

  const golden = computeSunLighting(
    { entity_id: 'sun.sun', state: 'above_horizon', attributes: { elevation: 10, azimuth: 260 } },
    0,
  );
  assert.equal(golden.phase, 'golden');
  // Upper golden hour stays luminous warm parchment for >=4.5:1 dark-ink HUD contrast
  assert.ok(((golden.backgroundColor >> 16) & 0xff) >= 0xd4);

  const lowGolden = computeSunLighting(
    { entity_id: 'sun.sun', state: 'above_horizon', attributes: { elevation: 5, azimuth: 268 } },
    0,
  );
  assert.equal(lowGolden.phase, 'golden');
  // Lower golden hour steps directly into deep sunset espresso paired with light-ink HUD
  assert.ok(((lowGolden.backgroundColor >> 16) & 0xff) <= 0x44);

  const twilight = computeSunLighting(
    { entity_id: 'sun.sun', state: 'below_horizon', attributes: { elevation: -4, azimuth: 280 } },
    0,
  );
  assert.equal(twilight.phase, 'twilight');
  // Dusk settles into deep warm charcoal rather than bright muddy brown
  assert.ok(((twilight.backgroundColor >> 16) & 0xff) < 0x38);
  assert.ok(twilight.backdropCenterColor !== twilight.backdropEdgeColor);

  const night = computeSunLighting(
    { entity_id: 'sun.sun', state: 'below_horizon', attributes: { elevation: -28, azimuth: 20 } },
    0,
  );
  assert.equal(night.phase, 'night');
  assert.ok(night.indoorLightBoost > day.indoorLightBoost);
  // Moonlight stays above horizon so shadows remain grounded
  assert.ok(night.direction[1] > 0.35);
});

test('computeSunLighting preserves solar direction through golden hour and crosses zero intensity before moonlight', () => {
  const lowGolden = computeSunLighting(
    { entity_id: 'sun.sun', state: 'above_horizon', attributes: { elevation: 3.99, azimuth: 90 } },
    0,
  );
  const midGolden = computeSunLighting(
    { entity_id: 'sun.sun', state: 'above_horizon', attributes: { elevation: 4.0, azimuth: 90 } },
    0,
  );
  assert.equal(lowGolden.phase, 'golden');
  assert.equal(midGolden.phase, 'golden');
  // Both point from East (+X) with virtually identical direction — no abrupt flip at 4 degrees
  assert.ok(lowGolden.direction[0] > 0.99);
  assert.ok(midGolden.direction[0] > 0.99);
  assert.ok(Math.abs(lowGolden.direction[0] - midGolden.direction[0]) < 1e-3);
  assert.ok(Math.abs(lowGolden.direction[1] - midGolden.direction[1]) < 1e-3);

  // At -4 deg crossover, directional intensity reaches 0 so switching to opposite moonlight has no shadow jump
  const duskZero = computeSunLighting(
    { entity_id: 'sun.sun', state: 'below_horizon', attributes: { elevation: -4, azimuth: 90 } },
    0,
  );
  assert.equal(duskZero.phase, 'twilight');
  assert.equal(duskZero.sunIntensity, 0);

  const moonFadeIn = computeSunLighting(
    { entity_id: 'sun.sun', state: 'below_horizon', attributes: { elevation: -4.05, azimuth: 90 } },
    0,
  );
  assert.ok(moonFadeIn.sunIntensity < 0.01);
  assert.ok(moonFadeIn.direction[0] < 0);
});

test('kelvinToHex produces warm amber for 2700K and cool white for 6500K', () => {
  const warm = kelvinToHex(2700);
  const cool = kelvinToHex(6500);
  const warmR = (warm >> 16) & 0xff;
  const warmB = warm & 0xff;
  const coolB = cool & 0xff;
  assert.ok(warmR > warmB);
  assert.ok(coolB > warmB);
});
