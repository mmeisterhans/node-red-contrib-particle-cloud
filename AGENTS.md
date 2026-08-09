# Repository Guidelines

## Project Scope

This package provides Node-RED nodes for Particle Cloud devices. It supports Node.js 22.9 through 24, recommends Node.js 24 LTS, and targets Node-RED 5 and the npm version declared in `package.json`.

This is a new package and its pre-release flow schema may change when the implementation and documentation are updated together. The current serialized routing fields are `endpoint` (`user` or `product`) and `productIdOrSlug`; authentication uses `authType` (`accessToken` or `oauthClient`).

## Architecture

- `nodes/<type>/<type>.js` registers each Node-RED runtime node. Keep these modules thin and declarative.
- `nodes/<type>/<type>.html` owns editor fields and user-facing help text.
- `nodes/config/` owns authentication configuration and Node-RED credential storage.
- `src/particle-base-node.js` owns shared input, close, status, property-merging, and response behavior.
- `src/api.js` is the Particle Cloud boundary. Keep SDK-backed operations, authentication, token lifecycle, native-fetch generic requests, response normalization, and event-stream management there.
- `test/` contains Mocha unit and Node-RED helper tests. `examples/` contains credential-free flows and Photon 2 smoke firmware.

Prefer the existing abstractions over adding logic directly to individual nodes. Keep SDK response-shape handling inside `src/api.js`.

## Behavioral Contracts

- Configured node values take precedence over message fields. Preserve valid falsy values such as `false` and `0`.
- Keep authentication independent from endpoint selection. User endpoints omit a product identifier; Product endpoints require `productIdOrSlug`.
- Support both direct access tokens and Particle Two-Legged Auth OAuth clients.
- Never refresh or revoke a user-configured access token. Only manage tokens created by this package from OAuth client credentials.
- Keep event subscriptions independent. Reconnect with bounded backoff and stop streams and timers during node shutdown.
- Use modern Node-RED `(msg, send, done)` input handling and asynchronous close callbacks with tested lifecycle behavior.
- Generic API requests must remain relative to `https://api.particle.io/`; do not allow credentials to be sent to another host.
- Use Particle's current terms in user-facing copy: "OAuth client," "Two-Legged Auth (Server)," "product bearer token," and "API user."

## Security And Release Boundaries

- Store access tokens and client secrets through Node-RED credentials. Never commit or log credentials, local flow files, npm credentials, or exported secrets.
- Work with existing uncommitted changes and do not revert unrelated user edits.
- Do not publish packages, create tags or releases, change versions, or remove `private: true` without explicit approval.
- Follow the deferred release checklist in `MAINTAINING.md` only after explicit release approval.

## Development Workflow

Install reproducibly with:

```bash
npm ci
```

Use validation proportional to the change:

```bash
npm test
npm run lint
npm run check
```

- Run focused tests after behavior changes and the full unit suite when shared code or contracts change.
- Run lint after JavaScript changes.
- Run `npm run check` for dependency changes and release-ready validation. It runs lint, tests, the production audit, and a dry-run package inspection; it does not publish.
- For copy-only documentation or editor-help changes, diagnostics and `git diff --check` are sufficient unless behavior also changed.

Add or update tests for bug fixes and contract changes. Use `node-red-node-test-helper` for runtime lifecycle and flow-schema behavior, and Sinon for Particle SDK boundaries.

## Documentation

Update `README.md` when setup, authentication, flow schema, or user-visible behavior changes. Update the `Unreleased` section of `CHANGELOG.md` for noteworthy changes.

See `MAINTAINING.md` for dependency upgrades, Particle Cloud API reviews, manual Photon 2 validation, packaging checks, and release procedures.