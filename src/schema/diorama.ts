import { z } from 'zod';

const ENTITY_ID_RE = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const SERVICE_NAME_RE = /^[a-z0-9_]+\.[a-z0-9_]+$/;

export const entityIdSchema = z
  .string()
  .trim()
  .regex(ENTITY_ID_RE, 'Expected Home Assistant entity_id in "<domain>.<object_id>" format')
  .meta({
    description: 'Home Assistant entity_id in "<domain>.<object_id>" format.',
  });

export const serviceNameSchema = z
  .string()
  .trim()
  .regex(SERVICE_NAME_RE, 'Expected Home Assistant service in "<domain>.<service>" format')
  .meta({
    description: 'Home Assistant service name in "<domain>.<service>" format.',
    examples: ['light.turn_on', 'vacuum.start'],
  });

export const tapActionSchema = z.enum(['toggle', 'more-info', 'call-service', 'animate']).meta({
  description: 'Interaction behavior when the bound 3D node is single-tapped.',
});

export const interactionEffectSchema = z
  .enum([
    'none',
    'pulse',
    'spin',
    'blink',
    'waves',
    'knock',
    'marisa',
    'shark_wiggle',
    'sleepy_pillow',
    'scroll_chess',
    'scroll_starlight',
    'scroll_cat',
    'switch_dock',
    'key_wave',
    'mouse_glide',
    'mag_snap',
    'fridge_peek',
    'steam_puff',
    'washer_bubbles',
    'memory_foam',
  ])
  .meta({
    description: 'Named procedural 3D micro-animation played when this object is tapped.',
  });

export const quickActionSchema = z
  .object({
    label: z.string().trim().min(1).meta({
      description: 'Short action button label displayed inside the Inspector Sheet.',
    }),
    service: serviceNameSchema,
    entity_id: entityIdSchema.optional().meta({
      description: 'Optional target entity_id passed to the service call.',
    }),
    service_data: z.record(z.string(), z.unknown()).optional().meta({
      description: 'Optional extra payload fields merged into the service call.',
    }),
  })
  .strict()
  .meta({
    title: 'QuickActionConfig',
    description: 'Scripted one-tap action exposed inside a device Inspector Sheet.',
  });

export const musicAssistantConfigSchema = z
  .object({
    config_entry_id: z.string().trim().min(1).optional().meta({
      description: 'Optional Music Assistant config entry id used when querying the library.',
    }),
    player_entity: entityIdSchema.optional().meta({
      description: 'Music Assistant media_player entity targeted by music_assistant.play_media.',
    }),
    limit: z.number().int().min(1).max(36).default(18).meta({
      description: 'Maximum number of library playlists displayed in the turntable cover wall.',
    }),
  })
  .strict()
  .meta({
    title: 'MusicAssistantConfig',
    description: 'Optional Music Assistant library integration for a speaker binding.',
  });

export const mediaPresetSchema = z
  .object({
    id: z.string().trim().min(1).meta({
      description: 'Media content identifier passed as media_content_id to media_player.play_media.',
    }),
    title: z.string().trim().min(1).meta({
      description: 'Display title shown in the turntable cover wall.',
    }),
    artist: z.string().trim().min(1).optional().meta({
      description: 'Optional artist or subtitle associated with this media preset.',
    }),
    artwork: z.string().trim().min(1).optional().meta({
      description: 'Optional public HTTPS or relative cover artwork URL.',
    }),
    media_type: z.string().trim().min(1).default('music').meta({
      description:
        'Home Assistant media_content_type passed to media_player.play_media (e.g. "music", "playlist", "album").',
    }),
  })
  .strict()
  .meta({
    title: 'MediaPresetConfig',
    description: 'Static playable media preset shown on a speaker turntable cover wall.',
  });

export const environmentSchema = z
  .object({
    sun_entity: entityIdSchema.optional().meta({
      description: 'Sun entity driving astronomical lighting.',
      examples: ['sun.sun'],
    }),
    weather_entity: entityIdSchema.optional().meta({
      description: 'Weather entity driving ambient atmosphere.',
      examples: ['weather.home'],
    }),
    person_entity: entityIdSchema.optional().meta({
      description: 'Resident presence entity indicating home/away occupancy.',
      examples: ['person.resident'],
    }),
  })
  .strict()
  .meta({
    title: 'EnvironmentConfig',
    description: 'Global external entities driving diorama lighting, atmosphere, and occupancy.',
  });

export const roomConfigSchema = z
  .object({
    id: z.string().trim().min(1).meta({
      description: 'Unique identifier for this Room within a Diorama.',
    }),
    name: z.string().trim().min(1).meta({
      description: 'Human-readable Room name shown in the Control Dock and Status Drawer.',
    }),
    object: z.string().trim().min(1).meta({
      description: 'Exact named 3D node in the glTF Model Asset defining this Room’s spatial bounds.',
    }),
    azimuth: z.number().min(-360).max(360).optional().meta({
      description: 'Optional 3D camera azimuth override in degrees when focusing this Room.',
    }),
    polar: z.number().min(8).max(82).optional().meta({
      description: 'Optional 3D camera polar angle override in degrees (8-82) when focusing this Room.',
    }),
    distance_scale: z.number().min(1).max(6).optional().meta({
      description: 'Optional camera framing margin multiplier when focusing this Room.',
    }),
    illuminance_entity: entityIdSchema.optional().meta({
      description:
        'Optional illuminance sensor entity (continuous lx or enum/binary light level) modulating this Room’s daytime natural light.',
      examples: ['sensor.bedroom_illuminance', 'sensor.living_light_level'],
    }),
    illuminance_full_lux: z.number().positive().max(100000).optional().meta({
      description:
        'Optional full-daylight lux calibration reference for continuous illuminance sensors in this Room (e.g. 20 for a shaded doorway sensor; defaults to 200).',
      examples: [20, 200],
    }),
  })
  .strict()
  .meta({
    title: 'RoomConfig',
    description: 'Named spatial Room anchored to a Model Asset node for camera framing and device grouping.',
  });

export const deviceBindingSchema = z
  .object({
    id: z.string().trim().min(1).meta({
      description: 'Unique identifier for this binding within a Diorama.',
    }),
    object: z.string().trim().min(1).meta({
      description: 'Exact named 3D node in the glTF Model Asset.',
    }),
    entity: entityIdSchema.meta({
      description: 'Primary Home Assistant entity bound to this node.',
      examples: ['light.bedside_lamp', 'climate.living_ac'],
    }),
    name: z.string().trim().min(1).meta({
      description: 'Human-readable display name for this bound device.',
    }),
    room: z.string().trim().min(1).optional().meta({
      description: 'Optional Room id grouping this device in the Status Drawer.',
    }),
    telemetry_entities: z
      .array(
        entityIdSchema.meta({
          examples: ['sensor.cpu_temperature'],
        }),
      )
      .min(1)
      .optional()
      .meta({
        description: 'Optional companion telemetry entities attached to the same physical device.',
      }),
    tap_action: tapActionSchema.optional(),
    service: serviceNameSchema.optional(),
    service_data: z.record(z.string(), z.unknown()).optional().meta({
      description: 'Optional payload passed when tap_action is "call-service".',
    }),
    confirm_control: z.boolean().optional().meta({
      description: 'Explicitly require or skip confirmation before sending control commands (switch.* defaults to true).',
    }),
    brand: z.string().trim().min(1).optional().meta({
      description: 'Optional hardware brand shown in the Inspector Sheet.',
    }),
    model: z.string().trim().min(1).optional().meta({
      description: 'Optional hardware model shown in the Inspector Sheet.',
    }),
    category: z.string().trim().min(1).optional().meta({
      description: 'Optional collection category tag shown in the Inspector Sheet.',
    }),
    note: z.string().trim().min(1).optional().meta({
      description: 'Optional personal review or journal note shown in the Inspector Sheet and read-only view.',
    }),
    interaction: interactionEffectSchema.optional(),
    companion_light: entityIdSchema.optional().meta({
      description: 'Optional companion light entity controlled alongside this binding in the Inspector Sheet.',
    }),
    quick_actions: z.array(quickActionSchema).min(1).optional().meta({
      description: 'Optional scripted quick actions shown inside this binding’s Inspector Sheet.',
    }),
    music_assistant: musicAssistantConfigSchema.optional(),
    media_presets: z.array(mediaPresetSchema).min(1).optional().meta({
      description:
        'Optional static playable presets displayed on the turntable cover wall and dispatched via standard media_player.play_media.',
    }),
  })
  .strict()
  .superRefine((binding, ctx) => {
    if (binding.tap_action === 'call-service' && !binding.service) {
      ctx.addIssue({
        code: 'custom',
        path: ['service'],
        message: '"service" is required when tap_action is "call-service"',
      });
    }
    if (binding.service !== undefined && binding.tap_action !== 'call-service') {
      ctx.addIssue({
        code: 'custom',
        path: ['service'],
        message: '"service" is only allowed when tap_action is "call-service"',
      });
    }
    if (binding.service_data !== undefined && binding.tap_action !== 'call-service') {
      ctx.addIssue({
        code: 'custom',
        path: ['service_data'],
        message: '"service_data" is only allowed when tap_action is "call-service"',
      });
    }
    if (binding.media_presets) {
      const seenPresetIds = new Set<string>();
      for (let i = 0; i < binding.media_presets.length; i++) {
        const presetId = binding.media_presets[i]!.id;
        if (seenPresetIds.has(presetId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['media_presets', i, 'id'],
            message: `Duplicate media preset id "${presetId}"`,
          });
        }
        seenPresetIds.add(presetId);
      }
    }
  })
  .meta({
    title: 'DeviceBindingConfig',
    description: 'Mapping between a named 3D Model Asset node and a Home Assistant entity.',
  });

export const exhibitConfigSchema = z
  .object({
    id: z.string().trim().min(1).meta({
      description: 'Unique identifier for this Exhibit within a Diorama.',
    }),
    object: z.string().trim().min(1).meta({
      description: 'Exact named 3D node in the glTF Model Asset.',
    }),
    name: z.string().trim().min(1).meta({
      description: 'Human-readable display name for this Exhibit.',
    }),
    room: z.string().trim().min(1).optional().meta({
      description: 'Optional Room id where this Exhibit is located.',
    }),
    brand: z.string().trim().min(1).optional().meta({
      description: 'Optional brand shown in the Exhibit card.',
    }),
    model: z.string().trim().min(1).optional().meta({
      description: 'Optional model or edition shown in the Exhibit card.',
    }),
    category: z.string().trim().min(1).optional().meta({
      description: 'Optional category tag shown in the Exhibit card.',
    }),
    note: z.string().trim().min(1).optional().meta({
      description: 'Optional personal note or story shown when tapping this Exhibit.',
    }),
    interaction: interactionEffectSchema.optional(),
    quotes: z.array(z.string().trim().min(1)).min(1).optional().meta({
      description: 'Optional playful quote lines cycled as 3D speech bubbles when tapped.',
    }),
    linked_object: z.string().trim().min(1).optional().meta({
      description: 'Optional secondary named 3D node that echoes a linked reaction when this Exhibit is tapped.',
    }),
    azimuth: z.number().min(-360).max(360).optional().meta({
      description: 'Optional 3D camera azimuth override in degrees when focusing this Exhibit.',
    }),
    polar: z.number().min(8).max(82).optional().meta({
      description: 'Optional 3D camera polar angle override in degrees (8-82) when focusing this Exhibit.',
    }),
  })
  .strict()
  .meta({
    title: 'ExhibitConfig',
    description: 'Non-IoT interactive Exhibit anchored to a Model Asset node with micro-animation and personal note.',
  });

const httpsUrlSchema = z
  .string()
  .trim()
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' && parsed.hostname.length > 0;
    } catch {
      return false;
    }
  }, 'Expected a valid https:// URL');

export const journalLinkSchema = z
  .object({
    label: z.string().trim().min(1).meta({
      description: 'Visible link text rendered inside a Journal page.',
    }),
    url: httpsUrlSchema.meta({
      description: 'External HTTPS URL opened in a new browser tab.',
    }),
  })
  .strict()
  .meta({
    title: 'JournalLinkConfig',
    description: 'External attribution or reference link shown inside a Diorama Journal page.',
  });

export const journalPrefaceSchema = z
  .object({
    label: z.string().trim().min(1).default('扉页').meta({
      description: 'Short label shown above the Preface title.',
    }),
    title: z.string().trim().min(1).meta({
      description: 'Headline of Page 1 (the fixed Preface / origin note).',
    }),
    note: z.string().trim().min(1).meta({
      description: 'Origin story or attribution note rendered on Page 1.',
    }),
    links: z.array(journalLinkSchema).optional().meta({
      description: 'Optional external attribution or repository links rendered on the Preface.',
    }),
  })
  .strict()
  .meta({
    title: 'JournalPrefaceConfig',
    description: 'Fixed Page 1 preface and credits sheet of the Diorama Journal.',
  });

export const journalEntrySchema = z
  .object({
    date: z.string().trim().min(1).meta({
      description: 'Short date stamp for this Journal page (e.g. "2026.12").',
    }),
    title: z.string().trim().min(1).meta({
      description: 'Title of the new object, milestone, or room note.',
    }),
    note: z.string().trim().min(1).meta({
      description: 'Short handwritten-style note for this Journal page.',
    }),
    target: z.string().trim().min(1).optional().meta({
      description: 'Optional Binding or Exhibit id to focus and trigger directly from this page.',
    }),
    action_label: z.string().trim().min(1).optional().meta({
      description: 'Optional label for the 3D focus button (defaults to "去看看").',
    }),
    links: z.array(journalLinkSchema).optional().meta({
      description: 'Optional external links displayed on this Journal page.',
    }),
  })
  .strict()
  .meta({
    title: 'JournalEntryConfig',
    description: 'Dated entry page shown after the Preface in the Diorama Journal.',
  });

export const journalConfigSchema = z
  .object({
    label: z.string().trim().min(1).default('小窝手账').meta({
      description: 'Subtle corner trigger label inside the card (tucks into View Menu on narrow cards).',
    }),
    title: z.string().trim().min(1).default('小窝手账').meta({
      description: 'Title printed on the Rhodia-style top binding strip.',
    }),
    trigger_exhibit: z.string().trim().min(1).optional().meta({
      description: 'Optional Exhibit id whose 3D tap opens this Journal and plays its embedded animation.',
    }),
    preface: journalPrefaceSchema,
    entries: z.array(journalEntrySchema).default([]).meta({
      description: 'Dated Journal entries displayed from Page 2 onwards (newest first).',
    }),
  })
  .strict()
  .meta({
    title: 'JournalConfig',
    description: 'Optional Rhodia-style single-page flip Journal embedded natively inside the Hakoniwa Card.',
  });

export const dioramaConfigSchema = z
  .object({
    model: z.string().trim().min(1).meta({
      description: 'URL or path to the glTF 2.0 (.glb) Model Asset.',
      examples: ['/local/hakoniwa/home.glb'],
    }),
    north_angle: z.number().min(0).max(360).default(0).meta({
      description: 'Compass heading of True North clockwise from -Z in degrees (0-360).',
    }),
    environment: environmentSchema.optional(),
    rooms: z.array(roomConfigSchema).default([]).meta({
      description: 'Named Rooms anchored to Model Asset nodes for Control Dock switching and Status Drawer grouping.',
    }),
    bindings: z.array(deviceBindingSchema).default([]).meta({
      description: 'Device bindings mapping Model Asset nodes to Home Assistant entities.',
    }),
    exhibits: z.array(exhibitConfigSchema).default([]).meta({
      description: 'Non-IoT Exhibits anchored to Model Asset nodes with playful 3D interactions and personal notes.',
    }),
  })
  .strict()
  .superRefine((diorama, ctx) => {
    const seenRoomIds = new Set<string>();
    for (let i = 0; i < diorama.rooms.length; i++) {
      const id = diorama.rooms[i].id;
      if (seenRoomIds.has(id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['rooms', i, 'id'],
          message: `Duplicate room id "${id}"`,
        });
      }
      seenRoomIds.add(id);
    }

    const seenIds = new Set<string>();
    for (let i = 0; i < diorama.bindings.length; i++) {
      const binding = diorama.bindings[i];
      if (seenIds.has(binding.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['bindings', i, 'id'],
          message: `Duplicate binding id "${binding.id}"`,
        });
      }
      seenIds.add(binding.id);

      if (binding.room !== undefined && !seenRoomIds.has(binding.room)) {
        ctx.addIssue({
          code: 'custom',
          path: ['bindings', i, 'room'],
          message: `Unknown room id "${binding.room}"`,
        });
      }
    }

    for (let i = 0; i < diorama.exhibits.length; i++) {
      const exhibit = diorama.exhibits[i];
      if (seenIds.has(exhibit.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['exhibits', i, 'id'],
          message: `Duplicate interactive id "${exhibit.id}"`,
        });
      }
      seenIds.add(exhibit.id);

      if (exhibit.room !== undefined && !seenRoomIds.has(exhibit.room)) {
        ctx.addIssue({
          code: 'custom',
          path: ['exhibits', i, 'room'],
          message: `Unknown room id "${exhibit.room}"`,
        });
      }
    }
  })
  .meta({
    title: 'DioramaConfig',
    description: 'Portable, host-independent configuration for a Hakoniwa Diorama.',
  });

export const hakoniwaCardConfigSchema = z
  .object({
    type: z.string().trim().min(1).optional().meta({
      description: 'Home Assistant Lovelace card type (e.g. "custom:hakoniwa-card").',
    }),
    title: z.string().trim().min(1).optional().meta({
      description: 'Optional card header title.',
    }),
    subtitle: z.string().trim().min(1).optional().meta({
      description: 'Optional card header subtitle.',
    }),
    height: z.string().trim().min(1).optional().meta({
      description: 'Optional CSS height for the card container.',
    }),
    default_mode: z.enum(['3d', '2d']).default('3d').meta({
      description: 'Initial viewing mode.',
    }),
    theme_mode: z.enum(['auto', 'day', 'night']).default('auto').meta({
      description: 'Lighting theme override.',
    }),
    read_only: z.boolean().default(false).meta({
      description: 'When true, disables HA control mutations and shows personal Exhibit/note cards on tap.',
    }),
    journal: journalConfigSchema.optional().meta({
      description: 'Optional built-in single-page flip Journal for room notes and attribution.',
    }),
    diorama: dioramaConfigSchema,
  })
  .strict()
  .superRefine((card, ctx) => {
    if (!card.journal) return;
    const exhibitIds = new Set(card.diorama.exhibits.map((e) => e.id));
    const interactiveIds = new Set([
      ...card.diorama.bindings.map((b) => b.id),
      ...exhibitIds,
    ]);
    if (card.journal.trigger_exhibit && !exhibitIds.has(card.journal.trigger_exhibit)) {
      ctx.addIssue({
        code: 'custom',
        path: ['journal', 'trigger_exhibit'],
        message: `Unknown exhibit id "${card.journal.trigger_exhibit}"`,
      });
    }
    for (let i = 0; i < card.journal.entries.length; i++) {
      const target = card.journal.entries[i]?.target;
      if (target && !interactiveIds.has(target)) {
        ctx.addIssue({
          code: 'custom',
          path: ['journal', 'entries', i, 'target'],
          message: `Unknown target id "${target}"`,
        });
      }
    }
  })
  .meta({
    title: 'HakoniwaCardConfig',
    description: 'Home Assistant Lovelace configuration for the Hakoniwa Card host.',
  });

export type TapAction = z.infer<typeof tapActionSchema>;
export type InteractionEffect = z.infer<typeof interactionEffectSchema>;
export type QuickActionConfig = z.infer<typeof quickActionSchema>;
export type MusicAssistantConfig = z.infer<typeof musicAssistantConfigSchema>;
export type MediaPresetConfig = z.infer<typeof mediaPresetSchema>;
export type MediaPresetConfigInput = z.input<typeof mediaPresetSchema>;
export type EnvironmentConfig = z.infer<typeof environmentSchema>;
export type RoomConfig = z.infer<typeof roomConfigSchema>;
export type RoomConfigInput = z.input<typeof roomConfigSchema>;
export type DeviceBindingConfig = z.infer<typeof deviceBindingSchema>;
export type DeviceBindingConfigInput = z.input<typeof deviceBindingSchema>;
export type ExhibitConfig = z.infer<typeof exhibitConfigSchema>;
export type ExhibitConfigInput = z.input<typeof exhibitConfigSchema>;
export type JournalLinkConfig = z.infer<typeof journalLinkSchema>;
export type JournalPrefaceConfig = z.infer<typeof journalPrefaceSchema>;
export type JournalEntryConfig = z.infer<typeof journalEntrySchema>;
export type JournalConfig = z.infer<typeof journalConfigSchema>;
export type JournalConfigInput = z.input<typeof journalConfigSchema>;
export type DioramaConfig = z.infer<typeof dioramaConfigSchema>;
export type DioramaConfigInput = z.input<typeof dioramaConfigSchema>;
export type HakoniwaCardConfig = z.infer<typeof hakoniwaCardConfigSchema>;
export type HakoniwaCardConfigInput = z.input<typeof hakoniwaCardConfigSchema>;

export function parseDioramaConfig(input: unknown): DioramaConfig {
  return dioramaConfigSchema.parse(input);
}

export function parseCardConfig(input: unknown): HakoniwaCardConfig {
  return hakoniwaCardConfigSchema.parse(input);
}
