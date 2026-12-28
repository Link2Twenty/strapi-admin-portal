import { createContext, useContext } from "react";

// Types
import type { StrapiApp } from "@strapi/strapi/admin";

export const ConfigurationsContext = createContext<
  StrapiApp["configurations"] | null
>(null);

/**
 * Get the configurations of the admin, such as its logos, themes, locales and translations
 */
export const useConfigurations = () => {
  const configurations = useContext(ConfigurationsContext);

  if (!configurations) {
    throw new Error(
      "useConfigurations can only be used in an injected component"
    );
  }

  return configurations;
};
