import { lazy, useEffect, useState } from "react";
import { useIntl } from "react-intl";
import { useSelector } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import { get } from "./stubs/strapi-admin";
import { cleanup, setup, showTargets, shown, sleep } from "./harness";

import type { InjectRouteOptions } from "../src/index";

const provider = vi.hoisted(() => ({ mounts: 0, unmounts: 0 }));

vi.mock("@strapi/design-system", async () => {
  const React = await import("react");
  return {
    DesignSystemProvider: ({ children }: { children: React.ReactNode }) => {
      React.useEffect(() => {
        provider.mounts++;
        return () => {
          provider.unmounts++;
        };
      }, []);
      return children;
    }
  };
});

afterEach(cleanup);

/** Shows its props, and an instance number that only changes when the component is remounted */
const createProbe = () => {
  const log = { mounts: 0, unmounts: 0 };
  const Probe = (props: unknown) => {
    const [instance] = useState(() => log.mounts + 1);
    useEffect(() => {
      log.mounts++;
      return () => {
        log.unmounts++;
      };
    }, []);
    return (
      <em className="injected">
        {JSON.stringify(props)}#{instance}
      </em>
    );
  };
  return { log, Component: async () => ({ default: Probe }) };
};

const label = (text: string) => async () => ({
  default: () => <em className="injected">{text}</em>
});

let session = 0;

/** Log in as a new user with these permissions */
const mockPermissions = (data: object[], delay = 0) => {
  localStorage.setItem("jwtToken", JSON.stringify(`token-${++session}`));
  return get.mockReset().mockImplementation(async () => {
    await sleep(delay);
    return { data: { data } };
  });
};

describe("mounting", () => {
  it("mounts directly after the target", async () => {
    const { injections } = await setup();
    injections.registerRoute({
      id: "x",
      route: "/a",
      selector: ".target",
      Component: label("X")
    });
    await sleep();
    expect(shown()).toEqual(["X"]);
    expect(document.querySelector(".target")?.nextElementSibling?.id).toBe("x");
  });

  it("mounts when registered while already on the page", async () => {
    const { injections } = await setup();
    await sleep(100);
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      Component: label("X")
    });
    await sleep();
    expect(shown()).toEqual(["X"]);
  });

  it("provides the Redux store", async () => {
    const { injections } = await setup();
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      Component: async () => ({
        default: () => (
          <em className="injected">
            {useSelector((state: any) => state.admin_app.theme.currentTheme)}
          </em>
        )
      })
    });
    await sleep();
    expect(shown()).toEqual(["dark"]);
  });

  it("supports ids that are not valid selectors", async () => {
    const { injections } = await setup();
    injections.registerRoute({
      id: "my:button",
      route: "/a",
      selector: ".target",
      Component: label("X")
    });
    await sleep();
    expect(shown()).toEqual(["X"]);
  });

  it("uses an existing element with the id, and never removes it", async () => {
    const { injections } = await setup();
    const own = document.body.appendChild(document.createElement("div"));
    own.id = "own";
    own.textContent = "placeholder";
    injections.registerRoute({
      id: "own",
      route: "/a",
      selector: ".target",
      Component: label("X")
    });
    await sleep();
    expect(own.textContent).toBe("X");
    injections.unregisterRoute("own");
    await sleep();
    expect(own.isConnected).toBe(true);
    expect(own.textContent).toBe("");
  });
});

describe("navigating", () => {
  it("follows the target between pages that match the same route", async () => {
    const { log, Component } = createProbe();
    const { injections, go } = await setup({ path: "/admin/item/1" });
    injections.registerRoute({
      route: "/item/:id",
      selector: ".target",
      Component
    });
    await sleep();
    expect(shown()).toEqual(['{"id":"1"}#1']);

    // A new page is a new instance, so state never leaks from one item to the next
    await go("/item/2");
    await sleep();
    expect(shown()).toEqual(['{"id":"2"}#2']);
    expect(document.querySelector("section")?.textContent).toContain("#2");

    await go("/item/3");
    await go("/item/1");
    await sleep();
    expect(shown()).toHaveLength(1);
    expect(shown()[0]).toContain('{"id":"1"}');
    expect(log.mounts - log.unmounts).toBe(1);
  });

  it("only updates the props when the target stays on the page", async () => {
    const { Component } = createProbe();
    const { injections, go } = await setup({ path: "/admin/item/1" });
    injections.registerRoute({
      route: "/item/:id",
      selector: "#nav",
      Component
    });
    await sleep();
    await go("/item/2");
    await sleep();
    expect(shown()).toEqual(['{"id":"2"}#1']);
  });

  it("does not remount or re-check permissions when only the query changes", async () => {
    const request = mockPermissions([{ action: "read" }]);
    const { Component } = createProbe();
    const { injections, go } = await setup();
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      permissions: [{ action: "read" }] as any,
      Component
    });
    await sleep();
    await go("/a?page=2");
    await sleep();
    expect(shown()).toEqual(["{}#1"]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("is removed when leaving, and comes back", async () => {
    const { log, Component } = createProbe();
    const { injections, go } = await setup();
    injections.registerRoute({
      id: "x",
      route: "/a",
      selector: "#nav",
      Component
    });
    await sleep();
    await go("/b");
    await sleep();
    expect(shown()).toEqual([]);
    expect(document.getElementById("x")).toBeNull();
    expect(log.unmounts).toBe(1);

    await go("/a");
    await sleep();
    expect(shown()).toEqual(["{}#2"]);

    await go("/b");
    await go("/a");
    await sleep();
    expect(shown()).toHaveLength(1);
  });

  it("does not mount when leaving during the permission request", async () => {
    mockPermissions([{ action: "read" }], 80);
    const { injections, go } = await setup();
    injections.registerRoute({
      route: "/a",
      selector: "#nav",
      permissions: [{ action: "read" }] as any,
      Component: label("X")
    });
    await sleep(30);
    await go("/b");
    await sleep(150);
    expect(shown()).toEqual([]);
  });
});

describe("re-rendered targets", () => {
  const start = async (selector = ".target") => {
    const probe = createProbe();
    const strapi = await setup({ path: "/admin/toggle" });
    strapi.injections.registerRoute({
      id: "x",
      route: "/toggle",
      selector,
      Component: probe.Component
    });
    await sleep();
    expect(shown()).toEqual(["{}#1"]);
    provider.unmounts = 0;
    return { ...strapi, log: probe.log };
  };

  it("unmounts with the target and mounts again when it returns", async () => {
    const { log, dispatch } = await start();
    showTargets();
    await sleep();
    expect(shown()).toEqual([]);
    expect(log.unmounts).toBe(1);

    showTargets("one");
    await sleep();
    expect(shown()).toEqual(["{}#2"]);

    // The theme is lost when a DesignSystemProvider unmounts, so it has to outlive the target
    expect(provider.unmounts).toBe(0);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("moves, keeping its state, when the target is swapped", async () => {
    await start();
    showTargets("two");
    await sleep();
    expect(shown()).toEqual(["{}#1"]);
    expect(document.querySelector(".target")?.textContent).toBe("two");
    expect(document.querySelector(".target")?.nextElementSibling?.id).toBe("x");
  });

  it("is not confused by a selector that its own container affects", async () => {
    await start("form > :last-child");
    showTargets("two");
    await sleep();
    expect(shown()).toEqual(["{}#1"]);
    expect(document.querySelector(".target")?.nextElementSibling?.id).toBe("x");
  });

  it("settles when several injections share a target", async () => {
    const { injections } = await setup({ path: "/admin/toggle" });
    for (const text of ["X", "Y", "Z"]) {
      injections.registerRoute({
        route: "/toggle",
        selector: ".target",
        Component: label(text)
      });
    }
    await sleep();
    showTargets("two");
    await sleep();
    expect(shown().sort()).toEqual(["X", "Y", "Z"]);

    const mutations = vi.fn();
    const observer = new MutationObserver(mutations);
    observer.observe(document.body, { childList: true, subtree: true });
    await sleep();
    observer.disconnect();
    expect(mutations).not.toHaveBeenCalled();
  });
});

describe("shared root", () => {
  it("uses one provider for every injection, and never unmounts it", async () => {
    provider.mounts = provider.unmounts = 0;
    const { injections, go, dispatch } = await setup();
    for (const text of ["X", "Y", "Z"]) {
      injections.registerRoute({
        id: text,
        route: "/a",
        selector: ".target",
        Component: label(text)
      });
    }
    await sleep();
    expect(shown().sort()).toEqual(["X", "Y", "Z"]);

    injections.unregisterRoute("X");
    await sleep();
    expect(shown().sort()).toEqual(["Y", "Z"]);
    await go("/b");
    await sleep();
    expect(shown()).toEqual([]);

    // Unmounting a DesignSystemProvider makes the admin lose its theme
    expect(provider).toEqual({ mounts: 1, unmounts: 0 });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("does not re-render an injection when another one changes", async () => {
    const renders = vi.fn();
    const { injections } = await setup();
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      Component: async () => ({
        default: () => {
          renders();
          return <em className="injected">X</em>;
        }
      })
    });
    await sleep();
    renders.mockClear();
    injections.registerRoute({
      id: "y",
      route: "/a",
      selector: ".target",
      Component: label("Y")
    });
    await sleep();
    injections.unregisterRoute("y");
    await sleep();
    expect(shown()).toEqual(["X"]);
    expect(renders).not.toHaveBeenCalled();
  });

  it("contains a crash to the component that caused it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const ignore = (event: Event) => event.preventDefault();
    window.addEventListener("error", ignore);
    provider.unmounts = 0;

    const { injections, go } = await setup({ path: "/admin/item/1" });
    injections.registerRoute({
      route: "/item/:id",
      selector: "#nav",
      Component: createProbe().Component
    });
    injections.registerRoute({
      id: "crashes",
      route: "/item/:id",
      selector: "#nav",
      Component: async () => ({
        default: (props: unknown) => {
          if ((props as { id: string }).id === "1") throw new Error("crash");
          return <em className="injected">recovered</em>;
        }
      })
    });
    await sleep();
    expect(shown()).toEqual(['{"id":"1"}#1']);
    expect(provider.unmounts).toBe(0);
    expect(error.mock.calls.flat().join(" ")).toContain("injection crashes");

    await go("/item/2");
    await sleep();
    expect(shown().sort()).toEqual(["recovered", '{"id":"2"}#1']);
    window.removeEventListener("error", ignore);
  });

  it("does not hold up other injections when a component suspends", async () => {
    let resolve = () => {};
    const Lazy = lazy(async () => {
      await new Promise<void>((done) => (resolve = done));
      return { default: () => <em className="injected">lazy</em> };
    });
    const { injections } = await setup();
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      Component: async () => ({ default: () => <Lazy /> })
    });
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      Component: label("Y")
    });
    await sleep();
    expect(shown()).toEqual(["Y"]);
    resolve();
    await sleep();
    expect(shown().sort()).toEqual(["Y", "lazy"]);
  });

  it("handles clicks in every injection", async () => {
    const onClick = vi.fn();
    const { injections } = await setup();
    for (const name of ["x", "y"]) {
      injections.registerRoute({
        route: "/a",
        selector: ".target",
        Component: async () => ({
          default: () => (
            <button className="injected" onClick={() => onClick(name)} />
          )
        })
      });
    }
    await sleep();
    document
      .querySelectorAll<HTMLElement>(".injected")
      .forEach((el) => el.click());
    expect(onClick.mock.calls.flat().sort()).toEqual(["x", "y"]);
  });
});

describe("unregistering", () => {
  it("removes the component and its container", async () => {
    const { injections } = await setup();
    injections.registerRoute({
      id: "x",
      route: "/a",
      selector: ".target",
      Component: label("X")
    });
    await sleep();
    injections.unregisterRoute("x");
    await sleep();
    expect(shown()).toEqual([]);
    expect(document.getElementById("x")).toBeNull();
  });

  it("can register the same id again straight away", async () => {
    const { injections } = await setup();
    const register = (text: string) =>
      injections.registerRoute({
        id: "x",
        route: "/a",
        selector: ".target",
        Component: label(text)
      });
    register("X");
    await sleep();
    injections.unregisterRoute("x");
    register("Y");
    await sleep();
    expect(shown()).toEqual(["Y"]);
  });

  it("does not mount when unregistered while waiting for the target", async () => {
    const { injections } = await setup();
    injections.registerRoute({
      id: "x",
      route: "/a",
      selector: ".late",
      Component: label("X")
    });
    await sleep();
    injections.unregisterRoute("x");
    document.body.appendChild(document.createElement("i")).className = "late";
    await sleep();
    expect(shown()).toEqual([]);
  });
});

describe("observing", () => {
  it("shares one observer, and only while a route matches", async () => {
    const observe = vi.spyOn(MutationObserver.prototype, "observe");
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const { injections, go } = await setup();
    for (const selector of [".late", ".later", ".target"]) {
      injections.registerRoute({
        route: "/a",
        selector,
        Component: label("X")
      });
    }
    await sleep();
    await go("/a?page=2");
    await sleep();
    expect(new Set(observe.mock.contexts).size).toBe(1);

    disconnect.mockClear();
    await go("/b");
    await sleep();
    expect(disconnect).toHaveBeenCalled();

    observe.mockClear();
    document.body.appendChild(document.createElement("i")).className = "late";
    await sleep();
    expect(observe).not.toHaveBeenCalled();
    expect(shown()).toEqual([]);
  });
});

describe("failures", () => {
  it("logs a failed import, leaves other injections alone, and retries", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { Component } = createProbe();
    const load = vi
      .fn(Component)
      .mockRejectedValueOnce(new Error("chunk failed"));
    const { injections, go } = await setup();
    injections.registerRoute({
      id: "bad",
      route: "/a",
      selector: ".target",
      Component: load
    });
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      Component: label("Y")
    });
    await sleep();
    expect(shown()).toEqual(["Y"]);
    expect(error.mock.calls.flat().join(" ")).toContain("bad");

    await go("/a?retry");
    await sleep();
    expect(shown().sort()).toEqual(["Y", "{}#1"]);
  });

  it("logs an invalid selector once and leaves other injections alone", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { injections } = await setup();
    injections.registerRoute({
      id: "bad",
      route: "/a",
      selector: "p[",
      Component: label("X")
    });
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      Component: label("Y")
    });
    await sleep();
    document.body.appendChild(document.createElement("i"));
    await sleep();
    expect(shown()).toEqual(["Y"]);
    expect(error).toHaveBeenCalledTimes(1);
  });
});

describe("permissions", () => {
  it.each([
    ["one of several subjects", { action: "read", subject: "article" }, true],
    ["any subject", { action: "read" }, true],
    ["another subject", { action: "read", subject: "user" }, false],
    ["another action", { action: "write" }, false]
  ])("%s", async (_name, permission, allowed) => {
    mockPermissions([
      { action: "read", subject: "article" },
      { action: "read", subject: "page" }
    ]);
    const { injections } = await setup();
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      permissions: [permission] as any,
      Component: label("X")
    });
    await sleep();
    expect(shown()).toEqual(allowed ? ["X"] : []);
  });

  const registerMany = (
    { registerRoute }: Awaited<ReturnType<typeof setup>>["injections"],
    route = "/a"
  ) => {
    for (const text of ["X", "Y", "Z"]) {
      registerRoute({
        route,
        selector: "#nav",
        permissions: [{ action: "read" }] as any,
        Component: label(text)
      });
    }
  };

  it("shares one request between injections and visits", async () => {
    const request = mockPermissions([{ action: "read" }]);
    const { injections, go } = await setup();
    registerMany(injections);
    await sleep();
    expect(shown()).toHaveLength(3);
    await go("/b");
    await go("/a");
    await sleep();
    expect(shown()).toHaveLength(3);
    expect(request.mock.calls).toEqual([["/admin/users/me/permissions"]]);
  });

  it("requests again for another user", async () => {
    mockPermissions([{ action: "read" }]);
    const { injections, go } = await setup();
    registerMany(injections);
    await sleep();
    expect(shown()).toHaveLength(3);

    await go("/b");
    const request = mockPermissions([{ action: "other" }]);
    await go("/a");
    await sleep();
    expect(shown()).toEqual([]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("tries again on the next navigation after a failed request", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const request = mockPermissions([{ action: "read" }]);
    request.mockRejectedValueOnce(new Error("offline"));
    const { injections, go } = await setup();
    registerMany(injections);
    await sleep();
    expect(shown()).toEqual([]);
    expect(error).toHaveBeenCalled();

    await go("/a?retry");
    await sleep();
    expect(shown()).toHaveLength(3);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("denies without a request when logged out, then mounts after login", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    get.mockReset();
    localStorage.removeItem("jwtToken");
    const { injections, go } = await setup();
    registerMany(injections);
    await sleep();
    expect(shown()).toEqual([]);
    expect(get).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();

    mockPermissions([{ action: "read" }]);
    await go("/a?loggedin");
    await sleep();
    expect(shown()).toHaveLength(3);
  });
});

describe("types and translations", () => {
  it("accepts components with typed props", async () => {
    const Item = ({ id }: { id: string }) => <em className="injected">{id}</em>;
    const options: InjectRouteOptions = {
      route: "/item/:id",
      selector: ".target",
      Component: async () => ({ default: Item })
    };
    const { injections } = await setup({ path: "/admin/item/1" });
    injections.registerRoute(options);
    await sleep();
    expect(shown()).toEqual(["1"]);
  });

  it("falls back to English, leaving Strapi's translations alone", async () => {
    const translations = {
      en: { a: "English a", b: "English b" },
      fr: { a: "Français a" }
    };
    const { injections } = await setup({ locale: "fr", translations });
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      Component: async () => ({
        default: () => {
          const { messages } = useIntl();
          return <em className="injected">{`${messages.a}, ${messages.b}`}</em>;
        }
      })
    });
    await sleep();
    expect(shown()).toEqual(["Français a, English b"]);
    expect(translations.fr).toEqual({ a: "Français a" });
  });
});
