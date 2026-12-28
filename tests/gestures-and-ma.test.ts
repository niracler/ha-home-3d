import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { findSceneNodeByName } from '../src/scene/engine.ts';
import { InteractionEffectManager } from '../src/scene/interactions.ts';
import {
  DOUBLE_TAP_MAX_DISTANCE_PX,
  DOUBLE_TAP_MAX_INTERVAL_MS,
  SINGLE_TAP_DISAMBIGUATION_MS,
  isDoubleTapMatch,
  shouldDelaySingleTapForDisambiguation,
} from '../src/scene/gestures.ts';
import {
  buildMusicAssistantPlayPayload,
  isRenderableArtworkUrl,
  parseMusicAssistantLibraryResponse,
} from '../src/ui/music-assistant.ts';
import { parseDioramaConfig } from '../src/schema/diorama.ts';

test('shouldDelaySingleTapForDisambiguation delays only direct-power IoT taps in writable mode', () => {
  const diorama = parseDioramaConfig({
    model: '/sample/studio.glb',
    bindings: [
      { id: 'lamp', object: 'Lamp', entity: 'light.lamp', name: '灯' },
      { id: 'pc', object: 'PC', entity: 'switch.pc', name: '主机', tap_action: 'animate' },
      { id: 'door', object: 'Door', entity: 'binary_sensor.door', name: '门' },
      { id: 'temp', object: 'Temp', entity: 'sensor.temp', name: '温度' },
    ],
  });

  const [lamp, pc, door, temp] = diorama.bindings;
  assert.equal(shouldDelaySingleTapForDisambiguation(lamp!, false), true);
  assert.equal(shouldDelaySingleTapForDisambiguation(lamp!, true), false);
  assert.equal(shouldDelaySingleTapForDisambiguation(pc!, false), false);
  assert.equal(shouldDelaySingleTapForDisambiguation(door!, false), false);
  assert.equal(shouldDelaySingleTapForDisambiguation(temp!, false), false);
  assert.equal(shouldDelaySingleTapForDisambiguation(null, false), false);
});

test('isDoubleTapMatch validates target identity, interval, and pointer proximity', () => {
  // Single-tap dispatch must never fire inside the accepted double-tap window.
  assert.ok(SINGLE_TAP_DISAMBIGUATION_MS >= DOUBLE_TAP_MAX_INTERVAL_MS);
  assert.equal(DOUBLE_TAP_MAX_DISTANCE_PX, 6);
  const first = { x: 120, y: 200, timeMs: 1000, targetId: 'lamp' };
  assert.equal(
    isDoubleTapMatch(first, {
      x: 123,
      y: 204,
      timeMs: 1000 + DOUBLE_TAP_MAX_INTERVAL_MS - 10,
      targetId: 'lamp',
    }),
    true,
  );
  assert.equal(
    isDoubleTapMatch(first, {
      x: 120,
      y: 200,
      timeMs: 1000 + DOUBLE_TAP_MAX_INTERVAL_MS + 5,
      targetId: 'lamp',
    }),
    false,
  );
  assert.equal(
    isDoubleTapMatch(first, {
      x: 120 + DOUBLE_TAP_MAX_DISTANCE_PX + 1,
      y: 200,
      timeMs: 1120,
      targetId: 'lamp',
    }),
    false,
  );
  assert.equal(
    isDoubleTapMatch(first, { x: 120, y: 200, timeMs: 1120, targetId: 'other' }),
    false,
  );
  assert.equal(
    isDoubleTapMatch(
      { x: 40, y: 40, timeMs: 1000, targetId: null },
      { x: 42, y: 41, timeMs: 1180, targetId: null },
    ),
    true,
  );
});

test('Music Assistant artwork sanitizer blocks private LAN and mixed-content URLs while keeping public HTTPS and relative proxy paths', () => {
  assert.equal(
    isRenderableArtworkUrl('https://image-cdn-ak.spotifycdn.com/image/abc123', 'https:'),
    true,
  );
  assert.equal(isRenderableArtworkUrl('/api/media_player_proxy/media_player.test', 'https:'), true);
  assert.equal(
    isRenderableArtworkUrl('http://192.168.31.65:8095/imageproxy?path=cover.jpg', 'https:'),
    false,
  );
  assert.equal(isRenderableArtworkUrl('http://10.0.0.5:8095/cover.jpg', 'http:'), false);
  assert.equal(isRenderableArtworkUrl('http://homeassistant.local:8123/a.png', 'http:'), false);
  assert.equal(isRenderableArtworkUrl('javascript:alert(1)', 'https:'), false);
});

test('parseMusicAssistantLibraryResponse normalizes nested responses and builds play_media payload', () => {
  const parsed = parseMusicAssistantLibraryResponse(
    {
      response: {
        items: [
          {
            uri: 'library://playlist/1',
            name: 'Chill Lo-Fi',
            image: 'https://image-cdn-ak.spotifycdn.com/image/pl1',
          },
          {
            uri: 'library://playlist/2',
            name: 'LAN Cover',
            image: { path: 'http://192.168.1.50:8095/imageproxy?x=1' },
          },
          {
            uri: 'library://playlist/1',
            name: 'Duplicate',
          },
        ],
      },
    },
    'https:',
  );

  assert.deepEqual(parsed, [
    {
      uri: 'library://playlist/1',
      name: 'Chill Lo-Fi',
      imageUrl: 'https://image-cdn-ak.spotifycdn.com/image/pl1',
    },
    {
      uri: 'library://playlist/2',
      name: 'LAN Cover',
      imageUrl: null,
    },
  ]);

  assert.deepEqual(
    buildMusicAssistantPlayPayload('library://playlist/1', 'media_player.living_speaker'),
    {
      entity_id: 'media_player.living_speaker',
      media_id: 'library://playlist/1',
      media_type: 'playlist',
      enqueue: 'replace',
    },
  );
});

test('findSceneNodeByName resolves both exact and GLTFLoader-sanitized node names', () => {
  const root = new THREE.Group();
  const exact = new THREE.Object3D();
  exact.name = 'Lamp_Desk';
  const sanitized = new THREE.Object3D();
  sanitized.name = THREE.PropertyBinding.sanitizeNodeName('sprite:sp_marisa');
  const sanitizedPoster = new THREE.Object3D();
  sanitizedPoster.name = THREE.PropertyBinding.sanitizeNodeName('door-poster:door_poster_shiro');
  root.add(exact, sanitized, sanitizedPoster);

  assert.equal(findSceneNodeByName(root, 'Lamp_Desk'), exact);
  assert.equal(findSceneNodeByName(root, 'sprite:sp_marisa'), sanitized);
  assert.equal(findSceneNodeByName(root, 'door-poster:door_poster_shiro'), sanitizedPoster);
  assert.equal(findSceneNodeByName(root, 'missing:node'), undefined);
});

test('InteractionEffectManager captures live rest transforms after device-driven state changes', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const manager = new InteractionEffectManager(scene);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2, 0.9), new THREE.MeshStandardMaterial());
  scene.add(door);

  // 1. Knock while closed (rotation.y = 0)
  manager.trigger({
    id: 'entry_door',
    target: door,
    effect: 'knock',
    dioramaCenter: new THREE.Vector3(),
    reducedMotion: false,
  });
  manager.update(0.15, camera, false);
  assert.ok(door.rotation.y > 0, 'knock should temporarily vibrate the door');
  manager.update(1.0, camera, false);
  assert.equal(door.rotation.y, 0);

  // 2. HA door sensor opens the door to 1.3 rad, then user knocks again
  door.rotation.y = 1.3;
  manager.trigger({
    id: 'entry_door',
    target: door,
    effect: 'knock',
    dioramaCenter: new THREE.Vector3(),
    reducedMotion: false,
  });
  manager.update(0.15, camera, false);
  assert.ok(door.rotation.y > 1.3, 'knock should oscillate around the live open angle');
  manager.update(1.0, camera, false);
  assert.equal(door.rotation.y, 1.3, 'cleanup must restore live open angle, not stale closed cache');

  manager.dispose();
  door.geometry.dispose();
  (door.material as THREE.Material).dispose();
});

test('InteractionEffectManager never adds dynamic PointLights to the scene (prevents WebGL shader stalls)', () => {
  const scene = new THREE.Scene();
  const manager = new InteractionEffectManager(scene);
  const target = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial());
  scene.add(target);

  for (const effect of [
    'marisa',
    'scroll_chess',
    'switch_dock',
    'fridge_peek',
    'steam_puff',
    'waves',
    'blink',
    'pulse',
    'mag_snap',
    'mouse_glide',
  ] as const) {
    manager.trigger({
      id: `test_${effect}`,
      target,
      effect,
      dioramaCenter: new THREE.Vector3(),
      reducedMotion: false,
    });
  }

  let lightCount = 0;
  scene.traverse((obj) => {
    if (obj instanceof THREE.Light) lightCount += 1;
  });
  assert.equal(lightCount, 0, 'interaction effects must use billboard halos, never dynamic Lights');

  manager.dispose();
  target.geometry.dispose();
  (target.material as THREE.Material).dispose();
});
