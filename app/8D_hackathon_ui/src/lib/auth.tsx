/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AUTH, callAction, callFunction, UNAUTHORIZED_EVENT } from './api';
import { clearSession, readSession, writeSession, type Session } from './session';
import { queryClient } from '@/query-client';

/** UI hints only. The server enforces every one of these again. Admin may do everything. */
export const PERMISSIONS = {
    report: ['Reporter', 'Engineer', 'Quality'],
    investigate: ['Engineer', 'Quality'],
    work: ['Engineer', 'Quality', 'Manager'],
    review: ['Quality'],
    close: ['Manager'],
    resolveStop: ['Engineer', 'Quality', 'Manager'],
    verify: ['Engineer', 'Quality', 'Manager'],
    evidence: ['Engineer', 'Quality'],
    equipment: ['Engineer'],
    configure: ['Admin'],
} as const;
export type Permission = keyof typeof PERMISSIONS;

export const ROLE_LABEL: Record<string, string> = {
    Reporter: 'Người báo sự cố',
    Engineer: 'Kỹ sư thiết bị',
    Quality: 'Quản lý chất lượng',
    Manager: 'Lãnh đạo phê duyệt',
    Admin: 'Quản trị hệ thống',
};

export function deniedReason(permission: Permission): string {
    const roles: string[] = [...PERMISSIONS[permission], 'Admin'];
    return `Chỉ vai trò ${[...new Set(roles)].map((r) => ROLE_LABEL[r] ?? r).join(', ')} được thực hiện.`;
}

/** What the server says about the signed-in account. */
export interface Me {
    id: string;
    displayName: string;
    email: string | null;
    roles: string[];
    trial: boolean;
    owner: boolean;
    google: boolean;
    hasPassword: boolean;
    keyStorage: boolean;
    ai: { mode: 'mock' | 'user' | 'server' | 'error'; label: string; model: string | null };
}

interface AuthValue {
    user: Session | null;
    roleLabel: string;
    can: (permission: Permission) => boolean;
    /** A shared account of that role; always on the mock. */
    startTrial: (role: string) => Promise<void>;
    login: (email: string, password: string) => Promise<void>;
    register: (input: { email: string; password: string; displayName: string }) => Promise<void>;
    loginGoogle: (credential: string) => Promise<void>;
    logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);
const ME = { queryKey: ['me'], queryFn: () => callFunction<Me>('me', {}, AUTH) };
const ANONYMOUS = { id: '', displayName: '', roles: [], trial: false, owner: false };

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<Session | null>(readSession);
    // Roles change while someone is signed in, so the server's latest answer wins over the stored session.
    const latestRoles = useQuery({ ...ME, enabled: Boolean(user) }).data?.roles;

    const value = useMemo<AuthValue>(() => {
        const roles = latestRoles ?? user?.roles ?? [];
        const admin = roles.some((r) => r.toLowerCase() === 'admin');
        const named = roles.filter((r) => r in ROLE_LABEL).map((r) => ROLE_LABEL[r]);

        const forget = () => {
            clearSession();
            queryClient.clear();
            setUser(null);
        };
        const enter = async (scheme: Session['scheme'], token: string) => {
            queryClient.clear();
            writeSession({ ...ANONYMOUS, scheme, token });
            try {
                const me = await callFunction<Me>('me', {}, AUTH);
                const { id, displayName, trial, owner } = me;
                const session = { scheme, token, id, displayName, trial, owner, roles: me.roles };
                writeSession(session);
                queryClient.setQueryData(['me'], me);
                setUser(session);
            } catch (error) {
                forget();
                throw error;
            }
        };
        const withToken = async (action: string, body: Record<string, unknown>) =>
            enter('Bearer', (await callAction<{ token: string }>(action, body, AUTH)).token);

        return {
            user,
            roleLabel: admin ? ROLE_LABEL.Admin : named.join(', ') || 'Chưa gán vai trò',
            can: (permission) => admin || (PERMISSIONS[permission] as readonly string[]).some((r) => roles.includes(r)),
            startTrial: (role) => enter('Basic', btoa(`${role}:demo`)),
            login: (email, password) => withToken('login', { email, password }),
            register: (input) => withToken('register', input),
            loginGoogle: (credential) => withToken('loginGoogle', { credential }),
            logout: () => {
                // The page does not wait: signing out here must work even when the server is down.
                if (user?.scheme === 'Bearer') void callAction('logout', {}, AUTH).catch(() => undefined);
                forget();
            },
        };
    }, [user, latestRoles]);

    useEffect(() => {
        const expired = () => {
            clearSession();
            queryClient.clear();
            setUser(null);
        };
        window.addEventListener(UNAUTHORIZED_EVENT, expired);
        return () => window.removeEventListener(UNAUTHORIZED_EVENT, expired);
    }, []);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
    const value = useContext(AuthContext);
    if (!value) throw new Error('useAuth must be used inside AuthProvider');
    return value;
}

export const useMe = () => useQuery(ME);
