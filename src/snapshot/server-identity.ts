import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isInside } from "../parser/static-html/route-registry.js";
import type { CanonicalFlowGraph, RouteSamples } from "../schema/index.js";
import type { ContextLike } from "./playwright-runtime.js";
import { buildUrlMap } from "./url-map.js";

export interface ServerIdentity {
  /** Why the server cannot be serving this app; undefined when nothing speaks against it. */
  otherApp?: string;
  /** The server knows static pages only by file name (`/about.html`, not `/about`). */
  byFileName: boolean;
}
interface Answer { status: number; body: string }

const PAGES_ASKED = 8;
const ASK_TIMEOUT_MS = 20_000; // a dev server compiles a page on its first request

/**
 * Asks for a few known pages before anything is captured: pictures of another app on the same port would replace the
 * last good ones and look like a successful run. Only an answer that contradicts the source counts; no answer, a redirect
 * or a sign-in wall proves nothing and is left to the capture itself.
 */
export async function identifyServer(rootDir: string, graph: CanonicalFlowGraph, samples: RouteSamples, base: string, ctx: ContextLike, concurrency: number): Promise<ServerIdentity> {
  const ask = async (path: string): Promise<Answer | null> => {
    try { const r = await ctx.request.get(base + path, { maxRedirects: 0, timeout: ASK_TIMEOUT_MS }); return { status: r.status(), body: r.status() === 200 ? await r.text() : "" }; } catch { return null; }
  };
  let byFileName = false;
  const home = await ask("/"); if (!home) return { byFileName }; // nothing answers: the capture reports why
  const askAll = async (paths: (string | null)[]): Promise<(Answer | null)[]> => {
    const found: (Answer | null)[] = [];
    while (found.length < paths.length) found.push(...await Promise.all(paths.slice(found.length, found.length + concurrency).map((p) => (p ? ask(p) : null))));
    return found;
  };
  const urls = buildUrlMap(graph, samples);
  const pages = spread(graph.screens.flatMap((s) => (s.kind === "route" && !s.catchAll && urls[s.id] && urls[s.id] !== "/" ? [{ url: urls[s.id]!, filePath: s.filePath }] : [])));
  const answers = await askAll(pages.map((p) => p.url));
  if (graph.framework === "static-html") {
    const named = await askAll(pages.map((p, i) => (answers[i]?.status === 404 ? `/${p.filePath}` : null)));
    named.forEach((answer, i) => { if (answer?.status === 200) { answers[i] = answer; byFileName = true; } });
  }
  const list = pages.map((p) => p.url).join(", ");
  if (pages.length > 1 && answers.every((a) => a?.status === 404)) return { byFileName, otherApp: `it answers 404 for ${list}` };
  // Next.js writes the address into every page it renders, so two of its pages are never the same bytes.
  if (graph.framework === "nextjs-app-router" && pages.length > 1 && answers.every((a) => a?.status === 200 && a.body === answers[0]?.body)) return { byFileName, otherApp: `it answers ${list} with one and the same page, and this is a Next.js project` };
  return { byFileName, otherApp: otherTitle(rootDir, graph, [["/", home], ...pages.map((p, i): [string, Answer | null] => [p.url, answers[i]])], (url) => (url === "/" ? "index.html" : pages.find((p) => p.url === url)!.filePath)) };
}

/** One page of every section before a second of any: a whole section may be hidden from a visitor without a session. */
function spread<T extends { url: string }>(pages: T[]): T[] {
  const seen: Record<string, number> = {};
  return pages.map((page) => { const section = page.url.split("/")[1]; return { page, turn: (seen[section] = (seen[section] ?? 0) + 1) }; }).sort((a, b) => a.turn - b.turn).slice(0, PAGES_ASKED).map(({ page }) => page);
}

/** Set when no page carries the title its HTML file has. Next.js has no such file; a title filled in by a build proves nothing. */
function otherTitle(rootDir: string, graph: CanonicalFlowGraph, answers: [string, Answer | null][], staticFile: (url: string) => string): string | undefined {
  const spaFile = graph.framework === "react-router" ? ["index.html", "public/index.html"].find((f) => existsSync(join(rootDir, f))) : undefined;
  let first: string | undefined;
  for (const [url, answer] of answers) {
    const file = graph.framework === "static-html" ? staticFile(url) : spaFile; if (!file || answer?.status !== 200) continue;
    const expected = titleOf(rootDir, file); if (!expected || /[{<%$]/.test(expected)) continue;
    const served = title(answer.body); if (served.includes(expected)) return undefined; // "Orders | Desk" is still "Desk"
    first ??= `the page at ${url} ${served ? `is titled "${served}"` : "has no title"}, but ${file} says "${expected}"`;
  }
  return first;
}
function titleOf(rootDir: string, file: string): string { try { return isInside(rootDir, join(rootDir, file)) ? title(readFileSync(join(rootDir, file), "utf8")) : ""; } catch { return ""; } }
function title(html: string): string { return (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim(); }
