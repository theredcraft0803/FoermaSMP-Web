import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { MapView, type EditorState } from '../components/MapView';
import type { TabProps } from '../pages/AdminPage';
import type { Claim } from '../types';
import { Layout } from './Layout';

interface Draft {
  id: number | null;
  teamId: number | 'new';
  newName: string;
  newColor: string;
  description: string;
}

export function ClaimsTab({ data, run, busy, setDirty }: TabProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [focus, setFocus] = useState<{ id: number } | null>(null);
  const original = useRef('');
  const teams = useMemo(() => new Map(data.teams.map((t) => [t.id, t])), [data.teams]);

  const color = draft ? (draft.teamId === 'new' ? draft.newColor : (teams.get(draft.teamId)?.color ?? '#2196f3')) : '';
  const mapEditor = useMemo(() => editor && { ...editor, color }, [editor, color]);
  const visible = useMemo(
    () => (draft?.id ? { ...data, claims: data.claims.filter((c) => c.id !== draft.id) } : data),
    [data, draft?.id],
  );

  useEffect(() => {
    setDirty(Boolean(draft) && JSON.stringify([draft, editor?.points]) !== original.current);
  }, [draft, editor?.points, setDirty]);

  const start = (next: Draft, state: EditorState) => {
    original.current = JSON.stringify([next, state.points]);
    setDraft(next);
    setEditor(state);
  };

  const create = () => {
    setFocus(null);
    start(
      { id: null, teamId: data.teams[0]?.id ?? 'new', newName: '', newColor: '#e8a33d', description: '' },
      { mode: 'draw', points: [], color: '', selected: null },
    );
  };

  const edit = (claim: Claim) => {
    start(
      { id: claim.id, teamId: claim.teamId, newName: '', newColor: '#e8a33d', description: claim.description },
      { mode: 'edit', points: claim.points, color: '', selected: null },
    );
    setFocus({ id: claim.id });
  };

  const close = () => {
    setDraft(null);
    setEditor(null);
    setDirty(false);
  };

  const finish = () => setEditor((e) => (e && e.points.length >= 3 ? { ...e, mode: 'edit', selected: null } : e));

  const canRemove = editor !== null && editor.selected !== null && (editor.mode === 'draw' || editor.points.length > 3);
  const removeSelected = () => {
    if (!editor || !canRemove) return;
    setEditor({ ...editor, points: editor.points.filter((_, i) => i !== editor.selected), selected: null });
  };
  const undo = () => editor && setEditor({ ...editor, points: editor.points.slice(0, -1), selected: null });

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!editor || (event.target as HTMLElement).closest('input, textarea, select, button')) return;
      if (event.key === 'Enter' && editor.mode === 'draw') finish();
      else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        if (editor.selected !== null) removeSelected();
        else if (editor.mode === 'draw') undo();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const save = async () => {
    if (!draft || !editor) return;
    const ok = await run(async () => {
      let teamId = draft.teamId;
      if (teamId === 'new') {
        const team = await api.admin<{ id: number }>('POST', '/teams', { name: draft.newName, color: draft.newColor });
        teamId = team.id;
        setDraft({ ...draft, teamId });
      }
      const body = { teamId, description: draft.description, points: editor.points };
      if (draft.id) await api.admin('PUT', `/claims/${draft.id}`, body);
      else await api.admin('POST', '/claims', body);
    }, 'Claim gespeichert');
    if (ok) close();
  };

  const remove = async (id: number) => {
    if (!window.confirm('Diesen Claim wirklich löschen?')) return;
    if (await run(() => api.admin('DELETE', `/claims/${id}`), 'Claim gelöscht')) close();
  };

  const patch = (change: Partial<Draft>) => setDraft((d) => d && { ...d, ...change });
  const valid = Boolean(draft && editor && editor.points.length >= 3 && (draft.teamId !== 'new' || draft.newName.trim()));

  return (
    <Layout
      map={
        <MapView
          data={visible}
          focus={focus}
          editor={mapEditor}
          onEditorChange={setEditor}
          onFinishDrawing={finish}
          onClaimClick={edit}
        />
      }
    >
      {!draft || !editor ? (
        <>
          <button className="btn btn-primary w-full" onClick={create}>
            Neuen Claim erstellen
          </button>
          <p className="my-3 text-sm text-muted">Zum Bearbeiten einen Claim auf der Karte oder in der Liste wählen.</p>
          <ul className="space-y-1">
            {data.claims.map((claim) => (
              <li key={claim.id}>
                <button className="btn w-full justify-start!" onClick={() => edit(claim)}>
                  <span className="size-3 shrink-0" style={{ background: teams.get(claim.teamId)?.color }} />
                  <span className="truncate">{teams.get(claim.teamId)?.name}</span>
                  <span className="ml-auto max-w-28 truncate text-xs text-muted">{claim.description || `#${claim.id}`}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) void save();
          }}
        >
          <h2 className="font-semibold">{draft.id ? 'Claim bearbeiten' : 'Neuer Claim'}</h2>
          <p className="text-sm text-muted">
            {editor.mode === 'draw'
              ? 'Auf die Karte klicken, um Eckpunkte zu setzen. Zum Abschließen den ersten Punkt anklicken.'
              : 'Eckpunkte ziehen. Die kleinen Punkte dazwischen fügen neue Ecken ein. Zum Entfernen eine Ecke antippen und „Punkt entfernen“ wählen (oder Rechtsklick).'}
          </p>
          <div className="flex flex-wrap gap-2">
            {editor.mode === 'draw' && (
              <>
                <button type="button" className="btn btn-primary" onClick={finish} disabled={editor.points.length < 3}>
                  Polygon abschließen
                </button>
                <button type="button" className="btn" onClick={undo} disabled={!editor.points.length}>
                  Rückgängig
                </button>
              </>
            )}
            <button type="button" className="btn" onClick={removeSelected} disabled={!canRemove}>
              Punkt entfernen
            </button>
            <span className="self-center text-xs text-muted">{editor.points.length} Punkte</span>
          </div>
          <label className="block">
            <span className="label">Team</span>
            <select
              className="field"
              value={draft.teamId}
              onChange={(e) => patch({ teamId: e.target.value === 'new' ? 'new' : Number(e.target.value) })}
            >
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
              <option value="new">+ Neues Team</option>
            </select>
          </label>
          {draft.teamId === 'new' && (
            <div className="flex gap-2">
              <label className="flex-1">
                <span className="label">Teamname</span>
                <input className="field" maxLength={48} required value={draft.newName} onChange={(e) => patch({ newName: e.target.value })} />
              </label>
              <label>
                <span className="label">Farbe</span>
                <input type="color" className="h-9.5 w-14 cursor-pointer" value={draft.newColor} onChange={(e) => patch({ newColor: e.target.value })} />
              </label>
            </div>
          )}
          <label className="block">
            <span className="label">Beschreibung (optional)</span>
            <textarea className="field" rows={3} maxLength={1000} value={draft.description} onChange={(e) => patch({ description: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" disabled={!valid || busy}>
              Speichern
            </button>
            <button type="button" className="btn" onClick={close}>
              Abbrechen
            </button>
          </div>
          {draft.id && (
            <button type="button" className="btn btn-danger w-full" disabled={busy} onClick={() => remove(draft.id!)}>
              Claim löschen
            </button>
          )}
        </form>
      )}
    </Layout>
  );
}
