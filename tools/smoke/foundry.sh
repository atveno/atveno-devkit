#!/bin/sh
# Uses the Foundry template the way its README tells a developer to: copy it,
# fill in .env, build, test, deploy to a local chain, verify the contract.
# Runs in the Foundry image, next to the local chain and the mock explorer (see
# test-chain-foundry in the Makefile). The results go to .cache/smoke/foundry,
# where test/foundry-template.chain.test.ts checks them.
set -eu

: "${SMOKE_DEPLOYER_KEY:?}" "${SMOKE_INITIAL_NUMBER:?}" "${SMOKE_EXPLORER_URL:?}"
results=/repo/.cache/smoke/foundry
project=$(mktemp -d)

echo "== copy"
# forge-std is a submodule here; its .git file points outside the copy.
tar -C /repo/templates/foundry -cf - --exclude=.git --exclude=./out \
	--exclude=./cache --exclude=./broadcast --exclude=./.env . |
	tar -C "$project" -xf -
cd "$project"

# Only the explorer's host changes, so that the template's API path is tested.
sed -e "s|^DEPLOYER_PRIVATE_KEY=.*|DEPLOYER_PRIVATE_KEY=$SMOKE_DEPLOYER_KEY|" \
	-e "s|^INITIAL_NUMBER=.*|INITIAL_NUMBER=$SMOKE_INITIAL_NUMBER|" \
	-e "s|^VERIFIER_URL=https://scan.atveno.ai/|VERIFIER_URL=$SMOKE_EXPLORER_URL/|" \
	.env.example >.env

echo "== build"
forge build
echo "== test"
forge test

echo "== deploy"
forge script script/Deploy.s.sol --rpc-url local --broadcast
broadcast=broadcast/Deploy.s.sol/31337/run-latest.json
cp "$broadcast" "$results/broadcast.json"

echo "== verify"
address=$(sed -n 's/^ *"contractAddress": "\(0x[0-9a-fA-F]\{40\}\)".*/\1/p' "$broadcast" | head -n 1)
forge verify-contract "$address" src/Counter.sol:Counter \
	--chain 20261117 \
	--verifier blockscout \
	--constructor-args "$(cast abi-encode 'constructor(uint256)' "$SMOKE_INITIAL_NUMBER")" \
	--watch
