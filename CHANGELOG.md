# Changelog

## Unreleased

## 0.2.0 - 2026-08-09

### Changed

- Renamed all Node-RED type IDs from `particle-*` to `particle-cloud-*` so this package can coexist with the abandoned official package. Flows from the official package and this package's `0.1.0` release require explicit migration.

## 0.1.0 - 2026-08-09

### Added

- Access-token authentication with Node-RED credential storage.
- Shared Particle API service per `particle-config` node.
- Independent event subscriptions with bounded reconnect backoff.
- Node.js 22 and 24, Node-RED 5, lint, test, audit, and package validation baselines.
- Credential-free Particle Cloud manual-test flow, Photon 2 smoke firmware, and maintainer update guidance.

### Changed

- Renamed the package identity to `@mmeisterhans/node-red-contrib-particle-cloud`.
- Replaced operation `scope` and `product` fields with `endpoint` and `productIdOrSlug`, using Particle's User endpoint and Product endpoint terminology.
- Upgraded `particle-api-js` from 9.x to 12.x.
- Modernized Node-RED editor templates and current Particle documentation links.
- Clarified how credential types map to the User endpoint and Product endpoint, including API-user event subscriptions.
- Updated runtime callbacks for modern Node-RED `send`, `done`, and asynchronous close behavior.
- Expanded the generic API node with GET, POST, PUT, PATCH, and DELETE requests; message query parameters, headers, and JSON or text bodies; and JSON, text, CSV, and empty response handling.

### Fixed

- Handle missing or invalid credentials without crashing Node-RED during startup.
- Reject unknown endpoints and Product endpoints without a product ID or slug before making an API request.
- Convert OAuth `expires_in` seconds to timer milliseconds.
- Preserve valid `false` and `0` input and response values.
- Prevent generic API requests from targeting external or absolute URLs.
- Reject generic API fragments, encoded or backslash path traversal, redirects, protected header overrides, binary responses, and unsupported request bodies.
- Allow `msg.method` when no generic API method is configured, preserve HTTP status and body metadata for Catch nodes, and handle successful empty and non-JSON responses.
- Stop event subscriptions independently and avoid token churn on network reconnect.
- Correct variable error text and support current event device-ID fields.
- Convert scalar event data and function arguments to strings and serialize structured values as JSON before sending them to Particle Cloud endpoints.
- Accept `msg.payload` as a fallback Particle function argument while preserving configured Argument and `msg.argument` precedence.
- Allow Publish event data to be configured in the node, with `msg.data` and `msg.payload` fallbacks matching Function argument handling.
- Route invalid generic API request bodies through Node-RED's runtime error handling so Catch nodes are notified.

### Security

- Store access tokens and client secrets as Node-RED password credentials.
- Remove the vulnerable direct lodash dependency.
