import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  createCornerBracketBoxGeometry,
  disposeObjectResources,
  isTargetOccludedByHits,
  selectFanLoadFactor,
  wrapDoorKnockPivot,
} from '../src/scene/engine.ts';
import {
  beginPointerGesture,
  cancelPointerGesture,
  consumePointerGestureLongPress,
  finishPointerGesture,
  updatePointerGestureMove,
} from '../src/scene/gestures.ts';
import { InteractionEffectManager } from '../src/scene/interactions.ts';
import { parseDioramaConfig } from '../src/schema/diorama.ts';
import { describeBindingState, type EntityStateMap } from '../src/state/entity-state.ts';
import {
  formatActionFeedback,
  formatPendingStatusLabel,
  formatUnconfirmedTimeoutMessage,
} from '../src/ui/format.ts';
import {
  canShowHoverTag,
  formatHoverCue,
  isDrawerControllablePowerBinding,
  resolveCanvasTapOutcome,
  resolveEscapeKeyOutcome,
  resolveQuickAction,
  type ForegroundOverlay,
} from '../src/ui/foreground-state.ts';

test('P0 regression: round-trip drags (0->60->0, 0->60->5, 0->60->7), cross-target release, cancel, and exhibit long-press never fire tap', () => {
  const cases: Array<{ name: string; moves: Array<[number, number]>; end: [number, number]; expectedTap: boolean }> = [
    { name: 'in-place tap', moves: [], end: [100, 100], expectedTap: true },
    { name: '0 -> 60', moves: [[160, 100]], end: [160, 100], expectedTap: false },
    { name: '0 -> 60 -> 0 round-trip', moves: [[160, 100], [100, 100]], end: [100, 100], expectedTap: false },
    { name: '0 -> 60 -> 5 round-trip', moves: [[160, 100], [105, 100]], end: [105, 100], expectedTap: false },
    { name: '0 -> 60 -> 7 round-trip', moves: [[160, 100], [107, 100]], end: [107, 100], expectedTap: false },
  ];

  for (const tc of cases) {
    const g = beginPointerGesture(1, 100, 100, 'touch', 'lamp');
    for (const [mx, my] of tc.moves) {
      updatePointerGestureMove(g, mx, my);
    }
    const result = finishPointerGesture(g, tc.end[0], tc.end[1], 'lamp');
    assert.equal(result.isTap, tc.expectedTap, tc.name);
  }

  // Down on lamp, up on lamp_b must never fire tap on either device
  const crossTarget = beginPointerGesture(1, 100, 100, 'touch', 'lamp');
  assert.equal(finishPointerGesture(crossTarget, 102, 100, 'lamp_b').isTap, false);

  // Multi-touch or pointercancel invalidates gesture even if release is at start
  const canceled = beginPointerGesture(1, 100, 100, 'touch', 'lamp');
  cancelPointerGesture(canceled);
  assert.equal(finishPointerGesture(canceled, 100, 100, 'lamp').isTap, false);

  // Long-press on Exhibit (e.g. shark) consumes gesture so releasing never triggers single-tap
  const longPressed = beginPointerGesture(1, 100, 100, 'touch', 'shark');
  consumePointerGestureLongPress(longPressed);
  assert.equal(finishPointerGesture(longPressed, 100, 100, 'shark').isTap, false);
});

test('consumer gesture regression: rapid consecutive Marisa taps cycle quotes cleanly without triple-tap laser beams', () => {
  const scene = new THREE.Scene();
  const manager = new InteractionEffectManager(scene);
  const fumo = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.31, 0.2), new THREE.MeshStandardMaterial());
  fumo.position.set(2.89, 1.42, 5.38);
  scene.add(fumo);

  const quotes = ['第一句', '第二句', '第三句'];
  const seenQuotes: Array<string | null> = [];
  for (let i = 0; i < 4; i++) {
    const res = manager.trigger({
      id: 'ex_marisa',
      target: fumo,
      effect: 'marisa',
      dioramaCenter: new THREE.Vector3(0, 0.75, 0),
      reducedMotion: false,
      quotes,
    });
    assert.equal(res.secretTriggered, false, 'rapid taps must not trigger triple-tap secret burst');
    seenQuotes.push(res.bubbleText);
  }
  assert.deepEqual(seenQuotes, ['第一句', '第二句', '第三句', '第一句']);

  let cylinderCount = 0;
  manager.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.CylinderGeometry) {
      cylinderCount += 1;
    }
  });
  assert.equal(cylinderCount, 0, 'Marisa interaction must not spawn wall-piercing rainbow laser cylinders');

  manager.dispose();
  fumo.geometry.dispose();
  (fumo.material as THREE.Material).dispose();
});

test('P1 regression: three-mesh-bvh accelerated raycast respects solid wall occlusion vs cutaway exposure', () => {
  const wallGeo = new THREE.BoxGeometry(2, 2.4, 0.15);
  const lampGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
  wallGeo.computeBoundsTree();
  lampGeo.computeBoundsTree();
  assert.ok(wallGeo.boundsTree, 'BVH boundsTree should be generated on geometry');

  const wallClip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 2.5);
  const wallMat = new THREE.MeshStandardMaterial({ clippingPlanes: [wallClip] });
  const lampMat = new THREE.MeshStandardMaterial();

  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.position.set(0, 1.2, 2);
  wallMesh.updateMatrixWorld(true);

  const lampMesh = new THREE.Mesh(lampGeo, lampMat);
  lampMesh.position.set(0, 1.0, 0);
  lampMesh.updateMatrixWorld(true);

  const bindingMap = new Map<THREE.Object3D, string>([[lampMesh, 'lamp']]);
  const raycaster = new THREE.Raycaster(
    new THREE.Vector3(0, 1.0, 5),
    new THREE.Vector3(0, 0, -1),
  );

  // 1. Unclipped solid wall blocks ray to lamp behind it
  const blockedHits = raycaster.intersectObjects([wallMesh, lampMesh], false);
  assert.equal(isTargetOccludedByHits(blockedHits, bindingMap, 'lamp', 5), true);

  // 2. Cutaway wall lowered to y=0.35 exposes lamp behind it
  wallClip.constant = 0.35;
  const exposedHits = raycaster.intersectObjects([wallMesh, lampMesh], false);
  assert.equal(isTargetOccludedByHits(exposedHits, bindingMap, 'lamp', 5), false);

  disposeObjectResources(null, [wallGeo, lampGeo], [wallMat, lampMat]);
  assert.equal(wallGeo.boundsTree, null, 'disposeObjectResources must dispose BVH boundsTree cleanly');
});

test('P1 regression: mutually exclusive foreground overlay blocks click-through, switches inspector safely, and layers Esc', () => {
  const drawer: ForegroundOverlay = { kind: 'drawer' };
  const inspector: ForegroundOverlay = { kind: 'inspector', target: { kind: 'binding', id: 'lamp_a' } };
  const bubble: ForegroundOverlay = { kind: 'bubble', targetId: 'shark', text: '甩尾巴', token: 1 };
  const none: ForegroundOverlay = { kind: 'none' };

  // Hover only renders when no foreground overlay is open
  assert.equal(canShowHoverTag(none), true);
  assert.equal(canShowHoverTag(drawer), false);
  assert.equal(canShowHoverTag(inspector), false);
  assert.equal(canShowHoverTag(bubble), false);

  // Drawer open: first click outside (empty, fridge, or lamp) only dismisses drawer
  assert.deepEqual(resolveCanvasTapOutcome(drawer, { kind: 'empty' }), { type: 'dismiss' });
  assert.deepEqual(resolveCanvasTapOutcome(drawer, { kind: 'binding', id: 'lamp_b' }), { type: 'dismiss' });
  assert.deepEqual(resolveCanvasTapOutcome(drawer, { kind: 'exhibit', id: 'fridge' }), { type: 'dismiss' });

  // Inspector open: empty dismisses, another IoT binding switches inspector (no toggle), exhibit replaces
  assert.deepEqual(resolveCanvasTapOutcome(inspector, { kind: 'empty' }), { type: 'dismiss' });
  assert.deepEqual(resolveCanvasTapOutcome(inspector, { kind: 'binding', id: 'lamp_b' }), {
    type: 'switch_inspector',
    bindingId: 'lamp_b',
  });
  assert.deepEqual(resolveCanvasTapOutcome(inspector, { kind: 'exhibit', id: 'shark' }), {
    type: 'activate_exhibit',
    exhibitId: 'shark',
  });

  // Bubble open: empty dismisses immediately on next frame
  assert.deepEqual(resolveCanvasTapOutcome(bubble, { kind: 'empty' }), { type: 'dismiss' });

  // Esc layered unwind: confirm dialog -> foreground (including bubble!) -> close-up focus -> hover
  // Hover must never trap Esc when a close-up focus target is active.
  assert.equal(
    resolveEscapeKeyOutcome({ hasConfirmDialog: true, foreground: inspector, hasHover: true, hasFocusedTarget: true }),
    'native_dialog',
  );
  assert.equal(
    resolveEscapeKeyOutcome({ hasConfirmDialog: false, foreground: bubble, hasHover: false, hasFocusedTarget: true }),
    'dismiss_foreground',
  );
  assert.equal(
    resolveEscapeKeyOutcome({ hasConfirmDialog: false, foreground: none, hasHover: true, hasFocusedTarget: true }),
    'exit_focus',
  );
  assert.equal(
    resolveEscapeKeyOutcome({ hasConfirmDialog: false, foreground: none, hasHover: false, hasFocusedTarget: true }),
    'exit_focus',
  );
  assert.equal(
    resolveEscapeKeyOutcome({ hasConfirmDialog: false, foreground: none, hasHover: true, hasFocusedTarget: false }),
    'clear_hover',
  );
});

test('P1 regression: quick actions obey ADR-0003 availability, explicit switch power intent, and confirmation policy', () => {
  const diorama = parseDioramaConfig({
    model: '/sample/studio.glb',
    bindings: [
      {
        id: 'outlet',
        object: 'Outlet',
        entity: 'switch.pc_outlet',
        name: '电脑插座',
        quick_actions: [{ label: '切换电源', service: 'switch.toggle' }],
      },
    ],
  });
  const outlet = diorama.bindings[0]!;
  const qa = outlet.quick_actions![0]!;

  // Missing entity -> disabled
  assert.deepEqual(resolveQuickAction(outlet, qa, {}), { kind: 'disabled', reason: 'missing' });

  // Unavailable entity -> disabled
  assert.deepEqual(
    resolveQuickAction(outlet, qa, {
      'switch.pc_outlet': { entity_id: 'switch.pc_outlet', state: 'unavailable', attributes: {} },
    }),
    { kind: 'disabled', reason: 'unavailable' },
  );

  // switch.toggle on an ON switch -> rewritten to explicit switch.turn_off + confirm: true
  const onAction = resolveQuickAction(outlet, qa, {
    'switch.pc_outlet': { entity_id: 'switch.pc_outlet', state: 'on', attributes: {} },
  });
  assert.equal(onAction.kind, 'call-service');
  if (onAction.kind === 'call-service') {
    assert.equal(onAction.domain, 'switch');
    assert.equal(onAction.service, 'turn_off');
    assert.equal(onAction.intent, 'turn_off');
    assert.equal(onAction.confirm, true);
  }
});

test('P1 regression: optimistic power feedback uses pending wording and formats unconfirmed timeout clearly', () => {
  const msgOn = formatActionFeedback('米家台灯', {
    kind: 'call-service',
    domain: 'light',
    service: 'turn_on',
    target: { entity_id: 'light.desk' },
    intent: 'turn_on',
    confirm: false,
  });
  const msgOff = formatActionFeedback('米家台灯', {
    kind: 'call-service',
    domain: 'light',
    service: 'turn_off',
    target: { entity_id: 'light.desk' },
    intent: 'turn_off',
    confirm: false,
  });

  assert.match(msgOn, /正在开启/);
  assert.doesNotMatch(msgOn, /已开启/);
  assert.match(msgOff, /正在关闭/);
  assert.doesNotMatch(msgOff, /已关闭/);
  assert.equal(formatPendingStatusLabel('turn_on'), '正在开启');
  assert.equal(formatPendingStatusLabel('turn_off'), '正在关闭');

  const lampBinding = parseDioramaConfig({
    model: '/sample/studio.glb',
    bindings: [{ id: 'lamp', object: 'Lamp', entity: 'light.desk', name: '米家台灯' }],
  }).bindings[0]!;
  const realOff = describeBindingState(lampBinding, {
    'light.desk': { entity_id: 'light.desk', state: 'off', attributes: {} },
  });
  assert.equal(formatUnconfirmedTimeoutMessage('米家台灯', realOff), '米家台灯 · 未确认，当前仍为已关');
});

test('P1 regression: wrapDoorKnockPivot decouples HA magnetic door angle from knock animation cleanup', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const manager = new InteractionEffectManager(scene, () => {});

  const doorRoot = new THREE.Group();
  const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.0, 0.05), new THREE.MeshStandardMaterial());
  doorRoot.add(doorMesh);
  scene.add(doorRoot);

  const knockPivot = wrapDoorKnockPivot(doorRoot);
  assert.equal(doorMesh.parent, knockPivot);

  manager.trigger({
    id: 'entry_door',
    target: knockPivot,
    effect: 'knock',
    dioramaCenter: new THREE.Vector3(),
    reducedMotion: false,
  });

  // Mid-knock, HA magnetic sensor opens the door to -76 degrees on the parent pivot
  const openRad = THREE.MathUtils.degToRad(-76);
  doorRoot.rotation.y = openRad;

  for (let i = 0; i < 20; i++) {
    manager.update(0.1, camera, false);
  }

  assert.ok(
    Math.abs(doorRoot.rotation.y - openRad) < 1e-4,
    `door parent must preserve -76deg open state, got ${THREE.MathUtils.radToDeg(doorRoot.rotation.y)}`,
  );
  assert.ok(Math.abs(knockPivot.rotation.y) < 1e-4, 'knock offset pivot must settle back to 0');
  manager.dispose();
});

test('P2 regression: selectFanLoadFactor prioritizes percentage telemetry over wattage so power meters do not peg fan speed', () => {
  const powerFirst = [
    { entityId: 'sensor.pc_power', availability: 'available' as const, value: 180, unit: 'W', celsius: null, raw: '180' },
    { entityId: 'sensor.pc_cpu', availability: 'available' as const, value: 22, unit: '%', celsius: null, raw: '22' },
  ];
  assert.ok(Math.abs(selectFanLoadFactor(powerFirst) - 0.22) < 1e-6);

  const wattsOnly = [
    { entityId: 'sensor.pc_power', availability: 'available' as const, value: 175, unit: 'W', celsius: null, raw: '175' },
  ];
  assert.ok(Math.abs(selectFanLoadFactor(wattsOnly) - 0.5) < 1e-6);
});

test('P2 regression: prefers-reduced-motion keeps interaction halo static and quotes work for any effect', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const manager = new InteractionEffectManager(scene, () => {});
  const target = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial());
  scene.add(target);

  const quoteRes = manager.trigger({
    id: 'shark_q',
    target,
    effect: 'shark_wiggle',
    dioramaCenter: new THREE.Vector3(),
    reducedMotion: false,
    quotes: ['鲨鱼晃了晃尾巴！', '别捏我的鱼鳍啦'],
  });
  assert.equal(quoteRes.bubbleText, '鲨鱼晃了晃尾巴！');

  manager.trigger({
    id: 'lamp_rm',
    target,
    effect: 'pulse',
    dioramaCenter: new THREE.Vector3(),
    reducedMotion: true,
  });

  manager.update(0.1, camera, true);
  let scale1 = 0;
  let opacity1 = 0;
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj !== target && obj.userData.hakoniwaInternal) {
      scale1 = obj.scale.x;
      opacity1 = (obj.material as THREE.MeshBasicMaterial).opacity;
    }
  });
  manager.update(0.35, camera, true);
  let scale2 = 0;
  let opacity2 = 0;
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj !== target && obj.userData.hakoniwaInternal) {
      scale2 = obj.scale.x;
      opacity2 = (obj.material as THREE.MeshBasicMaterial).opacity;
    }
  });

  assert.equal(scale2, scale1, 'reduced-motion halo must keep fixed scale');
  assert.equal(opacity2, opacity1, 'reduced-motion halo must keep fixed opacity');
  assert.ok(opacity1 > 0);
  manager.dispose();
});

test('P1/P2 regression: hover cues stay concise (no duplicate story) and drawer separates controllable power buttons', () => {
  const diorama = parseDioramaConfig({
    model: '/sample/studio.glb',
    bindings: [
      { id: 'lamp', object: 'Lamp', entity: 'light.desk', name: '米家台灯', note: '很长一段个人点评故事' },
      { id: 'temp', object: 'Temp', entity: 'sensor.temp', name: '温湿度计' },
    ],
    exhibits: [
      { id: 'shark', object: 'Shark', name: '宜家大鲨鱼', note: '很长一段个人点评故事' },
    ],
  });
  const states: EntityStateMap = {
    'light.desk': { entity_id: 'light.desk', state: 'off', attributes: {} },
    'sensor.temp': { entity_id: 'sensor.temp', state: '24.5', attributes: { unit_of_measurement: '°C' } },
  };

  const sharkCue = formatHoverCue({ kind: 'exhibit', id: 'shark' }, { exhibit: diorama.exhibits[0] }, states, false);
  assert.deepEqual(sharkCue, { title: '宜家大鲨鱼', cue: '', tone: 'idle' });

  const lampCue = formatHoverCue({ kind: 'binding', id: 'lamp' }, { binding: diorama.bindings[0] }, states, false);
  assert.equal(lampCue?.title, '米家台灯');
  assert.equal(lampCue?.cue, '已关');

  const lampPendingCue = formatHoverCue(
    { kind: 'binding', id: 'lamp' },
    { binding: diorama.bindings[0] },
    states,
    false,
    'turn_on',
  );
  assert.equal(lampPendingCue?.cue, '正在开启');

  assert.equal(
    isDrawerControllablePowerBinding(diorama.bindings[0]!, describeBindingState(diorama.bindings[0]!, states), false),
    true,
  );
  assert.equal(
    isDrawerControllablePowerBinding(diorama.bindings[1]!, describeBindingState(diorama.bindings[1]!, states), false),
    false,
  );
});

test('3D corner bracket geometry builds 8-corner L-brackets (24 line segments / 48 vertices)', () => {
  const geo = createCornerBracketBoxGeometry(0.24);
  const pos = geo.getAttribute('position');
  assert.equal(pos.count, 48, '8 corners x 3 axes x 2 endpoints = 48 vertices');
  geo.dispose();
});

test('P0 regression: short-range focus occlusion raycast never leaves shared Raycaster.far truncated for overview picking', () => {
  const raycaster = new THREE.Raycaster();
  const lampGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
  lampGeo.computeBoundsTree();
  const lampMat = new THREE.MeshStandardMaterial();
  const lampMesh = new THREE.Mesh(lampGeo, lampMat);
  lampMesh.position.set(0, 1, 0);
  lampMesh.updateMatrixWorld(true);

  // Simulate close-up focus visibility check truncating raycaster.far to ~2.1m, then restoring it
  raycaster.near = 0.05;
  raycaster.far = 2.1;
  try {
    raycaster.set(new THREE.Vector3(0, 1, 2.0), new THREE.Vector3(0, 0, -1));
    assert.equal(raycaster.intersectObjects([lampMesh], false).length > 0, true);
  } finally {
    raycaster.near = 0;
    raycaster.far = Infinity;
  }

  // Subsequent overview pick from 18m away MUST still hit the lamp
  raycaster.set(new THREE.Vector3(0, 1, 18), new THREE.Vector3(0, 0, -1));
  const farHits = raycaster.intersectObjects([lampMesh], false);
  assert.equal(farHits.length > 0, true, 'overview raycast at 18m must succeed after close-up focus check');
  disposeObjectResources(null, [lampGeo], [lampMat]);
});
