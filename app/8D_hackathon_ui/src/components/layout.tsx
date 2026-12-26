import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, cn } from '@cnma/react-ui';
import {
    BookOpen, ClipboardList, LayoutDashboard, Library, LogOut, Menu, Microscope, Settings2, TriangleAlert, UserRound, UsersRound, X,
} from 'lucide-react';
import { AiPill } from '@/components/ui';
import { useAuth, useMe } from '@/lib/auth';

const NAV = [
    { to: '/', key: 'nav.dashboard', icon: LayoutDashboard },
    { to: '/incidents', key: 'nav.incidents', icon: TriangleAlert },
    { to: '/8d', key: 'nav.investigations', icon: ClipboardList },
    { to: '/library', key: 'nav.library', icon: Library },
    { to: '/equipment', key: 'nav.equipment', icon: Microscope },
    { to: '/ai-config', key: 'nav.workflow', icon: Settings2 },
    { to: '/account', key: 'nav.account', icon: UserRound },
    { to: '/users', key: 'nav.users', icon: UsersRound, ownerOnly: true },
    { to: '/guide', key: 'nav.guide', icon: BookOpen },
] as const;

export function Layout() {
    const { t } = useTranslation();
    const { user, roleLabel, logout } = useAuth();
    const me = useMe().data;
    const [open, setOpen] = useState(false);
    const closeButton = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (open) closeButton.current?.focus();
    }, [open]);

    const brand = (
        <div className="flex min-w-0 items-center gap-2.5">
            <img src="./favicon.svg" alt="" className="h-9 w-9 shrink-0" />
            <span className="text-base leading-tight font-bold">{t('app.title')}</span>
        </div>
    );

    return (
        <div className="flex h-dvh overflow-hidden bg-background">
            <a
                href="#main"
                onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}
                className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2"
            >
                Chuyển đến nội dung chính
            </a>
            {open && <div aria-hidden className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
            <aside
                className={cn(
                    'fixed inset-y-0 left-0 z-40 w-60 flex-col bg-sidebar text-sidebar-foreground lg:static lg:flex',
                    open ? 'flex' : 'hidden',
                )}
                onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
            >
                <div className="flex items-center justify-between gap-2 p-4">
                    {brand}
                    <Button ref={closeButton} type="button" variant="ghost" size="icon" aria-label="Đóng menu" className="text-sidebar-foreground lg:hidden" onClick={() => setOpen(false)}>
                        <X className="h-5 w-5" aria-hidden />
                    </Button>
                </div>
                <nav aria-label="Điều hướng chính" className="flex-1 space-y-1 overflow-y-auto px-3">
                    {NAV.filter((item) => !('ownerOnly' in item) || user?.owner).map(({ to, key, icon: Icon }) => (
                        <NavLink
                            key={to}
                            to={to}
                            end={to === '/'}
                            onClick={() => setOpen(false)}
                            className={({ isActive }) =>
                                cn(
                                    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium',
                                    isActive ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'hover:bg-white/10',
                                )
                            }
                        >
                            <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden />
                            {t(key)}
                        </NavLink>
                    ))}
                </nav>
                <div className="flex items-center gap-2 border-t border-white/15 p-3">
                    <Link to="/account" title="Tài khoản và khóa API" className="min-w-0 flex-1 rounded-md" onClick={() => setOpen(false)}>
                        <p className="truncate text-sm font-semibold">{user?.trial ? 'Dùng thử' : user?.displayName}</p>
                        <p className="mb-1 truncate text-xs text-sidebar-foreground/75" title={roleLabel}>{roleLabel}</p>
                        {me && <AiPill ai={me.ai} />}
                    </Link>
                    <Button type="button" variant="ghost" size="icon" aria-label={t('nav.logOut')} title={t('nav.logOut')} className="text-sidebar-foreground" onClick={logout}>
                        <LogOut className="h-4 w-4" aria-hidden />
                    </Button>
                </div>
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-2 border-b border-border bg-card px-3 py-2 lg:hidden">
                    <Button type="button" variant="ghost" size="icon" aria-label="Mở menu" aria-expanded={open} onClick={() => setOpen(true)}>
                        <Menu className="h-5 w-5" aria-hidden />
                    </Button>
                    {brand}
                </div>
                <main id="main" tabIndex={-1} className="flex-1 overflow-x-hidden overflow-y-auto">
                    <div className="mx-auto w-full max-w-[1500px] p-4 sm:p-6">
                        <Outlet />
                    </div>
                </main>
            </div>
        </div>
    );
}
