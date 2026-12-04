import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createVaultDialApp, type PlatformAdapter } from '../src/server/app.ts';
import { MemoryVaultStore } from '../src/server/store.ts';
import { getUtcDayKey } from '../src/shared/engine.ts';

const PORT = Number(process.env.PORT || 4174);
const CLIENT_DIR = resolve(process.cwd(), 'dist/client');
const DAY_OVERRIDE = process.env.VAULT_DAY_OVERRIDE;
const ACTIVE_USER = process.env.VAULT_USER || 'swiss_tester';

const store = new MemoryVaultStore();

async function seedDemoCommunity(dayKey: string): Promise<void> {
  const sKey = `vd:stats:${dayKey}`;
  const lbKey = `vd:lb:${dayKey}`;

  await store.hSet(sKey, {
    played: '164',
    cracked: '148',
    crackSum: '562',
    d1: '3',
    d2: '15',
    d3: '42',
    d4: '51',
    d5: '26',
    d6: '11',
    failed: '16',
  });

  const entries = [
    { member: 'zurich_horologist', score: 2 * 1_000_000 + 18_400 },
    { member: 'brass_tumbler', score: 3 * 1_000_000 + 23_900 },
    { member: 'swiss_ledger', score: 3 * 1_000_000 + 29_500 },
    { member: 'atelier_sixtyfour', score: 4 * 1_000_000 + 37_200 },
    { member: 'vault_inspector', score: 4 * 1_000_000 + 44_800 },
    { member: 'geneva_keysmith', score: 5 * 1_000_000 + 51_300 },
  ];
  for (const e of entries) {
    await store.zAdd(lbKey, e);
  }
}

const platform: PlatformAdapter = {
  isLocalDemo: true,
  getContext: () => ({
    postId: 't3_localdemo',
    subredditName: 'VaultDialGame',
    dayKeyOverride: DAY_OVERRIDE,
  }),
  getCurrentUsername: async () => ACTIVE_USER,
  submitComment: async (_postId, text) => ({
    id: `t1_local_${Date.now()}`,
    permalink: `/r/VaultDialGame/comments/localdemo/${text.length}`,
  }),
  submitDailyCustomPost: async (subredditName, title) => ({
    id: `t3_local_${Date.now()}`,
    url: `https://www.reddit.com/r/${subredditName}/comments/local/${encodeURIComponent(title)}`,
  }),
};

async function main(): Promise<void> {
  const todayKey = DAY_OVERRIDE || getUtcDayKey();
  await seedDemoCommunity(todayKey);

  const app = createVaultDialApp(store, platform);

  if (existsSync(CLIENT_DIR)) {
    app.use(express.static(CLIENT_DIR));
  } else {
    console.warn(`Warning: ${CLIENT_DIR} not found. Run "npm run build" first.`);
  }

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`VAULT DIAL local server ready at http://127.0.0.1:${PORT}/ (day=${todayKey})`);
  });
}

void main();
