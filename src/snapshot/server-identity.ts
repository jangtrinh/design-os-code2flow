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
    try { const r = await ctx.request.get(base + path, { maxRedirects: 0, timeout: ASK_TIMEOUT_MS, headers: { accept: "text/html,*/*;q=0.8" } }); return { status: r.status(), body: r.status() === 200 ? await r.text() : "" }; } catch { return null; }
  };
  let byFileName = false;
  const home = await ask("/"); if (!home) return { byFileName }; // nothing answers: the capture reports why
  const askAll = async (paths: (string | null)[]): Promise<(Answer | null)[]> => {
    const found: (Answer | null)[] = [];
    while (found.length < paths.length) found.push(...await Promise.all(paths.slice(found.length, found.length + concurrency).map((p) => (p ? ask(p) : null))));
    return found;
  };
  const urls = buildUrlMap(graph, samples);
  const pages = pick(graph.screens.flatMap((s) => (s.kind === "route" && !s.catchAll && !/\/[45]\d\d$/.test(s.id) && urls[s.id] && urls[s.id] !== "/" ? [{ url: urls[s.id]!, filePath: s.filePath, sampled: s.id.includes("[") }] : [])));
  const answers = await askAll(pages.map((p) => p.url));
  if (graph.framework === "static-html") {
    const named = await askAll(pages.map((p, i) => (answers[i]?.status === 404 ? `/${p.filePath}` : null)));
    named.forEach((answer, i) => { if (answer?.status === 200) { answers[i] = answer; byFileName = true; } });
  }
  const fixed = pages.flatMap((p, i) => (p.sampled ? [] : [{ url: p.url, status: answers[i]?.status }])); // a sample may name a record that is gone
  if (fixed.length > 1 && fixed.every((p) => p.status === 404)) return { byFileName, otherApp: `it answers 404 for ${fixed.map((p) => p.url).join(", ")}` };
  const shown = [{ url: "/", filePath: "index.html", answer: home }, ...pages.map((p, i) => ({ url: p.url, filePath: p.filePath, answer: answers[i] }))].flatMap((p) => (p.answer?.status === 200 ? [{ ...p, body: p.answer.body }] : []));
  const onePage = shown.length > 1 && shown.every((p) => p.body === shown[0].body);
  if (graph.framework === "nextjs-app-router") return { byFileName, otherApp: onePage && !shown[0].body.includes("/_next/") ? `it answers ${shown.map((p) => p.url).join(", ")} with one and the same page, and Next.js did not make it` : undefined };
  if (graph.framework === "static-html") return { byFileName, otherApp: otherTitle(rootDir, shown) };
  // Only a server that sends one page everywhere sends index.html as it is; pages rendered on the server have their own titles.
  const file = onePage ? ["index.html", "public/index.html"].find((f) => existsSync(join(rootDir, f))) : undefined;
  return { byFileName, otherApp: file && otherTitle(rootDir, [{ ...shown[0], filePath: file }]) };
}

/**
 * Fixed addresses before sampled ones, and named files before folders: only those show whether a server knows short
 * addresses. Then one page of every section before a second of any: a whole section may be hidden from a visitor
 * without a session.
 */
function pick<T extends { url: string; filePath: string; sampled: boolean }>(pages: T[]): T[] {
  const seen = new Map<string, number>();
  const rank = (p: T): number => (p.sampled ? 2 : 0) + (p.filePath.endsWith("index.html") ? 1 : 0);
  const ranked = pages.map((page) => { const key = `${rank(page)} ${page.url.split("/")[1]}`; const turn = (seen.get(key) ?? 0) + 1; seen.set(key, turn); return { page, turn }; });
  return ranked.sort((a, b) => rank(a.page) - rank(b.page) || a.turn - b.turn).slice(0, PAGES_ASKED).map(({ page }) => page);
}

/** Set when no page carries the title its HTML file has. A title filled in by a build proves nothing. */
function otherTitle(rootDir: string, pages: { url: string; filePath: string; body: string }[]): string | undefined {
  let first: string | undefined;
  for (const { url, filePath, body } of pages) {
    const expected = titleOf(rootDir, filePath); if (!expected || /[{<%$]/.test(expected)) continue;
    const served = title(body); if (served.includes(expected)) return undefined; // "Orders | Desk" is still "Desk"
    first ??= `the page at ${url} ${served ? `is titled "${served}"` : "has no title"}, but ${filePath} says "${expected}"`;
  }
  return first;
}
function titleOf(rootDir: string, file: string): string { try { return isInside(rootDir, join(rootDir, file)) ? title(readFileSync(join(rootDir, file), "utf8")) : ""; } catch { return ""; } }
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function title(html: string): string {
  const raw = html.replace(/<!--[\s\S]*?-->/g, "").match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const text = raw.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, name) => (dec || hex ? String.fromCodePoint(Math.min(0x10ffff, dec ? Number(dec) : parseInt(hex, 16))) : ENTITIES[name.toLowerCase()] ?? whole));
  return text.replace(/\s+/g, " ").trim();
}
