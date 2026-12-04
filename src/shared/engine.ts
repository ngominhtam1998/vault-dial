import type {
  BrassPlaque,
  Combo,
  DailyVaultSpec,
  DifficultyTier,
  ParRating,
  PinFeedback,
  PlaqueId,
  PublicVaultSpec,
  SymbolId,
  VaultSymbolMeta,
} from './types.ts';

export const MAX_CRACKS = 6;
export const PAR_CRACKS = 4;
export const EPOCH_UTC_MS = Date.UTC(2026, 0, 1); // 2026-01-01 = Vault #001

export const VAULT_SYMBOLS: readonly VaultSymbolMeta[] = [
  { id: 0, key: 'diamond', code: 'A', label: 'Diamond', accent: '#38BDF8', enamel: '#102A3A' },
  { id: 1, key: 'key', code: 'B', label: 'Key', accent: '#FACC15', enamel: '#33280E' },
  { id: 2, key: 'crown', code: 'C', label: 'Crown', accent: '#FB7185', enamel: '#38151E' },
  { id: 3, key: 'gear', code: 'D', label: 'Gear', accent: '#FB923C', enamel: '#361E10' },
  { id: 4, key: 'anchor', code: 'E', label: 'Anchor', accent: '#2DD4BF', enamel: '#0F2E2A' },
  { id: 5, key: 'star', code: 'F', label: 'Star', accent: '#C084FC', enamel: '#2A183B' },
] as const;

interface PlaqueDefinition extends BrassPlaque {
  check: (combo: Combo) => boolean;
}

const PLAQUE_DEFS: readonly PlaqueDefinition[] = [
  {
    id: 'exact_two_relics',
    shortTitle: 'Two Mechanical Relics',
    engraving: 'Exactly 2 mechanical relics (Key B or Gear D)',
    tier: 'Atelier Standard',
    check: (c) => c.filter((s) => s === 1 || s === 3).length === 2,
  },
  {
    id: 'outer_dials_match',
    shortTitle: 'Mirrored Outer Locks',
    engraving: 'Dial I & Dial IV lock to the same symbol',
    tier: 'Atelier Standard',
    check: (c) => c[0] === c[3],
  },
  {
    id: 'all_four_distinct',
    shortTitle: 'Four Unique Tumblers',
    engraving: 'All 4 dials display distinct symbols (no repeats)',
    tier: 'Atelier Standard',
    check: (c) => new Set(c).size === 4,
  },
  {
    id: 'balanced_halves',
    shortTitle: 'Split Vault Halves',
    engraving: 'No symbol repeats across Left (I–II) & Right (III–IV)',
    tier: 'Master Series',
    check: (c) => c[0] !== c[2] && c[0] !== c[3] && c[1] !== c[2] && c[1] !== c[3],
  },
  {
    id: 'key_xor_crown',
    shortTitle: 'Key or Crown Exclusive',
    engraving: 'Contains Key (B) or Crown (C), never both',
    tier: 'Master Series',
    check: (c) => {
      const hasKey = c.includes(1);
      const hasCrown = c.includes(2);
      return hasKey !== hasCrown;
    },
  },
  {
    id: 'left_has_gem_or_star',
    shortTitle: 'Left Celestial Seal',
    engraving: 'Left half (I–II) holds Diamond (A) or Star (F)',
    tier: 'Master Series',
    check: (c) => c[0] === 0 || c[0] === 5 || c[1] === 0 || c[1] === 5,
  },
  {
    id: 'exactly_one_pair',
    shortTitle: 'Single Twin Symbol',
    engraving: 'Exactly 3 unique symbols (one symbol repeats once)',
    tier: 'Master Series',
    check: (c) => new Set(c).size === 3,
  },
  {
    id: 'no_adjacent_duplicates',
    shortTitle: 'Staggered Tumblers',
    engraving: 'No two adjacent dials share the same symbol',
    tier: 'Grand Vault',
    check: (c) => c[0] !== c[1] && c[1] !== c[2] && c[2] !== c[3],
  },
  {
    id: 'at_least_two_abc',
    shortTitle: 'Top Brass Majority',
    engraving: 'At least 2 symbols from Top Brass (A · B · C)',
    tier: 'Grand Vault',
    check: (c) => c.filter((s) => s <= 2).length >= 2,
  },
  {
    id: 'outer_dials_differ',
    shortTitle: 'Opposing Outer Locks',
    engraving: 'Dial I & Dial IV must be different symbols',
    tier: 'Grand Vault',
    check: (c) => c[0] !== c[3],
  },
  {
    id: 'inner_dials_differ',
    shortTitle: 'Split Core Tumblers',
    engraving: 'Center dials (II & III) must be different symbols',
    tier: 'Grand Vault',
    check: (c) => c[1] !== c[2],
  },
  {
    id: 'no_triple_symbol',
    shortTitle: 'Double-Cap Lock',
    engraving: 'No symbol appears 3 or more times',
    tier: 'Grand Vault',
    check: (c) => {
      const counts = [0, 0, 0, 0, 0, 0];
      for (const s of c) counts[s]!++;
      return Math.max(...counts) <= 2;
    },
  },
];

const PLAQUE_MAP = new Map<PlaqueId, PlaqueDefinition>(PLAQUE_DEFS.map((p) => [p.id, p]));

const ALL_COMBOS: readonly Combo[] = (() => {
  const out: Combo[] = [];
  for (let a = 0 as SymbolId; a < 6; a = (a + 1) as SymbolId) {
    for (let b = 0 as SymbolId; b < 6; b = (b + 1) as SymbolId) {
      for (let c = 0 as SymbolId; c < 6; c = (c + 1) as SymbolId) {
        for (let d = 0 as SymbolId; d < 6; d = (d + 1) as SymbolId) {
          out.push([a, b, c, d]);
        }
      }
    }
  }
  return out;
})();

const PLAQUE_VALID_COMBOS = new Map<PlaqueId, Combo[]>(
  PLAQUE_DEFS.map((p) => [p.id, ALL_COMBOS.filter((combo) => p.check(combo))])
);

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function comboToKey(combo: Combo): string {
  return `${combo[0]}${combo[1]}${combo[2]}${combo[3]}`;
}

export function isValidCombo(raw: unknown): raw is Combo {
  if (!Array.isArray(raw) || raw.length !== 4) return false;
  return raw.every((v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 5);
}

export function isValidDayKey(dayKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return false;
  const [yStr, mStr, dStr] = dayKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getUtcDayKey(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addUtcDays(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return getUtcDayKey(dt);
}

export function getVaultNumber(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  const ms = Date.UTC(y!, m! - 1, d!);
  const diffDays = Math.floor((ms - EPOCH_UTC_MS) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

export function checkPlaqueConstraint(plaqueId: PlaqueId, combo: Combo): boolean {
  const def = PLAQUE_MAP.get(plaqueId);
  if (!def) return false;
  return def.check(combo);
}

export function evaluateAttempt(secret: Combo, guess: Combo): PinFeedback {
  let exact = 0;
  const secretRemainder = [0, 0, 0, 0, 0, 0];
  const guessRemainder = [0, 0, 0, 0, 0, 0];

  for (let i = 0; i < 4; i++) {
    const s = secret[i]!;
    const g = guess[i]!;
    if (s === g) {
      exact++;
    } else {
      secretRemainder[s]!++;
      guessRemainder[g]!++;
    }
  }

  let near = 0;
  for (let sym = 0; sym < 6; sym++) {
    near += Math.min(secretRemainder[sym]!, guessRemainder[sym]!);
  }

  return {
    exact,
    near,
    dead: 4 - exact - near,
  };
}

export function classifyParRating(cracks: number, cracked: boolean): ParRating {
  if (!cracked) {
    return {
      id: 'sealed',
      title: 'Vault Sealed',
      subtitle: 'Alarm tripped after 6 cracks',
      badgeColor: 'crimson',
    };
  }
  if (cracks <= 3) {
    return {
      id: 'master',
      title: 'Master Safecracker',
      subtitle: `Cracked in ${cracks} ${cracks === 1 ? 'pull' : 'pulls'} (≤ 3 Par Elite)`,
      badgeColor: 'emerald',
    };
  }
  if (cracks <= 5) {
    return {
      id: 'clean',
      title: 'Clean Crack',
      subtitle: `Opened cleanly in ${cracks} pulls`,
      badgeColor: 'brass',
    };
  }
  return {
    id: 'heist',
    title: 'Last-Second Heist',
    subtitle: 'Cracked on the final tumbler pull (6/6)',
    badgeColor: 'amber',
  };
}

function tierForDayOfWeek(utcDay: number): DifficultyTier {
  // 1=Mon, 2=Tue => Atelier Standard | 3=Wed, 4=Thu => Master Series | 5=Fri, 6=Sat, 0=Sun => Grand Vault
  if (utcDay === 1 || utcDay === 2) return 'Atelier Standard';
  if (utcDay === 3 || utcDay === 4) return 'Master Series';
  return 'Grand Vault';
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

const yearScheduleCache = new Map<number, Map<string, DailyVaultSpec>>();

function buildYearSchedule(year: number): Map<string, DailyVaultSpec> {
  const cached = yearScheduleCache.get(year);
  if (cached) return cached;

  const totalDays = isLeapYear(year) ? 366 : 365;
  const rng = mulberry32(fnv1a32(`VAULT_DIAL_SWISS_SCHEDULE_V1::${year}`));
  const usedSecrets = new Set<string>();
  const schedule = new Map<string, DailyVaultSpec>();

  const plaquesByTier: Record<DifficultyTier, PlaqueDefinition[]> = {
    'Atelier Standard': PLAQUE_DEFS.filter((p) => p.tier === 'Atelier Standard'),
    'Master Series': PLAQUE_DEFS.filter((p) => p.tier === 'Master Series'),
    'Grand Vault': PLAQUE_DEFS.filter((p) => p.tier === 'Grand Vault'),
  };

  let prevPlaqueId: PlaqueId | null = null;

  for (let dayIdx = 0; dayIdx < totalDays; dayIdx++) {
    const dt = new Date(Date.UTC(year, 0, 1 + dayIdx));
    const dayKey = getUtcDayKey(dt);
    const tier = tierForDayOfWeek(dt.getUTCDay());
    const tierPlaques = plaquesByTier[tier];

    // Rotate plaques cleanly so consecutive days never repeat the exact same rule
    const eligiblePlaques = tierPlaques.filter((p) => p.id !== prevPlaqueId);
    const orderedPlaques = eligiblePlaques.length > 0 ? eligiblePlaques : tierPlaques;
    const startIdx = Math.floor(rng() * orderedPlaques.length);

    let chosenPlaque = orderedPlaques[startIdx]!;
    let chosenSecret: Combo | null = null;

    for (let offset = 0; offset < orderedPlaques.length; offset++) {
      const candidatePlaque = orderedPlaques[(startIdx + offset) % orderedPlaques.length]!;
      const pool = PLAQUE_VALID_COMBOS.get(candidatePlaque.id) ?? [];
      const unused = pool.filter((combo) => !usedSecrets.has(comboToKey(combo)));
      if (unused.length > 0) {
        chosenPlaque = candidatePlaque;
        const pickIdx = Math.floor(rng() * unused.length);
        chosenSecret = [...unused[pickIdx]!] as Combo;
        break;
      }
    }

    if (!chosenSecret) {
      // Mathematical safety net across all plaques (never reached for 366 <= 1296)
      for (const fallbackPlaque of PLAQUE_DEFS) {
        const pool = PLAQUE_VALID_COMBOS.get(fallbackPlaque.id) ?? [];
        const unused = pool.filter((combo) => !usedSecrets.has(comboToKey(combo)));
        if (unused.length > 0) {
          chosenPlaque = fallbackPlaque;
          chosenSecret = [...unused[0]!] as Combo;
          break;
        }
      }
    }

    if (!chosenSecret) {
      throw new Error(`Unable to schedule unique vault for ${dayKey}`);
    }

    usedSecrets.add(comboToKey(chosenSecret));
    prevPlaqueId = chosenPlaque.id;

    schedule.set(dayKey, {
      dayKey,
      vaultNumber: getVaultNumber(dayKey),
      tier: chosenPlaque.tier,
      par: PAR_CRACKS,
      maxCracks: MAX_CRACKS,
      plaque: {
        id: chosenPlaque.id,
        shortTitle: chosenPlaque.shortTitle,
        engraving: chosenPlaque.engraving,
        tier: chosenPlaque.tier,
      },
      secret: chosenSecret,
    });
  }

  yearScheduleCache.set(year, schedule);
  return schedule;
}

export function getDailyVault(dayKey: string): DailyVaultSpec {
  if (!isValidDayKey(dayKey)) {
    throw new Error(`Invalid UTC day key: ${dayKey}`);
  }
  const year = Number(dayKey.slice(0, 4));
  const schedule = buildYearSchedule(year);
  const spec = schedule.get(dayKey);
  if (!spec) {
    throw new Error(`No vault scheduled for ${dayKey}`);
  }
  return {
    ...spec,
    plaque: { ...spec.plaque },
    secret: [...spec.secret] as Combo,
  };
}

export function toPublicVault(spec: DailyVaultSpec): PublicVaultSpec {
  return {
    dayKey: spec.dayKey,
    vaultNumber: spec.vaultNumber,
    tier: spec.tier,
    par: spec.par,
    maxCracks: spec.maxCracks,
    plaque: { ...spec.plaque },
  };
}

export function generatePracticeVault(seedInput: string): DailyVaultSpec {
  const rng = mulberry32(fnv1a32(`VAULT_DIAL_PRACTICE::${seedInput}`));
  const plaqueDef = PLAQUE_DEFS[Math.floor(rng() * PLAQUE_DEFS.length)]!;
  const pool = PLAQUE_VALID_COMBOS.get(plaqueDef.id)!;
  const secret = [...pool[Math.floor(rng() * pool.length)]!] as Combo;

  return {
    dayKey: `practice-${seedInput}`,
    vaultNumber: 0,
    tier: plaqueDef.tier,
    par: PAR_CRACKS,
    maxCracks: MAX_CRACKS,
    plaque: {
      id: plaqueDef.id,
      shortTitle: plaqueDef.shortTitle,
      engraving: plaqueDef.engraving,
      tier: plaqueDef.tier,
    },
    secret,
  };
}

/**
 * Deterministic deduction solver (information-filtering + consistency search)
 * used by the 365-day test suite to mathematically verify every daily vault
 * is solvable within <= 6 cracks.
 */
export function solveVaultDeterministically(spec: DailyVaultSpec): {
  solved: boolean;
  cracks: number;
  guesses: Combo[];
} {
  let candidates = (PLAQUE_VALID_COMBOS.get(spec.plaque.id) ?? []).slice();
  const guesses: Combo[] = [];

  for (let step = 0; step < spec.maxCracks; step++) {
    let guess: Combo;
    if (step === 0) {
      // Classic strong opener [A, A, B, C] (or first candidate if narrowed heavily)
      guess = candidates.length <= 25 ? candidates[0]! : [0, 0, 1, 2];
    } else if (candidates.length <= 2) {
      guess = candidates[0]!;
    } else {
      // Pick candidate maximizing worst-case partition reduction (mini-Knuth over candidate set)
      const probeSet = candidates.length <= 80 ? candidates : candidates.filter((_, idx) => idx % Math.ceil(candidates.length / 64) === 0);
      let bestGuess = candidates[0]!;
      let bestWorstBucket = Infinity;

      for (const probe of probeSet) {
        const buckets = new Map<number, number>();
        let worst = 0;
        for (const cand of candidates) {
          const fb = evaluateAttempt(cand, probe);
          const key = fb.exact * 10 + fb.near;
          const next = (buckets.get(key) ?? 0) + 1;
          buckets.set(key, next);
          if (next > worst) worst = next;
          if (worst >= bestWorstBucket) break;
        }
        if (worst < bestWorstBucket) {
          bestWorstBucket = worst;
          bestGuess = probe;
        }
      }
      guess = bestGuess;
    }

    guesses.push(guess);
    const fb = evaluateAttempt(spec.secret, guess);
    if (fb.exact === 4) {
      return { solved: true, cracks: step + 1, guesses };
    }

    candidates = candidates.filter((cand) => {
      const sim = evaluateAttempt(cand, guess);
      return sim.exact === fb.exact && sim.near === fb.near;
    });
  }

  return { solved: false, cracks: spec.maxCracks, guesses };
}

export function formatDurationSeconds(ms: number): string {
  const secs = Math.max(1, Math.round(ms / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}m ${String(rem).padStart(2, '0')}s`;
}

export function formatClockTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
