import React, { useState } from 'react';
import { useAuthStore } from '../../stores/authStore';

interface LoginFormProps {
  onSwitchToSignup: () => void;
  /** "Forgot your password?" */
  onForgotPassword?: () => void;
}

export default function LoginForm({ onSwitchToSignup, onForgotPassword }: LoginFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { login, isLoading, error, clearError } = useAuthStore();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login(email, password);
    } catch {
      // Error is handled by the store
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="bg-ui-surface rounded-2xl border border-ui-border shadow-pop p-8">
        <h2 className="mb-6 text-center text-2xl font-semibold tracking-tight text-ui-fg">
          Sign in to MavisDraw
        </h2>

        {error && (
          <div className="mb-4 p-3 bg-ui-danger/[0.07] border border-ui-danger/25 rounded-md text-ui-danger text-sm">
            {error}
            <button onClick={clearError} className="ml-2 text-ui-danger hover:text-ui-danger">
              ×
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-ui-fg mb-1">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="ui-input h-10"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-ui-fg mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="ui-input h-10"
              placeholder="Enter your password"
            />
            {onForgotPassword && (
              <button
                type="button"
                onClick={onForgotPassword}
                className="mt-1 text-xs text-ui-accent hover:text-ui-accent-hover"
              >
                Forgot your password?
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="ui-btn ui-btn-primary h-10 w-full text-sm"
          >
            {isLoading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-ui-muted">
          Don't have an account?{' '}
          <button
            onClick={onSwitchToSignup}
            className="text-ui-accent hover:text-ui-accent-hover font-medium"
          >
            Sign up
          </button>
        </p>
      </div>
    </div>
  );
}
