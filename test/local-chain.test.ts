// The local chain's genesis fixture must match the test network's predeploys.

import { readFileSync } from "node:fs";
import { atvenoTestnetPredeploys } from "@atveno/chains";
import { type Hex, keccak256 } from "viem";
import { describe, expect, it } from "vitest";

interface Genesis {
  config: Record<string, number>;
  alloc: Record<string, { balance: Hex; nonce: Hex; code: Hex }>;
}

const genesis = JSON.parse(
  readFileSync(
    new URL("../tools/local-chain/genesis.json", import.meta.url),
    "utf8",
  ),
) as Genesis;

describe("local chain genesis fixture", () => {
  it("allocates exactly the test network's predeploys", () => {
    expect(Object.keys(genesis.alloc).sort()).toEqual(
      Object.values(atvenoTestnetPredeploys)
        .map(({ address }) => address)
        .sort(),
    );
  });

  it.each(Object.entries(atvenoTestnetPredeploys))(
    "has the expected code for %s",
    (_, predeploy) => {
      const account = genesis.alloc[predeploy.address];
      expect(keccak256(account?.code ?? "0x")).toBe(predeploy.codeHash);
      expect(account?.balance).toBe("0x0");
    },
  );

  it("activates no fork after London", () => {
    expect(genesis.config.londonBlock).toBe(0);
    const names = Object.keys(genesis.config).join(" ");
    expect(names).not.toMatch(
      /shanghai|cancun|prague|osaka|merge|terminalTotalDifficulty/i,
    );
  });

  it("does not use the test network's chain id", () => {
    expect(genesis.config.chainId).toBe(31337);
  });
});
