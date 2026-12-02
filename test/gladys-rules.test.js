// -----------------------------------------------------------------------------
// Conformity with the Gladys core, on every device discovered from realistic
// fixtures (test/fixtures/netcast/, the answers pylgnetcast parses): one or
// two TVs, on a channel, on an HDMI input, muted, off, not paired, a firmware
// without rootservice.xml, in every feature-name language.
//
// The table (test/fixtures/gladys-feature-table.json) is extracted from the
// core code: a category/type couple missing there shows as "undefined" or
// without icon in Gladys, a poll frequency outside its list is a 400 on
// discovery, a feature without min/max is a 422 on "Add to Gladys".
// Do not loosen this test to make it pass: fix the integration.
// (Adapted from guim31/gladys-wled and guim31/gladys-philips-tv.)
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PUSH_KEYS } from '../src/devices.js';
import { FakeNetcast, KEY } from './helpers/fakeNetcast.js';
import { HOST_1, HOST_2, MemoryStore, createWorld } from './helpers/world.js';

const table = JSON.parse(
  await readFile(new URL('./fixtures/gladys-feature-table.json', import.meta.url), 'utf8'),
);

const two = {
  tv_1_host: HOST_1,
  tv_1_key: KEY,
  tv_2_host: `http://${HOST_2}:8080/`,
  tv_2_key: KEY,
};

// Keys allowed to publish nothing in a scenario (off, input, unpaired).
const OPTIONAL = new Set(['volume', 'mute', 'channel', 'channel_name', 'input']);

const scenarios = [
  { label: 'one TV on a channel', tvs: () => ({ [HOST_1]: new FakeNetcast() }) },
  {
    label: 'one TV on HDMI, muted',
    tvs: () => {
      const tv = new FakeNetcast();
      tv.watchHdmi();
      tv.muted = true;
      return { [HOST_1]: tv };
    },
  },
  {
    label: 'one TV not paired',
    config: { tv_1_host: HOST_1 },
    tvs: () => ({ [HOST_1]: new FakeNetcast() }),
  },
  {
    label: 'one TV without rootservice.xml',
    tvs: () => ({ [HOST_1]: new FakeNetcast({ rootservice: false }) }),
  },
  {
    label: 'one TV known from the store, off',
    store: () =>
      new MemoryStore({
        identities: { [HOST_1]: { platformId: 'uuid-abc12345', model: '47LA860V' } },
      }),
    tvs: () => ({ [HOST_1]: new FakeNetcast({ on: false }) }),
  },
  ...['en', 'fr', 'de', 'es'].map((language) => ({
    label: `two TVs, names in ${language}`,
    config: { ...two, language },
    count: 2,
    tvs: () => {
      const second = new FakeNetcast({ uuid: '0b7e9c1d-1111-4111-8111-0a1b2c3d4e60' });
      second.maxVolume = 64;
      return { [HOST_1]: new FakeNetcast(), [HOST_2]: second };
    },
  })),
];

for (const scenario of scenarios) {
  test(`every discovered device follows the Gladys rules (${scenario.label})`, async () => {
    const { gladys, app } = await createWorld({
      ...(scenario.config ? { config: scenario.config } : {}),
      ...(scenario.store ? { store: scenario.store() } : {}),
      tvs: scenario.tvs(),
    });
    try {
      const devices = gladys.fake.discoveredDevices;
      assert.equal(devices.length, scenario.count ?? 1);
      assert.equal(new Set(devices.map((device) => device.external_id)).size, devices.length);

      for (const device of devices) {
        const where = device.name;

        // should_poll: true if and only if poll_frequency is provided, in ms.
        if (device.poll_frequency === undefined) {
          assert.notEqual(device.should_poll, true, `${where}: should_poll without poll_frequency`);
        } else {
          assert.equal(device.should_poll, true, `${where}: poll_frequency without should_poll`);
          assert.ok(
            table.poll_frequencies_ms.includes(device.poll_frequency),
            `${where}: poll_frequency ${device.poll_frequency} is not one of ${table.poll_frequencies_ms}`,
          );
        }
        for (const param of device.params ?? []) {
          assert.ok(!/^GLADYS_/i.test(param.name), `${where}: reserved param ${param.name}`);
          assert.equal(typeof param.value, 'string');
        }

        assert.ok(device.features.length > 0, `${where}: no feature`);
        const externalIds = new Set();
        const names = new Set();
        for (const feature of device.features) {
          const at = `${where} / ${feature.name}`;
          const pair = table.pairs[`${feature.category}/${feature.type}`];
          assert.ok(
            pair,
            `${at}: ${feature.category}/${feature.type} is not a couple Gladys knows`,
          );
          assert.ok(
            pair.label_en && pair.label_fr && pair.icon,
            `${at}: couple without label or icon`,
          );

          assert.equal(typeof feature.min, 'number', `${at}: min must be a number`);
          assert.equal(typeof feature.max, 'number', `${at}: max must be a number`);
          assert.ok(
            Number.isFinite(feature.min) && Number.isFinite(feature.max),
            `${at}: finite min/max`,
          );
          assert.ok(feature.min <= feature.max, `${at}: min > max`);
          assert.equal(typeof feature.read_only, 'boolean', `${at}: read_only must be a boolean`);
          assert.equal(
            typeof feature.has_feedback,
            'boolean',
            `${at}: has_feedback must be a boolean`,
          );
          if (feature.unit !== undefined) {
            assert.ok(table.units.includes(feature.unit), `${at}: unknown unit ${feature.unit}`);
          }

          assert.ok(!externalIds.has(feature.external_id), `${at}: duplicate external_id`);
          externalIds.add(feature.external_id);
          assert.ok(!names.has(feature.name), `${at}: duplicate feature name on the device`);
          names.add(feature.name);

          // The option lists, as the core's normalizeSupportedOptions wants them.
          const isSelect = feature.category === 'text' && feature.type === 'select';
          if (feature.supported_options !== undefined) {
            assert.ok(isSelect, `${at}: string options belong to text/select features only`);
            assert.ok(feature.supported_options.length > 0, `${at}: no option`);
            const values = feature.supported_options.map((option) => `${option.value}`);
            assert.equal(new Set(values).size, values.length, `${at}: duplicate option values`);
            for (const option of feature.supported_options) {
              assert.ok(
                typeof option.value === 'string' && option.value.trim().length > 0,
                `${at}: option value`,
              );
              assert.ok(
                typeof option.label === 'string' && option.label.trim().length > 0,
                `${at}: option label`,
              );
              assert.ok(Number.isInteger(option.sort_order), `${at}: option sort_order`);
            }
          } else {
            assert.ok(!isSelect, `${at}: a select without options`);
          }

          // The value published from the fixtures fits the feature.
          const key = feature.external_id.slice(device.external_id.length + 1);
          const value = gladys.fake.lastState(feature.external_id);
          if (PUSH_KEYS.has(key)) {
            assert.equal(value, undefined, `${at}: a push button has no state`);
            assert.equal(feature.read_only, false, `${at}: a push button is writable`);
            continue;
          }
          if (value === undefined) {
            assert.ok(OPTIONAL.has(key), `${at}: no state published`);
            continue;
          }
          if (feature.category === 'text') {
            assert.equal(typeof value, 'string', `${at}: ${value} is not a text`);
            assert.ok(value.trim().length > 0, `${at}: empty text`);
            if (isSelect) {
              assert.ok(
                feature.supported_options.some((option) => option.value === value),
                `${at}: ${value} is not one of the options`,
              );
            }
          } else {
            assert.equal(typeof value, 'number', `${at}: ${value} is not a number`);
            assert.ok(
              value >= feature.min && value <= feature.max,
              `${at}: ${value} out of bounds`,
            );
            assert.ok(Number.isInteger(value), `${at}: ${value} is not an integer`);
          }
        }
      }
    } finally {
      await app.stop();
    }
  });
}
