import { getFetchClient } from "@strapi/strapi/admin";

// Types
import type {
  InjectPublicRouter,
  InjectRouteOptions,
  StrapiExtenedApp
} from "./types";
import type { Permission } from "@strapi/strapi/admin";

/** How often to check whether the Strapi router has been created (ms) */
const ROUTER_POLL_INTERVAL = 50;

/** How long to wait for the Strapi router before logging a warning (ms) */
const ROUTER_WARNING_DELAY = 30000;

/**
 * Wait for the Strapi router, then sync the injections now and on every route change
 * @param strapi the Strapi admin app
 * @param sync the function that syncs the injections with the current page
 */
export const InitialInjection = async (
  strapi: StrapiExtenedApp,
  sync: () => void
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

  router.router.subscribe(sync);

  // Initial sync
  sync();
};

/**
 * Register an injection route to inject components into specific routes and DOM nodes in the Strapi admin
 * @param options the injection options, including:
 * @param options.id an optional id for the injection route (used for cleanup), if not provided a random id will be generated
 * @param options.route the route, or list of routes, to inject into (e.g. '/me')
 * @param options.selector the DOM selector to find the injection site (e.g. '#main-content form[method="put"] > :nth-child(2) > div > div > div:nth-child(2)')
 * @param options.position where to put the component in relation to the injection site, after it by default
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

  for (const route of [options.route].flat()) {
    if (splitPath(route).slice(0, -1).includes("*")) {
      console.warn(
        `Injection route ${route} will never match, a wildcard is only supported at the end.`
      );
    }
  }

  // if there is no id, we generate a random dom safe id
  const generatedId =
    id || `injection-${Math.random().toString(36).substring(2, 9)}`;

  app.domInjections.routes.push({ id: generatedId, ...props });
};

/**
 * Unregister an injection route by its id, removing the injected component from the DOM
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
};

/** Decode a path segment, leaving it as it is when it isn't encoded properly */
const decodeSegment = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const splitPath = (path: string) => path.split("/").filter(Boolean);

type RouteParams = Record<string, string>;

/** Match the segments one by one, trying again without a segment if it is optional */
const matchSegments = (
  [segment, ...pattern]: string[],
  path: string[],
  params: RouteParams = {}
): RouteParams | null => {
  if (segment === undefined) return path.length === 0 ? params : null;
  if (segment === "*" && pattern.length === 0) {
    return { ...params, "*": path.join("/") };
  }

  const isOptional = segment.endsWith("?");
  const name = isOptional ? segment.slice(0, -1) : segment;

  if (path.length > 0) {
    const [value, ...rest] = path;
    const isParam = name.startsWith(":");

    if (isParam || name === value) {
      const matched = matchSegments(
        pattern,
        rest,
        isParam ? { ...params, [name.slice(1)]: value } : params
      );
      if (matched) return matched;
    }
  }

  return isOptional ? matchSegments(pattern, path, params) : null;
};

/**
 * Simple route pattern matching to extract params
 * @param pattern the route pattern to match against, which supports params (e.g. '/content-type/:id'),
 * optional segments (e.g. '/content-type/:id?') and a wildcard at the end (e.g. '/content-type/*')
 * @param path the actual path to test (e.g. '/content-type/123')
 * @returns an object of extracted params if the pattern matches the path, or null if it doesn't match
 */
export const matchRoute = (pattern: string, path: string) =>
  matchSegments(splitPath(pattern), splitPath(path).map(decodeSegment));

/**
 * Take the admin base path off a path
 * @returns the path without the base path, or null if it isn't in there
 */
export const stripBasename = (path: string, basename: string) => {
  const base = basename.replace(/\/+$/, "");
  const hasBase = `${path}/`.toLowerCase().startsWith(`${base}/`.toLowerCase());

  return hasBase ? path.slice(base.length) || "/" : null;
};

/**
 * Match route patterns against a path, with or without the admin base path (e.g. '/me' and '/admin/me')
 * @param patterns the route pattern, or a list of patterns of which the first match is used
 * @param path the full path, including the base path
 * @param basename the base path the admin is served from (e.g. '/admin')
 * @returns an object of extracted params if a pattern matches the path, or null if none do
 */
export const matchAdminRoute = (
  patterns: string | string[],
  path: string,
  basename = "/"
) => {
  const pathInAdmin = stripBasename(path, basename);

  for (const pattern of [patterns].flat()) {
    // Without the base path first, so that it doesn't end up in the params or the wildcard
    const params =
      (pathInAdmin && matchRoute(pattern, pathInAdmin)) ||
      matchRoute(pattern, path);
    if (params) return params;
  }

  return null;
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

let cachedPermissions:
  | { token: string; request: Promise<Permission[]> }
  | undefined;

/**
 * Get the permissions of the current user. The request is shared by every injection, and only made
 * again when the token changes (e.g. after logging in as another user) or when it failed
 * @param token the JWT token of the current user
 */
const getUserPermissions = (token: string): Promise<Permission[]> => {
  if (cachedPermissions?.token === token) return cachedPermissions.request;

  // Strapi's own client uses the configured backend URL and refreshes expired tokens
  const request = getFetchClient()
    .get<{ data?: Permission[] }>("/admin/users/me/permissions")
    .then(({ data: { data } }) => {
      if (!Array.isArray(data)) {
        throw new Error(
          "Failed to fetch user permissions for permission check"
        );
      }
      return data;
    });

  cachedPermissions = { token, request };
  request.catch(() => {
    if (cachedPermissions?.request === request) cachedPermissions = undefined;
  });

  return request;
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

    // Not logged in, so there are no permissions to check
    if (!token) return false;

    const userPermissions = await getUserPermissions(token);

    // A user can hold the same action for many subjects (e.g. read on several content types)
    return requiredPermissions.every(({ action, subject }) =>
      userPermissions.some(
        (up) => up.action === action && (!subject || up.subject === subject)
      )
    );
  } catch (error) {
    console.error("Error validating permissions:", error);
    return false;
  }
};
