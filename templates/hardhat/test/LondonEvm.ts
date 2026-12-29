// Fails when the project is raised above London, which would hide instructions
// that Atveno rejects or make the compiler emit them.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { artifacts, config, network } from "hardhat";

describe("London EVM", () => {
  for (const name of ["default", "node"]) {
    it(`is what the simulated network "${name}" runs`, async () => {
      const { viem } = await network.create(name);
      const publicClient = await viem.getPublicClient();

      // PUSH1 1, PUSH1 0, MSTORE8, PUSH1 1, PUSH1 0, RETURN: returns 0x01.
      const london = await publicClient.call({
        data: "0x600160005360016000f3",
      });
      assert.equal(london.data, "0x01");

      // The same with PUSH0 in place of PUSH1 0.
      await assert.rejects(
        publicClient.call({ data: "0x60015f5360015ff3" }),
        /invalid opcode/,
      );
    });
  }

  it("is the compiler's target in every build profile", () => {
    const profiles = Object.entries(config.solidity.profiles);
    assert.ok(profiles.length > 0);
    for (const [profile, { compilers, overrides }] of profiles) {
      for (const compiler of [...compilers, ...Object.values(overrides)]) {
        const settings = compiler.settings as { evmVersion?: unknown };
        assert.equal(settings.evmVersion, "london", profile);
      }
    }
  });

  it("is what the sample contract was compiled for", async () => {
    const id = await artifacts.getBuildInfoId("Counter");
    assert.ok(id !== undefined);
    const path = await artifacts.getBuildInfoPath(id);
    assert.ok(path !== undefined);
    const { default: buildInfo } = (await import(path, {
      with: { type: "json" },
    })) as { default: { input: { settings: { evmVersion?: string } } } };
    assert.equal(buildInfo.input.settings.evmVersion, "london");
  });
});
