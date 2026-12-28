import type { Core } from "@strapi/strapi";

// The playground only runs locally and in CI with made up data, so these don't have to be secret
const config = ({
  env
}: Core.Config.Shared.ConfigParams): Core.Config.Admin => ({
  auth: { secret: env("ADMIN_JWT_SECRET", "playground-jwt-secret") },
  apiToken: { salt: env("API_TOKEN_SALT", "playground-api-salt") },
  transfer: {
    token: { salt: env("TRANSFER_TOKEN_SALT", "playground-transfer-salt") }
  },
  secrets: {
    encryptionKey: env("ENCRYPTION_KEY", "playground-encryption-key-32-chars")
  },
  // The browser tests log in more often than a person would
  rateLimit: { enabled: false },
  flags: { nps: false, promoteEE: false }
});

export default config;
