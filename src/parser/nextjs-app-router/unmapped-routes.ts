import { existsSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { routePattern } from "../../schema/index.js";
import { directoryToRoute, localeFits, startsUnknown, withoutLocale } from "./route-registry.js";

/** Files that Next.js serves at a URL although they are not a page this adapter reads. */
const APP_FILE_URL: [RegExp, string][] = [
  [/^route\.(ts|js|tsx|jsx)$/, ""],
  [/^page\.mdx?$/, ""],
  [/^sitemap\.(ts|js|xml)$/, "/sitemap.xml"],
  [/^robots\.(ts|js|txt)$/, "/robots.txt"],
  [/^manifest\.(ts|js|webmanifest)$/, "/manifest.webmanifest"],
  [/^manifest\.json$/, "/manifest.json"],
];
const PAGES_FILE = /\.(tsx|jsx|ts|js|mdx?)$/;

/**
 * URLs the app answers without a Route Screen: route handlers, metadata files, MDX pages and the Pages Router next
 * to `app/`. A link to one is not a broken link; the caller counts it as `link-to-unmapped-route`.
 */
export function unmappedRouteMatcher(appDir: string, locales: string[]): (path: string) => boolean {
  const served: { id: string; regex: RegExp; bare: RegExp | null }[] = [];
  const add = (id: string): void => { const bare = withoutLocale(id); served.push({ id, regex: routePattern(id), bare: bare ? routePattern(bare) : null }); };
  walk(appDir, (dir, name) => {
    for (const [file, suffix] of APP_FILE_URL) if (file.test(name)) add((directoryToRoute(relative(appDir, dir)) + suffix).replace("//", "/"));
  });
  const pagesDir = join(dirname(appDir), "pages");
  if (existsSync(pagesDir)) walk(pagesDir, (dir, name) => {
    if (!PAGES_FILE.test(name) || /^_(app|document|error)\./.test(name)) return;
    const stem = name.replace(PAGES_FILE, "");
    add("/" + [...relative(pagesDir, dir).split(sep), stem === "index" ? "" : stem].filter(Boolean).join("/"));
  });
  return (path) => { const clean = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/"; return served.some((s) => (s.regex.test(clean) && (startsUnknown(clean) || localeFits(s.id, clean, locales))) || s.bare?.test(clean)); };
}

function walk(dir: string, visit: (dir: string, name: string) => void): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || entry.name === "node_modules" || entry.name.startsWith("@")) continue;
    if (!entry.isDirectory()) visit(dir, entry.name);
    else if (!entry.name.startsWith("_")) walk(join(dir, entry.name), visit); // `_folder` is never routed
  }
}
