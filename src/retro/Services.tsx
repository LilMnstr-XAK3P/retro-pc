import { useState } from 'react';
import { Window } from './Window';
import { useOs } from './osState';
import { ContactButton } from '../components/ContactButton';
import { profile, emailEnc } from '../data/profile';
import { CTA_LABEL, STATUS_LABEL, offeringCategories, type Offering } from '../data/offerings';

const asset = (p: string) => import.meta.env.BASE_URL + p;

/**
 * The Services window, styled as a retro software catalog: each service is a
 * "package" with a badge, version, kind, system requirements, tags and an
 * availability light. Enquire opens an email with the service in the subject.
 * Data: src/data/offerings.ts.
 */
export function ServicesWindow() {
  const [tab, setTab] = useState(offeringCategories[0].id);
  const { openSafari } = useOs();
  const cat = offeringCategories.find((c) => c.id === tab) ?? offeringCategories[0];

  return (
    <Window
      winKey="services"
      seoTitle="Services"
      seoDescription="Workshops, course builds, AI consulting and speaking from Professor Lily Morningstar."
    >
      <div className="winbody svcbody">
        <div className="svchead">
          <img
            src={asset('images/retro/lily-hips.webp')}
            alt=""
            aria-hidden="true"
            className="pixel svcimg"
          />
          <div style={{ minWidth: 0 }}>
            <p className="px" style={{ fontSize: 13, margin: '0 0 6px' }}>
              Services catalog
            </p>
            <p className="ui" style={{ fontSize: 16, margin: 0, color: 'var(--muted)' }}>
              Workshops, course builds and strategy for colleges, programs and teams. Pick a
              package, and I'll install it at your institution.
            </p>
          </div>
        </div>

        <div className="svctabs" role="tablist" aria-label="Service categories">
          {offeringCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={c.id === tab}
              className={`svctab${c.id === tab ? ' on' : ''}`}
              onClick={() => setTab(c.id)}
            >
              {c.title} <span className="svccount">{c.items.length}</span>
            </button>
          ))}
        </div>

        <div className={`svcgrid svc-${cat.id}`} role="tabpanel" aria-label={cat.title}>
          {cat.items.map((o) => (
            <ServiceCard key={o.id} o={o} />
          ))}
        </div>

        <div className="svcfoot">
          Not sure which package fits?{' '}
          <button
            type="button"
            className="doclink"
            onClick={() =>
              openSafari({
                title: 'Book a 15-minute chat — LilMnstR',
                url: profile.personalBookingEmbedUrl,
                status: 'live',
              })
            }
          >
            Book a 15-minute chat ▸
          </button>
        </div>
      </div>
    </Window>
  );
}

function ServiceCard({ o }: { o: Offering }) {
  const { openSafari } = useOs();
  const meta = [`Version ${o.version}`, o.duration, `Kind: ${o.kind}`].filter(Boolean).join(' · ');
  const subject = `${o.status === 'soon' ? 'Waitlist' : 'Enquiry'}: ${o.title}`;
  return (
    <article className="svccard">
      <div className="svctop">
        <span className="svcbadge px" aria-hidden="true">
          {o.code}
        </span>
        <div style={{ minWidth: 0 }}>
          <h3 className="svctitle">{o.title}</h3>
          <div className="svcmeta">
            {meta}
            {o.poweredBy && (
              <>
                {' · Powered by '}
                <button
                  type="button"
                  className="doclink"
                  onClick={() =>
                    openSafari({ title: o.poweredBy!.name, url: o.poweredBy!.url, status: 'live' })
                  }
                >
                  {o.poweredBy.name}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="svcreq">
        <b>Requires:</b> {o.requires}
      </div>
      <p className="svcdesc">{o.description}</p>
      <div className="svctags">
        {o.tags.map((t) => (
          <span key={t} className="svctag">
            {t}
          </span>
        ))}
      </div>
      <div className="svcact">
        <span className={`svcstatus ${o.status}`}>
          <i aria-hidden="true" /> {STATUS_LABEL[o.status]}
        </span>
        <ContactButton
          encoded={emailEnc('sales')}
          kind="email"
          label={CTA_LABEL[o.status]}
          ariaLabel={`${o.status === 'soon' ? 'Join the waitlist for' : 'Enquire about'} ${o.title} by email`}
          subject={subject}
          className={`btn svcbtn${o.status === 'soon' ? ' blue' : ''}`}
          fallbackHref={profile.personalBookingUrl}
          fallbackLabel="book a meeting"
        />
      </div>
    </article>
  );
}
