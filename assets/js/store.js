/**
 * Dev-Box Hybrid Data & State Store
 * Supports:
 *  1) Static GitHub Pages / Vercel (reads data/site-data.json + localStorage live edits)
 *  2) GitHub Contents API live commit/publish from Admin Panel
 *  3) Optional Node.js local/VPS server persistence (/api/site-data)
 */
(function (window) {
    const STORAGE_KEY = 'devbox_site_data_v1';
    const OVERRIDE_KEY = 'devbox_local_override';
    const USER_KEY = 'devbox_current_user';
    const VOTES_KEY = 'devbox_voted_requests';
    const UNLOCKS_KEY = 'devbox_unlocked_scripts';
    const GH_TOKEN_KEY = 'devbox_gh_token';

    // Migrate legacy keys once if present
    (function migrateLegacyKeys() {
        const pairs = [
            ['devgive_site_data_v1', STORAGE_KEY],
            ['devgive_local_override', OVERRIDE_KEY],
            ['devgive_current_user', USER_KEY],
            ['devgive_voted_requests', VOTES_KEY],
            ['devgive_unlocked_scripts', UNLOCKS_KEY],
            ['devgive_gh_token', GH_TOKEN_KEY]
        ];
        pairs.forEach(([oldK, newK]) => {
            const v = localStorage.getItem(oldK);
            if (v !== null && localStorage.getItem(newK) === null) {
                localStorage.setItem(newK, v);
            }
            if (v !== null) localStorage.removeItem(oldK);
        });
    })();

    let cachedData = null;
    let hybridServerAvailable = false;

    async function checkHybridServer() {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 800);
            const res = await fetch('./api/health', { signal: controller.signal });
            clearTimeout(timer);
            if (res.ok) {
                const j = await res.json();
                hybridServerAvailable = !!j.ok;
            }
        } catch (e) {
            hybridServerAvailable = false;
        }
        return hybridServerAvailable;
    }

    async function loadData(forceRemote = false) {
        if (cachedData && !forceRemote) return cachedData;

        const hasOverride = localStorage.getItem(OVERRIDE_KEY) === 'true';
        if (hasOverride && !forceRemote) {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                try {
                    cachedData = JSON.parse(raw);
                    return cachedData;
                } catch (e) {
                    console.warn('Invalid localStorage JSON, falling back to site-data.json');
                }
            }
        }

        try {
            const res = await fetch('./data/site-data.json?t=' + Date.now());
            if (!res.ok) throw new Error('Failed to load data/site-data.json');
            cachedData = await res.json();
            if (!hasOverride) {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedData));
            }
            return cachedData;
        } catch (err) {
            console.error('Store load error:', err);
            const fallback = localStorage.getItem(STORAGE_KEY);
            if (fallback) {
                cachedData = JSON.parse(fallback);
                return cachedData;
            }
            throw err;
        }
    }

    async function saveData(newData, { skipServer = false } = {}) {
        newData.meta = newData.meta || {};
        newData.meta.lastUpdated = new Date().toISOString();
        cachedData = newData;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newData));
        localStorage.setItem(OVERRIDE_KEY, 'true');

        if (!skipServer && hybridServerAvailable) {
            try {
                await fetch('./api/site-data', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(newData)
                });
            } catch (e) {
                console.warn('Hybrid server sync skipped:', e);
            }
        }
        return cachedData;
    }

    async function resetToDefault() {
        localStorage.removeItem(OVERRIDE_KEY);
        localStorage.removeItem(STORAGE_KEY);
        cachedData = null;
        return await loadData(true);
    }

    function hasLocalChanges() {
        return localStorage.getItem(OVERRIDE_KEY) === 'true';
    }

    function isHybridServer() {
        return hybridServerAvailable;
    }

    function getCurrentUser() {
        try {
            const raw = localStorage.getItem(USER_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function setCurrentUser(user) {
        if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
        else localStorage.removeItem(USER_KEY);
    }

    function logout() {
        localStorage.removeItem(USER_KEY);
    }

    function updateUserPassword(currentPassword, newPassword, data) {
        const current = getCurrentUser();
        if (!current) return { ok: false, error: 'Not logged in.' };
        const users = data.users || [];
        const record = users.find(u => u.username === current.username);
        if (!record) return { ok: false, error: 'Account record not found.' };
        if (record.password !== currentPassword) {
            return { ok: false, error: 'Current password is incorrect.' };
        }
        if (!newPassword || newPassword.length < 6) {
            return { ok: false, error: 'New password must be at least 6 characters.' };
        }
        record.password = newPassword;
        saveData(data);
        return { ok: true };
    }

    function getVotedRequests() {
        try { return JSON.parse(localStorage.getItem(VOTES_KEY) || '[]'); } catch { return []; }
    }

    function toggleVote(reqId, data) {
        const voted = getVotedRequests();
        const req = (data.requests || []).find(r => Number(r.id) === Number(reqId));
        if (!req) return { voted: false, votes: 0 };
        const idx = voted.indexOf(Number(reqId));
        if (idx >= 0) {
            voted.splice(idx, 1);
            req.votes = Math.max(0, (req.votes || 1) - 1);
        } else {
            voted.push(Number(reqId));
            req.votes = (req.votes || 0) + 1;
        }
        localStorage.setItem(VOTES_KEY, JSON.stringify(voted));
        saveData(data);
        return { voted: idx < 0, votes: req.votes };
    }

    function generateLicenseKey() {
        const seg = () => Math.random().toString(36).substring(2, 6).toUpperCase();
        return `DB-${seg()}-${seg()}-${seg()}`;
    }

    function getUnlockedSlugs() {
        try { return JSON.parse(localStorage.getItem(UNLOCKS_KEY) || '[]'); } catch { return []; }
    }

    function getUserOrders(data, username) {
        const logs = data.unlockLogs || [];
        if (!username) return [];
        return logs.filter(l => (l.username || '').toLowerCase() === username.toLowerCase());
    }

    function getScriptOrderStatus(data, slug) {
        const user = getCurrentUser();
        if (!user) return null;
        const orders = getUserOrders(data, user.username).filter(o => o.scriptSlug === slug);
        if (orders.length === 0) return null;
        const approved = orders.find(o => !o.status || o.status === 'approved');
        if (approved) return approved;
        const pending = orders.find(o => o.status === 'pending');
        return pending || orders[0];
    }

    function submitOrderRequest({ slug, type = 'Task', method = 'Free Task', amount = 0, transactionId = '', proofs = [], autoApprove = true }, data) {
        const user = getCurrentUser();
        const script = (data.scripts || []).find(s => s.slug === slug);
        const status = autoApprove ? 'approved' : 'pending';
        const licenseKey = (script && script.license_api) ? generateLicenseKey() : '';
        const zipPassword = (script && script.zip_password) || 'dev-box-open-source';

        if (status === 'approved') {
            const list = getUnlockedSlugs();
            if (!list.includes(slug)) {
                list.push(slug);
                localStorage.setItem(UNLOCKS_KEY, JSON.stringify(list));
            }
            if (script) script.downloads = (script.downloads || 0) + 1;
        }

        data.unlockLogs = data.unlockLogs || [];
        const entry = {
            id: Date.now(),
            username: user ? user.username : 'Guest',
            scriptSlug: slug,
            scriptTitle: script ? script.title : slug,
            type,
            method,
            amount: Number(amount || 0),
            status,
            licenseKey,
            zipPassword,
            transactionId: transactionId || '',
            proofs: proofs || [],
            date: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
            timestamp: new Date().toISOString()
        };
        data.unlockLogs.unshift(entry);
        saveData(data);
        return entry;
    }

    function unlockScript(slug, method, amount, data) {
        const type = String(method || '').toLowerCase().includes('donation') ? 'Donation' : 'Task';
        return submitOrderRequest({ slug, type, method, amount, autoApprove: true }, data);
    }

    function setOrderStatus(orderId, newStatus, data) {
        const logs = data.unlockLogs || [];
        const order = logs.find(l => Number(l.id) === Number(orderId));
        if (!order) return null;
        order.status = newStatus;
        if (newStatus === 'approved') {
            const script = (data.scripts || []).find(s => s.slug === order.scriptSlug);
            if (script) {
                if (!order.zipPassword) order.zipPassword = script.zip_password || 'dev-box-open-source';
                if (script.license_api && !order.licenseKey) order.licenseKey = generateLicenseKey();
                script.downloads = (script.downloads || 0) + 1;
            }
        }
        saveData(data);
        return order;
    }

    function getGitHubToken() {
        return localStorage.getItem(GH_TOKEN_KEY) || '';
    }
    function setGitHubToken(token) {
        if (token) localStorage.setItem(GH_TOKEN_KEY, token.trim());
        else localStorage.removeItem(GH_TOKEN_KEY);
    }

    async function pushToGitHub({ token, owner, repo, branch = 'main', filePath = 'data/site-data.json', data, message = 'Update site-data.json via Dev-Box Admin' }) {
        if (!token || !owner || !repo) {
            throw new Error('GitHub Owner, Repository, and Personal Access Token are required.');
        }
        const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath}`;
        const headers = {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github+json',
            'Content-Type': 'application/json'
        };

        let sha = null;
        const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
        if (getRes.ok) {
            const existing = await getRes.json();
            sha = existing.sha;
        } else if (getRes.status !== 404) {
            const errBody = await getRes.json().catch(() => ({}));
            throw new Error(errBody.message || `GitHub API error (${getRes.status})`);
        }

        const jsonStr = JSON.stringify(data, null, 2);
        const bytes = new TextEncoder().encode(jsonStr);
        let binary = '';
        bytes.forEach(b => { binary += String.fromCharCode(b); });
        const contentB64 = btoa(binary);

        const body = { message, content: contentB64, branch };
        if (sha) body.sha = sha;

        const putRes = await fetch(apiUrl, {
            method: 'PUT',
            headers,
            body: JSON.stringify(body)
        });
        const putJson = await putRes.json();
        if (!putRes.ok) {
            throw new Error(putJson.message || `Failed to commit (${putRes.status})`);
        }

        localStorage.removeItem(OVERRIDE_KEY);
        return putJson;
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatDate(d) {
        return new Date(d).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
    }

    window.DevBoxStore = {
        checkHybridServer,
        loadData,
        saveData,
        resetToDefault,
        hasLocalChanges,
        isHybridServer,
        getCurrentUser,
        setCurrentUser,
        logout,
        updateUserPassword,
        getVotedRequests,
        toggleVote,
        getUnlockedSlugs,
        getUserOrders,
        getScriptOrderStatus,
        submitOrderRequest,
        unlockScript,
        setOrderStatus,
        getGitHubToken,
        setGitHubToken,
        pushToGitHub,
        escapeHtml,
        formatDate
    };
})(window);
