export interface VaultStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<unknown>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, values: Record<string, string>): Promise<unknown>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zRange(
    key: string,
    start: number,
    stop: number
  ): Promise<Array<{ member: string; score: number }>>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
}

/**
 * Deterministic in-memory Redis-compatible store used for unit tests
 * and local Express development without external Redis dependencies.
 */
export class MemoryVaultStore implements VaultStore {
  private readonly strings = new Map<string, string>();
  private readonly hashes = new Map<string, Map<string, string>>();
  private readonly zsets = new Map<string, Map<string, number>>();

  async get(key: string): Promise<string | undefined> {
    return this.strings.get(key);
  }

  async set(key: string, value: string): Promise<void> {
    this.strings.set(key, value);
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    const hash = this.hashes.get(key);
    if (!hash) return {};
    return Object.fromEntries(hash.entries());
  }

  async hSet(key: string, values: Record<string, string>): Promise<void> {
    let hash = this.hashes.get(key);
    if (!hash) {
      hash = new Map<string, string>();
      this.hashes.set(key, hash);
    }
    for (const [field, val] of Object.entries(values)) {
      hash.set(field, String(val));
    }
  }

  async hIncrBy(key: string, field: string, value: number): Promise<number> {
    let hash = this.hashes.get(key);
    if (!hash) {
      hash = new Map<string, string>();
      this.hashes.set(key, hash);
    }
    const prev = Number(hash.get(field) ?? 0);
    const next = prev + value;
    hash.set(field, String(next));
    return next;
  }

  async zAdd(key: string, entry: { member: string; score: number }): Promise<void> {
    let set = this.zsets.get(key);
    if (!set) {
      set = new Map<string, number>();
      this.zsets.set(key, set);
    }
    set.set(entry.member, entry.score);
  }

  private sortedEntries(key: string): Array<{ member: string; score: number }> {
    const set = this.zsets.get(key);
    if (!set) return [];
    return [...set.entries()]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => (a.score !== b.score ? a.score - b.score : a.member.localeCompare(b.member)));
  }

  async zRange(
    key: string,
    start: number,
    stop: number
  ): Promise<Array<{ member: string; score: number }>> {
    const sorted = this.sortedEntries(key);
    const end = stop < 0 ? sorted.length + stop + 1 : stop + 1;
    return sorted.slice(Math.max(0, start), Math.min(sorted.length, end));
  }

  async zRank(key: string, member: string): Promise<number | undefined> {
    const sorted = this.sortedEntries(key);
    const idx = sorted.findIndex((entry) => entry.member === member);
    return idx >= 0 ? idx : undefined;
  }

  async zCard(key: string): Promise<number> {
    return this.zsets.get(key)?.size ?? 0;
  }
}
