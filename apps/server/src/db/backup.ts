import fs from 'node:fs';
import path from 'node:path';
import { getDatabase } from './index.js';
import { env } from '../config/env.js';

export async function backupDatabase(backupDir?: string): Promise<string> {
  const { sqlite } = getDatabase();
  const targetDir = backupDir ?? path.join(env.REPO_ROOT, 'database', 'backups');
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(targetDir, `netwatch-${stamp}.db`);
  await sqlite.backup(backupPath);
  return backupPath;
}
