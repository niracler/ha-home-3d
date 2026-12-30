import test from 'node:test';
import assert from 'node:assert/strict';
import type { DeviceBindingConfig } from '../src/schema/diorama.ts';
import {
  createOptimisticSnapshot,
  describeBindingState,
  doesRealStateMatchOptimistic,
  normalizeTemperatureToCelsius,
  parseNumericValue,
  resolveBindingAction,
  type EntityStateMap,
} from '../src/state/entity-state.ts';

function binding(overrides: Partial<DeviceBindingConfig> & Pick<DeviceBindingConfig, 'entity'>): DeviceBindingConfig {
  return {
    id: overrides.id ?? 'test_binding',
    object: overrides.object ?? 'Node_Test',
    name: overrides.name ?? 'Test Device',
    ...overrides,
  };
}

test('parseNumericValue supports unit-suffixed readings and rejects unavailable states', () => {
  assert.equal(parseNumericValue('10%'), 10);
  assert.equal(parseNumericValue('48.7°C'), 48.7);
  assert.equal(parseNumericValue('118.4°F'), 118.4);
  assert.equal(parseNumericValue('23.5'), 23.5);
  assert.equal(parseNumericValue('unavailable'), null);
  assert.equal(parseNumericValue('unknown'), null);
  assert.equal(parseNumericValue(''), null);
});

test('normalizeTemperatureToCelsius converts Fahrenheit accurately', () => {
  assert.equal(Number(normalizeTemperatureToCelsius(68, '°F').toFixed(1)), 20.0);
  assert.equal(Number(normalizeTemperatureToCelsius(100, 'F').toFixed(1)), 37.8);
  assert.equal(normalizeTemperatureToCelsius(24.5, '°C'), 24.5);
});

test('describeBindingState parses light, climate, fan, humidifier, media_player, vacuum, cover, and binary_sensor domains', () => {
  const states: EntityStateMap = {
    'light.desk': {
      entity_id: 'light.desk',
      state: 'on',
      attributes: { brightness: 128, color_temp: 250, rgb_color: [255, 220, 180] },
    },
    'climate.living_ac': {
      entity_id: 'climate.living_ac',
      state: 'cool',
      attributes: { hvac_action: 'idle', temperature: 26, current_temperature: 25.4, temperature_unit: '°C' },
    },
    'fan.purifier': {
      entity_id: 'fan.purifier',
      state: 'on',
      attributes: { percentage: 66 },
    },
    'humidifier.dehum': {
      entity_id: 'humidifier.dehum',
      state: 'on',
      attributes: { action: 'drying', humidity: 50, current_humidity: 58 },
    },
    'media_player.homepod': {
      entity_id: 'media_player.homepod',
      state: 'paused',
      attributes: {},
    },
    'vacuum.mijia': {
      entity_id: 'vacuum.mijia',
      state: 'docked',
      attributes: { status: 'Charging' },
    },
    'cover.curtain': {
      entity_id: 'cover.curtain',
      state: 'open',
      attributes: { current_position: 80 },
    },
    'binary_sensor.entry_door': {
      entity_id: 'binary_sensor.entry_door',
      state: 'on',
      attributes: { device_class: 'door' },
    },
  };

  const light = describeBindingState(binding({ entity: 'light.desk' }), states);
  assert.equal(light.kind, 'light');
  assert.equal(light.brightnessPercent, 50);
  assert.equal(light.colorTempKelvin, 4000);
  assert.deepEqual(light.rgbColor, [255, 220, 180]);

  const ac = describeBindingState(binding({ entity: 'climate.living_ac' }), states);
  assert.equal(ac.kind, 'climate');
  assert.equal(ac.on, true);
  assert.equal(ac.active, false);
  assert.equal(ac.hvacAction, 'idle');
  assert.equal(ac.targetTemperature?.celsius, 26);

  const fan = describeBindingState(binding({ entity: 'fan.purifier' }), states);
  assert.equal(fan.kind, 'fan');
  assert.equal(fan.percentage, 66);

  const dehum = describeBindingState(binding({ entity: 'humidifier.dehum' }), states);
  assert.equal(dehum.kind, 'humidifier');
  assert.equal(dehum.active, true);
  assert.equal(dehum.action, 'drying');
  assert.equal(dehum.targetHumidity, 50);

  const media = describeBindingState(binding({ entity: 'media_player.homepod' }), states);
  assert.equal(media.kind, 'media_player');
  assert.equal(media.on, true);
  assert.equal(media.active, false);
  assert.equal(media.playbackState, 'paused');

  const vacuum = describeBindingState(binding({ entity: 'vacuum.mijia' }), states);
  assert.equal(vacuum.kind, 'vacuum');
  assert.equal(vacuum.on, false);
  assert.equal(vacuum.vacuumState, 'docked');
  assert.equal(vacuum.charging, true);

  const cover = describeBindingState(binding({ entity: 'cover.curtain' }), states);
  assert.equal(cover.kind, 'cover');
  assert.equal(cover.on, true);
  assert.equal(cover.active, false);
  assert.equal(cover.position, 80);

  const door = describeBindingState(binding({ entity: 'binary_sensor.entry_door' }), states);
  assert.equal(door.kind, 'binary_sensor');
  assert.equal(door.on, true);
  assert.equal(door.deviceClass, 'door');
});

test('sensor telemetry normalizes Fahrenheit and never misreports available non-numeric sensors as offline', () => {
  const rpi = binding({
    entity: 'sensor.pi_cpu',
    telemetry_entities: ['sensor.pi_temp'],
  });

  const live = describeBindingState(rpi, {
    'sensor.pi_cpu': { entity_id: 'sensor.pi_cpu', state: '10', attributes: { unit_of_measurement: '%' } },
    'sensor.pi_temp': { entity_id: 'sensor.pi_temp', state: '100', attributes: { unit_of_measurement: '°F' } },
  });
  assert.equal(live.kind, 'sensor');
  assert.equal(live.availability, 'available');
  assert.equal(live.active, true);
  assert.equal(live.reading.value, 10);
  assert.equal(live.reading.unit, '%');
  assert.equal(live.telemetry.length, 1);
  assert.equal(Number(live.telemetry[0].celsius?.toFixed(1)), 37.8);

  const booting = describeBindingState(rpi, {
    'sensor.pi_cpu': { entity_id: 'sensor.pi_cpu', state: 'booting', attributes: {} },
  });
  assert.equal(booting.kind, 'sensor');
  assert.equal(booting.availability, 'available');
  assert.equal(booting.active, false);
  assert.equal(booting.reading.raw, 'booting');
  assert.equal(booting.reading.value, null);
  assert.equal(booting.telemetry[0].availability, 'missing');
});

test('switch power state is governed strictly by the switch entity even when companion telemetry is active', () => {
  const pc = binding({
    entity: 'switch.pc_power',
    telemetry_entities: ['sensor.pc_cpu'],
  });

  const state = describeBindingState(pc, {
    'switch.pc_power': { entity_id: 'switch.pc_power', state: 'off', attributes: {} },
    'sensor.pc_cpu': { entity_id: 'sensor.pc_cpu', state: '42', attributes: { unit_of_measurement: '%' } },
  });

  assert.equal(state.kind, 'switch');
  assert.equal(state.on, false);
  assert.equal(state.active, false);
  assert.equal(state.telemetry[0].value, 42);
});

test('resolveBindingAction enforces explicit turn_on/turn_off, offline blocking, and default switch confirmation', () => {
  const lamp = binding({ entity: 'light.desk' });
  const turnOn = resolveBindingAction(lamp, {
    'light.desk': { entity_id: 'light.desk', state: 'off', attributes: {} },
  });
  assert.deepEqual(turnOn, {
    kind: 'call-service',
    domain: 'light',
    service: 'turn_on',
    target: { entity_id: 'light.desk' },
    intent: 'turn_on',
    confirm: false,
  });

  const offline = resolveBindingAction(lamp, {
    'light.desk': { entity_id: 'light.desk', state: 'unavailable', attributes: {} },
  });
  assert.deepEqual(offline, { kind: 'disabled', reason: 'unavailable' });

  const missing = resolveBindingAction(lamp, {});
  assert.deepEqual(missing, { kind: 'disabled', reason: 'missing' });

  const pcSwitch = binding({ entity: 'switch.pc_power' });
  const pcOff = resolveBindingAction(pcSwitch, {
    'switch.pc_power': { entity_id: 'switch.pc_power', state: 'on', attributes: {} },
  });
  assert.deepEqual(pcOff, {
    kind: 'call-service',
    domain: 'switch',
    service: 'turn_off',
    target: { entity_id: 'switch.pc_power' },
    intent: 'turn_off',
    confirm: true,
  });

  const diffuserSwitch = binding({ entity: 'switch.diffuser', confirm_control: false });
  const diffuserOn = resolveBindingAction(diffuserSwitch, {
    'switch.diffuser': { entity_id: 'switch.diffuser', state: 'off', attributes: {} },
  });
  assert.equal(diffuserOn.kind, 'call-service');
  if (diffuserOn.kind === 'call-service') {
    assert.equal(diffuserOn.confirm, false);
  }

  const customToggle = binding({
    entity: 'switch.pc_power',
    tap_action: 'call-service',
    service: 'homeassistant.toggle',
  });
  const expanded = resolveBindingAction(customToggle, {
    'switch.pc_power': { entity_id: 'switch.pc_power', state: 'off', attributes: {} },
  });
  assert.deepEqual(expanded, {
    kind: 'call-service',
    domain: 'switch',
    service: 'turn_on',
    target: { entity_id: 'switch.pc_power' },
    intent: 'turn_on',
    confirm: true,
  });

  const climateBinding = binding({ entity: 'climate.living_ac' });
  assert.deepEqual(
    resolveBindingAction(climateBinding, {
      'climate.living_ac': {
        entity_id: 'climate.living_ac',
        state: 'off',
        attributes: { supported_features: 425 },
      },
    }),
    {
      kind: 'call-service',
      domain: 'climate',
      service: 'turn_on',
      target: { entity_id: 'climate.living_ac' },
      intent: 'turn_on',
      confirm: false,
    },
  );
  assert.deepEqual(
    resolveBindingAction(climateBinding, {
      'climate.living_ac': {
        entity_id: 'climate.living_ac',
        state: 'cool',
        attributes: { supported_features: 425 },
      },
    }),
    {
      kind: 'call-service',
      domain: 'climate',
      service: 'turn_off',
      target: { entity_id: 'climate.living_ac' },
      intent: 'turn_off',
      confirm: false,
    },
  );
  // Climate device lacking TURN_ON (bit 256) falls back cleanly to more-info when off
  assert.deepEqual(
    resolveBindingAction(climateBinding, {
      'climate.living_ac': {
        entity_id: 'climate.living_ac',
        state: 'off',
        attributes: { supported_features: 1 },
      },
    }),
    { kind: 'more-info', entityId: 'climate.living_ac' },
  );

  const customVacuum = binding({
    entity: 'vacuum.mijia',
    tap_action: 'call-service',
    service: 'vacuum.start',
    service_data: { segment: 'living_room' },
  });
  assert.deepEqual(
    resolveBindingAction(customVacuum, {
      'vacuum.mijia': { entity_id: 'vacuum.mijia', state: 'docked', attributes: {} },
    }),
    {
      kind: 'call-service',
      domain: 'vacuum',
      service: 'start',
      target: { entity_id: 'vacuum.mijia' },
      serviceData: { segment: 'living_room' },
      intent: 'custom',
      confirm: false,
    },
  );
});

test('createOptimisticSnapshot and doesRealStateMatchOptimistic handle power domains, rapid toggles, and climate mode restoration', () => {
  const lampBinding = binding({ entity: 'light.desk' });
  const lampOff = { entity_id: 'light.desk', state: 'off', attributes: { brightness: 200 } };
  const turnOn = resolveBindingAction(lampBinding, { 'light.desk': lampOff });
  const optOn = createOptimisticSnapshot(lampOff, turnOn);
  assert.equal(optOn?.state, 'on');
  assert.equal(doesRealStateMatchOptimistic({ entity_id: 'light.desk', state: 'on', attributes: {} }, optOn!), true);
  assert.equal(doesRealStateMatchOptimistic(lampOff, optOn!), false);

  // Rapid second tap against optimistic state resolves turn_off instead of repeating turn_on
  const turnOff = resolveBindingAction(lampBinding, { 'light.desk': optOn! });
  assert.equal(turnOff.kind, 'call-service');
  assert.equal(turnOff.service, 'turn_off');
  const optOff = createOptimisticSnapshot(optOn!, turnOff);
  assert.equal(optOff?.state, 'off');

  // Climate turn_on matches any real non-off HVAC mode restored by the hardware
  const acBinding = binding({ entity: 'climate.bedroom' });
  const acOff = {
    entity_id: 'climate.bedroom',
    state: 'off',
    attributes: { supported_features: 425, hvac_modes: ['auto', 'cool', 'heat', 'off'] },
  };
  const acOnAction = resolveBindingAction(acBinding, { 'climate.bedroom': acOff });
  const acOptOn = createOptimisticSnapshot(acOff, acOnAction);
  assert.equal(acOptOn?.state, 'auto');
  assert.equal(
    doesRealStateMatchOptimistic(
      { entity_id: 'climate.bedroom', state: 'cool', attributes: { hvac_action: 'cooling' } },
      acOptOn!,
    ),
    true,
  );
  assert.equal(doesRealStateMatchOptimistic(acOff, acOptOn!), false);

  // Custom non-power actions do not fabricate optimistic snapshots
  const customVacuum = binding({
    entity: 'vacuum.mijia',
    tap_action: 'call-service',
    service: 'vacuum.start',
  });
  const vacAction = resolveBindingAction(customVacuum, {
    'vacuum.mijia': { entity_id: 'vacuum.mijia', state: 'docked', attributes: {} },
  });
  assert.equal(
    createOptimisticSnapshot({ entity_id: 'vacuum.mijia', state: 'docked', attributes: {} }, vacAction),
    null,
  );
});

test('doesRealStateMatchOptimistic enforces patched attribute agreement and exact climate mode when requested', () => {
  const optimisticLamp = {
    entity_id: 'light.desk',
    state: 'on',
    attributes: { brightness: 204, color_temp_kelvin: 3200 },
  };
  // Stale brightness=10 on an already-on lamp must NOT prematurely clear the optimistic slider state
  assert.equal(
    doesRealStateMatchOptimistic(
      { entity_id: 'light.desk', state: 'on', attributes: { brightness: 10, color_temp_kelvin: 3200 } },
      optimisticLamp,
      { exactState: true, patchedAttributes: { brightness: 204, color_temp_kelvin: 3200 } },
    ),
    false,
  );
  // Quantized brightness/kelvin within hardware rounding tolerance matches cleanly
  assert.equal(
    doesRealStateMatchOptimistic(
      { entity_id: 'light.desk', state: 'on', attributes: { brightness: 203, color_temp_kelvin: 3250 } },
      optimisticLamp,
      { exactState: true, patchedAttributes: { brightness: 204, color_temp_kelvin: 3200 } },
    ),
    true,
  );

  const optimisticHeat = {
    entity_id: 'climate.living_ac',
    state: 'heat',
    attributes: { temperature: 24 },
  };
  assert.equal(
    doesRealStateMatchOptimistic(
      { entity_id: 'climate.living_ac', state: 'cool', attributes: { temperature: 24 } },
      optimisticHeat,
      { exactState: true, patchedAttributes: { temperature: 24 } },
    ),
    false,
  );
  assert.equal(
    doesRealStateMatchOptimistic(
      { entity_id: 'climate.living_ac', state: 'heat', attributes: { temperature: 24 } },
      optimisticHeat,
      { exactState: true, patchedAttributes: { temperature: 24 } },
    ),
    true,
  );
  // A 0.5°C step (22 -> 22.5) must NOT treat stale 22 as confirmed
  assert.equal(
    doesRealStateMatchOptimistic(
      { entity_id: 'climate.living_ac', state: 'heat', attributes: { temperature: 22 } },
      { entity_id: 'climate.living_ac', state: 'heat', attributes: { temperature: 22.5 } },
      { exactState: true, patchedAttributes: { temperature: 22.5 } },
    ),
    false,
  );
});

test('describeBindingState resolves active Music Assistant player_entity and prefers entity_picture_local proxy URL', () => {
  const homepod = {
    id: 'homepod',
    object: 'HomePod',
    entity: 'media_player.speaker_airplay',
    name: 'HomePod mini',
    music_assistant: {
      config_entry_id: 'entry_1',
      player_entity: 'media_player.ma_living',
      limit: 12,
    },
  };
  const state = describeBindingState(homepod, {
    'media_player.speaker_airplay': {
      entity_id: 'media_player.speaker_airplay',
      state: 'off',
      attributes: {},
    },
    'media_player.ma_living': {
      entity_id: 'media_player.ma_living',
      state: 'playing',
      attributes: {
        media_title: '戦い',
        media_artist: 'Yoshiaki Fujisawa',
        volume_level: 0.55,
        entity_picture: 'http://192.168.31.65:8095/imageproxy/private.jpg',
        entity_picture_local: '/api/media_player_proxy/media_player.ma_living?token=abc',
      },
    },
  });

  assert.equal(state.kind, 'media_player');
  if (state.kind === 'media_player') {
    assert.equal(state.entityId, 'media_player.ma_living');
    assert.equal(state.playbackState, 'playing');
    assert.equal(state.on, true);
    assert.equal(state.active, true);
    assert.equal(state.mediaTitle, '戦い');
    assert.equal(state.entityPicture, '/api/media_player_proxy/media_player.ma_living?token=abc');
  }
});

test('doesRealStateMatchOptimistic confirms media_player playback on playing or buffering without requiring album title to match track title', () => {
  const optimistic = {
    entity_id: 'media_player.living_homepod',
    state: 'playing',
    attributes: {
      media_title: 'Blue Avenue',
      media_artist: '花澤香菜',
    },
  };

  assert.equal(
    doesRealStateMatchOptimistic(
      {
        entity_id: 'media_player.living_homepod',
        state: 'playing',
        attributes: {
          media_title: 'ほほ笑みモード',
          media_artist: '花澤香菜',
        },
      },
      optimistic,
      { exactState: true },
    ),
    true,
  );

  assert.equal(
    doesRealStateMatchOptimistic(
      {
        entity_id: 'media_player.living_homepod',
        state: 'buffering',
        attributes: {
          media_title: 'ほほ笑みモード',
        },
      },
      optimistic,
      { exactState: true },
    ),
    true,
  );

  assert.equal(
    doesRealStateMatchOptimistic(
      {
        entity_id: 'media_player.living_homepod',
        state: 'paused',
        attributes: {
          media_title: 'ほほ笑みモード',
        },
      },
      optimistic,
      { exactState: true },
    ),
    false,
  );
});
