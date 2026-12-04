import {
  checkPlaqueConstraint,
  classifyParRating,
  evaluateAttempt,
  formatClockTimer,
  formatDurationSeconds,
  generatePracticeVault,
  MAX_CRACKS,
  VAULT_SYMBOLS,
} from '../shared/engine.ts';
import type {
  Combo,
  CrackAttempt,
  DailyVaultSpec,
  SymbolId,
  VaultStateResponse,
} from '../shared/types.ts';
import {
  fetchVaultState,
  notifyVaultStart,
  postDailyScoreComment,
  submitDailyCrack,
} from './api.ts';
import {
  ensureCommentConsent,
  isExpandedWebView,
  isInsideRedditWebView,
  notifyVaultToast,
  requestVaultExpanded,
  shareScorecard,
  toggleExpandedMode,
} from './bridge.ts';
import { vaultAudio } from './sound.ts';
import { renderSplashVaultEmblem, renderSymbolSvg } from './symbols.ts';

const ROMAN_DIALS = ['I', 'II', 'III', 'IV'] as const;

interface PracticeSession {
  round: number;
  spec: DailyVaultSpec;
  attempts: CrackAttempt[];
  status: 'playing' | 'cracked' | 'sealed';
  startedAtMs: number;
  elapsedMs: number;
}

class VaultDialController {
  private dailyState: VaultStateResponse | null = null;
  private mode: 'daily' | 'practice' = 'daily';
  private practice: PracticeSession | null = null;
  private practiceCount = 0;

  private activeDial: 0 | 1 | 2 | 3 = 0;
  private dialCombo: Combo = [0, 1, 2, 3];
  private isSubmitting = false;
  private localStartMs: number | null = null;
  private timerHandle: number | null = null;
  private freshRowIdx = -1;

  // DOM References
  private readonly splashView = document.getElementById('splash-view')!;
  private readonly deskView = document.getElementById('desk-view')!;
  private readonly splashVaultNum = document.getElementById('splash-vault-num')!;
  private readonly splashTier = document.getElementById('splash-tier')!;
  private readonly splashEmblem = document.getElementById('splash-emblem')!;
  private readonly splashPlaqueText = document.getElementById('splash-plaque-text')!;
  private readonly splashCrackRate = document.getElementById('splash-crack-rate')!;
  private readonly splashPlayed = document.getElementById('splash-played')!;
  private readonly splashAvg = document.getElementById('splash-avg')!;
  private readonly splashCtaBtn = document.getElementById('splash-cta-btn') as HTMLButtonElement;

  private readonly backSplashBtn = document.getElementById('back-splash-btn')!;
  private readonly deskTitle = document.getElementById('desk-title')!;
  private readonly deskTier = document.getElementById('desk-tier')!;
  private readonly modeSwitchBtn = document.getElementById('mode-switch-btn') as HTMLButtonElement;
  private readonly deskTimer = document.getElementById('desk-timer')!;
  private readonly deskStreak = document.getElementById('desk-streak')!;
  private readonly receiptOpenBtn = document.getElementById('receipt-open-btn') as HTMLButtonElement;
  private readonly muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
  private readonly helpBtn = document.getElementById('help-btn') as HTMLButtonElement;
  private readonly expandBtn = document.getElementById('expand-btn') as HTMLButtonElement;

  private readonly deskPlaqueRule = document.getElementById('desk-plaque-rule')!;
  private readonly plaqueLamp = document.getElementById('plaque-lamp')!;
  private readonly pressureBulbs = document.getElementById('pressure-bulbs')!;
  private readonly ledgerRows = document.getElementById('ledger-rows')!;
  private readonly deskResultBar = document.getElementById('desk-result-bar')!;
  private readonly deskResultText = document.getElementById('desk-result-text')!;
  private readonly deskOpenReceipt = document.getElementById('desk-open-receipt') as HTMLButtonElement;
  private readonly deskLaunchPractice = document.getElementById('desk-launch-practice') as HTMLButtonElement;

  private readonly tumblerDeck = document.getElementById('tumbler-deck')!;
  private readonly symbolPalette = document.getElementById('symbol-palette')!;
  private readonly crackBtn = document.getElementById('crack-btn') as HTMLButtonElement;

  private readonly receiptModal = document.getElementById('receipt-modal')!;
  private readonly receiptCloseBtn = document.getElementById('receipt-close-btn')!;
  private readonly receiptCrest = document.getElementById('receipt-crest')!;
  private readonly receiptTitle = document.getElementById('receipt-title')!;
  private readonly receiptMedal = document.getElementById('receipt-medal')!;
  private readonly secretRevealRow = document.getElementById('secret-reveal-row')!;
  private readonly kpiCracks = document.getElementById('kpi-cracks')!;
  private readonly kpiTime = document.getElementById('kpi-time')!;
  private readonly kpiStreak = document.getElementById('kpi-streak')!;
  private readonly kpiRank = document.getElementById('kpi-rank')!;
  private readonly sharePreview = document.getElementById('share-preview')!;
  private readonly copyShareBtn = document.getElementById('copy-share-btn') as HTMLButtonElement;
  private readonly postCommentBtn = document.getElementById('post-comment-btn') as HTMLButtonElement;
  private readonly distSummary = document.getElementById('dist-summary')!;
  private readonly distBars = document.getElementById('dist-bars')!;
  private readonly lbList = document.getElementById('lb-list')!;
  private readonly modalPracticeBtn = document.getElementById('modal-practice-btn') as HTMLButtonElement;

  private readonly rulesModal = document.getElementById('rules-modal')!;
  private readonly rulesCloseBtn = document.getElementById('rules-close-btn')!;
  private readonly rulesOkBtn = document.getElementById('rules-ok-btn')!;

  public async boot(): Promise<void> {
    this.splashEmblem.innerHTML = renderSplashVaultEmblem();
    this.updateMuteIcon();

    if (isInsideRedditWebView()) {
      this.expandBtn.classList.remove('is-hidden');
      this.expandBtn.textContent = isExpandedWebView() ? '⤡' : '⤢';
    }

    this.bindEvents();
    this.buildSymbolPalette();

    const initialView = document.body.dataset.initialView === 'game' ? 'game' : 'splash';

    try {
      this.dailyState = await fetchVaultState();
      this.syncInitialDialToPlaque();
      this.renderSplash();
      this.renderDesk();

      if (initialView === 'game') {
        await this.enterDesk(false);
      } else {
        this.showSplash();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect to vault';
      this.splashPlaqueText.textContent = msg;
      notifyVaultToast(msg);
    }
  }

  private syncInitialDialToPlaque(): void {
    const plaqueId = this.getActivePlaqueId();
    if (!plaqueId) return;
    // Pick a clean default starting combo that already complies with today's plaque
    const presets: Combo[] = [
      [0, 1, 2, 3],
      [1, 0, 3, 4],
      [0, 2, 4, 0],
      [0, 1, 4, 5],
      [0, 0, 1, 2],
      [1, 3, 4, 5],
    ];
    for (const candidate of presets) {
      if (checkPlaqueConstraint(plaqueId, candidate)) {
        this.dialCombo = [...candidate] as Combo;
        return;
      }
    }
    this.dialCombo = [0, 1, 2, 3];
  }

  private getActivePlaqueId() {
    if (this.mode === 'practice' && this.practice) return this.practice.spec.plaque.id;
    return this.dailyState?.vault.plaque.id ?? null;
  }

  private getActiveAttempts(): CrackAttempt[] {
    if (this.mode === 'practice' && this.practice) return this.practice.attempts;
    return this.dailyState?.player.attempts ?? [];
  }

  private getActiveStatus(): 'playing' | 'cracked' | 'sealed' {
    if (this.mode === 'practice' && this.practice) return this.practice.status;
    return this.dailyState?.player.status ?? 'playing';
  }

  private bindEvents(): void {
    this.splashCtaBtn.addEventListener('click', (event) => {
      vaultAudio.playDialClick(1);
      // In Reddit inline feed mode, request expanded 'game' entry smoothly;
      // fall through immediately on standalone / already-expanded views.
      if (requestVaultExpanded(event)) {
        return;
      }
      void this.enterDesk(true);
    });

    this.backSplashBtn.addEventListener('click', () => {
      vaultAudio.playDialFocus();
      this.showSplash();
    });

    this.muteBtn.addEventListener('click', () => {
      const muted = vaultAudio.toggleMute();
      this.updateMuteIcon();
      notifyVaultToast(muted ? 'Mechanical audio muted' : 'Mechanical audio enabled');
    });

    this.helpBtn.addEventListener('click', () => {
      vaultAudio.playDialFocus();
      this.rulesModal.classList.remove('is-hidden');
    });

    this.rulesCloseBtn.addEventListener('click', () => this.rulesModal.classList.add('is-hidden'));
    this.rulesOkBtn.addEventListener('click', () => this.rulesModal.classList.add('is-hidden'));
    this.rulesModal.addEventListener('click', (e) => {
      if (e.target === this.rulesModal) this.rulesModal.classList.add('is-hidden');
    });

    this.expandBtn.addEventListener('click', (e) => {
      toggleExpandedMode(e);
    });

    this.receiptOpenBtn.addEventListener('click', () => {
      vaultAudio.playDialFocus();
      this.openReceiptModal();
    });

    this.deskOpenReceipt.addEventListener('click', () => {
      vaultAudio.playDialFocus();
      this.openReceiptModal();
    });

    this.receiptCloseBtn.addEventListener('click', () => {
      this.receiptModal.classList.add('is-hidden');
    });
    this.receiptModal.addEventListener('click', (e) => {
      if (e.target === this.receiptModal) this.receiptModal.classList.add('is-hidden');
    });

    this.deskLaunchPractice.addEventListener('click', () => {
      vaultAudio.playDialClick(1);
      this.startPracticeRound();
    });

    this.modalPracticeBtn.addEventListener('click', () => {
      vaultAudio.playDialClick(1);
      this.receiptModal.classList.add('is-hidden');
      this.startPracticeRound();
    });

    this.modeSwitchBtn.addEventListener('click', () => {
      vaultAudio.playDialFocus();
      if (this.mode === 'daily') {
        if (!this.practice) {
          this.startPracticeRound();
        } else {
          this.mode = 'practice';
          this.freshRowIdx = -1;
          this.renderDesk();
        }
      } else {
        this.mode = 'daily';
        this.freshRowIdx = -1;
        this.renderDesk();
      }
    });

    this.crackBtn.addEventListener('click', () => {
      const status = this.getActiveStatus();
      if (status !== 'playing') {
        if (this.mode === 'practice') {
          this.startPracticeRound();
        } else {
          this.openReceiptModal();
        }
        return;
      }
      void this.handlePullLever();
    });

    this.copyShareBtn.addEventListener('click', async () => {
      if (!this.dailyState?.shareText) return;
      const ok = await shareScorecard(this.dailyState.shareText);
      notifyVaultToast(
        ok ? 'Spoiler-free grid copied to clipboard!' : 'Copy blocked — select text above',
        ok ? 'success' : 'neutral'
      );
    });

    this.postCommentBtn.addEventListener('click', async (event) => {
      if (!this.dailyState) return;
      if (this.dailyState.player.sharedCommentId) {
        notifyVaultToast('Already posted your score to today’s thread!');
        return;
      }
      const allowed = await ensureCommentConsent(event);
      if (!allowed) {
        notifyVaultToast('Comment permission declined');
        return;
      }
      this.postCommentBtn.disabled = true;
      this.postCommentBtn.textContent = 'Posting…';
      try {
        const resp = await postDailyScoreComment(this.dailyState.vault.dayKey);
        if (resp.ok && resp.commentId) {
          this.dailyState.player.sharedCommentId = resp.commentId;
          this.renderReceiptModal();
          notifyVaultToast(
            resp.alreadyPosted
              ? 'Already posted to comments today'
              : 'Scorecard posted to Reddit comments!',
            'success'
          );
        } else {
          notifyVaultToast(resp.error ?? 'Unable to post comment');
          this.postCommentBtn.disabled = false;
          this.postCommentBtn.textContent = '💬 Post to Comments';
        }
      } catch {
        notifyVaultToast('Unable to post comment right now');
        this.postCommentBtn.disabled = false;
        this.postCommentBtn.textContent = '💬 Post to Comments';
      }
    });

    // Community tabs for mobile viewports
    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((b) => {
          const active = b.dataset.tab === target;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        document.querySelectorAll<HTMLElement>('.community-pane').forEach((p) => {
          p.classList.toggle('is-active', p.dataset.pane === target);
        });
      });
    });

    // Keyboard controls on Active Desk
    window.addEventListener('keydown', (e) => {
      if (this.deskView.classList.contains('is-hidden')) return;
      if (!this.receiptModal.classList.contains('is-hidden')) {
        if (e.key === 'Escape') this.receiptModal.classList.add('is-hidden');
        return;
      }
      if (!this.rulesModal.classList.contains('is-hidden')) {
        if (e.key === 'Escape') this.rulesModal.classList.add('is-hidden');
        return;
      }
      if (this.getActiveStatus() !== 'playing') return;

      if (e.key >= '1' && e.key <= '4') {
        this.activeDial = (Number(e.key) - 1) as 0 | 1 | 2 | 3;
        vaultAudio.playDialFocus();
        this.renderTumblers();
      } else if (e.key === 'ArrowLeft') {
        this.activeDial = ((this.activeDial + 3) % 4) as 0 | 1 | 2 | 3;
        vaultAudio.playDialFocus();
        this.renderTumblers();
      } else if (e.key === 'ArrowRight') {
        this.activeDial = ((this.activeDial + 1) % 4) as 0 | 1 | 2 | 3;
        vaultAudio.playDialFocus();
        this.renderTumblers();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.stepDial(this.activeDial, 1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.stepDial(this.activeDial, -1);
      } else if (/^[a-fA-F]$/.test(e.key)) {
        const symId = (e.key.toUpperCase().charCodeAt(0) - 65) as SymbolId;
        this.stampSymbol(symId);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void this.handlePullLever();
      }
    });
  }

  private updateMuteIcon(): void {
    const muted = vaultAudio.isMuted();
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
    this.muteBtn.setAttribute('aria-pressed', String(muted));
  }

  private showSplash(): void {
    this.deskView.classList.add('is-hidden');
    this.splashView.classList.remove('is-hidden');
    this.renderSplash();
  }

  private async enterDesk(showFinishedReceipt: boolean): Promise<void> {
    this.splashView.classList.add('is-hidden');
    this.deskView.classList.remove('is-hidden');
    this.startClockLoop();

    if (this.dailyState && this.dailyState.player.status === 'playing') {
      if (!this.localStartMs) {
        this.localStartMs = this.dailyState.player.startedAtMs ?? Date.now();
      }
      void notifyVaultStart(this.dailyState.vault.dayKey).catch(() => {});
    }

    this.renderDesk();

    if (showFinishedReceipt && this.dailyState && this.dailyState.player.status !== 'playing') {
      this.openReceiptModal();
    }
  }

  private startClockLoop(): void {
    if (this.timerHandle !== null) return;
    this.timerHandle = window.setInterval(() => this.updateClockDisplay(), 500);
    this.updateClockDisplay();
  }

  private getLiveElapsedMs(): number {
    if (this.mode === 'practice' && this.practice) {
      if (this.practice.status !== 'playing') return this.practice.elapsedMs;
      return Math.max(0, Date.now() - this.practice.startedAtMs);
    }
    if (!this.dailyState) return 0;
    if (this.dailyState.player.status !== 'playing') {
      return this.dailyState.player.elapsedMs;
    }
    const base = this.localStartMs ?? this.dailyState.player.startedAtMs ?? Date.now();
    return Math.max(0, Date.now() - base);
  }

  private updateClockDisplay(): void {
    this.deskTimer.textContent = formatClockTimer(this.getLiveElapsedMs());
  }

  private buildSymbolPalette(): void {
    this.symbolPalette.innerHTML = VAULT_SYMBOLS.map(
      (sym) => `
      <button class="palette-btn" type="button" data-sym="${sym.id}" title="Stamp ${sym.label} (${sym.code})" aria-label="Set dial to ${sym.label} (${sym.code})">
        ${renderSymbolSvg(sym.id, 18)}
        <span class="palette-code">${sym.code}</span>
      </button>
    `
    ).join('');

    this.symbolPalette.querySelectorAll<HTMLButtonElement>('.palette-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.getActiveStatus() !== 'playing') return;
        const id = Number(btn.dataset.sym) as SymbolId;
        this.stampSymbol(id);
      });
    });
  }

  private stepDial(dialIdx: 0 | 1 | 2 | 3, delta: 1 | -1): void {
    if (this.getActiveStatus() !== 'playing') return;
    this.activeDial = dialIdx;
    const next = ((this.dialCombo[dialIdx]! + delta + 6) % 6) as SymbolId;
    this.dialCombo[dialIdx] = next;
    vaultAudio.playDialClick(delta);
    this.renderTumblers(dialIdx);
    this.updatePlaqueLamp();
  }

  private stampSymbol(symId: SymbolId): void {
    if (this.getActiveStatus() !== 'playing') return;
    const target = this.activeDial;
    this.dialCombo[target] = symId;
    vaultAudio.playDialClick(1);
    this.activeDial = ((target + 1) % 4) as 0 | 1 | 2 | 3;
    this.renderTumblers(target);
    this.updatePlaqueLamp();
  }

  private renderSplash(): void {
    if (!this.dailyState) return;
    const { vault, community, player } = this.dailyState;
    const numStr = String(vault.vaultNumber).padStart(3, '0');
    this.splashVaultNum.textContent = `VAULT #${numStr} · ${vault.dayKey}`;
    this.splashTier.textContent = vault.tier;
    this.splashPlaqueText.textContent = vault.plaque.engraving;
    this.splashCrackRate.textContent = community.totalPlayed > 0 ? `${community.crackRate}%` : 'NEW';
    this.splashPlayed.textContent = String(community.totalPlayed);
    this.splashAvg.textContent = community.avgCracks > 0 ? `${community.avgCracks}` : '—';

    const labelSpan = this.splashCtaBtn.querySelector('span');
    if (labelSpan) {
      if (player.status === 'cracked') {
        labelSpan.textContent = `Vault Cracked (${player.attempts.length}/6) · View Receipt`;
      } else if (player.status === 'sealed') {
        labelSpan.textContent = 'View Today’s Vault & Practice';
      } else if (player.attempts.length > 0) {
        labelSpan.textContent = `Resume Vault (${player.attempts.length}/6 Pulls)`;
      } else {
        labelSpan.textContent = 'Crack Today’s Vault';
      }
    }
  }

  private renderDesk(): void {
    if (!this.dailyState) return;
    const isPractice = this.mode === 'practice' && this.practice !== null;
    const vault = isPractice ? this.practice!.spec : this.dailyState.vault;
    const attempts = this.getActiveAttempts();
    const status = this.getActiveStatus();

    const numStr = String(this.dailyState.vault.vaultNumber).padStart(3, '0');
    this.deskTitle.textContent = isPractice
      ? `PRACTICE #${this.practice!.round}`
      : `VAULT #${numStr}`;
    this.deskTier.textContent = vault.tier;
    this.deskStreak.textContent = `🔥 ${this.dailyState.player.streak}`;
    this.deskPlaqueRule.textContent = vault.plaque.engraving;

    // Mode toggle & receipt icon visibility (hide tier pill when mode switcher is visible to keep topbar spacious)
    if (this.dailyState.practiceUnlocked) {
      this.deskTier.classList.add('is-hidden');
      this.modeSwitchBtn.classList.remove('is-hidden');
      this.modeSwitchBtn.classList.toggle('is-practice', isPractice);
      this.modeSwitchBtn.textContent = isPractice ? '← Daily' : 'Practice ∞';
      this.receiptOpenBtn.classList.remove('is-hidden');
    } else {
      this.deskTier.classList.remove('is-hidden');
      this.modeSwitchBtn.classList.add('is-hidden');
      this.receiptOpenBtn.classList.add('is-hidden');
    }

    this.updateClockDisplay();
    this.updatePlaqueLamp();
    this.renderPressureBulbs(attempts.length, status);
    this.renderLedger(attempts, status);
    this.renderTumblers();
    this.renderActionControls(attempts.length, status, isPractice);
  }

  private updatePlaqueLamp(): void {
    const plaqueId = this.getActivePlaqueId();
    if (!plaqueId) return;
    const valid = checkPlaqueConstraint(plaqueId, this.dialCombo);
    this.plaqueLamp.dataset.valid = String(valid);
    this.plaqueLamp.textContent = valid ? '✓ Met' : '⚠ Off Plaque';
  }

  private renderPressureBulbs(used: number, status: 'playing' | 'cracked' | 'sealed'): void {
    const bulbs: string[] = [];
    for (let i = 0; i < MAX_CRACKS; i++) {
      let cls = 'pressure-bulb';
      if (i < used) {
        if (status === 'cracked' && i === used - 1) {
          cls += ' used-win';
        } else if (i <= 2) {
          cls += ' used-safe';
        } else if (i <= 4) {
          cls += ' used-warn';
        } else {
          cls += ' used-crit';
        }
      }
      bulbs.push(`<span class="${cls}" aria-hidden="true"></span>`);
    }
    this.pressureBulbs.innerHTML = bulbs.join('');
  }

  private renderLedger(attempts: CrackAttempt[], status: 'playing' | 'cracked' | 'sealed'): void {
    const rowsHtml: string[] = [];

    for (let rowIdx = 0; rowIdx < MAX_CRACKS; rowIdx++) {
      const attempt = attempts[rowIdx];
      const isActive = status === 'playing' && rowIdx === attempts.length;
      const isWinRow = Boolean(attempt && attempt.feedback.exact === 4);
      const isFresh = rowIdx === this.freshRowIdx;

      const rowClasses = [
        'ledger-row',
        isActive ? 'is-active' : '',
        isWinRow ? 'is-win' : '',
        isFresh ? 'is-fresh' : '',
      ]
        .filter(Boolean)
        .join(' ');

      let slotsHtml = '';
      let pinsHtml = '';

      if (attempt) {
        slotsHtml = attempt.guess
          .map((symId) => {
            const meta = VAULT_SYMBOLS[symId]!;
            return `<span class="ledger-chip" style="background:${meta.enamel};border-color:${meta.accent}55" title="${meta.label} (${meta.code})">
              ${renderSymbolSvg(symId, 17)}
              <span class="ledger-chip-code">${meta.code}</span>
            </span>`;
          })
          .join('');

        const pinKinds: Array<'exact' | 'near' | 'dead'> = [
          ...Array<'exact'>(attempt.feedback.exact).fill('exact'),
          ...Array<'near'>(attempt.feedback.near).fill('near'),
          ...Array<'dead'>(attempt.feedback.dead).fill('dead'),
        ];

        pinsHtml = pinKinds
          .map((kind, pinIdx) => {
            const delayStyle = isFresh ? `style="animation-delay:${pinIdx * 70}ms"` : '';
            return `<span class="ledger-pin pin-${kind}${isFresh ? ' is-fresh' : ''}" ${delayStyle} title="${kind}"></span>`;
          })
          .join('');
      } else {
        slotsHtml = [0, 1, 2, 3]
          .map(() => `<span class="ledger-chip is-empty"></span>`)
          .join('');
        pinsHtml = [0, 1, 2, 3]
          .map(() => `<span class="ledger-pin is-empty"></span>`)
          .join('');
      }

      rowsHtml.push(`
        <div class="${rowClasses}">
          <span class="ledger-idx">0${rowIdx + 1}</span>
          <div class="ledger-slots">${slotsHtml}</div>
          <div class="ledger-pins" aria-label="${
            attempt
              ? `${attempt.feedback.exact} exact, ${attempt.feedback.near} near`
              : 'Empty crack slot'
          }">${pinsHtml}</div>
        </div>
      `);
    }

    this.ledgerRows.innerHTML = rowsHtml.join('');
  }

  private renderTumblers(tickedIdx = -1): void {
    const locked = this.getActiveStatus() !== 'playing';
    this.tumblerDeck.innerHTML = ([0, 1, 2, 3] as const)
      .map((idx) => {
        const symId = this.dialCombo[idx]!;
        const meta = VAULT_SYMBOLS[symId]!;
        const focused = !locked && idx === this.activeDial;
        const ticking = idx === tickedIdx;
        return `
        <div class="tumbler-unit${focused ? ' is-focused' : ''}" data-dial="${idx}">
          <span class="tumbler-roman">${ROMAN_DIALS[idx]}</span>
          <button class="tumbler-step-btn" type="button" data-action="up" data-dial="${idx}" ${locked ? 'disabled' : ''} aria-label="Dial ${ROMAN_DIALS[idx]} previous">▲</button>
          <button class="tumbler-face${ticking ? ' is-ticking' : ''}" type="button" data-action="face" data-dial="${idx}" ${locked ? 'disabled' : ''} style="background:radial-gradient(circle at 50% 35%, ${meta.enamel}, #150f0d 92%);border-color:${focused ? '#f2d294' : meta.accent + '77'}" aria-label="Dial ${ROMAN_DIALS[idx]}: ${meta.label} (${meta.code})">
            <span class="tumbler-code-tag">${meta.code}</span>
            ${renderSymbolSvg(symId, 34)}
            <span class="tumbler-label">${meta.label}</span>
          </button>
          <button class="tumbler-step-btn" type="button" data-action="down" data-dial="${idx}" ${locked ? 'disabled' : ''} aria-label="Dial ${ROMAN_DIALS[idx]} next">▼</button>
        </div>`;
      })
      .join('');

    this.tumblerDeck.querySelectorAll<HTMLButtonElement>('button[data-dial]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dialIdx = Number(btn.dataset.dial) as 0 | 1 | 2 | 3;
        const action = btn.dataset.action;
        if (action === 'up') {
          this.stepDial(dialIdx, -1);
        } else {
          this.stepDial(dialIdx, 1);
        }
      });
    });

    this.tumblerDeck.querySelectorAll<HTMLElement>('.tumbler-unit').forEach((unit) => {
      unit.addEventListener(
        'wheel',
        (e) => {
          if (this.getActiveStatus() !== 'playing') return;
          e.preventDefault();
          const dialIdx = Number(unit.dataset.dial) as 0 | 1 | 2 | 3;
          this.stepDial(dialIdx, e.deltaY > 0 ? 1 : -1);
        },
        { passive: false }
      );
    });

    this.symbolPalette.querySelectorAll<HTMLButtonElement>('.palette-btn').forEach((btn) => {
      btn.disabled = locked;
    });
  }

  private renderActionControls(
    used: number,
    status: 'playing' | 'cracked' | 'sealed',
    isPractice: boolean
  ): void {
    if (status === 'playing') {
      this.deskResultBar.classList.add('is-hidden');
      this.crackBtn.disabled = this.isSubmitting;
      this.crackBtn.textContent = `PULL LEVER · CRACK (${used + 1} / ${MAX_CRACKS})`;
      return;
    }

    const rating = classifyParRating(used, status === 'cracked');
    this.deskResultBar.classList.remove('is-hidden');
    this.deskResultBar.classList.toggle('is-sealed', status === 'sealed');

    if (isPractice && this.practice) {
      const secretLetters = this.practice.spec.secret
        .map((id) => VAULT_SYMBOLS[id]!.code)
        .join('·');
      this.deskResultText.textContent =
        status === 'cracked'
          ? `Practice Cracked in ${used}/6 · ${rating.title}!`
          : `Practice Sealed · Combo was ${secretLetters}`;
      this.deskOpenReceipt.classList.add('is-hidden');
      this.deskLaunchPractice.textContent = 'Next Practice Vault →';
      this.crackBtn.disabled = false;
      this.crackBtn.textContent = 'NEXT PRACTICE VAULT →';
    } else {
      this.deskResultText.textContent =
        status === 'cracked'
          ? `Unlocked in ${used}/6 · ${rating.title}!`
          : 'Vault Sealed after 6 pulls';
      this.deskOpenReceipt.classList.remove('is-hidden');
      this.deskLaunchPractice.textContent = 'Practice Vault →';
      this.crackBtn.disabled = false;
      this.crackBtn.textContent = 'VIEW VAULT RECEIPT & LEADERBOARD';
    }
  }

  private async handlePullLever(): Promise<void> {
    if (this.isSubmitting || this.getActiveStatus() !== 'playing') return;

    if (this.mode === 'practice' && this.practice) {
      this.handlePracticeCrack();
      return;
    }

    if (!this.dailyState) return;
    this.isSubmitting = true;
    this.crackBtn.disabled = true;

    try {
      const guess: Combo = [...this.dialCombo] as Combo;
      const elapsedMs = this.getLiveElapsedMs();
      const resp = await submitDailyCrack(this.dailyState.vault.dayKey, guess, elapsedMs);
      if (!resp.ok || !resp.attempt || !resp.state) {
        notifyVaultToast(resp.error ?? 'Unable to pull vault lever');
        return;
      }

      this.dailyState = resp.state;
      this.freshRowIdx = this.dailyState.player.attempts.length - 1;
      const { exact, near, dead } = resp.attempt.feedback;
      vaultAudio.playCrackSequence(exact, near, dead);

      this.renderSplash();
      this.renderDesk();

      if (this.dailyState.player.status === 'cracked') {
        window.setTimeout(() => {
          vaultAudio.playVaultUnlock();
          this.openReceiptModal();
        }, 420);
      } else if (this.dailyState.player.status === 'sealed') {
        window.setTimeout(() => {
          vaultAudio.playVaultSealed();
          this.openReceiptModal();
        }, 420);
      }
    } catch {
      notifyVaultToast('Network error while checking vault pins');
    } finally {
      this.isSubmitting = false;
      this.renderActionControls(
        this.getActiveAttempts().length,
        this.getActiveStatus(),
        this.mode === 'practice'
      );
    }
  }

  private handlePracticeCrack(): void {
    if (!this.practice || this.practice.status !== 'playing') return;
    const guess: Combo = [...this.dialCombo] as Combo;
    const feedback = evaluateAttempt(this.practice.spec.secret, guess);
    const plaqueCompliant = checkPlaqueConstraint(this.practice.spec.plaque.id, guess);
    this.practice.attempts.push({
      guess,
      feedback,
      plaqueCompliant,
      timestampMs: Date.now(),
    });
    this.freshRowIdx = this.practice.attempts.length - 1;

    vaultAudio.playCrackSequence(feedback.exact, feedback.near, feedback.dead);

    if (feedback.exact === 4) {
      this.practice.status = 'cracked';
      this.practice.elapsedMs = Math.max(1000, Date.now() - this.practice.startedAtMs);
      window.setTimeout(() => vaultAudio.playVaultUnlock(), 360);
      notifyVaultToast(`Practice Vault #${this.practice.round} cracked!`, 'success');
    } else if (this.practice.attempts.length >= MAX_CRACKS) {
      this.practice.status = 'sealed';
      this.practice.elapsedMs = Math.max(1000, Date.now() - this.practice.startedAtMs);
      window.setTimeout(() => vaultAudio.playVaultSealed(), 360);
    }

    this.renderDesk();
  }

  private startPracticeRound(): void {
    this.practiceCount += 1;
    const seed = `${Date.now()}-${this.practiceCount}-${Math.random().toString(36).slice(2, 7)}`;
    this.practice = {
      round: this.practiceCount,
      spec: generatePracticeVault(seed),
      attempts: [],
      status: 'playing',
      startedAtMs: Date.now(),
      elapsedMs: 0,
    };
    this.mode = 'practice';
    this.freshRowIdx = -1;
    this.activeDial = 0;
    this.syncInitialDialToPlaque();
    this.renderDesk();
    notifyVaultToast(`Practice Vault #${this.practice.round} locked & ready`);
  }

  private openReceiptModal(): void {
    this.renderReceiptModal();
    this.receiptModal.classList.remove('is-hidden');
  }

  private renderReceiptModal(): void {
    if (!this.dailyState) return;
    const { vault, player, community, leaderboard, shareText } = this.dailyState;
    const cracked = player.status === 'cracked';
    const rating = classifyParRating(player.attempts.length, cracked);
    const numStr = String(vault.vaultNumber).padStart(3, '0');

    this.receiptCrest.textContent = cracked ? '🔓' : '🔒';
    this.receiptTitle.textContent = cracked
      ? `VAULT #${numStr} UNLOCKED`
      : `VAULT #${numStr} SEALED`;
    this.receiptMedal.textContent = rating.title;
    this.receiptMedal.dataset.tone = rating.badgeColor;

    // Revealed combination chips
    if (player.revealedSecret) {
      this.secretRevealRow.innerHTML = player.revealedSecret
        .map((symId, idx) => {
          const meta = VAULT_SYMBOLS[symId]!;
          return `<span class="secret-chip" style="border-color:${meta.accent}77">
            <span style="color:var(--ivory-dim);font-size:10px">${ROMAN_DIALS[idx]}</span>
            ${renderSymbolSvg(symId, 18)}
            <span>${meta.label} (${meta.code})</span>
          </span>`;
        })
        .join('');
    }

    this.kpiCracks.textContent = cracked ? `${player.attempts.length}/6` : 'X/6';
    this.kpiTime.textContent = formatDurationSeconds(player.elapsedMs);
    this.kpiStreak.textContent = `${player.streak}d`;
    this.kpiRank.textContent = player.rank !== null ? `#${player.rank}` : '—';

    this.sharePreview.textContent = shareText ?? '';

    if (player.sharedCommentId) {
      this.postCommentBtn.disabled = true;
      this.postCommentBtn.textContent = '✓ Posted to Comments';
    } else {
      this.postCommentBtn.disabled = false;
      this.postCommentBtn.textContent = '💬 Post to Comments';
    }

    // Solve distribution histogram (1..6 + failed)
    this.distSummary.textContent = `${community.crackRate}% (${community.totalPlayed})`;
    const distEntries: Array<{ key: string; count: number; isMine: boolean; isFail?: boolean }> = [
      { key: '1', count: community.distribution[1], isMine: cracked && player.attempts.length === 1 },
      { key: '2', count: community.distribution[2], isMine: cracked && player.attempts.length === 2 },
      { key: '3', count: community.distribution[3], isMine: cracked && player.attempts.length === 3 },
      { key: '4', count: community.distribution[4], isMine: cracked && player.attempts.length === 4 },
      { key: '5', count: community.distribution[5], isMine: cracked && player.attempts.length === 5 },
      { key: '6', count: community.distribution[6], isMine: cracked && player.attempts.length === 6 },
      { key: 'X', count: community.distribution.failed, isMine: !cracked, isFail: true },
    ];
    const maxCount = Math.max(1, ...distEntries.map((d) => d.count));

    this.distBars.innerHTML = distEntries
      .map((d) => {
        const pct = Math.max(d.count > 0 ? 8 : 2, Math.round((d.count / maxCount) * 100));
        const fillClass = d.isFail
          ? 'dist-fill is-fail'
          : d.isMine
            ? 'dist-fill is-mine'
            : 'dist-fill';
        return `<div class="dist-row">
          <span class="dist-key">${d.key}</span>
          <div class="dist-track"><div class="${fillClass}" style="width:${pct}%"></div></div>
          <span class="dist-count">${d.count}</span>
        </div>`;
      })
      .join('');

    // Leaderboard
    if (leaderboard.length === 0) {
      this.lbList.innerHTML = `<p class="lb-empty">Be the first safecracker on today’s ledger!</p>`;
    } else {
      this.lbList.innerHTML = leaderboard
        .slice(0, 7)
        .map((entry) => {
          const isMe = entry.username === player.username;
          return `<div class="lb-row${isMe ? ' is-me' : ''}">
            <span class="lb-rank">#${entry.rank}</span>
            <span class="lb-user">u/${entry.username}</span>
            <span class="lb-cracks">${entry.cracks}/6</span>
            <span class="lb-time">${formatDurationSeconds(entry.timeMs)}</span>
          </div>`;
        })
        .join('');
    }
  }
}

const controller = new VaultDialController();
void controller.boot();
