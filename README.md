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

## Bridge integration

All on-chain operations go through the W3 bridge. No private keys enter the action container. Send operations auto-quote fees before sending — no manual fee threading required.

## Development

```bash
npm ci
npm run all    # format, lint, test, build
```
