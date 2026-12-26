import type * as t from "@babel/types";
import type { ScreenNode } from "../../schema/index.js";
import type { ParsedFile } from "../nextjs-app-router/parse-source-file.js";
import { collectRoutes } from "./route-tree.js";

export interface ReactRouteRegistry {
  screens: ScreenNode[];
  componentRoutes: Map<string, string>;
  /** Route by the `<Route>` or object that declares it, for links written there and not in a component. SHELL: a layout around everything; null: a route whose path cannot be read. */
  nodeRoutes: Map<t.Node, string | null>;
  shellComponents: Set<string>;
  /** Path a relative link starts from in a layout that has no path of its own; null when it wraps routes in more than one place. */
  layoutBases: Map<string, string | null>;
  /** Where `..` leads from a route: its parent route, not its parent folder. */
  parentRoutes: Map<string, string>;
  resolve(path: string): string | null;
}

export function buildReactRouteRegistry(files: ParsedFile[], rootDir: string, skip: (file: string) => void): ReactRouteRegistry {
  const componentRoutes = new Map<string, string>();
  const nodeRoutes = new Map<t.Node, string | null>();
  const shellComponents = new Set<string>();
  const layoutBases = new Map<string, string | null>();
  const seen = new Set<string>();
  const parentRoutes = new Map<string, string>();
  const wrapped = new Map<string, Set<string>>();
  const screens: ScreenNode[] = [];
  for (const route of collectRoutes(files, rootDir, skip)) {
    if (route.component && route.layout) shellComponents.add(route.component);
    const parent = canonicalPath(basePath(route.parent ?? "/"));
    if (route.path === null) {
      nodeRoutes.set(route.node, route.parent ? canonicalPath(route.parent) : route.layout ? SHELL : null);
      if (route.component && route.layout) {
        const known = layoutBases.get(route.component);
        const sameBase = route.parent !== undefined && (known === undefined || known === parent);
        layoutBases.set(route.component, sameBase ? parent : null);
      }
      continue;
    }
    const id = canonicalPath(route.path);
    const first = !seen.has(id);
    seen.add(id);
    nodeRoutes.set(route.node, id);
    // An index route repeats its parent's path: same screen, but its component owns the links on it.
    if (route.component && (first || !componentRoutes.has(route.component))) componentRoutes.set(route.component, id);
    for (const name of route.wrappers) wrapped.set(name, (wrapped.get(name) ?? new Set()).add(id));
    if (!first) continue;
    for (const path of [id, canonicalPath(basePath(route.path))]) if (!parentRoutes.has(path)) parentRoutes.set(path, parent);
    screens.push({ id, kind: "route", filePath: route.file, dynamic: id.includes("[") || undefined, catchAll: id.includes("[...") || undefined });
  }
  // A guard around many routes belongs to none of them; around one route it is part of that screen.
  for (const [name, ids] of wrapped) if (ids.size === 1 && !componentRoutes.has(name)) componentRoutes.set(name, [...ids][0]);
  screens.sort((a, b) => a.id.localeCompare(b.id));
  return { screens, componentRoutes, nodeRoutes, shellComponents, layoutBases, parentRoutes, resolve: resolver(screens) };
}

/** Source of an edge that belongs to every screen inside a layout. */
export const SHELL = "shell";

/** What a splat route adds to the path is known only at runtime: its children and `..` go by the part before it. */
export function basePath(path: string): string { return path.replace(/\/\*$/, "") || "/"; }
function canonicalPath(path: string): string { const clean = (path.replace(/\/+$/, "") || "/").replace(/:([^/]+)/g, "[$1]").replace(/\*/g, "[...rest]"); return clean.startsWith("/") ? clean : `/${clean}`; }
function resolver(screens: ScreenNode[]): (path: string) => string | null {
  const literals = (id: string): number => id.split("/").filter((part) => part && !part.startsWith("[")).length;
  // React Router ranks by how literal a route is, not by order. Splat routes stay out: they would accept every dead link.
  const candidates = screens.filter((s) => !s.id.includes("[...rest]")).map(({ id }) => ({ id, regex: new RegExp(`^${id.split("/").slice(1).map(segmentPattern).join("")}$`) })).sort((a, b) => literals(b.id) - literals(a.id));
  return (path) => { const clean = path.split(/[?#]/)[0].replace(/\/+$/, ""); return screens.find((s) => s.id === (clean || "/"))?.id ?? candidates.find((c) => c.regex.test(clean))?.id ?? null; };
}
function segmentPattern(part: string): string {
  const name = part.replace(/\?(\]?)$/, "$1"); // `:id?` and `en?` may be left out
  const pattern = /^\[.+\]$/.test(name) ? "/[^/]+" : `/${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
  return name === part ? pattern : `(?:${pattern})?`;
}
