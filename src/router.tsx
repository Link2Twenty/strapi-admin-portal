import { useMemo, useSyncExternalStore } from "react";
import { parsePath, Router } from "react-router-dom";

// Helpers
import { stripBasename } from "./utils";

// Types
import type { ReactNode } from "react";
import type { Navigator, To } from "react-router-dom";
import type { InjectPublicRouter } from "./types";

type AdminRouterProps = {
  router: InjectPublicRouter["router"];
  children: ReactNode;
};

/**
 * Connects the injected components to the router of the admin, so that hooks like useNavigate and
 * components like Link work the same as they do in the admin itself
 */
const AdminRouter = ({ router, children }: AdminRouterProps) => {
  const state = useSyncExternalStore(router.subscribe, () => router.state);
  const { basename = "/" } = router;

  const navigator = useMemo<Navigator>(() => {
    // React Router adds the base path before calling the navigator, and the admin adds it again
    const withoutBasename = (to: To) => {
      const path = typeof to === "string" ? parsePath(to) : to;
      const pathname =
        path.pathname &&
        (stripBasename(path.pathname, basename) ?? path.pathname);
      return { ...path, pathname };
    };

    return {
      createHref: router.createHref,
      encodeLocation: router.encodeLocation,
      go: (delta) => router.navigate(delta),
      push: (to, state, options) =>
        router.navigate(withoutBasename(to), {
          state,
          preventScrollReset: options?.preventScrollReset
        }),
      replace: (to, state, options) =>
        router.navigate(withoutBasename(to), {
          replace: true,
          state,
          preventScrollReset: options?.preventScrollReset
        })
    };
  }, [router, basename]);

  return (
    <Router
      basename={basename}
      location={state.location}
      navigationType={state.historyAction}
      navigator={navigator}
    >
      {children}
    </Router>
  );
};

export default AdminRouter;
