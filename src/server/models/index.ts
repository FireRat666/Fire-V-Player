/**
 * @fileoverview Sequelize model loader and association registry.
 * Dynamically discovers and initializes all model definitions in this directory.
 * @module server/models
 */

'use strict';

import fs = require('fs');
import path = require('path');
import type { DataTypes as SequelizeDataTypes, Model, ModelStatic, Sequelize as SequelizeInstance } from 'sequelize';
const { Sequelize, DataTypes } = require('sequelize') as typeof import('sequelize');
const { sequelize } = require('../db') as typeof import('../db'); // Import the singleton instance
const basename = path.basename(__filename);

type LoadedModel = ModelStatic<Model> & {
  associate?: (models: ModelsRegistry) => void;
};

type ModelFactory = (sequelize: SequelizeInstance, dataTypes: typeof SequelizeDataTypes) => LoadedModel;

interface ModelsRegistry {
  sequelize?: SequelizeInstance | null;
  Sequelize?: typeof Sequelize;
  [modelName: string]: LoadedModel | SequelizeInstance | typeof Sequelize | null | undefined;
}

/**
 * Container object holding initialized Sequelize models and the Sequelize instance.
 * @type {Record<string, any> & { sequelize?: import('sequelize').Sequelize, Sequelize: typeof Sequelize }}
 */
const db: ModelsRegistry = {};

if (sequelize) {
  fs
    .readdirSync(__dirname)
    .filter(file => {
      return (
        file.indexOf('.') !== 0 &&
        file !== basename &&
        file.slice(-3) === '.js' &&
        file.indexOf('.test.js') === -1
      );
    })
    .forEach(file => {
      const factory: ModelFactory = require(path.join(__dirname, file));
      const model = factory(sequelize, DataTypes);
      db[model.name] = model;
    });

  Object.keys(db).forEach(modelName => {
    const entry = db[modelName] as LoadedModel | undefined;
    if (entry && entry.associate) {
      entry.associate(db);
    }
  });
}

db.sequelize = sequelize;
db.Sequelize = Sequelize;

export = db;
