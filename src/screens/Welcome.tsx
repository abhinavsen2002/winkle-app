import { Brand, Hero } from '../components/art';

export function Welcome({ onJoin, onSignIn }: { onJoin: () => void; onSignIn: () => void }) {
  return (
    <div className="screen">
      <Brand />
      <div className="hero">
        <Hero />
      </div>

      <h1 className="display" style={{ marginTop: 10 }}>
        Meet people the way you would <em>in real life.</em>
      </h1>
      <p className="lead" style={{ marginTop: 14 }}>
        No likes. No games. No ghosting.
      </p>

      <div className="grow" style={{ minHeight: 20 }} />

      <div className="beta" role="note">
        <span className="pill">BETA</span>
        <span>
          We&rsquo;re still building, so we can&rsquo;t introduce you to anyone just yet. Joining now helps us open your city sooner.
        </span>
      </div>

      <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={onJoin}>
        Join the community
      </button>
      <button className="btn btn-ghost" style={{ marginTop: 4 }} onClick={onSignIn}>
        I already have an account
      </button>
    </div>
  );
}
