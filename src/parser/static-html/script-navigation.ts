import type { ActionEdge, Counters, ScreenNode } from "../../schema/index.js";
import type { RouteResolver } from "../adapter-types.js";
import { targetForHtmlHref } from "./html-link-targets.js";
import type { HtmlFile } from "./screen-edges.js";

/** Finds literal location.href and window.open navigation in one HTML source file. */
export function locationEdgesForHtmlFile(
  file: HtmlFile,
  rootDir: string,
  resolver: RouteResolver,
  stateScreens: Map<string, ScreenNode>,
  counters: Counters,
  nextId: () => string,
): ActionEdge[] {
  const edges: ActionEdge[] = [];
  const navigation =
    /(?:location\.href|window\.open)\s*(?:=|\()\s*["']([^"']+)["']/g;
  for (const match of file.source.matchAll(navigation)) {
    const href = match[1];
    const target = targetForHtmlHref(
      file,
      href,
      rootDir,
      resolver,
      stateScreens,
      counters,
    );
    if (!target) continue;
    const index = match.index ?? 0;
    edges.push({
      id: nextId(),
      source: file.route,
      target,
      trigger: "script navigation",
      confidence: "high",
      pattern: "location-href-literal",
      evidence: {
        file: file.file,
        line: file.source.slice(0, index).split("\n").length,
      },
      scope: "screen",
      resolved: !/^(external|missing):/.test(target),
      href,
    });
  }
  return edges;
}
