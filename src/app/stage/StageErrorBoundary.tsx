import React from 'react';

import { Button } from '../ui/button.js';

const FALLBACK_STYLE: React.CSSProperties = {
  'alignItems': 'center',
  'color': 'var(--foreground-muted)',
  'display': 'flex',
  'flexDirection': 'column',
  'fontSize': '12px',
  'gap': '8px',
  'height': '100%',
  'justifyContent': 'center',
  'width': '100%'
};

type PropsType = {
  'children': React.ReactNode;
  /**
   * Called after the boundary clears its own caught error. The parent must
   * remount the failed subtree with a genuinely fresh lazy() reference (a
   * `React.lazy()` object caches a rejected import forever — remounting the
   * SAME reference just replays the cached failure) so the retry actually
   * re-attempts the dynamic import, not just re-renders the old rejection.
   */
  'onRetry': () => void;
};

type StateType = {
  'error': Error | null;
};

/**
 * StageErrorBoundary — catches a failed dynamic import of a lazy-loaded
 * stage view (e.g. a stale dev-server module graph rejecting the
 * GraphExplorer.tsx chunk fetch) so it renders a small recoverable surface
 * instead of unmounting the whole app shell to a black screen.
 *
 * React only exposes componentDidCatch/getDerivedStateFromError on class
 * components — there is no hook equivalent, so this is deliberately a class.
 *
 * @module
 */
export class StageErrorBoundary extends React.Component<PropsType, StateType> {
  override state: StateType = { 'error': null };

  static getDerivedStateFromError(error: Error): StateType {
    return { 'error': error };
  }

  override componentDidCatch(error: Error): void {
    globalThis.console.error('[StageErrorBoundary] stage view failed to load', error);
  }

  private readonly _handleRetry = (): void => {
    this.setState({ 'error': null });
    this.props.onRetry();
  };

  override render(): React.ReactNode {
    if (this.state.error !== null) {
      return (
        <div style={FALLBACK_STYLE}>
          <p>This view failed to load.</p>
          <Button onClick={this._handleRetry} size="sm" type="button">Retry</Button>
        </div>
      );
    }
    return this.props.children;
  }
}
