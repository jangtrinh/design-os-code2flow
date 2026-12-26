import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { shotFiles } from "../src/snapshot/shot-file-key.js";
import { cli, tempRepo } from "./helpers/temp-repo.js";

let fx: ReturnType<typeof tempRepo> | undefined; let servers: Server[] = [];
afterEach(() => { for (const s of servers) { s.close(); s.closeAllConnections(); } servers = []; fx?.cleanup(); fx = undefined; });

type Answer = string | [status: number, body: string] | undefined;
/** A server answering from a function of the path; undefined is a 404 page, as most servers send one: a full page with a heading. */
function serve(answer: (path: string, accept: string) => Answer): Promise<string> {
  const server = createServer((req, res) => {
    const found = answer(new URL(req.url ?? "/", "http://x").pathname, req.headers.accept ?? "") ?? [404, html("Not found")]; const [status, body] = typeof found === "string" ? [200, found] : found;
    res.writeHead(status, status === 302 ? { location: body } : { "content-type": "text/html" }); res.end(body);
  });
  servers.push(server);
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${(server.address() as { port: number }).port}`)));
}
const html = (title: string): string => `<!doctype html><html><head><title>${title}</title></head><body><main><h1>${title}</h1><a href="/about">About</a></main></body></html>`;
const PAGE = "export default function Page() { return <main /> }";
const NEXT = { "package.json": '{"dependencies":{"next":"15"}}', "app/page.tsx": PAGE, "app/about/page.tsx": PAGE, "app/orders/page.tsx": PAGE, "app/team/page.tsx": PAGE };
const ROUTER = { "package.json": '{"dependencies":{"react-router-dom":"6"}}', "src/app.tsx": 'export const App = () => <Routes><Route path="/" element={<p />} /><Route path="/about" element={<p />} /></Routes>;' };
const data = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(fx!.dir, ".code2flow", name), "utf8"));
const snapshot = async (url: string): Promise<{ code: number; out: string }> => { await cli("scan", fx!.dir); return cli("snapshot", fx!.dir, "--url", url); };
const contents = (): string[] => readdirSync(join(fx!.dir, ".code2flow", "shots")).map((f) => readFileSync(join(fx!.dir, ".code2flow", "shots", f)).toString("base64"));

describe("snapshot against pages that are not the screen (seam: exit code and .code2flow/ files)", () => {
  it("counts an error page as a failed capture and keeps no picture of it", async () => {
    fx = tempRepo("error-page", { ...NEXT, "app/404/page.tsx": PAGE, "app/moved/page.tsx": PAGE, "app/[...rest]/page.tsx": PAGE, "app/docs/[...parts]/page.tsx": PAGE, "code2flow.config.json": JSON.stringify({ routeExamples: { "/[...rest]": ["/nowhere"], "/docs/[...parts]": ["/docs/gone"], "/posts/[id]": ["/posts/404"] } }), "app/posts/[id]/page.tsx": PAGE });
    const r = await snapshot(await serve((p) => (["/about", "/gone", "/nowhere", "/docs/gone", "/posts/404"].includes(p) ? undefined : p === "/moved" ? "<script>location.replace('/gone')</script>" : p === "/team" ? [403, html("Forbidden")] : p === "/404" ? [404, html("Lost?")] : html(`Page ${p}`))));
    expect(r.code).toBe(0); expect(Object.keys(data("shots-meta.json")).sort()).toEqual(["/", "/404", "/[...rest]", "/orders"]); // `/404` and the page for every unknown address answer 404 by design
    expect(r.out).toContain("capture failed /about /about: HTTP 404"); expect(r.out).toContain("capture failed /team /team: HTTP 403; if this page needs a session, run `code2flow login` first");
    expect((data("graph.json").counters as Record<string, unknown>).snapshot).toEqual({ "capture-failed": 5 }); expect(r.out).toContain("capture failed /moved /moved: HTTP 404");
    expect(existsSync(shotFiles(join(fx.dir, ".code2flow", "shots"), "/about").full)).toBe(false);
  }, 60_000);

  it("fails on another app that only shares the home page, and keeps the earlier captures", async () => {
    fx = tempRepo("other-app", NEXT); expect((await snapshot(await serve((p) => html(`Page ${p}`)))).code).toBe(0);
    const before = contents(); const meta = data("shots-meta.json"); const other = await serve((p) => (p === "/" ? html("Some other app") : undefined));
    const r = await snapshot(other);
    expect(r.code).toBe(1); expect(r.out).toBe(`snapshot: ${other} is not serving this app: it answers 404 for /about, /orders, /team. Check the port, or add the base path to the URL. Nothing was written; earlier captures are kept.`);
    expect(contents()).toEqual(before); expect(data("shots-meta.json")).toEqual(meta);
    expect((await cli("run", fx.dir, "--url", other)).code).toBe(2);
  }, 60_000);

  it("fails on a single-page app that answers every address of a Next.js project with the same page", async () => {
    fx = tempRepo("spa-on-port", NEXT); const r = await snapshot(await serve(() => html("Vite App")));
    expect(r.code).toBe(1); expect(r.out).toMatch(/is not serving this app: it answers \/, \/about, \/orders, \/team with one and the same page, and Next\.js did not make it\./);
  }, 60_000);

  it("looks at the sampled addresses when every screen has a parameter in its path", async () => {
    fx = tempRepo("locale-only", { "package.json": NEXT["package.json"], "app/[locale]/page.tsx": PAGE, "app/[locale]/about/page.tsx": PAGE, "code2flow.config.json": JSON.stringify({ routeExamples: { "/[locale]": ["/en"], "/[locale]/about": ["/en/about"] } }) });
    const r = await snapshot(await serve(() => html("Vite App"))); expect(r.code).toBe(1); expect(r.out).toMatch(/it answers \/, \/en, \/en\/about with one and the same page/);
    expect((await snapshot(await serve((p) => html(p)))).code).toBe(0);
  }, 60_000);

  it("static HTML: compares titles with the files, and opens files by name when the server has no short addresses", async () => {
    const pages = { "index.html": html("Bakery"), "about.html": html("About the bakery"), "docs/index.html": html("Bakery docs") };
    fx = tempRepo("static-titles", pages);
    const other = await snapshot(await serve((p) => html(`Shop ${p}`)));
    expect(other.code).toBe(1); expect(other.out).toMatch(/is not serving this app: the page at \/ is titled "Shop \/", but index\.html says "Bakery"\./);
    const r = await snapshot(await serve((p) => (pages as Record<string, string>)[p === "/" ? "index.html" : p.slice(1)]));
    expect(r.out).toMatch(/3 captured, 0 failed/); expect(r.code).toBe(0); expect(data("url-map.json")).toEqual({ "/": "/", "/about": "/about.html", "/docs": "/docs/index.html" });
  }, 60_000);

  it("React Router: compares the served title with index.html, unless the build fills it in", async () => {
    const other = await serve(() => html("Another product"));
    fx = tempRepo("spa-title", { ...ROUTER, "index.html": html("Orders desk") }); const wrong = await snapshot(other);
    expect(wrong.code).toBe(1); expect(wrong.out).toMatch(/the page at \/ is titled "Another product", but index\.html says "Orders desk"/);
    expect((await snapshot(await serve(() => html("Orders desk (dev)")))).code).toBe(0); fx.cleanup();
    fx = tempRepo("spa-title-template", { ...ROUTER, "index.html": html("%VITE_APP_TITLE%") }); expect((await snapshot(other)).code).toBe(0);
  }, 60_000);

  it("compares the home page too when there is only one other page", async () => {
    fx = tempRepo("two-pages", { "package.json": NEXT["package.json"], "app/page.tsx": PAGE, "app/about/page.tsx": PAGE });
    expect((await snapshot(await serve(() => html("Vite App")))).code).toBe(1); fx.cleanup();
    fx = tempRepo("home-redirect", NEXT); expect((await snapshot(await serve((p) => (p === "/" ? [302, "/login"] : html("Vite App"))))).code).toBe(1);
  }, 60_000);

  it("accepts a sign-in page that Next.js itself puts at every address", async () => {
    fx = tempRepo("sign-in-wall", NEXT); const wall = html("Sign in").replace("</body>", '<script src="/_next/static/chunks/main.js"></script></body>');
    expect((await snapshot(await serve(() => wall))).code).toBe(0);
  }, 60_000);

  it("accepts an app whose sampled addresses are gone, and one that answers only requests for HTML", async () => {
    fx = tempRepo("empty-database", { "package.json": NEXT["package.json"], "app/page.tsx": PAGE, "app/404/page.tsx": PAGE, "app/orders/[id]/page.tsx": PAGE, "app/users/[id]/page.tsx": PAGE, "code2flow.config.json": JSON.stringify({ routeExamples: { "/orders/[id]": ["/orders/9"], "/users/[id]": ["/users/9"] } }) });
    const r = await snapshot(await serve((p) => (p === "/" ? html("Home") : undefined))); expect(r.code).toBe(0); expect(r.out).toMatch(/2 captured, 2 failed/); fx.cleanup();
    fx = tempRepo("html-only", NEXT); expect((await snapshot(await serve((p, accept) => (p === "/" || accept.includes("text/html") ? html(p) : undefined)))).out).toMatch(/4 captured, 0 failed/);
  }, 60_000);

  it("asks every section of the app, however many pages one of them has", async () => {
    const files: Record<string, string> = { "package.json": NEXT["package.json"], "app/page.tsx": PAGE, "app/constructor/page.tsx": PAGE, "code2flow.config.json": JSON.stringify({ routeExamples: Object.fromEntries("abc".split("").map((c) => [`/constructor/${c}/[id]`, [`/constructor/${c}/1`]])) }) };
    for (const c of "abcdefgh") files[`app/admin/${c}/page.tsx`] = PAGE; for (const c of "abc") files[`app/constructor/${c}/[id]/page.tsx`] = PAGE;
    fx = tempRepo("hidden-section", files); expect((await snapshot(await serve((p) => (p.startsWith("/admin") ? undefined : html(p))))).out).toMatch(/5 captured, 8 failed/);
  }, 60_000);

  it("accepts a React Router app rendered on the server, and a title written with entities", async () => {
    fx = tempRepo("rendered-titles", { ...ROUTER, "index.html": html("Vite + React") }); expect((await snapshot(await serve((p) => html("Acme").replace("About", p)))).code).toBe(0);
    expect((await snapshot(await serve((p) => (p === "/" ? html("Acme") : [302, "/"])))).code).toBe(0); fx.cleanup();
    fx = tempRepo("entities", { ...ROUTER, "index.html": `<!-- <title>Old</title> -->${html("Bread &AMP; Butter")}` }); expect((await snapshot(await serve(() => html("Bread & Butter")))).code).toBe(0);
  }, 60_000);

  it("static HTML: finds out about short addresses even when folders fill the list, and sees a redirect to the sign-in page", async () => {
    const pages: Record<string, string> = { "index.html": html("Home"), "pricing.html": html("Pricing"), "login.html": html("Log in"), "private.html": `<title>Private</title><script>location.replace("/login.html")</script>` };
    for (const d of "abcdefgh") pages[`${d}/index.html`] = html(`Folder ${d}`);
    fx = tempRepo("many-folders", pages);
    const r = await snapshot(await serve((p) => pages[p.slice(1)] ?? pages[`${p.slice(1)}${p.endsWith("/") ? "" : "/"}index.html`] ?? pages[`${p.slice(1)}index.html`]));
    expect(r.out).toMatch(/12 captured, 0 failed/); expect(r.out).toContain("login redirect: /private landed on /login");
  }, 60_000);
});
