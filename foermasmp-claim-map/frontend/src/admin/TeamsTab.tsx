import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { Modal } from '../components/Modal';
import type { TabProps } from '../pages/AdminPage';
import type { Team } from '../types';

type Form = Omit<Team, 'id'> & { id: number | null };
const EMPTY: Form = { id: null, name: '', color: '#4fa3e0', description: '' };

function DeleteDialog({ team, data, run, busy, onClose }: Pick<TabProps, 'data' | 'run' | 'busy'> & { team: Team; onClose: () => void }) {
  const count = data.claims.filter((c) => c.teamId === team.id).length;
  const others = data.teams.filter((t) => t.id !== team.id);
  const [target, setTarget] = useState('delete');
  const [confirmation, setConfirmation] = useState('');
  const needsName = count > 0 && target === 'delete';

  const remove = async () => {
    const query = count === 0 ? '' : target === 'delete' ? '?deleteClaims=true' : `?moveTo=${target}`;
    if (await run(() => api.admin('DELETE', `/teams/${team.id}${query}`), 'Team gelöscht')) onClose();
  };

  return (
    <Modal title={`Team „${team.name}“ löschen?`} onClose={onClose}>
      <p className="mb-3 text-sm text-muted">
        {count === 0 ? 'Das Team hat keine Claims.' : `Das Team hat ${count} Claim(s). Was soll damit passieren?`}
      </p>
      {count > 0 && others.length > 0 && (
        <select className="field mb-3" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="delete">Claims mitlöschen</option>
          {others.map((t) => (
            <option key={t.id} value={t.id}>
              Claims an „{t.name}“ übertragen
            </option>
          ))}
        </select>
      )}
      {needsName && (
        <label className="mb-3 block">
          <span className="label">Zur Bestätigung den Teamnamen eingeben</span>
          <input className="field" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        </label>
      )}
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={onClose}>
          Abbrechen
        </button>
        <button className="btn btn-danger" disabled={busy || (needsName && confirmation !== team.name)} onClick={remove}>
          Team löschen
        </button>
      </div>
    </Modal>
  );
}

export function TeamsTab({ data, run, busy, setDirty }: TabProps) {
  const [form, setForm] = useState<Form>(EMPTY);
  const [deleting, setDeleting] = useState<Team | null>(null);

  const change = (patch: Partial<Form>) => {
    setForm({ ...form, ...patch });
    setDirty(true);
  };
  const reset = (next: Form = EMPTY) => {
    setForm(next);
    setDirty(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const { id, ...body } = form;
    const ok = await run(() => api.admin(id ? 'PUT' : 'POST', id ? `/teams/${id}` : '/teams', body), 'Team gespeichert');
    if (ok) reset();
  };

  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="mx-auto grid max-w-4xl items-start gap-4 md:grid-cols-[20rem_1fr]">
        <form onSubmit={submit} className="panel space-y-3 p-4">
          <h2 className="font-semibold">{form.id ? 'Team bearbeiten' : 'Neues Team'}</h2>
          <label className="block">
            <span className="label">Teamname</span>
            <input className="field" required maxLength={48} value={form.name} onChange={(e) => change({ name: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Farbe</span>
            <input type="color" className="h-10 w-full cursor-pointer" value={form.color} onChange={(e) => change({ color: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Beschreibung (optional)</span>
            <textarea className="field" rows={3} maxLength={500} value={form.description} onChange={(e) => change({ description: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" disabled={busy}>
              {form.id ? 'Speichern' : 'Team erstellen'}
            </button>
            {form.id && (
              <button type="button" className="btn" onClick={() => reset()}>
                Abbrechen
              </button>
            )}
          </div>
        </form>
        <ul className="space-y-2">
          {data.teams.length === 0 && <li className="text-muted">Noch keine Teams. Lege links das erste an.</li>}
          {data.teams.map((team) => (
            <li key={team.id} className="panel flex items-center gap-3 p-3">
              <span className="size-5 shrink-0" style={{ background: team.color }} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{team.name}</p>
                <p className="truncate text-sm text-muted">
                  {data.claims.filter((c) => c.teamId === team.id).length} Claim(s)
                  {team.description && ` · ${team.description}`}
                </p>
              </div>
              <button className="btn" onClick={() => reset(team)}>
                Bearbeiten
              </button>
              <button className="btn btn-danger" onClick={() => setDeleting(team)}>
                Löschen
              </button>
            </li>
          ))}
        </ul>
      </div>
      {deleting && (
        <DeleteDialog
          team={deleting}
          data={data}
          run={run}
          busy={busy}
          onClose={() => {
            setDeleting(null);
            if (form.id === deleting.id) reset();
          }}
        />
      )}
    </div>
  );
}
