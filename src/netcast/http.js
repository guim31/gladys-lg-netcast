// -----------------------------------------------------------------------------
// The only network code: one HTTP/1.1 exchange with node:http. The tests
// replace it with the fake TV (test/helpers/fakeNetcast.js).
// -----------------------------------------------------------------------------

import http from 'node:http';

const MAX_BODY = 2 * 1024 * 1024; // a channel list of a few hundred channels

/**
 * @param {{ method: string, host: string, port: number, path: string,
 *   headers?: object, body?: string, timeoutMs: number }} options
 * @returns {Promise<{ status: number, body: string }>}
 */
export function httpRequest({ method, host, port, path, headers = {}, body, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(body, 'utf8');
    const req = http.request(
      {
        method,
        host,
        port,
        path,
        headers: payload ? { ...headers, 'Content-Length': payload.length } : headers,
        timeout: timeoutMs,
        agent: false,
      },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BODY) {
            req.destroy(new Error('answer too large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () =>
          resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }),
        );
        res.on('error', reject);
      },
    );
    req.on('timeout', () => {
      const err = new Error('timeout');
      err.code = 'ETIMEDOUT';
      req.destroy(err);
    });
    req.on('error', reject);
    req.end(payload);
  });
}
