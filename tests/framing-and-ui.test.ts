import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  computeCameraTargetBoundary,
  computeOrbitCameraBasis,
  computeRevealOverlayOffsetDelta,
  computeSafeAreaFitParams,
  computeSafeAreaFocalOffset,
  computeSmartFocusAzimuth,
  projectBoxOntoCameraBasis,
  type SafeAreaInsets,
} from '../src/scene/framing.ts';
import {
  canShowHoverTag,
  formatGestureHintText,
  formatHoverCue,
  resolveCanvasTapOutcome,
  resolveEscapeKeyOutcome,
} from '../src/ui/foreground-state.ts';
import {
  hasHaCustomElement,
  renderControlIcon,
  renderSliderField,
} from '../src/ui/inspector.ts';

function computeCameraControlsDistanceToFitBox(
  fovDeg: number,
  aspect: number,
  width: number,
  height: number,
  depth: number,
): number {
  const boundingRectAspect = width / height;
  const fovRad = THREE.MathUtils.degToRad(fovDeg);
  const heightToFit = boundingRectAspect < aspect ? height : width / aspect;
  return (heightToFit * 0.5) / Math.tan(fovRad * 0.5) + depth * 0.5;
}

function projectBoxCornersToScreen(
  box: THREE.Box3,
  fovDeg: number,
  viewportW: number,
  viewportH: number,
  azimuthRad: number,
  polarRad: number,
  dist: number,
  focalOffset: { x: number; y: number },
): Array<{ x: number; y: number }> {
  const center = box.getCenter(new THREE.Vector3());
  const camera = new THREE.PerspectiveCamera(fovDeg, viewportW / viewportH, 0.1, 200);
  camera.position.set(
    center.x + dist * Math.sin(polarRad) * Math.sin(azimuthRad),
    center.y + dist * Math.cos(polarRad),
    center.z + dist * Math.sin(polarRad) * Math.cos(azimuthRad),
  );
  camera.lookAt(center);
  camera.updateMatrixWorld();

  // Mirror camera-controls' exact screen-plane focalOffset displacement (+x right, -y up).
  const xCol = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(focalOffset.x);
  const yCol = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(-focalOffset.y);
  camera.position.add(xCol).add(yCol);
  camera.updateMatrixWorld();

  const pts: Array<{ x: number; y: number }> = [];
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        const p = new THREE.Vector3(x, y, z).project(camera);
        pts.push({
          x: (p.x * 0.5 + 0.5) * viewportW,
          y: (-p.y * 0.5 + 0.5) * viewportH,
        });
      }
    }
  }
  return pts;
}

test('safe-area framing keeps all 8 corners of a wide bed inside a narrow 325x703 viewport without 5.8m clipping', () => {
  const viewportW = 325;
  const viewportH = 703;
  const fovDeg = 24;
  const insets: SafeAreaInsets = { top: 76, right: 12, bottom: 74, left: 12 };
  const bedBox = new THREE.Box3(new THREE.Vector3(-1.1, 0, -0.85), new THREE.Vector3(1.1, 0.72, 0.85));

  const az = THREE.MathUtils.degToRad(22);
  const pol = THREE.MathUtils.degToRad(44);
  const basis = computeOrbitCameraBasis(az, pol);
  const extents = projectBoxOntoCameraBasis(bedBox, basis);
  const fit = computeSafeAreaFitParams(extents, insets, viewportW, viewportH, 0.72);
  const dist = computeCameraControlsDistanceToFitBox(fovDeg, viewportW / viewportH, fit.fitWidth, fit.fitHeight, fit.fitDepth);
  assert.ok(dist > 5.8, `expected narrow-viewport bed fit distance (${dist.toFixed(2)}m) to exceed old 5.8m hard cap`);

  const visibleH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5);
  const offset = computeSafeAreaFocalOffset(insets, viewportW, viewportH, visibleH);
  const corners = projectBoxCornersToScreen(bedBox, fovDeg, viewportW, viewportH, az, pol, dist, offset);

  for (const pt of corners) {
    assert.ok(pt.x >= insets.left - 1 && pt.x <= viewportW - insets.right + 1, `corner x=${pt.x.toFixed(1)} escaped horizontal safe area`);
    assert.ok(pt.y >= insets.top - 1 && pt.y <= viewportH - insets.bottom + 1, `corner y=${pt.y.toFixed(1)} escaped vertical safe area`);
  }
});

test('safe-area framing shifts a tall floor lamp cleanly left of a 336px Inspector Card on 720px narrow desktop', () => {
  const viewportW = 720;
  const viewportH = 700;
  const fovDeg = 24;
  const insets: SafeAreaInsets = { top: 72, right: 372, bottom: 72, left: 20 };
  const lampBox = new THREE.Box3(new THREE.Vector3(-0.22, 0, -0.22), new THREE.Vector3(0.22, 1.65, 0.22));

  const az = THREE.MathUtils.degToRad(12);
  const pol = THREE.MathUtils.degToRad(44);
  const basis = computeOrbitCameraBasis(az, pol);
  const extents = projectBoxOntoCameraBasis(lampBox, basis);
  const fit = computeSafeAreaFitParams(extents, insets, viewportW, viewportH, 0.72);
  const dist = computeCameraControlsDistanceToFitBox(fovDeg, viewportW / viewportH, fit.fitWidth, fit.fitHeight, fit.fitDepth);
  const visibleH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5);
  const offset = computeSafeAreaFocalOffset(insets, viewportW, viewportH, visibleH);
  assert.ok(offset.x > 0, 'right-side Inspector Card should produce positive focalOffset.x shifting object left');

  const corners = projectBoxCornersToScreen(lampBox, fovDeg, viewportW, viewportH, az, pol, dist, offset);
  for (const pt of corners) {
    assert.ok(pt.x >= insets.left - 1 && pt.x <= viewportW - insets.right + 1, `lamp corner x=${pt.x.toFixed(1)} overlapped right Inspector Card`);
    assert.ok(pt.y >= insets.top - 1 && pt.y <= viewportH - insets.bottom + 1, `lamp corner y=${pt.y.toFixed(1)} escaped vertical safe area`);
  }
});

test('computeRevealOverlayOffsetDelta nudges targets covered by desktop right card or mobile bottom sheet and leaves clear targets untouched', () => {
  const desktopInsets: SafeAreaInsets = { top: 72, right: 372, bottom: 72, left: 20 };
  const rightCovered = computeRevealOverlayOffsetDelta(580, 320, desktopInsets, 900, 700, 4.0);
  assert.ok(rightCovered && rightCovered.x > 0 && rightCovered.y === 0);

  const mobileInsets: SafeAreaInsets = { top: 72, right: 12, bottom: 320, left: 12 };
  const bottomCovered = computeRevealOverlayOffsetDelta(195, 580, mobileInsets, 390, 780, 5.0);
  assert.ok(bottomCovered && bottomCovered.y > 0 && bottomCovered.x === 0);

  const alreadyClear = computeRevealOverlayOffsetDelta(220, 260, desktopInsets, 900, 700, 4.0);
  assert.equal(alreadyClear, null);
});

test('computeCameraTargetBoundary encloses diorama footprint and y=0 for bounded 3D/2D panning', () => {
  const box = new THREE.Box3(new THREE.Vector3(-3, 0.02, -2.5), new THREE.Vector3(3, 2.6, 2.5));
  const boundary = computeCameraTargetBoundary(box, 0.2);
  assert.equal(boundary.min.x, -3.2);
  assert.equal(boundary.max.x, 3.2);
  assert.equal(boundary.min.y, 0);
  assert.equal(boundary.max.y, 2.6);
  assert.equal(boundary.min.z, -2.7);
  assert.equal(boundary.max.z, 2.7);

  // Far-away target clamps cleanly inside the apartment bounds instead of drifting into empty air
  const clamped = boundary.clampPoint(new THREE.Vector3(40, 0, -30), new THREE.Vector3());
  assert.equal(clamped.x, 3.2);
  assert.equal(clamped.z, -2.7);
});

test('computeSmartFocusAzimuth pivots inside the room when camera stands behind a nearby exterior wall', () => {
  // Target sits against the south wall (z=+2.6, room interior at z=0), camera currently south (+Z)
  const pivotedAz = computeSmartFocusAzimuth({
    targetPos: { x: 0.4, z: 2.6 },
    currentCamPos: { x: 0.4, z: 8.0 },
    interiorAnchor: { x: 0.4, z: 0.0 },
    fallbackAzimuthRad: 0,
    nearbyWallOutwardNormals: [{ x: 0, z: 1 }],
  });
  // Camera must swing around to face from the room interior (-Z, azimuth ≈ ±PI) instead of south (0)
  assert.ok(Math.abs(Math.cos(pivotedAz) + 1) < 1e-4, `expected interior -Z azimuth, got ${pivotedAz}`);

  // When camera is already on the interior side (-Z) facing the target, preserve current azimuth
  const keptAz = computeSmartFocusAzimuth({
    targetPos: { x: 0.4, z: 2.6 },
    currentCamPos: { x: -0.6, z: 0.2 },
    interiorAnchor: { x: 0.4, z: 0.0 },
    fallbackAzimuthRad: 0,
    nearbyWallOutwardNormals: [{ x: 0, z: 1 }],
  });
  const expectedCurAz = Math.atan2(-1.0, -2.4);
  assert.ok(Math.abs(keptAz - expectedCurAz) < 1e-4, 'already-interior camera side should be preserved');
});

test('view_menu foreground state blocks hover, swallows outside taps without toggling hardware, and unwinds on Esc', () => {
  const fg = { kind: 'view_menu' as const };
  assert.equal(canShowHoverTag(fg), false);
  assert.deepEqual(resolveCanvasTapOutcome(fg, { kind: 'binding', id: 'lamp' }), { type: 'dismiss' });
  assert.deepEqual(resolveCanvasTapOutcome(fg, { kind: 'exhibit', id: 'shark' }), { type: 'dismiss' });
  assert.deepEqual(resolveCanvasTapOutcome(fg, { kind: 'empty' }), { type: 'dismiss' });
  assert.equal(
    resolveEscapeKeyOutcome({ hasConfirmDialog: false, foreground: fg, hasHover: false, hasFocusedTarget: true }),
    'dismiss_foreground',
  );
});

test('inspector controls feature-detect native HA custom elements and fall back cleanly in standalone mode', () => {
  assert.equal(hasHaCustomElement('ha-control-slider'), false);
  const fallbackSlider = renderSliderField({
    label: '亮度',
    valueText: '50%',
    ariaLabel: '台灯亮度',
    ariaValueText: '50%',
    value: 50,
    min: 1,
    max: 100,
    onChange: () => {},
  });
  assert.ok(fallbackSlider.strings.join('').includes('<input') || JSON.stringify(fallbackSlider).includes('hakoniwa-slider'));

  const prevRegistry = globalThis.customElements;
  try {
    Object.defineProperty(globalThis, 'customElements', {
      configurable: true,
      value: {
        get: (name: string) => (name === 'ha-control-slider' || name === 'ha-icon' ? class {} : undefined),
      },
    });
    assert.equal(hasHaCustomElement('ha-control-slider'), true);
    const haSlider = renderSliderField({
      label: '亮度',
      valueText: '50%',
      ariaLabel: '台灯亮度',
      ariaValueText: '50%',
      value: 50,
      min: 1,
      max: 100,
      onChange: () => {},
    });
    assert.ok(JSON.stringify(haSlider).includes('ha-control-slider'));

    const haIcon = renderControlIcon('mdi:power', 'P');
    assert.ok(JSON.stringify(haIcon).includes('ha-icon'));

    // Secondary color-temperature slider intentionally uses slim native range input for visual hierarchy
    const kelvinSlider = renderSliderField({
      label: '色温',
      valueText: '2900 K',
      ariaLabel: '色温',
      ariaValueText: '2900 K',
      value: 2900,
      min: 2000,
      max: 6500,
      variant: 'kelvin',
      onChange: () => {},
    });
    assert.equal(JSON.stringify(kelvinSlider).includes('ha-control-slider'), false);
  } finally {
    Object.defineProperty(globalThis, 'customElements', {
      configurable: true,
      value: prevRegistry,
    });
  }
});

test('formatGestureHintText adapts cleanly across desktop/touch, 3D/2D, and writable/read-only modes', () => {
  assert.match(formatGestureHintText({ isTouch: false, readOnly: false, viewMode: '3d' }), /拖动旋转.*右键调节/);
  assert.match(formatGestureHintText({ isTouch: true, readOnly: false, viewMode: '3d' }), /单指旋转.*长按调节/);
  assert.match(formatGestureHintText({ isTouch: false, readOnly: true, viewMode: '3d' }), /拖动旋转.*点击互动/);
  assert.equal(
    formatGestureHintText({ isTouch: false, readOnly: true, viewMode: '3d' }).includes('开关'),
    false,
  );
  assert.match(formatGestureHintText({ isTouch: false, readOnly: false, viewMode: '2d' }), /拖动平移/);

  // Hover cue appends right-click inspect/focus hint only before user has learned
  const lamp = { id: 'lamp', object: 'Lamp', entity: 'light.lamp', name: '台灯' };
  const states = { 'light.lamp': { entity_id: 'light.lamp', state: 'on', attributes: { brightness: 200 } } };
  const withHint = formatHoverCue({ kind: 'binding', id: 'lamp' }, { binding: lamp }, states, false, undefined, true);
  const learned = formatHoverCue({ kind: 'binding', id: 'lamp' }, { binding: lamp }, states, false, undefined, false);
  assert.ok(withHint?.cue.includes('右键调节'));
  assert.equal(learned?.cue.includes('右键调节'), false);

  const shark = { id: 'shark', object: 'Shark', name: '大鲨鱼', interaction: 'shark_wiggle' as const };
  const exhibitHint = formatHoverCue({ kind: 'exhibit', id: 'shark' }, { exhibit: shark }, states, false, undefined, true);
  const exhibitLearned = formatHoverCue({ kind: 'exhibit', id: 'shark' }, { exhibit: shark }, states, false, undefined, false);
  assert.equal(exhibitHint?.cue, '戳一下 · 右键拉近');
  assert.equal(exhibitLearned?.cue, '戳一下');
});
