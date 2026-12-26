import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { adapters } from "../src/parser/ingest.js";
import { cli } from "./helpers/temp-repo.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const MANIFESTS = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".factory-plugin/plugin.json", ".claude-plugin/marketplace.json", ".factory-plugin/marketplace.json"];
const GUIDES = readdirSync(join(ROOT, "docs")).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`);
const PUBLIC = ["README.md", "llms.txt", "docs/llms.txt", "docs/index.html", "docs/_config.yml", "SECURITY.md", "PRIVACY.md", "commands/doctor.md", "prompts/doctor.md", ...GUIDES, ...MANIFESTS];
const version = (JSON.parse(read("package.json")) as { version: string }).version;

describe("what the published pages say (seam: public text vs the CLI)", () => {
  it("names only commands the CLI has", async () => {
    const usage = (await cli("--help")).out; const known = new Set([...usage.matchAll(/^ {2}code2flow (\w+)/gm)].map((m) => m[1])); expect(known.size).toBe(12);
    const wrong = PUBLIC.flatMap((file) => [...read(file).matchAll(/(?:npx (?:design-os-)?code2flow|(?:^|[`>]|&amp;&amp; )code2flow|dist\/cli\/index\.js|bin\/code2flow\.mjs) +([a-z]+)/gm)].filter((m) => !known.has(m[1])).map((m) => `${file}: ${m[0]}`));
    expect(wrong).toEqual([]);
    expect([...PUBLIC, "src/cli/init-command.ts"].filter((file) => /npx code2flow\b/.test(read(file)))).toEqual([]); // the npm package of that name is another project
  });
  it("promises only the frameworks, rules and outputs that exist", () => {
    const wrong = PUBLIC.flatMap((file) => read(file).split("\n").filter((line) => /heuristic|mermaid|swiftui|flutter|jetpack|tanstack|\bexpo\b|\bSDK\b|programmatic|bin\/code2flow|\b7\b.{0,24}framework|\bmobile\b|library api/i.test(line) && !/\b(not|no)\b/i.test(line) && !/design-os-apple|Apple Design OS|ds-icon-row-meta/.test(line)).map((line) => `${file}: ${line.trim().slice(0, 90)}`));
    expect(wrong).toEqual([]);
    for (const file of ["README.md", "llms.txt", "docs/index.html"]) for (const { label } of adapters) expect(read(file).toLowerCase(), `${file} names ${label}`).toContain(label.toLowerCase());
    const rules = new Set([...read("src/lint/flow-lint.ts").matchAll(/add\("([a-z-]+)"/g)].map((m) => m[1])); expect(rules.size).toBe(8);
    for (const file of ["README.md", "docs/index.html"]) for (const rule of rules) expect(read(file), `${file} names ${rule}`).toContain(rule);
  });
  it("carries the version of the package everywhere", () => {
    const lock = JSON.parse(read("package-lock.json")) as { version: string; packages: Record<string, { version: string }> };
    expect([lock.version, lock.packages[""].version]).toEqual([version, version]);
    for (const file of MANIFESTS.slice(0, 3)) expect((JSON.parse(read(file)) as { version: string }).version, file).toBe(version);
    expect(read("README.md")).toContain(`Package version ${version}`); expect(read("docs/index.html")).toContain(`release-v${version}-`);
    expect(read("SECURITY.md")).toContain(`\`${version.replace(/\.\d+$/, ".x")}\``);
    const released = [...read("CHANGELOG.md").matchAll(/^## \[(\d[^\]]*)\]/gm)].map((m) => m[1]);
    expect(released[0]).toBe(version); expect(released).toEqual([...released].sort((a, b) => b.localeCompare(a, "en", { numeric: true })));
  });
  it("links only to pages that exist, and keeps the copies equal", () => {
    const nav = [...read("docs/_config.yml").matchAll(/url: \/(\S+)\.html/g)].map((m) => m[1]); expect(nav.length).toBeGreaterThan(0);
    expect(nav.filter((page) => !existsSync(join(ROOT, "docs", `${page}.md`)) && !existsSync(join(ROOT, "docs", `${page}.html`)))).toEqual([]);
    expect(read("docs/llms.txt")).toBe(read("llms.txt")); expect(read("prompts/doctor.md")).toBe(read("commands/doctor.md"));
  });
});
