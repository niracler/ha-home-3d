import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { findSceneNodeByName } from '../src/scene/engine.ts';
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
  const first = { x: 120, y: 200, timeMs: 1000, targetId: 'lamp' };
  assert.equal(
    isDoubleTapMatch(first, {
      x: 128,
      y: 206,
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
      x: 120 + DOUBLE_TAP_MAX_DISTANCE_PX + 2,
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
