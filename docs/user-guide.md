# Code2Flow user guide

Code2Flow turns your web app's code into a local **Flow Canvas** of Route Screens, State Screens, and User Flow Edges. Nothing from the app, its graph, or its captures is uploaded.

Use `/path/to/your-app` below as the folder containing the app you want to map.

## 0. Check the requirements

You need Node.js 20 or newer, Google Chrome, and a development server command for the app. Code2Flow uses Chrome locally to capture the app; it starts the configured command itself for `run` unless you give it an already-running URL.

What you see: Node reports a version beginning with `v20` or later, and Chrome is installed.

If it fails: install Node 20+ and Google Chrome, then make sure the app starts locally with its usual development command before continuing.

## 1. Install Code2Flow

```bash
npm i -g design-os-code2flow
code2flow
```

What you see: a list of `scan`, `init`, `run`, `paths`, `snapshot`, `login`, `serve`, `export`, `render`, `stories`, `lint`, and `diff`.

If it fails: confirm that `npm` is on your PATH and rerun after installing Node 20+.

## 2. Set up the app folder

```bash
code2flow init /path/to/your-app
```

What you see: Code2Flow creates or keeps `code2flow.config.json`, adds `.code2flow/` to `.gitignore`, adds a Code2Flow section to `AGENTS.md` or `CLAUDE.md`, and copies the three agent skills unless you choose `--no-skills`. The config records the app's local server URL; the viewer itself always uses `127.0.0.1:4317`.

If it fails: check that the path is the app root and that you can write there. Rerunning `init` is safe.

## 3. Create the first Flow Canvas

```bash
code2flow run /path/to/your-app
```

What you see: one summary line with Screen Nodes, User Flow Edges, captures, failed captures, and lint errors. The command scans, captures, validates a Story Manifest when present, lints, writes an offline export, and stops the server it started. It also writes `.code2flow/run-summary.json`.

![Terminal run](assets/terminal-run.gif)

*Caption: A successful run prints the scan and capture summary before the offline export is ready.*

Exit codes:

| Code | Meaning | What to do |
| --- | --- | --- |
| `0` | The run completed with no lint errors. | Open the export or start the viewer. |
| `1` | The run completed, but lint found a broken link. | Run `code2flow lint /path/to/your-app` and fix or review the listed link. |
| `2` | The run did not start or finish. | Read the one-line error; common causes are no `serverUrl`, a busy configured port, a failed dev server, another app running at the URL, or a malformed Story Manifest. |

If your app is already running, use its exact URL instead of starting another server:

```bash
code2flow run /path/to/your-app --url http://127.0.0.1:3000
```

If it fails: do not choose another port automatically. Start the app at the configured URL, or update `serverUrl` and `devCommand` in [the configuration reference](config-reference.md).

## 4. Explore the viewer

```bash
code2flow serve /path/to/your-app
```

What you see: a local viewer at `http://127.0.0.1:4317`. Leave this terminal running while you explore; press `Ctrl+C` when you are done.

If it fails: run `code2flow run /path/to/your-app` or `code2flow scan /path/to/your-app` first so `.code2flow/graph.json` exists. If port 4317 is in use, stop the process using it; Code2Flow does not select a different viewer port.

### Start at the product map

The product map groups Route Screens by feature. Click a feature card to open its feature page.

![Product map](assets/product-map.png)

*Caption: The product map is the shortest way to choose a feature before inspecting its screens.*

### Inspect a feature

Use **Inspect** for the feature canvas. Click a Screen Node to open the Inspector panel with its route, screenshot, State Screen count, and incoming/outgoing evidence. Click an edge pill to inspect the associated User Flow Edge.

![Feature inspect](assets/feature-inspect.png)

*Caption: Inspect shows the feature canvas; selecting a Screen Node opens the Inspector panel.*

![Inspector edge](assets/inspector-edge.png)

*Caption: An edge pill opens its transition details and source evidence.*

The left rail lists features and keeps the legend pinned at its bottom. Hover every canvas icon for its tooltip. Frame titles use real screen titles, not route slugs; the route is available in the Inspector.

![Rail legend](assets/rail-legend.png)

*Caption: The rail keeps feature navigation above the transition legend.*

### Present a story

Choose **Present** to show one canvas lane at a time. Both sidebars are hidden so the story has the full canvas. Use this for a clean walkthrough; `Escape` returns to Inspect.

![Present lane](assets/present-lane.png)

*Caption: Present mode removes the rails and leaves one story lane on the canvas.*

### Play every step, then present it on the Stage

Choose **Play** to see a grid of every step in the selected story. Click a card (or press `Enter`) to open the **Stage**: one step at audience scale, with the story title and `3 / 4` counter in the dock, the step's caption under the screen, and a filmstrip of the story's screens. Arrow keys move between steps in both views; `Escape` returns from the Stage to the grid. Existing `…/play/<n>/focus` links open the Stage.

![Play gallery](assets/play-gallery.png)

*Caption: Play mode puts every story step in a selectable capture gallery.*

![Stage](assets/stage-live.png)

*Caption: The Stage shows one step at audience scale; here the running app, view only, with the caption band and the filmstrip.*

What the Stage shows depends on where you are:

| Where | Screen shown | Source chip |
| --- | --- | --- |
| `code2flow serve` with the app running on this machine | The live app, view only; `E` hands it your clicks and keys | *Live app, view only* / *Live: you control the app* |
| `serve` without a reachable app, or `serve --no-live` | The captured Screen Preview | *Captured screen* and the one-line reason in the tooltip and the serve log |
| An export (hand-out) | The captured Screen Preview, always | *Captured screen* |

Live view needs all of: `serve` (not an export), a `stage.url` or `serverUrl` in `code2flow.config.json` that points at `127.0.0.1`, `localhost` or `[::1]`, an app that answers there when `serve` starts, and no `X-Frame-Options` / `frame-ancestors` refusal from the app. When any of these is missing the Stage stays captured and says why (`stage  captured · nothing answers at http://127.0.0.1:3000`). A step whose screen has no URL (a `#` local-state overlay) shows its capture with the trigger label so you can open it by hand in Live.

Stepping without a page reload needs the **Stage bridge** in the app, one line in development only:

```ts
import { installStageBridge } from "design-os-code2flow/stage-bridge";
if (import.meta.env.DEV) installStageBridge({ navigate: (path) => router.navigate(path) });
```

Without it every step is a page load (the chip says *each step reloads the page*), view-only cannot scroll the app, and Live shows an **Exit live** button because keys inside the app cannot reach the Stage. The bridge activates only when the app is framed by the Stage on `127.0.0.1:4317`, and it never sends page content to the viewer.

![Stage notes](assets/stage-notes.png)

*Caption: `N` opens the presenter notes beside the step: the cue (what to do) and the note (what to point at).*

Stage keys:

| Key | Action |
| --- | --- |
| `←` / `→`, `Page Up` / `Page Down` | Previous / next step. |
| `Home` / `End` | First / last step. |
| `E` | Live: the app takes your clicks and keys. Stepping or `Escape` leaves Live and restores the step. |
| `C` | Show or hide the caption band. |
| `N` | Presenter notes (cue + note). |
| `I` | Evidence: the trigger, confidence and `file:line` of this step. |
| `L` | Next language from the manifest's `locales`; the app follows when `stage.localeParam` is set. |
| `F` | Full screen. |
| `?` | This list. |
| `Escape` | Leave Live, then close the panel, then back to the grid. |

Captions, notes, cues, the audience names of screens and the languages come from the Story Manifest (v3); see [the configuration reference](config-reference.md#code2flowstoriesjson-story-manifest). Without them the Stage shows the captured screen titles.

### Read State Screens and zoom

Modals, dropdowns, tooltips, and drawers appear as tinted State Screens under their Route Screen. Hover-opened overlays can be captured when the trigger has a literal `data-testid` or `id`; see [Hover states](adapters.md#hover-states).

![State Screens](assets/state-frames.png)

*Caption: Tinted frames distinguish State Screens from Route Screens.*

Use the mouse wheel or pinch gesture to zoom, and drag to pan. The canvas deliberately shows less detail at far zoom levels so the map stays readable.

| Key | Action |
| --- | --- |
| `⌘K` or `Ctrl+K` | Find a screen or story by its audience name, real title or id (accents optional: `phe duyet` finds `Phê duyệt`). In Play or on the Stage, `Enter` opens the Stage. |
| `/` | Open the same finder. |
| `+` / `-` | Zoom in / out. |
| `F` | Fit the canvas. |
| `[` / `]` | Previous / next story. |
| Arrow keys or `Page Up` / `Page Down` | Previous / next step in Present or Play. |
| `P` | Open Present. |
| `Escape` | Close the current panel or return one level. |

If a control is unclear: hover its icon for a tooltip, or use the help button on the canvas for the transition legend and shortcut reminder.

## 5. Turn a PRD into story lanes with a coding agent

First create a graph, then scaffold a prompt pack from your PRD:

```bash
code2flow stories scaffold /path/to/your-app docs/prd/checkout.md
```

What you see: `.code2flow/stories-prompt.md`, containing the PRD text, allowed Screen Node ids, and the Story Manifest shape.

If it fails: run `code2flow scan /path/to/your-app` first, and give the full path to the PRD file.

Give the generated prompt pack to your coding agent with the installed `code2flow-stories-from-prd` skill. The agent writes `code2flow.stories.json`; then validate its claims against the graph:

```bash
code2flow stories validate /path/to/your-app
```

What you see: unknown Screen Nodes and PRD transitions not detected in code. These are drift signals to review, not details Code2Flow silently removes.

If it fails: fix malformed JSON or the reported manifest structure, then validate again.

## 6. Ask path questions

```bash
code2flow paths /path/to/your-app --from / --to "/docs/[...parts]"
code2flow paths /path/to/your-app --orphans
code2flow paths /path/to/your-app --dead-ends
```

What you see: the shortest source-evidenced path, or screens that nothing reaches / that lead nowhere. Each path hop includes its Action Trigger, Transition Confidence, and `file:line` evidence.

If it fails: copy the exact Screen Node id from the graph or viewer. Use `--shell` when the start screen is reached only through shell navigation. See the `code2flow-answer-flow-questions` skill for agent-friendly question routing.

## 7. Make hand-outs

```bash
code2flow export /path/to/your-app
code2flow render /path/to/your-app --png --pdf
```

What you see: `export` writes a self-contained HTML file that opens offline. `render` writes PNGs for the product map, features, and stories plus a PDF hand-out.

If it fails: run `code2flow run /path/to/your-app` first. Use `--feature`, `--story`, `--out`, or `--scale` to narrow a render. When a whole-app export would exceed 14 MB, Code2Flow splits screenshots into one HTML file per feature; each file still carries the full graph.

## 8. Sign in for an app behind authentication

Put the test account in environment variables (never in the repo) and tell Code2Flow their names in `code2flow.config.json`:

```json
{ "login": { "path": "/login", "emailEnv": "MYAPP_EMAIL", "passwordEnv": "MYAPP_PASSWORD", "successUrl": "/dashboard" } }
```

```bash
export MYAPP_EMAIL="…" MYAPP_PASSWORD="…"
code2flow run /path/to/your-app          # signs in headless before capturing; summary shows `login: ok`
code2flow login /path/to/your-app --url http://127.0.0.1:3000   # the same sign-in on its own
```

What you see: `login: ok` in the run summary and `.code2flow/storage-state.json` saved; later runs reuse it (`--relogin` forces a new sign-in). Code2Flow finds the email field, the password field and the submit button itself; set `login.selectors` when the form is unusual. Values are read from the environment at run time and are never written to the config, the graph, the export or the logs.

If it fails: the one-line message names the missing variable (`login: missing MYAPP_EMAIL`) or the selector that did not match. Without credentials the run continues and reports `login: skipped (no MYAPP_EMAIL)`; captures of protected pages then show the sign-in page. For Google/SSO-only apps use `code2flow login … --manual`: a Chrome window opens, sign in by hand, press Enter, and the session is saved the same way.

## 9. Work with Claude Code or Codex

`init` adds a Code2Flow section to `AGENTS.md` or `CLAUDE.md` and installs three skills in `.claude/skills/`:

- `code2flow-map-codebase` — initialize, run, and report a Flow Canvas.
- `code2flow-answer-flow-questions` — answer reachability and evidence questions from `.code2flow/graph.json`.
- `code2flow-stories-from-prd` — turn a PRD into a validated Story Manifest.

Example prompt for either agent:

```text
Use code2flow-map-codebase to map /path/to/your-app. Run the local scan and capture, report Screen Nodes, User Flow Edges by Transition Confidence, capture gaps, lint findings, and the offline export path. Do not change the target app's source.
```

If the agent cannot find the skill: copy the package's `.claude/skills/` directory into the target repo, or rerun `code2flow init /path/to/your-app` without `--no-skills`.

## 10. Troubleshooting

| Problem | What it means | Next action |
| --- | --- | --- |
| Port already in use | `run` found something on the configured app port, or `serve` cannot claim 4317. | Stop the conflicting process; do not switch ports automatically. |
| No adapter detected | The target does not match a shipped Next.js App Router, React Router, or static HTML adapter. | Check [adapters](adapters.md) and run the tool from the app root. |
| *is not serving this app* | Another app answers at the URL, or this one runs under a base path. | Start the right app, or add the base path to `--url`. |
| Screenshots missing | A capture failed (also when the page answers with an HTTP error), has no URL, is login-gated, or was clipped at the cap. | Read `.code2flow/run-summary.json` and lint output; use `login` or fix the app server. |
| Dynamic route without a sample | Code2Flow knows `/products/[slug]` but not a concrete product URL. | Add a full URL to `routeExamples` in `code2flow.config.json`. |
| `[locale]` routes fail with a redirect loop | The app`s default locale is rewritten by its middleware locally (`ERR_TOO_MANY_REDIRECTS`). | Set `"locale": "en"` (a locale that answers 200) in `code2flow.config.json` and run again. |
| Export split around 14 MB | One offline HTML would be too large to share comfortably. | Send the per-feature HTML files; each opens offline and retains the whole graph. |
| Stage says *captured · nothing answers at …* | `serve` probed `stage.url` (or `serverUrl`) at start and nothing answered. | Start the app on that URL, then restart `serve`. |
| Stage says *the app refuses framing* | The app sends `X-Frame-Options` or a `frame-ancestors` CSP. | Relax it in development only, or present from captures. |
| Stage says *each step reloads the page* | The app has no Stage bridge. | Add the one-line bridge above (development only), or accept a page load per step. |

For configuration details, read the [configuration reference](config-reference.md). For capture and Transition Confidence rules, read [confidence and capture](confidence-and-capture.md).
