import { classifyParRating, formatDurationSeconds } from './engine.ts';
import type { CrackAttempt, PublicVaultSpec } from './types.ts';

export function formatPinRow(exact: number, near: number, dead: number): string {
  return '🟢'.repeat(exact) + '🟡'.repeat(near) + '⚫'.repeat(dead);
}

/**
 * Generates a 100% spoiler-free Reddit comment scorecard.
 * Contains ONLY vault number, plaque short title, attempt count, elapsed time,
 * rating badge, and canonical pin emoji rows — NEVER symbol letters or names!
 */
export function buildSpoilerFreeShareGrid(params: {
  vault: PublicVaultSpec;
  attempts: CrackAttempt[];
  cracked: boolean;
  elapsedMs: number;
  streak?: number;
}): string {
  const { vault, attempts, cracked, elapsedMs, streak = 0 } = params;
  const vaultNum = String(vault.vaultNumber).padStart(3, '0');
  const timeLabel = formatDurationSeconds(elapsedMs);
  const rating = classifyParRating(attempts.length, cracked);
  const outcome = cracked
    ? `Cracked in ${attempts.length}/${vault.maxCracks} (${timeLabel})`
    : `Vault Sealed X/${vault.maxCracks} (${timeLabel})`;

  const pinRows = attempts.map((a) =>
    formatPinRow(a.feedback.exact, a.feedback.near, a.feedback.dead)
  );

  const streakPart = streak >= 2 ? ` · 🔥 ${streak}-day streak` : '';
  const header = `🔐 VAULT DIAL #${vaultNum} · ${outcome}`;
  const sub = `Plaque: ${vault.plaque.shortTitle} · ${rating.title}${streakPart}`;

  return [header, sub, ...pinRows].join('\n');
}
