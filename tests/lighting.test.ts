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
  assert.ok(day.sunIntensity > 2.0);
  assert.ok(day.direction[1] > 0.5);

  const golden = computeSunLighting(
    { entity_id: 'sun.sun', state: 'above_horizon', attributes: { elevation: 8, azimuth: 260 } },
    0,
  );
  assert.equal(golden.phase, 'golden');

  const twilight = computeSunLighting(
    { entity_id: 'sun.sun', state: 'below_horizon', attributes: { elevation: -4, azimuth: 280 } },
    0,
  );
  assert.equal(twilight.phase, 'twilight');

  const night = computeSunLighting(
    { entity_id: 'sun.sun', state: 'below_horizon', attributes: { elevation: -28, azimuth: 20 } },
    0,
  );
  assert.equal(night.phase, 'night');
  assert.ok(night.indoorLightBoost > day.indoorLightBoost);
  // Moonlight stays above horizon so shadows remain grounded
  assert.ok(night.direction[1] > 0.35);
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
