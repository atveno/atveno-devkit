# Every Node and Foundry command runs in a pinned container: the host needs only
# Docker, git and make. The repository is bind-mounted at /repo; node_modules
# and the npm cache live in named volumes so installs do not touch the host. So
# does Hardhat's compiler cache: solc's WebAssembly build is a CommonJS file and
# does not load from inside this ES module repository.

NODE_VERSION := 24.21.0
NODE_IMAGE := node:$(NODE_VERSION)-bookworm-slim

PREFIX := atveno-devkit
NODE_MODULES_VOLUME := $(PREFIX)-node-modules
NPM_CACHE_VOLUME := $(PREFIX)-npm-cache
HARDHAT_CACHE_VOLUME := $(PREFIX)-hardhat-cache

# Foundry v1.11.0, pinned by the digest of its image index. It runs as amd64
# because solc 0.8.24 has no official linux-arm64 build.
FOUNDRY_IMAGE := ghcr.io/foundry-rs/foundry:v1.11.0@sha256:73cea6c040a2389ba81024b192450226be495638e390d3aa1a943c69b4d94610
FOUNDRY_PLATFORM := linux/amd64

# Local chain: `make chain` publishes it on the host's loopback only. The ones
# that `make test-chain` starts have their own names and publish no port, so all
# can run at the same time.
CHAIN_PORT := 18546
CHAIN_CONTAINER := $(PREFIX)-chain
# First development key that anvil publishes. Worthless outside a local chain.
ANVIL_DEV_KEY := 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80

# Arguments for `make npm`, for example: make npm ARGS="ls viem"
ARGS ?=

# $(call node_run,<extra docker run flags>) runs one command in the Node image.
# The container is named after the make target and removed when it exits;
# --init forwards Ctrl-C so an interrupted run does not leave it behind.
node_run = docker run --rm --init --name $(PREFIX)-$@ \
	-v "$(CURDIR)":/repo \
	-v $(NODE_MODULES_VOLUME):/repo/node_modules \
	-v $(NPM_CACHE_VOLUME):/root/.npm \
	-v $(HARDHAT_CACHE_VOLUME):/root/.cache/hardhat-nodejs \
	-w /repo -e CI=true $(1) $(NODE_IMAGE)

# $(call foundry_run,<project directory>,<extra docker run flags>) runs one
# command, given as a single string, in the Foundry image as the calling user.
# HOME is in .cache/ so that the solc download survives between runs.
foundry_run = docker run --rm --init --name $(PREFIX)-$@ \
	--platform $(FOUNDRY_PLATFORM) --user "$$(id -u):$$(id -g)" \
	-v "$(CURDIR)":/repo -w /repo/$(1) -e HOME=/repo/.cache/home \
	$(2) $(FOUNDRY_IMAGE)

# $(call start_chain,<container name>,<extra docker run flags>,<extra anvil
# flags>) starts anvil in the background and waits until it answers.
start_chain = docker run -d --rm --init --name $(1) \
	--platform $(FOUNDRY_PLATFORM) $(2) \
	-v "$(CURDIR)/tools/local-chain":/chain:ro $(FOUNDRY_IMAGE) \
	"exec anvil --host 0.0.0.0 --hardfork london --init /chain/genesis.json $(3)" >/dev/null; \
	for i in $$(seq 1 60); do \
		if docker exec $(1) cast chain-id >/dev/null 2>&1; then break; fi; \
		if [ $$i = 60 ]; then docker logs $(1); docker stop $(1); exit 1; fi; \
		sleep 0.5; \
	done

# Targets share the node_modules volume, so never run them in parallel.
.NOTPARALLEL:

.DEFAULT_GOAL := help

.PHONY: help install lock deps lint format typecheck test test-live foundry-check foundry-fmt hardhat-build hardhat-check chain chain-stop test-chain test-chain-foundry test-chain-hardhat test-chain-confirmations check npm shell clean

help: ## List the targets.
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN { FS = ":.*## " } { printf "  %-25s %s\n", $$1, $$2 }'

install: ## Install dependencies exactly as locked (npm ci).
	$(call node_run) npm ci

deps: ## Check out the pinned Solidity dependencies (git submodules).
	git submodule update --init --depth 1
	@rev=$$(git -C templates/foundry/lib/forge-std rev-parse HEAD); \
	grep -q "\"rev\": \"$$rev\"" templates/foundry/foundry.lock || \
		{ echo "forge-std is at $$rev, which foundry.lock does not name"; exit 1; }

# The Hardhat template has its own lockfile for copies of it; npm does not use
# it inside this repository.
lock: ## Update the lockfiles after editing a package.json.
	$(call node_run) npm install --package-lock-only
	$(call node_run) npm install --package-lock-only --no-workspaces --prefix templates/hardhat

# Type-aware linting and tsc read the contract types that Hardhat generates.
lint typecheck: hardhat-build

lint: ## ESLint (type-aware) and Prettier check.
	$(call node_run) npm run lint

format: ## Rewrite files with Prettier.
	$(call node_run) npm run format

typecheck: ## TypeScript type check of every workspace.
	$(call node_run) npm run typecheck

test: ## Unit tests. Tests that read the public RPC are skipped.
	$(call node_run) npm test

test-live: ## Opt-in tests that read the public test network RPC (read-only).
	$(call node_run) npm run test:live

foundry-check: ## Format check, build and tests of the Foundry template.
	$(call foundry_run,templates/foundry) "forge fmt --check && forge build && forge test"

foundry-fmt: ## Format the Foundry template.
	$(call foundry_run,templates/foundry) "forge fmt"

hardhat-build: ## Compile the Hardhat template, which also generates its types.
	$(call node_run) npm run build -w templates/hardhat

hardhat-check: hardhat-build ## Tests of the Hardhat template, and its deployment script on a simulated chain.
	$(call node_run) sh -c "npm test -w templates/hardhat && npm run deploy -w templates/hardhat"

chain: ## Start a local London chain with the predeploys on 127.0.0.1:18546.
	@set -e; $(call start_chain,$(CHAIN_CONTAINER),-p 127.0.0.1:$(CHAIN_PORT):8545); \
	echo "Local chain (London, chain id 31337): http://127.0.0.1:$(CHAIN_PORT)"; \
	echo "Stop it with: make chain-stop"

chain-stop: ## Stop the chain started by make chain.
	docker stop $(CHAIN_CONTAINER)

# Each smoke test has its own chain and mock explorer, and the containers that
# use them join the chain container's network: anvil is on 127.0.0.1:8545, the
# explorer on 127.0.0.1:4000. The tools download compilers and packages, so the
# network cannot be closed; the public explorer and verification services point
# to the loopback instead, so that a mistake cannot send source code there.
NO_PUBLIC_VERIFIERS := --add-host scan.atveno.ai:127.0.0.1 \
	--add-host sourcify.dev:127.0.0.1 --add-host api.etherscan.io:127.0.0.1

# $(call start_smoke,<name>,<extra anvil flags>) begins a smoke test's recipe:
# an empty .cache/smoke/<name> for the results, the chain and the explorer.
start_smoke = set -e; rm -rf .cache/smoke/$(1); mkdir -p .cache/smoke/$(1); \
	trap 'docker stop -t 2 $(PREFIX)-$@-explorer $(PREFIX)-$@-anvil >/dev/null 2>&1' EXIT; \
	$(call start_chain,$(PREFIX)-$@-anvil,$(NO_PUBLIC_VERIFIERS),$(2)); \
	docker run -d --rm --init --name $(PREFIX)-$@-explorer $(smoke_network) \
		-v "$(CURDIR)/tools/smoke":/smoke:ro $(NODE_IMAGE) \
		node /smoke/mock-explorer.ts >/dev/null

smoke_network = --network container:$(PREFIX)-$@-anvil
smoke_flags = $(smoke_network) -e SMOKE_DEPLOYER_KEY=$(ANVIL_DEV_KEY) \
	-e SMOKE_INITIAL_NUMBER=42 -e SMOKE_EXPLORER_URL=http://127.0.0.1:4000

# $(call check_smoke,<name>,<test files>) ends it: checks the results.
check_smoke = docker logs $(PREFIX)-$@-explorer > .cache/smoke/$(1)/verification.jsonl; \
	$(call node_run,$(smoke_network)) npm run test:chain -- $(2)

test-chain: test-chain-foundry test-chain-hardhat test-chain-confirmations ## Everything that needs a local chain.

test-chain-foundry: ## Copy the Foundry template, build, test, deploy and verify it. Also tests the chain itself.
	@$(call start_smoke,foundry); \
	$(call foundry_run,,$(smoke_flags)) "tools/smoke/foundry.sh"; \
	$(call check_smoke,foundry,test/local-chain.chain.test.ts test/foundry-template.chain.test.ts)

# `hardhat verify` refuses 31337, the local chain's usual id.
test-chain-hardhat: ## Copy the Hardhat template, build, test, deploy and verify it.
	@$(call start_smoke,hardhat,--chain-id 31338); \
	$(call node_run,$(smoke_flags) -e SMOKE_CHAIN_ID=31338) tools/smoke/hardhat.sh; \
	$(call check_smoke,hardhat,test/hardhat-template.chain.test.ts)

# This chain has no network, so that nothing its tests send can leave it. They
# all change the same chain, so the test files take turns.
test-chain-confirmations: ## Test the confirmation library against a node.
	@set -e; trap 'docker stop -t 2 $(PREFIX)-$@-anvil >/dev/null 2>&1' EXIT; \
	$(call start_chain,$(PREFIX)-$@-anvil,--network none,--no-mining); \
	$(call node_run,$(smoke_network)) npm run test:chain -- --no-file-parallelism \
		packages/confirmations/test/*.chain.test.ts

check: deps install lint typecheck test foundry-check hardhat-check test-chain ## Every check of the repository, from a clean install.

npm: ## Run npm with ARGS in the container.
	$(call node_run) npm $(ARGS)

shell: ## Interactive shell in the Node container.
	$(call node_run,-it) bash

clean: ## Remove the node_modules, npm and Hardhat cache volumes.
	-docker volume rm $(NODE_MODULES_VOLUME) $(NPM_CACHE_VOLUME) $(HARDHAT_CACHE_VOLUME)
