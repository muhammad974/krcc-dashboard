// Vercel entry point: passes every /api/* request to the existing server.js
const server = require('../server.js');
module.exports = (req, res) => server.emit('request', req, res);
