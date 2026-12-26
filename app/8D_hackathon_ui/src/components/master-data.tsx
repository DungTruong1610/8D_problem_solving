import { type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '@cnma/react-ui';
import { ClipboardList, Database, FolderKanban, Wrench } from 'lucide-react';
import { PageHeader, TAB_STRIP, tabClass } from '@/components/ui';

const TABS = [
    { to: '/incidents', text: 'Sự cố', icon: ClipboardList },
    { to: '/equipment', text: 'Thiết bị & bảo trì', icon: Wrench },
    { to: '/library', text: 'Kho hồ sơ đã đóng', icon: FolderKanban },
];

/** Header and tab strip shared by the three record lists. Each tab is its own route. */
export function MasterDataHeader({ note, actions }: { note: string; actions?: ReactNode }) {
    return (
        <>
            <PageHeader
                icon={Database}
                title="Dữ liệu gốc"
                description="Sự cố để mở hồ sơ 8D, thiết bị kèm lịch sử kiểm tra, và kho hồ sơ đã đóng mà AI dùng làm tiền lệ."
                actions={actions}
            />
            <nav aria-label="Nhóm dữ liệu gốc" data-tour="master-tabs" className={cn(TAB_STRIP, 'mb-3 max-w-3xl')}>
                {TABS.map(({ to, text, icon: Icon }) => (
                    <NavLink key={to} to={to} className={({ isActive }) => tabClass(isActive)}>
                        <Icon className="h-4 w-4 shrink-0" aria-hidden /> {text}
                    </NavLink>
                ))}
            </nav>
            <p className="mb-5 max-w-3xl text-sm text-muted-foreground">{note}</p>
        </>
    );
}
