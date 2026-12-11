import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api } from '../api';
import { MapView } from '../components/MapView';
import { calibrateFromPoints, type Pixel } from '../lib/transform';
import type { TabProps } from '../pages/AdminPage';
import type { Calibration } from '../types';
import { Layout } from './Layout';

type Key = 'minX' | 'maxX' | 'minZ' | 'maxZ';
type Fields = Record<Key, string> & Pick<Calibration, 'flipX' | 'flipZ' | 'swapAxes'>;
interface PickedPoint {
  pixel: Pixel;
  x: string;
  z: string;
}

const toFields = (c: Calibration): Fields => ({ ...c, minX: String(c.minX), maxX: String(c.maxX), minZ: String(c.minZ), maxZ: String(c.maxZ) });
const number = (s: string) => (s.trim() === '' ? NaN : Number(s));

function parseFields(f: Fields): Calibration | null {
  const c = { ...f, minX: number(f.minX), maxX: number(f.maxX), minZ: number(f.minZ), maxZ: number(f.maxZ) };
  return Number.isFinite(c.minX + c.maxX + c.minZ + c.maxZ) && c.maxX - c.minX >= 1 && c.maxZ - c.minZ >= 1 ? c : null;
}

export function MapTab({ data, run, busy, setDirty }: TabProps) {
  const [fields, setFields] = useState(() => toFields(data.calibration));
  const [file, setFile] = useState<File | null>(null);
  const [picks, setPicks] = useState<PickedPoint[] | null>(null);
  const [error, setError] = useState('');
  const calibration = parseFields(fields);
  const dirty = JSON.stringify(fields) !== JSON.stringify(toFields(data.calibration));

  useEffect(() => setDirty(dirty), [dirty, setDirty]);

  const preview = useMemo(() => ({ ...data, calibration: calibration ?? data.calibration }), [data, JSON.stringify(calibration)]);
  const markers = useMemo(() => picks?.map((p) => p.pixel), [picks]);

  const set = (patch: Partial<Fields>) => setFields({ ...fields, ...patch });

  const center = (min: Key, max: Key) => (calibration ? String((calibration[min] + calibration[max]) / 2) : '');
  const setCenter = (min: Key, max: Key, value: string) => {
    if (!calibration || !Number.isFinite(number(value))) return;
    const half = (calibration[max] - calibration[min]) / 2;
    set({ [min]: String(number(value) - half), [max]: String(number(value) + half) });
  };

  const upload = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    const form = event.target as HTMLFormElement;
    if (file.size > 25 * 1024 * 1024) return setError('Die Datei ist größer als 25 MB.');
    if (data.map && !window.confirm('Die vorhandene Karte ersetzen? Claims bleiben erhalten.')) return;
    setError('');
    const body = new FormData();
    body.set('map', file);
    if (await run(() => api.admin('POST', '/map', body), 'Karte hochgeladen')) {
      setFile(null);
      setPicks(null);
      form.reset();
    }
  };

  const applyPicks = () => {
    if (!picks || picks.length < 2 || !data.map) return;
    const [a, b] = picks.map((p) => ({ pixel: p.pixel, world: { x: number(p.x), z: number(p.z) } }));
    const result = Number.isFinite(a.world.x + a.world.z + b.world.x + b.world.z)
      ? calibrateFromPoints(a, b, fields.swapAxes, data.map)
      : null;
    if (!result) return setError('Beide Punkte brauchen X und Z und müssen waagerecht und senkrecht deutlich auseinanderliegen.');
    setError('');
    setFields(toFields(result));
    setPicks(null);
  };

  const input = (label: string, value: string, onChange: (v: string) => void) => (
    <label className="block">
      <span className="label">{label}</span>
      <input className="field" type="number" step="any" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );

  const pick = (pixel: Pixel) => {
    const { map } = data;
    if (!map || !picks || picks.length >= 2) return;
    if (pixel.px < 0 || pixel.py < 0 || pixel.px > map.width || pixel.py > map.height) return;
    setPicks([...picks, { pixel, x: '', z: '' }]);
  };

  return (
    <Layout map={<MapView data={preview} markers={markers} onPickPixel={picks && picks.length < 2 ? pick : undefined} />}>
      <div className="space-y-5">
        <form onSubmit={upload} className="space-y-2">
          <h2 className="font-semibold">Kartenbild</h2>
          <p className="text-sm text-muted">
            {data.map ? `Aktuell: ${data.map.width} × ${data.map.height} Pixel` : 'Noch kein Bild vorhanden.'}
          </p>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="field file:mr-2 file:rounded file:border-0 file:bg-raised file:px-2 file:py-1 file:text-ink"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p className="text-xs text-muted">PNG, JPG oder WEBP, bis 25 MB und 12000 × 12000 Pixel.</p>
          <button className="btn btn-primary w-full" disabled={!file || busy}>
            {data.map ? 'Karte ersetzen' : 'Karte hochladen'}
          </button>
        </form>

        <section className="space-y-3">
          <h2 className="font-semibold">Koordinaten-Kalibrierung</h2>
          <p className="text-sm text-muted">Welchen Weltbereich zeigt das Bild von Rand zu Rand?</p>
          <div className="grid grid-cols-2 gap-2">
            {input('X-Minimum', fields.minX, (v) => set({ minX: v }))}
            {input('X-Maximum', fields.maxX, (v) => set({ maxX: v }))}
            {input('Z-Minimum', fields.minZ, (v) => set({ minZ: v }))}
            {input('Z-Maximum', fields.maxZ, (v) => set({ maxZ: v }))}
            {input('Mittelpunkt X', center('minX', 'maxX'), (v) => setCenter('minX', 'maxX', v))}
            {input('Mittelpunkt Z', center('minZ', 'maxZ'), (v) => setCenter('minZ', 'maxZ', v))}
          </div>
          {(
            [
              ['flipX', 'X-Richtung umkehren'],
              ['flipZ', 'Z-Richtung umkehren'],
              ['swapAxes', 'Achsen tauschen (Z waagerecht)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-grass" checked={fields[key]} onChange={(e) => set({ [key]: e.target.checked })} />
              {label}
            </label>
          ))}

          {data.map && !picks && (
            <button className="btn w-full" onClick={() => setPicks([])}>
              Mit zwei Punkten kalibrieren
            </button>
          )}
          {picks && (
            <div className="space-y-2 rounded-lg border border-line p-3">
              <p className="text-sm text-muted">
                {picks.length < 2
                  ? `Klicke auf der Karte auf den ${picks.length + 1}. Ort, dessen Koordinaten du kennst.`
                  : 'Gib die Minecraft-Koordinaten beider Punkte ein.'}
              </p>
              {picks.map((p, i) => (
                <div key={i} className="grid grid-cols-2 gap-2">
                  {(['x', 'z'] as const).map((axis) => (
                    <div key={axis}>
                      {input(`Punkt ${i + 1}: ${axis.toUpperCase()}`, p[axis], (v) =>
                        setPicks(picks.map((q, j) => (j === i ? { ...q, [axis]: v } : q))),
                      )}
                    </div>
                  ))}
                </div>
              ))}
              <div className="flex gap-2">
                <button className="btn flex-1" disabled={picks.length < 2} onClick={applyPicks}>
                  Berechnen
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    setPicks(null);
                    setError('');
                  }}
                >
                  Abbrechen
                </button>
              </div>
            </div>
          )}
          {(error || !calibration) && <p className="text-sm text-danger">{error || 'Jedes Maximum muss größer als sein Minimum sein.'}</p>}
          <div className="flex gap-2">
            <button
              className="btn btn-primary flex-1"
              disabled={!calibration || !dirty || busy}
              onClick={() => run(() => api.admin('PUT', '/calibration', calibration), 'Kalibrierung gespeichert')}
            >
              Kalibrierung speichern
            </button>
            <button className="btn" disabled={!dirty} onClick={() => setFields(toFields(data.calibration))}>
              Verwerfen
            </button>
          </div>
          <p className="text-xs text-muted">Claims sind in Minecraft-Koordinaten gespeichert. Die Kalibrierung ändert nur ihre Darstellung.</p>
        </section>
      </div>
    </Layout>
  );
}
