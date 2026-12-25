/** All times are shown and entered in hospital local time (Vietnam, UTC+07:00, no DST). */
const dateTime = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function fmtDateTime(value: string | null | undefined): string {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : dateTime.format(d);
}

/** `YYYY-MM-DD` → `dd/MM/yyyy` without time-zone shifts. */
export function fmtDate(value: string | null | undefined): string {
    if (!value) return '—';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}

export const fmtNumber = (value: number | null | undefined) =>
    value === null || value === undefined ? '—' : new Intl.NumberFormat('vi-VN').format(value);

export function fmtMinutes(value: number | null | undefined): string {
    if (value === null || value === undefined) return 'Chưa xác định';
    if (value < 60) return `${value} phút`;
    const h = fmtNumber(Math.floor(value / 60));
    return value % 60 ? `${h} giờ ${value % 60} phút` : `${h} giờ`;
}

/** ISO instant → value of `<input type="datetime-local">` in hospital time. */
export function toLocalInput(iso: string | null | undefined): string {
    const ms = iso ? Date.parse(iso) : NaN;
    return Number.isNaN(ms) ? '' : new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16);
}

export const fromLocalInput = (value: string) => (value ? `${value}:00+07:00` : '');

export const today = () => toLocalInput(new Date().toISOString()).slice(0, 10);

export function parseJson<T>(raw: unknown, fallback: T): T {
    if (raw && typeof raw === 'object') return raw as T;
    if (typeof raw !== 'string' || !raw) return fallback;
    try {
        return (JSON.parse(raw) as T) ?? fallback;
    } catch {
        return fallback;
    }
}

export function readBase64(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
        reader.onerror = () => reject(new Error('Không đọc được tệp.'));
        reader.readAsDataURL(file);
    });
}

/** SmartVoice takes WAV/MP3; the browser records WebM/Opus, so re-encode to 16 kHz mono PCM. */
export async function toWav(recording: Blob): Promise<Blob> {
    const context = new AudioContext();
    const decoded = await context.decodeAudioData(await recording.arrayBuffer());
    await context.close();
    const rate = 16_000;
    const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const samples = (await offline.startRendering()).getChannelData(0);

    const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
    return new Blob([view], { type: 'audio/wav' });
}
