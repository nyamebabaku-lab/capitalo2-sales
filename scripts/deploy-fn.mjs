// Deploys one edge function (plus supabase/functions/_shared) via the management API: node scripts/deploy-fn.mjs <slug>
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const slug = process.argv[2];
const ref = 'jepkzvunetajsgscoelv';
const token = fs.readFileSync(path.join(os.homedir(), '.supabase/access-token'), 'utf8').trim();
const root = 'supabase/functions';
const files = [];
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else files.push(p); } };
walk(path.join(root, slug)); if (fs.existsSync(path.join(root, '_shared'))) walk(path.join(root, '_shared'));
const form = new FormData();
form.append('metadata', JSON.stringify({ name: slug, entrypoint_path: `${slug}/index.ts`, verify_jwt: false }));
for (const f of files) form.append('file', new Blob([fs.readFileSync(f)]), path.relative(root, f));
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/functions/deploy?slug=${slug}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
const j = await r.json().catch(() => ({}));
console.log(r.status, j.status || '', j.version || '', r.ok ? '' : JSON.stringify(j).slice(0, 300));
