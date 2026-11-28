#!/usr/bin/env node
/* =========================================================
   skills-verify — check every tracked skill against skills-lock.json.
   Zero-dependency Node (BUG-014). Exit 0 = every recorded hash matches
   the installed file; exit 1 = at least one mismatch. Edit a skill
   body and re-record the hash with:
       shasum -a 256 .agents/skills/<name>/SKILL.md
   and update skills-lock.json by hand — never trust a stale pin.
   ============================================================ */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const lockPath = path.join(root, 'skills-lock.json');
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));

let failures = 0;

for (const [name, entry] of Object.entries(lock.skills)) {
  if (!entry || typeof entry.path !== 'string' || !entry.path || typeof entry.computedHash !== 'string' || !entry.computedHash) {
    console.error(`FAIL ${name}: entry is missing "path" or "computedHash" — the lockfile is malformed`);
    failures++;
    continue;
  }
  const file = path.join(root, entry.path);
  if (!fs.existsSync(file)) {
    console.error(`FAIL ${name}: ${entry.path} is missing`);
    failures++;
    continue;
  }
  const content = fs.readFileSync(file, 'utf8');
  const hash = crypto.createHash('sha256').update(content).digest('hex');
  const frontmatterName = content.match(/^name:\s*(\S+)/m)?.[1];

  if (hash !== entry.computedHash) {
    console.error(`FAIL ${name}: hash mismatch — ${hash} recorded ${entry.computedHash}`);
    failures++;
    continue;
  }
  if (frontmatterName !== name) {
    console.error(`FAIL ${name}: frontmatter name "${frontmatterName}" does not match the skill key`);
    failures++;
    continue;
  }
  console.log(`ok   ${name} (${file.split(path.sep).slice(-2).join(path.sep)})`);
}

if (failures > 0) {
  console.error(`\n${failures} skill(s) failed verification. Re-record hashes deliberately — see the header of this script.`);
  process.exit(1);
}
console.log(`\nAll ${Object.keys(lock.skills).length} tracked skills match skills-lock.json.`);
