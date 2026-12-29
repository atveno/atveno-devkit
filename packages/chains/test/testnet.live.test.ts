// Reads the public test network. Opt-in: runs only with ATVENO_LIVE_TESTS=1
// (`make test-live`). Read-only, five requests in total, no retries.

import { createPublicClient, http, keccak256 } from "viem";
import { describe, expect, it } from "vitest";
import {
  ATVENO_TESTNET_CHAIN_ID,
  atvenoTestnet,
  atvenoTestnetPredeploys,
} from "../src/index.ts";

const live = process.env.ATVENO_LIVE_TESTS === "1";

describe.runIf(live)(
  "public test network (live, read-only)",
  { timeout: 30_000 },
  () => {
    const client = createPublicClient({
      chain: atvenoTestnet,
      transport: http(undefined, { retryCount: 0, timeout: 20_000 }),
    });

    it("answers eth_chainId with the test network's id", async () => {
      await expect(client.getChainId()).resolves.toBe(ATVENO_TESTNET_CHAIN_ID);
    });

    it.each(Object.entries(atvenoTestnetPredeploys))(
      "has the expected code for %s",
      async (_, predeploy) => {
        const code = await client.getCode({
          address: predeploy.address,
          blockTag: "latest",
        });
        expect(code).toMatch(/^0x[0-9a-f]+$/);
        expect(keccak256(code ?? "0x")).toBe(predeploy.codeHash);
      },
    );
  },
);
