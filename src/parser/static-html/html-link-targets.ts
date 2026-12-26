import { posix } from "node:path";
import type { Counters, ScreenNode } from "../../schema/index.js";
import type { RouteResolver } from "../adapter-types.js";
import type { HtmlFile } from "./screen-edges.js";
import { EXTERNAL_HREF, isLocalAssetHref } from "../asset-link.js";

/** Resolves a literal HTML href to a route, State Screen, or external target. */
export function targetForHtmlHref(
  file: HtmlFile,
  href: string,
  rootDir: string,
  resolver: RouteResolver,
  stateScreens: Map<string, ScreenNode>,
  counters: Counters,
): string | null {
  if (href.startsWith("#")) {
    const id = `${file.route}${href}`;
    if (stateScreens.has(id)) return id;
    incrementCounter(counters, file.file, "anchor-hash");
    return null;
  }
  if (EXTERNAL_HREF.test(href)) {
    incrementCounter(
      counters,
      file.file,
      href.startsWith("mailto:") ? "mailto-link" : "external-link",
    );
    return `external:${href}`;
  }
  if (isLocalAssetHref(rootDir, href, file.file)) {
    incrementCounter(counters, file.file, "asset-link");
    return null;
  }
  const path = resolveHtmlHref(file.file, href);
  const route = resolver.resolve(path);
  if (!route) return `missing:${path.split(/[?#]/)[0]}`;
  const tab = path.match(/[?&]tab=([^&#]+)/);
  if (!tab) return route;
  const value = decodeURIComponent(tab[1]);
  const id = `${route}?tab=${value}`;
  if (!stateScreens.has(id))
    stateScreens.set(id, {
      id,
      kind: "tab",
      parentScreenId: route,
      label: `${value} tab`,
      filePath:
        resolver.screens.find((screen) => screen.id === route)?.filePath ??
        file.file,
    });
  return id;
}

/** Relative links are relative to the file's folder: `docs/index.html` is the route `/docs`, but its `guide.html` is `/docs/guide`. An empty path stays on the page. */
function resolveHtmlHref(file: string, href: string): string {
  const [path] = href.split(/[?#]/);
  const target = path.startsWith("/")
    ? path
    : posix.join("/", path ? posix.dirname(file) : file, path);
  const route = posix
    .normalize(target)
    .replace(/\.html$/, "")
    .replace(/\/index$/, "");
  return (route || "/") + href.slice(path.length);
}

function incrementCounter(
  counters: Counters,
  file: string,
  counter: string,
): void {
  const perFile = counters[file] ?? {};
  perFile[counter] = (perFile[counter] ?? 0) + 1;
  counters[file] = perFile;
}
