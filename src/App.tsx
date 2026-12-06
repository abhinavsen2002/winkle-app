import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Toast, TabBar, handleBack, type Tab } from './components/ui';
import { finishEmailLink, friendly, isEmailLink, loadProfile, savedLinkEmail, signOutUser, watchAuth, type FeedbackKind } from './lib/backend';
import { EMAIL_LINK_AVAILABLE } from './config';
import { shortCityName } from './lib/cities';
import { welcomeFlash } from './lib/copy';
import { shareInvite } from './lib/share';
import { About } from './screens/About';
import { AboutYou } from './screens/AboutYou';
import { CityHome } from './screens/CityHome';
import { ConfirmLinkEmail, EmailLink } from './screens/EmailLink';
import { FeedbackSheet, PrivacySheet } from './screens/Sheets';
import { SignIn } from './screens/SignIn';
import { SignUp } from './screens/SignUp';
import { Welcome } from './screens/Welcome';
import { You } from './screens/You';
import { Mark } from './components/art';
import type { AuthUser, Profile } from './types';

type Entry = 'welcome' | 'signup' | 'signin' | 'link-join' | 'link-signin';
type Overlay = { kind: 'feedback'; initial: FeedbackKind } | { kind: 'privacy' } | null;

export function App() {
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined); // undefined = still checking
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [entry, setEntry] = useState<Entry>('welcome');
  const [tab, setTab] = useState<Tab>('city');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [toast, setToast] = useState('');
  const [flash, setFlash] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [pendingLink, setPendingLink] = useState<string | null>(null); // a sign-in link opened without a saved email
  const [linkError, setLinkError] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);

  const say = useCallback((t: string) => setToast(t), []);
  const clearToast = useCallback(() => setToast(''), []);

  /* auth -> profile */
  useEffect(() => watchAuth(setUser), []);
  useEffect(() => {
    if (!user) {
      setProfile(user === null ? null : undefined);
      return;
    }
    let live = true;
    setProfile(undefined);
    setLoadError(false);
    loadProfile(user.uid)
      .then((p) => live && setProfile(p))
      .catch(() => live && setLoadError(true));
    return () => {
      live = false;
    };
  }, [user]);

  /* passwordless: finish signing in when an emailed link brings us here (browser address or app link) */
  const handleLink = useCallback(
    async (href: string) => {
      if (!isEmailLink(href)) return;
      const saved = savedLinkEmail();
      if (!saved) return setPendingLink(href);
      try {
        await finishEmailLink(href, saved);
      } catch (e) {
        say(friendly(e));
      }
    },
    [say],
  );
  useEffect(() => {
    void handleLink(location.href);
    if (isEmailLink(location.href)) history.replaceState(null, '', location.pathname); // don't retry on refresh
  }, [handleLink]);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const sub = CapApp.addListener('appUrlOpen', ({ url }) => void handleLink(url));
    return () => {
      sub.then((s) => s.remove());
    };
  }, [handleLink]);

  const confirmLink = async (email: string) => {
    if (!pendingLink) return;
    setLinkBusy(true);
    setLinkError('');
    try {
      await finishEmailLink(pendingLink, email);
      setPendingLink(null);
    } catch (e) {
      setLinkError(friendly(e));
    }
    setLinkBusy(false);
  };

  /* native chrome */
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    StatusBar.setStyle({ style: Style.Light }).catch(() => {});
    StatusBar.setBackgroundColor({ color: '#F7F1E6' }).catch(() => {});
  }, []);

  /* Android back button */
  const backRef = useRef<() => void>(() => {});
  backRef.current = () => {
    if (handleBack()) return;
    if (overlay) return setOverlay(null);
    if (!user) {
      if (entry !== 'welcome') return setEntry('welcome');
    } else if (profile && tab !== 'city') {
      return setTab('city');
    }
    CapApp.exitApp().catch(() => {});
  };
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const sub = CapApp.addListener('backButton', () => backRef.current());
    return () => {
      sub.then((s) => s.remove());
    };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) setProfile(await loadProfile(user.uid));
  }, [user]);

  const signOut = async () => {
    await signOutUser();
    setEntry('welcome');
    setTab('city');
    setFlash(null);
    setOverlay(null);
  };

  /* ---------- render ---------- */
  let body: React.ReactNode;

  if (user === undefined || (user && profile === undefined && !loadError)) {
    body = (
      <div className="splash" aria-busy="true">
        <Mark size={64} />
      </div>
    );
  } else if (loadError) {
    body = (
      <div className="screen" style={{ justifyContent: 'center', textAlign: 'center' }}>
        <h1 className="h1">We can&rsquo;t reach the internet</h1>
        <p className="muted" style={{ marginTop: 8 }}>Check your connection and we&rsquo;ll pick up where you left off.</p>
        <button className="btn btn-primary" style={{ marginTop: 20 }} onClick={() => user && setUser({ ...user })}>
          Try again
        </button>
      </div>
    );
  } else if (!user && pendingLink) {
    body = <ConfirmLinkEmail onSubmit={confirmLink} onCancel={() => setPendingLink(null)} error={linkError} busy={linkBusy} />;
  } else if (!user) {
    body =
      EMAIL_LINK_AVAILABLE && (entry === 'link-join' || entry === 'link-signin') ? (
        <EmailLink
          key={entry}
          mode={entry === 'link-join' ? 'join' : 'signin'}
          onBack={() => setEntry('welcome')}
          onUsePassword={() => setEntry(entry === 'link-join' ? 'signup' : 'signin')}
        />
      ) : entry === 'welcome' || entry === 'link-join' || entry === 'link-signin' ? (
        <Welcome onJoin={() => setEntry('signup')} onSignIn={() => setEntry('signin')} />
      ) : entry === 'signup' ? (
        <SignUp onBack={() => setEntry('welcome')} onSignIn={() => setEntry('signin')} onLink={() => setEntry('link-join')} />
      ) : (
        <SignIn onBack={() => setEntry('welcome')} onJoin={() => setEntry('signup')} onLink={() => setEntry('link-signin')} />
      );
  } else if (!profile) {
    body = (
      <AboutYou
        uid={user.uid}
        email={user.email}
        onSignOut={signOut}
        onCreated={async ({ cityName, spot }: { cityName: string; spot: number }) => {
          setFlash(welcomeFlash(cityName, spot));
          await refreshProfile();
        }}
      />
    );
  } else {
    const cityName = shortCityName(profile.cityLabel);
    const share = async () => {
      const r = await shareInvite(cityName);
      if (r === 'copied') say('Invite copied. Paste it anywhere you like!');
    };
    body = (
      <>
        {tab === 'city' && <CityHome profile={profile} flash={flash} onDismissFlash={() => setFlash(null)} onShare={share} />}
        {tab === 'about' && (
          <About
            cityName={cityName}
            onShare={share}
            onFeedback={(k) => setOverlay({ kind: 'feedback', initial: k })}
            onPrivacy={() => setOverlay({ kind: 'privacy' })}
          />
        )}
        {tab === 'you' && (
          <You
            uid={user.uid}
            email={user.email}
            profile={profile}
            onChanged={refreshProfile}
            onSignOut={signOut}
            onToast={say}
            onDeleted={() => {
              setEntry('welcome');
              setTab('city');
              say('Your account is deleted. Take care, and come back any time.');
            }}
          />
        )}
        <TabBar tab={tab} onChange={setTab} />
        {overlay?.kind === 'feedback' && (
          <FeedbackSheet
            uid={user.uid}
            cityId={profile.cityId}
            initialKind={overlay.initial}
            onClose={() => setOverlay(null)}
            onSent={() => {
              setOverlay(null);
              say('Thank you! We read every single message.');
            }}
          />
        )}
        {overlay?.kind === 'privacy' && <PrivacySheet onClose={() => setOverlay(null)} />}
      </>
    );
  }

  return (
    <div className="app">
      {body}
      {toast && <Toast text={toast} onDone={clearToast} />}
    </div>
  );
}
