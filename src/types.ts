export type FloorMaterialKind =
  | 'oak'
  | 'walnut'
  | 'tile'
  | 'balcony_tile'
  | 'slate'
  | 'tatami'
  | 'concrete';

export type WallStyle = 'solid' | 'glass' | 'railing';

export type OpeningType = 'door' | 'window' | 'sliding_door' | 'arch';

export type DoorSwing = 'in-left' | 'in-right' | 'out-left' | 'out-right';

export interface MuseumInfo {
  brand?: string;
  model?: string;
  category?: string;
  price?: string;
  acquired?: string;
  comment?: string;
  url?: string;
  featured?: boolean;
}

export interface DoorPosterConfig {
  id?: string;
  name?: string;
  note?: string;
  side: 'front' | 'back';
  image_url?: string;
  width?: number;
  height?: number;
  y?: number;
  color?: string;
  accent_color?: string;
  museum?: MuseumInfo;
}

export interface WallOpening {
  type: OpeningType;
  /** Distance from (x1, z1) to opening center, in meters */
  offset: number;
  width: number;
  height?: number;
  /** Bottom sill height from floor, in meters (for windows) */
  sill?: number;
  swing?: DoorSwing;
  /** Render a white aluminum frosted-glass interior door (e.g. bathroom door) */
  frosted?: boolean;
  /** Optional custom paint hex color for non-frosted hinged door leaf */
  door_color?: string;
  /** Optional hanging tapestry scroll mounted directly on the hinged door leaf */
  poster?: DoorPosterConfig;
  /** Optional binary_sensor entity_id: opens 3D door when state is 'on' */
  entity?: string;
}

export interface RoomBounds {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface RoomConfig {
  id: string;
  name: string;
  area_sqm?: number;
  bounds: RoomBounds;
  /** Optional extra rectangular sub-zones for L-shaped rooms */
  extra_bounds?: RoomBounds[];
  floor: FloorMaterialKind;
  temperature_entity?: string;
  humidity_entity?: string;
  pm25_entity?: string;
  camera?: {
    target?: [number, number, number];
    offset?: [number, number, number];
  };
}

export interface WallConfig {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height?: number;
  thickness?: number;
  style?: WallStyle;
  openings?: WallOpening[];
}

export type FurnitureKind =
  | 'bed'
  | 'sofa'
  | 'coffee_table'
  | 'desk'
  | 'chair'
  | 'tv_console'
  | 'wardrobe'
  | 'open_wardrobe'
  | 'display_cabinet'
  | 'shoe_rack'
  | 'shelf'
  | 'nightstand'
  | 'rug'
  | 'plant'
  | 'pillow'
  | 'dakimakura'
  | 'blahaj'
  | 'plush'
  | 'storage_corner'
  | 'towel_rack'
  | 'vacuum_dock'
  | 'fridge'
  | 'washer'
  | 'drying_rack'
  | 'toilet'
  | 'vanity'
  | 'shower'
  | 'kitchen_counter'
  | 'curtain'
  | 'wall_poster'
  | 'console_xbox'
  | 'console_switch'
  | 'keyboard'
  | 'mouse'
  | 'power_bank'
  | 'charger'
  | 'scale'
  | 'box';

export interface FurnitureConfig {
  id: string;
  kind: FurnitureKind;
  name?: string;
  room?: string;
  x: number;
  z: number;
  y?: number;
  width: number;
  depth: number;
  height: number;
  /** Rotation in degrees around vertical Y axis */
  rotation?: number;
  color?: string;
  accent_color?: string;
  /** Optional custom image URL (e.g., for dakimakura print or wall poster art) */
  image_url?: string;
  /** Static open ratio (0..1) for parted curtains */
  open_ratio?: number;
  /** Explicit chair silhouette ('ergonomic' tall mesh chair vs 'swivel' white-frame curved mesh chair) */
  chair_style?: 'ergonomic' | 'swivel';
  /** Washing machine style ('front' front-load drum vs 'top' top-loading pulsator) */
  washer_style?: 'front' | 'top';
  /** Keyboard silhouette ('mechanical' tall Filco vs 'low_profile' ultra-slim Logitech MX Keys) */
  keyboard_style?: 'mechanical' | 'low_profile';
  /** Optional external link for product showcase popover */
  url?: string;
  /** Optional concise product spec chips shown in popover */
  specs?: string[];
  /** Optional museum archive metadata for 3D turntable showcase */
  museum?: MuseumInfo;
  /** Optional short caption/note shown in hover architectural tooltip */
  note?: string;
}

export type PixelSpritePreset =
  | 'cat_sleep'
  | 'shark_plush'
  | 'snorlax_plush'
  | 'marisa_plush'
  | 'turntable'
  | 'coffee_mug'
  | 'plant_pixel'
  | 'game_console'
  | 'pillow_cat'
  | 'custom';

export interface PixelSpriteConfig {
  id: string;
  name: string;
  x: number;
  z: number;
  y?: number;
  scale?: number;
  preset?: PixelSpritePreset;
  image_url?: string;
  note?: string;
  /** Optional cycling speech-bubble quotes displayed on tap */
  quotes?: string[];
}

export type DeviceKind =
  | 'donut_lamp'
  | 'desk_lamp'
  | 'monitor_bar'
  | 'ambient_lamp'
  | 'ceiling_light'
  | 'ac'
  | 'air_purifier'
  | 'fan'
  | 'humidifier'
  | 'diffuser'
  | 'pc'
  | 'raspberry_pi'
  | 'tv'
  | 'media_box'
  | 'speaker'
  | 'vacuum'
  | 'door_sensor'
  | 'sensor';

export interface DeviceConfig {
  id: string;
  entity: string;
  name: string;
  kind: DeviceKind;
  room?: string;
  x: number;
  z: number;
  y?: number;
  rotation?: number;
  scale?: number;
  color?: string;
  tap_action?: 'toggle' | 'more-info' | 'call-service';
  /** Explicitly require (or opt out of) modal confirmation before sending control commands. High-risk switch/pc default to true. */
  confirm_control?: boolean;
  service?: string;
  service_data?: Record<string, unknown>;
  linked_entities?: string[];
  /** Optional numeric load/utilization entity driving live RGB & exhaust fan speed (e.g. PC CPU %) */
  load_entity?: string;
  /** Skip baked-in keyboard & mouse inside `pc` when standalone clickable peripheral furniture items occupy the desk */
  hide_peripherals?: boolean;
  /** Optional home dock coordinates for patrolling robot vacuums */
  dock_x?: number;
  dock_z?: number;
  /** Optional external link for product showcase popover */
  url?: string;
  /** Optional concise product spec chips shown in popover */
  specs?: string[];
  /** Optional museum archive metadata for 3D turntable showcase */
  museum?: MuseumInfo;
  /** Optional short caption/note shown in hover architectural tooltip */
  note?: string;
}

export interface AlertRuleConfig {
  entity: string;
  label: string;
  state?: string;
  state_not?: string;
  above?: number;
  below?: number;
  /** How multiple conditions combine: 'all' (AND, default) or 'any' (OR). */
  match?: 'all' | 'any';
  severity?: 'info' | 'warn' | 'alert';
}

export interface QuickActionConfig {
  label: string;
  service: string;
  target?: Record<string, unknown>;
  data?: Record<string, unknown>;
  /** Require confirmation modal before triggering */
  confirm?: boolean;
}

export interface RemoteSensorItem {
  entity: string;
  label: string;
  unit?: string;
  warn_above?: number;
}

export interface RemoteSectionConfig {
  title: string;
  subtitle?: string;
  entities: RemoteSensorItem[];
}

export interface MachineItemConfig {
  name: string;
  subtitle?: string;
  state_entity: string;
  detail_entity?: string;
  switch_entity?: string;
}

export interface TraceUnderlayConfig {
  camera_entity?: string;
  image_url?: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  rotation?: number;
  opacity?: number;
}

export interface Home3DCardConfig {
  type?: string;
  /** Stable identifier used to strictly match this card in HA Lovelace saves and isolate local drafts. */
  layout_id?: string;
  title: string;
  subtitle?: string;
  height?: string;
  default_mode?: '3d' | '2d';
  theme_mode?: 'auto' | 'day' | 'night';
  /**
   * Compass heading of True North on the floorplan, in degrees clockwise from -Z (top of plan).
   * 0 = top (-Z) is North; 90 = right (+X) is North; 180 = bottom (+Z) is North; 270 = left (-X) is North.
   */
  north_angle?: number;
  /** Optional base interior wall paint hex color (default '#D1B793'; personal '#CBAA7D'). */
  wall_color?: string;
  /** Whether to show the manual time-scrubber & weather preview toggle in the dock (default: false, strictly real-time). */
  show_time_scrubber?: boolean;
  /** Read-only showcase / blog-embed mode: hides editor and disables all HA service mutations. */
  readonly?: boolean;
  /** Whether to show the status drawer toggle & drawer (default: true). */
  show_drawer?: boolean;
  /** Optional sanitized JSON snapshot URL for read-only embeds to fetch live states without HA auth. */
  snapshot_url?: string;
  /** Optional polling interval in ms for snapshot_url (default: 60000). */
  poll_interval_ms?: number;
  /** Optional curated postcard camera presets */
  presets?: Array<{
    id: string;
    name: string;
    target: [number, number, number];
    offset: [number, number, number];
    room?: string;
  }>;
  /** Whether to show the minimalist resident status figurine (default: true). */
  show_avatar?: boolean;
  /** Allow local-only lighting/weather sandbox play in readonly blog embeds (default: true). */
  allow_sandbox?: boolean;
  weather_entity?: string;
  sun_entity?: string;
  person_entity?: string;
  lunar_entity?: string;
  alerts?: AlertRuleConfig[];
  quick_actions?: QuickActionConfig[];
  remote_sections?: RemoteSectionConfig[];
  machines?: MachineItemConfig[];
  trace_underlay?: TraceUnderlayConfig;
  rooms: RoomConfig[];
  walls: WallConfig[];
  furniture: FurnitureConfig[];
  sprites?: PixelSpriteConfig[];
  devices: DeviceConfig[];
}

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
  last_updated?: string;
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  callService(
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
    target?: Record<string, unknown>,
  ): Promise<unknown>;
  callWS?<T = unknown>(msg: Record<string, unknown>): Promise<T>;
  themes?: { darkMode?: boolean };
  hassUrl?(path?: string): string;
}

export type SelectedItemRef =
  | { category: 'furniture'; id: string }
  | { category: 'device'; id: string }
  | { category: 'sprite'; id: string }
  | { category: 'room'; id: string }
  | { category: 'wall'; id: string };
