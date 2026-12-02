// -----------------------------------------------------------------------------
// LG NetCast 3.0 / 4.0 client (2012-2014 Smart TVs), over the "ROAP" HTTP API
// of the TV, port 8080, XML bodies (Content-Type application/atom+xml):
//
//   POST /roap/api/auth     <auth><type>AuthKeyReq</type></auth>
//                           → shows the pairing key on the TV screen
//   POST /roap/api/auth     <auth><type>AuthReq</type><value>KEY</value></auth>
//                           → <envelope><ROAPError>200</ROAPError>…<session>N</session>
//   POST /roap/api/command  <command><session>N</session><type>HandleKeyInput</type>
//                           <value>CODE</value></command> (also HandleChannelChange)
//   GET  /roap/api/data?target=volume_info | cur_channel | channel_list
//                           → <envelope>…<data>…</data></envelope>
//   GET  /roap/api/data?target=rootservice.xml (User-Agent UDAP/2.0)
//                           → <device><uuid/><modelName/><friendlyName/></device>
//
// Protocol as implemented by pylgnetcast (MIT) and the Home Assistant
// `lg_netcast` integration (Apache 2.0); nothing copied. A request without a
// valid session answers HTTP 401: the client authenticates again once.
// The TVs handle one request at a time: requests are queued per TV.
// -----------------------------------------------------------------------------

import { httpRequest } from './http.js';
import { KEY_CODES } from './keys.js';

export const PORT = 8080;
const TIMEOUT_MS = 4000;
const XML = '<?xml version="1.0" encoding="utf-8"?>';
const HEADERS = { 'Content-Type': 'application/atom+xml' };

export const ERROR_KINDS = Object.freeze({
  UNREACHABLE: 'unreachable', // no answer on port 8080: off (or wrong address)
  NO_KEY: 'noKey', // no pairing key in the configuration
  BAD_KEY: 'badKey', // the TV refused the pairing key
  REFUSED: 'refused', // the TV answered an error to a command or a query
  PROTOCOL: 'protocol', // an answer we cannot read (not a NetCast TV?)
});

export class NetcastError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'NetcastError';
    this.kind = kind;
  }
}

// --- Tiny XML reading (the answers are flat and machine-written) -------------

const decode = (text) =>
  text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

/** The raw inner XML of every `<name>` element. */
export function blocks(xml, name) {
  const found = [];
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g');
  for (const match of String(xml ?? '').matchAll(re)) {
    found.push(match[1]);
  }
  return found;
}

/** The decoded text of the first `<name>` element; null when absent or empty. */
export function tag(xml, name) {
  const [inner] = blocks(xml, name);
  if (inner === undefined) {
    return null;
  }
  const text = decode(inner).trim();
  return text === '' ? null : text;
}

export const escapeXml = (text) =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const integer = (value) => {
  if (value === null || !/^-?\d+$/.test(value)) {
    return null;
  }
  return Number(value);
};

// --- Parsers of the data answers --------------------------------------------

/** rootservice.xml → { uuid, model, friendlyName } (null fields when absent). */
export function parseDeviceInfo(xml) {
  const [device = xml] = blocks(xml, 'device');
  return {
    uuid: tag(device, 'uuid'),
    model: tag(device, 'modelName'),
    friendlyName: tag(device, 'friendlyName'),
  };
}

/** volume_info → { level, min, max, muted }. */
export function parseVolume(xml) {
  const [data] = blocks(xml, 'data');
  if (data === undefined) {
    throw new NetcastError(ERROR_KINDS.PROTOCOL, 'volume_info without data');
  }
  const level = integer(tag(data, 'level'));
  if (level === null) {
    throw new NetcastError(ERROR_KINDS.PROTOCOL, 'volume_info without level');
  }
  return {
    level,
    min: integer(tag(data, 'minLevel')) ?? 0,
    max: integer(tag(data, 'maxLevel')) ?? 100,
    muted: tag(data, 'mute') === 'true',
  };
}

/** One `<data>` of cur_channel or channel_list. `raw`: the element, resent as is. */
export function parseChannel(inner) {
  return {
    type: tag(inner, 'chtype'),
    major: integer(tag(inner, 'major')),
    minor: integer(tag(inner, 'minor')),
    displayMajor: integer(tag(inner, 'displayMajor')),
    name: tag(inner, 'chname'),
    program: tag(inner, 'progName'),
    input: tag(inner, 'inputSourceName'),
    label: tag(inner, 'labelName'),
    sourceIndex: tag(inner, 'sourceIndex'),
    physicalNum: tag(inner, 'physicalNum'),
    raw: `<data>${inner}</data>`,
  };
}

export const parseChannels = (xml) => blocks(xml, 'data').map(parseChannel);

// --- The client ---------------------------------------------------------------

export class NetcastClient {
  /**
   * @param {object} options
   * @param {string} options.host the TV address
   * @param {string|null} options.key the pairing key shown on the TV
   * @param {Function} [options.request] the HTTP seam (src/netcast/http.js)
   */
  constructor({ host, key, request = httpRequest }) {
    this.host = host;
    this.key = key || null;
    this.request = request;
    this.session = null;
    this.authenticating = null;
    this.queue = Promise.resolve();
  }

  /**
   * One HTTP exchange, after the previous one of this TV. `options` may be a
   * function, called when the exchange starts: the session it reads is the
   * current one, not the one of the moment the request was queued.
   */
  send(options) {
    const run = this.queue.then(() =>
      this.exchange(typeof options === 'function' ? options() : options),
    );
    this.queue = run.catch(() => {});
    return run;
  }

  async exchange({ method, path, body, headers = {} }) {
    let response;
    try {
      response = await this.request({
        method,
        host: this.host,
        port: PORT,
        path,
        headers: { ...HEADERS, ...headers },
        body,
        timeoutMs: TIMEOUT_MS,
      });
    } catch (err) {
      throw new NetcastError(ERROR_KINDS.UNREACHABLE, err.code || err.message);
    }
    const text = String(response.body ?? '');
    // Some firmwares answer HTTP 200 with the ROAP error inside the envelope.
    const roap = tag(text, 'ROAPError');
    const status = response.status === 200 && roap === '401' ? 401 : response.status;
    return { status, body: text };
  }

  /** Model and identity; answers without pairing. */
  async deviceInfo() {
    const ask = (prefix) =>
      this.send({
        method: 'GET',
        path: `/${prefix}/api/data?target=rootservice.xml`,
        headers: { 'User-Agent': 'UDAP/2.0' },
      });
    let response = await ask('roap');
    if (response.status === 404) {
      response = await ask('udap');
    }
    if (response.status !== 200) {
      const err = new NetcastError(
        ERROR_KINDS.PROTOCOL,
        `rootservice.xml: HTTP ${response.status}`,
      );
      // Only a firmware without rootservice.xml says 404 on both paths.
      err.notFound = response.status === 404;
      throw err;
    }
    return parseDeviceInfo(response.body);
  }

  /** Asks the TV to show its pairing key on screen. */
  async showKey() {
    const response = await this.send({
      method: 'POST',
      path: '/roap/api/auth',
      body: `${XML}<auth><type>AuthKeyReq</type></auth>`,
    });
    if (response.status !== 200) {
      throw new NetcastError(ERROR_KINDS.REFUSED, `AuthKeyReq: HTTP ${response.status}`);
    }
  }

  /** Opens a session with the pairing key; concurrent callers share one request. */
  authenticate() {
    if (!this.authenticating) {
      this.authenticating = this.openSession().finally(() => {
        this.authenticating = null;
      });
    }
    return this.authenticating;
  }

  async openSession() {
    if (!this.key) {
      throw new NetcastError(ERROR_KINDS.NO_KEY, 'no pairing key');
    }
    const response = await this.send({
      method: 'POST',
      path: '/roap/api/auth',
      body: `${XML}<auth><type>AuthReq</type><value>${escapeXml(this.key)}</value></auth>`,
    });
    if (response.status === 401) {
      this.session = null;
      throw new NetcastError(ERROR_KINDS.BAD_KEY, 'pairing key refused');
    }
    const session = tag(response.body, 'session');
    if (response.status !== 200 || !session) {
      throw new NetcastError(ERROR_KINDS.PROTOCOL, `AuthReq: HTTP ${response.status}`);
    }
    this.session = session;
    return session;
  }

  /** A request that needs a session: authenticates first, and again once on 401. */
  async authorized(build) {
    if (!this.session) {
      await this.authenticate();
    }
    let used = null;
    const current = () => {
      used = this.session;
      return build();
    };
    let response = await this.send(current);
    if (response.status === 401) {
      // Another caller may have opened a new session meanwhile: reuse it.
      if (this.session === used) {
        this.session = null;
      }
      if (!this.session) {
        await this.authenticate();
      }
      response = await this.send(current);
    }
    if (response.status === 401) {
      throw new NetcastError(ERROR_KINDS.BAD_KEY, 'session refused');
    }
    if (response.status !== 200) {
      throw new NetcastError(ERROR_KINDS.REFUSED, `HTTP ${response.status}`);
    }
    return response.body;
  }

  query(target) {
    return this.authorized(() => ({
      method: 'GET',
      path: `/roap/api/data?target=${encodeURIComponent(target)}`,
    }));
  }

  command(type, inner) {
    return this.authorized(() => ({
      method: 'POST',
      path: '/roap/api/command',
      body: `${XML}<command><session>${escapeXml(this.session)}</session><type>${type}</type>${inner}</command>`,
    }));
  }

  async volume() {
    return parseVolume(await this.query('volume_info'));
  }

  /** The channel on screen, or null (an external input answers without data). */
  async currentChannel() {
    const [data] = blocks(await this.query('cur_channel'), 'data');
    return data === undefined ? null : parseChannel(data);
  }

  async channels() {
    return parseChannels(await this.query('channel_list'));
  }

  async sendKey(key) {
    const code = KEY_CODES[key];
    if (code === undefined) {
      throw new Error(`Unknown key ${key}`);
    }
    await this.command('HandleKeyInput', `<value>${code}</value>`);
  }

  /** Switches to a channel of channel_list (its `<data>` element, resent as is). */
  async changeChannel(channel) {
    await this.command('HandleChannelChange', channel.raw);
  }
}
