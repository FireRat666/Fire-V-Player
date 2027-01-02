// Generated from src/server/models/blockedUser.ts by `npm run build`. Do not edit directly.

"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class BlockedUser extends Model {
  }
  BlockedUser.init({
    userId: { type: DataTypes.STRING, primaryKey: true, allowNull: false, field: "user_id" },
    name: { type: DataTypes.STRING, allowNull: true, field: "name" },
    reason: { type: DataTypes.STRING(300), allowNull: true, field: "reason" }
  }, {
    sequelize,
    modelName: "BlockedUser",
    tableName: "blocked_users",
    underscored: true,
    timestamps: true
  });
  return BlockedUser;
};
