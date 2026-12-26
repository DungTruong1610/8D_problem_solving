/** The signed-in session. Tab-scoped on purpose (sessionStorage): closing the tab signs out. */
const KEY = 'hc.session.v2';

export interface Session {
    /** Bearer = own account; Basic = a shared trial account. */
    scheme: 'Bearer' | 'Basic';
    token: string;
    /** The name the audit trail records. */
    id: string;
    displayName: string;
    roles: string[];
    trial: boolean;
    owner: boolean;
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
