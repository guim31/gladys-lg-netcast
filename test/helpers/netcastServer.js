// -----------------------------------------------------------------------------
// The fake NetCast TV on a real HTTP port (default 8080), for the Docker
// checks: `NETCAST_FAKE_SERVE=1 node test/helpers/netcastServer.js [port]`.
// (node --test also runs every file under test/: without the variable, it
// only exports.)
// -----------------------------------------------------------------------------

import http from 'node:http';
import { FakeNetcast } from './fakeNetcast.js';

export function serveNetcast(tv = new FakeNetcast(), port = 8080) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      let answer;
      try {
        answer = tv.handle({
          method: req.method,
          path: req.url,
          headers: { 'User-Agent': req.headers['user-agent'] },
          body: Buffer.concat(chunks).toString('utf8'),
        });
      } catch {
        req.socket.destroy(); // "off": no answer
        return;
      }
      res.writeHead(answer.status, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(answer.body);
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.env.NETCAST_FAKE_SERVE === '1') {
  const port = Number(process.argv[2]) || 8080;
  await serveNetcast(new FakeNetcast(), port);
  console.log(`Fake NetCast TV on port ${port}`);
}
