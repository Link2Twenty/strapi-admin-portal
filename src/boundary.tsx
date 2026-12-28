import { Component, Suspense } from "react";

// Types
import type { ReactNode } from "react";

type BoundaryProps = { id: string; children: ReactNode };

/**
 * Keeps an injected component from affecting the others, which all share a React root. Without it
 * a crash would unmount every injection, and a component that suspends would hold them all up.
 */
class Boundary extends Component<BoundaryProps, { hasCrashed: boolean }> {
  state = { hasCrashed: false };

  static getDerivedStateFromError() {
    return { hasCrashed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(
      `The component of injection ${this.props.id} crashed:`,
      error
    );
  }

  componentDidUpdate(previous: BoundaryProps) {
    // Try again when the component gets new props
    if (this.state.hasCrashed && previous.children !== this.props.children) {
      this.setState({ hasCrashed: false });
    }
  }

  render() {
    if (this.state.hasCrashed) return null;
    return <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}

export default Boundary;
