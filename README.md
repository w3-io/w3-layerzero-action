# W3 LayerZero V2 Action

Cross-chain messaging via LayerZero V2 for W3 workflows. OFT transfers, message tracking, automated retry, and configuration reads across 16 networks.

## Quick start

```yaml
# Transfer OFT tokens from Ethereum to Arbitrum
- id: bridge
  uses: w3-io/w3-layerzero-action@v1
  with:
    command: send-oft
    network: ethereum
    oapp: '0xYourOFT...'
    dst-eid: '30110'
    to: '0xRecipient...'
    amount: '1000000'

# Wait for delivery on Arbitrum
- uses: w3-io/w3-layerzero-action@v1
  with:
    command: wait-for-message
    network: arbitrum
    src-eid: '30101'
    sender: '${{ fromJSON(steps.bridge.outputs.result).from }}'
    nonce: '1'
    timeout: '300'
```

## Commands

11 commands across 3 categories:

| Category | Commands |
| --- | --- |
| OFT | `quote-oft`, `send-oft` |
| Recovery | `get-message-status`, `wait-for-message`, `retry-message`, `clear-message`, `skip-message` |
| Read | `get-config`, `get-peers`, `get-nonce`, `get-endpoint` |

Generic OApp `quote-send` / `send` are intentionally omitted — every OApp wraps `_lzSend` with custom business logic, so there is no standard public interface to call. Use the bridge's `call-contract` directly for custom OApp send functions.

See [docs/guide.md](docs/guide.md) for per-command reference.

## Networks

**Mainnet:** Ethereum, Polygon, Arbitrum, Optimism, Base, Avalanche, BNB, Scroll, Linea, Mantle, zkSync.

**Testnet:** Ethereum Sepolia, Arbitrum Sepolia, Optimism Sepolia, Base Sepolia, Avalanche Fuji.

## Authentication

LayerZero is a smart-contract protocol — there is no API key. The
action authenticates to chains via the W3 bridge, which signs every
transaction with the `W3_BRIDGE_KEY` configured on the runner. No
private keys are ever passed to the action container.

The fixed contract is the action-input names (`network`, `oapp`,
`dst-eid`, etc.) and the bridge's `W3_BRIDGE_KEY` env var. The names
you choose for repository secrets (`MAINNET_SIGNER_KEY`,
`TESTNET_SIGNER_KEY`, anything else) are illustrative — wire them
through to the bridge with whatever names suit your workflow.

| Resource              | Source                                           |
| --------------------- | ------------------------------------------------ |
| Bridge signer key     | Provisioned out-of-band on the W3 runner         |
| Endpoint addresses    | Hardcoded per network in the action (LZ V2)      |
| OFT / OApp address    | Per-call input (`oapp`); must be deployed on the source chain |
| Destination endpoint  | Per-call input (`dst-eid`); 30xxx mainnet, 40xxx testnet |
| Source chain RPC URL  | `W3_CHAIN_RPC_<NETWORK>` env var on the bridge   |

Three things the workflow author supplies per call:

1. `network` — source chain (e.g. `ethereum`, `arbitrum-sepolia`).
   Maps to the bridged RPC URL.
2. `oapp` — your OFT or OApp contract address on the source chain.
   The action does not deploy contracts.
3. `dst-eid` — LayerZero endpoint ID for the destination chain. See
   the [endpoint ID table](docs/guide.md#endpoint-ids).

Read commands (`get-endpoint`, `get-peers`, `get-nonce`,
`get-config`) work against a read-only bridge with no signer
configured. Write commands (`send-oft`, `retry-message`,
`clear-message`, `skip-message`) require `W3_BRIDGE_KEY` to be set
on the runner and the signer to hold gas on the source chain.

## Bridge integration

All on-chain operations go through the W3 bridge. No private keys enter the action container. Send operations auto-quote fees before sending — no manual fee threading required.

## Development

```bash
npm ci
npm run all    # format, lint, test, build
```
