/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { callFunction, UNAUTHORIZED_EVENT } from './api';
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

interface AuthValue {
    user: Session | null;
    roleLabel: string;
    can: (permission: Permission) => boolean;
    login: (id: string, password: string) => Promise<void>;
    logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<Session | null>(readSession);

    const value = useMemo<AuthValue>(() => {
        const roles = user?.roles ?? [];
        const admin = roles.some((r) => r.toLowerCase() === 'admin');
        const named = admin ? 'Admin' : roles.find((r) => r in ROLE_LABEL);
        const logout = () => {
            clearSession();
            queryClient.clear();
            setUser(null);
        };
        return {
            user,
            roleLabel: named ? ROLE_LABEL[named] : 'Chưa gán vai trò',
            can: (permission) => admin || (PERMISSIONS[permission] as readonly string[]).some((r) => roles.includes(r)),
            logout,
            login: async (id, password) => {
                const token = btoa(String.fromCharCode(...new TextEncoder().encode(`${id}:${password}`)));
                queryClient.clear();
                writeSession({ id, token, roles: [] });
                try {
                    const me = await callFunction<{ id: string; roles: string[] }>('getCurrentUser');
                    const session = { id: me.id, token, roles: me.roles ?? [] };
                    writeSession(session);
                    setUser(session);
                } catch (error) {
                    logout();
                    throw error;
                }
            },
        };
    }, [user]);

    useEffect(() => {
        window.addEventListener(UNAUTHORIZED_EVENT, value.logout);
        return () => window.removeEventListener(UNAUTHORIZED_EVENT, value.logout);
    }, [value]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
    const value = useContext(AuthContext);
    if (!value) throw new Error('useAuth must be used inside AuthProvider');
    return value;
}
