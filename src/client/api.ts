import {
  addUtcDays,
  checkPlaqueConstraint,
  classifyParRating,
  evaluateAttempt,
  getDailyVault,
  getUtcDayKey,
  MAX_CRACKS,
  toPublicVault,
} from '../shared/engine.ts';
import { buildSpoilerFreeShareGrid } from '../shared/share.ts';
import type {
  Combo,
  CommunityDistribution,
  CrackAttempt,
  CrackResponse,
  LeaderboardEntry,
  ParRatingId,
  PlayerProgress,
  ShareCommentResponse,
  VaultStateResponse,
} from '../shared/types.ts';

const STORAGE_PREFIX = 'vault_dial_standalone_v1';

interface SavedStandaloneProfile {
  streak: number;
  bestStreak: number;
  totalCracked: number;
  lastCrackedDay: string;
}

interface SavedStandaloneDay {
  status: 'playing' | 'cracked' | 'sealed';
  attempts: CrackAttempt[];
  startedAtMs: number | null;
  completedAtMs: number | null;
  elapsedMs: number;
  rating: ParRatingId | null;
  sharedCommentId: string | null;
}

function shouldUseStandaloneMode(): boolean {
  const host = window.location.hostname;
  const params = new URLSearchParams(window.location.search);
  if (params.get('standalone') === '1') return true;
  if (window.location.protocol === 'file:') return true;
  if (host.endsWith('github.io')) return true;
  return false;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, val: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore private browsing quota issues
  }
}

/**
 * Deterministic Swiss Atelier community baseline for static GitHub Pages previews
 * (when no Express + Redis backend is attached). Live Reddit & local Express runs
 * use 100% live Redis data instead.
 */
function buildStandaloneCommunitySeed(dayKey: string): {
  distribution: CommunityDistribution;
  leaderboard: LeaderboardEntry[];
} {
  let hash = 2166136261;
  for (let i = 0; i < dayKey.length; i++) {
    hash ^= dayKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const jitter = (mod: number, salt: number) => ((hash >>> salt) % mod);

  const distribution: CommunityDistribution = {
    1: 2 + jitter(4, 0),
    2: 11 + jitter(7, 3),
    3: 34 + jitter(14, 6),
    4: 48 + jitter(16, 9),
    5: 29 + jitter(12, 12),
    6: 14 + jitter(8, 15),
    failed: 12 + jitter(7, 18),
  };

  const leaderboard: LeaderboardEntry[] = [
    { rank: 1, username: 'zurich_horologist', cracks: 2, timeMs: 19_400, rating: 'master' },
    { rank: 2, username: 'brass_tumbler', cracks: 3, timeMs: 24_800, rating: 'master' },
    { rank: 3, username: 'swiss_ledger', cracks: 3, timeMs: 31_200, rating: 'master' },
    { rank: 4, username: 'atelier_sixtyfour', cracks: 4, timeMs: 38_900, rating: 'clean' },
    { rank: 5, username: 'vault_inspector', cracks: 4, timeMs: 47_600, rating: 'clean' },
  ];

  return { distribution, leaderboard };
}

class StandaloneVaultClient {
  private readonly username = 'atelier_guest';

  private getTodayKey(): string {
    return getUtcDayKey(new Date());
  }

  private loadProfile(): SavedStandaloneProfile {
    return readJson<SavedStandaloneProfile>(`${STORAGE_PREFIX}:profile`, {
      streak: 0,
      bestStreak: 0,
      totalCracked: 0,
      lastCrackedDay: '',
    });
  }

  private loadDay(dayKey: string): SavedStandaloneDay {
    return readJson<SavedStandaloneDay>(`${STORAGE_PREFIX}:day:${dayKey}`, {
      status: 'playing',
      attempts: [],
      startedAtMs: null,
      completedAtMs: null,
      elapsedMs: 0,
      rating: null,
      sharedCommentId: null,
    });
  }

  private buildState(dayKey: string): VaultStateResponse {
    const todayKey = this.getTodayKey();
    const full = getDailyVault(dayKey);
    const publicVault = toPublicVault(full);
    const day = this.loadDay(dayKey);
    const profile = this.loadProfile();
    const isFinished = day.status === 'cracked' || day.status === 'sealed';

    const seed = buildStandaloneCommunitySeed(dayKey);
    const dist = { ...seed.distribution };
    let leaderboard = seed.leaderboard.map((e) => ({ ...e }));

    if (day.status === 'cracked') {
      const bucket = Math.min(6, Math.max(1, day.attempts.length)) as 1 | 2 | 3 | 4 | 5 | 6;
      dist[bucket] += 1;
      leaderboard.push({
        rank: 0,
        username: this.username,
        cracks: day.attempts.length,
        timeMs: day.elapsedMs,
        rating: classifyParRating(day.attempts.length, true).id,
      });
      leaderboard.sort((a, b) => (a.cracks !== b.cracks ? a.cracks - b.cracks : a.timeMs - b.timeMs));
      leaderboard = leaderboard.slice(0, 10).map((e, i) => ({ ...e, rank: i + 1 }));
    } else if (day.status === 'sealed') {
      dist.failed += 1;
    }

    const totalCracked = dist[1] + dist[2] + dist[3] + dist[4] + dist[5] + dist[6];
    const totalPlayed = totalCracked + dist.failed;
    const crackSum =
      dist[1] * 1 + dist[2] * 2 + dist[3] * 3 + dist[4] * 4 + dist[5] * 5 + dist[6] * 6;

    const myEntry = leaderboard.find((e) => e.username === this.username);
    const rank = myEntry ? myEntry.rank : null;
    const percentile =
      rank !== null && totalCracked > 1
        ? Math.max(0, Math.min(100, Math.round(((totalCracked - rank) / (totalCracked - 1)) * 100)))
        : rank !== null
          ? 100
          : null;

    const yesterdayKey = addUtcDays(todayKey, -1);
    const activeStreak =
      profile.lastCrackedDay === todayKey || profile.lastCrackedDay === yesterdayKey
        ? profile.streak
        : 0;

    const player: PlayerProgress = {
      username: this.username,
      status: day.status,
      attempts: day.attempts,
      startedAtMs: day.startedAtMs,
      completedAtMs: day.completedAtMs,
      elapsedMs: day.elapsedMs,
      rating: day.rating,
      streak: activeStreak,
      bestStreak: profile.bestStreak,
      totalCracked: profile.totalCracked,
      rank,
      percentile,
      sharedCommentId: day.sharedCommentId,
      revealedSecret: isFinished ? full.secret : null,
    };

    const shareText = isFinished
      ? buildSpoilerFreeShareGrid({
          vault: publicVault,
          attempts: day.attempts,
          cracked: day.status === 'cracked',
          elapsedMs: day.elapsedMs,
          streak: activeStreak,
        })
      : null;

    return {
      todayKey,
      vault: publicVault,
      player,
      community: {
        totalPlayed,
        totalCracked,
        crackRate: totalPlayed > 0 ? Math.round((totalCracked / totalPlayed) * 100) : 0,
        avgCracks: totalCracked > 0 ? Number((crackSum / totalCracked).toFixed(1)) : 0,
        distribution: dist,
      },
      leaderboard,
      shareText,
      practiceUnlocked: isFinished,
      isLocalDemo: true,
      subredditName: 'VaultDialGame',
    };
  }

  public async fetchState(): Promise<VaultStateResponse> {
    return this.buildState(this.getTodayKey());
  }

  public async startTimer(dayKey: string): Promise<void> {
    const day = this.loadDay(dayKey);
    if (!day.startedAtMs && day.status === 'playing') {
      day.startedAtMs = Date.now();
      writeJson(`${STORAGE_PREFIX}:day:${dayKey}`, day);
    }
  }

  public async submitCrack(
    dayKey: string,
    guess: Combo,
    clientElapsedMs: number
  ): Promise<CrackResponse> {
    const day = this.loadDay(dayKey);
    if (day.status !== 'playing') {
      return { ok: false, error: 'Today’s vault is already finalized' };
    }

    const full = getDailyVault(dayKey);
    const now = Date.now();
    if (!day.startedAtMs) day.startedAtMs = now;
    const feedback = evaluateAttempt(full.secret, guess);
    const plaqueCompliant = checkPlaqueConstraint(full.plaque.id, guess);
    const attempt: CrackAttempt = {
      guess: [...guess] as Combo,
      feedback,
      plaqueCompliant,
      timestampMs: now,
    };
    day.attempts.push(attempt);

    const isCracked = feedback.exact === 4;
    const isSealed = !isCracked && day.attempts.length >= MAX_CRACKS;

    if (isCracked || isSealed) {
      const elapsedMs = Math.max(1000, Math.round(clientElapsedMs || now - day.startedAtMs));
      day.status = isCracked ? 'cracked' : 'sealed';
      day.completedAtMs = now;
      day.elapsedMs = elapsedMs;
      day.rating = classifyParRating(day.attempts.length, isCracked).id;

      const profile = this.loadProfile();
      const yesterday = addUtcDays(dayKey, -1);
      if (isCracked) {
        const nextStreak =
          profile.lastCrackedDay === dayKey
            ? Math.max(1, profile.streak)
            : profile.lastCrackedDay === yesterday
              ? profile.streak + 1
              : 1;
        profile.streak = nextStreak;
        profile.bestStreak = Math.max(profile.bestStreak, nextStreak);
        profile.totalCracked += 1;
        profile.lastCrackedDay = dayKey;
      } else {
        profile.streak = 0;
      }
      writeJson(`${STORAGE_PREFIX}:profile`, profile);
    }

    writeJson(`${STORAGE_PREFIX}:day:${dayKey}`, day);
    return {
      ok: true,
      attempt,
      state: this.buildState(dayKey),
    };
  }

  public async postScoreComment(dayKey: string): Promise<ShareCommentResponse> {
    const day = this.loadDay(dayKey);
    if (day.status === 'playing') {
      return { ok: false, error: 'Finish today’s vault first' };
    }
    if (day.sharedCommentId) {
      return { ok: true, alreadyPosted: true, commentId: day.sharedCommentId };
    }
    const id = `t1_standalone_${dayKey.replace(/-/g, '')}`;
    day.sharedCommentId = id;
    writeJson(`${STORAGE_PREFIX}:day:${dayKey}`, day);
    return { ok: true, alreadyPosted: false, commentId: id };
  }
}

const standaloneClient = new StandaloneVaultClient();

let useStandalone = shouldUseStandaloneMode();

export const isStandaloneMode = useStandalone;

export async function fetchVaultState(): Promise<VaultStateResponse> {
  if (useStandalone) {
    return standaloneClient.fetchState();
  }
  try {
    const res = await fetch('/api/state', { credentials: 'same-origin' });
    if (!res.ok) {
      throw new Error(`State request failed (${res.status})`);
    }
    return (await res.json()) as VaultStateResponse;
  } catch {
    useStandalone = true;
    return standaloneClient.fetchState();
  }
}

export async function notifyVaultStart(dayKey: string): Promise<void> {
  if (useStandalone) {
    await standaloneClient.startTimer(dayKey);
    return;
  }
  try {
    const res = await fetch('/api/start', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dayKey }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch {
    useStandalone = true;
    await standaloneClient.startTimer(dayKey);
  }
}

export async function submitDailyCrack(
  dayKey: string,
  guess: Combo,
  clientElapsedMs: number
): Promise<CrackResponse> {
  if (useStandalone) {
    return standaloneClient.submitCrack(dayKey, guess, clientElapsedMs);
  }
  try {
    const res = await fetch('/api/crack', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dayKey, guess, clientElapsedMs }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as CrackResponse;
  } catch {
    useStandalone = true;
    return standaloneClient.submitCrack(dayKey, guess, clientElapsedMs);
  }
}

export async function postDailyScoreComment(dayKey: string): Promise<ShareCommentResponse> {
  if (useStandalone) {
    return standaloneClient.postScoreComment(dayKey);
  }
  try {
    const res = await fetch('/api/share-comment', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dayKey }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as ShareCommentResponse;
  } catch {
    return standaloneClient.postScoreComment(dayKey);
  }
}
