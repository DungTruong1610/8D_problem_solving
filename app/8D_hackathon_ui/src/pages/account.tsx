import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button, Input } from '@cnma/react-ui';
import { Cpu, KeyRound, Plus, Trash2, UserRound } from 'lucide-react';
import { AiPill, Empty, ErrorState, Facts, Field, Loading, Modal, Notice, PageHeader, Pill, Section, Select } from '@/components/ui';
import { AUTH, callAction, callFunction, errorMessage } from '@/lib/api';
import { ROLE_LABEL, useMe, type Me } from '@/lib/auth';
import type { AiProvider, ApiKey, AuthConfig } from '@/lib/types';

const AI_TEXT: Record<Me['ai']['mode'], string> = {
    mock: 'Bản nháp 8D được sinh bằng luật, không gọi mô hình AI nào.',
    user: 'Mọi lượt phân tích của bạn gọi nhà cung cấp này bằng khóa của bạn, và bạn trả phí cho nhà cung cấp đó.',
    server: 'Tài khoản quản trị dùng khóa trả phí trong tệp .env của máy chủ.',
    error: 'Chưa dùng được khóa đang bật:',
};

function KeyForm({ editing, providers, onClose }: { editing: ApiKey | null; providers: AiProvider[]; onClose: () => void }) {
    const client = useQueryClient();
    const [form, setForm] = useState({
        provider: editing?.provider ?? 'deepseek', baseUrl: editing?.baseUrl ?? '', apiKey: '',
        model: editing?.model ?? providers.find((p) => p.id === 'deepseek')?.model ?? '',
    });
    const [models, setModels] = useState<string[]>([]);
    const provider = providers.find((p) => p.id === form.provider);
    const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
    const body = { ...form, id: editing?.id ?? '' };

    const load = useMutation({
        mutationFn: () => callAction<{ models: string[] }>('listModels', { id: body.id, provider: body.provider, apiKey: body.apiKey, baseUrl: body.baseUrl }, AUTH),
        onSuccess: (answer) => {
            setModels(answer.models);
            if (!answer.models.length) toast.warning('Nhà cung cấp không trả về mô hình nào. Hãy nhập tên mô hình bằng tay.');
            else if (!answer.models.includes(form.model)) set({ model: '' });
        },
    });
    const save = useMutation({
        mutationFn: () => callAction<ApiKey[]>('saveApiKey', body, AUTH),
        onSuccess: (keys) => {
            client.setQueryData(['api-keys'], keys);
            void client.invalidateQueries({ queryKey: ['me'] });
            void client.invalidateQueries({ queryKey: ['integration'] });
            toast.success('Khóa dùng được và đã bật. Từ giờ phân tích sẽ gọi AI thật.');
            onClose();
        },
    });
    const error = save.error ?? load.error;
    const busy = save.isPending || load.isPending;
    const hasKey = Boolean(form.apiKey.trim() || editing);

    return (
        <Modal
            open
            onClose={busy ? () => undefined : onClose}
            title={editing ? `Sửa khóa ${editing.providerLabel} ••••${editing.last4}` : 'Gắn khóa API'}
            description="Khóa được mã hóa trên máy chủ và không hiện lại. Trước khi lưu, máy chủ gọi thử một câu rất ngắn."
            footer={
                <>
                    <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Hủy</Button>
                    <Button type="submit" form="key-form" disabled={busy || !hasKey || !form.model.trim()}>
                        {save.isPending ? 'Đang gọi thử…' : 'Gọi thử và lưu'}
                    </Button>
                </>
            }
        >
            <form
                id="key-form"
                className="space-y-3"
                onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy && hasKey && form.model.trim()) save.mutate(); }}
            >
                {!editing && (
                    <Field label="Nhà cung cấp" required hint={provider?.note}>
                        <Select
                            value={form.provider}
                            options={providers.map((p) => [p.id, p.label])}
                            onChange={(e) => {
                                setModels([]);
                                load.reset();
                                save.reset();
                                set({ provider: e.target.value, model: providers.find((p) => p.id === e.target.value)?.model ?? '' });
                            }}
                        />
                    </Field>
                )}
                {provider?.keyPage && (
                    <p className="text-sm">
                        <a href={provider.keyPage} target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-2 hover:underline">
                            Lấy khóa tại trang của {provider.label}
                        </a>
                    </p>
                )}
                {provider?.custom && !editing && (
                    <Field label="Địa chỉ dịch vụ" required hint="Phần đứng trước /chat/completions, ví dụ https://ai.benhvien.vn/v1">
                        <Input type="url" inputMode="url" value={form.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} />
                    </Field>
                )}
                <Field label={editing ? 'Khóa API mới (để trống nếu giữ khóa cũ)' : 'Khóa API'} required={!editing}>
                    <Input type="password" autoComplete="off" spellCheck={false} value={form.apiKey} onChange={(e) => set({ apiKey: e.target.value })} />
                </Field>
                {/* A key can only be sent to the address it belongs to, so a stored custom key keeps its address. */}
                <div className="flex flex-wrap items-end gap-2">
                    <Field label="Mô hình" required className="min-w-0 flex-1 basis-56" hint={models.length ? `${models.length} mô hình khóa này dùng được.` : 'Tải danh sách, hoặc nhập đúng tên mô hình.'}>
                        {models.length ? (
                            <Select value={form.model} placeholder="Chọn mô hình" options={models.map((m) => [m, m])} onChange={(e) => set({ model: e.target.value })} />
                        ) : (
                            <Input spellCheck={false} value={form.model} onChange={(e) => set({ model: e.target.value })} />
                        )}
                    </Field>
                    <Button type="button" variant="outline" className="mb-5" disabled={busy || !hasKey} onClick={() => load.mutate()}>
                        {load.isPending ? 'Đang tải…' : 'Tải danh sách'}
                    </Button>
                </div>
                {error && <Notice tone="danger">{errorMessage(error)}</Notice>}
                <Notice tone="warning">Nội dung hồ sơ sẽ được gửi tới nhà cung cấp này. Không nhập thông tin người bệnh.</Notice>
            </form>
        </Modal>
    );
}

function Keys({ me }: { me: Me }) {
    const client = useQueryClient();
    const config = useQuery({ queryKey: ['auth-config'], queryFn: () => callFunction<AuthConfig>('getAuthConfig', {}, AUTH), staleTime: Infinity });
    const keys = useQuery({ queryKey: ['api-keys'], queryFn: () => callFunction<ApiKey[]>('listApiKeys', {}, AUTH) });
    const [form, setForm] = useState<{ editing: ApiKey | null } | null>(null);
    const [removing, setRemoving] = useState<ApiKey | null>(null);
    const change = useMutation({
        mutationFn: ({ action, id }: { action: 'activateApiKey' | 'deleteApiKey'; id: string }) => callAction<ApiKey[]>(action, { id }, AUTH),
        onSuccess: (next) => {
            client.setQueryData(['api-keys'], next);
            void client.invalidateQueries({ queryKey: ['me'] });
            void client.invalidateQueries({ queryKey: ['integration'] });
        },
        onError: (e) => toast.error(errorMessage(e)),
        onSettled: () => setRemoving(null),
    });
    const active = keys.data?.find((k) => k.active);

    return (
        <Section
            icon={KeyRound}
            title="Khóa API của bạn"
            description="DeepSeek, OpenAI, Gemini, Claude, FPT và mọi dịch vụ tương thích OpenAI. Mỗi lúc một khóa được bật."
            actions={<Button type="button" size="sm" disabled={!me.keyStorage || !config.data} onClick={() => setForm({ editing: null })}><Plus className="h-4 w-4" aria-hidden /> Gắn khóa</Button>}
        >
            {!me.keyStorage && <Notice tone="warning" className="mb-3">Máy chủ chưa đặt APP_ENCRYPTION_KEY nên chưa lưu được khóa. Hãy báo quản trị hệ thống.</Notice>}
            {keys.isLoading ? <Loading /> : keys.isError ? <ErrorState error={keys.error} retry={() => void keys.refetch()} /> : !keys.data?.length ? (
                <Empty title="Chưa gắn khóa nào" hint={me.owner ? 'Bạn đang dùng khóa của máy chủ. Gắn khóa riêng nếu muốn đổi mô hình.' : 'Gắn khóa để chạy AI thật thay cho MOCK.'} />
            ) : (
                <ul className="divide-y divide-border">
                    {keys.data.map((k) => (
                        <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
                            <KeyRound className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                            <div className="min-w-0 flex-1 basis-48 text-sm">
                                <p className="font-semibold">{k.providerLabel} <span className="font-normal text-muted-foreground">••••{k.last4}</span> {k.active && <Pill tone="success">Đang dùng</Pill>}</p>
                                <p className="break-all text-muted-foreground">{k.model}{k.baseUrl ? ` · ${k.baseUrl}` : ''}</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {!k.active && <Button type="button" size="sm" disabled={change.isPending} onClick={() => change.mutate({ action: 'activateApiKey', id: k.id })}>Dùng khóa này</Button>}
                                <Button type="button" size="sm" variant="outline" onClick={() => setForm({ editing: k })}>Sửa</Button>
                                <Button type="button" size="sm" variant="outline" aria-label={`Xóa khóa ${k.providerLabel} ••••${k.last4}`} onClick={() => setRemoving(k)}><Trash2 className="h-4 w-4" aria-hidden /></Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {active && (
                <Button type="button" variant="outline" size="sm" className="mt-3" disabled={change.isPending} onClick={() => change.mutate({ action: 'activateApiKey', id: '' })}>
                    {me.owner ? 'Tắt khóa riêng, dùng khóa máy chủ' : 'Tắt khóa, quay về MOCK'}
                </Button>
            )}
            {form && config.data && <KeyForm key={form.editing?.id ?? 'new'} editing={form.editing} providers={config.data.providers} onClose={() => setForm(null)} />}
            <Modal
                open={Boolean(removing)}
                onClose={() => setRemoving(null)}
                title="Xóa khóa API"
                description={removing ? `${removing.providerLabel} ••••${removing.last4} sẽ bị xóa khỏi máy chủ.` : undefined}
                footer={
                    <>
                        <Button type="button" variant="outline" onClick={() => setRemoving(null)}>Hủy</Button>
                        <Button type="button" variant="destructive" disabled={change.isPending} onClick={() => removing && change.mutate({ action: 'deleteApiKey', id: removing.id })}>Xóa khóa</Button>
                    </>
                }
            >
                <p className="text-sm">Khóa vẫn còn hiệu lực ở phía nhà cung cấp. Nếu nghi bị lộ, hãy thu hồi nó trên trang của họ.</p>
            </Modal>
        </Section>
    );
}

function Password({ me }: { me: Me }) {
    const client = useQueryClient();
    const [form, setForm] = useState({ currentPassword: '', newPassword: '', repeat: '' });
    const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
    const save = useMutation({
        mutationFn: async () => {
            if (form.newPassword !== form.repeat) throw new Error('Hai lần nhập mật khẩu mới không giống nhau.');
            await callAction('changePassword', { currentPassword: form.currentPassword, newPassword: form.newPassword }, AUTH);
        },
        onSuccess: () => {
            toast.success('Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.');
            setForm({ currentPassword: '', newPassword: '', repeat: '' });
            void client.invalidateQueries({ queryKey: ['me'] });
        },
    });
    return (
        <Section title={me.hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu'} description={me.hasPassword ? undefined : 'Để đăng nhập bằng email khi không dùng Google.'}>
            <form className="grid max-w-3xl items-start gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
                {me.hasPassword && <Field label="Mật khẩu hiện tại" required><Input type="password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} /></Field>}
                <Field label="Mật khẩu mới" required hint="Ít nhất 8 ký tự."><Input type="password" autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} /></Field>
                <Field label="Nhập lại mật khẩu mới" required><Input type="password" autoComplete="new-password" value={form.repeat} onChange={set('repeat')} /></Field>
                {save.isError && <Notice tone="danger" className="sm:col-span-3">{errorMessage(save.error)}</Notice>}
                <div className="sm:col-span-3"><Button type="submit" disabled={save.isPending || !form.newPassword}>{save.isPending ? 'Đang lưu…' : 'Lưu mật khẩu'}</Button></div>
            </form>
        </Section>
    );
}

export default function AccountPage() {
    const navigate = useNavigate();
    const query = useMe();
    if (query.isLoading) return <Loading />;
    if (query.isError || !query.data) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
    const me = query.data;

    return (
        <>
            <PageHeader icon={KeyRound} title="Tài khoản & khóa API" description="Thông tin đăng nhập và mô hình AI của riêng bạn." />
            <div className="space-y-4">
                <div data-tour="account-keys"><Section icon={Cpu} title="AI đang dùng" actions={<AiPill ai={me.ai} />}>
                    <p className="text-sm">
                        {AI_TEXT[me.ai.mode]}
                        {me.ai.mode === 'error' && ` ${me.ai.label}`}
                    </p>
                    {me.ai.model && <p className="mt-1 text-sm text-muted-foreground">Mô hình: {me.ai.model}</p>}
                    {me.owner && me.ai.mode === 'mock' && (
                        <Notice tone="warning" className="mt-3">Tệp .env của máy chủ chưa có khóa AI nào, hoặc đang đặt MOCK_LLM=true. Thêm khóa rồi khởi động lại máy chủ.</Notice>
                    )}
                </Section></div>

                {me.trial ? (
                    <Section title="Bạn đang dùng thử">
                        <p className="text-sm">Đây là tài khoản chung và chỉ chạy MOCK. Đăng ký tài khoản riêng để gắn khóa API và chạy AI thật.</p>
                        <Button type="button" className="mt-3" onClick={() => navigate('/login?mode=register', { state: { from: '/account' } })}>Đăng ký tài khoản</Button>
                    </Section>
                ) : <Keys me={me} />}

                <Section title="Thông tin" icon={UserRound}>
                    <Facts
                        items={[
                            ['Tên hiển thị', me.displayName],
                            ['Tên trong nhật ký', me.id],
                            ['Email', me.email],
                            ['Vai trò', me.owner ? 'Quản trị hệ thống' : me.roles.map((r) => ROLE_LABEL[r] ?? r).join(', ')],
                            ['Đăng nhập Google', me.trial ? null : me.google ? 'Đã gắn' : 'Chưa gắn'],
                        ]}
                    />
                    {!me.trial && !me.owner && !me.roles.includes('Quality') && (
                        <p className="mt-3 text-sm text-muted-foreground">Quyền duyệt (Quản lý chất lượng, Lãnh đạo) do quản trị hệ thống cấp.</p>
                    )}
                </Section>

                {!me.trial && !me.owner && <Password me={me} />}
            </div>
        </>
    );
}
