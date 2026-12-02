// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
//
// Up to two TVs, each in its own slot: address and pairing key. The device
// identity is the UUID read from the TV: the slot only says where to reach it.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

export const SLOTS = [1, 2];

// Refresh intervals offered in the configuration, in seconds.
export const POLL_INTERVALS = ['5', '10', '30', '60'];

export const DEFAULT_CONFIG = {
  tv_1_host: '',
  tv_1_key: '',
  tv_2_host: '',
  tv_2_key: '',
  poll_interval: '10',
  language: 'fr',
};

/**
 * The host of the address typed by the user: a bare IP or name
 * (`192.0.2.10`, `tv.local`), or a URL whose scheme, port and path are
 * dropped (the API port is fixed: 8080).
 * @returns {string|null} null when unusable
 */
export function parseHost(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const typed = raw.trim();
  if (!typed) {
    return null;
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `http://${typed}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  // Credentials in the address would end up in the logs and the device params.
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username) {
    return null;
  }
  if (url.hostname.startsWith('[')) {
    return null; // NetCast TVs speak IPv4 only
  }
  return url.hostname;
}

/** The pairing key as the TV shows it: six characters, spaces ignored. */
export function parseKey(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return null;
  }
  const key = String(raw).replace(/\s+/g, '').toUpperCase();
  return /^[0-9A-Z]{4,8}$/.test(key) ? key : null;
}

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const text = (key) => (typeof source[key] === 'string' ? source[key].trim() : '');
  const tvs = [];
  const invalidSlots = [];
  for (const slot of SLOTS) {
    const typed = text(`tv_${slot}_host`);
    if (!typed) {
      continue;
    }
    const host = parseHost(typed);
    if (!host) {
      invalidSlots.push(slot);
      continue;
    }
    tvs.push({ slot, host, key: parseKey(source[`tv_${slot}_key`]) });
  }
  const interval = POLL_INTERVALS.includes(String(source.poll_interval))
    ? String(source.poll_interval)
    : DEFAULT_CONFIG.poll_interval;
  return {
    tvs,
    invalidSlots,
    pollIntervalMs: Number(interval) * 1000,
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
