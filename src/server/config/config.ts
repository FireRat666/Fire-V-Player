/**
 * @fileoverview Database environment configurations for Sequelize CLI and migrations.
 * Defines connection settings and SSL parameters for development, test, and production.
 * @module server/config/config
 */

import type { Options } from 'sequelize';

const path = require('path') as typeof import('path');

interface SequelizeCliConfig extends Options {
  use_env_variable: string;
}

/**
 * Common base configuration across all environments.
 * Uses the DATABASE_URL environment variable with PostgreSQL SSL enabled.
 * @type {import('sequelize').Options}
 */
const baseConfig: SequelizeCliConfig = {
  use_env_variable: 'DATABASE_URL',
  dialect: 'postgres',
  dialectOptions: {
    ssl: {
      require: true,
      rejectUnauthorized: false
    }
  }
};

const config: {
  development: SequelizeCliConfig;
  test: SequelizeCliConfig;
  production: SequelizeCliConfig;
} = {
  development: {
    ...baseConfig,
    logging: console.log, // Log all queries in development
  },
  test: {
    ...baseConfig,
    logging: false, // Disable logging for tests
  },
  production: {
    ...baseConfig,
    logging: false, // Disable logging in production
  }
};

export = config;
