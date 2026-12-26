import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tempRepo } from "./helpers/temp-repo.js";

const ENTRY = fileURLToPath(new URL("../src/cli/index.ts", import.meta.url));
const TSX = import.meta.resolve("tsx");
/** The CLI as its own process in a real shell pipe: in-process tests never see what `process.exit` cuts off. */
const pipe = (args: string, reader: string): string[] => execFileSync("bash", ["-c", `"${process.execPath}" --import "${TSX}" "${ENTRY}" ${args} 2>"$0" | ${reader}; echo "exit \${PIPESTATUS[0]}"; cat "$0"`, join(fx.dir, "stderr.txt")], { encoding: "utf8" }).trim().split("\n");
let fx: ReturnType<typeof tempRepo>;

describe("output read through a pipe (seam: the CLI process)", () => {
  beforeAll(() => {
    fx = tempRepo("piped", { "package.json": "{}" }); mkdirSync(join(fx.dir, ".code2flow"));
    const edges = Array.from({ length: 1500 }, (_, i) => ({ id: `e${i}`, source: "/", target: `missing:/gone-${i}`, trigger: `Link ${i}`, confidence: "high", pattern: "link-href-literal", evidence: { file: "app/page.tsx", line: i, snippet: "" }, scope: "screen", resolved: false }));
    writeFileSync(join(fx.dir, ".code2flow", "graph.json"), JSON.stringify({ version: 1, framework: "nextjs-app-router", rootDir: fx.dir, screens: [{ id: "/", kind: "route", filePath: "app/page.tsx" }], edges, counters: {} }));
  });
  afterAll(() => fx.cleanup());

  it("lint --json is complete, whatever its size", () => {
    const [found, exit, ...stderr] = pipe(`lint "${fx.dir}" --json`, `"${process.execPath}" -e 'let s = ""; process.stdin.on("data", (d) => { s += d; }).on("end", () => console.log(s.length > 200000 && JSON.parse(s).totals.error))'`);
    expect([found, exit, stderr]).toEqual(["1500", "exit 1", []]);
  });
  it("a reader that stops early changes neither the exit code nor stderr", () => {
    expect(pipe(`lint "${fx.dir}" --json`, "head -c 1")).toEqual(["{exit 1"]);
  });
});
