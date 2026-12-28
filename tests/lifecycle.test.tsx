import { lazy, useEffect, useState } from "react";
import { useIntl } from "react-intl";
import { renderToString } from "react-dom/server";
import { useSelector } from "react-redux";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useConfigurations } from "../src/index";
import { get } from "./stubs/strapi-admin";
import { cleanup, setup, showTargets, showText, shown, sleep } from "./harness";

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

describe("position", () => {
  const start = async (
    position: InjectRouteOptions["position"],
    Component: InjectRouteOptions["Component"] = label("X")
  ) => {
    const strapi = await setup({ path: "/admin/toggle" });
    strapi.injections.registerRoute({
      id: "x",
      route: "/toggle",
      selector: ".target",
      position,
      Component
    });
    await sleep();
    return strapi;
  };
  const target = () => document.querySelector<HTMLElement>(".target")!;
  const container = () => document.getElementById("x");

  it.each([
    ["after", () => target().nextSibling],
    ["before", () => target().previousSibling],
    ["prepend", () => target().firstChild],
    ["append", () => target().lastChild],
    ["replace", () => target().nextSibling]
  ] as const)("%s, also when the target is swapped", async (position, find) => {
    await start(position, createProbe().Component);
    expect(shown()).toEqual(["{}#1"]);
    expect(find()).toBe(container());

    showTargets("two");
    await sleep();
    expect(shown()).toEqual(["{}#1"]);
    expect(find()).toBe(container());
  });

  it.each(["prepend", "append"] as const)(
    "%s survives the text of the target changing",
    async (position) => {
      const { injections } = await setup({ path: "/admin/text" });
      injections.registerRoute({
        id: "x",
        route: "/text",
        selector: ".target",
        position,
        Component: createProbe().Component
      });
      await sleep();
      for (const text of ["Saving", "Saved"]) {
        showText(text);
        await sleep();
        expect(shown()).toEqual(["{}#1"]);
        expect(target().textContent).toBe(
          position === "append" ? `${text}{}#1` : `{}#1${text}`
        );
        expect(target().contains(container())).toBe(true);
      }
    }
  );

  it("logs an unknown position", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await start("middle" as any);
    expect(shown()).toEqual([]);
    expect(error.mock.calls.flat().join(" ")).toContain("middle");
  });

  it("only hides a replaced target while the component is mounted", async () => {
    const { injections } = await start("replace");
    const first = target();
    expect(first.style.display).toBe("none");

    showTargets("two");
    await sleep();
    expect(target().style.display).toBe("none");
    expect(first.style.display).toBe("");

    injections.unregisterRoute("x");
    await sleep();
    expect(target().style.display).toBe("");
  });

  it("restores the inline style once nothing replaces the target", async () => {
    const { injections, go } = await setup({ path: "/admin/b" });
    const own = document.body.appendChild(document.createElement("div"));
    own.className = "own";
    own.style.display = "flex";
    for (const id of ["x", "y"]) {
      injections.registerRoute({
        id,
        route: id === "x" ? "/b" : ["/a", "/b"],
        selector: ".own",
        position: "replace",
        Component: label(id)
      });
    }
    await sleep();
    expect(own.style.display).toBe("none");
    await go("/a");
    await sleep();
    expect(shown()).toEqual(["y"]);
    expect(own.style.display).toBe("none");
    injections.unregisterRoute("y");
    await sleep();
    expect(own.style.display).toBe("flex");
  });

  it("keeps a replaced target visible if the component crashes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ignore = (event: Event) => event.preventDefault();
    window.addEventListener("error", ignore);
    let crash = () => {};
    await start("replace", async () => ({
      default: () => {
        const [hasCrashed, set] = useState(false);
        crash = () => set(true);
        if (hasCrashed) throw new Error("crash");
        return <em className="injected">X</em>;
      }
    }));
    expect(target().style.display).toBe("none");
    crash();
    await sleep();
    expect(shown()).toEqual([]);
    expect(target().style.display).toBe("");
    window.removeEventListener("error", ignore);
  });

  it("keeps a replaced target visible until the component is ready", async () => {
    let resolve = () => {};
    const Lazy = lazy(async () => {
      await new Promise<void>((done) => (resolve = done));
      return { default: () => <em className="injected">lazy</em> };
    });
    await start("replace", async () => ({ default: () => <Lazy /> }));
    expect(target().style.display).toBe("");
    resolve();
    await sleep();
    expect(shown()).toEqual(["lazy"]);
    expect(target().style.display).toBe("none");
  });
});

describe("flexible routes", () => {
  it("matches any of several routes, as a new page each time", async () => {
    const { Component } = createProbe();
    const { injections, go } = await setup({ path: "/admin/toggle" });
    injections.registerRoute({
      route: ["/a", "/toggle"],
      selector: ".target",
      Component
    });
    await sleep();
    expect(shown()).toEqual(["{}#1"]);
    await go("/a");
    await sleep();
    expect(shown()).toEqual(["{}#2"]);
    await go("/b");
    await sleep();
    expect(shown()).toEqual([]);
  });

  it("keeps a wildcard injection mounted between pages", async () => {
    const { Component } = createProbe();
    const { injections, go } = await setup();
    injections.registerRoute({ route: "/*", selector: "#nav", Component });
    await sleep();
    await go("/item/1");
    await sleep();
    expect(shown()).toEqual(['{"*":"item/1"}#1']);
  });

  it("checks permissions again when the user changes", async () => {
    mockPermissions([{ action: "read" }]);
    const { log, Component } = createProbe();
    const { injections, go } = await setup();
    injections.registerRoute({
      route: "/*",
      selector: "#nav",
      permissions: [{ action: "read" }] as any,
      Component
    });
    await sleep();
    expect(shown()).toHaveLength(1);

    // The same user with a refreshed token
    mockPermissions([{ action: "read" }]);
    await go("/item/1");
    await sleep();
    expect(shown()).toEqual(['{"*":"item/1"}#1']);

    localStorage.removeItem("jwtToken");
    await go("/b");
    await sleep();
    expect(shown()).toEqual([]);
    expect(log.unmounts).toBe(1);

    mockPermissions([{ action: "other" }]);
    await go("/a");
    await sleep();
    expect(shown()).toEqual([]);

    mockPermissions([{ action: "read" }]);
    await go("/b");
    await sleep();
    expect(shown()).toHaveLength(1);
  });

  it("warns about a wildcard that isn't at the end", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { injections } = await setup();
    injections.registerRoute({
      route: ["/a", "/x/*/y"],
      selector: ".target",
      Component: label("X")
    });
    expect(warn.mock.calls.flat().join(" ")).toContain("/x/*/y");
  });
});

describe("router", () => {
  const Navigator = () => {
    const navigate = useNavigate();
    const { pathname, search } = useLocation();
    return (
      <>
        <em className="injected">{pathname + search}</em>
        <button id="push" onClick={() => navigate("/b?x=1")} />
        <button
          id="replace"
          onClick={() => navigate("/item/1", { replace: true })}
        />
        <button id="back" onClick={() => navigate(-1)} />
        <Link id="link" to="/a">
          a
        </Link>
      </>
    );
  };

  const click = async (id: string) => {
    document
      .getElementById(id)!
      .dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true })
      );
    await sleep();
  };
  const url = () => window.location.pathname + window.location.search;

  it.each([
    ["/admin", "/admin"],
    ["/nested/admin/", "/nested/admin"],
    ["/", ""]
  ])("navigates the admin served from %s", async (basename, base) => {
    const { injections } = await setup({ path: `${base}/a`, basename });
    injections.registerRoute({
      route: "/*",
      selector: "#nav",
      Component: async () => ({ default: Navigator })
    });
    await sleep();
    expect(shown()).toEqual(["/a"]);
    expect(document.getElementById("link")?.getAttribute("href")).toBe(
      `${base}/a`
    );

    await click("push");
    expect(shown()).toEqual(["/b?x=1"]);
    expect(url()).toBe(`${base}/b?x=1`);
    expect(document.querySelector("p")?.textContent).toBe("B");

    await click("replace");
    expect(url()).toBe(`${base}/item/1`);
    expect(document.querySelector(".target")?.textContent).toBe("item 1");

    // The page before the one that was replaced
    await click("back");
    expect(url()).toBe(`${base}/a`);

    await click("push");
    await click("link");
    expect(shown()).toEqual(["/a"]);
    expect(document.querySelector("p")?.textContent).toBe("A");
  });

  it("does not re-render components that don't use the location", async () => {
    const renders = vi.fn();
    const { injections, go } = await setup();
    injections.registerRoute({
      route: "/a",
      selector: "#nav",
      Component: async () => ({
        default: () => {
          renders();
          return <em className="injected">X</em>;
        }
      })
    });
    await sleep();
    renders.mockClear();
    await go("/a?page=2");
    await sleep();
    expect(shown()).toEqual(["X"]);
    expect(renders).not.toHaveBeenCalled();
  });
});

describe("useConfigurations", () => {
  it("returns the configurations of the admin", async () => {
    const { injections } = await setup({ translations: { en: { a: "b" } } });
    injections.registerRoute({
      route: "/a",
      selector: ".target",
      Component: async () => ({
        default: () => (
          <em className="injected">
            {JSON.stringify(useConfigurations().translations)}
          </em>
        )
      })
    });
    await sleep();
    expect(shown()).toEqual(['{"en":{"a":"b"}}']);
  });

  it("explains where it can be used", () => {
    const Outside = () => <>{Object.keys(useConfigurations())}</>;
    expect(() => renderToString(<Outside />)).toThrow("injected component");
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
