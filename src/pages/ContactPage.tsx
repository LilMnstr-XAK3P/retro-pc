import { CalendarClock, Mail, MapPin, Phone, QrCode } from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { ExternalLink } from '../components/ExternalLink';
import { ContactButton } from '../components/ContactButton';
import { useSeo } from '../hooks/useSeo';
import { profile, socialLinks } from '../data/profile';
import { siteConfig } from '../data/siteConfig';

export function ContactPage() {
  useSeo(
    'Contact',
    `Contact ${profile.name} for collaboration, speaking, media, and academic partnerships.`,
  );

  const activeSocial = socialLinks.filter((s) => s.url);
  const pendingSocial = socialLinks.filter((s) => !s.url);

  return (
    <div className="container-content max-w-3xl space-y-10 py-10">
      <SectionHeading
        as="h1"
        title="Contact"
        subtitle="Open to collaboration on cybersecurity education, AI in higher education, curriculum development, grant partnerships, student success initiatives, and media inquiries."
      />

      {/* Book an appointment */}
      {profile.personalBookingUrl && (
        <section aria-labelledby="booking-heading">
          <div className="card border-emerald-200/70 bg-emerald-50 p-6 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-white p-2.5 text-brand-700 dark:bg-stone-900 dark:text-brand-400">
                  <CalendarClock className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="booking-heading"
                    className="text-xl font-bold text-stone-900 dark:text-white"
                  >
                    Book an Appointment
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-stone-600 dark:text-stone-400">
                    Book a services chat, a demo or a collaboration call — meetings are held
                    over Google Meet.
                    {profile.bookingUrl && (
                      <>
                        {' '}
                        CSN students:{' '}
                        <a
                          href={profile.bookingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="link"
                        >
                          book Office Hours here
                        </a>
                        .
                      </>
                    )}
                  </p>
                </div>
              </div>
              <a
                href={profile.personalBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
              >
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                Book a meeting
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Email */}
      <section aria-labelledby="email-heading">
        <h2 id="email-heading" className="mb-4 text-xl font-bold text-stone-900 dark:text-white">
          Email
        </h2>
        <div className="space-y-3">
          {profile.emails.map((email) => (
            <div
              key={email.label}
              className="card flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div>
                <p className="eyebrow">{email.label}</p>
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                  {email.purpose}
                </p>
              </div>
              <ContactButton
                encoded={email.addressEnc}
                kind="email"
                label="Email me"
                ariaLabel={`Email ${email.label.toLowerCase()} — ${email.purpose}`}
                icon={<Mail className="h-4 w-4" aria-hidden="true" />}
                className="btn-primary"
                fallbackHref={profile.personalBookingUrl}
              />
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
          Email address hidden from bots — the button opens it in your own mail app.
        </p>
      </section>

      {/* Institution & office */}
      <section aria-labelledby="institution-heading">
        <h2
          id="institution-heading"
          className="mb-4 text-xl font-bold text-stone-900 dark:text-white"
        >
          Office &amp; Institution
        </h2>
        <div className="card space-y-4 p-5">
          <div>
            <p className="font-medium text-stone-900 dark:text-white">{profile.institution}</p>
            <p className="text-sm text-stone-600 dark:text-stone-400">{profile.primaryTitle}</p>
          </div>
          {profile.office && (
            <div className="space-y-2 border-t border-stone-100 pt-4 dark:border-stone-800">
              <p className="flex items-start gap-2 text-sm text-stone-700 dark:text-stone-300">
                <MapPin
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400"
                  aria-hidden="true"
                />
                <span>
                  {profile.office.campus} · {profile.office.building} · {profile.office.room}
                  <br />
                  {profile.office.address}
                </span>
              </p>
              <div className="flex items-center gap-2 text-sm">
                <Phone
                  className="h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400"
                  aria-hidden="true"
                />
                <ContactButton
                  encoded={profile.office.phoneEnc}
                  kind="phone"
                  label="Call office"
                  ariaLabel={`Call ${profile.shortName}'s office`}
                  className="link bg-transparent p-0"
                  fallbackHref={profile.personalBookingUrl}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Profiles */}
      <section aria-labelledby="profiles-heading">
        <h2 id="profiles-heading" className="mb-4 text-xl font-bold text-stone-900 dark:text-white">
          Professional Profiles
        </h2>
        <ul className="space-y-2">
          {activeSocial.map((s) => (
            <li key={s.id} className="card flex items-center justify-between p-4">
              <span className="font-medium text-stone-900 dark:text-white">{s.label}</span>
              <ExternalLink href={s.url} className="link text-sm">
                View profile
              </ExternalLink>
            </li>
          ))}
          {pendingSocial.map((s) => (
            <li key={s.id} className="card flex items-center justify-between border-dashed p-4">
              <span className="font-medium text-stone-500 dark:text-stone-400">{s.label}</span>
              <span className="text-sm text-stone-400 dark:text-stone-500">Coming soon</span>
            </li>
          ))}
        </ul>
      </section>

      {/* QR code */}
      <section aria-labelledby="qr-heading">
        <h2 id="qr-heading" className="mb-4 text-xl font-bold text-stone-900 dark:text-white">
          Share This Site
        </h2>
        <div className="card flex flex-wrap items-center gap-6 p-6">
          <img
            src={`${import.meta.env.BASE_URL}images/portfolio-qr.png`}
            alt={`QR code linking to ${siteConfig.siteUrl}`}
            className="h-36 w-36 rounded-lg border border-stone-200 bg-white p-1 dark:border-stone-700"
          />
          <div className="min-w-48 flex-1">
            <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              Scan to open this portfolio, or download the QR code for slides, posters, and
              conference materials.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a
                href={`${import.meta.env.BASE_URL}images/portfolio-qr.png`}
                download="Lily-Morningstar-portfolio-qr.png"
                className="btn-secondary !py-2"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                PNG
              </a>
              <a
                href={`${import.meta.env.BASE_URL}images/portfolio-qr.svg`}
                download="Lily-Morningstar-portfolio-qr.svg"
                className="btn-secondary !py-2"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                SVG (print quality)
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
