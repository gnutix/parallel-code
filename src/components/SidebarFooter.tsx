import { createMemo, createEffect, createSignal, onCleanup, Show } from 'solid-js';
import {
  store,
  toggleHelpDialog,
  openThinkingSpace,
  setWorkspaceToolsCollapsed,
  hasAnyCoordinatorTask,
  startMCPStatusPolling,
  stopMCPStatusPolling,
} from '../store/store';
import { theme } from '../lib/theme';
import { alt, mod } from '../lib/platform';
import { ClaudeAccountSwitcher } from './ClaudeAccountSwitcher';
import { ContributeDialog } from './ContributeDialog';
import { ChevronDownAltIcon, GitPullRequestIcon, IdeaIcon, KeyboardIcon, PhoneIcon } from './icons';

/** Compact utilities, shared by every theme. */
export function SidebarFooter(props: { onConnectPhone: () => void }) {
  const [showContribute, setShowContribute] = createSignal(false);
  const hasCoordinator = createMemo(() => hasAnyCoordinatorTask());
  const phoneConnected = () =>
    store.remoteAccess.enabled && store.remoteAccess.connectedClients > 0;

  createEffect(() => {
    if (hasCoordinator()) {
      startMCPStatusPolling();
    } else {
      stopMCPStatusPolling();
    }
  });

  onCleanup(() => stopMCPStatusPolling());

  const mcpOk = () => store.mcpStatus.running;

  return (
    <div class="sidebar-footer">
      <Show when={hasCoordinator()}>
        <div class="sidebar-footer-connection">
          <div
            style={{
              width: '8px',
              height: '8px',
              'border-radius': '50%',
              background: mcpOk() ? theme.success : theme.error,
              'flex-shrink': '0',
            }}
          />
          <span>MCP {mcpOk() ? 'Connected' : 'Disconnected'}</span>
        </div>
      </Show>

      <div class="sidebar-footer-tools">
        <h2 class="sidebar-footer-heading">
          <button
            type="button"
            class="projects-toggle sidebar-footer-toggle"
            onClick={() => setWorkspaceToolsCollapsed(!store.workspaceToolsCollapsed)}
            aria-expanded={!store.workspaceToolsCollapsed}
            aria-controls="sidebar-workspace-tools"
            title={
              store.workspaceToolsCollapsed ? 'Expand workspace tools' : 'Collapse workspace tools'
            }
          >
            <ChevronDownAltIcon size={16} />
            <span>Workspace</span>
            {/* The Phone access row shows this while it is in view. */}
            <Show when={store.workspaceToolsCollapsed && phoneConnected()}>
              <span
                class="sidebar-footer-connected-dot"
                role="img"
                aria-label="Phone connected"
                title="Phone connected"
              />
            </Show>
          </button>
        </h2>
        <div
          class="projects-collapser"
          classList={{ 'is-collapsed': store.workspaceToolsCollapsed }}
          inert={store.workspaceToolsCollapsed}
        >
          <div class="projects-clip">
            <div id="sidebar-workspace-tools" class="sidebar-footer-actions">
              <button
                onClick={() => props.onConnectPhone()}
                title={
                  phoneConnected()
                    ? 'Phone connected: manage remote access'
                    : 'Connect a phone for remote access'
                }
                type="button"
                class="sidebar-footer-action"
                aria-label={
                  phoneConnected() ? 'Phone connected: manage remote access' : 'Connect phone'
                }
              >
                <PhoneIcon size={14} />
                <span>Phone access</span>
                <Show when={phoneConnected()}>
                  <span class="sidebar-footer-connected-dot" aria-hidden="true" />
                </Show>
              </button>
              <button
                onClick={() => openThinkingSpace('list')}
                title={`Thinking tours: write an idea out card by card (${mod}+Shift+K for a new one)`}
                type="button"
                class="sidebar-footer-action"
              >
                <IdeaIcon size={14} />
                Thinking
              </button>
              <button
                onClick={() => setShowContribute(true)}
                title="Contribute to Parallel Code: pick an upstream issue and work on it as a task"
                type="button"
                class="sidebar-footer-action"
              >
                <GitPullRequestIcon size={14} />
                Contribute
              </button>

              <Show when={store.showSidebarTips}>
                <button
                  type="button"
                  class="sidebar-footer-action sidebar-footer-shortcuts"
                  onClick={() => toggleHelpDialog(true)}
                  title={`Keyboard shortcuts (${mod}+/). Switch panels with ${alt}+Arrows.`}
                >
                  <span class="sidebar-footer-action-label">
                    <KeyboardIcon size={14} />
                    Shortcuts
                  </span>
                  <kbd>{mod} /</kbd>
                </button>
              </Show>
            </div>
          </div>
        </div>
      </div>

      <ClaudeAccountSwitcher />
      <ContributeDialog open={showContribute()} onClose={() => setShowContribute(false)} />
    </div>
  );
}
