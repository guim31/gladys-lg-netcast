// -----------------------------------------------------------------------------
// The integration end to end, against the SDK's fake Gladys and fake NetCast
// TVs: discovery, states, power, volume, mute, channels, pairing, actions,
// the poll timer, and the logs.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeNetcast, KEY } from './helpers/fakeNetcast.js';
import {
  HOST_1,
  HOST_2,
  MemoryStore,
  captureLogger,
  createWorld,
  deviceOf,
} from './helpers/world.js';
import { CONNECTION_TEXT, ERROR_TEXT } from '../src/texts.js';

const state = (gladys, feature) => gladys.fake.lastState(feature.external_id);

test('a paired TV becomes a device named after its model, keyed by its UUID', async () => {
  const { gladys, app, store } = await createWorld();
  try {
    const { device, feature } = deviceOf(gladys);
    assert.equal(device.name, 'LG 42LM670S-ZA');
    assert.equal(
      device.external_id,
      gladys.externalId('tv:uuid-9f1c2a3b000040008000' + '0a1b2c3d4e5f'),
    );
    assert.equal(device.should_poll, false);
    assert.deepEqual(device.params, [
      { name: 'NETCAST_HOST', value: HOST_1 },
      { name: 'NETCAST_MODEL', value: '42LM670S-ZA' },
    ]);
    assert.equal(state(gladys, feature('power')), 1);
    assert.equal(state(gladys, feature('volume')), 12);
    assert.equal(state(gladys, feature('mute')), 0);
    assert.equal(state(gladys, feature('channel')), 2);
    assert.equal(state(gladys, feature('channel_name')), 'France 2');
    assert.equal(state(gladys, feature('input')), 'TV');
    assert.equal(feature('volume').max, 100);
    assert.equal(feature('mute').name, 'Muet');
    assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
    assert.equal(gladys.fake.transports.at(-1).transport, 'local');
    assert.equal(store.data.identities[HOST_1].model, '42LM670S-ZA');
  } finally {
    await app.stop();
  }
});

test('an HDMI input: the input name, channel 0', async () => {
  const tv = new FakeNetcast();
  tv.watchHdmi('HDMI2');
  const { gladys, app } = await createWorld({ tvs: { [HOST_1]: tv } });
  try {
    const { feature } = deviceOf(gladys);
    assert.equal(state(gladys, feature('input')), 'HDMI2');
    assert.equal(state(gladys, feature('channel')), 0);
    assert.equal(state(gladys, feature('channel_name')), 'HDMI2');
  } finally {
    await app.stop();
  }
});

test('a TV that stops answering is off and unreachable, then on again', async () => {
  const { gladys, app, hub, tvs, clock } = await createWorld();
  try {
    const { feature } = deviceOf(gladys);
    tvs[HOST_1].on = false;
    clock.now += 60_000;
    await hub.pollAll();
    assert.equal(state(gladys, feature('power')), 0);
    assert.equal(gladys.fake.transports.at(-1).transport, 'unreachable');
    tvs[HOST_1].on = true;
    clock.now += 60_000;
    await hub.pollAll();
    assert.equal(state(gladys, feature('power')), 1);
    assert.equal(gladys.fake.transports.at(-1).transport, 'local');
  } finally {
    await app.stop();
  }
});

test('a TV known from /data is published while off', async () => {
  const store = new MemoryStore({
    identities: { [HOST_1]: { platformId: 'uuid-abc12345', model: '47LA860V' } },
  });
  const { gladys, app } = await createWorld({
    store,
    tvs: { [HOST_1]: new FakeNetcast({ on: false }) },
  });
  try {
    const { device, feature } = deviceOf(gladys);
    assert.equal(device.name, 'LG 47LA860V');
    assert.equal(state(gladys, feature('power')), 0);
    assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  } finally {
    await app.stop();
  }
});

test('without a key: the device, its power, and a status asking for the pairing', async () => {
  const { gladys, app } = await createWorld({ config: { tv_1_host: HOST_1 } });
  try {
    const { feature } = deviceOf(gladys);
    assert.equal(state(gladys, feature('power')), 1);
    assert.equal(state(gladys, feature('volume')), undefined);
    assert.deepEqual(gladys.fake.connectionStatus, {
      connected: false,
      message: CONNECTION_TEXT.noKey,
    });
  } finally {
    await app.stop();
  }
});

test('a wrong key: the status says so', async () => {
  const { gladys, app } = await createWorld({ config: { tv_1_host: HOST_1, tv_1_key: '000000' } });
  try {
    assert.deepEqual(gladys.fake.connectionStatus.message, CONNECTION_TEXT.badKey);
  } finally {
    await app.stop();
  }
});

test('no TV, or an unreadable address: the status says so', async () => {
  let world = await createWorld({ config: {} });
  assert.deepEqual(world.gladys.fake.connectionStatus.message, CONNECTION_TEXT.noTv);
  await world.app.stop();
  world = await createWorld({ config: { tv_1_host: 'http://user:pw@tv/' } });
  assert.deepEqual(world.gladys.fake.connectionStatus.message, CONNECTION_TEXT.badAddress);
  await world.app.stop();
});

test('an expired session is opened again without the user noticing', async () => {
  const { gladys, app, hub, tvs, clock } = await createWorld();
  try {
    tvs[HOST_1].expireSession();
    tvs[HOST_1].volume = 30;
    clock.now += 60_000;
    await hub.pollAll();
    assert.equal(state(gladys, deviceOf(gladys).feature('volume')), 30);
    assert.equal(tvs[HOST_1].authRequests, 2);
  } finally {
    await app.stop();
  }
});

test('turning off presses Power; turning on is refused in red, in four languages', async () => {
  const { gladys, app, hub, tvs, clock } = await createWorld();
  try {
    const { device, feature } = deviceOf(gladys);
    assert.deepEqual(await gladys.fake.setValue(device, feature('power'), 0), { success: true });
    assert.deepEqual(tvs[HOST_1].pressed, ['power']);
    assert.equal(state(gladys, feature('power')), 0);
    // Still answering a few seconds after: not "on again".
    tvs[HOST_1].on = true;
    clock.now += 5_000;
    await hub.pollAll({ force: true });
    assert.equal(state(gladys, feature('power')), 0);
    tvs[HOST_1].on = false;
    const ack = await gladys.fake.setValue(device, feature('power'), 1);
    assert.equal(ack.success, false);
    assert.equal(ack.error.fr, ERROR_TEXT.turnOn.fr);
  } finally {
    await app.stop();
  }
});

test('the volume slider presses Volume + or − as many times as needed', async () => {
  const { gladys, app, hub, tvs } = await createWorld();
  try {
    const { device, feature } = deviceOf(gladys);
    await gladys.fake.setValue(device, feature('volume'), 20);
    await hub.idle();
    assert.equal(tvs[HOST_1].volume, 20);
    assert.equal(tvs[HOST_1].pressed.filter((key) => key === 'volume_up').length, 8);
    await gladys.fake.setValue(device, feature('volume'), 15);
    await hub.idle();
    assert.equal(tvs[HOST_1].volume, 15);
    assert.equal(state(gladys, feature('volume')), 15);
  } finally {
    await app.stop();
  }
});

test('mute follows the wanted state, without toggling twice', async () => {
  const { gladys, app, tvs } = await createWorld();
  try {
    const { device, feature } = deviceOf(gladys);
    await gladys.fake.setValue(device, feature('mute'), 1);
    await gladys.fake.setValue(device, feature('mute'), 1);
    assert.deepEqual(tvs[HOST_1].pressed, ['mute']);
    assert.equal(state(gladys, feature('mute')), 1);
  } finally {
    await app.stop();
  }
});

test('a channel of the list is changed directly, another one is typed', async () => {
  const { gladys, app, hub, tvs } = await createWorld();
  try {
    const { device, feature } = deviceOf(gladys);
    await gladys.fake.setValue(device, feature('channel'), 5);
    await hub.idle();
    assert.deepEqual(tvs[HOST_1].channelChanges, [5]);
    assert.equal(state(gladys, feature('channel_name')), 'France 5');
    await gladys.fake.setValue(device, feature('channel'), 42);
    await hub.idle();
    assert.deepEqual(tvs[HOST_1].pressed, ['number_4', 'number_2', 'ok']);
    assert.equal(state(gladys, feature('channel')), 42);
    const ack = await gladys.fake.setValue(device, feature('channel'), 0);
    assert.equal(ack.success, false);
    assert.equal(ack.error.de, ERROR_TEXT.badChannel.de);
  } finally {
    await app.stop();
  }
});

test('the push buttons press their key', async () => {
  const { gladys, app, tvs } = await createWorld();
  try {
    const { device, feature } = deviceOf(gladys);
    for (const key of ['volume_up', 'volume_down', 'channel_up', 'channel_down']) {
      assert.deepEqual(await gladys.fake.setValue(device, feature(key), 1), { success: true });
    }
    assert.deepEqual(tvs[HOST_1].pressed, [
      'volume_up',
      'volume_down',
      'channel_up',
      'channel_down',
    ]);
  } finally {
    await app.stop();
  }
});

test('a command to a TV that went off fails in red', async () => {
  const { gladys, app, tvs } = await createWorld();
  try {
    const { device, feature } = deviceOf(gladys);
    tvs[HOST_1].on = false;
    const ack = await gladys.fake.setValue(device, feature('volume_up'), 1);
    assert.equal(ack.success, false);
    assert.equal(ack.error.fr, ERROR_TEXT.unreachable.fr);
    assert.equal(state(gladys, feature('power')), 0);
  } finally {
    await app.stop();
  }
});

test('"Show the pairing key": on screen when the TV is on, red otherwise', async () => {
  const { gladys, app, tvs } = await createWorld({ config: { tv_1_host: HOST_1 } });
  try {
    const ok = await gladys.fake.action('show_pairing_key', {});
    assert.equal(ok.success, true);
    assert.equal(tvs[HOST_1].keyShown, 1);
    assert.match(ok.data.message.fr, /Clé d'appairage/);
    const noSlot = await gladys.fake.action('show_pairing_key', { tv: '2' });
    assert.equal(noSlot.success, false);
    assert.equal(noSlot.error.fr, ERROR_TEXT.noSlot.fr);
    tvs[HOST_1].on = false;
    const off = await gladys.fake.action('show_pairing_key', { tv: '1' });
    assert.equal(off.success, false);
    assert.equal(off.error.es, ERROR_TEXT.unreachable.es);
  } finally {
    await app.stop();
  }
});

test('"Test the connection" reports each TV, in red when one fails', async () => {
  const tvs = { [HOST_1]: new FakeNetcast(), [HOST_2]: new FakeNetcast({ uuid: 'aaaaaaaa-bbbb' }) };
  const { gladys, app } = await createWorld({
    config: { tv_1_host: HOST_1, tv_1_key: KEY, tv_2_host: HOST_2, tv_2_key: KEY },
    tvs,
  });
  try {
    const ok = await gladys.fake.action('test_connection', {});
    assert.equal(ok.success, true);
    assert.match(ok.data.message.en, /TV 1 \(LG 42LM670S-ZA\): connected and paired\.\nTV 2/);
    tvs[HOST_2].key = 'ZZZZZZ';
    const bad = await gladys.fake.action('test_connection', {});
    assert.equal(bad.success, false);
    assert.match(bad.error.fr, /Téléviseur 2 : Le téléviseur refuse la clé/);
  } finally {
    await app.stop();
  }
  const none = await createWorld({ config: {} });
  const ack = await none.gladys.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, ERROR_TEXT.noTv.fr);
  await none.app.stop();
});

test('the scene action presses a key, repeated, and fails in red on an unknown key', async () => {
  const { gladys, app, tvs } = await createWorld();
  try {
    const ack = await gladys.fake.sceneAction('send_key', { key: 'right', repeat: 3 });
    assert.deepEqual(ack, { success: true, data: { outputs: { presses: 3 } } });
    assert.deepEqual(tvs[HOST_1].pressed, ['right', 'right', 'right']);
    const bad = await gladys.fake.sceneAction('send_key', { key: 'eject' });
    assert.equal(bad.success, false);
    assert.equal(bad.error.fr, ERROR_TEXT.badKeyName.fr);
    const unknown = await gladys.fake.sceneAction('send_key', {
      device: gladys.externalId('tv:uuid-nope1234'),
      key: 'ok',
    });
    assert.equal(unknown.success, false);
    assert.equal(unknown.error.fr, ERROR_TEXT.unknownTv.fr);
  } finally {
    await app.stop();
  }
});

test('the container reads the TVs on its own timer, without any onPoll', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { gladys, app, tvs, clock } = await createWorld({
    config: { tv_1_host: HOST_1, tv_1_key: KEY, poll_interval: '5' },
    timers: true,
  });
  try {
    tvs[HOST_1].volume = 40;
    clock.now += 5_000;
    t.mock.timers.tick(5_000);
    await app.hub.polling;
    assert.equal(state(gladys, deviceOf(gladys).feature('volume')), 40);
    assert.equal(gladys.fake.wsMessages.filter((message) => message.type === 'poll').length, 0);
  } finally {
    await app.stop();
  }
});

test('a device added in Gladys gets its states again', async () => {
  const { gladys, app } = await createWorld();
  try {
    const { device } = deviceOf(gladys);
    const before = gladys.fake.states.length;
    await gladys.fake.deviceCreated(device);
    assert.ok(gladys.fake.states.length > before);
    assert.ok(gladys.fake.widgetRefreshes.length > 0);
  } finally {
    await app.stop();
  }
});

test('a normal reading cycle writes nothing at info level; a lost TV one line each way', async () => {
  const { logger, lines } = captureLogger();
  const { app, hub, tvs, clock } = await createWorld({ logger });
  try {
    lines.info.length = 0;
    for (let cycle = 0; cycle < 3; cycle += 1) {
      clock.now += 60_000;
      await hub.pollAll();
    }
    assert.deepEqual(lines.info, []);
    tvs[HOST_1].on = false;
    for (let cycle = 0; cycle < 3; cycle += 1) {
      clock.now += 60_000;
      await hub.pollAll();
    }
    tvs[HOST_1].on = true;
    clock.now += 60_000;
    await hub.pollAll();
    assert.deepEqual(lines.info, ['TV 1 is off or unreachable', 'TV 1 is on']);
    assert.deepEqual(lines.warn, []);
    assert.ok(![...lines.debug, ...lines.info].some((line) => line.includes(KEY)));
  } finally {
    await app.stop();
  }
});

test('a firmware without rootservice.xml is keyed by its address once paired', async () => {
  const { gladys, app } = await createWorld({
    tvs: { [HOST_1]: new FakeNetcast({ rootservice: false }) },
  });
  try {
    const { device } = deviceOf(gladys);
    assert.equal(device.external_id, gladys.externalId('tv:host-192-0-2-21'));
    assert.equal(device.name, `LG NetCast ${HOST_1}`);
  } finally {
    await app.stop();
  }
});

test('a slow volume ramp answers Gladys at once and follows the last value asked', async () => {
  // The core waits 5 s at most for a feature change: each press takes 0.3 s.
  const gates = [];
  const sleep = () => new Promise((resolve) => gates.push(resolve));
  const tv = new FakeNetcast();
  const { createFakeGladys } = await import('@gladysassistant/integration-sdk/testing');
  const { registerHandlers } = await import('../src/app.js');
  const gladys = createFakeGladys({ config: { tv_1_host: HOST_1, tv_1_key: KEY } });
  const { fakeRequest } = await import('./helpers/fakeNetcast.js');
  const app = registerHandlers(gladys, {
    store: new MemoryStore(),
    request: fakeRequest({ [HOST_1]: tv }),
    timers: false,
    sleep,
    logger: captureLogger().logger,
  });
  await gladys.connect();
  await app.ready;
  const { device, feature } = deviceOf(gladys);
  assert.deepEqual(await gladys.fake.setValue(device, feature('volume'), 40), { success: true });
  while (tv.volume < 15) {
    await new Promise((resolve) => setImmediate(resolve));
    gates.shift()?.();
  }
  assert.deepEqual(await gladys.fake.setValue(device, feature('volume'), 10), { success: true });
  const release = setInterval(() => gates.shift()?.(), 0);
  await app.hub.idle();
  clearInterval(release);
  assert.equal(tv.volume, 10);
  assert.equal(state(gladys, feature('volume')), 10);
  await app.stop();
});

test('without a key, a TV that went off is shown off', async () => {
  const { gladys, app, hub, tvs, clock } = await createWorld({ config: { tv_1_host: HOST_1 } });
  try {
    tvs[HOST_1].on = false;
    clock.now += 60_000;
    await hub.pollAll();
    assert.equal(state(gladys, deviceOf(gladys).feature('power')), 0);
    assert.deepEqual(gladys.fake.connectionStatus.message, CONNECTION_TEXT.noKey);
  } finally {
    await app.stop();
  }
});

test('another TV answering at the same address becomes its own device', async () => {
  const tvs = { [HOST_1]: new FakeNetcast() };
  const { gladys, app, hub, clock } = await createWorld({ tvs });
  try {
    tvs[HOST_1].on = false;
    clock.now += 60_000;
    await hub.pollAll();
    tvs[HOST_1] = new FakeNetcast({
      uuid: '11111111-2222-4333-8444-555555555555',
      model: '55LA860V',
    });
    clock.now += 60_000;
    await hub.pollAll();
    assert.equal(gladys.fake.discoveredDevices.length, 1);
    assert.equal(gladys.fake.discoveredDevices[0].name, 'LG 55LA860V');
  } finally {
    await app.stop();
  }
});

test('volume and channel fail in red at once on a TV not paired', async () => {
  for (const config of [{ tv_1_host: HOST_1 }, { tv_1_host: HOST_1, tv_1_key: '000000' }]) {
    const { gladys, app } = await createWorld({ config });
    try {
      const { device, feature } = deviceOf(gladys);
      for (const [key, value] of [
        ['volume', 30],
        ['channel', 5],
      ]) {
        const ack = await gladys.fake.setValue(device, feature(key), value);
        assert.equal(ack.success, false, key);
        assert.match(ack.error.fr, /clé d'appairage/);
      }
    } finally {
      await app.stop();
    }
  }
});
