const localPhoto = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+\/dev-photos\/(Q\d{1,20}\.webp)$/;

/** The seed catalog runs on the computer. The app reaches it through the main API. */
export function resolveDevelopmentPhoto(url: string, apiOrigin: string): string {
  const file = localPhoto.exec(url)?.[1];
  return file ? `${apiOrigin}/places/catalog/dev-photos/${file}` : url;
}
