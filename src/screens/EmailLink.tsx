import { useState } from 'react';
import { BackButton, Check, Steps } from '../components/ui';
import { friendly, rememberAdult, savedLinkEmail, sendSignInLink } from '../lib/backend';

/** Passwordless sign-in / sign-up: we email a link, one tap and you're in. */
export function EmailLink({ mode, onBack, onUsePassword }: { mode: 'join' | 'signin'; onBack: () => void; onUsePassword: () => void }) {
  const [email, setEmail] = useState(savedLinkEmail());
  const [adult, setAdult] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const valid = /^\S+@\S+\.\S+$/.test(email) && (mode === 'signin' || adult);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'join') rememberAdult();
      await sendSignInLink(email);
      setSent(true);
    } catch (err) {
      setError(friendly(err));
    }
    setBusy(false);
  };

  if (sent) {
    return (
      <div className="screen" data-testid="link-sent">
        <div className="topbar">
          <BackButton onClick={onBack} />
        </div>
        <h1 className="h1">
          Check your <em>email.</em>
        </h1>
        <p className="lead" style={{ marginTop: 12 }}>
          We sent a sign-in link to <b>{email}</b>. Tap it on this phone and you&rsquo;re in. No password needed.
        </p>
        <p className="muted small" style={{ marginTop: 12 }}>
          It can take a minute. Check your spam or promotions folder too. The link works once and expires soon.
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="grow" style={{ minHeight: 24 }} />
        <button className="btn btn-soft" onClick={() => send()} disabled={busy}>
          {busy ? 'Sending…' : 'Send it again'}
        </button>
        <button className="btn btn-ghost" style={{ marginTop: 4 }} onClick={() => setSent(false)}>
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form className="screen" onSubmit={send} noValidate>
      <div className="topbar">
        <BackButton onClick={onBack} />
      </div>
      {mode === 'join' && <Steps step={1} of={2} />}
      <h1 className="h1">
        {mode === 'join' ? (
          <>
            Let&rsquo;s get you <em>in.</em>
          </>
        ) : (
          <>
            Welcome <em>back.</em>
          </>
        )}
      </h1>
      <p className="muted" style={{ marginTop: 8 }}>
        Type your email and we&rsquo;ll send you a link. No password to remember.
      </p>

      <label className="field">
        <span className="label">Email</span>
        <input className="input" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="email" />
      </label>

      {mode === 'join' && (
        <Check checked={adult} onChange={setAdult} id="adult">
          I&rsquo;m 18 or older
        </Check>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      <div className="grow" style={{ minHeight: 24 }} />
      <button className="btn btn-primary" type="submit" disabled={!valid || busy} data-testid="send-link">
        {busy ? 'Sending…' : 'Email me a link'}
      </button>
      <button className="btn btn-ghost" type="button" style={{ marginTop: 4 }} onClick={onUsePassword}>
        Use a password instead
      </button>
    </form>
  );
}

/** The link was opened on a different phone or browser than the one that asked for it, so we need the email again. */
export function ConfirmLinkEmail({ onSubmit, onCancel, error, busy }: { onSubmit: (email: string) => void; onCancel: () => void; error: string; busy: boolean }) {
  const [email, setEmail] = useState('');
  return (
    <form
      className="screen"
      onSubmit={(e) => {
        e.preventDefault();
        if (email) onSubmit(email);
      }}
      noValidate
    >
      <h1 className="h1">
        One last <em>check.</em>
      </h1>
      <p className="muted" style={{ marginTop: 8 }}>
        To keep your account safe, please type the email address you asked the link for.
      </p>
      <label className="field">
        <span className="label">Email</span>
        <input className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="confirm-email" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="grow" style={{ minHeight: 24 }} />
      <button className="btn btn-primary" type="submit" disabled={!email || busy} data-testid="confirm-link">
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      <button className="btn btn-ghost" type="button" style={{ marginTop: 4 }} onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
