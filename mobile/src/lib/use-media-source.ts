import { useEffect, useState } from 'react';

import { getAccessToken } from './api';

/**
 * Experience media is served through the authenticated API route. Attach the
 * short-lived access token only for that route; catalog images stay public.
 */
export function useAuthorizedImageSource(url: string | null | undefined) {
  const privateMedia = Boolean(url && url.includes('/experiences/media/'));
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    if (!privateMedia) return;
    let active = true;
    void getAccessToken().then((value) => {
      if (active) setToken(value);
    });
    return () => {
      active = false;
    };
  }, [privateMedia, url]);

  if (!url) return undefined;
  if (privateMedia) {
    return token ? { uri: url, headers: { Authorization: `Bearer ${token}` } } : undefined;
  }
  return { uri: url };
}
