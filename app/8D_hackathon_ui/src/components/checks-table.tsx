import { DataTable, Empty, Pill } from '@/components/ui';

export interface CheckView {
    checkItem: string;
    reading?: string | null;
    lowerLimit?: number | null;
    upperLimit?: number | null;
    uom?: string | null;
    result?: string | null;
}

const limits = (c: CheckView) => {
    const range = c.lowerLimit != null && c.upperLimit != null ? `${c.lowerLimit} – ${c.upperLimit}`
        : c.lowerLimit != null ? `≥ ${c.lowerLimit}` : c.upperLimit != null ? `≤ ${c.upperLimit}` : '';
    return range ? `${range} ${c.uom ?? ''}` : '—';
};

export function ChecksTable({ checks }: { checks: CheckView[] }) {
    return (
        <DataTable
            caption="Kết quả kiểm tra thiết bị"
            rows={checks.map((c, i) => ({ ...c, key: `${i}` }))}
            rowKey={(c) => c.key}
            empty={<Empty title="Chưa có kết quả kiểm tra nào" />}
            columns={[
                { header: 'Hạng mục', render: (c) => c.checkItem },
                { header: 'Giá trị đo', render: (c) => (c.reading ? `${c.reading} ${c.uom ?? ''}` : 'Chưa đo') },
                { header: 'Giới hạn', render: limits },
                {
                    header: 'Kết luận',
                    render: (c) => c.result === 'Pass' ? <Pill tone="success">Đạt</Pill>
                        : c.result === 'Fail' ? <Pill tone="danger">Không đạt</Pill> : <Pill>Chưa kết luận</Pill>,
                },
            ]}
        />
    );
}
