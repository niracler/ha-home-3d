import test from 'node:test';
import assert from 'node:assert/strict';
import type { DeviceConfig, HassEntity } from '../src/types.ts';
import {
  describeDeviceState,
  evaluateAlertRule,
  normalizeTempToCelsius,
  parseFiniteNumber,
  resolveDeviceAction,
} from '../src/state/entity-state.ts';

test('parseFiniteNumber supports unit-suffixed strings and rejects unavailable states', () => {
  assert.equal(parseFiniteNumber('10%'), 10);
  assert.equal(parseFiniteNumber('48.7°C'), 48.7);
  assert.equal(parseFiniteNumber('23.5'), 23.5);
  assert.equal(parseFiniteNumber('unavailable'), null);
  assert.equal(parseFiniteNumber('unknown'), null);
  assert.equal(parseFiniteNumber(''), null);
});

test('normalizeTempToCelsius converts Fahrenheit accurately', () => {
  assert.equal(Number(normalizeTempToCelsius(68, '°F').toFixed(1)), 20.0);
  assert.equal(normalizeTempToCelsius(24.5, '°C'), 24.5);
});

test('raspberry_pi parses telemetry and never misreports unparseable available sensors as offline', () => {
  const pi: DeviceConfig = {
    id: 'rpi',
    name: 'Raspberry Pi 4B',
    kind: 'raspberry_pi',
    entity: 'sensor.pi_cpu',
    linked_entities: ['sensor.pi_temp'],
    x: 1,
    z: 1,
  };
  const liveStates: Record<string, HassEntity> = {
    'sensor.pi_cpu': { entity_id: 'sensor.pi_cpu', state: '10', attributes: { unit_of_measurement: '%' } },
    'sensor.pi_temp': { entity_id: 'sensor.pi_temp', state: '48.7', attributes: { unit_of_measurement: '°C' } },
  };
  const liveSummary = describeDeviceState(pi, liveStates);
  assert.equal(liveSummary.available, true);
  assert.equal(liveSummary.label, 'CPU 10% · 48.7°C');

  const fahrenheitStates: Record<string, HassEntity> = {
    'sensor.pi_cpu': { entity_id: 'sensor.pi_cpu', state: '10', attributes: { unit_of_measurement: '%' } },
    'sensor.pi_temp': { entity_id: 'sensor.pi_temp', state: '100', attributes: { unit_of_measurement: '°F' } },
  };
  const fSummary = describeDeviceState(pi, fahrenheitStates);
  assert.equal(fSummary.available, true);
  assert.equal(fSummary.label, 'CPU 10% · 37.8°C');
  assert.equal(fSummary.tone, 'green');

  const unparseable: Record<string, HassEntity> = {
    'sensor.pi_cpu': { entity_id: 'sensor.pi_cpu', state: 'booting', attributes: {} },
  };
  const bootingSummary = describeDeviceState(pi, unparseable);
  assert.equal(bootingSummary.available, true);
  assert.equal(bootingSummary.label, '暂无读数');
});

test('resolveDeviceAction emits explicit turn_on/turn_off, blocks offline entities, and guards PC/switch', () => {
  const lamp: DeviceConfig = {
    id: 'lamp',
    name: 'Desk Lamp',
    kind: 'desk_lamp',
    entity: 'light.desk',
    x: 1,
    z: 1,
  };
  const onAction = resolveDeviceAction(lamp, {
    'light.desk': { entity_id: 'light.desk', state: 'off', attributes: {} },
  });
  assert.equal(onAction.kind, 'service');
  if (onAction.kind === 'service') {
    assert.equal(onAction.service, 'turn_on');
    assert.equal(onAction.confirm, false);
  }

  const offlineAction = resolveDeviceAction(lamp, {
    'light.desk': { entity_id: 'light.desk', state: 'unavailable', attributes: {} },
  });
  assert.equal(offlineAction.kind, 'disabled');

  const pc: DeviceConfig = {
    id: 'pc',
    name: 'Desktop PC',
    kind: 'pc',
    entity: 'switch.pc_power',
    x: 1,
    z: 1,
  };
  const pcOff = resolveDeviceAction(pc, {
    'switch.pc_power': { entity_id: 'switch.pc_power', state: 'on', attributes: {} },
  });
  assert.equal(pcOff.kind, 'service');
  if (pcOff.kind === 'service') {
    assert.equal(pcOff.service, 'turn_off');
    assert.equal(pcOff.confirm, true);
  }

  const customToggleLamp: DeviceConfig = {
    ...lamp,
    tap_action: 'call-service',
    service: 'light.toggle',
  };
  const explicitOff = resolveDeviceAction(customToggleLamp, {
    'light.desk': { entity_id: 'light.desk', state: 'on', attributes: {} },
  });
  assert.equal(explicitOff.kind, 'service');
  if (explicitOff.kind === 'service') {
    assert.equal(explicitOff.domain, 'light');
    assert.equal(explicitOff.service, 'turn_off');
    assert.equal(explicitOff.isTurnOn, false);
  }

  const homeassistantToggleSwitch: DeviceConfig = {
    ...pc,
    tap_action: 'call-service',
    service: 'homeassistant.toggle',
  };
  const explicitSwitchOn = resolveDeviceAction(homeassistantToggleSwitch, {
    'switch.pc_power': { entity_id: 'switch.pc_power', state: 'off', attributes: {} },
  });
  assert.equal(explicitSwitchOn.kind, 'service');
  if (explicitSwitchOn.kind === 'service') {
    assert.equal(explicitSwitchOn.domain, 'switch');
    assert.equal(explicitSwitchOn.service, 'turn_on');
    assert.equal(explicitSwitchOn.confirm, true);
  }

  const unsupportedToggle: DeviceConfig = {
    id: 'ac',
    name: 'AC',
    kind: 'ac',
    entity: 'climate.living_ac',
    tap_action: 'call-service',
    service: 'climate.toggle',
    x: 1,
    z: 1,
  };
  const rejectedToggle = resolveDeviceAction(unsupportedToggle, {
    'climate.living_ac': { entity_id: 'climate.living_ac', state: 'cool', attributes: {} },
  });
  assert.equal(rejectedToggle.kind, 'more-info');
});

test('evaluateAlertRule uses inclusive threshold boundaries', () => {
  const res = evaluateAlertRule(
    { entity: 'sensor.co2', above: 1000, label: 'CO2 {state}' },
    { 'sensor.co2': { entity_id: 'sensor.co2', state: '1000', attributes: { unit_of_measurement: 'ppm' } } },
  );
  assert.equal(res.triggered, true);
  assert.equal(res.text, 'CO2 1000 ppm');
});
