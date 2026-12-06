import { useState } from 'react';
import { IconInfo } from '../components/icons';
import { Check, CityPicker, Steps } from '../components/ui';
import { ABOUT_MAX } from '../config';
import { createProfile, forgetAdult, friendly, isAdultConfirmed } from '../lib/backend';
import type { City, Gender } from '../types';

export function AboutYou({
  uid,
  email,
  onCreated,
  onSignOut,
}: {
  uid: string;
  email: string | null;
  onCreated: (p: { cityName: string; spot: number }) => void;
  onSignOut: () => void;
}) {
  const [gender, setGender] = useState<Gender | null>(null);
  const [city, setCity] = useState<City | null>(null);
  const [about, setAbout] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // People who signed in with an emailed link may not have been asked their age yet.
  const [adult, setAdult] = useState(isAdultConfirmed());
  const valid = gender && city && about.trim().length >= 1 && adult;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      const spot = await createProfile(uid, { gender: gender!, city: city!, about });
      forgetAdult();
      onCreated({ cityName: city!.name, spot });
    } catch (err) {
      setError(friendly(err));
      setBusy(false);
    }
  };

  return (
    <form className="screen" onSubmit={submit} noValidate>
      <Steps step={2} of={2} />
      <h1 className="h1">
        Tell us about <em>yourself.</em>
      </h1>
      <p className="muted" style={{ marginTop: 8 }}>
        Just three little things. You can change most of it later.
      </p>

      <div className="field">
        <span className="label" id="g-label">I am a</span>
        <div className="choice-row" role="group" aria-labelledby="g-label">
          <button type="button" className="choice f" aria-pressed={gender === 'f'} onClick={() => setGender('f')} data-testid="gender-f">
            <span className="dot" /> Woman
          </button>
          <button type="button" className="choice m" aria-pressed={gender === 'm'} onClick={() => setGender('m')} data-testid="gender-m">
            <span className="dot" /> Man
          </button>
        </div>
        <p className="helper">Private. We never show it to anyone. It&rsquo;s only used later, for introductions. We ask once.</p>
        <p className="helper" style={{ marginTop: 2 }}>We don&rsquo;t support other genders yet. We&rsquo;re working on it.</p>
      </div>

      <div className="field">
        <span className="label">Your city</span>
        <CityPicker value={city} onChange={setCity} />
      </div>

      <label className="field">
        <span className="label">A line about you</span>
        <textarea
          className="input"
          maxLength={ABOUT_MAX}
          rows={3}
          placeholder="e.g. Sunday-morning hiker, terrible cook, excellent listener."
          value={about}
          onChange={(e) => setAbout(e.target.value)}
          data-testid="about"
        />
        <span className="helper">
          <span />
          <span>{about.length}/{ABOUT_MAX}</span>
        </span>
      </label>

      {!isAdultConfirmed() && (
        <Check checked={adult} onChange={setAdult} id="adult-about">
          I&rsquo;m 18 or older
        </Check>
      )}

      <div className="note" style={{ marginTop: 18 }} role="note">
        <IconInfo size={20} />
        <span>
          We&rsquo;re still figuring out the best way for people to show who they are, so for now it&rsquo;s just a line. Your thoughts are welcome later in <b>About</b>.
        </span>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="grow" style={{ minHeight: 22 }} />
      <button className="btn btn-primary" type="submit" disabled={!valid || busy} data-testid="join">
        {busy ? 'Joining…' : city ? `Join ${city.name}` : 'Join your city'}
      </button>
      <button className="btn btn-ghost" type="button" style={{ marginTop: 4 }} onClick={onSignOut}>
        Not {email ?? 'you'}? Sign out
      </button>
    </form>
  );
}
