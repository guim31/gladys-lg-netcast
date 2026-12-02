// -----------------------------------------------------------------------------
// Dashboard widgets: valid content (the core budget) in every state and
// language, the buttons that can be hidden, the actions.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { FakeNetcast } from './helpers/fakeNetcast.js';
import { HOST_1, createWorld, deviceOf } from './helpers/world.js';
import { ERROR_TEXT } from '../src/texts.js';
import { DEFAULT_KEYS, chosenKeys } from '../src/widgets.js';

const LANGS = ['en', 'fr', 'de', 'es'];

const states = {
  'on a channel': () => new FakeNetcast(),
  'on HDMI, muted': () => {
    const tv = new FakeNetcast();
    tv.watchHdmi();
    tv.muted = true;
    return tv;
  },
  off: () => new FakeNetcast({ on: false }),
};

for (const [label, make] of Object.entries(states)) {
  test(`the widgets are valid contents (${label})`, async () => {
    const { gladys, app } = await createWorld({ tvs: { [HOST_1]: make() } });
    try {
      for (const language of LANGS) {
        for (const key of ['remote', 'keys']) {
          const ack = await gladys.fake.widgetGet(key, { settings: {}, language });
          assert.equal(ack.success, true);
          assert.deepEqual(validateWidgetContent(ack.data.content), [], `${key} ${language}`);
        }
      }
    } finally {
      await app.stop();
    }
  });
}

test('the remote shows the channel and the volume, and its buttons can be hidden', async () => {
  const { gladys, app } = await createWorld();
  try {
    const { content } = (await gladys.fake.widgetGet('remote', { settings: {}, language: 'fr' }))
      .data;
    const [status, ...buttons] = content.components;
    assert.deepEqual(
      status.items.map((item) => item.value),
      ['Allumé', '2 · France 2', 12],
    );
    assert.deepEqual(
      buttons.map((button) => button.action.key),
      ['power', 'volume_down', 'volume_up', 'mute'],
    );
    const hidden = await gladys.fake.widgetGet('remote', {
      settings: { show_power: false, show_volume: false, show_mute: false },
      language: 'fr',
    });
    assert.equal(hidden.data.content.components.length, 1);
  } finally {
    await app.stop();
  }
});

test('the remote buttons act on the TV; Turn off says so', async () => {
  const { gladys, app, tvs } = await createWorld();
  try {
    for (const key of ['volume_up', 'mute']) {
      const ack = await gladys.fake.widgetAction('remote', key, {}, { settings: {} });
      assert.equal(ack.success, true);
    }
    const off = await gladys.fake.widgetAction('remote', 'power', {}, { settings: {} });
    assert.equal(off.success, true);
    assert.match(JSON.stringify(off.data), /LG 42LM670S-ZA éteint/);
    assert.deepEqual(tvs[HOST_1].pressed, ['volume_up', 'mute', 'power']);
    const failed = await gladys.fake.widgetAction('remote', 'volume_up', {}, { settings: {} });
    assert.equal(failed.success, false);
    assert.equal(failed.error.fr, ERROR_TEXT.unreachable.fr);
  } finally {
    await app.stop();
  }
});

test('the widget shows the name given in Gladys', async () => {
  const { gladys, app } = await createWorld();
  try {
    const { device } = deviceOf(gladys);
    gladys.devices.push({ ...device, name: 'Télé de la cuisine' });
    const ack = await gladys.fake.widgetGet('keys', { settings: {}, language: 'fr' });
    assert.equal(ack.data.content.components[0].items[0].label, 'Télé de la cuisine');
  } finally {
    await app.stop();
  }
});

test('the keys widget: four keys of the settings, "none" hides one', async () => {
  assert.deepEqual(chosenKeys({}), [...DEFAULT_KEYS]);
  assert.deepEqual(chosenKeys({ key_1: 'red', key_2: 'none', key_3: 'power', key_4: 'x' }), [
    'red',
    null,
    'home',
    'back',
  ]);
  const { gladys, app, tvs } = await createWorld();
  try {
    const settings = { key_1: 'ok', key_2: 'none' };
    const { content } = (await gladys.fake.widgetGet('keys', { settings, language: 'de' })).data;
    assert.deepEqual(
      content.components.slice(1).map((button) => [button.label, button.action.key]),
      [
        ['OK', 'key_1'],
        ['Home', 'key_3'],
        ['Zurück', 'key_4'],
      ],
    );
    const ack = await gladys.fake.widgetAction('keys', 'key_1', { key: 'ok' }, { settings });
    assert.equal(ack.success, true);
    assert.deepEqual(tvs[HOST_1].pressed, ['ok']);
  } finally {
    await app.stop();
  }
});

test('without a TV, the widgets ask for one', async () => {
  const { gladys, app } = await createWorld({ config: {} });
  try {
    const ack = await gladys.fake.widgetGet('remote', { settings: {}, language: 'en' });
    assert.match(ack.data.content.components[0].text, /No LG TV yet/);
    const action = await gladys.fake.widgetAction('remote', 'mute', {}, { settings: {} });
    assert.equal(action.success, false);
  } finally {
    await app.stop();
  }
});
