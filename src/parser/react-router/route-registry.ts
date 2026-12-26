import type * as t from "@babel/types";
import type { ScreenNode } from "../../schema/index.js";
import type { ParsedFile } from "../nextjs-app-router/parse-source-file.js";
import { collectRoutes } from "./route-tree.js";

export interface ReactRouteRegistry {
  screens: ScreenNode[];
  componentRoutes: Map<string, string>;
  /** Route by the JSX written in its `element`, for links that sit there and not in a component. */
  elementRoutes: Map<t.Node, string>;
  shellComponents: Set<string>;
  /** Where `..` leads from a route: its parent route, not its parent folder. */
  parentRoutes: Map<string, string>;
  resolve(path: string): string | null;
}

export function buildReactRouteRegistry(files: ParsedFile[], rootDir: string, skip: (file: string) => void): ReactRouteRegistry {
  const componentRoutes = new Map<string, string>();
  const elementRoutes = new Map<t.Node, string>();
  const shellComponents = new Set<string>();
  const parentRoutes = new Map<string, string>();
  const wrapped = new Map<string, Set<string>>();
  const screens: ScreenNode[] = [];
  for (const route of collectRoutes(files, rootDir, skip)) {
    if (route.component && route.layout) shellComponents.add(route.component);
    if (route.path === null) continue;
    const id = canonicalPath(route.path);
    const first = !parentRoutes.has(id);
    if (route.element) elementRoutes.set(route.element, id);
    // An index route repeats its parent's path: same screen, but its component owns the links on it.
    if (route.component && (first || !componentRoutes.has(route.component))) componentRoutes.set(route.component, id);
    for (const name of route.wrappers) wrapped.set(name, (wrapped.get(name) ?? new Set()).add(id));
    if (!first) continue;
    parentRoutes.set(id, canonicalPath(route.parent ?? "/"));
    screens.push({ id, kind: "route", filePath: route.file, dynamic: id.includes("[") || undefined, catchAll: id.includes("[...") || undefined });
  }
  // A guard around many routes belongs to none of them; around one route it is part of that screen.
  for (const [name, ids] of wrapped) if (ids.size === 1 && !componentRoutes.has(name)) componentRoutes.set(name, [...ids][0]);
  screens.sort((a, b) => a.id.localeCompare(b.id));
  return { screens, componentRoutes, elementRoutes, shellComponents, parentRoutes, resolve: resolver(screens) };
}

function canonicalPath(path: string): string { const clean = (path.replace(/\/+$/, "") || "/").replace(/:([^/]+)/g, "[$1]").replace(/\*/g, "[...rest]"); return clean.startsWith("/") ? clean : `/${clean}`; }
function resolver(screens: ScreenNode[]): (path: string) => string | null {
  const candidates = screens.map((screen) => ({ id: screen.id, regex: new RegExp(`^${screen.id.split("/").map((part) => part === "[...rest]" ? ".+" : /^\[.+\]$/.test(part) ? "[^/]+" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("/")}$`) })).sort((a, b) => Number(a.id.includes("[...")) - Number(b.id.includes("[...")));
  return (path) => { const clean = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/"; return screens.find((s) => s.id === clean)?.id ?? candidates.find((c) => !c.id.includes("[...rest]") && c.regex.test(clean))?.id ?? null; };
}
