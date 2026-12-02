// -----------------------------------------------------------------------------
// An in-memory LG NetCast TV speaking the ROAP API on port 8080, as the open
// implementations describe it (pylgnetcast, MIT; Home Assistant lg_netcast,
// Apache 2.0): pairing key shown on screen, session, key codes, channel
// change, volume_info / cur_channel / channel_list / rootservice.xml answers
// in XML envelopes. No real TV was available: the answers follow the shape
// those clients parse (see test/fixtures/netcast/). It records what it was
// asked, and is also served over real HTTP (test/helpers/netcastServer.js)
// for the Docker checks.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { KEY_CODES } from '../../src/netcast/keys.js';

export const KEY = '482915';
export const UUID = '9f1c2a3b-0000-4000-8000-0a1b2c3d4e5f'; // invented
export const MODEL = '42LM670S-ZA';

const fixture = (name) =>
  readFileSync(new URL(`../fixtures/netcast/${name}`, import.meta.url), 'utf8');

const CODE_TO_KEY = Object.fromEntries(Object.entries(KEY_CODES).map(([k, v]) => [v, k]));

const envelope = (inner, error = 200, detail = 'OK') =>
  `<?xml version="1.0" encoding="utf-8"?><envelope><ROAPError>${error}</ROAPError><ROAPErrorDetail>${detail}</ROAPErrorDetail>${inner}</envelope>`;

const xml = (status, body) => ({ status, body });
const unauthorized = () => xml(401, envelope('', 401, 'Unauthorized'));

const tag = (text, name) => {
  const match = String(text).match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return match ? match[1] : null;
};

export const CHANNELS = [
  { major: 1, name: 'TF1', physical: 25 },
  { major: 2, name: 'France 2', physical: 25 },
  { major: 3, name: 'France 3', physical: 25 },
  { major: 5, name: 'France 5', physical: 28 },
  { major: 6, name: 'M6', physical: 28 },
];

export class FakeNetcast {
  constructor({ on = true, uuid = UUID, model = MODEL, rootservice = true } = {}) {
    this.on = on;
    this.uuid = uuid;
    this.model = model;
    this.rootservice = rootservice;
    this.key = KEY;
    this.session = null;
    this.keyShown = 0;
    this.authRequests = 0;
    this.pressed = [];
    this.channelChanges = [];
    this.volume = 12;
    this.maxVolume = 100;
    this.muted = false;
    this.channel = 2;
    this.input = 'TV';
    this.digits = '';
    this.requests = [];
  }

  /** Watching an HDMI input: cur_channel names the input, no channel number. */
  watchHdmi(name = 'HDMI1') {
    this.input = name;
  }

  /** The session the TV gave is forgotten (TV restarted, other client). */
  expireSession() {
    this.session = null;
  }

  channelXml(channel) {
    return fixture('channel.xml')
      .replace(/{{major}}/g, channel.major)
      .replace(/{{name}}/g, channel.name)
      .replace(/{{physical}}/g, channel.physical);
  }

  currentXml() {
    if (this.input !== 'TV') {
      return fixture('cur-channel-hdmi.xml').replace(/{{input}}/g, this.input);
    }
    const channel = CHANNELS.find((item) => item.major === this.channel) ?? {
      major: this.channel,
      name: '',
      physical: 30,
    };
    return this.channelXml(channel).replace('{{program}}', 'Journal');
  }

  /** One HTTP exchange; throws like a socket when the TV is off. */
  handle({ method, path, headers = {}, body = '' }) {
    this.requests.push({ method, path, body });
    if (!this.on) {
      const err = new Error('connect ETIMEDOUT');
      err.code = 'ETIMEDOUT';
      throw err;
    }
    const url = new URL(path, 'http://tv:8080');
    if (method === 'GET' && url.searchParams.get('target') === 'rootservice.xml') {
      if (!this.rootservice || headers['User-Agent'] !== 'UDAP/2.0') {
        return xml(404, '');
      }
      if (url.pathname !== '/roap/api/data' && url.pathname !== '/udap/api/data') {
        return xml(404, '');
      }
      return xml(
        200,
        fixture('rootservice.xml').replace('{{uuid}}', this.uuid).replace('{{model}}', this.model),
      );
    }
    if (method === 'POST' && url.pathname === '/roap/api/auth') {
      const type = tag(body, 'type');
      if (type === 'AuthKeyReq') {
        this.keyShown += 1;
        return xml(200, envelope(''));
      }
      if (type === 'AuthReq') {
        this.authRequests += 1;
        if (tag(body, 'value') !== this.key) {
          return unauthorized();
        }
        this.session = String(100000000 + this.authRequests);
        return xml(200, envelope(`<session>${this.session}</session>`));
      }
      return xml(400, envelope('', 400, 'Bad Request'));
    }
    if (method === 'GET' && url.pathname === '/roap/api/data') {
      if (!this.session) {
        return unauthorized();
      }
      switch (url.searchParams.get('target')) {
        case 'volume_info':
          return xml(
            200,
            fixture('volume-info.xml')
              .replace('{{mute}}', String(this.muted))
              .replace('{{max}}', this.maxVolume)
              .replace('{{level}}', this.volume),
          );
        case 'cur_channel':
          return xml(
            200,
            envelope(`<dataList name="Current Channel">${this.currentXml()}</dataList>`),
          );
        case 'channel_list':
          return xml(
            200,
            envelope(
              `<dataList name="Channel List">${CHANNELS.map((c) => this.channelXml(c).replace('{{program}}', '')).join('')}</dataList>`,
            ),
          );
        default:
          return xml(404, envelope('', 404, 'Not Found'));
      }
    }
    if (method === 'POST' && url.pathname === '/roap/api/command') {
      if (!this.session || tag(body, 'session') !== this.session) {
        return unauthorized();
      }
      const type = tag(body, 'type');
      if (type === 'HandleKeyInput') {
        const key = CODE_TO_KEY[Number(tag(body, 'value'))];
        if (!key) {
          return xml(400, envelope('', 400, 'Bad Request'));
        }
        this.press(key);
        return xml(200, envelope(''));
      }
      if (type === 'HandleChannelChange') {
        const major = Number(tag(body, 'major'));
        this.channelChanges.push(major);
        this.channel = major;
        this.input = 'TV';
        return xml(200, envelope(''));
      }
      return xml(400, envelope('', 400, 'Bad Request'));
    }
    return xml(404, '');
  }

  press(key) {
    this.pressed.push(key);
    const index = CHANNELS.findIndex((item) => item.major === this.channel);
    switch (key) {
      case 'power':
        this.on = false;
        this.session = null;
        break;
      case 'volume_up':
        this.volume = Math.min(this.maxVolume, this.volume + 1);
        this.muted = false;
        break;
      case 'volume_down':
        this.volume = Math.max(0, this.volume - 1);
        break;
      case 'mute':
        this.muted = !this.muted;
        break;
      case 'channel_up':
        this.channel = CHANNELS[(index + 1) % CHANNELS.length].major;
        break;
      case 'channel_down':
        this.channel = CHANNELS[(index - 1 + CHANNELS.length) % CHANNELS.length].major;
        break;
      case 'ok':
        if (this.digits) {
          this.channel = Number(this.digits);
          this.digits = '';
        }
        break;
      default:
        if (key.startsWith('number_')) {
          this.digits += key.slice(7);
        }
    }
  }
}

/** The HTTP seam of the client, routed to fake TVs by host. */
export function fakeRequest(tvs) {
  return async ({ host, port, ...rest }) => {
    const tv = tvs[host];
    if (!tv || port !== 8080) {
      const err = new Error(`connect EHOSTUNREACH ${host}`);
      err.code = 'EHOSTUNREACH';
      throw err;
    }
    return tv.handle(rest);
  };
}
