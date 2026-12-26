import { existsSync, readdirSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import type { Counters, ScreenNode } from "../../schema/index.js";
import type { RouteResolver } from "../adapter-types.js";

/** Recursively lists the project's HTML files, excluding hidden and dependency directories. A link that leads out of the project is counted, not read. */
export function htmlPaths(
  rootDir: string,
  counters: Counters,
  directory = rootDir,
): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "node_modules" || entry.name.startsWith(".")
        ? []
        : htmlPaths(rootDir, counters, fullPath);
    }
    if (!entry.name.endsWith(".html")) return [];
    const file = relative(rootDir, fullPath);
    if (entry.isSymbolicLink() && !isInside(rootDir, fullPath)) {
      counters[file] = { "symlink-skipped": 1 };
      return [];
    }
    return [file];
  });
}

/** Whether a path is part of the project once every link on the way is followed. */
export function isInside(rootDir: string, path: string): boolean {
  try {
    // `native` returns the case on disk: a root typed in another case is still the same folder.
    const rest = relative(
      realpathSync.native(rootDir),
      realpathSync.native(path),
    );
    return rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest);
  } catch {
    return false; // the link leads nowhere
  }
}

/** Converts an HTML file path to its canonical route-screen id. */
export function routeForHtmlFile(file: string): string {
  const stem = file.replace(/\.html$/, "");
  const route = stem === "index" ? "/" : `/${stem.replace(/\/index$/, "")}`;
  return route.replace(/\/{2,}/g, "/");
}

/** Builds the framework-neutral resolver for concrete static-site routes. */
export function createStaticHtmlResolver(screens: ScreenNode[]): RouteResolver {
  return {
    screens,
    resolve(path: string): string | null {
      const clean =
        path
          .split(/[?#]/)[0]
          .replace(/\/{2,}/g, "/")
          .replace(/\/+$/, "") || "/";
      return screens.some((screen) => screen.id === clean) ? clean : null;
    },
  };
}

/** Returns whether the root is a framework project that static HTML must not claim. */
export function hasPackageManifest(rootDir: string): boolean {
  return existsSync(join(rootDir, "package.json"));
}
