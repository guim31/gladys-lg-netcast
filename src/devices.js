// -----------------------------------------------------------------------------
// One Gladys device per TV.
//
// Identity: the UUID the TV gives in rootservice.xml (UPnP-style, stable) —
// never the address typed in the configuration. A TV that gives none (older
// firmware) falls back to its address, said in the docs. A TV is published
// once it answered at least once; what it said is kept under /data.
//
// Features (category/type couples of the core table, see
// test/gladys-rules.test.js):
//   - power: television/binary (writable to turn off only: NetCast TVs cut
//     their network in standby, nothing can turn them on);
//   - volume: television/volume, the slider, bounds of the TV (0-100);
//   - volume down / up, channel down / up: push buttons (write-only);
//   - mute: switch/binary, the TV says whether it is muted;
//   - channel: television/channel, the number on screen;
//   - channel name and input: text/text, read-only.
//
// The devices are published with should_poll: false: the hub reads the TVs on
// its own timer (src/hub.js).
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'tv';
export const HOST_PARAM = 'NETCAST_HOST';
export const MODEL_PARAM = 'NETCAST_MODEL';

// Suffixes of the feature external ids: permanent once published.
export const FEATURE_KEYS = Object.freeze({
  POWER: 'power',
  VOLUME: 'volume',
  VOLUME_DOWN: 'volume_down',
  VOLUME_UP: 'volume_up',
  MUTE: 'mute',
  CHANNEL: 'channel',
  CHANNEL_DOWN: 'channel_down',
  CHANNEL_UP: 'channel_up',
  CHANNEL_NAME: 'channel_name',
  INPUT: 'input',
});

export const CHANNEL_MAX = 9999;
export const DEFAULT_VOLUME_MAX = 100;
const TEXT_MAX = 100;

// Feature names, in the language chosen in the configuration. Frozen at
// creation in Gladys.
export const NAMES = {
  en: {
    power: 'Power',
    volume: 'Volume',
    volume_down: 'Volume down',
    volume_up: 'Volume up',
    mute: 'Mute',
    channel: 'Channel',
    channel_down: 'Channel down',
    channel_up: 'Channel up',
    channel_name: 'Channel name',
    input: 'Input',
  },
  fr: {
    power: 'Marche / arrêt',
    volume: 'Volume',
    volume_down: 'Diminuer le volume',
    volume_up: 'Augmenter le volume',
    mute: 'Muet',
    channel: 'Chaîne',
    channel_down: 'Chaîne précédente',
    channel_up: 'Chaîne suivante',
    channel_name: 'Nom de la chaîne',
    input: 'Entrée',
  },
  de: {
    power: 'Ein / Aus',
    volume: 'Lautstärke',
    volume_down: 'Lautstärke niedriger',
    volume_up: 'Lautstärke höher',
    mute: 'Stumm',
    channel: 'Kanal',
    channel_down: 'Voriger Kanal',
    channel_up: 'Nächster Kanal',
    channel_name: 'Sendername',
    input: 'Eingang',
  },
  es: {
    power: 'Encendido',
    volume: 'Volumen',
    volume_down: 'Bajar volumen',
    volume_up: 'Subir volumen',
    mute: 'Silencio',
    channel: 'Canal',
    channel_down: 'Canal anterior',
    channel_up: 'Canal siguiente',
    channel_name: 'Nombre del canal',
    input: 'Entrada',
  },
};

const TV = DEVICE_FEATURE_TYPES.TELEVISION;
const TELEVISION = DEVICE_FEATURE_CATEGORIES.TELEVISION;

const push = (type) => ({
  category: TELEVISION,
  type,
  read_only: false,
  has_feedback: false,
  keep_history: false,
  min: 0,
  max: 1,
});

const readOnlyText = () => ({
  category: DEVICE_FEATURE_CATEGORIES.TEXT,
  type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
  read_only: true,
  has_feedback: false,
  keep_history: false,
  min: 0,
  max: 0,
});

// Order = display order in Gladys.
const FEATURES = [
  {
    key: FEATURE_KEYS.POWER,
    definition: {
      category: TELEVISION,
      type: TV.BINARY,
      read_only: false,
      has_feedback: true,
      keep_history: true,
      min: 0,
      max: 1,
    },
  },
  {
    key: FEATURE_KEYS.VOLUME,
    definition: {
      category: TELEVISION,
      type: TV.VOLUME,
      read_only: false,
      has_feedback: true,
      keep_history: false,
      min: 0,
      max: DEFAULT_VOLUME_MAX,
    },
  },
  { key: FEATURE_KEYS.VOLUME_DOWN, definition: push(TV.VOLUME_DOWN) },
  { key: FEATURE_KEYS.VOLUME_UP, definition: push(TV.VOLUME_UP) },
  {
    key: FEATURE_KEYS.MUTE,
    definition: {
      category: DEVICE_FEATURE_CATEGORIES.SWITCH,
      type: DEVICE_FEATURE_TYPES.SWITCH.BINARY,
      read_only: false,
      has_feedback: true,
      keep_history: false,
      min: 0,
      max: 1,
    },
  },
  {
    key: FEATURE_KEYS.CHANNEL,
    definition: {
      category: TELEVISION,
      type: TV.CHANNEL,
      read_only: false,
      has_feedback: true,
      keep_history: true,
      min: 0,
      max: CHANNEL_MAX,
    },
  },
  { key: FEATURE_KEYS.CHANNEL_DOWN, definition: push(TV.CHANNEL_DOWN) },
  { key: FEATURE_KEYS.CHANNEL_UP, definition: push(TV.CHANNEL_UP) },
  { key: FEATURE_KEYS.CHANNEL_NAME, definition: readOnlyText() },
  { key: FEATURE_KEYS.INPUT, definition: readOnlyText() },
];

/** Keys of the write-only buttons: no state to publish. */
export const PUSH_KEYS = new Set(
  FEATURES.filter(({ definition }) => !definition.has_feedback && !definition.read_only).map(
    ({ key }) => key,
  ),
);

export const FEATURE_LIST = FEATURES.map(({ key }) => key);

/** External ids of a TV's device and features. */
export const deviceIds = (gladys, platformId) => gladys.externalIds(DEVICE_TYPE, platformId);

/** The platform id of a device external id of ours, null otherwise. */
export function platformIdOf(gladys, externalId) {
  const prefix = gladys.externalId(`${DEVICE_TYPE}:`);
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  const rest = externalId.slice(prefix.length);
  return rest && !rest.includes(':') ? rest : null;
}

/** "uuid-…" from the TV UUID; "host-…" from the address when the TV gives none. */
export function platformIdFor(info, host) {
  const uuid = String(info?.uuid ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (uuid.length >= 8) {
    return `uuid-${uuid}`;
  }
  return `host-${host.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
}

export const fit = (value, max) =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;

/** The name proposed for a TV: its model, else its friendly name. */
export function tvName(identity, host) {
  if (identity?.model) {
    return fit(`LG ${identity.model}`, 60);
  }
  if (identity?.friendlyName) {
    return fit(identity.friendlyName, 60);
  }
  return `LG NetCast ${host}`;
}

/**
 * The discovery payload of a TV that answered once.
 * @param {object} gladys SDK client
 * @param {{ host: string, identity: object }} record hub record
 * @param {string} language feature names language
 */
export function buildDevice(gladys, record, language = 'fr') {
  const ids = deviceIds(gladys, record.identity.platformId);
  const names = NAMES[language] ?? NAMES.en;
  const params = [{ name: HOST_PARAM, value: record.host }];
  if (record.identity.model) {
    params.push({ name: MODEL_PARAM, value: record.identity.model });
  }
  return {
    name: tvName(record.identity, record.host),
    external_id: ids.device,
    should_poll: false,
    params,
    features: FEATURES.map(({ key, definition }) => {
      const feature = { ...definition, name: names[key], external_id: ids.feature(key) };
      if (key === FEATURE_KEYS.VOLUME && record.identity.volumeMax > 0) {
        feature.max = record.identity.volumeMax;
      }
      return feature;
    }),
  };
}

/** "2 · France 2", "France 2", "2", or null (an input other than the tuner). */
export function channelLabel(channel) {
  if (!channel) {
    return null;
  }
  const number = channelNumber(channel);
  const parts = [number, channel.name].filter((part) => part !== null && part !== undefined);
  return parts.length ? fit(parts.join(' · '), TEXT_MAX) : null;
}

/** The number shown for a channel: displayMajor when the TV gives a real one. */
export const channelNumber = (channel) =>
  channel?.displayMajor > 0 ? channel.displayMajor : (channel?.major ?? null);

/**
 * The state of every feature with a state (null: nothing to publish). On an
 * external input, the channel is 0 and its name is the input's, so a scene
 * "channel = 2" stops matching.
 * @param {{ on: boolean, paired: boolean, volume: object|null, channel: object|null }} snapshot
 */
export function featureValues(snapshot) {
  const on = snapshot.on === true;
  const known = on && snapshot.paired;
  const channel = known ? snapshot.channel : null;
  const number = channelNumber(channel);
  const tuner = Number.isInteger(number) && number > 0;
  const input = channel?.input ? fit(channel.input, TEXT_MAX) : null;
  return {
    [FEATURE_KEYS.POWER]: snapshot.on === null ? null : on ? 1 : 0,
    [FEATURE_KEYS.VOLUME]: known && snapshot.volume ? Math.max(0, snapshot.volume.level) : null,
    [FEATURE_KEYS.MUTE]: known && snapshot.volume ? (snapshot.volume.muted ? 1 : 0) : null,
    [FEATURE_KEYS.CHANNEL]: !channel ? null : tuner ? Math.min(CHANNEL_MAX, number) : 0,
    [FEATURE_KEYS.CHANNEL_NAME]: !channel
      ? null
      : tuner
        ? channel.name
          ? fit(channel.name, TEXT_MAX)
          : null
        : input,
    [FEATURE_KEYS.INPUT]: input,
  };
}
