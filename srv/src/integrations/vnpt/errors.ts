/** `code` is the HTTP status the service answers with. Messages never carry keys or response bodies. */
export class VnptError extends Error {
    constructor(message: string, public readonly code: number) {
        super(message);
        this.name = 'VnptError';
    }
}
