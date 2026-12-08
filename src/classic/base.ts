import { createContext, useContext } from 'react';

/**
 * URL base for the shared chrome/pages. Empty for the normal (root) mount used
 * by tests; '/classic' when the editorial site is mounted under /classic so the
 * retro OS can own the root paths. Lets one set of components serve both without
 * relative-link ambiguity.
 */
export const BaseContext = createContext('');

export function useBase() {
  return useContext(BaseContext);
}

/** Returns an href builder that prefixes internal paths with the active base. */
export function useHref() {
  const base = useContext(BaseContext);
  return (path: string) => (path === '/' ? base || '/' : base + path);
}
