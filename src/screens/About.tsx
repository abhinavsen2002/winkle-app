import { IconChat, IconDoor, IconOne, IconScale, IconShare } from '../components/icons';
import { APP_NAME, APP_VERSION } from '../config';
import type { FeedbackKind } from '../lib/backend';

export function About({
  cityName,
  onShare,
  onFeedback,
  onPrivacy,
}: {
  cityName: string;
  onShare: () => void;
  onFeedback: (k: FeedbackKind) => void;
  onPrivacy: () => void;
}) {
  return (
    <div className="screen has-tabs">
      <div className="eyebrow">About {APP_NAME}</div>
      <h1 className="h1" style={{ marginTop: 6 }}>
        A dating app that feels like <em>meeting someone in person.</em>
      </h1>

      <div className="card" style={{ marginTop: 18 }}>
        <h2 className="section-title">What we&rsquo;re building</h2>
        <div className="rows">
          <div className="row">
            <span className="ico"><IconOne /></span>
            <div><b>One person at a time</b><span>Every evening, one match, chosen for you. You&rsquo;re both online, so you actually get to talk.</span></div>
          </div>
          <div className="row">
            <span className="ico"><IconDoor /></span>
            <div><b>No ghosting</b><span>Not feeling it? End it with a kind message, and tomorrow it&rsquo;s someone new.</span></div>
          </div>
          <div className="row">
            <span className="ico"><IconScale /></span>
            <div><b>No likes, no games</b><span>Nobody is ranked by how clickable they are, so everyone gets a real chance.</span></div>
          </div>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">Where we are</h2>
        <p style={{ marginTop: 8, color: '#4b423b' }}>
          {APP_NAME} is in beta. We open one city at a time, once enough people have joined, so everyone has someone to meet from day one. You&rsquo;ll hear from us when {cityName} is ready.
        </p>
      </div>

      <div className="card">
        <h2 className="section-title">Help your city grow</h2>
        <ul className="ideas">
          <li>Send it to three friends who&rsquo;d like something calmer than swiping.</li>
          <li>Drop it in your college, office or neighbourhood group chat.</li>
          <li>Tell people who&rsquo;ve quit dating apps. They&rsquo;re the ones we built this for.</li>
        </ul>
        <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={onShare} data-testid="share-about">
          <IconShare size={20} /> Share {APP_NAME}
        </button>
      </div>

      <div className="card">
        <h2 className="section-title">We&rsquo;d love to hear from you</h2>
        <p style={{ marginTop: 8, color: '#4b423b' }}>
          Ideas, worries, things that felt off. We read every message and it shapes what we build.
        </p>
        <button className="btn btn-soft" style={{ marginTop: 14 }} onClick={() => onFeedback('feedback')} data-testid="open-feedback">
          <IconChat size={20} /> Send feedback
        </button>
        <button className="link small" style={{ marginTop: 14 }} onClick={() => onFeedback('idea')}>
          Got an idea for growing the community?
        </button>
      </div>

      <div className="footer-links">
        <button className="link small" onClick={onPrivacy} data-testid="open-privacy">Privacy &amp; your data</button>
        <span className="tiny muted">{APP_NAME} {APP_VERSION} beta &middot; City data from GeoNames (CC BY 4.0)</span>
      </div>
    </div>
  );
}
