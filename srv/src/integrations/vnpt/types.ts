export type VnptMode = 'mock' | 'live' | 'off';
/** What a caller is told. `mock` must be shown as MOCK. */
export type ServiceMode = 'live' | 'mock' | 'unavailable';
export type VnptService = 'smartreader' | 'smartvoice';

export interface ServiceStatus {
    id: VnptService | 'smartbot' | 'llm';
    name: string;
    mode: ServiceMode;
    detail: string;
}

export interface DocumentText {
    mode: ServiceMode;
    provider: string;
    text: string;
    message: string | null;
}

export interface Transcription {
    mode: ServiceMode;
    provider: string;
    transcript: string;
    message: string | null;
}

export interface SopAnswer {
    mode: ServiceMode;
    answer: string;
    citations: { title: string; section: string; excerpt: string }[];
}
