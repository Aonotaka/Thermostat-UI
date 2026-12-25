import { useEffect } from 'react';
import type { Theme } from './settings';

/** Applies the theme to <html> and to the phone's status bar. */
export function useTheme(theme: Theme) {
  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && system.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      const bar = document.querySelector('meta[name="theme-color"]');
      bar?.setAttribute('content', dark ? '#0e1316' : '#f2f5f6');
    };
    apply();
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [theme]);
}
