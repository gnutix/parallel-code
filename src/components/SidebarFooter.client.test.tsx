import { render } from 'solid-js/web';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/ipc', () => ({ invoke: vi.fn(async () => undefined) }));

import { IPC } from '../../electron/ipc/channels';
import { invoke } from '../lib/ipc';
import { getLocalDateKey } from '../lib/date';
import { setStore, store } from '../store/core';
import { addQuickEditProject } from '../store/projects';
import { SidebarFooter } from './SidebarFooter';

const disposers: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(invoke).mockClear();
  // happy-dom lays nothing out; the tip needs its anchor to have a box.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(20, 600, 200, 24),
  );
  setStore('featureHintsEnabled', true);
  setStore('seenFeatureHints', []);
  setStore('showSidebarProgress', true);
  setStore('completedTaskDate', getLocalDateKey());
  setStore('remoteAccess', { enabled: false, connectedClients: 0 });
});

afterEach(() => {
  disposers.splice(0).forEach((dispose) => dispose());
  vi.runAllTimers();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function mountWithMergesToday(count: number): void {
  setStore('completedTaskCount', count);
  const host = document.createElement('div');
  document.body.append(host);
  disposers.push(render(() => <SidebarFooter onConnectPhone={() => {}} />, host));
  // The tip waits a moment once it could show.
  vi.advanceTimersByTime(650);
}

const starTip = () =>
  [...document.querySelectorAll<HTMLElement>('[role="note"]')].find((n) =>
    n.textContent?.includes('Star on GitHub'),
  );
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label);
/** The workspace's tools sit in a menu beside the heading. */
const menuItem = (label: string) => {
  document.querySelector<HTMLButtonElement>('[aria-label="Workspace actions"]')?.click();
  return [...document.querySelectorAll('[role="menuitem"]')].find((b) =>
    b.textContent?.startsWith(label),
  );
};

describe('SidebarFooter star request', () => {
  it('waits for the third merge of the day', () => {
    mountWithMergesToday(2);
    expect(starTip()).toBeUndefined();
  });

  it('asks once after three merges today and opens the repository when taken', () => {
    mountWithMergesToday(3);
    expect(starTip()?.textContent).toContain('A productive day');

    button('Star on GitHub')?.click();
    expect(invoke).toHaveBeenCalledWith(IPC.ShellOpenExternal, {
      url: 'https://github.com/johannesjo/parallel-code',
    });
    expect(store.seenFeatureHints).toEqual(['github-star']);
    expect(starTip()).toBeUndefined();
  });

  it('never asks again once declined', () => {
    mountWithMergesToday(3);
    button('No thanks')?.click();
    expect(store.seenFeatureHints).toEqual(['github-star']);
    expect(invoke).not.toHaveBeenCalledWith(IPC.ShellOpenExternal, expect.anything());
    expect(starTip()).toBeUndefined();
  });
});

describe('SidebarFooter workspace menu', () => {
  const labels = () =>
    [...document.querySelectorAll('[role="menuitem"]')].map(
      (item) => item.querySelector('.chat-menu-label')?.textContent,
    );

  it('keeps the tools in a menu, not in the sidebar', () => {
    setStore('showSidebarTips', true);
    mountWithMergesToday(0);
    expect(button('Thinking')).toBeUndefined();

    menuItem('Thinking');
    expect(labels()).toEqual(['Phone access', 'Thinking', 'Contribute', 'Shortcuts']);
  });

  it('leaves Shortcuts out without sidebar tips', () => {
    setStore('showSidebarTips', false);
    mountWithMergesToday(0);
    menuItem('Thinking');
    expect(labels()).not.toContain('Shortcuts');
  });

  it('opens phone access from the menu and shows a connected phone beside the heading', () => {
    const onConnectPhone = vi.fn();
    setStore('remoteAccess', { enabled: true, connectedClients: 1 });
    setStore('completedTaskCount', 0);
    const host = document.createElement('div');
    document.body.append(host);
    disposers.push(render(() => <SidebarFooter onConnectPhone={onConnectPhone} />, host));

    expect(document.querySelector('[aria-label="Phone connected"]')).not.toBeNull();
    (menuItem('Phone access') as HTMLElement | undefined)?.click();
    expect(onConnectPhone).toHaveBeenCalledOnce();
  });
});

describe('SidebarFooter contribute entry', () => {
  it('opens the contribute dialog, with or without sidebar tips', () => {
    setStore('showSidebarTips', false);
    mountWithMergesToday(0);

    (menuItem('Contribute') as HTMLElement | undefined)?.click();

    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe(
      'Contribute to Parallel Code',
    );
  });
});

describe('SidebarFooter Files entry', () => {
  const target = { projectRoot: '/copies/a', documentPath: 'a.html', sourcePath: '/work/a.html' };

  beforeEach(() => setStore('documentWorkspacesEnabled', true));
  afterEach(() => {
    setStore('projects', []);
    setStore('documentWorkspacesEnabled', false);
  });

  it('stays hidden while no file opened from a task was kept', () => {
    addQuickEditProject(target, true);
    mountWithMergesToday(0);
    expect(menuItem('Thinking')).toBeDefined();
    expect(menuItem('Files')).toBeUndefined();
  });

  it('opens the list once a file is kept', () => {
    addQuickEditProject(target, false);
    mountWithMergesToday(0);

    (menuItem('Files') as HTMLElement | undefined)?.click();

    expect(document.querySelector('[role="dialog"] h2')?.textContent?.trim()).toBe('Files');
  });
});
