import { portal } from "./portal";

// Types
import type {
  InjectPublicRouter,
  InjectRouteOptions,
  StrapiExtenedApp
} from "./types";
import type { Permission } from "@strapi/strapi/admin";
import type { RouterState } from "@remix-run/router";

/** Marks the containers created by this library, so we never remove an element we don't own */
export const CONTAINER_ATTRIBUTE = "data-strapi-admin-portal";

/** How often to check whether the Strapi router has been created (ms) */
const ROUTER_POLL_INTERVAL = 50;

/** How long to wait for the Strapi router before logging a warning (ms) */
const ROUTER_WARNING_DELAY = 30000;

/**
 * Inject extra components into the Me page
 * @param router the Strapi admin app
 */
export const InitialInjection = async (
  strapi: StrapiExtenedApp
): Promise<void> => {
  const router = strapi.router as unknown as InjectPublicRouter;

  // Wait for the router to be ready. Strapi only creates it after every plugin has bootstrapped and
  // the translations have loaded, which has no upper bound, so we keep waiting rather than give up
  const startedAt = Date.now();
  let hasWarned = false;
  while (!router?.router?.state?.location) {
    if (!hasWarned && Date.now() - startedAt > ROUTER_WARNING_DELAY) {
      hasWarned = true;
      console.warn(
        `Strapi router not ready after ${ROUTER_WARNING_DELAY / 1000}s, injections will start once it is.`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, ROUTER_POLL_INTERVAL));
  }

  // Subscribe to router changes to re-attach the button when navigating to the login page
  router.router.subscribe((state) => attachRoutes(state, strapi));

  // Initial attach
  attachRoutes(router.router.state, strapi);
};

/**
 * Attach all registered injection routes for the current route
 * @param state the current router state
 * @param strapi the Strapi admin app instance, used to access the registered injection routes
 */
const attachRoutes = (state: RouterState, strapi: StrapiExtenedApp) => {
  const InjectionRoutes = strapi.domInjections?.routes || [];

  Promise.all(InjectionRoutes.map((options) => portal(state, strapi, options)));
};

/**
 * Wait for the login form to be available in the DOM
 * @returns {Promise<Element | null>} the injection site element
 */
export const getInjectionSite = (
  selector: string,
  timeout = 5000
): Promise<Element | null> => {
  return new Promise((resolve) => {
    // 1. Check if element exists immediately
    const element = document.querySelector(selector);
    if (element) {
      return resolve(element);
    }

    // 2. Setup observer to watch for DOM changes
    const observer = new MutationObserver(() => {
      const element = document.querySelector(selector);
      if (element) {
        observer.disconnect();
        resolve(element);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    // 3. Fallback timeout
    setTimeout(() => {
      observer.disconnect();
      resolve(null);
    }, timeout);
  });
};

/**
 * Register an injection route to inject components into specific routes and DOM nodes in the Strapi admin
 * @param options the injection options, including:
 * @param options.id an optional id for the injection route (used for cleanup), if not provided a random id will be generated
 * @param options.route the route to inject into (e.g. '/me')
 * @param options.selector the DOM selector to find the injection site (e.g. '#main-content form[method="put"] > :nth-child(2) > div > div > div:nth-child(2)')
 * @param options.Component the React component to inject
 */
export const registerInjectionRoute = (
  options: InjectRouteOptions,
  app: StrapiExtenedApp
) => {
  if (!app.domInjections?.routes) {
    console.warn(
      "Injection system not initialised. Please call initialiseInjections(app) before registering injection routes."
    );
    return;
  }

  const { id, ...props } = options;

  if (id && app.domInjections.routes.some((r) => r.id === id)) {
    console.warn(
      `Injection route with id ${id} already exists. Skipping registration.`
    );
    return;
  }

  // if there is no id, we generate a random dom safe id
  const generatedId =
    id || `injection-${Math.random().toString(36).substring(2, 9)}`;

  app.domInjections.routes.push({ id: generatedId, ...props });
};

/**
 * Unregister an injection route by its id, removing the injected component from the DOM on the next route change
 * @param id the id of the injection route to unregister
 * @param app the Strapi app instance
 */
export const unregisterInjectionRoute = (id: string, app: StrapiExtenedApp) => {
  if (!app.domInjections?.routes) {
    console.warn(
      "Injection system not initialised. Please call initialiseInjections(app) before unregistering injection routes."
    );
    return;
  }

  const index = app.domInjections.routes.findIndex((r) => r.id === id);

  if (index === -1) {
    console.warn(
      `Injection route with id ${id} does not exist. Skipping unregistration.`
    );
    return;
  }

  app.domInjections.routes.splice(index, 1);

  // Clean up root immediately if it exists
  app.domInjections.removeRoot(id);
};

/**
 * Simple route pattern matching to extract params (e.g. /content-type/:id)
 * @param pattern the route pattern to match against (e.g. '/content-type/:id')
 * @param path the actual path to test (e.g. '/content-type/123')
 * @returns an object of extracted params if the pattern matches the path, or null if it doesn't match
 */
export const matchRoute = (pattern: string, path: string) => {
  const patternParts = pattern.split("/").filter(Boolean);
  const pathParts = path.split("/").filter(Boolean);
  if (patternParts.length !== pathParts.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    if (patternParts[i].startsWith(":")) {
      params[patternParts[i].replace(/^:/, "")] = pathParts[i];
    } else if (patternParts[i] !== pathParts[i]) {
      return null;
    }
  }
  return params;
};

/**
 * Match a route pattern against a path, with or without the admin base path (e.g. '/me' and '/admin/me')
 * @param pattern the route pattern to match against
 * @param path the full path, including the base path
 * @param basename the base path the admin is served from (e.g. '/admin')
 * @returns an object of extracted params if the pattern matches the path, or null if it doesn't match
 */
export const matchAdminRoute = (
  pattern: string,
  path: string,
  basename = "/"
) => {
  const params = matchRoute(pattern, path);
  if (params) return params;

  const base = basename.replace(/\/+$/, "");
  if (!base || !`${path}/`.toLowerCase().startsWith(`${base}/`.toLowerCase())) {
    return null;
  }

  return matchRoute(pattern, path.slice(base.length));
};

/**
 * Force refresh the theme by toggling it to light, then dark, then back to the current theme.
 * This is a workaround to force the DesignSystemProvider to re-apply the theme,
 *  which is necessary when dynamically injecting components after the initial render.
 * @param store the Strapi app store, used to dispatch theme changes
 */
export const refreshTheme = (store: StrapiExtenedApp["store"]) => {
  const state = store?.getState();
  const currentTheme = state?.admin_app?.theme?.currentTheme;

  requestAnimationFrame(() => {
    store?.dispatch({ type: "admin/setAppTheme", payload: "light" });
  });
  requestAnimationFrame(() => {
    store?.dispatch({ type: "admin/setAppTheme", payload: "dark" });
  });
  requestAnimationFrame(() => {
    store?.dispatch({ type: "admin/setAppTheme", payload: currentTheme });
  });
};

/**
 * Retrieves the value of a specified cookie.
 *
 * @param name - The name of the cookie to retrieve.
 * @returns The decoded cookie value if found, otherwise null.
 */
export const getCookieValue = (name: string): string | null => {
  const cookieArray = document.cookie.split(";");

  return cookieArray.reduce<string | null>((result, cookie) => {
    const [key, value] = cookie.split("=").map((item) => item.trim());

    return key === name ? decodeURIComponent(value) : result;
  }, null);
};

/**
 * Retrieves the JWT token from localStorage or cookies.
 * @returns The JWT token if found, otherwise null.
 */
export const getToken = (): string | null => {
  const fromLocalStorage = localStorage.getItem("jwtToken");
  if (fromLocalStorage) return JSON.parse(fromLocalStorage);

  const fromCookie = getCookieValue("jwtToken");
  return fromCookie ?? null;
};

/**
 * Validate if the user has the required permissions to view the injected component
 * @param requiredPermissions the permissions required to view the component
 * @returns true if the user has the required permissions, false otherwise
 */
export const validatePermissions = async (
  requiredPermissions: Permission[]
) => {
  if (requiredPermissions.length === 0) return true;

  try {
    const token = getToken();

    if (!token) throw new Error("No auth token found");

    const userPerms = await fetch("/admin/users/me/permissions", {
      headers: { Authorization: `Bearer ${token}` }
    }).then((res) => {
      return res.json() as Promise<{ data: Permission[]; error?: any }>;
    });

    if (!userPerms.data || userPerms.error) {
      throw new Error("Failed to fetch user permissions for permission check");
    }

    // A user can hold the same action for many subjects (e.g. read on several content types)
    return requiredPermissions.every(({ action, subject }) =>
      userPerms.data.some(
        (up) => up.action === action && (!subject || up.subject === subject)
      )
    );
  } catch (error) {
    console.error("Error validating permissions:", error);
    return false;
  }
};
