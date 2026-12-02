import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fetch from 'node-fetch'
import * as mock from '../index.js'

describe('resource access policies', () => {
  const domain = 'access.example'
  const otherDomain = 'other-access.example'
  const keyDomain = 'keys.example'
  const actorOne = 'https://actors.example/user/firstreader'
  const actorTwo = 'https://actors.example/user/secondreader'
  const firstKey = { username: 'firstkey' }
  const secondKey = { username: 'secondkey' }
  const unknownKey = { username: 'unmappedkey' }
  const routes = [
    { name: 'actor', selector: {} },
    { name: 'public key', selector: { key: true } },
    { name: 'followers', selector: { collection: 'followers' } },
    { name: 'following', selector: { collection: 'following' } },
    { name: 'collection', selector: { type: 'Collection', num: 1 } },
    { name: 'ordered collection', selector: { type: 'OrderedCollection', num: 1 } },
    { name: 'paged collection', selector: { type: 'PagedCollection', num: 1 } },
    { name: 'collection page', selector: { type: 'PagedCollection', num: 1, page: 0 } },
    { name: 'paged ordered collection', selector: { type: 'PagedOrderedCollection', num: 1 } },
    { name: 'ordered collection page', selector: { type: 'PagedOrderedCollection', num: 1, page: 0 } },
    { name: 'object', selector: { type: 'Note', num: 1 } },
    { name: 'activity', selector: { type: 'Create', num: 1 } },
    { name: 'transitive activity', selector: { type: 'Like', num: 1, obj: 'https://objects.example/note/1' } }
  ]

  before(() => {
    mock.nockSetup(domain)
    mock.nockSetup(otherDomain)
    mock.nockSetup('social.example')
  })

  const keyIdOf = reader => reader.fragment
    ? `${mock.nockFormat({ username: reader.username, domain: keyDomain })}#main-key`
    : mock.nockFormat({ username: reader.username, domain: keyDomain, key: true })

  const mapReaders = () => {
    mock.mapActor(keyIdOf(firstKey), actorOne)
    mock.mapActor(keyIdOf(secondKey), actorTwo)
  }

  const signatureHeaders = async (selector, reader) => {
    const uri = mock.nockFormat(selector)
    if (reader.format === 'rfc9421') {
      return mock.nockMessageSignature({
        method: 'GET', url: uri, username: reader.username, domain: keyDomain, keyId: keyIdOf(reader)
      })
    }
    const date = new Date().toUTCString()
    const sign = reader.fragment ? mock.nockSignatureFragment : mock.nockSignature
    return {
      Date: date,
      Signature: await sign({ method: 'GET', url: uri, date, username: reader.username, domain: keyDomain })
    }
  }

  const readWithHeaders = async (selector, status, headers) => {
    const uri = mock.nockFormat(selector)
    const response = await fetch(uri, { headers: { Accept: 'application/activity+json', ...headers } })
    const body = await response.text()
    assert.equal(response.status, status, `${uri}: ${body}`)
    return status === 200 ? JSON.parse(body) : undefined
  }

  const read = async (selector, status, reader) =>
    readWithHeaders(selector, status, reader ? await signatureHeaders(selector, reader) : {})

  const note = (username, extra = {}) => ({ username, type: 'Note', num: 1, domain, ...extra })

  for (const route of routes) {
    const selectorFor = prefix => ({
      username: `${prefix}${route.name.replaceAll(' ', '')}`,
      domain,
      ...route.selector
    })

    describe(route.name, () => {
      it('allows unsigned and unmapped readers by default', async () => {
        const selector = selectorFor('public')
        await read(selector, 200)
        await read(selector, 200, unknownKey)
      })

      it('denies all readers when denyAll is set', async () => {
        const selector = selectorFor('denied')
        await read(selector, 200)
        mock.denyAll(selector)
        mapReaders()
        await read(selector, 403)
        await read(selector, 403, firstKey)
        await read(selector, 403, unknownKey)
      })

      it('restricts access to allowed actors and accumulates later allowances', async () => {
        const selector = selectorFor('restricted')
        await read(selector, 200)
        mapReaders()
        mock.allow(selector, actorOne)
        await read(selector, 200, firstKey)
        await read(selector, 403, secondKey)
        await read(selector, 403, unknownKey)
        await read(selector, 403)

        mock.allow(selector, actorTwo)
        await read(selector, 200, firstKey)
        await read(selector, 200, secondKey)
        await read(selector, 403)
        await read(selector, 403, unknownKey)
      })

      it('uses RFC 9421 key IDs to allow mapped actors and deny other readers', async () => {
        const selector = selectorFor('modern')
        mapReaders()
        mock.allow(selector, actorOne)
        await read(selector, 200, { ...firstKey, format: 'rfc9421' })
        await read(selector, 403, { ...secondKey, format: 'rfc9421' })
        await read(selector, 403, { ...unknownKey, format: 'rfc9421' })
        await read(selector, 403)
      })
    })
  }

  it('allows an actor after denyAll and discards previous allowances', async () => {
    const selector = note('denytransition')
    mapReaders()
    mock.allow(selector, actorOne)
    mock.allow(selector, actorTwo)
    await read(selector, 200, firstKey)
    await read(selector, 200, secondKey)
    mock.denyAll(selector)
    await read(selector, 403, firstKey)
    await read(selector, 403, secondKey)
    mock.allow(selector, actorOne)
    await read(selector, 200, firstKey)
    await read(selector, 403, secondKey)
    await read(selector, 403)
  })

  it('allowAll replaces an allowlist with public access', async () => {
    const selector = note('publictransition')
    mapReaders()
    mock.allow(selector, actorOne)
    await read(selector, 403)
    await read(selector, 403, secondKey)
    mock.allowAll(selector)
    await read(selector, 200)
    await read(selector, 200, firstKey)
    await read(selector, 200, secondKey)
    await read(selector, 200, unknownKey)
  })

  it('allowAll replaces denyAll with public access', async () => {
    const selector = note('reopened')
    mock.denyAll(selector)
    await read(selector, 403)
    mock.allowAll(selector)
    await read(selector, 200)
    await read(selector, 200, unknownKey)
  })

  it('allow starts a fresh allowlist after allowAll', async () => {
    const selector = note('freshallowlist')
    mapReaders()
    mock.allow(selector, actorOne)
    mock.allow(selector, actorTwo)
    mock.allowAll(selector)
    await read(selector, 200)
    mock.allow(selector, actorOne)
    await read(selector, 200, firstKey)
    await read(selector, 403, secondKey)
    await read(selector, 403)
  })

  it('allows multiple keys for the same actor without revoking earlier keys', async () => {
    const selector = note('multiplekeys')
    const rotatedKey = { username: 'rotatedkey' }
    mapReaders()
    mock.allow(selector, actorOne)
    await read(selector, 200, firstKey)
    await read(selector, 403, rotatedKey)
    mock.mapActor(keyIdOf(rotatedKey), actorOne)
    await read(selector, 200, firstKey)
    await read(selector, 200, rotatedKey)
    await read(selector, 403, secondKey)
  })

  it('preserves fragments when identifying mapped keys', async () => {
    const selector = note('fragmentkey')
    const fragmentKey = { username: 'fragmentreader', fragment: true }
    mock.allow(selector, actorOne)
    mock.mapActor(keyIdOf(fragmentKey), actorOne)
    await read(selector, 200, fragmentKey)
    await read(selector, 403, { username: fragmentKey.username })
  })

  it('preserves fragment key IDs in RFC 9421 requests', async () => {
    const selector = note('modernfragmentkey')
    const reader = { username: 'modernfragmentreader', fragment: true, format: 'rfc9421' }
    mock.allow(selector, actorOne)
    mock.mapActor(keyIdOf(reader), actorOne)
    await read(selector, 200, reader)
    await read(selector, 403, { ...reader, fragment: false })
  })

  it('accepts signature header names with different casing in both formats', async () => {
    const selector = note('headercasing')
    mapReaders()
    mock.allow(selector, actorOne)
    for (const reader of [firstKey, { ...firstKey, format: 'rfc9421' }]) {
      const headers = await signatureHeaders(selector, reader)
      const uppercase = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toUpperCase(), value]))
      await readWithHeaders(selector, 200, uppercase)
    }
  })

  for (const { name, value } of [
    { name: 'malformed', value: 'not-a-signature' },
    { name: 'empty', value: '' }
  ]) {
    it(`denies restricted reads with ${name} legacy Signature headers`, async () => {
      const selector = note(`${name}legacy`)
      mapReaders()
      mock.allow(selector, actorOne)
      await read(selector, 200, firstKey)
      await readWithHeaders(selector, 403, { Signature: value })
    })
  }

  for (const { name, value } of [
    { name: 'malformed', value: 'not-a-signature-input' },
    { name: 'empty', value: '' },
    { name: 'missing a key ID', value: 'sig1=("@method");created=1760000000' }
  ]) {
    it(`does not fall back to legacy parsing when Signature-Input is ${name}`, async () => {
      const selector = note(`${name.replaceAll(' ', '')}modern`)
      mapReaders()
      mock.allow(selector, actorOne)
      await read(selector, 200, firstKey)
      const legacy = await signatureHeaders(selector, firstKey)
      await readWithHeaders(selector, 403, { ...legacy, 'Signature-Input': value })
    })
  }

  it('uses the Signature-Input key ID ahead of a conflicting legacy Signature key ID', async () => {
    const selector = note('formatprecedence')
    mapReaders()
    mock.allow(selector, actorOne)
    await read(selector, 200, firstKey)
    await read(selector, 403, secondKey)
    for (const { modernReader, legacyReader, status } of [
      { modernReader: secondKey, legacyReader: firstKey, status: 403 },
      { modernReader: firstKey, legacyReader: secondKey, status: 200 }
    ]) {
      const modern = await signatureHeaders(selector, { ...modernReader, format: 'rfc9421' })
      const legacy = await signatureHeaders(selector, legacyReader)
      await readWithHeaders(selector, status, {
        ...modern,
        signature: legacy.Signature
      })
    }
  })

  it('keeps public resources readable with empty or malformed signature headers', async () => {
    const selector = note('publicmalformed')
    for (const headers of [
      { Signature: '' },
      { Signature: 'not-a-signature' },
      { 'Signature-Input': '', Signature: '' },
      { 'Signature-Input': 'not-a-signature-input', Signature: 'not-a-signature' }
    ]) {
      await readWithHeaders(selector, 200, headers)
    }
  })

  const isolationCases = [
    {
      name: 'domain',
      selector: note('domainowner'),
      neighbor: note('domainowner', { domain: otherDomain })
    },
    {
      name: 'username',
      selector: note('firstowner'),
      neighbor: note('secondowner')
    },
    {
      name: 'endpoint type',
      selector: note('typeowner', { type: 'Collection' }),
      neighbor: note('typeowner', { type: 'OrderedCollection' })
    },
    {
      name: 'object number',
      selector: note('numberowner'),
      neighbor: note('numberowner', { num: 2 })
    },
    {
      name: 'actor and public key endpoints',
      selector: { username: 'endpointowner', domain },
      neighbor: { username: 'endpointowner', key: true, domain }
    },
    {
      name: 'named collection',
      selector: { username: 'graphowner', collection: 'followers', domain },
      neighbor: { username: 'graphowner', collection: 'following', domain }
    },
    {
      name: 'page number',
      selector: note('pageowner', { type: 'PagedCollection', page: 0 }),
      neighbor: note('pageowner', { type: 'PagedCollection', page: 1 })
    },
    {
      name: 'transitive object',
      selector: note('transitiveowner', { type: 'Like', obj: 'https://objects.example/note/1' }),
      neighbor: note('transitiveowner', { type: 'Like', obj: 'https://objects.example/note/2' })
    }
  ]

  for (const { name, selector, neighbor } of isolationCases) {
    it(`isolates policies by ${name}`, async () => {
      mock.denyAll(selector)
      await read(selector, 403)
      await read(neighbor, 200)
      mock.denyAll(neighbor)
      mock.allowAll(selector)
      await read(selector, 200)
      await read(neighbor, 403)
    })
  }

  it('keeps collection root and page zero policies independent', async () => {
    const root = note('rootowner', { type: 'PagedCollection' })
    const page = { ...root, page: 0 }
    mock.denyAll(root)
    await read(root, 403)
    await read(page, 200)
    mock.allowAll(root)
    mock.denyAll(page)
    await read(root, 200)
    await read(page, 403)
  })

  it('matches equivalent selectors despite order, type case, and number representation', async () => {
    const selector = note('equivalent')
    mock.denyAll(selector)
    await read(selector, 403)
    mock.allowAll({ domain, num: '1', type: 'note', username: selector.username })
    await read(selector, 200)
  })

  it('matches omitted and explicit default domains without mutating selectors', async () => {
    const selector = Object.freeze({ username: 'defaultaccess', type: 'Note', num: 1 })
    mock.denyAll(selector)
    await read(selector, 403)
    mock.allowAll({ ...selector, domain: 'social.example' })
    await read(selector, 200)
    assert.equal(Object.hasOwn(selector, 'domain'), false)
  })

  it('matches full and scheme-less transitive object selectors', async () => {
    const selector = note('equivalentobject', { type: 'Like', obj: 'https://objects.example/note/1' })
    mock.denyAll(selector)
    await read(selector, 403)
    mock.allowAll({ ...selector, obj: 'objects.example/note/1' })
    await read(selector, 200)
  })

  it('addresses policies by the requested endpoint when response id and type change', async () => {
    const selector = note('changedidentity')
    const replacement = { id: 'https://objects.example/tombstone/1', type: 'Tombstone' }
    mock.override(selector, replacement)
    mock.denyAll(selector)
    await read(selector, 403)
    mock.allowAll(selector)
    const body = await read(selector, 200)
    assert.equal(body.id, replacement.id)
    assert.equal(body.type, replacement.type)
  })

  it('resetAccess restores public access for all resource policies', async () => {
    const selectors = [note('resetnote'), note('resetother', { domain: otherDomain }),
      { username: 'resetactor', domain }]
    mapReaders()
    mock.denyAll(selectors[0])
    mock.allow(selectors[1], actorOne)
    mock.denyAll(selectors[2])
    for (const selector of selectors) {
      await read(selector, 403)
    }
    mock.resetAccess()
    for (const selector of selectors) {
      await read(selector, 200)
      await read(selector, 200, unknownKey)
    }
  })

  it('resetAccess clears key mappings as well as policies', async () => {
    const selector = note('resetkeys')
    mapReaders()
    mock.allow(selector, actorOne)
    await read(selector, 200, firstKey)
    mock.resetAccess()
    await read(selector, 200)
    mock.allow(selector, actorOne)
    await read(selector, 403, firstKey)
    mock.mapActor(keyIdOf(firstKey), actorOne)
    await read(selector, 200, firstKey)
  })

  it('resetAccess preserves overrides, body history, counters, and captured headers', async () => {
    const selector = note('preservedstate')
    const inbox = mock.nockFormat({ username: selector.username, collection: 'inbox', domain })
    mock.override(selector, { name: 'Preserved name' })
    const response = await fetch(inbox, { method: 'POST', body: 'Preserved body' })
    assert.equal(response.status, 202)
    await response.text()
    const count = mock.postInbox[selector.username]
    const headers = { ...mock.getRequestHeaders(inbox) }
    mock.denyAll(selector)
    mock.resetAccess()
    assert.equal((await read(selector, 200)).name, 'Preserved name')
    assert.deepEqual(mock.getBodies(inbox), ['Preserved body'])
    assert.equal(mock.getBody(inbox), 'Preserved body')
    assert.equal(mock.postInbox[selector.username], count)
    assert.deepEqual(mock.getRequestHeaders(inbox), headers)
  })

  it('resetAccess is harmless before configuration and on repeated calls', async () => {
    mock.resetAccess()
    mock.resetAccess()
    await read(note('repeatedreset'), 200)
  })
})
