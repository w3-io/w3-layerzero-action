import * as core from '@actions/core'
import { createCommandRouter, setJsonOutput, handleError } from '@w3-io/action-core'
import { LayerZeroClient, LayerZeroError } from './layerzero.js'

/**
 * W3 LayerZero V2 Action — command dispatch.
 *
 * 13 commands across 3 categories covering LayerZero V2's
 * cross-chain messaging surface: sends, recovery, and reads.
 *
 * All on-chain operations use the W3 bridge — no private keys
 * enter the action container.
 */

let bridgeFn

function getBridge() {
  if (bridgeFn) return bridgeFn
  throw new LayerZeroError('BRIDGE_NOT_AVAILABLE', 'W3 bridge is not available in this context')
}

async function initBridge() {
  if (bridgeFn) return
  try {
    const mod = await import('@w3-io/action-core')
    if (mod.bridge && typeof mod.bridge.chain === 'function') {
      bridgeFn = mod.bridge.chain
    }
  } catch {
    // Bridge not available — will throw on use
  }
}

/** Allow tests to inject a mock bridge. */
export function setBridge(fn) {
  bridgeFn = fn
}

function getClient() {
  const network = core.getInput('network', { required: true })
  return new LayerZeroClient({ network, bridge: getBridge() })
}

function opt(name) {
  const v = core.getInput(name)
  return v || undefined
}

function optInt(name) {
  const v = core.getInput(name)
  return v ? parseInt(v, 10) : undefined
}

/** Parse options from JSON string or pass hex through. */
function optOptions() {
  const v = core.getInput('options')
  if (!v) return undefined
  if (v.startsWith('0x')) return v
  try {
    return JSON.parse(v)
  } catch {
    return v
  }
}

/** Resolve destination endpoint ID from input or network name. */
function dstEid() {
  const raw = core.getInput('dst-eid')
  if (!raw) throw new LayerZeroError('MISSING_INPUT', 'dst-eid is required')
  return parseInt(raw, 10)
}

const handlers = {
  // ── Fee estimation ──────────────────────────────────────────
  'quote-send': async () => {
    const r = await getClient().quoteSend({
      oapp: core.getInput('oapp', { required: true }),
      dstEid: dstEid(),
      message: opt('message'),
      options: optOptions(),
    })
    setJsonOutput('result', r)
  },

  'quote-oft': async () => {
    const r = await getClient().quoteOft({
      oapp: core.getInput('oapp', { required: true }),
      dstEid: dstEid(),
      to: core.getInput('to', { required: true }),
      amount: core.getInput('amount', { required: true }),
      minAmount: opt('min-amount'),
      options: optOptions(),
      composeMsg: opt('compose-msg'),
    })
    setJsonOutput('result', r)
  },

  // ── Send operations ─────────────────────────────────────────
  send: async () => {
    const r = await getClient().send({
      oapp: core.getInput('oapp', { required: true }),
      dstEid: dstEid(),
      message: opt('message'),
      options: optOptions(),
      receiver: opt('receiver'),
    })
    setJsonOutput('result', r)
  },

  'send-oft': async () => {
    const r = await getClient().sendOft({
      oapp: core.getInput('oapp', { required: true }),
      dstEid: dstEid(),
      to: core.getInput('to', { required: true }),
      amount: core.getInput('amount', { required: true }),
      minAmount: opt('min-amount'),
      options: optOptions(),
      composeMsg: opt('compose-msg'),
    })
    setJsonOutput('result', r)
  },

  // ── Message tracking ────────────────────────────────────────
  'get-message-status': async () => {
    const r = await getClient().getMessageStatus({
      dstNetwork: core.getInput('network', { required: true }),
      receiver: core.getInput('oapp', { required: true }),
      srcEid: optInt('src-eid'),
      sender: opt('sender'),
      nonce: opt('nonce'),
    })
    setJsonOutput('result', r)
  },

  'wait-for-message': async () => {
    const r = await getClient().waitForMessage({
      dstNetwork: core.getInput('network', { required: true }),
      receiver: core.getInput('oapp', { required: true }),
      srcEid: optInt('src-eid'),
      sender: opt('sender'),
      nonce: opt('nonce'),
      timeout: optInt('timeout'),
    })
    setJsonOutput('result', r)
  },

  // ── Recovery ────────────────────────────────────────────────
  'retry-message': async () => {
    const r = await getClient().retryMessage({
      receiver: core.getInput('oapp', { required: true }),
      srcEid: optInt('src-eid'),
      sender: opt('sender'),
      nonce: opt('nonce'),
      guid: opt('guid'),
      message: opt('message'),
      extraData: opt('extra-data'),
    })
    setJsonOutput('result', r)
  },

  'clear-message': async () => {
    const r = await getClient().clearMessage({
      oapp: core.getInput('oapp', { required: true }),
      srcEid: optInt('src-eid'),
      sender: opt('sender'),
      nonce: opt('nonce'),
      guid: opt('guid'),
      message: opt('message'),
    })
    setJsonOutput('result', r)
  },

  'skip-message': async () => {
    const r = await getClient().skipMessage({
      oapp: core.getInput('oapp', { required: true }),
      srcEid: optInt('src-eid'),
      sender: opt('sender'),
      nonce: opt('nonce'),
    })
    setJsonOutput('result', r)
  },

  // ── Read operations ─────────────────────────────────────────
  'get-config': async () => {
    const r = await getClient().getConfig({
      oapp: core.getInput('oapp', { required: true }),
      dstEid: dstEid(),
      configType: core.getInput('config-type', { required: true }),
      libAddress: opt('lib-address'),
    })
    setJsonOutput('result', r)
  },

  'get-peers': async () => {
    const r = await getClient().getPeers({
      oapp: core.getInput('oapp', { required: true }),
      dstEid: dstEid(),
    })
    setJsonOutput('result', r)
  },

  'get-nonce': async () => {
    const r = await getClient().getNonce({
      oapp: core.getInput('oapp', { required: true }),
      dstEid: optInt('dst-eid'),
      receiver: opt('receiver'),
      srcEid: optInt('src-eid'),
      sender: opt('sender'),
    })
    setJsonOutput('result', r)
  },

  'get-endpoint': async () => {
    const r = await getClient().getEndpoint()
    setJsonOutput('result', r)
  },
}

const router = createCommandRouter(handlers)

export async function run() {
  await initBridge()
  try {
    router()
  } catch (error) {
    handleError(error)
  }
}
