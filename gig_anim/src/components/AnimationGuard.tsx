import React from 'react';

/**
 * Keeps a failing animation from taking the whole app down: it shows nothing,
 * and the next song goes on as usual. Give it a key that changes with what it
 * shows.
 */
export class AnimationGuard extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
