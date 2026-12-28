import { parseDioramaConfig, type DioramaConfig } from '../schema/diorama.ts';
import type { EntityStateMap } from '../state/entity-state.ts';

/**
 * Public Sample Diorama backed by Blender-generated `public/sample/studio.glb`
 * (assembled with CC0 1.0 Poly Haven furniture models and PBR textures).
 */
export const SAMPLE_STUDIO_DIORAMA: DioramaConfig = parseDioramaConfig({
  model: '/sample/studio.glb',
  north_angle: 0,
  environment: {
    sun_entity: 'sun.sun',
    weather_entity: 'weather.sample_studio',
    person_entity: 'person.sample_resident',
  },
  rooms: [
    {
      id: 'lounge',
      name: '客厅',
      object: 'Room_Lounge',
      azimuth: 34,
      polar: 50,
    },
    {
      id: 'sleep',
      name: '卧室',
      object: 'Room_Sleep',
      azimuth: 46,
      polar: 48,
    },
    {
      id: 'study',
      name: '书房',
      object: 'Room_Study',
      azimuth: 24,
      polar: 46,
    },
  ],
  bindings: [
    {
      id: 'desk_lamp',
      object: 'Lamp_Desk',
      entity: 'light.sample_desk_lamp',
      name: '书桌台灯',
      room: 'study',
      brand: 'Atelier',
      model: 'Brass Task 01',
      note: '晚上写代码时开到 2900 K 暖光最舒服，亮度 75% 刚好照亮桌面又不刺眼。',
    },
    {
      id: 'floor_lamp',
      object: 'Lamp_Floor',
      entity: 'light.sample_floor_lamp',
      name: '沙发落地灯',
      room: 'lounge',
      brand: 'Nordic Studio',
      model: 'Arc Shade',
      note: '窝在沙发看书时的角落主灯，支持无级调光与暖白氛围色。',
    },
    {
      id: 'wall_sconce',
      object: 'Lamp_Wall',
      entity: 'light.sample_wall_sconce',
      name: '西墙氛围壁灯',
      room: 'sleep',
      note: '睡前作为低照度夜灯使用，柔和洗亮西侧白墙。',
    },
    {
      id: 'ac',
      object: 'AC_Living',
      entity: 'climate.sample_ac',
      name: '客厅空调',
      room: 'study',
      brand: 'Mijia',
      model: 'Fresh Air 1.5P',
      note: '西晒下午设定 25 °C 自动风速，15 分钟即可降到舒适温度。',
    },
    {
      id: 'purifier',
      object: 'Purifier_Corner',
      entity: 'fan.sample_purifier',
      name: '空气净化器',
      room: 'study',
      note: '常年开自动挡，几乎听不到风噪。',
    },
    {
      id: 'workstation',
      object: 'Mon_Screen',
      entity: 'switch.sample_workstation',
      name: '电脑工位插座',
      room: 'study',
      tap_action: 'animate',
      interaction: 'pulse',
      telemetry_entities: ['sensor.sample_workstation_power'],
      note: '日常开发与 3D 建模主力工位，通过计量插座监测实时功耗，防止误触断电。',
    },
    {
      id: 'entry_door',
      object: 'Door_Entry',
      entity: 'binary_sensor.sample_entry_door',
      name: '入户门',
      room: 'study',
      tap_action: 'animate',
      interaction: 'knock',
      note: '门磁联动回家自动开灯。',
    },
  ],
  exhibits: [
    {
      id: 'sample_sofa',
      object: 'Sofa_Lounge',
      name: '布艺双人沙发',
      room: 'lounge',
      category: '家具',
      brand: 'Koto',
      model: 'Linen 2S',
      interaction: 'memory_foam',
      note: '午后晒着西窗斜阳窝在这里打盹或看书，坐垫回弹偏软，是整个工作室最让人不想起身的位置。',
    },
    {
      id: 'sample_bed',
      object: 'Bed_Main',
      name: '实木单人床',
      room: 'sleep',
      category: '家具',
      interaction: 'sleepy_pillow',
      quotes: ['z Z Z… 再躺五分钟就好…', '今天也是好梦相伴 ☆'],
      note: '配了支数偏高的水洗棉四件套，窗边夜灯打开时特别有安全感。',
    },
    {
      id: 'sample_chair',
      object: 'Study_Chair',
      name: '书房旋转椅',
      room: 'study',
      category: '桌搭',
      interaction: 'spin',
      note: '写完一个棘手的 PR 时喜欢转一圈放松一下。',
    },
    {
      id: 'sample_plant',
      object: 'Plant_Corner',
      name: '窗角琴叶榕',
      room: 'lounge',
      category: '绿植',
      interaction: 'pulse',
      note: '靠着西窗散射光长得格外茂盛，每周日浇一次水。',
    },
  ],
});

export function createSampleStudioStates(preset: 'day' | 'golden' | 'night' = 'day'): EntityStateMap {
  const lightsOn = preset !== 'day';
  // Daylight angled from West-North-West (azimuth 285°, elevation 34°) shines directly through the West mullioned window.
  const sunAttrs =
    preset === 'day'
      ? { elevation: 34, azimuth: 285 }
      : preset === 'golden'
        ? { elevation: 10, azimuth: 268 }
        : { elevation: -24, azimuth: 215 };

  return {
    'sun.sun': {
      entity_id: 'sun.sun',
      state: preset === 'night' ? 'below_horizon' : 'above_horizon',
      attributes: sunAttrs,
    },
    'weather.sample_studio': {
      entity_id: 'weather.sample_studio',
      state: preset === 'night' ? 'clear-night' : 'sunny',
      attributes: {
        temperature: preset === 'night' ? 19.4 : 24.2,
        temperature_unit: '°C',
        humidity: preset === 'night' ? 58 : 48,
      },
    },
    'person.sample_resident': {
      entity_id: 'person.sample_resident',
      state: 'home',
      attributes: { friendly_name: 'Resident' },
    },
    'light.sample_desk_lamp': {
      entity_id: 'light.sample_desk_lamp',
      state: lightsOn ? 'on' : 'off',
      attributes: {
        brightness: 210,
        color_temp_kelvin: 2900,
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 6500,
        supported_color_modes: ['color_temp', 'rgb'],
      },
    },
    'light.sample_floor_lamp': {
      entity_id: 'light.sample_floor_lamp',
      state: lightsOn ? 'on' : 'off',
      attributes: {
        brightness: 245,
        color_temp_kelvin: 2700,
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 6000,
        supported_color_modes: ['color_temp', 'rgb'],
      },
    },
    'light.sample_wall_sconce': {
      entity_id: 'light.sample_wall_sconce',
      state: lightsOn ? 'on' : 'off',
      attributes: {
        brightness: 195,
        color_temp_kelvin: 2800,
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 5500,
        supported_color_modes: ['color_temp'],
      },
    },
    'climate.sample_ac': {
      entity_id: 'climate.sample_ac',
      state: 'cool',
      attributes: {
        hvac_action: 'cooling',
        hvac_modes: ['auto', 'cool', 'dry', 'heat', 'fan_only', 'off'],
        fan_modes: ['自动', '低', '中', '高'],
        fan_mode: '自动',
        min_temp: 16,
        max_temp: 30,
        temperature: 25,
        current_temperature: 26.2,
        temperature_unit: '°C',
      },
    },
    'fan.sample_purifier': {
      entity_id: 'fan.sample_purifier',
      state: 'on',
      attributes: {
        percentage: 60,
        preset_modes: ['自动', '睡眠', '强力'],
        preset_mode: '自动',
      },
    },
    'switch.sample_workstation': {
      entity_id: 'switch.sample_workstation',
      state: 'on',
      attributes: {},
    },
    'sensor.sample_workstation_power': {
      entity_id: 'sensor.sample_workstation_power',
      state: '128',
      attributes: { unit_of_measurement: 'W' },
    },
    'binary_sensor.sample_entry_door': {
      entity_id: 'binary_sensor.sample_entry_door',
      state: 'off',
      attributes: { device_class: 'door' },
    },
  };
}
