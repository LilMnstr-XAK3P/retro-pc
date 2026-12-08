import type { ReactNode } from 'react';
import { mailtoHref, telHref } from '../lib/contact';

interface ContactButtonProps {
  /** Base64-encoded address/phone (never the raw value). */
  encoded: string;
  kind: 'email' | 'phone';
  /** Visible button text, e.g. "Email me" or "Call office". */
  label: string;
  /** Accessible name (does not expose the address). */
  ariaLabel: string;
  /** Optional subject line for email. */
  subject?: string;
  className?: string;
  icon?: ReactNode;
  /** Optional no-JS fallback (e.g. the booking link). */
  fallbackHref?: string;
  fallbackLabel?: string;
}

/**
 * Renders a contact control whose destination (email/phone) is NOT present in
 * the markup. The `mailto:` / `tel:` is assembled only when the user activates
 * the control, so email harvesters scraping the static HTML find nothing.
 */
export function ContactButton({
  encoded,
  kind,
  label,
  ariaLabel,
  subject,
  className,
  icon,
  fallbackHref,
  fallbackLabel,
}: ContactButtonProps) {
  const activate = () => {
    const href = kind === 'email' ? mailtoHref(encoded, subject) : telHref(encoded);
    window.location.href = href;
  };

  return (
    <>
      <button
        type="button"
        onClick={activate}
        aria-label={ariaLabel}
        className={className ?? 'btn-secondary'}
      >
        {icon}
        {label}
      </button>
      {fallbackHref && (
        <noscript>
          <a href={fallbackHref} className="link">
            {fallbackLabel ?? 'Schedule a meeting'}
          </a>
        </noscript>
      )}
    </>
  );
}
