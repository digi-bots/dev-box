/**
 * Dev-Box Hybrid + Firebase Production Store
 * Modes:
 *  1) Firebase Production Mode (Cloud Firestore + Firebase Auth) when firebaseConfig.enabled = true
 *  2) Static / Hybrid JSON Mode (data/site-data.json + localStorage + optional Node /api/site-data + GitHub API)
 */
(function (window) {
    const STORAGE_KEY = 'devbox_site_data_v1';
    const OVERRIDE_KEY = 'devbox_local_override';
    const USER_KEY = 'devbox_current_user';
    const VOTES_KEY = 'devbox_voted_requests';
    const UNLOCKS_KEY = 'devbox_unlocked_scripts';
    const GH_TOKEN_KEY = 'devbox_gh_token';
    const WISHLIST_KEY = 'devbox_wishlist';
    const RECENT_KEY = 'devbox_recent_views';
    const REF_KEY = 'devbox_referrer';
    const NOTIF_SEEN_KEY = 'devbox_seen_notifs';

    let cachedData = null;
    let hybridServerAvailable = false;
    let firebaseActive = false;
    let lastSaveReport = { ok: true, target: 'local', error: null, timestamp: null };

    function ensureBridgeScript() {
        if (window.DevBoxFirebase) return Promise.resolve(window.DevBoxFirebase);
        return new Promise((resolve) => {
            const existing = document.querySelector('script[src*="firebase-bridge.js"]');
            if (existing) {
                existing.addEventListener('load', () => resolve(window.DevBoxFirebase));
                setTimeout(() => resolve(window.DevBoxFirebase), 500);
                return;
            }
            const s = document.createElement('script');
            s.src = 'assets/js/firebase-bridge.js';
            s.onload = () => resolve(window.DevBoxFirebase);
            s.onerror = () => resolve(null);
            document.head.appendChild(s);
        });
    }

    function waitForAuthSettled(fbAuth) {
        return new Promise((resolve) => {
            if (!fbAuth) return resolve(null);
            let done = false;
            const timer = setTimeout(() => {
                if (!done) { done = true; resolve(fbAuth.currentUser || null); }
            }, 1500);
            const unsub = fbAuth.onAuthStateChanged((user) => {
                if (!done) {
                    done = true;
                    clearTimeout(timer);
                    try { unsub(); } catch {}
                    resolve(user || null);
                }
            });
        });
    }

    async function checkHybridServer() {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 700);
            const res = await fetch('./api/health', { signal: controller.signal });
            clearTimeout(timer);
            if (res.ok) {
                const j = await res.json();
                hybridServerAvailable = !!j.ok;
            }
        } catch {
            hybridServerAvailable = false;
        }
        return hybridServerAvailable;
    }

    async function loadBaseJson() {
        const res = await fetch('./data/site-data.json?t=' + Date.now());
        if (!res.ok) throw new Error('Failed to load data/site-data.json');
        return await res.json();
    }

    async function loadData(forceRemote = false) {
        if (cachedData && !forceRemote) return cachedData;

        let baseData = null;
        const hasOverride = localStorage.getItem(OVERRIDE_KEY) === 'true';
        if (hasOverride && !forceRemote) {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                try { baseData = JSON.parse(raw); } catch {}
            }
        }
        if (!baseData) {
            try {
                baseData = await loadBaseJson();
                if (!hasOverride) localStorage.setItem(STORAGE_KEY, JSON.stringify(baseData));
            } catch (err) {
                const fallback = localStorage.getItem(STORAGE_KEY);
                if (fallback) baseData = JSON.parse(fallback);
                else throw err;
            }
        }

        // Check Firebase Production Mode
        const bridge = await ensureBridgeScript();
        const localFb = bridge ? bridge.getLocalConfigOverride() : null;
        const fbCfg = (localFb && localFb.apiKey) ? localFb : (baseData.firebaseConfig || {});

        if (bridge && bridge.isConfigValid(fbCfg)) {
            try {
                const { auth, db } = await bridge.init(fbCfg);
                firebaseActive = true;
                const fbUser = await waitForAuthSettled(auth);

                let localUser = getCurrentUser();
                let isAdminUser = false;

                if (fbUser) {
                    try {
                        const uDoc = await db.collection('users').doc(fbUser.uid).get();
                        if (uDoc.exists) {
                            localUser = uDoc.data();
                            setCurrentUser(localUser);
                            isAdminUser = localUser.role === 'admin';
                        } else if (!localUser || localUser.uid !== fbUser.uid) {
                            localUser = {
                                uid: fbUser.uid,
                                id: fbUser.uid,
                                username: (fbUser.email || 'user').split('@')[0].toLowerCase(),
                                email: fbUser.email,
                                role: 'user',
                                status: 'active'
                            };
                            setCurrentUser(localUser);
                        } else {
                            isAdminUser = localUser.role === 'admin';
                        }
                    } catch {}
                } else {
                    // Clear stale non-firebase session when Firebase Auth has no user
                    if (localUser && localUser.uid) {
                        setCurrentUser(null);
                    }
                }

                const liveBundle = await bridge.fetchSiteBundle(baseData, isAdminUser);
                if (liveBundle) {
                    liveBundle.firebaseConfig = Object.assign({}, liveBundle.firebaseConfig || {}, fbCfg);
                    cachedData = liveBundle;
                    return cachedData;
                } else {
                    baseData.firebaseConfig = fbCfg;
                    baseData._firebaseNotSeeded = true;
                }
            } catch (err) {
                console.warn('Firebase init/fetch fallback to static JSON:', err.message);
                firebaseActive = false;
            }
        } else {
            firebaseActive = false;
        }

        cachedData = baseData;
        return cachedData;
    }

    async function saveData(newData, { skipServer = false, skipFirebase = false } = {}) {
        newData.meta = newData.meta || {};
        newData.meta.lastUpdated = new Date().toISOString();
        cachedData = newData;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newData));
        localStorage.setItem(OVERRIDE_KEY, 'true');

        let target = 'local';
        let ok = true;
        let error = null;

        if (!skipFirebase && firebaseActive && window.DevBoxFirebase && window.DevBoxFirebase.isReady()) {
            const cur = getCurrentUser();
            if (cur && cur.role === 'admin') {
                try {
                    await window.DevBoxFirebase.saveConfigAndCatalog(newData);
                    target = 'firebase';
                } catch (e) {
                    console.warn('Firestore config save error:', e.message);
                    ok = false;
                    target = 'local-fallback';
                    error = e.message || 'Firestore write rejected';
                }
            } else {
                ok = false;
                target = 'local-fallback';
                error = 'Firebase Admin session required to sync to Firestore.';
            }
        }

        if (!skipServer && hybridServerAvailable) {
            try {
                const res = await fetch('./api/site-data', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(newData)
                });
                if (res.ok && target === 'local') target = 'hybrid-server';
            } catch {}
        }

        lastSaveReport = { ok, target, error, timestamp: new Date().toISOString() };
        return cachedData;
    }

    function getLastSaveReport() {
        return lastSaveReport;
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

    function isFirebaseMode() {
        return firebaseActive && !!(window.DevBoxFirebase && window.DevBoxFirebase.isReady());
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

    async function logout() {
        localStorage.removeItem(USER_KEY);
        if (window.DevBoxFirebase) {
            await window.DevBoxFirebase.logoutFirebase();
        }
    }

    async function updateUserPassword(currentPassword, newPassword, data) {
        if (isFirebaseMode()) {
            try {
                await window.DevBoxFirebase.changePassword(currentPassword, newPassword);
                return { ok: true };
            } catch (err) {
                return { ok: false, error: err.message || 'Failed to update password.' };
            }
        }
        const current = getCurrentUser();
        if (!current) return { ok: false, error: 'Not logged in.' };
        const users = data.users || [];
        const record = users.find(u => u.username === current.username);
        if (!record) return { ok: false, error: 'Account record not found.' };
        if (record.password !== currentPassword) return { ok: false, error: 'Current password is incorrect.' };
        if (!newPassword || newPassword.length < 6) return { ok: false, error: 'New password must be at least 6 characters.' };
        record.password = newPassword;
        await saveData(data);
        return { ok: true };
    }

    function getVotedRequests() {
        try { return JSON.parse(localStorage.getItem(VOTES_KEY) || '[]'); } catch { return []; }
    }

    async function toggleVote(reqId, data) {
        const voted = getVotedRequests();
        const req = (data.requests || []).find(r => Number(r.id) === Number(reqId));
        if (!req) return { voted: false, votes: 0 };
        const idx = voted.indexOf(Number(reqId));
        const delta = idx >= 0 ? -1 : 1;
        if (idx >= 0) {
            voted.splice(idx, 1);
            req.votes = Math.max(0, (req.votes || 1) - 1);
        } else {
            voted.push(Number(reqId));
            req.votes = (req.votes || 0) + 1;
        }
        localStorage.setItem(VOTES_KEY, JSON.stringify(voted));
        if (isFirebaseMode()) {
            await window.DevBoxFirebase.updateRequestVotes(req.id, delta);
        } else {
            await saveData(data);
        }
        return { voted: idx < 0, votes: req.votes };
    }

    async function addRequestItem(reqItem, data) {
        data.requests = data.requests || [];
        data.requests.unshift(reqItem);
        if (isFirebaseMode()) {
            await window.DevBoxFirebase.saveRequest(reqItem);
        } else {
            await saveData(data);
        }
    }

    async function updateRequestItem(reqItem, data) {
        if (isFirebaseMode()) {
            await window.DevBoxFirebase.saveRequest(reqItem);
        } else {
            await saveData(data);
        }
    }

    async function deleteRequestItem(reqId, data) {
        data.requests = (data.requests || []).filter(r => Number(r.id) !== Number(reqId));
        if (isFirebaseMode()) {
            await window.DevBoxFirebase.deleteRequest(reqId);
        } else {
            await saveData(data);
        }
    }

    async function saveScriptItem(script, data) {
        let fbOk = true;
        let fbErr = null;
        if (isFirebaseMode()) {
            try {
                await window.DevBoxFirebase.saveScript(script);
            } catch (e) {
                fbOk = false;
                fbErr = e.message || 'Firestore script save error';
            }
        }
        await saveData(data, { skipFirebase: true });
        if (isFirebaseMode()) {
            lastSaveReport = { ok: fbOk, target: fbOk ? 'firebase' : 'local-fallback', error: fbErr, timestamp: new Date().toISOString() };
        }
    }

    async function deleteScriptItem(script, data) {
        let fbOk = true;
        let fbErr = null;
        if (isFirebaseMode()) {
            try {
                await window.DevBoxFirebase.deleteScript(script.slug || script.id);
            } catch (e) {
                fbOk = false;
                fbErr = e.message || 'Firestore script delete error';
            }
        }
        await saveData(data, { skipFirebase: true });
        if (isFirebaseMode()) {
            lastSaveReport = { ok: fbOk, target: fbOk ? 'firebase' : 'local-fallback', error: fbErr, timestamp: new Date().toISOString() };
        }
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
        const cur = getCurrentUser();
        if (cur && cur.uid && isFirebaseMode()) {
            return logs.filter(l => l.uid === cur.uid || (l.username || '').toLowerCase() === (username || '').toLowerCase());
        }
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

    async function submitOrderRequest({ slug, type = 'Task', method = 'Free Task', amount = 0, transactionId = '', proofs = [], autoApprove = true }, data) {
        const user = getCurrentUser();
        const script = (data.scripts || []).find(s => s.slug === slug);
        const scriptDl = script && script.download_url ? String(script.download_url).trim() : '';
        const hasDownloadLink = !!(scriptDl && scriptDl !== '#');
        // If product has no download link yet, force pending for manual admin delivery
        const status = (autoApprove && hasDownloadLink) ? 'approved' : 'pending';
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
            uid: user && user.uid ? user.uid : '',
            username: user ? user.username : 'Guest',
            scriptSlug: slug,
            scriptTitle: script ? script.title : slug,
            type,
            method,
            amount: Number(amount || 0),
            status,
            manualDelivery: !hasDownloadLink,
            deliveryUrl: hasDownloadLink ? scriptDl : '',
            deliveryNote: '',
            licenseKey,
            zipPassword,
            transactionId: transactionId || '',
            proofs: proofs || [],
            date: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
            timestamp: new Date().toISOString()
        };
        data.unlockLogs.unshift(entry);

        if (isFirebaseMode()) {
            await window.DevBoxFirebase.saveOrder(entry);
            if (status === 'approved') {
                await window.DevBoxFirebase.incrementScriptDownloads(slug);
            }
        } else {
            await saveData(data);
        }
        return entry;
    }

    function unlockScript(slug, method, amount, data) {
        const type = String(method || '').toLowerCase().includes('donation') ? 'Donation' : 'Task';
        return submitOrderRequest({ slug, type, method, amount, autoApprove: true }, data);
    }

    async function setOrderStatus(orderId, newStatus, data, extra = {}) {
        const logs = data.unlockLogs || [];
        const order = logs.find(l => Number(l.id) === Number(orderId));
        if (!order) return null;
        order.status = newStatus;
        if (extra.deliveryUrl !== undefined) {
            order.deliveryUrl = String(extra.deliveryUrl || '').trim();
        }
        if (extra.zipPassword !== undefined && String(extra.zipPassword).trim()) {
            order.zipPassword = String(extra.zipPassword).trim();
        }
        if (extra.deliveryNote !== undefined) {
            order.deliveryNote = String(extra.deliveryNote || '').trim();
        }
        const script = (data.scripts || []).find(s => s.slug === order.scriptSlug);
        if (newStatus === 'approved') {
            if (script) {
                if (!order.zipPassword) order.zipPassword = script.zip_password || 'dev-box-open-source';
                if (script.license_api && !order.licenseKey) order.licenseKey = generateLicenseKey();
                if (!order.deliveryUrl && script.download_url && script.download_url !== '#') {
                    order.deliveryUrl = script.download_url;
                }
                script.downloads = (script.downloads || 0) + 1;
            }
            if (order.deliveryUrl && order.deliveryUrl !== '#') {
                order.manualDelivery = false;
            }
        }
        if (isFirebaseMode()) {
            await window.DevBoxFirebase.updateOrderStatus(order.id, {
                status: order.status,
                deliveryUrl: order.deliveryUrl || '',
                deliveryNote: order.deliveryNote || '',
                manualDelivery: !!order.manualDelivery,
                zipPassword: order.zipPassword || '',
                licenseKey: order.licenseKey || ''
            });
            if (newStatus === 'approved') {
                await window.DevBoxFirebase.incrementScriptDownloads(order.scriptSlug);
            }
            if (extra.alsoUpdateScript && order.deliveryUrl && script) {
                script.download_url = order.deliveryUrl;
                if (order.zipPassword) script.zip_password = order.zipPassword;
                await saveScriptItem(script, data);
            }
        } else {
            if (extra.alsoUpdateScript && order.deliveryUrl && script) {
                script.download_url = order.deliveryUrl;
                if (order.zipPassword) script.zip_password = order.zipPassword;
            }
            await saveData(data);
        }
        return order;
    }

    async function sendChatMessage(msg, data) {
        data.chatMessages = data.chatMessages || [];
        data.chatMessages.push(msg);
        if (isFirebaseMode()) {
            await window.DevBoxFirebase.saveChatMessage(msg);
        } else {
            await saveData(data);
        }
        return msg;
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

    // --- Favorites / Wishlist ---
    function getWishlist() {
        const user = getCurrentUser();
        let local = [];
        try { local = JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]'); } catch { local = []; }
        if (user && Array.isArray(user.wishlist) && user.wishlist.length > 0 && local.length === 0) {
            localStorage.setItem(WISHLIST_KEY, JSON.stringify(user.wishlist));
            return user.wishlist;
        }
        return Array.isArray(local) ? local : [];
    }

    function isWishlisted(slug) {
        if (!slug) return false;
        return getWishlist().includes(slug);
    }

    async function toggleWishlist(slug) {
        if (!slug) return { saved: false, list: [] };
        const list = getWishlist();
        const idx = list.indexOf(slug);
        let saved = false;
        if (idx >= 0) {
            list.splice(idx, 1);
            saved = false;
        } else {
            list.unshift(slug);
            saved = true;
        }
        localStorage.setItem(WISHLIST_KEY, JSON.stringify(list));
        const user = getCurrentUser();
        if (user) {
            user.wishlist = list;
            setCurrentUser(user);
            if (isFirebaseMode() && user.uid && window.DevBoxFirebase.updateUserWishlist) {
                await window.DevBoxFirebase.updateUserWishlist(user.uid, list);
            }
        }
        return { saved, list };
    }

    // --- Recently Viewed ---
    function getRecentlyViewed() {
        try {
            const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch {
            return [];
        }
    }

    function addRecentlyViewed(slug) {
        if (!slug) return;
        const list = getRecentlyViewed().filter(s => s !== slug);
        list.unshift(slug);
        localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
    }

    // --- Referral / Invite System ---
    function captureReferralFromUrl() {
        try {
            const p = new URLSearchParams(window.location.search);
            const ref = (p.get('ref') || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
            if (ref && ref.length >= 3) {
                localStorage.setItem(REF_KEY, ref);
                return ref;
            }
        } catch {}
        return localStorage.getItem(REF_KEY) || '';
    }

    function getStoredReferrer() {
        return localStorage.getItem(REF_KEY) || '';
    }

    function clearStoredReferrer() {
        localStorage.removeItem(REF_KEY);
    }

    async function getUserReferrals(username, data) {
        if (!username) return [];
        const clean = username.toLowerCase();
        if (isFirebaseMode() && window.DevBoxFirebase.getUserReferrals) {
            return await window.DevBoxFirebase.getUserReferrals(clean);
        }
        return (data && data.users ? data.users : []).filter(u => (u.referredBy || '').toLowerCase() === clean);
    }

    // --- In-App Notifications ---
    function getSeenNotificationIds() {
        try {
            const arr = JSON.parse(localStorage.getItem(NOTIF_SEEN_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch {
            return [];
        }
    }

    function markNotificationSeen(id) {
        const seen = getSeenNotificationIds();
        if (!seen.includes(id)) {
            seen.push(id);
            localStorage.setItem(NOTIF_SEEN_KEY, JSON.stringify(seen.slice(-100)));
        }
    }

    function markAllNotificationsSeen(data) {
        const list = getNotifications(data);
        const seen = getSeenNotificationIds();
        list.forEach(n => {
            if (!seen.includes(n.id)) seen.push(n.id);
        });
        localStorage.setItem(NOTIF_SEEN_KEY, JSON.stringify(seen.slice(-100)));
    }

    function getNotifications(data) {
        if (!data) return [];
        const user = getCurrentUser();
        const seen = getSeenNotificationIds();
        const items = [];
        const ann = data.announcement || {};

        if (ann.topBarEnabled && ann.topBarText) {
            const id = 'ann-bar-' + ann.topBarText.slice(0, 24);
            items.push({
                id,
                icon: 'fa-solid fa-bullhorn',
                color: 'indigo',
                title: 'Announcement',
                text: ann.topBarText,
                url: ann.topBarUrl || 'scripts.html',
                time: 'Notice',
                unread: !seen.includes(id)
            });
        }

        if (user) {
            const isAdmin = user.role === 'admin';
            if (isAdmin) {
                const pendingOrders = (data.unlockLogs || []).filter(o => (o.status || '').toLowerCase() === 'pending');
                if (pendingOrders.length > 0) {
                    const id = 'adm-pending-' + pendingOrders.length + '-' + (pendingOrders[0].id || '');
                    items.push({
                        id,
                        icon: 'fa-solid fa-paper-plane',
                        color: 'amber',
                        title: `${pendingOrders.length} Pending Order${pendingOrders.length > 1 ? 's' : ''}`,
                        text: `Latest: ${pendingOrders[0].scriptTitle || pendingOrders[0].scriptSlug} (${pendingOrders[0].username})`,
                        url: 'admin.html',
                        time: pendingOrders[0].date || 'Now',
                        unread: !seen.includes(id)
                    });
                }
                const userChats = (data.chatMessages || []).filter(m => m.sender === 'user');
                if (userChats.length > 0) {
                    const last = userChats[userChats.length - 1];
                    const id = 'adm-chat-' + last.id;
                    items.push({
                        id,
                        icon: 'fa-solid fa-comment-dots',
                        color: 'indigo',
                        title: `Support message from @${last.username || 'user'}`,
                        text: last.text || '',
                        url: 'admin.html',
                        time: last.time || 'Recent',
                        unread: !seen.includes(id)
                    });
                }
            } else {
                const myOrders = getUserOrders(data, user.username).slice(0, 6);
                myOrders.forEach(o => {
                    const st = (o.status || 'approved').toLowerCase();
                    const id = `ord-${o.id}-${st}-${o.deliveryUrl ? 'dl' : 'nodl'}`;
                    if (st === 'approved') {
                        items.push({
                            id,
                            icon: 'fa-solid fa-circle-check',
                            color: 'emerald',
                            title: o.deliveryNote ? 'Package Delivered!' : 'Download Unlocked!',
                            text: `${o.scriptTitle || o.scriptSlug}${o.deliveryNote ? ' — ' + o.deliveryNote : ' is ready to download.'}`,
                            url: 'orders.html',
                            time: o.date || 'Recent',
                            unread: !seen.includes(id)
                        });
                    } else if (st === 'pending') {
                        items.push({
                            id,
                            icon: 'fa-solid fa-hourglass-half',
                            color: 'amber',
                            title: o.manualDelivery ? 'Queued for Manual Delivery' : 'Verification Pending',
                            text: o.scriptTitle || o.scriptSlug,
                            url: 'orders.html',
                            time: o.date || 'Recent',
                            unread: !seen.includes(id)
                        });
                    } else if (st === 'rejected') {
                        items.push({
                            id,
                            icon: 'fa-solid fa-circle-xmark',
                            color: 'red',
                            title: 'Request Needs Attention',
                            text: `${o.scriptTitle || o.scriptSlug} was marked rejected.`,
                            url: 'orders.html',
                            time: o.date || 'Recent',
                            unread: !seen.includes(id)
                        });
                    }
                });

                const adminReplies = (data.chatMessages || []).filter(m =>
                    m.sender === 'admin' && ((m.uid && user.uid && m.uid === user.uid) || (m.username || '').toLowerCase() === (user.username || '').toLowerCase())
                ).slice(-3).reverse();
                adminReplies.forEach(m => {
                    const id = 'chat-adm-' + m.id;
                    items.push({
                        id,
                        icon: 'fa-solid fa-headset',
                        color: 'indigo',
                        title: 'New Support Reply',
                        text: m.text || 'Admin sent a message',
                        url: 'chat.html',
                        time: m.time || 'Recent',
                        unread: !seen.includes(id)
                    });
                });
            }
        }
        return items;
    }

    window.DevBoxStore = {
        checkHybridServer,
        loadData,
        saveData,
        getLastSaveReport,
        resetToDefault,
        hasLocalChanges,
        isHybridServer,
        isFirebaseMode,
        getCurrentUser,
        setCurrentUser,
        logout,
        updateUserPassword,
        getVotedRequests,
        toggleVote,
        addRequestItem,
        updateRequestItem,
        deleteRequestItem,
        saveScriptItem,
        deleteScriptItem,
        getUnlockedSlugs,
        getUserOrders,
        getScriptOrderStatus,
        submitOrderRequest,
        unlockScript,
        setOrderStatus,
        sendChatMessage,
        getGitHubToken,
        setGitHubToken,
        pushToGitHub,
        escapeHtml,
        formatDate,
        getWishlist,
        isWishlisted,
        toggleWishlist,
        getRecentlyViewed,
        addRecentlyViewed,
        captureReferralFromUrl,
        getStoredReferrer,
        clearStoredReferrer,
        getUserReferrals,
        getNotifications,
        markNotificationSeen,
        markAllNotificationsSeen
    };
})(window);
