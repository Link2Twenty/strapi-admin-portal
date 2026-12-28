import { createRoot } from "react-dom/client";

// Components
import Providers from "./providers";

// Helpers
import {
  CONTAINER_ATTRIBUTE,
  matchAdminRoute,
  validatePermissions
} from "./utils";

// Types
import type { ComponentType } from "react";
import type {
  InjectionRoute,
  InjectPublicRouter,
  StrapiExtenedApp
} from "./types";

/** What we know about an injection for as long as its route matches the current page */
type ActiveInjection = {
  /** The navigation we last tried to load on, a failed or denied load is retried on the next one */
  loadKey: string;
  status: "loading" | "ready" | "denied" | "failed";
  Component?: ComponentType<unknown>;
  /** The element the component is mounted after */
  target?: Element;
  container?: HTMLElement;
  /** Goes up when the component should start afresh rather than keep its state */
  instance: number;
  /** The route params at the time the container was last placed */
  placedParams?: string;
  /** What was last rendered, so we only render again when something changed */
  rendered?: string;
};

const isOwned = (container: Element) =>
  container.hasAttribute(CONTAINER_ATTRIBUTE);

/** Check the container is still where we put it, React might have replaced either element since */
const isPlaced = ({ target, container }: ActiveInjection) =>
  Boolean(target?.isConnected && container?.isConnected) &&
  (!isOwned(container!) || container!.parentNode === target!.parentNode);

const createContainer = (id: string) => {
  const container = document.createElement("div");
  container.id = id;
  container.setAttribute(CONTAINER_ATTRIBUTE, "");
  return container;
};

/**
 * Create the function that keeps the page in line with the registered injections. A component is
 * mounted for as long as its route matches and its target is on the page.
 * @param strapi the Strapi admin app instance
 * @returns a function to call whenever the current route or the registered injections change
 */
export const createSync = (strapi: StrapiExtenedApp) => {
  // Keyed by the registered options, so registering an id again never picks up the old state
  const active = new WeakMap<InjectionRoute, ActiveInjection>();

  /** Load the component and check the permissions, then sync again to mount it */
  const load = async (options: InjectionRoute, injection: ActiveInjection) => {
    injection.status = "loading";

    try {
      const [module, hasPermission] = await Promise.all([
        options.Component(),
        validatePermissions(options.permissions || [])
      ]);
      injection.Component = module.default;
      injection.status = hasPermission ? "ready" : "denied";
    } catch (error) {
      injection.status = "failed";
      console.error(`Failed to load injection ${options.id}:`, error);
    }

    sync();
  };

  /**
   * Put the container after the target, creating the container and its React root if needed
   * @returns false if the target isn't on the page
   */
  const place = (options: InjectionRoute, injection: ActiveInjection) => {
    const domInjections = strapi.domInjections!;
    const { container: previous } = injection;
    const hasRoot = Boolean(domInjections.getRoot(options.id));

    // Take our container out first, so that it can't affect what the selector matches
    if (previous && isOwned(previous)) previous.remove();

    const target = document.querySelector(options.selector);
    if (!target) return false;

    const reusable = hasRoot && previous && isOwned(previous) ? previous : null;
    const container =
      document.getElementById(options.id) ??
      reusable ??
      createContainer(options.id);

    if (!hasRoot || container !== previous) {
      domInjections.removeRoot(options.id);
      domInjections.setRoot(options.id, createRoot(container));
      injection.rendered = undefined;
    }

    if (isOwned(container)) target.after(container);

    injection.target = target;
    injection.container = container;
    return true;
  };

  /**
   * Bring a single injection in line with the current page
   * @returns true if the injection needs to know about changes to the DOM
   */
  const syncInjection = (
    options: InjectionRoute,
    router: InjectPublicRouter["router"]
  ): boolean => {
    const domInjections = strapi.domInjections!;
    const { location } = router.state;
    const params = matchAdminRoute(
      options.route,
      location.pathname,
      router.basename
    );

    // 1. Not on the target route, clean up if we were
    if (!params) {
      active.delete(options);
      domInjections.removeRoot(options.id);
      return false;
    }

    // 2. Load the component, once per visit unless it was denied or failed
    let injection = active.get(options);
    if (!injection) {
      injection = { loadKey: "", status: "failed", instance: 0 };
      active.set(options, injection);
    }

    if (
      (injection.status === "denied" || injection.status === "failed") &&
      injection.loadKey !== location.key
    ) {
      injection.loadKey = location.key;
      load(options, injection);
    }

    const { Component } = injection;
    if (injection.status !== "ready" || !Component) return false;

    // 3. Make sure the container is next to the target
    const paramsKey = JSON.stringify(params);
    const wasPlaced =
      Boolean(domInjections.getRoot(options.id)) && isPlaced(injection);

    let rendered = "";
    if (wasPlaced || place(options, injection)) {
      // New params along with a new target means a new page, don't carry over state from the old one
      if (!wasPlaced && injection.placedParams !== paramsKey) {
        injection.placedParams = paramsKey;
        injection.instance++;
      }
      rendered = `${injection.instance}:${paramsKey}`;
    }

    // 4. Render if something changed. Without a target only the component is unmounted, unmounting
    //    the providers would make the admin lose its theme (see refreshTheme)
    if (injection.rendered !== rendered) {
      injection.rendered = rendered;
      domInjections.getRoot(options.id)?.render(
        <Providers store={strapi.store!} configurations={strapi.configurations}>
          {rendered && <Component key={injection.instance} {...params} />}
        </Providers>
      );
    }

    return true;
  };

  const sync = () => {
    const { router } = strapi.router as unknown as Partial<InjectPublicRouter>;
    if (!strapi.domInjections || !router?.state?.location) return;

    let shouldObserve = false;
    for (const options of [...strapi.domInjections.routes]) {
      try {
        if (syncInjection(options, router)) shouldObserve = true;
      } catch (error) {
        // e.g. an invalid selector, don't let it affect the other injections
        const injection = active.get(options);
        if (injection) injection.status = "failed";
        console.error(`Failed to mount injection ${options.id}:`, error);
      }
    }

    // Observing the same node again has no effect, so there is no need to keep track
    if (shouldObserve) {
      observer.observe(document.body, { childList: true, subtree: true });
    } else {
      observer.disconnect();
    }
  };

  // A single observer for every injection, notified once per batch of changes
  const observer = new MutationObserver(sync);

  return sync;
};
