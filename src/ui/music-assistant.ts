import type { MusicAssistantConfig } from '../schema/diorama.ts';

export interface MusicAssistantPlaylist {
  uri: string;
  name: string;
  imageUrl: string | null;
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
 * Builds the `music_assistant.play_media` service payload for launching a selected playlist.
 */
export function buildMusicAssistantPlayPayload(
  playlistUri: string,
  playerEntityId: string,
): Record<string, unknown> {
  return {
    entity_id: playerEntityId,
    media_id: playlistUri,
    media_type: 'playlist',
    enqueue: 'replace',
  };
}
