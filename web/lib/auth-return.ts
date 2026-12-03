export const GOOGLE_RETURN_PATH_KEY = "outcasts.google-return-path";

export function authReturnPath(
  next: string | string[] | null | undefined,
): string {
  if (
    typeof next !== "string" ||
    !next.startsWith("/") ||
    /[\\\s]/.test(next) ||
    next.startsWith("//")
  ) {
    return "/";
  }
  return next;
}
