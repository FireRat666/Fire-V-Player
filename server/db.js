// Generated from src/server/db.ts by `npm run build`. Do not edit directly.

const { Sequelize, DataTypes, Op } = require("sequelize");
const { Umzug, SequelizeStorage } = require("umzug");
const mainDbUrl = process.env.NEW_DATABASE_URL || process.env.DATABASE_URL;
const { types } = require("pg");
const TIMESTAMPTZ_OID = 1184;
const TIMESTAMP_OID = 1114;
types.setTypeParser(TIMESTAMPTZ_OID, (val) => val);
types.setTypeParser(TIMESTAMP_OID, (val) => val);
const createSequelizeInstance = (dbUrl) => {
  const options = {
    logging: false,
    // Set to console.log for debugging
    // Pool settings optimized for a persistent server environment
    pool: {
      max: 10,
      min: 1,
      // Keep at least one connection warm to reduce latency on new requests
      acquire: 3e4,
      // Increased idle time to 60 seconds to prevent frequent disconnects/reconnects
      idle: 6e4
    },
    // --- Automatic Retry Configuration ---
    // This adds resilience against transient network errors by automatically
    // retrying failed database queries. This prevents the application from
    // crashing on temporary connection issues.
    retry: {
      max: 3,
      // Maximum number of retries
      // Match against a list of error types or message regexes.
      match: [
        /Connection terminated unexpectedly/,
        // Specific error from the logs
        /read ETIMEDOUT/,
        // Common network timeout error
        /read ECONNRESET/,
        // Explicitly handle connection resets
        "SequelizeConnectionError",
        "SequelizeConnectionRefusedError",
        "SequelizeHostNotFoundError",
        "SequelizeHostNotReachableError",
        "SequelizeInvalidConnectionError",
        "SequelizeConnectionTimedOutError"
      ]
    }
  };
  options.dialect = "postgres";
  options.dialectOptions = {
    // Enable TCP keep-alives to prevent idle connections from being
    // terminated by the database server or intermediate proxies.
    // This is crucial for long-running applications on cloud platforms.
    // A 30-second interval is a safe and common value.
    keepalives: true,
    keepalives_idle: 3e4
    // The 'useUTC: false' option was not effective for the 'pg' driver
    // and did not prevent the slow timezone query. The type parser override above is the correct solution.
  };
  let newDbUrl = dbUrl;
  const sslParams = "uselibpqcompat=true&sslmode=require";
  if (!newDbUrl.includes("sslmode")) {
    if (newDbUrl.includes("?")) {
      newDbUrl += `&${sslParams}`;
    } else {
      newDbUrl += `?${sslParams}`;
    }
  }
  return new Sequelize(newDbUrl, options);
};
const sequelize = mainDbUrl ? createSequelizeInstance(mainDbUrl) : null;
const applyRlsPolicy = async (tableName) => {
  if (!sequelize || sequelize.getDialect() !== "postgres") return;
  try {
    console.log(`Applying RLS policy to "${tableName}" table for security...`);
    await sequelize.query(`ALTER TABLE "${tableName}" ENABLE ROW LEVEL SECURITY;`);
    await sequelize.query(`DROP POLICY IF EXISTS "Deny All on ${tableName}" ON "${tableName}";`);
    await sequelize.query(`
      CREATE POLICY "Deny All on ${tableName}" ON "${tableName}"
      FOR ALL
      USING (false)
      WITH CHECK (false);
    `);
    console.log(`Successfully applied RLS policy to "${tableName}".`);
  } catch (rlsError) {
    const err = rlsError;
    if (err.name === "SequelizeDatabaseError" && err.original && err.original.code === "42P01") {
      console.warn(`"${tableName}" table not found, skipping RLS policy. It will be applied on next startup.`);
    } else {
      console.error(`!!! WARNING: Failed to apply RLS policy to "${tableName}" table. !!!`, err.message);
    }
  }
};
const runMigrations = async () => {
  if (!sequelize) return;
  const umzug = new Umzug({
    migrations: { glob: "server/migrations/*.js" },
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    logger: void 0
  });
  await umzug.up();
  console.log("Migrations are up to date.");
};
const databaseHost = (dbUrl) => {
  try {
    return new URL(dbUrl).host;
  } catch {
    return "(an address that could not be read)";
  }
};
const runOneTimeMigration = async () => {
  const oldDbUrl = process.env.DATABASE_URL;
  const newDbUrl = process.env.NEW_DATABASE_URL;
  if (!newDbUrl || !oldDbUrl || newDbUrl.trim() === "" || newDbUrl === oldDbUrl) {
    return;
  }
  console.log("!!! New database URL detected. Starting automated data migration. !!!");
  console.log(`Source:      ${databaseHost(oldDbUrl)}`);
  console.log(`Destination: ${databaseHost(newDbUrl)}`);
  const oldSequelize = createSequelizeInstance(oldDbUrl);
  if (!oldSequelize) {
    console.error("Could not create connection to the old database. Aborting migration.");
    return;
  }
  const PlayerStateModel = require("./models/playerState");
  const OldPlayerState = PlayerStateModel(oldSequelize, DataTypes);
  const NewPlayerState = PlayerStateModel(sequelize, DataTypes);
  const BlockedUserModel = require("./models/blockedUser");
  const OldBlockedUser = BlockedUserModel(oldSequelize, DataTypes);
  const NewBlockedUser = BlockedUserModel(sequelize, DataTypes);
  const SharedLogModel = require("./models/sharedLog");
  const OldSharedLog = SharedLogModel(oldSequelize, DataTypes);
  const NewSharedLog = SharedLogModel(sequelize, DataTypes);
  const LyricsFixModel = require("./models/lyricsFix");
  const OldLyricsFix = LyricsFixModel(oldSequelize, DataTypes);
  const NewLyricsFix = LyricsFixModel(sequelize, DataTypes);
  console.log("Applying the schema to the destination database...");
  await runMigrations();
  if (await NewPlayerState.count() > 0 || await NewBlockedUser.count() > 0) {
    await oldSequelize.close();
    console.log("The new database already has data, so nothing is copied into it. DATABASE_URL can be set to it now, and NEW_DATABASE_URL removed.");
    return;
  }
  console.log("Fetching all data from the source database...");
  const allStates = await OldPlayerState.findAll({ raw: true });
  console.log(`Found ${allStates.length} player state records to migrate.`);
  let blockedUsers = [];
  try {
    blockedUsers = await OldBlockedUser.findAll({ raw: true });
    console.log(`Found ${blockedUsers.length} blocked users to migrate.`);
  } catch (err) {
    const e = err;
    if (e.original && e.original.code === "42P01") console.log("The source database has no blacklist table, so there are no blocked users to migrate.");
    else throw err;
  }
  let sharedLogs = [];
  try {
    sharedLogs = await OldSharedLog.findAll({ where: { createdAt: { [Op.gte]: new Date(Date.now() - 7 * 24 * 60 * 60 * 1e3) } }, raw: true });
    console.log(`Found ${sharedLogs.length} shared logs to migrate.`);
  } catch (err) {
    const e = err;
    if (e.original && e.original.code === "42P01") console.log("The source database has no shared logs table, so there are no shared logs to migrate.");
    else throw err;
  }
  let lyricsFixes = [];
  try {
    lyricsFixes = await OldLyricsFix.findAll({ raw: true });
    console.log(`Found ${lyricsFixes.length} lyrics corrections to migrate.`);
  } catch (err) {
    const e = err;
    if (e.original && e.original.code === "42P01") console.log("The source database has no lyrics corrections table, so there are none to migrate.");
    else throw err;
  }
  if (allStates.length > 0 || blockedUsers.length > 0 || sharedLogs.length > 0 || lyricsFixes.length > 0) {
    const transaction = await sequelize.transaction();
    try {
      console.log("Starting transaction on destination database...");
      if (allStates.length > 0) {
        await NewPlayerState.bulkCreate(allStates, { transaction });
        console.log("All player state records inserted into destination database.");
      }
      if (blockedUsers.length > 0) {
        await NewBlockedUser.bulkCreate(blockedUsers, { transaction });
        console.log("All blocked users inserted into destination database.");
      }
      if (sharedLogs.length > 0) {
        await NewSharedLog.bulkCreate(sharedLogs, { transaction, ignoreDuplicates: true });
        console.log("All shared logs inserted into destination database.");
      }
      if (lyricsFixes.length > 0) {
        await NewLyricsFix.bulkCreate(lyricsFixes, { transaction, ignoreDuplicates: true });
        console.log("All lyrics corrections inserted into destination database.");
      }
      await transaction.commit();
      console.log("Transaction committed.");
    } catch (err) {
      console.error("XXX DATABASE MIGRATION FAILED DURING TRANSACTION XXX");
      await transaction.rollback();
      console.error("Transaction has been rolled back.");
      throw err;
    }
  }
  await oldSequelize.close();
  console.log("✔✔✔ Data migration complete. Application will now use the new database. ✔✔✔");
};
const initializeDatabase = async () => {
  if (!sequelize) {
    console.warn("!!! WARNING: No database URL configured. !!!");
    console.warn("!!! Application will run in-memory only. No data will be saved. !!!");
    return { dbConnected: false };
  }
  try {
    await runOneTimeMigration();
    await sequelize.authenticate();
    console.log("Database connection established successfully.");
    await runMigrations();
    await applyRlsPolicy("SequelizeMeta");
    await applyRlsPolicy("player_state");
    await applyRlsPolicy("blocked_users");
    await applyRlsPolicy("shared_logs");
    await applyRlsPolicy("lyrics_fixes");
    return { dbConnected: true };
  } catch (dbError) {
    const err = dbError;
    console.warn("!!! WARNING: Could not connect to the database. !!!");
    console.warn(`!!! Application will run in-memory only. No data will be saved. !!!`);
    console.warn("Database error:", err.message);
    return { dbConnected: false };
  }
};
module.exports = {
  sequelize,
  initializeDatabase
};
