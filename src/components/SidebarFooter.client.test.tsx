import { render } from 'solid-js/web';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/ipc', () => ({ invoke: vi.fn(async () => undefined) }));

import { getLocalDateKey } from '../lib/date';
import { setStore, store } from '../store/core';
import { SidebarFooter } from './SidebarFooter';

const disposers: (() => void)[] = [];

beforeEach(() => {
  setStore('workspaceToolsCollapsed', false);
  setStore('remoteAccess', { enabled: false, connectedClients: 0 });
});

afterEach(() => {
  disposers.splice(0).forEach((dispose) => dispose());
  document.body.replaceChildren();
});

function mount(): HTMLElement {
  const host = document.createElement('div');
  document.body.append(host);
  disposers.push(render(() => <SidebarFooter onConnectPhone={() => {}} />, host));
  return host;
}

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label);

describe('SidebarFooter', () => {
  it('shows no merge count, however many tasks merged today', () => {
    setStore({ completedTaskDate: getLocalDateKey(), completedTaskCount: 5 });

    expect(mount().textContent).not.toContain('Merged today');
  });

  it('opens the contribute dialog, with or without sidebar tips', () => {
    setStore('showSidebarTips', false);
    mount();

    button('Contribute')?.click();

    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe(
      'Contribute to Parallel Code',
    );
  });
});

describe('SidebarFooter workspace heading', () => {
  const tools = () => document.getElementById('sidebar-workspace-tools');
  const folded = () => tools()?.closest('[inert]') !== null;
  const headingDot = () => document.querySelector('h2 [aria-label="Phone connected"]');

  it('starts open and folds the tools out of reach', () => {
    mount();
    const heading = button('Workspace');
    expect(heading?.getAttribute('aria-expanded')).toBe('true');
    expect(folded()).toBe(false);

    heading?.click();
    expect(store.workspaceToolsCollapsed).toBe(true);
    expect(heading?.getAttribute('aria-expanded')).toBe('false');
    expect(folded()).toBe(true);

    heading?.click();
    expect(store.workspaceToolsCollapsed).toBe(false);
    expect(folded()).toBe(false);
  });

  it('moves the connected phone dot to the heading while folded', () => {
    setStore('remoteAccess', { enabled: true, connectedClients: 1 });
    mount();
    expect(headingDot()).toBeNull();

    button('Workspace')?.click();
    expect(headingDot()).not.toBeNull();

    setStore('remoteAccess', 'connectedClients', 0);
    expect(headingDot()).toBeNull();
  });
});
