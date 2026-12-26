/* eslint-disable react-refresh/only-export-components */
import { useId, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge, Button, cn, Dialog, DialogContent, DialogDescription, DialogTitle, Textarea } from '@cnma/react-ui';
import { AlertTriangle, ArrowLeft, ChevronRight, Inbox, Info, Loader2, Upload, X, type LucideIcon } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { INCIDENT_STATUS, label, REPORT_STATUS, SEVERITY } from '@/lib/labels';
import type { ServiceMode } from '@/lib/types';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/** One status colour vocabulary for the whole product. */
const TONE: Record<Tone, string> = {
    neutral: 'bg-muted text-muted-foreground',
    info: 'bg-info/10 text-info',
    success: 'bg-success/10 text-success',
    warning: 'bg-warning/10 text-warning',
    danger: 'bg-destructive/10 text-destructive',
};

export function Pill({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
    return (
        <Badge variant="outline" className={cn('rounded-full border-transparent px-2.5 py-0.5 font-semibold', TONE[tone], className)}>
            {children}
        </Badge>
    );
}

/** Where a value was recorded: the small red tag of the evidence screens. */
export const SourceTag = ({ children }: { children: ReactNode }) => (
    <span className="inline-block max-w-full rounded border border-primary/25 bg-primary/5 px-1.5 py-0.5 font-mono text-xs break-words text-primary">{children}</span>
);

/** Small square behind a title icon. */
export function IconTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
    return (
        <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary', className)}>
            <Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
    );
}

/** Record numbers are set in bold monospace everywhere. */
export const Code = ({ children, className }: { children: ReactNode; className?: string }) => (
    <span className={cn('font-mono text-sm font-semibold whitespace-nowrap', className)}>{children}</span>
);

const SEVERITY_TONE: Record<string, Tone> = { Low: 'neutral', Medium: 'info', High: 'warning', Critical: 'danger' };
export const SeverityPill = ({ value }: { value: string | null | undefined }) =>
    value ? <Pill tone={SEVERITY_TONE[value] ?? 'neutral'}>{label(SEVERITY, value)}</Pill> : <span>—</span>;

const STATUS_TONE: Record<string, Tone> = {
    Open: 'info', InProcess: 'warning', 'In Process': 'warning', Completed: 'success', Closed: 'success',
};
export const IncidentStatusPill = ({ value }: { value: string | null | undefined }) =>
    value ? <Pill tone={STATUS_TONE[value] ?? 'neutral'}>{label(INCIDENT_STATUS, value)}</Pill> : <span>—</span>;

const REPORT_TONE: Record<string, Tone> = { Analyzing: 'info', Analyzed: 'warning', Failed: 'danger', Closed: 'success' };
export const ReportStatusPill = ({ value }: { value: string }) => (
    <Pill tone={REPORT_TONE[value] ?? 'neutral'}>{label(REPORT_STATUS, value)}</Pill>
);

export function ModeBadge({ mode }: { mode: ServiceMode | undefined }) {
    if (!mode) return null;
    const tone: Tone = mode === 'live' ? 'success' : mode === 'mock' ? 'warning' : 'danger';
    return <Pill tone={tone}>{mode.toUpperCase()}</Pill>;
}

/** Which AI the signed-in account runs on. */
export function AiPill({ ai }: { ai: { mode: string; label: string } }) {
    if (ai.mode === 'mock') return <Pill tone="warning">AI: MOCK</Pill>;
    if (ai.mode === 'error') return <Pill tone="danger">AI: lỗi khóa</Pill>;
    return <Pill tone="success">AI: {ai.label}</Pill>;
}

export function PageHeader({ title, description, actions, back, icon: Icon }: {
    title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { to: string; label: string }; icon?: LucideIcon;
}) {
    return (
        <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
                {Icon && (
                    <span className="shrink-0 rounded-xl bg-primary/10 p-2.5 text-primary">
                        <Icon className="h-6 w-6" aria-hidden />
                    </span>
                )}
                <div className="min-w-0">
                    {back && (
                        <Link to={back.to} className="mb-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-foreground hover:text-primary">
                            <ArrowLeft className="h-4 w-4" aria-hidden /> {back.label}
                        </Link>
                    )}
                    <h1 className="text-xl font-bold break-words text-foreground">{title}</h1>
                    {description && <div className="mt-0.5 text-sm text-muted-foreground">{description}</div>}
                </div>
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}

/** Rounded card. `ai` tints it to mark a suggestion of the model; `flush` lets a table fill it. */
export function Section({ title, description, actions, children, className, icon, ai, flush }: {
    title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string;
    icon?: LucideIcon; ai?: boolean; flush?: boolean;
}) {
    return (
        <section
            className={cn(
                'min-w-0 rounded-xl border shadow-sm',
                ai ? 'border-primary/25 bg-primary/[0.04]' : 'border-border bg-card',
                flush && 'overflow-hidden border-2',
                className,
            )}
        >
            {(title || actions) && (
                <div className={cn('mx-4 mt-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3', ai ? 'border-primary/15' : 'border-border')}>
                    <div className="flex min-w-0 items-start gap-2">
                        {icon && <IconTile icon={icon} className={cn(ai && 'rounded-full')} />}
                        <div className="min-w-0">
                            <h2 className="text-base leading-6 font-semibold text-foreground">{title}</h2>
                            {description && <p className="text-sm text-muted-foreground">{description}</p>}
                        </div>
                    </div>
                    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
                </div>
            )}
            {flush ? children : <div className="p-4">{children}</div>}
        </section>
    );
}

/** Label/value grid. Missing values are shown as missing, never as a default. */
export function Facts({ items, className }: { items: [string, ReactNode][]; className?: string }) {
    return (
        <dl className={cn('grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3', className)}>
            {items.map(([name, value]) => (
                <div key={name} className="min-w-0">
                    <dt className="text-sm text-muted-foreground">{name}</dt>
                    <dd className="mt-0.5 text-sm font-medium break-words text-foreground">
                        {value === null || value === undefined || value === '' ? '—' : value}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

export function Loading({ text = 'Đang tải dữ liệu…' }: { text?: string }) {
    return (
        <div role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {text}
        </div>
    );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
    return (
        <Notice tone="danger">
            <p>{errorMessage(error)}</p>
            {retry && (
                <Button type="button" variant="outline" size="sm" className="mt-2" onClick={retry}>
                    Thử lại
                </Button>
            )}
        </Notice>
    );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
    return (
        <div className="flex flex-col items-center gap-2 p-8 text-center">
            <Inbox className="h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold text-foreground">{title}</p>
            {hint && <p className="max-w-md text-sm text-muted-foreground">{hint}</p>}
            {action}
        </div>
    );
}

const NOTICE: Record<Tone, [box: string, icon: string]> = {
    neutral: ['border-border/60 bg-muted/40', 'text-primary'],
    info: ['border-info/25 bg-info/5', 'text-info'],
    success: ['border-success/25 bg-success/5', 'text-success'],
    warning: ['border-warning/30 bg-warning/5', 'text-warning'],
    danger: ['border-destructive/30 bg-destructive/5', 'text-destructive'],
};

export function Notice({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
    const Icon = tone === 'warning' || tone === 'danger' ? AlertTriangle : Info;
    return (
        <div role={tone === 'danger' ? 'alert' : undefined} className={cn('flex gap-2.5 rounded-xl border px-4 py-3 text-sm text-foreground', NOTICE[tone][0], className)}>
            <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', NOTICE[tone][1])} aria-hidden />
            <div className="min-w-0 break-words">{children}</div>
        </div>
    );
}

export function Field({ label: name, required, hint, error, children, className }: {
    label: string; required?: boolean; hint?: string; error?: string; children: ReactNode; className?: string;
}) {
    return (
        <label className={cn('block min-w-0 text-sm', className)}>
            <span className="mb-1 block font-medium text-foreground">
                {name}
                {required && <span className="text-destructive"> *</span>}
            </span>
            {children}
            {hint && !error && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
            {error && <span role="alert" className="mt-1 block text-xs font-medium text-destructive">{error}</span>}
        </label>
    );
}

/** The native file input labels itself in the browser's language, so it is hidden behind our own. */
export function FileButton({ label: name, accept, onFile, disabled }: {
    label: string; accept: string; onFile: (file: File) => void; disabled?: boolean;
}) {
    return (
        <label
            className={cn(
                'inline-flex max-w-full items-center gap-2 rounded-xl border border-primary bg-card px-3 py-1.5 text-sm font-medium text-primary focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary',
                disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-primary/5',
            )}
        >
            <Upload className="h-4 w-4 shrink-0" aria-hidden />
            {name}
            <input
                type="file"
                accept={accept}
                disabled={disabled}
                className="sr-only"
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) onFile(file);
                }}
            />
        </label>
    );
}

export function Select({ options, placeholder, className, ...props }: SelectHTMLAttributes<HTMLSelectElement> & {
    /** Code → label, or [value, label] pairs when the order matters. */
    options: Record<string, string> | string[][]; placeholder?: string;
}) {
    const entries = Array.isArray(options) ? options : Object.entries(options);
    return (
        <select
            {...props}
            className={cn(
                'h-9 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 text-sm text-foreground disabled:bg-muted disabled:text-muted-foreground',
                className,
            )}
        >
            {placeholder !== undefined && <option value="">{placeholder}</option>}
            {entries.map(([value, text]) => (
                <option key={value} value={value}>{text}</option>
            ))}
        </select>
    );
}

export function Modal({ open, onClose, title, description, children, footer, wide }: {
    open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
            <DialogContent
                className={cn(
                    // The library's built-in close button carries an English label; ours replaces it.
                    'flex max-h-[92dvh] flex-col gap-0 rounded-xl bg-card p-0 [&>button]:hidden',
                    wide ? 'sm:max-w-4xl' : 'sm:max-w-lg',
                )}
            >
                <div className="flex items-start justify-between gap-3 p-6 pb-3">
                    <div className="min-w-0">
                        <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
                        <DialogDescription className={cn('mt-1 text-sm text-muted-foreground', !description && 'sr-only')}>
                            {description ?? title}
                        </DialogDescription>
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label="Đóng" onClick={onClose}>
                        <X className="h-4 w-4" aria-hidden />
                    </Button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-1 pb-6">{children}</div>
                {footer && <div className="flex flex-wrap justify-end gap-2 px-6 pb-6">{footer}</div>}
            </DialogContent>
        </Dialog>
    );
}

/** Confirmation that requires a written reason (reopen, request change, resolve a stop). */
export function ReasonModal({ open, onClose, title, description, confirmLabel, busy, onConfirm }: {
    open: boolean; onClose: () => void; title: string; description: string; confirmLabel: string; busy?: boolean;
    onConfirm: (reason: string) => void;
}) {
    const [reason, setReason] = useState('');
    const close = () => { setReason(''); onClose(); };
    return (
        <Modal
            open={open}
            onClose={close}
            title={title}
            description={description}
            footer={
                <>
                    <Button type="button" variant="outline" onClick={close}>Hủy</Button>
                    <Button type="button" disabled={busy || !reason.trim()} onClick={() => { onConfirm(reason.trim()); setReason(''); }}>
                        {confirmLabel}
                    </Button>
                </>
            }
        >
            <Field label="Lý do / căn cứ" required hint="Được lưu vào nhật ký, không sửa được sau khi ghi.">
                <Textarea rows={4} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
        </Modal>
    );
}

export interface Column<T> {
    header: string;
    render: (row: T) => ReactNode;
    className?: string;
}

/** A table from `md` up, stacked cards below it, so a phone never scrolls sideways. A row with `href` opens on click. */
export function DataTable<T>({ columns, rows, rowKey, href, caption, empty }: {
    columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; href?: (row: T) => string; caption: string; empty?: ReactNode;
}) {
    const navigate = useNavigate();
    if (!rows.length) return <>{empty ?? <Empty title="Chưa có dữ liệu" />}</>;
    const first = (row: T) =>
        href ? (
            <Link to={href(row)} className="font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline">
                {columns[0].render(row)}
            </Link>
        ) : (
            columns[0].render(row)
        );
    const open = (row: T) => (e: MouseEvent) => {
        // Links and controls inside the row keep their own click; selecting text is not a click.
        if (!href || (e.target as HTMLElement).closest('a,button,input,select,label') || window.getSelection()?.toString()) return;
        navigate(href(row));
    };
    return (
        <>
            <div className="hidden overflow-x-auto md:block">
                {/* Wide tables scroll inside their card instead of squeezing text to one word a line. */}
                <table className={cn('w-full text-left text-sm', columns.length > 5 && 'min-w-[56rem]')}>
                    <caption className="sr-only">{caption}</caption>
                    <thead className="border-b border-border bg-muted">
                        <tr>
                            {columns.map((c) => (
                                <th key={c.header} scope="col" className={cn('px-3 py-3 font-medium whitespace-nowrap text-foreground first:pl-4', c.className)}>
                                    {c.header}
                                </th>
                            ))}
                            {href && <th aria-hidden className="w-8" />}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {rows.map((row) => (
                            <tr key={rowKey(row)} className={cn('transition-colors hover:bg-muted/50', href && 'cursor-pointer')} onClick={open(row)}>
                                {columns.map((c, i) => (
                                    <td key={c.header} className={cn('px-3 py-3 align-middle first:pl-4', c.className)}>
                                        {i === 0 ? first(row) : c.render(row)}
                                    </td>
                                ))}
                                {href && <td aria-hidden className="pr-3 text-muted-foreground"><ChevronRight className="h-4 w-4" /></td>}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <ul className="divide-y divide-border md:hidden" aria-label={caption}>
                {rows.map((row) => (
                    <li key={rowKey(row)} className="px-4 py-3">
                        <div className="mb-1">{first(row)}</div>
                        <dl className="grid grid-cols-[minmax(6rem,35%)_1fr] gap-x-2 gap-y-1 text-sm">
                            {columns.slice(1).map((c) => (
                                <div key={c.header} className="contents">
                                    <dt className="text-muted-foreground">{c.header}</dt>
                                    <dd className="min-w-0 break-words">{c.render(row)}</dd>
                                </div>
                            ))}
                        </dl>
                    </li>
                ))}
            </ul>
        </>
    );
}

export const TAB_STRIP = 'mb-5 flex max-w-full flex-wrap gap-1 rounded-xl border border-border/80 bg-muted/60 p-1';
export const tabClass = (active: boolean) => cn(
    'inline-flex flex-auto cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors',
    active ? 'bg-background text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08),inset_0_-2px_0_var(--primary)]' : 'text-muted-foreground hover:text-foreground',
);

/** Segmented strip that wraps instead of being clipped; arrow keys move between tabs. */
export function Tabs({ tabs, value, onChange, label: name, children, className }: {
    tabs: [id: string, text: ReactNode, icon?: LucideIcon][]; value: string; onChange: (id: string) => void; label: string;
    children: ReactNode; className?: string;
}) {
    const id = useId();
    const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = tabs[(tabs.findIndex(([t]) => t === value) + step + tabs.length) % tabs.length][0];
        onChange(next);
        document.getElementById(`${id}-${next}`)?.focus();
    };
    return (
        <div>
            <div role="tablist" aria-label={name} onKeyDown={onKey} className={cn(TAB_STRIP, className)}>
                {tabs.map(([tab, text, Icon]) => (
                    <button
                        key={tab}
                        id={`${id}-${tab}`}
                        type="button"
                        role="tab"
                        aria-selected={tab === value}
                        aria-controls={`${id}-panel`}
                        tabIndex={tab === value ? 0 : -1}
                        onClick={() => onChange(tab)}
                        className={tabClass(tab === value)}
                    >
                        {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
                        {text}
                    </button>
                ))}
            </div>
            <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`}>{children}</div>
        </div>
    );
}
