import * as React from "react";

export interface ErrorBoundaryProps {
  fallbackTitle?: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            padding: "16px",
            margin: "12px",
            background: "#fff1f0",
            border: "1px solid #ffccc7",
            borderRadius: "6px",
            color: "#a8071a",
            fontSize: "12px",
          }}
          role="alert"
        >
          <strong style={{ display: "block", marginBottom: "4px" }}>
            {this.props.fallbackTitle || "An error occurred in this section"}
          </strong>
          <p style={{ margin: "0 0 8px 0" }}>
            {this.state.error?.message || "Something went wrong. The canvas remains safe."}
          </p>
          <button
            type="button"
            style={{
              background: "#fff",
              border: "1px solid #ffa39e",
              borderRadius: "4px",
              padding: "4px 10px",
              cursor: "pointer",
              fontSize: "11px",
              fontWeight: 600,
              color: "#cf1322",
            }}
            onClick={() => this.setState({ hasError: false, error: undefined })}
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
