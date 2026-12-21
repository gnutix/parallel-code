import { For, Show } from 'solid-js';
import { store } from '../store/core';
import type { ClaudeAccount } from '../ipc/types';

/** What running on an account of its own costs a task, for the places that offer it. */
export const OWN_ACCOUNT_LIMITS =
  'On an account of its own, a task has no claude.ai connectors, no Claude in Chrome and no Remote Control, and does not follow account switches.';

export const COMPUTER_ACCOUNT_HINT =
  'Follows account switches, like the other Claude Code sessions on this computer.';

export const COMPUTER_ACCOUNT = 'Computer’s account';

/** Which account the computer's login is now, as an aside to `COMPUTER_ACCOUNT`. */
export function computerAccountNow(): string | undefined {
  const current = store.claudeAccounts.accounts.find((account) => account.current);
  return current && `now ${current.name}`;
}

/** Why an account cannot be given to a task, or undefined when it can. */
export function cannotPinReason(account: ClaudeAccount): string | undefined {
  return account.canPin ? undefined : 'needs a token';
}

/** Picks the Claude account a task runs on; '' is the login the whole computer uses. */
export function ClaudeAccountSelect(props: {
  id: string;
  value: string;
  onChange: (name: string) => void;
}) {
  const accounts = () => store.claudeAccounts.accounts;
  return (
    <select
      id={props.id}
      class="project-select"
      value={props.value}
      onChange={(e) => props.onChange(e.currentTarget.value)}
    >
      <option value="">
        {COMPUTER_ACCOUNT}
        {computerAccountNow() ? ` (${computerAccountNow()})` : ''}
      </option>
      <For each={accounts()}>
        {(account) => (
          <option value={account.name} disabled={!account.canPin}>
            {account.name}
            {account.canPin ? '' : ` (${cannotPinReason(account)})`}
          </option>
        )}
      </For>
      {/* A saved choice stays visible when the account is gone, so it can be changed. */}
      <Show when={props.value && !accounts().some((account) => account.name === props.value)}>
        <option value={props.value}>{props.value} (not found)</option>
      </Show>
    </select>
  );
}
