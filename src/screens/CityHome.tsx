import { useEffect, useRef, useState } from 'react';
import { IconShare } from '../components/icons';
import { DotGrid, useCountUp } from '../components/ui';
import { APP_NAME, READY_TOTAL } from '../config';
import { cityRank, watchCity, watchLeaderboard } from '../lib/backend';
import { cityPlace, moodFor, needLine } from '../lib/copy';
import { shortCityName } from '../lib/cities';
import type { CityStats, LeaderRow, Profile } from '../types';

function Leaderboard({ myCityId, myTotal }: { myCityId: string; myTotal: number | null }) {
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [rank, setRank] = useState<number | null>(null);

  useEffect(() => watchLeaderboard((r) => { setRows(r); setFailed(false); }, () => setFailed(true)), []);

  const mine = rows?.find((r) => r.id === myCityId);
  const onBoard = !!mine;

  // Only look up your rank when your city isn't already on the board.
  useEffect(() => {
    if (!rows || onBoard || myTotal === null) return;
    let live = true;
    cityRank(myTotal).then((r) => live && setRank(r)).catch(() => live && setRank(null));
    return () => { live = false; };
  }, [rows, onBoard, myTotal]);

  if (failed) return null;
  const top = rows?.[0]?.total ?? 1;

  return (
    <div className="card board" data-testid="leaderboard">
      <h2 className="section-title">Cities, by people</h2>
      <p className="muted small" style={{ marginTop: 4 }}>Which cities are filling up fastest.</p>
      {!rows && <div className="skeleton" style={{ height: 120, marginTop: 14 }} aria-busy="true" />}
      {rows && (
        <ol className="lb">
          {rows.map((r, i) => (
            <li key={r.id} className={r.id === myCityId ? 'me' : ''} data-testid="lb-row">
              <span className="rk">{i + 1}</span>
              <span className="nm">
                <b>{shortCityName(r.label)}</b>
                <span className="muted tiny">{cityPlace(r.label)}</span>
                <i className="bar"><i style={{ width: `${Math.max(4, (r.total / top) * 100)}%` }} /></i>
              </span>
              <span className="ct">{r.total}</span>
            </li>
          ))}
          {!onBoard && rank !== null && myTotal !== null && (
            <li className="me gap" data-testid="lb-me">
              <span className="rk">{rank}</span>
              <span className="nm"><b>Your city</b></span>
              <span className="ct">{myTotal}</span>
            </li>
          )}
        </ol>
      )}
    </div>
  );
}

export function CityHome({
  profile,
  flash,
  onDismissFlash,
  onShare,
}: {
  profile: Profile;
  flash: string | null;
  onDismissFlash: () => void;
  onShare: () => void;
}) {
  const [stats, setStats] = useState<CityStats | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const name = shortCityName(profile.cityLabel);
  const shown = useCountUp(stats?.total ?? 0);

  // a "welcome to <old city>" banner makes no sense after you move
  const firstCity = useRef(profile.cityId);
  useEffect(() => {
    if (profile.cityId !== firstCity.current) onDismissFlash();
  }, [profile.cityId, onDismissFlash]);

  useEffect(() => {
    setStats(null);
    setFailed(false);
    return watchCity(
      profile.cityId,
      (s) => {
        setStats(s);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, [profile.cityId, attempt]);

  const mood = stats ? moodFor(name, stats) : null;
  const nudge = stats ? needLine(name, stats) : null;
  const total = stats?.total ?? 0;

  return (
    <div className="screen has-tabs">
      {flash && (
        <div className="welcome-flash" role="status" data-testid="welcome-flash">
          <span aria-hidden="true">🎉</span>
          <span>
            <b>Welcome to {APP_NAME}</b>
            <span style={{ fontSize: 14.5 }}>{flash}</span>
          </span>
          <button onClick={onDismissFlash} aria-label="Dismiss">×</button>
        </div>
      )}

      <div className="eyebrow">Your city</div>
      <h1 className="city-title" data-testid="city-name">{name}</h1>
      <p className="city-sub">{cityPlace(profile.cityLabel) || 'Your community'}</p>

      {failed && (
        <div className="mood" role="alert">
          <h2 className="h2">We can&rsquo;t reach the internet</h2>
          <p>We couldn&rsquo;t load the numbers for {name}. Check your connection and try again.</p>
          <button className="btn btn-soft" style={{ marginTop: 14 }} onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </button>
        </div>
      )}

      {!failed && !stats && (
        <div className="counter" aria-busy="true">
          <div className="skeleton" style={{ height: 250 }} />
        </div>
      )}

      {stats && mood && (
        <>
          <div className="count-card" data-testid="people-card">
            <div className="who">People in {name}</div>
            <div className="num" data-testid="people-count" aria-label={`${total} people`}>
              {shown}
            </div>
            <DotGrid count={total} />
            <div className="goal">
              {Math.min(total, READY_TOTAL)} of {READY_TOTAL} we need to open {name}
              {total > READY_TOTAL ? ` (+${total - READY_TOTAL} more)` : ''}
            </div>
          </div>

          <div className={`mood ${mood.tone === 'ready' ? 'ready' : ''}`} data-testid="mood" data-tone={mood.tone}>
            <h2 className="h2">{mood.title}</h2>
            <p>{mood.body}</p>
            {total <= 1 && mood.tone !== 'ready' && <p style={{ marginTop: 8 }}><b>You&rsquo;re the very first one here.</b></p>}
          </div>

          <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={onShare} data-testid="share-city">
            <IconShare size={20} /> Invite someone from {name}
          </button>
          {nudge && <p className="muted small center" style={{ marginTop: 10 }}>{nudge}</p>}

          <Leaderboard myCityId={profile.cityId} myTotal={total} />
        </>
      )}
    </div>
  );
}
