import { useState } from 'react';
import { CityPicker, Sheet } from '../components/ui';
import { ABOUT_MAX, EMAIL_LINK_AVAILABLE } from '../config';
import { changeCity, deleteAccount, friendly, updateAbout } from '../lib/backend';
import type { City, Profile } from '../types';

export function You({
  uid,
  email,
  profile,
  onChanged,
  onSignOut,
  onToast,
  onDeleted,
}: {
  uid: string;
  email: string | null;
  profile: Profile;
  onChanged: () => void;
  onSignOut: () => void;
  onToast: (t: string) => void;
  onDeleted: () => void;
}) {
  const [sheet, setSheet] = useState<'edit' | 'delete' | null>(null);

  return (
    <div className="screen has-tabs">
      <div className="eyebrow">You</div>
      <h1 className="h1" style={{ marginTop: 6 }}>
        Your little <em>corner.</em>
      </h1>

      <div className="card" style={{ marginTop: 18 }}>
        <dl className="kv" style={{ margin: 0 }}>
          <div>
            <dt>I am a</dt>
            <dd data-testid="you-gender">{profile.gender === 'f' ? 'Woman' : 'Man'}</dd>
          </div>
          <div>
            <dt>City</dt>
            <dd data-testid="you-city">{profile.cityLabel}</dd>
          </div>
          <div>
            <dt>A line about me</dt>
            <dd data-testid="you-about">{profile.about}</dd>
          </div>
          <div>
            <dt>Signed in as</dt>
            <dd>{email}</dd>
          </div>
        </dl>
        <button className="btn btn-soft" style={{ marginTop: 18 }} onClick={() => setSheet('edit')} data-testid="edit-profile">
          Edit my details
        </button>
      </div>

      <div className="footer-links" style={{ marginTop: 18 }}>
        <button className="btn btn-ghost" onClick={onSignOut} data-testid="sign-out">Sign out</button>
        <button className="btn btn-danger" onClick={() => setSheet('delete')} data-testid="open-delete">Delete my account</button>
      </div>

      {sheet === 'edit' && (
        <EditSheet
          uid={uid}
          profile={profile}
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            onChanged();
            onToast('Saved. Thanks for keeping it fresh!');
          }}
        />
      )}
      {sheet === 'delete' && <DeleteSheet onClose={() => setSheet(null)} cityLabel={profile.cityLabel} onDeleted={onDeleted} />}
    </div>
  );
}

function EditSheet({ uid, profile, onClose, onSaved }: { uid: string; profile: Profile; onClose: () => void; onSaved: () => void }) {
  const [about, setAbout] = useState(profile.about);
  const [city, setCity] = useState<City | null>({
    id: profile.cityId,
    label: profile.cityLabel,
    name: profile.cityLabel.split(',')[0],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const valid = city && about.trim().length >= 1;

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      if (about.trim() !== profile.about) await updateAbout(uid, about);
      if (city!.id !== profile.cityId) await changeCity(uid, city!);
      onSaved();
    } catch (e) {
      setError(friendly(e));
      setBusy(false);
    }
  };

  return (
    <Sheet title="Edit my details" onClose={onClose}>
      <h2 className="h2">Edit my details</h2>
      <div className="field">
        <span className="label">City</span>
        <CityPicker value={city} onChange={setCity} />
      </div>
      <label className="field">
        <span className="label">A line about you</span>
        <textarea className="input" rows={3} maxLength={ABOUT_MAX} value={about} onChange={(e) => setAbout(e.target.value)} data-testid="edit-about" />
        <span className="helper"><span /><span>{about.length}/{ABOUT_MAX}</span></span>
      </label>
      <p className="tiny muted" style={{ marginTop: 10 }}>Gender can&rsquo;t be changed, to keep the city counts honest.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-primary" style={{ marginTop: 18 }} disabled={!valid || busy} onClick={save} data-testid="save-profile">
        {busy ? 'Saving…' : 'Save'}
      </button>
    </Sheet>
  );
}

function DeleteSheet({ onClose, cityLabel, onDeleted }: { onClose: () => void; cityLabel: string; onDeleted: () => void }) {
  const [password, setPassword] = useState('');
  const [noPassword, setNoPassword] = useState(false); // signs in with email links
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = noPassword || !!password;

  const go = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteAccount(noPassword ? null : password); // signs you out when done
      onDeleted();
    } catch (e) {
      setError(friendly(e));
      setBusy(false);
    }
  };

  return (
    <Sheet title="Delete my account" onClose={onClose}>
      <h2 className="h2">Delete your account?</h2>
      <p style={{ marginTop: 8, color: '#4b423b' }}>
        This permanently deletes your login and everything you told us, and takes you out of {cityLabel.split(',')[0]}&rsquo;s count. It can&rsquo;t be undone, though you&rsquo;re always welcome back.
      </p>
      {noPassword ? (
        <>
          <p className="small muted" style={{ marginTop: 14 }} data-testid="delete-link-note">
            You sign in with email links, so there&rsquo;s no password to type. If you signed in a few minutes ago, you can delete now. If not, we&rsquo;ll ask you to sign in with a fresh link first.
          </p>
          <button className="link small" style={{ marginTop: 10 }} onClick={() => setNoPassword(false)}>
            I do have a password
          </button>
        </>
      ) : (
        <>
          <label className="field">
            <span className="label">Type your password to confirm</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="delete-password" />
          </label>
          {EMAIL_LINK_AVAILABLE && (
            <button className="link small" style={{ marginTop: 10 }} onClick={() => setNoPassword(true)} data-testid="delete-no-password">
              I sign in with email links (no password)
            </button>
          )}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-primary" style={{ marginTop: 18, background: 'var(--danger)', boxShadow: 'none' }} disabled={!ready || busy} onClick={go} data-testid="confirm-delete">
        {busy ? 'Deleting…' : 'Delete everything'}
      </button>
      <button className="btn btn-ghost" style={{ marginTop: 4 }} onClick={onClose}>Keep my account</button>
    </Sheet>
  );
}
