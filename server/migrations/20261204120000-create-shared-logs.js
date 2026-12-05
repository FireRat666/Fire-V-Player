'use strict';
const { DataTypes } = require('sequelize');
// Player logs viewers share from the panel (see server/logs.js).
// Runs from both sequelize-cli (the build command), which passes the queryInterface itself, and
// Umzug (server/db.js), which passes { context: queryInterface }.
const qi = (arg) => (arg && arg.context ? arg.context : arg);
module.exports = {
  async up(arg) {
    const queryInterface = qi(arg);
    await queryInterface.createTable('shared_logs', {
      code: { allowNull: false, primaryKey: true, type: DataTypes.STRING(12), field: 'code' },
      text: { allowNull: false, type: DataTypes.TEXT, field: 'text' },
      createdAt: { allowNull: false, type: DataTypes.DATE, field: 'created_at' },
      updatedAt: { allowNull: false, type: DataTypes.DATE, field: 'updated_at' }
    });
    await queryInterface.addIndex('shared_logs', ['created_at']);
  },
  async down(arg) {
    const queryInterface = qi(arg);
    await queryInterface.dropTable('shared_logs');
  }
};
