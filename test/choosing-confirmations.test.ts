// The two tables in the guide to choosing a number of confirmations are
// computed. This computes them again.

import { readFileSync } from "node:fs";
import { ATVENO_TESTNET_BLOCK_TIME_MS } from "@atveno/chains";
import { describe, expect, it } from "vitest";

const guide = readFileSync(
  new URL(
    "../packages/confirmations/docs/choosing-confirmations.md",
    import.meta.url,
  ),
  "utf8",
);

/** The rows of the table that has a column with this title. */
function readTable(title: string): [confirmations: number, cells: string[]][] {
  const lines = guide.split("\n");
  const header = lines.findIndex((line) => line.includes(`| ${title} |`));
  const rows = lines.slice(header + 2);
  return rows.slice(0, rows.indexOf("")).map((row) => {
    const [confirmations, ...cells] = row
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    return [Number(confirmations), cells];
  });
}

const counts = [1, 3, 6, 12, 24, 48, 96];

describe("time to wait", () => {
  const table = readTable("On average");

  /**
   * The probability that `blocks` blocks take longer than `seconds`: that fewer
   * arrive, which is a Poisson distribution.
   */
  function takesLonger(blocks: number, seconds: number): number {
    const expected = (seconds * 1000) / ATVENO_TESTNET_BLOCK_TIME_MS;
    let term = Math.exp(-expected);
    let sum = 0;
    for (let i = 0; i < blocks; i += 1) {
      sum += term;
      term *= expected / (i + 1);
    }
    return sum;
  }

  function toSeconds(cell = ""): number {
    expect(cell).toMatch(/^\d+:\d\d$/);
    const [minutes, seconds] = cell.split(":").map(Number);
    return (minutes ?? 0) * 60 + (seconds ?? 0);
  }

  it("has every count", () => {
    expect(table.map(([confirmations]) => confirmations)).toEqual(counts);
  });

  it.each(table)("is right for %d", (confirmations, cells) => {
    const [average, ...limits] = cells.map(toSeconds);
    expect(average).toBe(
      Math.round((confirmations * ATVENO_TESTNET_BLOCK_TIME_MS) / 1000),
    );
    expect(limits).toHaveLength(2);
    for (const [index, probability] of [1 / 10, 1 / 1000].entries()) {
      const limit = limits[index] ?? 0;
      // The limit is rounded to a second.
      expect(takesLonger(confirmations, limit - 0.5)).toBeGreaterThan(
        probability,
      );
      expect(takesLonger(confirmations, limit + 0.5)).toBeLessThan(probability);
    }
  });
});

describe("risk of an attack", () => {
  const table = readTable("10% share");

  /**
   * The probability that an attacker with this share of the hash rate catches
   * up: M. Rosenfeld, "Analysis of hashrate-based double spending", 2014.
   */
  function attackSucceeds(confirmations: number, share: number): number {
    const honest = 1 - share;
    // The probability that the attacker has mined `mined` blocks by the time
    // the others have mined `confirmations`.
    let probability = honest ** confirmations;
    let fails = 0;
    for (let mined = 0; mined < confirmations; mined += 1) {
      const catchesUp = (share / honest) ** (confirmations - mined);
      fails += probability * (1 - catchesUp);
      probability *= (share * (confirmations + mined)) / (mined + 1);
    }
    return 1 - fails;
  }

  function format(probability: number): string {
    const percent = probability * 100;
    if (percent < 0.01) return "< 0.01%";
    return `${percent.toFixed(percent >= 10 ? 0 : percent >= 1 ? 1 : 2)}%`;
  }

  it("has every count", () => {
    expect(table.map(([confirmations]) => confirmations)).toEqual(counts);
  });

  it.each(table)("is right for %d", (confirmations, cells) => {
    expect(cells).toEqual(
      [0.1, 0.2, 0.3, 0.4].map((share) =>
        format(attackSucceeds(confirmations, share)),
      ),
    );
  });
});
