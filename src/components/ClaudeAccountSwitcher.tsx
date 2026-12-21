import { For, Show, createEffect, createSignal, createUniqueId, on } from 'solid-js';
import {
  cancelClaudeAccountSwitch,
  refreshClaudeAccounts,
  store,
  switchClaudeAccount,
} from '../store/store';
import type { ClaudeAccount } from '../ipc/types';
import { Dialog } from './Dialog';
import { DialogFooter } from './DialogFooter';
import { PopupMenu } from './PopupMenu';
import { CheckIcon, PersonIcon } from './icons';

const MENU_WIDTH = 248;
/** How far ahead the time of a later switch starts out. */
const DEFAULT_DELAY_MS = 15 * 60_000;

/** "14:32" for today, "Thu 08:00" otherwise. */
function formatSwitchTime(at: number, now = Date.now()): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date(now).toDateString()) return time;
  return `${date.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
}

function planLabel(plan: string | null): string {
  return plan ? plan.charAt(0).toUpperCase() + plan.slice(1) : '';
}

function accountDetail(account: ClaudeAccount): string {
  if (!account.current && !account.canSwitch) return 'No saved login to switch to';
  return [account.email, planLabel(account.plan)].filter(Boolean).join(' · ');
}

/** The value an `<input type="time">` takes for a moment. */
function clockValue(at: number): string {
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * The Claude login every Claude Code session on the computer uses, at the foot
 * of the sidebar, with a menu to switch it now or at a set time. Shown only
 * where a `claude-account` command keeps the logins.
 */
export function ClaudeAccountSwitcher() {
  const [open, setOpen] = createSignal(false);
  const [scheduling, setScheduling] = createSignal(false);
  let trigger: HTMLButtonElement | undefined;

  const state = () => store.claudeAccounts;
  const current = () => state().accounts.find((account) => account.current);
  const targets = () => state().accounts.filter((account) => !account.current && account.canSwitch);
  const scheduledNote = () => {
    const scheduled = state().scheduled;
    return scheduled ? `${scheduled.name} at ${formatSwitchTime(scheduled.at)}` : null;
  };
  const name = () => current()?.name ?? 'Unsaved login';
  // A switch takes a few seconds; the row says so at once.
  const note = () => {
    if (state().busy) return 'Updating…';
    const scheduled = scheduledNote();
    return scheduled ? `then ${scheduled}` : planLabel(current()?.plan ?? null);
  };

  return (
    <Show when={state().status === 'ok' && state().accounts.length > 0}>
      <div class="sidebar-footer-account">
        <button
          ref={trigger}
          type="button"
          class="sidebar-footer-action"
          aria-haspopup="menu"
          aria-expanded={open()}
          title={`Claude account: ${name()}. Switch every Claude Code session on this computer to another account.`}
          onClick={() => {
            if (!open()) void refreshClaudeAccounts();
            setOpen((was) => !was);
          }}
        >
          <PersonIcon size={14} />
          <span class="sidebar-footer-account-name">{name()}</span>
          {/* One line whatever it says, so scheduling a switch moves nothing. */}
          <span class="sidebar-footer-account-note">{note()}</span>
        </button>
      </div>
      <Show when={open()}>
        <PopupMenu
          label="Claude account"
          anchor={trigger}
          width={MENU_WIDTH}
          onClose={() => setOpen(false)}
          class="account-menu"
          style={{ width: `${MENU_WIDTH}px` }}
        >
          <div role="presentation" class="account-menu-heading">
            Claude account
          </div>
          <For each={state().accounts}>
            {(account) => (
              <button
                type="button"
                role="menuitemradio"
                class="menu-row account-menu-row"
                aria-checked={account.current}
                disabled={state().busy || (!account.current && !account.canSwitch)}
                onClick={() => {
                  setOpen(false);
                  if (!account.current) void switchClaudeAccount(account.name);
                }}
              >
                {/* The space is kept on every row, so the names line up. */}
                <span class="account-menu-check" aria-hidden="true">
                  <Show when={account.current}>
                    <CheckIcon size={12} />
                  </Show>
                </span>
                <span class="account-menu-text">
                  {account.name}
                  <span class="account-menu-detail">{accountDetail(account)}</span>
                </span>
              </button>
            )}
          </For>
          <Show when={state().scheduled || targets().length > 0}>
            <div role="separator" class="account-menu-separator" />
          </Show>
          <Show
            when={scheduledNote()}
            fallback={
              <Show when={targets().length > 0}>
                <button
                  type="button"
                  role="menuitem"
                  class="menu-row account-menu-row"
                  disabled={state().busy}
                  onClick={() => {
                    setOpen(false);
                    setScheduling(true);
                  }}
                >
                  <span class="account-menu-check" aria-hidden="true" />
                  Switch later…
                </button>
              </Show>
            }
          >
            {(note) => (
              <button
                type="button"
                role="menuitem"
                class="menu-row account-menu-row"
                disabled={state().busy}
                onClick={() => {
                  setOpen(false);
                  void cancelClaudeAccountSwitch();
                }}
              >
                <span class="account-menu-check" aria-hidden="true" />
                <span class="account-menu-text">
                  Cancel the scheduled switch
                  <span class="account-menu-detail">To {note()}</span>
                </span>
              </button>
            )}
          </Show>
          <div role="presentation" class="account-menu-hint">
            Switching moves every Claude Code session on this computer.
          </div>
        </PopupMenu>
      </Show>
      <SwitchLaterDialog
        open={scheduling()}
        targets={targets()}
        onClose={() => setScheduling(false)}
      />
    </Show>
  );
}

function SwitchLaterDialog(props: {
  open: boolean;
  targets: ClaudeAccount[];
  onClose: () => void;
}) {
  const titleId = createUniqueId();
  const accountId = createUniqueId();
  const timeId = createUniqueId();
  const [target, setTarget] = createSignal('');
  const [time, setTime] = createSignal('');

  // Each opening starts from the first account and a time a little ahead. Only
  // an opening does: the accounts are read again every minute, and that must
  // not undo what is being entered.
  createEffect(
    on(
      () => props.open,
      (open) => {
        if (!open) return;
        setTarget(props.targets[0]?.name ?? '');
        setTime(clockValue(Date.now() + DEFAULT_DELAY_MS));
      },
    ),
  );

  const ready = () => target() !== '' && time() !== '';
  const schedule = () => {
    if (!ready()) return;
    props.onClose();
    void switchClaudeAccount(target(), time());
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} width="400px" labelledBy={titleId}>
      <form
        class="account-later"
        onSubmit={(e) => {
          e.preventDefault();
          schedule();
        }}
      >
        <h2 id={titleId} class="account-later-title">
          Switch Claude account later
        </h2>
        <div class="account-later-fields">
          <label for={accountId}>Switch to</label>
          <select
            id={accountId}
            class="project-select"
            value={target()}
            onChange={(e) => setTarget(e.currentTarget.value)}
          >
            <For each={props.targets}>
              {(account) => <option value={account.name}>{account.name}</option>}
            </For>
          </select>
          <label for={timeId}>At</label>
          <input
            id={timeId}
            type="time"
            required
            value={time()}
            onInput={(e) => setTime(e.currentTarget.value)}
          />
        </div>
        <p class="account-later-note">
          Every Claude Code session on this computer moves to that account at that time, whether or
          not Parallel Code is open. A time already past means tomorrow.
        </p>
        <DialogFooter>
          <button type="button" class="btn-secondary" onClick={() => props.onClose()}>
            Cancel
          </button>
          <button type="submit" class="btn-primary" disabled={!ready()}>
            <span class="dialog-footer-label">Schedule</span>
          </button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
