const fs = require('fs');
const path = require('path');

const LOG_PATH = path.join(__dirname, '../logs/decisions.log.jsonl');

function logDecision(entry) {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    ...entry
  }) + '\n';

  fs.appendFile(LOG_PATH, line, err => {
    if (err) console.error('LOG ERROR:', err.message);
  });
}

module.exports = { logDecision };
