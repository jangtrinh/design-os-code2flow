# Changelog (`design-os-code2flow`)

All notable changes to `design-os-code2flow` are documented in this file.

## [Unreleased]

### Fixed
- A mistyped flag or level (`--failon warn`, `--fail-on warning`, `--fail-on=warn`) was ignored and a CI gate stayed green. It is a usage error now (exit 2); `--flag=value` works. A single-dash flag (`-fail-on`), an extra argument and an empty value are refused too.
- `broken-link` covers the shared menu (layout, header, footer), and no longer reports route handlers, MDX and Pages Router pages, the base path of `[[...slug]]`, mail and phone links, or relative and script links in static HTML. A repo with a dead menu link fails `lint` for the first time.
- `snapshot` fails when no screen could be captured, and keeps the previous captures.
- `scan` fails when the project has no route the adapter can read, instead of writing an empty map.
- React Router: nested paths through every ancestor, index routes, route lists in a constant or a module, pages inside `Suspense` and guards, relative links; test and story files are no longer read.
- `run` exits 2 when the scan or the snapshot could not do its work. Exit 1 means only that lint found something.
- `lint --json`, `diff --json` and `paths --json` were cut at 64 KB when read through a pipe. The whole output is written before the command exits, and a reader that stops early (`| head`) is not an error.
- The plugin manifests and the security policy name the version of the package, 0.4.1. They said 1.0.0, which was never published.
- Static HTML: a page that is a link to a file outside the project is counted (`symlink-skipped`) and not read, as in the other adapters.
- `snapshot` stops when another app is running at the URL, and keeps the earlier captures. Before, it saved pictures of that app and reported success.
- `snapshot` counts a page that answers with an HTTP error as a failed capture. Before, a picture of the error page counted as captured.
- `snapshot` opens static pages by file name when the server has no short addresses (`python3 -m http.server`). Before, every page but the first was a picture of the 404 page.
- The project page, `llms.txt`, the cookbook and the plugin manifests describe the tool as it is: three web adapters, eight lint rules, twelve commands. They named frameworks, checks and an `audit` command that do not exist.
- The guides and the section `init` adds to `AGENTS.md` say `npx design-os-code2flow`. `npx code2flow` runs a different package. Repos that already have the section keep the old text.

### Added
- `code2flow --version` (or `-v`) prints the version of the package.

## [0.4.1] - 2026-10-20

### Changed
- License changed from MIT to the [PolyForm Shield License 1.0.0](LICENSE): free to use and modify, including for commercial work, but not to resell or to offer a competing product. Versions published before this release remain under MIT.

## Plugin packaging - 2026-10-14

Listed as 1.0.0 before. No package with that number was published; the version is the one in `package.json`.

### Added
- Standardized **AI-Ready Repository Delivery Package** (`.claude-plugin`, `.codex-plugin`, `.agents/plugins`, `.factory-plugin`).
- Added `/doctor` diagnostic command (`commands/doctor.md`, `prompts/doctor.md`) and offline `scripts/self_check.py`.
- Added 12-Section Editorial `README.md`, `PRIVACY.md`, `docs/cookbook.md`, and 13-engine `DESIGN:OS` ecosystem cross-links.
