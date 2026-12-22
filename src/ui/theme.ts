export type Theme = 'dark' | 'light' | 'auto';
const KEY = 'quattrino.theme';

/** Tema scelto su questo dispositivo (non viene sincronizzato). Predefinito: scuro. */
export function getTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'auto' || v === 'dark' ? v : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme: Theme = getTheme()): void {
  document.documentElement.dataset.theme = theme;
  const color = theme === 'light' ? '#ffffff' : theme === 'dark' ? '#000000' : window.matchMedia('(prefers-color-scheme: dark)').matches ? '#000000' : '#ffffff';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* archiviazione non disponibile: la scelta vale solo per questa sessione */
  }
  applyTheme(theme);
}
