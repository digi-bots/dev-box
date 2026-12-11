/**
 * Optional Zero-Dependency Node.js Hybrid Server
 * - Works identically to GitHub Pages static mode, PLUS writes Admin edits directly to data/site-data.json on disk.
 * - Run: node server.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, 'data', 'site-data.json');

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === '/api/health' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, mode: 'node-hybrid' }));
    }

    if (pathname === '/api/import-fetch' && req.method === 'GET') {
        const targetRaw = reqUrl.searchParams.get('url') || '';
        (async () => {
            try {
                const parsed = new URL(targetRaw);
                if (!['http:', 'https:'].includes(parsed.protocol)) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ error: 'Only http/https URLs are supported.' }));
                }
                const host = parsed.hostname.toLowerCase();
                if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host.startsWith('10.') || host.startsWith('192.168.') || host.startsWith('169.254.')) {
                    res.writeHead(403, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ error: 'Private/local network URLs are blocked.' }));
                }
                const resp = await fetch(parsed.toString(), {
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
                        'Accept': 'text/html,application/xhtml+xml,application/json,application/xml;q=0.9,*/*;q=0.8'
                    },
                    redirect: 'follow'
                });
                const text = await resp.text();
                res.writeHead(resp.ok ? 200 : resp.status, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({
                    ok: resp.ok,
                    status: resp.status,
                    url: parsed.toString(),
                    finalUrl: resp.url || parsed.toString(),
                    contentType: resp.headers.get('content-type') || 'text/html',
                    body: text.slice(0, 1500000)
                }));
            } catch (e) {
                res.writeHead(502, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: e.message || 'Fetch failed' }));
            }
        })();
        return;
    }

    if (pathname === '/api/site-data' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => {
            body += chunk;
            if (body.length > 20 * 1024 * 1024) req.destroy();
        });
        req.on('end', () => {
            try {
                const parsed = JSON.parse(body);
                fs.writeFileSync(DATA_FILE, JSON.stringify(parsed, null, 2), 'utf8');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: true }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: e.message }));
            }
        });
        return;
    }

    // Clean URL rewrites matching 404.html
    let filePath = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
    if (!filePath.startsWith(ROOT)) {
        res.writeHead(403);
        return res.end('Forbidden');
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        if (pathname.startsWith('/scripts/')) filePath = path.join(ROOT, 'script.html');
        else if (pathname.startsWith('/tasks/')) filePath = path.join(ROOT, 'task.html');
        else if (pathname.startsWith('/checkout/')) filePath = path.join(ROOT, 'checkout.html');
        else if (pathname === '/scripts') filePath = path.join(ROOT, 'scripts.html');
        else if (pathname === '/events') filePath = path.join(ROOT, 'events.html');
        else if (pathname === '/submit-script') filePath = path.join(ROOT, 'submit-script.html');
        else if (pathname === '/requests') filePath = path.join(ROOT, 'requests.html');
        else if (pathname === '/admin') filePath = path.join(ROOT, 'admin.html');
        else if (pathname === '/login') filePath = path.join(ROOT, 'login.html');
        else if (pathname === '/register') filePath = path.join(ROOT, 'register.html');
        else if (pathname === '/dashboard') filePath = path.join(ROOT, 'dashboard.html');
        else if (pathname === '/dashboard/orders') filePath = path.join(ROOT, 'orders.html');
        else if (pathname === '/dashboard/profile') filePath = path.join(ROOT, 'profile.html');
        else if (pathname === '/dashboard/messages') filePath = path.join(ROOT, 'chat.html');
        else if (pathname.startsWith('/page/')) filePath = path.join(ROOT, 'page.html');
        else if (fs.existsSync(filePath + '.html')) filePath = filePath + '.html';
        else filePath = path.join(ROOT, '404.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
    console.log(`Dev-Box Hybrid Server running at http://${HOST}:${PORT}`);
});
