/**
 * Front ends that may call the API from a browser with credentials.
 * `CORS_ORIGINS` is a comma-separated list; a wildcard is not accepted.
 */
export const DEFAULT_ORIGINS = ['http://localhost:5554', 'http://127.0.0.1:5554'];

export function allowedOrigins(env: Record<string, string | undefined> = process.env): string[] {
    const listed = String(env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter((o) => o && o !== '*');
    return listed.length ? listed : DEFAULT_ORIGINS;
}
