import {
  canRunAsUser,
  exitExpandedMode,
  getWebViewMode,
  requestExpandedMode,
  showShareSheet,
  showToast,
} from '@devvit/web/client';

export function isInsideRedditWebView(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isExpandedWebView(): boolean {
  if (!isInsideRedditWebView()) return false;
  try {
    return getWebViewMode() === 'expanded';
  } catch {
    return false;
  }
}

export function requestVaultExpanded(event: MouseEvent): boolean {
  if (!isInsideRedditWebView()) return false;
  try {
    if (getWebViewMode() !== 'expanded') {
      requestExpandedMode(event, 'game', { title: 'VAULT DIAL' });
      return true;
    }
  } catch {
    // fallback to inline transition
  }
  return false;
}

export function toggleExpandedMode(event: MouseEvent): void {
  if (!isInsideRedditWebView()) return;
  try {
    if (getWebViewMode() === 'expanded') {
      exitExpandedMode(event);
    } else {
      requestExpandedMode(event, 'game', { title: 'VAULT DIAL' });
    }
  } catch {
    // graceful no-op outside Reddit host
  }
}

export function notifyVaultToast(text: string, appearance: 'neutral' | 'success' = 'neutral'): void {
  if (isInsideRedditWebView()) {
    try {
      showToast({ text, appearance });
      return;
    } catch {
      // fall back to local brass toast
    }
  }
  const el = document.getElementById('vault-toast');
  if (!el) return;
  el.textContent = text;
  el.dataset.tone = appearance;
  el.classList.add('show');
  window.clearTimeout(Number(el.dataset.timerId || 0));
  const timerId = window.setTimeout(() => el.classList.remove('show'), 2500);
  el.dataset.timerId = String(timerId);
}

export async function ensureCommentConsent(event: Event): Promise<boolean> {
  if (!isInsideRedditWebView()) return true;
  try {
    return await canRunAsUser(event);
  } catch {
    return true;
  }
}

export async function shareScorecard(text: string): Promise<boolean> {
  if (isInsideRedditWebView()) {
    try {
      await showShareSheet({ title: 'VAULT DIAL', text });
      return true;
    } catch {
      // fallback to clipboard
    }
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
