import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  Outlet,
  RouterProvider,
  useParams
} from "react-router-dom";
import { vi } from "vitest";
import { initialiseInjections } from "../src/index";

import type { Root } from "react-dom/client";
import type { RouteObject } from "react-router-dom";
import type { StrapiExtenedApp } from "../src/types";

// jsdom's AbortSignal is rejected by Node's Request, which the router creates on every navigation
class TestRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(input, { ...init, signal: undefined });
  }
}
vi.stubGlobal("Request", TestRequest);
vi.stubGlobal("matchMedia", () => ({
  matches: false,
  addEventListener: () => {},
  removeEventListener: () => {}
}));

export const sleep = (ms = 60) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Text of every injected component on the page */
export const shown = () =>
  [...document.querySelectorAll(".injected")].map((el) => el.textContent);

/** A page whose target can be changed from the test, as Strapi does when it re-renders */
let setTargets: (targets: string[]) => void = () => {};
export const showTargets = (...targets: string[]) =>
  flushSync(() => setTargets(targets));

const TogglePage = () => {
  const [targets, set] = useState(["one"]);
  setTargets = set;
  return (
    <form>
      {targets.map((name) => (
        <b className="target" key={name}>
          {name}
        </b>
      ))}
    </form>
  );
};

/** A page with a button whose text can be changed from the test, e.g. from Save to Saving */
let setText: (text: string) => void = () => {};
export const showText = (text: string) => flushSync(() => setText(text));

const TextPage = () => {
  const [text, set] = useState("Save");
  setText = set;
  return <button className="target">{text}</button>;
};

const ItemPage = () => {
  const { id } = useParams();
  return (
    <section key={id}>
      <b className="target">item {id}</b>
    </section>
  );
};

const routes: RouteObject[] = [
  {
    path: "/",
    element: (
      <div>
        <nav id="nav">nav</nav>
        <Outlet />
      </div>
    ),
    children: [
      { path: "a", element: <p className="target">A</p> },
      { path: "b", element: <p>B</p> },
      { path: "item/:id", element: <ItemPage /> },
      { path: "toggle", element: <TogglePage /> },
      { path: "text", element: <TextPage /> }
    ]
  }
];

const cleanups: (() => void)[] = [];

export const cleanup = async () => {
  cleanups.splice(0).forEach((fn) => fn());
  await sleep(10);
  document.body.innerHTML = "";
};

type SetupOptions = {
  path?: string;
  basename?: string;
  delay?: number;
  locale?: string;
  translations?: Record<string, Record<string, string>>;
};

/** Start a minimal stand-in for the Strapi admin, using the real router and React */
export const setup = async ({
  path = "/admin/a",
  basename = "/admin",
  delay = 0,
  locale = "en",
  translations = { en: {} }
}: SetupOptions = {}) => {
  window.history.replaceState(null, "", path);
  const mountNode = document.body.appendChild(document.createElement("div"));

  const state = {
    admin_app: { theme: { currentTheme: "dark" }, language: { locale } }
  };
  const dispatch = vi.fn();
  const app = {
    router: {} as { router?: ReturnType<typeof createBrowserRouter> },
    configurations: {
      translations,
      themes: { dark: {}, light: {} }
    },
    store: { getState: () => state, subscribe: () => () => {}, dispatch }
  };
  const injections = initialiseInjections(app as unknown as StrapiExtenedApp);

  let root: Root | undefined;
  const start = () => {
    app.router.router = createBrowserRouter(routes, { basename });
    root = createRoot(mountNode);
    root.render(<RouterProvider router={app.router.router} />);
  };

  cleanups.push(() => {
    [...injections.routes].forEach(({ id }) => injections.unregisterRoute(id));
    root?.unmount();
    app.router.router?.dispose();
  });

  if (delay) setTimeout(start, delay);
  else start();

  return {
    injections,
    dispatch,
    go: (to: string) => app.router.router!.navigate(to)
  };
};
