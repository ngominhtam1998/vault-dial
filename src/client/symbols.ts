import { VAULT_SYMBOLS } from '../shared/engine.ts';
import type { SymbolId } from '../shared/types.ts';

const SYMBOL_PATHS: Record<SymbolId, string> = {
  // 0: Diamond (A) — faceted Swiss gemstone
  0: `<polygon points="24,5 41,19 24,43 7,19" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
      <polyline points="7,19 41,19" stroke="currentColor" stroke-width="2.2"/>
      <polyline points="16,19 24,5 32,19 24,43 16,19" fill="none" stroke="currentColor" stroke-width="2"/>`,

  // 1: Key (B) — vintage Swiss bank vault key
  1: `<circle cx="16" cy="24" r="8.5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2.6"/>
      <circle cx="16" cy="24" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/>
      <path d="M24.5 24 H42 M35 24 V32 M40 24 V30" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>`,

  // 2: Crown (C) — sovereign bank crest
  2: `<path d="M7 34 L10 15 L18.5 23 L24 11 L29.5 23 L38 15 L41 34 Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
      <rect x="8" y="36" width="32" height="4.5" rx="2" fill="currentColor"/>
      <circle cx="24" cy="9" r="2.2" fill="currentColor"/>`,

  // 3: Gear (D) — precision horological watch gear
  3: `<path d="M21 5 H27 L28.4 10.2 A14.2 14.2 0 0 1 32.8 12 L37.5 9.3 L41.7 13.5 L39 18.2 A14.2 14.2 0 0 1 40.8 22.6 L46 24 V30 L40.8 31.4 A14.2 14.2 0 0 1 39 35.8 L41.7 40.5 L37.5 44.7 L32.8 42 A14.2 14.2 0 0 1 28.4 43.8 L27 49 H21 L19.6 43.8 A14.2 14.2 0 0 1 15.2 42 L10.5 44.7 L6.3 40.5 L9 35.8 A14.2 14.2 0 0 1 7.2 31.4 L2 30 V24 L7.2 22.6 A14.2 14.2 0 0 1 9 18.2 L6.3 13.5 L10.5 9.3 L15.2 12 A14.2 14.2 0 0 1 19.6 10.2 Z" transform="translate(0,-3) scale(0.92) translate(2,2)" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"/>
      <circle cx="24" cy="24" r="6.5" fill="none" stroke="currentColor" stroke-width="2.6"/>`,

  // 4: Anchor (E) — bullion maritime anchor
  4: `<circle cx="24" cy="11" r="4" fill="none" stroke="currentColor" stroke-width="2.6"/>
      <line x1="24" y1="15" x2="24" y2="39" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>
      <line x1="15" y1="21" x2="33" y2="21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M10 29 C10 38 17 41 24 41 C31 41 38 38 38 29" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>
      <polyline points="7,31 10,27 14,30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="41,31 38,27 34,30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,

  // 5: Star (F) — compass rose star
  5: `<polygon points="24,5 29.2,17.2 42.5,18.2 32.3,26.8 35.5,40 24,32.8 12.5,40 15.7,26.8 5.5,18.2 18.8,17.2" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="24" cy="24" r="3" fill="currentColor"/>`,
};

export function renderSymbolSvg(symbolId: SymbolId, size = 34): string {
  const meta = VAULT_SYMBOLS[symbolId]!;
  return `<svg class="sym-svg" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true" style="color:${meta.accent}">${SYMBOL_PATHS[symbolId]}</svg>`;
}

export function renderSplashVaultEmblem(): string {
  const ticks: string[] = [];
  for (let i = 0; i < 36; i++) {
    const angle = i * 10;
    const major = i % 6 === 0;
    const r1 = major ? 54 : 58;
    const r2 = 63;
    const rad = (angle * Math.PI) / 180;
    const x1 = (72 + Math.cos(rad) * r1).toFixed(1);
    const y1 = (72 + Math.sin(rad) * r1).toFixed(1);
    const x2 = (72 + Math.cos(rad) * r2).toFixed(1);
    const y2 = (72 + Math.sin(rad) * r2).toFixed(1);
    ticks.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${major ? '#F6EFE2' : '#D4A359'}" stroke-opacity="${major ? '0.92' : '0.45'}" stroke-width="${major ? '2.2' : '1.2'}" stroke-linecap="round"/>`
    );
  }

  return `<svg class="splash-emblem-svg" viewBox="0 0 144 144" width="124" height="124" role="img" aria-label="Swiss Brass Vault Combination Dial">
    <defs>
      <radialGradient id="brassBezel" cx="38%" cy="32%" r="68%">
        <stop offset="0%" stop-color="#F6D99C"/>
        <stop offset="48%" stop-color="#D4A359"/>
        <stop offset="100%" stop-color="#764F1D"/>
      </radialGradient>
      <radialGradient id="velvetCore" cx="50%" cy="42%" r="60%">
        <stop offset="0%" stop-color="#2D221D"/>
        <stop offset="100%" stop-color="#140E0C"/>
      </radialGradient>
    </defs>
    <!-- Outer knurled safe flange -->
    <circle cx="72" cy="72" r="69" fill="#181210" stroke="url(#brassBezel)" stroke-width="4"/>
    <circle cx="72" cy="72" r="64" fill="url(#velvetCore)" stroke="#D4A359" stroke-opacity="0.3" stroke-width="1"/>
    ${ticks.join('')}
    <!-- Top brass index notch -->
    <polygon points="72,11 67,4 77,4" fill="#F0CE8C"/>
    <!-- Inner rotating tumbler wheel -->
    <g class="emblem-rotor">
      <circle cx="72" cy="72" r="44" fill="#1F1714" stroke="url(#brassBezel)" stroke-width="3.4"/>
      <line x1="72" y1="30" x2="72" y2="114" stroke="#EBC986" stroke-width="4.2" stroke-linecap="round"/>
      <line x1="30" y1="72" x2="114" y2="72" stroke="#EBC986" stroke-width="4.2" stroke-linecap="round"/>
      <circle cx="72" cy="34" r="3.4" fill="#F6EFE2"/>
      <circle cx="110" cy="72" r="3.4" fill="#F6EFE2"/>
      <circle cx="72" cy="110" r="3.4" fill="#F6EFE2"/>
      <circle cx="34" cy="72" r="3.4" fill="#F6EFE2"/>
      <circle cx="72" cy="72" r="21" fill="url(#brassBezel)" stroke="#1A1412" stroke-width="2.5"/>
      <circle cx="72" cy="72" r="11" fill="#1A1412" stroke="#F6EFE2" stroke-opacity="0.45" stroke-width="1.2"/>
      <circle cx="72" cy="72" r="4.5" fill="#22C55E"/>
    </g>
    <!-- 4 corner rivets -->
    <circle cx="24" cy="24" r="2.8" fill="#D4A359"/>
    <circle cx="120" cy="24" r="2.8" fill="#D4A359"/>
    <circle cx="24" cy="120" r="2.8" fill="#D4A359"/>
    <circle cx="120" cy="120" r="2.8" fill="#D4A359"/>
  </svg>`;
}
