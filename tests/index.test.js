import { describe, it, before } from 'node:test'
import assert from 'node:assert'
import crypto from 'node:crypto'
import as2 from 'activitystrea.ms'
import fetch from 'node-fetch'
import { nockFormat } from '../index.js'

describe('activitypub-mock', async () => {
  const domain = 'activitypub.example'
  const remote = 'remote.example'
  const shared = 'shared.example'
  const limited = 'limited.example'

  let module
  let nockSetup
  let nockSignature
  let setBio

  it('can import the module', async () => {
    module = await import('../index.js')
    assert.ok(module)
    assert.strictEqual(typeof module, 'object')
  })

  it('has a nockSetup function', async () => {
    nockSetup = module.nockSetup
    assert.ok(nockSetup)
    assert.strictEqual(typeof nockSetup, 'function')
  })

  it('can run nockSetup', async () => {
    await nockSetup(domain)
    assert.ok(true)
  })

  it('can get a mock user', async () => {
    const username = 'test1'
    const id = `https://${domain}/user/${username}`
    const result = await fetch(id)
    assert.strictEqual(result.status, 200)
    const json = await result.json()
    assert.strictEqual(json.id, id)
    assert.strictEqual(json.type, 'Person')
  })

  it('captures request headers as a plain object', async () => {
    const { getRequestHeaders, resetRequestHeaders } = module
    const id = `https://${domain}/user/header1`
    try {
      const result = await fetch(id, {
        headers: { 'X-Test-Header': 'header-value' }
      })
      assert.strictEqual(result.status, 200)
      const headers = getRequestHeaders(id)
      assert.strictEqual(Object.getPrototypeOf(headers), Object.prototype)
      assert.strictEqual(headers['x-test-header'], 'header-value')
    } finally {
      resetRequestHeaders()
    }
    assert.strictEqual(getRequestHeaders(id), undefined)
  })

  it('preserves the query string for WebFinger requests', async () => {
    const { getRequestHeaders, resetRequestHeaders } = module
    const resource = `acct:webfinger1@${domain}`
    const id = `https://${domain}/.well-known/webfinger?resource=${encodeURIComponent(resource)}`
    try {
      const result = await fetch(id, {
        headers: { Accept: 'application/jrd+json' }
      })
      assert.strictEqual(result.status, 200)
      const json = await result.json()
      assert.strictEqual(json.subject, resource)
      assert.strictEqual(json.links[0].href, `https://${domain}/user/webfinger1`)
      assert.strictEqual(getRequestHeaders(id).accept, 'application/jrd+json')
    } finally {
      resetRequestHeaders()
    }
  })

  it('can get a mock object', async () => {
    const username = 'test1'
    const id = `https://${domain}/user/${username}/note/1`
    const result = await fetch(id)
    assert.strictEqual(result.status, 200)
    const json = await result.json()
    assert.strictEqual(json.id, id)
    assert.strictEqual(json.type, 'Note')
  })

  it('can get a request body', async () => {
    const { getBody, resetBodies, getRequestHeaders, resetRequestHeaders } = module
    const username = 'test1'
    const remotename = 'remote1'
    const id = `https://${domain}/user/${username}/inbox`
    const activity = await as2.import({
      'id': `https://${remote}/user/${remotename}/activity/1`,
      type: 'Activity',
      'actor': `https://${remote}/user/${remotename}`
    })
    const requestBody = await activity.write()
    const result = await fetch(id, {
      method: 'POST',
      body: requestBody,
      headers: {
        'Content-Type': 'application/activity+json'
      }
    })
    assert.strictEqual(result.status, 202)
    const body = getBody(id)
    assert.strictEqual(body, requestBody)
    assert.strictEqual(getRequestHeaders(id)['content-type'], 'application/activity+json')
    resetBodies()
    resetRequestHeaders()
  })

  it('can setup a domain with a shared inbox', async () => {
    nockSetup(shared, { sharedInbox: true })
    assert.ok(true)
  })

  it('can get a mock user with a shared inbox', async () => {
    const username = 'test1'
    const id = `https://${shared}/user/${username}`
    const result = await fetch(id)
    assert.strictEqual(result.status, 200)
    const json = await result.json()
    assert.strictEqual(
      json.endpoints.sharedInbox,
      `https://${shared}/shared/inbox`
    )
  })

  it('can post to a shared inbox', async () => {
    const { getBody, resetBodies, postSharedInbox, resetSharedInbox } = module
    const username = 'test1'
    const remotename = 'remote1'
    const id = `https://${shared}/shared/inbox`
    const activity = await as2.import({
      'id': `https://${remote}/user/${remotename}/activity/2`,
      type: 'Activity',
      'actor': `https://${remote}/user/${remotename}`
    })
    const requestBody = await activity.write()
    const result = await fetch(id, {
      method: 'POST',
      body: requestBody,
      headers: {
        'Content-Type': 'application/activity+json'
      }
    })
    assert.strictEqual(result.status, 202)
    const body = getBody(id)
    assert.strictEqual(body, requestBody)
    assert.strictEqual(postSharedInbox[shared], 1)
    resetBodies()
    resetSharedInbox()
    assert.strictEqual(postSharedInbox[shared], 0)
    assert.ok(true)
  })

  it('can fail on a flaky inbox', async () => {
    const { postInbox, nockSetup } = module
    const username = 'flaky1'
    const remotename = 'remote1'
    const flaky = 'flaky.example'
    nockSetup(flaky, { flaky: true })
    const id = `https://${flaky}/user/${username}/inbox`
    const activity = await as2.import({
      'id': `https://${remote}/user/${remotename}/activity/2`,
      type: 'Activity',
      'actor': `https://${remote}/user/${remotename}`
    })
    const result = await fetch(id, {
      method: 'POST',
      body: await activity.write(),
      headers: {
        'Content-Type': 'application/activity+json'
      }
    })
    assert.strictEqual(result.status, 503)
    assert.strictEqual(postInbox[username], 0)
    const result2 = await fetch(id, {
      method: 'POST',
      body: await activity.write(),
      headers: {
        'Content-Type': 'application/activity+json'
      }
    })
    assert.strictEqual(result2.status, 202)
    assert.strictEqual(postInbox[username], 1)
  })

  it('can get a mock collection', async () => {
    const username = 'test1'
    const id = `https://${domain}/user/${username}/collection/1`
    const result = await fetch(id)
    assert.strictEqual(result.status, 200)
    const json = await result.json()
    assert.strictEqual(json.id, id)
    assert.strictEqual(json.type, 'Collection')
  })

  it('can remove collection items by ID across collection views', async () => {
    const { nockSetup, nockFormat, addToCollection, removeFromCollection } = await import('../index.js')
    assert.strictEqual(typeof removeFromCollection, 'function')
    const domain = 'collection-removal.example'
    const username = 'collectionowner'
    const collection = 1
    const removed = nockFormat({ username, type: 'Note', num: 1, domain })
    const survivor = nockFormat({ username, type: 'Note', num: 2, domain })
    const missing = nockFormat({ username, type: 'Note', num: 3, domain })
    nockSetup(domain)
    addToCollection(username, collection, survivor, domain)
    addToCollection(username, collection, removed, domain)
    addToCollection(username, collection, { id: removed, type: 'Note' }, domain)

    const assertMembers = async (expected) => {
      for (const type of ['Collection', 'OrderedCollection', 'PagedCollection', 'PagedOrderedCollection']) {
        const id = nockFormat({ username, type, num: collection, domain })
        const result = await fetch(id)
        assert.strictEqual(result.status, 200)
        let body = await result.json()
        if (type.startsWith('Paged')) {
          assert.strictEqual(body.totalItems, expected.length)
          const page = await fetch(nockFormat({ username, type, num: collection, domain, page: 0 }))
          assert.strictEqual(page.status, 200)
          body = await page.json()
        }
        const items = [].concat(body.orderedItems ?? body.items ?? [])
        assert.deepStrictEqual(items.map(item => typeof item === 'string' ? item : item.id), expected)
      }
    }

    await assertMembers([removed, removed, survivor])
    removeFromCollection(username, collection, { id: removed, type: 'Note' }, domain)
    await assertMembers([survivor])
    removeFromCollection(username, collection, missing, domain)
    await assertMembers([survivor])
    removeFromCollection(username, collection, survivor, domain)
    await assertMembers([])
  })

  it('has a nockSignature export', async () => {
    nockSignature = module?.nockSignature
    assert.ok(nockSignature)
    assert.strictEqual(typeof nockSignature, 'function')
  })

  it('can make a signature with hs2019 algorithm', async () => {
    const username = 'test'
    const date = new Date().toUTCString()
    const algorithm = 'hs2019'
    const signature = await nockSignature({
      url: `https://${remote}/user/ok/outbox`,
      date,
      username,
      algorithm
    })
    assert.ok(signature)
    assert.ok(signature.match(/hs2019/))
  })

  it('has a setBio export', async () => {
    setBio = module?.setBio
    assert.ok(setBio)
    assert.strictEqual(typeof setBio, 'function')
  })

  it('can set the bio for an actor', async () => {
    const username = 'test2'
    const bio = '<p>test bio</p>'
    setBio(username, bio, domain)
    const id = nockFormat({ username, domain })
    const result = await fetch(id)
    assert.ok(result.ok)
    const json = await result.json()
    assert.strictEqual(json.summary, bio)
  })

  it('can setup a domain with rate-limiting', async () => {
    nockSetup(limited, { rateLimit: true })
    assert.ok(true)
  })

  it('sets the headers for a rate-limit domain', async () => {
    const username = 'test3'
    const id = nockFormat({ username, domain: limited })
    const result = await fetch(id)
    assert.ok(result.ok)
    assert.ok(result.headers.get('x-ratelimit-limit'))
    assert.ok(result.headers.get('x-ratelimit-remaining'))
    assert.ok(result.headers.get('x-ratelimit-reset'))
  })

  describe('nockMessageSignature', async () => {
    let nockMessageSignature

    it('has a nockMessageSignature export', async () => {
      nockMessageSignature = module?.nockMessageSignature
      assert.ok(nockMessageSignature)
      assert.strictEqual(typeof nockMessageSignature, 'function')
    })

    it('can make a message signature with a full key URL', async () => {
      const username = 'test'
      const url = `https://${remote}/user/ok/outbox`
      const keyId = nockFormat({ username, key: true, domain })
      const result = await nockMessageSignature({ url, username, keyId, domain })
      assert.ok(result)
      assert.strictEqual(typeof result, 'object')
      assert.ok(result['signature-input'])
      assert.ok(result['signature-input'].match(/"@method"/))
      assert.ok(result['signature-input'].match(/"@authority"/))
      assert.ok(result['signature-input'].match(/"@path"/))
      assert.ok(result['signature-input'].match(/"@target-uri"/))
      assert.ok(result['signature-input'].match(/"@scheme"/))
      assert.ok(result['signature-input'].match(/"@request-target"/))
      assert.ok(result['signature-input'].includes(keyId))
      assert.ok(result['signature-input'].match(/alg="rsa-v1_5-sha256"/))
      assert.ok(result['signature-input'].match(/created=\d+/))
      assert.ok(result.signature)
      assert.ok(result.signature.match(/^sig1=:.+:$/))
    })

    it('can make a message signature with a full key URL and content-digest', async () => {
      const username = 'test'
      const url = `https://${remote}/user/ok/inbox`
      const keyId = nockFormat({ username, key: true, domain })
      const contentDigest = 'sha-256=:base64encodeddigest:'
      const result = await nockMessageSignature({ method: 'POST', url, contentDigest, username, keyId, domain })
      assert.ok(result)
      assert.ok(result['signature-input'].match(/"content-digest"/))
      assert.ok(result.signature)
      assert.ok(result.signature.match(/^sig1=:.+:$/))
    })

    it('can make a valid message signature without an alg parameter', async () => {
      const username = 'algless'
      const url = `https://${remote}/user/receiver/inbox`
      const keyId = nockFormat({ username, domain }) + '#main-key'
      const body = JSON.stringify({ type: 'Create' })
      const contentDigest = `sha-256=:${crypto.createHash('sha256').update(body).digest('base64')}:`
      const { signature, 'signature-input': signatureInput } = await nockMessageSignature({
        method: 'POST',
        url,
        contentDigest,
        username,
        keyId,
        domain,
        algorithm: null
      })

      assert.match(signatureInput, /^sig1=\(/)
      assert.doesNotMatch(signatureInput, /;alg=/)
      assert.ok(signatureInput.includes(`;keyid="${keyId}"`))
      assert.match(signatureInput, /;created=\d+/)
      assert.match(signatureInput, /"content-digest"/)

      const signatureParams = signatureInput.slice('sig1='.length)
      const signatureBase = [
        '"@method": POST',
        `"@authority": ${remote}`,
        '"@path": /user/receiver/inbox',
        `"@target-uri": ${url}`,
        '"@scheme": https',
        '"@request-target": /user/receiver/inbox',
        `"content-digest": ${contentDigest}`,
        `"@signature-params": ${signatureParams}`
      ].join('\n')
      const signatureMatch = signature.match(/^sig1=:([^:]+):$/)
      assert.ok(signatureMatch)
      const publicKey = await module.getPublicKey(username, domain)
      assert.ok(crypto.verify('sha256', Buffer.from(signatureBase), {
        key: publicKey,
        padding: crypto.constants.RSA_PKCS1_PADDING
      }, Buffer.from(signatureMatch[1], 'base64')))
    })

    it('can make a message signature with a fragment key URL', async () => {
      const username = 'test'
      const url = `https://${remote}/user/ok/outbox`
      const keyId = nockFormat({ username, domain }) + '#main-key'
      const result = await nockMessageSignature({ url, username, keyId, domain })
      assert.ok(result)
      assert.ok(result['signature-input'].includes(keyId))
      assert.ok(result.signature)
      assert.ok(result.signature.match(/^sig1=:.+:$/))
    })

    it('can make a message signature with a fragment key URL and content-digest', async () => {
      const username = 'test'
      const url = `https://${remote}/user/ok/inbox`
      const keyId = nockFormat({ username, domain }) + '#main-key'
      const contentDigest = 'sha-256=:base64encodeddigest:'
      const result = await nockMessageSignature({ method: 'POST', url, contentDigest, username, keyId, domain })
      assert.ok(result)
      assert.ok(result['signature-input'].includes(keyId))
      assert.ok(result['signature-input'].match(/"content-digest"/))
      assert.ok(result.signature)
      assert.ok(result.signature.match(/^sig1=:.+:$/))
    })

    it('can make a message signature for a URL with a query string', async () => {
      const username = 'test'
      const url = `https://${remote}/.well-known/webfinger?resource=acct:test@${remote}`
      const keyId = nockFormat({ username, key: true, domain })
      const result = await nockMessageSignature({ url, username, keyId, domain })
      assert.ok(result)
      assert.ok(result['signature-input'].match(/"@query"/))
      assert.ok(result.signature)
      assert.ok(result.signature.match(/^sig1=:.+:$/))
    })

    it('does not include @query-param for a URL with no query params', async () => {
      const username = 'test'
      const url = `https://${remote}/user/ok/outbox`
      const keyId = nockFormat({ username, key: true, domain })
      const result = await nockMessageSignature({ url, username, keyId, domain })
      assert.ok(result)
      assert.ok(!result['signature-input'].match(/"@query-param"/))
    })

    it('includes @query-param for a URL with one query param', async () => {
      const username = 'test'
      const url = `https://${remote}/.well-known/webfinger?resource=acct:test@${remote}`
      const keyId = nockFormat({ username, key: true, domain })
      const result = await nockMessageSignature({ url, username, keyId, domain })
      assert.ok(result)
      assert.ok(result['signature-input'].match(/"@query-param";name="resource"/))
    })

    it('includes @query-param for each param in a URL with three query params', async () => {
      const username = 'test'
      const url = `https://${remote}/search?q=hello&lang=en&page=1`
      const keyId = nockFormat({ username, key: true, domain })
      const result = await nockMessageSignature({ url, username, keyId, domain })
      assert.ok(result)
      assert.ok(result['signature-input'].match(/"@query-param";name="q"/))
      assert.ok(result['signature-input'].match(/"@query-param";name="lang"/))
      assert.ok(result['signature-input'].match(/"@query-param";name="page"/))
    })
  })

  describe('returned id matches request URL', async () => {
    const routes = [
      { name: 'actor', path: '/user/test1' },
      { name: 'public key', path: '/user/test1/publickey' },
      { name: 'followers collection', path: '/user/test1/followers' },
      { name: 'following collection', path: '/user/test1/following' },
      { name: 'collection', path: '/user/test1/collection/1' },
      { name: 'ordered collection', path: '/user/test1/orderedcollection/2' },
      { name: 'paged collection', path: '/user/test1/pagedcollection/3' },
      { name: 'paged collection page', path: '/user/test1/pagedcollection/3/page/0' },
      { name: 'paged ordered collection', path: '/user/test1/pagedorderedcollection/4' },
      { name: 'paged ordered collection page', path: '/user/test1/pagedorderedcollection/4/page/0' },
      { name: 'object', path: '/user/test1/note/1' }
    ]

    for (const route of routes) {
      it(`returns matching id for ${route.name}`, async () => {
        const id = `https://${domain}${route.path}`
        const result = await fetch(id)
        assert.strictEqual(result.status, 200, `expected 200 for ${id}`)
        const json = await result.json()
        assert.strictEqual(json.id, id)
      })
    }
  })

  describe('setActorStatus overrides all per-user endpoints', async () => {
    const overrideUser = 'overrideuser'
    const overrideStatus = 418
    const routes = [
      { name: 'actor', method: 'GET', path: `/user/${overrideUser}` },
      { name: 'POST inbox', method: 'POST', path: `/user/${overrideUser}/inbox` },
      { name: 'GET inbox', method: 'GET', path: `/user/${overrideUser}/inbox` },
      { name: 'public key', method: 'GET', path: `/user/${overrideUser}/publickey` },
      { name: 'followers collection', method: 'GET', path: `/user/${overrideUser}/followers` },
      { name: 'following collection', method: 'GET', path: `/user/${overrideUser}/following` },
      { name: 'collection', method: 'GET', path: `/user/${overrideUser}/collection/1` },
      { name: 'ordered collection', method: 'GET', path: `/user/${overrideUser}/orderedcollection/2` },
      { name: 'paged collection', method: 'GET', path: `/user/${overrideUser}/pagedcollection/3` },
      { name: 'paged collection page', method: 'GET', path: `/user/${overrideUser}/pagedcollection/3/page/0` },
      { name: 'paged ordered collection', method: 'GET', path: `/user/${overrideUser}/pagedorderedcollection/4` },
      { name: 'paged ordered collection page', method: 'GET', path: `/user/${overrideUser}/pagedorderedcollection/4/page/0` },
      { name: 'object', method: 'GET', path: `/user/${overrideUser}/note/1` },
      { name: 'transitive', method: 'GET', path: `/user/${overrideUser}/like/1/object` },
      { name: 'webfinger', method: 'GET', path: `/.well-known/webfinger?resource=${encodeURIComponent(`acct:${overrideUser}@${domain}`)}` }
    ]

    before(async () => {
      const { setActorStatus } = module
      assert.strictEqual(typeof setActorStatus, 'function')
      setActorStatus(overrideUser, overrideStatus, domain)
    })

    for (const route of routes) {
      it(`returns ${overrideStatus} for ${route.name}`, async () => {
        const url = `https://${domain}${route.path}`
        const result = await fetch(url, { method: route.method })
        assert.strictEqual(result.status, overrideStatus,
          `expected ${overrideStatus} for ${route.method} ${url} (got ${result.status})`)
      })
    }

    it('clearActorStatus restores normal behavior', async () => {
      const { clearActorStatus } = module
      assert.strictEqual(typeof clearActorStatus, 'function')
      clearActorStatus(overrideUser, domain)
      const id = `https://${domain}/user/${overrideUser}`
      const result = await fetch(id)
      assert.strictEqual(result.status, 200)
      const json = await result.json()
      assert.strictEqual(json.id, id)
    })
  })
})
