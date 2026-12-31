/**
 * Public entry for the Hakoniwa Home Assistant card bundle.
 */
export const CARD_TAG = 'hakoniwa-card';

export {
  deviceBindingSchema,
  dioramaConfigSchema,
  entityIdSchema,
  environmentSchema,
  hakoniwaCardConfigSchema,
  mediaPresetSchema,
  parseCardConfig,
  parseDioramaConfig,
  roomConfigSchema,
  serviceNameSchema,
  tapActionSchema,
  type DeviceBindingConfig,
  type DeviceBindingConfigInput,
  type DioramaConfig,
  type DioramaConfigInput,
  type EnvironmentConfig,
  type HakoniwaCardConfig,
  type HakoniwaCardConfigInput,
  type MediaPresetConfig,
  type MediaPresetConfigInput,
  type RoomConfig,
  type RoomConfigInput,
  type TapAction,
} from './schema/diorama.ts';

export {
  describeBindingState,
  getEntityAvailability,
  getEntityDomain,
  isEntityAvailable,
  isTemperatureUnit,
  normalizeTemperatureToCelsius,
  parseNumericValue,
  parseTelemetryReadings,
  requiresControlConfirmation,
  resolveBindingAction,
  type BindingAction,
  type BindingState,
  type CoverState,
  type EntityAvailability,
  type EntityStateMap,
  type EntityStateSnapshot,
  type HumidifierAction,
  type HvacVisualAction,
  type MediaPlaybackState,
  type TelemetryReading,
  type TemperatureValue,
  type VacuumState,
} from './state/entity-state.ts';

export {
  DEFAULT_CUTAWAY_HEIGHT,
  computeOrthoHalfHeight,
  computePerspectiveFitDistance,
  evaluateCutawayStates,
  inferWallOutwardNormal,
  stepWallOpenness,
  type CutawayWallDescriptor,
  type ViewportMode,
} from './scene/cutaway-math.ts';

export {
  computeSunLighting,
  extractSunPosition,
  kelvinToHex,
  solarToWorldDirection,
  type DaylightPhase,
  type SunLightingPlan,
  type SunOverride,
} from './scene/lighting.ts';

export {
  HakoniwaSceneEngine,
  type DioramaLoadProgress,
  type LoadedDioramaInfo,
  type ProjectedBindingMarker,
  type SceneEngineCallbacks,
  type SceneEngineOptions,
} from './scene/engine.ts';

export {
  formatActionFeedback,
  formatBindingStatus,
  formatConfirmPrompt,
  formatEnvironmentSummary,
  formatModelLoadProgress,
  formatTelemetryLine,
  groupBindingsByRoom,
  isNightSurface,
  summarizeLiveBindings,
  type EnvironmentSummary,
  type FormattedBindingStatus,
  type FormattedLoadProgress,
  type IndicatorTone,
  type LiveBindingOverview,
  type RoomBindingGroup,
} from './ui/format.ts';

export {
  EntityServiceQueue,
  type ServiceCallCommand,
  type ServiceCaller,
} from './ui/service-queue.ts';

export {
  HAKONIWA_CARD_TAG,
  HakoniwaCardElement,
  registerHakoniwaCard,
  type HomeAssistantLike,
} from './ui/hakoniwa-card.ts';

import { registerHakoniwaCard } from './ui/hakoniwa-card.ts';

registerHakoniwaCard();
