/* eslint-disable react-refresh/only-export-components */
import { useId, useState, type KeyboardEvent, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, cn, Dialog, DialogContent, DialogDescription, DialogTitle, Textarea } from '@cnma/react-ui';
import { AlertTriangle, Inbox, Info, Loader2, Upload, X } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { INCIDENT_STATUS, label, REPORT_STATUS, SEVERITY } from '@/lib/labels';
import type { ServiceMode } from '@/lib/types';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'teal';

/** One status colour vocabulary for the whole product. */
const TONE: Record<Tone, string> = {
    neutral: 'border-border bg-muted text-muted-foreground',
    info: 'border-info/30 bg-info-bg text-info',
    success: 'border-success/30 bg-success-bg text-success',
    warning: 'border-warning/30 bg-warning-bg text-warning',
    danger: 'border-destructive/30 bg-error-bg text-destructive',
    teal: 'border-teal-700/30 bg-teal-50 text-teal-800',
};

export function Pill({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
    return (
        <Badge variant="outline" className={cn('border font-semibold', TONE[tone], className)}>
            {children}
        </Badge>
    );
}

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

export function PageHeader({ title, description, actions, back }: {
    title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { to: string; label: string };
}) {
    return (
        <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-64">
                {back && (
                    <Link to={back.to} className="mb-1 inline-block text-sm font-medium text-primary hover:underline">
                        ← {back.label}
                    </Link>
                )}
                <h1 className="text-2xl font-bold tracking-tight break-words text-foreground">{title}</h1>
                {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}

export function Section({ title, description, actions, children, className }: {
    title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string;
}) {
    return (
        <section className={cn('min-w-0 rounded-lg border border-border bg-card', className)}>
            {(title || actions) && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                    <div className="min-w-0">
                        <h2 className="text-base font-semibold text-foreground">{title}</h2>
                        {description && <p className="text-sm text-muted-foreground">{description}</p>}
                    </div>
                    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
                </div>
            )}
            <div className="p-4">{children}</div>
        </section>
    );
}

/** Label/value grid. Missing values are shown as missing, never as a default. */
export function Facts({ items, className }: { items: [string, ReactNode][]; className?: string }) {
    return (
        <dl className={cn('grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3', className)}>
            {items.map(([name, value]) => (
                <div key={name} className="min-w-0">
                    <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{name}</dt>
                    <dd className="mt-0.5 text-sm break-words text-foreground">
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

export function Notice({ tone = 'info', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
    const Icon = tone === 'warning' || tone === 'danger' ? AlertTriangle : Info;
    return (
        <div role={tone === 'danger' ? 'alert' : undefined} className={cn('flex gap-2 rounded-lg border p-3 text-sm', TONE[tone], className)}>
            <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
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
                'inline-flex max-w-full items-center gap-2 rounded-lg border border-input bg-card px-3 py-2 text-sm font-medium focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary',
                disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-primary',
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
                    'flex max-h-[92dvh] flex-col gap-0 bg-card p-0 [&>button]:hidden',
                    wide ? 'sm:max-w-4xl' : 'sm:max-w-lg',
                )}
            >
                <div className="flex items-start justify-between gap-3 border-b border-border p-4">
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
                <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
                {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border p-4">{footer}</div>}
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

/** A table from `md` up, stacked cards below it, so a phone never scrolls sideways. */
export function DataTable<T>({ columns, rows, rowKey, href, caption, empty }: {
    columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; href?: (row: T) => string; caption: string; empty?: ReactNode;
}) {
    if (!rows.length) return <>{empty ?? <Empty title="Chưa có dữ liệu" />}</>;
    const first = (row: T) =>
        href ? (
            <Link to={href(row)} className="font-semibold text-primary underline-offset-2 hover:underline">
                {columns[0].render(row)}
            </Link>
        ) : (
            columns[0].render(row)
        );
    return (
        <>
            <div className="hidden overflow-x-auto md:block">
                {/* Wide tables scroll inside their card instead of squeezing text to one word a line. */}
                <table className={cn('w-full text-left text-sm', columns.length > 5 && 'min-w-[52rem]')}>
                    <caption className="sr-only">{caption}</caption>
                    <thead className="border-b border-border bg-muted/60">
                        <tr>
                            {columns.map((c) => (
                                <th key={c.header} scope="col" className={cn('px-2 py-2 font-semibold whitespace-nowrap text-muted-foreground', c.className)}>
                                    {c.header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {rows.map((row) => (
                            <tr key={rowKey(row)} className="hover:bg-muted/40">
                                {columns.map((c, i) => (
                                    <td key={c.header} className={cn('px-2 py-2.5 align-top', c.className)}>
                                        {i === 0 ? first(row) : c.render(row)}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <ul className="divide-y divide-border md:hidden" aria-label={caption}>
                {rows.map((row) => (
                    <li key={rowKey(row)} className="py-3">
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

/** Wrapping tab list (never clipped), arrow keys move between tabs. */
export function Tabs({ tabs, value, onChange, label: name, children }: {
    tabs: [string, ReactNode][]; value: string; onChange: (id: string) => void; label: string; children: ReactNode;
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
            <div role="tablist" aria-label={name} onKeyDown={onKey} className="mb-4 flex flex-wrap gap-x-1 border-b border-border">
                {tabs.map(([tab, text]) => (
                    <button
                        key={tab}
                        id={`${id}-${tab}`}
                        type="button"
                        role="tab"
                        aria-selected={tab === value}
                        aria-controls={`${id}-panel`}
                        tabIndex={tab === value ? 0 : -1}
                        onClick={() => onChange(tab)}
                        className={cn(
                            '-mb-px cursor-pointer border-b-2 px-3 py-2 text-sm font-medium',
                            tab === value ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {text}
                    </button>
                ))}
            </div>
            <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`}>{children}</div>
        </div>
    );
}
