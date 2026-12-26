/** Counts attempts in memory. shortcut: per process; a second server instance needs a shared store. */
export function rateLimiter(max: number, windowMs: number, now: () => number = Date.now) {
    const seen = new Map<string, { count: number; until: number }>();
    const live = (key: string) => {
        const entry = seen.get(key);
        if (!entry || entry.until > now()) return entry;
        seen.delete(key);
        return undefined;
    };
    return {
        hit(key: string): void {
            // Old entries are dropped here, so the map cannot grow without end.
            if (seen.size > 5_000) for (const k of [...seen.keys()]) live(k);
            const entry = live(key);
            if (entry) entry.count++;
            else seen.set(key, { count: 1, until: now() + windowMs });
        },
        clear(key: string): void {
            seen.delete(key);
        },
        /** 0 when another attempt is allowed. */
        blockedSeconds(key: string): number {
            const entry = live(key);
            return entry && entry.count >= max ? Math.ceil((entry.until - now()) / 1000) : 0;
        },
    };
}
