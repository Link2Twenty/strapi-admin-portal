import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";

// Components
import Boundary from "./boundary";
import Providers from "./providers";

// Helpers
import { matchAdminRoute, validatePermissions } from "./utils";

// Types
import type { ComponentType, ReactPortal } from "react";
import type { Root } from "react-dom/client";
import type {
  InjectionRoute,
  InjectPublicRouter,
  StrapiExtenedApp
} from "./types";

/** Marks the elements created by this library, so we never remove one we don't own */
const OWNED_ATTRIBUTE = "data-strapi-admin-portal";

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
  /** What the portal was created for, so we only create a new one when something changed */
  portalKey?: string;
  /** The mounted component, if its target is on the page */
  portal?: ReactPortal;
};

const isOwned = (container: Element) => container.hasAttribute(OWNED_ATTRIBUTE);

/** Check the container is still where we put it, React might have replaced either element since */
const isPlaced = ({ target, container }: ActiveInjection) =>
  Boolean(target?.isConnected && container?.isConnected) &&
  (!isOwned(container!) || container!.parentNode === target!.parentNode);

const createElement = () => {
  const element = document.createElement("div");
  element.setAttribute(OWNED_ATTRIBUTE, "");
  return element;
};

/**
 * Create the function that keeps the page in line with the registered injections. A component is
 * mounted for as long as its route matches and its target is on the page.
 *
 * Every component is rendered through a portal from a single React root. The root is never unmounted,
 * as the admin loses its theme when a DesignSystemProvider unmounts.
 * @param strapi the Strapi admin app instance
 * @returns a function to call whenever the current route or the registered injections change
 */
export const createSync = (strapi: StrapiExtenedApp) => {
  // Keyed by the registered options, so registering an id again never picks up the old state
  const active = new Map<InjectionRoute, ActiveInjection>();

  /** Existing elements we use as a container, they are emptied the first time only */
  const adopted = new WeakSet<Element>();

  let root: Root | undefined;
  let portals: ReactPortal[] = [];

  /** Render the portals, skipping the work if they are the same as last time */
  const render = (next: ReactPortal[]) => {
    if (
      next.length === portals.length &&
      next.every((portal, index) => portal === portals[index])
    ) {
      return;
    }
    portals = next;

    // In the document because the design system renders its live regions here
    root ??= createRoot(document.body.appendChild(createElement()));
    root.render(
      <Providers store={strapi.store!} configurations={strapi.configurations}>
        {portals}
      </Providers>
    );
  };

  /** Forget an injection and take its container out of the page */
  const deactivate = (options: InjectionRoute) => {
    const container = active.get(options)?.container;
    if (container && isOwned(container)) container.remove();
    active.delete(options);
  };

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
   * Put the container after the target, creating the container if needed
   * @returns false if the target isn't on the page
   */
  const place = (options: InjectionRoute, injection: ActiveInjection) => {
    // Take our container out first, so that it can't affect what the selector matches
    const previous = injection.container;
    const reusable = previous && isOwned(previous) ? previous : undefined;
    reusable?.remove();

    const target = document.querySelector(options.selector);
    if (!target) return false;

    let container = document.getElementById(options.id) ?? reusable;
    if (!container) {
      container = createElement();
      container.id = options.id;
    }

    if (isOwned(container)) {
      target.after(container);
    } else if (!adopted.has(container)) {
      adopted.add(container);
      container.replaceChildren();
    }

    // A portal can't change container, so it needs a new one
    if (container !== previous) injection.portalKey = undefined;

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
    const { location } = router.state;
    const params = matchAdminRoute(
      options.route,
      location.pathname,
      router.basename
    );

    // 1. Not on the target route, clean up if we were
    if (!params) {
      deactivate(options);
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
    const wasPlaced = isPlaced(injection);

    if (!wasPlaced && !place(options, injection)) {
      injection.portal = injection.portalKey = undefined;
      return true;
    }

    // New params along with a new target means a new page, don't carry over state from the old one
    if (!wasPlaced && injection.placedParams !== paramsKey) {
      injection.placedParams = paramsKey;
      injection.instance++;
    }

    // 4. Update the portal if something changed
    const portalKey = `${injection.instance}:${paramsKey}`;
    if (injection.portalKey !== portalKey) {
      injection.portalKey = portalKey;
      injection.portal = createPortal(
        <Boundary key={injection.instance} id={options.id}>
          <Component {...params} />
        </Boundary>,
        injection.container!,
        options.id
      );
    }

    return true;
  };

  const sync = () => {
    const { router } = strapi.router as unknown as Partial<InjectPublicRouter>;
    if (!strapi.domInjections || !router?.state?.location) return;

    const { routes } = strapi.domInjections;

    // Clean up after the routes that were unregistered
    for (const options of [...active.keys()]) {
      if (!routes.includes(options)) deactivate(options);
    }

    let shouldObserve = false;
    for (const options of routes) {
      try {
        if (syncInjection(options, router)) shouldObserve = true;
      } catch (error) {
        // e.g. an invalid selector, don't let it affect the other injections
        const injection = active.get(options);
        if (injection) injection.status = "failed";
        console.error(`Failed to mount injection ${options.id}:`, error);
      }
    }

    render(routes.flatMap((options) => active.get(options)?.portal ?? []));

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
