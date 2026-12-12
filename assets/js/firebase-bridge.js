/**
 * Dev-Box Firebase Production Bridge (Cloud Firestore + Firebase Authentication)
 * Dynamically loads Firebase v10 Compat SDK only when Firebase Production Mode is enabled.
 */
(function (window) {
    const FB_SDK_VER = '10.14.1';
    const FB_CONFIG_KEY = 'devbox_firebase_config_override';

    let sdkPromise = null;
    let fbApp = null;
    let fbAuth = null;
    let fbDb = null;
    let currentConfig = null;

    function getLocalConfigOverride() {
        try {
            const raw = localStorage.getItem(FB_CONFIG_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function setLocalConfigOverride(cfg) {
        if (cfg) localStorage.setItem(FB_CONFIG_KEY, JSON.stringify(cfg));
        else localStorage.removeItem(FB_CONFIG_KEY);
    }

    function isConfigValid(cfg) {
        return !!(cfg && cfg.enabled && cfg.apiKey && cfg.projectId);
    }

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            if (document.querySelector(`script[src="${src}"]`)) {
                resolve();
                return;
            }
            const s = document.createElement('script');
            s.src = src;
            s.async = false;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error('Failed to load Firebase SDK: ' + src));
            document.head.appendChild(s);
        });
    }

    async function loadSdk() {
        if (window.firebase && window.firebase.firestore && window.firebase.auth) return;
        if (!sdkPromise) {
            sdkPromise = (async () => {
                await loadScript(`https://www.gstatic.com/firebasejs/${FB_SDK_VER}/firebase-app-compat.js`);
                await loadScript(`https://www.gstatic.com/firebasejs/${FB_SDK_VER}/firebase-auth-compat.js`);
                await loadScript(`https://www.gstatic.com/firebasejs/${FB_SDK_VER}/firebase-firestore-compat.js`);
            })();
        }
        await sdkPromise;
    }

    async function init(cfg) {
        if (!cfg || !cfg.apiKey || !cfg.projectId) {
            throw new Error('Firebase apiKey and projectId are required.');
        }
        await loadSdk();
        const sig = `${cfg.apiKey}|${cfg.projectId}`;
        if (fbApp && currentConfig && `${currentConfig.apiKey}|${currentConfig.projectId}` === sig) {
            return { app: fbApp, auth: fbAuth, db: fbDb };
        }
        if (window.firebase.apps && window.firebase.apps.length > 0) {
            // Re-use or re-init named app if config changed
            const existing = window.firebase.apps.find(a => a.name === 'devbox-prod') || window.firebase.apps[0];
            if (existing && existing.options && existing.options.projectId === cfg.projectId) {
                fbApp = existing;
            } else {
                fbApp = window.firebase.initializeApp({
                    apiKey: cfg.apiKey,
                    authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
                    projectId: cfg.projectId,
                    storageBucket: cfg.storageBucket || `${cfg.projectId}.appspot.com`,
                    messagingSenderId: cfg.messagingSenderId || '',
                    appId: cfg.appId || ''
                }, 'devbox-prod-' + Date.now());
            }
        } else {
            fbApp = window.firebase.initializeApp({
                apiKey: cfg.apiKey,
                authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
                projectId: cfg.projectId,
                storageBucket: cfg.storageBucket || `${cfg.projectId}.appspot.com`,
                messagingSenderId: cfg.messagingSenderId || '',
                appId: cfg.appId || ''
            });
        }
        fbAuth = fbApp.auth();
        fbDb = fbApp.firestore();
        currentConfig = Object.assign({}, cfg);
        return { app: fbApp, auth: fbAuth, db: fbDb };
    }

    function isReady() {
        return !!(fbDb && fbAuth && currentConfig && currentConfig.enabled);
    }

    function getAuth() { return fbAuth; }
    function getDb() { return fbDb; }

    async function fetchSiteBundle(fallbackData, isAdminUser = false) {
        if (!fbDb) return null;
        const siteSnap = await fbDb.collection('config').doc('site').get();
        if (!siteSnap.exists) {
            return null; // Not seeded yet
        }
        const siteDoc = siteSnap.data() || {};
        const scriptsSnap = await fbDb.collection('scripts').get();
        const scripts = [];
        scriptsSnap.forEach(doc => scripts.push(doc.data()));
        scripts.sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));

        const reqSnap = await fbDb.collection('requests').get();
        const requests = [];
        reqSnap.forEach(doc => requests.push(doc.data()));
        requests.sort((a, b) => (Number(b.votes) || 0) - (Number(a.votes) || 0));

        let adminDoc = {};
        if (isAdminUser) {
            try {
                const aSnap = await fbDb.collection('config').doc('admin').get();
                if (aSnap.exists) adminDoc = aSnap.data() || {};
            } catch {}
        }

        let reviews = fallbackData?.reviews || [];
        try {
            const revSnap = await fbDb.collection('reviews').get();
            if (!revSnap.empty) {
                reviews = revSnap.docs.map(d => d.data()).sort((a, b) => Number(b.id) - Number(a.id));
            }
        } catch {}

        const merged = Object.assign({}, fallbackData || {}, siteDoc, {
            scripts: scripts.length ? scripts : (fallbackData?.scripts || []),
            requests: requests.length ? requests : (fallbackData?.requests || []),
            reviews,
            featuresConfig: Object.assign({}, fallbackData?.featuresConfig || {}, siteDoc.featuresConfig || {}),
            bundles: Array.isArray(siteDoc.bundles) ? siteDoc.bundles : (fallbackData?.bundles || []),
            adminConfig: Object.assign({}, fallbackData?.adminConfig || {}, adminDoc)
        });
        if (adminDoc.telegramSecrets && merged.telegramNotifyConfig) {
            merged.telegramNotifyConfig = Object.assign({}, merged.telegramNotifyConfig, adminDoc.telegramSecrets);
        }

        // If signed in, also fetch user's orders, chats, broken reports & script secrets
        const authUser = fbAuth && fbAuth.currentUser;
        if (authUser) {
            try {
                if (isAdminUser) {
                    const [ordSnap, usrSnap, chatSnap, repSnap, secSnap] = await Promise.all([
                        fbDb.collection('orders').get(),
                        fbDb.collection('users').get(),
                        fbDb.collection('chats').get(),
                        fbDb.collection('broken_reports').get().catch(() => ({ docs: [] })),
                        fbDb.collection('script_secrets').get().catch(() => ({ docs: [] }))
                    ]);
                    merged.unlockLogs = ordSnap.docs.map(d => d.data()).sort((a, b) => Number(b.id) - Number(a.id));
                    merged.users = usrSnap.docs.map(d => d.data());
                    merged.chatMessages = chatSnap.docs.map(d => d.data()).sort((a, b) => Number(a.id) - Number(b.id));
                    merged.brokenReports = repSnap.docs.map(d => d.data()).sort((a, b) => Number(b.id) - Number(a.id));
                    const secMap = {};
                    secSnap.docs.forEach(d => { const x = d.data(); if (x && x.slug) secMap[x.slug] = x; });
                    merged.scripts.forEach(s => {
                        const sec = secMap[s.slug];
                        if (sec) {
                            if (sec.download_url) s.download_url = sec.download_url;
                            if (sec.zip_password) s.zip_password = sec.zip_password;
                        }
                    });
                } else {
                    const [ordSnap, chatSnap, repSnap] = await Promise.all([
                        fbDb.collection('orders').where('uid', '==', authUser.uid).get(),
                        fbDb.collection('chats').where('uid', '==', authUser.uid).get(),
                        fbDb.collection('broken_reports').where('uid', '==', authUser.uid).get().catch(() => ({ docs: [] }))
                    ]);
                    merged.unlockLogs = ordSnap.docs.map(d => d.data()).sort((a, b) => Number(b.id) - Number(a.id));
                    merged.chatMessages = chatSnap.docs.map(d => d.data()).sort((a, b) => Number(a.id) - Number(b.id));
                    merged.brokenReports = repSnap.docs.map(d => d.data()).sort((a, b) => Number(b.id) - Number(a.id));
                }
            } catch (e) {
                console.warn('Firestore private collections fetch warning:', e.message);
            }
        } else {
            merged.unlockLogs = [];
            merged.chatMessages = [];
            merged.brokenReports = [];
        }

        return merged;
    }

    function buildSitePayload(data) {
        const tg = data.telegramNotifyConfig || {};
        return {
            meta: data.meta || {},
            branding: data.branding || {},
            hero: data.hero || {},
            menus: data.menus || {},
            categories: data.categories || [],
            pages: data.pages || {},
            pageCopy: data.pageCopy || {},
            paymentMethods: data.paymentMethods || [],
            promoTasks: data.promoTasks || [],
            videoTaskSteps: data.videoTaskSteps || [],
            taskSettings: data.taskSettings || {},
            dashboardConfig: data.dashboardConfig || {},
            announcement: data.announcement || {},
            welcomeGuide: data.welcomeGuide || {},
            eventsConfig: data.eventsConfig || {},
            sponsors: data.sponsors || [],
            importedDrafts: data.importedDrafts || [],
            importSources: data.importSources || [],
            importSettings: data.importSettings || {},
            securityConfig: data.securityConfig || {},
            coupons: data.coupons || [],
            seoConfig: data.seoConfig || {},
            engagementConfig: data.engagementConfig || {},
            featuresConfig: data.featuresConfig || {},
            bundles: data.bundles || [],
            telegramNotifyConfig: {
                enabled: !!tg.enabled,
                webhookUrl: tg.webhookUrl || '',
                onOrder: tg.onOrder !== false,
                onChat: tg.onChat !== false,
                onBrokenLink: tg.onBrokenLink !== false,
                onScriptSubmit: tg.onScriptSubmit !== false,
                onChannelPost: tg.onChannelPost !== false,
                onNewUser: !!tg.onNewUser
            },
            broadcastNotifications: data.broadcastNotifications || [],
            firebaseConfig: data.firebaseConfig || {}
        };
    }

    function splitScriptForVault(script, protectSecrets = true) {
        if (!protectSecrets) return { publicScript: script, secretDoc: null };
        const docId = String(script.slug || script.id);
        const secretDoc = {
            slug: docId,
            download_url: script.download_url || '',
            zip_password: script.zip_password || ''
        };
        const publicScript = Object.assign({}, script, {
            download_url: '',
            zip_password: '',
            hasSecretVault: true
        });
        return { publicScript, secretDoc };
    }

    async function seedAllToFirestore(data) {
        if (!fbDb) throw new Error('Firebase is not initialized.');
        const protectSecrets = data.securityConfig?.protectScriptSecrets !== false;

        // 1. config/site
        await fbDb.collection('config').doc('site').set(buildSitePayload(data));

        // 2. config/admin (keeps GitHub metadata & private Telegram botToken/chatId out of public config/site)
        const adm = data.adminConfig || {};
        const tg = data.telegramNotifyConfig || {};
        await fbDb.collection('config').doc('admin').set({
            adminEmail: adm.adminEmail || 'admin@dev-box.com',
            github: adm.github || {},
            telegramSecrets: {
                botToken: tg.botToken || '',
                chatId: tg.chatId || ''
            }
        });

        // 3. scripts & script_secrets (chunked in batches of 200 pairs)
        const scripts = data.scripts || [];
        for (let i = 0; i < scripts.length; i += 200) {
            const batch = fbDb.batch();
            scripts.slice(i, i + 200).forEach(s => {
                const docId = String(s.slug || s.id);
                const { publicScript, secretDoc } = splitScriptForVault(s, protectSecrets);
                batch.set(fbDb.collection('scripts').doc(docId), publicScript);
                if (secretDoc) {
                    batch.set(fbDb.collection('script_secrets').doc(docId), secretDoc);
                }
            });
            await batch.commit();
        }

        // 4. requests
        const reqs = data.requests || [];
        for (let i = 0; i < reqs.length; i += 400) {
            const batch = fbDb.batch();
            reqs.slice(i, i + 400).forEach(r => {
                batch.set(fbDb.collection('requests').doc(String(r.id)), r);
            });
            await batch.commit();
        }

        return { scripts: scripts.length, requests: reqs.length };
    }

    async function saveConfigAndCatalog(data) {
        if (!fbDb) return;
        await fbDb.collection('config').doc('site').set(buildSitePayload(data));
        try {
            const adm = data.adminConfig || {};
            const tg = data.telegramNotifyConfig || {};
            await fbDb.collection('config').doc('admin').set({
                adminEmail: adm.adminEmail || 'admin@dev-box.com',
                github: adm.github || {},
                telegramSecrets: {
                    botToken: tg.botToken || '',
                    chatId: tg.chatId || ''
                }
            });
        } catch {}
    }

    async function saveScript(script, protectSecrets = true) {
        if (!fbDb) return;
        const docId = String(script.slug || script.id);
        let vaultOk = false;
        const { publicScript, secretDoc } = splitScriptForVault(script, protectSecrets);
        if (secretDoc) {
            try {
                await fbDb.collection('script_secrets').doc(docId).set(secretDoc);
                vaultOk = true;
            } catch {
                vaultOk = false;
            }
        }
        await fbDb.collection('scripts').doc(docId).set(vaultOk ? publicScript : script);
    }

    async function migrateAllScriptSecrets(scripts = []) {
        if (!fbDb) throw new Error('Firebase is not initialized.');
        let count = 0;
        for (let i = 0; i < scripts.length; i += 200) {
            const batch = fbDb.batch();
            scripts.slice(i, i + 200).forEach(s => {
                const docId = String(s.slug || s.id);
                const { publicScript, secretDoc } = splitScriptForVault(s, true);
                batch.set(fbDb.collection('scripts').doc(docId), publicScript);
                batch.set(fbDb.collection('script_secrets').doc(docId), secretDoc);
                count++;
            });
            await batch.commit();
        }
        return count;
    }

    async function fetchScriptSecret(slug) {
        if (!fbDb || !slug) return null;
        try {
            const snap = await fbDb.collection('script_secrets').doc(String(slug)).get();
            return snap.exists ? snap.data() : null;
        } catch {
            return null;
        }
    }

    async function grantUserUnlockedScript(uid, slug) {
        if (!fbDb || !uid || !slug || !window.firebase?.firestore?.FieldValue) return;
        try {
            await fbDb.collection('users').doc(uid).update({
                unlockedScripts: window.firebase.firestore.FieldValue.arrayUnion(String(slug))
            });
        } catch {}
    }

    async function grantUserUnlockedScriptsBatch(uid, slugs = []) {
        if (!fbDb || !uid || !Array.isArray(slugs) || !slugs.length || !window.firebase?.firestore?.FieldValue) return;
        try {
            await fbDb.collection('users').doc(uid).update({
                unlockedScripts: window.firebase.firestore.FieldValue.arrayUnion(...slugs.map(String))
            });
        } catch {}
    }

    async function getIdToken() {
        if (!fbAuth || !fbAuth.currentUser) return '';
        try {
            return await fbAuth.currentUser.getIdToken();
        } catch {
            return '';
        }
    }

    async function saveReview(rev) {
        if (!fbDb) return;
        await fbDb.collection('reviews').doc(String(rev.id)).set(rev);
    }

    async function updateReview(revId, fields) {
        if (!fbDb) return;
        await fbDb.collection('reviews').doc(String(revId)).update(fields);
    }

    async function deleteReview(revId) {
        if (!fbDb) return;
        await fbDb.collection('reviews').doc(String(revId)).delete();
    }

    async function saveBrokenReport(rep) {
        if (!fbDb) return;
        await fbDb.collection('broken_reports').doc(String(rep.id)).set(rep);
    }

    async function updateBrokenReport(repId, fields) {
        if (!fbDb) return;
        await fbDb.collection('broken_reports').doc(String(repId)).update(fields);
    }

    async function deleteBrokenReport(repId) {
        if (!fbDb) return;
        await fbDb.collection('broken_reports').doc(String(repId)).delete();
    }

    async function deleteScript(slugOrId) {
        if (!fbDb) return;
        await fbDb.collection('scripts').doc(String(slugOrId)).delete();
    }

    async function saveRequest(reqItem) {
        if (!fbDb) return;
        await fbDb.collection('requests').doc(String(reqItem.id)).set(reqItem);
    }

    async function deleteRequest(reqId) {
        if (!fbDb) return;
        await fbDb.collection('requests').doc(String(reqId)).delete();
    }

    async function incrementScriptDownloads(slug) {
        if (!fbDb || !window.firebase?.firestore?.FieldValue) return;
        try {
            await fbDb.collection('scripts').doc(String(slug)).update({
                downloads: window.firebase.firestore.FieldValue.increment(1)
            });
        } catch {}
    }

    async function updateRequestVotes(reqId, delta) {
        if (!fbDb || !window.firebase?.firestore?.FieldValue) return;
        try {
            await fbDb.collection('requests').doc(String(reqId)).update({
                votes: window.firebase.firestore.FieldValue.increment(delta)
            });
        } catch {}
    }

    async function saveOrder(order) {
        if (!fbDb) return;
        await fbDb.collection('orders').doc(String(order.id)).set(order);
    }

    async function updateOrderStatus(orderId, fields) {
        if (!fbDb) return;
        await fbDb.collection('orders').doc(String(orderId)).update(fields);
    }

    async function saveChatMessage(msg) {
        if (!fbDb) return;
        await fbDb.collection('chats').doc(String(msg.id)).set(msg);
    }

    function subscribeChats(uid, isAdminUser, callback) {
        if (!fbDb) return () => {};
        let q = fbDb.collection('chats');
        if (!isAdminUser && uid) q = q.where('uid', '==', uid);
        return q.onSnapshot(snap => {
            const list = snap.docs.map(d => d.data()).sort((a, b) => Number(a.id) - Number(b.id));
            callback(list);
        }, err => console.warn('Chat snapshot err:', err.message));
    }

    async function loginWithUsernameOrEmail(identifier, password) {
        if (!fbAuth || !fbDb) throw new Error('Firebase is not initialized.');
        let email = identifier.trim();
        if (!email.includes('@')) {
            const snap = await fbDb.collection('users').where('username', '==', email.toLowerCase()).limit(1).get();
            if (snap.empty) throw new Error('Username not found.');
            email = snap.docs[0].data().email;
        }
        const cred = await fbAuth.signInWithEmailAndPassword(email, password);
        const uDoc = await fbDb.collection('users').doc(cred.user.uid).get();
        let profile = uDoc.exists ? uDoc.data() : {
            uid: cred.user.uid,
            username: email.split('@')[0].toLowerCase(),
            email: cred.user.email,
            role: 'user',
            status: 'active',
            joined: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
        };
        if (!uDoc.exists) {
            await fbDb.collection('users').doc(cred.user.uid).set(profile);
        }
        return profile;
    }

    async function registerAccount({ username, email, password, role = 'user', referredBy = '' }) {
        if (!fbAuth || !fbDb) throw new Error('Firebase is not initialized.');
        const cleanUser = username.trim().toLowerCase();
        const existing = await fbDb.collection('users').where('username', '==', cleanUser).limit(1).get();
        if (!existing.empty) {
            throw new Error('Username already exists. Please choose another.');
        }
        const cleanRef = (referredBy || '').trim().toLowerCase();
        const validRef = cleanRef && cleanRef !== cleanUser ? cleanRef : '';
        const cred = await fbAuth.createUserWithEmailAndPassword(email.trim(), password);
        const profile = {
            uid: cred.user.uid,
            id: cred.user.uid,
            username: cleanUser,
            email: email.trim(),
            role,
            status: 'active',
            referredBy: validRef,
            wishlist: [],
            joined: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
        };
        await fbDb.collection('users').doc(cred.user.uid).set(profile);
        return profile;
    }

    async function updateUserWishlist(uid, wishlist) {
        if (!fbDb || !uid) return;
        try {
            await fbDb.collection('users').doc(uid).update({ wishlist: Array.isArray(wishlist) ? wishlist : [] });
        } catch {}
    }

    async function updateUserFields(uid, fields) {
        if (!fbDb || !uid || !fields) return;
        await fbDb.collection('users').doc(uid).update(fields);
    }

    async function verifyLiveAdmin() {
        if (!fbAuth || !fbDb || !fbAuth.currentUser) return false;
        try {
            const snap = await fbDb.collection('users').doc(fbAuth.currentUser.uid).get();
            return !!(snap.exists && snap.data().role === 'admin');
        } catch {
            return false;
        }
    }

    async function getUserReferrals(username) {
        if (!fbDb || !username) return [];
        try {
            const snap = await fbDb.collection('users').where('referredBy', '==', username.toLowerCase()).get();
            return snap.docs.map(d => d.data());
        } catch {
            return [];
        }
    }

    async function changePassword(currentPassword, newPassword) {
        if (!fbAuth || !fbAuth.currentUser) throw new Error('Please sign in again first.');
        const user = fbAuth.currentUser;
        const cred = window.firebase.auth.EmailAuthProvider.credential(user.email, currentPassword);
        await user.reauthenticateWithCredential(cred);
        await user.updatePassword(newPassword);
    }

    async function logoutFirebase() {
        if (fbAuth) {
            try { await fbAuth.signOut(); } catch {}
        }
    }

    async function compressImageFile(file, maxWidth = 720, quality = 0.65) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = function (ev) {
                const img = new Image();
                img.onload = function () {
                    const ratio = Math.min(1, maxWidth / img.width);
                    const w = Math.round(img.width * ratio);
                    const h = Math.round(img.height * ratio);
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, w, h);
                    resolve(canvas.toDataURL('image/jpeg', quality));
                };
                img.onerror = () => resolve(ev.target.result);
                img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    window.DevBoxFirebase = {
        getLocalConfigOverride,
        setLocalConfigOverride,
        isConfigValid,
        init,
        isReady,
        getAuth,
        getDb,
        fetchSiteBundle,
        seedAllToFirestore,
        saveConfigAndCatalog,
        saveScript,
        migrateAllScriptSecrets,
        fetchScriptSecret,
        grantUserUnlockedScript,
        grantUserUnlockedScriptsBatch,
        getIdToken,
        saveReview,
        updateReview,
        deleteReview,
        saveBrokenReport,
        updateBrokenReport,
        deleteBrokenReport,
        deleteScript,
        saveRequest,
        deleteRequest,
        incrementScriptDownloads,
        updateRequestVotes,
        saveOrder,
        updateOrderStatus,
        saveChatMessage,
        subscribeChats,
        loginWithUsernameOrEmail,
        registerAccount,
        updateUserWishlist,
        updateUserFields,
        verifyLiveAdmin,
        getUserReferrals,
        changePassword,
        logoutFirebase,
        compressImageFile
    };
})(window);
