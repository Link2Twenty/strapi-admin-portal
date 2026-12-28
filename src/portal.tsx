import { createRoot } from "react-dom/client";

// Components
import Providers from "./providers";

// Helpers
import {
  CONTAINER_ATTRIBUTE,
  getInjectionSite,
  matchAdminRoute,
  validatePermissions
} from "./utils";

// Types
import type {
  InjectionRoute,
  InjectPublicRouter,
  StrapiExtenedApp
} from "./types";
import type { RouterState } from "@remix-run/router";

/**
 * Attach the SSO button to the login page
 * @param {RouterState} state the router state
 */
export const portal = async (
  state: RouterState,
  strapi: StrapiExtenedApp,
  options: InjectionRoute
): Promise<void> => {
  const domInjections = strapi.domInjections;

  if (!domInjections) {
    console.warn(
      "Injection system not initialised. Please call initialiseInjections(app) before registering injection routes."
    );
    return;
  }

  const { router } = strapi.router as unknown as InjectPublicRouter;

  // 1. Early exit if not on the target route, removing the component if it was left behind
  //    (e.g. when it is injected into the sidebar, which stays in the DOM between routes)
  if (
    !matchAdminRoute(options.route, state.location.pathname, router.basename)
  ) {
    domInjections.removeRoot(options.id);
    return;
  }

  // 2. Cleanup: If the container isn't in the DOM (e.g. navigated away), cleanup the React root
  if (!document.getElementById(options.id)) {
    domInjections.removeRoot(options.id);
  }

  // Pre-fetch the component while waiting for the permissions and the DOM
  const componentPromise = options.Component();

  // 3. Ensure the user has the necessary permissions to see the injected component
  const hasPermission = await validatePermissions(options.permissions || []);

  if (!hasPermission) return;

  const { default: ComponentToRender } = await componentPromise;

  // 4. Wait for the target element (with timeout/safety). This is the last wait, so that the
  //    element is still in the DOM when we use it
  const injectionSite = await getInjectionSite(options.selector);

  // Timed out or element not found
  if (!injectionSite) return;

  // 5. Double-check the injection is still wanted, during the waits above the user might have
  //    navigated away or the route might have been unregistered
  if (!domInjections.routes.includes(options)) return;

  const params = matchAdminRoute(
    options.route,
    router.state.location.pathname,
    router.basename
  );
  if (!params) return;

  // 6. Create the container if it does not exist
  if (!domInjections.getRoot(options.id)) {
    // Re-check if container exists in DOM
    let container = document.getElementById(options.id);
    if (!container) {
      container = document.createElement("div");
      container.id = options.id;
      container.setAttribute(CONTAINER_ATTRIBUTE, "");
      injectionSite.after(container);
    }

    domInjections.setRoot(options.id, createRoot(container));
  }

  // Render the component
  const root = domInjections.getRoot(options.id);

  if (!root) return;

  root.render(
    <Providers store={strapi.store!} configurations={strapi.configurations}>
      <ComponentToRender {...params} />
    </Providers>
  );
};
