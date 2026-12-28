import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";

// Components
import Boundary from "./boundary";
import HideTarget from "./hideTarget";
import Providers from "./providers";

// Helpers
import { getToken, matchAdminRoute, validatePermissions } from "./utils";

// Types
import type { ComponentType, ReactPortal } from "react";
import type { Root } from "react-dom/client";
import type {
  InjectionRoute,
  InjectPosition,
  InjectPublicRouter,
  StrapiExtenedApp
} from "./types";

/** Marks the elements created by this library, so we never remove one we don't own */
const OWNED_ATTRIBUTE = "data-strapi-admin-portal";

/** What we know about an injection for as long as its route matches the current page */
type ActiveInjection = {
  /** The navigation we last checked on whether the component has to be loaded (again) */
  loadKey: string;
  /** The token the permissions were last checked with */
  token?: string | null;
  status: "loading" | "ready" | "denied" | "failed";
  Component?: ComponentType<unknown>;
  /** The element the component is mounted next to, or in */
  target?: HTMLElement;
  container?: HTMLElement;
  /** Goes up when the component should start afresh rather than keep its state */
  instance: number;
  /** The path at the time the container was last placed */
  placedPath?: string;
  /** What the portal was created for, so we only create a new one when something changed */
  portalKey?: string;
  /** The mounted component, if its target is on the page */
  portal?: ReactPortal;
};

const isOwned = (container: Element) => container.hasAttribute(OWNED_ATTRIBUTE);

/** Put the container next to the target, or in it */
const insert: Record<
  InjectPosition,
  (target: Element, container: Element) => void
> = {
  before: (target, container) => target.before(container),
  after: (target, container) => target.after(container),
  prepend: (target, container) => target.prepend(container),
  append: (target, container) => target.append(container),
  // The target itself is hidden once the component is on the page
  replace: (target, container) => target.after(container)
};

const isInside = (position?: InjectPosition) =>
  position === "prepend" || position === "append";

/** Check the container is still where we put it, React might have replaced either element since */
const isPlaced = (
  { target, container }: ActiveInjection,
  position?: InjectPosition
) => {
  if (!target?.isConnected || !container?.isConnected) return false;
  if (!isOwned(container)) return true;
  return (
    container.parentNode === (isInside(position) ? target : target.parentNode)
  );
};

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
  const render = (
    next: ReactPortal[],
    router: InjectPublicRouter["router"]
  ) => {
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
      <Providers
        store={strapi.store!}
        configurations={strapi.configurations}
        router={router}
      >
        {portals}
      </Providers>
    );
  };

  /** Unmount the component and take its container out of the page */
  const unmount = (injection: ActiveInjection) => {
    const { container } = injection;
    if (container && isOwned(container)) container.remove();
    injection.portal = injection.portalKey = undefined;
  };

  /** Unmount and forget an injection */
  const deactivate = (options: InjectionRoute) => {
    const injection = active.get(options);
    if (injection) unmount(injection);
    active.delete(options);
  };

  /** Load the component and check the permissions, then sync again to mount it */
  const load = async (options: InjectionRoute, injection: ActiveInjection) => {
    injection.status = "loading";
    injection.token = getToken();

    try {
      const [Component, hasPermission] = await Promise.all([
        injection.Component ?? options.Component().then((m) => m.default),
        validatePermissions(options.permissions || [])
      ]);
      injection.Component = Component;
      injection.status = hasPermission ? "ready" : "denied";
    } catch (error) {
      injection.status = "failed";
      console.error(`Failed to load injection ${options.id}:`, error);
    }

    sync();
  };

  /**
   * Put the container in its position, creating the container if needed
   * @returns false if the target isn't on the page
   */
  const place = (options: InjectionRoute, injection: ActiveInjection) => {
    // Take our container out first, so that it can't affect what the selector matches
    const previous = injection.container;
    const reusable = previous && isOwned(previous) ? previous : undefined;
    reusable?.remove();

    const { position = "after" } = options;
    if (!insert[position]) throw new Error(`Unknown position "${position}"`);

    const target = document.querySelector<HTMLElement>(options.selector);
    if (!target) return false;

    let container = document.getElementById(options.id) ?? reusable;
    if (!container) {
      container = createElement();
      container.id = options.id;
    }

    if (isOwned(container)) {
      insert[position](target, container);
    } else if (!adopted.has(container)) {
      adopted.add(container);
      container.replaceChildren();
    }

    // The portal is tied to both of these, so it needs a new one
    if (container !== previous || target !== injection.target) {
      injection.portalKey = undefined;
    }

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

    // 2. Load the component, once per visit unless it was denied or failed. The permissions are also
    //    checked again when the user changed, as a route with a wildcard can match all the while
    let injection = active.get(options);
    if (!injection) {
      injection = { loadKey: "", status: "failed", instance: 0 };
      active.set(options, injection);
    }

    if (injection.status !== "loading" && injection.loadKey !== location.key) {
      injection.loadKey = location.key;
      const hasNewUser =
        Boolean(options.permissions?.length) && injection.token !== getToken();
      if (injection.status !== "ready" || hasNewUser) load(options, injection);
    }

    const { Component } = injection;
    if (injection.status === "denied" || injection.status === "failed") {
      unmount(injection);
    }
    if (injection.status !== "ready" || !Component) return false;

    // 3. Make sure the container is in position
    const paramsKey = JSON.stringify(params);
    const wasPlaced = isPlaced(injection, options.position);

    if (!wasPlaced && !place(options, injection)) {
      unmount(injection);
      return true;
    }

    // A new path along with a new target means a new page, don't carry over state from the old one
    if (!wasPlaced && injection.placedPath !== location.pathname) {
      injection.placedPath = location.pathname;
      injection.instance++;
    }

    // 4. Update the portal if something changed
    const portalKey = `${injection.instance}:${paramsKey}`;
    if (injection.portalKey !== portalKey) {
      const component = <Component {...params} />;
      injection.portalKey = portalKey;
      injection.portal = createPortal(
        <Boundary key={injection.instance} id={options.id}>
          {options.position === "replace" ? (
            <HideTarget target={injection.target!}>{component}</HideTarget>
          ) : (
            component
          )}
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

    render(
      routes.flatMap((options) => active.get(options)?.portal ?? []),
      router
    );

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
