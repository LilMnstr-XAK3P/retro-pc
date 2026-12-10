import { Link } from 'react-router-dom';
import { CalendarClock, Mail, Phone } from 'lucide-react';
import { profile, socialLinks } from '../data/profile';
import { copyrightLine } from '../data/siteConfig';
import { ExternalLink } from './ExternalLink';
import { ContactButton } from './ContactButton';
import { useHref } from '../classic/base';

export function Footer() {
  const activeSocial = socialLinks.filter((s) => s.url);
  const href = useHref();

  return (
    <footer className="no-print border-t border-stone-200 bg-stone-100/70 dark:border-stone-800 dark:bg-stone-900/50">
      <div className="container-content grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <p className="font-semibold text-stone-900 dark:text-white">{profile.name}</p>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{profile.primaryTitle}</p>
          <p className="text-sm text-stone-600 dark:text-stone-400">{profile.institution}</p>
        </div>
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Contact
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {profile.emails.map((email) => (
              <li key={email.label}>
                <ContactButton
                  encoded={email.addressEnc}
                  kind="email"
                  label={email.label}
                  ariaLabel={`Email ${email.label.toLowerCase()} — ${email.purpose}`}
                  icon={<Mail className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="link inline-flex items-center gap-1.5 bg-transparent p-0"
                  fallbackHref={profile.personalBookingUrl}
                />
              </li>
            ))}
            {profile.office && (
              <li>
                <ContactButton
                  encoded={profile.office.phoneEnc}
                  kind="phone"
                  label="Call office"
                  ariaLabel={`Call ${profile.shortName}'s office`}
                  icon={<Phone className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="link inline-flex items-center gap-1.5 bg-transparent p-0"
                  fallbackHref={profile.personalBookingUrl}
                />
              </li>
            )}
            <li>
              <ExternalLink
                href={profile.personalBookingUrl}
                className="link inline-flex items-center gap-1.5"
              >
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                Book a meeting
              </ExternalLink>
            </li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Profiles
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {activeSocial.map((s) => (
              <li key={s.id}>
                <ExternalLink href={s.url} className="link">
                  {s.label}
                </ExternalLink>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-stone-200 dark:border-stone-800">
        <div className="container-content flex flex-col gap-2 py-4 text-xs text-stone-500 dark:text-stone-400 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p>{copyrightLine()}</p>
            <p>Independently operated personal and educational website.</p>
          </div>
          <p>
            {/* Privacy and Terms live in the desktop's legal windows. */}
            <a href="/privacy" className="link">
              Privacy Policy
            </a>
            {' | '}
            <a href="/terms" className="link">
              Terms of Service
            </a>
            {' | '}
            <Link to={href('/contact')} className="link">
              Contact
            </Link>
            {' | '}
            <Link to={href('/cv')} className="link">
              Curriculum Vitae
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
