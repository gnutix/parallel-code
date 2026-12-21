import { setStore, store } from './core';
import { NOTIFICATION_ERROR_MS, showNotification } from './notification';
import { invoke } from '../lib/ipc';
import { errMessage } from '../lib/log';
import { IPC } from '../../electron/ipc/channels';
import type { ClaudeAccountsResult } from '../ipc/types';

// The login can change behind the app: a terminal, or a switch the command
// scheduled. Listing is one quick local command, so the app asks again often
// and whenever its window comes forward.
const POLL_INTERVAL_MS = 60_000;
// A switch takes a few seconds to settle before the command reports it.
const AFTER_SWITCH_MS = 5000;

let pollTimer: ReturnType<typeof setInterval> | null = null;
let scheduledTimer: ReturnType<typeof setTimeout> | undefined;
let stopFocusListener: (() => void) | null = null;
let inFlight: Promise<void> | null = null;

/** Looks again once a scheduled switch is due, so the footer follows it. */
function followScheduled(at: number | null): void {
  clearTimeout(scheduledTimer);
  scheduledTimer = undefined;
  if (at === null) return;
  const wait = at + AFTER_SWITCH_MS - Date.now();
  if (wait > 0) scheduledTimer = setTimeout(() => void refreshClaudeAccounts(), wait);
}

/** Takes in an answer. Returns the command's message when it failed or refused. */
function apply(result: ClaudeAccountsResult): string | null {
  if (result.status === 'error') return result.message;
  if (result.status === 'unavailable') {
    setStore('claudeAccounts', { status: 'unavailable', accounts: [], scheduled: null });
    followScheduled(null);
    return null;
  }
  setStore('claudeAccounts', {
    status: 'ok',
    accounts: result.accounts,
    scheduled: result.scheduled,
  });
  followScheduled(result.scheduled?.at ?? null);
  return null;
}

/** Re-reads the accounts. A failure keeps the last list; concurrent calls share one read. */
export function refreshClaudeAccounts(): Promise<void> {
  // Without the command there is nothing to ask until the app restarts.
  if (store.claudeAccounts.status === 'unavailable') return Promise.resolve();
  inFlight ??= invoke<ClaudeAccountsResult>(IPC.GetClaudeAccounts)
    .then((result) => void apply(result))
    .catch(() => undefined)
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

async function change(request: () => Promise<ClaudeAccountsResult>, done: string): Promise<void> {
  if (store.claudeAccounts.busy) return;
  setStore('claudeAccounts', 'busy', true);
  try {
    const failure = apply(await request());
    if (failure === null) showNotification(done, { tone: 'success' });
    else showNotification(failure, { durationMs: NOTIFICATION_ERROR_MS });
  } catch (err) {
    showNotification(errMessage(err), { durationMs: NOTIFICATION_ERROR_MS });
  } finally {
    setStore('claudeAccounts', 'busy', false);
  }
}

/**
 * Switches every Claude Code session on the computer to `name`: now, or at the
 * clock time `at` ("14:32", tomorrow when already past), when the command makes
 * the switch by itself, with or without the app running.
 */
export function switchClaudeAccount(name: string, at?: string): Promise<void> {
  return change(
    () => invoke<ClaudeAccountsResult>(IPC.SwitchClaudeAccount, at ? { name, at } : { name }),
    at ? `Claude Code switches to ${name} at ${at}` : `Claude Code now uses ${name}`,
  );
}

export function cancelClaudeAccountSwitch(): Promise<void> {
  return change(
    () => invoke<ClaudeAccountsResult>(IPC.CancelClaudeAccountSwitch),
    'Scheduled account switch cancelled',
  );
}

export function startClaudeAccountsPolling(): void {
  if (pollTimer) return;
  stopFocusListener = window.electron.ipcRenderer.on(IPC.WindowFocus, () => {
    void refreshClaudeAccounts();
  });
  void refreshClaudeAccounts();
  pollTimer = setInterval(() => void refreshClaudeAccounts(), POLL_INTERVAL_MS);
}

export function stopClaudeAccountsPolling(): void {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  followScheduled(null);
  stopFocusListener?.();
  stopFocusListener = null;
}
