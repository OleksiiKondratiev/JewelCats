#!/usr/bin/env node
/* =========================================================
   security-scan — zero-dependency static security scan.
   Greps tracked .js/.html files for risky patterns:
   - innerHTML/outerHTML/insertAdjacentHTML with anything but an
     empty string (data into the DOM is a finding)
   - eval() / new Function() / javascript: URLs
   - hardcoded credential-like strings (api keys, secrets, tokens,
     passwords, credentials, private keys)
   - machine-specific absolute paths (/Users/, /home/, /Library/,
     C:\, drive letters)
   Findings are reported, never silently passed. Exit 0 = clean;
   exit 1 = at least one finding. Reviewed findings are the only
   way to silence a true positive — do not weaken the rules to
   get a green run.
   ============================================================ */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

const findings = [];

// Files scanned: every .js/.html under the repo, excluding .git/node_modules/
// and this scanner itself (it describes the risky patterns — it must not trip).
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full));
    } else if (/\.(js|html)$/.test(entry.name) && !/security-scan\.js$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(root);

let totalLines = 0;

for (const file of files) {
  const rel = path.relative(root, file);
  const lines = fs.readFileSync(file, 'utf8').split('\n');

  lines.forEach((line, idx) => {
    const n = idx + 1;
    totalLines++;

    // innerHTML/outerHTML/insertAdjacentHTML must only be assigned an empty
    // string — the current usage clears cells/menus (safe). Anything else is a finding.
    const innerHtml = line.match(/(?:innerHTML|outerHTML|insertAdjacentHTML)\s*[=(]\s*([^\s;]+)/i);
    if (innerHtml) {
      const payload = innerHtml[1].replace(/^['"`]|['"`]$/g, '').trim();
      if (payload !== '') {
        findings.push(`${rel}:${n}  DOM write not empty — ${innerHtml[1]} (use textContent/DOM API instead)`);
      }
    }

    // eval / new Function / javascript: URL
    if (/\beval\s*\(|\bnew\s+Function\s*\(|javascript:/i.test(line)) {
      findings.push(`${rel}:${n}  dynamic code execution (eval/new Function/javascript: URL)`);
    }

    // hardcoded credentials: credential-like assignment with a string value,
    // or a bare API-key-shaped token (sk-...-style keys) anywhere in the line
    if (/(?:api[_-]?key|secret|token|password|credential|private[_-]?key)\s*[:=]\s*['"`][^'"`]+['"`]/i.test(line)
        || /['"`](?:sk|pk)-[A-Za-z0-9_-]{8,}|['"`](?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_-]{8,}|['"`]xox[baprs]-[A-Za-z0-9_-]{8,}|['"`]hf_[A-Za-z0-9_-]{8,}|['"`]AIza[A-Za-z0-9_-]{16,}/.test(line)) {
      findings.push(`${rel}:${n}  hardcoded credential-like string (review: must not ship)`);
    }

    // machine-specific absolute paths
    if (/(?:\/Users\/|\/home\/|\/Library\/|C:\\|C:\/)/.test(line)) {
      findings.push(`${rel}:${n}  machine-specific path (${line.match(/(?:\/Users\/|\/home\/|\/Library\/|C:\\|C:\/)/)[0]})`);
    }
  });
}

console.log(`security-scan: scanned ${files.length} files, ${totalLines} lines`);

if (findings.length > 0) {
  console.error(`\n${findings.length} finding(s):`);
  for (const f of findings) console.error(`  ${f}`);
  console.error(`\nexit 1 — review each finding; a true positive is silenced by fixing the code, never by weakening this scan.`);
  process.exit(1);
}

console.log('security-scan: clean — no findings');
