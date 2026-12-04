import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { createVaultDialApp, type PlatformAdapter } from '../src/server/app.ts';
import { MemoryVaultStore } from '../src/server/store.ts';
import { getDailyVault } from '../src/shared/engine.ts';
import type {
  Combo,
  CrackResponse,
  ShareCommentResponse,
  VaultStateResponse,
} from '../src/shared/types.ts';

async function withServer(
  setup: {
    store?: MemoryVaultStore;
    dayKey?: string;
    username?: string;
    nowMs?: () => number;
    onComment?: (postId: string, text: string) => void;
    onPost?: (subreddit: string, title: string) => void;
  },
  fn: (baseUrl: string, controls: { setUser: (u: string) => void; setDay: (d: string) => void; advanceClock: (ms: number) => void }) => Promise<void>
): Promise<void> {
  const store = setup.store ?? new MemoryVaultStore();
  let currentUser = setup.username ?? 'safecracker_one';
  let currentDay = setup.dayKey ?? '2026-12-04';
  let clockMs = Date.UTC(2026, 11, 4, 12, 0, 0);
  let commentSeq = 0;
  let postSeq = 0;

  const platform: PlatformAdapter = {
    isLocalDemo: false,
    nowMs: () => (setup.nowMs ? setup.nowMs() : clockMs),
    getContext: () => ({
      postId: 't3_vaultpost1',
      subredditName: 'VaultDialGame',
      dayKeyOverride: currentDay,
    }),
    getCurrentUsername: async () => currentUser,
    submitComment: async (postId, text) => {
      commentSeq++;
      setup.onComment?.(postId, text);
      return { id: `t1_comment_${commentSeq}`, permalink: `/r/VaultDialGame/comments/1/${commentSeq}` };
    },
    submitDailyCustomPost: async (subredditName, title) => {
      postSeq++;
      setup.onPost?.(subredditName, title);
      return { id: `t3_daily_${postSeq}`, url: `https://reddit.com/r/${subredditName}/${postSeq}` };
    },
  };

  const app = createVaultDialApp(store, platform);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await fn(baseUrl, {
      setUser: (u) => {
        currentUser = u;
      },
      setDay: (d) => {
        currentDay = d;
      },
      advanceClock: (ms) => {
        clockMs += ms;
      },
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(url, init);
  const body = (await res.json()) as T;
  return { status: res.status, body };
}

function makeWrongGuess(secret: Combo): Combo {
  return [
    ((secret[0] + 1) % 6) as Combo[0],
    ((secret[1] + 1) % 6) as Combo[1],
    ((secret[2] + 1) % 6) as Combo[2],
    ((secret[3] + 1) % 6) as Combo[3],
  ];
}

describe('VAULT DIAL — Server-Authoritative Express + Redis API', () => {
  it('10. hides secret combination on GET /api/state while playing and reveals ONLY after cracking', async () => {
    await withServer({ dayKey: '2026-12-04' }, async (base, ctl) => {
      const before = await apiJson<VaultStateResponse>(`${base}/api/state`);
      assert.equal(before.status, 200);
      assert.equal(before.body.vault.vaultNumber, 338);
      assert.equal(before.body.player.status, 'playing');
      assert.equal(before.body.player.revealedSecret, null);
      assert.equal(before.body.practiceUnlocked, false);

      await fetch(`${base}/api/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04' }),
      });

      ctl.advanceClock(14_500);
      const vault = getDailyVault('2026-12-04');
      const crack = await apiJson<CrackResponse>(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: vault.secret, clientElapsedMs: 200 }),
      });

      assert.equal(crack.status, 200);
      assert.equal(crack.body.ok, true);
      assert.equal(crack.body.state?.player.status, 'cracked');
      assert.deepEqual(crack.body.state?.player.revealedSecret, vault.secret);
      assert.equal(crack.body.state?.practiceUnlocked, true);
      // Anti-cheat: client tried to spoof 200ms, server enforces >= 14_500ms wall-clock span!
      assert.ok((crack.body.state?.player.elapsedMs ?? 0) >= 14_500);
    });
  });

  it('11. rejects invalid guesses, wrong day keys, and post-completion tampering attempts', async () => {
    await withServer({ dayKey: '2026-12-04' }, async (base) => {
      const badGuess = await apiJson<CrackResponse>(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: [0, 1, 9, 2] }),
      });
      assert.equal(badGuess.status, 400);

      const badDay = await apiJson<CrackResponse>(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-03', guess: [0, 1, 2, 3] }),
      });
      assert.equal(badDay.status, 400);

      const vault = getDailyVault('2026-12-04');
      const win = await apiJson<CrackResponse>(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: vault.secret }),
      });
      assert.equal(win.status, 200);

      // Trying to submit another crack after winning must fail with 409
      const replay = await apiJson<CrackResponse>(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: vault.secret }),
      });
      assert.equal(replay.status, 409);
    });
  });

  it('12. ranks global leaderboard by fewest cracks first, then fastest solve seconds, and updates distribution', async () => {
    await withServer({ dayKey: '2026-12-04' }, async (base, ctl) => {
      const vault = getDailyVault('2026-12-04');
      const wrong = makeWrongGuess(vault.secret);

      // Player A: 2 cracks in 25s
      ctl.setUser('alice_slow2');
      await fetch(`${base}/api/start`, { method: 'POST' });
      ctl.advanceClock(10_000);
      await fetch(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: wrong }),
      });
      ctl.advanceClock(15_000);
      await fetch(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: vault.secret }),
      });

      // Player B: 2 cracks in 12s (faster tie-break -> #1!)
      ctl.setUser('bob_fast2');
      await fetch(`${base}/api/start`, { method: 'POST' });
      ctl.advanceClock(5_000);
      await fetch(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: wrong }),
      });
      ctl.advanceClock(7_000);
      await fetch(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: vault.secret }),
      });

      // Player C: 1 crack in 40s (fewest cracks beats faster 2-crack -> #1 overall!)
      ctl.setUser('carol_ace1');
      await fetch(`${base}/api/start`, { method: 'POST' });
      ctl.advanceClock(40_000);
      await fetch(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: vault.secret }),
      });

      // Player D: 6 wrong guesses -> sealed failure
      ctl.setUser('dave_sealed');
      for (let i = 0; i < 6; i++) {
        await fetch(`${base}/api/crack`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dayKey: '2026-12-04', guess: wrong }),
        });
      }

      const finalState = await apiJson<VaultStateResponse>(`${base}/api/state`);
      assert.deepEqual(
        finalState.body.leaderboard.map((e) => e.username),
        ['carol_ace1', 'bob_fast2', 'alice_slow2']
      );
      assert.equal(finalState.body.community.totalPlayed, 4);
      assert.equal(finalState.body.community.totalCracked, 3);
      assert.equal(finalState.body.community.crackRate, 75);
      assert.equal(finalState.body.community.distribution[1], 1);
      assert.equal(finalState.body.community.distribution[2], 2);
      assert.equal(finalState.body.community.distribution.failed, 1);
    });
  });

  it('13. tracks daily streak rollover across consecutive UTC days, skipped days, and sealed losses', async () => {
    await withServer({ dayKey: '2026-12-04', username: 'streak_master' }, async (base, ctl) => {
      // Day 1 win => streak 1
      const v1 = getDailyVault('2026-12-04');
      const r1 = await apiJson<CrackResponse>(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-04', guess: v1.secret }),
      });
      assert.equal(r1.body.state?.player.streak, 1);

      // Day 2 consecutive win => streak 2
      ctl.setDay('2026-12-05');
      const v2 = getDailyVault('2026-12-05');
      const r2 = await apiJson<CrackResponse>(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-05', guess: v2.secret }),
      });
      assert.equal(r2.body.state?.player.streak, 2);
      assert.equal(r2.body.state?.player.bestStreak, 2);

      // Skip a day (jump to 2026-12-07) => active streak resets to 0 before play, becomes 1 on win
      ctl.setDay('2026-12-07');
      const preSkip = await apiJson<VaultStateResponse>(`${base}/api/state`);
      assert.equal(preSkip.body.player.streak, 0);
      assert.equal(preSkip.body.player.bestStreak, 2);

      const v4 = getDailyVault('2026-12-07');
      const r4 = await apiJson<CrackResponse>(`${base}/api/crack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey: '2026-12-07', guess: v4.secret }),
      });
      assert.equal(r4.body.state?.player.streak, 1);

      // Next day (2026-12-08) sealed failure => streak resets to 0, bestStreak stays 2
      ctl.setDay('2026-12-08');
      const v5 = getDailyVault('2026-12-08');
      const wrong = makeWrongGuess(v5.secret);
      let lastResp: CrackResponse | undefined;
      for (let i = 0; i < 6; i++) {
        const res = await apiJson<CrackResponse>(`${base}/api/crack`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dayKey: '2026-12-08', guess: wrong }),
        });
        lastResp = res.body;
      }
      assert.equal(lastResp?.state?.player.status, 'sealed');
      assert.equal(lastResp?.state?.player.streak, 0);
      assert.equal(lastResp?.state?.player.bestStreak, 2);
    });
  });

  it('14. enforces once-per-day anti-spam guard on POST /api/share-comment and rejects unfinished users', async () => {
    const postedTexts: string[] = [];
    await withServer(
      {
        dayKey: '2026-12-04',
        onComment: (_postId, text) => postedTexts.push(text),
      },
      async (base) => {
        // Unfinished user rejected (403)
        const early = await apiJson<ShareCommentResponse>(`${base}/api/share-comment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dayKey: '2026-12-04' }),
        });
        assert.equal(early.status, 403);
        assert.equal(postedTexts.length, 0);

        // Crack today's vault
        const v = getDailyVault('2026-12-04');
        await apiJson<CrackResponse>(`${base}/api/crack`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dayKey: '2026-12-04', guess: v.secret }),
        });

        // First post succeeds
        const first = await apiJson<ShareCommentResponse>(`${base}/api/share-comment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dayKey: '2026-12-04' }),
        });
        assert.equal(first.status, 200);
        assert.equal(first.body.ok, true);
        assert.equal(first.body.alreadyPosted, false);
        assert.equal(postedTexts.length, 1);
        assert.match(postedTexts[0]!, /VAULT DIAL #338/);

        // Second post blocked from spamming Reddit comments
        const second = await apiJson<ShareCommentResponse>(`${base}/api/share-comment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dayKey: '2026-12-04' }),
        });
        assert.equal(second.status, 200);
        assert.equal(second.body.alreadyPosted, true);
        assert.equal(second.body.commentId, first.body.commentId);
        assert.equal(postedTexts.length, 1);
      }
    );
  });

  it('15. handles Devvit internal hooks (on-app-install, daily scheduler idempotency, mod menu)', async () => {
    const createdTitles: string[] = [];
    await withServer(
      {
        dayKey: '2026-12-04',
        onPost: (_sub, title) => createdTitles.push(title),
      },
      async (base) => {
        const install = await apiJson<{ status: string }>(`${base}/internal/triggers/on-app-install`, {
          method: 'POST',
        });
        assert.equal(install.status, 200);
        assert.equal(createdTitles.length, 1);
        assert.match(createdTitles[0]!, /VAULT DIAL #338/);

        // Daily scheduler on same UTC day must NOT double-post
        const sched = await apiJson<{ status: string }>(`${base}/internal/scheduler/daily-post`, {
          method: 'POST',
        });
        assert.equal(sched.status, 200);
        assert.equal(createdTitles.length, 1);

        // Moderator menu force-creates a fresh post and returns showToast
        const menu = await apiJson<{ navigateTo?: string; showToast?: { text: string } }>(
          `${base}/internal/menu/post-create`,
          { method: 'POST' }
        );
        assert.equal(menu.status, 200);
        assert.equal(createdTitles.length, 2);
        assert.ok(menu.body.showToast?.text.includes('Vault Dial'));
      }
    );
  });
});
