import { expect, it, vi } from "vitest";
import { matchAdminRoute } from "../src/utils";

vi.mock("@strapi/design-system", () => ({ DesignSystemProvider: () => null }));

it.each([
  ["/me", "/admin/me", "/admin", {}],
  ["/admin/me", "/admin/me", "/admin", {}],
  ["/me", "/me", "/", {}],
  ["/me", "/x/admin/me", "/x/admin", {}],
  ["/me", "/admin/me", "/admin/", {}],
  ["/", "/admin", "/admin", {}],
  ["/cm/:uid", "/admin/cm/api::a.a", "/admin", { uid: "api::a.a" }],
  ["/me", "/administrator/me", "/admin", null],
  ["/me", "/admin/you", "/admin", null],
  ["/me", "/admin/me/more", "/admin", null],
  // Encoded paths
  ["/x/:n", "/admin/x/a%20b", "/admin", { n: "a b" }],
  ["/x/:n", "/admin/x/100%", "/admin", { n: "100%" }],
  ["/café", "/admin/caf%C3%A9", "/admin", {}],
  // Optional segments
  ["/x/:id?", "/admin/x", "/admin", {}],
  ["/x/:id?", "/admin/x/1", "/admin", { id: "1" }],
  ["/x/:id?", "/admin/x/1/2", "/admin", null],
  ["/x/edit?", "/admin/x/edit", "/admin", {}],
  ["/x/edit?", "/admin/x/view", "/admin", null],
  ["/:lang?/x", "/admin/x", "/admin", {}],
  ["/:lang?/x", "/admin/en/x", "/admin", { lang: "en" }],
  // Wildcards
  ["/x/*", "/admin/x", "/admin", { "*": "" }],
  ["/x/*", "/admin/x/1/a%20b", "/admin", { "*": "1/a b" }],
  ["/admin/x/*", "/admin/x/1", "/admin", { "*": "1" }],
  ["/x/*", "/admin/y/1", "/admin", null],
  ["/*", "/admin/x/1", "/admin", { "*": "x/1" }],
  ["/:page/*", "/admin/x/1", "/admin", { page: "x", "*": "1" }],
  // Several routes, the first match wins
  [["/a", "/x/:id"], "/admin/x/1", "/admin", { id: "1" }],
  [["/x/new", "/x/:id"], "/admin/x/new", "/admin", {}],
  [["/a", "/b"], "/admin/c", "/admin", null],
  [[], "/admin/c", "/admin", null]
])("matches %s against %s served from %s", (pattern, path, base, expected) => {
  expect(matchAdminRoute(pattern, path, base)).toEqual(expected);
});
