import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Button, cn, Input } from '@cnma/react-ui';
import { Field, Notice } from '@/components/ui';
import { ROLE_LABEL, useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/api';

const ACCOUNTS: { id: string; role: string; does: string }[] = [
    { id: 'reporter', role: 'Reporter', does: 'Ghi nhận sự cố, tải phiếu, ghi âm.' },
    { id: 'engineer', role: 'Engineer', does: 'Điều tra 8D, xử lý dòng thời gian, thiết bị.' },
    { id: 'quality', role: 'Quality', does: 'Duyệt D1–D7, mở lại bước, quản lý kho tri thức.' },
    { id: 'manager', role: 'Manager', does: 'Duyệt đóng hồ sơ D8.' },
    { id: 'admin', role: 'Admin', does: 'Toàn quyền, cấu hình AI.' },
];

export function LoginPage() {
    const { user, login } = useAuth();
    const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
    const [id, setId] = useState('engineer');
    const [password, setPassword] = useState('demo');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    if (user) return <Navigate to={from} replace />;

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (!id.trim() || !password) return setError('Nhập tài khoản và mật khẩu.');
        setBusy(true);
        setError('');
        try {
            await login(id.trim(), password);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className="h-full overflow-y-auto bg-background p-4">
            <form onSubmit={submit} noValidate className="mx-auto my-4 w-full max-w-lg space-y-4 rounded-lg border border-border bg-card p-6 sm:my-10">
                <div className="flex items-center gap-3">
                    <img src="./favicon.svg" alt="" className="h-11 w-11" />
                    <div>
                        <h1 className="text-xl font-bold">8D Healthcare Copilot</h1>
                        <p className="text-sm text-muted-foreground">Điều tra chất lượng và sự cố thiết bị bệnh viện</p>
                    </div>
                </div>

                <fieldset>
                    <legend className="mb-1.5 text-sm font-medium">Chọn tài khoản demo</legend>
                    <div className="space-y-1.5">
                        {ACCOUNTS.map((a) => (
                            <label
                                key={a.id}
                                className={cn(
                                    'flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-sm',
                                    id === a.id ? 'border-primary bg-info-bg' : 'border-border',
                                )}
                            >
                                <input type="radio" name="account" className="mt-1" checked={id === a.id} onChange={() => { setId(a.id); setPassword('demo'); }} />
                                <span>
                                    <span className="font-semibold">{ROLE_LABEL[a.role]}</span>
                                    <span className="text-muted-foreground"> ({a.id})</span>
                                    <span className="block text-muted-foreground">{a.does}</span>
                                </span>
                            </label>
                        ))}
                    </div>
                </fieldset>

                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Tài khoản" required>
                        <Input autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} />
                    </Field>
                    <Field label="Mật khẩu" required hint="Mật khẩu demo: demo">
                        <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                    </Field>
                </div>

                {error && <Notice tone="danger">{error}</Notice>}
                <Button type="submit" className="w-full" disabled={busy}>
                    {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
                </Button>
                <p className="text-xs text-muted-foreground">
                    Dữ liệu trong hệ thống demo là dữ liệu giả lập, không chứa thông tin người bệnh. Công cụ hỗ trợ điều tra
                    vận hành, không chẩn đoán, không kết luận thiết bị an toàn để sử dụng.
                </p>
            </form>
        </main>
    );
}
