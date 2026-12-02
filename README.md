# Gladys LG NetCast TV

External integration for [Gladys Assistant](https://gladysassistant.com) that
controls the **LG Smart TVs running NetCast 3.0 or 4.0** (2012 to 2014) over
the local network: turn off, volume, mute, channels and every key of the
remote. No account, no cloud.

> **Developed without the hardware: feedback welcome.** The protocol follows
> the open-source clients (pylgnetcast, Home Assistant `lg_netcast`); the
> integration was tested against a simulated TV only. Please
> [open an issue](https://github.com/guim31/gladys-lg-netcast/issues) with
> your model and what works or not.

For an LG TV running **webOS** (most models from 2014 on), use
[gladys-lg-webos](https://github.com/vincentBesseau/gladys-lg-webos) instead.

## What it does

- Up to two TVs, each paired once with the key it shows on screen.
- One Gladys device per TV: power (on while the TV answers; turn off), volume
  slider, volume up / down, mute, channel number, channel up / down, channel
  name and input.
- Actions in the configuration: **Show the pairing key on the TV**, **Test the
  connection**.
- Scene action: **Press a key of the LG remote** (about fifty keys, repeated
  up to 20 times).
- Dashboard widgets: **LG remote** (state, channel, volume, Turn off, Volume,
  Mute) and **LG keys** (four keys of your choice).
- Texts in English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1.0 or later.
- An LG NetCast 3.0 / 4.0 TV with a fixed IP address, reachable from Gladys on
  port 8080.

## Installation

In Gladys: **Integrations → Install from GitHub**, then enter
`https://github.com/guim31/gladys-lg-netcast`. Follow the documentation
([en](docs/en.md), [fr](docs/fr.md), [de](docs/de.md), [es](docs/es.md)).

## Limits

- NetCast TVs cut their network in standby: they **cannot be turned on** from
  Gladys (no Wake-on-LAN). Turning off works.
- No direct "set volume" command: the volume is reached by Volume + / −
  presses (50 at most per change).
- The input is read-only. NetCast 2.0 (2011) and webOS TVs are not supported.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run the integration against the SDK's fake Gladys and an in-memory
NetCast TV (`test/helpers/fakeNetcast.js`), which `test/helpers/netcastServer.js`
also serves over HTTP for manual checks.

## Credits

- [pylgnetcast](https://github.com/Drafteed/python-lgnetcast) (MIT) and the
  Home Assistant [`lg_netcast`](https://www.home-assistant.io/integrations/lg_netcast/)
  integration (Apache 2.0), for the description of the protocol and of its
  key codes. No code was copied.
- Cover: the LG symbol from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:LG_symbol.svg).
- Built on [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
  from the official JavaScript template.

Not affiliated with LG Electronics. LG and NetCast are trademarks of LG
Electronics.

## License

[Apache-2.0](LICENSE)
