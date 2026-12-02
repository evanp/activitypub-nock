import { before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fetch from 'node-fetch'
import * as mock from '../index.js'

describe('captured body history', () => {
  const domain = 'body-history.example'
  const otherDomain = 'other-body-history.example'
  const userInbox = mock.nockFormat({ username: 'historyowner', collection: 'inbox', domain })
  const sharedInbox = `https://${domain}/shared/inbox`
  const uris = [
    userInbox,
    sharedInbox,
    mock.nockFormat({ username: 'otherowner', collection: 'inbox', domain }),
    mock.nockFormat({ username: 'historyowner', collection: 'inbox', domain: otherDomain }),
    `https://${otherDomain}/shared/inbox`
  ]
  const firstBody = JSON.stringify({
    id: 'https://sender.example/activity/1',
    type: 'Create',
    published: '2026-01-03T12:00:00Z'
  }, null, 2)
  const secondBody = JSON.stringify({
    id: 'https://sender.example/activity/2',
    type: 'Update',
    published: '2026-01-01T12:00:00Z'
  })
  const thirdBody = JSON.stringify({
    id: 'https://sender.example/activity/3',
    type: 'Delete',
    published: '2026-01-02T12:00:00Z'
  })

  before(() => {
    mock.nockSetup(domain, { sharedInbox: true })
    mock.nockSetup(otherDomain, { sharedInbox: true })
  })

  beforeEach(() => {
    mock.resetBodies()
    mock.resetInbox()
    mock.resetSharedInbox()
    mock.resetRequestHeaders()
  })

  const post = async (uri, body) => {
    const response = await fetch(uri, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/activity+json', 'X-Test-Header': 'captured' }
    })
    assert.equal(response.status, 202)
    await response.text()
  }

  const captureMetadata = () => ({
    inbox: { ...mock.postInbox },
    sharedInbox: { ...mock.postSharedInbox },
    headers: uris.map(uri => [uri, { ...mock.getRequestHeaders(uri) }])
  })

  for (const { name, uri } of [
    { name: 'user inbox', uri: userInbox },
    { name: 'shared inbox', uri: sharedInbox }
  ]) {
    describe(name, () => {
      it('preserves getBody and resetBodies behavior', async () => {
        assert.equal(mock.getBody(uri), undefined)
        await post(uri, firstBody)
        assert.equal(mock.getBody(uri), firstBody)
        await post(uri, secondBody)
        assert.equal(mock.getBody(uri), secondBody)
        mock.resetBodies()
        assert.equal(mock.getBody(uri), undefined)
      })

      it('returns an empty array when no bodies have been posted', () => {
        assert.deepEqual(mock.getBodies(uri), [])
        assert.equal(mock.getBody(uri), undefined)
      })

      it('returns raw bodies newest first in capture order', async () => {
        await post(uri, firstBody)
        await post(uri, secondBody)
        await post(uri, thirdBody)
        assert.deepEqual(mock.getBodies(uri), [thirdBody, secondBody, firstBody])
        assert.equal(mock.getBody(uri), thirdBody)
        assert.equal(mock.getBody(uri), mock.getBodies(uri)[0])
      })

      it('keeps duplicate bodies and empty strings', async () => {
        await post(uri, firstBody)
        await post(uri, firstBody)
        await post(uri, '')
        assert.deepEqual(mock.getBodies(uri), ['', firstBody, firstBody])
        assert.equal(mock.getBody(uri), '')
      })

      it('returns a snapshot that callers can mutate without changing stored history', async () => {
        await post(uri, firstBody)
        const snapshot = mock.getBodies(uri)
        await post(uri, secondBody)
        assert.deepEqual(snapshot, [firstBody])
        const current = mock.getBodies(uri)
        current.splice(0, current.length, 'caller mutation')
        assert.deepEqual(mock.getBodies(uri), [secondBody, firstBody])
        assert.equal(mock.getBody(uri), secondBody)
      })

      it('clears only the selected URI and leaves counters and headers unchanged', async () => {
        for (const target of uris) {
          await post(target, firstBody)
        }
        await post(uri, secondBody)
        const metadata = captureMetadata()
        mock.clearBodies(uri)
        assert.deepEqual(mock.getBodies(uri), [])
        assert.equal(mock.getBody(uri), undefined)
        for (const neighbor of uris.filter(target => target !== uri)) {
          assert.deepEqual(mock.getBodies(neighbor), [firstBody])
          assert.equal(mock.getBody(neighbor), firstBody)
        }
        assert.deepEqual(captureMetadata(), metadata)
      })

      it('can clear repeatedly and clear a URI with no captured bodies', async () => {
        const unknown = mock.nockFormat({ username: 'unseenowner', collection: 'inbox', domain })
        await post(uri, firstBody)
        mock.clearBodies(unknown)
        assert.deepEqual(mock.getBodies(unknown), [])
        assert.equal(mock.getBody(unknown), undefined)
        assert.deepEqual(mock.getBodies(uri), [firstBody])
        mock.clearBodies(uri)
        mock.clearBodies(uri)
        assert.deepEqual(mock.getBodies(uri), [])
        assert.equal(mock.getBody(uri), undefined)
      })

      it('starts a fresh history after clearing', async () => {
        await post(uri, firstBody)
        await post(uri, secondBody)
        mock.clearBodies(uri)
        await post(uri, thirdBody)
        assert.deepEqual(mock.getBodies(uri), [thirdBody])
        assert.equal(mock.getBody(uri), thirdBody)
      })
    })
  }

  it('keeps histories independent across users, domains, and inbox types', async () => {
    for (const [index, uri] of uris.entries()) {
      await post(uri, firstBody)
      for (let i = 0; i < index; i++) {
        await post(uri, secondBody)
      }
    }
    for (const [index, uri] of uris.entries()) {
      assert.deepEqual(mock.getBodies(uri), [...Array(index).fill(secondBody), firstBody])
      assert.equal(mock.getBody(uri), index === 0 ? firstBody : secondBody)
    }
  })

  it('resets every history without changing counters or captured headers', async () => {
    for (const uri of uris) {
      await post(uri, firstBody)
      await post(uri, secondBody)
    }
    const metadata = captureMetadata()
    mock.resetBodies()
    for (const uri of uris) {
      assert.deepEqual(mock.getBodies(uri), [])
      assert.equal(mock.getBody(uri), undefined)
    }
    assert.deepEqual(captureMetadata(), metadata)
    await post(userInbox, thirdBody)
    assert.deepEqual(mock.getBodies(userInbox), [thirdBody])
    assert.equal(mock.getBody(userInbox), thirdBody)
    for (const uri of uris.filter(target => target !== userInbox)) {
      assert.deepEqual(mock.getBodies(uri), [])
      assert.equal(mock.getBody(uri), undefined)
    }
  })
})
