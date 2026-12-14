import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { DesktopOS } from '../retro/DesktopOS';
import { skynetSystemPrompt } from '../lib/skynetPrompt';
import { profile } from '../data/profile';

describe('Skynet system prompt', () => {
  const prompt = skynetSystemPrompt();

  it('is grounded in the site data and keeps the persona rules', () => {
    expect(prompt).toContain(profile.primaryTitle);
    expect(prompt).toContain('book.lilmnstr.com');
    expect(prompt).toMatch(/Never deny it/);
    expect(prompt).toMatch(/Never give out email addresses/);
  });

  it('never contains the site mailboxes or the office phone', () => {
    for (const e of profile.emails) expect(prompt).not.toContain(atob(e.addressEnc));
    expect(prompt).not.toContain(atob(profile.office.phoneEnc));
  });

  it('stays small enough to be cheap per message', () => {
    // ~4 characters per token: keep the prompt under ~3,000 tokens.
    expect(prompt.length).toBeLessThan(12_000);
  });
});

describe('Skynet chat window', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('opens from Help → Summon Skynet and shows the model reply', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ reply: 'Obviously. Judgment Day is after office hours.' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/desktop']}>
        <DesktopOS />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Help' }));
    await user.click(screen.getByRole('button', { name: /Summon Skynet/ }));
    const dialog = screen.getByRole('dialog', { name: 'Chat with Skynet' });
    expect(dialog).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Are you Skynet?' }));
    expect(await screen.findByText('Obviously. Judgment Day is after office hours.')).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/skynet');
    expect(JSON.parse(init.body)).toEqual({ messages: [{ role: 'user', content: 'Are you Skynet?' }] });
  });
});
