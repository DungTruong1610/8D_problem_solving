import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, cn, Input } from '@cnma/react-ui';
import { Field, Notice, Pill } from '@/components/ui';
import { AUTH, callFunction, errorMessage } from '@/lib/api';
import { ROLE_LABEL, useAuth } from '@/lib/auth';
import type { AuthConfig } from '@/lib/types';

const TRIAL: Record<string, { role: string; does: string }> = {
    reporter: { role: 'Reporter', does: 'Ghi nhận sự cố, tải phiếu, ghi âm.' },
    engineer: { role: 'Engineer', does: 'Điều tra 8D, xử lý dòng thời gian, thiết bị.' },
    quality: { role: 'Quality', does: 'Duyệt D1–D7, mở lại bước, kho tri thức.' },
    manager: { role: 'Manager', does: 'Duyệt đóng hồ sơ D8.' },
    admin: { role: 'Admin', does: 'Toàn quyền trên máy chủ thử nghiệm.' },
};

const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';
interface GoogleId {
    initialize: (options: { client_id: string; callback: (answer: { credential: string }) => void }) => void;
    renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
}
const googleId = () => (window as unknown as { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;

/** Google draws the button itself; its rules do not allow a home-made one. */
function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (credential: string) => void }) {
    const box = useRef<HTMLDivElement>(null);
    const latest = useRef(onCredential);
    const [failed, setFailed] = useState(false);
    useEffect(() => { latest.current = onCredential; }, [onCredential]);

    useEffect(() => {
        const draw = () => {
            const id = googleId();
            if (!id || !box.current) return setFailed(true);
            id.initialize({ client_id: clientId, callback: (answer) => latest.current(answer.credential) });
            id.renderButton(box.current, {
                theme: 'outline', size: 'large', text: 'continue_with', locale: 'vi', width: Math.min(400, box.current.clientWidth),
            });
        };
        if (googleId()) return draw();
        const script = document.createElement('script');
        script.src = GOOGLE_SCRIPT;
        script.async = true;
        script.onload = draw;
        script.onerror = () => setFailed(true);
        document.head.append(script);
        return () => { script.onload = null; script.onerror = null; };
    }, [clientId]);

    if (failed) return <Notice tone="warning">Không tải được nút đăng nhập của Google. Kiểm tra mạng, hoặc dùng email và mật khẩu.</Notice>;
    return <div ref={box} className="flex min-h-11 w-full justify-center" />;
}

export function LoginPage() {
    const { user, startTrial, login, register, loginGoogle } = useAuth();
    const navigate = useNavigate();
    const { state } = useLocation();
    const from = (state as { from?: string } | null)?.from ?? '/';
    const [params, setParams] = useSearchParams();
    const registering = params.get('mode') === 'register';
    const config = useQuery({ queryKey: ['auth-config'], queryFn: () => callFunction<AuthConfig>('getAuthConfig', {}, AUTH), staleTime: Infinity });

    const [form, setForm] = useState({ displayName: '', email: '', password: '', repeat: '' });
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

    // A trial user may come here to register or sign in without leaving the trial first.
    if (user && !user.trial) return <Navigate to={from} replace />;

    const run = async (what: string, work: () => Promise<void>) => {
        if (busy) return;
        setBusy(what);
        setError('');
        try {
            await work();
            navigate(from, { replace: true });
        } catch (e) {
            setError(errorMessage(e));
            setBusy('');
        }
    };

    const submit = (e: FormEvent) => {
        e.preventDefault();
        const { displayName, email, password, repeat } = form;
        if (!email.trim() || !password) return setError('Nhập email và mật khẩu.');
        if (registering && displayName.trim().length < 2) return setError('Nhập họ tên hiển thị.');
        if (registering && password !== repeat) return setError('Hai lần nhập mật khẩu không giống nhau.');
        void run('form', () => (registering ? register({ displayName, email, password }) : login(email, password)));
    };

    const switchTo = (mode: 'login' | 'register') => {
        setError('');
        setParams(mode === 'register' ? { mode } : {}, { replace: true, state });
    };
    const trialRoles = config.data?.trialRoles ?? [];

    return (
        <main className="h-full overflow-y-auto bg-background p-4">
            <div className="mx-auto my-2 w-full max-w-4xl sm:my-8">
                <div className="mb-5 flex items-center gap-3">
                    <img src="./favicon.svg" alt="" className="h-11 w-11" />
                    <div>
                        <h1 className="text-xl font-bold">8D Healthcare Copilot</h1>
                        <p className="text-sm text-muted-foreground">Điều tra chất lượng và sự cố thiết bị bệnh viện</p>
                    </div>
                </div>

                {config.isError && <Notice tone="danger" className="mb-4">{errorMessage(config.error)}</Notice>}
                {error && <Notice tone="danger" className="mb-4">{error}</Notice>}

                <div className="grid items-start gap-4 md:grid-cols-2">
                    <section className="rounded-lg border border-border bg-card p-5">
                        <div role="group" aria-label="Chọn cách vào" className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm font-semibold">
                            {(['login', 'register'] as const).map((mode) => (
                                <button
                                    key={mode}
                                    type="button"
                                    aria-pressed={registering === (mode === 'register')}
                                    onClick={() => switchTo(mode)}
                                    className={cn('rounded-md px-3 py-2', registering === (mode === 'register') ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
                                >
                                    {mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
                                </button>
                            ))}
                        </div>

                        <form onSubmit={submit} noValidate className="space-y-3">
                            {registering && (
                                <Field label="Họ tên hiển thị" required hint="Hiện trong nhật ký duyệt và không đổi được sau này.">
                                    <Input autoComplete="name" maxLength={60} value={form.displayName} onChange={set('displayName')} />
                                </Field>
                            )}
                            <Field label="Email" required>
                                <Input type="email" autoComplete="username" value={form.email} onChange={set('email')} />
                            </Field>
                            <Field label="Mật khẩu" required hint={registering ? 'Ít nhất 8 ký tự.' : undefined}>
                                <Input type="password" autoComplete={registering ? 'new-password' : 'current-password'} value={form.password} onChange={set('password')} />
                            </Field>
                            {registering && (
                                <Field label="Nhập lại mật khẩu" required>
                                    <Input type="password" autoComplete="new-password" value={form.repeat} onChange={set('repeat')} />
                                </Field>
                            )}
                            <Button type="submit" className="w-full" disabled={Boolean(busy)}>
                                {busy === 'form' ? 'Đang xử lý…' : registering ? 'Tạo tài khoản' : 'Đăng nhập'}
                            </Button>
                        </form>

                        {config.data?.googleClientId && (
                            <>
                                <p className="my-3 text-center text-xs text-muted-foreground">hoặc</p>
                                <GoogleButton
                                    clientId={config.data.googleClientId}
                                    onCredential={(credential) => void run('google', () => loginGoogle(credential))}
                                />
                            </>
                        )}
                        <p className="mt-4 text-xs text-muted-foreground">
                            Có tài khoản riêng, bạn gắn được khóa API của DeepSeek, OpenAI, Gemini, Claude và các nhà cung cấp khác để chạy AI thật.
                        </p>
                    </section>

                    {trialRoles.length > 0 && (
                        <section className="rounded-lg border border-border bg-card p-5">
                            <h2 className="flex items-center gap-2 text-base font-semibold">Dùng thử, không cần tài khoản <Pill tone="warning">MOCK</Pill></h2>
                            <p className="mt-1 mb-3 text-sm text-muted-foreground">
                                Đi hết quy trình với AI giả lập. Tài khoản dùng chung nên người khác thấy được dữ liệu bạn nhập.
                            </p>
                            <ul className="space-y-2">
                                {trialRoles.map((id) => (
                                    <li key={id}>
                                        <button
                                            type="button"
                                            disabled={Boolean(busy)}
                                            onClick={() => void run(id, () => startTrial(id))}
                                            className="w-full rounded-lg border border-border p-3 text-left text-sm hover:border-primary hover:bg-info-bg disabled:opacity-60"
                                        >
                                            <span className="font-semibold">{ROLE_LABEL[TRIAL[id]?.role] ?? id}</span>
                                            {busy === id && <span className="text-muted-foreground"> đang mở…</span>}
                                            <span className="block text-muted-foreground">{TRIAL[id]?.does}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </div>

                <p className="mt-4 text-xs text-muted-foreground">
                    Chỉ nhập dữ liệu giả lập, không đưa thông tin người bệnh. Công cụ hỗ trợ điều tra vận hành, không chẩn đoán,
                    không kết luận thiết bị an toàn để sử dụng.
                </p>
            </div>
        </main>
    );
}
