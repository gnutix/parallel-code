import { afterEach, describe, expect, it } from 'vitest';
import { askCodeEnv } from './ask-code.js';
import {
  claudeAccountEnv,
  inheritClaudeAccount,
  resetClaudeAccountChoices,
  setProjectClaudeAccount,
  setTaskClaudeAccount,
} from './claude-account-choice.js';
import { setProjectAgentEnv } from './project-env.js';

afterEach(() => {
  resetClaudeAccountChoices();
  setProjectAgentEnv('project', {});
});

describe('claudeAccountEnv', () => {
  it('sets nothing where no account was chosen', () => {
    expect(claudeAccountEnv('task', 'project')).toEqual({});
    setTaskClaudeAccount('task', null);
    expect(claudeAccountEnv('task', 'project')).toEqual({});
  });

  it("puts the task's account before the project's default", () => {
    setProjectClaudeAccount('project', 'home');
    setTaskClaudeAccount('task', 'work');
    expect(claudeAccountEnv('task', 'project')).toEqual({ CLAUDE_ACCOUNT: 'work' });
  });

  it("keeps a task on the computer's login whatever the project's default", () => {
    setProjectClaudeAccount('project', 'home');
    setTaskClaudeAccount('task', null);
    expect(claudeAccountEnv('task', 'project')).toEqual({});
  });

  it("uses the project's default for a run that is no known task's", () => {
    setProjectClaudeAccount('project', 'home');
    expect(claudeAccountEnv('project-chat', 'project')).toEqual({ CLAUDE_ACCOUNT: 'home' });
    expect(claudeAccountEnv(undefined, 'project')).toEqual({ CLAUDE_ACCOUNT: 'home' });
  });

  it('lets conversations go on without asking only where the user moved them', () => {
    setTaskClaudeAccount('task', 'home', true);
    expect(claudeAccountEnv('task', 'project')).toEqual({
      CLAUDE_ACCOUNT: 'home',
      CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: '1',
    });
    setTaskClaudeAccount('task', null, true);
    expect(claudeAccountEnv('task', 'project')).toEqual({
      CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: '1',
    });
  });

  it('gives a sub-task the account of the task that starts it', () => {
    setProjectClaudeAccount('project', 'home');
    setTaskClaudeAccount('parent', 'work', true);
    inheritClaudeAccount('child', 'parent');
    expect(claudeAccountEnv('child', 'project')).toEqual({ CLAUDE_ACCOUNT: 'work' });

    setTaskClaudeAccount('plain', null);
    inheritClaudeAccount('plain-child', 'plain');
    expect(claudeAccountEnv('plain-child', 'project')).toEqual({});
  });

  it.each(['--x', 'a b', '', 3, {}])('refuses the name %j', (name) => {
    expect(() => setTaskClaudeAccount('task', name)).toThrow('Not an account name');
    expect(() => setProjectClaudeAccount('project', name)).toThrow('Not an account name');
  });
});

describe("the app's own Claude calls", () => {
  it("run on the task's account, over the project's variables", () => {
    setProjectAgentEnv('project', { CLAUDE_ACCOUNT: 'from-env', OTHER: 'kept' });
    setTaskClaudeAccount('task', 'work');
    const env = askCodeEnv(undefined, 'project', 'task');
    expect(env.CLAUDE_ACCOUNT).toBe('work');
    expect(env.OTHER).toBe('kept');
  });
});
