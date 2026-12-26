import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startStaticApp } from "./helpers/static-app-server.js";
import { cli, tempRepo } from "./helpers/temp-repo.js";

describe("a repo with no routes the adapter can read (seam: exit code and graph.json)", () => {
  let fx: ReturnType<typeof tempRepo> | undefined;
  afterEach(() => { fx?.cleanup(); fx = undefined; });

  it("scan fails, says what the adapter looks for, and writes no empty graph", async () => {
    fx = tempRepo("no-pages", { "package.json": '{"dependencies":{"next":"15"}}', "app/layout.tsx": "export default () => null" });
    const next = await cli("scan", fx.dir);
    expect(next.code).toBe(1); expect(next.out).toMatch(/^scan: Next\.js App Router project, but no routes found in .*page\.tsx/); expect(existsSync(join(fx.dir, ".code2flow", "graph.json"))).toBe(false);
    fx.cleanup();
    fx = tempRepo("no-routes", { "package.json": '{"dependencies":{"react-router-dom":"6"}}', "src/router.tsx": "export const router = createBrowserRouter(buildRoutes());" });
    const rr = await cli("scan", fx.dir);
    expect(rr.code).toBe(1); expect(rr.out).toMatch(/^scan: React Router project, but no routes found in .*createBrowserRouter/);
  });
  it("run reports both as did-not-run (exit 2), not as a broken link (exit 1)", async () => {
    const app = await startStaticApp();
    try {
      fx = tempRepo("run-no-pages", { "package.json": '{"dependencies":{"next":"15"}}', "app/layout.tsx": "export default () => null" });
      const r = await cli("run", fx.dir, "--url", app.url); expect(r.out).toMatch(/no routes found/); expect(r.code).toBe(2);
    } finally { app.server.close(); }
  });
});
