// -----------------------------------------------------------------------------
// A test world: the SDK's fake Gladys, the integration wired by src/app.js,
// fake NetCast TVs reached through the HTTP seam, an in-memory store, a
// manual clock and no timer.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { FakeNetcast, KEY, fakeRequest } from './fakeNetcast.js';

export const HOST_1 = '192.0.2.21';
export const HOST_2 = '192.0.2.22';

export class MemoryStore {
  constructor(data = {}) {
    this.data = structuredClone(data);
    this.saves = 0;
  }
  async load() {
    return structuredClone(this.data);
  }
  save(data) {
    this.data = structuredClone(data);
    this.saves += 1;
    return Promise.resolve();
  }
  flush() {
    return Promise.resolve();
  }
}

/** A logger that keeps every line, by level. */
export function captureLogger() {
  const lines = { debug: [], info: [], warn: [], error: [] };
  const logger = Object.fromEntries(
    Object.keys(lines).map((level) => [level, (...args) => lines[level].push(args.join(' '))]),
  );
  return { logger, lines };
}

export async function createWorld({
  config = { tv_1_host: HOST_1, tv_1_key: KEY },
  tvs = { [HOST_1]: new FakeNetcast() },
  store = new MemoryStore(),
  logger,
  devices = [],
  timers = false,
} = {}) {
  const clock = { now: 1_800_000_000_000 };
  const gladys = createFakeGladys({ config, devices });
  const app = registerHandlers(gladys, {
    store,
    request: fakeRequest(tvs),
    timers,
    now: () => clock.now,
    sleep: async () => {},
    logger: logger ?? captureLogger().logger,
  });
  await gladys.connect();
  await app.ready;
  return { gladys, app, hub: app.hub, tvs, store, clock };
}

/** The first discovered device, and a feature of it by key. */
export function deviceOf(gladys, index = 0) {
  const device = gladys.fake.discoveredDevices[index];
  const feature = (key) => device.features.find((item) => item.external_id.endsWith(`:${key}`));
  return { device, feature };
}
