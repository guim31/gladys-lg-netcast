// -----------------------------------------------------------------------------
// The hub: one record per configured TV (address, pairing key, client,
// identity, last snapshot), the poll timer, the commands and the pairing.
//
// A NetCast TV in standby cuts its network: "no answer" means off. The TV is
// read on the hub's own timer (devices published with should_poll: false,
// see CLAUDE.md, Gladys#3198); onPoll stays a fallback. Only changes are
// published (publishChangedStates, with a heartbeat).
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './config.js';
import {
  FEATURE_KEYS,
  PUSH_KEYS,
  buildDevice,
  channelLabel,
  deviceIds,
  featureValues,
  platformIdFor,
  platformIdOf,
  tvName,
} from './devices.js';
import { ERROR_KINDS, NetcastClient, NetcastError } from './netcast/client.js';
import { KEY_CODES, digitKeys } from './netcast/keys.js';
import {
  ActionFailure,
  CONNECTION_TEXT,
  ERROR_TEXT,
  REPORT_TEXT,
  commandFailure,
  pick,
  render,
} from './texts.js';

export const WIDGET_KEYS = Object.freeze(['remote', 'keys']);

const HEARTBEAT_MS = 6 * 60 * 60 * 1000;
const CHANNELS_TTL_MS = 60 * 60 * 1000;
// After "turn off", the TV still answers a few seconds: it is not "on again".
const POWER_OFF_GRACE_MS = 20 * 1000;
// Volume: the API only has volume up / down keys; one press per step.
const MAX_VOLUME_STEPS = 50;
const DEFAULT_STEP_DELAY_MS = 300;
const MAX_REPEAT = 20;

const EMPTY_SNAPSHOT = () => ({ on: null, paired: false, volume: null, channel: null });

export class NetcastHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake)
   * @param {object} options.store src/store.js
   * @param {Function} [options.request] HTTP seam
   * @param {boolean} [options.timers] start the poll timer (tests: false)
   * @param {Function} [options.now] clock
   * @param {Function} [options.sleep] pause between key presses
   * @param {object} [options.logger]
   */
  constructor({ gladys, store, request, timers = true, now, sleep, logger, stepDelayMs }) {
    this.gladys = gladys;
    this.store = store;
    this.request = request;
    this.timers = timers;
    this.now = now ?? (() => Date.now());
    this.sleep = sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.logger = logger ?? createLogger({ name: 'netcast-hub' });
    this.stepDelayMs = stepDelayMs ?? DEFAULT_STEP_DELAY_MS;
    this.records = new Map(); // slot → record
    this.identities = {}; // host → identity, kept in the store
    this.config = normalizeConfig({});
    this.language = this.config.language;
    this.timer = null;
    this.polling = null;
    this.problems = new Set();
    this.lastStatus = null;
    this.lastTransports = new Map();
    this.lastDevices = null;
    this.stopped = false;
  }

  // --- Lifecycle ----------------------------------------------------------------

  async start(rawConfig) {
    const saved = await this.store.load();
    this.identities =
      saved.identities && typeof saved.identities === 'object' ? saved.identities : {};
    await this.reconfigure(rawConfig);
    this.logger.info(
      `Started with ${this.records.size} TV(s), read every ${this.config.pollIntervalMs / 1000} s`,
    );
  }

  /** New configuration (or a reconnection to Gladys): rebuild and read everything. */
  async reconfigure(rawConfig) {
    this.config = normalizeConfig(rawConfig);
    this.language = this.config.language;
    const previous = this.records;
    this.records = new Map();
    for (const tv of this.config.tvs) {
      const old = previous.get(tv.slot);
      if (old && old.host === tv.host && old.key === tv.key) {
        this.records.set(tv.slot, old);
        continue;
      }
      this.records.set(tv.slot, {
        slot: tv.slot,
        host: tv.host,
        key: tv.key,
        client: new NetcastClient({ host: tv.host, key: tv.key, request: this.request }),
        identity: this.identities[tv.host] ?? null,
        // A new key for the same TV: keep what is known of its power, so the
        // lifecycle log does not say "on" again.
        snapshot:
          old && old.host === tv.host
            ? { ...EMPTY_SNAPSHOT(), on: old.snapshot.on }
            : EMPTY_SNAPSHOT(),
        error: null,
        polledAt: 0,
        offUntil: 0,
        channels: null,
        channelsAt: 0,
      });
    }
    this.lastStatus = null;
    this.lastTransports.clear();
    this.lastDevices = null;
    await this.publishDevices();
    await this.pollAll({ force: true });
    this.startTimer();
  }

  startTimer() {
    clearInterval(this.timer);
    this.timer = null;
    if (!this.timers || this.stopped) {
      return;
    }
    this.timer = setInterval(() => {
      this.pollAll().catch((err) => this.logger.error('Reading the TVs failed', err));
    }, this.config.pollIntervalMs);
    this.timer.unref?.();
  }

  async stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.timer = null;
    await this.polling;
    await this.store.flush();
  }

  // --- Logs: one line on the first failure, one on recovery ---------------------

  problem(key, message, err) {
    const detail = err ? `: ${err.message}` : '';
    if (this.problems.has(key)) {
      this.logger.debug(`${message}${detail}`);
      return;
    }
    this.problems.add(key);
    this.logger.warn(`${message}${detail}`);
  }

  recovered(key, message) {
    if (this.problems.delete(key) && message) {
      this.logger.info(message);
    }
  }

  label(record) {
    return `TV ${record.slot}`;
  }

  // --- Reading the TVs ------------------------------------------------------------

  /** Reads every TV (skipping one read less than half a period ago), then publishes. */
  pollAll({ force = false } = {}) {
    if (this.polling) {
      return this.polling;
    }
    this.polling = (async () => {
      const half = this.config.pollIntervalMs / 2;
      const due = [...this.records.values()].filter(
        (record) => force || this.now() - record.polledAt >= half,
      );
      await Promise.all(due.map((record) => this.poll(record)));
      await this.publishAll();
    })().finally(() => {
      this.polling = null;
    });
    return this.polling;
  }

  /** Reads one TV into its snapshot. Never throws. */
  async poll(record) {
    record.polledAt = this.now();
    const { client } = record;
    let info = null;
    if (!record.identity) {
      try {
        info = await client.deviceInfo();
      } catch (err) {
        if (err.kind === ERROR_KINDS.UNREACHABLE) {
          this.markOff(record);
          return;
        }
        // An older firmware without rootservice.xml: the pairing tells the rest.
      }
    }
    if (this.now() < record.offUntil) {
      this.markOff(record);
      return;
    }
    try {
      const volume = await client.volume();
      const channel = await client.currentChannel();
      if (!record.identity) {
        this.setIdentity(record, info ?? {});
      }
      if (volume.max > 0 && volume.max !== record.identity.volumeMax) {
        this.setIdentity(record, { ...record.identity, volumeMax: volume.max });
      }
      this.markOn(record, { paired: true, volume, channel });
      record.error = null;
      this.recovered(`read:${record.slot}`, `${this.label(record)} read again`);
    } catch (err) {
      if (err.kind === ERROR_KINDS.UNREACHABLE) {
        client.session = null;
        this.markOff(record);
        return;
      }
      if (!record.identity && info?.uuid) {
        this.setIdentity(record, info);
      }
      record.error = err.kind ?? ERROR_KINDS.PROTOCOL;
      this.markOn(record, { paired: false, volume: null, channel: null });
      this.problem(`read:${record.slot}`, `${this.label(record)} cannot be read`, err);
    }
  }

  markOn(record, { paired, volume, channel }) {
    if (record.snapshot.on !== true) {
      this.logger.info(`${this.label(record)} is on`);
    }
    record.snapshot = { on: true, paired, volume, channel };
  }

  markOff(record) {
    if (record.snapshot.on === true) {
      this.logger.info(`${this.label(record)} is off or unreachable`);
    }
    record.snapshot = { ...EMPTY_SNAPSHOT(), on: false };
  }

  setIdentity(record, info) {
    const identity = {
      platformId: info.platformId ?? platformIdFor(info, record.host),
      model: info.model ?? null,
      friendlyName: info.friendlyName ?? null,
      volumeMax: info.volumeMax ?? null,
    };
    record.identity = identity;
    this.identities[record.host] = identity;
    this.store.save({ identities: this.identities });
  }

  // --- Publishing to Gladys --------------------------------------------------------

  /** The records with a device, one per identity (the first slot wins). */
  published() {
    const seen = new Set();
    return [...this.records.values()].filter((record) => {
      if (!record.identity || seen.has(record.identity.platformId)) {
        return false;
      }
      seen.add(record.identity.platformId);
      return true;
    });
  }

  async publishDevices() {
    const devices = this.published().map((record) =>
      buildDevice(this.gladys, record, this.language),
    );
    const json = JSON.stringify(devices);
    if (json === this.lastDevices) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.lastDevices = json;
      this.recovered('devices', 'Devices published again');
    } catch (err) {
      this.problem('devices', 'Publishing the devices failed', err);
    }
  }

  statesOf(record) {
    const ids = deviceIds(this.gladys, record.identity.platformId);
    const values = featureValues(record.snapshot);
    const states = [];
    for (const [key, value] of Object.entries(values)) {
      if (value === null || PUSH_KEYS.has(key)) {
        continue;
      }
      const id = ids.feature(key);
      states.push(
        typeof value === 'string'
          ? { device_feature_external_id: id, text: value }
          : { device_feature_external_id: id, state: value },
      );
    }
    return states;
  }

  async publishAll() {
    if (this.stopped) {
      return;
    }
    await this.publishDevices();
    const records = this.published();
    const states = records.flatMap((record) => this.statesOf(record));
    try {
      const result = await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
      this.recovered('states', 'States accepted again');
      if (result?.count > 0) {
        this.refreshWidgets();
      }
    } catch (err) {
      this.problem('states', 'States refused by Gladys', err);
    }
    await this.publishTransports(records);
    await this.publishConnectionStatus();
  }

  async publishTransports(records) {
    const entries = [];
    for (const record of records) {
      if (record.snapshot.on === null) {
        continue;
      }
      const externalId = deviceIds(this.gladys, record.identity.platformId).device;
      const transport = record.snapshot.on
        ? DEVICE_TRANSPORTS.LOCAL
        : DEVICE_TRANSPORTS.UNREACHABLE;
      if (this.lastTransports.get(externalId) !== transport) {
        entries.push({ external_id: externalId, transport });
      }
    }
    if (!entries.length) {
      return;
    }
    try {
      await this.gladys.publishTransports(entries);
      for (const entry of entries) {
        this.lastTransports.set(entry.external_id, entry.transport);
      }
    } catch (err) {
      this.problem('transports', 'Transport badges refused', err);
    }
  }

  /** What the configuration screen says: null when all is well. */
  connectionProblem() {
    if (this.config.invalidSlots.length) {
      return CONNECTION_TEXT.badAddress;
    }
    if (!this.records.size) {
      return CONNECTION_TEXT.noTv;
    }
    for (const record of this.records.values()) {
      if (!record.key && record.snapshot.on !== false) {
        return CONNECTION_TEXT.noKey;
      }
      if (record.error === ERROR_KINDS.BAD_KEY) {
        return CONNECTION_TEXT.badKey;
      }
    }
    return null;
  }

  async publishConnectionStatus() {
    const problem = this.connectionProblem();
    const json = JSON.stringify(problem);
    if (json === this.lastStatus) {
      return;
    }
    try {
      if (problem) {
        await this.gladys.setConnectionStatus(false, problem);
      } else {
        await this.gladys.setConnectionStatus(true);
      }
      this.lastStatus = json;
    } catch (err) {
      this.problem('status', 'Connection status refused', err);
    }
  }

  refreshWidgets() {
    for (const key of WIDGET_KEYS) {
      Promise.resolve(this.gladys.requestWidgetRefresh(key)).catch(() => {});
    }
  }

  /** A device was added in Gladys: its states again, now that its features exist. */
  async onDeviceCreated(device) {
    this.gladys.forgetPublishedStates(device.external_id);
    await this.publishAll();
    this.refreshWidgets();
  }

  async rediscover() {
    this.lastDevices = null;
    for (const record of this.records.values()) {
      if (!record.identity) {
        record.polledAt = 0;
      }
    }
    await this.pollAll({ force: true });
  }

  // --- Finding a TV ---------------------------------------------------------------

  recordOfDevice(externalId) {
    const platformId = platformIdOf(this.gladys, externalId);
    return this.published().find((record) => record.identity.platformId === platformId) ?? null;
  }

  /** The TV of a device external id; the first TV when none is given. */
  target(externalId) {
    const records = this.published();
    if (!records.length) {
      throw new ActionFailure(ERROR_TEXT.noTv);
    }
    if (!externalId) {
      return records[0];
    }
    const record = this.recordOfDevice(externalId);
    if (!record) {
      throw new ActionFailure(ERROR_TEXT.unknownTv);
    }
    return record;
  }

  /** The name the user gave the TV in Gladys, else the proposed one. */
  nameOf(record) {
    const externalId = deviceIds(this.gladys, record.identity.platformId).device;
    const device = (this.gladys.devices ?? []).find((item) => item.external_id === externalId);
    return device?.name || tvName(record.identity, record.host);
  }

  // --- Commands --------------------------------------------------------------------

  /** Runs a command; a failure becomes an ActionFailure (red in Gladys). */
  async run(record, command) {
    try {
      return await command(record.client);
    } catch (err) {
      if (err.kind === ERROR_KINDS.UNREACHABLE) {
        this.markOff(record);
        await this.publishAll();
      } else if (err.kind === ERROR_KINDS.BAD_KEY || err.kind === ERROR_KINDS.NO_KEY) {
        record.error = err.kind;
      }
      if (!(err instanceof NetcastError) && !(err instanceof ActionFailure)) {
        this.logger.error(`Command to ${this.label(record)} failed`, err);
      }
      throw commandFailure(err);
    }
  }

  /** Reads the TV again after a command, so Gladys and the widgets follow. */
  async refresh(record) {
    await this.poll(record);
    await this.publishAll();
  }

  async setValue(device, feature, value) {
    const record = this.recordOfDevice(device.external_id);
    if (!record) {
      throw new ActionFailure(ERROR_TEXT.unknownTv);
    }
    const key = feature.external_id.slice(device.external_id.length + 1);
    switch (key) {
      case FEATURE_KEYS.POWER:
        return this.setPower(record, Number(value) === 1);
      case FEATURE_KEYS.VOLUME:
        return this.setVolume(record, Number(value));
      case FEATURE_KEYS.MUTE:
        return this.setMute(record, Number(value) === 1);
      case FEATURE_KEYS.CHANNEL:
        await this.setChannel(record, Number(value));
        return undefined;
      case FEATURE_KEYS.VOLUME_UP:
      case FEATURE_KEYS.VOLUME_DOWN:
      case FEATURE_KEYS.CHANNEL_UP:
      case FEATURE_KEYS.CHANNEL_DOWN:
        await this.sendKey(record, key);
        return undefined;
      default:
        throw new Error(`Feature ${key} is read-only`);
    }
  }

  async setPower(record, on) {
    if (on) {
      if (record.snapshot.on === true) {
        return;
      }
      throw new ActionFailure(ERROR_TEXT.turnOn);
    }
    if (record.snapshot.on === false) {
      return;
    }
    await this.run(record, (client) => client.sendKey('power'));
    this.logger.info(`${this.label(record)}: turned off`);
    record.offUntil = this.now() + POWER_OFF_GRACE_MS;
    this.markOff(record);
    await this.publishAll();
  }

  async sendKey(record, key, repeat = 1) {
    if (KEY_CODES[key] === undefined) {
      throw new ActionFailure(ERROR_TEXT.badKeyName);
    }
    const count = Math.min(MAX_REPEAT, Math.max(1, Math.trunc(Number(repeat)) || 1));
    if (key === 'power') {
      await this.setPower(record, false);
      return 1;
    }
    for (let press = 0; press < count; press += 1) {
      if (press > 0) {
        await this.sleep(this.stepDelayMs);
      }
      await this.run(record, (client) => client.sendKey(key));
    }
    this.logger.info(`${this.label(record)}: key ${key}${count > 1 ? ` ×${count}` : ''}`);
    await this.refresh(record);
    return count;
  }

  async setVolume(record, target) {
    if (!Number.isFinite(target)) {
      throw new ActionFailure(ERROR_TEXT.refused);
    }
    // Two passes, as pylgnetcast does: a press may be lost while the TV
    // draws its volume bar.
    for (let pass = 0; pass < 2; pass += 1) {
      const volume = await this.run(record, (client) => client.volume());
      const wanted = Math.round(Math.min(volume.max, Math.max(volume.min, target)));
      const diff = wanted - volume.level;
      if (diff === 0) {
        break;
      }
      const key = diff > 0 ? 'volume_up' : 'volume_down';
      for (let step = 0; step < Math.min(Math.abs(diff), MAX_VOLUME_STEPS); step += 1) {
        await this.run(record, (client) => client.sendKey(key));
        await this.sleep(this.stepDelayMs);
      }
    }
    this.logger.info(`${this.label(record)}: volume set to ${Math.round(target)}`);
    await this.refresh(record);
  }

  async setMute(record, muted) {
    const volume = await this.run(record, (client) => client.volume());
    if (volume.muted !== muted) {
      await this.run(record, (client) => client.sendKey('mute'));
      this.logger.info(`${this.label(record)}: ${muted ? 'muted' : 'unmuted'}`);
    }
    await this.refresh(record);
  }

  async channelList(record) {
    if (!record.channels || this.now() - record.channelsAt > CHANNELS_TTL_MS) {
      record.channels = await this.run(record, (client) => client.channels());
      record.channelsAt = this.now();
    }
    return record.channels;
  }

  /** Switches to a channel number: from the TV's list, else by typing its digits. */
  async setChannel(record, number) {
    if (!Number.isInteger(number) || number < 1 || number > 9999) {
      throw new ActionFailure(ERROR_TEXT.badChannel);
    }
    const channels = await this.channelList(record);
    const matches = channels.filter((item) => (item.displayMajor ?? item.major) === number);
    const current = record.snapshot.channel;
    const match =
      matches.find((item) => current && item.type === current.type) ?? matches[0] ?? null;
    if (match) {
      await this.run(record, (client) => client.changeChannel(match));
    } else {
      for (const key of [...digitKeys(number), 'ok']) {
        await this.run(record, (client) => client.sendKey(key));
        await this.sleep(this.stepDelayMs);
      }
    }
    this.logger.info(`${this.label(record)}: channel ${number}`);
    await this.refresh(record);
    return match ? channelLabel(match) : String(number);
  }

  // --- Configuration actions --------------------------------------------------------

  recordOfSlot(slot) {
    const record = this.records.get(Number(slot) || 1);
    if (!record) {
      throw new ActionFailure(ERROR_TEXT.noSlot);
    }
    return record;
  }

  async showKey(slot) {
    const record = this.recordOfSlot(slot);
    await this.run(record, (client) => client.showKey());
    this.logger.info(`${this.label(record)}: pairing key shown on screen`);
    return render(REPORT_TEXT.keyShown, record.slot);
  }

  async testConnection() {
    if (!this.records.size) {
      throw new ActionFailure(ERROR_TEXT.noTv);
    }
    const lines = [];
    let failed = false;
    for (const record of this.records.values()) {
      try {
        const info = await record.client.deviceInfo().catch((err) => {
          if (err.kind === ERROR_KINDS.UNREACHABLE) {
            throw err;
          }
          return null;
        });
        await record.client.authenticate();
        record.error = null;
        const name = info?.model ? `LG ${info.model}` : record.host;
        lines.push(render(REPORT_TEXT.ok, record.slot, name));
      } catch (err) {
        failed = true;
        const reason = ERROR_TEXT[err.kind] ?? ERROR_TEXT[ERROR_KINDS.PROTOCOL];
        lines.push(
          Object.fromEntries(
            Object.keys(reason).map((lang) => [
              lang,
              pick(REPORT_TEXT.failed, lang)(record.slot, reason[lang]),
            ]),
          ),
        );
      }
    }
    const message = Object.fromEntries(
      ['en', 'fr', 'de', 'es'].map((lang) => [lang, lines.map((line) => line[lang]).join('\n')]),
    );
    this.pollAll({ force: true }).catch(() => {});
    if (failed) {
      throw new ActionFailure(message);
    }
    return message;
  }
}
