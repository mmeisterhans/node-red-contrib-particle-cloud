# Maintaining @mmeisterhans/node-red-contrib-particle-cloud

## Baseline

Use Node.js 24 LTS and the npm version declared by `packageManager` in `package.json` for maintenance. CI must pass on supported Node.js 22 and 24 releases. Start from a clean worktree and never commit Node-RED credentials, local flow files, access tokens, client secrets, or npm credentials.

The currently validated upstream baseline is Particle API JS 12.0.3 and Node-RED 5.0.4. Treat these as recorded test inputs, not permanent compatibility claims.

## Routine Update

1. Create a branch and confirm `git status --short` is clean.
2. Run `npm ci` and `npm run check` before changing dependencies.
3. Inspect `npm outdated` and upstream release notes.
4. Update one dependency class at a time and regenerate `package-lock.json` with the declared npm version.
5. Run the narrow tests for the changed adapter, then `npm run check`.
6. Inspect `npm audit --omit=dev` separately from development-only advisories.
7. Inspect `npm pack --dry-run` and confirm all registered JS, HTML, icon, and example assets are included while tests and secrets are excluded.
8. Update the `Unreleased` section of `CHANGELOG.md` and any affected documentation.

Patch and minor updates may use the normal path. Major updates require migration/release-note review and targeted contract tests before changing the manifest.

## Particle SDK Updates

Before updating `particle-api-js`:

1. Review its changelog, generated API reference, CommonJS support, and Node.js engine requirement.
2. Compare signatures and response shapes for `loginAsClientOwner`, `publishEvent`, `getEventStream`, `getVariable`, `callFunction`, and `deleteCurrentAccessToken`.
3. Update tests first when a contract changes; keep response normalization in `src/api.js`.
4. Verify configured access tokens are never refreshed or revoked.
5. Verify OAuth login/refresh remains serialized and `expires_in` seconds are converted to milliseconds.
6. Verify independent event streams reconnect without creating or revoking tokens.

The generic `particle-cloud-api` transport uses the Node.js `fetch` API rather than `particle-api-js`. Validate its URL, query, header, request-body, redirect, response-decoding, and error contracts separately when Node.js or the Particle Cloud API changes.

## Particle Cloud API Review

Cloud behavior can change without an SDK release. Compare the current official documentation for:

- Authentication, access tokens, and scoped API users
- Event publishing and Server-Sent Events
- Cloud functions and variables
- Generic API requests and accepted HTTP methods
- Product routing, rate limits, and data-operation limits

Update mocked fixtures and adapter tests before runtime code. Then run the Photon 2 smoke flow for behavior-affecting changes. Record the review date, upstream versions, links, and limitations in `CHANGELOG.md` under `Unreleased`.

## Node-RED Updates

Review custom-node runtime APIs, credential handling, editor markup, config-node lifecycle, `(msg, send, done)` input callbacks, and asynchronous close callbacks. Run all `node-red-node-test-helper` tests and import `examples/particle-cloud-flow.json` before changing the supported Node-RED range.

## Manual Device Validation

With a Sandbox token and Photon 2 online:

1. Flash `examples/photon2-cloud-smoke/photon2-cloud-smoke.ino` with a currently supported Device OS release.
2. Import `examples/particle-cloud-flow.json`, configure credentials, and replace its product and device ID placeholders.
3. Publish the configured private test event.
4. Receive the device event and verify event name, data, timestamp, and device ID.
5. Call `nrSetState` and read `nrState`.
6. Read device information through `particle-cloud-api`.
7. Briefly interrupt connectivity and verify exactly one resumed subscription.

Repeat a product-scoped operation when credentials are available. Record any untested live product path as a release limitation.

## Deferred Release Checklist

Do not execute this section without explicit release approval.

1. Recheck npm scope ownership and package availability for `@mmeisterhans/node-red-contrib-particle-cloud`.
2. Confirm the package is intentionally publishable: `private` is absent and `publishConfig.access` is `public`.
3. Confirm the semantic version and finalize changelog/migration notes.
4. Run `npm ci`, `npm run check`, and install the final tarball in a disposable Node-RED user directory.
5. Inspect the tarball and exported flows for secrets.
6. Confirm npm 2FA/provenance requirements and package ownership.
7. Obtain explicit approval before creating a tag, GitHub release, or running `npm publish`.
8. After publication, install the package from npm in a clean Node-RED user directory and verify its editors and example flow.
9. Create the GitHub release from the approved version tag.
10. Submit the scoped package manually at https://flows.nodered.org/add/node; npm packages are not indexed automatically.
