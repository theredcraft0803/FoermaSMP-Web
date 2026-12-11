import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { ClaimsTab } from '../admin/ClaimsTab';
import { MapTab } from '../admin/MapTab';
import { TeamsTab } from '../admin/TeamsTab';
import { Header } from '../components/Header';
import { BASE } from '../lib/base';
import type { AppData } from '../types';

export type Run = (action: () => Promise<unknown>, success?: string) => Promise<boolean>;

export interface TabProps {
  data: AppData;
  run: Run;
  busy: boolean;
  setDirty: (dirty: boolean) => void;
}

const TABS = [
  ['claims', 'Claims'],
  ['teams', 'Teams'],
  ['map', 'Karte'],
] as const;

function Login({ onLogin, notice }: { onLogin: () => void; notice: string }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.login(password);
      onLogin();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submit} className="panel w-full max-w-sm space-y-4 p-6">
        <h1 className="text-xl font-semibold">Admin-Anmeldung</h1>
        {notice && <p className="text-sm text-muted">{notice}</p>}
        <label className="block">
          <span className="label">Passwort</span>
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button className="btn btn-primary w-full" disabled={busy}>
          Anmelden
        </button>
        <a href={BASE} className="block text-center text-sm text-muted hover:text-ink">
          Zur öffentlichen Karte
        </a>
      </form>
    </main>
  );
}

export function AdminPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [data, setData] = useState<AppData | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('claims');
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => setData(await api.data()), []);

  useEffect(() => {
    api.session().then(setAuthenticated, (e: Error) => {
      setNotice(e.message);
      setAuthenticated(false);
    });
  }, []);

  useEffect(() => {
    if (authenticated) reload().catch((e: Error) => setMessage({ text: e.message, error: true }));
  }, [authenticated, reload]);

  useEffect(() => {
    if (!message || message.error) return;
    const timer = setTimeout(() => setMessage(null), 3000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const run: Run = async (action, success) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await reload();
      if (success) setMessage({ text: success, error: false });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setNotice('Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.');
        setAuthenticated(false);
        setDirty(false);
      } else setMessage({ text: (e as Error).message, error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (authenticated === null) return <p className="p-8 text-center text-muted">Lädt …</p>;
  if (!authenticated)
    return (
      <Login
        notice={notice}
        onLogin={() => {
          setNotice('');
          setMessage(null);
          setAuthenticated(true);
        }}
      />
    );

  const discard = () => !dirty || window.confirm('Ungespeicherte Änderungen verwerfen?');

  const switchTab = (next: typeof tab) => {
    if (next === tab || !discard()) return;
    setDirty(false);
    setTab(next);
  };

  const logout = async () => {
    if (!discard()) return;
    setDirty(false);
    try {
      await api.logout();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) return setMessage({ text: (e as Error).message, error: true });
    }
    setData(null);
    setAuthenticated(false);
  };

  const Tab = tab === 'claims' ? ClaimsTab : tab === 'teams' ? TeamsTab : MapTab;

  return (
    <div className="flex h-dvh flex-col">
      <Header title="Verwaltung">
        <a href={BASE} className="btn hidden sm:inline-flex" target="_blank" rel="noopener">
          Öffentliche Karte
        </a>
        <button className="btn" onClick={logout}>
          Abmelden
        </button>
      </Header>
      <nav className="flex gap-1 border-b border-line bg-panel px-3 sm:px-4">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => switchTab(key)}
            aria-current={tab === key}
            className={`cursor-pointer border-b-3 px-4 py-2 text-sm font-medium ${tab === key ? 'border-grass' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </nav>
      {message && (
        <button
          role="status"
          onClick={() => setMessage(null)}
          className={`panel fixed top-24 left-1/2 z-[2000] -translate-x-1/2 px-4 py-2 text-sm ${message.error ? 'text-danger' : 'text-grass'}`}
        >
          {message.text}
        </button>
      )}
      <main className="min-h-0 flex-1">
        {data ? <Tab data={data} run={run} busy={busy} setDirty={setDirty} /> : <p className="p-8 text-center text-muted">Lädt …</p>}
      </main>
    </div>
  );
}
