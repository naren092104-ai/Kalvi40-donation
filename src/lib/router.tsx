import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

interface RouterContextValue {
  pathname: string;
  search: string;
  navigate: (to: string, state?: unknown) => void;
  navState: unknown;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useState<{ pathname: string; search: string; state: unknown }>(
    () => ({
      pathname: window.location.pathname || '/',
      search: window.location.search || '',
      state: window.history.state,
    })
  );

  useEffect(() => {
    const handlePop = () => {
      setLocation({
        pathname: window.location.pathname || '/',
        search: window.location.search || '',
        state: window.history.state,
      });
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const navigate = useCallback((to: string, state?: unknown) => {
    const [rawPath, hashPart] = to.split('#');
    const [pathOnly, searchPart] = (rawPath || '/').split('?');
    const normalizedPath = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
    const nextSearch = searchPart ? `?${searchPart}` : '';
    const fullUrl = `${normalizedPath}${nextSearch}${hashPart ? `#${hashPart}` : ''}`;

    window.history.pushState(state ?? null, '', fullUrl);
    setLocation({
      pathname: normalizedPath,
      search: nextSearch,
      state: state ?? null,
    });

    if (hashPart) {
      window.requestAnimationFrame(() => {
        const el = document.getElementById(hashPart);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  return (
    <RouterContext.Provider
      value={{
        pathname: location.pathname,
        search: location.search,
        navigate,
        navState: location.state,
      }}
    >
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) {
    throw new Error('useRouter must be used inside RouterProvider');
  }
  return ctx;
}
