// scripts/copy-sqlite3.mjs
import { mkdir, copyFile, access, constants } from 'fs/promises';
import { resolve } from 'path';

async function main() {
  const root = process.cwd();
  const src = resolve(root, 'assets/sqlite/win/node_sqlite3.node');
  const destDir = resolve(root, 'node_modules/sqlite3/build/Release');
  const dest = resolve(destDir, 'node_sqlite3.node');

  try {
    await access(src, constants.F_OK);
  } catch {
    console.error(`[copy-sqlite3] Source not found: ${src}`);
    process.exit(1);
  }

  await mkdir(destDir, { recursive: true });
  await copyFile(src, dest);
  console.log(`[copy-sqlite3] Copied:\n  ${src}\n→ ${dest}`);
}

main().catch(err => {
  console.error('[copy-sqlite3] Failed:', err);
  process.exit(1);
});
