import { afterEach, expect, it, vi } from "vitest";
import { cleanup, setup, shown, sleep } from "./harness";

vi.mock("@strapi/design-system", () => ({
  DesignSystemProvider: ({ children }: { children: React.ReactNode }) =>
    children
}));

afterEach(cleanup);

const label = (text: string) => async () => ({
  default: () => <em className="injected">{text}</em>
});

it("starts even when Strapi is slow to create its router", async () => {
  const { injections } = await setup({ delay: 1300 });
  injections.registerRoute({
    route: "/a",
    selector: ".target",
    Component: label("X")
  });
  await sleep(1600);
  expect(shown()).toEqual(["X"]);
});

it("finds a target that takes longer than 5s to appear", async () => {
  const { injections } = await setup({ path: "/admin/toggle" });
  injections.registerRoute({
    route: "/toggle",
    selector: ".late",
    Component: label("X")
  });
  await sleep(5300);
  document.body.appendChild(document.createElement("i")).className = "late";
  await sleep();
  expect(shown()).toEqual(["X"]);
}, 8000);
