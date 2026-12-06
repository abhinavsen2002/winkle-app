import { useState } from 'react';
import { Sheet } from '../components/ui';
import { APP_NAME, CONTACT_EMAIL, FEEDBACK_MAX } from '../config';
import { friendly, sendFeedback, type FeedbackKind } from '../lib/backend';

const KINDS: [FeedbackKind, string][] = [
  ['feedback', 'Feedback'],
  ['idea', 'Idea to grow'],
  ['bug', 'Something broke'],
];

const PROMPT: Record<FeedbackKind, string> = {
  feedback: 'What do you think? What would make this feel right to you?',
  idea: 'How could we get more people in your city to join?',
  bug: 'What happened? What did you expect instead?',
};

export function FeedbackSheet({
  uid,
  cityId,
  initialKind,
  onClose,
  onSent,
}: {
  uid: string;
  cityId: string;
  initialKind: FeedbackKind;
  onClose: () => void;
  onSent: () => void;
}) {
  const [kind, setKind] = useState<FeedbackKind>(initialKind);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await sendFeedback(uid, kind, text, cityId);
      onSent();
    } catch (e) {
      setError(friendly(e));
      setBusy(false);
    }
  };

  return (
    <Sheet title="Send feedback" onClose={onClose}>
      <h2 className="h2">Tell us anything</h2>
      <div className="chips" role="group" aria-label="Type of message">
        {KINDS.map(([k, label]) => (
          <button key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)} type="button">
            {label}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="sr">Your message</span>
        <textarea
          className="input"
          rows={5}
          maxLength={FEEDBACK_MAX}
          placeholder={PROMPT[kind]}
          value={text}
          onChange={(e) => setText(e.target.value)}
          data-testid="feedback-text"
          autoFocus
        />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-primary" style={{ marginTop: 16 }} disabled={!text.trim() || busy} onClick={send} data-testid="send-feedback">
        {busy ? 'Sending…' : 'Send'}
      </button>
      <p className="tiny muted center" style={{ marginTop: 10 }}>A real person reads every message.</p>
    </Sheet>
  );
}

export function PrivacySheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Privacy" onClose={onClose}>
      <div className="prose">
        <h2 className="h2">Privacy &amp; your data</h2>
        <p style={{ marginTop: 8 }}>Short version: we keep very little, we don&rsquo;t sell it, and you can delete it any time.</p>

        <h3>What we collect</h3>
        <ul>
          <li>Your email, and a password if you choose one (handled by Google&rsquo;s sign-in service; we never see it). You can also sign in with an emailed link instead.</li>
          <li>Whether you&rsquo;re a woman or a man (private, never shown to anyone), your city, and the one line you write about yourself.</li>
          <li>Any feedback you choose to send.</li>
        </ul>

        <h3>What we do with it</h3>
        <ul>
          <li>Count how many people are in each city and show a leaderboard of cities. That&rsquo;s all other people ever see: a city&rsquo;s head count, never your profile, and never a split by gender.</li>
          <li>Email you when your city is ready. No ads, no spam.</li>
          <li>Learn from your feedback.</li>
        </ul>

        <h3>Where it lives</h3>
        <p>On Google Firebase servers. We don&rsquo;t use advertising or tracking tools, and we don&rsquo;t share your data with anyone else.</p>

        <h3>Deleting it</h3>
        <p>Go to <b>You</b>, then <b>Delete my account</b>. Everything is removed straight away and your city&rsquo;s count goes down by one. You can also write to {CONTACT_EMAIL}.</p>

        <h3>Age</h3>
        <p>{APP_NAME} is for people 18 and over.</p>
      </div>
      <button className="btn btn-soft" style={{ marginTop: 16 }} onClick={onClose}>Close</button>
    </Sheet>
  );
}
