import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { OpenWorld3DCanvasProps } from './OpenWorld3DCanvas';

const LazyOpenWorld3DCanvas = lazy(() =>
  import('./OpenWorld3DCanvas').then((mod) => ({ default: mod.OpenWorld3DCanvas }))
);

interface ErrorBoundaryState {
  hasError: boolean;
}

class WebGlErrorBoundary extends Component<{ children: ReactNode; onError?: () => void }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export function OpenWorldViewport(props: OpenWorld3DCanvasProps) {
  return (
    <WebGlErrorBoundary onError={() => props.onWebGlStatus?.(false)}>
      <Suspense fallback={<div className="h-full w-full bg-slate-950" />}>
        <LazyOpenWorld3DCanvas {...props} />
      </Suspense>
    </WebGlErrorBoundary>
  );
}
