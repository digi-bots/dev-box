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
                        } else {
                            localUser = {
                                uid: fbUser.uid,
                                id: fbUser.uid,
                                username: (fbUser.email || 'user').split('@')[0].toLowerCase(),
                                email: fbUser.email,
                                role: 'user',
                                status: 'active'
                            };
                            setCurrentUser(localUser);
                            isAdminUser = false;
                        }
                    } catch {
                        isAdminUser = false;
                    }
                } else {
                    // Clear any spoofed or stale localStorage user session when Firebase Auth has no signed-in user
                    if (localUser) {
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
                const protectSecrets = data?.securityConfig?.protectScriptSecrets !== false;
                await window.DevBoxFirebase.saveScript(script, protectSecrets);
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

    function isActivePro(user) {
        if (!user || !user.proExpiresAt) return false;
        const ts = new Date(user.proExpiresAt).getTime();
        return Number.isFinite(ts) && ts > Date.now();
    }

    function isProOrVip(user) {
        return !!(user && (user.vip === true || isActivePro(user)));
    }

    function getRemainingExclusiveDays(script) {
        if (!script) return 0;
        const days = Number(script.vipExclusiveDays || 0);
        if (!days || days <= 0) return 0;
        const rawDate = script.publishedAt || script.updated_at || '';
        const baseTs = rawDate ? new Date(rawDate).getTime() : Date.now();
        if (!Number.isFinite(baseTs)) return 0;
        const endTs = baseTs + days * 86400000;
        const remMs = endTs - Date.now();
        return remMs > 0 ? Math.ceil(remMs / 86400000) : 0;
    }

    async function submitOrderRequest({ slug, scriptTitle = '', type = 'Task', method = 'Free Task', amount = 0, transactionId = '', proofs = [], autoApprove = true, extra = {} }, data) {
        const user = getCurrentUser();
        const isReviewType = ['VIP Access', 'Pro Monthly', 'Sponsor Request', 'Script Submission', 'TG Seller App', 'Request Bounty', 'TG Seller Activity', 'Wallet Top-up', 'Bundle Pack'].includes(type);
        const script = (!isReviewType && slug) ? (data.scripts || []).find(s => s.slug === slug) : null;
        const scriptDl = script && script.download_url ? String(script.download_url).trim() : '';
        const hasDownloadLink = !!(scriptDl && scriptDl !== '#');

        let status = 'pending';
        if (!isReviewType) {
            // If product has no download link yet, force pending for manual admin delivery
            status = (autoApprove && hasDownloadLink) ? 'approved' : 'pending';
        }
        const licenseKey = (script && script.license_api) ? generateLicenseKey() : '';
        const zipPassword = (script && script.zip_password) || 'dev-box-open-source';

        if (status === 'approved' && !isReviewType) {
            const list = getUnlockedSlugs();
            if (!list.includes(slug)) {
                list.push(slug);
                localStorage.setItem(UNLOCKS_KEY, JSON.stringify(list));
            }
            if (script) script.downloads = (script.downloads || 0) + 1;
        }

        data.unlockLogs = data.unlockLogs || [];
        const entry = Object.assign({
            id: Date.now(),
            uid: user && user.uid ? user.uid : '',
            username: user ? user.username : 'Guest',
            scriptSlug: slug || type.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            scriptTitle: scriptTitle || (script ? script.title : slug) || type,
            type,
            method,
            amount: Number(amount || 0),
            status,
            manualDelivery: !isReviewType && !hasDownloadLink,
            deliveryUrl: (!isReviewType && hasDownloadLink) ? scriptDl : '',
            deliveryNote: '',
            licenseKey,
            zipPassword,
            transactionId: transactionId || '',
            proofs: proofs || [],
            date: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
            timestamp: new Date().toISOString()
        }, extra || {});
        data.unlockLogs.unshift(entry);

        if (isFirebaseMode()) {
            await window.DevBoxFirebase.saveOrder(entry);
            if (status === 'approved' && !isReviewType && script) {
                await window.DevBoxFirebase.incrementScriptDownloads(slug);
                if (user && user.uid && window.DevBoxFirebase.grantUserUnlockedScript) {
                    await window.DevBoxFirebase.grantUserUnlockedScript(user.uid, slug);
                }
            }
        } else {
            await saveData(data);
        }
        const alertKey = type === 'Script Submission' ? 'onScriptSubmit' : 'onOrder';
        const firstProof = Array.isArray(entry.proofs) ? entry.proofs.find(p => p && p.previewDataUrl) : null;
        sendTelegramAlert(data, alertKey, `New ${type} (#${entry.id})`, [
            `User: ${entry.username}`,
            `Item: ${entry.scriptTitle}`,
            `Amount: $${Number(entry.amount || 0).toFixed(2)} (${entry.method || '-'})`,
            entry.transactionId ? `TxID: ${entry.transactionId}` : '',
            `Status: ${entry.status}`
        ].filter(Boolean), {
            kind: 'order',
            orderId: entry.id,
            scriptSlug: entry.scriptSlug,
            uid: entry.uid,
            type: entry.type,
            status: entry.status,
            photoDataUrl: firstProof ? firstProof.previewDataUrl : ''
        });
        return entry;
    }

    function unlockScript(slug, method, amount, data) {
        const type = String(method || '').toLowerCase().includes('vip')
            ? 'VIP Instant'
            : (String(method || '').toLowerCase().includes('donation') ? 'Donation' : 'Task');
        return submitOrderRequest({ slug, type, method, amount, autoApprove: true }, data);
    }

    async function toggleUserVip(targetUser, enabled, data) {
        if (!targetUser) return;
        targetUser.vip = !!enabled;
        targetUser.vipSince = enabled ? formatDate(new Date()) : '';
        const cur = getCurrentUser();
        if (cur && ((cur.uid && cur.uid === targetUser.uid) || cur.username === targetUser.username)) {
            cur.vip = targetUser.vip;
            cur.vipSince = targetUser.vipSince;
            setCurrentUser(cur);
        }
        if (isFirebaseMode() && targetUser.uid && window.DevBoxFirebase.updateUserFields) {
            await window.DevBoxFirebase.updateUserFields(targetUser.uid, {
                vip: targetUser.vip,
                vipSince: targetUser.vipSince
            });
        } else {
            await saveData(data);
        }
    }

    async function toggleUserPro(targetUser, enabled, days = 30, data) {
        if (!targetUser) return;
        const ms = enabled ? (Date.now() + Number(days || 30) * 86400000) : 0;
        const exp = enabled ? new Date(ms).toISOString() : '';
        targetUser.proExpiresAt = exp;
        targetUser.proExpiresAtMs = ms;
        const cur = getCurrentUser();
        if (cur && ((cur.uid && cur.uid === targetUser.uid) || cur.username === targetUser.username)) {
            cur.proExpiresAt = exp;
            cur.proExpiresAtMs = ms;
            setCurrentUser(cur);
        }
        if (isFirebaseMode() && targetUser.uid && window.DevBoxFirebase.updateUserFields) {
            await window.DevBoxFirebase.updateUserFields(targetUser.uid, { proExpiresAt: exp, proExpiresAtMs: ms });
        } else if (data) {
            await saveData(data);
        }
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

        const isSpecialType = ['VIP Access', 'Pro Monthly', 'Sponsor Request', 'Script Submission', 'TG Seller App', 'Request Bounty', 'TG Seller Activity', 'Wallet Top-up', 'Bundle Pack'].includes(order.type);
        const script = !isSpecialType ? (data.scripts || []).find(s => s.slug === order.scriptSlug) : null;

        if (newStatus === 'approved') {
            if (order.type === 'Wallet Top-up') {
                const topAmt = Number(order.amount || 0);
                const targetUser = (data.users || []).find(u => (order.uid && u.uid === order.uid) || (u.username || '').toLowerCase() === (order.username || '').toLowerCase());
                const curBal = Number((targetUser && targetUser.walletBalance) || 0);
                const nextBal = Number((curBal + topAmt).toFixed(2));
                if (targetUser) targetUser.walletBalance = nextBal;
                const cur = getCurrentUser();
                if (cur && ((cur.uid && cur.uid === order.uid) || (cur.username || '').toLowerCase() === (order.username || '').toLowerCase())) {
                    cur.walletBalance = Number((Number(cur.walletBalance || 0) + topAmt).toFixed(2));
                    setCurrentUser(cur);
                }
                if (isFirebaseMode() && order.uid && window.DevBoxFirebase.updateUserFields) {
                    await window.DevBoxFirebase.updateUserFields(order.uid, { walletBalance: nextBal });
                }
                if (!order.deliveryNote) order.deliveryNote = `$${topAmt.toFixed(2)} added to your Dev-Box Wallet!`;
            } else if (order.type === 'Bundle Pack') {
                const bSlugs = Array.isArray(order.bundleSlugs) ? order.bundleSlugs : [];
                const targetUser = (data.users || []).find(u => (order.uid && u.uid === order.uid) || (u.username || '').toLowerCase() === (order.username || '').toLowerCase());
                if (targetUser) {
                    const prev = Array.isArray(targetUser.unlockedScripts) ? targetUser.unlockedScripts : [];
                    targetUser.unlockedScripts = Array.from(new Set([...prev, ...bSlugs]));
                }
                const cur = getCurrentUser();
                if (cur && ((cur.uid && cur.uid === order.uid) || (cur.username || '').toLowerCase() === (order.username || '').toLowerCase())) {
                    const list = getUnlockedSlugs();
                    bSlugs.forEach(sl => { if (!list.includes(sl)) list.push(sl); });
                    localStorage.setItem(UNLOCKS_KEY, JSON.stringify(list));
                }
                if (isFirebaseMode() && order.uid && window.DevBoxFirebase.grantUserUnlockedScriptsBatch && bSlugs.length) {
                    await window.DevBoxFirebase.grantUserUnlockedScriptsBatch(order.uid, bSlugs);
                }
                if (!order.deliveryNote) order.deliveryNote = `Bundle Pack unlocked! All ${bSlugs.length} included scripts are now ready for instant download.`;
                order.deliveryUrl = order.deliveryUrl || 'dashboard.html';
            } else if (order.type === 'VIP Access') {
                const targetUser = (data.users || []).find(u => (order.uid && u.uid === order.uid) || (u.username || '').toLowerCase() === (order.username || '').toLowerCase());
                if (targetUser) {
                    await toggleUserVip(targetUser, true, data);
                } else if (isFirebaseMode() && order.uid && window.DevBoxFirebase.updateUserFields) {
                    await window.DevBoxFirebase.updateUserFields(order.uid, { vip: true, vipSince: formatDate(new Date()) });
                }
                if (!order.deliveryNote) order.deliveryNote = 'VIP Crown Lifetime Access activated! Enjoy 1-click downloads & priority support.';
            } else if (order.type === 'Pro Monthly') {
                const days = Number((data.eventsConfig && data.eventsConfig.proMonthly && data.eventsConfig.proMonthly.durationDays) || 30);
                const targetUser = (data.users || []).find(u => (order.uid && u.uid === order.uid) || (u.username || '').toLowerCase() === (order.username || '').toLowerCase());
                if (targetUser) {
                    await toggleUserPro(targetUser, true, days, data);
                } else if (isFirebaseMode() && order.uid && window.DevBoxFirebase.updateUserFields) {
                    const ms = Date.now() + days * 86400000;
                    await window.DevBoxFirebase.updateUserFields(order.uid, { proExpiresAt: new Date(ms).toISOString(), proExpiresAtMs: ms });
                }
                if (!order.deliveryNote) order.deliveryNote = `Monthly Pro Pass activated for ${days} days! Enjoy 1-click access & priority support.`;
            } else if (order.type === 'TG Seller App') {
                const tgUser = (order.tgPayload && order.tgPayload.tgUsername) || '';
                const targetUser = (data.users || []).find(u => (order.uid && u.uid === order.uid) || (u.username || '').toLowerCase() === (order.username || '').toLowerCase());
                if (targetUser) {
                    targetUser.tgSeller = true;
                    targetUser.tgUsername = tgUser;
                }
                if (isFirebaseMode() && order.uid && window.DevBoxFirebase.updateUserFields) {
                    await window.DevBoxFirebase.updateUserFields(order.uid, { tgSeller: true, tgUsername: tgUser });
                }
                if (!order.deliveryNote) order.deliveryNote = 'Telegram Shop Seller approved! Start sharing products & submitting @adboxshopbot sales here.';
            } else if (order.type === 'TG Seller Activity') {
                const act = order.tgActivityPayload || {};
                const targetUser = (data.users || []).find(u => (order.uid && u.uid === order.uid) || (u.username || '').toLowerCase() === (order.username || '').toLowerCase());
                if (targetUser) {
                    targetUser.tgSeller = true;
                    targetUser.tgSalesCount = Number(targetUser.tgSalesCount || 0) + 1;
                    targetUser.tgSalesVolume = Number(targetUser.tgSalesVolume || 0) + Number(act.saleAmount || order.amount || 0);
                }
                if (isFirebaseMode() && order.uid && window.DevBoxFirebase.updateUserFields) {
                    await window.DevBoxFirebase.updateUserFields(order.uid, {
                        tgSeller: true,
                        tgSalesCount: targetUser ? targetUser.tgSalesCount : 1,
                        tgSalesVolume: targetUser ? targetUser.tgSalesVolume : Number(act.saleAmount || order.amount || 0)
                    });
                }
                if (!order.deliveryNote) order.deliveryNote = `Verified @adboxshopbot sale (#${act.externalOrderId || order.id})! Credited toward your seller commission & monthly bonus.`;
            } else if (order.type === 'Request Bounty') {
                const reqId = order.requestId;
                const reqItem = (data.requests || []).find(r => Number(r.id) === Number(reqId));
                if (reqItem) {
                    reqItem.bountyAmount = Number(order.amount || reqItem.bountyAmount || 0);
                    reqItem.bountyVerified = true;
                    await updateRequestItem(reqItem, data);
                }
                if (!order.deliveryNote) order.deliveryNote = `Fast-Track Bounty ($${Number(order.amount || 0).toFixed(2)}) verified! Your request is prioritized.`;
            } else if (order.type === 'Sponsor Request' && order.sponsorPayload) {
                data.sponsors = data.sponsors || [];
                const sp = order.sponsorPayload;
                const spId = 'sp-' + order.id;
                if (!data.sponsors.some(x => x.id === spId)) {
                    data.sponsors.unshift({
                        id: spId,
                        name: sp.name || order.scriptTitle,
                        url: sp.url || '#',
                        logoUrl: sp.logoUrl || 'assets/uploads/branding/dev-box-favicon.png',
                        role: sp.role || '',
                        badge: sp.pinned ? 'Pinned Sponsor' : 'Sponsored',
                        pinned: !!sp.pinned,
                        enabled: true
                    });
                    await saveData(data);
                }
                if (!order.deliveryNote) order.deliveryNote = sp.pinned ? 'Your PINNED Top Sponsor card is now live on Dev-Box!' : 'Your sponsored site card is now live on Dev-Box!';
            } else if (order.type === 'Script Submission' && order.scriptPayload) {
                const sp = Object.assign({}, order.scriptPayload);
                sp.id = sp.id || Date.now();
                sp.slug = sp.slug || (sp.title || 'script').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + String(sp.id).slice(-4);
                sp.status = 'published';
                sp.submittedBy = order.username;
                sp.featured = !!sp.featuredBoost || !!sp.featured;
                sp.vipExclusiveDays = Number(sp.vipExclusiveDays || 0);
                sp.creatorCommissionPercent = Number((data.eventsConfig && data.eventsConfig.creatorCommissionPercent) || 50);
                sp.publishedAt = new Date().toISOString();
                sp.updated_at = formatDate(new Date());
                sp.downloads = sp.downloads || 0;
                data.scripts = data.scripts || [];
                if (!data.scripts.some(x => x.slug === sp.slug)) {
                    data.scripts.unshift(sp);
                }
                await saveScriptItem(sp, data);
                order.deliveryUrl = `script.html?slug=${encodeURIComponent(sp.slug)}`;
                if (!order.deliveryNote) order.deliveryNote = `Your script has been published live${sp.featured ? ' (Featured Boost Active)' : ''}! You earn ${sp.creatorCommissionPercent}% commission on verified donations.`;
            } else if (script) {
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
            // Award Referral Commission on approved paid orders (excluding Wallet Balance spends to prevent double-credit)
            const refCfg = (data.featuresConfig && data.featuresConfig.referrals) || {};
            if (refCfg.enabled !== false && Number(order.amount || 0) > 0 && order.method !== 'Wallet Balance' && !order.referralCredited) {
                const buyer = (data.users || []).find(u => (order.uid && u.uid === order.uid) || (u.username || '').toLowerCase() === (order.username || '').toLowerCase());
                const refUsername = (buyer && buyer.referredBy) || order.referredBy || '';
                if (refUsername && refUsername.toLowerCase() !== (order.username || '').toLowerCase()) {
                    const referrer = (data.users || []).find(u => (u.username || '').toLowerCase() === refUsername.toLowerCase());
                    const pct = Number(refCfg.commissionPct || 15);
                    const comm = Number(((Number(order.amount || 0) * pct) / 100).toFixed(2));
                    if (referrer && comm > 0) {
                        referrer.walletBalance = Number((Number(referrer.walletBalance || 0) + comm).toFixed(2));
                        referrer.referralEarnings = Number((Number(referrer.referralEarnings || 0) + comm).toFixed(2));
                        referrer.referralCount = Number(referrer.referralCount || 0) + 1;
                        order.referralCredited = true;
                        if (isFirebaseMode() && referrer.uid && window.DevBoxFirebase.updateUserFields) {
                            await window.DevBoxFirebase.updateUserFields(referrer.uid, {
                                walletBalance: referrer.walletBalance,
                                referralEarnings: referrer.referralEarnings,
                                referralCount: referrer.referralCount
                            });
                        }
                    }
                }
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
            if (newStatus === 'approved' && script) {
                await window.DevBoxFirebase.incrementScriptDownloads(order.scriptSlug);
                if (order.uid && window.DevBoxFirebase.grantUserUnlockedScript) {
                    await window.DevBoxFirebase.grantUserUnlockedScript(order.uid, order.scriptSlug);
                }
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
        if (msg.sender !== 'admin') {
            sendTelegramAlert(data, 'onChat', 'New Support Message', [
                `From: ${msg.username || 'User'}`,
                `Message: ${String(msg.text || '').slice(0, 350)}`
            ], {
                kind: 'chat',
                uid: msg.uid || msg.username || 'guest',
                username: msg.username || 'User'
            });
        }
        return msg;
    }

    async function ensureScriptSecret(data, script) {
        if (!script) return script;
        if (script.download_url && script.download_url !== '#') return script;
        if (isFirebaseMode() && window.DevBoxFirebase && typeof window.DevBoxFirebase.fetchScriptSecret === 'function') {
            const sec = await window.DevBoxFirebase.fetchScriptSecret(script.slug);
            if (sec) {
                if (sec.download_url) script.download_url = sec.download_url;
                if (sec.zip_password) script.zip_password = sec.zip_password;
            }
        }
        return script;
    }

    function validateCoupon(data, rawCode, amount, scope = 'all') {
        const code = String(rawCode || '').trim().toUpperCase();
        if (!code) return { ok: false, error: 'Enter a promo code first.' };
        const eng = data.engagementConfig || {};
        if (eng.enableCoupons === false) return { ok: false, error: 'Promo codes are currently disabled.' };
        const c = (data.coupons || []).find(x => String(x.code || '').toUpperCase() === code && x.enabled !== false);
        if (!c) return { ok: false, error: 'Invalid or inactive promo code.' };
        if (c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()) {
            return { ok: false, error: 'This promo code has expired.' };
        }
        if (Number(c.maxUses || 0) > 0 && Number(c.usedCount || 0) >= Number(c.maxUses)) {
            return { ok: false, error: 'This promo code has reached its usage limit.' };
        }
        if (c.appliesTo && c.appliesTo !== 'all' && c.appliesTo !== scope) {
            return { ok: false, error: `Code only valid for ${c.appliesTo} orders.` };
        }
        const amt = Number(amount || 0);
        if (Number(c.minAmount || 0) > 0 && amt < Number(c.minAmount)) {
            return { ok: false, error: `Minimum order of $${Number(c.minAmount).toFixed(2)} required.` };
        }
        let discount = c.type === 'fixed' ? Number(c.value || 0) : (amt * (Number(c.value || 0) / 100));
        discount = Math.max(0, Math.min(amt, Number(discount.toFixed(2))));
        const finalAmount = Math.max(0.5, Number((amt - discount).toFixed(2)));
        return { ok: true, coupon: c, discount, finalAmount };
    }

    function getScriptReviews(data, slug) {
        return (data.reviews || []).filter(r => r && r.scriptSlug === slug && r.status !== 'rejected' && r.status !== 'pending');
    }

    function getScriptRatingSummary(data, slug) {
        const list = getScriptReviews(data, slug);
        if (!list.length) return { count: 0, avg: 0 };
        const sum = list.reduce((a, b) => a + Number(b.rating || 0), 0);
        return { count: list.length, avg: Number((sum / list.length).toFixed(1)) };
    }

    async function submitReview(data, { scriptSlug, rating, comment }) {
        const user = getCurrentUser();
        if (!user) throw new Error('Please log in to submit a review.');
        const eng = data.engagementConfig || {};
        if (eng.enableReviews === false) throw new Error('Reviews are currently disabled.');
        if (eng.requireApprovedOrderForReview) {
            const ord = getScriptOrderStatus(data, scriptSlug);
            const hasAccess = isProOrVip(user) || (ord && ord.status === 'approved');
            if (!hasAccess) throw new Error('Only verified buyers/unlockers can review this script.');
        }
        const cleanRating = Math.max(1, Math.min(5, parseInt(rating, 10) || 5));
        const rev = {
            id: Date.now(),
            scriptSlug,
            uid: user.uid || '',
            username: user.username || 'User',
            rating: cleanRating,
            comment: String(comment || '').trim().slice(0, 600),
            date: formatDate(new Date()),
            status: eng.autoApproveReviews === false ? 'pending' : 'approved'
        };
        data.reviews = data.reviews || [];
        data.reviews.unshift(rev);
        if (isFirebaseMode() && window.DevBoxFirebase?.saveReview) {
            await window.DevBoxFirebase.saveReview(rev);
        } else {
            await saveData(data);
        }
        return rev;
    }

    async function submitBrokenReport(data, { scriptSlug, scriptTitle, note }) {
        const user = getCurrentUser();
        if (!user) throw new Error('Please log in to report a broken link.');
        const rep = {
            id: Date.now(),
            scriptSlug,
            scriptTitle: scriptTitle || scriptSlug,
            uid: user.uid || '',
            username: user.username || 'User',
            note: String(note || 'Download link expired or broken').trim().slice(0, 400),
            date: formatDate(new Date()),
            status: 'open'
        };
        data.brokenReports = data.brokenReports || [];
        data.brokenReports.unshift(rep);
        if (isFirebaseMode() && window.DevBoxFirebase?.saveBrokenReport) {
            await window.DevBoxFirebase.saveBrokenReport(rep);
        } else {
            await saveData(data);
        }
        sendTelegramAlert(data, 'onBrokenLink', 'Broken Link Report', [
            `Script: ${rep.scriptTitle}`,
            `Reporter: ${rep.username}`,
            `Note: ${rep.note}`
        ]);
        return rep;
    }

    async function sendTelegramAlert(data, eventKey, title, lines = [], meta = {}) {
        try {
            const tg = (data && data.telegramNotifyConfig) || {};
            if (!tg.enabled) return false;
            if (eventKey && tg[eventKey] === false) return false;
            const text = `<b>[Dev-Box] ${escapeHtml(title)}</b>\n` + lines.map(l => escapeHtml(String(l))).join('\n');
            if (tg.webhookUrl) {
                const res = await fetch(tg.webhookUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text, title, eventKey, meta, action: meta.action || 'alert' })
                }).catch(() => null);
                return !!(res && res.ok);
            }
            if (isHybridServer()) {
                await fetch('/api/tg-notify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text, botToken: tg.botToken || '', chatId: tg.chatId || '' })
                }).catch(() => {});
                return true;
            }
        } catch {}
        return false;
    }

    async function postToTelegramChannel(data, { title, category, price, freeViaTasks, description, thumbnailUrl, url }) {
        const base = (data?.seoConfig?.canonicalBaseUrl || 'https://dev.adbox.pro.bd').replace(/\/+$/, '');
        let thumb = thumbnailUrl || '';
        if (thumb && !/^https?:\/\//i.test(thumb) && !thumb.startsWith('data:')) {
            thumb = `${base}/${thumb.replace(/^\/+/, '')}`;
        }
        return sendTelegramAlert(data, 'onChannelPost', title, [description || ''], {
            kind: 'channel_post',
            title,
            category: category || '',
            price,
            freeViaTasks: !!freeViaTasks,
            description: description || '',
            thumbnailUrl: thumb,
            url: url || base
        });
    }

    async function pushRawFileToGitHub({ token, owner, repo, branch = 'main', filePath, contentText, message = 'Update file via Dev-Box Admin' }) {
        if (!token || !owner || !repo || !filePath) {
            throw new Error('GitHub Owner, Repository, filePath, and Token are required.');
        }
        const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath}`;
        const headers = { 'Authorization': `Bearer ${token}`, 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json' };
        let sha = null;
        const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
        if (getRes.ok) { sha = (await getRes.json()).sha; }
        const bytes = new TextEncoder().encode(contentText);
        let binary = '';
        bytes.forEach(b => { binary += String.fromCharCode(b); });
        const body = { message, content: btoa(binary), branch };
        if (sha) body.sha = sha;
        const putRes = await fetch(apiUrl, { method: 'PUT', headers, body: JSON.stringify(body) });
        const out = await putRes.json().catch(() => ({}));
        if (!putRes.ok) throw new Error(out.message || `GitHub push failed (${putRes.status})`);
        return out;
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

    function markShowWelcomeModal() {
        sessionStorage.setItem('devbox_show_welcome', '1');
    }

    function consumeShowWelcomeModal() {
        const val = sessionStorage.getItem('devbox_show_welcome') === '1';
        if (val) sessionStorage.removeItem('devbox_show_welcome');
        return val;
    }

    function getNotifications(data) {
        if (!data) return [];
        const user = getCurrentUser();
        const seen = getSeenNotificationIds();
        const items = [];
        const ann = data.announcement || {};
        const wg = data.welcomeGuide || {};
        const ev = data.eventsConfig || {};

        if (user && wg.enabled !== false) {
            const id = 'welcome-guide-' + (user.username || 'user');
            items.push({
                id,
                icon: 'fa-solid fa-book-open',
                color: 'indigo',
                title: wg.title || 'Welcome & Quick-Start Guide',
                text: wg.welcomeMessage || 'Click to view platform instructions, giveaways & VIP perks.',
                url: '#open-welcome-guide',
                time: 'Guide',
                unread: !seen.includes(id)
            });
        }

        if (ev.luckyDraw && ev.luckyDraw.enabled) {
            const id = 'ev-lucky-' + (ev.luckyDraw.prizeText || '').slice(0, 20);
            items.push({
                id,
                icon: 'fa-solid fa-trophy',
                color: 'amber',
                title: ev.luckyDraw.title || 'Weekly Donor Lucky Draw',
                text: `${ev.luckyDraw.prizeText || '$50-$100 Giveaway'} — ${ev.luckyDraw.scheduleText || 'Every week'}`,
                url: 'events.html#lucky-draw',
                time: 'Event',
                unread: !seen.includes(id)
            });
        }

        (data.broadcastNotifications || []).filter(b => b.active !== false).slice(0, 8).forEach(b => {
            const id = 'bn-' + b.id;
            items.push({
                id,
                icon: b.type === 'release' ? 'fa-solid fa-rocket' : (b.type === 'event' ? 'fa-solid fa-gift' : 'fa-solid fa-bullhorn'),
                color: b.type === 'release' ? 'emerald' : (b.type === 'event' ? 'amber' : 'indigo'),
                title: b.title || 'Update',
                text: b.text || '',
                url: b.url || 'scripts.html',
                time: b.date || 'Notice',
                unread: !seen.includes(id)
            });
        });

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
                        title: `${pendingOrders.length} Pending Request${pendingOrders.length > 1 ? 's' : ''}`,
                        text: `Latest: ${pendingOrders[0].type || 'Order'} — ${pendingOrders[0].scriptTitle || pendingOrders[0].scriptSlug} (@${pendingOrders[0].username})`,
                        url: 'admin.html',
                        time: pendingOrders[0].date || 'Now',
                        unread: !seen.includes(id)
                    });
                }
                const userChats = (data.chatMessages || []).filter(m => m.role !== 'admin');
                if (userChats.length > 0) {
                    const last = userChats[userChats.length - 1];
                    const id = 'adm-chat-' + last.id;
                    items.push({
                        id,
                        icon: 'fa-solid fa-comment-dots',
                        color: 'indigo',
                        title: `Support message from @${last.sender || last.username || 'user'}`,
                        text: last.text || '',
                        url: 'admin.html',
                        time: last.time || 'Recent',
                        unread: !seen.includes(id)
                    });
                }
            } else {
                const myOrders = getUserOrders(data, user.username).slice(0, 8);
                myOrders.forEach(o => {
                    const st = (o.status || 'approved').toLowerCase();
                    const id = `ord-${o.id}-${st}-${o.deliveryUrl ? 'dl' : 'nodl'}`;
                    const labelMap = {
                        'VIP Access': 'VIP Crown Access',
                        'Sponsor Request': 'Sponsor Request',
                        'Script Submission': 'Your Script Post',
                        'TG Seller App': 'TG Shop Seller'
                    };
                    const kindTitle = labelMap[o.type] || (o.scriptTitle || o.scriptSlug);
                    if (st === 'approved') {
                        items.push({
                            id,
                            icon: o.type === 'VIP Access' ? 'fa-solid fa-crown' : 'fa-solid fa-circle-check',
                            color: 'emerald',
                            title: o.type === 'Script Submission' ? 'Script Approved & Live!' : (o.deliveryNote ? 'Approved & Updated!' : `${kindTitle} Approved!`),
                            text: `${o.scriptTitle || o.scriptSlug}${o.deliveryNote ? ' — ' + o.deliveryNote : ' is active/unlocked.'}`,
                            url: o.type === 'Script Submission' && o.deliveryUrl ? o.deliveryUrl : 'orders.html',
                            time: o.date || 'Recent',
                            unread: !seen.includes(id)
                        });
                    } else if (st === 'pending') {
                        items.push({
                            id,
                            icon: 'fa-solid fa-hourglass-half',
                            color: 'amber',
                            title: o.manualDelivery ? 'Queued for Manual Delivery' : `${kindTitle} Pending Review`,
                            text: o.scriptTitle || o.scriptSlug,
                            url: o.type === 'Script Submission' ? 'submit-script.html' : 'orders.html',
                            time: o.date || 'Recent',
                            unread: !seen.includes(id)
                        });
                    } else if (st === 'rejected') {
                        items.push({
                            id,
                            icon: 'fa-solid fa-circle-xmark',
                            color: 'red',
                            title: `${kindTitle} Rejected`,
                            text: `${o.scriptTitle || o.scriptSlug}${o.deliveryNote ? ' — ' + o.deliveryNote : ''}`,
                            url: o.type === 'Script Submission' ? 'submit-script.html' : 'orders.html',
                            time: o.date || 'Recent',
                            unread: !seen.includes(id)
                        });
                    }
                });

                const adminReplies = (data.chatMessages || []).filter(m =>
                    m.role === 'admin' && ((m.uid && user.uid && m.uid === user.uid) || (m.username || '').toLowerCase() === (user.username || '').toLowerCase())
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

    // --- Pro Features: Multi-Currency, Flash Sale, Wallet, Bundles, Signed Downloads ---
    const CURRENCY_KEY = 'devbox_currency';

    function getFeaturesConfig(data) {
        return (data && data.featuresConfig) || {};
    }

    function getCurrency(data) {
        const cfg = getFeaturesConfig(data).currency || {};
        if (cfg.enabled === false) return 'USD';
        const saved = localStorage.getItem(CURRENCY_KEY);
        if (saved === 'BDT' || saved === 'USD') return saved;
        return cfg.defaultCurrency === 'BDT' ? 'BDT' : 'USD';
    }

    function setCurrency(code) {
        localStorage.setItem(CURRENCY_KEY, code === 'BDT' ? 'BDT' : 'USD');
    }

    function convertUsdToBdt(usdAmount, data) {
        const rate = Number(((getFeaturesConfig(data).currency || {}).bdtRate) || 120);
        return Math.round(Number(usdAmount || 0) * rate);
    }

    function formatPrice(usdAmount, data, forceCurrency = null) {
        const num = Number(usdAmount || 0);
        const cur = forceCurrency || getCurrency(data);
        if (cur === 'BDT') {
            return '৳' + convertUsdToBdt(num, data).toLocaleString('en-US');
        }
        return '$' + num.toFixed(2);
    }

    function getActiveFlashSale(data) {
        const fs = getFeaturesConfig(data).flashSale || {};
        if (!fs.enabled) return null;
        const pct = Number(fs.discountPct || 0);
        if (pct <= 0) return null;
        if (fs.endsAt) {
            const endMs = new Date(fs.endsAt).getTime();
            if (Number.isFinite(endMs) && endMs <= Date.now()) return null;
        }
        return {
            title: fs.title || `Flash Sale — ${pct}% OFF!`,
            badgeText: fs.badgeText || 'FLASH SALE',
            discountPct: Math.min(90, pct),
            endsAt: fs.endsAt || ''
        };
    }

    function getDiscountedPrice(usdAmount, data) {
        const base = Number(usdAmount || 0);
        const fs = getActiveFlashSale(data);
        if (!fs || base <= 0) return { original: base, final: base, discountPct: 0, onSale: false };
        const final = Math.max(0.5, Number((base * (1 - fs.discountPct / 100)).toFixed(2)));
        return { original: base, final, discountPct: fs.discountPct, onSale: true, badgeText: fs.badgeText };
    }

    function getUserWalletBalance(user) {
        return Number((user && user.walletBalance) || 0);
    }

    async function creditUserWallet(targetUser, amountDelta, data) {
        if (!targetUser) return 0;
        const nextBal = Math.max(0, Number((Number(targetUser.walletBalance || 0) + Number(amountDelta || 0)).toFixed(2)));
        targetUser.walletBalance = nextBal;
        const cur = getCurrentUser();
        if (cur && ((cur.uid && cur.uid === targetUser.uid) || (cur.username || '').toLowerCase() === (targetUser.username || '').toLowerCase())) {
            cur.walletBalance = nextBal;
            setCurrentUser(cur);
        }
        if (isFirebaseMode() && targetUser.uid && window.DevBoxFirebase.updateUserFields) {
            await window.DevBoxFirebase.updateUserFields(targetUser.uid, { walletBalance: nextBal });
        } else if (data) {
            await saveData(data);
        }
        return nextBal;
    }

    async function payWithWallet({ slug, scriptTitle = '', type = 'Donation', amount = 0, bundleSlugs = [], extra = {} }, data) {
        const user = getCurrentUser();
        if (!user) throw new Error('Please sign in first.');
        const cost = Number(amount || 0);
        if (getUserWalletBalance(user) < cost) throw new Error('Insufficient wallet balance.');

        const tg = (data && data.telegramNotifyConfig) || {};
        const webhookUrl = String(tg.webhookUrl || '').trim();
        if (isFirebaseMode() && webhookUrl) {
            const idToken = window.DevBoxFirebase && window.DevBoxFirebase.getIdToken ? await window.DevBoxFirebase.getIdToken() : '';
            if (idToken) {
                const res = await fetch(webhookUrl.replace(/\/+$/, '') + '/wallet-pay', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ idToken, slug, scriptTitle, type, amount: cost, bundleSlugs, extra })
                });
                const json = await res.json().catch(() => ({}));
                if (res.ok && json.ok) {
                    user.walletBalance = Number(json.newBalance);
                    if (type === 'Bundle Pack' && bundleSlugs.length) {
                        const list = getUnlockedSlugs();
                        bundleSlugs.forEach(s => { if (!list.includes(s)) list.push(s); });
                        localStorage.setItem(UNLOCKS_KEY, JSON.stringify(list));
                    } else if (slug && !['VIP Access', 'Pro Monthly'].includes(type)) {
                        const list = getUnlockedSlugs();
                        if (!list.includes(slug)) { list.push(slug); localStorage.setItem(UNLOCKS_KEY, JSON.stringify(list)); }
                    }
                    setCurrentUser(user);
                    return json.order;
                }
                if (json.error) throw new Error(json.error);
            }
        }

        // Hybrid JSON direct deduction or pending wallet-pay fallback in Firebase
        if (!isFirebaseMode()) {
            await creditUserWallet(user, -cost, data);
            const entry = await submitOrderRequest({
                slug, scriptTitle, type, method: 'Wallet Balance', amount: cost,
                transactionId: 'WLT-' + Date.now(), autoApprove: true,
                extra: Object.assign({ bundleSlugs }, extra || {})
            }, data);
            if (['Bundle Pack', 'VIP Access', 'Pro Monthly'].includes(type)) {
                await setOrderStatus(entry.id, 'approved', data);
            }
            return entry;
        }
        return await submitOrderRequest({
            slug, scriptTitle, type, method: 'Wallet Balance', amount: cost,
            transactionId: 'WLT-' + Date.now(), autoApprove: false,
            extra: Object.assign({ bundleSlugs }, extra || {})
        }, data);
    }

    function getBundles(data) {
        return ((data && data.bundles) || []).filter(b => b && b.enabled !== false);
    }

    function getBundleById(data, id) {
        return getBundles(data).find(b => String(b.id) === String(id)) || null;
    }

    async function getSecureDownloadUrl(data, slug, rawUrl) {
        const sdCfg = getFeaturesConfig(data).signedDownloads || {};
        const webhookUrl = String((data && data.telegramNotifyConfig && data.telegramNotifyConfig.webhookUrl) || '').trim();
        if (!sdCfg.enabled || !webhookUrl || !slug) return rawUrl;
        try {
            const idToken = (isFirebaseMode() && window.DevBoxFirebase && window.DevBoxFirebase.getIdToken)
                ? await window.DevBoxFirebase.getIdToken()
                : '';
            const res = await fetch(webhookUrl.replace(/\/+$/, '') + '/sign-download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ slug, idToken, rawUrl, ttlMinutes: Number(sdCfg.ttlMinutes || 10) })
            });
            const j = await res.json().catch(() => ({}));
            if (res.ok && j.ok && j.signedUrl) return j.signedUrl;
        } catch {}
        return rawUrl;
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
        toggleUserVip,
        toggleUserPro,
        isActivePro,
        isProOrVip,
        getRemainingExclusiveDays,
        sendChatMessage,
        ensureScriptSecret,
        validateCoupon,
        getScriptReviews,
        getScriptRatingSummary,
        submitReview,
        submitBrokenReport,
        sendTelegramAlert,
        postToTelegramChannel,
        pushRawFileToGitHub,
        markShowWelcomeModal,
        consumeShowWelcomeModal,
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
        markAllNotificationsSeen,
        getFeaturesConfig,
        getCurrency,
        setCurrency,
        convertUsdToBdt,
        formatPrice,
        getActiveFlashSale,
        getDiscountedPrice,
        getUserWalletBalance,
        creditUserWallet,
        payWithWallet,
        getBundles,
        getBundleById,
        getSecureDownloadUrl
    };
})(window);
