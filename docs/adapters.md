# Ingestor adapters

## Static HTML

Static HTML is selected for a directory with one or more `.html` files containing an
anchor `href`, when the root has no `package.json`. Framework adapters get priority:
the static adapter deliberately returns no match for package-based projects.

Route Screen ids are file paths without `.html`: `index.html` is `/` and
`docs/index.html` is `/docs`. State Screen ids append `#dialog-id` for a discovered
`<dialog id>` opened by a literal `showModal()` handler, or `?tab=value` for a literal
tab link. Relative paths resolve against the folder of the file they are in (`guide.html`
inside `docs/index.html` is `/docs/guide`); trailing slashes resolve to these same route ids.

The adapter sees literal `<a href>`, form `action`, `location.href` and `window.open`
navigation. Header links repeated on at least half of route screens become one Shell
Navigation Edge. Literal external and mailto links remain external targets; broken
internal paths remain `missing:` targets.

Counters retain anchors without a discovered dialog as `anchor-hash`, mail links as
`mailto-link`, other external links as `external-link`, and duplicate shared header links as
`shell.duplicate-shell-edge`. The tag
scanner is intentionally tolerant rather than a full HTML parser: it does not model
malformed HTML, templates, script-built URLs, arbitrary JavaScript, or hash-router
applications.

## React Router

React Router is selected after Next.js when `package.json` declares `react-router` or
`react-router-dom` and source contains `createBrowserRouter`, `<Routes>`, or `<Route>`.
Route Screen ids normalize `:id` to `[id]` and `*` to `[...rest]`; modal and tab State
Screens append `#id` and `?tab=value`. The adapter extracts literal `<Link>`, `<NavLink>`,
`<Navigate>`, `useNavigate`, and `redirect` transitions, including shell navigation from a
layout with an outlet. Unowned navigation is counted as `navigation-without-route`; history
offsets, hash-only links, unresolved `to` values, and parse failures have their own counters.

Nested paths are joined through every ancestor, including layouts without a path. An index
route shares its parent's screen, and its component owns the links on it. A route list may sit
in a constant, in the same file or behind an import. A page is found inside `<Suspense>` or a
guard. A relative `to` continues its route and `..` leads to the parent route, as in React
Router; when that cannot be proven it is counted as `unresolved-to`, never reported as broken. A link in a `loader`, `action` or
`errorElement` belongs to the route that declares it. A menu that a layout renders through
another component is not followed: its links are counted as `navigation-without-route`.
Paths and route lists computed at runtime are counted as `routes-not-literal`. Files named
`*.test.*`, `*.spec.*` or `*.stories.*` are not read, nor are `dist`, `build`, `out` and
`coverage` at the root.

Catch-all routes intentionally do not resolve ordinary unmatched literal links: those remain
`missing:` targets so lint keeps reporting broken links. The adapter does not prove runtime
route ownership through arbitrary component composition, computed navigation, hash routers,
`useRoutes`, framework mode (`app/routes.ts`), a second `<Routes>` inside a page component,
or every possible `useSearchParams` data flow.

### Locale segments and prop values

- A `[locale]` / `[lang]` segment is sampled with the app`s default locale: `defaultLocale` (or the first of `locales`) from `src/i18n/routing.ts`-style next-intl routing files, else the first `messages/<locale>.json`. Counters: `locale-default-from-routing`, `locale-default-guessed-first`, `locale-sample-inferred`. Routes with further params (`/[locale]/[product]`) stay `needs-sample` until a captured page links to one. Set `locale` in `code2flow.config.json` when the inferred default is wrong (for example when the default locale redirect-loops locally). Links written without the prefix (`/bang-gia`) resolve to the `[locale]` route, and a first segment only counts as a locale when the app declares it.
- A `to` / `href` prop whose value has no path shape (no `/`, `#`, `?`, `.`, `:` — e.g. `<SectionDivider to="brand-cream" />`) is a token, not a link: counted as `prop-value-not-a-path`, never a broken link.

### Links to something that is not a screen

A path the app serves without a `page.tsx` is not a broken link: route handlers (`route.ts`),
`page.mdx`, `sitemap` / `robots` / `manifest` files, and Pages Router pages next to `app/`.
Links to them are counted as `link-to-unmapped-route`. Files in `public/` are counted as
`asset-link`. `redirects` and `rewrites` in `next.config` are not read, so a link that only
works through one of them is still reported as broken.

## Hover states

The Next.js App Router adapter emits a nested State Screen for literal Radix-style
`Tooltip`, `HoverCard`, and `DropdownMenu` trigger/content pairs, and for a literal
`onMouseEnter` overlay. Its id is `<route>#hover-<kind>-<trigger-slug>` and its Action
Edge has `triggerKind: "hover"`; `tooltip`, `popover`, and `dropdown` retain their
distinct Screen Node kinds. Capture needs a literal `data-testid` or `id` on the trigger
to replay the hover. CSS-only `:hover` reveals and literals without that selector become
`hover-trigger-unresolved` counters rather than speculative edges.
