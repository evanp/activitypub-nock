import as2 from './activitystreams.js'
import nock from 'nock'
import crypto from 'node:crypto'
import { promisify } from 'node:util'
import assert from 'node:assert'

const PAGE_SIZE = 20

const generateKeyPair = promisify(crypto.generateKeyPair)

const defaultDomain = 'social.example'

const domains = new Map()
domains[defaultDomain] = new Map()

const graph = new Map()
graph[defaultDomain] = new Map()

const collections = new Map()
collections[defaultDomain] = new Map()

const bios = new Map()

const actorStatuses = new Map()
bios[defaultDomain] = new Map()

const newKeyPair = async () => {
  return await generateKeyPair(
    'rsa',
    {
      modulusLength: 2048,
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem'
      },
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem'
      }
    }
  )
}

export const getPair = async (username, domain = defaultDomain) => {
  if (!domains.has(domain)) {
    domains.set(domain, new Map())
  }
  if (!domains.get(domain).has(username)) {
    const pair = await newKeyPair(username)
    domains.get(domain).set(username, pair)
  }
  return domains.get(domain).get(username)
}

export const getPublicKey = async (username, domain = defaultDomain) => {
  const pair = await getPair(username, domain)
  return pair.publicKey
}

export const getPrivateKey = async (username, domain = defaultDomain) => {
  const pair = await getPair(username, domain)
  return pair.privateKey
}

function ensureGraph (domain, username) {
  if (!graph.has(domain)) {
    graph.set(domain, new Map())
  }
  if (!graph.get(domain).has(username)) {
    graph.get(domain).set(username, new Map())
    graph.get(domain).get(username).set('followers', [])
    graph.get(domain).get(username).set('following', [])
  }
  return graph.get(domain).get(username)
}

export function addFollower (username, id, domain = defaultDomain) {
  ensureGraph(domain, username).get('followers').unshift(id)
}

export function addFollowing (username, id, domain = defaultDomain) {
  ensureGraph(domain, username).get('following').unshift(id)
}

function ensureCollection (domain, username, collection) {
  if (!collections.has(domain)) {
    collections.set(domain, new Map())
  }
  const dc = collections.get(domain)
  if (!dc.has(username)) {
    dc.set(username, new Map())
  }
  const dcu = dc.get(username)
  if (!dcu.has(collection)) {
    dcu.set(collection, [])
  }
  const dcuc = dcu.get(collection)
  return dcuc
}

export function addToCollection (username, collection, item, domain = defaultDomain) {
  ensureCollection(domain, username, collection).unshift(item)
}

export function removeFromCollection (username, collection, item, domain = defaultDomain) {
  const coll = ensureCollection(domain, username, collection)
  const itemId = (typeof item === 'object')
    ? item.id
    : item
  for (let i = coll.length - 1; i >= 0; i--) {
    const memberId = (typeof coll[i] === 'object')
      ? coll[i].id
      : coll[i]
    if (memberId === itemId) {
      coll.splice(i, 1)
    }
  }
}

function ensureBio (domain) {
  if (!bios.has(domain)) {
    bios.set(domain, new Map())
  }
  return bios.get(domain)
}

export function setBio (username, bio, domain = defaultDomain) {
  ensureBio(domain).set(username, bio)
}

export function getBio (username, domain = defaultDomain) {
  const dm = ensureBio(domain)
  if (dm.has(username)) {
    return dm.get(username)
  } else {
    return undefined
  }
}

function ensureActorStatus (domain) {
  if (!actorStatuses.has(domain)) {
    actorStatuses.set(domain, new Map())
  }
  return actorStatuses.get(domain)
}

export function setActorStatus (username, statusCode, domain = defaultDomain) {
  ensureActorStatus(domain).set(username, statusCode)
}

export function clearActorStatus (username, domain = defaultDomain) {
  ensureActorStatus(domain).delete(username)
}

function getActorStatus (username, domain = defaultDomain) {
  const dm = ensureActorStatus(domain)
  return dm.has(username) ? dm.get(username) : null
}

export const nockSignature = async ({ method = 'GET', url, date, digest = null, username, domain = defaultDomain, algorithm = 'rsa-sha256' }) => {
  const privateKey = await getPrivateKey(username, domain)
  const keyId = nockFormat({ username, key: true, domain })
  const parsed = new URL(url)
  const target = (parsed.search && parsed.search.length)
    ? `${parsed.pathname}${parsed.search}`
    : `${parsed.pathname}`
  let data = `(request-target): ${method.toLowerCase()} ${target}\n`
  data += `host: ${parsed.host}\n`
  data += `date: ${date}`
  if (digest) {
    data += `\ndigest: ${digest}`
  }
  const signer = crypto.createSign('sha256')
  signer.update(data)
  const signature = signer.sign(privateKey).toString('base64')
  signer.end()
  return `keyId="${keyId}",headers="(request-target) host date${(digest) ? ' digest' : ''}",signature="${signature.replace(/"/g, '\\"')}",algorithm="${algorithm}"`
}

export const nockSignatureFragment = async ({ method = 'GET', url, date, digest = null, username, domain = defaultDomain }) => {
  const keyId = nockFormat({ username, domain }) + '#main-key'
  const privateKey = await getPrivateKey(username, domain)
  const parsed = new URL(url)
  const target = (parsed.search && parsed.search.length)
    ? `${parsed.pathname}?${parsed.search}`
    : `${parsed.pathname}`
  let data = `(request-target): ${method.toLowerCase()} ${target}\n`
  data += `host: ${parsed.host}\n`
  data += `date: ${date}`
  if (digest) {
    data += `\ndigest: ${digest}`
  }
  const signer = crypto.createSign('sha256')
  signer.update(data)
  const signature = signer.sign(privateKey).toString('base64')
  signer.end()
  return `keyId="${keyId}",headers="(request-target) host date${(digest) ? ' digest' : ''}",signature="${signature.replace(/"/g, '\\"')}",algorithm="rsa-sha256"`
}

export const nockMessageSignature = async ({ method = 'GET', url, contentDigest = null, username, domain = defaultDomain, keyId = null, algorithm = 'rsa-v1_5-sha256' }) => {
  if (!keyId) {
    keyId = nockFormat({ username, key: true, domain })
  }
  const privateKey = await getPrivateKey(username, domain)
  const parsed = new URL(url)

  const signatureInput = []

  signatureInput.push(['@method', method.toUpperCase() ])
  signatureInput.push(['@authority', parsed.host])
  signatureInput.push(['@path', parsed.pathname])
  signatureInput.push(['@target-uri', url])
  signatureInput.push(['@scheme', parsed.protocol.slice(0, -1)])
  signatureInput.push(['@request-target', `${parsed.pathname}${parsed.search}`])
  if (parsed.search) {
    signatureInput.push(['@query', parsed.search])
    for (const name of new Set(parsed.searchParams.keys())) {
      const values = parsed.searchParams.getAll(name)
      if (values.length === 1) {
        signatureInput.push([`@query-param`, values[0], `name="${name}"`])
      }
    }
  }
  if (contentDigest) {
    signatureInput.push(['content-digest', contentDigest])
  }

  const created = Math.floor(Date.now() / 1000)
  const componentList = signatureInput.map(
    (arr) => (arr.length === 3)
      ? `"${arr[0]}";${arr[2]}`
      : `"${arr[0]}"`
  ).join(' ')
  const signatureParamArr = [
    `(${componentList})`,
    `keyid="${keyId}"`,
    `created=${created}`
  ]
  if (algorithm) {
    signatureParamArr.push(`alg="${algorithm}"`)
  }
  const signatureParams = signatureParamArr.join(';')
  signatureInput.push(['@signature-params', signatureParams])

  const data = signatureInput.map(
    arr => (arr.length === 3)
      ? `"${arr[0]}";${arr[2]}: ${arr[1]}`
      : `"${arr[0]}": ${arr[1]}`
    ).join('\n')

  const signer = crypto.createSign('sha256')
  signer.update(data)
  const signature = signer.sign(privateKey).toString('base64')
  signer.end()

  return {
    'signature-input': `sig1=${signatureParams}`,
    'signature': `sig1=:${signature}:`
  }
}

export const nockKeyRotate = async (username, domain = defaultDomain) =>
  domains.get(domain).set(username, await newKeyPair(username))

export const makeActor = async (username, domain = defaultDomain, options = {}) =>
  await as2Import({
    '@context': [
      'https://www.w3.org/ns/activitystreams',
      'https://w3id.org/security/v1'
    ],
    id: `https://${domain}/user/${username}`,
    type: 'Person',
    preferredUsername: username,
    summary: getBio(username, domain),
    inbox: `https://${domain}/user/${username}/inbox`,
    outbox: `https://${domain}/user/${username}/outbox`,
    followers: `https://${domain}/user/${username}/followers`,
    following: `https://${domain}/user/${username}/following`,
    liked: `https://${domain}/user/${username}/liked`,
    to: ['as:Public'],
    publicKey: {
      id: `https://${domain}/user/${username}/publickey`,
      type: 'CryptographicKey',
      owner: `https://${domain}/user/${username}`,
      publicKeyPem: await getPublicKey(username, domain)
    },
    url: {
      type: 'Link',
      href: `https://${domain}/profile/${username}`,
      mediaType: 'text/html'
    },
    endpoints: (options.sharedInbox)
      ? { sharedInbox: `https://${domain}/shared/inbox` }
      : undefined,
    ...((options.extra) ? options.extra : {})
  })

// Just the types we use here
const isActivityType = (type) => ['Create', 'Update', 'Delete', 'Add', 'Remove', 'Follow', 'Accept', 'Reject', 'Like', 'Block', 'Flag', 'Undo'].includes(uppercase(type))

export async function makeObject (
  username,
  type,
  num,
  domain = defaultDomain,
  extra = {}) {
  const props = {
    '@context': [
      'https://www.w3.org/ns/activitystreams',
      'https://purl.archive.org/socialweb/thread/1.0',
      { ostatus: 'http://ostatus.org/schema/1.0/' }
    ],
    id: nockFormat({ username, type, num, domain }),
    type: uppercase(type),
    to: 'as:Public'
  }
  if (isActivityType(type)) {
    props.actor = nockFormat({ username, domain })
  } else {
    props.attributedTo = nockFormat({ username, domain })
    props.replies = nockFormat({ username, type, num, domain, obj: 'replies' })
    props.shares = nockFormat({ username, type, num, domain, obj: 'shares' })
    props.likes = nockFormat({ username, type, num, domain, obj: 'likes' })
    props.thread = nockFormat({ username, type, num, domain, obj: 'thread' })
    props.context = nockFormat({ username, type, num, domain, obj: 'context' })
    props['ostatus:conversation'] = nockFormat({ username, type, num, domain, obj: 'conversation' })
  }
  Object.assign(props, extra)
  return as2Import(props)
}

export const makeTransitive = (username, type, num, obj, domain = defaultDomain, extra = {}) =>
  as2Import({
    id: nockFormat({ username, type, num, obj, domain }),
    type: uppercase(type),
    to: 'as:Public',
    actor: nockFormat({ username, domain }),
    object: `https://${obj}`,
    ...extra
  })

const uppercase = (str) => str.charAt(0).toUpperCase() + str.slice(1)
const lowercase = (str) => str.toLowerCase()

export const postInbox = {}
export const postSharedInbox = {}

export const resetInbox = () => {
  for (const username in postInbox) {
    postInbox[username] = 0
  }
}

export const resetSharedInbox = () => {
  for (const domain in postSharedInbox) {
    postSharedInbox[domain] = 0
  }
}

// So we know where the bodies are buried
const bodiesMap = new Map()

export function getBodies (uri) {
  return (bodiesMap.has(uri))
    ? [...bodiesMap.get(uri)]
    : []
}

export function getBody (uri) {
  const bodies = getBodies(uri)
  return (bodies.length > 0)
      ? bodies[0]
      : undefined
}

export function clearBodies (uri) {
  if (bodiesMap.has(uri)) {
    bodiesMap.delete(uri)
  }
}

export function resetBodies () {
  bodiesMap.clear()
}

function captureBody (domain, uri, requestBody) {
  const url = new URL(uri, `https://${domain}`).toString()
  const bodies = getBodies(url)
  bodiesMap.set(url, [requestBody, ...bodies])
}

const requestHeaders = new Map()

export function getRequestHeaders (uri) {
  return requestHeaders.get(uri)
}

export const resetRequestHeaders = () => {
  requestHeaders.clear()
}

const captureRequestHeaders = (domain, uri, req) => {
  const url = new URL(uri, `https://${domain}`).toString()
  const headers = Object.fromEntries(req?.headers || [])
  requestHeaders.set(url, headers)
}

const overrides = new Map()

export function override (selector, properties) {
  assert.ok(selector)
  assert.strictEqual(typeof selector, 'object')
  assert.ok(properties)
  assert.strictEqual(typeof properties, 'object')
  const id = nockFormat(selector)
  if (overrides.has(id)) {
    overrides.set(id, {...overrides.get(id), ...properties})
  } else {
    overrides.set(id, {...properties})
  }
}

function getOverrides (selector) {
  assert.ok(selector)
  assert.strictEqual(typeof selector, 'object')
  const id = nockFormat(selector)
  return (overrides.has(id))
    ? {...overrides.get(id)}
    : {}
}

export function clearOverrides (selector) {
  assert.ok(selector)
  assert.strictEqual(typeof selector, 'object')
  const id = nockFormat(selector)
  if (overrides.has(id)) {
    overrides.delete(id)
  }
}

async function as2Import(argProps) {
  const props = { ...argProps }
  for (const [key, value] of Object.entries(props)) {
    if (value === null) {
      delete props[key]
    }
  }
  return await as2.import(props)
}

export function registerContext (uri, context) {
  as2.registerContext(uri, context)
}

const allowLists = new Map()

export function allowAll (selector) {
  assert.ok(selector)
  assert.strictEqual(typeof selector, 'object')
  const id = nockFormat(selector)
  if (allowLists.has(id)) {
    allowLists.delete(id)
  }
}

export function denyAll (selector) {
  assert.ok(selector)
  assert.strictEqual(typeof selector, 'object')
  const id = nockFormat(selector)
  allowLists.set(id, [])
}

export function allow (selector, actorId) {
  assert.ok(selector)
  assert.strictEqual(typeof selector, 'object')
  const id = nockFormat(selector)
  if (allowLists.has(id)) {
    allowLists.set(id, [...allowLists.get(id), actorId])
  } else {
    allowLists.set(id, [actorId])
  }
}

const keyToActor = new Map()

export function mapActor (keyId, actorId) {
  keyToActor.set(keyId, actorId)
}

function isAllowed (selector, keyId) {
  assert.ok(selector)
  assert.strictEqual(typeof selector, 'object')
  const id = nockFormat(selector)
  if (!allowLists.has(id)) {
    return true
  }
  if (!keyId) {
    return false
  }
  if (!keyToActor.has(keyId)) {
    return false
  }
  const allowList = allowLists.get(id)
  const actorId = keyToActor.get(keyId)
  return allowList.includes(actorId)
}

export function resetAccess () {
  allowLists.clear()
  keyToActor.clear()
}

function getKeyId (request) {
  if (!request.headers) {
    return undefined
  } else if (request.headers.has('signature-input')) {
    const value = request.headers.get('signature-input')
    const match = value.match(/;\s*keyid="([^"]+)"/)
    return (match) ? match[1] : undefined
  } else if (request.headers.has('signature')) {
    const value = request.headers.get('signature')
    const match = value.match(/(?:^|,)\s*keyId="([^"]+)"/)
    return (match) ? match[1] : undefined
  } else {
    return undefined
  }
}

export const nockSetup = (domain, options = {}) => {
  let remaining = 300
  const rateLimitHeaders = () =>
    (options.rateLimit)
      ? {
          'X-RateLimit-Limit': 1000,
          'X-RateLimit-Remaining': --remaining,
          'X-RateLimit-Reset': 300
        }
      : {}
  nock(`https://${domain}`)
    .persist()
    .get(/^\/.well-known\/webfinger/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const parsed = new URL(uri, `https://${domain}`)
      const resource = parsed.searchParams.get('resource')
      if (!resource) {
        return [400, 'Bad Request']
      }
      const username = resource.slice(5).split('@')[0]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const webfinger = {
        subject: resource,
        links: [
          {
            rel: 'self',
            type: 'application/activity+json',
            href: `https://${domain}/user/${username}`
          }
        ]
      }
      return [200,
        JSON.stringify(webfinger),
        { 'Content-Type': 'application/jrd+json', ...rateLimitHeaders() }]
    })
    .post(/^\/shared\/inbox$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      captureBody(domain, uri, await request.text())
      if (!options.sharedInbox) {
        return [404, 'not found']
      }
      if (!(domain in postSharedInbox)) {
        postSharedInbox[domain] = 0
      }
      postSharedInbox[domain] += 1
      return [202, 'accepted', rateLimitHeaders()]
    })
    .get(/^\/user\/(\w+)$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const username = uri.match(/^\/user\/(\w+)$/)[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const keyId = getKeyId(request)
      const selector = { username, domain }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const overrides = getOverrides(selector)
      const opts = {extra: overrides, ...options}
      const actor = await makeActor(username, domain, opts)
      const actorText = await actor.write({
        additional_context: 'https://w3id.org/security/v1',
        useOriginalContext: true
      })
      return [
        200,
        actorText,
        { 'Content-Type': 'application/activity+json',
          ...rateLimitHeaders() }]
    })
    .post(/^\/user\/(\w+)\/inbox$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      captureBody(domain, uri, await request.text())
      const username = uri.match(/^\/user\/(\w+)\/inbox$/)[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      let results
      if (username in postInbox) {
        postInbox[username] += 1
        results = [202, 'accepted', rateLimitHeaders() ]
      } else {
        postInbox[username] = (options.flaky)
          ? 0
          : 1
        results = (options.flaky)
          ? [503, 'service unavailable', rateLimitHeaders() ]
          : [202, 'accepted', rateLimitHeaders() ]
      }
      return results
    })
    .get(/^\/user\/(\w+)\/inbox$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      const username = uri.match(/^\/user\/(\w+)\/inbox$/)[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      return [403, 'forbidden', rateLimitHeaders() ]
    })
    .get(/^\/user\/(\w+)\/publickey$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const username = uri.match(/^\/user\/(\w+)\/publickey$/)[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const keyId = getKeyId(request)
      const selector = { username, domain, key: true }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const overrides = getOverrides(selector)
      const publicKey = await as2Import({
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://w3id.org/security/v1'
        ],
        id: `https://${domain}/user/${username}/publickey`,
        owner: `https://${domain}/user/${username}`,
        type: 'CryptographicKey',
        publicKeyPem: await getPublicKey(username, domain),
        ...overrides
      })
      const publicKeyText = await publicKey.write({
        additional_context: 'https://w3id.org/security/v1',
        useOriginalContext: true
      })
      return [
        200,
        publicKeyText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/followers$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const username = uri.match(/^\/user\/(\w+)\/followers$/)[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const items = ensureGraph(domain, username).get('followers')
      const keyId = getKeyId(request)
      const selector = { username, domain, collection: 'followers' }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const overrides = getOverrides(selector)
      const followers = await as2Import({
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://w3id.org/fep/5711'
        ],
        id: `https://${domain}/user/${username}/followers`,
        attributedTo: `https://${domain}/user/${username}`,
        to: 'as:Public',
        followersOf: `https://${domain}/user/${username}`,
        type: 'OrderedCollection',
        totalItems: items.length,
        items,
        ...overrides
      })
      const followersText = await followers.write({
        additional_context: 'https://w3id.org/fep/5711',
        useOriginalContext: true
      })
      return [
        200,
        followersText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/following$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const username = uri.match(/^\/user\/(\w+)\/following$/)[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const items = ensureGraph(domain, username).get('following')
      const keyId = getKeyId(request)
      const selector = { username, domain, collection: 'following' }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const overrides = getOverrides(selector)
      const following = await as2Import({
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://w3id.org/fep/5711'
        ],
        id: `https://${domain}/user/${username}/following`,
        attributedTo: `https://${domain}/user/${username}`,
        to: 'as:Public',
        followersOf: `https://${domain}/user/${username}`,
        type: 'OrderedCollection',
        totalItems: items.length,
        items,
        ...overrides
      })
      const followingText = await following.write({
        additional_context: 'https://w3id.org/fep/5711',
        useOriginalContext: true
      })
      return [
        200,
        followingText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/collection\/(\d+)$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      options?.logger?.debug('Capturing request headers')
      captureRequestHeaders(domain, uri, request)
      options?.logger?.debug('Matching parameters')
      const match = uri.match(/^\/user\/(\w+)\/collection\/(\d+)$/)
      const username = match[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const type = 'Collection'
      const num = parseInt(match[2])
      options?.logger?.debug('Ensuring collection')
      const items = ensureCollection(domain, username, num)
      options?.logger?.debug('Making collection object')
      const summary = `${num} collection by ${username}`
      const keyId = getKeyId(request)
      const selector = { username, domain, type, num }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const overrides = getOverrides(selector)
      const obj = await makeObject(username, type, num, domain, { items, summary, ...overrides })
      options?.logger?.debug('Writing collection object to text')
      const objText = await obj.write({ useOriginalContext: true })
      options?.logger?.debug('Sending output')
      return [
        200,
        objText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/orderedcollection\/(\d+)$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const match = uri.match(/^\/user\/(\w+)\/orderedcollection\/(\d+)$/)
      const username = match[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const type = 'OrderedCollection'
      const num = parseInt(match[2])
      const orderedItems = ensureCollection(domain, username, num)
      const summary = `${num} ordered collection by ${username}`
      const keyId = getKeyId(request)
      const selector = { username, domain, type, num }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const overrides = getOverrides(selector)
      const obj = await makeObject(username, type, num, domain, { orderedItems, summary, ...overrides })
      const objText = await obj.write({ useOriginalContext: true })
      return [
        200,
        objText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/pagedcollection\/(\d+)$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const match = uri.match(/^\/user\/(\w+)\/pagedcollection\/(\d+)$/)
      const username = match[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const type = 'Collection'
      const num = parseInt(match[2])
      const keyId = getKeyId(request)
      const selector = { username, domain, type: 'PagedCollection', num }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const items = ensureCollection(domain, username, num)
      const totalItems = items.length
      const first = (totalItems > 0)
        ? nockFormat({ username, domain, type: 'PagedCollection', num, page: 0 })
        : undefined
      const id = nockFormat({ username, domain, type: 'PagedCollection', num })
      const overrides = getOverrides(selector)
      const obj = await makeObject(username, type, num, domain, { id, totalItems, first, ...overrides })
      const objText = await obj.write({ useOriginalContext: true })
      return [
        200,
        objText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/pagedcollection\/(\d+)\/page\/(\d+)$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const match = uri.match(/^\/user\/(\w+)\/pagedcollection\/(\d+)\/page\/(\d+)$/)
      const username = match[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const type = 'CollectionPage'
      const num = parseInt(match[2])
      const page = parseInt(match[3])
      const keyId = getKeyId(request)
      const selector = { username, domain, type: 'PagedCollection', num, page }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const allItems = ensureCollection(domain, username, num)
      const items = allItems.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
      const next = (allItems.length > (page + 1) * PAGE_SIZE)
        ? nockFormat({ username, domain, type: 'PagedCollection', num, page: page + 1 })
        : undefined
      const id = nockFormat({ username, domain, type: 'PagedCollection', num, page })
      const overrides = getOverrides(selector)
      const obj = await makeObject(username, type, num, domain, { id, items, next, ...overrides })
      const objText = await obj.write({ useOriginalContext: true })
      return [
        200,
        objText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/pagedorderedcollection\/(\d+)$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const match = uri.match(/^\/user\/(\w+)\/pagedorderedcollection\/(\d+)$/)
      const username = match[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const type = 'OrderedCollection'
      const num = parseInt(match[2])
      const keyId = getKeyId(request)
      const selector = { username, domain, type: 'PagedOrderedCollection', num }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const items = ensureCollection(domain, username, num)
      const totalItems = items.length
      const first = (totalItems > 0)
        ? nockFormat({ username, domain, type: 'PagedOrderedCollection', num, page: 0 })
        : undefined
      const id = nockFormat({ username, domain, type: 'PagedOrderedCollection', num })
      const overrides = getOverrides(selector)
      const obj = await makeObject(username, type, num, domain, { id, totalItems, first, ...overrides })
      const objText = await obj.write({ useOriginalContext: true })
      return [
        200,
        objText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/pagedorderedcollection\/(\d+)\/page\/(\d+)$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const match = uri.match(/^\/user\/(\w+)\/pagedorderedcollection\/(\d+)\/page\/(\d+)$/)
      const username = match[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const type = 'OrderedCollectionPage'
      const num = parseInt(match[2])
      const page = parseInt(match[3])
      const keyId = getKeyId(request)
      const selector = { username, domain, type: 'PagedOrderedCollection', num, page }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const allItems = ensureCollection(domain, username, num)
      const orderedItems = allItems.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
      const next = (allItems.length > (page + 1) * PAGE_SIZE)
        ? nockFormat({ username, domain, type: 'PagedOrderedCollection', num, page: page + 1 })
        : undefined
      const id = nockFormat({ username, domain, type: 'PagedOrderedCollection', num, page })
      const overrides = getOverrides(selector)
      const obj = await makeObject(username, type, num, domain, { id, orderedItems, next, ...overrides })
      const objText = await obj.write({ useOriginalContext: true })
      return [
        200,
        objText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/(\w+)\/(\d+)$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const match = uri.match(/^\/user\/(\w+)\/(\w+)\/(\d+)$/)
      const username = match[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const type = uppercase(match[2])
      const num = match[3]
      const keyId = getKeyId(request)
      const selector = { username, domain, type, num }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const overrides = getOverrides(selector)
      const obj = await makeObject(username, type, num, domain, { ...overrides })
      const objText = await obj.write({ useOriginalContext: true })
      return [
        200,
        objText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
    .get(/^\/user\/(\w+)\/(\w+)\/(\d+)\/(.*)$/)
    .reply(async function (request) {
      const url = new URL(request.url)
      const uri = url.pathname + url.search
      captureRequestHeaders(domain, uri, request)
      const match = uri.match(/^\/user\/(\w+)\/(\w+)\/(\d+)\/(.*)$/)
      const username = match[1]
      const overrideStatus = getActorStatus(username, domain)
      if (overrideStatus) {
        return [overrideStatus, '', rateLimitHeaders()]
      }
      const type = match[2]
      const num = match[3]
      const obj = match[4]

      const keyId = getKeyId(request)
      const selector = { username, domain, type, num, obj }
      if (!isAllowed(selector, keyId)) {
        return [403, 'Forbidden', rateLimitHeaders()]
      }
      const overrides = getOverrides(selector)
      const act = await makeTransitive(username, type, num, obj, domain, overrides)
      const actText = await act.write({ useOriginalContext: true })
      return [
        200,
        actText,
        {
          'Content-Type': 'application/activity+json',
          ...rateLimitHeaders()
        }
      ]
    })
}

export function nockFormat ({ username, type, num, obj, key, collection, page, domain = defaultDomain }) {
  let url = `https://${domain}/user/${username}`
  if (key) {
    url = `${url}/publickey`
  } else if (collection) {
    url = `${url}/${collection}`
  } else {
    if (type && num) {
      url = `${url}/${lowercase(type)}/${num}`
      if (obj) {
        if (obj.startsWith('https://')) {
          url = `${url}/${obj.slice(8)}`
        } else {
          url = `${url}/${obj}`
        }
      } else if (typeof page === 'number') {
        url = `${url}/page/${page}`
      }
    }
  }
  return url
}
