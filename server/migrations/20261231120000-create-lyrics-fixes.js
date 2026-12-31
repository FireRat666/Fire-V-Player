'use strict';
const { DataTypes } = require('sequelize');
// How songs' lyrics were last corrected, kept a while (see server/lyrics-memory.js).
// Runs from both sequelize-cli (the build command), which passes the queryInterface itself, and
// Umzug (server/db.js), which passes { context: queryInterface }.
const qi = (arg) => (arg && arg.context ? arg.context : arg);
module.exports = {
  async up(arg) {
    const queryInterface = qi(arg);
    await queryInterface.createTable('lyrics_fixes', {
      song: { allowNull: false, primaryKey: true, type: DataTypes.STRING(300), field: 'song' },
      matchId: { allowNull: true, type: DataTypes.INTEGER, field: 'match_id' },
      shift: { allowNull: false, type: DataTypes.FLOAT, field: 'shift' },
      createdAt: { allowNull: false, type: DataTypes.DATE, field: 'created_at' },
      updatedAt: { allowNull: false, type: DataTypes.DATE, field: 'updated_at' }
    });
    await queryInterface.addIndex('lyrics_fixes', ['updated_at']);
  },
  async down(arg) {
    const queryInterface = qi(arg);
    await queryInterface.dropTable('lyrics_fixes');
  }
};
