/**
 * LayerZeroClient unit tests.
 *
 * Tests every public method by mocking the bridge.chain() function.
 * Verifies correct contract addresses, function signatures, args,
 * and network routing for each operation.
 */

import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { LayerZeroClient, LayerZeroError, encodeOptions } from '../src/layerzero.js'

const NETWORK = 'ethereum'
const ENDPOINT_MAINNET = '0x1a44076050125825900e736c501f859c50fE728c'
const ENDPOINT_TESTNET = '0x6EDCE65403992e310A62460808c4b910D972f10f'
const OAPP = '0x0000000000000000000000000000000000000042'
const USER = '0x0000000000000000000000000000000000000099'
const SENDER_B32 = '0x0000000000000000000000000000000000000000000000000000000000000042'

// Arbitrum endpoint ID
const DST_EID = 30110

let calls
let mockResults

function mockBridge() {
  calls = []
  mockResults = []
  return async (chainName, action, params, network) => {
    calls.push({ chainName, action, params, network })
    return mockResults.shift() ?? {}
  }
}

function client(network = NETWORK) {
  return new LayerZeroClient({ network, bridge: mockBridge() })
}

// ── Construction ──────────────────────────────────────────────

describe('LayerZeroClient: construction', () => {
  it('accepts a valid network', () => {
    const c = client()
    assert.equal(c.network, NETWORK)
    assert.equal(c.endpoint, ENDPOINT_MAINNET)
    assert.equal(c.eid, 30101)
  })

  it('rejects an unsupported network', () => {
    assert.throws(
      () => new LayerZeroClient({ network: 'fakenet', bridge: mockBridge() }),
      (err) => err instanceof LayerZeroError && err.code === 'UNSUPPORTED_NETWORK',
    )
  })

  it('rejects missing network', () => {
    assert.throws(
      () => new LayerZeroClient({ bridge: mockBridge() }),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })

  it('rejects missing bridge', () => {
    assert.throws(
      () => new LayerZeroClient({ network: NETWORK }),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })

  it('uses testnet endpoint for testnet networks', () => {
    const c = new LayerZeroClient({ network: 'ethereum-sepolia', bridge: mockBridge() })
    assert.equal(c.endpoint, ENDPOINT_TESTNET)
    assert.equal(c.eid, 40161)
  })

  it('resolves endpoint IDs for all networks', () => {
    const networks = [
      ['ethereum', 30101],
      ['polygon', 30109],
      ['arbitrum', 30110],
      ['optimism', 30111],
      ['base', 30184],
      ['avalanche', 30106],
      ['bnb', 30102],
    ]
    for (const [net, eid] of networks) {
      const c = new LayerZeroClient({ network: net, bridge: mockBridge() })
      assert.equal(c.eid, eid, `${net} should have eid ${eid}`)
    }
  })
})

// ── Options encoding ─────────────────────────────────────────

describe('encodeOptions', () => {
  it('encodes gas-only options', () => {
    const hex = encodeOptions({ gasLimit: 200000 })
    assert.ok(hex.startsWith('0x0003'))
    assert.ok(hex.includes('01')) // worker ID
  })

  it('encodes gas + value options', () => {
    const hex = encodeOptions({ gasLimit: 200000, value: '1000000000000000000' })
    assert.ok(hex.startsWith('0x0003'))
    assert.ok(hex.length > encodeOptions({ gasLimit: 200000 }).length)
  })

  it('throws without gasLimit', () => {
    assert.throws(
      () => encodeOptions({}),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })
})

// ── Fee estimation ───────────────────────────────────────────

describe('quoteSend', () => {
  it('calls endpoint quote', async () => {
    const c = client()
    mockResults.push({ result: ['1000000000000000', '0'] })
    await c.quoteSend({ oapp: OAPP, dstEid: DST_EID })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].action, 'read-contract')
    assert.equal(calls[0].params.contract, ENDPOINT_MAINNET)
    assert.ok(calls[0].params.method.includes('quote'))
    assert.equal(calls[0].network, NETWORK)
  })

  it('throws without oapp', async () => {
    await assert.rejects(
      () => client().quoteSend({ dstEid: DST_EID }),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })

  it('throws without dstEid', async () => {
    await assert.rejects(
      () => client().quoteSend({ oapp: OAPP }),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })
})

describe('quoteOft', () => {
  it('calls OFT quoteSend', async () => {
    const c = client()
    mockResults.push({ result: ['500000000000000', '0'] })
    await c.quoteOft({ oapp: OAPP, dstEid: DST_EID, to: USER, amount: '1000000' })
    assert.equal(calls[0].action, 'read-contract')
    assert.equal(calls[0].params.contract, OAPP)
    assert.ok(calls[0].params.method.includes('quoteSend'))
  })

  it('throws without to', async () => {
    await assert.rejects(
      () => client().quoteOft({ oapp: OAPP, dstEid: DST_EID, amount: '100' }),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })
})

// ── Send operations ──────────────────────────────────────────

describe('send', () => {
  it('quotes then sends', async () => {
    const c = client()
    // First call: quote returns fee
    mockResults.push({ result: ['1000000000000000', '0'] })
    // Second call: lzSend
    mockResults.push({ ok: true, txHash: '0xabc' })
    await c.send({ oapp: OAPP, dstEid: DST_EID })
    assert.equal(calls.length, 2)
    assert.equal(calls[0].action, 'read-contract') // quote
    assert.equal(calls[1].action, 'call-contract') // send
    assert.ok(calls[1].params.method.includes('lzSend'))
    assert.equal(calls[1].params.value, '1000000000000000') // msg.value from quote
  })
})

describe('sendOft', () => {
  it('quotes then sends OFT', async () => {
    const c = client()
    mockResults.push({ result: ['500000000000000', '0'] }) // quote
    mockResults.push({ ok: true, txHash: '0xdef' }) // send
    await c.sendOft({ oapp: OAPP, dstEid: DST_EID, to: USER, amount: '1000000' })
    assert.equal(calls.length, 2)
    assert.equal(calls[0].action, 'read-contract') // quoteOft
    assert.equal(calls[1].action, 'call-contract') // send
    assert.ok(calls[1].params.method.includes('send'))
    assert.equal(calls[1].params.value, '500000000000000')
  })

  it('throws without amount', async () => {
    await assert.rejects(
      () => client().sendOft({ oapp: OAPP, dstEid: DST_EID, to: USER }),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })
})

// ── Message tracking ─────────────────────────────────────────

describe('getMessageStatus', () => {
  it('checks inboundNonce and payloadHash on destination', async () => {
    const c = client()
    mockResults.push({ result: '5' }) // inboundNonce = 5
    mockResults.push({ result: '0x' + '00'.repeat(32) }) // no stored payload
    const r = await c.getMessageStatus({
      dstNetwork: 'arbitrum',
      receiver: OAPP,
      srcEid: 30101,
      sender: SENDER_B32,
      nonce: 3,
    })
    assert.equal(calls[0].action, 'read-contract')
    assert.equal(calls[0].network, 'arbitrum')
    assert.equal(r.delivered, true) // nonce 5 >= target 3
    assert.equal(r.hasStoredPayload, false)
  })

  it('detects stored payload (failed message)', async () => {
    const c = client()
    mockResults.push({ result: '2' }) // inboundNonce = 2
    mockResults.push({ result: '0x' + 'ff'.repeat(32) }) // stored payload
    const r = await c.getMessageStatus({
      dstNetwork: 'arbitrum',
      receiver: OAPP,
      srcEid: 30101,
      sender: SENDER_B32,
      nonce: 3,
    })
    assert.equal(r.delivered, false) // nonce 2 < target 3
    assert.equal(r.hasStoredPayload, true)
  })

  it('throws without receiver', async () => {
    await assert.rejects(
      () =>
        client().getMessageStatus({
          dstNetwork: 'arbitrum',
          srcEid: 30101,
          sender: SENDER_B32,
          nonce: 1,
        }),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })
})

describe('waitForMessage', () => {
  it('returns delivered when nonce has advanced', async () => {
    const c = client()
    mockResults.push({ result: '1' }) // inboundNonce >= target
    mockResults.push({ result: '0x' + '00'.repeat(32) }) // no stored payload
    const r = await c.waitForMessage({
      dstNetwork: 'arbitrum',
      receiver: OAPP,
      srcEid: 30101,
      sender: SENDER_B32,
      nonce: 1,
      timeout: 1,
    })
    assert.equal(r.delivered, true)
  })

  it('returns failed when payload is stored', async () => {
    const c = client()
    mockResults.push({ result: '0' }) // nonce not advanced
    mockResults.push({ result: '0x' + 'ff'.repeat(32) }) // stored payload
    const r = await c.waitForMessage({
      dstNetwork: 'arbitrum',
      receiver: OAPP,
      srcEid: 30101,
      sender: SENDER_B32,
      nonce: 1,
      timeout: 1,
    })
    assert.equal(r.delivered, false)
    assert.equal(r.failed, true)
  })

  it('returns timedOut when nonce stays behind', async () => {
    const c = client()
    mockResults.push({ result: '0' }) // nonce not advanced
    mockResults.push({ result: '0x' + '00'.repeat(32) }) // no stored payload
    const r = await c.waitForMessage({
      dstNetwork: 'arbitrum',
      receiver: OAPP,
      srcEid: 30101,
      sender: SENDER_B32,
      nonce: 1,
      timeout: 0,
    })
    assert.equal(r.delivered, false)
    assert.equal(r.timedOut, true)
  })
})

// ── Recovery ─────────────────────────────────────────────────

describe('retryMessage', () => {
  it('calls endpoint lzReceive with guid and message', async () => {
    const guid = '0x' + 'aa'.repeat(32)
    await client().retryMessage({
      receiver: OAPP,
      srcEid: 30110,
      sender: SENDER_B32,
      nonce: 5,
      guid,
      message: '0xdeadbeef',
    })
    assert.equal(calls[0].action, 'call-contract')
    assert.equal(calls[0].params.contract, ENDPOINT_MAINNET)
    assert.ok(calls[0].params.method.includes('lzReceive'))
    assert.equal(calls[0].params.args[2], guid)
    assert.equal(calls[0].params.args[3], '0xdeadbeef')
  })

  it('throws without guid', async () => {
    await assert.rejects(
      () => client().retryMessage({ receiver: OAPP, srcEid: 30110, sender: SENDER_B32, nonce: 5 }),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })
})

describe('clearMessage', () => {
  it('calls endpoint clear with guid and message', async () => {
    const guid = '0x' + 'bb'.repeat(32)
    await client().clearMessage({
      oapp: OAPP,
      srcEid: 30110,
      sender: SENDER_B32,
      nonce: 5,
      guid,
      message: '0xcafebabe',
    })
    assert.equal(calls[0].action, 'call-contract')
    assert.ok(calls[0].params.method.includes('clear'))
    assert.equal(calls[0].params.args[2], guid)
    assert.equal(calls[0].params.args[3], '0xcafebabe')
  })

  it('throws without guid', async () => {
    await assert.rejects(
      () => client().clearMessage({ oapp: OAPP, srcEid: 30110, sender: SENDER_B32, nonce: 5 }),
      (err) => err instanceof LayerZeroError && err.code === 'MISSING_INPUT',
    )
  })
})

describe('skipMessage', () => {
  it('calls endpoint skip', async () => {
    await client().skipMessage({
      oapp: OAPP,
      srcEid: 30110,
      sender: SENDER_B32,
      nonce: 5,
    })
    assert.equal(calls[0].action, 'call-contract')
    assert.ok(calls[0].params.method.includes('skip'))
  })
})

// ── Read operations ──────────────────────────────────────────

describe('getConfig', () => {
  it('reads config from endpoint', async () => {
    const c = client()
    // First call: getDefaultSendLibrary
    mockResults.push({ result: '0x0000000000000000000000000000000000000001' })
    // Second call: getConfig
    mockResults.push({ result: '0xconfig' })
    await c.getConfig({ oapp: OAPP, dstEid: DST_EID, configType: 'dvn' })
    assert.equal(calls.length, 2)
    assert.equal(calls[1].action, 'read-contract')
    assert.ok(calls[1].params.method.includes('getConfig'))
  })

  it('uses explicit lib address', async () => {
    const c = client()
    const lib = '0x0000000000000000000000000000000000000099'
    mockResults.push({ result: '0xconfig' })
    await c.getConfig({ oapp: OAPP, dstEid: DST_EID, configType: 'executor', libAddress: lib })
    assert.equal(calls.length, 1) // no default library lookup
    assert.equal(calls[0].params.args[1], lib)
  })
})

describe('getPeers', () => {
  it('reads peers from OApp', async () => {
    const c = client()
    mockResults.push({ result: SENDER_B32 })
    const r = await c.getPeers({ oapp: OAPP, dstEid: DST_EID })
    assert.equal(calls[0].action, 'read-contract')
    assert.equal(calls[0].params.contract, OAPP) // reads from OApp, not endpoint
    assert.ok(calls[0].params.method.includes('peers'))
  })
})

describe('getNonce', () => {
  it('reads outbound nonce with dstEid and receiver', async () => {
    const c = client()
    mockResults.push({ result: '42' })
    const r = await c.getNonce({ oapp: OAPP, dstEid: DST_EID, receiver: SENDER_B32 })
    assert.equal(calls[0].action, 'read-contract')
    assert.ok(calls[0].params.method.includes('outboundNonce'))
    assert.equal(r.outboundNonce, '42')
  })

  it('reads inbound nonce with srcEid and sender', async () => {
    const c = client()
    mockResults.push({ result: '10' })
    const r = await c.getNonce({ oapp: OAPP, srcEid: DST_EID, sender: SENDER_B32 })
    assert.equal(calls[0].action, 'read-contract')
    assert.ok(calls[0].params.method.includes('inboundNonce'))
    assert.equal(r.inboundNonce, '10')
  })

  it('reads both when all params provided', async () => {
    const c = client()
    mockResults.push({ result: '10' }) // inbound
    mockResults.push({ result: '42' }) // outbound
    await c.getNonce({
      oapp: OAPP,
      srcEid: DST_EID,
      sender: SENDER_B32,
      dstEid: DST_EID,
      receiver: SENDER_B32,
    })
    assert.equal(calls.length, 2)
    assert.ok(calls[0].params.method.includes('inboundNonce'))
    assert.ok(calls[1].params.method.includes('outboundNonce'))
  })

  it('returns empty when no pathway params', async () => {
    const r = await client().getNonce({ oapp: OAPP })
    assert.equal(calls.length, 0)
    assert.deepEqual(r, {})
  })
})

describe('getEndpoint', () => {
  it('returns endpoint info', async () => {
    const c = client()
    mockResults.push({ result: '30101' })
    const r = await c.getEndpoint()
    assert.equal(r.address, ENDPOINT_MAINNET)
    assert.equal(r.eid, 30101)
    assert.equal(r.network, NETWORK)
    assert.ok(r.networkByEid[30110] === 'arbitrum')
  })
})
