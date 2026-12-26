export type Flags = Record<string, string | true>;

/** Flags that take a value: `--flag --other` or a trailing `--flag` is a usage error, not silently `true`. */
const VALUE_FLAGS = new Set(["url", "storage-state", "concurrency", "feature", "story", "out", "scale", "from", "to", "max", "dev", "fail-on", "email-env", "password-env", "path", "success-url"]);

/** Every flag a command reads. A flag missing here is refused: a typo such as `--failon warn` must not leave a CI gate green. */
const COMMAND_FLAGS: Record<string, readonly string[]> = {
  scan: [],
  init: ["no-skills"],
  run: ["url", "dev", "fail-on", "storage-state", "concurrency", "headed", "relogin"],
  paths: ["from", "to", "max", "shell", "json", "orphans", "dead-ends"],
  snapshot: ["url", "storage-state", "concurrency", "headed"],
  login: ["url", "manual", "email-env", "password-env", "path", "success-url"],
  serve: ["no-live"],
  export: ["feature", "out"],
  render: ["png", "pdf", "feature", "story", "out", "scale"],
  stories: [],
  lint: ["json", "fail-on"],
  diff: ["from", "json", "exit-code"],
};
const KNOWN_FLAGS = new Set([...VALUE_FLAGS, ...Object.values(COMMAND_FLAGS).flat(), "help"]);
const accepts = (command: string): readonly string[] | undefined => (Object.hasOwn(COMMAND_FLAGS, command) ? COMMAND_FLAGS[command] : undefined);
const FAIL_LEVELS = ["error", "warn", "info"];

/** Tiny argv parser: positionals + --flag value / --flag=value / --flag. No dependency needed for twelve commands. */
export function parseArgs(argv: string[]): { command: string; positionals: string[]; flags: Flags; errors: string[] } {
  const [command = "", ...rest] = argv;
  const positionals: string[] = []; const flags: Flags = {}; const errors: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "-h") { flags.help = true; continue; }
    if (/^-[a-z]/i.test(a)) { errors.push(unknownFlag(command, a)); continue; }
    if (!a.startsWith("--")) { positionals.push(a); continue; }
    const eq = a.indexOf("="); const name = a.slice(2, eq < 0 ? undefined : eq); const inline = eq < 0 ? undefined : a.slice(eq + 1); const next = rest[i + 1];
    if (!KNOWN_FLAGS.has(name)) errors.push(unknownFlag(command, `--${name}`));
    else if (!VALUE_FLAGS.has(name)) { if (inline === undefined) flags[name] = true; else errors.push(`--${name} takes no value`); }
    else if (inline) flags[name] = inline;
    else if (inline === undefined && next && !/^-(-|[a-z])/i.test(next)) { flags[name] = next; i++; }
    else errors.push(`--${name} needs a value`);
  }
  // `lint repo warn` is a `--fail-on` that got lost; only `stories scaffold <repo> <prd>` and `stories validate <repo>` take more than the repo.
  const expected = command !== "stories" ? 1 : positionals[0] === "scaffold" ? 3 : 2;
  if (accepts(command) && !errors.length) for (const extra of positionals.slice(expected)) errors.push(`unexpected argument "${extra}"`);
  return { command, positionals, flags, errors };
}

/** Flags the command does not take, and values outside what it accepts. Checked before the command starts anything. */
export function flagErrors(command: string, flags: Flags): string[] {
  const accepted = accepts(command); if (!accepted) return [];
  const errors = Object.keys(flags).filter((name) => !accepted.includes(name)).map((name) => unknownFlag(command, `--${name}`));
  const failOn = flags["fail-on"]; const concurrency = flags.concurrency;
  if (failOn !== undefined && !FAIL_LEVELS.includes(String(failOn))) errors.push(`--fail-on "${failOn}" is not a level; use error, warn or info`);
  if (concurrency !== undefined && !/^[1-9]\d*$/.test(String(concurrency))) errors.push(`--concurrency "${concurrency}" must be a positive integer`);
  return errors;
}

function unknownFlag(command: string, flag: string): string {
  const accepted = accepts(command); if (!accepted) return `unknown flag ${flag}`;
  return `unknown flag ${flag}; ${command} takes ${accepted.length ? accepted.map((f) => `--${f}`).join(", ") : "no flags"}`;
}
