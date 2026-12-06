export type Gender = 'f' | 'm';

export interface Profile {
  gender: Gender;
  cityId: string;
  cityLabel: string;
  about: string;
}

export interface CityStats {
  label: string;
  total: number;
}

export interface LeaderRow {
  id: string;
  label: string;
  total: number;
}

export interface City {
  id: string;
  /** "Bengaluru, Karnataka, India" */
  label: string;
  /** "Bengaluru" */
  name: string;
}

export interface AuthUser {
  uid: string;
  email: string | null;
}
