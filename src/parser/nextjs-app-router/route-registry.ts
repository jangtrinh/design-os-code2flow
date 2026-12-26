import { knownLocales } from "./locale-samples.js";
import { unmappedRouteMatcher } from "./unmapped-routes.js";
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { routePattern, type ScreenNode } from "../../schema/index.js";

const PAGE_FILES = new Set(["page.tsx", "page.jsx", "page.ts", "page.js"]);

/** Directory segments that never contribute to the URL. */
function isTransparentSegment(segment: string): boolean {
  return segment.startsWith("(") && segment.endsWith(")"); // route group
}

/** Segments that mark subtrees we do not treat as user screens. */
function isSkippedSubtree(segment: string): boolean {
  return segment === "api" || segment.startsWith("@") || segment.startsWith("_") || segment === "node_modules";
}

/** Converts an App Router directory path (relative to appDir) into a route id such as "/blog/[slug]". */
export function directoryToRoute(relDir: string): string {
  const parts = relDir.split(sep).filter((p) => p.length > 0 && !isTransparentSegment(p));
  return "/" + parts.join("/");
}

export interface RouteRegistry {
  screens: ScreenNode[];
  /** Resolves a concrete or parametric path ("/iam/users/anhnt" or "/iam/users/[id]") to a route screen id. */
  resolve(path: string): string | null;
  /** True when the app serves this path without a Route Screen (route handler, metadata file, MDX or Pages Router page). */
  servesUnmapped(path: string): boolean;
}

/** Leading `[locale]` / `[lang]` segment of a route id. */
const LOCALE_SEGMENT = /^\/\[(locale|lang|language)\]/;

/** Stands in a path for a `${…}` whose value is only known at runtime. */
export const UNKNOWN_SEGMENT = "__dyn__";

/** `/about` is `/[locale]/about`, not `/[locale]` with locale "about", when the app declares its locales. */
export function localeFits(routeId: string, path: string, locales: string[]): boolean {
  return !LOCALE_SEGMENT.test(routeId) || !locales.length || locales.includes(path.split("/")[1] ?? "");
}

/** `/${…}/about`: the first segment is known only at runtime, so it may be a locale. */
export function startsUnknown(path: string): boolean { return path.split("/")[1] === UNKNOWN_SEGMENT; }

/** `/[locale]/about` → `/about`, the way next-intl apps link to it; null for a route without a locale segment. */
export function withoutLocale(routeId: string): string | null {
  return LOCALE_SEGMENT.test(routeId) ? routeId.replace(LOCALE_SEGMENT, "") || "/" : null;
}

/** Walks appDir for page files and builds the Route Screen list plus a path resolver. */
export function buildRouteRegistry(rootDir: string, appDir: string, locales: string[] = knownLocales(rootDir)): RouteRegistry {
  const screens: ScreenNode[] = [];
  walk(appDir, appDir, rootDir, screens);
  screens.sort((a, b) => a.id.localeCompare(b.id));
  const matchers = screens.map((s) => ({ id: s.id, regex: routePattern(s.id), staticDepth: s.id.split("/").filter((p) => !p.startsWith("[")).length }));
  // Prefer the most static match so "/idp/404" beats "/iam/[...slug]" style overlaps.
  matchers.sort((a, b) => b.staticDepth - a.staticDepth);
  // next-intl style apps link without the locale prefix (`/bang-gia` → `/[locale]/bang-gia`): try the locale-less shape last.
  const localeless = screens.flatMap((s) => { const stripped = withoutLocale(s.id); return stripped ? [{ id: s.id, stripped }] : []; });
  const localelessMatchers = localeless.map((m) => ({ id: m.id, regex: routePattern(m.stripped), staticDepth: m.stripped.split("/").filter((p) => !p.startsWith("[")).length })).sort((a, b) => b.staticDepth - a.staticDepth);
  return {
    screens,
    servesUnmapped: unmappedRouteMatcher(appDir, locales),
    resolve(path: string): string | null {
      const clean = path.split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
      const exact = screens.find((s) => s.id === clean);
      if (exact) return exact.id;
      const hit = matchers.find((m) => m.regex.test(clean) && localeFits(m.id, clean, locales));
      if (hit) return hit.id;
      const bare = localeless.find((m) => m.stripped === clean) ?? localelessMatchers.find((m) => m.regex.test(clean));
      if (bare) return bare.id;
      // `/${locale}/about`: only when no route takes the unknown first segment as its own, as `/[locale]/[slug]` does for `/${slug}`.
      return startsUnknown(clean) ? matchers.find((m) => m.regex.test(clean))?.id ?? null : null;
    },
  };
}

function walk(dir: string, appDir: string, rootDir: string, out: ScreenNode[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    // Neither isDirectory() nor the PAGE_FILES check below discriminates a symlink from a real file/dir:
    // a symlinked `page.tsx` pointing outside the repo would otherwise become a Route Screen.
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (isSkippedSubtree(entry.name)) continue;
      walk(join(dir, entry.name), appDir, rootDir, out);
    } else if (PAGE_FILES.has(entry.name)) {
      const id = directoryToRoute(relative(appDir, dir));
      out.push({
        id,
        kind: "route",
        filePath: relative(rootDir, join(dir, entry.name)),
        dynamic: /\[[^.\]]+\]/.test(id) || undefined,
        catchAll: /\[\.\.\./.test(id) || undefined,
      });
    }
  }
}
