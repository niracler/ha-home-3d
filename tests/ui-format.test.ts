import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleStudioStates, SAMPLE_STUDIO_DIORAMA } from '../src/sample/studio.ts';
import { describeBindingState, resolveBindingAction } from '../src/state/entity-state.ts';
import { computeSunLighting } from '../src/scene/lighting.ts';
import {
  formatActionFeedback,
  formatAnimateBubble,
  formatBindingStatus,
  formatConfirmPrompt,
  formatEnvironmentSummary,
  formatFanModeLabel,
  formatHumidifierModeLabel,
  formatHvacModeLabel,
  formatModelLoadProgress,
  formatRelativeChanged,
  formatTelemetryReadingParts,
  groupBindingsByRoom,
  groupExhibitsByCategory,
  isNightSurface,
  resolveInitialNightSurface,
  summarizeLiveBindings,
} from '../src/ui/format.ts';

test('formatBindingStatus renders concise Chinese labels and companion telemetry', () => {
  const states = createSampleStudioStates('night');

  const floorLamp = SAMPLE_STUDIO_DIORAMA.bindings.find((b) => b.id === 'floor_lamp')!;
  const lampFormatted = formatBindingStatus(describeBindingState(floorLamp, states));
  assert.equal(lampFormatted.label, '开启 96%');
  assert.equal(lampFormatted.tone, 'warm');
  assert.equal(lampFormatted.active, true);

  const workstation = SAMPLE_STUDIO_DIORAMA.bindings.find((b) => b.id === 'workstation')!;
  const plugFormatted = formatBindingStatus(describeBindingState(workstation, states));
  assert.equal(plugFormatted.label, '已开启');
  assert.equal(plugFormatted.detail, '128 W');
  assert.equal(plugFormatted.tone, 'active');

  const ac = SAMPLE_STUDIO_DIORAMA.bindings.find((b) => b.id === 'ac')!;
  const acFormatted = formatBindingStatus(describeBindingState(ac, states));
  assert.equal(acFormatted.label, '制冷 25 °C');
  assert.equal(acFormatted.detail, '室温 26.2 °C');
  assert.equal(acFormatted.tone, 'cool');

  const offlineFormatted = formatBindingStatus(describeBindingState(floorLamp, {}));
  assert.equal(offlineFormatted.label, '未找到');
  assert.equal(offlineFormatted.tone, 'offline');

  // Vacuum distinguishes idle vs docked vs unknown
  const vacBinding = { id: 'vac', object: 'Vac', entity: 'vacuum.robot', name: '扫地机' };
  assert.equal(
    formatBindingStatus(describeBindingState(vacBinding, { 'vacuum.robot': { entity_id: 'vacuum.robot', state: 'idle', attributes: {} } })).label,
    '待机',
  );
  assert.equal(
    formatBindingStatus(describeBindingState(vacBinding, { 'vacuum.robot': { entity_id: 'vacuum.robot', state: 'docked', attributes: {} } })).label,
    '已回充',
  );
  assert.equal(
    formatBindingStatus(describeBindingState(vacBinding, { 'vacuum.robot': { entity_id: 'vacuum.robot', state: 'custom_mode', attributes: {} } })).label,
    '在线',
  );
});

test('formatEnvironmentSummary translates HA weather, normalizes temperature, and maps presence', () => {
  const daySummary = formatEnvironmentSummary(
    SAMPLE_STUDIO_DIORAMA.environment,
    createSampleStudioStates('day'),
  );
  assert.equal(daySummary.weatherLabel, '晴');
  assert.equal(daySummary.temperatureText, '24.2 °C');
  assert.equal(daySummary.humidityText, '湿度 48%');
  assert.equal(daySummary.presenceText, '在家');
  assert.equal(daySummary.compactLine, '晴 24.2 °C  在家');

  const customZoneSummary = formatEnvironmentSummary(
    { weather_entity: 'weather.home', person_entity: 'person.resident' },
    {
      'weather.home': {
        entity_id: 'weather.home',
        state: 'partlycloudy',
        attributes: { temperature: 77, temperature_unit: '°F', humidity: 62 },
      },
      'person.resident': {
        entity_id: 'person.resident',
        state: '公司',
        attributes: {},
      },
    },
  );
  assert.equal(customZoneSummary.weatherLabel, '多云');
  assert.equal(customZoneSummary.temperatureText, '25.0 °C');
  assert.equal(customZoneSummary.presenceText, '公司');
});

test('summarizeLiveBindings counts active and offline devices accurately', () => {
  const dayStates = createSampleStudioStates('day');
  const dayOverview = summarizeLiveBindings(SAMPLE_STUDIO_DIORAMA.bindings, dayStates);
  // AC (cooling), purifier (on), workstation (on) = 3 active; 3 lamps + entry door off
  assert.equal(dayOverview.activeCount, 3);
  assert.equal(dayOverview.offlineCount, 0);
  assert.equal(dayOverview.summaryText, '3 项运行中');

  const partialOffline = summarizeLiveBindings(SAMPLE_STUDIO_DIORAMA.bindings, {
    ...dayStates,
    'light.sample_floor_lamp': { entity_id: 'light.sample_floor_lamp', state: 'unavailable', attributes: {} },
  });
  assert.equal(partialOffline.offlineCount, 1);
  assert.equal(partialOffline.summaryText, '3 项运行，1 离线');
});

test('isNightSurface switches cleanly across solar phases and formatConfirmPrompt labels switches', () => {
  assert.equal(isNightSurface(computeSunLighting(undefined, 0, 'day')), false);
  assert.equal(isNightSurface(computeSunLighting(undefined, 0, 'night')), true);
  assert.equal(
    isNightSurface(computeSunLighting(undefined, 0, 'auto', { elevation: 12, azimuth: 270 })),
    false,
  );
  assert.equal(
    isNightSurface(computeSunLighting(undefined, 0, 'auto', { elevation: -2, azimuth: 270 })),
    true,
  );

  assert.equal(resolveInitialNightSurface({ themeMode: 'day', hassDarkMode: true }), false);
  assert.equal(resolveInitialNightSurface({ themeMode: 'night', hassDarkMode: false }), true);
  assert.equal(resolveInitialNightSurface({ themeMode: 'auto', hassDarkMode: true }), true);
  assert.equal(resolveInitialNightSurface({ themeMode: 'auto', hassDarkMode: false }), false);
  assert.equal(
    resolveInitialNightSurface({
      themeMode: 'auto',
      sunEntity: createSampleStudioStates('night')['sun.sun'],
      prefersDark: false,
    }),
    true,
  );
  assert.equal(resolveInitialNightSurface({ themeMode: 'auto', prefersDark: true }), true);
  assert.equal(resolveInitialNightSurface({ themeMode: 'auto', prefersDark: false }), false);

  const workstation = SAMPLE_STUDIO_DIORAMA.bindings.find((b) => b.id === 'workstation')!;
  const dayStates = createSampleStudioStates('day');
  const animateAction = resolveBindingAction(workstation, dayStates);
  assert.equal(animateAction.kind, 'animate');
  assert.equal(
    formatAnimateBubble(workstation, describeBindingState(workstation, dayStates)),
    '电脑工位插座 128 W',
  );

  const toggleAction = resolveBindingAction({ ...workstation, tap_action: 'toggle' }, dayStates);
  assert.equal(toggleAction.kind, 'call-service');
  assert.equal(toggleAction.confirm, true);

  const prompt = formatConfirmPrompt(workstation.name, toggleAction);
  assert.equal(prompt.heading, '关闭「电脑工位插座」？');
  assert.equal(prompt.confirmLabel, '确认关闭');
  assert.equal(formatActionFeedback(workstation.name, toggleAction), '电脑工位插座 正在关闭…');

  assert.deepEqual(
    formatTelemetryReadingParts({ entityId: 'sensor.air_pm25', availability: 'available', value: 13, unit: 'µg/m³', celsius: null, raw: '13' }),
    { label: 'PM2.5', value: '13 µg/m³' },
  );
  assert.deepEqual(
    formatTelemetryReadingParts({ entityId: 'sensor.bedroom_temp', availability: 'available', value: 22.7, unit: '°C', celsius: 22.7, raw: '22.7' }),
    { label: '温度', value: '22.7 °C' },
  );
  assert.equal(formatHvacModeLabel('fan_only'), '送风');
  assert.equal(formatFanModeLabel('auto'), '自动');
  assert.equal(formatFanModeLabel('medium'), '中速');
  assert.equal(formatFanModeLabel('high'), '高速');
  assert.equal(formatHumidifierModeLabel('sleep'), '睡眠');
  assert.equal(formatHumidifierModeLabel('smart'), '智能');
  assert.equal(formatHumidifierModeLabel('dry_clothes'), '干衣');
  assert.equal(
    formatRelativeChanged('2026-12-28T10:00:00Z', Date.parse('2026-12-28T10:05:30Z')),
    '5 分钟前',
  );
});

test('formatBindingStatus unifies switch off wording, translates illuminance telemetry, and labels CPU/PM2.5 metrics', () => {
  const switchOff = formatBindingStatus(
    describeBindingState(
      { id: 'diffuser', object: 'Diffuser', entity: 'switch.diffuser', name: '香氛机' },
      { 'switch.diffuser': { entity_id: 'switch.diffuser', state: 'off', attributes: {} } },
    ),
  );
  assert.equal(switchOff.label, '已关');

  const doorWithWeakLight = formatBindingStatus(
    describeBindingState(
      {
        id: 'door',
        object: 'Door',
        entity: 'binary_sensor.entry_door',
        name: '入户门',
        telemetry_entities: ['sensor.living_illuminance'],
      },
      {
        'binary_sensor.entry_door': {
          entity_id: 'binary_sensor.entry_door',
          state: 'off',
          attributes: { device_class: 'door' },
        },
        'sensor.living_illuminance': {
          entity_id: 'sensor.living_illuminance',
          state: 'weak',
          attributes: {},
        },
      },
    ),
  );
  assert.equal(doorWithWeakLight.label, '已关闭');
  assert.equal(doorWithWeakLight.detail, '光照弱');

  const rpiCpu = formatBindingStatus(
    describeBindingState(
      {
        id: 'rpi',
        object: 'RPi',
        entity: 'sensor.rpi_cpu_usage',
        name: '树莓派 4B',
        telemetry_entities: ['sensor.rpi_cpu_temp'],
      },
      {
        'sensor.rpi_cpu_usage': {
          entity_id: 'sensor.rpi_cpu_usage',
          state: '11',
          attributes: { unit_of_measurement: '%' },
        },
        'sensor.rpi_cpu_temp': {
          entity_id: 'sensor.rpi_cpu_temp',
          state: '53',
          attributes: { unit_of_measurement: '°C' },
        },
      },
    ),
  );
  assert.equal(rpiCpu.label, 'CPU 11%');
  assert.equal(rpiCpu.detail, '53 °C');

  const groupedExhibits = groupExhibitsByCategory(
    [
      { id: 'ex1', object: 'A', name: '大鲨鱼', room: 'sleep', category: '二次元收藏' },
      { id: 'ex2', object: 'B', name: '白挂轴', room: 'lounge', category: '挂画收藏' },
      { id: 'ex3', object: 'C', name: '魔理沙', room: 'lounge', category: '二次元收藏' },
    ],
    SAMPLE_STUDIO_DIORAMA.rooms,
  );
  assert.deepEqual(
    groupedExhibits.map((g) => [g.category, g.items.map((i) => `${i.exhibit.name}@${i.roomName}`)]),
    [
      ['二次元收藏', ['大鲨鱼@卧室', '魔理沙@客厅']],
      ['挂画收藏', ['白挂轴@客厅']],
    ],
  );
});

test('groupBindingsByRoom groups devices by configured room order and falls back cleanly when ungrouped', () => {
  const grouped = groupBindingsByRoom(SAMPLE_STUDIO_DIORAMA.rooms, SAMPLE_STUDIO_DIORAMA.bindings);
  assert.deepEqual(
    grouped.map((g) => [g.roomId, g.roomName, g.bindings.length]),
    [
      ['lounge', '客厅', 1],
      ['sleep', '卧室', 1],
      ['study', '书房', 5],
    ],
  );

  const flat = groupBindingsByRoom(
    [],
    SAMPLE_STUDIO_DIORAMA.bindings.map(({ room: _room, ...rest }) => rest),
  );
  assert.equal(flat.length, 1);
  assert.equal(flat[0]?.roomName, '设备');
  assert.equal(flat[0]?.bindings.length, 7);

  const mixed = groupBindingsByRoom(SAMPLE_STUDIO_DIORAMA.rooms, [
    SAMPLE_STUDIO_DIORAMA.bindings[0]!,
    { id: 'extra', object: 'Extra', entity: 'light.extra', name: '走廊灯' },
  ]);
  assert.deepEqual(
    mixed.map((g) => [g.roomId, g.roomName]),
    [
      ['study', '书房'],
      [null, '其他设备'],
    ],
  );

  const withIlluminance = groupBindingsByRoom(
    [
      { ...SAMPLE_STUDIO_DIORAMA.rooms[0]!, illuminance_entity: 'sensor.living_light' },
      { ...SAMPLE_STUDIO_DIORAMA.rooms[1]!, illuminance_entity: 'sensor.bedroom_lux' },
      SAMPLE_STUDIO_DIORAMA.rooms[2]!,
    ],
    SAMPLE_STUDIO_DIORAMA.bindings,
    {
      'sensor.living_light': { entity_id: 'sensor.living_light', state: '强', attributes: {} },
      'sensor.bedroom_lux': {
        entity_id: 'sensor.bedroom_lux',
        state: '6',
        attributes: { unit_of_measurement: 'lx' },
      },
    },
  );
  assert.deepEqual(
    withIlluminance.map((g) => [g.roomId, g.illuminanceLabel ?? null]),
    [
      ['lounge', '光照强'],
      ['sleep', '6 lx'],
      ['study', null],
    ],
  );
});

test('formatModelLoadProgress formats computable percentages, chunked byte counts, and preparing phase cleanly', () => {
  assert.deepEqual(formatModelLoadProgress(null), {
    label: '正在加载箱庭模型…',
    percent: null,
  });
  assert.deepEqual(
    formatModelLoadProgress({ phase: 'downloading', loaded: 0, total: 0, lengthComputable: false }),
    { label: '正在加载箱庭模型…', percent: null },
  );
  assert.deepEqual(
    formatModelLoadProgress({
      phase: 'downloading',
      loaded: 420_000,
      total: 1_000_000,
      lengthComputable: true,
    }),
    { label: '正在加载箱庭模型 · 42%', percent: 42 },
  );
  assert.deepEqual(
    formatModelLoadProgress({
      phase: 'downloading',
      loaded: 1_000_000,
      total: 1_000_000,
      lengthComputable: true,
    }),
    { label: '正在初始化场景…', percent: 100 },
  );
  assert.deepEqual(
    formatModelLoadProgress({
      phase: 'downloading',
      loaded: 64 * 1024,
      total: 0,
      lengthComputable: false,
    }),
    { label: '正在加载箱庭模型 · 64 KB', percent: null },
  );
  assert.deepEqual(
    formatModelLoadProgress({
      phase: 'downloading',
      loaded: 650 * 1024,
      total: 0,
      lengthComputable: false,
    }),
    { label: '正在加载箱庭模型 · 0.6 MB', percent: null },
  );
  assert.deepEqual(
    formatModelLoadProgress({
      phase: 'preparing',
      loaded: 1_400_000,
      total: 0,
      lengthComputable: false,
    }),
    { label: '正在初始化场景…', percent: null },
  );
  assert.deepEqual(
    formatModelLoadProgress({
      phase: 'preparing',
      loaded: 1_469_864,
      total: 1_469_864,
      lengthComputable: true,
    }),
    { label: '正在初始化场景…', percent: 100 },
  );
});
