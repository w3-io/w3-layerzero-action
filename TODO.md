# LayerZero Action — Known Gaps & Follow-Ups

## v1 polish (current)

- [ ] Verify E2E workflow against a real OFT pathway and fill in
      `test/workflows/RESULTS.md` statuses. Today all 8 steps are
      `UNVERIFIED`.
- [ ] Add a one-time `scripts/deploy-test-oft.mjs` to spin up the
      paired OFT contracts on Sepolia + Arbitrum Sepolia so anyone
      can reproduce the E2E without hunting for a deployed pair.

## Coverage gaps

- [ ] Recovery commands (`retry-message`, `clear-message`,
      `skip-message`) are untested. They require a stuck pathway
      with a known failed `payload-hash`. Capture a real failure
      from a customer pathway and add a dedicated test workflow.
- [ ] `get-message-status` and `wait-for-message` have not been
      exercised end-to-end. They rely on the destination-side
      `EndpointV2.inboundPayloadHash` mapping; verify the read
      against a confirmed-delivered message.
- [ ] `compose-msg` path on `send-oft` is wired but not tested.

## Network coverage

- [ ] Only Ethereum Sepolia and Arbitrum Sepolia are exercised in
      the standalone harness. The endpoint table claims 16
      networks — at minimum sanity-check `get-endpoint` on each.
- [ ] LayerZero adds new chains regularly. Build a CI job that
      diffs the action's endpoint table against the LayerZero V2
      deployments index and opens an issue when they drift.

## Custom OApp surface

- [ ] Generic OApp `quote-send` / `send` are intentionally omitted
      (every OApp wraps `_lzSend` privately). Document the
      bridge `call-contract` pattern for custom OApps in
      `docs/guide.md` so workflow authors don't reinvent it.

## Documentation

- [ ] Add `content/integrations/layerzero.md` to `w3-mcp` with the
      brief orientation pattern.
- [ ] Register all 11 commands in `w3-mcp/registry.yaml`.
- [ ] Worked example: an end-to-end OFT migration workflow
      (snapshot balances on source, bridge in batches, verify on
      destination) in `docs/guide.md`.

## Tests

- [ ] Live integration test (`test/live.test.js`) gated on
      `W3_BRIDGE_URL` and `TESTNET_OFT` env vars, following the
      pattern from `w3-bitgo-action/test/live.test.js`.
- [ ] Gated CI workflow (`.github/workflows/test.yml`) that runs
      the E2E against the standing test pathway when
      `vars.LAYERZERO_E2E_ENABLED == 'true'`.
