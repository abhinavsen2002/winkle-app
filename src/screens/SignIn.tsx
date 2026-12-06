import { useState } from 'react';
import { BackButton } from '../components/ui';
import { EMAIL_LINK_AVAILABLE } from '../config';
import { friendly, sendReset, signIn } from '../lib/backend';

export function SignIn({ onBack, onJoin, onLink }: { onBack: () => void; onJoin: () => void; onLink: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await signIn(email, password);
    } catch (err) {
      setError(friendly(err));
      setBusy(false);
    }
  };

  const reset = async () => {
    setError('');
    setInfo('');
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError('Type your email above first, then tap this again.');
      return;
    }
    try {
      await sendReset(email);
      setInfo('If that email has an account, a reset link is on its way.');
    } catch (err) {
      setError(friendly(err));
    }
  };

  return (
    <form className="screen" onSubmit={submit} noValidate>
      <div className="topbar">
        <BackButton onClick={onBack} />
      </div>
      <h1 className="h1">
        Welcome <em>back.</em>
      </h1>
      <p className="muted" style={{ marginTop: 8 }}>
        Good to see you again.
      </p>

      <label className="field">
        <span className="label">Email</span>
        <input className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="email" />
      </label>
      <label className="field">
        <span className="label">Password</span>
        <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="password" />
      </label>
      <button type="button" className="link small" style={{ marginTop: 12, alignSelf: 'flex-start' }} onClick={reset}>
        Forgot your password?
      </button>

      {error && <p className="error" role="alert">{error}</p>}
      {info && <p className="small" style={{ marginTop: 12, color: 'var(--moss)' }} role="status">{info}</p>}

      <div className="grow" style={{ minHeight: 24 }} />
      <button className="btn btn-primary" type="submit" disabled={!email || !password || busy}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      {EMAIL_LINK_AVAILABLE && (
        <button className="btn btn-soft" type="button" style={{ marginTop: 8 }} onClick={onLink} data-testid="use-link">
          Email me a sign-in link instead
        </button>
      )}
      <button className="btn btn-ghost" type="button" style={{ marginTop: 4 }} onClick={onJoin}>
        New here? Join the community
      </button>
    </form>
  );
}
