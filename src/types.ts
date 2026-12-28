import type { ComponentType, ReactNode } from "react";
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
  children: ReactNode;
  store: NonNullable<StrapiExtenedApp["store"]>;
  configurations: StrapiExtenedApp["configurations"];
  router: Router;
};

export type InjectionRoute = InjectRouteOptions & { id: string };

/** Where to put the component in relation to the target element */
export type InjectPosition =
  | "before"
  | "after"
  | "prepend"
  | "append"
  | "replace";

export type InjectRouteOptions = {
  id?: string;
  route: string | string[];
  selector: string;
  position?: InjectPosition;
  // The props are the route parameters, which can't be known from here
  Component: () => Promise<{ default: ComponentType<any> }>;
  permissions?: Permission[];
};

export interface domInjectionsProps {
  routes: InjectionRoute[];
  registerRoute: (options: InjectRouteOptions) => void;
  unregisterRoute: (id: string) => void;
}
