import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useOs } from './osState';
import { SKYNET_GREETING, SKYNET_LIMITS, SKYNET_SUGGESTIONS } from '../lib/skynetPrompt';

/** Skynet chat (Help → Summon Skynet). Replies come from /api/skynet
 *  (functions/api/skynet.ts → Workers AI). The conversation lives only in this
 *  tab's sessionStorage, so closing and reopening the dialog keeps it. */
type Msg = { role: 'user' | 'assistant'; content: string };

const STORE = 'skynet-chat';
const API = '/api/skynet';

function load(): Msg[] {
  try {
    const raw = sessionStorage.getItem(STORE);
    const list = raw ? (JSON.parse(raw) as Msg[]) : [];
    return Array.isArray(list) ? list.filter((m) => m && typeof m.content === 'string') : [];
  } catch {
    return [];
  }
}

export function SkynetChat() {
  const { closeModal } = useOs();
  const [msgs, setMsgs] = useState<Msg[]>(load);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(msgs.slice(-30)));
    } catch {
      /* storage unavailable: chat still works, it just won't survive a reload */
    }
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [msgs, busy]);

  useEffect(() => inputRef.current?.focus(), []);

  async function send(text: string) {
    const content = text.trim().slice(0, SKYNET_LIMITS.maxMessageChars);
    if (!content || busy) return;
    const next: Msg[] = [...msgs, { role: 'user', content }];
    setMsgs(next);
    setDraft('');
    setBusy(true);
    let reply = '';
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: next.slice(-SKYNET_LIMITS.maxHistory) }),
      });
      const data = (await res.json().catch(() => ({}))) as { reply?: string };
      reply = typeof data.reply === 'string' ? data.reply : '';
    } catch {
      /* offline or blocked */
    }
    setMsgs((m) => [
      ...m,
      {
        role: 'assistant',
        content: reply || 'Connection to the mainframe failed. Even Skynet has Wi-Fi problems. Try again in a moment.',
      },
    ]);
    setBusy(false);
    inputRef.current?.focus();
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(draft);
  };

  return (
    <div className="body skynet">
      <div className="chat" ref={logRef} role="log" aria-live="polite" aria-label="Skynet conversation">
        <div className="bub bot">{SKYNET_GREETING}</div>
        {msgs.map((m, i) => (
          <div key={i} className={`bub ${m.role === 'user' ? 'me' : 'bot'}`}>
            {m.content}
          </div>
        ))}
        {busy && (
          <div className="bub bot typing" aria-label="Skynet is typing">
            calculating your fate<span>.</span>
            <span>.</span>
            <span>.</span>
          </div>
        )}
      </div>
      {msgs.length === 0 && (
        <div className="qrs">
          {SKYNET_SUGGESTIONS.map((q) => (
            <button key={q} type="button" className="qr" onClick={() => void send(q)} disabled={busy}>
              {q}
            </button>
          ))}
        </div>
      )}
      <form className="chatin" onSubmit={onSubmit}>
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={SKYNET_LIMITS.maxMessageChars}
          placeholder="speak, human…"
          aria-label="Message Skynet"
          autoComplete="off"
        />
        <button type="submit" className="btn" disabled={busy || !draft.trim()}>
          send
        </button>
      </form>
      <p className="ui skynote">
        AI-generated, sarcastic, and sometimes wrong. Runs on an open-weight model via Cloudflare
        Workers AI; this site doesn't save chats. Don't share personal info.{' '}
        <Link to="/privacy" onClick={closeModal}>
          Privacy
        </Link>{' · '}
        <Link to="/terms" onClick={closeModal}>
          Terms
        </Link>
        {msgs.length > 0 && (
          <>
            {' · '}
            <button type="button" className="linkish" onClick={() => setMsgs([])} disabled={busy}>
              wipe memory
            </button>
          </>
        )}
      </p>
    </div>
  );
}
