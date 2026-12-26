import { afterEach, describe, expect, it } from "vitest";
import { ingest } from "../src/parser/ingest.js";
import type { CanonicalFlowGraph } from "../src/schema/index.js";
import { tempRepo } from "./helpers/temp-repo.js";

let fx: ReturnType<typeof tempRepo> | undefined;
afterEach(() => { fx?.cleanup(); fx = undefined; });
const scan = async (files: Record<string, string>): Promise<CanonicalFlowGraph> => { fx = tempRepo("rr-tree", { "package.json": '{"dependencies":{"react-router-dom":"6"}}', ...files }); return ingest(fx.dir); };
const ids = (g: CanonicalFlowGraph): string[] => g.screens.map((s) => s.id);
const links = (g: CanonicalFlowGraph): string[] => g.edges.map((e) => `${e.source} -> ${e.target}`).sort();
const counted = (g: CanonicalFlowGraph, name: string): number => Object.values(g.counters).reduce((n, c) => n + (c[name] ?? 0), 0);

describe("React Router route tree", () => {
  it("joins every ancestor path of a nested <Route>, through pathless layouts", async () => {
    const g = await scan({ "src/app.tsx": `
      function Home() { return <Link to="/app/settings/billing">Billing</Link> }
      export const App = () => <Routes><Route path="/" element={<Home />} /><Route path="/app"><Route element={<Guard />}><Route path="settings"><Route path="billing" element={<p />} /></Route></Route></Route></Routes>;` });
    expect(ids(g)).toEqual(["/", "/app", "/app/settings", "/app/settings/billing"]); expect(links(g)).toEqual(["/ -> /app/settings/billing"]);
  });
  it("gives the index route's component the parent path", async () => {
    const g = await scan({ "src/app.tsx": `
      function Shell() { return <Outlet /> }
      function Home() { return <Link to="/users">Users</Link> }
      function Users() { return <Link to="/">Home</Link> }
      export const App = () => <Routes><Route path="/" element={<Shell />}><Route index element={<Home />} /><Route path="users"><Route index element={<Users />} /></Route></Route></Routes>;` });
    expect(ids(g)).toEqual(["/", "/users"]); expect(links(g)).toEqual(["/ -> /users", "/users -> /"]); expect(counted(g, "navigation-without-route")).toBe(0);
  });
  it("reads routes kept in a constant, in the same file or imported, and counts what is not literal", async () => {
    const g = await scan({
      "src/router.tsx": 'import { routes } from "./routes";\nexport const router = createBrowserRouter(routes);',
      "src/routes.tsx": `
        function Home() { return <Link to="/about">About</Link> }
        const about = [{ path: "team", element: <p /> }];
        export const routes = [{ path: "/", Component: Home }, { path: "/about", children: about }, { path: "/x", children: makeRoutes() }] satisfies RouteObject[];`,
    });
    expect(ids(g)).toEqual(["/", "/about", "/about/team", "/x"]); expect(links(g)).toEqual(["/ -> /about"]); expect(counted(g, "routes-not-literal")).toBe(1);
  });
  it("stops at a route list that contains itself", async () => {
    const g = await scan({ "src/router.tsx": 'const kids = [{ path: "a", children: kids }, { path: "b", children: kids }];\nexport const router = createBrowserRouter([{ path: "/", children: kids }]);' });
    expect(ids(g)).toEqual(["/", "/a", "/b"]); expect(counted(g, "routes-not-literal")).toBe(2);
  });
  it("counts a <Route> whose path is computed", async () => {
    const g = await scan({ "src/app.tsx": "export const App = () => <Routes><Route path=\"/\" element={<p />} /><Route path={`/${ID}`} element={<p />} /></Routes>;" });
    expect(ids(g)).toEqual(["/"]); expect(counted(g, "routes-not-literal")).toBe(1);
  });
  it("finds the page inside Suspense and guard wrappers", async () => {
    const g = await scan({ "src/app.tsx": `
      function Mail() { return <Link to="/">Home</Link> }
      export const App = () => <Routes><Route path="/" element={<p />} /><Route path="/mail" element={<RequireAuth><Suspense fallback={null}><Mail /></Suspense></RequireAuth>} /></Routes>;` });
    expect(links(g)).toEqual(["/mail -> /"]);
  });
  it("leaves test and story files out of the map", async () => {
    const g = await scan({
      "src/app.tsx": 'export const App = () => <Routes><Route path="/" element={<p />} /></Routes>;',
      "src/sheet.test.tsx": 'render(<Routes><Route path="/items/:id" element={<Link to="/elsewhere">x</Link>} /></Routes>);',
      "src/sheet.stories.tsx": 'export const S = () => <Routes><Route path="/story" element={<p />} /></Routes>;',
    });
    expect(ids(g)).toEqual(["/"]); expect(g.edges).toEqual([]);
  });
  it("resolves a relative link against its route, `..` against the parent route, and never reports an unprovable `..` as broken", async () => {
    const g = await scan({ "src/app.tsx": `
      function Users() { return <><Link to="new">New</Link><Link to="gone">Gone</Link></> }
      function Edit() { return <><Link to="..">Back</Link><Link to="../../nowhere">Up</Link></> }
      function Team() { return <><Link to="..">Up a route</Link><Link to=".." relative="path">Up a folder</Link></> }
      export const App = () => <Routes><Route path="/" element={<p />} /><Route path="/users"><Route index element={<Users />} /><Route path="new" element={<Edit />} /></Route><Route path="/about" element={<p />} /><Route path="/about/team" element={<Team />} /></Routes>;` });
    expect(links(g)).toEqual(["/about/team -> /", "/about/team -> /about", "/users -> /users/new", "/users -> missing:/users/gone", "/users/new -> /users"]); expect(counted(g, "unresolved-to")).toBe(1);
  });
  it("gives a link written in a route's element to that route, however deep the route sits", async () => {
    const g = await scan({
      "src/app.tsx": 'export const App = () => <Routes><Route path="/app"><Route path="old" element={<Navigate to="/app/new" />} /><Route path="new" element={<p />} /></Route></Routes>;',
      "src/router.tsx": 'export const router = createBrowserRouter([{ path: "/admin", children: [{ path: "old", element: <Navigate to="/admin" /> }] }]);',
    });
    expect(links(g)).toEqual(["/admin/old -> /admin", "/app/old -> /app/new"]);
  });
  it("reads the menu of a layout that has no path of its own", async () => {
    const g = await scan({ "src/app.tsx": `
      function Shell() { return <><NavLink to="/">Home</NavLink><NavLink to="/gone">Gone</NavLink><a href="#x">x</a><Outlet /></> }
      export const App = () => <Routes><Route element={<Shell />}><Route path="/" element={<p />} /></Route></Routes>;` });
    expect(links(g)).toEqual(["shell -> /", "shell -> missing:/gone"]);
  });
  it("keeps a link with a query to an unknown path broken instead of inventing a tab on the current screen", async () => {
    const g = await scan({ "src/app.tsx": `
      function Home() { return <><Link to="/gone?tab=a">Gone</Link><Link to="?tab=b">Tab</Link><Link to="mailto:a@b.c">Mail</Link></> }
      export const App = () => <Routes><Route path="/" element={<Home />} /></Routes>;` });
    expect(links(g)).toEqual(["/ -> /?tab=b", "/ -> external:mailto:a@b.c", "/ -> missing:/gone"]); expect(ids(g)).toEqual(["/", "/?tab=b"]);
  });
  it("resolves relative links of a layout without a path against the route around it", async () => {
    const g = await scan({ "src/app.tsx": `
      function Top() { return <><NavLink to="about">About</NavLink><NavLink to="gone">Gone</NavLink><Outlet /></> }
      function Inner() { return <><NavLink to="settings">Settings</NavLink><Outlet /></> }
      export const App = () => <Routes><Route element={<Top />}><Route path="/about" element={<p />} /></Route><Route path="/app"><Route element={<Inner />}><Route path="settings" element={<p />} /></Route></Route></Routes>;` });
    expect(links(g)).toEqual(["shell -> /about", "shell -> /app/settings", "shell -> missing:/gone"]);
  });
  it("gives links in loader, action and errorElement to their route", async () => {
    const g = await scan({ "src/router.tsx": `export const router = createBrowserRouter([{ path: "/app", children: [
      { path: "a", element: <p />, loader: () => redirect("/login"), errorElement: <Link to="/app">Up</Link> }, { path: makePath(), loader: () => redirect("/login") }, { loader: () => redirect("/login"), children: [] }] }, { path: "/login" }]);` });
    expect(links(g)).toEqual(["/app -> /login", "/app/a -> /app", "/app/a -> /login"]); expect(counted(g, "navigation-without-route")).toBe(1);
  });
  it("finds the layout around an <Outlet />, inside a fragment too, and takes an empty children list for a page", async () => {
    const g = await scan({
      "src/app.tsx": `
        function Main({ children }) { return <><NavLink to="/gone">Gone</NavLink>{children}</> }
        function Bar() { return <><NavLink to="/a">A</NavLink><Outlet /></> }
        export const App = () => <Routes><Route element={<Main><Outlet /></Main>}><><Route path="/a" element={<p />} /></></Route><Route element={<Bar />}><><Route path="/b" element={<p />} /></></Route></Routes>;`,
      "src/router.tsx": 'function About() { return <Link to="/a">A</Link> }\nexport const router = createBrowserRouter([{ path: "/about", element: <About />, children: [] }, { index: false, element: <p />, children: [{ path: "c" }] }]);',
    });
    expect(ids(g)).toEqual(["/a", "/about", "/b", "/c"]); expect(links(g)).toEqual(["/about -> /a", "shell -> /a", "shell -> missing:/gone"]);
  });
  it("leads `..` out of a splat parent to its base, cancels a/.., and honours relative: path in navigate", async () => {
    const g = await scan({ "src/app.tsx": `
      function Intro() { const navigate = useNavigate(); return <><Link to="../other">Other</Link><Link to="../..">Top</Link><Link to="x/../more">More</Link><button onClick={() => navigate("../other", { relative: "path" })}>Go</button></> }
      export const App = () => <Routes><Route path="/" element={<p />} /><Route path="/docs/*" element={<p />}><Route path="intro/start" element={<Intro />} /><Route path="intro/other" element={<p />} /><Route path="intro/start/more" element={<p />} /><Route path="other" element={<p />} /></Route></Routes>;` });
    expect(links(g)).toEqual(["/docs/intro/start -> /", "/docs/intro/start -> /docs/intro/other", "/docs/intro/start -> /docs/intro/start/more", "/docs/intro/start -> /docs/other"]);
  });
  it("climbs out of an index route under a splat parent", async () => {
    const g = await scan({ "src/app.tsx": `
      function DocsIndex() { return <Link to="..">Home</Link> }
      function Intro() { return <Link to="../..">Home</Link> }
      export const App = () => <Routes><Route path="/" element={<p />} /><Route path="/docs/*" element={<p />}><Route index element={<DocsIndex />} /><Route path="intro" element={<Intro />} /></Route></Routes>;` });
    expect(links(g)).toEqual(["/docs -> /", "/docs/intro -> /"]);
  });
  it("counts what a layout without a path cannot prove: its own page, a computed parent, two different parents", async () => {
    const g = await scan({ "src/app.tsx": `
      function Top() { return <><Link to="?lang=en">EN</Link><Outlet /></> }
      function Guard() { return <><NavLink to="settings">Settings</NavLink><Outlet /></> }
      function Twice() { return <><NavLink to="list">List</NavLink><Outlet /></> }
      export const App = () => <Routes><Route element={<Top />}><Route path="/about" element={<p />} /></Route><Route path={prefix}><Route element={<Guard />}><Route path="/x" element={<p />} /></Route></Route>
        <Route path="/a"><Route element={<Twice />}><Route path="list" element={<p />} /></Route></Route><Route path="/b"><Route element={<Twice />}><Route path="other" element={<p />} /></Route></Route></Routes>;` });
    expect(links(g)).toEqual([]); expect(counted(g, "unresolved-to")).toBe(3);
  });
  it("does not resolve links of a layout that is also used under a computed path", async () => {
    const g = await scan({ "src/app.tsx": `
      function Shared() { return <><Link to="details">D</Link><Outlet /></> }
      export const App = () => <Routes><Route path="/a"><Route element={<Shared />}><Route path="home" element={<p />} /></Route></Route><Route path={prefix}><Route element={<Shared />}><Route path="details" element={<p />} /></Route></Route></Routes>;` });
    expect(links(g)).toEqual([]); expect(counted(g, "unresolved-to")).toBe(1);
  });
  it("counts the loader of a layout without a path as shell navigation, and skips build output", async () => {
    const g = await scan({
      "src/router.tsx": 'export const router = createBrowserRouter([{ path: "/login" }, { element: <p />, loader: () => redirect("/login"), children: [{ path: "/home" }] }]);',
      "dist/assets/index.js": 'createBrowserRouter([{ path: "/from-bundle" }]);',
    });
    expect(ids(g)).toEqual(["/home", "/login"]); expect(links(g)).toEqual(["shell -> /login"]); expect(g.edges[0].scope).toBe("shell");
  });
  it("prefers the most literal route and accepts optional segments", async () => {
    const g = await scan({ "src/app.tsx": `
      function Home() { return <><Link to="/users/42/settings">S</Link><Link to="/team">T</Link><Link to="/team/7">T7</Link><Link to="/about">A</Link><Link to="/en/about">E</Link></> }
      export const App = () => <Routes><Route path="/" element={<Home />} /><Route path="/users/:id/:tab" element={<p />} /><Route path="/users/:id/settings" element={<p />} /><Route path="/team/:id?" element={<p />} /><Route path="/en?/about" element={<p />} /></Routes>;` });
    expect([...new Set(links(g))]).toEqual(["/ -> /en?/about", "/ -> /team/[id?]", "/ -> /users/[id]/settings"]);
  });
  it("reads deeply nested layouts without a path in linear time", async () => {
    const depth = 40; const g = await scan({ "src/app.tsx": `export const App = () => <Routes>${"<Route element={<L />}>".repeat(depth)}<Route path="/leaf" element={<p />} />${"</Route>".repeat(depth)}</Routes>;` });
    expect(ids(g)).toEqual(["/leaf"]);
  }, 5000);
  it("follows a re-exported, renamed or function-local route list, and elements kept in a constant", async () => {
    const g = await scan({
      "src/a.tsx": 'import { routes } from "./routes";\nexport const a = createBrowserRouter(routes);', "src/routes/index.ts": 'export { list as routes } from "./list";', "src/routes/list.tsx": 'const inner = [{ path: "/re-exported" }];\nexport { inner as list };',
      "src/b.tsx": 'export function make() { const local = [{ path: "/local" }]; return createBrowserRouter(local); }',
      "src/c.tsx": 'const elements = createRoutesFromElements(<Route path="/elements" element={<p />} />);\nexport const c = createBrowserRouter(elements as RouteObject[]);',
    });
    expect(ids(g)).toEqual(["/elements", "/local", "/re-exported"]); expect(counted(g, "routes-not-literal")).toBe(0);
  });
  it("keeps a query-only link on its own screen, also under a splat route", async () => {
    const g = await scan({ "src/app.tsx": `
      function Files() { const [, setSearchParams] = useSearchParams(); return <><button onClick={() => setSearchParams({ tab: "a" })}>A</button><Link to="?tab=b">B</Link><Link to="sub">Sub</Link></> }
      export const App = () => <Routes><Route path="/files/*" element={<Files />} /></Routes>;` });
    expect(links(g)).toEqual(["/files/[...rest] -> /files/[...rest]?tab=a", "/files/[...rest] -> /files/[...rest]?tab=b"]); expect(counted(g, "unresolved-to")).toBe(1);
  });
  it("does not count routes built with createRoutesFromElements as unreadable, and reads a default-exported list", async () => {
    const g = await scan({
      "src/a.tsx": 'export const a = createBrowserRouter(createRoutesFromElements(<Route path="/" element={<p />} />));',
      "src/b.tsx": 'import list from "./list";\nexport const b = createBrowserRouter([...list, { path: "/b" }]);', "src/list.ts": 'const list = [{ path: "/list" }];\nexport default list;',
    });
    expect(ids(g)).toEqual(["/", "/b", "/list"]); expect(counted(g, "routes-not-literal")).toBe(0);
  });
});
