import { execFile } from 'child_process';
import { promisify } from 'util';
import { errMessage } from '../log.js';
import { forgetClaudeUsage } from './claude-usage.js';
import type { ClaudeAccount, ClaudeAccountSwitch, ClaudeAccountsResult } from './shared-types.js';

/**
 * Switching the Claude Code login of every session on the computer, through a
 * `claude-account` command the user installed. The app holds no credentials
 * and never reads the Claude login: the command keeps each account's login,
 * and this module only lists the accounts and asks for a switch, now or at a
 * set time. Without the command on PATH the switcher stays hidden.
 * `docs/claude-accounts.md` says what the command must answer.
 */

const exec = promisify(execFile);

const COMMAND = 'claude-account';
// A switch watches for a few seconds that no session puts the old login back.
const TIMEOUT_MS = 30_000;
const MAX_BUFFER = 1024 * 1024;

/** Also keeps a name from being read as an option. */
const ACCOUNT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const CLOCK_TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;

type Run = (args: string[]) => Promise<string>;

async function runCommand(args: string[]): Promise<string> {
  const { stdout } = await exec(COMMAND, args, { timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER });
  return stdout;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

function parseScheduled(value: unknown): ClaudeAccountSwitch | null {
  if (!isRecord(value)) return null;
  const name = text(value.name);
  const at = Date.parse(text(value.at) ?? '');
  return name && Number.isFinite(at) ? { name, at } : null;
}

/** Reads the answer of `claude-account list --json`. Null when it is not one. */
export function parseClaudeAccounts(
  json: string,
): Extract<ClaudeAccountsResult, { status: 'ok' }> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.accounts)) return null;
  const accounts = parsed.accounts.flatMap((raw): ClaudeAccount[] => {
    if (!isRecord(raw)) return [];
    const name = text(raw.name);
    // A name the app could not pass back safely is one it cannot switch to.
    if (!name || !ACCOUNT_NAME.test(name)) return [];
    return [
      {
        name,
        email: text(raw.email),
        organization: text(raw.organization),
        plan: text(raw.plan),
        canSwitch: raw.login === true,
        current: raw.current === true,
      },
    ];
  });
  return { status: 'ok', accounts, scheduled: parseScheduled(parsed.scheduled) };
}

function isMissingCommand(err: unknown): boolean {
  return isRecord(err) && err.code === 'ENOENT';
}

/** What the command said on refusing, without its own name in front. */
function refusal(err: unknown): string {
  const stderr = isRecord(err) ? text(err.stderr) : null;
  const last = (stderr ?? '').trim().split('\n').pop() ?? '';
  return last.replace(/^claude-account:\s*/, '').trim() || errMessage(err);
}

// Undefined until the first list: the first answer is not a change.
let lastCurrent: string | null | undefined;

/**
 * The usage meter keeps the highest numbers any session reported, with no
 * account in them, so the numbers of the login just left would stay until
 * their windows reset. They are dropped when the login changes instead,
 * whoever changed it: this app, a terminal, or a scheduled switch.
 */
function noteCurrent(accounts: ClaudeAccount[]): void {
  const current = accounts.find((account) => account.current)?.name ?? null;
  if (lastCurrent !== undefined && lastCurrent !== current) forgetClaudeUsage();
  lastCurrent = current;
}

export async function listClaudeAccounts(run: Run = runCommand): Promise<ClaudeAccountsResult> {
  let stdout: string;
  try {
    stdout = await run(['list', '--json']);
  } catch (err) {
    if (isMissingCommand(err)) return { status: 'unavailable' };
    return { status: 'error', message: refusal(err) };
  }
  const result = parseClaudeAccounts(stdout);
  if (!result) return { status: 'error', message: 'claude-account answered something unreadable' };
  noteCurrent(result.accounts);
  return result;
}

/** Runs a command that changes something. Null when it went through. */
async function failure(run: Run, args: string[]): Promise<ClaudeAccountsResult | null> {
  try {
    await run(args);
    return null;
  } catch (err) {
    if (isMissingCommand(err)) return { status: 'unavailable' };
    return { status: 'error', message: refusal(err) };
  }
}

/** The `--at` of a later switch; none for one made now. */
function scheduleArgs(input: Record<string, unknown>): string[] {
  if (input.at === undefined) return [];
  if (typeof input.at !== 'string' || !CLOCK_TIME.test(input.at)) {
    throw new Error('The time of a switch must be given as HH:MM');
  }
  return ['--at', input.at];
}

/**
 * Switches every Claude Code session to `name`, now or at `at` (a clock time,
 * tomorrow when already past). Answers the accounts as they are afterwards,
 * or the command's reason for refusing.
 */
export async function switchClaudeAccount(
  input: unknown,
  run: Run = runCommand,
): Promise<ClaudeAccountsResult> {
  if (!isRecord(input) || typeof input.name !== 'string' || !ACCOUNT_NAME.test(input.name)) {
    throw new Error('Not an account name');
  }
  const args = ['use', input.name, ...scheduleArgs(input)];
  return (await failure(run, args)) ?? listClaudeAccounts(run);
}

/** Drops the scheduled switch, if there is one. */
export async function cancelClaudeAccountSwitch(
  run: Run = runCommand,
): Promise<ClaudeAccountsResult> {
  return (await failure(run, ['cancel'])) ?? listClaudeAccounts(run);
}

/** Forgets which login was current. For tests. */
export function resetClaudeAccounts(): void {
  lastCurrent = undefined;
}
