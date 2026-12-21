import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cancelClaudeAccountSwitch,
  listClaudeAccounts,
  parseClaudeAccounts,
  resetClaudeAccounts,
  switchClaudeAccount,
} from './claude-accounts.js';
import {
  fetchClaudeUsage,
  onClaudeUsageChanged,
  recordClaudeStatusLine,
  resetClaudeUsage,
} from './claude-usage.js';

const work = { name: 'work', email: 'ada@example.com', organization: 'Acme', plan: 'team' };

function listing(current: string | null, scheduled: unknown = null): string {
  return JSON.stringify({
    current,
    accounts: [
      { ...work, login: true, token: false, current: current === 'work' },
      {
        name: 'home',
        email: null,
        organization: null,
        plan: 'pro',
        login: true,
        token: true,
        current: current === 'home',
      },
    ],
    scheduled,
    remoteControlLost: [],
  });
}

/** A command that answers `list` with each listing in turn, and nothing to the rest. */
function command(...listings: string[]) {
  return vi.fn(async (args: string[]) => (args[0] === 'list' ? (listings.shift() ?? '') : ''));
}

function failing(error: object) {
  return vi.fn(async () => Promise.reject(Object.assign(new Error('failed'), error)));
}

afterEach(() => {
  resetClaudeAccounts();
  resetClaudeUsage();
});

describe('parseClaudeAccounts', () => {
  it('reads the accounts and the scheduled switch', () => {
    const at = '2026-12-21T19:57:09+01:00';
    expect(parseClaudeAccounts(listing('work', { name: 'home', at }))).toEqual({
      status: 'ok',
      accounts: [
        { ...work, canSwitch: true, canPin: false, current: true },
        {
          name: 'home',
          email: null,
          organization: null,
          plan: 'pro',
          canSwitch: true,
          canPin: true,
          current: false,
        },
      ],
      scheduled: { name: 'home', at: Date.parse(at) },
    });
  });

  it('marks an account without a stored login as one that cannot be switched to', () => {
    const parsed = parseClaudeAccounts(
      JSON.stringify({ accounts: [{ name: 'token-only', login: false, token: true }] }),
    );
    expect(parsed?.accounts).toMatchObject([{ name: 'token-only', canSwitch: false }]);
  });

  it('leaves out an account whose name could be read as an option', () => {
    const parsed = parseClaudeAccounts(
      JSON.stringify({
        accounts: [
          { name: '--at', login: true },
          { name: 'ok', login: true },
        ],
      }),
    );
    expect(parsed?.accounts.map((account) => account.name)).toEqual(['ok']);
  });

  it('rejects anything that is not a listing', () => {
    expect(parseClaudeAccounts('not json')).toBeNull();
    expect(parseClaudeAccounts('{"current":"work"}')).toBeNull();
  });
});

describe('listClaudeAccounts', () => {
  it('asks the command for its JSON listing', async () => {
    const run = command(listing('work'));
    const result = await listClaudeAccounts(run);
    expect(run).toHaveBeenCalledWith(['list', '--json']);
    expect(result).toMatchObject({ status: 'ok', scheduled: null });
  });

  it('is unavailable when the command is not installed', async () => {
    expect(await listClaudeAccounts(failing({ code: 'ENOENT' }))).toEqual({
      status: 'unavailable',
    });
  });

  it('reports what the command wrote when it fails', async () => {
    const run = failing({ code: 1, stderr: 'claude-account: state folder unreadable\n' });
    expect(await listClaudeAccounts(run)).toEqual({
      status: 'error',
      message: 'state folder unreadable',
    });
  });

  it('reports an answer it cannot read', async () => {
    expect(await listClaudeAccounts(command('oops'))).toMatchObject({ status: 'error' });
  });
});

describe('switchClaudeAccount', () => {
  it('switches now and answers the accounts as they are afterwards', async () => {
    const run = command(listing('home'));
    const result = await switchClaudeAccount({ name: 'home' }, run);
    expect(run.mock.calls).toEqual([[['use', 'home']], [['list', '--json']]]);
    expect(result).toMatchObject({ status: 'ok' });
  });

  it('schedules a switch at a clock time', async () => {
    const run = command(listing('work'));
    await switchClaudeAccount({ name: 'home', at: '14:32' }, run);
    expect(run.mock.calls[0]).toEqual([['use', 'home', '--at', '14:32']]);
  });

  it('answers the reason of a refusal', async () => {
    const run = failing({ code: 1, stderr: "claude-account: no login is saved under 'home'\n" });
    expect(await switchClaudeAccount({ name: 'home' }, run)).toEqual({
      status: 'error',
      message: "no login is saved under 'home'",
    });
  });

  it.each([
    [{ name: '--at' }],
    [{ name: 'a b' }],
    [{ name: '' }],
    [{}],
    [null],
    [{ name: 'home', at: '25:00' }],
    [{ name: 'home', at: '14:32; reboot' }],
    [{ name: 'home', at: 1432 }],
  ])('runs nothing for %j', async (input) => {
    const run = command();
    await expect(switchClaudeAccount(input, run)).rejects.toThrow();
    expect(run).not.toHaveBeenCalled();
  });
});

describe('cancelClaudeAccountSwitch', () => {
  it('drops the scheduled switch and lists again', async () => {
    const run = command(listing('work'));
    await cancelClaudeAccountSwitch(run);
    expect(run.mock.calls).toEqual([[['cancel']], [['list', '--json']]]);
  });
});

describe('usage of the login that was left', () => {
  const NOW = 1_800_000_000_000;
  const report = {
    rate_limits: { five_hour: { used_percentage: 90, resets_at: NOW / 1000 + 3600 } },
  };

  it('is dropped when the login changes, whoever changed it', async () => {
    await listClaudeAccounts(command(listing('work')));
    recordClaudeStatusLine(report, NOW);
    const changed = vi.fn();
    onClaudeUsageChanged(changed);

    await listClaudeAccounts(command(listing('home')));

    expect(fetchClaudeUsage(NOW).status).toBe('unavailable');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('is kept while the login stays the same', async () => {
    await listClaudeAccounts(command(listing('work')));
    recordClaudeStatusLine(report, NOW);
    await listClaudeAccounts(command(listing('work')));
    expect(fetchClaudeUsage(NOW).status).toBe('ok');
  });

  it('is kept by the first listing, which is not a change', async () => {
    recordClaudeStatusLine(report, NOW);
    await listClaudeAccounts(command(listing('home')));
    expect(fetchClaudeUsage(NOW).status).toBe('ok');
  });
});
