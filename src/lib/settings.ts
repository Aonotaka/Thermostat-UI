import { readJson, writeJson } from './storage';

export type TempUnit = 'C' | 'F';
export type Theme = 'auto' | 'light' | 'dark';

export interface Settings {
  condoName: string;
  /** '' means: the same address the app was opened from. */
  endpoint: string;
  unit: TempUnit;
  theme: Theme;
  demoMode: boolean;
}

const KEY = 'thermostat.settings';

const DEFAULTS: Settings = {
  condoName: 'Our Condo',
  endpoint: '',
  unit: 'C',
  theme: 'auto',
  demoMode: import.meta.env.VITE_DEFAULT_DEMO === 'true',
};

export function loadSettings(): Settings {
  const raw = (readJson(KEY) ?? {}) as Partial<Record<keyof Settings, unknown>>;
  return {
    condoName: typeof raw.condoName === 'string' ? raw.condoName : DEFAULTS.condoName,
    endpoint: typeof raw.endpoint === 'string' ? (normalizeEndpoint(raw.endpoint) ?? '') : '',
    unit: raw.unit === 'F' ? 'F' : 'C',
    theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'auto',
    demoMode: typeof raw.demoMode === 'boolean' ? raw.demoMode : DEFAULTS.demoMode,
  };
}

export function saveSettings(settings: Settings) {
  writeJson(KEY, settings);
}

/** "192.168.1.50/" becomes "http://192.168.1.50". Returns null if unusable. */
export function normalizeEndpoint(input: string): string | null {
  const text = input.trim();
  if (text === '') return '';
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `http://${text}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}
