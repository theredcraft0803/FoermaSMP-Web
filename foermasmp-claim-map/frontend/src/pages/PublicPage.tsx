import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Header } from '../components/Header';
import { MapView } from '../components/MapView';
import type { AppData } from '../types';

export function PublicPage() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState(() => window.innerWidth >= 640);

  useEffect(() => {
    let previous = '';
    const load = () =>
      api.data().then(
        (next) => {
          setError('');
          const text = JSON.stringify(next);
          if (text !== previous) {
            previous = text;
            setData(next);
          }
        },
        (e: Error) => setError(e.message),
      );
    void load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, []);

  const counts = useMemo(() => {
    const result = new Map<number, number>();
    data?.claims.forEach((c) => result.set(c.teamId, (result.get(c.teamId) ?? 0) + 1));
    return result;
  }, [data]);

  const toggle = (id: number) =>
    setHidden((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="flex h-dvh flex-col">
      <Header title="Claim-Map">
        <button className="btn" onClick={() => setOpen(!open)} aria-expanded={open}>
          Legende
        </button>
      </Header>
      <main className="min-h-0 flex-1">
        {data ? (
          <MapView data={data} hiddenTeams={hidden}>
            {open && (
              <aside className="panel absolute top-3 right-3 z-10 max-h-[45%] w-60 max-w-[calc(100%-1.5rem)] overflow-y-auto p-3 sm:max-h-[75%]">
                <h2 className="mb-2 text-sm font-semibold">Teams</h2>
                {data.teams.length === 0 && <p className="text-sm text-muted">Noch keine Teams.</p>}
                <ul className="space-y-1">
                  {data.teams.map((team) => (
                    <li key={team.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-raised">
                        <input type="checkbox" className="sr-only peer" checked={!hidden.has(team.id)} onChange={() => toggle(team.id)} />
                        <span
                          className="size-3.5 shrink-0 border-2 peer-focus-visible:outline-2 peer-focus-visible:outline-ink"
                          style={{ borderColor: team.color, background: hidden.has(team.id) ? 'transparent' : team.color }}
                        />
                        <span className={`truncate ${hidden.has(team.id) ? 'text-muted line-through' : ''}`}>{team.name}</span>
                        <span className="ml-auto text-xs text-muted">{counts.get(team.id) ?? 0}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </aside>
            )}
          </MapView>
        ) : (
          <p className="p-8 text-center text-muted">{error || 'Karte wird geladen …'}</p>
        )}
      </main>
      {data && error && <p className="border-t border-line bg-panel px-4 py-1 text-sm text-danger">{error}</p>}
    </div>
  );
}
