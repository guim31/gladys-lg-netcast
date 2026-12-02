// -----------------------------------------------------------------------------
// The NetCast client and its parsers, against the fake TV and the fixtures.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ERROR_KINDS,
  NetcastClient,
  parseChannel,
  parseDeviceInfo,
  parseVolume,
  tag,
} from '../src/netcast/client.js';
import { normalizeConfig, parseHost, parseKey } from '../src/config.js';
import { FakeNetcast, KEY, MODEL, UUID, fakeRequest } from './helpers/fakeNetcast.js';

const HOST = '192.0.2.30';
const fixture = (name) =>
  readFileSync(new URL(`./fixtures/netcast/${name}`, import.meta.url), 'utf8');

const clientOf = (tv, key = KEY) =>
  new NetcastClient({ host: HOST, key, request: fakeRequest({ [HOST]: tv }) });

test('the parsers read the answers', () => {
  assert.deepEqual(
    parseDeviceInfo(
      fixture('rootservice.xml').replace('{{uuid}}', UUID).replace('{{model}}', MODEL),
    ),
    { uuid: UUID, model: MODEL, friendlyName: 'LG Smart TV' },
  );
  assert.deepEqual(
    parseVolume(
      fixture('volume-info.xml')
        .replace('{{mute}}', 'true')
        .replace('{{max}}', '64')
        .replace('{{level}}', '9'),
    ),
    { level: 9, min: 0, max: 64, muted: true },
  );
  const channel = parseChannel(
    fixture('channel.xml')
      .replace(/{{major}}/g, '3')
      .replace(/{{name}}/g, 'Ciné &amp; Séries')
      .replace(/{{physical}}/g, '25')
      .replace('{{program}}', ''),
  );
  assert.equal(channel.major, 3);
  assert.equal(channel.name, 'Ciné & Séries');
  assert.equal(channel.program, null);
  assert.equal(channel.input, 'TV');
  assert.equal(tag('<a><b>x</b></a>', 'c'), null);
  assert.throws(() => parseVolume('<envelope/>'), { kind: ERROR_KINDS.PROTOCOL });
});

test('authentication, session reuse, re-authentication after a 401', async () => {
  const tv = new FakeNetcast();
  const client = clientOf(tv);
  assert.equal((await client.volume()).level, 12);
  await client.currentChannel();
  assert.equal(tv.authRequests, 1);
  tv.expireSession();
  await client.sendKey('ok');
  assert.equal(tv.authRequests, 2);
  assert.deepEqual(tv.pressed, ['ok']);
  // The command carries the session and the key code.
  assert.match(
    tv.requests.at(-1).body,
    /<session>\d+<\/session><type>HandleKeyInput<\/type><value>20<\/value>/,
  );
});

test('the errors are told apart', async () => {
  await assert.rejects(clientOf(new FakeNetcast(), null).volume(), { kind: ERROR_KINDS.NO_KEY });
  await assert.rejects(clientOf(new FakeNetcast(), '111111').volume(), {
    kind: ERROR_KINDS.BAD_KEY,
  });
  await assert.rejects(clientOf(new FakeNetcast({ on: false })).volume(), {
    kind: ERROR_KINDS.UNREACHABLE,
  });
  await assert.rejects(clientOf(new FakeNetcast({ rootservice: false })).deviceInfo(), {
    kind: ERROR_KINDS.PROTOCOL,
  });
  await assert.rejects(clientOf(new FakeNetcast()).sendKey('eject'), /Unknown key/);
});

test('the pairing key is escaped in the XML', async () => {
  const tv = new FakeNetcast();
  await assert.rejects(clientOf(tv, '<a>&').authenticate(), { kind: ERROR_KINDS.BAD_KEY });
  assert.match(tv.requests.at(-1).body, /<value>&lt;a&gt;&amp;<\/value>/);
});

test('the requests to one TV run one at a time', async () => {
  let running = 0;
  let max = 0;
  const tv = new FakeNetcast();
  const client = new NetcastClient({
    host: HOST,
    key: KEY,
    request: async (options) => {
      running += 1;
      max = Math.max(max, running);
      await new Promise((resolve) => setTimeout(resolve, 2));
      running -= 1;
      return tv.handle(options);
    },
  });
  await Promise.all([client.volume(), client.currentChannel(), client.sendKey('ok')]);
  assert.equal(max, 1);
});

test('the configuration: addresses, keys, interval, language', () => {
  assert.equal(parseHost(' http://192.0.2.5:8080/x '), '192.0.2.5');
  assert.equal(parseHost('tv.local'), 'tv.local');
  assert.equal(parseHost('http://u:p@192.0.2.5'), null);
  assert.equal(parseHost('[2001:db8::1]'), null);
  assert.equal(parseHost(''), null);
  assert.equal(parseKey(' 482 915 '), '482915');
  assert.equal(parseKey(482915), '482915');
  assert.equal(parseKey('12'), null);
  const config = normalizeConfig({
    tv_1_host: '192.0.2.5',
    tv_1_key: 'abc123',
    tv_2_host: 'http://',
    poll_interval: 30,
    language: 'xx',
  });
  assert.deepEqual(config, {
    tvs: [{ slot: 1, host: '192.0.2.5', key: 'ABC123' }],
    invalidSlots: [2],
    pollIntervalMs: 30_000,
    language: 'fr',
  });
  assert.equal(normalizeConfig(null).pollIntervalMs, 10_000);
});

test('the real HTTP code talks to the fake TV served on a port', async () => {
  const { serveNetcast } = await import('./helpers/netcastServer.js');
  const tv = new FakeNetcast();
  const server = await serveNetcast(tv, 0);
  try {
    const { httpRequest } = await import('../src/netcast/http.js');
    const port = server.address().port;
    const client = new NetcastClient({
      host: '127.0.0.1',
      key: KEY,
      request: (options) => httpRequest({ ...options, port }),
    });
    assert.equal((await client.deviceInfo()).model, MODEL);
    assert.equal((await client.currentChannel()).name, 'France 2');
    await client.sendKey('volume_up');
    assert.equal(tv.volume, 13);
  } finally {
    server.close();
  }
});

test('a command racing a read after an expired session opens one session, with the right id', async () => {
  const tv = new FakeNetcast();
  const client = clientOf(tv);
  await client.volume();
  tv.expireSession();
  const before = tv.authRequests;
  await Promise.all([client.volume(), client.sendKey('home'), client.currentChannel()]);
  assert.deepEqual(tv.pressed, ['home']);
  assert.equal(tv.authRequests - before, 1);
});

test('a ROAP 401 inside an HTTP 200 counts as an expired session', async () => {
  const tv = new FakeNetcast();
  const client = new NetcastClient({
    host: HOST,
    key: KEY,
    request: async (options) => {
      const answer = tv.handle(options);
      return answer.status === 401 ? { status: 200, body: answer.body } : answer;
    },
  });
  await client.volume();
  tv.expireSession();
  assert.equal((await client.volume()).level, 12);
});
