import { createSync } from "./portal";
import {
  InitialInjection,
  registerInjectionRoute,
  unregisterInjectionRoute
} from "./utils";

// Types
import type {
  domInjectionsProps,
  InjectRouteOptions,
  StrapiExtenedApp
} from "./types";

export { useConfigurations } from "./configurations";
export type { InjectRouteOptions } from "./types";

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
    registerRoute: (options: InjectRouteOptions) => {
      registerInjectionRoute(options, app);
      sync();
    },
    unregisterRoute: (id: string) => {
      unregisterInjectionRoute(id, app);
      sync();
    }
  };

  app.domInjections = domInjections;

  return domInjections;
};
