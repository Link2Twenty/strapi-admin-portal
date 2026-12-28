import type { Router } from "@remix-run/router";
import type { Permission, StrapiApp } from "@strapi/strapi/admin";

export interface InjectPublicRouter extends Omit<
  StrapiApp["router"],
  "router"
> {
  router: Router;
}

export type StrapiExtenedApp = StrapiApp & {
  domInjections?: domInjectionsProps;
};

export type ProvidersProps = {
  children: React.ReactNode;
  store: NonNullable<StrapiExtenedApp["store"]>;
  configurations: StrapiExtenedApp["configurations"];
};

export type InjectionRoute = InjectRouteOptions & { id: string };

export type InjectRouteOptions = {
  id?: string;
  route: string;
  selector: string;
  Component: () => Promise<{ default: React.ComponentType<unknown> }>;
  permissions?: Permission[];
};

export interface domInjectionsProps {
  routes: InjectionRoute[];
  registerRoute: (options: InjectRouteOptions) => void;
  unregisterRoute: (id: string) => void;
}
