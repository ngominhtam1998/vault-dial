import express, { type Express } from 'express';
import {
  addUtcDays,
  checkPlaqueConstraint,
  classifyParRating,
  evaluateAttempt,
  getDailyVault,
  getUtcDayKey,
  getVaultNumber,
  isValidCombo,
  isValidDayKey,
  MAX_CRACKS,
  toPublicVault,
} from '../shared/engine.ts';
import { buildSpoilerFreeShareGrid } from '../shared/share.ts';
import type {
  Combo,
  CommunityDistribution,
  CommunityStats,
  CrackAttempt,
  CrackRequest,
  CrackResponse,
  LeaderboardEntry,
  ParRatingId,
  PlayerProgress,
  ShareCommentRequest,
  ShareCommentResponse,
  VaultStateResponse,
} from '../shared/types.ts';
import type { VaultStore } from './store.ts';

const TIME_SCALE = 1_000_000;
const MAX_RECORDED_MS = 999_000;

export interface PlatformAdapter {
  isLocalDemo: boolean;
  nowMs?: () => number;
  getContext(): {
    postId: string;
    subredditName: string;
    dayKeyOverride?: string;
  };
  getCurrentUsername(): Promise<string>;
  submitComment(postId: string, text: string): Promise<{ id: string; permalink?: string }>;
  submitDailyCustomPost(subredditName: string, title: string): Promise<{ id: string; url: string }>;
}

function encodeLeaderboardScore(cracks: number, elapsedMs: number): number {
  const clampedMs = Math.min(Math.max(1000, Math.round(elapsedMs)), MAX_RECORDED_MS);
  return cracks * TIME_SCALE + clampedMs;
}

function decodeLeaderboardScore(score: number): { cracks: number; timeMs: number } {
  const cracks = Math.floor(score / TIME_SCALE);
  const timeMs = Math.round(score - cracks * TIME_SCALE);
  return { cracks, timeMs };
}

function calcPercentile(rankOneBased: number, total: number): number {
  if (total <= 1) return 100;
  return Math.max(0, Math.min(100, Math.round(((total - rankOneBased) / (total - 1)) * 100)));
}

function lbKey(dayKey: string): string {
  return `vd:lb:${dayKey}`;
}

function statsKey(dayKey: string): string {
  return `vd:stats:${dayKey}`;
}

function userKey(username: string): string {
  return `vd:user:${username}`;
}

function progressKey(dayKey: string, username: string): string {
  return `vd:prog:${dayKey}:${username}`;
}

function parseAttempts(raw: string | undefined): CrackAttempt[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as CrackAttempt[];
  } catch {
    return [];
  }
}

async function readCommunityStats(store: VaultStore, dayKey: string): Promise<CommunityStats> {
  const raw = await store.hGetAll(statsKey(dayKey));
  const totalPlayed = Number(raw.played ?? 0);
  const totalCracked = Number(raw.cracked ?? 0);
  const crackSum = Number(raw.crackSum ?? 0);

  const distribution: CommunityDistribution = {
    1: Number(raw.d1 ?? 0),
    2: Number(raw.d2 ?? 0),
    3: Number(raw.d3 ?? 0),
    4: Number(raw.d4 ?? 0),
    5: Number(raw.d5 ?? 0),
    6: Number(raw.d6 ?? 0),
    failed: Number(raw.failed ?? 0),
  };

  return {
    totalPlayed,
    totalCracked,
    crackRate: totalPlayed > 0 ? Math.round((totalCracked / totalPlayed) * 100) : 0,
    avgCracks: totalCracked > 0 ? Number((crackSum / totalCracked).toFixed(1)) : 0,
    distribution,
  };
}

async function readLeaderboard(
  store: VaultStore,
  dayKey: string,
  limit = 10
): Promise<LeaderboardEntry[]> {
  const rows = await store.zRange(lbKey(dayKey), 0, limit - 1);
  return rows.map((row, idx) => {
    const { cracks, timeMs } = decodeLeaderboardScore(row.score);
    const rating = classifyParRating(cracks, true).id;
    return {
      rank: idx + 1,
      username: row.member,
      cracks,
      timeMs,
      rating,
    };
  });
}

async function buildStatePayload(
  store: VaultStore,
  platform: PlatformAdapter,
  username: string,
  todayKey: string,
  dayKey: string
): Promise<VaultStateResponse> {
  const fullVault = getDailyVault(dayKey);
  const publicVault = toPublicVault(fullVault);
  const ctx = platform.getContext();

  const [progRaw, profileRaw, community, leaderboard, rankZero, lbTotal] = await Promise.all([
    store.hGetAll(progressKey(dayKey, username)),
    store.hGetAll(userKey(username)),
    readCommunityStats(store, dayKey),
    readLeaderboard(store, dayKey, 10),
    store.zRank(lbKey(dayKey), username),
    store.zCard(lbKey(dayKey)),
  ]);

  const status = (progRaw.status as PlayerProgress['status'] | undefined) ?? 'playing';
  const attempts = parseAttempts(progRaw.attempts);
  const startedAtMs = progRaw.startedAtMs ? Number(progRaw.startedAtMs) : null;
  const completedAtMs = progRaw.completedAtMs ? Number(progRaw.completedAtMs) : null;
  const elapsedMs = progRaw.elapsedMs ? Number(progRaw.elapsedMs) : 0;
  const rating = (progRaw.rating as ParRatingId | undefined) ?? null;
  const sharedCommentId = progRaw.sharedCommentId || null;

  const isFinished = status === 'cracked' || status === 'sealed';
  const rank = rankZero !== undefined ? rankZero + 1 : null;
  const percentile = rank !== null ? calcPercentile(rank, lbTotal) : null;

  // Compute current active streak (keep streak visible if solved today or yesterday)
  const rawStreak = Number(profileRaw.streak ?? 0);
  const lastCrackedDay = profileRaw.lastCrackedDay ?? '';
  const yesterdayKey = addUtcDays(todayKey, -1);
  const activeStreak =
    lastCrackedDay === todayKey || lastCrackedDay === yesterdayKey ? rawStreak : 0;

  const player: PlayerProgress = {
    username,
    status,
    attempts,
    startedAtMs,
    completedAtMs,
    elapsedMs,
    rating,
    streak: activeStreak,
    bestStreak: Number(profileRaw.bestStreak ?? 0),
    totalCracked: Number(profileRaw.totalCracked ?? 0),
    rank,
    percentile,
    sharedCommentId,
    revealedSecret: isFinished ? fullVault.secret : null,
  };

  const shareText = isFinished
    ? buildSpoilerFreeShareGrid({
        vault: publicVault,
        attempts,
        cracked: status === 'cracked',
        elapsedMs,
        streak: activeStreak,
      })
    : null;

  return {
    todayKey,
    vault: publicVault,
    player,
    community,
    leaderboard,
    shareText,
    practiceUnlocked: isFinished,
    isLocalDemo: platform.isLocalDemo,
    subredditName: ctx.subredditName || 'VaultDialGame',
  };
}

export function createVaultDialApp(store: VaultStore, platform: PlatformAdapter): Express {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const nowMs = () => (platform.nowMs ? platform.nowMs() : Date.now());

  const resolveTodayKey = () => {
    const override = platform.getContext().dayKeyOverride;
    if (override && isValidDayKey(override)) return override;
    return getUtcDayKey(new Date(nowMs()));
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'vault-dial', todayKey: resolveTodayKey() });
  });

  app.get('/api/state', async (req, res) => {
    try {
      const todayKey = resolveTodayKey();
      const requested = typeof req.query.day === 'string' ? req.query.day : todayKey;
      const dayKey = isValidDayKey(requested) && requested <= todayKey ? requested : todayKey;
      const username = await platform.getCurrentUsername();
      const payload = await buildStatePayload(store, platform, username, todayKey, dayKey);
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load vault state';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/start', async (req, res) => {
    try {
      const todayKey = resolveTodayKey();
      const body = (req.body ?? {}) as { dayKey?: string };
      const dayKey =
        body.dayKey && isValidDayKey(body.dayKey) && body.dayKey === todayKey
          ? body.dayKey
          : todayKey;
      const username = await platform.getCurrentUsername();
      const pKey = progressKey(dayKey, username);
      const existing = await store.hGetAll(pKey);
      if (!existing.startedAtMs && existing.status !== 'cracked' && existing.status !== 'sealed') {
        await store.hSet(pKey, {
          status: 'playing',
          startedAtMs: String(nowMs()),
        });
      }
      res.json({ ok: true, startedAtMs: Number(existing.startedAtMs ?? nowMs()) });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start vault timer';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/crack', async (req, res) => {
    try {
      const body = (req.body ?? {}) as CrackRequest;
      const todayKey = resolveTodayKey();
      const dayKey = body.dayKey ?? todayKey;

      if (!isValidDayKey(dayKey) || dayKey !== todayKey) {
        const bodyOut: CrackResponse = {
          ok: false,
          error: 'Only today’s active daily vault accepts cracks',
        };
        res.status(400).json(bodyOut);
        return;
      }

      if (!isValidCombo(body.guess)) {
        const bodyOut: CrackResponse = {
          ok: false,
          error: 'Guess must be 4 dial symbols (0–5)',
        };
        res.status(400).json(bodyOut);
        return;
      }

      const username = await platform.getCurrentUsername();
      const pKey = progressKey(dayKey, username);
      const existing = await store.hGetAll(pKey);

      if (existing.status === 'cracked' || existing.status === 'sealed') {
        const bodyOut: CrackResponse = {
          ok: false,
          error: 'Today’s vault is already finalized',
        };
        res.status(409).json(bodyOut);
        return;
      }

      const attempts = parseAttempts(existing.attempts);
      if (attempts.length >= MAX_CRACKS) {
        const bodyOut: CrackResponse = {
          ok: false,
          error: 'Maximum 6 cracks already exhausted',
        };
        res.status(409).json(bodyOut);
        return;
      }

      const currentMs = nowMs();
      const startedAtMs = existing.startedAtMs ? Number(existing.startedAtMs) : currentMs;
      const vault = getDailyVault(dayKey);
      const guess: Combo = [...body.guess] as Combo;
      const feedback = evaluateAttempt(vault.secret, guess);
      const plaqueCompliant = checkPlaqueConstraint(vault.plaque.id, guess);

      const attempt: CrackAttempt = {
        guess,
        feedback,
        plaqueCompliant,
        timestampMs: currentMs,
      };
      attempts.push(attempt);

      const isCracked = feedback.exact === 4;
      const isSealed = !isCracked && attempts.length >= MAX_CRACKS;
      const nextStatus: PlayerProgress['status'] = isCracked
        ? 'cracked'
        : isSealed
          ? 'sealed'
          : 'playing';

      const updates: Record<string, string> = {
        status: nextStatus,
        startedAtMs: String(startedAtMs),
        attempts: JSON.stringify(attempts),
      };

      if (isCracked || isSealed) {
        // Server-authoritative elapsed time: prevent impossible < 1s spoofing while honoring real clock
        const serverSpanMs = Math.max(1000, currentMs - startedAtMs);
        const clientMs =
          typeof body.clientElapsedMs === 'number' && Number.isFinite(body.clientElapsedMs)
            ? Math.round(body.clientElapsedMs)
            : serverSpanMs;
        // Take max of server span and client clock (capped to MAX_RECORDED_MS), preventing time shaving
        const authoritativeMs = Math.min(MAX_RECORDED_MS, Math.max(serverSpanMs, Math.min(clientMs, serverSpanMs + 5000)));
        const rating = classifyParRating(attempts.length, isCracked).id;

        updates.completedAtMs = String(currentMs);
        updates.elapsedMs = String(authoritativeMs);
        updates.rating = rating;

        await store.hSet(pKey, updates);

        // Update community distribution & crack rate
        const sKey = statsKey(dayKey);
        await store.hIncrBy(sKey, 'played', 1);

        const uKey = userKey(username);
        const profile = await store.hGetAll(uKey);
        const prevStreak = Number(profile.streak ?? 0);
        const prevBest = Number(profile.bestStreak ?? 0);
        const prevTotalCracked = Number(profile.totalCracked ?? 0);
        const lastCrackedDay = profile.lastCrackedDay ?? '';
        const yesterdayKey = addUtcDays(dayKey, -1);

        if (isCracked) {
          await store.hIncrBy(sKey, 'cracked', 1);
          await store.hIncrBy(sKey, 'crackSum', attempts.length);
          await store.hIncrBy(sKey, `d${attempts.length}`, 1);

          await store.zAdd(lbKey(dayKey), {
            member: username,
            score: encodeLeaderboardScore(attempts.length, authoritativeMs),
          });

          const nextStreak =
            lastCrackedDay === dayKey
              ? Math.max(1, prevStreak)
              : lastCrackedDay === yesterdayKey
                ? prevStreak + 1
                : 1;
          const nextBest = Math.max(prevBest, nextStreak);

          await store.hSet(uKey, {
            streak: String(nextStreak),
            bestStreak: String(nextBest),
            totalCracked: String(prevTotalCracked + 1),
            lastCrackedDay: dayKey,
          });
        } else {
          await store.hIncrBy(sKey, 'failed', 1);
          // Streak breaks on sealed daily failure
          await store.hSet(uKey, {
            streak: '0',
            bestStreak: String(prevBest),
            totalCracked: String(prevTotalCracked),
            lastCrackedDay: lastCrackedDay,
          });
        }
      } else {
        await store.hSet(pKey, updates);
      }

      const state = await buildStatePayload(store, platform, username, todayKey, dayKey);
      const okBody: CrackResponse = {
        ok: true,
        attempt,
        state,
      };
      res.json(okBody);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to process crack attempt';
      const errBody: CrackResponse = { ok: false, error: message };
      res.status(500).json(errBody);
    }
  });

  app.post('/api/share-comment', async (req, res) => {
    try {
      const body = (req.body ?? {}) as ShareCommentRequest;
      const todayKey = resolveTodayKey();
      const dayKey = body.dayKey && isValidDayKey(body.dayKey) ? body.dayKey : todayKey;

      if (dayKey !== todayKey) {
        const out: ShareCommentResponse = {
          ok: false,
          error: 'Only today’s daily vault score can be posted to comments',
        };
        res.status(400).json(out);
        return;
      }

      const username = await platform.getCurrentUsername();
      const pKey = progressKey(dayKey, username);
      const prog = await store.hGetAll(pKey);

      if (prog.status !== 'cracked' && prog.status !== 'sealed') {
        const out: ShareCommentResponse = {
          ok: false,
          error: 'Finish today’s vault before posting to comments',
        };
        res.status(403).json(out);
        return;
      }

      // Anti-spam once-per-day guard
      if (prog.sharedCommentId) {
        const out: ShareCommentResponse = {
          ok: true,
          alreadyPosted: true,
          commentId: prog.sharedCommentId,
        };
        res.json(out);
        return;
      }

      const state = await buildStatePayload(store, platform, username, todayKey, dayKey);
      if (!state.shareText) {
        const out: ShareCommentResponse = {
          ok: false,
          error: 'No verified scorecard available',
        };
        res.status(403).json(out);
        return;
      }

      const ctx = platform.getContext();
      const posted = await platform.submitComment(ctx.postId, state.shareText);
      await store.hSet(pKey, { sharedCommentId: posted.id });

      const out: ShareCommentResponse = {
        ok: true,
        alreadyPosted: false,
        commentId: posted.id,
        permalink: posted.permalink,
      };
      res.json(out);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to post comment';
      const out: ShareCommentResponse = { ok: false, error: message };
      res.status(502).json(out);
    }
  });

  // --- Devvit Internal Hooks (Moderator Menu, App Install, Daily UTC Cron) ---
  const createTodaysDailyPost = async (force = false) => {
    const ctx = platform.getContext();
    const todayKey = resolveTodayKey();
    const lockKey = `vd:post:${ctx.subredditName}:${todayKey}`;

    if (!force) {
      const existingId = await store.get(lockKey);
      if (existingId) {
        return { postId: existingId, url: '', skipped: true };
      }
    }

    const vault = getDailyVault(todayKey);
    const numTag = `#${String(getVaultNumber(todayKey)).padStart(3, '0')}`;
    const title = `VAULT DIAL ${numTag} · ${todayKey} [${vault.tier} · ${vault.plaque.shortTitle}]`;
    const post = await platform.submitDailyCustomPost(ctx.subredditName, title);
    await store.set(lockKey, post.id);
    return { postId: post.id, url: post.url, skipped: false };
  };

  app.post('/internal/menu/post-create', async (_req, res) => {
    try {
      const created = await createTodaysDailyPost(true);
      res.json({
        navigateTo: created.url || undefined,
        showToast: { text: 'Vault Dial daily safe post created!', appearance: 'success' },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create post';
      res.status(500).json({ showToast: msg });
    }
  });

  app.post('/internal/triggers/on-app-install', async (_req, res) => {
    try {
      await createTodaysDailyPost(false);
    } catch (err) {
      console.error('on-app-install daily post error:', err);
    }
    res.json({ status: 'ok' });
  });

  app.post('/internal/scheduler/daily-post', async (_req, res) => {
    try {
      await createTodaysDailyPost(false);
    } catch (err) {
      console.error('daily-post scheduler error:', err);
    }
    res.json({ status: 'ok' });
  });

  return app;
}
