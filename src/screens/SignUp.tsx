import { useState } from 'react';
import { BackButton, Check, Steps } from '../components/ui';
import { EMAIL_LINK_AVAILABLE } from '../config';
import { friendly, rememberAdult, signUp } from '../lib/backend';

export function SignUp({ onBack, onSignIn, onLink }: { onBack: () => void; onSignIn: () => void; onLink: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const valid = /^\S+@\S+\.\S+$/.test(email) && password.length >= 6 && adult;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      rememberAdult();
      await signUp(email, password); // the app moves on by itself once we're signed in
    } catch (err) {
      setError(friendly(err));
      setBusy(false);
    }
  };

  return (
    <form className="screen" onSubmit={submit} noValidate>
      <div className="topbar">
        <BackButton onClick={onBack} />
      </div>
      <Steps step={1} of={2} />
      <h1 className="h1">
        Let&rsquo;s get you <em>in.</em>
      </h1>
      <p className="muted" style={{ marginTop: 8 }}>
        We&rsquo;ll only use your email to log you in and to tell you when your city is ready.
      </p>

      <label className="field">
        <span className="label">Email</span>
        <input className="input" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="email" />
      </label>
      <label className="field">
        <span className="label">Password</span>
        <input className="input" type="password" autoComplete="new-password" placeholder="At least 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="password" />
      </label>

      <Check checked={adult} onChange={setAdult} id="adult">
        I&rsquo;m 18 or older
      </Check>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="grow" style={{ minHeight: 24 }} />
      <button className="btn btn-primary" type="submit" disabled={!valid || busy}>
        {busy ? 'Creating…' : 'Continue'}
      </button>
      {EMAIL_LINK_AVAILABLE && (
        <button className="btn btn-soft" type="button" style={{ marginTop: 8 }} onClick={onLink} data-testid="use-link">
          Skip the password: email me a link
        </button>
      )}
      <button className="btn btn-ghost" type="button" style={{ marginTop: 4 }} onClick={onSignIn}>
        I already have an account
      </button>
    </form>
  );
}
