/**
 * @fileoverview BlockedUser Sequelize model: people on the player's blacklist (see server/blacklist.js).
 * @module server/models/blockedUser
 */

'use strict';

import type { DataTypes as SequelizeDataTypes, Sequelize } from 'sequelize';
const { Model } = require('sequelize') as typeof import('sequelize');

interface BlockedUserAttributes {
  userId: string;
  name?: string | null;
  reason?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * @param {import('sequelize').Sequelize} sequelize - Sequelize database instance.
 * @param {typeof import('sequelize').DataTypes} DataTypes - Sequelize data types.
 * @returns {typeof Model} The initialized BlockedUser model.
 */
export = (sequelize: Sequelize, DataTypes: typeof SequelizeDataTypes) => {
  /**
   * @property {string} userId - Banter user ID (localUser.uid).
   * @property {string} name - Their name when they were blocked, to recognise them by.
   * @property {string} reason - A note on why.
   */
  class BlockedUser extends Model<BlockedUserAttributes> {
    declare userId: string;
    declare name: string | null;
    declare reason: string | null;
    declare createdAt: Date;
    declare updatedAt: Date;
  }
  BlockedUser.init({
    userId: { type: DataTypes.STRING, primaryKey: true, allowNull: false, field: 'user_id' },
    name: { type: DataTypes.STRING, allowNull: true, field: 'name' },
    reason: { type: DataTypes.STRING(300), allowNull: true, field: 'reason' }
  }, {
    sequelize,
    modelName: 'BlockedUser',
    tableName: 'blocked_users',
    underscored: true,
    timestamps: true
  });
  return BlockedUser;
};
