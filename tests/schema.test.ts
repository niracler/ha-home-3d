import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { parseCardConfig, parseDioramaConfig } from '../src/schema/diorama.ts';
import { buildCardJsonSchema, buildDioramaJsonSchema } from '../src/schema/json-schema.ts';

function expectZodIssue(fn: () => unknown, expectedPath: PropertyKey[], messagePattern: RegExp): void {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof z.ZodError, `Expected ZodError, got ${String(err)}`);
    const matched = err.issues.some(
      (issue) =>
        issue.path.length === expectedPath.length &&
        issue.path.every((segment, index) => segment === expectedPath[index]) &&
        messagePattern.test(issue.message),
    );
    assert.ok(
      matched,
      `Expected issue at path ${JSON.stringify(expectedPath)} matching ${messagePattern}, got ${JSON.stringify(err.issues)}`,
    );
    return true;
  });
}

test('parseDioramaConfig accepts minimal config and applies defaults', () => {
  const parsed = parseDioramaConfig({
    model: '  /local/hakoniwa/home.glb  ',
  });

  assert.deepEqual(parsed, {
    model: '/local/hakoniwa/home.glb',
    north_angle: 0,
    rooms: [],
    bindings: [],
    exhibits: [],
  });
});

test('parseCardConfig separates host metadata from nested Diorama config', () => {
  const parsed = parseCardConfig({
    type: 'custom:hakoniwa-card',
    title: 'My Apartment',
    diorama: {
      model: '/local/hakoniwa/home.glb',
      north_angle: 180,
      environment: {
        sun_entity: 'sun.sun',
        weather_entity: 'weather.home',
        person_entity: 'person.resident',
      },
      rooms: [
        {
          id: 'bedroom',
          name: '卧室',
          object: 'Room_Bedroom',
          azimuth: 40,
          illuminance_entity: 'sensor.bedroom_illuminance',
          illuminance_full_lux: 20,
        },
        {
          id: 'study',
          name: '书房',
          object: 'Room_Study',
        },
      ],
      bindings: [
        {
          id: 'bedside_lamp',
          object: 'Lamp_Bedside',
          entity: 'light.bedside_lamp',
          name: 'Bedside Lamp',
          room: 'bedroom',
        },
        {
          id: 'desktop_pc',
          object: 'PC_Tower',
          entity: 'switch.pc_power',
          name: 'Desktop PC',
          room: 'study',
          telemetry_entities: ['sensor.pc_cpu'],
          confirm_control: true,
          tap_action: 'animate',
          interaction: 'pulse',
          note: '主力工作站',
        },
      ],
      exhibits: [
        {
          id: 'shark_plush',
          object: 'Plush_Shark',
          name: '大鲨鱼',
          room: 'bedroom',
          brand: 'IKEA',
          note: '陪睡担当',
          interaction: 'shark_wiggle',
        },
      ],
    },
  });

  assert.equal(parsed.default_mode, '3d');
  assert.equal(parsed.theme_mode, 'auto');
  assert.equal(parsed.read_only, false);
  assert.equal(parsed.diorama.north_angle, 180);
  assert.equal(parsed.diorama.rooms.length, 2);
  assert.equal(parsed.diorama.bindings.length, 2);
  assert.equal(parsed.diorama.exhibits.length, 1);
  assert.equal(parsed.diorama.bindings[0]?.room, 'bedroom');
  assert.equal(parsed.diorama.exhibits[0]?.interaction, 'shark_wiggle');
});

test('parseCardConfig rejects unknown keys, invalid entity IDs, duplicate binding IDs, and malformed actions', () => {
  expectZodIssue(
    () =>
      parseCardConfig({
        title: 'Flat typo',
        north_angle: 90,
        diorama: { model: '/local/home.glb' },
      }),
    [],
    /Unrecognized key/,
  );

  expectZodIssue(() => parseDioramaConfig({ model: '   ' }), ['model'], /Too small/);

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        bindings: [
          {
            id: 'bad_entity',
            object: 'Lamp',
            entity: 'LIGHT.BAD',
            name: 'Lamp',
          },
        ],
      }),
    ['bindings', 0, 'entity'],
    /entity_id/,
  );

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        bindings: [
          { id: 'dup', object: 'A', entity: 'light.a', name: 'A' },
          { id: 'dup', object: 'B', entity: 'light.b', name: 'B' },
        ],
      }),
    ['bindings', 1, 'id'],
    /Duplicate binding id "dup"/,
  );

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        bindings: [
          {
            id: 'missing_service',
            object: 'Vac',
            entity: 'vacuum.bot',
            name: 'Vacuum',
            tap_action: 'call-service',
          },
        ],
      }),
    ['bindings', 0, 'service'],
    /"service" is required/,
  );

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        rooms: [
          { id: 'living', name: '客厅', object: 'Room_Living' },
          { id: 'living', name: '客厅 2', object: 'Room_Living_2' },
        ],
      }),
    ['rooms', 1, 'id'],
    /Duplicate room id "living"/,
  );

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        rooms: [{ id: 'living', name: '客厅', object: 'Room_Living' }],
        bindings: [
          {
            id: 'lamp',
            object: 'Lamp',
            entity: 'light.a',
            name: 'Lamp',
            room: 'bedroom',
          },
        ],
      }),
    ['bindings', 0, 'room'],
    /Unknown room id "bedroom"/,
  );

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        bindings: [
          {
            id: 'stray_service',
            object: 'Lamp',
            entity: 'light.a',
            name: 'Lamp',
            tap_action: 'more-info',
            service: 'light.turn_on',
          },
        ],
      }),
    ['bindings', 0, 'service'],
    /"service" is only allowed/,
  );

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        rooms: [{ id: 'living', name: '客厅', object: 'Room_Living' }],
        bindings: [{ id: 'shared_id', object: 'Lamp', entity: 'light.a', name: 'Lamp' }],
        exhibits: [{ id: 'shared_id', object: 'Shark', name: 'Shark', room: 'living' }],
      }),
    ['exhibits', 0, 'id'],
    /Duplicate interactive id "shared_id"/,
  );

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        rooms: [{ id: 'living', name: '客厅', object: 'Room_Living' }],
        exhibits: [{ id: 'shark', object: 'Shark', name: 'Shark', room: 'missing_room' }],
      }),
    ['exhibits', 0, 'room'],
    /Unknown room id "missing_room"/,
  );
});

test('parseDioramaConfig validates static media_presets and rejects duplicate preset IDs', () => {
  const parsed = parseDioramaConfig({
    model: '/local/home.glb',
    bindings: [
      {
        id: 'speaker',
        object: 'Speaker_Desk',
        entity: 'media_player.desk_speaker',
        name: 'Desk Speaker',
        media_presets: [
          {
            id: 'album-alpha',
            title: 'Alpha OST',
            artist: 'Composer A',
            artwork: 'https://cdn.example.com/alpha.webp',
            media_type: 'album',
          },
          {
            id: 'radio-chill',
            title: 'Chill Radio',
          },
        ],
      },
    ],
  });

  assert.deepEqual(parsed.bindings[0]?.media_presets, [
    {
      id: 'album-alpha',
      title: 'Alpha OST',
      artist: 'Composer A',
      artwork: 'https://cdn.example.com/alpha.webp',
      media_type: 'album',
    },
    {
      id: 'radio-chill',
      title: 'Chill Radio',
      media_type: 'music',
    },
  ]);

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        bindings: [
          {
            id: 'speaker',
            object: 'Speaker_Desk',
            entity: 'media_player.desk_speaker',
            name: 'Desk Speaker',
            media_presets: [
              { id: 'dup-id', title: 'First' },
              { id: 'dup-id', title: 'Second' },
            ],
          },
        ],
      }),
    ['bindings', 0, 'media_presets', 1, 'id'],
    /Duplicate media preset id "dup-id"/,
  );

  expectZodIssue(
    () =>
      parseDioramaConfig({
        model: '/local/home.glb',
        bindings: [
          {
            id: 'speaker',
            object: 'Speaker_Desk',
            entity: 'media_player.desk_speaker',
            name: 'Desk Speaker',
            media_presets: [],
          },
        ],
      }),
    ['bindings', 0, 'media_presets'],
    /Too small/,
  );
});

test('parseCardConfig validates built-in journal links, exhibit trigger, and entry targets', () => {
  const parsed = parseCardConfig({
    type: 'custom:hakoniwa-card',
    journal: {
      trigger_exhibit: 'rhodia',
      preface: {
        title: '关于这间箱庭',
        note: '受 pseudoyu 及其作品 heyanpo 启发搭建。',
        links: [
          { label: 'pseudoyu', url: 'https://www.pseudoyu.com/house' },
          { label: 'heyanpo', url: 'https://heyanpo.com' },
        ],
      },
      entries: [
        {
          date: '2026.12',
          title: '添置台灯',
          note: '桌面换了新台灯。',
          target: 'desk_lamp',
        },
      ],
    },
    diorama: {
      model: '/local/home.glb',
      bindings: [{ id: 'desk_lamp', object: 'Lamp_Desk', entity: 'light.desk', name: '台灯' }],
      exhibits: [
        {
          id: 'rhodia',
          object: 'Rhodia_Pad',
          name: 'Rhodia 便笺本',
          azimuth: 165,
          polar: 38,
        },
      ],
    },
  });

  assert.equal(parsed.journal?.label, '小窝手账');
  assert.equal(parsed.journal?.preface.label, '扉页');
  assert.equal(parsed.diorama.exhibits[0]?.azimuth, 165);

  expectZodIssue(
    () =>
      parseCardConfig({
        journal: {
          trigger_exhibit: 'missing_pad',
          preface: { title: '扉页', note: '说明' },
        },
        diorama: { model: '/local/home.glb' },
      }),
    ['journal', 'trigger_exhibit'],
    /Unknown exhibit id "missing_pad"/,
  );

  expectZodIssue(
    () =>
      parseCardConfig({
        journal: {
          preface: {
            title: '扉页',
            note: '说明',
            links: [{ label: 'bad', url: 'javascript:alert(1)' }],
          },
        },
        diorama: { model: '/local/home.glb' },
      }),
    ['journal', 'preface', 'links', 0, 'url'],
    /https:\/\//,
  );

  expectZodIssue(
    () =>
      parseCardConfig({
        journal: {
          preface: { title: '扉页', note: '说明' },
          entries: [{ date: '2026.12', title: '记录', note: '说明', target: 'unknown_obj' }],
        },
        diorama: { model: '/local/home.glb' },
      }),
    ['journal', 'entries', 0, 'target'],
    /Unknown target id "unknown_obj"/,
  );
});

test('committed JSON Schema files stay in sync with Zod schemas', () => {
  const dioramaFile = readFileSync(resolve('schema/diorama.schema.json'), 'utf8');
  const cardFile = readFileSync(resolve('schema/hakoniwa-card.schema.json'), 'utf8');

  assert.equal(dioramaFile, `${JSON.stringify(buildDioramaJsonSchema(), null, 2)}\n`);
  assert.equal(cardFile, `${JSON.stringify(buildCardJsonSchema(), null, 2)}\n`);
});
