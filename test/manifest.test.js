// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_CONFIG, LANGUAGES, POLL_INTERVALS } from '../src/config.js';
import { WIDGET_KEYS } from '../src/hub.js';
import { KEYS } from '../src/netcast/keys.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { DEFAULT_KEYS, NO_KEY, WIDGETS } from '../src/widgets.js';
import { createWorld } from './helpers/world.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const allFields = [
  ...(manifest.config_schema ?? []),
  ...[...(manifest.actions ?? []), ...(manifest.scene_actions ?? [])].flatMap(
    (item) => item.fields ?? [],
  ),
  ...(manifest.widgets ?? []).flatMap((widget) => widget.settings ?? []),
];

const keysOf = (list) => (list ?? []).map((entry) => entry.key);

function minGladysVersion() {
  const match = manifest.gladys_version.match(/>=\s*(\d+)\.(\d+)\.(\d+)/);
  assert.ok(match, 'gladys_version must declare a minimum version');
  return match.slice(1).map(Number);
}

test('identity: name, image, cover, local transport, multimedia category', () => {
  assert.equal(manifest.name, 'LG NetCast TV');
  assert.equal(manifest.type, 'device');
  assert.match(manifest.docker_image, /^ghcr\.io\/guim31\/gladys-lg-netcast:/);
  assert.equal(
    manifest.cover_image,
    'https://raw.githubusercontent.com/guim31/gladys-lg-netcast/main/cover.png',
  );
  assert.deepEqual(manifest.transports, ['local']);
  assert.deepEqual(manifest.categories, ['multimedia']);
  // NetCast TVs cannot be woken over the network, and need no discovery.
  assert.equal(manifest.network_wake, undefined);
  assert.equal(manifest.network_discovery, undefined);
});

test('scene actions and widgets require Gladys >= 5.1.0', () => {
  const [major, minor] = minGladysVersion();
  assert.ok(major > 5 || (major === 5 && minor >= 1));
  assert.equal(manifest.scene_triggers, undefined);
});

test('every manifest action has a handler', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  assert.deepEqual(keysOf(manifest.actions), ['show_pairing_key', 'test_connection']);
  for (const action of manifest.actions) {
    const ack = await world.gladys.fake.action(action.key, {});
    assert.equal(ack.success, true, `${action.key}: ${JSON.stringify(ack.error)}`);
  }
});

test('every scene action has a handler, and returns the declared outputs', async (t) => {
  assert.deepEqual(keysOf(manifest.scene_actions), Object.keys(SCENE_ACTIONS));
  const world = await createWorld();
  t.after(() => world.app.stop());
  for (const action of manifest.scene_actions) {
    const fields = Object.fromEntries(
      action.fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]),
    );
    const ack = await world.gladys.fake.sceneAction(action.key, fields);
    assert.equal(ack.success, true, JSON.stringify(ack.error));
    assert.deepEqual(Object.keys(ack.data.outputs), keysOf(action.outputs));
  }
});

test('the key lists of the scene action and the widget are the keys of the code', () => {
  const sceneKeys = manifest.scene_actions[0].fields.find((f) => f.key === 'key');
  assert.deepEqual(
    sceneKeys.options.map((o) => o.value),
    KEYS.filter((key) => key !== 'power'),
  );
  const widget = manifest.widgets.find((w) => w.key === 'keys');
  widget.settings
    .filter((f) => f.key.startsWith('key_'))
    .forEach((field, index) => {
      assert.deepEqual(
        field.options.map((o) => o.value),
        [...KEYS.filter((key) => key !== 'power'), NO_KEY],
      );
      assert.equal(field.default, DEFAULT_KEYS[index]);
    });
});

test('every widget key has a handler', async (t) => {
  assert.deepEqual(keysOf(manifest.widgets), [...WIDGET_KEYS]);
  assert.deepEqual(Object.keys(WIDGETS), [...WIDGET_KEYS]);
  const world = await createWorld();
  t.after(() => world.app.stop());
  for (const key of WIDGET_KEYS) {
    const ack = await world.gladys.fake.widgetGet(key, { settings: {} });
    assert.equal(ack.success, true, ack.error);
  }
});

test('config_schema defaults and options stay consistent with the code', () => {
  for (const field of manifest.config_schema) {
    if (field.default !== undefined) {
      assert.equal(DEFAULT_CONFIG[field.key], field.default, field.key);
    }
  }
  const options = (key) =>
    manifest.config_schema.find((f) => f.key === key).options.map((o) => o.value);
  assert.deepEqual(options('language'), LANGUAGES);
  assert.deepEqual(options('poll_interval'), POLL_INTERVALS);
  assert.deepEqual(
    Object.keys(DEFAULT_CONFIG).sort(),
    manifest.config_schema
      .filter((f) => f.type !== 'section')
      .map((f) => f.key)
      .sort(),
  );
});

test('section fields are purely presentational', () => {
  const sections = manifest.config_schema.filter((f) => f.type === 'section');
  assert.ok(sections.length > 0);
  for (const section of sections) {
    assert.equal(section.required, undefined);
    assert.equal(section.default, undefined);
    assert.equal(section.placeholder, undefined);
    assert.ok(!(section.key in DEFAULT_CONFIG));
  }
});

test('dynamic selects declare a source and no static options', () => {
  const dynamicSelects = allFields.filter((f) => f.source !== undefined);
  assert.ok(dynamicSelects.length > 0);
  for (const field of dynamicSelects) {
    assert.equal(field.source, 'devices');
    assert.equal(field.options, undefined);
  }
});

test('number fields have integer bounds and defaults (the form has no step)', () => {
  for (const field of allFields.filter((f) => f.type === 'number')) {
    for (const key of ['min', 'max', 'default']) {
      if (field[key] !== undefined) {
        assert.ok(Number.isInteger(field[key]), `${field.key}.${key}`);
      }
    }
  }
});

test('actions declare no secret field, no required field (no default is applied)', () => {
  for (const action of manifest.actions ?? []) {
    for (const field of action.fields ?? []) {
      assert.notEqual(field.type, 'secret');
      assert.notEqual(field.required, true);
    }
  }
});

test('widget settings hold no secret and at most 10 fields', () => {
  for (const widget of manifest.widgets) {
    assert.ok(widget.settings.length <= 10, `${widget.key}: too many settings`);
    for (const field of widget.settings) {
      assert.ok(['string', 'number', 'boolean', 'select', 'multi_select'].includes(field.type));
    }
  }
});

test('the manifest version is the package version, and the image is tagged with it', () => {
  assert.equal(manifest.version, pkg.version);
  assert.ok(manifest.docker_image.endsWith(`:${manifest.version}`));
});

test('the catalog description holds 10 to 100 characters per language', () => {
  for (const [lang, text] of Object.entries(manifest.description)) {
    assert.ok(text.length >= 10 && text.length <= 100, `description.${lang}: ${text.length}`);
  }
});

test('the manifest stays under the 100 KB the store indexer reads', async () => {
  const bytes = (await readFile(new URL('../gladys-assistant-integration.json', import.meta.url)))
    .length;
  assert.ok(bytes < 95 * 1024, `${bytes} bytes`);
});
