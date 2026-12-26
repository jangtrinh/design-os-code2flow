import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import type { ParsedFile } from "../nextjs-app-router/parse-source-file.js";
import { traverseFile } from "../nextjs-app-router/parse-source-file.js";
import { findVariableInit, importedName } from "../nextjs-app-router/resolve-href-imports.js";
import { resolveSourceModule } from "../nextjs-app-router/resolve-source-module.js";

/** One declared route. `path` is null for a layout without a path of its own: it wraps screens but is not one. */
export interface DeclaredRoute {
  path: string | null;
  /** Path of the nearest ancestor route that has one: where `..` leads. Undefined when that path is computed at runtime. */
  parent: string | null | undefined;
  /** The `<Route>` or route object: a link anywhere inside it (element, loader, errorElement) is on this route. */
  node: t.Node;
  /** The page component, inside any Suspense or guard wrapper. */
  component: string | null;
  wrappers: string[];
  file: string;
  layout: boolean;
}

/** An ancestor path that is computed at runtime: relative children have no readable path. */
const COMPUTED = Symbol("computed path");
type Path = string | null | typeof COMPUTED;
interface Source { node: t.Node; file: ParsedFile }

/** Reads `<Route>` elements and `createBrowserRouter` objects; what cannot be read without running the app goes to `skip`. */
export function collectRoutes(files: ParsedFile[], rootDir: string, skip: (file: string) => void): DeclaredRoute[] {
  const found: DeclaredRoute[] = [];
  const parsed = new Map(files.map((file) => [file.absPath, file]));

  const declare = (node: t.Node, own: Path, index: boolean, base: Path, element: t.Node | null, component: string | null, layout: boolean, file: ParsedFile): Path => {
    const path = joinPath(base, own ?? (index ? "" : null));
    if (path === COMPUTED) { skip(file.file); found.push({ path: null, parent: null, node, component: null, wrappers: [], file: file.file, layout: false }); return COMPUTED; }
    const names = component ? [component] : elementComponents(element);
    found.push({ path, parent: base === COMPUTED ? undefined : base, node, component: names.at(-1) ?? null, wrappers: names.slice(0, -1), file: file.file, layout });
    return path ?? base;
  };

  const readObjects = (list: t.Node, base: Path, file: ParsedFile, open: t.Node[] = []): void => {
    const source = literalSource(list, file);
    if (source && isElementsCall(source.node)) return; // its <Route> elements are read where they are written
    if (!t.isArrayExpression(source?.node) || open.includes(source.node)) return skip(file.file); // a list inside itself has no end
    const lists = [...open, source.node];
    for (const item of source.node.elements) {
      if (t.isSpreadElement(item)) { readObjects(item.argument, base, source.file, lists); continue; }
      const route = item && literalSource(item, source.file);
      if (!route || !t.isObjectExpression(route.node)) { skip(source.file.file); continue; }
      const children = property(route.node, "children");
      const component = property(route.node, "Component");
      const index = property(route.node, "index");
      const layout = children !== null && !(t.isArrayExpression(children) && !children.elements.length);
      const path = declare(route.node, literalPath(property(route.node, "path")), index !== null && !isFalse(index), base, property(route.node, "element"), t.isIdentifier(component) ? component.name : null, layout, route.file);
      if (children) readObjects(children, path, route.file, lists);
    }
  };

  /** Follows a name to the constant behind it, in the same file or one import away. */
  const literalSource = (node: t.Node, file: ParsedFile, hops = 0): Source | null => {
    const value = withoutTypes(node);
    if (!t.isIdentifier(value)) return { node: value, file };
    if (hops > MAX_HOPS) return null;
    for (const statement of file.ast.program.body) {
      const declaration = t.isExportNamedDeclaration(statement) ? statement.declaration : statement;
      if (t.isVariableDeclaration(declaration)) for (const d of declaration.declarations) if (t.isIdentifier(d.id, { name: value.name }) && d.init) return literalSource(d.init, file, hops + 1);
      if (!t.isImportDeclaration(statement)) continue;
      const specifier = statement.specifiers.find((s) => s.local.name === value.name);
      if (!specifier) continue;
      const module = resolveSourceModule(statement.source.value, file.absPath, rootDir);
      if (!module) return null;
      const target = parsed.get(module.absPath) ?? module; // the tree the edges are read from, so an element keeps its route
      const exported = t.isImportDefaultSpecifier(specifier) ? target.ast.program.body.find((s): s is t.ExportDefaultDeclaration => t.isExportDefaultDeclaration(s))?.declaration : t.identifier(importedName(specifier, value.name));
      return exported ? literalSource(exported, target, hops + 1) : null;
    }
    for (const statement of file.ast.program.body) if (t.isExportNamedDeclaration(statement)) for (const s of statement.specifiers) {
      if (!t.isExportSpecifier(s) || !t.isIdentifier(s.exported, { name: value.name })) continue;
      const module = statement.source ? resolveSourceModule(statement.source.value, file.absPath, rootDir) : file;
      return module ? literalSource(s.local, parsed.get(module.absPath) ?? module, hops + 1) : null;
    }
    const local = findVariableInit(file, value.name); // declared inside the function that builds the router
    return local ? literalSource(local, file, hops + 1) : null;
  };

  for (const file of files) traverseFile(file, {
    JSXElement(path) {
      if (!isRouteElement(path.node)) return;
      const { attributes } = path.node.openingElement;
      const component = expressionOf(attribute(attributes, "Component"));
      const index = attribute(attributes, "index");
      declare(path.node, jsxPath(path.node), index !== null && !isFalse(expressionOf(index)), ancestorPath(path), expressionOf(attribute(attributes, "element")), t.isIdentifier(component) ? component.name : null, containsRoute(path.node), file);
    },
    CallExpression(path) {
      const routes = path.node.arguments[0];
      if (!t.isIdentifier(path.node.callee, { name: "createBrowserRouter" }) || !routes) return;
      readObjects(routes, null, file);
    },
  });
  return found;
}

const MAX_HOPS = 5;

function isRouteElement(node: t.Node): node is t.JSXElement { return t.isJSXElement(node) && t.isJSXIdentifier(node.openingElement.name, { name: "Route" }); }

function containsRoute(node: t.JSXElement | t.JSXFragment): boolean { return node.children.some((child) => isRouteElement(child) || (t.isJSXFragment(child) && containsRoute(child))); }
function isElementsCall(node: t.Node): boolean { return t.isCallExpression(node) && t.isIdentifier(node.callee) && /^createRoutesFrom(Elements|Children)$/.test(node.callee.name); }
function isFalse(node: t.Node | null): boolean { return t.isBooleanLiteral(node, { value: false }); }

function ancestorPath(path: NodePath): Path {
  const parent = path.findParent((p) => isRouteElement(p.node));
  if (!parent || !isRouteElement(parent.node)) return null;
  const base = ancestorPath(parent);
  return joinPath(base, jsxPath(parent.node)) ?? base;
}

function jsxPath(node: t.JSXElement): Path { return literalPath(expressionOf(attribute(node.openingElement.attributes, "path"))); }

function literalPath(value: t.Node | null): Path {
  if (!value) return null;
  const plain = withoutTypes(value);
  if (t.isStringLiteral(plain)) return plain.value;
  return t.isTemplateLiteral(plain) && !plain.expressions.length ? plain.quasis[0].value.cooked ?? COMPUTED : COMPUTED;
}

/** React Router's rule: an absolute child stands alone, a relative one continues its parent (whose trailing `/*` only opens it to children). */
function joinPath(base: Path, child: Path): Path {
  if (child === null || child === COMPUTED) return child;
  if (child.startsWith("/")) return child;
  if (base === COMPUTED) return COMPUTED;
  return `${(base ?? "").replace(/\/\*$/, "").replace(/\/+$/, "")}/${child}`;
}

/** Component names from the outside in: `<Guard><Suspense><Mail /></Suspense></Guard>` ends with the page. `<Outlet />` is a hole, not a page. */
function elementComponents(node: t.Node | null): string[] {
  if (!t.isJSXElement(node) && !t.isJSXFragment(node)) return [];
  const own = t.isJSXElement(node) && t.isJSXIdentifier(node.openingElement.name) && /^(?!Outlet$)[A-Z]/.test(node.openingElement.name.name) ? [node.openingElement.name.name] : [];
  const children = node.children.filter((child) => t.isJSXElement(child) || t.isJSXFragment(child));
  return children.length === 1 ? [...own, ...elementComponents(children[0])] : own;
}

function withoutTypes(node: t.Node): t.Node { return t.isTSAsExpression(node) || t.isTSSatisfiesExpression(node) || t.isTSNonNullExpression(node) ? withoutTypes(node.expression) : node; }

function attribute(attributes: t.JSXOpeningElement["attributes"], name: string): t.JSXAttribute | null {
  return attributes.find((a): a is t.JSXAttribute => t.isJSXAttribute(a) && t.isJSXIdentifier(a.name, { name })) ?? null;
}
function expressionOf(attr: t.JSXAttribute | null): t.Node | null { return t.isJSXExpressionContainer(attr?.value) ? attr.value.expression : attr?.value ?? null; }

function property(item: t.ObjectExpression, name: string): t.Node | null {
  const prop = item.properties.find((p): p is t.ObjectProperty => t.isObjectProperty(p) && (t.isIdentifier(p.key, { name }) || t.isStringLiteral(p.key, { value: name })));
  return prop?.value ?? null;
}
