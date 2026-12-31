// Generated from src/server/models/lyricsFix.ts by `npm run build`. Do not edit directly.

"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class LyricsFix extends Model {
  }
  LyricsFix.init({
    song: { type: DataTypes.STRING(300), primaryKey: true, allowNull: false, field: "song" },
    matchId: { type: DataTypes.INTEGER, allowNull: true, field: "match_id" },
    shift: { type: DataTypes.FLOAT, allowNull: false, field: "shift" }
  }, {
    sequelize,
    modelName: "LyricsFix",
    tableName: "lyrics_fixes",
    underscored: true,
    timestamps: true
  });
  return LyricsFix;
};
