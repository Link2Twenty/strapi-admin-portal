import { useSyncExternalStore, useState, useEffect, useMemo } from "react";

// Components
import AdminRouter from "./router";
import { IntlProvider } from "react-intl";
import { Provider as StoreProvider } from "react-redux";
import { DesignSystemProvider } from "@strapi/design-system";

// Helpers
import { ConfigurationsContext } from "./configurations";

// Types
import type { ProvidersProps } from "./types";

/**
 * Providers component to wrap the injected components with necessary context providers (e.g. the Redux store, DesignSystemProvider, IntlProvider)
 */
const Providers = ({
  children,
  store,
  configurations,
  router
}: ProvidersProps) => {
  const state = useSyncExternalStore(store.subscribe, store.getState);

  const themeName = state.admin_app.theme.currentTheme || "light";
  const locale = state.admin_app.language.locale || "en";
  const translations: Record<
    string,
    Record<string, string>
  > = configurations.translations || {};

  const [systemTheme, setSystemTheme] = useState<"light" | "dark">(
    matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
  );

  const appMessages = useMemo(
    () => ({ ...translations.en, ...translations[locale] }),
    [locale, translations]
  );

  const themeObject = useMemo(() => {
    return configurations.themes[
      themeName === "system" ? systemTheme : themeName
    ];
  }, [themeName, systemTheme, configurations.themes]);

  // Listen to system theme changes
  useEffect(() => {
    const mediaQuery = matchMedia("(prefers-color-scheme: dark)");

    const handleChange = (e: MediaQueryListEvent) => {
      setSystemTheme(e.matches ? "dark" : "light");
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  return (
    <StoreProvider store={store}>
      <DesignSystemProvider theme={themeObject} locale={locale}>
        <IntlProvider locale={locale} messages={appMessages}>
          <ConfigurationsContext.Provider value={configurations}>
            <AdminRouter router={router}>{children}</AdminRouter>
          </ConfigurationsContext.Provider>
        </IntlProvider>
      </DesignSystemProvider>
    </StoreProvider>
  );
};

export default Providers;
