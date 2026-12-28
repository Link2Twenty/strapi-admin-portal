import type { Core } from "@strapi/strapi";
import { password, users } from "./users";

const articles = ["First article", "Second article"];

export default {
  /** Fill an empty database with users and articles, so that there is nothing to set up by hand */
  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    const userService = strapi.service("admin::user");
    if (await userService.exists()) return;

    for (const { email, firstname, role: code } of Object.values(users)) {
      const role = await strapi.db
        .query("admin::role")
        .findOne({ where: { code } });
      await userService.create({
        email,
        firstname,
        lastname: "Playground",
        password,
        registrationToken: null,
        isActive: true,
        roles: [role.id]
      });
    }

    for (const title of articles) {
      await strapi
        .documents("api::article.article")
        .create({ data: { title } as any });
    }
  }
};
