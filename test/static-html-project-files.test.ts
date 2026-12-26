import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cli, tempRepo } from "./helpers/temp-repo.js";

let fx: ReturnType<typeof tempRepo> | undefined; let elsewhere: string | undefined;
afterEach(() => { fx?.cleanup(); if (elsewhere) rmSync(elsewhere, { recursive: true, force: true }); fx = elsewhere = undefined; });
const graph = (): { screens: { id: string }[]; counters: Record<string, Record<string, number>> } => JSON.parse(readFileSync(join(fx!.dir, ".code2flow", "graph.json"), "utf8"));

describe("static HTML (seam: scan → graph.json)", () => {
  it("reads the pages of the project, also through a link inside it, and counts the links it does not follow", async () => {
    elsewhere = mkdtempSync(join(tmpdir(), "code2flow-elsewhere-")); writeFileSync(join(elsewhere, "page.html"), '<a href="/elsewhere-marker">x</a>');
    fx = tempRepo("project-files", { "index.html": '<a href="about.html">About</a>', "v2/about.html": '<a href="/index.html">Home</a>' });
    symlinkSync(join("v2", "about.html"), join(fx.dir, "about.html")); symlinkSync(join(elsewhere, "page.html"), join(fx.dir, "linked.html")); symlinkSync(join(fx.dir, "deleted.html"), join(fx.dir, "dangling.html"));
    const r = await cli("scan", fx.dir);
    expect(r.code).toBe(0); expect(graph().screens.map((s) => s.id)).toEqual(["/", "/about", "/v2/about"]);
    expect(JSON.stringify(graph())).not.toContain("elsewhere-marker"); expect(graph().counters["linked.html"]).toEqual({ "symlink-skipped": 1 }); expect(graph().counters["dangling.html"]).toEqual({ "symlink-skipped": 1 });
  });
  it("still works when the project folder itself is reached through a link", async () => {
    fx = tempRepo("linked-root", { "site/index.html": '<a href="about.html">About</a>', "site/about.html": "<p>About</p>" });
    mkdirSync(join(fx.dir, "work")); symlinkSync(join(fx.dir, "site"), join(fx.dir, "work", "current"));
    expect((await cli("scan", join(fx.dir, "work", "current"))).out).toMatch(/2 routes/);
  });
});
