import { readPref } from '../ui/prefs.js';

export const PREF_KEY = 'hd2d-plugins-v1';
export function preferences() {
  try { return JSON.parse(readPref(PREF_KEY)) ?? {}; } catch { return {}; }
}
