/**
 * LayerZero V2 client — cross-chain operations via W3 bridge.
 *
 * All contract interactions go through bridge.chain() from
 * @w3-io/action-core. No ethers.js, no private keys in the
 * action container — the bridge handles signing on the host.
 *
 * LayerZero V2 endpoint addresses are the same across all
 * supported chains (deterministic CREATE2 deployment).
 *
 * Supported networks:
 *   ethereum, polygon, arbitrum, optimism, base, avalanche,
 *   bnb, scroll, linea, mantle, zksync
 */

import { W3ActionError } from '@w3-io/action-core'

export class LayerZeroError extends W3ActionError {
  constructor(code, message, { details } = {}) {
    super(code, message, { details })
    this.name = 'LayerZeroError'
  }
}

/**
 * LayerZero V2 Endpoint addresses.
 *
 * Mainnet and testnet use different CREATE2 deployers, resulting
 * in different deterministic addresses. Each address is the same
 * across all chains in its tier (mainnet or testnet).
 */
const ENDPOINT_MAINNET = '0x1a44076050125825900e736c501f859c50fE728c'
const ENDPOINT_TESTNET = '0x6EDCE65403992e310A62460808c4b910D972f10f'

/**
 * LayerZero endpoint IDs and tier per network.
 * Source: https://docs.layerzero.network/v2/developers/evm/technical-reference/deployed-contracts
 *
 * Convention: 30xxx = mainnet, 40xxx = testnet.
 */
const NETWORKS = {
  // Mainnets
  ethereum: { eid: 30101, endpoint: ENDPOINT_MAINNET },
  polygon: { eid: 30109, endpoint: ENDPOINT_MAINNET },
  arbitrum: { eid: 30110, endpoint: ENDPOINT_MAINNET },
  optimism: { eid: 30111, endpoint: ENDPOINT_MAINNET },
  base: { eid: 30184, endpoint: ENDPOINT_MAINNET },
  avalanche: { eid: 30106, endpoint: ENDPOINT_MAINNET },
  bnb: { eid: 30102, endpoint: ENDPOINT_MAINNET },
  scroll: { eid: 30214, endpoint: ENDPOINT_MAINNET },
  linea: { eid: 30183, endpoint: ENDPOINT_MAINNET },
  mantle: { eid: 30181, endpoint: ENDPOINT_MAINNET },
  zksync: { eid: 30165, endpoint: ENDPOINT_MAINNET },
  // Testnets
  'ethereum-sepolia': { eid: 40161, endpoint: ENDPOINT_TESTNET },
  'arbitrum-sepolia': { eid: 40231, endpoint: ENDPOINT_TESTNET },
  'optimism-sepolia': { eid: 40232, endpoint: ENDPOINT_TESTNET },
  'base-sepolia': { eid: 40245, endpoint: ENDPOINT_TESTNET },
  'avalanche-fuji': { eid: 40106, endpoint: ENDPOINT_TESTNET },
}

const ENDPOINT_IDS = Object.fromEntries(Object.entries(NETWORKS).map(([k, v]) => [k, v.eid]))

/**
 * Reverse map: endpoint ID → network name.
 */
const NETWORK_BY_EID = Object.fromEntries(Object.entries(ENDPOINT_IDS).map(([k, v]) => [v, k]))

/**
 * Encode LayerZero V2 execution options.
 *
 * Options are packed bytes that tell the executor how much gas
 * to provide on the destination chain. The format is:
 *   0x0003         (options type 3)
 *   01             (worker ID = executor)
 *   0011           (option length = 17 bytes for lzReceive)
 *   01             (option type = lzReceiveOption)
 *   <16 bytes>     (gas limit as uint128)
 *   <16 bytes>     (value as uint128, optional)
 *
 * @param {object} opts
 * @param {string|number} opts.gasLimit - Gas for lzReceive on destination
 * @param {string|number} [opts.value] - Native value to send with message
 * @returns {string} Hex-encoded options bytes
 */
export function encodeOptions({ gasLimit, value }) {
  if (!gasLimit) throw new LayerZeroError('MISSING_INPUT', 'gasLimit is required in options')

  const gas = BigInt(gasLimit)
  const val = value ? BigInt(value) : 0n

  // Options type 3 header
  let hex = '0x0003'

  // Executor worker ID = 0x01
  // Option type 0x01 = lzReceiveOption
  if (val === 0n) {
    // Without value: workerID(1) + optionLength(2) + optionType(1) + gas(16) = 20 bytes
    hex += '01' // worker ID
    hex += '0011' // length = 17 bytes
    hex += '01' // lzReceiveOption
    hex += gas.toString(16).padStart(32, '0') // gas as uint128
  } else {
    // With value: workerID(1) + optionLength(2) + optionType(1) + gas(16) + value(16) = 36 bytes
    hex += '01'
    hex += '0021' // length = 33 bytes
    hex += '01'
    hex += gas.toString(16).padStart(32, '0')
    hex += val.toString(16).padStart(32, '0')
  }

  return hex
}

/**
 * Pad an EVM address to bytes32 (left-pad with zeros).
 * LayerZero V2 uses bytes32 for cross-chain addresses.
 */
function addressToBytes32(address) {
  const clean = address.toLowerCase().replace('0x', '')
  if (clean.length !== 40) {
    throw new LayerZeroError('INVALID_INPUT', `Invalid address: ${address}`)
  }
  return '0x' + clean.padStart(64, '0')
}

export class LayerZeroClient {
  /**
   * @param {object} options
   * @param {string} options.network - Source chain name
   * @param {function} options.bridge - The bridge.chain function from @w3-io/action-core
   */
  constructor({ network, bridge } = {}) {
    if (!network) throw new LayerZeroError('MISSING_INPUT', 'network is required')
    if (!bridge) throw new LayerZeroError('MISSING_INPUT', 'bridge function is required')

    const net = NETWORKS[network]
    if (!net) {
      throw new LayerZeroError(
        'UNSUPPORTED_NETWORK',
        `Network "${network}" is not supported. Available: ${Object.keys(NETWORKS).join(', ')}`,
      )
    }

    this.network = network
    this.bridge = bridge
    this.endpoint = net.endpoint
    this.eid = net.eid
  }

  // ── Internal helpers ──────────────────────────────────────────

  async #read(contract, method, args = []) {
    return this.bridge('ethereum', 'read-contract', { contract, method, args }, this.network)
  }

  async #call(contract, method, args = [], value) {
    const params = { contract, method, args }
    if (value) params.value = value
    return this.bridge('ethereum', 'call-contract', params, this.network)
  }

  /** Extract the native fee from a quote result. */
  #extractNativeFee(quote) {
    const r = quote.result
    if (!r) throw new LayerZeroError('PROVIDER_ERROR', 'Quote returned no result')
    // result is a JSON string like '["109420905316558","0"]'
    if (typeof r === 'string') {
      try {
        const parsed = JSON.parse(r)
        return Array.isArray(parsed) ? parsed[0] : r
      } catch {
        return r
      }
    }
    return Array.isArray(r) ? r[0] : r
  }

  // ── Fee estimation ────────────────────────────────────────────

  /**
   * Quote the fee for sending a cross-chain message via an OApp.
   *
   * Calls the OApp's `quoteSend` or the endpoint's `quote` directly.
   */
  async quoteSend({ oapp, dstEid, message = '0x', options, payInLzToken = false } = {}) {
    if (!oapp) throw new LayerZeroError('MISSING_INPUT', 'oapp address is required')
    if (!dstEid) throw new LayerZeroError('MISSING_INPUT', 'dstEid is required')

    const optionsBytes = this.#resolveOptions(options)

    return this.#read(
      this.endpoint,
      'function quote((uint32,bytes,bytes,bool), address) view returns (uint256, uint256)',
      [[dstEid.toString(), message, optionsBytes, payInLzToken], oapp],
    )
  }

  /**
   * Quote the fee for an OFT cross-chain transfer.
   */
  async quoteOft({ oapp, dstEid, to, amount, minAmount, options, composeMsg = '0x' } = {}) {
    if (!oapp) throw new LayerZeroError('MISSING_INPUT', 'oapp (OFT contract) address is required')
    if (!dstEid) throw new LayerZeroError('MISSING_INPUT', 'dstEid is required')
    if (!to) throw new LayerZeroError('MISSING_INPUT', 'to address is required')
    if (!amount) throw new LayerZeroError('MISSING_INPUT', 'amount is required')

    const optionsBytes = this.#resolveOptions(options)
    const toBytes32 = addressToBytes32(to)

    return this.#read(
      oapp,
      'function quoteSend((uint32,bytes32,uint256,uint256,bytes,bytes,bytes), bool) view returns (uint256, uint256)',
      [
        [dstEid.toString(), toBytes32, amount, minAmount || amount, optionsBytes, composeMsg, '0x'],
        false,
      ],
    )
  }

  // ── Send operations ───────────────────────────────────────────

  /**
   * Send a cross-chain message via an OApp.
   *
   * Quotes the fee first, then sends with the quoted native fee
   * as msg.value.
   */
  async send({ oapp, dstEid, message = '0x', options, receiver } = {}) {
    if (!oapp) throw new LayerZeroError('MISSING_INPUT', 'oapp address is required')
    if (!dstEid) throw new LayerZeroError('MISSING_INPUT', 'dstEid is required')

    const optionsBytes = this.#resolveOptions(options)

    // Quote first
    const quote = await this.quoteSend({ oapp, dstEid, message, options })
    const nativeFee = this.#extractNativeFee(quote)

    // Call the OApp's lzSend
    return this.#call(
      oapp,
      'function lzSend((uint32,bytes32,bytes,bytes), (uint256,uint256), address) payable returns (bytes32, uint64, uint256, uint256)',
      [
        [dstEid.toString(), receiver || addressToBytes32(oapp), message, optionsBytes],
        [nativeFee, '0'],
        '0x0000000000000000000000000000000000000000',
      ],
      nativeFee,
    )
  }

  /**
   * Transfer OFT tokens cross-chain.
   *
   * Quotes the fee, approves if needed, then sends. The `from`
   * address is derived from the approve receipt when available.
   */
  async sendOft({ oapp, dstEid, to, amount, minAmount, options, composeMsg = '0x' } = {}) {
    if (!oapp) throw new LayerZeroError('MISSING_INPUT', 'oapp (OFT contract) address is required')
    if (!dstEid) throw new LayerZeroError('MISSING_INPUT', 'dstEid is required')
    if (!to) throw new LayerZeroError('MISSING_INPUT', 'to address is required')
    if (!amount) throw new LayerZeroError('MISSING_INPUT', 'amount is required')

    const optionsBytes = this.#resolveOptions(options)
    const toBytes32 = addressToBytes32(to)

    // Quote first
    const quote = await this.quoteOft({ oapp, dstEid, to, amount, minAmount, options, composeMsg })
    const nativeFee = this.#extractNativeFee(quote)

    const sendParam = [
      dstEid.toString(),
      toBytes32,
      amount,
      minAmount || amount,
      optionsBytes,
      composeMsg,
      '0x',
    ]

    return this.#call(
      oapp,
      'function send((uint32,bytes32,uint256,uint256,bytes,bytes,bytes), (uint256,uint256), address) payable returns (bytes32, uint64, uint256, uint256)',
      [sendParam, [nativeFee, '0'], '0x0000000000000000000000000000000000000000'],
      nativeFee,
    )
  }

  // ── Message tracking ──────────────────────────────────────────

  /**
   * Check if a message has been delivered on the destination.
   *
   * Checks the `inboundNonce` on the destination endpoint. If it
   * is >= the target nonce, the message was delivered. Also reads
   * `inboundPayloadHash` — a non-zero hash means the message
   * failed and its payload is stored for retry.
   */
  async getMessageStatus({ dstNetwork, receiver, srcEid, sender, nonce } = {}) {
    if (!dstNetwork) throw new LayerZeroError('MISSING_INPUT', 'dstNetwork is required')
    if (!receiver) throw new LayerZeroError('MISSING_INPUT', 'receiver address is required')
    if (!srcEid) throw new LayerZeroError('MISSING_INPUT', 'srcEid is required')
    if (!sender) throw new LayerZeroError('MISSING_INPUT', 'sender (bytes32) is required')
    if (!nonce) throw new LayerZeroError('MISSING_INPUT', 'nonce is required')

    const dstEndpoint = NETWORKS[dstNetwork]?.endpoint || this.endpoint
    const targetNonce = Number(nonce)

    // Check inbound nonce — if >= target, the message was processed
    const nonceResult = await this.bridge(
      'ethereum',
      'read-contract',
      {
        contract: dstEndpoint,
        method:
          'function inboundNonce(address _receiver, uint32 _srcEid, bytes32 _sender) view returns (uint64)',
        args: [receiver, srcEid.toString(), sender],
      },
      dstNetwork,
    )
    const currentNonce = Number(nonceResult.result || '0')
    const delivered = currentNonce >= targetNonce

    // Check payload hash — non-zero means stored (failed) payload
    const hashResult = await this.bridge(
      'ethereum',
      'read-contract',
      {
        contract: dstEndpoint,
        method:
          'function inboundPayloadHash(address _receiver, uint32 _srcEid, bytes32 _sender, uint64 _nonce) view returns (bytes32)',
        args: [receiver, srcEid.toString(), sender, nonce.toString()],
      },
      dstNetwork,
    )
    const payloadHash = hashResult.result || hashResult.raw
    const hasStoredPayload = payloadHash && payloadHash !== '0x' + '0'.repeat(64)

    return {
      delivered,
      currentNonce,
      targetNonce,
      hasStoredPayload,
      payloadHash: hasStoredPayload ? payloadHash : null,
    }
  }

  /**
   * Wait for a cross-chain message to be delivered.
   *
   * Polls `inboundNonce` on the destination until it advances
   * past the target nonce, or the timeout expires.
   */
  async waitForMessage({ dstNetwork, receiver, srcEid, sender, nonce, timeout = 300 } = {}) {
    if (!dstNetwork) throw new LayerZeroError('MISSING_INPUT', 'dstNetwork is required')
    if (!receiver) throw new LayerZeroError('MISSING_INPUT', 'receiver address is required')
    if (!srcEid) throw new LayerZeroError('MISSING_INPUT', 'srcEid is required')
    if (!sender) throw new LayerZeroError('MISSING_INPUT', 'sender (bytes32) is required')
    if (!nonce) throw new LayerZeroError('MISSING_INPUT', 'nonce is required')

    const deadline = Date.now() + Number(timeout) * 1000
    const pollInterval = 5000

    while (Date.now() < deadline) {
      const status = await this.getMessageStatus({ dstNetwork, receiver, srcEid, sender, nonce })

      if (status.delivered) {
        return { ok: true, delivered: true, ...status }
      }

      if (status.hasStoredPayload) {
        return { ok: true, delivered: false, failed: true, ...status }
      }

      await new Promise((resolve) => setTimeout(resolve, pollInterval))
    }

    return { ok: true, delivered: false, timedOut: true }
  }

  // ── Recovery operations ───────────────────────────────────────

  /**
   * Retry a failed lzReceive.
   *
   * When lzReceive reverts, the payload is stored. This retries
   * execution with the stored payload.
   */
  async retryMessage({
    receiver,
    srcEid,
    sender,
    nonce,
    guid,
    message = '0x',
    extraData = '0x',
  } = {}) {
    if (!receiver) throw new LayerZeroError('MISSING_INPUT', 'receiver address is required')
    if (!srcEid) throw new LayerZeroError('MISSING_INPUT', 'srcEid is required')
    if (!sender) throw new LayerZeroError('MISSING_INPUT', 'sender (bytes32) is required')
    if (!nonce) throw new LayerZeroError('MISSING_INPUT', 'nonce is required')
    if (!guid) throw new LayerZeroError('MISSING_INPUT', 'guid is required')

    return this.#call(
      this.endpoint,
      'function lzReceive((uint32,bytes32,uint64), address, bytes32, bytes, bytes) payable',
      [[srcEid.toString(), sender, nonce.toString()], receiver, guid, message, extraData],
    )
  }

  /**
   * Clear a stored payload to unblock an ordered nonce channel.
   */
  async clearMessage({ oapp, srcEid, sender, nonce, guid, message = '0x' } = {}) {
    if (!oapp) throw new LayerZeroError('MISSING_INPUT', 'oapp address is required')
    if (!srcEid) throw new LayerZeroError('MISSING_INPUT', 'srcEid is required')
    if (!sender) throw new LayerZeroError('MISSING_INPUT', 'sender (bytes32) is required')
    if (!nonce) throw new LayerZeroError('MISSING_INPUT', 'nonce is required')
    if (!guid) throw new LayerZeroError('MISSING_INPUT', 'guid is required')

    return this.#call(
      this.endpoint,
      'function clear(address, (uint32,bytes32,uint64), bytes32, bytes)',
      [oapp, [srcEid.toString(), sender, nonce.toString()], guid, message],
    )
  }

  /**
   * Skip a message nonce to unblock an ordered channel.
   *
   * Only callable by the OApp owner. Advances the nonce past
   * the blocked message without executing it.
   */
  async skipMessage({ oapp, srcEid, sender, nonce } = {}) {
    if (!oapp) throw new LayerZeroError('MISSING_INPUT', 'oapp address is required')
    if (!srcEid) throw new LayerZeroError('MISSING_INPUT', 'srcEid is required')
    if (!sender) throw new LayerZeroError('MISSING_INPUT', 'sender (bytes32) is required')
    if (!nonce) throw new LayerZeroError('MISSING_INPUT', 'nonce is required')

    return this.#call(
      this.endpoint,
      'function skip(address _oapp, uint32 _srcEid, bytes32 _sender, uint64 _nonce)',
      [oapp, srcEid.toString(), sender, nonce.toString()],
    )
  }

  // ── Read operations ───────────────────────────────────────────

  /**
   * Read DVN or executor configuration for a pathway.
   */
  async getConfig({ oapp, dstEid, configType, libAddress } = {}) {
    if (!oapp) throw new LayerZeroError('MISSING_INPUT', 'oapp address is required')
    if (!dstEid) throw new LayerZeroError('MISSING_INPUT', 'dstEid is required')
    if (!configType)
      throw new LayerZeroError('MISSING_INPUT', 'configType is required (dvn, executor)')

    const configTypeId = configType === 'executor' ? '1' : '2' // 1 = executor, 2 = ULN/DVN

    const lib = libAddress || (await this.#getDefaultSendLibrary(dstEid))

    return this.#read(
      this.endpoint,
      'function getConfig(address _oapp, address _lib, uint32 _eid, uint32 _configType) view returns (bytes config)',
      [oapp, lib, dstEid.toString(), configTypeId],
    )
  }

  /**
   * Read the trusted peer for a pathway.
   */
  async getPeers({ oapp, dstEid } = {}) {
    if (!oapp) throw new LayerZeroError('MISSING_INPUT', 'oapp address is required')
    if (!dstEid) throw new LayerZeroError('MISSING_INPUT', 'dstEid is required')

    return this.#read(oapp, 'function peers(uint32 _eid) view returns (bytes32)', [
      dstEid.toString(),
    ])
  }

  /**
   * Read inbound and outbound nonces for a pathway.
   *
   * For outbound: oapp is the sender, dstEid + receiver identify
   * the remote endpoint.
   * For inbound: oapp is the receiver, srcEid + sender identify
   * the remote endpoint.
   */
  async getNonce({ oapp, dstEid, receiver, srcEid, sender } = {}) {
    if (!oapp) throw new LayerZeroError('MISSING_INPUT', 'oapp address is required')

    const results = {}

    if (srcEid && sender) {
      const inbound = await this.#read(
        this.endpoint,
        'function inboundNonce(address _receiver, uint32 _srcEid, bytes32 _sender) view returns (uint64)',
        [oapp, srcEid.toString(), sender],
      )
      results.inboundNonce = inbound.result || inbound
    }

    if (dstEid && receiver) {
      const outbound = await this.#read(
        this.endpoint,
        'function outboundNonce(address _sender, uint32 _dstEid, bytes32 _receiver) view returns (uint64)',
        [oapp, dstEid.toString(), receiver],
      )
      results.outboundNonce = outbound.result || outbound
    }

    return results
  }

  /**
   * Get endpoint info for the current network.
   */
  async getEndpoint() {
    const eid = await this.#read(this.endpoint, 'function eid() view returns (uint32)', [])

    return {
      address: this.endpoint,
      eid: this.eid,
      eidFromContract: eid.result || eid,
      network: this.network,
      networkByEid: NETWORK_BY_EID,
    }
  }

  // ── Private helpers ───────────────────────────────────────────

  /**
   * Resolve options from JSON or hex string.
   */
  #resolveOptions(options) {
    if (!options) {
      // Default: 200k gas for lzReceive
      return encodeOptions({ gasLimit: 200000 })
    }
    if (typeof options === 'string' && options.startsWith('0x')) {
      return options
    }
    if (typeof options === 'string') {
      try {
        const parsed = JSON.parse(options)
        return encodeOptions(parsed)
      } catch {
        throw new LayerZeroError('INVALID_INPUT', `Cannot parse options: ${options}`)
      }
    }
    if (typeof options === 'object') {
      return encodeOptions(options)
    }
    throw new LayerZeroError('INVALID_INPUT', `Invalid options type: ${typeof options}`)
  }

  /**
   * Get the default send library for a destination endpoint.
   */
  async #getDefaultSendLibrary(dstEid) {
    const result = await this.#read(
      this.endpoint,
      'function defaultSendLibrary(uint32 _eid) view returns (address)',
      [dstEid.toString()],
    )
    return result.result || result
  }
}
