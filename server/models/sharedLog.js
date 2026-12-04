/**
 * @fileoverview SharedLog Sequelize model: a player log a viewer shared from the panel (see
 * server/logs.js), kept a week at a short address.
 * @module server/models/sharedLog
 */

'use strict';
const { Model } = require('sequelize');

/**
 * @param {import('sequelize').Sequelize} sequelize - Sequelize database instance.
 * @param {typeof import('sequelize').DataTypes} DataTypes - Sequelize data types.
 * @returns {typeof Model} The initialized SharedLog model.
 */
module.exports = (sequelize, DataTypes) => {
  /**
   * @property {string} code - The short code in its address (/log/CODE).
   * @property {string} text - The log.
   */
  class SharedLog extends Model {}
  SharedLog.init({
    code: { type: DataTypes.STRING(12), primaryKey: true, allowNull: false, field: 'code' },
    text: { type: DataTypes.TEXT, allowNull: false, field: 'text' }
  }, {
    sequelize,
    modelName: 'SharedLog',
    tableName: 'shared_logs',
    underscored: true,
    timestamps: true
  });
  return SharedLog;
};
