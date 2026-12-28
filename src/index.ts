import { createSync } from "./portal";
import {
  CONTAINER_ATTRIBUTE,
  InitialInjection,
  refreshTheme,
  registerInjectionRoute,
  unregisterInjectionRoute
} from "./utils";

// Types
import type { Root } from "react-dom/client";
import type {
  domInjectionsProps,
  InjectRouteOptions,
  StrapiExtenedApp
} from "./types";

/**
 * Initialise the injection system by adding the necessary properties and methods to the Strapi app instance
 * @param app the Strapi app instance
 * @returns the injection system object with methods to register and unregister injection routes
 */
export const initialiseInjections = (app: StrapiExtenedApp) => {
  const injections = app.domInjections;

  if (injections) return injections;

  const sync = createSync(app);

  InitialInjection(app, sync);

  const domInjections: domInjectionsProps = {
    routes: [],
    roots: {},
    registerRoute: (options: InjectRouteOptions) => {
      registerInjectionRoute(options, app);
      sync();
    },
    unregisterRoute: (id: string) => {
      unregisterInjectionRoute(id, app);
      sync();
    },
    getRoot: (id: string) => app.domInjections?.roots[id],
    setRoot: (id: string, root: Root) => {
      if (!app.domInjections) return;
      app.domInjections.roots[id] = root;
    },
    removeRoot: (id: string) => {
      if (!app.domInjections) return;
      const root = app.domInjections.roots[id];
      if (root) {
        // IMPORTANT: Unmount the root to clear memory, timers, and subscriptions
        setTimeout(() => {
          root.unmount();
          if (app.store) refreshTheme(app.store);
        }, 0);
        delete app.domInjections.roots[id];

        // Remove the container too, so that a later injection starts from a fresh one
        const container = document.getElementById(id);
        if (container?.hasAttribute(CONTAINER_ATTRIBUTE)) container.remove();
      }
    }
  };

  app.domInjections = domInjections;

  return domInjections;
};
