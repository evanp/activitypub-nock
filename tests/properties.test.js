import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import as2 from 'activitystrea.ms'
import fetch from 'node-fetch'
import * as mock from '../index.js'

describe('override and clearOverrides', () => {
  const domain = 'properties.example'
  const otherDomain = 'other-properties.example'
  const as2Uri = 'https://www.w3.org/ns/activitystreams'
  const replacementActor = 'https://actors.example/user/replacement'
  const replacementPage = 'https://collections.example/page/next'
  const routes = [
    {
      name: 'actor',
      selector: {},
      property: 'preferredUsername',
      value: 'replacement'
    },
    {
      name: 'public key',
      selector: { key: true },
      property: 'owner',
      value: replacementActor
    },
    {
      name: 'followers',
      selector: { collection: 'followers' },
      property: 'totalItems',
      value: 7
    },
    {
      name: 'following',
      selector: { collection: 'following' },
      property: 'totalItems',
      value: 7
    },
    {
      name: 'collection',
      selector: { type: 'Collection', num: 1 },
      property: 'summary',
      value: 'Replacement collection summary'
    },
    {
      name: 'ordered collection',
      selector: { type: 'OrderedCollection', num: 1 },
      property: 'summary',
      value: 'Replacement ordered collection summary'
    },
    {
      name: 'paged collection',
      selector: { type: 'PagedCollection', num: 1 },
      property: 'first',
      value: replacementPage
    },
    {
      name: 'collection page',
      selector: { type: 'PagedCollection', num: 1, page: 0 },
      property: 'next',
      value: replacementPage
    },
    {
      name: 'paged ordered collection',
      selector: { type: 'PagedOrderedCollection', num: 1 },
      property: 'first',
      value: replacementPage
    },
    {
      name: 'ordered collection page',
      selector: { type: 'PagedOrderedCollection', num: 1, page: 0 },
      property: 'next',
      value: replacementPage
    },
    {
      name: 'object',
      selector: { type: 'Note', num: 1 },
      property: 'attributedTo',
      value: replacementActor
    },
    {
      name: 'activity',
      selector: { type: 'Create', num: 1 },
      property: 'actor',
      value: replacementActor
    },
    {
      name: 'transitive activity',
      selector: { type: 'Like', num: 1, obj: 'https://objects.example/note/1' },
      property: 'object',
      value: 'https://objects.example/note/2'
    }
  ]

  before(() => {
    mock.nockSetup(domain, { sharedInbox: true })
    mock.nockSetup(otherDomain)
    mock.nockSetup('social.example')
  })

  const get = async (selector) => {
    const response = await fetch(mock.nockFormat(selector))
    assert.equal(response.status, 200)
    return response.json()
  }

  const selectorFor = (route, prefix) => {
    const selector = {
      username: `${prefix}${route.name.replaceAll(' ', '')}`,
      domain,
      ...route.selector
    }
    if (selector.type?.startsWith('Paged')) {
      for (let i = 0; i < 21; i++) {
        mock.addToCollection(selector.username, selector.num,
          `https://objects.example/note/${i}`, domain)
      }
    }
    return selector
  }

  for (const route of routes) {
    describe(route.name, () => {
      it('adds properties to the response', async () => {
        const selector = selectorFor(route, 'added')
        const original = await get(selector)
        assert.equal(Object.hasOwn(original, 'name'), false)
        mock.override(selector, { name: 'Custom name' })
        const body = await get(selector)
        assert.equal(body.name, 'Custom name')
        assert.equal(body.id, original.id)
        assert.equal(body.type, original.type)
      })

      it('overrides generated properties', async () => {
        const selector = selectorFor(route, 'overridden')
        const original = await get(selector)
        assert.equal(Object.hasOwn(original, route.property), true)
        assert.notDeepEqual(original[route.property], route.value)
        mock.override(selector, { [route.property]: route.value })
        const body = await get(selector)
        assert.deepEqual(body[route.property], route.value)
      })

      it('removes generated properties with null on repeated GETs', async () => {
        const selector = selectorFor(route, 'removed')
        const original = await get(selector)
        assert.equal(Object.hasOwn(original, route.property), true)
        mock.override(selector, { [route.property]: null })
        for (let i = 0; i < 2; i++) {
          const body = await get(selector)
          assert.equal(Object.hasOwn(body, route.property), false)
          assert.equal(body.id, original.id)
        }
      })

      it('clears accumulated overrides and restores generated properties', async () => {
        const selector = selectorFor(route, 'cleared')
        const original = await get(selector)
        mock.override(selector, { name: 'Custom name', [route.property]: route.value })
        assert.deepEqual((await get(selector))[route.property], route.value)
        mock.override(selector, { content: 'Custom content', [route.property]: null })
        const body = await get(selector)
        assert.equal(body.name, 'Custom name')
        assert.equal(body.content, 'Custom content')
        assert.equal(Object.hasOwn(body, route.property), false)

        mock.clearOverrides(selector)
        assert.deepEqual(await get(selector), original)
      })

      for (const contextType of ['registered', 'inline']) {
        it(`preserves the ${contextType} context and custom terms until overrides are cleared`, async () => {
          const selector = selectorFor(route, `${contextType}context`)
          const original = await get(selector)
          const vocabulary = 'https://vocabulary.example/custom#'
          const terms = {
            customLabel: `${vocabulary}label`,
            relatedObject: { '@id': `${vocabulary}relatedObject`, '@type': '@id' }
          }
          let contextEntry = terms
          if (contextType === 'registered') {
            contextEntry = `https://contexts.example/${route.name.replaceAll(' ', '')}`
            mock.registerContext(contextEntry, { '@context': terms })
          }
          const context = [as2Uri, contextEntry]
          const relatedObject = 'https://objects.example/note/1'
          mock.override(selector, {
            '@context': context,
            customLabel: 'Custom label',
            relatedObject
          })

          const assertResponse = async (label) => {
            const body = await get(selector)
            assert.deepEqual(body['@context'], context)
            assert.equal(body.customLabel, label)
            assert.equal(body.relatedObject, relatedObject)
            assert.equal(Object.hasOwn(body, `${vocabulary}label`), false)
            assert.equal(Object.hasOwn(body, `${vocabulary}relatedObject`), false)
            assert.equal(body.id, original.id)
            assert.deepEqual(body.type, original.type)
            const imported = await as2.import(body)
            assert.equal(imported.get(`${vocabulary}label`)?.first, label)
            assert.equal(imported.get(`${vocabulary}relatedObject`)?.first?.id, relatedObject)
          }

          await assertResponse('Custom label')
          mock.override(selector, { customLabel: 'Updated label' })
          await assertResponse('Updated label')
          mock.clearOverrides(selector)
          assert.deepEqual(await get(selector), original)
        })
      }

      for (const property of ['id', 'type']) {
        const otherProperty = property === 'id' ? 'type' : 'id'
        const value = property === 'id' ? 'https://objects.example/replacement/1' : 'Tombstone'

        it(`overrides ${property} and keeps subsequent overrides tied to the requested endpoint`, async () => {
          const selector = selectorFor(route, `overridden${property}`)
          const original = await get(selector)
          assert.equal(Object.hasOwn(original, property), true)
          assert.notEqual(original[property], value)
          mock.override(selector, { [property]: value })
          const body = await get(selector)
          assert.equal(body[property], value)
          assert.deepEqual(body[otherProperty], original[otherProperty])

          mock.override(selector, { name: 'Later override' })
          const updated = await get(selector)
          assert.equal(updated[property], value)
          assert.equal(updated.name, 'Later override')
          mock.clearOverrides(selector)
          assert.deepEqual(await get(selector), original)
        })

        it(`deletes ${property} with null until overrides are cleared`, async () => {
          const selector = selectorFor(route, `deleted${property}`)
          const original = await get(selector)
          assert.equal(Object.hasOwn(original, property), true)
          mock.override(selector, { [property]: null })
          for (let i = 0; i < 2; i++) {
            const body = await get(selector)
            assert.equal(Object.hasOwn(body, property), false)
            assert.deepEqual(body[otherProperty], original[otherProperty])
          }

          mock.override(selector, { name: 'Later override' })
          const updated = await get(selector)
          assert.equal(Object.hasOwn(updated, property), false)
          assert.equal(updated.name, 'Later override')
          mock.clearOverrides(selector)
          assert.deepEqual(await get(selector), original)
        })
      }
    })
  }

  it('keeps bio helpers consistent with summary overrides, deletion, and clearing', async () => {
    const username = 'bioreader'
    const selector = { username, domain }
    assert.equal(mock.getBio(username, domain), undefined)

    mock.setBio(username, 'First bio', domain)
    assert.equal(mock.getBio(username, domain), 'First bio')
    assert.equal(mock.getBio(username, otherDomain), undefined)
    assert.equal(mock.getBio('otherbioreader', domain), undefined)

    mock.override(selector, { summary: 'Overridden bio', name: 'Retained name' })
    assert.equal(mock.getBio(username, domain), 'Overridden bio')
    mock.setBio(username, '', domain)
    assert.equal(mock.getBio(username, domain), '')
    const actor = await mock.makeActor(username, domain)
    assert.equal((await actor.export({ useOriginalContext: true })).summary, '')

    mock.override(selector, { summary: null })
    assert.equal(mock.getBio(username, domain), undefined, 'A deleted summary must return undefined')
    const deleted = await get(selector)
    assert.equal(Object.hasOwn(deleted, 'summary'), false)
    assert.equal(deleted.name, 'Retained name')

    mock.setBio(username, 'Restored bio', domain)
    assert.equal(mock.getBio(username, domain), 'Restored bio')
    const restored = await get(selector)
    assert.equal(restored.summary, 'Restored bio')
    assert.equal(restored.name, 'Retained name')

    mock.clearOverrides(selector)
    assert.equal(mock.getBio(username, domain), undefined)
    const cleared = await get(selector)
    assert.equal(Object.hasOwn(cleared, 'summary'), false)
    assert.equal(Object.hasOwn(cleared, 'name'), false)
  })

  it('accumulates properties, replaces supplied values, and restores deleted fields', async () => {
    const selector = { username: 'cumulative', type: 'Note', num: 1, domain }
    mock.override(selector, {
      name: 'Retained name',
      summary: 'First summary',
      attributedTo: null
    })
    mock.override(selector, { summary: 'Second summary', content: 'New content' })
    const updated = await get(selector)
    assert.equal(updated.name, 'Retained name')
    assert.equal(updated.summary, 'Second summary')
    assert.equal(updated.content, 'New content')
    assert.equal(Object.hasOwn(updated, 'attributedTo'), false)

    mock.override(selector, { content: null, attributedTo: replacementActor })
    const restored = await get(selector)
    assert.equal(restored.name, 'Retained name')
    assert.equal(restored.summary, 'Second summary')
    assert.equal(Object.hasOwn(restored, 'content'), false)
    assert.equal(restored.attributedTo, replacementActor)
  })

  it('replaces nested objects rather than merging their fields', async () => {
    const selector = { username: 'nested', domain }
    const original = await get(selector)
    assert.equal(original.endpoints.sharedInbox, `https://${domain}/shared/inbox`)
    const endpoints = { proxyUrl: 'https://proxy.example/activitypub' }
    mock.override(selector, { endpoints })
    const body = await get(selector)
    assert.deepEqual(body.endpoints, endpoints)
  })

  it('keeps overrides and clearing tied to the requested endpoint when its response id changes', async () => {
    const selector = { username: 'changedid', type: 'Note', num: 1, domain }
    const original = await get(selector)
    const id = 'https://objects.example/renamed/1'
    mock.override(selector, { id })
    assert.equal((await get(selector)).id, id)
    mock.override(selector, { content: 'Updated through the original URL' })
    const body = await get(selector)
    assert.equal(body.id, id)
    assert.equal(body.content, 'Updated through the original URL')
    mock.clearOverrides(selector)
    assert.deepEqual(await get(selector), original)
  })

  it('matches equivalent selectors for overriding and clearing', async () => {
    const selector = { username: 'equivalent', type: 'Note', num: 1, domain }
    const equivalent = { domain, num: '1', type: 'note', username: 'equivalent' }
    const original = await get(selector)
    mock.override(selector, { name: 'Retained name' })
    mock.override(equivalent, {
      content: 'Added through an equivalent selector'
    })
    const body = await get(selector)
    assert.equal(body.name, 'Retained name')
    assert.equal(body.content, 'Added through an equivalent selector')
    mock.clearOverrides(equivalent)
    assert.deepEqual(await get(selector), original)
  })

  it('matches an omitted default domain to the explicit default domain', async () => {
    const selector = { username: 'defaultproperties', type: 'Note', num: 1 }
    const original = await get(selector)
    mock.override(selector, { name: 'Default domain name' })
    mock.override({ ...selector, domain: 'social.example' }, { content: 'Explicit domain content' })
    const body = await get(selector)
    assert.equal(body.name, 'Default domain name')
    assert.equal(body.content, 'Explicit domain content')
    mock.clearOverrides({ ...selector, domain: 'social.example' })
    assert.deepEqual(await get(selector), original)
  })

  it('matches full and scheme-less transitive object selectors', async () => {
    const selector = {
      username: 'equivalentobject',
      type: 'Like',
      num: 1,
      obj: 'https://objects.example/note/1',
      domain
    }
    const original = await get(selector)
    mock.override(selector, { name: 'Retained activity name' })
    mock.override({ ...selector, obj: 'objects.example/note/1' }, { summary: 'Updated activity' })
    const body = await get(selector)
    assert.equal(body.name, 'Retained activity name')
    assert.equal(body.summary, 'Updated activity')
    mock.clearOverrides({ ...selector, obj: 'objects.example/note/1' })
    assert.deepEqual(await get(selector), original)
  })

  it('clears unpatched endpoints harmlessly and allows fresh overrides after clearing', async () => {
    const selector = { username: 'freshstart', type: 'Note', num: 1, domain }
    const original = await get(selector)
    mock.clearOverrides(selector)
    assert.deepEqual(await get(selector), original)

    mock.override(selector, { name: 'Old name', attributedTo: null })
    mock.clearOverrides(selector)
    mock.clearOverrides(selector)
    assert.deepEqual(await get(selector), original)

    mock.override(selector, { content: 'Fresh content' })
    assert.deepEqual(await get(selector), { ...original, content: 'Fresh content' })
  })

  it('preserves zero as a property override', async () => {
    const selector = { username: 'zerocount', collection: 'followers', domain }
    mock.addFollower(selector.username, replacementActor, domain)
    assert.equal((await get(selector)).totalItems, 1)
    mock.override(selector, { totalItems: 0 })
    const body = await get(selector)
    assert.equal(Object.hasOwn(body, 'totalItems'), true)
    assert.equal(body.totalItems, 0)
  })

  const isolationCases = [
    {
      name: 'domain',
      selector: { username: 'domainowner', type: 'Note', num: 1, domain },
      neighbors: [{ username: 'domainowner', type: 'Note', num: 1, domain: otherDomain }]
    },
    {
      name: 'username',
      selector: { username: 'firstowner', type: 'Note', num: 1, domain },
      neighbors: [{ username: 'secondowner', type: 'Note', num: 1, domain }]
    },
    {
      name: 'type',
      selector: { username: 'typeowner', type: 'Collection', num: 1, domain },
      neighbors: [{ username: 'typeowner', type: 'OrderedCollection', num: 1, domain }]
    },
    {
      name: 'object number',
      selector: { username: 'numberowner', type: 'Note', num: 1, domain },
      neighbors: [{ username: 'numberowner', type: 'Note', num: 2, domain }]
    },
    {
      name: 'actor, key, and named collection endpoints',
      selector: { username: 'endpointowner', domain },
      neighbors: [
        { username: 'endpointowner', key: true, domain },
        { username: 'endpointowner', collection: 'followers', domain },
        { username: 'endpointowner', collection: 'following', domain }
      ]
    },
    {
      name: 'collection root, page zero, and other pages',
      selector: { username: 'pageowner', type: 'PagedCollection', num: 1, page: 0, domain },
      neighbors: [
        { username: 'pageowner', type: 'PagedCollection', num: 1, domain },
        { username: 'pageowner', type: 'PagedCollection', num: 1, page: 1, domain },
        { username: 'pageowner', type: 'PagedOrderedCollection', num: 1, page: 0, domain }
      ]
    },
    {
      name: 'transitive object',
      selector: {
        username: 'transitiveowner', type: 'Like', num: 1, obj: 'https://objects.example/note/1', domain
      },
      neighbors: [
        { username: 'transitiveowner', type: 'Like', num: 1, obj: 'https://objects.example/note/2', domain },
        { username: 'transitiveowner', type: 'Like', num: 1, domain }
      ]
    }
  ]

  for (const { name, selector, neighbors } of isolationCases) {
    it(`isolates overrides by ${name}`, async () => {
      mock.override(selector, { name: 'Endpoint-specific name' })
      assert.equal((await get(selector)).name, 'Endpoint-specific name')
      for (const neighbor of neighbors) {
        const body = await get(neighbor)
        assert.equal(Object.hasOwn(body, 'name'), false, mock.nockFormat(neighbor))
      }
    })

    it(`isolates clearing by ${name}`, async () => {
      const target = { ...selector, username: `clear${selector.username}` }
      const others = neighbors.map(neighbor => ({ ...neighbor, username: `clear${neighbor.username}` }))
      const original = await get(target)
      mock.override(target, { name: 'Target name' })
      for (const other of others) {
        mock.override(other, { name: 'Neighbor name' })
      }
      assert.equal((await get(target)).name, 'Target name')

      mock.clearOverrides(target)
      assert.deepEqual(await get(target), original)
      for (const other of others) {
        assert.equal((await get(other)).name, 'Neighbor name', mock.nockFormat(other))
      }
    })
  }
})
