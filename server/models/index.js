// Generated from src/server/models/index.ts by `npm run build`. Do not edit directly.

"use strict";
const fs = require("fs");
const path = require("path");
const { Sequelize, DataTypes } = require("sequelize");
const { sequelize } = require("../db");
const basename = path.basename(__filename);
const db = {};
if (sequelize) {
  fs.readdirSync(__dirname).filter((file) => {
    return file.indexOf(".") !== 0 && file !== basename && file.slice(-3) === ".js" && file.indexOf(".test.js") === -1;
  }).forEach((file) => {
    const factory = require(path.join(__dirname, file));
    const model = factory(sequelize, DataTypes);
    db[model.name] = model;
  });
  Object.keys(db).forEach((modelName) => {
    const entry = db[modelName];
    if (entry && entry.associate) {
      entry.associate(db);
    }
  });
}
db.sequelize = sequelize;
db.Sequelize = Sequelize;
module.exports = db;
