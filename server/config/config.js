// Generated from src/server/config/config.ts by `npm run build`. Do not edit directly.

const path = require("path");
const baseConfig = {
  use_env_variable: "DATABASE_URL",
  dialect: "postgres",
  dialectOptions: {
    ssl: {
      require: true,
      rejectUnauthorized: false
    }
  }
};
const config = {
  development: {
    ...baseConfig,
    logging: console.log
    // Log all queries in development
  },
  test: {
    ...baseConfig,
    logging: false
    // Disable logging for tests
  },
  production: {
    ...baseConfig,
    logging: false
    // Disable logging in production
  }
};
module.exports = config;
