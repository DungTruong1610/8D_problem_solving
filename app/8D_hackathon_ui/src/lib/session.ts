/** Basic-auth session of a mocked demo user. Tab-scoped on purpose (sessionStorage). */
const KEY = 'hc.session';

export interface Session {
    id: string;
    token: string;
    roles: string[];
}

export function readSession(): Session | null {
    try {
        const raw = sessionStorage.getItem(KEY);
        return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
        return null;
    }
}

export function writeSession(session: Session): void {
    sessionStorage.setItem(KEY, JSON.stringify(session));
}

export function clearSession(): void {
    sessionStorage.removeItem(KEY);
}
