# LayerZero V2 Action Reference

## Inputs

All commands require `command` and `network`. Other inputs depend on the command.

| Input          | Type    | Required by     | Description                           |
| -------------- | ------- | --------------- | ------------------------------------- |
| `command`      | string  | all             | Operation to perform                  |
| `network`      | string  | all             | Source blockchain network             |
| `oapp`         | address | most            | OApp or OFT contract address          |
| `dst-eid`      | number  | sends, reads    | Destination endpoint ID               |
| `to`           | address | send-oft        | Recipient on destination chain        |
| `amount`       | string  | send-oft        | Token amount in base units            |
| `min-amount`   | string  | send-oft        | Minimum receive (slippage protection) |
| `message`      | bytes   | send            | Encoded message payload               |
| `options`      | string  | sends           | Gas/value options (JSON or hex)       |
| `receiver`     | bytes32 | send            | Receiver on destination (bytes32)     |
| `compose-msg`  | bytes   | send-oft        | Compose message for lzCompose         |
| `src-eid`      | number  | recovery, nonce | Source endpoint ID                    |
| `sender`       | bytes32 | recovery, nonce | Sender address (bytes32)              |
| `nonce`        | number  | recovery        | Message nonce                         |
| `guid`         | bytes32 | tracking        | Message GUID                          |
| `payload-hash` | bytes32 | retry, clear    | Failed message payload hash           |
| `extra-data`   | bytes   | retry           | Additional retry data                 |
| `timeout`      | number  | wait            | Seconds to wait (default: 300)        |
| `config-type`  | string  | get-config      | `dvn` or `executor`                   |
| `lib-address`  | address | get-config      | Message library address               |

## Output

All commands return a single `result` output as JSON.

Write operations include:

```json
{
  "ok": true,
  "from": "0x...",
  "txHash": "0x...",
  "blockNumber": "123",
  "gasUsed": "21000",
  "status": "success",
  "logs": "[...]"
}
```

## Endpoint IDs

LayerZero uses endpoint IDs instead of chain IDs. Convention: 30xxx = mainnet, 40xxx = testnet.

| Network   | EID   | Network          | EID   |
| --------- | ----- | ---------------- | ----- |
| ethereum  | 30101 | ethereum-sepolia | 40161 |
| polygon   | 30109 | arbitrum-sepolia | 40231 |
| arbitrum  | 30110 | optimism-sepolia | 40232 |
| optimism  | 30111 | base-sepolia     | 40245 |
| base      | 30184 | avalanche-fuji   | 40106 |
| avalanche | 30106 |                  |       |
| bnb       | 30102 |                  |       |
| scroll    | 30214 |                  |       |
| linea     | 30183 |                  |       |
| mantle    | 30181 |                  |       |
| zksync    | 30165 |                  |       |

## Options encoding

The `options` input controls gas and native value on the destination chain. Pass as JSON — the action encodes it to LayerZero's packed bytes format:

```yaml
options: '{"gasLimit": 200000}'                    # gas only
options: '{"gasLimit": 200000, "value": "1000"}'   # gas + native drop
```

Or pass pre-encoded hex: `options: '0x00030100110100000000000000000000000000030d40'`

Default when omitted: 200,000 gas for lzReceive, no native value.

## Commands

### OFT transfers

#### `quote-oft`

Estimate the fee for an OFT cross-chain transfer.

#### `send-oft`

Quote + transfer OFT tokens cross-chain. Auto-quotes fees.

```yaml
- id: bridge
  uses: w3-io/w3-layerzero-action@v1
  with:
    command: send-oft
    network: ethereum
    oapp: '0xYourOFT...'
    dst-eid: '30110'
    to: '0xRecipient...'
    amount: '1000000000000000000'
    min-amount: '990000000000000000'
    options: '{"gasLimit": 200000}'
```

### Recovery

#### `get-message-status`

Check if a message was delivered on the destination chain. Returns the inbound payload hash — non-zero means delivered.

#### `wait-for-message`

Poll until a message is delivered or timeout expires. Returns `{delivered: true}` or `{delivered: false, timedOut: true}`.

```yaml
- uses: w3-io/w3-layerzero-action@v1
  with:
    command: wait-for-message
    network: arbitrum
    src-eid: '30101'
    sender: '0x000000000000000000000000YourOApp...'
    nonce: '1'
    timeout: '300'
```

#### `retry-message`

Retry a failed `lzReceive`. When the receive callback reverts, the payload is stored for manual retry.

#### `clear-message`

Clear a stored payload to unblock an ordered nonce channel without executing it.

#### `skip-message`

Skip a message nonce to unblock an ordered channel. Only callable by the OApp owner.

### Read operations

#### `get-config`

Read DVN or executor configuration for a pathway.

```yaml
- uses: w3-io/w3-layerzero-action@v1
  with:
    command: get-config
    network: ethereum
    oapp: '0xYourOApp...'
    dst-eid: '30110'
    config-type: dvn
```

#### `get-peers`

Read the trusted peer (bytes32 address) for a destination chain.

#### `get-nonce`

Read inbound and outbound message nonces for a pathway. Useful for detecting stuck channels.

#### `get-endpoint`

Get endpoint address, EID, and network mapping for the current chain.

## Error codes

| Code                   | Meaning                              |
| ---------------------- | ------------------------------------ |
| `MISSING_INPUT`        | A required input was not provided    |
| `INVALID_INPUT`        | An input value is malformed          |
| `UNSUPPORTED_NETWORK`  | Network not in the endpoint ID table |
| `PROVIDER_ERROR`       | RPC communication failed             |
| `REVERTED`             | On-chain transaction reverted        |
| `BRIDGE_NOT_AVAILABLE` | W3 bridge is not reachable           |

## Design: why no generic OApp send

LayerZero's `_lzSend` is an **internal** OApp function. No production OApp exposes it publicly — every OApp wraps it with custom business logic (access control, fee collection, payload formatting). There is no standard public `lzSend` interface to call.

OFT is the exception: it defines a standard `send()` function with a well-known signature. That's why `send-oft` and `quote-oft` exist as first-class commands.

For custom OApps, use the W3 bridge's `call-contract` directly to invoke the OApp's specific send function (e.g., `sendMessage`, `bridge`, `transfer`).
