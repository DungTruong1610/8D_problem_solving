/**
 * Keeps the real .env out of the tests. CAP loads that file into process.env whenever a
 * test reloads the modules, but never over a variable that exists, so each one is set empty.
 */
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '..', '.env');
if (fs.existsSync(file)) {
    for (const [, name] of fs.readFileSync(file, 'utf8').matchAll(/^\s*([A-Za-z_]\w*)\s*=/gm)) process.env[name] = '';
}
