// What hostHandler.ts and its parts use from other files, read in this order.

import Commands = require('../../../public/commands.js');
const { roomForLog } = require('../../room-log.js') as typeof import('../../room-log.js');

export { Commands, roomForLog };
