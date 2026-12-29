import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { DesktopOS } from '../retro/DesktopOS';
import { WINDOWS } from '../retro/windows.config';
import { profile } from '../data/profile';

/** Renders the current pathname so navigation assertions can read it. */
function LocationProbe() {
  const { pathname } = useLocation();
  return <span data-testid="location">{pathname}</span>;
}

function renderOS(initial = '/') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <LocationProbe />
      <DesktopOS />
    </MemoryRouter>,
  );
}

describe('Retro desktop — windows are real URLs', () => {
  it('links each desktop icon to its window route', () => {
    renderOS('/');
    const iconRoutes: Array<[string, string]> = [
      ['Computer', WINDOWS.finder.path],
      ['Documents', WINDOWS.documents.path],
      ['Apps', WINDOWS.apps.path],
      ['Services', WINDOWS.services.path],
      ['NotePad', WINDOWS.notepad.path],
      ['Terminal', WINDOWS.terminal.path],
      ['Safari', WINDOWS.safari.path],
    ];
    for (const [label, path] of iconRoutes) {
      expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', path);
    }
  });

  it('boots to the About window at /', () => {
    renderOS('/');
    expect(screen.getByTestId('location')).toHaveTextContent('/');
    // The About window is the boot window; its title bar is present.
    expect(screen.getByRole('button', { name: /close window/i })).toBeInTheDocument();
  });

  it('navigates home when a window is closed', async () => {
    const user = userEvent.setup();
    renderOS('/contact');
    expect(screen.getByTestId('location')).toHaveTextContent('/contact');
    await user.click(screen.getByRole('button', { name: /close window/i }));
    expect(screen.getByTestId('location')).toHaveTextContent('/');
  });
});

describe('Retro Contact window — no scrapeable contact info', () => {
  it('renders an email action without exposing the raw address or phone', () => {
    const { container } = renderOS('/contact');

    const emails = profile.emails.map((m) => atob(m.addressEnc));
    const email = emails[0];
    const phone = profile.office ? atob(profile.office.phoneEnc) : '';
    const phoneDigits = phone.replace(/\D/g, '');

    const html = container.innerHTML;
    expect(email).toBe('professor@lilmnstr.com'); // guard: we decoded the right field
    for (const e of emails) expect(html).not.toContain(e);
    expect(html).not.toContain('@lilmnstr.com');
    expect(html).not.toContain('@csn.edu');
    if (phoneDigits) {
      expect(html).not.toContain(phone);
      expect(html).not.toContain(phoneDigits);
    }

    // The obfuscated email control is still offered.
    expect(screen.getByRole('button', { name: 'Email Lily Morningstar' })).toBeInTheDocument();
  });
});

describe('Privacy Policy window', () => {
  it('opens at /privacy with the policy and a working privacy contact', () => {
    renderOS('/privacy');
    expect(screen.getByRole('region', { name: WINDOWS.privacy.title })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '5.1. Google Authentication' })).toBeInTheDocument();
    const help = atob(profile.emails.find((m) => m.key === 'help')!.addressEnc);
    const links = screen.getAllByRole('link', { name: help });
    expect(links[0]).toHaveAttribute('href', `mailto:${help}`);
  });
});

describe('Terms of Service window', () => {
  it('opens at /terms with the terms and the legal footer links', () => {
    renderOS('/terms');
    expect(screen.getByRole('region', { name: WINDOWS.terms.title })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Terms of Service' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '19. Governing Law' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Privacy Policy' })[0]).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/contact');
  });
});

describe('Game Center', () => {
  it('opens from the desktop Games icon and plays a game full screen', async () => {
    const user = userEvent.setup();
    renderOS('/desktop');
    expect(screen.getByRole('link', { name: 'Games' })).toHaveAttribute('href', WINDOWS.games.path);
    await user.click(screen.getByRole('link', { name: 'Games' }));
    expect(screen.getByRole('region', { name: WINDOWS.games.title })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Play Shellwood/ }));
    const player = screen.getByRole('dialog', { name: /Playing Shellwood/ });
    expect(player.querySelector('iframe')).toHaveAttribute('src', 'https://shellwood.fyi/');
    await user.click(screen.getByRole('button', { name: 'Exit game' }));
    expect(screen.queryByRole('dialog', { name: /Playing/ })).not.toBeInTheDocument();
  });
});

describe('Safari full screen', () => {
  it('expands the open app over the whole screen and back, keeping the same frame', async () => {
    const user = userEvent.setup();
    renderOS('/safari');
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Book a Meeting' }));
    const frame = document.querySelector('iframe.sfframe');
    expect(frame).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(frame!.closest('.sfview')).toHaveClass('full');
    await user.click(screen.getByRole('button', { name: 'Exit full screen' }));
    expect(frame!.closest('.sfview')).not.toHaveClass('full');
    expect(document.querySelector('iframe.sfframe')).toBe(frame);
  });
});

describe('Safari bookmarks bar', () => {
  it('has one CourseCraft bookmark and one for Terminal Talk, both opening a real new tab', () => {
    renderOS('/safari');
    const bar = document.querySelector<HTMLElement>('.sffav')!;
    const marks = [...bar.querySelectorAll('.sfbk')].map((b) => b.textContent ?? '');
    expect(marks.filter((m) => /coursecraft|create course app/i.test(m))).toHaveLength(1);
    for (const [name, url] of [
      ['Create course app', 'https://coursecraft.build/'],
      ['Terminal Talk course', 'https://shellandbash.com/'],
    ]) {
      const link = within(bar).getByRole('link', { name });
      expect(link).toHaveAttribute('href', url);
      expect(link).toHaveAttribute('target', '_blank');
    }
  });
});

describe('Safari Googol page', () => {
  it('opens as a search for Professor Morningstar projects, listing everything', () => {
    renderOS('/safari');
    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveValue('Professor Morningstar projects');
    expect(screen.queryByText(/No pages matched/)).not.toBeInTheDocument();
  });

  it('shows pinned and rotating text ads, matching the search', async () => {
    const user = userEvent.setup();
    renderOS('/safari');
    const column = screen.getByRole('complementary', { name: 'Sponsored links' });
    expect(column).toHaveTextContent('Sponsored Links');
    const titles = () => [...column.querySelectorAll('.ggad .ggadt')].map((e) => e.textContent);
    expect(titles()).toHaveLength(6);
    expect(titles().slice(0, 3)).toEqual(['Heilman Tech', 'CourseCraft', 'Learn Linux in 3D']);
    expect(column.querySelector('.ggad .ggadt')).toHaveAttribute('href', 'https://heilmantech.com/');
    const box = screen.getByRole('textbox', { name: 'Search' });
    await user.clear(box);
    await user.type(box, 'platformer');
    expect(titles()[3]).toBe("Play Belli's Quest");
  });

  it('has working Images, Groups and Directory tabs', async () => {
    const user = userEvent.setup();
    renderOS('/safari');
    await user.click(screen.getByRole('tab', { name: 'Images' }));
    expect(screen.getByText(/Artwork by Lily/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: "Belli's Quest" })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Groups' }));
    expect(screen.getByText(/csn\.cit-173\.introduction-to-linux/)).toBeInTheDocument();
    expect(screen.getByText("Women's Society of Cyberjutsu")).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Directory' }));
    await user.click(screen.getByRole('button', { name: 'Research' }));
    expect(screen.getByTestId('location')).toHaveTextContent(WINDOWS.research.path);
  });
});

describe('Calendar window', () => {
  it('opens the booking page on its own, not inside Safari', async () => {
    const user = userEvent.setup();
    renderOS('/');
    await user.click(screen.getByRole('button', { name: /^Calendar — today is/ }));
    expect(screen.getByTestId('location')).toHaveTextContent(WINDOWS.calendar.path);
    const frame = screen.getByTitle('Book a meeting with Lily');
    expect(frame).toHaveAttribute('src', profile.personalBookingEmbedUrl);
    expect(document.querySelector('.sfbar')).toBeNull();
  });
});

describe('About card', () => {
  it('has a Ko-fi "buy me some API credits" link that opens in a new tab', () => {
    renderOS('/');
    const kofi = screen.getByRole('link', { name: /buy me some API credits/i });
    expect(kofi).toHaveAttribute('href', 'https://ko-fi.com/V6T42D7B3O');
    expect(kofi).toHaveAttribute('target', '_blank');
  });
});

it('offers direct new-tab links in Apps while keeping embedded apps in Safari', async () => {
  const user = userEvent.setup();
  renderOS('/apps');
  const links = [
    ['Terminal Talk', 'https://terminaltalk.org/'],
    ['CourseCraft', 'https://coursecraft.build/'],
    [
      'Mission: AI Ready',
      'https://lilmnstr-xak3p.github.io/ai-ready-ecourseware/courseware/index.html',
    ],
    ['LIED Cybertober 2026', 'https://lilmnstr-xak3p.github.io/cybertober-lied-your-way/'],
    ['Cybertober 2026', 'https://lilmnstr-xak3p.github.io/cybertober-csn/'],
    [
      'Linux+ XK0-006 Practice Exam',
      'https://lilmnstr-xak3p.github.io/Linux-Plus-Exam-SImulation/',
    ],
    ['SCORM-Blum-Linux-Plus', 'https://github.com/LilMnstr-XAK3P/SCORM-Blum-Linux-Plus'],
  ];
  for (const [name, url] of links) {
    await user.click(screen.getByRole('button', { name }));
    const link = screen.getByRole('link', { name: /^(Open|View on GitHub) ↗$/ });
    expect(link).toHaveAttribute('href', url);
    expect(link).toHaveAttribute('target', '_blank');
  }
  await user.click(screen.getByRole('button', { name: 'Degree Advisor' }));
  expect(screen.getByRole('button', { name: 'Open' })).toBeEnabled();
});
