import type { StrapiApp } from "@strapi/strapi/admin";
import { initialiseInjections } from "strapi-admin-portal";

export default {
  config: { locales: [] },
  register(app: StrapiApp) {
    const { registerRoute } = initialiseInjections(app);

    // Follows the target between entries, and to the entry that was just created
    registerRoute({
      id: "entry-tools",
      route: "/content-manager/collection-types/:uid/:id",
      selector: "aside",
      position: "append",
      Component: () => import("./injections/EntryTools")
    });

    // Shown instead of a button of Strapi
    registerRoute({
      id: "create-article",
      route: "/content-manager/collection-types/api::article.article",
      selector: 'main a[href*="/create"]',
      position: "replace",
      Component: () => import("./injections/CreateArticle")
    });

    // The example from the readme
    registerRoute({
      id: "profile-button",
      route: "/me",
      selector: 'main form button[type="submit"]',
      Component: () => import("./injections/ProfileButton")
    });

    // On a page without a logged in user
    registerRoute({
      id: "login-reminder",
      route: "/auth/login",
      selector: 'form button[type="submit"]',
      Component: () => import("./injections/LoginReminder")
    });

    // On every page, but only for users who can manage other users
    registerRoute({
      id: "admin-badge",
      route: "/*",
      selector: "nav",
      position: "append",
      permissions: [{ action: "admin::users.read" }],
      Component: () => import("./injections/AdminBadge")
    });
  }
};
