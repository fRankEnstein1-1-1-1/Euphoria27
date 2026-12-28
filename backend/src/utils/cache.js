import { createHash } from 'node:crypto';

export function createCache(load, maxAgeMs) {
    let value = null;
    let pending = null;
    let version = 0;
    let builtVersion = -1;
    let builtAt = 0;

    async function build() {
        const startedAt = version;
        const body = JSON.stringify(await load());
        const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
        value = { body, etag };
        builtVersion = startedAt;
        builtAt = Date.now();
        return value;
    }

    return {
        invalidate() {
            version += 1;
        },
        async get() {
            const fresh = builtVersion === version && Date.now() - builtAt < maxAgeMs;
            if (value && fresh) return value;

            pending ??= build().finally(() => {
                pending = null;
            });

            try {
                return await pending;
            } catch (err) {
                if (!value) throw err;
                console.error('Snapshot refresh failed:', err.message);
                return value;
            }
        },
    };
}