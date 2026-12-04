import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addUtcDays,
  checkPlaqueConstraint,
  classifyParRating,
  comboToKey,
  evaluateAttempt,
  generatePracticeVault,
  getDailyVault,
  getVaultNumber,
  solveVaultDeterministically,
  VAULT_SYMBOLS,
} from '../src/shared/engine.ts';
import { buildSpoilerFreeShareGrid, formatPinRow } from '../src/shared/share.ts';
import type { Combo, CrackAttempt, PlaqueId } from '../src/shared/types.ts';

describe('VAULT DIAL — 365-Day Deterministic Engine & Mastermind Logic', () => {
  it('1. generates 365 unique daily secrets in 2026 with zero duplicates and 100% plaque compliance', () => {
    const seenSecrets = new Set<string>();
    let day = '2026-01-01';

    for (let i = 0; i < 365; i++) {
      const vault = getDailyVault(day);
      assert.equal(vault.vaultNumber, i + 1, `Vault number mismatch on ${day}`);
      assert.equal(vault.maxCracks, 6);
      assert.ok(
        checkPlaqueConstraint(vault.plaque.id, vault.secret),
        `Secret ${comboToKey(vault.secret)} violates plaque ${vault.plaque.id} on ${day}`
      );
      const key = comboToKey(vault.secret);
      assert.ok(!seenSecrets.has(key), `Duplicate secret ${key} found on ${day}`);
      seenSecrets.add(key);
      day = addUtcDays(day, 1);
    }

    assert.equal(seenSecrets.size, 365);
    assert.equal(getVaultNumber('2026-12-04'), 338);
  });

  it('2. proves every single one of the 365 daily vaults in 2026 is deterministically solvable within <= 6 cracks', () => {
    let day = '2026-01-01';
    let maxNeeded = 0;

    for (let i = 0; i < 365; i++) {
      const vault = getDailyVault(day);
      const result = solveVaultDeterministically(vault);
      assert.ok(
        result.solved && result.cracks <= 6,
        `Vault ${day} (${vault.plaque.id}) failed deterministic solvability: cracks=${result.cracks}`
      );
      if (result.cracks > maxNeeded) maxNeeded = result.cracks;
      day = addUtcDays(day, 1);
    }

    assert.ok(maxNeeded <= 6, `Expected maxNeeded <= 6, got ${maxNeeded}`);
  });

  it('3. handles leap year 2028 (366 days) deterministically with zero duplicates and stable repeats', () => {
    const seen = new Set<string>();
    let day = '2028-01-01';
    for (let i = 0; i < 366; i++) {
      const a = getDailyVault(day);
      const b = getDailyVault(day);
      assert.deepEqual(a, b, `Non-deterministic generation on ${day}`);
      assert.ok(checkPlaqueConstraint(a.plaque.id, a.secret));
      const key = comboToKey(a.secret);
      assert.ok(!seen.has(key), `Duplicate leap-year secret ${key} on ${day}`);
      seen.add(key);
      day = addUtcDays(day, 1);
    }
    assert.equal(seen.size, 366);
  });

  it('4. maintains weekly difficulty curve and avoids repeating identical plaques on consecutive days', () => {
    let prevPlaque: PlaqueId | null = null;
    const tiersSeen = new Set<string>();
    let day = '2026-01-01';

    for (let i = 0; i < 60; i++) {
      const vault = getDailyVault(day);
      tiersSeen.add(vault.tier);
      if (prevPlaque !== null) {
        assert.notEqual(
          vault.plaque.id,
          prevPlaque,
          `Consecutive identical plaque ${vault.plaque.id} on ${day}`
        );
      }
      prevPlaque = vault.plaque.id;
      day = addUtcDays(day, 1);
    }

    assert.equal(tiersSeen.size, 3);
    assert.ok(tiersSeen.has('Atelier Standard'));
    assert.ok(tiersSeen.has('Master Series'));
    assert.ok(tiersSeen.has('Grand Vault'));
  });

  it('5. evaluates Mastermind pin matching accurately across duplicate-symbol edge cases', () => {
    const cases: Array<{ secret: Combo; guess: Combo; exact: number; near: number; dead: number }> = [
      // Duplicate in secret & triple in guess: pos0 exact A, remaining secret {A,B,C}, remaining guess {B,A,A} => near 2 (A, B)
      { secret: [0, 0, 1, 2], guess: [0, 1, 0, 0], exact: 1, near: 2, dead: 1 },
      // Single A in secret vs quad A in guess => 1 exact, 0 near, 3 dead (never over-count!)
      { secret: [0, 1, 2, 3], guess: [0, 0, 0, 0], exact: 1, near: 0, dead: 3 },
      // Quad A in secret vs alternating A,B => 2 exact, 0 near, 2 dead
      { secret: [0, 0, 0, 0], guess: [0, 1, 0, 1], exact: 2, near: 0, dead: 2 },
      // Complete anagram => 0 exact, 4 near, 0 dead
      { secret: [0, 1, 2, 3], guess: [3, 2, 1, 0], exact: 0, near: 4, dead: 0 },
      // Full crack => 4 exact, 0 near, 0 dead
      { secret: [5, 4, 3, 2], guess: [5, 4, 3, 2], exact: 4, near: 0, dead: 0 },
      // Completely disjoint => 0 exact, 0 near, 4 dead
      { secret: [0, 1, 0, 1], guess: [2, 3, 4, 5], exact: 0, near: 0, dead: 4 },
      // Double pair swapped => 0 exact, 4 near, 0 dead
      { secret: [1, 1, 4, 4], guess: [4, 4, 1, 1], exact: 0, near: 4, dead: 0 },
    ];

    for (const tc of cases) {
      const fb = evaluateAttempt(tc.secret, tc.guess);
      assert.deepEqual(fb, { exact: tc.exact, near: tc.near, dead: tc.dead });
      assert.equal(fb.exact + fb.near + fb.dead, 4);
    }
  });

  it('6. verifies positive and negative cases for all 12 Brass Plaque constraints', () => {
    const vectors: Array<{ id: PlaqueId; pass: Combo; fail: Combo }> = [
      { id: 'exact_two_relics', pass: [1, 3, 0, 5], fail: [1, 3, 1, 0] },
      { id: 'outer_dials_match', pass: [2, 0, 4, 2], fail: [2, 0, 4, 3] },
      { id: 'all_four_distinct', pass: [0, 2, 4, 5], fail: [0, 2, 2, 5] },
      { id: 'balanced_halves', pass: [0, 1, 2, 3], fail: [0, 1, 1, 3] },
      { id: 'key_xor_crown', pass: [1, 0, 4, 5], fail: [1, 2, 4, 5] },
      { id: 'left_has_gem_or_star', pass: [3, 5, 1, 2], fail: [1, 2, 0, 5] },
      { id: 'exactly_one_pair', pass: [0, 1, 0, 4], fail: [0, 1, 2, 3] },
      { id: 'no_adjacent_duplicates', pass: [0, 1, 0, 1], fail: [0, 1, 1, 2] },
      { id: 'at_least_two_abc', pass: [0, 2, 4, 5], fail: [0, 3, 4, 5] },
      { id: 'outer_dials_differ', pass: [0, 1, 1, 5], fail: [4, 1, 2, 4] },
      { id: 'inner_dials_differ', pass: [0, 1, 2, 0], fail: [0, 3, 3, 5] },
      { id: 'no_triple_symbol', pass: [2, 2, 4, 4], fail: [2, 2, 2, 4] },
    ];

    for (const v of vectors) {
      assert.equal(checkPlaqueConstraint(v.id, v.pass), true, `Expected ${v.id} to pass`);
      assert.equal(checkPlaqueConstraint(v.id, v.fail), false, `Expected ${v.id} to fail`);
    }
  });

  it('7. classifies Par Ratings accurately across Master, Clean, Heist, and Sealed outcomes', () => {
    assert.equal(classifyParRating(1, true).id, 'master');
    assert.equal(classifyParRating(3, true).id, 'master');
    assert.equal(classifyParRating(4, true).id, 'clean');
    assert.equal(classifyParRating(5, true).id, 'clean');
    assert.equal(classifyParRating(6, true).id, 'heist');
    assert.equal(classifyParRating(6, false).id, 'sealed');
  });

  it('8. formats spoiler-free share grids without leaking any secret symbol names or letters', () => {
    const vault = getDailyVault('2026-12-04');
    const attempts: CrackAttempt[] = [
      { guess: [0, 1, 2, 3], feedback: { exact: 1, near: 1, dead: 2 }, plaqueCompliant: true, timestampMs: 1000 },
      { guess: [0, 2, 1, 4], feedback: { exact: 2, near: 1, dead: 1 }, plaqueCompliant: true, timestampMs: 2000 },
      { guess: vault.secret, feedback: { exact: 4, near: 0, dead: 0 }, plaqueCompliant: true, timestampMs: 3000 },
    ];

    const grid = buildSpoilerFreeShareGrid({
      vault,
      attempts,
      cracked: true,
      elapsedMs: 28_000,
      streak: 5,
    });

    assert.match(grid, /🔐 VAULT DIAL #338 · Cracked in 3\/6 \(28s\)/);
    assert.match(grid, /🔥 5-day streak/);
    assert.ok(grid.includes(formatPinRow(1, 1, 2)));
    assert.ok(grid.includes(formatPinRow(4, 0, 0)));

    // Verify no secret symbol label leaked into the share grid
    for (const sym of VAULT_SYMBOLS) {
      assert.ok(
        !grid.includes(`(${sym.code})`),
        `Share grid leaked symbol code (${sym.code})`
      );
    }
  });

  it('9. generates valid plaque-compliant Practice Endless vaults deterministically from seed', () => {
    for (let i = 0; i < 25; i++) {
      const pv = generatePracticeVault(`seed-round-${i}`);
      assert.equal(pv.maxCracks, 6);
      assert.ok(checkPlaqueConstraint(pv.plaque.id, pv.secret));
    }
  });
});
