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
  ["/me", "/admin/me/more", "/admin", null]
])("matches %s against %s served from %s", (pattern, path, base, expected) => {
  expect(matchAdminRoute(pattern, path, base)).toEqual(expected);
});
