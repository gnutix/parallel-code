import { render } from 'solid-js/web';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/ipc', () => ({ invoke: vi.fn(async () => undefined) }));

import { IPC } from '../../electron/ipc/channels';
import type { ClaudeAccount, ClaudeAccountsResult } from '../ipc/types';
import { invoke } from '../lib/ipc';
import { setStore, store } from '../store/core';
import { ClaudeAccountSwitcher } from './ClaudeAccountSwitcher';

const work: ClaudeAccount = {
  name: 'work',
  email: 'ada@example.com',
  organization: 'Acme',
  plan: 'team',
  canSwitch: true,
  canPin: false,
  current: true,
};
const home: ClaudeAccount = {
  name: 'home',
  email: 'ada@home.example',
  organization: null,
  plan: 'pro',
  canSwitch: true,
  canPin: true,
  current: false,
};

const disposers: (() => void)[] = [];

beforeEach(() => {
  vi.mocked(invoke).mockReset();
  // happy-dom lays nothing out; the menu needs its anchor to have a box.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(20, 600, 200, 24),
  );
});

afterEach(() => {
  disposers.splice(0).forEach((dispose) => dispose());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
  setStore('claudeAccounts', { status: 'idle', accounts: [], scheduled: null, busy: false });
});

function mount(state: Partial<typeof store.claudeAccounts>): void {
  setStore('claudeAccounts', {
    status: 'ok',
    accounts: [work, home],
    scheduled: null,
    busy: false,
    ...state,
  });
  const host = document.createElement('div');
  document.body.append(host);
  disposers.push(render(() => <ClaudeAccountSwitcher />, host));
}

/** What the main process answers to each channel; a listing unless said otherwise. */
function answer(result: ClaudeAccountsResult): void {
  vi.mocked(invoke).mockImplementation(async () => result);
}

const trigger = () => document.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]');
const row = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="menu"] button')].find((button) =>
    button.textContent?.includes(text),
  );
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ClaudeAccountSwitcher', () => {
  it('stays hidden without the command', () => {
    mount({ status: 'unavailable', accounts: [] });
    expect(trigger()).toBeNull();
  });

  it('names the current account and its plan', () => {
    mount({});
    expect(trigger()?.textContent).toBe('workTeam');
  });

  it('switches every session to the account picked in the menu', async () => {
    mount({});
    answer({ status: 'ok', accounts: [work, home], scheduled: null });
    trigger()?.click();
    expect(row('work')?.getAttribute('aria-checked')).toBe('true');

    answer({
      status: 'ok',
      accounts: [
        { ...work, current: false },
        { ...home, current: true },
      ],
      scheduled: null,
    });
    row('home')?.click();
    await settle();

    expect(invoke).toHaveBeenCalledWith(IPC.SwitchClaudeAccount, { name: 'home' });
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(trigger()?.textContent).toBe('homePro');
    expect(store.notification).toBe('Claude Code now uses home');
  });

  it('keeps the account and says why when the switch is refused', async () => {
    mount({});
    answer({ status: 'ok', accounts: [work, home], scheduled: null });
    trigger()?.click();
    answer({ status: 'error', message: 'the live login is saved under no name' });
    row('home')?.click();
    await settle();

    expect(trigger()?.textContent).toBe('workTeam');
    expect(store.notification).toBe('the live login is saved under no name');
    expect(store.claudeAccounts.busy).toBe(false);
  });

  it('cannot switch to an account that has no saved login', () => {
    mount({ accounts: [work, { ...home, canSwitch: false }] });
    answer({ status: 'error', message: 'offline' });
    trigger()?.click();
    expect(row('home')?.disabled).toBe(true);
    expect(row('home')?.textContent).toContain('No saved login to switch to');
    expect(row('Switch later')).toBeUndefined();
  });

  it('schedules a switch from the dialog', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 21, 14, 18));
    mount({});
    answer({ status: 'ok', accounts: [work, home], scheduled: null });
    trigger()?.click();
    row('Switch later')?.click();

    const time = document.querySelector<HTMLInputElement>('input[type="time"]');
    expect(time?.value).toBe('14:33');
    if (time) {
      time.value = '14:32';
      time.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }
    const at = new Date(2026, 11, 21, 14, 32).getTime();
    answer({ status: 'ok', accounts: [work, home], scheduled: { name: 'home', at } });
    document.querySelector('form')?.requestSubmit();
    await settle();

    expect(invoke).toHaveBeenCalledWith(IPC.SwitchClaudeAccount, { name: 'home', at: '14:32' });
    expect(trigger()?.textContent).toContain('then home at');
    expect(document.querySelector('form')).toBeNull();
  });

  it('cancels a scheduled switch', async () => {
    const at = Date.now() + 60 * 60_000;
    mount({ scheduled: { name: 'home', at } });
    answer({ status: 'ok', accounts: [work, home], scheduled: { name: 'home', at } });
    trigger()?.click();
    expect(row('Switch later')).toBeUndefined();

    answer({ status: 'ok', accounts: [work, home], scheduled: null });
    row('Cancel the scheduled switch')?.click();
    await settle();

    expect(invoke).toHaveBeenCalledWith(IPC.CancelClaudeAccountSwitch);
    expect(trigger()?.textContent).toBe('workTeam');
  });
});
