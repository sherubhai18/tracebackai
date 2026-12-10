import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function BrandLogo({
  subtitle,
  compact = false
}: {
  subtitle?: string;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#EAE4FA] bg-white p-0.5 shadow-[0_2px_8px_rgba(36,26,58,0.06)]">
        <img
          src="/logo-mark.jpg"
          alt={compact ? 'TRACEBACK AI' : ''}
          aria-hidden={!compact}
          width={36}
          height={36}
          decoding="async"
          className="h-full w-full rounded-lg object-cover"
        />
      </div>
      {!compact && (
        <div className="flex flex-col">
          <span className="text-[15px] font-bold tracking-[-0.02em] text-[#241A3A] leading-tight">
            TRACEBACK <span className="text-[#6D3BE8]">AI</span>
          </span>
          {subtitle && (
            <span className="mt-0.5 inline-flex w-fit items-center rounded-md bg-[#F7F5FF] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6D3BE8]">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

export function buttonClasses(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className = ''
): string {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-xl font-medium tracking-[-0.01em] transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-55';
  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-[#6D3BE8] text-white hover:bg-[#5B2FD1] shadow-[0_1px_2px_rgba(36,26,58,0.12),0_4px_12px_rgba(109,59,232,0.18)]',
    secondary:
      'bg-white text-[#241A3A] border border-[#EAE4FA] hover:border-[#6D3BE8]/40 hover:bg-[#F7F5FF]/70',
    ghost: 'bg-transparent text-[#64748B] hover:bg-[#F7F5FF] hover:text-[#241A3A]',
    danger: 'bg-red-600 text-white hover:bg-red-700'
  };
  const sizes: Record<ButtonSize, string> = {
    sm: 'h-9 px-3.5 text-xs',
    md: 'h-11 px-4.5 text-sm',
    lg: 'h-12 px-6 text-sm'
  };

  return `${base} ${variants[variant]} ${sizes[size]} ${className}`.trim();
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  disabled,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      className={buttonClasses(variant, size, className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading && (
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}

export function Card({
  id,
  className = '',
  lavender = false,
  children
}: {
  id?: string;
  className?: string;
  lavender?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      className={`rounded-2xl border border-[#EAE4FA]/90 ${
        lavender ? 'bg-[#F7F5FF]' : 'bg-white'
      } shadow-[0_1px_2px_rgba(36,26,58,0.03)] ${className}`}
    >
      {children}
    </div>
  );
}
