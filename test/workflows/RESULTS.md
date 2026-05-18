# E2E Test Results

> Last verified: 2026-05-18 -- UNVERIFIED (0/8 verified)

The E2E workflow exists and has been hand-traced against the
LayerZero V2 contract surface, but has not been executed end-to-end
against a deployed OFT pathway. The matrix below tracks the
intended results; statuses will be filled in after the next
verified run.

The supplemental bash harness (`layerzero-bridge-e2e.sh`) exercises
read-only commands against the public LZ V2 endpoint on Ethereum
Sepolia and passes — see "Standalone bridge harness" below.

## Prerequisites

| Resource                       | Env var / secret                                | Source                                                       |
| ------------------------------ | ----------------------------------------------- | ------------------------------------------------------------ |
| Bridge signer key (writes)     | `W3_BRIDGE_KEY` on the runner                   | Provisioned out-of-band; must hold gas on the source chain   |
| Source-chain RPC URL           | `W3_CHAIN_RPC_ETHEREUM_SEPOLIA` on the bridge   | Alchemy, Infura, or any Sepolia RPC                          |
| Destination-chain RPC URL      | `W3_CHAIN_RPC_ARBITRUM_SEPOLIA` on the bridge   | Alchemy, Infura, or any Arbitrum Sepolia RPC                 |
| OFT contract address (source)  | `secrets.TESTNET_OFT`                           | Deployed via LayerZero OFT factory or the project's own deploy |
| OFT contract address (dest)    | `secrets.TESTNET_OFT_ARBITRUM`                  | Paired OFT on Arbitrum Sepolia                               |
| Recipient address (dest)       | `secrets.TESTNET_RECIPIENT`                     | Any EOA on the destination chain                             |
| Test tokens on source OFT      | n/a                                             | Mint via the OFT's mint function, or transfer from deployer  |
| Gas on source chain            | n/a                                             | Sepolia faucet (https://www.alchemy.com/faucets/ethereum-sepolia) |
| Gas on destination chain       | n/a                                             | Arbitrum Sepolia faucet                                      |

The secret names (`TESTNET_OFT`, `TESTNET_RECIPIENT`, etc.) are
illustrative — name your repository secrets whatever you like. The
fixed contract is the action-input names (`oapp`, `to`, `dst-eid`)
on the left side of `with:`.

## Results

| #   | Step                       | Command              | Status     | Notes                                  |
| --- | -------------------------- | -------------------- | ---------- | -------------------------------------- |
| 1   | Get endpoint metadata      | `get-endpoint`       | UNVERIFIED | Expect EID 40161 on ethereum-sepolia   |
| 2   | Read trusted peer          | `get-peers`          | UNVERIFIED | Returns bytes32 peer address           |
| 3   | Read inbound/outbound nonces | `get-nonce`        | UNVERIFIED | Returns `{inboundNonce, outboundNonce}` |
| 4   | Read DVN config            | `get-config`         | UNVERIFIED | DVN config bytes for pathway           |
| 5   | Quote OFT transfer fee     | `quote-oft`          | UNVERIFIED | Returns `{nativeFee, lzTokenFee}`      |
| 6   | Send OFT cross-chain       | `send-oft`           | UNVERIFIED | Returns receipt with `guid`, `nonce`   |
| 7   | Check message status       | `get-message-status` | UNVERIFIED | Non-zero hash = delivered              |
| 8   | Wait for delivery          | `wait-for-message`   | UNVERIFIED | `{delivered: true}` on success         |

**Summary: 0/8 verified.**

## Skipped Commands

| Command          | Reason                                                                |
| ---------------- | --------------------------------------------------------------------- |
| `retry-message`  | Requires a stuck pathway with a known failed `payload-hash`           |
| `clear-message`  | Requires a stored payload to clear; exercised when a real failure hits |
| `skip-message`   | Requires owner-only access on the OApp and a stuck ordered channel    |

These three are recovery commands that only fire when an actual
message gets stuck on the destination. They are exercised manually
against the affected OApp when a real failure occurs, not as part
of the happy-path E2E.

## Standalone bridge harness

A bash harness at `test/workflows/layerzero-bridge-e2e.sh`
exercises the read-only commands (`get-endpoint`, `get-nonce`)
directly against the public LayerZero V2 endpoint contract on
Ethereum Sepolia without needing a deployed OFT or a workflow
runner. This is the fastest sanity check while iterating on the
client.

```bash
W3_CLI=/path/to/w3 ./test/workflows/layerzero-bridge-e2e.sh
```

## How to run

```bash
# Configure the W3 runner with bridge access to Sepolia + Arbitrum Sepolia
export W3_BRIDGE_KEY=...
export W3_CHAIN_RPC_ETHEREUM_SEPOLIA=...
export W3_CHAIN_RPC_ARBITRUM_SEPOLIA=...

# Configure repository secrets for the OFT pathway
gh secret set TESTNET_OFT --body "0xYourOFTOnSepolia"
gh secret set TESTNET_OFT_ARBITRUM --body "0xPairedOFTOnArbitrumSepolia"
gh secret set TESTNET_RECIPIENT --body "0xYourRecipient"

# Run
w3 workflow test --execute test/workflows/e2e.yaml
```
