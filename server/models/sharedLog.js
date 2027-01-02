// Generated from src/server/models/sharedLog.ts by `npm run build`. Do not edit directly.

"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class SharedLog extends Model {
  }
  SharedLog.init({
    code: { type: DataTypes.STRING(12), primaryKey: true, allowNull: false, field: "code" },
    text: { type: DataTypes.TEXT, allowNull: false, field: "text" }
  }, {
    sequelize,
    modelName: "SharedLog",
    tableName: "shared_logs",
    underscored: true,
    timestamps: true
  });
  return SharedLog;
};
