#!/bin/bash
set -o errexit
set -o nounset
set -o pipefail

# End-to-end test: LayerZero action via standalone bridge server.
#
# Tests read operations against the public LayerZero V2 endpoint
# on Ethereum Sepolia. No OApp deployment needed.
#
# Requires:
#   - w3 CLI built (with bridge serve command)
#   - Node.js 24+
#   - Internet access (Sepolia RPC)
#
# Usage:
#   W3_CLI=/path/to/w3 ./test/workflows/layerzero-bridge-e2e.sh

W3_CLI="${W3_CLI:-../../protocol/target/debug/w3}"
# Default: W3_HTTP_PORT - 1 (matches bridge serve's own default)
BRIDGE_PORT="${BRIDGE_PORT:-$(( ${W3_HTTP_PORT:-8233} - 1 ))}"
SEPOLIA_RPC="${SEPOLIA_RPC:-https://eth-sepolia.g.alchemy.com/v2/0L3k1EjL5mpti6pqRUi1y}"

echo "=== LayerZero V2 Bridge E2E Test ==="
echo "  Bridge CLI: $W3_CLI"
echo "  Port: $BRIDGE_PORT"
echo "  RPC: ${SEPOLIA_RPC:0:50}..."
echo ""

# Start bridge server in background (read-only, no signer needed)
echo "[1/4] Starting bridge server..."
W3_CHAIN_RPC_ETHEREUM_SEPOLIA="$SEPOLIA_RPC" \
  "$W3_CLI" bridge serve --port "$BRIDGE_PORT" &
BRIDGE_PID=$!

sleep 2
if ! kill -0 "$BRIDGE_PID" 2>/dev/null; then
  echo "FAIL: Bridge server died on startup"
  exit 1
fi

if curl -sf "http://localhost:$BRIDGE_PORT/health" > /dev/null; then
  echo "  Bridge is healthy"
else
  echo "FAIL: Bridge health check failed"
  kill "$BRIDGE_PID" 2>/dev/null || true
  exit 1
fi

cleanup() {
  echo ""
  echo "Stopping bridge server (PID $BRIDGE_PID)..."
  kill "$BRIDGE_PID" 2>/dev/null || true
  wait "$BRIDGE_PID" 2>/dev/null || true
}
trap cleanup EXIT

# Test 1: get-endpoint (reads EID from the LZ V2 endpoint contract)
echo ""
echo "[2/4] Testing get-endpoint..."
RESULT=$(W3_BRIDGE_URL="http://localhost:$BRIDGE_PORT" \
  INPUT_COMMAND=get-endpoint \
  INPUT_NETWORK=ethereum-sepolia \
  node dist/index.js 2>&1 || true)

if echo "$RESULT" | grep -q "40161"; then
  echo "  PASS: Got Sepolia endpoint ID 40161"
else
  echo "  FAIL: Expected endpoint ID 40161"
  echo "  Output: $RESULT"
  exit 1
fi

# Test 2: get-endpoint verifies the testnet endpoint address
echo ""
echo "[3/4] Testing endpoint address..."
if echo "$RESULT" | grep -qi "6EDCE65403992e310A62460808c4b910D972f10f"; then
  echo "  PASS: Testnet endpoint address correct"
else
  echo "  FAIL: Expected testnet endpoint address"
  echo "  Output: $RESULT"
  exit 1
fi

# Test 3: get-nonce (reads outbound nonce — works without an OApp, returns 0)
echo ""
echo "[4/4] Testing get-nonce (outbound)..."
RESULT=$(W3_BRIDGE_URL="http://localhost:$BRIDGE_PORT" \
  INPUT_COMMAND=get-nonce \
  INPUT_NETWORK=ethereum-sepolia \
  INPUT_OAPP="0x6EDCE65403992e310A62460808c4b910D972f10f" \
  node dist/index.js 2>&1 || true)

if echo "$RESULT" | grep -q "outboundNonce"; then
  echo "  PASS: Got outbound nonce data"
else
  echo "  FAIL: Expected nonce data"
  echo "  Output: $RESULT"
  exit 1
fi

echo ""
echo "=== All E2E tests passed ==="
