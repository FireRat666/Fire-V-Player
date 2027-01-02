/**
 * @fileoverview SharedLog Sequelize model: a player log a viewer shared from the panel (see
 * server/logs.js), kept a week at a short address.
 * @module server/models/sharedLog
 */

'use strict';

import type { DataTypes as SequelizeDataTypes, Sequelize } from 'sequelize';
const { Model } = require('sequelize') as typeof import('sequelize');

interface SharedLogAttributes {
  code: string;
  text: string;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * @param {import('sequelize').Sequelize} sequelize - Sequelize database instance.
 * @param {typeof import('sequelize').DataTypes} DataTypes - Sequelize data types.
 * @returns {typeof Model} The initialized SharedLog model.
 */
export = (sequelize: Sequelize, DataTypes: typeof SequelizeDataTypes) => {
  /**
   * @property {string} code - The short code in its address (/log/CODE).
   * @property {string} text - The log.
   */
  class SharedLog extends Model<SharedLogAttributes> {
    declare code: string;
    declare text: string;
    declare createdAt: Date;
    declare updatedAt: Date;
  }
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
