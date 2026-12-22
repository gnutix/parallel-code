import { render } from 'solid-js/web';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/ipc', () => ({ invoke: vi.fn(async () => undefined) }));

import { getLocalDateKey } from '../lib/date';
import { setStore } from '../store/core';
import { SidebarFooter } from './SidebarFooter';

const disposers: (() => void)[] = [];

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
