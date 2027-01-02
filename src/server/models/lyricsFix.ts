/**
 * @fileoverview LyricsFix Sequelize model: how a song's lyrics were last corrected, kept a while for
 * the next time it's played (see server/lyrics-memory.js).
 * @module server/models/lyricsFix
 */

'use strict';

import type { DataTypes as SequelizeDataTypes, Sequelize } from 'sequelize';
const { Model } = require('sequelize') as typeof import('sequelize');

interface LyricsFixAttributes {
  song: string;
  matchId?: number | null;
  shift: number;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * @param {import('sequelize').Sequelize} sequelize - Sequelize database instance.
 * @param {typeof import('sequelize').DataTypes} DataTypes - Sequelize data types.
 * @returns {typeof Model} The initialized LyricsFix model.
 */
export = (sequelize: Sequelize, DataTypes: typeof SequelizeDataTypes) => {
  /**
   * @property {string} song - The video's link, or its id for a YouTube one.
   * @property {number|null} matchId - Which lyrics were picked, or null for the best match.
   * @property {number} shift - How many seconds later the words come.
   */
  class LyricsFix extends Model<LyricsFixAttributes> {
    declare song: string;
    declare matchId: number | null;
    declare shift: number;
    declare createdAt: Date;
    declare updatedAt: Date;
  }
  LyricsFix.init({
    song: { type: DataTypes.STRING(300), primaryKey: true, allowNull: false, field: 'song' },
    matchId: { type: DataTypes.INTEGER, allowNull: true, field: 'match_id' },
    shift: { type: DataTypes.FLOAT, allowNull: false, field: 'shift' }
  }, {
    sequelize,
    modelName: 'LyricsFix',
    tableName: 'lyrics_fixes',
    underscored: true,
    timestamps: true
  });
  return LyricsFix;
};
