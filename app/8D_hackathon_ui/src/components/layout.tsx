import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, cn } from '@cnma/react-ui';
import {
    BookOpen, ChevronLeft, ChevronRight, ClipboardList, Database, Footprints, KeyRound, LayoutDashboard, LogOut, Menu, UsersRound, Workflow, X,
    type LucideIcon,
} from 'lucide-react';
import { AiPill } from '@/components/ui';
import { useWalkthrough } from '@/components/walkthrough';
import { useAuth, useMe } from '@/lib/auth';

interface NavEntry { to: string; key: string; icon: LucideIcon; tourId?: string; ownerOnly?: boolean; under?: string[] }

const NAV: NavEntry[] = [
    { to: '/8d', key: 'nav.investigations', icon: ClipboardList, tourId: 'nav-reports' },
    { to: '/incidents', key: 'nav.masterData', icon: Database, tourId: 'nav-master-data', under: ['/incidents', '/equipment', '/library'] },
    { to: '/dashboard', key: 'nav.dashboard', icon: LayoutDashboard, tourId: 'nav-dashboard' },
    { to: '/ai-config', key: 'nav.workflow', icon: Workflow, tourId: 'nav-ai-config' },
    { to: '/account', key: 'nav.account', icon: KeyRound, tourId: 'nav-account' },
    { to: '/users', key: 'nav.users', icon: UsersRound, ownerOnly: true },
    { to: '/guide', key: 'nav.guide', icon: BookOpen },
];

const itemClass = (collapsed: boolean, active = false) => cn(
    'flex w-full cursor-pointer items-center gap-2.5 rounded-lg py-1.5 text-left text-sm font-medium transition-colors duration-200',
    active ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-sm' : 'text-sidebar-foreground hover:bg-sidebar-accent',
    collapsed ? 'justify-center px-2' : 'px-3',
);

const initials = (name: string) => name.trim().split(/\s+/).slice(-2).map((word) => word[0]?.toUpperCase() ?? '').join('') || '?';

export function Layout() {
    const { t } = useTranslation();
    const { pathname } = useLocation();
    const { user, roleLabel, logout } = useAuth();
    const me = useMe().data;
    const tour = useWalkthrough();
    const [folded, setFolded] = useState(false);
    const [open, setOpen] = useState(false);
    const closeButton = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (open) closeButton.current?.focus();
    }, [open]);
    // The phone menu is always full width, and the tour points at the labels.
    const collapsed = folded && !open && !tour.active;
    const name = user?.trial ? `Dùng thử · ${roleLabel}` : user?.displayName ?? '';
    const isActive = (item: NavEntry) => (item.under ?? [item.to]).some((path) => pathname === path || pathname.startsWith(`${path}/`));

    return (
        <div className="flex h-dvh overflow-hidden bg-background font-sans">
            <a
                href="#main"
                onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}
                className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[60] focus:rounded-md focus:bg-card focus:px-3 focus:py-2"
            >
                Chuyển đến nội dung chính
            </a>
            {open && <div aria-hidden className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}
            <aside
                className={cn(
                    'fixed inset-y-0 left-0 z-50 w-72 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:relative lg:z-20 lg:flex',
                    open ? 'flex' : 'hidden',
                    collapsed ? 'lg:w-16' : 'lg:w-72',
                )}
                onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
            >
                <div className={cn('flex items-center', collapsed ? 'justify-center p-2 pt-4' : 'justify-between p-4')}>
                    <div className="flex min-w-0 items-center gap-3">
                        <img src="./logo.png" alt="" className={cn('shrink-0 object-contain drop-shadow-sm', collapsed ? 'h-12 w-12' : 'h-16 w-16')} />
                        {!collapsed && <span className="text-lg leading-tight font-bold tracking-tight text-sidebar-foreground">{t('app.title')}</span>}
                    </div>
                    <Button ref={closeButton} type="button" variant="ghost" size="icon" aria-label="Đóng menu" className="text-sidebar-foreground lg:hidden" onClick={() => setOpen(false)}>
                        <X className="h-5 w-5" aria-hidden />
                    </Button>
                </div>

                <nav aria-label="Điều hướng chính" className="flex-1 space-y-0.5 overflow-x-hidden overflow-y-auto px-3 py-4">
                    {NAV.filter((item) => !item.ownerOnly || user?.owner).map((item) => {
                        const active = isActive(item);
                        return (
                            <Link
                                key={item.to}
                                to={item.to}
                                data-tour={item.tourId}
                                aria-current={active ? 'page' : undefined}
                                aria-label={collapsed ? t(item.key) : undefined}
                                title={collapsed ? t(item.key) : undefined}
                                onClick={() => setOpen(false)}
                                className={itemClass(collapsed, active)}
                            >
                                <item.icon size={18} className="shrink-0" aria-hidden />
                                {!collapsed && <span className="truncate">{t(item.key)}</span>}
                            </Link>
                        );
                    })}
                    <button
                        type="button"
                        aria-label={collapsed ? t('nav.tour') : undefined}
                        title={collapsed ? t('nav.tour') : undefined}
                        onClick={() => { setOpen(false); tour.start(); }}
                        className={itemClass(collapsed)}
                    >
                        <Footprints size={18} className="shrink-0" aria-hidden />
                        {!collapsed && <span className="truncate">{t('nav.tour')}</span>}
                    </button>
                </nav>

                <div className={cn('mt-auto flex items-center gap-2 border-t border-sidebar-border p-3', collapsed && 'flex-col')}>
                    <Link
                        to="/account"
                        title="Tài khoản và khóa API"
                        aria-label={`Tài khoản: ${name}`}
                        onClick={() => setOpen(false)}
                        className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1.5 hover:bg-sidebar-accent"
                    >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sidebar-border bg-sidebar-accent text-xs font-bold text-sidebar-accent-foreground group-hover:border-primary">
                            {initials(user?.trial ? roleLabel : name)}
                        </span>
                        {!collapsed && (
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-sidebar-foreground">{name}</span>
                                {!user?.trial && <span className="block truncate text-xs text-muted-foreground" title={roleLabel}>{roleLabel}</span>}
                                {me && <span className="mt-0.5 block"><AiPill ai={me.ai} /></span>}
                            </span>
                        )}
                    </Link>
                    <Button type="button" variant="ghost" size="icon" aria-label={t('nav.logOut')} title={t('nav.logOut')} className="shrink-0 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground" onClick={logout}>
                        <LogOut size={16} aria-hidden />
                    </Button>
                </div>

                <button
                    type="button"
                    aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                    aria-expanded={!collapsed}
                    onClick={() => setFolded(!folded)}
                    className="absolute top-20 -right-3 hidden h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-sm hover:bg-sidebar-accent lg:flex"
                >
                    {collapsed ? <ChevronRight size={14} aria-hidden /> : <ChevronLeft size={14} aria-hidden />}
                </button>
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-2 border-b border-border bg-card p-4 lg:hidden">
                    <Button type="button" variant="ghost" size="icon" aria-label="Mở menu" aria-expanded={open} onClick={() => setOpen(true)}>
                        <Menu size={20} aria-hidden />
                    </Button>
                    <span className="text-lg font-bold text-foreground">{t('app.title')}</span>
                </div>
                <main id="main" tabIndex={-1} className="flex-1 overflow-x-hidden overflow-y-auto focus-visible:outline-none">
                    <div className="w-full min-w-0 p-4 sm:p-6 md:p-8">
                        <Outlet />
                    </div>
                </main>
            </div>
        </div>
    );
}
