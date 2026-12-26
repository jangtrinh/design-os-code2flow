import { afterEach, describe, expect, it } from "vitest";
import { ingest } from "../src/parser/ingest.js";
import { routeMatches } from "../src/snapshot/url-map.js";
import { cli, tempRepo } from "./helpers/temp-repo.js";

let fx: ReturnType<typeof tempRepo> | undefined;
afterEach(() => { fx?.cleanup(); fx = undefined; });
const PAGE = "export default function Page() { return <main /> }";
const brokenLinks = async (dir: string): Promise<{ code: number; links: string[] }> => {
  await cli("scan", dir); const r = await cli("lint", dir, "--json");
  return { code: r.code, links: (JSON.parse(r.out) as { findings: { rule: string; screen: string; message: string; evidence: string }[] }).findings.filter((f) => f.rule === "broken-link").map((f) => `${f.screen} ${f.message} (${f.evidence})`) };
};

describe("broken-link (seam: lint findings and exit code)", () => {
  it("reports a dead link in the menu every screen shows: Next.js layout", async () => {
    fx = tempRepo("nav-next", {
      "package.json": '{"dependencies":{"next":"15"}}', "app/page.tsx": PAGE,
      "app/layout.tsx": 'import Link from "next/link";\nexport default function Layout({ children }) { return <html><body><Link href="/">Home</Link>\n<Link href="/deleted">Deleted</Link>{children}</body></html> }',
    });
    const r = await brokenLinks(fx.dir);
    expect(r.links).toEqual(['shell "Shell nav" links to /deleted, which is not a route (app/layout.tsx:3)']); expect(r.code).toBe(1);
  });
  it("reports a dead link in the menu every screen shows: static HTML header and React Router layout", async () => {
    const page = '<header><a href="index.html">Home</a><a href="gone.html">Gone</a></header>';
    fx = tempRepo("nav-html", { "index.html": page, "about.html": page });
    expect((await brokenLinks(fx.dir)).links).toEqual(['shell "Nav: Gone" links to /gone, which is not a route (about.html:1)']);
    fx.cleanup();
    fx = tempRepo("nav-rr", { "package.json": '{"dependencies":{"react-router-dom":"6"}}', "src/app.tsx": 'function Shell() { return <><Link to="/gone">Gone</Link><Outlet /></> }\nfunction About() { return <p /> }\nexport const App = () => <Routes><Route path="/" element={<Shell />}><Route path="about" element={<About />} /></Route></Routes>;' });
    expect((await brokenLinks(fx.dir)).links).toEqual(['shell "Link: Gone" links to /gone, which is not a route (src/app.tsx:1)']);
  });
  it("does not call mail, phone, files, route handlers, metadata files, MDX or Pages Router pages broken, in the menu or on a page", async () => {
    const links = ["mailto:a@b.co", "tel:+8490", "/logo.png", "/api/auth/logout", "/feed.xml", "/sitemap.xml", "/robots.txt", "/notes", "/legacy", "/legacy/7", "/docs", "/docs/a/b"].map((href) => `<a href="${href}">x</a>`).join("\n");
    fx = tempRepo("served", {
      "package.json": '{"dependencies":{"next":"15"}}', "public/logo.png": "x",
      "app/layout.tsx": `export default function Layout({ children }) { return <html><body><nav>${links}</nav>{children}</body></html> }`,
      "app/page.tsx": `export default function Page() { return <main>${links}<a href="/really-gone">x</a></main> }`,
      "app/api/auth/[action]/route.ts": "export async function GET() {}", "app/(site)/feed.xml/route.ts": "export async function GET() {}",
      "app/sitemap.ts": "export default () => []", "app/robots.txt": "", "app/notes/page.mdx": "# Notes",
      "pages/legacy/index.tsx": PAGE, "pages/legacy/[id].tsx": PAGE, "pages/_app.tsx": PAGE, "app/docs/[[...slug]]/page.tsx": PAGE,
    });
    const r = await brokenLinks(fx.dir);
    expect(r.links).toEqual(['/ "Link: x" links to /really-gone, which is not a route (app/page.tsx:12)']);
    const graph = await ingest(fx.dir);
    expect(graph.edges.filter((e) => e.target === "/docs/[[...slug]]").map((e) => e.scope)).toEqual(["screen", "screen", "shell"]);
    expect(graph.counters["app/page.tsx"]["link-to-unmapped-route"]).toBe(7); // served by the app but not a Route Screen: counted, not hidden
    expect(graph.counters["app/layout.tsx"]["link-to-unmapped-route"]).toBe(7);
  });
  it("matches an optional catch-all with and without its rest", () => {
    expect(["/docs", "/docs/a", "/docs/a/b", "/docsx"].map((p) => routeMatches("/docs/[[...slug]]", p))).toEqual([true, true, true, false]);
    expect(["/", "/a/b"].map((p) => routeMatches("/[[...slug]]", p))).toEqual([true, true]);
  });
  it("resolves a relative link in a nested index.html against its folder", async () => {
    fx = tempRepo("nested-index", { "index.html": '<a href="docs/">Docs</a>', "docs/index.html": '<a href="guide.html">Guide</a><a href="../index.html">Home</a>', "docs/guide.html": '<a href="index.html">Docs</a><a href="?tab=api">API</a>' });
    expect((await brokenLinks(fx.dir)).links).toEqual([]);
    expect((await ingest(fx.dir)).edges.map((e) => `${e.source} -> ${e.target}`).sort()).toEqual(["/ -> /docs", "/docs -> /", "/docs -> /docs/guide", "/docs/guide -> /docs", "/docs/guide -> /docs/guide?tab=api"]);
  });
  it("tells a locale from a dead link when the locale home is not a page.tsx, and accepts the path without its locale", async () => {
    fx = tempRepo("locale-mdx", {
      "package.json": '{"dependencies":{"next":"15"}}', "src/i18n/routing.ts": 'export const routing = { locales: ["en", "vi"], defaultLocale: "en" };',
      "app/[locale]/page.mdx": "# Home", "app/[locale]/notes/page.mdx": "# Notes",
      "app/[locale]/about/page.tsx": 'export default function About() { return <p><a href="/deleted">x</a><a href="/vi">x</a><a href="/notes">x</a></p> }',
    });
    expect((await brokenLinks(fx.dir)).links).toEqual(['/[locale]/about "Link: x" links to /deleted, which is not a route (app/[locale]/about/page.tsx:1)']);
  });
  it("accepts a link that starts with the current locale variable", async () => {
    fx = tempRepo("locale-variable", {
      "package.json": '{"dependencies":{"next":"15"}}', "src/i18n/routing.ts": 'export const routing = { locales: ["en", "vi"], defaultLocale: "en" };',
      "src/app/[locale]/about/page.tsx": PAGE, "src/app/[locale]/docs/page.mdx": "# Docs",
      "src/app/[locale]/page.tsx": "export default function Home({ locale }) { return <p><a href={`/${locale}/about`}>a</a><a href={`/${locale}/docs`}>d</a><a href={`/${locale}/gone`}>g</a></p> }",
    });
    expect((await brokenLinks(fx.dir)).links).toEqual(['/[locale] "Link: g" links to /${_}/gone, which is not a route (src/app/[locale]/page.tsx:1)']);
  });
  it("keeps a link that starts with a page variable on that page, not on the home page of a locale", async () => {
    fx = tempRepo("slug-variable", {
      "package.json": '{"dependencies":{"next":"15"}}', "src/i18n/routing.ts": 'export const routing = { locales: ["en", "vi"], defaultLocale: "en" };',
      "src/app/[locale]/about/page.tsx": PAGE, "src/app/[locale]/[slug]/page.tsx": PAGE,
      "src/app/[locale]/page.tsx": "export default function Home({ slug, locale }) { return <p><a href={`/${slug}`}>post</a><a href={`/${locale}/about`}>about</a></p> }",
    });
    const graph = await ingest(fx.dir);
    expect(graph.edges.map((e) => e.target)).toEqual(["/[locale]/[slug]", "/[locale]/about"]);
  });
  it("does not take a list of paths that also names a file for a menu", async () => {
    fx = tempRepo("path-list-with-file", { "package.json": '{"dependencies":{"next":"15"}}', "app/page.tsx": PAGE, "app/layout.tsx": 'const IGNORED = ["/_next", "/static", "favicon.ico"];\nexport default function Layout({ children }) { return <html><body>{children}</body></html> }' });
    expect((await brokenLinks(fx.dir)).links).toEqual([]);
  });
  it("still reads a labelled menu entry that carries an icon or a second path", async () => {
    fx = tempRepo("tuple-icon", { "package.json": '{"dependencies":{"next":"15"}}', "app/page.tsx": PAGE, "app/layout.tsx": 'const NAV = [["Products", "/products", "/icons/box.svg"]];\nexport default function Layout({ children }) { return <html><body>{children}</body></html> }' });
    expect((await brokenLinks(fx.dir)).links).toEqual(['shell "Nav: Products" links to /products, which is not a route (app/layout.tsx:1)']);
  });
  it("does not read a plain list of paths or a token in a layout as menu links", async () => {
    fx = tempRepo("not-nav", {
      "package.json": '{"dependencies":{"next":"15"}}', "app/page.tsx": PAGE, "app/manifest.json": "{}",
      "app/layout.tsx": 'const IGNORED = ["/_next", "/static"]; const theme = { href: "brand-cream" }; const links = [["Home", "/"], ["Gone", "/gone"]];\nexport default function Layout({ children }) { return <html><body><a href="/manifest.json">m</a><a href="TEL:+84">t</a>{children}</body></html> }',
    });
    expect((await brokenLinks(fx.dir)).links).toEqual(['shell "Nav: Gone" links to /gone, which is not a route (app/layout.tsx:1)']);
  });
  it("keeps an empty href on its own page and never lets a query change the path", async () => {
    fx = tempRepo("same-page", { "index.html": '<a href="docs/guide.html">Guide</a>', "docs/guide.html": '<form action=""><button>Send</button></form><a href="?next=/../other">Next</a><a href="../index.html?tab=a">Home</a>' });
    expect((await brokenLinks(fx.dir)).links).toEqual([]);
    fx.cleanup(); fx = tempRepo("no-home", { "about.html": '<a href="index.html?tab=a">Home</a>' });
    expect((await brokenLinks(fx.dir)).links).toEqual(['/about "Link: Home" links to /, which is not a route (about.html:1)']);
  });
  it("reads script navigation in static HTML the way it reads links", async () => {
    fx = tempRepo("script-nav", {
      "docs/index.html": '<a href="../index.html">Home</a><script>location.href = "guide.html"; window.open("https://example.com/x"); location.href = "/files/a.pdf"; location.href = "gone.html"</script>',
      "docs/guide.html": "<p>Guide</p>", "index.html": '<a href="docs/">Docs</a>', "files/a.pdf": "x",
    });
    const r = await brokenLinks(fx.dir);
    expect(r.links).toEqual(['/docs "script navigation" links to /docs/gone, which is not a route (docs/index.html:1)']);
    expect((await ingest(fx.dir)).edges.filter((e) => e.trigger === "script navigation").map((e) => e.target)).toEqual(["/docs/guide", "external:https://example.com/x", "missing:/docs/gone"]);
  });
});
