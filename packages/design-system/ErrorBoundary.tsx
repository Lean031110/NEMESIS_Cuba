import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './Button';
import { StatusBanner } from './StatusBanner';

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
  readonly title?: string;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Error de interfaz', error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <StatusBanner
          tone="danger"
          title={this.props.title ?? 'La interfaz encontró un error'}
          action={
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Recargar
            </Button>
          }
        >
          No se pudo mostrar esta sección. Recarga la página para volver a intentarlo.
        </StatusBanner>
      );
    }
    return this.props.children;
  }
}
