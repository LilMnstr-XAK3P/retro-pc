import { useState } from 'react';
import { Window } from './Window';
import { profile } from '../data/profile';

/**
 * Calendar: Lily's booking app (book.lilmnstr.com) as its own desktop app,
 * shown edge to edge in the window, with no browser toolbar around it.
 * Popups stay allowed so Google Meet and "add to calendar" links still work.
 */
export function CalendarWindow() {
  const [loaded, setLoaded] = useState(false);
  return (
    <Window
      winKey="calendar"
      seoTitle="Book a Meeting"
      seoDescription="Book a meeting with Lily Morningstar: services chats, demos, collaborations and workshops."
    >
      <div className="winbody calbody">
        {!loaded && (
          <div className="calload" role="status">
            Opening Lily's calendar…
          </div>
        )}
        <iframe
          className="calframe"
          src={profile.personalBookingEmbedUrl}
          title="Book a meeting with Lily"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          onLoad={() => setLoaded(true)}
        />
      </div>
    </Window>
  );
}
