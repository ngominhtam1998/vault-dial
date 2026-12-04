export type SymbolId = 0 | 1 | 2 | 3 | 4 | 5;

export type Combo = [SymbolId, SymbolId, SymbolId, SymbolId];

export interface VaultSymbolMeta {
  id: SymbolId;
  key: 'diamond' | 'key' | 'crown' | 'gear' | 'anchor' | 'star';
  code: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  label: string;
  accent: string;
  enamel: string;
}

export type DifficultyTier = 'Atelier Standard' | 'Master Series' | 'Grand Vault';

export type PlaqueId =
  | 'exact_two_relics'
  | 'outer_dials_match'
  | 'all_four_distinct'
  | 'balanced_halves'
  | 'key_xor_crown'
  | 'left_has_gem_or_star'
  | 'exactly_one_pair'
  | 'no_adjacent_duplicates'
  | 'at_least_two_abc'
  | 'outer_dials_differ'
  | 'inner_dials_differ'
  | 'no_triple_symbol';

export interface BrassPlaque {
  id: PlaqueId;
  shortTitle: string;
  engraving: string;
  tier: DifficultyTier;
}

export interface DailyVaultSpec {
  dayKey: string;
  vaultNumber: number;
  tier: DifficultyTier;
  par: number;
  maxCracks: number;
  plaque: BrassPlaque;
  secret: Combo;
}

export interface PublicVaultSpec {
  dayKey: string;
  vaultNumber: number;
  tier: DifficultyTier;
  par: number;
  maxCracks: number;
  plaque: BrassPlaque;
}

export interface PinFeedback {
  exact: number;
  near: number;
  dead: number;
}

export interface CrackAttempt {
  guess: Combo;
  feedback: PinFeedback;
  plaqueCompliant: boolean;
  timestampMs: number;
}

export type ParRatingId = 'master' | 'clean' | 'heist' | 'sealed';

export interface ParRating {
  id: ParRatingId;
  title: string;
  subtitle: string;
  badgeColor: 'emerald' | 'brass' | 'amber' | 'crimson';
}

export interface CommunityDistribution {
  1: number;
  2: number;
  3: number;
  4: number;
  5: number;
  6: number;
  failed: number;
}

export interface CommunityStats {
  totalPlayed: number;
  totalCracked: number;
  crackRate: number;
  avgCracks: number;
  distribution: CommunityDistribution;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  cracks: number;
  timeMs: number;
  rating: ParRatingId;
}

export interface PlayerProgress {
  username: string;
  status: 'playing' | 'cracked' | 'sealed';
  attempts: CrackAttempt[];
  startedAtMs: number | null;
  completedAtMs: number | null;
  elapsedMs: number;
  rating: ParRatingId | null;
  streak: number;
  bestStreak: number;
  totalCracked: number;
  rank: number | null;
  percentile: number | null;
  sharedCommentId: string | null;
  revealedSecret: Combo | null;
}

export interface VaultStateResponse {
  todayKey: string;
  vault: PublicVaultSpec;
  player: PlayerProgress;
  community: CommunityStats;
  leaderboard: LeaderboardEntry[];
  shareText: string | null;
  practiceUnlocked: boolean;
  isLocalDemo: boolean;
  subredditName: string;
}

export interface CrackRequest {
  dayKey?: string;
  guess: number[];
  clientElapsedMs?: number;
}

export interface CrackResponse {
  ok: boolean;
  error?: string;
  attempt?: CrackAttempt;
  state?: VaultStateResponse;
}

export interface ShareCommentRequest {
  dayKey?: string;
}

export interface ShareCommentResponse {
  ok: boolean;
  commentId?: string;
  permalink?: string;
  alreadyPosted?: boolean;
  error?: string;
}
