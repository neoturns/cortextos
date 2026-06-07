#!/usr/bin/env node
/**
 * skill-router — lazy, on-demand skill discovery for cortextOS / CohortOS agents.
 *
 * Agents run "lean" (only their core skills load into context). When an agent hits
 * a task that needs a capability it doesn't have, it calls:
 *     node skill-router.mjs find "<what I'm trying to do>"
 * and gets back the top-matching skills + the path to each SKILL.md, which it then
 * Reads and follows. Skills load ONLY when actually needed — no context bloat.
 *
 * Commands:
 *   reindex            Scan skill dirs and (re)build the index.
 *   find "<query>" [n] Return top-n matching skills (default 5).
 *
 * Index location: $CTX_ROOT/skills-index.json (falls back to ~/.cortextos/default).
 * No external dependencies.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync, mkdirSync } from 'fs';
import { join, dirname, basename } from 'path';
import { homedir } from 'os';

const CTX_ROOT = process.env.CTX_ROOT || join(homedir(), '.cortextos', 'default');
const INDEX_PATH = join(CTX_ROOT, 'skills-index.json');

// Directories to scan for SKILL.md files. These are the skills an agent does NOT
// auto-load when running lean, but can pull in on demand via the router.
function skillRoots() {
  return [
    join(homedir(), '.claude', 'skills'),
    join(homedir(), '.claude', 'plugins', 'marketplaces'),
    process.env.CTX_FRAMEWORK_ROOT ? join(process.env.CTX_FRAMEWORK_ROOT, 'community') : null,
  ].filter(Boolean);
}

function walk(dir, out, depth = 0) {
  if (depth > 8 || !existsSync(dir)) return;
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      walk(p, out, depth + 1);
    } else if (e.name === 'SKILL.md') {
      out.push(p);
    }
  }
}

function parseFrontmatter(text) {
  const name = (text.match(/^name:\s*(.+)$/m) || [])[1];
  let desc = (text.match(/^description:\s*(.+)$/m) || [])[1] || '';
  desc = desc.replace(/^["']|["']$/g, '').trim().slice(0, 280);
  return { name: name && name.trim(), desc };
}

function reindex() {
  const seen = new Set();
  const idx = [];
  for (const root of skillRoots()) {
    const files = [];
    walk(root, files);
    for (const f of files) {
      let text;
      try { text = readFileSync(f, 'utf-8').slice(0, 2000); } catch { continue; }
      const { name: fmName, desc } = parseFrontmatter(text);
      const name = fmName || basename(dirname(f));
      if (!name || seen.has(name)) continue;
      seen.add(name);
      idx.push({ name, desc, path: f });
    }
  }
  // Persist the index. The dir (CTX_ROOT) may not exist yet on first run — create it,
  // and never let a write failure crash the caller (the in-memory index is still usable).
  try {
    mkdirSync(dirname(INDEX_PATH), { recursive: true });
    writeFileSync(INDEX_PATH, JSON.stringify(idx, null, 0), 'utf-8');
  } catch { /* non-fatal: return the in-memory index even if it can't be cached */ }
  return idx;
}

// The index must EVOLVE as skills are installed/removed. Rather than rely on a
// cron, we self-heal: the index is considered stale if it's missing, older than a
// short TTL, or older than any skill directory's mtime (a new/removed skill bumps
// the parent dir's mtime). Any `find` then transparently rebuilds it.
const INDEX_TTL_MS = 6 * 60 * 60 * 1000; // 6h safety refresh
function newestSkillDirMtime() {
  let newest = 0;
  for (const root of skillRoots()) {
    if (!existsSync(root)) continue;
    try {
      newest = Math.max(newest, statSync(root).mtimeMs);
      // also check immediate children (a new plugin/skill dir bumps these)
      for (const e of readdirSync(root, { withFileTypes: true })) {
        if (e.isDirectory()) { try { newest = Math.max(newest, statSync(join(root, e.name)).mtimeMs); } catch {} }
      }
    } catch {}
  }
  return newest;
}
function isStale() {
  if (!existsSync(INDEX_PATH)) return true;
  let idxM;
  try { idxM = statSync(INDEX_PATH).mtimeMs; } catch { return true; }
  if (Date.now() - idxM > INDEX_TTL_MS) return true;
  return newestSkillDirMtime() > idxM; // a skill was added/removed since last index
}

function loadIndex() {
  if (isStale()) return reindex();
  try { return JSON.parse(readFileSync(INDEX_PATH, 'utf-8')); } catch { return reindex(); }
}

// Lightweight keyword scorer (token overlap + name boost). Good enough for routing;
// can be swapped for the cortextOS ChromaDB RAG later for semantic matching.
const STOP = new Set('a an the to of for and or in on with how do i need use using my our this that it is can'.split(' '));
function tokens(s) { return [...new Set((s.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => w.length > 2 && !STOP.has(w)))]; }

function find(query, n) {
  const idx = loadIndex();
  const q = tokens(query);
  const scored = idx.map(s => {
    const hayName = s.name.toLowerCase();
    const hay = (s.name + ' ' + s.desc).toLowerCase();
    let score = 0;
    for (const w of q) { if (hayName.includes(w)) score += 3; else if (hay.includes(w)) score += 1; }
    return { s, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, n);
  return scored.map(x => x.s);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'reindex') {
  const idx = reindex();
  console.log(`Indexed ${idx.length} skills -> ${INDEX_PATH}`);
} else if (cmd === 'find') {
  const n = parseInt(rest[rest.length - 1], 10);
  const hasN = !Number.isNaN(n);
  const query = (hasN ? rest.slice(0, -1) : rest).join(' ');
  if (!query) { console.error('usage: skill-router.mjs find "<query>" [n]'); process.exit(1); }
  const results = find(query, hasN ? n : 5);
  if (!results.length) { console.log('No matching skill found. Proceed with your built-in skills and judgment.'); process.exit(0); }
  console.log(`Top ${results.length} skill(s) for: "${query}"\n`);
  for (const r of results) {
    console.log(`• ${r.name}\n  ${r.desc}\n  READ: ${r.path}\n`);
  }
} else {
  console.error('usage: skill-router.mjs <reindex | find "<query>" [n]>');
  process.exit(1);
}
