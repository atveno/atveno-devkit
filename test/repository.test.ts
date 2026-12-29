// Repository policy: the toolchain is pinned in one way everywhere, every
// dependency is an exact version from the npm registry, and no package can be
// published by accident.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ATVENO_TESTNET_EXPLORER_API_URL,
  ATVENO_TESTNET_EXPLORER_URL,
} from "@atveno/chains";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

type DependencyField =
  | "dependencies"
  | "devDependencies"
  | "peerDependencies"
  | "optionalDependencies";

const dependencyFields: readonly DependencyField[] = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

type Manifest = {
  name?: string;
  private?: boolean;
  packageManager?: string;
  engines?: { node?: string; npm?: string };
  workspaces?: string[];
} & Partial<Record<DependencyField, Record<string, string>>>;

interface LockEntry {
  resolved?: string;
  integrity?: string;
  link?: boolean;
}

interface Lockfile {
  lockfileVersion: number;
  packages: Record<string, LockEntry>;
}

function readText(relativePath: string): string {
  return readFileSync(join(root, relativePath), "utf8");
}

function readJson(relativePath: string): unknown {
  return JSON.parse(readText(relativePath));
}

const rootManifest = readJson("package.json") as Manifest;

// Workspace directories that hold a package.json. Supports the two pattern
// forms npm documents: a directory, or a directory followed by "/*".
function workspaceDirectories(): string[] {
  const directories: string[] = [];
  for (const pattern of rootManifest.workspaces ?? []) {
    if (pattern.endsWith("/*")) {
      const parent = pattern.slice(0, -2);
      if (!existsSync(join(root, parent))) continue;
      for (const entry of readdirSync(join(root, parent), {
        withFileTypes: true,
      })) {
        if (entry.isDirectory()) directories.push(`${parent}/${entry.name}`);
      }
    } else {
      directories.push(pattern);
    }
  }
  return directories.filter((directory) =>
    existsSync(join(root, directory, "package.json")),
  );
}

const manifests: [string, Manifest][] = [
  ["package.json", rootManifest],
  ...workspaceDirectories().map((directory): [string, Manifest] => [
    `${directory}/package.json`,
    readJson(`${directory}/package.json`) as Manifest,
  ]),
];

// An exact version: no range operators, tags, URLs or git references.
const exactVersion = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

describe("toolchain pins", () => {
  const nodeVersion = rootManifest.engines?.node;
  const npmVersion = rootManifest.engines?.npm;

  it("pins exact Node and npm versions in engines", () => {
    expect(nodeVersion).toMatch(exactVersion);
    expect(npmVersion).toMatch(exactVersion);
  });

  it("names the same npm in packageManager", () => {
    expect(rootManifest.packageManager).toBe(`npm@${String(npmVersion)}`);
  });

  it("uses the same Node in .nvmrc and in the Makefile image", () => {
    expect(readText(".nvmrc").trim()).toBe(nodeVersion);
    const makefileVersion = /^NODE_VERSION := (\S+)$/m.exec(
      readText("Makefile"),
    )?.[1];
    expect(makefileVersion).toBe(nodeVersion);
  });

  it("makes npm save exact versions and enforce engines", () => {
    const settings = readText(".npmrc").split("\n");
    expect(settings).toContain("save-exact=true");
    expect(settings).toContain("engine-strict=true");
  });
});

describe("package manifests", () => {
  it("are all private", () => {
    for (const [path, manifest] of manifests) {
      expect(manifest.private, path).toBe(true);
    }
  });

  it("pin every dependency to an exact version", () => {
    for (const [path, manifest] of manifests) {
      for (const field of dependencyFields) {
        for (const [name, version] of Object.entries(manifest[field] ?? {})) {
          expect(version, `${path} ${field} ${name}`).toMatch(exactVersion);
        }
      }
    }
  });
});

describe.each([
  "package-lock.json",
  // For copies of the template; npm does not use it in this repository.
  "templates/hardhat/package-lock.json",
])("%s", (lockfilePath) => {
  const lockfile = readJson(lockfilePath) as Lockfile;

  it("uses lockfile version 3", () => {
    expect(lockfile.lockfileVersion).toBe(3);
  });

  it("resolves every package from the npm registry with an integrity hash", () => {
    for (const [path, entry] of Object.entries(lockfile.packages)) {
      // The root entry and workspace links have no tarball.
      if (path === "" || entry.link === true) continue;
      if (!path.includes("node_modules/")) continue;
      expect(entry.resolved, path).toMatch(/^https:\/\/registry\.npmjs\.org\//);
      expect(entry.integrity, path).toMatch(/^sha512-/);
    }
  });
});

describe("Foundry toolchain", () => {
  it("pins the image by version and digest", () => {
    expect(readText("Makefile")).toMatch(
      /^FOUNDRY_IMAGE := \S+:v\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/m,
    );
  });

  it("compiles the template with solc 0.8.24 for London, 200 runs", () => {
    const settings = readText("templates/foundry/foundry.toml").split("\n");
    expect(settings).toContain('solc_version = "0.8.24"');
    expect(settings).toContain('evm_version = "london"');
    expect(settings).toContain("optimizer = true");
    expect(settings).toContain("optimizer_runs = 200");
  });

  // forge removes a final slash, and the "?" protects it.
  it("verifies the template's contracts on the public explorer", () => {
    expect(readText("templates/foundry/.env.example").split("\n")).toContain(
      `VERIFIER_URL=${ATVENO_TESTNET_EXPLORER_API_URL}?`,
    );
  });

  it("locks every submodule to a tagged commit from GitHub", () => {
    const modules = readText(".gitmodules");
    const paths = [...modules.matchAll(/^\s*path = (\S+)$/gm)].map(
      (match) => match[1] ?? "",
    );
    const lock = readJson("templates/foundry/foundry.lock") as Record<
      string,
      { tag?: { name: string; rev: string } }
    >;
    expect(paths).toEqual(
      Object.keys(lock).map((path) => `templates/foundry/${path}`),
    );
    for (const [path, { tag }] of Object.entries(lock)) {
      expect(tag?.name, path).toMatch(/^v\d+\.\d+\.\d+$/);
      expect(tag?.rev, path).toMatch(/^[0-9a-f]{40}$/);
    }
    for (const [, url] of modules.matchAll(/^\s*url = (\S+)$/gm)) {
      expect(url).toMatch(/^https:\/\/github\.com\//);
    }
  });
});

describe("Hardhat template", () => {
  it("has a lockfile for its own package.json", () => {
    const lockfile = readJson(
      "templates/hardhat/package-lock.json",
    ) as Lockfile;
    const manifest = readJson("templates/hardhat/package.json") as Manifest;
    expect(lockfile.packages[""]).toMatchObject({
      name: manifest.name,
      devDependencies: manifest.devDependencies,
    });
  });

  it("has the Foundry template's sample contract", () => {
    expect(readText("templates/hardhat/contracts/Counter.sol")).toBe(
      readText("templates/foundry/src/Counter.sol"),
    );
  });

  // The template's own tests check the resolved configuration; this pins the
  // values fixed for the repository.
  it("compiles with solc 0.8.24 for London, 200 runs", () => {
    const config = readText("templates/hardhat/hardhat.config.ts");
    expect(config.match(/version: "[^"]+"/gi)).toEqual([
      'version: "0.8.24"',
      'Version: "london"',
    ]);
    expect(config).toContain("optimizer: { enabled: true, runs: 200 }");
  });

  it("verifies contracts on the public explorer", () => {
    const config = readText("templates/hardhat/hardhat.config.ts");
    expect(config).toContain(`url: "${ATVENO_TESTNET_EXPLORER_URL}",`);
    expect(config).toContain(`apiUrl: "${ATVENO_TESTNET_EXPLORER_API_URL}",`);
  });
});
