# Changelog

<!-- markdownlint-configure-file { "MD024": { "siblings_only": true } } -->

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Add `npm run lint` to run ESLint with neostandard on JavaScript and
  markdownlint-cli2 on Markdown. Run both checks before tests in the release
  workflow.

### Changed

- License the package under the GNU Lesser General Public License, version 3
  or later (`LGPL-3.0-or-later`).

### Fixed

- Load `@types/node` through `jsconfig.json` so VS Code can resolve Node.js
  types in nock's declarations.

## [2.2.1] - 2026-12-14

### Changed

- Update activitystrea.ms.
- Update locked dependencies: nock, @mswjs/interceptors, bcp-47-match, and rettime.

## [2.2.0] - 2026-12-02

### Changed

- Make `setBio()` and `getBio()` share actor summary overrides;
  `clearOverrides()` now clears the bio, and `getBio()` returns `undefined` for
  unset or deleted summaries while preserving empty strings.
- Apply `makeObject()` extras after all generated properties, and remove
  top-level properties set to `null` in `makeActor()`, `makeObject()`, and
  `makeTransitive()`.

### Added

- Add removeFromCollection() to remove matching item IDs from mocked
  collections, accepting URL strings or objects and updating all collection
  views.
- Add `override()` and `clearOverrides()` for cumulative property overrides on
  mocked ActivityPub endpoints, including deletion with `null` and restoration
  of generated defaults.
- Add `registerContext()` for custom JSON-LD context documents and preserve
  overridden contexts and custom terms across mocked ActivityPub responses.
- Add `getBodies()` to return a copy of all captured POST bodies for a URI in
  newest-first order, and `clearBodies()` to clear one URI while preserving
  existing `getBody()` and `resetBodies()` behavior.
- Add `allowAll()`, `denyAll()`, `allow()`, `mapActor()`, and `resetAccess()`
  for resource access rules based on claimed key IDs in Cavage draft 12 and RFC
  9421 signature headers, returning HTTP 403 for denied reads.
- Add `options.extra` to `makeActor()` and an optional `extra` argument to
  `makeTransitive()` for customizing generated objects.

## [2.1.1] - 2026-11-24

### Changed

- Update activitystrea.ms.

## [2.1.0] - 2026-11-22

### Added

- Add an `algorithm` option to `nockMessageSignature()`; pass `null` to
  generate signatures without an `alg` parameter.

### Changed

- Update activitystrea.ms, nock, and undici.

## [2.0.1] - 2026-10-19

### Fixed

- Adapt reply handlers to nock's new request interface, restoring mocked
  endpoints while preserving request body and header capture.

## [2.0.0] - 2026-10-19

### Changed

- Update nock to align with consuming test suites using nock 15.
- Support Node.js 22, 24, and 26, and align release tests with these versions.
- Drop support for Node.js 20 and 25.
- Publish releases using Node.js 26.

## [1.0.1] - 2026-10-05

### Changed

- Updated activitystrea.ms and undici.
- Updated actions/checkout and actions/setup-node.
- Enabled Dependabot updates for GitHub Actions and a seven-day cooldown
  for npm and GitHub Actions updates.

## [1.0.0] - 2026-08-17

### Changed

- Upgraded activitystrea.ms to v4.0.0.
- Upgraded undici, nock.

## [0.10.0] - 2026-06-04

### Added

- `setActorStatus()` and `clearActorStatus()` to simulate blocked or deleted
  remote actors.

## [0.9.5] - 2026-05-11

### Fixed

- Make `id` properties match URL for all ActivityPub object endpoints.

## [0.9.4] - 2026-05-09

### Fixed

- Updated `undici` dependency to 6.25.0.

## [0.9.3] - 2026-05-09

### Added

- CHANGELOG.md to track changes.

### Changed

- Set npm as the package ecosystem for Dependabot.
- Expanded README.md to cover actual interface.

### Fixed

- Updated `activitystrea.ms` dependency to 3.3.3.

## [0.9.2] - 2026-04-04

### Fixed

- Include more details in `nockMessageSignature()`.

## [0.9.1] - 2026-04-04

### Fixed

- Correct `request-target` in `nockMessageSignature()`.

## [0.9.0] - 2026-04-04

### Added

- `nockMessageSignature()` packs more derived components.

## [0.8.1] - 2026-04-03

### Added

- `nockMessageSignature()` supports `@query`.

## [0.8.0] - 2026-04-03

### Added

- `nockMessageSignature()` for RFC 9421 HTTP message signatures.

## [0.7.0] - 2026-03-17

### Added

- `rateLimit` option for mocked endpoints.

## [0.6.0] - 2026-03-12

### Added

- `setBio()` and `getBio()` helpers.

## [0.5.0] - 2026-02-10

### Changed

- `nockSignature()` now takes an `algorithm` argument.

## [0.4.4] - 2026-01-26

### Fixed

- Mock collection used an undefined logger.

## [0.4.3] - 2026-01-26

### Added

- Flaky-server simulation.

## [0.4.2] - 2026-01-26

### Fixed

- `resetSharedInbox()` correctness.

## [0.4.1] - 2026-01-26

### Added

- Release workflow that runs on tag pushes.

## [0.4.0] - 2026-01-26

### Added

- `sharedInbox` support.

## [0.3.1] - 2026-01-26

### Fixed

- Request-body tracking on inbox posts.

## [0.3.0] - 2026-01-26

### Added

- Capture request body on inbox POST.

## [0.2.1] - 2026-01-23

### Changed

- Moved package into personal namespace.

## [0.2.0] - 2026-01-23

### Added

- Initial published release of the `activitypub-nock` package, extracted
  from `activitypub-bot`'s test helpers.
- Testable nock-based interface for ActivityPub HTTP fixtures.
- Microsyntax transformation, including a `botcontext` that uses it.
- HTTP signature mocking with key-rotation support and tolerance for
  `keyId` fragments and signature parameters.
- Followers, following, and shared-inbox delivery fixtures.
- Tools for testing paged remote collections; `ActivityPubClient.items()`
  iterator over ordered and paged collections.
- FEP-5711 (inverse properties) support for actor fixtures.
- Conversation tracking in replies.
- Pre-registration of the thread context for performance.

### Notes

- Project history before this tag was developed inside the
  `activitypub-bot` repository (commits from 2024-09 onward) and
  filtered into this repo on 2026-01-23 prior to publication.

[Unreleased]: https://github.com/evanp/activitypub-nock/compare/v2.2.1...HEAD
[2.2.1]: https://github.com/evanp/activitypub-nock/compare/v2.2.0...v2.2.1
[2.2.0]: https://github.com/evanp/activitypub-nock/compare/v2.1.1...v2.2.0
[2.1.1]: https://github.com/evanp/activitypub-nock/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/evanp/activitypub-nock/compare/v2.0.1...v2.1.0
[2.0.1]: https://github.com/evanp/activitypub-nock/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/evanp/activitypub-nock/compare/v1.0.1...v2.0.0
[1.0.1]: https://github.com/evanp/activitypub-nock/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/evanp/activitypub-nock/compare/v0.10.0...v1.0.0
[0.10.0]: https://github.com/evanp/activitypub-nock/compare/v0.9.5...v0.10.0
[0.9.5]: https://github.com/evanp/activitypub-nock/compare/v0.9.4...v0.9.5
[0.9.4]: https://github.com/evanp/activitypub-nock/compare/v0.9.3...v0.9.4
[0.9.3]: https://github.com/evanp/activitypub-nock/compare/v0.9.2...v0.9.3
[0.9.2]: https://github.com/evanp/activitypub-nock/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/evanp/activitypub-nock/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/evanp/activitypub-nock/compare/v0.8.1...v0.9.0
[0.8.1]: https://github.com/evanp/activitypub-nock/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/evanp/activitypub-nock/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/evanp/activitypub-nock/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/evanp/activitypub-nock/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/evanp/activitypub-nock/compare/v0.4.4...v0.5.0
[0.4.4]: https://github.com/evanp/activitypub-nock/compare/v0.4.3...v0.4.4
[0.4.3]: https://github.com/evanp/activitypub-nock/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/evanp/activitypub-nock/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/evanp/activitypub-nock/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/evanp/activitypub-nock/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/evanp/activitypub-nock/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/evanp/activitypub-nock/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/evanp/activitypub-nock/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/evanp/activitypub-nock/tree/v0.2.0
