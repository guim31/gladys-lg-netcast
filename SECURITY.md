# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration handles:

- **Configuration** (stored by Gladys): the address and the pairing key of
  each TV. The pairing key is shown on the TV screen to anyone in the room and
  only gives access to the TV remote API; it is never written to the logs.
- **`/data/lg-netcast-state.json`**: the identity of each TV (UUID, model,
  volume range), by address. No secret.
- **Network**: plain HTTP to port 8080 of the TVs on the local network, as
  their firmware requires (no TLS on NetCast). No cloud, no other host.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the TVs and their firmware.
