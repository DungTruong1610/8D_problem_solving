import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@cnma/react-ui';
import { UsersRound } from 'lucide-react';
import { DataTable, ErrorState, Loading, Modal, Notice, PageHeader, Pill, Section } from '@/components/ui';
import { AUTH, callAction, callFunction, errorMessage } from '@/lib/api';
import { ROLE_LABEL, useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import type { AccountRow } from '@/lib/types';

const GRANTABLE = ['Reporter', 'Engineer', 'Quality', 'Manager'];

export default function UsersPage() {
    const { user } = useAuth();
    const client = useQueryClient();
    const users = useQuery({ queryKey: ['users'], queryFn: () => callFunction<AccountRow[]>('listUsers', {}, AUTH), enabled: Boolean(user?.owner) });
    const [editing, setEditing] = useState<{ row: AccountRow; roles: string[] } | null>(null);
    const [reset, setReset] = useState<{ row: AccountRow; password?: string } | null>(null);

    const change = useMutation({
        mutationFn: ({ action, body }: { action: string; body: Record<string, unknown> }) => callAction<AccountRow[]>(action, body, AUTH),
        onSuccess: (rows) => {
            client.setQueryData(['users'], rows);
            setEditing(null);
            toast.success('Đã lưu.');
        },
        onError: (e) => toast.error(errorMessage(e)),
    });
    const newPassword = useMutation({
        mutationFn: (row: AccountRow) => callAction<{ password: string }>('resetUserPassword', { userId: row.id }, AUTH),
        onSuccess: ({ password }, row) => setReset({ row, password }),
        onError: (e) => toast.error(errorMessage(e)),
    });

    if (!user?.owner) return <Navigate to="/" replace />;
    return (
        <>
            <PageHeader icon={UsersRound} title="Người dùng" description="Người mới đăng ký có vai trò Người báo sự cố và Kỹ sư thiết bị. Quyền duyệt do bạn cấp." />
            <Section flush={Boolean(users.data)}>
                {users.isLoading ? <Loading /> : users.isError ? <ErrorState error={users.error} retry={() => void users.refetch()} /> : (
                    <DataTable
                        caption="Danh sách tài khoản"
                        rows={users.data ?? []}
                        rowKey={(u) => u.id}
                        columns={[
                            { header: 'Tên hiển thị', render: (u) => <span className="font-semibold">{u.displayName}</span> },
                            { header: 'Email', render: (u) => <span className="break-all">{u.email}</span> },
                            { header: 'Vai trò', render: (u) => (u.owner ? 'Quản trị hệ thống' : u.roles.map((r) => ROLE_LABEL[r] ?? r).join(', ')) },
                            { header: 'Khóa API', render: (u) => u.keys },
                            { header: 'Đăng nhập gần nhất', render: (u) => fmtDateTime(u.lastLoginAt) },
                            { header: 'Trạng thái', render: (u) => <Pill tone={u.active ? 'success' : 'danger'}>{u.active ? 'Hoạt động' : 'Đã khóa'}</Pill> },
                            {
                                header: 'Thao tác',
                                render: (u) => u.owner ? '—' : (
                                    <span className="flex flex-wrap gap-1.5">
                                        <Button type="button" size="sm" variant="outline" onClick={() => setEditing({ row: u, roles: u.roles })}>Vai trò</Button>
                                        <Button type="button" size="sm" variant="outline" onClick={() => setReset({ row: u })}>Mật khẩu</Button>
                                        <Button type="button" size="sm" variant="outline" disabled={change.isPending} onClick={() => change.mutate({ action: 'setUserActive', body: { userId: u.id, active: !u.active } })}>
                                            {u.active ? 'Khóa' : 'Mở khóa'}
                                        </Button>
                                    </span>
                                ),
                            },
                        ]}
                    />
                )}
            </Section>

            <Modal
                open={Boolean(editing)}
                onClose={() => setEditing(null)}
                title="Vai trò"
                description={editing?.row.displayName}
                footer={
                    <>
                        <Button type="button" variant="outline" onClick={() => setEditing(null)}>Hủy</Button>
                        <Button
                            type="button"
                            disabled={change.isPending || !editing?.roles.length}
                            onClick={() => editing && change.mutate({ action: 'setUserRoles', body: { userId: editing.row.id, roles: editing.roles.join(',') } })}
                        >
                            Lưu vai trò
                        </Button>
                    </>
                }
            >
                <fieldset className="space-y-2">
                    <legend className="sr-only">Chọn vai trò</legend>
                    {GRANTABLE.map((role) => (
                        <label key={role} className="flex items-center gap-2.5 text-sm">
                            <input
                                type="checkbox"
                                className="h-4 w-4"
                                checked={editing?.roles.includes(role) ?? false}
                                onChange={(e) => setEditing((now) => now && { ...now, roles: e.target.checked ? [...now.roles, role] : now.roles.filter((r) => r !== role) })}
                            />
                            {ROLE_LABEL[role]}
                        </label>
                    ))}
                </fieldset>
            </Modal>

            <Modal
                open={Boolean(reset)}
                onClose={() => setReset(null)}
                title="Đặt lại mật khẩu"
                description={reset?.row.displayName}
                footer={reset?.password
                    ? <Button type="button" onClick={() => setReset(null)}>Đã ghi lại</Button>
                    : (
                        <>
                            <Button type="button" variant="outline" onClick={() => setReset(null)}>Hủy</Button>
                            <Button type="button" disabled={newPassword.isPending} onClick={() => reset && newPassword.mutate(reset.row)}>Tạo mật khẩu mới</Button>
                        </>
                    )}
            >
                {reset?.password ? (
                    <Notice tone="success">
                        Mật khẩu mới: <code className="font-mono text-base font-semibold break-all select-all">{reset.password}</code>
                        <p className="mt-1">Chỉ hiện một lần. Gửi cho người dùng qua kênh riêng và nhắc họ đổi ngay.</p>
                    </Notice>
                ) : <p className="text-sm">Mật khẩu cũ mất hiệu lực và mọi thiết bị của người này bị đăng xuất.</p>}
            </Modal>
        </>
    );
}
