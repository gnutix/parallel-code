# Switching Claude accounts

If you use Claude Code with more than one account, such as a work seat and a personal plan, the sidebar can show which one is in use and switch to another, now or at a set time. A switch moves every Claude Code session on the computer at once: the ones in Parallel Code and the ones in a terminal.

Parallel Code does not keep or read your Claude logins. It shows this control only when a `claude-account` command is on your `PATH`, and that command does the work. Claude Code has no account switch of its own, so the command is yours to supply: a script that keeps each account's login and puts the wanted one in place. Without it, nothing changes in the app.

## In the app

The last row of the sidebar names the current account and its plan. Its menu lists the accounts:

- Pick another account to switch to it now.
- **Switch later…** takes an account and a time. The command makes the switch by itself at that time, whether or not Parallel Code is open. The row then reads `then <account> at <time>`, and the menu offers to cancel it.
- An account the command has no stored login for is listed but cannot be picked.

After a switch the Claude usage meter empties, because its numbers were the other account's. It fills again when a session reports under the new login.

## An account for one project or one task

Tasks can also run on different accounts at the same time, when the command keeps a token for an account (`token` below):

- **Project settings → Tasks → Claude account** sets the account the project's new tasks start on. Tasks that exist keep theirs. It also applies to what runs outside any task, such as the project chat.
- **New task → Claude account** starts from the project's and can pick another, or the computer's.
- **Right-click a task → Claude account** moves it. Its running Claude agents restart and continue their conversations, so the conversation so far is sent to the new account; the app asks first.

Such a task stays on its account when the computer's is switched, and its header names the account. Sub-tasks run on the account of the task that starts them, and so do the app's own Claude calls for the task (cards, reviews, tours) and its shells. Docker tasks always use the container's login.

Claude Code gives a session that runs on a token no claude.ai connectors and no Remote Control, and Claude in Chrome was not available either when we tried. Such tasks are also left out of the Claude usage meter, which shows the computer's account.

The app starts these agents with `CLAUDE_ACCOUNT=<name>` in their environment and nothing more. Your `claude` must turn that into the account's credentials, for example a wrapper script that sets `CLAUDE_CODE_OAUTH_TOKEN` from the token that `claude setup-token` made, and should refuse a name it has no token for.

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
      "token": false,
      "current": true
    }
  ],
  "scheduled": { "name": "home", "at": "2026-12-21T14:32:00+01:00" }
}
```

- `name` is what the other commands take. It must start with a letter or digit and hold only letters, digits, `.`, `_` and `-`, at most 64 characters; an account with another name is left out.
- `email`, `organization` and `plan` are shown as they are, and may be `null`.
- `login` says whether `use` can switch to the account.
- `token` says whether `CLAUDE_ACCOUNT=<name>` works, so projects and tasks can be given the account.
- `current` marks the account in use. None is marked when the login in use is not one the command keeps.
- `scheduled` is the pending switch, with `at` in ISO 8601, or `null`.

The app runs this when it starts, every minute, when its window comes forward and when the menu opens, so it should be quick and change nothing.

### `claude-account use <name>` and `claude-account use <name> --at HH:MM`

Switches now, or schedules the switch for that clock time (tomorrow when the time has passed). Exit status 0 means done. On any other status, the last line written to standard error is shown to the user, without a leading `claude-account:`.

### `claude-account cancel`

Drops the scheduled switch.
