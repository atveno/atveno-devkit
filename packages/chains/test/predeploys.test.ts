import { getAddress, isHex } from "viem";
import { describe, expect, it } from "vitest";
import { atvenoTestnetPredeploys } from "../src/index.ts";

const entries = Object.entries(atvenoTestnetPredeploys);

describe("atvenoTestnetPredeploys", () => {
  it("lists the four contracts of the test network genesis", () => {
    expect(
      Object.fromEntries(entries.map(([key, value]) => [key, value.address])),
    ).toEqual({
      create2Deployer: "0x4e59b44847b379578588920cA78FbF26c0B4956C",
      multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11",
      safeSingletonFactory: "0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7",
      createX: "0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed",
    });
  });

  it.each(entries)("%s has a checksummed address", (_, predeploy) => {
    expect(getAddress(predeploy.address)).toBe(predeploy.address);
  });

  it.each(entries)("%s has a 32-byte code hash", (_, predeploy) => {
    expect(isHex(predeploy.codeHash, { strict: true })).toBe(true);
    expect(predeploy.codeHash).toHaveLength(66);
  });

  it.each(entries)("%s exists from genesis", (_, predeploy) => {
    expect(predeploy.blockCreated).toBe(0);
  });

  it("has no duplicate addresses", () => {
    const addresses = entries.map(([, value]) => value.address.toLowerCase());
    expect(new Set(addresses).size).toBe(addresses.length);
  });
});
