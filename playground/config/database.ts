import path from "path";
import type { Core } from "@strapi/strapi";

const config = ({
  env
}: Core.Config.Shared.ConfigParams): Core.Config.Database => ({
  connection: {
    client: "sqlite",
    connection: {
      // Relative to dist/config
      filename: path.join(
        __dirname,
        "..",
        "..",
        env("DATABASE_FILENAME", ".tmp/data.db")
      )
    },
    useNullAsDefault: true
  }
});

export default config;
