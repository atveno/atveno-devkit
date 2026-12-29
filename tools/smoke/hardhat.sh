#!/bin/sh
# Uses the Hardhat template the way its README tells a developer to: copy it,
# fill in .env, install, build, test, deploy to a local chain, verify the
# contract. Runs in the Node image, next to the local chain and the mock
# explorer (see test-chain-hardhat in the Makefile). The results go to
# .cache/smoke/hardhat, where test/hardhat-template.chain.test.ts checks them.
set -eu

: "${SMOKE_DEPLOYER_KEY:?}" "${SMOKE_INITIAL_NUMBER:?}" "${SMOKE_EXPLORER_URL:?}"
: "${SMOKE_CHAIN_ID:?}"
results=/repo/.cache/smoke/hardhat
project=$(mktemp -d)

echo "== copy"
tar -C /repo/templates/hardhat -cf - --exclude=./node_modules \
	--exclude=./artifacts --exclude=./cache --exclude=./.env . |
	tar -C "$project" -xf -
cd "$project"

sed -e "s|^DEPLOYER_PRIVATE_KEY=.*|DEPLOYER_PRIVATE_KEY=$SMOKE_DEPLOYER_KEY|" \
	-e "s|^INITIAL_NUMBER=.*|INITIAL_NUMBER=$SMOKE_INITIAL_NUMBER|" \
	.env.example >.env

# Hardhat takes the explorer from the chain's descriptor. Only the chain id and
# the explorer's host change, so that the template's API path is tested.
sed -i -e "s|20261117: {|$SMOKE_CHAIN_ID: {|" \
	-e "s|https://scan.atveno.ai|$SMOKE_EXPLORER_URL|" hardhat.config.ts

echo "== install"
npm ci
echo "== build"
npm run build
echo "== test"
npm test
echo "== typecheck"
npm run typecheck

echo "== deploy"
npx hardhat run scripts/deploy.ts --network local >"$results/deploy.txt" ||
	{ cat "$results/deploy.txt"; exit 1; }
cat "$results/deploy.txt"

echo "== verify"
address=$(sed -n 's/^Counter: //p' "$results/deploy.txt")
npx hardhat verify --network local "$address" "$SMOKE_INITIAL_NUMBER"
