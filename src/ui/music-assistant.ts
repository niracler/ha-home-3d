import type { DeviceBindingConfig, MediaPresetConfig, MusicAssistantConfig } from '../schema/diorama.ts';

export interface MusicAssistantPlaylist {
  uri: string;
  name: string;
  imageUrl: string | null;
}

export interface TurntableMediaItem {
  uri: string;
  name: string;
  imageUrl: string | null;
  source: 'music_assistant' | 'preset';
  artist?: string;
  mediaType?: string;
}

export interface WebSocketCapableHass {
  callWS?: <T = unknown>(message: Record<string, unknown>) => Promise<T>;
}

const PRIVATE_IPV4_RE =
  /^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/;

/**
 * Checks whether an artwork URL can be safely rendered from the current browser origin without
 * mixed-content or unreachable LAN-host errors (such as `http://192.168.x.x:8095/imageproxy/...`
 * when viewing Home Assistant over external HTTPS).
 */
export function isRenderableArtworkUrl(
  rawUrl: string | null | undefined,
  pageProtocol: string = typeof window !== 'undefined' ? window.location.protocol : 'https:',
): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }
  if (pageProtocol === 'https:' && parsed.protocol !== 'https:') {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.lan') ||
    PRIVATE_IPV4_RE.test(host)
  ) {
    return false;
  }
  return true;
}

function extractImageCandidate(rawItem: Record<string, unknown>): string | null {
  const image = rawItem.image;
  if (typeof image === 'string' && image.trim()) {
    return image.trim();
  }
  if (image && typeof image === 'object') {
    const path = (image as Record<string, unknown>).path;
    if (typeof path === 'string' && path.trim()) {
      return path.trim();
    }
  }
  const metadata = rawItem.metadata;
  if (metadata && typeof metadata === 'object') {
    const images = (metadata as Record<string, unknown>).images;
    if (Array.isArray(images)) {
      for (const entry of images) {
        if (entry && typeof entry === 'object') {
          const path = (entry as Record<string, unknown>).path;
          if (typeof path === 'string' && path.trim()) {
            return path.trim();
          }
        }
      }
    }
  }
  return null;
}

/**
 * Normalizes a `music_assistant.get_library` WebSocket service response into displayable playlists.
 */
export function parseMusicAssistantLibraryResponse(
  raw: unknown,
  pageProtocol?: string,
): MusicAssistantPlaylist[] {
  if (!raw || typeof raw !== 'object') return [];
  const root = raw as Record<string, unknown>;
  const payload =
    root.response && typeof root.response === 'object'
      ? (root.response as Record<string, unknown>)
      : root;
  const items = Array.isArray(payload.items) ? payload.items : [];
  const playlists: MusicAssistantPlaylist[] = [];
  const seenUris = new Set<string>();

  for (const entry of items) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const uri = typeof item.uri === 'string' ? item.uri.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!uri || !name || seenUris.has(uri)) continue;
    seenUris.add(uri);

    const candidate = extractImageCandidate(item);
    const imageUrl = isRenderableArtworkUrl(candidate, pageProtocol) ? candidate : null;
    playlists.push({ uri, name, imageUrl });
  }

  return playlists;
}

/**
 * Fetches playlists from the user's Home Assistant Music Assistant integration via `callWS`.
 */
export async function fetchMusicAssistantPlaylists(
  hass: WebSocketCapableHass | undefined,
  config: MusicAssistantConfig,
): Promise<MusicAssistantPlaylist[]> {
  if (!hass?.callWS) return [];
  const serviceData: Record<string, unknown> = {
    media_type: 'playlist',
    limit: config.limit,
  };
  if (config.config_entry_id) {
    serviceData.config_entry_id = config.config_entry_id;
  }

  const raw = await hass.callWS({
    type: 'call_service',
    domain: 'music_assistant',
    service: 'get_library',
    service_data: serviceData,
    return_response: true,
  });
  return parseMusicAssistantLibraryResponse(raw);
}

/**
 * Builds the `music_assistant.play_media` service payload for launching a selected playlist or preset.
 */
export function buildMusicAssistantPlayPayload(
  mediaId: string,
  playerEntityId: string,
  mediaType = 'playlist',
): Record<string, unknown> {
  return {
    entity_id: playerEntityId,
    media_id: mediaId,
    media_type: mediaType,
    enqueue: 'replace',
  };
}

/**
 * Normalizes static `media_presets` configured on a speaker binding into cover wall items,
 * applying the same artwork URL safety checks as Music Assistant responses.
 */
export function resolveMediaPresetItems(
  presets: readonly MediaPresetConfig[] | undefined,
  pageProtocol?: string,
): TurntableMediaItem[] {
  if (!presets || presets.length === 0) return [];
  const items: TurntableMediaItem[] = [];
  const seenIds = new Set<string>();
  for (const preset of presets) {
    if (seenIds.has(preset.id)) continue;
    seenIds.add(preset.id);
    items.push({
      uri: preset.id,
      name: preset.title,
      imageUrl: isRenderableArtworkUrl(preset.artwork, pageProtocol) ? preset.artwork!.trim() : null,
      source: 'preset',
      ...(preset.artist ? { artist: preset.artist } : {}),
      mediaType: preset.media_type,
    });
  }
  return items;
}

/**
 * Merges static `media_presets` with dynamically fetched Music Assistant playlists,
 * deduplicating by content URI while preserving static presets first.
 */
export function resolveTurntableItems(
  presets: readonly MediaPresetConfig[] | undefined,
  playlists: readonly MusicAssistantPlaylist[],
  pageProtocol?: string,
): TurntableMediaItem[] {
  const resolved = resolveMediaPresetItems(presets, pageProtocol);
  const seenUris = new Set(resolved.map((item) => item.uri));
  for (const playlist of playlists) {
    if (seenUris.has(playlist.uri)) continue;
    seenUris.add(playlist.uri);
    resolved.push({
      uri: playlist.uri,
      name: playlist.name,
      imageUrl: playlist.imageUrl,
      source: 'music_assistant',
    });
  }
  return resolved;
}

/**
 * Builds the standard Home Assistant `media_player.play_media` service payload.
 */
export function buildMediaPlayerPlayPayload(
  mediaContentId: string,
  mediaContentType: string,
  playerEntityId: string,
): Record<string, unknown> {
  return {
    entity_id: playerEntityId,
    media_content_id: mediaContentId,
    media_content_type: mediaContentType,
  };
}

export interface TurntablePlayRequest {
  entityId: string;
  domain: 'media_player' | 'music_assistant';
  service: 'play_media';
  payload: Record<string, unknown>;
  artist?: string;
}

/**
 * Resolves the Home Assistant service call for a turntable cover click:
 * when a binding has `music_assistant` configured, static `media_presets` also route through
 * `music_assistant.play_media` on `player_entity` so Spotify/MA URIs play on the MA queue.
 */
export function resolveTurntablePlayRequest(
  binding: Pick<DeviceBindingConfig, 'entity' | 'music_assistant'>,
  item: TurntableMediaItem,
): TurntablePlayRequest {
  if (item.source === 'preset') {
    if (binding.music_assistant) {
      const playerEntity = binding.music_assistant.player_entity ?? binding.entity;
      return {
        entityId: playerEntity,
        domain: 'music_assistant',
        service: 'play_media',
        payload: buildMusicAssistantPlayPayload(item.uri, playerEntity, item.mediaType ?? 'music'),
        artist: item.artist ?? 'Music Assistant',
      };
    }
    return {
      entityId: binding.entity,
      domain: 'media_player',
      service: 'play_media',
      payload: buildMediaPlayerPlayPayload(item.uri, item.mediaType ?? 'music', binding.entity),
      artist: item.artist,
    };
  }

  const playerEntity = binding.music_assistant?.player_entity ?? binding.entity;
  return {
    entityId: playerEntity,
    domain: 'music_assistant',
    service: 'play_media',
    payload: buildMusicAssistantPlayPayload(item.uri, playerEntity, 'playlist'),
    artist: 'Music Assistant',
  };
}
