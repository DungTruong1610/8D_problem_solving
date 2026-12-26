import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button, cn, Input, Textarea } from '@cnma/react-ui';
import { Activity, BookOpen, Boxes, Cpu, FileText, Layers, Network, RefreshCw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { EIGHTD_ACTIVITIES } from '../../../../shared/ai-activities';
import {
    DataTable, Empty, ErrorState, Field, Loading, Modal, ModeBadge, Notice, PageHeader, Section, Select, Tabs,
} from '@/components/ui';
import { AI, callAction, callFunction, errorMessage, http, list, odataString } from '@/lib/api';
import { deniedReason, useAuth } from '@/lib/auth';
import { parseJson } from '@/lib/format';
import { STEP_TITLE } from '@/lib/labels';
import { useIntegrationStatus } from '@/lib/queries';

/** Writes of this page share one pattern: run, say so, reload the list. */
function useAdminWrite<T>(key: string, run: (input: T) => Promise<unknown>, success = 'Đã lưu cấu hình.') {
    const client = useQueryClient();
    return useMutation({
        mutationFn: run,
        onSuccess: () => {
            toast.success(success);
            void client.invalidateQueries({ queryKey: ['ai', key] });
        },
        onError: (e) => toast.error(errorMessage(e)),
    });
}

const useAiList = <T,>(key: string, path: string, orderby: string) =>
    useQuery({ queryKey: ['ai', key], queryFn: async () => (await list<T>(`${AI}/${path}`, { orderby, top: 500 })).rows });

function Status() {
    const status = useIntegrationStatus();
    return (
        <Section
            icon={Activity}
            title="Trạng thái dịch vụ AI"
            description="Khóa truy cập chỉ nằm trên máy chủ. MOCK là dữ liệu giả lập, không phải kết quả của dịch vụ thật."
            actions={<Button type="button" variant="outline" size="sm" onClick={() => void status.refetch()}><RefreshCw className="h-4 w-4" aria-hidden /> Kiểm tra lại</Button>}
        >
            {status.isLoading ? <Loading /> : status.isError ? <ErrorState error={status.error} /> : (
                <ul className="grid gap-3 sm:grid-cols-2">
                    {status.data?.services.map((s) => (
                        <li key={s.id} className="rounded-xl border border-border p-4 text-sm">
                            <div className="flex items-center justify-between gap-2"><strong>{s.name}</strong><ModeBadge mode={s.mode} /></div>
                            <p className="mt-1 break-words text-muted-foreground">{s.detail}</p>
                        </li>
                    ))}
                </ul>
            )}
        </Section>
    );
}

// ── Models ──────────────────────────────────────────────────────────────────
interface Model { ID: string; modelId: string; provider: string | null; displayName: string | null; active: boolean }
interface AiSettings { model?: string; models?: Record<string, string>; [key: string]: unknown }

const ACTIVITY_LABEL: Record<string, string> = {
    parseData: 'Đọc dữ liệu đầu vào', analyzeDefect: 'Phân tích sự cố', analyzeIncident: 'Phân tích sự cố',
    draftContent: 'Soạn nội dung', reviewQuality: 'Rà soát chất lượng', evaluateQuality: 'Đánh giá chất lượng báo cáo',
};

function Models() {
    const models = useAiList<Model>('models', 'AIModels', 'provider asc,modelId asc');
    const config = useQuery({
        queryKey: ['ai', 'config'],
        queryFn: async () => parseJson<AiSettings>(await callFunction<unknown>('getGlobalAiConfig', {}, AI), {}),
    });
    const [draft, setDraft] = useState<AiSettings | null>(null);
    const current = draft ?? config.data ?? {};
    const toggle = useAdminWrite<Model>('models', (m) => http.patch(`${AI}/AIModels('${m.ID}')`, { active: !m.active }));
    const sync = useAdminWrite<void>('models', async () => {
        const report = await callAction<{ error?: string } | null>('syncModels', {}, AI);
        if (report?.error) throw new Error(report.error);
    }, 'Đã đồng bộ danh mục model.');
    const save = useAdminWrite<AiSettings>('config', async (next) => {
        await callAction('updateGlobalAiConfig', { aiAgentConfig: JSON.stringify(next) }, AI);
        setDraft(null);
    });

    const active = (models.data ?? []).filter((m) => m.active).map((m): [string, string] => [m.modelId, m.displayName || m.modelId]);
    const withCurrent = (value?: string): [string, string][] => (value && !active.some(([id]) => id === value) ? [...active, [value, value]] : active);

    return (
        <div className="space-y-4">
            <Section title="Model cho từng tác vụ" icon={Cpu}>
                {config.isLoading ? <Loading /> : config.isError ? <ErrorState error={config.error} /> : (
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Model mặc định">
                            <Select value={current.model ?? ''} placeholder="Theo cấu hình máy chủ" options={withCurrent(current.model)} onChange={(e) => setDraft({ ...current, model: e.target.value || undefined })} />
                        </Field>
                        {EIGHTD_ACTIVITIES.map((a) => (
                            <Field key={a.key} label={ACTIVITY_LABEL[a.key] ?? a.key}>
                                <Select
                                    value={current.models?.[a.key] ?? ''}
                                    placeholder="Dùng model mặc định"
                                    options={withCurrent(current.models?.[a.key])}
                                    onChange={(e) => {
                                        const next = { ...current.models };
                                        if (e.target.value) next[a.key] = e.target.value;
                                        else delete next[a.key];
                                        setDraft({ ...current, models: next });
                                    }}
                                />
                            </Field>
                        ))}
                        <div className="flex justify-end gap-2 sm:col-span-2">
                            <Button type="button" variant="outline" disabled={!draft} onClick={() => setDraft(null)}>Hoàn tác</Button>
                            <Button type="button" disabled={!draft || save.isPending} onClick={() => draft && save.mutate(draft)}>Lưu</Button>
                        </div>
                    </div>
                )}
            </Section>
            <Section
                icon={Boxes}
                title="Danh mục model"
                actions={<Button type="button" variant="outline" size="sm" disabled={sync.isPending} onClick={() => sync.mutate()}><RefreshCw className="h-4 w-4" aria-hidden /> Đồng bộ</Button>}
            >
                {models.isLoading ? <Loading /> : models.isError ? <ErrorState error={models.error} /> : (
                    <DataTable
                        caption="Danh mục model"
                        rows={models.data ?? []}
                        rowKey={(m) => m.ID}
                        empty={<Empty title="Chưa có model" hint="Bấm “Đồng bộ” để nạp từ nhà cung cấp đã cấu hình trên máy chủ." />}
                        columns={[
                            { header: 'Model', render: (m) => m.displayName || m.modelId },
                            { header: 'Nhà cung cấp', render: (m) => m.provider || '—' },
                            {
                                header: 'Được dùng',
                                render: (m) => (
                                    <label className="inline-flex items-center gap-2">
                                        <input type="checkbox" checked={m.active} disabled={toggle.isPending} onChange={() => toggle.mutate(m)} />
                                        <span>{m.active ? 'Đang bật' : 'Đang tắt'}</span>
                                        <span className="sr-only"> {m.modelId}</span>
                                    </label>
                                ),
                            },
                        ]}
                    />
                )}
            </Section>
        </div>
    );
}

// ── Retrieval profiles ──────────────────────────────────────────────────────
interface Profile { profileKey: string; label: string; description: string | null; minScore: number; topN: number }
interface Criterion {
    profile_profileKey: string; criterionKey: string; label: string; sourceField: string; matchType: string;
    weight: number; fallbackWeight: number | null; enabled: boolean; sortOrder: number | null;
}
interface Binding { stepCode: string; profile_profileKey: string }

const SOURCE_FIELDS: Record<string, string> = {
    departmentId: 'Khoa/phòng', equipmentId: 'Thiết bị', equipmentClass: 'Loại thiết bị', incidentTypeCode: 'Loại sự cố',
    incidentKeywords: 'Từ khóa loại sự cố', searchKeywords: 'Từ khóa mô tả', rootCauseCategory: 'Nhóm nguyên nhân gốc', riskId: 'Mục sổ rủi ro',
};
const MATCH: Record<string, string> = { exact: 'Trùng khớp', keyword: 'Trùng từ khóa', family: 'Cùng nhóm', cosine: 'Tương đồng ngữ nghĩa' };

const criterionUrl = (c: Criterion) =>
    `${AI}/ProfileCriteria(profile_profileKey=${odataString(c.profile_profileKey)},criterionKey=${odataString(c.criterionKey)})`;

function NumberCell({ value, label: name, onSave }: { value: number | null; label: string; onSave: (n: number) => void }) {
    return (
        <Input
            key={value ?? ''}
            type="number"
            min={0}
            aria-label={name}
            className="w-20"
            defaultValue={value ?? ''}
            onBlur={(e) => {
                const next = Number(e.target.value);
                if (e.target.value !== '' && Number.isFinite(next) && next >= 0 && next !== Number(value)) onSave(next);
            }}
        />
    );
}

function Retrieval() {
    const profiles = useAiList<Profile>('profiles', 'RetrievalProfiles', 'sortOrder');
    const criteria = useAiList<Criterion>('criteria', 'ProfileCriteria', 'sortOrder');
    const bindings = useAiList<Binding>('bindings', 'StepRetrievalBindings', 'stepCode');
    const [key, setKey] = useState('');
    const [newField, setNewField] = useState('');
    const [removing, setRemoving] = useState<Criterion | null>(null);
    const profile = profiles.data?.find((p) => p.profileKey === key) ?? profiles.data?.[0];
    const rows = (criteria.data ?? []).filter((c) => c.profile_profileKey === profile?.profileKey);

    const patchProfile = useAdminWrite<Partial<Profile>>('profiles', (change) => http.patch(`${AI}/RetrievalProfiles(profileKey=${odataString(profile!.profileKey)})`, change));
    const patch = useAdminWrite<[Criterion, Partial<Criterion>]>('criteria', ([c, change]) => http.patch(criterionUrl(c), change));
    const add = useAdminWrite<string>('criteria', async (field) => {
        await http.post(`${AI}/ProfileCriteria`, {
            profile_profileKey: profile!.profileKey, criterionKey: field, label: SOURCE_FIELDS[field], sourceField: field,
            matchType: /keywords/i.test(field) ? 'keyword' : 'exact', weight: 1, enabled: true, sortOrder: rows.length * 10 + 10,
        });
        setNewField('');
    });
    const remove = useAdminWrite<Criterion>('criteria', (c) => http.delete(criterionUrl(c)), 'Đã xóa tiêu chí.');
    const bind = useAdminWrite<Binding>('bindings', (b) => http.patch(`${AI}/StepRetrievalBindings(stepCode=${odataString(b.stepCode)})`, { profile_profileKey: b.profile_profileKey }));

    if (profiles.isLoading || criteria.isLoading || bindings.isLoading) return <Loading />;
    if (profiles.isError || criteria.isError || bindings.isError) return <ErrorState error={profiles.error ?? criteria.error ?? bindings.error} />;
    if (!profile) return <Empty title="Chưa có bộ tiêu chí" />;

    return (
        <div className="space-y-4">
            <Section icon={Network} title="Bộ tiêu chí tìm sự cố tương tự" description={profile.description ?? undefined}>
                <div className="mb-3 flex flex-wrap items-end gap-3">
                    <Field label="Bộ tiêu chí" className="w-full sm:w-64">
                        <Select value={profile.profileKey} options={(profiles.data ?? []).map((p) => [p.profileKey, p.label])} onChange={(e) => setKey(e.target.value)} />
                    </Field>
                    <div className="text-sm"><span className="mb-1 block font-medium">Điểm tối thiểu</span><NumberCell label="Điểm tối thiểu" value={profile.minScore} onSave={(n) => patchProfile.mutate({ minScore: n })} /></div>
                    <div className="text-sm"><span className="mb-1 block font-medium">Số tiền lệ tối đa</span><NumberCell label="Số tiền lệ tối đa" value={profile.topN} onSave={(n) => patchProfile.mutate({ topN: Math.round(n) })} /></div>
                </div>
                <DataTable
                    caption="Tiêu chí chấm điểm"
                    rows={rows}
                    rowKey={(c) => c.criterionKey}
                    empty={<Empty title="Bộ này chưa có tiêu chí" />}
                    columns={[
                        { header: 'Tiêu chí', render: (c) => <>{c.label}<span className="block text-xs text-muted-foreground">{SOURCE_FIELDS[c.sourceField] ?? c.sourceField} · {MATCH[c.matchType] ?? c.matchType}</span></> },
                        { header: 'Trọng số', render: (c) => <NumberCell label={`Trọng số ${c.label}`} value={c.weight} onSave={(n) => patch.mutate([c, { weight: Math.round(n) }])} /> },
                        { header: 'Trọng số dự phòng', render: (c) => (c.fallbackWeight === null ? '—' : <NumberCell label={`Trọng số dự phòng ${c.label}`} value={c.fallbackWeight} onSave={(n) => patch.mutate([c, { fallbackWeight: Math.round(n) }])} />) },
                        {
                            header: 'Bật',
                            render: (c) => <input type="checkbox" aria-label={`Bật ${c.label}`} checked={c.enabled} onChange={() => patch.mutate([c, { enabled: !c.enabled }])} />,
                        },
                        { header: 'Xóa', render: (c) => <Button type="button" variant="ghost" size="icon" aria-label={`Xóa ${c.label}`} onClick={() => setRemoving(c)}><Trash2 className="h-4 w-4" aria-hidden /></Button> },
                    ]}
                />
                <div className="mt-3 flex flex-wrap items-end gap-2">
                    <Field label="Thêm tiêu chí theo trường" className="w-full sm:w-64">
                        <Select value={newField} placeholder="Chọn trường…" options={Object.entries(SOURCE_FIELDS).filter(([f]) => !rows.some((c) => c.criterionKey === f))} onChange={(e) => setNewField(e.target.value)} />
                    </Field>
                    <Button type="button" variant="outline" disabled={!newField || add.isPending} onClick={() => add.mutate(newField)}>Thêm</Button>
                </div>
            </Section>
            <Section title="Bước 8D dùng bộ tiêu chí nào" icon={Layers}>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {(bindings.data ?? []).map((b) => (
                        <Field key={b.stepCode} label={`${b.stepCode} · ${STEP_TITLE[b.stepCode] ?? ''}`}>
                            <Select value={b.profile_profileKey} options={(profiles.data ?? []).map((p) => [p.profileKey, p.label])} onChange={(e) => bind.mutate({ stepCode: b.stepCode, profile_profileKey: e.target.value })} />
                        </Field>
                    ))}
                </div>
            </Section>
            <Modal
                open={Boolean(removing)}
                onClose={() => setRemoving(null)}
                title="Xóa tiêu chí?"
                description={removing?.label}
                footer={
                    <>
                        <Button type="button" variant="outline" onClick={() => setRemoving(null)}>Hủy</Button>
                        <Button type="button" variant="destructive" onClick={() => { if (removing) remove.mutate(removing); setRemoving(null); }}>Xóa</Button>
                    </>
                }
            >
                <p className="text-sm">Việc tìm sự cố tương tự sẽ không còn tính tiêu chí này.</p>
            </Modal>
        </div>
    );
}

// ── Step prompts ────────────────────────────────────────────────────────────
interface Prompt { stepCode: string; systemPrompt: string | null; userTemplate: string | null; constraintsJson: string | null; enabled: boolean; version: number }

function PromptForm({ prompt }: { prompt: Prompt }) {
    const [draft, setDraft] = useState(prompt);
    const [confirmReset, setConfirmReset] = useState(false);
    const save = useAdminWrite<void>('prompts', () => http.patch(`${AI}/StepPrompts(stepCode=${odataString(prompt.stepCode)})`, {
        systemPrompt: draft.systemPrompt, userTemplate: draft.userTemplate, constraintsJson: draft.constraintsJson, enabled: draft.enabled,
    }));
    const reset = useAdminWrite<void>('prompts', () => callAction('resetRetrievalConfig', { scope: `prompt:${prompt.stepCode}` }, AI), 'Đã khôi phục mặc định.');
    let badJson = '';
    if (draft.constraintsJson?.trim()) {
        try {
            JSON.parse(draft.constraintsJson);
        } catch {
            badJson = 'JSON không hợp lệ.';
        }
    }
    const text = (key: 'systemPrompt' | 'userTemplate' | 'constraintsJson', name: string, hint: string, rows: number, error?: string) => (
        <Field label={name} hint={hint} error={error}>
            <Textarea rows={rows} className="font-mono text-xs" spellCheck={false} value={draft[key] ?? ''} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
        </Field>
    );
    return (
        <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />
                Dùng cấu hình này (tắt thì dùng mặc định trong hệ thống) · phiên bản {prompt.version}
            </label>
            {text('systemPrompt', 'Vai trò và quy tắc', 'Để trống để dùng mặc định. Không cho phép chẩn đoán, kê đơn hay kết luận thiết bị an toàn.', 8)}
            {text('userTemplate', 'Khung nội dung gửi kèm', 'Giữ nguyên các chỗ giữ chỗ {{caseContext}}, {{precedents}}, {{candidates}}.', 6)}
            {text('constraintsJson', 'Ràng buộc kiểm tra (JSON)', 'Nâng cao.', 6, badJson || undefined)}
            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setConfirmReset(true)}>Khôi phục mặc định</Button>
                <Button type="button" disabled={Boolean(badJson) || save.isPending} onClick={() => save.mutate()}>Lưu prompt</Button>
            </div>
            <Modal
                open={confirmReset}
                onClose={() => setConfirmReset(false)}
                title={`Khôi phục mặc định cho ${prompt.stepCode}?`}
                footer={
                    <>
                        <Button type="button" variant="outline" onClick={() => setConfirmReset(false)}>Hủy</Button>
                        <Button type="button" variant="destructive" onClick={() => { setConfirmReset(false); reset.mutate(); }}>Khôi phục</Button>
                    </>
                }
            >
                <p className="text-sm">Nội dung đã chỉnh sửa của bước này sẽ bị thay thế.</p>
            </Modal>
        </div>
    );
}

function Prompts() {
    const prompts = useAiList<Prompt>('prompts', 'StepPrompts', 'stepCode');
    const [step, setStep] = useState('D1');
    const current = prompts.data?.find((p) => p.stepCode === step);
    return (
        <Section title="Quy tắc và prompt từng bước 8D" icon={FileText}>
            {prompts.isLoading ? <Loading /> : prompts.isError ? <ErrorState error={prompts.error} /> : (
                <div className="space-y-3">
                    <div role="group" aria-label="Chọn bước" className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8">
                        {(prompts.data ?? []).map((p) => (
                            <button
                                key={p.stepCode}
                                type="button"
                                aria-pressed={step === p.stepCode}
                                onClick={() => setStep(p.stepCode)}
                                className={cn('cursor-pointer rounded-xl border p-3 text-center', step === p.stepCode ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'border-border bg-card hover:bg-accent')}
                            >
                                <span className="block font-mono text-sm font-bold">{p.stepCode}</span>
                                <span className="mt-0.5 block text-xs leading-tight font-semibold">{STEP_TITLE[p.stepCode] ?? ''}</span>
                            </button>
                        ))}
                    </div>
                    {current ? <PromptForm key={`${current.stepCode}-${current.version}`} prompt={current} /> : <Empty title="Chưa có cấu hình cho bước này" />}
                </div>
            )}
        </Section>
    );
}

const CHAIN: [text: string, hint: string, ai: boolean][] = [
    ['Ghi nhận sự cố', 'Người báo nhập, hoặc xác nhận từng trường đọc từ phiếu và giọng nói', false],
    ['Mở hồ sơ 8D', 'Người điều tra quyết định; mỗi sự cố có tối đa một hồ sơ', false],
    ['Tìm tiền lệ', 'Chấm điểm theo bộ tiêu chí ở tab Tìm tương tự', true],
    ['Soạn D1–D8', 'Model và prompt cấu hình ở trang này', true],
    ['Kiểm tra độc lập', 'AI Referee phân tích lại mà không xem kết luận đã ghi', true],
    ['Duyệt và đóng', 'Người có thẩm quyền quyết định', false],
];

function Chain() {
    return (
        <section data-tour="ai-chain" className="mb-5 space-y-2 rounded-xl border border-border/80 bg-muted/30 p-4">
            <h2 className="text-base font-semibold tracking-tight">AI tham gia ở đâu</h2>
            <ol className="flex flex-wrap items-center gap-2 text-sm">
                {CHAIN.map(([text, hint, ai], i) => (
                    <li key={text} className="flex items-center gap-2">
                        <span title={hint} className={cn('inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium', ai ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border bg-background text-muted-foreground')}>
                            <span className="font-mono text-xs">{i + 1}</span> {text}
                        </span>
                        {i < CHAIN.length - 1 && <span aria-hidden className="text-muted-foreground">→</span>}
                    </li>
                ))}
            </ol>
            <p className="max-w-4xl text-sm leading-relaxed text-muted-foreground">
                Ghi nhận sự cố không tự mở hồ sơ 8D. Mở hồ sơ từ <Link to="/incidents" className="underline underline-offset-2">danh sách sự cố</Link> hoặc
                nút Tạo báo cáo 8D. Trang này chỉ cấu hình các bước tô đỏ; AI không duyệt và không đóng hồ sơ.
            </p>
        </section>
    );
}

export default function AiConfigPage() {
    const { can } = useAuth();
    const [tab, setTab] = useState('status');
    const admin = can('configure');
    return (
        <>
            <PageHeader
                icon={SlidersHorizontal}
                title="Cấu hình AI"
                description="Dịch vụ, model, cách tìm sự cố tương tự và prompt từng bước."
                actions={<Button asChild variant="outline" size="sm"><Link to="/guide"><BookOpen className="h-4 w-4" aria-hidden /> Hướng dẫn</Link></Button>}
            />
            <Chain />
            {!admin ? (
                <div className="space-y-4">
                    <Notice>Model, tiêu chí tìm kiếm và prompt: {deniedReason('configure')}</Notice>
                    <Status />
                </div>
            ) : (
                <Tabs label="Nhóm cấu hình" className="max-w-4xl" value={tab} onChange={setTab} tabs={[['status', 'Trạng thái', Activity], ['models', 'Model', Boxes], ['retrieval', 'Tìm tương tự', Network], ['prompts', 'Prompt D1–D8', FileText]]}>
                    {tab === 'models' ? <Models /> : tab === 'retrieval' ? <Retrieval /> : tab === 'prompts' ? <Prompts /> : <Status />}
                </Tabs>
            )}
        </>
    );
}
