import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseArgs } from "../src/cli/index.js";
import { cli, tempRepo } from "./helpers/temp-repo.js";

// Only warnings: `--fail-on warn` must be red and the default must be green, so a dropped flag shows as a wrong exit code.
const fx = tempRepo("flags", {
  "package.json": '{"dependencies":{"next":"15"}}',
  "app/page.tsx": "export default function Home() { return <main /> }",
  "app/alone/page.tsx": "export default function Alone() { return <main /> }",
});
beforeAll(async () => { await cli("scan", fx.dir); });
afterAll(() => fx.cleanup());

describe("CLI flags (seam: process exit codes)", () => {
  it("applies --fail-on in both spellings", async () => {
    expect((await cli("lint", fx.dir)).code).toBe(0);
    expect((await cli("lint", fx.dir, "--fail-on", "warn")).code).toBe(1);
    expect((await cli("lint", fx.dir, "--fail-on=warn")).code).toBe(1);
  });
  it("refuses a --fail-on level it does not know instead of falling back to error", async () => {
    for (const level of ["warning", "WARN", "none"]) {
      const r = await cli("lint", fx.dir, "--fail-on", level);
      expect(r.code).toBe(2); expect(r.out).toBe(`lint: --fail-on "${level}" is not a level; use error, warn or info`);
    }
  });
  it("refuses a flag the command does not take and lists the ones it does", async () => {
    const typo = await cli("lint", fx.dir, "--failon", "warn");
    expect(typo.code).toBe(2); expect(typo.out).toBe("lint: unknown flag --failon; lint takes --json, --fail-on");
    expect((await cli("lint", "--strict", fx.dir)).out).toMatch(/^lint: unknown flag --strict/); // used to blame a missing <repo>
    expect((await cli("scan", fx.dir, "--url", "http://127.0.0.1:1")).out).toBe("scan: unknown flag --url; scan takes no flags");
  });
  it("refuses a value on a switch and a --concurrency that is not a positive integer", async () => {
    expect((await cli("lint", fx.dir, "--json=no")).out).toBe("lint: --json takes no value");
    for (const n of ["abc", "0", "-1", "1.5"]) {
      const r = await cli("snapshot", fx.dir, "--url", "http://127.0.0.1:1", `--concurrency=${n}`);
      expect(r.code).toBe(2); expect(r.out).toBe(`snapshot: --concurrency "${n}" must be a positive integer`);
    }
  });
  it("refuses a single dash, an extra argument and an empty value, which used to be dropped or read as the current folder", async () => {
    const dash = await cli("lint", fx.dir, "-fail-on", "warn"); expect(dash.code).toBe(2); expect(dash.out).toMatch(/^lint: unknown flag -fail-on; lint takes --json, --fail-on/);
    const extra = await cli("lint", fx.dir, "warn"); expect(extra.code).toBe(2); expect(extra.out).toBe('lint: unexpected argument "warn"');
    const empty = await cli("diff", fx.dir, "--from", "", "--exit-code"); expect(empty.code).toBe(2); expect(empty.out).toBe("diff: --from needs a value");
    expect((await cli("toString", "--json")).code).toBe(2);
  });
  it("does not take a short flag for a value, nor a third argument for stories validate", async () => {
    expect((await cli("export", fx.dir, "--out", "-h")).out).toMatch(/code2flow lint <repo>/);
    expect((await cli("export", fx.dir, "--out", "-x")).out).toBe("export: --out needs a value; unknown flag -x; export takes --feature, --out");
    const extra = await cli("stories", "validate", fx.dir, "custom.json"); expect(extra.code).toBe(2); expect(extra.out).toBe('stories: unexpected argument "custom.json"');
    expect(parseArgs(["stories", "scaffold", "/repo", "prd.md"]).errors).toEqual([]);
  });
  it("checks the flags of run before it starts anything", async () => {
    const r = await cli("run", fx.dir, "--dev", "touch started", "--fail-on", "warning");
    expect(r.code).toBe(2); expect(r.out).toBe('run: --fail-on "warning" is not a level; use error, warn or info');
  });
  it("prints the version of the package", async () => {
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    for (const flag of ["--version", "-v"]) expect(await cli(flag)).toEqual({ code: 0, out: version });
    expect((await cli("--help")).out).toContain("code2flow --version");
  });
  it("keeps an equals sign inside a value and prints help after a command", async () => {
    expect(parseArgs(["snapshot", "/repo", "--url=http://127.0.0.1:3000/?a=b"]).flags.url).toBe("http://127.0.0.1:3000/?a=b");
    for (const argv of [["lint", "--help"], ["-h"], ["help"]]) { const r = await cli(...argv); expect(r.code).toBe(0); expect(r.out).toMatch(/code2flow lint <repo>/); }
  });
});
