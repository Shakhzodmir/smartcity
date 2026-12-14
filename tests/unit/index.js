'use strict';
// Node 24 treats the directory argument of `node --test tests/unit` as ONE file to run (older Node versions walked
// the directory). Resolving that "file" lands here (a directory resolves to index.js), so this entry loads every
// *.test.mjs of the folder into the same test run. `node --test` without arguments and
// `node --test tests/unit/*.test.mjs` keep working as well.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.mjs')).sort();
(async () => {
  for (const f of files) await import(pathToFileURL(path.join(__dirname, f)).href);
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
