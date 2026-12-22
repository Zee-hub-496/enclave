import { Component, type ReactNode } from 'react';

/** Code mein ghalti ho to khali safed screen ke bajaye bahar nikalne ka raasta. Messages server par mehfooz rehte hain. */
export class Boundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="boot" role="alert">
        <p>Something went wrong. Your messages are safe.</p>
        <button className="primary" onClick={() => location.reload()}>Reload Enclave</button>
      </div>
    );
  }
}
