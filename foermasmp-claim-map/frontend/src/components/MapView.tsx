import L from 'leaflet';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { pixelToWorld, worldToPixel, type Pixel, type Size } from '../lib/transform';
import type { AppData, Claim, Point, Team } from '../types';

export interface EditorState {
  mode: 'draw' | 'edit';
  points: Point[];
  color: string;
  selected: number | null;
}

interface Props {
  data: AppData;
  hiddenTeams?: Set<number>;
  focus?: { id: number } | null;
  editor?: EditorState | null;
  onEditorChange?: (next: EditorState) => void;
  onFinishDrawing?: () => void;
  onClaimClick?: (claim: Claim) => void;
  onPickPixel?: (pixel: Pixel) => void;
  markers?: Pixel[];
  children?: ReactNode;
}

const PLACEHOLDER: Size = { width: 2000, height: 2000 };
const toLatLng = (p: Pixel) => L.latLng(-p.py, p.px);
const toPixel = (ll: L.LatLng): Pixel => ({ px: ll.lng, py: -ll.lat });

function popupContent(team: Team, claim: Claim): HTMLElement {
  const root = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = team.name;
  title.style.borderBottom = `3px solid ${team.color}`;
  root.append(title);
  for (const text of [claim.description, team.description]) {
    if (!text) continue;
    const p = document.createElement('div');
    p.textContent = text;
    p.style.marginTop = '8px';
    root.append(p);
  }
  return root;
}

export function MapView(props: Props) {
  const { data, hiddenTeams, focus, editor, markers, onClaimClick, onPickPixel } = props;
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const [cursor, setCursor] = useState<Point | null>(null);
  const layers = useRef(new Map<number, L.Polygon>());
  const latest = useRef(props);
  latest.current = props;

  const size: Size = data.map ?? PLACEHOLDER;
  const { calibration } = data;
  const project = (p: Point) => toLatLng(worldToPixel(p, calibration, size));
  const unproject = (ll: L.LatLng): Point => {
    const p = pixelToWorld(toPixel(ll), calibration, size);
    return { x: Math.round(p.x), z: Math.round(p.z) };
  };

  useEffect(() => {
    const instance = L.map(container.current!, {
      crs: L.CRS.Simple,
      attributionControl: false,
      zoomControl: false,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      maxZoom: 5,
      maxBoundsViscosity: 0.6,
    });
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Vergrößern', zoomOutTitle: 'Verkleinern' }).addTo(instance);
    instance.setView([-PLACEHOLDER.height / 2, PLACEHOLDER.width / 2], -2);
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(container.current!);
    const sharpness = () => instance.getContainer().classList.toggle('zoomed-in', instance.getZoom() > 0);
    instance.on('zoomend', sharpness);
    setMap(instance);
    return () => {
      observer.disconnect();
      instance.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (!map) return;
    const bounds = L.latLngBounds([-size.height, 0], [0, size.width]);
    const background = data.map
      ? L.imageOverlay(data.map.url, bounds, { className: 'map-image' })
      : L.rectangle(bounds, { color: '#2a4268', fillColor: '#142238', fillOpacity: 1, interactive: false });
    background.addTo(map);
    if (background instanceof L.Path) background.bringToBack();
    map.setMinZoom(-10);
    map.setMaxBounds(bounds.pad(0.5));
    map.fitBounds(bounds, { animate: false });
    map.setMinZoom(map.getZoom() - 1);
    return () => {
      background.remove();
    };
  }, [map, data.map?.url, size.width, size.height]);

  const editing = Boolean(editor);
  const picking = Boolean(onPickPixel);
  useEffect(() => {
    if (!map) return;
    const group = L.layerGroup().addTo(map);
    layers.current.clear();
    const teams = new Map(data.teams.map((t) => [t.id, t]));
    for (const claim of data.claims) {
      const team = teams.get(claim.teamId);
      if (!team || hiddenTeams?.has(team.id)) continue;
      const polygon = L.polygon(claim.points.map(project), {
        color: team.color,
        weight: 2,
        fillColor: team.color,
        fillOpacity: editing ? 0.15 : 0.35,
        interactive: !editing && !picking,
        className: 'claim',
      }).addTo(group);
      if (onClaimClick) polygon.on('click', () => latest.current.onClaimClick?.(claim));
      else polygon.bindPopup(() => popupContent(team, claim));
      layers.current.set(claim.id, polygon);
    }
    return () => {
      group.remove();
    };
  }, [map, data, hiddenTeams, editing, picking, Boolean(onClaimClick)]);

  useEffect(() => {
    const polygon = focus && layers.current.get(focus.id);
    if (!map || !polygon) return;
    map.fitBounds(polygon.getBounds(), { padding: [60, 60], maxZoom: 2 });
    if (polygon.getPopup()) polygon.openPopup();
  }, [map, focus]);

  useEffect(() => {
    if (!map) return;
    const click = (event: L.LeafletMouseEvent) => {
      const { editor: e, onPickPixel: pick, onEditorChange } = latest.current;
      if (pick) pick(toPixel(event.latlng));
      else if (e?.mode === 'draw') {
        const point = unproject(event.latlng);
        const last = e.points.at(-1);
        if (last && last.x === point.x && last.z === point.z) return;
        onEditorChange?.({ ...e, points: [...e.points, point] });
      } else if (e?.selected != null) onEditorChange?.({ ...e, selected: null });
    };
    const move = (event: L.LeafletMouseEvent) => setCursor(unproject(event.latlng));
    const out = () => setCursor(null);
    map.on('click', click).on('mousemove', move).on('mouseout', out);
    return () => {
      map.off('click', click).off('mousemove', move).off('mouseout', out);
    };
  }, [map, calibration, size.width, size.height]);

  useEffect(() => {
    if (!map) return;
    if (editor || picking) map.doubleClickZoom.disable();
    else map.doubleClickZoom.enable();
  }, [map, editing, picking]);

  useEffect(() => {
    if (!map || !editor) return;
    const group = L.layerGroup().addTo(map);
    const latlngs = editor.points.map(project);
    const style = { color: editor.color, weight: 3, fillColor: editor.color, fillOpacity: 0.3, interactive: false };
    const shape = L.polygon(latlngs, style).addTo(group);
    const change = (patch: Partial<EditorState>) => latest.current.onEditorChange?.({ ...editor, ...patch });
    const marker = (at: L.LatLng, className: string, title: string) =>
      L.marker(at, {
        draggable: true,
        keyboard: false,
        title,
        icon: L.divIcon({ className: `vertex ${className}`, iconSize: [28, 28] }),
        zIndexOffset: className === 'vertex-mid' ? 0 : 1000,
      }).addTo(group);

    editor.points.forEach((_, i) => {
      const closes = editor.mode === 'draw' && i === 0 && editor.points.length >= 3;
      const handle = marker(
        latlngs[i],
        editor.selected === i ? 'vertex-selected' : 'vertex-corner',
        closes ? 'Klicken, um den Claim abzuschließen' : 'Ziehen zum Verschieben',
      );
      handle.on('drag', () => {
        const next = [...latlngs];
        next[i] = handle.getLatLng();
        shape.setLatLngs(next);
      });
      handle.on('dragend', () => {
        const points = [...editor.points];
        points[i] = unproject(handle.getLatLng());
        change({ points, selected: i });
      });
      handle.on('click', () => (closes ? latest.current.onFinishDrawing?.() : change({ selected: i })));
      handle.on('contextmenu', () => {
        if (editor.mode === 'edit' && editor.points.length <= 3) return;
        change({ points: editor.points.filter((_, j) => j !== i), selected: null });
      });
    });

    if (editor.mode === 'edit') {
      latlngs.forEach((a, i) => {
        const b = latlngs[(i + 1) % latlngs.length];
        const middle = L.latLng((a.lat + b.lat) / 2, (a.lng + b.lng) / 2);
        const handle = marker(middle, 'vertex-mid', 'Klicken oder ziehen, um einen Punkt einzufügen');
        const insert = () => {
          const points = [...editor.points];
          points.splice(i + 1, 0, unproject(handle.getLatLng()));
          change({ points, selected: i + 1 });
        };
        handle.on('drag', () => {
          const next = [...latlngs];
          next.splice(i + 1, 0, handle.getLatLng());
          shape.setLatLngs(next);
        });
        handle.on('click', insert).on('dragend', insert);
      });
    }

    let preview: L.Polyline | null = null;
    const follow = (event: L.LeafletMouseEvent) => {
      if (editor.mode !== 'draw' || !latlngs.length) return;
      const path = [latlngs[latlngs.length - 1], event.latlng, latlngs[0]];
      if (preview) preview.setLatLngs(path);
      else preview = L.polyline(path, { color: editor.color, dashArray: '6 6', weight: 2, interactive: false }).addTo(group);
    };
    map.on('mousemove', follow);
    return () => {
      map.off('mousemove', follow);
      group.remove();
    };
  }, [map, editor, calibration, size.width, size.height]);

  useEffect(() => {
    if (!map || !markers?.length) return;
    const group = L.layerGroup().addTo(map);
    markers.forEach((p, i) =>
      L.circleMarker(toLatLng(p), { radius: 7, color: '#0b1220', fillColor: '#ffd84d', fillOpacity: 1, interactive: false })
        .bindTooltip(`Punkt ${i + 1}`, { permanent: true, direction: 'top' })
        .addTo(group),
    );
    return () => {
      group.remove();
    };
  }, [map, markers]);

  return (
    <div className={`relative h-full w-full ${editor?.mode === 'draw' || picking ? 'picking' : ''}`}>
      <div ref={container} className="absolute inset-0 z-0" />
      {cursor && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden rounded-lg border border-line bg-panel/90 px-3 py-1 font-mono text-xs sm:block">
          X {cursor.x} · Z {cursor.z}
        </div>
      )}
      {!data.map && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 z-10 px-6 text-center text-muted">
          Noch keine Karte hochgeladen.
        </p>
      )}
      {props.children}
    </div>
  );
}
