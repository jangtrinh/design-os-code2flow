import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { main } from "../../src/cli/index.js";

/** A throwaway target repo written from a path → source map. */
export function tempRepo(tag: string, files: Record<string, string>): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), `code2flow-${tag}-`));
  for (const [file, source] of Object.entries(files)) { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), source); }
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** Runs the CLI in-process and returns its exit code with everything it printed. */
export function cli(...argv: string[]): Promise<{ code: number; out: string }> {
  const lines: string[] = []; const log = console.log, error = console.error;
  console.log = (line: string) => lines.push(String(line)); console.error = (line: string) => lines.push(String(line));
  return main(argv).then((code) => ({ code, out: lines.join("\n") })).finally(() => { console.log = log; console.error = error; });
}
