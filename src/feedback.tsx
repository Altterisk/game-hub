import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { SegmentedButtons } from './components.js';
import { browserStorage } from './persist.js';
import { Modal } from './sections.js';

/*
 * Feedback without an account. The form posts JSON to the site's feedback endpoint; the endpoint does the real
 * checks (rate limits, size, spam). The client keeps the same limits so a reader learns about them before sending,
 * and waits between sends so an accidental double click is one message.
 */

export const FEEDBACK_LIMITS = {
  /** Characters. The endpoint rejects longer text. */
  message: 2000,
  minMessage: 5,
  email: 254,
  /** Between two sends from one browser, any site. */
  cooldownMs: 60_000,
  /** Sends faster than this after opening the form are treated as bots by the endpoint. */
  minFillMs: 3_000,
} as const;

export type FeedbackKind = 'bug' | 'data' | 'idea' | 'other';

export interface FeedbackPayload {
  site: string;
  kind: FeedbackKind;
  message: string;
  email?: string;
  /** The path the reader was on, without the query string. */
  page: string;
  /** Milliseconds the form was open before sending. */
  elapsed: number;
  /** Honeypot: people never see this field, so it must be empty. */
  website: string;
  /** The site's version or build date. */
  version?: string;
}

export type FeedbackResult =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'cooldown' | 'rate' | 'network' | 'server'; retryAfter?: number };

export interface FeedbackConfig {
  /** The endpoint's full URL (POST). */
  endpoint: string;
  /** The site's id, as the endpoint knows it ('aigis', 'mad'...). */
  site: string;
  /** The site's version or build date, sent with each message. */
  version?: string;
  labels?: Partial<FeedbackLabels>;
}

const LAST_KEY = 'hub.feedback.last';

function lastSent(): number {
  try {
    const n = Number(browserStorage()?.getItem(LAST_KEY));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/** Seconds left before this browser may send again; 0 when it may. */
export function feedbackCooldown(now = Date.now()): number {
  const wait = lastSent() + FEEDBACK_LIMITS.cooldownMs - now;
  return wait > 0 ? Math.ceil(wait / 1000) : 0;
}

/** Checks what the endpoint checks; returns the problem or null. */
export function validateFeedback(p: Pick<FeedbackPayload, 'message' | 'email'>): 'short' | 'long' | 'email' | null {
  const text = p.message.trim();
  if (text.length < FEEDBACK_LIMITS.minMessage) return 'short';
  if (text.length > FEEDBACK_LIMITS.message) return 'long';
  if (p.email && (p.email.length > FEEDBACK_LIMITS.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email))) return 'email';
  return null;
}

export async function sendFeedback(endpoint: string, payload: FeedbackPayload, fetcher: typeof fetch = fetch): Promise<FeedbackResult> {
  if (validateFeedback(payload)) return { ok: false, reason: 'invalid' };
  const wait = feedbackCooldown();
  if (wait > 0) return { ok: false, reason: 'cooldown', retryAfter: wait };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetcher(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',
      signal: ctrl.signal,
    });
    if (res.ok) {
      try { browserStorage()?.setItem(LAST_KEY, String(Date.now())); } catch { /* the endpoint still limits */ }
      return { ok: true };
    }
    if (res.status === 429) {
      const after = Number(res.headers.get('retry-after'));
      return { ok: false, reason: 'rate', retryAfter: Number.isFinite(after) && after > 0 ? after : undefined };
    }
    return { ok: false, reason: res.status === 400 || res.status === 413 ? 'invalid' : 'server' };
  } catch {
    return { ok: false, reason: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

export interface FeedbackLabels {
  title: ReactNode;
  close: string;
  kind: string;
  bug: string;
  data: string;
  idea: string;
  other: string;
  message: ReactNode;
  messageHint: string;
  email: ReactNode;
  emailHint: ReactNode;
  send: ReactNode;
  sending: ReactNode;
  sent: ReactNode;
  sentHint: ReactNode;
  short: ReactNode;
  long: ReactNode;
  badEmail: ReactNode;
  cooldown: (seconds: number) => ReactNode;
  rate: (seconds?: number) => ReactNode;
  network: ReactNode;
  server: ReactNode;
  privacy: ReactNode;
}

const DEFAULT_LABELS: FeedbackLabels = {
  title: 'Feedback',
  close: 'Close',
  kind: 'About',
  bug: 'Bug',
  data: 'Wrong data',
  idea: 'Idea',
  other: 'Other',
  message: 'Message',
  messageHint: 'What happened, or what you would like to see. No account needed.',
  email: 'Email (optional)',
  emailHint: 'Only if you want a reply.',
  send: 'Send feedback',
  sending: 'Sending…',
  sent: 'Thanks, it arrived.',
  sentHint: 'Feedback is read by hand, so a reply can take a few days.',
  short: 'Write a few more words.',
  long: `Keep it under ${FEEDBACK_LIMITS.message} characters.`,
  badEmail: 'That email address looks wrong.',
  cooldown: (s) => `You just sent one. You can send again in ${s} seconds.`,
  rate: (s) => (s ? `Too many messages right now. Try again in about ${Math.ceil(s / 60)} minutes.` : 'Too many messages right now. Try again later.'),
  network: 'It could not be sent. Check the connection and try again.',
  server: 'It could not be sent. Try again later.',
  privacy: 'Sent with it: the page you are on, the site version, your browser and country. Your IP address is not stored.',
};

type Status =
  | { state: 'idle' }
  | { state: 'sending' }
  | { state: 'sent' }
  | { state: 'error'; message: ReactNode };

export function FeedbackDialog({ open, onClose, endpoint, site, version, labels, fetcher }: FeedbackConfig & {
  open: boolean;
  onClose: () => void;
  /** For tests. */
  fetcher?: typeof fetch;
}) {
  const l = { ...DEFAULT_LABELS, ...labels };
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [trap, setTrap] = useState('');
  const [status, setStatus] = useState<Status>({ state: 'idle' });
  const openedAt = useRef(0);
  const msgId = useId();
  const emailId = useId();
  const hintId = useId();
  useEffect(() => {
    if (!open) return;
    openedAt.current = Date.now();
    setStatus((s) => (s.state === 'sent' ? { state: 'idle' } : s));
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = validateFeedback({ message, email: email.trim() || undefined });
    if (problem) {
      setStatus({ state: 'error', message: problem === 'short' ? l.short : problem === 'long' ? l.long : l.badEmail });
      return;
    }
    setStatus({ state: 'sending' });
    const res = await sendFeedback(endpoint, {
      site,
      kind,
      message: message.trim(),
      email: email.trim() || undefined,
      page: typeof location === 'undefined' ? '' : location.pathname,
      elapsed: Date.now() - openedAt.current,
      website: trap,
      ...(version ? { version } : {}),
    }, fetcher);
    if (res.ok) {
      setStatus({ state: 'sent' });
      setMessage('');
      setEmail('');
      return;
    }
    const msg = res.reason === 'cooldown' ? l.cooldown(res.retryAfter ?? 60)
      : res.reason === 'rate' ? l.rate(res.retryAfter)
      : res.reason === 'network' ? l.network
      : res.reason === 'invalid' ? l.short
      : l.server;
    setStatus({ state: 'error', message: msg });
  }

  return (
    <Modal open={open} onClose={onClose} title={l.title} closeLabel={l.close} className="hub-feedback">
      {status.state === 'sent' ? (
        <div className="hub-feedback__done" role="status">
          <p className="hub-feedback__sent">{l.sent}</p>
          <p className="hub-muted">{l.sentHint}</p>
          <button type="button" className="hub-btn" onClick={onClose}>{l.close}</button>
        </div>
      ) : (
        <form className="hub-feedback__form" onSubmit={submit} noValidate>
          <SegmentedButtons
            label={l.kind}
            options={[
              { value: 'bug', label: l.bug },
              { value: 'data', label: l.data },
              { value: 'idea', label: l.idea },
              { value: 'other', label: l.other },
            ]}
            selected={kind}
            onToggle={(v) => setKind(v as FeedbackKind)}
          />
          <label className="hub-feedback__label" htmlFor={msgId}>{l.message}</label>
          <textarea id={msgId} className="hub-input hub-feedback__message" rows={6} required
            maxLength={FEEDBACK_LIMITS.message} placeholder={l.messageHint} aria-describedby={hintId}
            value={message} onChange={(e) => setMessage(e.target.value)} />
          <div id={hintId} className="hub-feedback__count hub-small hub-muted">{message.trim().length} / {FEEDBACK_LIMITS.message}</div>
          <label className="hub-feedback__label" htmlFor={emailId}>{l.email}</label>
          <input id={emailId} className="hub-input" type="email" inputMode="email" autoComplete="email"
            maxLength={FEEDBACK_LIMITS.email} value={email} onChange={(e) => setEmail(e.target.value)} />
          <div className="hub-small hub-muted">{l.emailHint}</div>
          {/* Honeypot: hidden from people and screen readers; bots fill it. */}
          <div className="hub-feedback__trap" aria-hidden="true">
            <label>Website <input type="text" name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
          </div>
          <div className="hub-feedback__status" role="status" aria-live="polite">
            {status.state === 'error' && <span className="hub-feedback__error">{status.message}</span>}
          </div>
          <button type="submit" className="hub-btn hub-btn--primary" disabled={status.state === 'sending'}>
            {status.state === 'sending' ? l.sending : l.send}
          </button>
          <p className="hub-small hub-muted hub-feedback__privacy">{l.privacy}</p>
        </form>
      )}
    </Modal>
  );
}
