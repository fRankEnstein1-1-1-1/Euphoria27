import { Router } from 'express';

const router = Router();

const page = `<!doctype html>
<meta charset="utf-8">
<title>Leaderboard test</title>
<style>
    body { font-family: sans-serif; max-width: 640px; margin: 24px auto; padding: 0 12px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    td, th { border: 1px solid #ccc; padding: 6px; text-align: left; }
    button { padding: 8px 12px; margin-right: 8px; }
    #log { font-family: monospace; white-space: pre-wrap; }
</style>
<h2>Leaderboard test</h2>
<p><a href="/dev/google-test">Sign in as admin first</a> to use the buttons below.</p>
<button id="refresh">Refresh now</button>
<button id="finish">Finish next match (writes to DB)</button>
<button id="recalculate">Recalculate totals</button>
<table>
    <thead><tr><th>Rank</th><th>Department</th><th>Points</th></tr></thead>
    <tbody id="rows"></tbody>
</table>
<div id="log"></div>
<script>
    let etag = null;

    function log(text) {
        const box = document.getElementById('log');
        box.textContent = new Date().toLocaleTimeString() + '  ' + text + '\\n' + box.textContent;
    }

    function show(leaderboard) {
        const body = document.getElementById('rows');
        body.replaceChildren();
        for (const d of leaderboard) {
            const row = body.insertRow();
            for (const value of [d.rank, d.name + ' (' + d.code + ')', d.totalPoints]) {
                row.insertCell().textContent = value;
            }
        }
    }

    async function poll() {
        const started = performance.now();
        const res = await fetch('/api/v1/snapshot', {
            cache: 'no-store',
            headers: etag ? { 'If-None-Match': etag } : {},
        });
        const ms = Math.round(performance.now() - started);

        if (res.status === 304) return log('304 not changed (' + ms + ' ms)');
        if (!res.ok) return log('Error ' + res.status);

        etag = res.headers.get('ETag');
        show((await res.json()).leaderboard);
        log('200 new data (' + ms + ' ms)');
    }

    async function post(path, body) {
        const res = await fetch('/api/v1' + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {}),
        });
        const data = await res.json();
        if (!res.ok) log(res.status + ' ' + data.error.code + ': ' + data.error.message);
        return res.ok;
    }

    document.getElementById('refresh').onclick = poll;

    document.getElementById('recalculate').onclick = async () => {
        if (await post('/leaderboard/recalculate')) await poll();
    };

    document.getElementById('finish').onclick = async (event) => {
        event.target.disabled = true;
        const matches = await (await fetch('/api/v1/matches')).json();
        const match = matches.find(
            (m) => m.status !== 'completed' && m.sideA.departmentCode && m.sideB.departmentCode,
        );

        if (!match) log('No match is ready to finish');
        else if (await post('/matches/' + match.id + '/finish', { scoreA: 10, scoreB: 5 })) {
            log(match.sport + ' match ' + match.matchNumber + ': ' + match.sideA.departmentCode + ' won');
            await poll();
        }
        event.target.disabled = false;
    };

    poll();
    setInterval(() => {
        if (!document.hidden) poll();
    }, 10000);
</script>`;

router.get('/dev/leaderboard', (req, res) => {
    res.type('html').send(page);
});

export default router;