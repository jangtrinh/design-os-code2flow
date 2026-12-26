import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const MANIFESTS = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".factory-plugin/plugin.json", ".claude-plugin/marketplace.json", ".factory-plugin/marketplace.json"];
const version = (JSON.parse(read("package.json")) as { version: string }).version;

describe("what the published pages say (seam: public text vs the CLI)", () => {
  it("carries the version of the package everywhere", () => {
    const lock = JSON.parse(read("package-lock.json")) as { version: string; packages: Record<string, { version: string }> };
    expect([lock.version, lock.packages[""].version]).toEqual([version, version]);
    for (const file of MANIFESTS.slice(0, 3)) expect((JSON.parse(read(file)) as { version: string }).version, file).toBe(version);
    expect(read("README.md")).toContain(`Package version ${version}`); expect(read("docs/index.html")).toContain(`release-v${version}-`);
    expect(read("SECURITY.md")).toContain(`\`${version.replace(/\.\d+$/, ".x")}\``);
    const released = [...read("CHANGELOG.md").matchAll(/^## \[(\d[^\]]*)\]/gm)].map((m) => m[1]);
    expect(released[0]).toBe(version); expect(released).toEqual([...released].sort((a, b) => b.localeCompare(a, "en", { numeric: true })));
  });
});
