# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-02

### Added

- LG NetCast 3.0 / 4.0 Smart TVs (2012-2014), up to two, controlled locally
  over their ROAP API (port 8080), paired with the key shown on the TV.
- One device per TV: power (on while the TV answers, turn off), volume
  slider, volume up / down, mute, channel number, channel up / down, channel
  name and input.
- Configuration actions: show the pairing key on the TV, test the connection.
- Scene action: press any key of the LG remote, repeated if asked.
- Dashboard widgets: an LG remote (state, channel, volume, turn off, volume,
  mute) and four remote keys of your choice.
- Documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-lg-netcast/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-lg-netcast/releases/tag/v1.0.0
