export function logRequestPath(url: string): string {
  return url.replace(/^\/itineraries\/[^/?#]+/, '/itineraries/:token');
}
