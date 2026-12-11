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

        const merged = Object.assign({}, fallbackData || {}, siteDoc, {
            scripts: scripts.length ? scripts : (fallbackData?.scripts || []),
            requests: requests.length ? requests : (fallbackData?.requests || []),
            adminConfig: Object.assign({}, fallbackData?.adminConfig || {}, adminDoc)
        });

        // If signed in, also fetch user's orders & chats (or all if admin)
        const authUser = fbAuth && fbAuth.currentUser;
        if (authUser) {
            try {
                if (isAdminUser) {
                    const [ordSnap, usrSnap, chatSnap] = await Promise.all([
                        fbDb.collection('orders').get(),
                        fbDb.collection('users').get(),
                        fbDb.collection('chats').get()
                    ]);
                    merged.unlockLogs = ordSnap.docs.map(d => d.data()).sort((a, b) => Number(b.id) - Number(a.id));
                    merged.users = usrSnap.docs.map(d => d.data());
                    merged.chatMessages = chatSnap.docs.map(d => d.data()).sort((a, b) => Number(a.id) - Number(b.id));
                } else {
                    const [ordSnap, chatSnap] = await Promise.all([
                        fbDb.collection('orders').where('uid', '==', authUser.uid).get(),
                        fbDb.collection('chats').where('uid', '==', authUser.uid).get()
                    ]);
                    merged.unlockLogs = ordSnap.docs.map(d => d.data()).sort((a, b) => Number(b.id) - Number(a.id));
                    merged.chatMessages = chatSnap.docs.map(d => d.data()).sort((a, b) => Number(a.id) - Number(b.id));
                }
            } catch (e) {
                console.warn('Firestore private collections fetch warning:', e.message);
            }
        } else {
            merged.unlockLogs = [];
            merged.chatMessages = [];
        }

        return merged;
    }

    async function seedAllToFirestore(data) {
        if (!fbDb) throw new Error('Firebase is not initialized.');
        const batchWrites = [];

        // 1. config/site
        const sitePayload = {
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
            broadcastNotifications: data.broadcastNotifications || [],
            firebaseConfig: data.firebaseConfig || {}
        };
        await fbDb.collection('config').doc('site').set(sitePayload);

        // 2. config/admin
        const adm = data.adminConfig || {};
        await fbDb.collection('config').doc('admin').set({
            adminEmail: adm.adminEmail || 'admin@dev-box.com',
            github: adm.github || {}
        });

        // 3. scripts (chunked in batches of 400)
        const scripts = data.scripts || [];
        for (let i = 0; i < scripts.length; i += 400) {
            const batch = fbDb.batch();
            scripts.slice(i, i + 400).forEach(s => {
                const docId = String(s.slug || s.id);
                batch.set(fbDb.collection('scripts').doc(docId), s);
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
        const sitePayload = {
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
            broadcastNotifications: data.broadcastNotifications || [],
            firebaseConfig: data.firebaseConfig || {}
        };
        await fbDb.collection('config').doc('site').set(sitePayload);
    }

    async function saveScript(script) {
        if (!fbDb) return;
        await fbDb.collection('scripts').doc(String(script.slug || script.id)).set(script);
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
