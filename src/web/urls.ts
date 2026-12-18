import { createContext, useContext } from 'react';

export type ViewUrls = {
  asset: (id?: string) => string | undefined;
  person: (id: string, name: string) => string;
};

const enc = encodeURIComponent;

export const viewerUrls: ViewUrls = {
  asset: (id) => (id ? `/api/thumb/${enc(id)}` : undefined),
  person: (id, name) => `/api/person/${enc(id)}/thumb?name=${enc(name)}`,
};

/** Token-scoped URLs so the public share never hits the private API routes. */
export function shareUrls(token: string): ViewUrls {
  const base = `/api/share/${enc(token)}`;
  return {
    asset: (id) => (id ? `${base}/thumb/${enc(id)}` : undefined),
    person: (id, name) => `${base}/person/${enc(id)}/thumb?name=${enc(name)}`,
  };
}

export const UrlsContext = createContext<ViewUrls>(viewerUrls);

export function useUrls(): ViewUrls {
  return useContext(UrlsContext);
}
