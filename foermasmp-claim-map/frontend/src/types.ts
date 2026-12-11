import type { Calibration, Point } from './lib/transform';

export type { Calibration, Point };

export interface Team {
  id: number;
  name: string;
  color: string;
  description: string;
}

export interface Claim {
  id: number;
  teamId: number;
  description: string;
  points: Point[];
}

export interface MapInfo {
  url: string;
  width: number;
  height: number;
}

export interface AppData {
  teams: Team[];
  claims: Claim[];
  map: MapInfo | null;
  calibration: Calibration;
}
