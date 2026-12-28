# activitypub-nock

> A [nock](https://github.com/nock/nock)-based mock library for testing
> ActivityPub clients and servers.

`activitypub-nock` installs a persistent set of HTTP interceptors that
emulate a remote ActivityPub server: actors, objects, collections,
WebFinger, inboxes, shared inboxes, HTTP signatures (Cavage and
RFC 9421), keys, and more. It lets unit tests drive code paths that
would otherwise need a real federated peer.

## Table of Contents

- [Install](#install)
- [Usage](#usage)
- [API](#api)
  - [Setup](#setup)
  - [Mock URL helpers](#mock-url-helpers)
  - [Actors and objects](#actors-and-objects)
  - [Property overrides](#property-overrides)
  - [Custom contexts](#custom-contexts)
  - [Keys and signatures](#keys-and-signatures)
  - [Bios](#bios)
  - [Followers, following, collections](#followers-following-collections)
  - [Captured requests](#captured-requests)
  - [Inbox counters](#inbox-counters)
  - [Actor status overrides](#actor-status-overrides)
  - [Resource access rules](#resource-access-rules)
- [Maintainers](#maintainers)
- [Contributing](#contributing)
- [License](#license)

## Install

```sh
npm install --save-dev @evanp/activitypub-nock
```

Requires Node.js with ES modules support (the package is shipped as
`"type": "module"`). `nock` and `activitystrea.ms` are runtime
dependencies and will be installed transitively.

## Usage

```js
import { nockSetup, addFollower, setBio } from '@evanp/activitypub-nock'

// Install interceptors for a fake federated peer.
nockSetup('remote.example')

// Configure fixture data before tests run.
setBio('author', 'Hello from the test suite', 'remote.example')
addFollower('author', 'https://other.example/user/reader', 'remote.example')

// Now any code under test that fetches from https://remote.example/...
// receives plausible ActivityPub responses.
const res = await fetch('https://remote.example/user/author')
const actor = await res.json()
// actor.type === 'Person', actor.summary === 'Hello from the test suite'
```

`nockSetup` registers persistent handlers for these paths under the
given domain:

- `GET /.well-known/webfinger?resource=acct:<user>@<domain>`
- `GET /user/:username` — actor document
- `GET /user/:username/publickey` — actor's public key
- `GET /user/:username/followers` — `OrderedCollection`
- `GET /user/:username/following` — `OrderedCollection`
- `GET /user/:username/collection/:num` — non-paged `Collection`
- `GET /user/:username/orderedcollection/:num` — non-paged `OrderedCollection`
- `GET /user/:username/pagedcollection/:num` (and `/page/:n`) — paged `Collection`
- `GET /user/:username/pagedorderedcollection/:num` (and `/page/:n`) —
  paged `OrderedCollection`
- `GET /user/:username/:type/:num` — generic object (Note, Create, …)
- `GET /user/:username/:type/:num/:obj` — transitive activity referring
  to a remote `object`
- `POST /user/:username/inbox` — counted, body captured
- `POST /shared/inbox` — counted, body captured (when enabled)
- `GET /user/:username/inbox` — returns 403

## API

All exports are named exports from `@evanp/activitypub-nock`.
All optional `domain` arguments default to `social.example`.

### Setup

#### `nockSetup(domain, options?)`

Install persistent interceptors for `https://<domain>`. Call once per
test domain, ideally in a `before()` hook.

`options`:

- `sharedInbox` (boolean) — advertise `endpoints.sharedInbox` on actors
  and accept `POST /shared/inbox`. Without this, the shared-inbox
  endpoint returns 404.
- `flaky` (boolean) — the *first* `POST` to a user inbox returns
  `503 Service Unavailable`; subsequent posts succeed. Use to exercise
  retry logic.
- `rateLimit` (boolean) — include `X-RateLimit-Limit`,
  `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers on
  responses, with a remaining counter that decrements per request.
- `logger` (object with `.debug(msg)`) — verbose tracing of the
  paged-collection handler. Optional.

### Mock URL helpers

#### `nockFormat({ username, type, num, obj, key, collection, page, domain? })`

Build the canonical URL for a fixture. Examples:

```js
nockFormat({ username: 'author' })
// → 'https://social.example/user/author'

nockFormat({ username: 'author', key: true })
// → 'https://social.example/user/author/publickey'

nockFormat({ username: 'author', type: 'Note', num: 1 })
// → 'https://social.example/user/author/note/1'

nockFormat({ username: 'author', type: 'Note', num: 1, obj: 'replies' })
// → 'https://social.example/user/author/note/1/replies'

nockFormat({ username: 'author', collection: 'followers' })
// → 'https://social.example/user/author/followers'
```

When `domain` is omitted, the default `social.example` is used.

### Actors and objects

#### `makeActor(username, domain?, options?) → Promise<as2.Object>`

Build a `Person` actor as an `activitystrea.ms` object. `options.sharedInbox`
adds the `endpoints.sharedInbox` URL. The actor includes `inbox`,
`outbox`, `followers`, `following`, `liked`, `publicKey`, and a `url`
link to a fake HTML profile. `options.extra` overrides generated properties;
set a property to `null` to remove it.

#### `makeObject(username, type, num, domain?, extra?) → Promise<as2.Object>`

Build either an activity (`Create`, `Update`, `Delete`, `Add`, `Remove`,
`Follow`, `Accept`, `Reject`, `Like`, `Block`, `Flag`, `Undo`) or a
non-activity object. Non-activity objects get `attributedTo`,
`replies`, `shares`, `likes`, `thread`, `context`, and
`ostatus:conversation` URLs wired up. Activities get `actor`. Properties
in `extra` override all generated defaults, including these fields.
Set a property to `null` to remove it.

#### `makeTransitive(username, type, num, obj, domain?, extra?) → Promise<as2.Object>`

Build a transitive activity (one with an `object`). Pass the object's URL
without its `https://` prefix, such as `objects.example/note/1`; the builder
adds that prefix to the activity's `object`. Properties in `extra`
override generated defaults, and `null` removes a property.

These builders return objects without changing subsequent mocked GET
responses. Use `override()` to customize what a remote endpoint serves.

### Property overrides

#### `override(selector, properties)`

Configure properties returned by one mocked ActivityPub GET endpoint.
`selector` has the same shape as the argument to `nockFormat()`; its
formatted URL identifies the endpoint. The default domain is
`social.example`.

All selectors include `username` and may include `domain`. Add the fields
below to choose a resource:

<!-- markdownlint-disable MD013 -- Table rows cannot be wrapped. -->

| Resource | Selector fields |
| --- | --- |
| Actor | No additional fields |
| Public key | `key: true` |
| Followers or following | `collection: 'followers'` or `'following'` |
| Object or activity | `type: 'Note', num: 1`, for example |
| Transitive activity | `type: 'Like', num: 1, obj: 'https://objects.example/note/1'` |
| Numbered collection | `type: 'Collection', num: 1`, or type `'OrderedCollection'` |
| Paged collection root | `type: 'PagedCollection', num: 1`, or type `'PagedOrderedCollection'` |
| Collection page | The paged root's fields plus `page: 0`, for example |

<!-- markdownlint-enable MD013 -->

Use `PagedCollection` or `PagedOrderedCollection` in selectors for paged
endpoints, even though their response types are `Collection`,
`OrderedCollection`, `CollectionPage`, or `OrderedCollectionPage`.
Each page and collection root has independent overrides.

Overrides are applied after generated defaults on every GET. Repeated
calls accumulate a shallow property patch: later values replace earlier
ones, and nested objects and arrays are replaced as a whole. Set a
property to `null` to remove it from the response, including generated
`id`, `type`, addressing, or ownership properties. The deletion remains
in effect until replaced by a later override or cleared.

Changing a response's `id` or `type` does not change the selector used to
address it. Overrides apply to the actor, key, followers/following,
numbered collection, generic object/activity, and transitive GET routes.
WebFinger, inbox GETs, and POST handlers keep their existing behavior.

```js
import { nockSetup, nockFormat, override, clearOverrides } from '@evanp/activitypub-nock'

nockSetup('override-peer.example')
const selector = { username: 'author', type: 'Note', num: 1, domain: 'override-peer.example' }
override(selector, { content: 'First version', attributedTo: null })
override(selector, { content: 'Updated version', name: 'Example note' })

const response = await fetch(nockFormat(selector))
const note = await response.json()
// note.content === 'Updated version'; note has no attributedTo property.

clearOverrides(selector)
```

#### `clearOverrides(selector)`

Remove all property overrides for the selected endpoint, restoring its
generated properties on subsequent GETs. Other endpoints' overrides
remain in place. Calling it without existing overrides is harmless.

### Custom contexts

#### `registerContext(uri, context)`

Register a JSON-LD context document for local resolution by
`activitystrea.ms`. This passes directly to `as2.registerContext()`;
`context` is the complete document, including its top-level `@context`.
Registrations apply across mock domains.

Register the document before fetching fixtures that use its URI. Use
`override()` to select that context and provide custom properties.
Include the ActivityStreams context along with your extensions. Mocked
GET responses preserve the supplied context and its compact term names.

```js
import { nockSetup, nockFormat, override, registerContext } from '@evanp/activitypub-nock'

nockSetup('context-peer.example')
const contextUri = 'https://contexts.example/review'
registerContext(contextUri, {
  '@context': {
    rating: 'https://vocabulary.example/rating',
    reviewedBy: { '@id': 'https://vocabulary.example/reviewedBy', '@type': '@id' }
  }
})
const selector = { username: 'author', type: 'Note', num: 1, domain: 'context-peer.example' }
override(selector, {
  '@context': ['https://www.w3.org/ns/activitystreams', contextUri],
  rating: 5,
  reviewedBy: 'https://readers.example/user/reviewer'
})

const response = await fetch(nockFormat(selector))
const note = await response.json()
// note.rating === 5; note.reviewedBy === 'https://readers.example/user/reviewer'.
```

For objects returned directly by the builders, use
`object.write({ useOriginalContext: true })` to preserve their custom
context when serializing them yourself.

### Keys and signatures

#### `getPair(username, domain?) → Promise<{ publicKey, privateKey }>`

#### `getPublicKey(username, domain?) → Promise<string>`

#### `getPrivateKey(username, domain?) → Promise<string>`

Lazily generate (and memoize) a 2048-bit RSA keypair for a user. Keys
are returned as PEM strings.

#### `nockKeyRotate(username, domain?) → Promise`

Replace the user's keypair with a freshly generated one. Initialize
keys for the domain first, for example with `await getPair(username, domain)`,
and await rotation before signing with the new key. Useful for
testing how clients handle key rotation: cached keys should fail to
verify against signatures made by the new key until the client
re-fetches.

<!-- markdownlint-disable-next-line MD013 -- Keep the API signature intact. -->
#### `nockSignature({ method?, url, date, digest?, username, domain?, algorithm? }) → Promise<string>`

Generate a Cavage HTTP-signature (`Signature` header value) over
`(request-target)`, `host`, `date`, and optionally `digest`. The
`keyId` is the user's `/publickey` URL. Defaults: `method='GET'`,
`algorithm='rsa-sha256'`.

<!-- markdownlint-disable-next-line MD013 -- Keep the API signature intact. -->
#### `nockSignatureFragment({ method?, url, date, digest?, username, domain? }) → Promise<string>`

Same as `nockSignature`, but emits a `keyId` of the form
`<actor-url>#main-key` (the convention used by Mastodon and
compatibles).

<!-- markdownlint-disable-next-line MD013 -- Keep the API signature intact. -->
#### `nockMessageSignature({ method?, url, contentDigest?, username, domain?, keyId?, algorithm? }) → Promise<{ 'signature-input', signature }>`

Generate an RFC 9421 HTTP Message Signature. The returned object has
the two header values: `signature-input` (the `sig1=…` covered-component
spec) and `signature` (the `sig1=:base64:` signature). Components
covered include `@method`, `@authority`, `@path`, `@target-uri`,
`@scheme`, `@request-target`, `@query` and per-name `@query-param`
when the URL has a query string, and `content-digest` when supplied.

The default `method` is `GET`. When `keyId` is omitted, it defaults to
the user's `/publickey` URL on the selected domain.

The `algorithm` option sets the `alg` parameter in `Signature-Input`
and defaults to `rsa-v1_5-sha256`. Pass `algorithm: null` to omit `alg`
before signing. Signatures are generated using RSA PKCS#1 v1.5 with
SHA-256.

### Bios

#### `setBio(username, bio, domain?)`

#### `getBio(username, domain?) → string | undefined`

Set or read the `summary` returned for a mocked actor.

### Followers, following, collections

#### `addFollower(username, id, domain?)`

#### `addFollowing(username, id, domain?)`

Append an actor URL to the user's followers or following collection.
Items are unshifted (most recent first).

#### `addToCollection(username, collection, item, domain?)`

Append an item to a numbered user collection. `collection` is a number
matching one of:

- `/user/:username/collection/<n>`
- `/user/:username/orderedcollection/<n>`
- `/user/:username/pagedcollection/<n>` (paged with 20 items per page)
- `/user/:username/pagedorderedcollection/<n>` (paged with 20 items
  per page)

The same backing store is shared across all four endpoints for a given
`(username, n)` pair, so you can add items once and fetch them in
either paged or non-paged form.

#### `removeFromCollection(username, collection, item, domain?)`

Remove every member whose ID matches `item` from a numbered collection.
`item` and stored members may be URL strings or objects with an `id`.
The remaining members keep their order. Removing a missing ID or an
item from an empty collection is harmless.

Removal updates the shared backing store used by all four collection
views above, including paged members, counts, and page links. Collection
numbers are scoped by both username and domain.

```js
import { nockSetup, nockFormat, addToCollection, removeFromCollection } from '@evanp/activitypub-nock'

nockSetup('collection-peer.example')
const item = 'https://objects.example/note/1'
addToCollection('curator', 1, item, 'collection-peer.example')
addToCollection('curator', 1, { id: item, type: 'Note' }, 'collection-peer.example')
removeFromCollection('curator', 1, item, 'collection-peer.example')

const uri = nockFormat({ username: 'curator', type: 'PagedCollection', num: 1, domain: 'collection-peer.example' })
const response = await fetch(uri)
const collection = await response.json()
// collection.totalItems === 0: both matching members were removed.
```

### Captured requests

Bodies are captured as raw strings from POST requests to user inboxes
and shared inboxes. Each URI is an absolute URL and has its own history.

#### `getBodies(uri) → string[]`

Return all captured bodies for `uri` in **newest-first capture order**,
or `[]` if none have been captured. Duplicate bodies and empty strings
are retained. The returned array is a copy: changing it does not change
stored history.

#### `getBody(uri) → string | undefined`

Return the latest captured body for `uri`, equivalent to
`getBodies(uri)[0]`. Return `undefined` when no body has been captured.

#### `clearBodies(uri)`

Clear the history for one URI. Subsequent `getBodies(uri)` calls return
`[]`, and `getBody(uri)` returns `undefined` until another body is posted.
Other URIs are unaffected. Clearing an empty history is harmless.

#### `resetBodies()`

Clear all captured body histories. Both clearing functions leave inbox
counters and captured request headers unchanged.

```js
import assert from 'node:assert/strict'
import { nockSetup, nockFormat, getBodies, getBody, clearBodies, resetBodies } from '@evanp/activitypub-nock'

const domain = 'capture-peer.example'
nockSetup(domain)
const uri = nockFormat({ username: 'reader', collection: 'inbox', domain })
const activity = {
  '@context': 'https://www.w3.org/ns/activitystreams',
  actor: 'https://sender.example/user/author',
  object: 'https://sender.example/note/1'
}
const first = JSON.stringify({ ...activity, id: 'https://sender.example/create/1', type: 'Create' })
const second = JSON.stringify({ ...activity, id: 'https://sender.example/update/1', type: 'Update' })
const headers = { 'Content-Type': 'application/activity+json' }
await fetch(uri, { method: 'POST', headers, body: first })
await fetch(uri, { method: 'POST', headers, body: second })

assert.deepEqual(getBodies(uri), [second, first])
assert.equal(getBody(uri), second)
clearBodies(uri)
assert.deepEqual(getBodies(uri), [])
assert.equal(getBody(uri), undefined)
resetBodies()
```

#### `getRequestHeaders(uri) → object | undefined`

#### `resetRequestHeaders()`

Retrieve the headers of the last request to `uri` as a plain object, or
clear all captured headers. Header names are lowercase. Headers are
captured for the intercepted WebFinger, actor, key, collection, object,
and transitive activity GETs and for inbox POSTs.

### Inbox counters

#### `postInbox` (object)

A plain object whose keys are usernames and values are the number of
successful `POST`s to that user's inbox during the current test.

#### `postSharedInbox` (object)

A plain object whose keys are domains and values are the number of
successful `POST`s to that domain's shared inbox.

#### `resetInbox()`

#### `resetSharedInbox()`

Reset the corresponding counters to zero. Call between test cases that
share a process.

### Actor status overrides

Simulate a remote user that blocks (or has gone missing for) the client
under test. While an override is set, *every* mocked endpoint scoped to
that `(username, domain)` returns the chosen HTTP status:

- the actor document
- `publickey`
- `followers`, `following`, all numbered collections and their pages
- generic objects and transitive activities
- `POST` and `GET` to the user's `inbox`
- the `.well-known/webfinger` lookup for that user

Other users on the same domain continue to respond normally. The override
is keyed on `(username, domain)` only — it is not sensitive to who is
making the request, so every caller sees the same status.

#### `setActorStatus(username, status, domain?)`

Start returning `status` from every endpoint for `username` on `domain`.

#### `clearActorStatus(username, domain?)`

Remove the override so the user's endpoints respond normally again.

### Resource access rules

Configure who can read an individual mocked ActivityPub endpoint.
Selectors use the same fields and default domain as `nockFormat()`.
Each endpoint has its own policy, including individual collection
pages and transitive activity URLs.

These policies apply to actor, key, followers, following, collection,
object, and transitive activity GETs. They do not change WebFinger,
inbox GETs, or POST handling. Actor status overrides are applied before
access checks.

#### `allowAll(selector)`

Make the endpoint public, replacing any previous restriction. This is
the default: unsigned requests and requests with unmapped keys can
read public resources.

#### `denyAll(selector)`

Replace the endpoint's policy with an empty allowlist. No reader can
access it while that policy is set.

#### `allow(selector, actorId)`

Restrict the endpoint to the specified actor. The first call on a public
endpoint creates an allowlist; later calls add actors to that list.
Calling it after `denyAll()` starts granting access again. Actor IDs
are matched against the mappings registered with `mapActor()`.

#### `mapActor(keyId, actorId)`

Map a claimed signing key ID to an actor ID. Multiple keys can map to
the same actor, and registering a new key does not revoke earlier keys.
Key IDs are matched as complete strings, including any fragment.

The mock reads `keyid` from the RFC 9421 `Signature-Input` header when
present; otherwise it reads `keyId` from a Cavage draft 12 `Signature`
header. `Signature-Input` takes precedence: an empty value or one without
a matching key ID does not fall back to legacy parsing.

Access checks compare claimed key IDs with these mappings. They do not
verify cryptographic signatures or fetch public keys. Restricted
resources return HTTP 403 for unsigned requests, unmapped keys, and
actors outside the allowlist.

#### `resetAccess()`

Clear all resource policies and key mappings, restoring public access
by default. Property overrides, captured bodies, inbox counters, and
captured headers remain unchanged.

```js
import assert from 'node:assert/strict'
import {
  allow, mapActor, nockFormat, nockSetup, nockSignature, resetAccess
} from '@evanp/activitypub-nock'

const domain = 'access-peer.example'
const selector = { username: 'author', type: 'Note', num: 1, domain }
const readerDomain = 'readers.example'
const readerId = nockFormat({ username: 'reader', domain: readerDomain })
const keyId = nockFormat({ username: 'reader', key: true, domain: readerDomain })

nockSetup(domain)
mapActor(keyId, readerId)
allow(selector, readerId)

const url = nockFormat(selector)
const date = new Date().toUTCString()
const signature = await nockSignature({
  url, date, username: 'reader', domain: readerDomain
})
const response = await fetch(url, {
  headers: { Date: date, Signature: signature }
})
assert.equal(response.status, 200)
assert.equal((await fetch(url)).status, 403)

resetAccess()
assert.equal((await fetch(url)).status, 200)
```

## Maintainers

[@evanp](https://github.com/evanp)

## Contributing

Issues and PRs welcome at
[evanp/activitypub-nock](https://github.com/evanp/activitypub-nock).

Run `npm run lint` to check JavaScript with ESLint and neostandard
(`lint:js`) and Markdown with markdownlint-cli2 (`lint:md`).
Run `npm test` to run the suite with Node's built-in test runner.

## License

© Evan Prodromou.

`activitypub-nock` is licensed under the
[GNU Lesser General Public License](LICENSE), version 3 or any later version
(`LGPL-3.0-or-later`). See [COPYING](COPYING) for the GNU GPLv3 terms
incorporated into LGPLv3.
