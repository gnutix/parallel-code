# Switching Claude accounts

If you use Claude Code with more than one account, such as a work seat and a personal plan, the sidebar can show which one is in use and switch to another, now or at a set time. A switch moves every Claude Code session on the computer at once: the ones in Parallel Code and the ones in a terminal.

Parallel Code does not keep or read your Claude logins. It shows this control only when a `claude-account` command is on your `PATH`, and that command does the work. Claude Code has no account switch of its own, so the command is yours to supply: a script that keeps each account's login and puts the wanted one in place. Without it, nothing changes in the app.

## In the app

The last row of the sidebar names the current account and its plan. Its menu lists the accounts:

- Pick another account to switch to it now.
- **Switch later…** takes an account and a time. The command makes the switch by itself at that time, whether or not Parallel Code is open. The row then reads `then <account> at <time>`, and the menu offers to cancel it.
- An account the command has no stored login for is listed but cannot be picked.

After a switch the Claude usage meter empties, because its numbers were the other account's. It fills again when a session reports under the new login.

## What the command must answer

Parallel Code runs three commands and nothing else. Arguments are passed as they are, without a shell.

### `claude-account list --json`

Prints one JSON object. Parallel Code reads these keys and ignores any other:

```json
{
  "accounts": [
    {
      "name": "work",
      "email": "ada@example.com",
      "organization": "Acme",
      "plan": "team",
      "login": true,
      "current": true
    }
  ],
  "scheduled": { "name": "home", "at": "2026-12-21T14:32:00+01:00" }
}
```

- `name` is what the other commands take. It must start with a letter or digit and hold only letters, digits, `.`, `_` and `-`, at most 64 characters; an account with another name is left out.
- `email`, `organization` and `plan` are shown as they are, and may be `null`.
- `login` says whether `use` can switch to the account.
- `current` marks the account in use. None is marked when the login in use is not one the command keeps.
- `scheduled` is the pending switch, with `at` in ISO 8601, or `null`.

The app runs this when it starts, every minute, when its window comes forward and when the menu opens, so it should be quick and change nothing.

### `claude-account use <name>` and `claude-account use <name> --at HH:MM`

Switches now, or schedules the switch for that clock time (tomorrow when the time has passed). Exit status 0 means done. On any other status, the last line written to standard error is shown to the user, without a leading `claude-account:`.

### `claude-account cancel`

Drops the scheduled switch.
