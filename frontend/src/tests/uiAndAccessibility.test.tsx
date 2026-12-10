import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { isBackendConfigured, isSupabaseConfigured } from '../lib/env';
import { EmptyState, ErrorBanner, Modal } from '../components/ui/Feedback';
import { ScoreBreakdownPanel } from '../components/domain/ScoreBreakdownPanel';
import { AdminLoginPage } from '../pages/public/AdminLoginPage';
import { AuthPage } from '../pages/public/AuthPage';
import { LandingPage } from '../pages/public/LandingPage';

function renderWithProviders(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </AuthProvider>
  );
}

describe('TRACEBACK AI Frontend UI, Security Separation, and WCAG Accessibility', () => {
  it('verifies landing page landmark semantics, skip link, and clean navigation', () => {
    renderWithProviders(<LandingPage />);

    const skipLink = screen.getByRole('link', { name: /skip to main content/i });
    expect(skipLink).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('provides accessible member login/signup controls with Google Auth option', () => {
    renderWithProviders(<AuthPage />, ['/auth']);

    expect(screen.getByRole('heading', { level: 1, name: /welcome back/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in with google/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /show password/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /create an account/i }));
    expect(screen.getByRole('heading', { level: 1, name: /create member account/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign up with google/i })).toBeInTheDocument();
  });

  it('enforces password-only admin authentication without Google OAuth controls', () => {
    renderWithProviders(<AdminLoginPage />, ['/admin/login']);

    expect(
      screen.getByRole('heading', { level: 1, name: /platform admin sign in/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/administrator email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /google/i })).not.toBeInTheDocument();
  });

  it('renders transparent unavailable signals and unbroken h3 subheadings in ScoreBreakdownPanel', () => {
    const { container } = render(
      <ScoreBreakdownPanel
        breakdown={{
          visual_similarity: {
            available: false,
            score: null,
            weight: 0.4,
            reason: 'Visual embedding search not configured.'
          },
          description_similarity: { available: true, score: 85, weight: 0.25, normalized_weight: 0.42 },
          item_characteristics: { available: true, score: 90, weight: 0.15, normalized_weight: 0.25 },
          location_proximity: { available: true, score: 75, weight: 0.1, normalized_weight: 0.17 },
          time_proximity: { available: true, score: 80, weight: 0.1, normalized_weight: 0.16 }
        }}
        matchingAttributes={['Same brand (Nike)', 'Same black finish']}
        conflictingAttributes={[]}
        explanation="Weights normalized over available signals without private clue exposure."
      />
    );

    expect(container.querySelectorAll('h4')).toHaveLength(0);
    expect(container.querySelectorAll('h3')).toHaveLength(3);
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByText(/same brand \(nike\)/i)).toBeInTheDocument();
  });

  it('supports accessible alerts, EmptyState h2 headings, and Escape dismissal on Modal', () => {
    const onRetry = vi.fn();
    const onClose = vi.fn();

    render(
      <>
        <ErrorBanner message="Network timeout" onRetry={onRetry} />
        <EmptyState title="No items recorded" description="Submit a report to get started." />
        <Modal open={true} onClose={onClose} title="Inspect Report">
          <p>Dialog content</p>
        </Modal>
      </>
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Network timeout');
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('heading', { level: 2, name: /no items recorded/i })).toBeInTheDocument();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', 'modal-title');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('evaluates environment configuration helpers safely', () => {
    expect(typeof isSupabaseConfigured()).toBe('boolean');
    expect(isBackendConfigured('localhost')).toBe(true);
    expect(isBackendConfigured('tracebackai-phi.vercel.app')).toBe(false);
  });
});
