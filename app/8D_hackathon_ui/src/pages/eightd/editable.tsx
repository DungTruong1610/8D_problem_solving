import { useState, type ReactNode } from 'react';
import { Button, Textarea } from '@cnma/react-ui';
import { Pencil, type LucideIcon } from 'lucide-react';
import { Field, IconTile } from '@/components/ui';

/**
 * A recorded text with an explicit edit → save step. With `lines` the value is a list,
 * one item per line.
 */
export function Editable({ label, icon, tint, value, editable, onSave, lines, empty = 'Chưa có thông tin.', busy }: {
    label: string;
    icon?: LucideIcon;
    tint?: string;
    value: string | string[];
    editable: boolean;
    onSave: (value: string & string[]) => void;
    lines?: boolean;
    empty?: ReactNode;
    busy?: boolean;
}) {
    const [draft, setDraft] = useState<string | null>(null);
    const items = Array.isArray(value) ? value : [];
    const text = Array.isArray(value) ? value.join('\n') : value;

    return (
        <div className="min-w-0 rounded-xl border border-border bg-card p-3.5 shadow-xs">
            <div className="mb-2 flex min-h-9 items-center justify-between gap-2 border-b border-border pb-1.5">
                <h4 className="flex min-w-0 items-center gap-2 text-sm font-bold">{icon && <IconTile icon={icon} className={tint} />} {label}</h4>
                {editable && draft === null && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(text)} aria-label={`Sửa ${label}`}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden /> Sửa
                    </Button>
                )}
            </div>
            {draft === null ? (
                !text ? <p className="text-sm text-muted-foreground">{empty}</p>
                    : lines ? <ul className="list-disc space-y-1 pl-5 text-sm break-words">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
                        : <p className="text-sm break-words whitespace-pre-wrap">{text}</p>
            ) : (
                <div className="space-y-2">
                    <Field label={lines ? 'Mỗi dòng một ý' : 'Nội dung'}>
                        <Textarea rows={4} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
                    </Field>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => setDraft(null)}>Hủy</Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                                const next = lines ? draft.split('\n').map((l) => l.trim()).filter(Boolean) : draft.trim();
                                onSave(next as string & string[]);
                                setDraft(null);
                            }}
                        >
                            Lưu
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
