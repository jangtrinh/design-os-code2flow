import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStaticApp } from "./helpers/static-app-server.js";
import { copyFixture } from "./helpers/fixture-copy.js";
import { cli } from "./helpers/temp-repo.js";

describe("snapshot that captures nothing (seam: exit code and .code2flow/ files)", () => {
  const fx = copyFixture("nothing-captured"); const file = (name: string): string => readFileSync(join(fx.dir, ".code2flow", name), "utf8");
  const FILES = ["graph.json", "shots-meta.json", "titles.json", "url-map.json", "snapshot-run.json"];
  beforeAll(async () => {
    const app = await startStaticApp(); await cli("scan", fx.dir); await cli("snapshot", fx.dir, "--url", app.url); app.server.close(); app.server.closeAllConnections();
  }, 120_000);
  afterAll(() => fx.cleanup());

  it("fails and keeps the captures of the last good run when the dev server is down", async () => {
    const before = FILES.map(file); const shots = readdirSync(join(fx.dir, ".code2flow", "shots")); expect(shots.length).toBeGreaterThan(5);
    const r = await cli("snapshot", fx.dir, "--url", "http://127.0.0.1:1");
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/snapshot: no screen could be captured from http:\/\/127\.0\.0\.1:1 \(page\.goto: net::ERR_[A-Z_]+ at [^\n]*\); is the app's dev server running there\? Nothing was written; earlier captures are kept\.$/);
    expect(r.out).not.toMatch(/Call log/);
    expect(FILES.map(file)).toEqual(before); expect(readdirSync(join(fx.dir, ".code2flow", "shots"))).toEqual(shots);
  }, 60_000);
});
