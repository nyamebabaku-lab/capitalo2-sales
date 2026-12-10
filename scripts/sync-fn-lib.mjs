// Copies the pure alert code (src/lib/messages.js and everything it imports) into the Edge Function
// folder, so the server builds exactly the same texts as the app. Run: npm run fn:lib
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'supabase/functions/_shared/o2lib');
fs.rmSync(out, { recursive: true, force: true });
const seen = new Set();
function copy(file) {
  if (seen.has(file)) return; seen.add(file);
  const src = fs.readFileSync(file, 'utf8');
  const rel = path.relative(path.join(root, 'src'), file);
  fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
  fs.writeFileSync(path.join(out, rel), `// Copied from src/${rel} by scripts/sync-fn-lib.mjs — edit the original, not this copy.\n${src}`);
  for (const m of src.matchAll(/from '(\.[^']+)'/g)) {
    let dep = path.resolve(path.dirname(file), m[1]);
    if (!dep.endsWith('.js')) dep += '.js';
    copy(dep);
  }
}
copy(path.join(root, 'src/lib/messages.js'));
console.log(`copied ${seen.size} files to supabase/functions/_shared/o2lib`);
