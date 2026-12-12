/**
 * Dev-Box Hybrid & Dynamic Admin Panel Controller
 */
(function (window) {
    const Store = window.DevBoxStore;
    const ADMIN_SESSION_KEY = 'devbox_admin_authed';
    const THEME_KEY = 'devbox_admin_theme';
    const SIDEBAR_COLLAPSE_KEY = 'devbox_admin_sidebar_collapsed';

    let state = {
        data: null,
        activeTab: 'overview',
        scriptSearch: '',
        scriptCat: '',
        scriptStatus: 'all',
        scriptPage: 1,
        scriptSubTab: 'scripts',
        menuSubTab: 'header',
        reqFilter: 'all',
        userSubTab: 'users',
        selectedPageSlug: 'privacy-policy',
        importUrl: 'https://devgive.com/scripts',
        importSingleUrl: '',
        importScanItems: [],
        importHideDupes: false,
        importMode: 'scan',
        dark: localStorage.getItem(THEME_KEY) === 'dark',
        sidebarCollapsed: localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true'
    };

    const NAV_ITEMS = [
        { id: 'overview', label: 'Dashboard Overview', icon: 'fa-solid fa-gauge-high' },
        { id: 'scripts', label: 'Scripts Manager', icon: 'fa-solid fa-code' },
        { id: 'importer', label: 'Import & Scraper', icon: 'fa-solid fa-cloud-arrow-down' },
        { id: 'categories', label: 'Categories', icon: 'fa-solid fa-folder-tree' },
        { id: 'menus', label: 'Menus & Sub-Menus', icon: 'fa-solid fa-bars-staggered' },
        { id: 'homepage', label: 'Homepage & Hero', icon: 'fa-solid fa-wand-magic-sparkles' },
        { id: 'events', label: 'Events, VIP & Sponsors', icon: 'fa-solid fa-crown' },
        { id: 'requests', label: 'Community Requests', icon: 'fa-solid fa-lightbulb' },
        { id: 'gateways', label: 'Gateways & Tasks', icon: 'fa-solid fa-credit-card' },
        { id: 'pages', label: 'Pages & Legal', icon: 'fa-solid fa-file-lines' },
        { id: 'users', label: 'Users, Logs & Chat', icon: 'fa-solid fa-users' },
        { id: 'features', label: 'Pro Features & Tools', icon: 'fa-solid fa-sliders' },
        { id: 'settings', label: 'SEO, Branding & Sync', icon: 'fa-brands fa-github' }
    ];

    let toastTimer = null;
    function toast(msg, isError = false) {
        const el = document.getElementById('admin-toast');
        const txt = document.getElementById('admin-toast-msg');
        const ico = document.getElementById('admin-toast-icon');
        if (!el || !txt) return;
        txt.textContent = msg;
        if (ico) {
            ico.className = isError
                ? 'fa-solid fa-triangle-exclamation text-red-400 flex-shrink-0'
                : 'fa-solid fa-circle-check text-emerald-400 flex-shrink-0';
        }
        el.classList.toggle('bg-red-950', isError);
        el.classList.toggle('bg-slate-900', !isError);
        el.classList.remove('translate-x-full', 'opacity-0');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.add('translate-x-full', 'opacity-0'), isError ? 5000 : 3200);
    }

    function showSaveBanner(msg, ok = true, targetLabel = '') {
        const banner = document.getElementById('admin-save-banner');
        const textEl = document.getElementById('admin-save-banner-text');
        const iconEl = document.getElementById('admin-save-banner-icon');
        if (!banner || !textEl || !iconEl) return;
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        if (ok) {
            banner.className = 'mx-3 sm:mx-4 md:mx-6 mt-3 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 shadow-sm transition-all';
            iconEl.className = 'fa-solid fa-circle-check text-emerald-600 flex-shrink-0';
            textEl.textContent = `${msg}${targetLabel ? ` • ${targetLabel}` : ''} (${timeStr})`;
        } else {
            banner.className = 'mx-3 sm:mx-4 md:mx-6 mt-3 px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 text-red-800 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 shadow-sm transition-all';
            iconEl.className = 'fa-solid fa-triangle-exclamation text-red-600 flex-shrink-0';
            textEl.textContent = msg;
        }
    }

    function showSaveConfirmation(baseMsg, btnEl = null) {
        const report = Store.getLastSaveReport ? Store.getLastSaveReport() : { ok: true, target: 'local' };
        const targetMap = {
            'firebase': 'Synced to Cloud Firestore',
            'hybrid-server': 'Saved to Node Server',
            'local': 'Saved locally'
        };
        if (report.ok) {
            const label = targetMap[report.target] || 'Saved';
            toast(`${baseMsg} (${label})`, false);
            showSaveBanner(baseMsg, true, label);
            if (btnEl) {
                const orig = btnEl.dataset.origHtml || btnEl.innerHTML;
                btnEl.disabled = false;
                btnEl.innerHTML = '<i class="fa-solid fa-check mr-1.5"></i> Saved!';
                setTimeout(() => { btnEl.innerHTML = orig; }, 1800);
            }
        } else {
            const errMsg = `Save failed in Firestore: ${report.error || 'Permission denied'}. Saved locally only.`;
            toast(errMsg, true);
            showSaveBanner(errMsg, false);
            if (btnEl) {
                const orig = btnEl.dataset.origHtml || btnEl.innerHTML;
                btnEl.disabled = false;
                btnEl.innerHTML = orig;
            }
        }
    }

    function setFormSubmitting(formEl) {
        if (!formEl) return null;
        const btn = formEl.querySelector('button[type="submit"]');
        if (btn) {
            if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Saving...';
        }
        return btn;
    }

    function applyTheme() {
        document.body.classList.toggle('admin-dark', state.dark);
        const icon = document.getElementById('theme-icon');
        if (icon) icon.className = state.dark ? 'fa-solid fa-sun text-amber-400' : 'fa-solid fa-moon';
    }

    function toggleTheme() {
        state.dark = !state.dark;
        localStorage.setItem(THEME_KEY, state.dark ? 'dark' : 'light');
        applyTheme();
    }

    function applySidebarCollapse() {
        const sb = document.getElementById('admin-sidebar');
        const headerRow = document.getElementById('sidebar-header-row');
        const brandLink = document.getElementById('sidebar-brand-link');
        const brandText = document.getElementById('sidebar-brand-text');
        const foldIcon = document.getElementById('sidebar-fold-icon');
        const topMenuLbl = document.getElementById('topbar-menu-label');
        const content = document.getElementById('admin-content');
        if (!sb) return;
        const collapsed = !!state.sidebarCollapsed;
        sb.classList.toggle('lg:w-20', collapsed);
        sb.classList.toggle('w-72', !collapsed);
        if (headerRow) {
            headerRow.classList.toggle('lg:justify-center', collapsed);
            headerRow.classList.toggle('justify-between', !collapsed);
        }
        if (brandLink) brandLink.classList.toggle('lg:hidden', collapsed);
        if (brandText) brandText.classList.toggle('lg:hidden', collapsed);
        if (foldIcon) foldIcon.className = collapsed ? 'fa-solid fa-angles-right text-xs' : 'fa-solid fa-angles-left text-xs';
        if (topMenuLbl) topMenuLbl.textContent = collapsed ? 'Expand Menu' : 'Menu';
        document.querySelectorAll('.admin-side-label').forEach(el => el.classList.toggle('lg:hidden', collapsed));
        document.querySelectorAll('.admin-footer-btn').forEach(el => el.classList.toggle('lg:gap-0', collapsed));
        if (content) {
            content.classList.toggle('max-w-full', collapsed);
            content.classList.toggle('max-w-7xl', !collapsed);
        }
        renderNav();
    }

    function toggleSidebarCollapse() {
        state.sidebarCollapsed = !state.sidebarCollapsed;
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, state.sidebarCollapsed ? 'true' : 'false');
        applySidebarCollapse();
    }

    function toggleSidebar(open) {
        const sb = document.getElementById('admin-sidebar');
        const bd = document.getElementById('sidebar-backdrop');
        if (!sb || !bd) return;
        if (open) {
            sb.classList.remove('-translate-x-full');
            bd.classList.remove('hidden');
        } else {
            sb.classList.add('-translate-x-full');
            bd.classList.add('hidden');
        }
    }

    function updateHybridPill() {
        const pill = document.getElementById('hybrid-status-pill');
        if (!pill) return;
        if (Store.isFirebaseMode()) {
            pill.className = 'hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200';
            pill.innerHTML = '<i class="fa-solid fa-fire text-orange-500"></i> <span>Firebase Production DB</span>';
        } else if (Store.isHybridServer()) {
            pill.className = 'hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200';
            pill.innerHTML = '<i class="fa-solid fa-server"></i> <span>Node Hybrid Live</span>';
        } else if (Store.hasLocalChanges()) {
            pill.className = 'hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200';
            pill.innerHTML = '<i class="fa-solid fa-circle-dot animate-pulse"></i> <span>Local Edits Active</span>';
        } else {
            pill.className = 'hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100';
            pill.innerHTML = '<i class="fa-solid fa-database"></i> <span>GitHub Static Mode</span>';
        }
    }

    async function persist(msg = 'Changes saved!', formEl = null) {
        if (Store.isFirebaseMode() && window.DevBoxFirebase && typeof window.DevBoxFirebase.verifyLiveAdmin === 'function') {
            const ok = await window.DevBoxFirebase.verifyLiveAdmin();
            if (!ok) {
                toast('Security check failed: Live Firebase Admin verification required!', true);
                sessionStorage.removeItem(ADMIN_SESSION_KEY);
                return;
            }
        }
        const btn = setFormSubmitting(formEl);
        await Store.saveData(state.data);
        updateHybridPill();
        showSaveConfirmation(msg, btn);
    }

    function openModal(html) {
        const card = document.getElementById('admin-modal-card');
        card.innerHTML = html;
        card.scrollTop = 0;
        document.getElementById('admin-modal').classList.remove('hidden');
    }

    function closeModal() {
        document.getElementById('admin-modal').classList.add('hidden');
    }

    function renderNav() {
        const nav = document.getElementById('admin-nav');
        if (!nav) return;
        const c = !!state.sidebarCollapsed;
        nav.innerHTML = NAV_ITEMS.map(item => {
            const active = state.activeTab === item.id;
            const heldCount = item.id === 'importer' ? ((state.data && state.data.importedDrafts) || []).length : 0;
            return `
                <button type="button" onclick="window.DevBoxAdmin.switchTab('${item.id}')" title="${item.label}"
                    class="w-full flex items-center ${c ? 'lg:justify-center lg:gap-0 px-3 lg:px-0' : 'gap-3 px-3.5'} py-2.5 rounded-xl font-semibold transition ${active ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}">
                    <i class="${item.icon} w-5 text-center flex-shrink-0"></i>
                    <span class="truncate flex-1 text-left ${c ? 'lg:hidden' : ''}">${item.label}</span>
                    ${heldCount > 0 && !c ? `<span class="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold">${heldCount}</span>` : ''}
                </button>
            `;
        }).join('');
    }

    function switchTab(tabId) {
        state.activeTab = tabId;
        const found = NAV_ITEMS.find(n => n.id === tabId);
        document.getElementById('admin-page-title').textContent = found ? found.label : 'Admin';
        renderNav();
        toggleSidebar(false);
        renderContent();
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { window.scrollTo(0, 0); }
    }

    function renderContent() {
        const el = document.getElementById('admin-content');
        switch (state.activeTab) {
            case 'overview': el.innerHTML = renderOverview(); break;
            case 'scripts': el.innerHTML = renderScriptsTab(); break;
            case 'importer': el.innerHTML = renderImporterTab(); break;
            case 'categories': el.innerHTML = renderCategoriesTab(); break;
            case 'menus': el.innerHTML = renderMenusTab(); break;
            case 'homepage': el.innerHTML = renderHomepageTab(); bindHomepageForm(); break;
            case 'events': el.innerHTML = renderEventsAdminTab(); bindEventsAdminForms(); break;
            case 'requests': el.innerHTML = renderRequestsTab(); break;
            case 'gateways': el.innerHTML = renderGatewaysTab(); bindTaskSettingsForm(); break;
            case 'pages': el.innerHTML = renderPagesTab(); bindPageForm(); break;
            case 'users': el.innerHTML = renderUsersTab(); break;
            case 'features': el.innerHTML = renderFeaturesTab(); bindFeaturesForm(); break;
            case 'settings': el.innerHTML = renderSettingsTab(); bindSettingsForms(); break;
        }
    }

    // 1. OVERVIEW & ANALYTICS
    function renderOverview() {
        const { escapeHtml } = Store;
        const d = state.data;
        const scripts = d.scripts || [];
        const cats = d.categories || [];
        const logs = d.unlockLogs || [];
        const users = d.users || [];
        const totalDownloads = scripts.reduce((sum, s) => sum + (Number(s.downloads) || 0), 0);
        const freeCount = scripts.filter(s => s.free_via_tasks).length;

        const approvedLogs = logs.filter(l => (l.status || 'approved').toLowerCase() === 'approved');
        const pendingLogs = logs.filter(l => (l.status || '').toLowerCase() === 'pending');
        const totalRevenue = approvedLogs.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
        const taskCount = logs.filter(l => String(l.type || l.method || '').toLowerCase().includes('task')).length;
        const donationCount = logs.length - taskCount;

        // 7-day unlock activity
        const dayBuckets = [];
        for (let i = 6; i >= 0; i--) {
            const dt = new Date();
            dt.setDate(dt.getDate() - i);
            const isoPrefix = dt.toISOString().slice(0, 10);
            const shortLbl = dt.toLocaleDateString('en-US', { weekday: 'short' });
            const formattedDate = dt.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
            const cnt = logs.filter(l => (l.timestamp && l.timestamp.startsWith(isoPrefix)) || l.date === formattedDate).length;
            dayBuckets.push({ label: shortLbl, count: cnt });
        }
        const maxDay = Math.max(1, ...dayBuckets.map(b => b.count));

        // Top referrers
        const refMap = {};
        users.forEach(u => {
            const rb = (u.referredBy || '').trim().toLowerCase();
            if (rb) refMap[rb] = (refMap[rb] || 0) + 1;
        });
        const topReferrers = Object.entries(refMap).sort((a, b) => b[1] - a[1]).slice(0, 5);

        const catStats = cats.map(c => ({
            name: c.name,
            count: scripts.filter(s => s.category === c.slug).length
        })).sort((a, b) => b.count - a.count);
        const maxCat = Math.max(1, ...catStats.map(c => c.count));

        const topScripts = [...scripts].sort((a, b) => (b.downloads || 0) - (a.downloads || 0)).slice(0, 5);

        return `
            <div class="space-y-6">
                <!-- Export & Backup Bar -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div class="flex items-center gap-2.5">
                        <span class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><i class="fa-solid fa-file-export"></i></span>
                        <div>
                            <p class="text-sm font-extrabold">Analytics &amp; Data Export</p>
                            <p class="text-[11px] admin-muted text-slate-500">Download CSV reports or a complete JSON backup anytime</p>
                        </div>
                    </div>
                    <div class="flex flex-wrap gap-2">
                        <button type="button" onclick="window.DevBoxAdmin.exportCsv('orders')" class="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold hover:bg-emerald-100">
                            <i class="fa-solid fa-file-csv mr-1"></i> Orders CSV
                        </button>
                        <button type="button" onclick="window.DevBoxAdmin.exportCsv('users')" class="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold hover:bg-indigo-100">
                            <i class="fa-solid fa-file-csv mr-1"></i> Users CSV
                        </button>
                        <button type="button" onclick="window.DevBoxAdmin.exportCsv('scripts')" class="px-3 py-2 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 text-xs font-bold hover:bg-purple-100">
                            <i class="fa-solid fa-file-csv mr-1"></i> Scripts CSV
                        </button>
                        <button type="button" onclick="window.DevBoxAdmin.exportFullBackup()" class="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
                            <i class="fa-solid fa-database mr-1"></i> Full JSON Backup
                        </button>
                    </div>
                </div>

                <!-- KPI Grid -->
                <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                        <div class="flex items-center justify-between mb-3">
                            <span class="text-xs font-bold uppercase admin-muted text-slate-400">Total Scripts</span>
                            <span class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><i class="fa-solid fa-code"></i></span>
                        </div>
                        <p class="text-3xl font-extrabold">${scripts.length}</p>
                        <p class="text-xs text-emerald-600 font-semibold mt-1">${freeCount} Free via Task</p>
                    </div>
                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                        <div class="flex items-center justify-between mb-3">
                            <span class="text-xs font-bold uppercase admin-muted text-slate-400">Donations Revenue</span>
                            <span class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><i class="fa-solid fa-sack-dollar"></i></span>
                        </div>
                        <p class="text-3xl font-extrabold">$${totalRevenue.toFixed(2)}</p>
                        <p class="text-xs admin-muted text-slate-500 mt-1">${donationCount} donations • ${taskCount} tasks</p>
                    </div>
                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                        <div class="flex items-center justify-between mb-3">
                            <span class="text-xs font-bold uppercase admin-muted text-slate-400">Pending Orders</span>
                            <span class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center"><i class="fa-solid fa-hourglass-half"></i></span>
                        </div>
                        <p class="text-3xl font-extrabold">${pendingLogs.length}</p>
                        <p class="text-xs text-amber-600 font-semibold mt-1">${pendingLogs.filter(o => o.manualDelivery).length} need manual link</p>
                    </div>
                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                        <div class="flex items-center justify-between mb-3">
                            <span class="text-xs font-bold uppercase admin-muted text-slate-400">Total Unlocks</span>
                            <span class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center"><i class="fa-solid fa-download"></i></span>
                        </div>
                        <p class="text-3xl font-extrabold">${totalDownloads.toLocaleString()}</p>
                        <p class="text-xs text-emerald-600 font-semibold mt-1">${users.length} Users • ${Object.values(refMap).reduce((a, b) => a + b, 0)} Referrals</p>
                    </div>
                </div>

                <!-- 7-Day Activity & Top Referrers -->
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div class="lg:col-span-2 admin-card bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                        <div class="flex items-center justify-between mb-5">
                            <div>
                                <h3 class="font-extrabold text-base">7-Day Unlock Activity</h3>
                                <p class="text-xs admin-muted text-slate-500">Total orders &amp; task completions per day</p>
                            </div>
                            <span class="text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">${logs.length} total logs</span>
                        </div>
                        <div class="grid grid-cols-7 gap-3 items-end h-36 pt-4">
                            ${dayBuckets.map(b => {
                                const hPct = Math.max(8, Math.round((b.count / maxDay) * 100));
                                return `
                                    <div class="flex flex-col items-center gap-2 h-full justify-end">
                                        <span class="text-[11px] font-bold text-indigo-600">${b.count}</span>
                                        <div class="w-full max-w-[36px] rounded-t-xl bg-gradient-to-t from-indigo-600 to-purple-500 transition-all" style="height:${hPct}%"></div>
                                        <span class="text-[11px] font-semibold admin-muted text-slate-500">${b.label}</span>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>

                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                        <div class="flex items-center justify-between mb-4">
                            <h3 class="font-extrabold text-base">Top Referrers</h3>
                            <button type="button" onclick="window.DevBoxAdmin.switchTab('users')" class="text-xs font-bold text-indigo-600 hover:underline">Users</button>
                        </div>
                        ${topReferrers.length ? `
                            <div class="space-y-2.5">
                                ${topReferrers.map(([uname, cnt]) => `
                                    <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 admin-surface">
                                        <span class="text-xs font-bold">@${escapeHtml(uname)}</span>
                                        <span class="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-extrabold">${cnt} invited</span>
                                    </div>
                                `).join('')}
                            </div>
                        ` : `<p class="text-xs admin-muted text-slate-400 py-8 text-center">No referral signups recorded yet.</p>`}
                    </div>
                </div>

                <!-- Charts & Top Scripts -->
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div class="lg:col-span-2 admin-card bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                        <div class="flex items-center justify-between mb-5">
                            <h3 class="font-extrabold text-base">Scripts by Category</h3>
                            <button type="button" onclick="window.DevBoxAdmin.switchTab('categories')" class="text-xs font-bold text-indigo-600 hover:underline">Manage</button>
                        </div>
                        <div class="space-y-3">
                            ${catStats.map(cs => `
                                <div class="flex items-center gap-3">
                                    <span class="w-28 text-xs font-semibold truncate">${escapeHtml(cs.name)}</span>
                                    <div class="flex-1 h-3 rounded-full bg-slate-100 admin-surface overflow-hidden">
                                        <div class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500" style="width:${Math.round((cs.count / maxCat) * 100)}%"></div>
                                    </div>
                                    <span class="w-8 text-right text-xs font-bold">${cs.count}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                        <div class="flex items-center justify-between mb-5">
                            <h3 class="font-extrabold text-base">Top Scripts</h3>
                            <button type="button" onclick="window.DevBoxAdmin.switchTab('scripts')" class="text-xs font-bold text-indigo-600 hover:underline">View All</button>
                        </div>
                        <div class="space-y-3">
                            ${topScripts.map(s => `
                                <div class="flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 admin-surface transition">
                                    <img src="${escapeHtml(s.thumbnail)}" class="w-12 h-9 rounded-lg object-cover flex-shrink-0">
                                    <div class="min-w-0 flex-1">
                                        <p class="text-xs font-bold truncate">${escapeHtml(s.title)}</p>
                                        <p class="text-[11px] admin-muted text-slate-500">${escapeHtml(s.category_name)} • ${s.downloads || 0} unlocks</p>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>

                <!-- Quick Actions Banner -->
                <div class="bg-gradient-to-r from-indigo-600 to-purple-600 rounded-3xl p-6 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-lg">
                    <div>
                        <h3 class="text-lg font-extrabold">Ready to publish updates to GitHub Pages?</h3>
                        <p class="text-sm text-indigo-100 mt-1">All edits apply immediately in your local browser preview. Push to GitHub or export <code class="font-mono bg-white/15 px-1.5 py-0.5 rounded">data/site-data.json</code> to go live globally.</p>
                    </div>
                    <div class="flex flex-wrap gap-2">
                        <button type="button" onclick="window.DevBoxAdmin.openScriptModal()" class="px-4 py-2.5 rounded-xl bg-white text-indigo-700 font-bold text-xs hover:bg-indigo-50 transition">
                            <i class="fa-solid fa-plus mr-1"></i> Add Script
                        </button>
                        <button type="button" onclick="window.DevBoxAdmin.switchTab('settings')" class="px-4 py-2.5 rounded-xl bg-white/15 border border-white/30 text-white font-bold text-xs hover:bg-white/25 transition">
                            <i class="fa-brands fa-github mr-1"></i> Publish to GitHub
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    // 2. SCRIPTS MANAGER (+ REVIEWS & BROKEN LINK REPORTS)
    function renderScriptsTab() {
        const { escapeHtml } = Store;
        const reviews = state.data.reviews || [];
        const brokenReports = state.data.brokenReports || [];
        const pendingRevCount = reviews.filter(r => r.status === 'pending').length;
        const openBrokenCount = brokenReports.filter(b => b.status === 'open').length;

        const subTabBar = `
            <div class="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
                <button type="button" onclick="window.DevBoxAdmin.setScriptSubTab('scripts')" class="px-4 py-2 rounded-xl text-xs font-extrabold transition ${state.scriptSubTab === 'scripts' ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}">
                    <i class="fa-solid fa-code mr-1"></i> All Scripts (${(state.data.scripts || []).length})
                </button>
                <button type="button" onclick="window.DevBoxAdmin.setScriptSubTab('reviews')" class="px-4 py-2 rounded-xl text-xs font-extrabold transition ${state.scriptSubTab === 'reviews' ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}">
                    <i class="fa-solid fa-star text-amber-400 mr-1"></i> Reviews (${reviews.length})${pendingRevCount ? ` <span class="ml-1 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-900 text-[10px]">${pendingRevCount}</span>` : ''}
                </button>
                <button type="button" onclick="window.DevBoxAdmin.setScriptSubTab('broken')" class="px-4 py-2 rounded-xl text-xs font-extrabold transition ${state.scriptSubTab === 'broken' ? 'bg-rose-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}">
                    <i class="fa-solid fa-link-slash mr-1"></i> Broken Link Reports (${brokenReports.length})${openBrokenCount ? ` <span class="ml-1 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px]">${openBrokenCount}</span>` : ''}
                </button>
            </div>
        `;

        if (state.scriptSubTab === 'reviews') {
            return `
                <div class="space-y-5">
                    ${subTabBar}
                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                        <div class="flex items-center justify-between">
                            <h3 class="font-extrabold text-base">User Ratings &amp; Reviews Moderation</h3>
                            <span class="text-xs text-slate-500">Approve, hide, or delete script reviews.</span>
                        </div>
                        ${!reviews.length ? `<p class="text-xs text-slate-400 py-8 text-center">No script reviews submitted yet.</p>` : `
                            <div class="space-y-2.5">
                                ${reviews.map(r => `
                                    <div class="p-4 rounded-2xl border border-slate-200 admin-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div class="min-w-0 flex-1 space-y-1">
                                            <div class="flex flex-wrap items-center gap-2">
                                                <span class="font-extrabold text-sm">${escapeHtml(r.username || 'User')}</span>
                                                <span class="text-xs text-amber-500 font-bold">${'★'.repeat(Number(r.rating || 5))}</span>
                                                <span class="text-[11px] text-indigo-600 font-semibold">${escapeHtml(r.scriptSlug)}</span>
                                                <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase ${r.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : (r.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700')}">${escapeHtml(r.status || 'approved')}</span>
                                            </div>
                                            <p class="text-xs text-slate-600">${escapeHtml(r.comment || '')}</p>
                                            <p class="text-[10px] text-slate-400">${escapeHtml(r.date || '')}</p>
                                        </div>
                                        <div class="flex items-center gap-1.5 flex-shrink-0">
                                            ${r.status !== 'approved' ? `<button type="button" onclick="window.DevBoxAdmin.moderateReview(${r.id}, 'approved')" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">Approve</button>` : ''}
                                            ${r.status !== 'rejected' ? `<button type="button" onclick="window.DevBoxAdmin.moderateReview(${r.id}, 'rejected')" class="px-3 py-1.5 rounded-lg bg-amber-100 text-amber-800 text-xs font-bold">Hide</button>` : ''}
                                            <button type="button" onclick="window.DevBoxAdmin.deleteReviewAdmin(${r.id})" class="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-bold">Delete</button>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        `}
                    </div>
                </div>
            `;
        }

        if (state.scriptSubTab === 'broken') {
            return `
                <div class="space-y-5">
                    ${subTabBar}
                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                        <div class="flex items-center justify-between">
                            <h3 class="font-extrabold text-base">Broken / Expired Download Link Reports</h3>
                            <span class="text-xs text-slate-500">Fix broken download URLs &amp; mark resolved.</span>
                        </div>
                        ${!brokenReports.length ? `<p class="text-xs text-slate-400 py-8 text-center">No broken link reports! All links healthy.</p>` : `
                            <div class="space-y-2.5">
                                ${brokenReports.map(b => {
                                    const targetScript = (state.data.scripts || []).find(s => s.slug === b.scriptSlug);
                                    return `
                                    <div class="p-4 rounded-2xl border border-slate-200 admin-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div class="min-w-0 flex-1 space-y-1">
                                            <div class="flex flex-wrap items-center gap-2">
                                                <span class="font-extrabold text-sm">${escapeHtml(b.scriptTitle || b.scriptSlug)}</span>
                                                <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase ${b.status === 'fixed' ? 'bg-emerald-100 text-emerald-700' : (b.status === 'dismissed' ? 'bg-slate-200 text-slate-600' : 'bg-rose-100 text-rose-700')}">${escapeHtml(b.status || 'open')}</span>
                                            </div>
                                            <p class="text-xs text-slate-600">${escapeHtml(b.note || '')}</p>
                                            <p class="text-[10px] text-slate-400">Reported by ${escapeHtml(b.username || 'User')} • ${escapeHtml(b.date || '')}</p>
                                        </div>
                                        <div class="flex flex-wrap items-center gap-1.5 flex-shrink-0">
                                            ${targetScript ? `<button type="button" onclick="window.DevBoxAdmin.openScriptModal(${targetScript.id})" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold">Edit Link</button>` : ''}
                                            ${b.status !== 'fixed' ? `<button type="button" onclick="window.DevBoxAdmin.setBrokenStatus(${b.id}, 'fixed')" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">Mark Fixed</button>` : ''}
                                            <button type="button" onclick="window.DevBoxAdmin.deleteBrokenAdmin(${b.id})" class="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-bold">Delete</button>
                                        </div>
                                    </div>
                                `; }).join('')}
                            </div>
                        `}
                    </div>
                </div>
            `;
        }

        const cats = state.data.categories || [];
        const q = state.scriptSearch.trim().toLowerCase();
        const filtered = (state.data.scripts || []).filter(s => {
            if (state.scriptCat && s.category !== state.scriptCat) return false;
            if (state.scriptStatus === 'free' && !s.free_via_tasks) return false;
            if (state.scriptStatus === 'featured' && !s.featured) return false;
            if (state.scriptStatus === 'draft' && s.status !== 'draft') return false;
            if (state.scriptStatus === 'published' && s.status === 'draft') return false;
            if (state.scriptStatus === 'nolink' && s.download_url && s.download_url !== '#') return false;
            if (q && !`${s.title} ${s.category_name} ${s.slug}`.toLowerCase().includes(q)) return false;
            return true;
        });

        const perPage = 10;
        const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
        if (state.scriptPage > totalPages) state.scriptPage = totalPages;
        const pageItems = filtered.slice((state.scriptPage - 1) * perPage, state.scriptPage * perPage);

        return `
            <div class="space-y-5">
                ${subTabBar}
                <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div class="flex flex-wrap items-center gap-2 flex-1">
                        <div class="relative flex-1 min-w-[200px]">
                            <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                            <input type="text" value="${escapeHtml(state.scriptSearch)}" oninput="window.DevBoxAdmin.onScriptSearch(this.value)" placeholder="Search 69+ scripts..."
                                class="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 admin-input text-sm outline-none focus:border-indigo-500">
                        </div>
                        <select onchange="window.DevBoxAdmin.onScriptCat(this.value)" class="px-3 py-2.5 rounded-xl border border-slate-200 admin-input text-sm outline-none">
                            <option value="">All Categories</option>
                            ${cats.map(c => `<option value="${escapeHtml(c.slug)}" ${state.scriptCat === c.slug ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
                        </select>
                        <select onchange="window.DevBoxAdmin.onScriptStatus(this.value)" class="px-3 py-2.5 rounded-xl border border-slate-200 admin-input text-sm outline-none">
                            <option value="all" ${state.scriptStatus === 'all' ? 'selected' : ''}>All Status</option>
                            <option value="published" ${state.scriptStatus === 'published' ? 'selected' : ''}>Published</option>
                            <option value="featured" ${state.scriptStatus === 'featured' ? 'selected' : ''}>Featured on Home</option>
                            <option value="free" ${state.scriptStatus === 'free' ? 'selected' : ''}>Free via Task</option>
                            <option value="nolink" ${state.scriptStatus === 'nolink' ? 'selected' : ''}>Manual Delivery (No Link)</option>
                            <option value="draft" ${state.scriptStatus === 'draft' ? 'selected' : ''}>Draft</option>
                        </select>
                    </div>
                    <button type="button" onclick="window.DevBoxAdmin.openScriptModal()" class="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 transition shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2">
                        <i class="fa-solid fa-plus"></i> Add New Script
                    </button>
                </div>

                <!-- Desktop Table -->
                <div class="hidden md:block admin-card bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                    <table class="w-full text-left text-sm">
                        <thead class="bg-slate-50 admin-surface text-xs uppercase text-slate-500 border-b border-slate-200">
                            <tr>
                                <th class="px-4 py-3">Script</th>
                                <th class="px-4 py-3">Category</th>
                                <th class="px-4 py-3">Price / Mode</th>
                                <th class="px-4 py-3">Flags</th>
                                <th class="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${pageItems.map(s => `
                                <tr class="hover:bg-slate-50/60 transition">
                                    <td class="px-4 py-3">
                                        <div class="flex items-center gap-3">
                                            <img src="${escapeHtml(s.thumbnail)}" class="w-14 h-10 rounded-lg object-cover bg-slate-100 flex-shrink-0">
                                            <div class="min-w-0 max-w-xs">
                                                <p class="font-bold truncate">${escapeHtml(s.title)}</p>
                                                <p class="text-[11px] admin-muted text-slate-400 truncate">${escapeHtml(s.slug)}</p>
                                            </div>
                                        </div>
                                    </td>
                                    <td class="px-4 py-3"><span class="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">${escapeHtml(s.category_name)}</span></td>
                                    <td class="px-4 py-3">
                                        <span class="font-bold">$${Number(s.min_donation || 1).toFixed(2)}</span>
                                        ${s.free_via_tasks ? '<span class="ml-1 text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold">Free Task</span>' : ''}
                                        ${(!s.download_url || s.download_url === '#') ? '<span class="ml-1 text-[10px] px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold" title="No download URL set yet — manual delivery on unlock">Manual Link</span>' : ''}
                                    </td>
                                    <td class="px-4 py-3">
                                        <div class="flex items-center gap-1.5">
                                            <button type="button" onclick="window.DevBoxAdmin.toggleScriptFlag(${s.id}, 'featured')" title="Toggle Featured on Homepage"
                                                class="px-2 py-1 rounded-lg text-xs font-bold ${s.featured ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-400'}">
                                                <i class="fa-solid fa-star"></i>
                                            </button>
                                            <button type="button" onclick="window.DevBoxAdmin.toggleScriptStatus(${s.id})"
                                                class="px-2 py-1 rounded-lg text-xs font-bold ${s.status === 'draft' ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-700'}">
                                                ${s.status === 'draft' ? 'Draft' : 'Live'}
                                            </button>
                                        </div>
                                    </td>
                                    <td class="px-4 py-3 text-right whitespace-nowrap">
                                        <button type="button" onclick="window.DevBoxAdmin.postScriptToTg(${s.id})" class="p-2 text-slate-400 hover:text-sky-500" title="Post to Telegram Channel"><i class="fa-brands fa-telegram"></i></button>
                                        <a href="script.html?slug=${encodeURIComponent(s.slug)}" target="_blank" class="p-2 text-slate-400 hover:text-indigo-600" title="View"><i class="fa-solid fa-eye"></i></a>
                                        <button type="button" onclick="window.DevBoxAdmin.openScriptModal(${s.id})" class="p-2 text-slate-400 hover:text-indigo-600" title="Edit"><i class="fa-solid fa-pen-to-square"></i></button>
                                        <button type="button" onclick="window.DevBoxAdmin.deleteScript(${s.id})" class="p-2 text-slate-400 hover:text-red-600" title="Delete"><i class="fa-solid fa-trash"></i></button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>

                <!-- Mobile Cards -->
                <div class="md:hidden space-y-3">
                    ${pageItems.map(s => `
                        <div class="admin-card bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div class="flex items-center gap-3">
                                <img src="${escapeHtml(s.thumbnail)}" class="w-16 h-12 rounded-xl object-cover flex-shrink-0">
                                <div class="min-w-0 flex-1">
                                    <p class="font-bold text-sm line-clamp-2">${escapeHtml(s.title)}</p>
                                    <p class="text-xs text-indigo-600 font-semibold mt-0.5">${escapeHtml(s.category_name)} • $${Number(s.min_donation || 1).toFixed(2)}</p>
                                </div>
                            </div>
                            <div class="flex items-center justify-between pt-2 border-t border-slate-100">
                                <div class="flex gap-1.5">
                                    <button type="button" onclick="window.DevBoxAdmin.toggleScriptFlag(${s.id}, 'featured')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${s.featured ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}"><i class="fa-solid fa-star mr-1"></i>Featured</button>
                                    <button type="button" onclick="window.DevBoxAdmin.toggleScriptStatus(${s.id})" class="px-2.5 py-1 rounded-lg text-xs font-bold ${s.status === 'draft' ? 'bg-slate-200 text-slate-700' : 'bg-emerald-100 text-emerald-700'}">${s.status === 'draft' ? 'Draft' : 'Live'}</button>
                                </div>
                                <div class="flex gap-2">
                                    <button type="button" onclick="window.DevBoxAdmin.openScriptModal(${s.id})" class="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 text-xs font-bold">Edit</button>
                                    <button type="button" onclick="window.DevBoxAdmin.deleteScript(${s.id})" class="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-bold">Delete</button>
                                </div>
                            </div>
                        </div>
                    `).join('')}
                </div>

                <!-- Pagination -->
                <div class="flex items-center justify-between text-xs font-semibold">
                    <span class="admin-muted text-slate-500">Showing ${pageItems.length} of ${filtered.length} scripts</span>
                    <div class="flex gap-1">
                        ${Array.from({ length: totalPages }, (_, i) => i + 1).map(p => `
                            <button type="button" onclick="window.DevBoxAdmin.setScriptPage(${p})" class="w-8 h-8 rounded-lg border ${p === state.scriptPage ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-200 admin-card bg-white'}">${p}</button>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    function openScriptModal(id = null, stagedDraft = null) {
        const { escapeHtml } = Store;
        const cats = state.data.categories || [];
        const existing = id ? (state.data.scripts || []).find(s => s.id === id) : null;
        const fromDraft = !existing && stagedDraft ? stagedDraft : null;
        const guessCatSlug = fromDraft && fromDraft.categoryHint
            ? ((cats.find(c => c.slug === fromDraft.categoryHint || c.name.toLowerCase() === String(fromDraft.categoryHint).toLowerCase()) || {}).slug || cats[0]?.slug || 'saas')
            : (cats[0]?.slug || 'saas');

        const s = existing || (fromDraft ? {
            id: null,
            title: fromDraft.title || '',
            slug: fromDraft.slug || '',
            category: guessCatSlug,
            thumbnail: fromDraft.thumbnail || 'assets/uploads/thumbnails/c4d0e1bbfafb8278ccde4932f02a5294.jpg',
            min_donation: Number(fromDraft.min_donation || 1.00),
            free_via_tasks: fromDraft.free_via_tasks !== false,
            license_api: true,
            featured: false,
            status: 'published',
            demo_url: fromDraft.demo_url || '',
            download_url: '',
            zip_password: 'dev-box-open-source',
            description: fromDraft.description || '',
            features: (Array.isArray(fromDraft.features) && fromDraft.features.length)
                ? fromDraft.features
                : ['Fully Responsive Design (Mobile & Desktop)', 'Clean & Well-Documented Source Code'],
            sourceUrl: fromDraft.sourceUrl || '',
            importedFrom: fromDraft.importedFrom || ''
        } : {
            id: null, title: '', slug: '', category: cats[0]?.slug || 'saas',
            thumbnail: 'assets/uploads/thumbnails/c4d0e1bbfafb8278ccde4932f02a5294.jpg',
            min_donation: 1.00, free_via_tasks: true, license_api: true, featured: false,
            status: 'published', demo_url: '', download_url: '', zip_password: 'dev-box-open-source',
            description: '', features: ['Fully Responsive Design (Mobile & Desktop)', 'Clean & Well-Documented Source Code']
        });

        const dupCheck = !existing ? findDuplicateScript({ title: s.title, slug: s.slug, sourceUrl: s.sourceUrl }, false) : { isDuplicate: false };
        const extraImgs = (fromDraft && Array.isArray(fromDraft.extraImages)) ? fromDraft.extraImages.slice(0, 6) : [];
        const dlDisplayVal = (s.download_url && s.download_url !== '#') ? s.download_url : '';

        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Script' : (fromDraft ? 'Review Held Import & Publish' : 'Add New Script')}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            ${fromDraft ? `
                <div class="mb-4 p-3 rounded-xl ${dupCheck.isDuplicate ? 'bg-red-50 border border-red-200 text-red-800' : 'bg-indigo-50 border border-indigo-200 text-indigo-800'} text-xs space-y-1">
                    <p class="font-extrabold">
                        ${dupCheck.isDuplicate
                            ? `<i class="fa-solid fa-triangle-exclamation mr-1"></i> Duplicate Warning: Matches existing script "${escapeHtml(dupCheck.matchedItem.title)}" (${escapeHtml(dupCheck.reason)})`
                            : `<i class="fa-solid fa-circle-info mr-1"></i> Imported from ${escapeHtml(fromDraft.importedFrom || fromDraft.sourceUrl || 'External Site')} — Review details, set price & click Publish.`}
                    </p>
                    <p>Leave <strong>Download URL</strong> blank if you want to deliver the link manually after user task/donation.</p>
                </div>
            ` : ''}
            <form id="script-form" class="space-y-4 text-sm">
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Title</label>
                        <input type="text" id="sf-title" required value="${escapeHtml(s.title)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Slug</label>
                        <input type="text" id="sf-slug" value="${escapeHtml(s.slug)}" placeholder="auto-generated-from-title" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Category</label>
                        <select id="sf-cat" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                            ${cats.map(c => `<option value="${escapeHtml(c.slug)}" ${s.category === c.slug ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Min Donation ($)</label>
                        <input type="number" step="0.01" min="0" id="sf-price" value="${Number(s.min_donation || 1)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Status</label>
                        <select id="sf-status" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                            <option value="published" ${s.status !== 'draft' ? 'selected' : ''}>Published</option>
                            <option value="draft" ${s.status === 'draft' ? 'selected' : ''}>Draft</option>
                        </select>
                    </div>
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Thumbnail URL or Upload</label>
                        <div class="flex flex-wrap gap-2">
                            <input type="text" id="sf-thumb" value="${escapeHtml(s.thumbnail)}" class="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                            <button type="button" onclick="window.DevBoxAdmin.localizeFieldUrl('sf-thumb', 'sf-title')" class="px-3 py-2.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100" title="Download & host external image on your site">
                                <i class="fa-solid fa-cloud-arrow-up mr-1"></i> Upload URL to Site
                            </button>
                            <label class="px-3.5 py-2.5 rounded-xl bg-slate-100 admin-surface text-xs font-bold cursor-pointer flex items-center">
                                Upload <input type="file" accept="image/*" class="hidden" onchange="window.DevBoxAdmin.handleImageUpload(this, 'sf-thumb')">
                            </label>
                        </div>
                        ${extraImgs.length ? `
                            <div class="mt-2 flex flex-wrap gap-2">
                                <span class="text-[11px] font-bold text-slate-500 self-center">Scraped images:</span>
                                ${extraImgs.map(im => `<button type="button" onclick="document.getElementById('sf-thumb').value='${escapeHtml(im)}'" class="w-12 h-9 rounded-lg overflow-hidden border border-slate-200 hover:border-indigo-500" title="Use as Thumbnail"><img src="${escapeHtml(im)}" class="w-full h-full object-cover"></button>`).join('')}
                            </div>
                        ` : ''}
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Demo Video URL</label>
                        <input type="text" id="sf-demo" value="${escapeHtml(s.demo_url || '')}" placeholder="https://youtu.be/..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Download URL <span class="text-[10px] font-normal text-amber-600">(optional — blank = manual delivery)</span></label>
                        <input type="text" id="sf-dl" value="${escapeHtml(dlDisplayVal)}" placeholder="Leave blank for manual link delivery or paste URL" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">ZIP Password</label>
                        <input type="text" id="sf-pass" value="${escapeHtml(s.zip_password || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Version Tag</label>
                        <input type="text" id="sf-ver" value="${escapeHtml(s.version || 'v1.0.0')}" placeholder="e.g. v2.1.0" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Version Changelog (one update note per line)</label>
                        <textarea id="sf-changelog" rows="2" placeholder="v1.1.0 — Added Stripe webhook & dark mode" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 admin-input outline-none">${escapeHtml(Array.isArray(s.changelog) ? s.changelog.join('\n') : '')}</textarea>
                    </div>
                    <div class="md:col-span-2 flex flex-wrap items-center gap-4 py-1">
                        <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="sf-free" ${s.free_via_tasks ? 'checked' : ''}> Free via Task</label>
                        <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="sf-lic" ${s.license_api ? 'checked' : ''}> License API Badge</label>
                        <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="sf-feat" ${s.featured ? 'checked' : ''}> Featured on Homepage</label>
                        <label class="flex items-center gap-2 font-semibold text-indigo-600"><input type="checkbox" id="sf-notify" ${!existing ? 'checked' : ''}> Notify Users in Bell</label>
                        <label class="flex items-center gap-2 font-semibold text-amber-700">VIP Early Access Days: <input type="number" id="sf-vipdays" min="0" max="60" value="${Number(s.vipExclusiveDays || 0)}" class="w-16 px-2 py-1 rounded-lg border border-amber-200 admin-input text-xs"></label>
                    </div>
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Description</label>
                        <textarea id="sf-desc" rows="4" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">${escapeHtml(s.description || '')}</textarea>
                    </div>
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Key Features (one per line)</label>
                        <textarea id="sf-featlist" rows="3" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">${escapeHtml((s.features || []).join('\n'))}</textarea>
                    </div>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2.5 rounded-xl border border-slate-200 font-bold">Cancel</button>
                    <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700">${fromDraft ? 'Publish Script' : 'Save Script'}</button>
                </div>
            </form>
        `);

        document.getElementById('script-form').onsubmit = async function (e) {
            e.preventDefault();
            const title = document.getElementById('sf-title').value.trim();
            const catSlug = document.getElementById('sf-cat').value;
            const catObj = cats.find(c => c.slug === catSlug);
            const rawSlug = document.getElementById('sf-slug').value.trim();
            const slug = rawSlug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            const features = document.getElementById('sf-featlist').value.split('\n').map(x => x.trim()).filter(Boolean);

            if (!existing) {
                const dupe = findDuplicateScript({ title, slug, sourceUrl: s.sourceUrl || '' }, false);
                if (dupe.isDuplicate) {
                    if (!confirm(`Duplicate detected! "${dupe.matchedItem.title}" is already on your site (${dupe.reason}). Still publish anyway?`)) {
                        return;
                    }
                }
            }

            let thumbVal = document.getElementById('sf-thumb').value.trim();
            if (/^https?:\/\//i.test(thumbVal) && (state.data.importSettings?.localizeAssets !== false)) {
                thumbVal = await localizeAssetToSite(thumbVal, slug);
            }

            const payload = {
                id: existing ? existing.id : Date.now(),
                slug,
                title,
                category: catSlug,
                category_name: catObj ? catObj.name : catSlug,
                thumbnail: thumbVal,
                min_donation: parseFloat(document.getElementById('sf-price').value || '1'),
                free_via_tasks: document.getElementById('sf-free').checked,
                license_api: document.getElementById('sf-lic').checked,
                featured: document.getElementById('sf-feat').checked,
                vipExclusiveDays: parseInt(document.getElementById('sf-vipdays').value || '0', 10) || 0,
                publishedAt: (existing && existing.publishedAt) || new Date().toISOString(),
                status: document.getElementById('sf-status').value,
                demo_url: document.getElementById('sf-demo').value.trim(),
                download_url: document.getElementById('sf-dl').value.trim(),
                zip_password: document.getElementById('sf-pass').value.trim(),
                version: (document.getElementById('sf-ver')?.value || 'v1.0.0').trim(),
                changelog: (document.getElementById('sf-changelog')?.value || '').split('\n').map(x => x.trim()).filter(Boolean),
                description: document.getElementById('sf-desc').value.trim(),
                features,
                sourceUrl: (existing && existing.sourceUrl) || s.sourceUrl || '',
                importedFrom: (existing && existing.importedFrom) || s.importedFrom || '',
                updated_at: Store.formatDate(new Date()),
                downloads: existing ? existing.downloads : 0
            };

            if (existing) {
                const idx = state.data.scripts.findIndex(x => x.id === existing.id);
                state.data.scripts[idx] = payload;
            } else {
                state.data.scripts.unshift(payload);
            }
            if (fromDraft && Array.isArray(state.data.importedDrafts)) {
                state.data.importedDrafts = state.data.importedDrafts.filter(d => d.id !== fromDraft.id);
            }
            const btn = setFormSubmitting(this);
            if (document.getElementById('sf-notify')?.checked && payload.status !== 'draft') {
                state.data.broadcastNotifications = state.data.broadcastNotifications || [];
                state.data.broadcastNotifications.unshift({
                    id: 'rel-' + Date.now(),
                    title: `New Release: ${payload.title}`,
                    text: `${payload.category_name} — ${payload.free_via_tasks ? 'Free via Task or ' : ''}$${Number(payload.min_donation || 1).toFixed(2)}`,
                    url: `script.html?slug=${encodeURIComponent(payload.slug)}`,
                    type: 'release',
                    date: Store.formatDate(new Date()),
                    active: true
                });
            }
            await Store.saveScriptItem(payload, state.data);
            if (!existing && payload.status !== 'draft' && Store.postToTelegramChannel) {
                Store.postToTelegramChannel(state.data, {
                    title: payload.title,
                    category: payload.category_name,
                    price: payload.min_donation,
                    freeViaTasks: payload.free_via_tasks,
                    description: payload.description,
                    thumbnailUrl: payload.thumbnail,
                    url: `${(state.data.seoConfig?.canonicalBaseUrl || 'https://dev.adbox.pro.bd').replace(/\/+$/, '')}/script.html?slug=${encodeURIComponent(payload.slug)}`
                });
            }
            if (fromDraft || document.getElementById('sf-notify')?.checked) {
                await Store.saveData(state.data);
            }
            updateHybridPill();
            closeModal();
            showSaveConfirmation(existing ? 'Script updated!' : (fromDraft ? 'Held post published to marketplace!' : 'New script added!'), btn);
            renderContent();
        };
    }

    function handleImageUpload(input, targetId) {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (ev) {
            document.getElementById(targetId).value = ev.target.result;
            toast('Image loaded into field!');
        };
        reader.readAsDataURL(file);
    }

    // 2b. CONTENT IMPORTER, DUPLICATE AUTO-DETECTOR & HOLD / STAGING QUEUE
    function normalizeImportUrl(u) {
        if (!u) return '';
        try {
            const p = new URL(String(u).trim());
            const host = p.hostname.replace(/^www\./i, '').toLowerCase();
            const path = p.pathname.replace(/\/+$/, '').toLowerCase();
            return host + path + (p.search || '');
        } catch {
            return String(u).trim().toLowerCase().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');
        }
    }

    function slugifyTitle(t) {
        return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }

    function titleTokenSet(t) {
        const stop = new Set(['with', 'and', 'for', 'the', 'full', 'stack', 'complete', 'script', 'platform', 'system', 'website', 'app', 'devgive', 'php']);
        return new Set(
            String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !stop.has(w))
        );
    }

    function findDuplicateScript(candidate, includeStaged = true) {
        const scripts = (state.data && state.data.scripts) || [];
        const staged = includeStaged ? ((state.data && state.data.importedDrafts) || []) : [];
        const candUrl = normalizeImportUrl(candidate.sourceUrl || candidate.url || '');
        const candSlug = (candidate.slug || slugifyTitle(candidate.title || '')).toLowerCase();
        const candTitleLower = String(candidate.title || '').trim().toLowerCase();
        const candTokens = titleTokenSet(candidate.title || '');

        const checkList = (arr, sourceLabel) => {
            for (const item of arr) {
                const itemUrl = normalizeImportUrl(item.sourceUrl || '');
                if (candUrl && itemUrl && candUrl === itemUrl) {
                    return { isDuplicate: true, reason: 'Exact Source URL match', matchedItem: item, source: sourceLabel, similarity: 1 };
                }
                const itemSlug = String(item.slug || slugifyTitle(item.title || '')).toLowerCase();
                if (candSlug && itemSlug && candSlug === itemSlug) {
                    return { isDuplicate: true, reason: 'Exact Slug match', matchedItem: item, source: sourceLabel, similarity: 1 };
                }
                const itemTitleLower = String(item.title || '').trim().toLowerCase();
                if (candTitleLower && itemTitleLower && candTitleLower === itemTitleLower) {
                    return { isDuplicate: true, reason: 'Exact Title match', matchedItem: item, source: sourceLabel, similarity: 1 };
                }
                const itemTokens = titleTokenSet(item.title || '');
                if (candTokens.size >= 3 && itemTokens.size >= 3) {
                    let inter = 0;
                    candTokens.forEach(tok => { if (itemTokens.has(tok)) inter++; });
                    const union = candTokens.size + itemTokens.size - inter;
                    const jaccard = union > 0 ? inter / union : 0;
                    if (jaccard >= 0.78) {
                        return { isDuplicate: true, reason: `${Math.round(jaccard * 100)}% Title similarity`, matchedItem: item, source: sourceLabel, similarity: jaccard };
                    }
                }
            }
            return null;
        };

        return checkList(scripts, 'published') || checkList(staged, 'staged') || { isDuplicate: false, reason: '', matchedItem: null, source: '', similarity: 0 };
    }

    function resolveUrl(href, baseUrl) {
        try {
            return new URL(href, baseUrl).toString();
        } catch {
            return href;
        }
    }

    async function fetchExternalPage(targetUrl) {
        const cleanUrl = String(targetUrl || '').trim();
        if (!/^https?:\/\//i.test(cleanUrl)) throw new Error('Please enter a valid http:// or https:// URL.');

        // 1. Node Hybrid Server local proxy (raw HTML/JSON, no CORS limits)
        if (Store.isHybridServer()) {
            try {
                const r = await fetch(`/api/import-fetch?url=${encodeURIComponent(cleanUrl)}`);
                if (r.ok) {
                    const j = await r.json();
                    if (j && j.body) return { kind: (j.contentType || '').includes('json') ? 'json' : 'html', body: j.body, finalUrl: j.finalUrl || cleanUrl };
                }
            } catch {}
        }

        // 2. Direct fetch for CORS-enabled JSON/feeds (e.g. WordPress /wp-json)
        if (/wp-json|\.json|feed|rss/i.test(cleanUrl)) {
            try {
                const r = await fetch(cleanUrl);
                if (r.ok) {
                    const txt = await r.text();
                    return { kind: txt.trim().startsWith('[') || txt.trim().startsWith('{') ? 'json' : 'html', body: txt, finalUrl: cleanUrl };
                }
            } catch {}
        }

        // 3. Jina Reader CORS-friendly relay (works on GitHub Pages static hosting too)
        const jinaUrl = `https://r.jina.ai/${cleanUrl}`;
        const jResp = await fetch(jinaUrl);
        if (!jResp.ok) throw new Error(`Remote relay returned HTTP ${jResp.status}. Try "Paste HTML / Source" mode below.`);
        const mdText = await jResp.text();
        if (!mdText || mdText.length < 40) throw new Error('Empty response from target URL.');
        return { kind: 'markdown', body: mdText, finalUrl: cleanUrl };
    }

    function parseListingFromResponse(resp, baseUrl) {
        const { kind, body } = resp;
        const results = [];
        const seenUrls = new Set();

        const pushItem = (item) => {
            const norm = normalizeImportUrl(item.sourceUrl);
            if (!norm || seenUrls.has(norm) || !item.title || item.title.length < 4) return;
            seenUrls.add(norm);
            results.push(item);
        };

        if (kind === 'json') {
            try {
                const parsed = JSON.parse(body);
                const arr = Array.isArray(parsed) ? parsed : (parsed.items || parsed.posts || parsed.scripts || parsed.data || []);
                arr.forEach(p => {
                    const title = (p.title && (p.title.rendered || p.title)) || p.name || '';
                    const cleanTitle = String(title).replace(/<[^>]+>/g, '').trim();
                    const link = p.link || p.url || (p.slug ? resolveUrl('/scripts/' + p.slug, baseUrl) : '');
                    const thumb = p.thumbnail || p.featured_media_url || (p._embedded && p._embedded['wp:featuredmedia'] && p._embedded['wp:featuredmedia'][0]?.source_url) || '';
                    const excerpt = String((p.excerpt && p.excerpt.rendered) || p.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                    if (cleanTitle && link) {
                        pushItem({
                            title: cleanTitle,
                            sourceUrl: resolveUrl(link, baseUrl),
                            thumbnail: thumb ? resolveUrl(thumb, baseUrl) : '',
                            categoryHint: p.category_name || p.category || '',
                            min_donation: Number(p.min_donation || p.price || 1),
                            excerpt: excerpt.slice(0, 260)
                        });
                    }
                });
                if (results.length) return results;
            } catch {}
        }

        if (kind === 'markdown') {
            // Match Jina markdown links wrapping an image + title: [![Image...](img)... Title...](postUrl)
            const cardRe = /\[!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)([\s\S]*?)\]\((https?:\/\/[^\s)]+)\)/g;
            let m;
            while ((m = cardRe.exec(body)) !== null) {
                const imgUrl = m[1].trim();
                const inner = m[2].replace(/\s+/g, ' ').trim();
                const postUrl = m[3].trim();
                if (/\/(login|register|page|privacy|terms|disclaimer)\b/i.test(postUrl)) continue;
                if (/logo|favicon|branding|avatar/i.test(imgUrl) && !/scripts\/|project\/|post|product/i.test(postUrl)) continue;

                let title = inner;
                const hMatch = inner.match(/###\s*([^$]+?)(?:\s*\$\d|\s*View details|$)/i);
                if (hMatch) title = hMatch[1].trim();
                else title = inner.replace(/Free via task|View details|\$\d+(?:\.\d+)?/gi, '').trim();

                const priceMatch = inner.match(/\$(\d+(?:\.\d+)?)/);
                const catMatch = inner.match(/(?:Free via task|Premium)\s+([A-Za-z &/-]{2,25})\s+###/i);
                if (title && title.length >= 6) {
                    pushItem({
                        title,
                        sourceUrl: postUrl,
                        thumbnail: imgUrl,
                        categoryHint: catMatch ? catMatch[1].trim() : '',
                        min_donation: priceMatch ? Number(priceMatch[1]) : 1,
                        excerpt: ''
                    });
                }
            }
            if (results.length) return results;
        }

        // HTML (and RSS fallback)
        const doc = new DOMParser().parseFromString(body, 'text/html');
        // Check RSS <item>
        const rssItems = doc.querySelectorAll('item, entry');
        if (rssItems.length >= 2) {
            rssItems.forEach(it => {
                const t = it.querySelector('title')?.textContent?.trim() || '';
                const lk = it.querySelector('link')?.textContent?.trim() || it.querySelector('link')?.getAttribute('href') || '';
                const desc = (it.querySelector('description, summary, content')?.textContent || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                const media = it.querySelector('enclosure')?.getAttribute('url') || '';
                if (t && lk) {
                    pushItem({ title: t, sourceUrl: resolveUrl(lk, baseUrl), thumbnail: media ? resolveUrl(media, baseUrl) : '', categoryHint: '', min_donation: 1, excerpt: desc.slice(0, 260) });
                }
            });
            if (results.length) return results;
        }

        // Standard HTML cards: anchors with img + heading/text
        doc.querySelectorAll('a[href]').forEach(a => {
            const href = a.getAttribute('href') || '';
            if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
            if (/^\/?(login|register|logout|cart|page\/|privacy|terms|disclaimer|tag\/|category\/?$|#$)/i.test(href)) return;
            const img = a.querySelector('img');
            const heading = a.querySelector('h1, h2, h3, h4, .title, .card-title');
            if (!img && !heading) return;
            const rawTitle = (heading ? heading.textContent : a.textContent || '').replace(/\s+/g, ' ').trim();
            const cleanTitle = rawTitle.replace(/Free via task|View details|\$\d+(?:\.\d+)?/gi, '').trim();
            if (!cleanTitle || cleanTitle.length < 6 || cleanTitle.length > 180) return;

            const absHref = resolveUrl(href, baseUrl);
            const imgSrc = img ? resolveUrl(img.getAttribute('src') || img.getAttribute('data-src') || '', baseUrl) : '';
            if (/logo|favicon|branding/i.test(imgSrc) && !/scripts\/|project\/|post|product|item/i.test(absHref)) return;
            const fullTxt = a.textContent.replace(/\s+/g, ' ');
            const priceMatch = fullTxt.match(/\$(\d+(?:\.\d+)?)/);
            pushItem({
                title: cleanTitle,
                sourceUrl: absHref,
                thumbnail: imgSrc,
                categoryHint: '',
                min_donation: priceMatch ? Number(priceMatch[1]) : 1,
                excerpt: ''
            });
        });
        return results;
    }

    function parseSinglePostFromResponse(resp, postUrl, hint = {}) {
        const { kind, body } = resp;
        const originHost = (() => { try { return new URL(postUrl).hostname.replace(/^www\./i, ''); } catch { return 'external'; } })();
        let title = hint.title || '';
        let description = hint.excerpt || '';
        let thumbnail = hint.thumbnail || '';
        let features = [];
        let extraImages = [];
        let demoUrl = '';
        let categoryHint = hint.categoryHint || '';
        let minDonation = Number(hint.min_donation || 1);

        if (kind === 'markdown') {
            const tLine = body.match(/^Title:\s*(.+)$/m);
            if (tLine) title = tLine[1].replace(/\s*[—|-]\s*DevGive.*$/i, '').trim();
            const h1 = body.match(/^#\s+(.+)$/m);
            if (!title && h1) title = h1[1].trim();

            const descSec = body.match(/##\s*Description\s*\n+([\s\S]*?)(?:\n###|\n##|$)/i);
            if (descSec) {
                description = descSec[1].replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/\n{3,}/g, '\n\n').trim();
            } else {
                const mdContent = body.split(/Markdown Content:/i)[1] || body;
                const paras = mdContent.split(/\n{2,}/).map(p => p.trim()).filter(p => p.length > 50 && !p.startsWith('[!') && !p.startsWith('Title:') && !p.startsWith('URL Source:'));
                if (paras.length) description = paras.slice(0, 3).join('\n\n');
            }

            const featSec = body.match(/###\s*(?:Key )?Features[^\n]*\n+([\s\S]*?)(?:\n##|$)/i);
            if (featSec) {
                features = featSec[1].split('\n').map(l => l.replace(/^[*•\-]\s*/, '').trim()).filter(l => l.length > 2 && l.length < 180);
            }

            const imgs = [...body.matchAll(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/g)].map(x => x[1]).filter(u => !/logo|favicon|branding/i.test(u));
            extraImages = [...new Set(imgs)];
            if (!thumbnail && extraImages.length) thumbnail = extraImages[0];

            const yt = body.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[^\s)"']+/i);
            if (yt) demoUrl = yt[0];
            const pm = body.match(/\$(\d+(?:\.\d+)?)/);
            if (pm && !hint.min_donation) minDonation = Number(pm[1]);
        } else {
            const doc = new DOMParser().parseFromString(body, 'text/html');
            const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
            const h1 = doc.querySelector('h1')?.textContent?.trim() || '';
            title = (h1 || ogTitle || doc.title || title).replace(/\s*[—|-]\s*DevGive.*$/i, '').trim();

            const ogImg = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
            const pageImgs = Array.from(doc.querySelectorAll('img')).map(im => resolveUrl(im.getAttribute('src') || im.getAttribute('data-src') || '', postUrl))
                .filter(u => /^https?:\/\//i.test(u) && !/logo|favicon|branding|avatar|icon/i.test(u));
            if (ogImg && !/branding|logo/i.test(ogImg)) pageImgs.unshift(resolveUrl(ogImg, postUrl));
            extraImages = [...new Set(pageImgs)];
            if (!thumbnail && extraImages.length) thumbnail = extraImages[0];
            else if (thumbnail) thumbnail = resolveUrl(thumbnail, postUrl);

            const ogDesc = doc.querySelector('meta[property="og:description"], meta[name="description"]')?.getAttribute('content')?.trim() || '';
            const proseParas = Array.from(doc.querySelectorAll('article p, main p, .prose p, .description p'))
                .map(p => p.textContent.replace(/\s+/g, ' ').trim()).filter(t => t.length > 40);
            description = proseParas.length ? proseParas.slice(0, 4).join('\n\n') : (ogDesc || description);

            const liList = Array.from(doc.querySelectorAll('article li, main ul li, .features li'))
                .map(li => li.textContent.replace(/\s+/g, ' ').trim()).filter(t => t.length > 4 && t.length < 180);
            if (liList.length) features = [...new Set(liList)].slice(0, 12);

            const ytEl = doc.querySelector('a[href*="youtu"], iframe[src*="youtu"]');
            if (ytEl) demoUrl = ytEl.getAttribute('href') || ytEl.getAttribute('src') || '';
        }

        // Category auto-guess against existing Dev-Box categories
        const cats = (state.data && state.data.categories) || [];
        const combinedTxt = `${title} ${categoryHint} ${description}`.toLowerCase();
        const matchedCat = cats.find(c => combinedTxt.includes(c.name.toLowerCase()) || combinedTxt.includes(c.slug.toLowerCase()));
        if (matchedCat) categoryHint = matchedCat.slug;

        return {
            id: 'imp-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            title: title || 'Imported Script',
            slug: slugifyTitle(title || 'imported-script'),
            sourceUrl: postUrl,
            importedFrom: originHost,
            thumbnail: thumbnail || 'assets/uploads/thumbnails/c4d0e1bbfafb8278ccde4932f02a5294.jpg',
            extraImages,
            categoryHint: categoryHint || (cats[0]?.slug || 'saas'),
            min_donation: minDonation || 1,
            free_via_tasks: true,
            demo_url: demoUrl,
            description: description || 'Imported project description — edit details before publishing.',
            features: features.length ? features : ['Fully Responsive Design (Mobile & Desktop)', 'Clean & Well-Documented Source Code'],
            fetchedAt: Store.formatDate(new Date()),
            status: 'hold'
        };
    }

    async function fetchExternalImageAsDataUrl(imageUrl) {
        const proxied = `https://wsrv.nl/?url=${encodeURIComponent(imageUrl)}&w=900&output=jpg&q=82`;
        let blob = null;
        try {
            const r = await fetch(proxied);
            if (r.ok) blob = await r.blob();
        } catch {}
        if (!blob) {
            const r2 = await fetch(imageUrl);
            if (!r2.ok) throw new Error('Image fetch failed');
            blob = await r2.blob();
        }
        return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                    const maxW = 900;
                    const scale = img.width > maxW ? (maxW / img.width) : 1;
                    const c = document.createElement('canvas');
                    c.width = Math.round(img.width * scale);
                    c.height = Math.round(img.height * scale);
                    const ctx = c.getContext('2d');
                    ctx.drawImage(img, 0, 0, c.width, c.height);
                    resolve(c.toDataURL('image/jpeg', 0.80));
                };
                img.onerror = () => resolve(reader.result);
                img.src = reader.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    async function localizeAssetToSite(imageUrl, slugHint = 'asset') {
        const url = String(imageUrl || '').trim();
        if (!url || url.startsWith('data:image/') || url.startsWith('assets/')) return url;
        if (!/^https?:\/\//i.test(url)) return url;

        const cleanSlug = slugifyTitle(slugHint).slice(0, 40) || 'asset';

        // Tier 1: Node Hybrid Server saves real file under assets/uploads/imported/
        if (Store.isHybridServer()) {
            try {
                const r = await fetch('/api/import-asset', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ imageUrl: url, slug: cleanSlug })
                });
                if (r.ok) {
                    const j = await r.json();
                    if (j && j.localPath) return j.localPath;
                }
            } catch {}
        }

        // Convert/compress via CORS-friendly canvas relay
        try {
            const dataUrl = await fetchExternalImageAsDataUrl(url);

            // Tier 2: If GitHub Sync PAT is configured, upload real asset file to assets/uploads/imported/ in repo
            const gh = (state.data && state.data.adminConfig && state.data.adminConfig.github) || {};
            const ghToken = Store.getGitHubToken ? Store.getGitHubToken() : '';
            if (ghToken && gh.owner && gh.repo) {
                try {
                    const b64 = String(dataUrl).split(',')[1] || '';
                    const shortHash = Math.abs(url.split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0)).toString(36).slice(0, 6);
                    const repoPath = `assets/uploads/imported/${cleanSlug}-${shortHash}.jpg`;
                    const apiUrl = `https://api.github.com/repos/${gh.owner}/${gh.repo}/contents/${repoPath}`;
                    let sha = undefined;
                    const chk = await fetch(`${apiUrl}?ref=${gh.branch || 'main'}`, { headers: { Authorization: `Bearer ${ghToken}` } });
                    if (chk.ok) sha = (await chk.json()).sha;
                    const putRes = await fetch(apiUrl, {
                        method: 'PUT',
                        headers: { Authorization: `Bearer ${ghToken}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            message: `Upload imported asset ${cleanSlug}`,
                            content: b64,
                            branch: gh.branch || 'main',
                            ...(sha ? { sha } : {})
                        })
                    });
                    if (putRes.ok) return repoPath;
                } catch {}
            }

            // Tier 3: Store compressed self-hosted JPEG directly in Firestore / site-data
            return dataUrl;
        } catch {
            return url;
        }
    }

    async function localizeDraftAssets(draft) {
        const cfg = (state.data && state.data.importSettings) || {};
        if (cfg.localizeAssets === false) return draft;
        const slugHint = draft.slug || draft.title || 'imported';
        if (draft.thumbnail && /^https?:\/\//i.test(draft.thumbnail)) {
            draft.thumbnail = await localizeAssetToSite(draft.thumbnail, slugHint);
        }
        if (Array.isArray(draft.extraImages) && draft.extraImages.length) {
            const limited = draft.extraImages.slice(0, 4);
            const localized = [];
            for (let i = 0; i < limited.length; i++) {
                localized.push(await localizeAssetToSite(limited[i], `${slugHint}-${i + 1}`));
            }
            draft.extraImages = localized;
        }
        draft.assetsLocalized = true;
        return draft;
    }

    function openImportSourceModal(idx = null) {
        const { escapeHtml } = Store;
        state.data.importSources = state.data.importSources || [];
        const existing = idx !== null ? state.data.importSources[idx] : null;
        const src = existing || { id: '', name: '', url: '', defaultCategory: '', autoCollect: true, enabled: true };
        const cats = state.data.categories || [];
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Saved Source Site' : 'Add Source Site for Auto-Import'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="imp-src-form" class="space-y-4 text-sm">
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">Source Name</label>
                    <input type="text" id="is-name" required value="${escapeHtml(src.name)}" placeholder="e.g. DevGive Scripts" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                </div>
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">Listing / Feed / API URL</label>
                    <input type="url" id="is-url" required value="${escapeHtml(src.url)}" placeholder="https://devgive.com/scripts" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                </div>
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">Default Category (optional)</label>
                    <select id="is-cat" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        <option value="">Auto-detect from post</option>
                        ${cats.map(c => `<option value="${escapeHtml(c.slug)}" ${src.defaultCategory === c.slug ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
                    </select>
                </div>
                <div class="flex flex-wrap gap-4">
                    <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="is-auto" ${src.autoCollect !== false ? 'checked' : ''}> Auto-collect new posts</label>
                    <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="is-en" ${src.enabled !== false ? 'checked' : ''}> Enabled</label>
                </div>
                <div class="flex justify-end gap-2">
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Cancel</button>
                    <button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold">Save Source</button>
                </div>
            </form>
        `);
        document.getElementById('imp-src-form').onsubmit = async (e) => {
            e.preventDefault();
            const item = {
                id: existing?.id || ('src-' + Date.now()),
                name: document.getElementById('is-name').value.trim(),
                url: document.getElementById('is-url').value.trim(),
                defaultCategory: document.getElementById('is-cat').value,
                autoCollect: document.getElementById('is-auto').checked,
                enabled: document.getElementById('is-en').checked,
                lastSyncedAt: existing?.lastSyncedAt || '',
                lastStats: existing?.lastStats || null
            };
            if (existing) state.data.importSources[idx] = item;
            else state.data.importSources.push(item);
            await persist('Source site saved!', e.target);
            closeModal();
            renderContent();
        };
    }

    async function syncSavedSources(targetIndexes = null, isAuto = false) {
        state.data.importSources = state.data.importSources || [];
        state.data.importedDrafts = state.data.importedDrafts || [];
        const sources = state.data.importSources;
        const indexes = Array.isArray(targetIndexes)
            ? targetIndexes
            : sources.map((s, i) => (s.enabled !== false && (!isAuto || s.autoCollect !== false) ? i : -1)).filter(i => i >= 0);

        if (!indexes.length) {
            if (!isAuto) toast('No enabled saved sources to sync.', true);
            return 0;
        }

        const btn = document.getElementById('imp-sync-all-btn');
        if (btn && !isAuto) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Syncing Sites...';
        }

        let totalAdded = 0, totalDupes = 0;
        for (const i of indexes) {
            const src = sources[i];
            if (!src || !src.url) continue;
            try {
                const resp = await fetchExternalPage(src.url);
                const list = parseListingFromResponse(resp, src.url);
                let srcNew = 0, srcDup = 0;
                for (const item of list) {
                    const dup = findDuplicateScript(item, true);
                    if (dup.isDuplicate) { srcDup++; continue; }
                    try {
                        const detailResp = await fetchExternalPage(item.sourceUrl);
                        const full = parseSinglePostFromResponse(detailResp, item.sourceUrl, item);
                        if (src.defaultCategory) full.categoryHint = src.defaultCategory;
                        const finalDup = findDuplicateScript(full, true);
                        if (finalDup.isDuplicate) { srcDup++; continue; }
                        await localizeDraftAssets(full);
                        state.data.importedDrafts.unshift(full);
                        srcNew++;
                    } catch {
                        const fallback = parseSinglePostFromResponse({ kind: 'html', body: '' }, item.sourceUrl, item);
                        if (src.defaultCategory) fallback.categoryHint = src.defaultCategory;
                        await localizeDraftAssets(fallback);
                        state.data.importedDrafts.unshift(fallback);
                        srcNew++;
                    }
                }
                src.lastSyncedAt = Store.formatDate(new Date()) + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                src.lastStats = { total: list.length, newCount: srcNew, dupCount: srcDup };
                totalAdded += srcNew;
                totalDupes += srcDup;
            } catch (e) {
                src.lastStats = { total: 0, newCount: 0, dupCount: 0, error: e.message };
            }
        }

        state.data.importSettings = state.data.importSettings || {};
        if (isAuto) state.data.importSettings.lastAutoCollectAt = new Date().toISOString();

        if (totalAdded > 0 || !isAuto) {
            await Store.saveData(state.data);
            updateHybridPill();
            renderNav();
        }

        if (!isAuto) {
            toast(`Synced ${indexes.length} site(s): ${totalAdded} new held, ${totalDupes} duplicates detected & skipped!`);
            renderContent();
        } else if (totalAdded > 0) {
            toast(`Auto-collected ${totalAdded} new post(s) from saved sites into Hold Queue!`);
            if (state.activeTab === 'importer') renderContent();
        }
        return totalAdded;
    }

    async function inspectSavedSource(idx) {
        const src = (state.data.importSources || [])[idx];
        if (!src) return;
        state.importMode = 'scan';
        state.importUrl = src.url;
        renderContent();
        await scanImportListing();
    }

    async function maybeAutoCollectOnOpen() {
        const cfg = (state.data && state.data.importSettings) || {};
        if (!cfg.autoCollectOnOpen) return;
        const sources = (state.data && state.data.importSources) || [];
        if (!sources.some(s => s.enabled !== false && s.autoCollect !== false)) return;
        const lastTs = cfg.lastAutoCollectAt ? new Date(cfg.lastAutoCollectAt).getTime() : 0;
        const cooldownMs = (Number(cfg.cooldownHours || 6)) * 3600000;
        if (lastTs && (Date.now() - lastTs) < cooldownMs) return;
        setTimeout(() => { syncSavedSources(null, true).catch(() => {}); }, 1200);
    }

    function renderImporterTab() {
        const { escapeHtml } = Store;
        const held = state.data.importedDrafts || [];
        const sources = state.data.importSources || [];
        const impCfg = state.data.importSettings || {};
        const scanItems = state.importScanItems || [];
        const newCount = scanItems.filter(x => !x._dup?.isDuplicate).length;
        const dupCount = scanItems.length - newCount;
        const shownScan = state.importHideDupes ? scanItems.filter(x => !x._dup?.isDuplicate) : scanItems;

        return `
            <div class="space-y-6">
                <!-- Info Header -->
                <div class="admin-card bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-700 rounded-2xl p-6 text-white shadow-lg">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div>
                            <span class="px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-extrabold uppercase tracking-wider">Multi-Site Auto-Importer &amp; Hold Queue</span>
                            <h3 class="text-xl font-extrabold mt-1.5">Auto-Collect Posts, Upload Assets to Your Site &amp; Block Duplicates</h3>
                            <p class="text-xs text-indigo-100 mt-1 max-w-2xl">Save multiple source websites below to auto-collect new posts into the <strong>Hold Queue</strong>, upload all post images onto your own site, and auto-detect duplicates already published.</p>
                        </div>
                        <div class="flex items-center gap-3 flex-shrink-0 bg-white/10 rounded-2xl px-4 py-3 border border-white/15">
                            <div class="text-center pr-3 border-r border-white/15">
                                <p class="text-2xl font-extrabold">${sources.filter(s => s.enabled !== false).length}</p>
                                <p class="text-[10px] uppercase font-bold text-indigo-200">Saved Sites</p>
                            </div>
                            <div class="text-center">
                                <p class="text-2xl font-extrabold">${held.length}</p>
                                <p class="text-[10px] uppercase font-bold text-indigo-200">On Hold</p>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Saved Multi-Site Sources & Auto-Collector -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div>
                            <h3 class="font-extrabold text-base flex items-center gap-2"><i class="fa-solid fa-layer-group text-indigo-600"></i> Saved Source Sites &amp; Auto-Collector</h3>
                            <p class="text-xs admin-muted text-slate-500">Save multiple sites here. Auto-collect checks enabled sites, flags duplicates, uploads images to your site, and holds new posts for review.</p>
                        </div>
                        <div class="flex flex-wrap gap-2">
                            <button type="button" onclick="window.DevBoxAdmin.openImportSourceModal()" class="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100">
                                <i class="fa-solid fa-plus mr-1"></i> Add Source Site
                            </button>
                            <button type="button" id="imp-sync-all-btn" onclick="window.DevBoxAdmin.syncSavedSources()" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-sm">
                                <i class="fa-solid fa-rotate mr-1.5"></i> Sync All Enabled Sites
                            </button>
                        </div>
                    </div>

                    <div class="flex flex-wrap gap-5 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                        <label class="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                            <input type="checkbox" ${impCfg.autoCollectOnOpen !== false ? 'checked' : ''} onchange="window.DevBoxAdmin.toggleImportSetting('autoCollectOnOpen', this.checked)" class="accent-indigo-600">
                            Auto-collect new posts when Admin opens (every ${Number(impCfg.cooldownHours || 6)}h)
                        </label>
                        <label class="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                            <input type="checkbox" ${impCfg.localizeAssets !== false ? 'checked' : ''} onchange="window.DevBoxAdmin.toggleImportSetting('localizeAssets', this.checked)" class="accent-indigo-600">
                            Auto-upload all post images &amp; assets to my site
                        </label>
                    </div>

                    ${sources.length === 0 ? `<p class="text-xs text-slate-400">No source sites saved yet. Click "+ Add Source Site" above.</p>` : `
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                            ${sources.map((src, idx) => {
                                const st = src.lastStats;
                                return `
                                <div class="p-4 rounded-2xl border ${src.enabled === false ? 'border-slate-200 opacity-60' : 'border-slate-200'} admin-surface space-y-2.5">
                                    <div class="flex items-start justify-between gap-2">
                                        <div class="min-w-0">
                                            <div class="flex flex-wrap items-center gap-1.5">
                                                <h4 class="font-extrabold text-sm truncate">${escapeHtml(src.name)}</h4>
                                                ${src.autoCollect !== false ? `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">Auto</span>` : ''}
                                                ${src.enabled === false ? `<span class="px-2 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold">Off</span>` : ''}
                                            </div>
                                            <p class="text-[11px] text-slate-500 truncate">${escapeHtml(src.url)}</p>
                                        </div>
                                        <div class="flex items-center gap-1 flex-shrink-0">
                                            <button type="button" onclick="window.DevBoxAdmin.openImportSourceModal(${idx})" class="p-1.5 text-slate-400 hover:text-indigo-600" title="Edit"><i class="fa-solid fa-pen"></i></button>
                                            <button type="button" onclick="window.DevBoxAdmin.deleteImportSource(${idx})" class="p-1.5 text-slate-400 hover:text-red-600" title="Delete"><i class="fa-solid fa-trash"></i></button>
                                        </div>
                                    </div>
                                    ${st ? `
                                        <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
                                            ${st.error
                                                ? `<span class="px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold">Sync error: ${escapeHtml(st.error).slice(0, 45)}</span>`
                                                : `
                                                    <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">Scanned: ${st.total}</span>
                                                    <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold">New Held: ${st.newCount}</span>
                                                    <span class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">Duplicates: ${st.dupCount}</span>
                                                `}
                                            ${src.lastSyncedAt ? `<span class="text-slate-400 ml-auto">${escapeHtml(src.lastSyncedAt)}</span>` : ''}
                                        </div>
                                    ` : `<p class="text-[11px] text-slate-400">Not synced yet</p>`}
                                    <div class="flex gap-2 pt-1">
                                        <button type="button" onclick="window.DevBoxAdmin.inspectSavedSource(${idx})" class="flex-1 py-1.5 px-3 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100">
                                            <i class="fa-solid fa-magnifying-glass mr-1"></i> Inspect &amp; Show Duplicates
                                        </button>
                                        <button type="button" onclick="window.DevBoxAdmin.syncSavedSources([${idx}])" class="py-1.5 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                                            <i class="fa-solid fa-cloud-arrow-down mr-1"></i> Collect New
                                        </button>
                                    </div>
                                </div>
                                `;
                            }).join('')}
                        </div>
                    `}
                </div>

                <!-- Fetcher Console -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
                    <div class="flex flex-wrap gap-2 border-b border-slate-100 pb-3">
                        <button type="button" onclick="window.DevBoxAdmin.setImportMode('scan')" class="px-4 py-2 rounded-xl text-xs font-bold ${state.importMode === 'scan' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}"><i class="fa-solid fa-globe mr-1.5"></i>Scan Website / Listing</button>
                        <button type="button" onclick="window.DevBoxAdmin.setImportMode('single')" class="px-4 py-2 rounded-xl text-xs font-bold ${state.importMode === 'single' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}"><i class="fa-solid fa-link mr-1.5"></i>Import Single Post URL</button>
                        <button type="button" onclick="window.DevBoxAdmin.setImportMode('paste')" class="px-4 py-2 rounded-xl text-xs font-bold ${state.importMode === 'paste' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}"><i class="fa-solid fa-code mr-1.5"></i>Paste HTML / Text Source</button>
                    </div>

                    ${state.importMode === 'scan' ? `
                        <div class="space-y-3">
                            <div class="flex flex-col sm:flex-row gap-2">
                                <input type="url" id="imp-scan-url" value="${escapeHtml(state.importUrl)}" placeholder="https://devgive.com/scripts" class="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 admin-input outline-none text-sm">
                                <button type="button" id="imp-scan-btn" onclick="window.DevBoxAdmin.scanImportListing()" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 whitespace-nowrap">
                                    <i class="fa-solid fa-magnifying-glass mr-1.5"></i> Scan Posts
                                </button>
                            </div>
                            <div class="flex flex-wrap items-center gap-2 text-xs">
                                <span class="text-slate-400 font-semibold">Quick presets:</span>
                                <button type="button" onclick="document.getElementById('imp-scan-url').value='https://devgive.com/scripts'" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 font-semibold">devgive.com/scripts</button>
                                <button type="button" onclick="document.getElementById('imp-scan-url').value='https://devgive.com/scripts?page=2'" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 font-semibold">devgive.com Page 2</button>
                                <button type="button" onclick="document.getElementById('imp-scan-url').value='https://devgive.com/scripts?page=3'" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 font-semibold">devgive.com Page 3</button>
                            </div>
                        </div>

                        ${scanItems.length ? `
                            <div class="pt-3 border-t border-slate-100 space-y-3">
                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    <div class="flex flex-wrap items-center gap-2 text-xs">
                                        <span class="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-slate-700">Found ${scanItems.length} posts</span>
                                        <span class="px-2.5 py-1 rounded-lg bg-emerald-100 font-bold text-emerald-700"><i class="fa-solid fa-sparkles mr-1"></i>${newCount} New</span>
                                        <span class="px-2.5 py-1 rounded-lg bg-rose-100 font-bold text-rose-700"><i class="fa-solid fa-clone mr-1"></i>${dupCount} Duplicates Detected</span>
                                        <label class="flex items-center gap-1.5 font-semibold text-slate-600 ml-2 cursor-pointer">
                                            <input type="checkbox" ${state.importHideDupes ? 'checked' : ''} onchange="window.DevBoxAdmin.toggleImportHideDupes(this.checked)"> Hide Duplicates
                                        </label>
                                    </div>
                                    <div class="flex gap-2">
                                        <button type="button" id="imp-hold-btn" onclick="window.DevBoxAdmin.holdSelectedScanItems()" class="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold hover:bg-amber-400">
                                            <i class="fa-solid fa-box-archive mr-1.5"></i> Fetch Details &amp; Hold Selected New
                                        </button>
                                    </div>
                                </div>

                                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1">
                                    ${shownScan.map((it, idx) => {
                                        const realIdx = scanItems.indexOf(it);
                                        const dup = it._dup || { isDuplicate: false };
                                        return `
                                            <label class="flex items-start gap-3 p-3 rounded-2xl border ${dup.isDuplicate ? 'border-rose-200 bg-rose-50/40 opacity-80' : 'border-slate-200 hover:border-indigo-300'} cursor-pointer transition">
                                                <input type="checkbox" class="imp-scan-cb mt-1 w-4 h-4 accent-indigo-600" data-idx="${realIdx}" ${!dup.isDuplicate ? 'checked' : ''}>
                                                <img src="${escapeHtml(it.thumbnail || 'assets/uploads/branding/dev-box-favicon.png')}" class="w-16 h-12 rounded-lg object-cover bg-slate-100 flex-shrink-0">
                                                <div class="min-w-0 flex-1">
                                                    <p class="text-xs font-extrabold text-slate-800 line-clamp-2">${escapeHtml(it.title)}</p>
                                                    <p class="text-[10px] text-slate-400 truncate mt-0.5">${escapeHtml(it.sourceUrl)}</p>
                                                    <div class="mt-1.5 flex flex-wrap gap-1">
                                                        ${dup.isDuplicate
                                                            ? `<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-extrabold"><i class="fa-solid fa-triangle-exclamation mr-1"></i>DUPLICATE (${escapeHtml(dup.source === 'staged' ? 'In Hold Queue' : 'Already on Site')}: ${escapeHtml(dup.matchedItem?.title || '').slice(0, 30)}...)</span>`
                                                            : `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">NEW • Ready to Hold</span>`}
                                                        ${it.categoryHint ? `<span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">${escapeHtml(it.categoryHint)}</span>` : ''}
                                                    </div>
                                                </div>
                                            </label>
                                        `;
                                    }).join('')}
                                </div>
                            </div>
                        ` : ''}
                    ` : state.importMode === 'single' ? `
                        <div class="space-y-3">
                            <p class="text-xs text-slate-500">Paste any single script/article URL (e.g. <code>https://devgive.com/scripts/...</code>) to copy its full description, features, thumbnail, and demo URL into your Hold Queue.</p>
                            <div class="flex flex-col sm:flex-row gap-2">
                                <input type="url" id="imp-single-url" value="${escapeHtml(state.importSingleUrl)}" placeholder="https://devgive.com/scripts/..." class="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 admin-input outline-none text-sm">
                                <button type="button" id="imp-single-btn" onclick="window.DevBoxAdmin.importSinglePostUrl()" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 whitespace-nowrap">
                                    <i class="fa-solid fa-download mr-1.5"></i> Copy to Hold Queue
                                </button>
                            </div>
                        </div>
                    ` : `
                        <div class="space-y-3">
                            <p class="text-xs text-slate-500">If a target website blocks external fetchers, copy &amp; paste its page HTML or text below along with the source URL to extract &amp; hold the post.</p>
                            <input type="url" id="imp-paste-url" placeholder="Original Post URL (for duplicate tracking)" class="w-full px-4 py-2.5 rounded-xl border border-slate-200 admin-input outline-none text-sm">
                            <textarea id="imp-paste-raw" rows="5" placeholder="Paste full HTML or page text here..." class="w-full px-4 py-2.5 rounded-xl border border-slate-200 admin-input outline-none text-xs font-mono"></textarea>
                            <button type="button" onclick="window.DevBoxAdmin.importFromPastedSource()" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700">
                                <i class="fa-solid fa-wand-magic-sparkles mr-1.5"></i> Extract &amp; Send to Hold Queue
                            </button>
                        </div>
                    `}
                </div>

                <!-- Hold / Staging Queue -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                            <h3 class="font-extrabold text-base flex items-center gap-2"><i class="fa-solid fa-pause-circle text-amber-500"></i> Hold Queue — Waiting for Admin Review (${held.length})</h3>
                            <p class="text-xs admin-muted text-slate-500">Nothing here is public yet. Click <strong>Edit, Set Price &amp; Publish</strong> to verify info, set price, leave Download URL blank (or add link), and publish.</p>
                        </div>
                        ${held.length ? `
                            <div class="flex gap-2">
                                <button type="button" onclick="window.DevBoxAdmin.pruneDuplicateHeld()" class="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100">Remove Duplicates</button>
                                <button type="button" onclick="window.DevBoxAdmin.clearHeldQueue()" class="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold hover:bg-slate-200">Clear Queue</button>
                            </div>
                        ` : ''}
                    </div>
                    ${held.length === 0 ? `
                        <p class="text-xs admin-muted text-slate-400 py-4 text-center">Hold Queue is empty. Scan a website or paste a post URL above to stage posts here.</p>
                    ` : `
                        <div class="space-y-3">
                            ${held.map((d, idx) => {
                                const dup = findDuplicateScript(d, false);
                                return `
                                    <div class="p-4 rounded-2xl border ${dup.isDuplicate ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200'} admin-surface flex flex-col md:flex-row gap-4 items-start">
                                        <img src="${escapeHtml(d.thumbnail || 'assets/uploads/branding/dev-box-favicon.png')}" class="w-full md:w-36 h-24 rounded-xl object-cover bg-slate-100 flex-shrink-0 border border-slate-200">
                                        <div class="flex-1 min-w-0 space-y-1.5">
                                            <div class="flex flex-wrap items-center gap-2">
                                                <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase">HOLD / STAGED</span>
                                                <span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">${escapeHtml(d.categoryHint || 'general')}</span>
                                                <span class="text-[11px] text-slate-400">From: ${escapeHtml(d.importedFrom || 'External')}</span>
                                                ${dup.isDuplicate
                                                    ? `<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-extrabold"><i class="fa-solid fa-triangle-exclamation mr-1"></i>DUPLICATE on Site: "${escapeHtml(dup.matchedItem?.title || '').slice(0, 35)}"</span>`
                                                    : `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">Unique • Ready</span>`}
                                            </div>
                                            <h4 class="font-extrabold text-sm text-slate-900">${escapeHtml(d.title)}</h4>
                                            <p class="text-xs text-slate-500 line-clamp-2">${escapeHtml(d.description || '')}</p>
                                            <p class="text-[11px] text-slate-400 truncate"><a href="${escapeHtml(d.sourceUrl || '#')}" target="_blank" rel="noopener" class="hover:underline">${escapeHtml(d.sourceUrl || '')}</a></p>
                                        </div>
                                        <div class="flex md:flex-col gap-2 w-full md:w-44 flex-shrink-0">
                                            <button type="button" onclick="window.DevBoxAdmin.publishHeldDraft(${idx})" class="flex-1 py-2 px-3 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition">
                                                <i class="fa-solid fa-pen-to-square mr-1"></i> Edit, Price &amp; Publish
                                            </button>
                                            <button type="button" onclick="window.DevBoxAdmin.discardHeldDraft(${idx})" class="py-2 px-3 rounded-xl bg-red-50 text-red-600 text-xs font-bold hover:bg-red-100 transition">
                                                <i class="fa-solid fa-trash mr-1"></i> Discard
                                            </button>
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    `}
                </div>
            </div>
        `;
    }

    async function scanImportListing() {
        const inp = document.getElementById('imp-scan-url');
        const url = (inp ? inp.value : state.importUrl).trim();
        if (!url) return toast('Enter a listing URL first.', true);
        state.importUrl = url;
        const btn = document.getElementById('imp-scan-btn');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Scanning...'; }
        try {
            const resp = await fetchExternalPage(url);
            const items = parseListingFromResponse(resp, url);
            items.forEach(it => { it._dup = findDuplicateScript(it, true); });
            state.importScanItems = items;
            if (!items.length) {
                toast('No listing cards found on this URL. Try "Import Single Post URL" or "Paste HTML".', true);
            } else {
                const news = items.filter(x => !x._dup.isDuplicate).length;
                toast(`Scanned ${items.length} posts (${news} new, ${items.length - news} duplicates)!`);
            }
        } catch (e) {
            toast('Scan failed: ' + e.message, true);
        } finally {
            renderContent();
        }
    }

    async function holdSelectedScanItems() {
        const cbs = Array.from(document.querySelectorAll('.imp-scan-cb:checked'));
        if (!cbs.length) return toast('Select at least one post to hold.', true);
        const btn = document.getElementById('imp-hold-btn');
        if (btn) { btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Fetching ${cbs.length}...`; }

        state.data.importedDrafts = state.data.importedDrafts || [];
        let added = 0, skippedDupes = 0;
        for (const cb of cbs) {
            const idx = Number(cb.dataset.idx);
            const item = state.importScanItems[idx];
            if (!item) continue;
            const dupCheck = findDuplicateScript(item, true);
            if (dupCheck.isDuplicate) { skippedDupes++; continue; }
            try {
                const detailResp = await fetchExternalPage(item.sourceUrl);
                const full = parseSinglePostFromResponse(detailResp, item.sourceUrl, item);
                const finalDup = findDuplicateScript(full, true);
                if (finalDup.isDuplicate) { skippedDupes++; continue; }
                await localizeDraftAssets(full);
                state.data.importedDrafts.unshift(full);
                added++;
            } catch {
                // Fallback to listing card metadata if detail fetch fails
                const fb = parseSinglePostFromResponse({ kind: 'html', body: '' }, item.sourceUrl, item);
                await localizeDraftAssets(fb);
                state.data.importedDrafts.unshift(fb);
                added++;
            }
        }
        state.importScanItems.forEach(it => { it._dup = findDuplicateScript(it, true); });
        if (added > 0) {
            await persist(`Added ${added} post(s) to Hold Queue!${skippedDupes ? ` (${skippedDupes} duplicate(s) skipped)` : ''}`);
        } else {
            toast(`No new posts added (${skippedDupes} duplicate(s) skipped).`, true);
        }
        renderContent();
    }

    async function importSinglePostUrl() {
        const inp = document.getElementById('imp-single-url');
        const url = (inp ? inp.value : '').trim();
        if (!url) return toast('Enter a post URL first.', true);
        state.importSingleUrl = url;
        const btn = document.getElementById('imp-single-btn');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Fetching...'; }
        try {
            const preDup = findDuplicateScript({ sourceUrl: url, title: '' }, true);
            if (preDup.isDuplicate) {
                toast(`Duplicate detected! "${preDup.matchedItem.title}" is already ${preDup.source === 'staged' ? 'in your Hold Queue' : 'published on your site'}.`, true);
                renderContent();
                return;
            }
            const resp = await fetchExternalPage(url);
            const full = parseSinglePostFromResponse(resp, url, {});
            const postDup = findDuplicateScript(full, true);
            if (postDup.isDuplicate) {
                toast(`Duplicate detected: Matches "${postDup.matchedItem.title}" (${postDup.reason})!`, true);
                renderContent();
                return;
            }
            await localizeDraftAssets(full);
            state.data.importedDrafts = state.data.importedDrafts || [];
            state.data.importedDrafts.unshift(full);
            await persist(`Copied "${full.title}" (assets uploaded) into Hold Queue!`);
            state.importSingleUrl = '';
        } catch (e) {
            toast('Import failed: ' + e.message, true);
        } finally {
            renderContent();
        }
    }

    async function importFromPastedSource() {
        const url = (document.getElementById('imp-paste-url')?.value || '').trim() || ('https://external.site/post-' + Date.now());
        const raw = (document.getElementById('imp-paste-raw')?.value || '').trim();
        if (!raw || raw.length < 20) return toast('Paste the page HTML or text first.', true);
        const kind = /<\w+[\s>]/.test(raw) ? 'html' : 'markdown';
        const full = parseSinglePostFromResponse({ kind, body: raw }, url, {});
        const dup = findDuplicateScript(full, true);
        if (dup.isDuplicate) {
            return toast(`Duplicate detected: Matches "${dup.matchedItem.title}" (${dup.reason})!`, true);
        }
        await localizeDraftAssets(full);
        state.data.importedDrafts = state.data.importedDrafts || [];
        state.data.importedDrafts.unshift(full);
        await persist(`Extracted "${full.title}" (assets uploaded) into Hold Queue!`);
        renderContent();
    }

    // 3. CATEGORIES
    function renderCategoriesTab() {
        const { escapeHtml } = Store;
        const cats = state.data.categories || [];
        return `
            <div class="space-y-5">
                <div class="flex items-center justify-between">
                    <p class="text-sm admin-muted text-slate-500">Manage marketplace categories and icons.</p>
                    <button type="button" onclick="window.DevBoxAdmin.openCategoryModal()" class="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700">
                        <i class="fa-solid fa-plus mr-1"></i> Add Category
                    </button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    ${cats.map((c, idx) => {
                        const cnt = (state.data.scripts || []).filter(s => s.category === c.slug).length;
                        return `
                            <div class="admin-card bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
                                <div class="flex items-center gap-3 min-w-0">
                                    <div class="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-lg flex-shrink-0">
                                        <i class="${escapeHtml(c.icon || 'fa-solid fa-folder')}"></i>
                                    </div>
                                    <div class="min-w-0">
                                        <p class="font-bold truncate">${escapeHtml(c.name)}</p>
                                        <p class="text-xs admin-muted text-slate-500">${escapeHtml(c.slug)} • ${cnt} scripts</p>
                                    </div>
                                </div>
                                <div class="flex items-center gap-1">
                                    <button type="button" onclick="window.DevBoxAdmin.openCategoryModal(${idx})" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-pen"></i></button>
                                    <button type="button" onclick="window.DevBoxAdmin.deleteCategory(${idx})" class="p-2 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }

    function openCategoryModal(idx = null) {
        const { escapeHtml } = Store;
        const existing = idx !== null ? state.data.categories[idx] : null;
        const c = existing || { name: '', slug: '', icon: 'fa-solid fa-folder', visible: true };
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Category' : 'Add Category'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="cat-form" class="space-y-4 text-sm">
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">Category Name</label>
                    <input type="text" id="cf-name" required value="${escapeHtml(c.name)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                </div>
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">Slug</label>
                    <input type="text" id="cf-slug" value="${escapeHtml(c.slug)}" placeholder="auto-generated" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                </div>
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">FontAwesome Icon Class</label>
                    <input type="text" id="cf-icon" value="${escapeHtml(c.icon)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Setup / Install Upsell ($ USD)</label>
                        <input type="number" step="0.5" min="0" id="cf-setup-price" value="${Number(c.setupServicePrice ?? 15)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Setup Service Label</label>
                        <input type="text" id="cf-setup-label" value="${escapeHtml(c.setupServiceLabel || 'Full Server & Script Setup Service')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                </div>
                <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="cf-vis" ${c.visible !== false ? 'checked' : ''}> Visible on Storefront</label>
                <div class="flex justify-end gap-2">
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2.5 rounded-xl border border-slate-200 font-bold">Cancel</button>
                    <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold">Save Category</button>
                </div>
            </form>
        `);
        document.getElementById('cat-form').onsubmit = async function (e) {
            e.preventDefault();
            const name = document.getElementById('cf-name').value.trim();
            const slug = document.getElementById('cf-slug').value.trim() || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            const item = {
                id: slug,
                slug,
                name,
                icon: document.getElementById('cf-icon').value.trim() || 'fa-solid fa-folder',
                setupServicePrice: parseFloat(document.getElementById('cf-setup-price').value || '15'),
                setupServiceLabel: document.getElementById('cf-setup-label').value.trim() || 'Full Server & Script Setup Service',
                visible: document.getElementById('cf-vis').checked
            };
            if (existing) state.data.categories[idx] = item;
            else state.data.categories.push(item);
            closeModal();
            await persist('Category saved!');
            renderContent();
        };
    }

    // 4. MENUS & SUB-MENUS BUILDER
    function renderMenusTab() {
        const { escapeHtml } = Store;
        const menus = state.data.menus || { header: [], mobileBottom: [], footer: [] };
        const sub = state.menuSubTab;

        let bodyHtml = '';
        if (sub === 'header') {
            bodyHtml = `
                <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <p class="text-xs admin-muted text-slate-500">Manage Desktop Header items and nested dropdown Sub-Menus.</p>
                    <div class="flex gap-2">
                        <button type="button" onclick="window.DevBoxAdmin.syncBrowseSubmenu()" class="px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold hover:bg-emerald-100">
                            <i class="fa-solid fa-rotate mr-1"></i> Sync Browse Sub-Menus
                        </button>
                        <button type="button" onclick="window.DevBoxAdmin.openMenuModal('header')" class="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
                            <i class="fa-solid fa-plus mr-1"></i> Add Top Menu
                        </button>
                    </div>
                </div>
                <div class="space-y-4">
                    ${(menus.header || []).map((m, idx) => `
                        <div class="admin-card bg-white rounded-2xl border border-slate-200 p-4">
                            <div class="flex flex-wrap items-center justify-between gap-3">
                                <div class="flex items-center gap-3">
                                    <span class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><i class="${escapeHtml(m.icon || 'fa-solid fa-link')}"></i></span>
                                    <div>
                                        <p class="font-extrabold text-sm">${escapeHtml(m.label)} ${m.visible === false ? '<span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded ml-1">Hidden</span>' : ''}</p>
                                        <p class="text-xs admin-muted text-slate-400">${escapeHtml(m.url)} • ${(m.children || []).length} sub-items</p>
                                    </div>
                                </div>
                                <div class="flex items-center gap-1">
                                    <button type="button" onclick="window.DevBoxAdmin.moveMenu('header', ${idx}, -1)" class="p-2 text-slate-400 hover:text-indigo-600" title="Move Up"><i class="fa-solid fa-arrow-up"></i></button>
                                    <button type="button" onclick="window.DevBoxAdmin.moveMenu('header', ${idx}, 1)" class="p-2 text-slate-400 hover:text-indigo-600" title="Move Down"><i class="fa-solid fa-arrow-down"></i></button>
                                    <button type="button" onclick="window.DevBoxAdmin.openMenuModal('submenu', ${idx})" class="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 text-xs font-bold">+ Sub-Menu</button>
                                    <button type="button" onclick="window.DevBoxAdmin.openMenuModal('header', ${idx})" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-pen"></i></button>
                                    <button type="button" onclick="window.DevBoxAdmin.deleteMenu('header', ${idx})" class="p-2 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                                </div>
                            </div>
                            ${(m.children || []).length > 0 ? `
                                <div class="mt-3 pl-4 md:pl-10 space-y-1.5 border-l-2 border-indigo-100">
                                    ${m.children.map((c, cidx) => `
                                        <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 admin-surface text-xs">
                                            <div class="flex items-center gap-2 min-w-0">
                                                <i class="${escapeHtml(c.icon || 'fa-solid fa-angle-right')} text-indigo-500"></i>
                                                <span class="font-bold truncate">${escapeHtml(c.label)}</span>
                                                <span class="admin-muted text-slate-400 truncate hidden sm:inline">${escapeHtml(c.url)}</span>
                                                ${c.badge ? `<span class="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">${escapeHtml(c.badge)}</span>` : ''}
                                            </div>
                                            <div class="flex items-center gap-1 flex-shrink-0">
                                                <button type="button" onclick="window.DevBoxAdmin.moveSubMenu(${idx}, ${cidx}, -1)" class="p-1 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-arrow-up"></i></button>
                                                <button type="button" onclick="window.DevBoxAdmin.moveSubMenu(${idx}, ${cidx}, 1)" class="p-1 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-arrow-down"></i></button>
                                                <button type="button" onclick="window.DevBoxAdmin.openMenuModal('submenu', ${idx}, ${cidx})" class="p-1 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-pen"></i></button>
                                                <button type="button" onclick="window.DevBoxAdmin.deleteSubMenu(${idx}, ${cidx})" class="p-1 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                                            </div>
                                        </div>
                                    `).join('')}
                                </div>
                            ` : ''}
                        </div>
                    `).join('')}
                </div>
            `;
        } else {
            const listKey = sub === 'mobile' ? 'mobileBottom' : 'footer';
            const list = menus[listKey] || [];
            bodyHtml = `
                <div class="flex items-center justify-between mb-4">
                    <p class="text-xs admin-muted text-slate-500">${sub === 'mobile' ? '5-slot Mobile Bottom Navigation bar' : 'Footer Legal & Info links'}</p>
                    <button type="button" onclick="window.DevBoxAdmin.openMenuModal('${listKey}')" class="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
                        <i class="fa-solid fa-plus mr-1"></i> Add Item
                    </button>
                </div>
                <div class="space-y-2.5">
                    ${list.map((m, idx) => `
                        <div class="admin-card bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
                            <div class="flex items-center gap-3">
                                ${m.icon ? `<span class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><i class="${escapeHtml(m.icon)}"></i></span>` : ''}
                                <div>
                                    <p class="font-bold text-sm">${escapeHtml(m.label)}</p>
                                    <p class="text-xs admin-muted text-slate-400">${escapeHtml(m.url)}</p>
                                </div>
                            </div>
                            <div class="flex items-center gap-1">
                                <button type="button" onclick="window.DevBoxAdmin.moveMenu('${listKey}', ${idx}, -1)" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-arrow-up"></i></button>
                                <button type="button" onclick="window.DevBoxAdmin.moveMenu('${listKey}', ${idx}, 1)" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-arrow-down"></i></button>
                                <button type="button" onclick="window.DevBoxAdmin.openMenuModal('${listKey}', ${idx})" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-pen"></i></button>
                                <button type="button" onclick="window.DevBoxAdmin.deleteMenu('${listKey}', ${idx})" class="p-2 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        }

        return `
            <div class="space-y-5">
                <div class="flex flex-wrap gap-2 bg-slate-200/70 admin-surface p-1 rounded-2xl w-fit">
                    <button type="button" onclick="window.DevBoxAdmin.setMenuSubTab('header')" class="px-4 py-2 rounded-xl text-xs font-bold ${sub === 'header' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'}">Header & Sub-Menus</button>
                    <button type="button" onclick="window.DevBoxAdmin.setMenuSubTab('mobile')" class="px-4 py-2 rounded-xl text-xs font-bold ${sub === 'mobile' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'}">Mobile Bottom Nav</button>
                    <button type="button" onclick="window.DevBoxAdmin.setMenuSubTab('footer')" class="px-4 py-2 rounded-xl text-xs font-bold ${sub === 'footer' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'}">Footer Links</button>
                </div>
                ${bodyHtml}
            </div>
        `;
    }

    function openMenuModal(target, idx = null, subIdx = null) {
        const { escapeHtml } = Store;
        let existing = null;
        if (target === 'submenu') {
            if (subIdx !== null) existing = state.data.menus.header[idx].children[subIdx];
        } else if (idx !== null) {
            existing = state.data.menus[target][idx];
        }
        const m = existing || { label: '', url: '', icon: 'fa-solid fa-link', badge: '', visible: true, newTab: false };

        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Menu Item' : 'Add Menu Item'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="menu-form" class="space-y-4 text-sm">
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">Label</label>
                    <input type="text" id="mf-label" required value="${escapeHtml(m.label)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                </div>
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">URL / Link</label>
                    <input type="text" id="mf-url" required value="${escapeHtml(m.url)}" placeholder="scripts.html?category=saas" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                </div>
                <div class="grid grid-cols-2 gap-3">
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Icon Class</label>
                        <input type="text" id="mf-icon" value="${escapeHtml(m.icon || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Badge (Optional)</label>
                        <input type="text" id="mf-badge" value="${escapeHtml(m.badge || '')}" placeholder="NEW / FREE" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                </div>
                <div class="flex gap-4">
                    <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="mf-vis" ${m.visible !== false ? 'checked' : ''}> Visible</label>
                    <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="mf-tab" ${m.newTab ? 'checked' : ''}> Open in New Tab</label>
                </div>
                <div class="flex justify-end gap-2">
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2.5 rounded-xl border border-slate-200 font-bold">Cancel</button>
                    <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold">Save Item</button>
                </div>
            </form>
        `);

        document.getElementById('menu-form').onsubmit = async function (e) {
            e.preventDefault();
            const item = {
                id: existing?.id || 'm-' + Date.now(),
                label: document.getElementById('mf-label').value.trim(),
                url: document.getElementById('mf-url').value.trim(),
                icon: document.getElementById('mf-icon').value.trim(),
                badge: document.getElementById('mf-badge').value.trim(),
                visible: document.getElementById('mf-vis').checked,
                newTab: document.getElementById('mf-tab').checked
            };
            if (target === 'submenu') {
                state.data.menus.header[idx].children = state.data.menus.header[idx].children || [];
                if (subIdx !== null) state.data.menus.header[idx].children[subIdx] = item;
                else state.data.menus.header[idx].children.push(item);
            } else {
                if (target === 'header') item.children = existing?.children || [];
                if (idx !== null) state.data.menus[target][idx] = item;
                else state.data.menus[target].push(item);
            }
            closeModal();
            await persist('Menu updated!');
            renderContent();
        };
    }

    // 5. HOMEPAGE & HERO
    function renderHomepageTab() {
        const { escapeHtml } = Store;
        const h = state.data.hero || {};
        const steps = h.steps || [{ num: 1, title: '', desc: '' }, { num: 2, title: '', desc: '' }, { num: 3, title: '', desc: '' }];
        return `
            <form id="homepage-form" class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-6 max-w-4xl">
                <h3 class="font-extrabold text-base border-b border-slate-100 pb-3">Hero Section & Homepage Layout</h3>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Top Badge</label>
                        <input type="text" id="hf-badge" value="${escapeHtml(h.badge)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Headline Prefix</label>
                        <input type="text" id="hf-pre" value="${escapeHtml(h.titlePrefix)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Gradient Highlight</label>
                        <input type="text" id="hf-hi" value="${escapeHtml(h.titleHighlight)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Headline Suffix</label>
                        <input type="text" id="hf-suf" value="${escapeHtml(h.titleSuffix)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Subtitle</label>
                        <textarea id="hf-sub" rows="2" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">${escapeHtml(h.subtitle)}</textarea>
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Primary CTA Label</label>
                        <input type="text" id="hf-cta1" value="${escapeHtml(h.primaryBtnText)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Secondary CTA Label</label>
                        <input type="text" id="hf-cta2" value="${escapeHtml(h.secondaryBtnText)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Trust Badges (comma-separated)</label>
                        <input type="text" id="hf-trust" value="${escapeHtml((h.trustBadges || []).join(', '))}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Categories Section Title</label>
                        <input type="text" id="hf-cathead" value="${escapeHtml(h.categoriesHeading || 'Browse by Category')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Latest Releases Title</label>
                        <input type="text" id="hf-lathead" value="${escapeHtml(h.latestTitle || 'Latest Releases')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div class="md:col-span-2">
                        <label class="block text-xs font-bold uppercase mb-1">Latest Releases Subtitle</label>
                        <input type="text" id="hf-latsub" value="${escapeHtml(h.latestSubtitle || 'Freshly added scripts from our developers.')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                    </div>
                    <div class="md:col-span-2 flex flex-wrap gap-6 pt-2">
                        <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="hf-showcats" ${h.showCategories !== false ? 'checked' : ''}> Show Browse by Category</label>
                        <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="hf-showlatest" ${h.showLatestReleases !== false ? 'checked' : ''}> Show Latest Releases</label>
                        <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="hf-showhow" ${h.showHowItWorks !== false ? 'checked' : ''}> Show How Dev-Box Works</label>
                    </div>
                </div>

                <div class="border-t border-slate-100 pt-5 space-y-4 text-sm">
                    <h4 class="font-extrabold text-sm">How It Works (3 Steps)</h4>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Section Title</label>
                            <input type="text" id="hf-howtitle" value="${escapeHtml(h.howItWorksTitle || 'How Dev-Box Works')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Section Subtitle</label>
                            <input type="text" id="hf-howsub" value="${escapeHtml(h.howItWorksSubtitle || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                        ${steps.map((st, idx) => `
                            <div class="p-3.5 rounded-2xl border border-slate-200 admin-surface space-y-2">
                                <p class="text-xs font-extrabold uppercase text-indigo-600">Step ${idx + 1}</p>
                                <input type="text" id="hf-st-title-${idx}" value="${escapeHtml(st.title)}" placeholder="Title" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs font-bold outline-none">
                                <textarea id="hf-st-desc-${idx}" rows="2" placeholder="Description" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">${escapeHtml(st.desc)}</textarea>
                                <input type="text" id="hf-st-snap-${idx}" value="${escapeHtml(st.snapshotUrl || '')}" placeholder="Snapshot image URL" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            </div>
                        `).join('')}
                    </div>
                </div>

                <div class="border-t border-slate-100 pt-5 space-y-4 text-sm">
                    <div class="flex items-center justify-between">
                        <h4 class="font-extrabold text-sm">User Dashboard Promo Banner</h4>
                        <label class="flex items-center gap-2 font-semibold text-xs">
                            <input type="checkbox" id="hf-dash-show" ${(state.data.dashboardConfig || {}).showAdBanner !== false ? 'checked' : ''}> Show on Dashboard
                        </label>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Banner Title</label>
                            <input type="text" id="hf-dash-title" value="${escapeHtml((state.data.dashboardConfig || {}).adTitle || 'Launch Your Website Today - 75% OFF!')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Button Text</label>
                            <input type="text" id="hf-dash-btn" value="${escapeHtml((state.data.dashboardConfig || {}).adButtonText || 'Claim Offer')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Button URL</label>
                            <input type="text" id="hf-dash-url" value="${escapeHtml((state.data.dashboardConfig || {}).adButtonUrl || 'scripts.html?filter=free')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Banner Description</label>
                            <input type="text" id="hf-dash-desc" value="${escapeHtml((state.data.dashboardConfig || {}).adDescription || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                    </div>
                </div>

                <div class="border-t border-slate-100 pt-5 space-y-4 text-sm">
                    <h4 class="font-extrabold text-sm flex items-center gap-2"><i class="fa-solid fa-bullhorn text-indigo-600"></i> Announcement Bar, Popup &amp; Maintenance Mode</h4>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div class="p-4 rounded-2xl border border-slate-200 admin-surface space-y-3">
                            <label class="flex items-center gap-2 font-bold text-xs">
                                <input type="checkbox" id="ann-bar-on" ${(state.data.announcement || {}).topBarEnabled ? 'checked' : ''}> Enable Top Announcement Bar
                            </label>
                            <input type="text" id="ann-bar-text" value="${escapeHtml((state.data.announcement || {}).topBarText || '')}" placeholder="Announcement bar message..." class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <div class="grid grid-cols-2 gap-2">
                                <input type="text" id="ann-bar-url" value="${escapeHtml((state.data.announcement || {}).topBarUrl || '')}" placeholder="Link URL (optional)" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                                <select id="ann-bar-bg" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                                    ${['indigo', 'emerald', 'amber', 'rose'].map(c => `<option value="${c}" ${((state.data.announcement || {}).topBarBg || 'indigo') === c ? 'selected' : ''}>${c.toUpperCase()} Banner</option>`).join('')}
                                </select>
                            </div>
                        </div>

                        <div class="p-4 rounded-2xl border border-slate-200 admin-surface space-y-3">
                            <label class="flex items-center gap-2 font-bold text-xs">
                                <input type="checkbox" id="ann-pop-on" ${(state.data.announcement || {}).popupEnabled ? 'checked' : ''}> Enable Popup Announcement Modal
                            </label>
                            <input type="text" id="ann-pop-title" value="${escapeHtml((state.data.announcement || {}).popupTitle || '')}" placeholder="Popup Title" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ann-pop-msg" value="${escapeHtml((state.data.announcement || {}).popupMessage || '')}" placeholder="Popup message..." class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <div class="grid grid-cols-2 gap-2">
                                <input type="text" id="ann-pop-btn" value="${escapeHtml((state.data.announcement || {}).popupBtnText || '')}" placeholder="Button Text" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                                <input type="text" id="ann-pop-url" value="${escapeHtml((state.data.announcement || {}).popupBtnUrl || '')}" placeholder="Button URL" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            </div>
                        </div>
                    </div>

                    <div class="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-3">
                        <label class="flex items-center gap-2 font-bold text-xs text-amber-800">
                            <input type="checkbox" id="ann-maint-on" ${(state.data.announcement || {}).maintenanceMode ? 'checked' : ''} class="accent-amber-600"> Enable Maintenance Mode (Locks public site; Admins bypass automatically)
                        </label>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input type="text" id="ann-maint-title" value="${escapeHtml((state.data.announcement || {}).maintenanceTitle || 'Scheduled Maintenance')}" placeholder="Maintenance Title" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ann-maint-msg" value="${escapeHtml((state.data.announcement || {}).maintenanceMessage || '')}" placeholder="Maintenance message..." class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                        </div>
                    </div>
                </div>

                <div class="pt-2">
                    <button type="submit" class="px-6 py-3 rounded-xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700">Save Homepage & Dashboard Layout</button>
                </div>
            </form>
        `;
    }

    function bindHomepageForm() {
        const form = document.getElementById('homepage-form');
        if (!form) return;
        form.onsubmit = async function (e) {
            e.preventDefault();
            const h = state.data.hero;
            h.badge = document.getElementById('hf-badge').value.trim();
            h.titlePrefix = document.getElementById('hf-pre').value.trim();
            h.titleHighlight = document.getElementById('hf-hi').value.trim();
            h.titleSuffix = document.getElementById('hf-suf').value.trim();
            h.subtitle = document.getElementById('hf-sub').value.trim();
            h.primaryBtnText = document.getElementById('hf-cta1').value.trim();
            h.secondaryBtnText = document.getElementById('hf-cta2').value.trim();
            h.trustBadges = document.getElementById('hf-trust').value.split(',').map(x => x.trim()).filter(Boolean);
            h.categoriesHeading = document.getElementById('hf-cathead').value.trim();
            h.latestTitle = document.getElementById('hf-lathead').value.trim();
            h.latestSubtitle = document.getElementById('hf-latsub').value.trim();
            h.showCategories = document.getElementById('hf-showcats').checked;
            h.showLatestReleases = document.getElementById('hf-showlatest').checked;
            h.showHowItWorks = document.getElementById('hf-showhow').checked;
            h.howItWorksTitle = document.getElementById('hf-howtitle').value.trim();
            h.howItWorksSubtitle = document.getElementById('hf-howsub').value.trim();
            const colors = ['indigo', 'emerald', 'purple'];
            const prevSteps = h.steps || [];
            h.steps = [0, 1, 2].map(idx => ({
                num: idx + 1,
                title: document.getElementById(`hf-st-title-${idx}`).value.trim(),
                desc: document.getElementById(`hf-st-desc-${idx}`).value.trim(),
                snapshotUrl: document.getElementById(`hf-st-snap-${idx}`)?.value.trim() || (prevSteps[idx] && prevSteps[idx].snapshotUrl) || '',
                taskTips: (prevSteps[idx] && prevSteps[idx].taskTips) || [],
                color: colors[idx]
            }));
            state.data.dashboardConfig = {
                showAdBanner: document.getElementById('hf-dash-show').checked,
                adTitle: document.getElementById('hf-dash-title').value.trim(),
                adButtonText: document.getElementById('hf-dash-btn').value.trim(),
                adButtonUrl: document.getElementById('hf-dash-url').value.trim(),
                adDescription: document.getElementById('hf-dash-desc').value.trim()
            };
            state.data.announcement = {
                topBarEnabled: document.getElementById('ann-bar-on').checked,
                topBarText: document.getElementById('ann-bar-text').value.trim(),
                topBarUrl: document.getElementById('ann-bar-url').value.trim(),
                topBarBg: document.getElementById('ann-bar-bg').value,
                popupEnabled: document.getElementById('ann-pop-on').checked,
                popupTitle: document.getElementById('ann-pop-title').value.trim(),
                popupMessage: document.getElementById('ann-pop-msg').value.trim(),
                popupBtnText: document.getElementById('ann-pop-btn').value.trim(),
                popupBtnUrl: document.getElementById('ann-pop-url').value.trim(),
                maintenanceMode: document.getElementById('ann-maint-on').checked,
                maintenanceTitle: document.getElementById('ann-maint-title').value.trim(),
                maintenanceMessage: document.getElementById('ann-maint-msg').value.trim()
            };
            await persist('Homepage, announcement & dashboard saved!', this);
        };
    }

    // 6. REQUESTS MODERATION
    function renderRequestsTab() {
        const { escapeHtml } = Store;
        const statusTags = ['pending', 'reviewed', 'in progress', 'fixed', 'solved', 'completed', 'rejected'];
        const getTags = (r) => (Array.isArray(r.statuses) && r.statuses.length) ? r.statuses.map(x => String(x).toLowerCase()) : [String(r.status || 'pending').toLowerCase()];
        const reqs = (state.data.requests || []).filter(r => state.reqFilter === 'all' || getTags(r).includes(state.reqFilter));
        return `
            <div class="space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="flex flex-wrap gap-2">
                        ${['all', ...statusTags].map(st => `
                            <button type="button" onclick="window.DevBoxAdmin.setReqFilter('${st}')"
                                class="px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize ${state.reqFilter === st ? 'bg-indigo-600 text-white' : 'admin-card bg-white border border-slate-200'}">${st}</button>
                        `).join('')}
                    </div>
                </div>
                <div class="space-y-3">
                    ${reqs.map(r => {
                        const curTags = getTags(r);
                        return `
                        <div class="admin-card bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                            <div class="flex flex-col md:flex-row md:items-center justify-between gap-2">
                                <div>
                                    <h4 class="font-extrabold text-base">${escapeHtml(r.title)}</h4>
                                    <p class="text-xs admin-muted text-slate-400">By <strong>${escapeHtml(r.author)}</strong> • ${escapeHtml(r.date)} • <strong>${r.votes || 0} votes</strong>${Number(r.bountyAmount || 0) > 0 ? ` • <span class="text-amber-600 font-bold">$${Number(r.bountyAmount).toFixed(0)} Bounty</span>` : ''}</p>
                                </div>
                                <div class="flex items-center gap-2">
                                    <select onchange="window.DevBoxAdmin.updateRequestStatus(${r.id}, this.value)" class="px-3 py-1.5 rounded-xl border border-slate-200 admin-input text-xs font-bold">
                                        ${statusTags.map(opt => `<option value="${opt}" ${(r.status || '').toLowerCase() === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                                    </select>
                                    <button type="button" onclick="window.DevBoxAdmin.deleteRequest(${r.id})" class="p-2 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                                </div>
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="text-[11px] font-bold admin-muted text-slate-400 mr-1">Multi-Status Tags:</span>
                                ${statusTags.map(tg => {
                                    const active = curTags.includes(tg);
                                    return `<button type="button" onclick="window.DevBoxAdmin.toggleRequestStatusTag(${r.id}, '${tg}')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize border transition ${active ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-slate-50 admin-surface border-slate-200 text-slate-500 hover:border-indigo-400'}">${active ? '✓ ' : ''}${tg}</button>`;
                                }).join('')}
                            </div>
                            <p class="text-sm admin-muted text-slate-600">${escapeHtml(r.description)}</p>
                            <div class="flex flex-col sm:flex-row gap-2">
                                <input type="text" id="req-note-${r.id}" value="${escapeHtml(r.admin_note || '')}" placeholder="Add official developer note..."
                                    class="flex-1 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                                <input type="text" id="req-url-${r.id}" value="${escapeHtml(r.scriptUrl || '')}" placeholder="Fulfilled Script URL (e.g. script.html?slug=...)"
                                    class="flex-1 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                                <button type="button" onclick="window.DevBoxAdmin.saveRequestNote(${r.id})" class="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-600 text-xs font-bold hover:bg-indigo-100">Save Note &amp; Link</button>
                            </div>
                        </div>`;
                    }).join('')}
                </div>
            </div>
        `;
    }

    // 6b. GATEWAYS, SMART TASK MODES & PROMO TASKS
    function renderGatewaysTab() {
        const { escapeHtml } = Store;
        const methods = state.data.paymentMethods || [];
        const tasks = state.data.promoTasks || [];
        const vSteps = state.data.videoTaskSteps || [];
        const tc = state.data.taskSettings || {};

        return `
            <div class="space-y-6">
                <!-- Smart Task & Checkout Toggles -->
                <form id="task-settings-form" class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                            <h3 class="font-extrabold text-base flex items-center gap-2"><i class="fa-solid fa-sliders text-indigo-600"></i> Smart Task &amp; Unlock Behavior Toggles</h3>
                            <p class="text-xs admin-muted text-slate-500">Control logged-out visitor behavior, YouTube watch timer, anti-cheat, and auto-approval.</p>
                        </div>
                        <button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 self-start sm:self-auto">Save Task Settings</button>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                        <div class="md:col-span-2 lg:col-span-1">
                            <label class="block text-xs font-bold uppercase mb-1">Logged-Out Visitor Task Mode</label>
                            <select id="ts-vis-mode" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none text-xs font-bold">
                                <option value="login_on_download" ${(tc.visitorTaskMode || 'login_on_download') === 'login_on_download' ? 'selected' : ''}>Show Tasks -> Prompt Login on Download Ready (Default)</option>
                                <option value="require_login" ${tc.visitorTaskMode === 'require_login' ? 'selected' : ''}>Require Login Immediately</option>
                                <option value="guest_instant" ${tc.visitorTaskMode === 'guest_instant' ? 'selected' : ''}>Allow Guest Instant Unlock</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Video Watch Duration (seconds)</label>
                            <input type="number" min="5" id="ts-watch-sec" value="${Number(tc.watchSeconds || 180)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Fallback YouTube Video URL</label>
                            <input type="text" id="ts-def-vid" value="${escapeHtml(tc.defaultVideoUrl || 'https://youtu.be/Q1_iH5I7hcc')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Login Prompt Modal Title</label>
                            <input type="text" id="ts-prompt-title" value="${escapeHtml(tc.visitorLoginPromptTitle || 'Login to Complete Task & Download')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div class="md:col-span-2">
                            <label class="block text-xs font-bold uppercase mb-1">Login Prompt Modal Description</label>
                            <input type="text" id="ts-prompt-desc" value="${escapeHtml(tc.visitorLoginPromptDesc || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 text-xs font-semibold">
                        <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer">
                            <span>Full Logged-In Task Page (task.html)</span>
                            <input type="checkbox" id="ts-full-task" ${tc.useFullTaskPage !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600">
                        </label>
                        <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer">
                            <span>Full Checkout Page (checkout.html)</span>
                            <input type="checkbox" id="ts-full-chk" ${tc.useFullCheckoutPage !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600">
                        </label>
                        <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer">
                            <span>Require Login for Checkout</span>
                            <input type="checkbox" id="ts-req-chk" ${tc.requireLoginForCheckout !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600">
                        </label>
                        <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer">
                            <span>YouTube Watch Timer Enabled</span>
                            <input type="checkbox" id="ts-vid-watch" ${tc.videoWatchEnabled !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600">
                        </label>
                        <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer">
                            <span>Strict Tab-Switch Anti-Cheat</span>
                            <input type="checkbox" id="ts-anticheat" ${tc.antiCheatEnabled !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600">
                        </label>
                        <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer">
                            <span>Auto-Approve Task Submissions</span>
                            <input type="checkbox" id="ts-auto-task" ${tc.autoApproveTasks !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600">
                        </label>
                        <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer">
                            <span>Auto-Approve Donation Orders</span>
                            <input type="checkbox" id="ts-auto-don" ${tc.autoApproveDonations !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600">
                        </label>
                    </div>
                </form>

                <!-- Logged-in Video Task Proof Steps -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                        <div>
                            <h3 class="font-extrabold text-base">Logged-In Task Verification Steps (task.html)</h3>
                            <p class="text-xs admin-muted text-slate-500">Steps shown below the video timer (e.g. Like, Comment, Subscribe + Screenshot Upload or Custom Step).</p>
                        </div>
                        <button type="button" onclick="window.DevBoxAdmin.openVideoStepModal()" class="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">+ Add Step</button>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                        ${vSteps.map((st, idx) => `
                            <div class="p-3.5 rounded-2xl border border-slate-200 admin-surface flex flex-col justify-between gap-3">
                                <div class="flex items-start gap-3">
                                    <span class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0"><i class="${escapeHtml(st.icon || 'fa-solid fa-check')}"></i></span>
                                    <div class="min-w-0">
                                        <p class="font-bold text-sm truncate">${escapeHtml(st.title)} ${st.enabled === false ? '<span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded ml-1">Off</span>' : ''}</p>
                                        <p class="text-xs admin-muted text-slate-500 line-clamp-2">${escapeHtml(st.description || '')}</p>
                                        <p class="text-[10px] font-bold mt-1 ${st.proofRequired !== false ? 'text-emerald-600' : 'text-slate-400'}">${st.proofRequired !== false ? 'Screenshot Proof Required' : 'Quick Click Step'}</p>
                                    </div>
                                </div>
                                <div class="flex justify-end gap-1 border-t border-slate-100 pt-2">
                                    <button type="button" onclick="window.DevBoxAdmin.openVideoStepModal(${idx})" class="px-2.5 py-1 text-xs font-bold text-indigo-600 hover:bg-indigo-50 rounded-lg">Edit</button>
                                    <button type="button" onclick="window.DevBoxAdmin.deleteVideoStep(${idx})" class="px-2.5 py-1 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg">Delete</button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                        <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                            <h3 class="font-extrabold text-base">Donation Payment Gateways</h3>
                            <button type="button" onclick="window.DevBoxAdmin.openGatewayModal()" class="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">+ Add Gateway</button>
                        </div>
                        <div class="space-y-3">
                            ${methods.map((m, idx) => `
                                <div class="p-3.5 rounded-2xl border border-slate-200 admin-surface flex items-center justify-between gap-3">
                                    <div class="flex items-center gap-3 min-w-0">
                                        ${m.logoUrl
                                            ? `<span class="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center p-1 flex-shrink-0 overflow-hidden"><img src="${escapeHtml(m.logoUrl)}" alt="${escapeHtml(m.name)}" class="w-full h-full object-contain"></span>`
                                            : `<span class="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0"><i class="${escapeHtml(m.icon)}"></i></span>`}
                                        <div class="min-w-0">
                                            <p class="font-bold text-sm truncate">${escapeHtml(m.name)} ${m.enabled === false ? '<span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded ml-1">Off</span>' : ''}</p>
                                            <p class="text-xs admin-muted text-slate-500 truncate">${escapeHtml(m.details)}</p>
                                            <p class="text-[10px] font-semibold text-indigo-600 mt-0.5">
                                                <i class="fa-solid fa-list-check mr-1"></i>${(m.paymentSteps && m.paymentSteps.length) ? `${m.paymentSteps.length} custom steps` : 'Default guide'}
                                                ${m.guideImageUrl ? ' • Visual PNG' : ''}
                                            </p>
                                        </div>
                                    </div>
                                    <div class="flex items-center gap-1">
                                        <button type="button" onclick="window.DevBoxAdmin.openGatewayModal(${idx})" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-pen"></i></button>
                                        <button type="button" onclick="window.DevBoxAdmin.deleteGateway(${idx})" class="p-2 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                        <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                            <h3 class="font-extrabold text-base">Visitor Quick Promo Tasks (TG / YT / Custom)</h3>
                            <button type="button" onclick="window.DevBoxAdmin.openTaskModal()" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold">+ Add Task</button>
                        </div>
                        <div class="space-y-3">
                            ${tasks.map((t, idx) => `
                                <div class="p-3.5 rounded-2xl border border-slate-200 admin-surface flex items-center justify-between gap-3">
                                    <div class="flex items-center gap-3 min-w-0">
                                        <span class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><i class="${escapeHtml(t.icon)}"></i></span>
                                        <div class="min-w-0">
                                            <p class="font-bold text-sm truncate">${escapeHtml(t.title)} ${t.enabled === false ? '<span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded ml-1">Off</span>' : ''}</p>
                                            <p class="text-xs admin-muted text-slate-500 truncate">${escapeHtml(t.url)}</p>
                                        </div>
                                    </div>
                                    <div class="flex items-center gap-1">
                                        <button type="button" onclick="window.DevBoxAdmin.openTaskModal(${idx})" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-pen"></i></button>
                                        <button type="button" onclick="window.DevBoxAdmin.deleteTask(${idx})" class="p-2 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    function bindTaskSettingsForm() {
        const form = document.getElementById('task-settings-form');
        if (!form) return;
        form.onsubmit = async (e) => {
            e.preventDefault();
            state.data.taskSettings = Object.assign({}, state.data.taskSettings || {}, {
                visitorTaskMode: document.getElementById('ts-vis-mode').value,
                watchSeconds: Math.max(5, Number(document.getElementById('ts-watch-sec').value || 180)),
                defaultVideoUrl: document.getElementById('ts-def-vid').value.trim(),
                visitorLoginPromptTitle: document.getElementById('ts-prompt-title').value.trim(),
                visitorLoginPromptDesc: document.getElementById('ts-prompt-desc').value.trim(),
                useFullTaskPage: document.getElementById('ts-full-task').checked,
                useFullCheckoutPage: document.getElementById('ts-full-chk').checked,
                requireLoginForCheckout: document.getElementById('ts-req-chk').checked,
                videoWatchEnabled: document.getElementById('ts-vid-watch').checked,
                antiCheatEnabled: document.getElementById('ts-anticheat').checked,
                autoApproveTasks: document.getElementById('ts-auto-task').checked,
                autoApproveDonations: document.getElementById('ts-auto-don').checked
            });
            await persist('Task & unlock flow settings saved!', form);
        };
    }

    function openVideoStepModal(idx = null) {
        const { escapeHtml } = Store;
        state.data.videoTaskSteps = state.data.videoTaskSteps || [];
        const existing = idx !== null ? state.data.videoTaskSteps[idx] : null;
        const st = existing || { title: '', description: '', icon: 'fa-solid fa-thumbs-up', color: 'blue', proofRequired: true, actionUrl: '', enabled: true };
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Task Verification Step' : 'Add Task Verification Step'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="vs-form" class="space-y-4 text-sm">
                <div><label class="block text-xs font-bold uppercase mb-1">Step Title</label><input type="text" id="vs-title" required value="${escapeHtml(st.title)}" placeholder="e.g. 4. Join Telegram Group" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div><label class="block text-xs font-bold uppercase mb-1">Instructions</label><textarea id="vs-desc" rows="2" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">${escapeHtml(st.description)}</textarea></div>
                <div class="grid grid-cols-2 gap-3">
                    <div><label class="block text-xs font-bold uppercase mb-1">FontAwesome Icon</label><input type="text" id="vs-icon" value="${escapeHtml(st.icon)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Badge Color</label>
                        <select id="vs-color" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                            ${['blue', 'purple', 'red', 'emerald', 'indigo', 'amber'].map(c => `<option value="${c}" ${st.color === c ? 'selected' : ''}>${c}</option>`).join('')}
                        </select>
                    </div>
                </div>
                <div><label class="block text-xs font-bold uppercase mb-1">Optional Action URL</label><input type="text" id="vs-url" value="${escapeHtml(st.actionUrl || '')}" placeholder="https://..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div class="flex flex-wrap gap-4">
                    <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="vs-proof" ${st.proofRequired !== false ? 'checked' : ''}> Require Screenshot Upload</label>
                    <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="vs-en" ${st.enabled !== false ? 'checked' : ''}> Enabled</label>
                </div>
                <div class="flex justify-end gap-2"><button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Cancel</button><button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold">Save Step</button></div>
            </form>
        `);
        document.getElementById('vs-form').onsubmit = async (e) => {
            e.preventDefault();
            const item = {
                id: existing?.id || 'step-' + Date.now(),
                title: document.getElementById('vs-title').value.trim(),
                description: document.getElementById('vs-desc').value.trim(),
                icon: document.getElementById('vs-icon').value.trim(),
                color: document.getElementById('vs-color').value,
                actionUrl: document.getElementById('vs-url').value.trim(),
                proofRequired: document.getElementById('vs-proof').checked,
                enabled: document.getElementById('vs-en').checked
            };
            if (existing) state.data.videoTaskSteps[idx] = item;
            else state.data.videoTaskSteps.push(item);
            closeModal(); await persist('Task verification step saved!'); renderContent();
        };
    }

    const PAYMENT_GUIDE_PRESETS = {
        paypal: {
            label: 'PayPal Guide',
            guideImageUrl: 'assets/uploads/payments/paypal-steps.png',
            steps: [
                { title: 'Open PayPal', desc: 'Log into paypal.com or the PayPal mobile app and tap Send & Request.' },
                { title: 'Paste Recipient Email', desc: 'Copy our PayPal email above and enter the exact USD amount.' },
                { title: 'Review & Send', desc: 'Confirm recipient details, choose Friends & Family or Goods & Services, and tap Send.' },
                { title: 'Copy 17-Char TXN ID', desc: 'Open Activity in PayPal, tap the receipt to copy the Transaction ID, and upload a screenshot.' }
            ]
        },
        usdt: {
            label: 'USDT (TRC20 / BEP20) Crypto Guide',
            guideImageUrl: 'assets/uploads/payments/usdt-steps.png',
            steps: [
                { title: 'Copy Wallet Address', desc: 'Click the Copy button above to copy our exact USDT deposit address.' },
                { title: 'Match TRC20 / BEP20', desc: 'In Binance or your wallet Withdraw page, choose USDT and match TRC20 or BEP20 network.' },
                { title: 'Confirm Amount & 2FA', desc: 'Enter the USD amount (cover network fee) and verify your withdrawal.' },
                { title: 'Copy TxHash & Upload', desc: 'Open Transaction History, copy the TxID / Hash, and upload a screenshot below.' }
            ]
        },
        bkash: {
            label: 'bKash / Nagad / Mobile Banking Guide',
            guideImageUrl: 'assets/uploads/payments/bkash-nagad-steps.png',
            steps: [
                { title: 'Copy Account & Check Mode', desc: 'Copy the bKash / Nagad number above and check Send Money vs Payment mode.' },
                { title: 'Open bKash or Nagad App', desc: 'Launch the bKash (*247#) or Nagad (*167#) app and pick Send Money or Payment.' },
                { title: 'Enter Amount & PIN', desc: 'Paste the number, enter exact amount, enter PIN, and tap & hold to confirm.' },
                { title: 'Copy TrxID & Screenshot', desc: 'Copy the 8-10 character TrxID from your confirmation SMS or App Statement and upload screenshot.' }
            ]
        },
        binance: {
            label: 'Binance Pay Guide',
            guideImageUrl: 'assets/uploads/payments/binance-pay-steps.png',
            steps: [
                { title: 'Open Binance Pay', desc: 'Open Binance App, tap the Pay icon at top right and choose Send.' },
                { title: 'Enter Pay ID / QR', desc: 'Paste our Binance Pay ID / Email or scan the QR code shown above.' },
                { title: 'Confirm Amount', desc: 'Select USDT, enter exact USD amount and confirm with Pay PIN / 2FA.' },
                { title: 'Copy Order ID', desc: 'Open Binance Pay History, copy the Order ID & upload a payment screenshot.' }
            ]
        },
        generic: {
            label: 'Universal / Bank / Card Guide',
            guideImageUrl: 'assets/uploads/payments/generic-steps.png',
            steps: [
                { title: 'Copy Details', desc: 'Copy the exact account ID, wallet, or payment number shown above.' },
                { title: 'Send Payment', desc: 'Open your payment app / bank and transfer the exact order amount.' },
                { title: 'Save Receipt', desc: 'Take a clear screenshot showing recipient, amount, and date/time.' },
                { title: 'Submit Proof', desc: 'Paste the Transaction / Reference ID & upload your screenshot below.' }
            ]
        }
    };

    function parseStepLines(raw) {
        return String(raw || '').split('\n').map(l => l.trim()).filter(Boolean).map((line, i) => {
            const parts = line.split('|');
            return parts.length > 1
                ? { title: parts[0].trim(), desc: parts.slice(1).join('|').trim() }
                : { title: `Step ${i + 1}`, desc: line };
        });
    }

    function updateGuidePreview() {
        const inp = document.getElementById('gf-guide');
        const img = document.getElementById('gf-guide-preview');
        const wrap = document.getElementById('gf-guide-preview-wrap');
        if (!inp || !img || !wrap) return;
        const val = inp.value.trim();
        if (val) {
            img.src = val;
            wrap.classList.remove('hidden');
        } else {
            wrap.classList.add('hidden');
        }
    }

    function applyGatewayPreset(presetKey) {
        const preset = PAYMENT_GUIDE_PRESETS[presetKey];
        if (!preset) return;
        const gInp = document.getElementById('gf-guide');
        const sInp = document.getElementById('gf-steps');
        if (gInp) gInp.value = preset.guideImageUrl;
        if (sInp) sInp.value = preset.steps.map(s => `${s.title} | ${s.desc}`).join('\n');
        updateGuidePreview();
        window.showToast(`Applied ${preset.label}! You can edit or save it.`);
    }

    function generateGatewayGuideFromSteps() {
        const name = (document.getElementById('gf-name')?.value || 'Payment').trim() || 'Payment';
        const note = (document.getElementById('gf-note')?.value || '').trim();
        let steps = parseStepLines(document.getElementById('gf-steps')?.value || '');
        if (!steps.length) {
            steps = PAYMENT_GUIDE_PRESETS.generic.steps;
            const sInp = document.getElementById('gf-steps');
            if (sInp) sInp.value = steps.map(s => `${s.title} | ${s.desc}`).join('\n');
        }
        steps = steps.slice(0, 4);

        const W = 900, H = 360;
        const canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d');

        // Background + border
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(2, 2, W - 4, H - 4, 20);
        ctx.fill();
        ctx.stroke();

        // Header bar
        ctx.fillStyle = '#4f46e5';
        ctx.beginPath();
        ctx.roundRect(2, 2, W - 4, 62, [20, 20, 0, 0]);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 22px Inter, Arial, sans-serif';
        ctx.fillText(`${name} Payment Guide — Step-by-Step`, 24, 40);

        // Step cards
        const count = steps.length;
        const gap = 16;
        const startX = 24;
        const cardW = Math.floor((W - 48 - gap * (count - 1)) / count);

        steps.forEach((st, i) => {
            const x = startX + i * (cardW + gap);
            const y = 82;
            ctx.fillStyle = '#f8fafc';
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(x, y, cardW, 206, 16);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#4f46e5';
            ctx.beginPath();
            ctx.arc(x + 28, y + 28, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 13px Inter, Arial, sans-serif';
            ctx.fillText(String(i + 1), x + 24, y + 33);

            ctx.fillStyle = '#0f172a';
            ctx.font = 'bold 15px Inter, Arial, sans-serif';
            ctx.fillText((st.title || `Step ${i + 1}`).slice(0, 22), x + 14, y + 66);

            ctx.fillStyle = '#475569';
            ctx.font = '12px Inter, Arial, sans-serif';
            const words = (st.desc || '').split(/\s+/);
            const lines = [];
            let cur = '';
            const maxW = cardW - 28;
            words.forEach(w => {
                const test = (cur + ' ' + w).trim();
                if (ctx.measureText(test).width <= maxW) cur = test;
                else { if (cur) lines.push(cur); cur = w; }
            });
            if (cur) lines.push(cur);
            lines.slice(0, 5).forEach((ln, li) => {
                ctx.fillText(ln, x + 14, y + 92 + li * 19);
            });
        });

        // Tip footer
        ctx.fillStyle = '#fef3c7';
        ctx.strokeStyle = '#fcd34d';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(24, 304, W - 48, 38, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#92400e';
        ctx.font = '13px Inter, Arial, sans-serif';
        const tip = note ? `Note: ${note}` : `Tip: Double-check ${name} recipient & amount, then submit your TXN ID & screenshot.`;
        ctx.fillText(tip.slice(0, 96), 38, 328);

        const dataUrl = canvas.toDataURL('image/png');
        const gInp = document.getElementById('gf-guide');
        if (gInp) gInp.value = dataUrl;
        updateGuidePreview();
        window.showToast('Custom visual payment guide generated from your steps!');
    }

    function openGatewayModal(idx = null) {
        const { escapeHtml } = Store;
        const existing = idx !== null ? state.data.paymentMethods[idx] : null;
        const g = existing || { name: '', icon: 'fa-solid fa-credit-card', logoUrl: '', details: '', networkNote: '', qrUrl: '', guideImageUrl: '', paymentSteps: [], enabled: true };
        const stepsLines = (Array.isArray(g.paymentSteps) ? g.paymentSteps : []).map(s => `${s.title || ''} | ${s.desc || ''}`).join('\n');
        const presetOpts = Object.entries(PAYMENT_GUIDE_PRESETS).map(([k, p]) => `<option value="${k}">${escapeHtml(p.label)}</option>`).join('');
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Payment Gateway' : 'Add Payment Gateway'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="gw-form" class="space-y-4 text-sm">
                <div><label class="block text-xs font-bold uppercase mb-1">Gateway Name</label><input type="text" id="gf-name" required value="${escapeHtml(g.name)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">Gateway Logo Image URL / Upload (optional)</label>
                    <div class="flex gap-2">
                        <input type="text" id="gf-logo" value="${escapeHtml(g.logoUrl || '')}" placeholder="https://... or upload PNG/SVG" class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        <label class="px-3 py-2 rounded-xl bg-slate-100 admin-surface text-xs font-bold cursor-pointer flex items-center">Upload<input type="file" accept="image/*" class="hidden" onchange="window.DevBoxAdmin.handleImageUpload(this, 'gf-logo')"></label>
                    </div>
                </div>
                <div><label class="block text-xs font-bold uppercase mb-1">Fallback FontAwesome Icon</label><input type="text" id="gf-icon" value="${escapeHtml(g.icon)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div><label class="block text-xs font-bold uppercase mb-1">Wallet Address / Account</label><input type="text" id="gf-det" required value="${escapeHtml(g.details)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div><label class="block text-xs font-bold uppercase mb-1">Network Note (optional)</label><input type="text" id="gf-note" value="${escapeHtml(g.networkNote || '')}" placeholder="e.g. Network: TRC20" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">QR Code Image URL / Upload (optional)</label>
                    <div class="flex gap-2">
                        <input type="text" id="gf-qr" value="${escapeHtml(g.qrUrl || '')}" class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        <label class="px-3 py-2 rounded-xl bg-slate-100 admin-surface text-xs font-bold cursor-pointer flex items-center">Upload<input type="file" accept="image/*" class="hidden" onchange="window.DevBoxAdmin.handleImageUpload(this, 'gf-qr')"></label>
                    </div>
                </div>

                <div class="p-3.5 rounded-2xl border border-indigo-200 bg-indigo-50/40 space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <label class="text-xs font-extrabold uppercase text-indigo-800"><i class="fa-solid fa-wand-magic-sparkles mr-1"></i> Payment Guide Setup</label>
                        <button type="button" onclick="window.DevBoxAdmin.generateGatewayGuideFromSteps()" class="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold hover:bg-indigo-700">
                            <i class="fa-solid fa-image mr-1"></i> Generate Visual PNG from Steps
                        </button>
                    </div>
                    <div>
                        <label class="block text-[11px] font-bold uppercase mb-1">Load Built-In Guide Preset (Optional)</label>
                        <select id="gf-preset" onchange="if(this.value) window.DevBoxAdmin.applyGatewayPreset(this.value)" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none text-xs">
                            <option value="">-- Choose a ready-made payment guide preset --</option>
                            ${presetOpts}
                        </select>
                    </div>
                    <div>
                        <label class="block text-[11px] font-bold uppercase mb-1">Step-by-Step Visual Guide Image URL / Upload</label>
                        <div class="flex gap-2">
                            <input type="text" id="gf-guide" oninput="window.DevBoxAdmin.updateGuidePreview()" value="${escapeHtml(g.guideImageUrl || '')}" placeholder="assets/uploads/payments/generic-steps.png" class="flex-1 px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none text-xs">
                            <label class="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer flex items-center">Upload<input type="file" accept="image/*" class="hidden" onchange="window.DevBoxAdmin.handleImageUpload(this, 'gf-guide'); setTimeout(()=>window.DevBoxAdmin.updateGuidePreview(), 400);"></label>
                        </div>
                    </div>
                    <div id="gf-guide-preview-wrap" class="${g.guideImageUrl ? '' : 'hidden'} rounded-xl overflow-hidden border border-slate-200 bg-white">
                        <img id="gf-guide-preview" src="${escapeHtml(g.guideImageUrl || '')}" alt="Guide preview" class="w-full h-auto object-contain">
                    </div>
                    <div>
                        <label class="block text-[11px] font-bold uppercase mb-1">Step-by-Step Instructions (1 per line: Step Title | Instruction)</label>
                        <textarea id="gf-steps" rows="4" placeholder="Copy Details | Copy the account shown above&#10;Send Payment | Transfer exact amount&#10;Save Receipt | Screenshot your receipt&#10;Submit Proof | Paste TX ID & upload screenshot" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none text-xs">${escapeHtml(stepsLines)}</textarea>
                    </div>
                </div>

                <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="gf-en" ${g.enabled !== false ? 'checked' : ''}> Enabled</label>
                <div class="flex justify-end gap-2"><button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Cancel</button><button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold">Save</button></div>
            </form>
        `);
        document.getElementById('gw-form').onsubmit = async (e) => {
            e.preventDefault();
            let parsedSteps = parseStepLines(document.getElementById('gf-steps').value);
            let guideImg = document.getElementById('gf-guide').value.trim();
            if (!parsedSteps.length) {
                parsedSteps = PAYMENT_GUIDE_PRESETS.generic.steps;
            }
            if (!guideImg) {
                guideImg = PAYMENT_GUIDE_PRESETS.generic.guideImageUrl;
            }
            const item = { id: existing?.id || 'gw-' + Date.now(), name: document.getElementById('gf-name').value.trim(), logoUrl: document.getElementById('gf-logo').value.trim(), icon: document.getElementById('gf-icon').value.trim(), details: document.getElementById('gf-det').value.trim(), networkNote: document.getElementById('gf-note').value.trim(), qrUrl: document.getElementById('gf-qr').value.trim(), guideImageUrl: guideImg, paymentSteps: parsedSteps, enabled: document.getElementById('gf-en').checked };
            if (existing) state.data.paymentMethods[idx] = item;
            else state.data.paymentMethods.push(item);
            await persist('Gateway saved!', e.target); closeModal(); renderContent();
        };
    }

    function openTaskModal(idx = null) {
        const { escapeHtml } = Store;
        const existing = idx !== null ? state.data.promoTasks[idx] : null;
        const t = existing || { title: '', url: '', icon: 'fa-brands fa-telegram', waitSeconds: 5, enabled: true };
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Promo Task' : 'Add Promo Task'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="tk-form" class="space-y-4 text-sm">
                <div><label class="block text-xs font-bold uppercase mb-1">Task Title</label><input type="text" id="tf-title" required value="${escapeHtml(t.title)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div><label class="block text-xs font-bold uppercase mb-1">Target URL</label><input type="text" id="tf-url" required value="${escapeHtml(t.url)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div><label class="block text-xs font-bold uppercase mb-1">FontAwesome Icon</label><input type="text" id="tf-icon" value="${escapeHtml(t.icon)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="tf-en" ${t.enabled !== false ? 'checked' : ''}> Enabled</label>
                <div class="flex justify-end gap-2"><button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Cancel</button><button type="submit" class="px-5 py-2 rounded-xl bg-emerald-600 text-white font-bold">Save</button></div>
            </form>
        `);
        document.getElementById('tk-form').onsubmit = async (e) => {
            e.preventDefault();
            const item = { id: existing?.id || 'tk-' + Date.now(), title: document.getElementById('tf-title').value.trim(), url: document.getElementById('tf-url').value.trim(), icon: document.getElementById('tf-icon').value.trim(), waitSeconds: 5, enabled: document.getElementById('tf-en').checked };
            if (existing) state.data.promoTasks[idx] = item;
            else state.data.promoTasks.push(item);
            closeModal(); await persist('Promo task saved!'); renderContent();
        };
    }

    // 6c. EVENTS, VIP CROWN, TG SHOP, SPONSORS, WELCOME GUIDE & BROADCAST NOTIFICATIONS
    function renderEventsAdminTab() {
        const { escapeHtml } = Store;
        const ev = state.data.eventsConfig || {};
        const lucky = ev.luckyDraw || {};
        const vip = ev.vip || {};
        const pro = ev.proMonthly || {};
        const tgShop = ev.tgShop || {};
        const lb = ev.monthlyLeaderboard || {};
        const wg = state.data.welcomeGuide || {};
        const sponsors = state.data.sponsors || [];
        const broadcasts = state.data.broadcastNotifications || [];
        const pendingCommunity = (state.data.unlockLogs || []).filter(o =>
            ['Script Submission', 'VIP Access', 'Pro Monthly', 'Sponsor Request', 'TG Seller App', 'TG Seller Activity', 'Request Bounty'].includes(o.type)
        );

        return `
            <div class="space-y-6">
                <!-- Pending Submissions & Event Requests Queue -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                            <h3 class="font-extrabold text-base flex items-center gap-2"><i class="fa-solid fa-inbox text-amber-500"></i> User Script Posts, VIP, Sponsor &amp; Seller Queue</h3>
                            <p class="text-xs admin-muted text-slate-500">Approving publishes scripts/sponsors live or activates VIP Crown / TG Seller and notifies the user.</p>
                        </div>
                        <span class="px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">${pendingCommunity.filter(x => x.status === 'pending').length} pending</span>
                    </div>
                    ${pendingCommunity.length === 0 ? `<p class="text-xs admin-muted text-slate-400">No user script posts, VIP, sponsor, or TG seller requests yet.</p>` : `
                        <div class="space-y-2.5 max-h-80 overflow-y-auto">
                            ${pendingCommunity.map(o => {
                                const st = (o.status || 'pending').toLowerCase();
                                const badgeCls = st === 'approved' ? 'bg-emerald-100 text-emerald-700' : (st === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700');
                                return `
                                    <div class="p-3.5 rounded-xl border border-slate-200 admin-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                                        <div class="min-w-0">
                                            <div class="flex flex-wrap items-center gap-2 mb-1">
                                                <span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 font-extrabold uppercase text-[10px]">${escapeHtml(o.type)}</span>
                                                <span class="px-2 py-0.5 rounded font-bold uppercase text-[10px] ${badgeCls}">${escapeHtml(st)}</span>
                                                <span class="font-bold">@${escapeHtml(o.username)}</span>
                                                <span class="admin-muted text-slate-400">${escapeHtml(o.date || '')}</span>
                                            </div>
                                            <p class="font-bold text-sm truncate">${escapeHtml(o.scriptTitle)}</p>
                                            <p class="admin-muted text-slate-500">Method: ${escapeHtml(o.method)} ${o.amount > 0 ? `($${Number(o.amount).toFixed(2)})` : ''} ${o.transactionId ? `• TX/Ref: <code>${escapeHtml(o.transactionId)}</code>` : ''}</p>
                                            ${o.sponsorPayload ? `<p class="text-indigo-600 truncate mt-0.5">${escapeHtml(o.sponsorPayload.url)} ${o.sponsorPayload.pinned ? '<strong>[PINNED]</strong>' : ''} — ${escapeHtml(o.sponsorPayload.role)}</p>` : ''}
                                            ${o.scriptPayload ? `<p class="text-emerald-600 truncate mt-0.5">${escapeHtml(o.scriptPayload.category_name)} • $${Number(o.scriptPayload.min_donation || 1).toFixed(2)} ${o.scriptPayload.featuredBoost ? '• <strong>[FEATURED BOOST]</strong>' : ''} ${o.scriptPayload.vipExclusiveDays ? `• [${o.scriptPayload.vipExclusiveDays}d VIP]` : ''}</p>` : ''}
                                            ${o.tgActivityPayload ? `<p class="text-sky-600 truncate mt-0.5">Order: ${escapeHtml(o.tgActivityPayload.externalOrderId)} • Product: ${escapeHtml(o.tgActivityPayload.productName)} • Buyer: ${escapeHtml(o.tgActivityPayload.buyerHandle)}</p>` : ''}
                                        </div>
                                        <div class="flex flex-wrap gap-1.5 flex-shrink-0">
                                            ${st !== 'approved' ? `<button type="button" onclick="window.DevBoxAdmin.setOrderStatus(${o.id}, 'approved')" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700">Approve &amp; Activate</button>` : ''}
                                            ${st !== 'rejected' ? `<button type="button" onclick="window.DevBoxAdmin.setOrderStatus(${o.id}, 'rejected')" class="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 font-bold hover:bg-red-100">Reject</button>` : ''}
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    `}
                </div>

                <!-- Broadcast Notifications Publisher -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="border-b border-slate-100 pb-3">
                        <h3 class="font-extrabold text-base flex items-center gap-2"><i class="fa-solid fa-bell text-indigo-600"></i> Publish Global User Notification</h3>
                        <p class="text-xs admin-muted text-slate-500">Send notices, event winners, or new update alerts directly to every user's header Notifications Bell.</p>
                    </div>
                    <form id="broadcast-form" class="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
                        <input type="text" id="bn-title" required placeholder="Notification Title" class="px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none text-xs">
                        <input type="text" id="bn-text" required placeholder="Short message..." class="md:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none text-xs">
                        <div class="flex gap-2">
                            <select id="bn-type" class="px-2.5 py-2.5 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                                <option value="notice">Notice</option>
                                <option value="event">Event</option>
                                <option value="release">Release</option>
                            </select>
                            <button type="submit" class="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 whitespace-nowrap">Send</button>
                        </div>
                        <input type="text" id="bn-url" placeholder="Link URL (e.g. events.html or scripts.html)" value="events.html" class="md:col-span-4 px-3.5 py-2 rounded-xl border border-slate-200 admin-input outline-none text-xs">
                    </form>
                    <div class="space-y-2">
                        ${broadcasts.map((b, idx) => `
                            <div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 admin-surface text-xs">
                                <div class="min-w-0">
                                    <span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold uppercase text-[10px] mr-1">${escapeHtml(b.type || 'notice')}</span>
                                    <strong>${escapeHtml(b.title)}</strong> — <span class="admin-muted text-slate-500">${escapeHtml(b.text)}</span>
                                </div>
                                <button type="button" onclick="window.DevBoxAdmin.deleteBroadcast(${idx})" class="p-1.5 text-slate-400 hover:text-red-600 flex-shrink-0"><i class="fa-solid fa-trash"></i></button>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- Events, VIP, TG Shop & Welcome Guide Settings -->
                <form id="events-config-form" class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-6 text-sm">
                    <h3 class="font-extrabold text-base border-b border-slate-100 pb-3 flex items-center gap-2"><i class="fa-solid fa-sliders text-indigo-600"></i> All Events, VIP Crown, TG Shop &amp; Welcome Guide Controls</h3>

                    <!-- Telegram Channels & Toggles -->
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Official Telegram Channel URL</label>
                            <input type="url" id="ev-tg-chan" value="${escapeHtml(ev.telegramChannelUrl || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Official Telegram Group URL</label>
                            <input type="url" id="ev-tg-grp" value="${escapeHtml(ev.telegramGroupUrl || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                        </div>
                        <label class="flex items-center gap-2 font-semibold text-xs"><input type="checkbox" id="ev-usersub" ${ev.userSubmissionEnabled !== false ? 'checked' : ''}> Allow Users to Post Scripts (submit-script.html)</label>
                        <div class="flex flex-wrap items-center gap-3">
                            <label class="flex items-center gap-2 font-semibold text-xs"><input type="checkbox" id="ev-spon-on" ${ev.sponsorEnabled !== false ? 'checked' : ''}> Sponsor Requests</label>
                            <input type="number" step="1" id="ev-spon-min" value="${Number(ev.sponsorMinDonation || 10)}" class="w-20 px-2 py-1.5 rounded-lg border border-slate-200 admin-input text-xs" title="Std Sponsor ($)">
                            <input type="number" step="1" id="ev-spon-pin" value="${Number(ev.pinnedSponsorMinDonation || 25)}" class="w-20 px-2 py-1.5 rounded-lg border border-slate-200 admin-input text-xs" title="Pinned Sponsor ($)">
                            <input type="number" step="1" id="ev-boost-price" value="${Number(ev.featuredBoostPrice || 5)}" class="w-20 px-2 py-1.5 rounded-lg border border-slate-200 admin-input text-xs" title="Featured Boost ($)">
                            <input type="number" step="1" id="ev-comm-pct" value="${Number(ev.creatorCommissionPercent || 50)}" class="w-20 px-2 py-1.5 rounded-lg border border-slate-200 admin-input text-xs" title="Creator Comm %">
                        </div>
                    </div>

                    <!-- Monthly Pro Pass + Leaderboard -->
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div class="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/30 space-y-2.5">
                            <label class="flex items-center gap-2 font-extrabold text-xs text-indigo-800"><input type="checkbox" id="ev-pro-on" ${pro.enabled !== false ? 'checked' : ''}> Monthly Pro Pass</label>
                            <div class="grid grid-cols-2 gap-2">
                                <input type="number" step="0.01" id="ev-pro-price" value="${Number(pro.price || 6.99)}" placeholder="Price $" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                                <input type="number" step="1" id="ev-pro-days" value="${Number(pro.durationDays || 30)}" placeholder="Days" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            </div>
                            <input type="text" id="ev-pro-title" value="${escapeHtml(pro.title || 'Monthly Pro Pass (30 Days)')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <textarea id="ev-pro-perks" rows="2" placeholder="One perk per line" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">${escapeHtml((pro.perks || []).join('\n'))}</textarea>
                        </div>
                        <div class="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/30 space-y-2.5">
                            <label class="flex items-center gap-2 font-extrabold text-xs text-emerald-800"><input type="checkbox" id="ev-lb-on" ${lb.enabled !== false ? 'checked' : ''}> Monthly Top Referrer &amp; TG Seller Bonus</label>
                            <input type="text" id="ev-lb-title" value="${escapeHtml(lb.title || '')}" placeholder="Leaderboard Title" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ev-lb-prizes" value="${escapeHtml(lb.prizesText || '')}" placeholder="1st: $30 • 2nd: $15 • 3rd: $10" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ev-lb-sched" value="${escapeHtml(lb.scheduleText || '')}" placeholder="Schedule" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                        </div>
                    </div>

                    <!-- Weekly Lucky Draw -->
                    <div class="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <label class="flex items-center gap-2 font-extrabold text-xs text-amber-800"><input type="checkbox" id="ev-lucky-on" ${lucky.enabled !== false ? 'checked' : ''}> Weekly Donor Lucky Draw Event</label>
                            <button type="button" onclick="window.DevBoxAdmin.pickLuckyWinner()" class="px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-bold hover:bg-amber-600"><i class="fa-solid fa-dice mr-1"></i> Pick Random Donor Winner</button>
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <input type="text" id="ev-lucky-title" value="${escapeHtml(lucky.title || '')}" placeholder="Event Title" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ev-lucky-prize" value="${escapeHtml(lucky.prizeText || '')}" placeholder="$50 - $100 Weekly Giveaway" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ev-lucky-sched" value="${escapeHtml(lucky.scheduleText || '')}" placeholder="Every Friday" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ev-lucky-winner" value="${escapeHtml(lucky.lastWinner || '')}" placeholder="Latest Winner (e.g. @alex — $75)" class="md:col-span-3 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <textarea id="ev-lucky-desc" rows="2" class="md:col-span-3 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">${escapeHtml(lucky.description || '')}</textarea>
                        </div>
                    </div>

                    <!-- VIP Crown Access -->
                    <div class="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/30 space-y-3">
                        <label class="flex items-center gap-2 font-extrabold text-xs text-indigo-800"><input type="checkbox" id="ev-vip-on" ${vip.enabled !== false ? 'checked' : ''}> VIP Crown Lifetime Access Event</label>
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <input type="text" id="ev-vip-title" value="${escapeHtml(vip.title || '')}" placeholder="VIP Title" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="number" step="0.01" id="ev-vip-price" value="${Number(vip.price || 29.99)}" placeholder="Price USD" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ev-vip-badge" value="${escapeHtml(vip.badgeLabel || 'VIP CROWN')}" placeholder="Badge Label" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <textarea id="ev-vip-desc" rows="2" class="md:col-span-3 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">${escapeHtml(vip.description || '')}</textarea>
                            <textarea id="ev-vip-perks" rows="3" placeholder="One perk per line" class="md:col-span-3 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">${escapeHtml((vip.perks || []).join('\n'))}</textarea>
                        </div>
                    </div>

                    <!-- Telegram Shop Seller -->
                    <div class="p-4 rounded-2xl border border-sky-200 bg-sky-50/30 space-y-3">
                        <label class="flex items-center gap-2 font-extrabold text-xs text-sky-800"><input type="checkbox" id="ev-tg-on" ${tgShop.enabled !== false ? 'checked' : ''}> Telegram Shop Seller Program</label>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input type="text" id="ev-tg-title" value="${escapeHtml(tgShop.title || '')}" placeholder="Program Title" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ev-tg-comm" value="${escapeHtml(tgShop.commissionText || '')}" placeholder="Commission Text" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="url" id="ev-tg-boturl" value="${escapeHtml(tgShop.botUrl || 'https://t.me/adboxshopbot')}" placeholder="Bot URL" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="ev-tg-bothandle" value="${escapeHtml(tgShop.botHandle || '@adboxshopbot')}" placeholder="@botHandle" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <textarea id="ev-tg-desc" rows="2" class="md:col-span-2 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">${escapeHtml(tgShop.description || '')}</textarea>
                        </div>
                    </div>

                    <!-- Welcome & Instructions Guide -->
                    <div class="p-4 rounded-2xl border border-slate-200 admin-surface space-y-3">
                        <div class="flex flex-wrap gap-4">
                            <label class="flex items-center gap-2 font-extrabold text-xs"><input type="checkbox" id="wg-on" ${wg.enabled !== false ? 'checked' : ''}> Enable Welcome &amp; Instructions Guide</label>
                            <label class="flex items-center gap-2 font-semibold text-xs"><input type="checkbox" id="wg-modal" ${wg.showModalOnLogin !== false ? 'checked' : ''}> Auto-Pop Guide After Login/Registration</label>
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <input type="text" id="wg-title" value="${escapeHtml(wg.title || '')}" placeholder="Welcome Title" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="wg-btntxt" value="${escapeHtml(wg.guideBtnText || '')}" placeholder="Button Text" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <input type="text" id="wg-btnurl" value="${escapeHtml(wg.guideBtnUrl || '')}" placeholder="Button URL" class="px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">
                            <textarea id="wg-msg" rows="2" placeholder="Welcome Message" class="md:col-span-3 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">${escapeHtml(wg.welcomeMessage || '')}</textarea>
                            <textarea id="wg-steps" rows="3" placeholder="Instruction steps (one per line)" class="md:col-span-3 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs outline-none">${escapeHtml((wg.instructions || []).join('\n'))}</textarea>
                        </div>
                    </div>

                    <button type="submit" class="px-6 py-3 rounded-xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700">Save All Events &amp; Guide Settings</button>
                </form>

                <!-- Sponsors & Useful Sites Manager -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="flex items-center justify-between">
                        <div>
                            <h3 class="font-extrabold text-base">Sponsors &amp; Useful Sites Showcase</h3>
                            <p class="text-xs admin-muted text-slate-500">Shown with logo &amp; description on Homepage &amp; Events Hub.</p>
                        </div>
                        <button type="button" onclick="window.DevBoxAdmin.openSponsorModal()" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"><i class="fa-solid fa-plus mr-1"></i> Add Sponsor / Site</button>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                        ${sponsors.map((sp, idx) => `
                            <div class="p-4 rounded-2xl border border-slate-200 admin-surface flex items-start justify-between gap-3">
                                <div class="flex items-start gap-3 min-w-0">
                                    <img src="${escapeHtml(sp.logoUrl || 'assets/uploads/branding/dev-box-favicon.png')}" class="w-11 h-11 rounded-xl object-contain bg-white border border-slate-100 p-1 flex-shrink-0">
                                    <div class="min-w-0">
                                        <p class="font-bold text-sm truncate">${escapeHtml(sp.name)} ${sp.badge ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">${escapeHtml(sp.badge)}</span>` : ''}</p>
                                        <p class="text-[11px] text-indigo-600 truncate">${escapeHtml(sp.url)}</p>
                                        <p class="text-xs admin-muted text-slate-500 line-clamp-2 mt-1">${escapeHtml(sp.role)}</p>
                                    </div>
                                </div>
                                <div class="flex items-center gap-1 flex-shrink-0">
                                    <button type="button" onclick="window.DevBoxAdmin.openSponsorModal(${idx})" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-pen"></i></button>
                                    <button type="button" onclick="window.DevBoxAdmin.deleteSponsor(${idx})" class="p-2 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- Custom Events & Special Offers (Auto-Shown on Every Post, Homepage Carousel & Events Hub) -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 class="font-extrabold text-base flex items-center gap-2"><i class="fa-solid fa-sparkles text-indigo-600"></i> Custom Events &amp; Offers (Auto-Shown on Every Post)</h3>
                            <p class="text-xs admin-muted text-slate-500">Any event or offer added here automatically appears on every script post, Homepage slider &amp; Events Hub.</p>
                        </div>
                        <button type="button" onclick="window.DevBoxAdmin.openCustomEventModal()" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"><i class="fa-solid fa-plus mr-1"></i> Add Event / Offer</button>
                    </div>
                    ${((ev.customEvents || []).length === 0) ? `<p class="text-xs admin-muted text-slate-400">No custom events added yet. Click "+ Add Event / Offer" to publish a new campaign across all posts.</p>` : `
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                            ${(ev.customEvents || []).map((ce, idx) => `
                                <div class="p-4 rounded-2xl border border-slate-200 admin-surface flex items-start justify-between gap-3">
                                    <div class="min-w-0 flex-1">
                                        <div class="flex flex-wrap items-center gap-1.5">
                                            <span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-extrabold uppercase">${escapeHtml(ce.badge || 'Offer')}</span>
                                            ${ce.prizeText ? `<span class="text-xs font-extrabold text-amber-600">${escapeHtml(ce.prizeText)}</span>` : ''}
                                            ${ce.enabled === false ? `<span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">Off</span>` : ''}
                                        </div>
                                        <p class="font-extrabold text-sm mt-1 truncate">${escapeHtml(ce.title)}</p>
                                        <p class="text-xs admin-muted text-slate-500 line-clamp-2 mt-0.5">${escapeHtml(ce.description || '')}</p>
                                    </div>
                                    <div class="flex items-center gap-1 flex-shrink-0">
                                        <button type="button" onclick="window.DevBoxAdmin.openCustomEventModal(${idx})" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-pen"></i></button>
                                        <button type="button" onclick="window.DevBoxAdmin.deleteCustomEvent(${idx})" class="p-2 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    `}
                </div>

                <!-- Promo / Coupon Codes Manager -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 class="font-extrabold text-base flex items-center gap-2"><i class="fa-solid fa-ticket text-emerald-600"></i> Promo &amp; Discount Coupon Codes</h3>
                            <p class="text-xs admin-muted text-slate-500">Create percentage or fixed discounts for Donations, VIP Crown &amp; Monthly Pro Pass.</p>
                        </div>
                        <button type="button" onclick="window.DevBoxAdmin.openCouponModal()" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"><i class="fa-solid fa-plus mr-1"></i> Add Coupon</button>
                    </div>
                    ${(!(state.data.coupons || []).length) ? `<p class="text-xs admin-muted text-slate-400">No promo coupons created yet.</p>` : `
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                            ${(state.data.coupons || []).map((cp, idx) => `
                                <div class="p-4 rounded-2xl border border-slate-200 admin-surface flex items-center justify-between gap-3">
                                    <div class="min-w-0">
                                        <div class="flex items-center gap-2">
                                            <code class="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-extrabold">${escapeHtml(cp.code)}</code>
                                            <span class="text-xs font-bold text-emerald-600">${cp.type === 'fixed' ? `$${Number(cp.value).toFixed(2)} OFF` : `${Number(cp.value)}% OFF`}</span>
                                            ${cp.enabled === false ? `<span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">Paused</span>` : ''}
                                        </div>
                                        <p class="text-[11px] admin-muted text-slate-500 mt-1">Scope: ${escapeHtml(cp.appliesTo || 'all')} • Min $${Number(cp.minAmount || 0).toFixed(2)} • Uses ${Number(cp.usedCount || 0)}/${Number(cp.maxUses || 0) || '∞'}</p>
                                    </div>
                                    <div class="flex items-center gap-1">
                                        <button type="button" onclick="window.DevBoxAdmin.openCouponModal(${idx})" class="p-2 text-slate-400 hover:text-indigo-600"><i class="fa-solid fa-pen"></i></button>
                                        <button type="button" onclick="window.DevBoxAdmin.deleteCoupon(${idx})" class="p-2 text-slate-400 hover:text-red-600"><i class="fa-solid fa-trash"></i></button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    `}
                </div>
            </div>
        `;
    }

    function bindEventsAdminForms() {
        const bf = document.getElementById('broadcast-form');
        if (bf) {
            bf.onsubmit = async (e) => {
                e.preventDefault();
                state.data.broadcastNotifications = state.data.broadcastNotifications || [];
                state.data.broadcastNotifications.unshift({
                    id: 'bn-' + Date.now(),
                    title: document.getElementById('bn-title').value.trim(),
                    text: document.getElementById('bn-text').value.trim(),
                    type: document.getElementById('bn-type').value,
                    url: document.getElementById('bn-url').value.trim() || 'events.html',
                    date: Store.formatDate(new Date()),
                    active: true
                });
                await persist('Notification published to all users!', bf);
                renderContent();
            };
        }
        const ef = document.getElementById('events-config-form');
        if (ef) {
            ef.onsubmit = async (e) => {
                e.preventDefault();
                state.data.eventsConfig = {
                    customEvents: (state.data.eventsConfig && state.data.eventsConfig.customEvents) || [],
                    telegramChannelUrl: document.getElementById('ev-tg-chan').value.trim(),
                    telegramGroupUrl: document.getElementById('ev-tg-grp').value.trim(),
                    userSubmissionEnabled: document.getElementById('ev-usersub').checked,
                    sponsorEnabled: document.getElementById('ev-spon-on').checked,
                    sponsorMinDonation: parseFloat(document.getElementById('ev-spon-min').value || '10'),
                    pinnedSponsorMinDonation: parseFloat(document.getElementById('ev-spon-pin').value || '25'),
                    featuredBoostPrice: parseFloat(document.getElementById('ev-boost-price').value || '5'),
                    creatorCommissionPercent: parseFloat(document.getElementById('ev-comm-pct').value || '50'),
                    tgSellerActivityEnabled: true,
                    proMonthly: {
                        enabled: document.getElementById('ev-pro-on').checked,
                        title: document.getElementById('ev-pro-title').value.trim() || 'Monthly Pro Pass (30 Days)',
                        price: parseFloat(document.getElementById('ev-pro-price').value || '6.99'),
                        durationDays: parseInt(document.getElementById('ev-pro-days').value || '30', 10),
                        badgeLabel: 'PRO PASS',
                        description: (state.data.eventsConfig.proMonthly && state.data.eventsConfig.proMonthly.description) || '30-day 1-click access to all scripts & priority support.',
                        perks: document.getElementById('ev-pro-perks').value.split('\n').map(x => x.trim()).filter(Boolean)
                    },
                    monthlyLeaderboard: {
                        enabled: document.getElementById('ev-lb-on').checked,
                        title: document.getElementById('ev-lb-title').value.trim(),
                        prizesText: document.getElementById('ev-lb-prizes').value.trim(),
                        scheduleText: document.getElementById('ev-lb-sched').value.trim()
                    },
                    luckyDraw: {
                        enabled: document.getElementById('ev-lucky-on').checked,
                        title: document.getElementById('ev-lucky-title').value.trim(),
                        prizeText: document.getElementById('ev-lucky-prize').value.trim(),
                        scheduleText: document.getElementById('ev-lucky-sched').value.trim(),
                        lastWinner: document.getElementById('ev-lucky-winner').value.trim(),
                        description: document.getElementById('ev-lucky-desc').value.trim(),
                        minDonation: 1
                    },
                    vip: {
                        enabled: document.getElementById('ev-vip-on').checked,
                        title: document.getElementById('ev-vip-title').value.trim(),
                        price: parseFloat(document.getElementById('ev-vip-price').value || '29.99'),
                        badgeLabel: document.getElementById('ev-vip-badge').value.trim(),
                        description: document.getElementById('ev-vip-desc').value.trim(),
                        perks: document.getElementById('ev-vip-perks').value.split('\n').map(x => x.trim()).filter(Boolean)
                    },
                    tgShop: {
                        enabled: document.getElementById('ev-tg-on').checked,
                        title: document.getElementById('ev-tg-title').value.trim(),
                        commissionText: document.getElementById('ev-tg-comm').value.trim(),
                        botUrl: document.getElementById('ev-tg-boturl').value.trim(),
                        botHandle: document.getElementById('ev-tg-bothandle').value.trim(),
                        description: document.getElementById('ev-tg-desc').value.trim()
                    }
                };
                state.data.welcomeGuide = {
                    enabled: document.getElementById('wg-on').checked,
                    showModalOnLogin: document.getElementById('wg-modal').checked,
                    title: document.getElementById('wg-title').value.trim(),
                    guideBtnText: document.getElementById('wg-btntxt').value.trim(),
                    guideBtnUrl: document.getElementById('wg-btnurl').value.trim(),
                    welcomeMessage: document.getElementById('wg-msg').value.trim(),
                    instructions: document.getElementById('wg-steps').value.split('\n').map(x => x.trim()).filter(Boolean)
                };
                if (state.data.branding) {
                    if (state.data.eventsConfig.telegramChannelUrl) state.data.branding.telegramUrl = state.data.eventsConfig.telegramChannelUrl;
                    if (state.data.eventsConfig.telegramGroupUrl) state.data.branding.telegramGroupUrl = state.data.eventsConfig.telegramGroupUrl;
                }
                await persist('Events, VIP, TG Shop & Welcome Guide saved!', ef);
            };
        }
    }

    function openSponsorModal(idx = null) {
        const { escapeHtml } = Store;
        const existing = idx !== null ? state.data.sponsors[idx] : null;
        const sp = existing || { name: '', url: 'https://', logoUrl: '', role: '', badge: 'Sponsor', enabled: true };
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Sponsor / Useful Site' : 'Add Sponsor / Useful Site'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="sp-admin-form" class="space-y-3 text-sm">
                <div class="grid grid-cols-2 gap-3">
                    <div><label class="block text-xs font-bold uppercase mb-1">Site Name *</label><input type="text" id="spf-name" required value="${escapeHtml(sp.name)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none"></div>
                    <div><label class="block text-xs font-bold uppercase mb-1">Badge</label><input type="text" id="spf-badge" value="${escapeHtml(sp.badge || '')}" placeholder="Sponsor / Partner" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none"></div>
                </div>
                <div><label class="block text-xs font-bold uppercase mb-1">Site URL *</label><input type="url" id="spf-url" required value="${escapeHtml(sp.url)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">Logo Image URL or Upload</label>
                    <div class="flex gap-2">
                        <input type="text" id="spf-logo" value="${escapeHtml(sp.logoUrl || '')}" class="flex-1 px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        <label class="px-3 py-2 rounded-xl bg-slate-100 admin-surface text-xs font-bold cursor-pointer flex items-center">Upload <input type="file" accept="image/*" class="hidden" onchange="window.DevBoxAdmin.handleImageUpload(this, 'spf-logo')"></label>
                    </div>
                </div>
                <div><label class="block text-xs font-bold uppercase mb-1">What the site does *</label><textarea id="spf-role" rows="2" required class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">${escapeHtml(sp.role || '')}</textarea></div>
                <div class="flex flex-wrap gap-4">
                    <label class="flex items-center gap-2 font-semibold text-xs"><input type="checkbox" id="spf-vis" ${sp.enabled !== false ? 'checked' : ''}> Visible on Storefront</label>
                    <label class="flex items-center gap-2 font-semibold text-xs text-amber-700"><input type="checkbox" id="spf-pin" ${sp.pinned ? 'checked' : ''}> Pin to Top (Pinned Sponsor)</label>
                </div>
                <div class="flex justify-end gap-2 pt-2">
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Cancel</button>
                    <button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold">Save Site</button>
                </div>
            </form>
        `);
        document.getElementById('sp-admin-form').onsubmit = async (e) => {
            e.preventDefault();
            const item = {
                id: sp.id || 'sp-' + Date.now(),
                name: document.getElementById('spf-name').value.trim(),
                badge: document.getElementById('spf-badge').value.trim(),
                url: document.getElementById('spf-url').value.trim(),
                logoUrl: document.getElementById('spf-logo').value.trim() || 'assets/uploads/branding/dev-box-favicon.png',
                role: document.getElementById('spf-role').value.trim(),
                pinned: document.getElementById('spf-pin').checked,
                enabled: document.getElementById('spf-vis').checked
            };
            state.data.sponsors = state.data.sponsors || [];
            if (existing) state.data.sponsors[idx] = item;
            else state.data.sponsors.unshift(item);
            closeModal();
            await persist('Sponsor / Useful site saved!');
            renderContent();
        };
    }

    function openCouponModal(idx = null) {
        const { escapeHtml } = Store;
        state.data.coupons = state.data.coupons || [];
        const existing = idx !== null ? state.data.coupons[idx] : null;
        const cp = existing || { id: '', code: '', type: 'percent', value: 20, minAmount: 1, maxUses: 100, usedCount: 0, appliesTo: 'all', expiresAt: '', enabled: true };
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Promo Coupon' : 'Create Promo Coupon'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="cp-form" class="space-y-4 text-sm">
                <div class="grid grid-cols-2 gap-3">
                    <div><label class="block text-xs font-bold uppercase mb-1">Coupon Code *</label><input type="text" id="cp-code" required value="${escapeHtml(cp.code)}" placeholder="e.g. SAVE25" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input uppercase font-mono outline-none"></div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Applies To</label>
                        <select id="cp-scope" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                            <option value="all" ${cp.appliesTo === 'all' ? 'selected' : ''}>All Orders</option>
                            <option value="donation" ${cp.appliesTo === 'donation' ? 'selected' : ''}>Script Donations</option>
                            <option value="vip" ${cp.appliesTo === 'vip' ? 'selected' : ''}>VIP Crown</option>
                            <option value="pro" ${cp.appliesTo === 'pro' ? 'selected' : ''}>Monthly Pro Pass</option>
                        </select>
                    </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Discount Type</label>
                        <select id="cp-type" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                            <option value="percent" ${cp.type === 'percent' ? 'selected' : ''}>Percentage (%)</option>
                            <option value="fixed" ${cp.type === 'fixed' ? 'selected' : ''}>Fixed USD ($)</option>
                        </select>
                    </div>
                    <div><label class="block text-xs font-bold uppercase mb-1">Discount Value *</label><input type="number" step="0.5" min="0.5" id="cp-val" required value="${Number(cp.value || 20)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                </div>
                <div class="grid grid-cols-3 gap-3">
                    <div><label class="block text-xs font-bold uppercase mb-1">Min Order ($)</label><input type="number" step="0.5" min="0" id="cp-min" value="${Number(cp.minAmount || 0)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none"></div>
                    <div><label class="block text-xs font-bold uppercase mb-1">Max Uses (0=∞)</label><input type="number" min="0" id="cp-max" value="${Number(cp.maxUses || 0)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none"></div>
                    <div><label class="block text-xs font-bold uppercase mb-1">Expires (opt.)</label><input type="date" id="cp-exp" value="${escapeHtml((cp.expiresAt || '').slice(0, 10))}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none"></div>
                </div>
                <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="cp-en" ${cp.enabled !== false ? 'checked' : ''}> Coupon Active</label>
                <div class="flex justify-end gap-2"><button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Cancel</button><button type="submit" class="px-5 py-2 rounded-xl bg-emerald-600 text-white font-bold">Save Coupon</button></div>
            </form>
        `);
        document.getElementById('cp-form').onsubmit = async (e) => {
            e.preventDefault();
            const item = {
                id: existing?.id || ('cp-' + Date.now()),
                code: document.getElementById('cp-code').value.trim().toUpperCase(),
                appliesTo: document.getElementById('cp-scope').value,
                type: document.getElementById('cp-type').value,
                value: parseFloat(document.getElementById('cp-val').value || '10'),
                minAmount: parseFloat(document.getElementById('cp-min').value || '0'),
                maxUses: parseInt(document.getElementById('cp-max').value || '0', 10),
                usedCount: existing?.usedCount || 0,
                expiresAt: document.getElementById('cp-exp').value ? new Date(document.getElementById('cp-exp').value + 'T23:59:59Z').toISOString() : '',
                enabled: document.getElementById('cp-en').checked
            };
            if (existing) state.data.coupons[idx] = item;
            else state.data.coupons.unshift(item);
            await persist('Promo coupon saved!', e.target);
            closeModal();
            renderContent();
        };
    }

    function openCustomEventModal(idx = null) {
        const { escapeHtml } = Store;
        state.data.eventsConfig = state.data.eventsConfig || {};
        state.data.eventsConfig.customEvents = state.data.eventsConfig.customEvents || [];
        const existing = idx !== null ? state.data.eventsConfig.customEvents[idx] : null;
        const ce = existing || { id: '', title: '', badge: 'Special Offer', prizeText: '', description: '', url: 'events.html', icon: 'fa-solid fa-sparkles', grad: 'from-fuchsia-600 to-indigo-600', enabled: true };
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Event / Offer' : 'Add New Event / Offer'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="ce-form" class="space-y-4 text-sm">
                <div><label class="block text-xs font-bold uppercase mb-1">Event / Offer Title *</label><input type="text" id="ce-title" required value="${escapeHtml(ce.title)}" placeholder="e.g. Weekend 50% VIP Discount" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div class="grid grid-cols-2 gap-3">
                    <div><label class="block text-xs font-bold uppercase mb-1">Badge Label</label><input type="text" id="ce-badge" value="${escapeHtml(ce.badge)}" placeholder="Offer / Giveaway" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                    <div><label class="block text-xs font-bold uppercase mb-1">Reward / Price Tag</label><input type="text" id="ce-prize" value="${escapeHtml(ce.prizeText || '')}" placeholder="e.g. 50% OFF / $20 Bonus" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                </div>
                <div><label class="block text-xs font-bold uppercase mb-1">Short Description *</label><textarea id="ce-desc" rows="2" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">${escapeHtml(ce.description)}</textarea></div>
                <div class="grid grid-cols-2 gap-3">
                    <div><label class="block text-xs font-bold uppercase mb-1">Target Link URL</label><input type="text" id="ce-url" value="${escapeHtml(ce.url || 'events.html')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Card Gradient Color</label>
                        <select id="ce-grad" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                            <option value="from-fuchsia-600 to-indigo-600" ${ce.grad === 'from-fuchsia-600 to-indigo-600' ? 'selected' : ''}>Purple / Indigo</option>
                            <option value="from-amber-500 to-orange-600" ${ce.grad === 'from-amber-500 to-orange-600' ? 'selected' : ''}>Gold / Orange</option>
                            <option value="from-emerald-600 to-teal-600" ${ce.grad === 'from-emerald-600 to-teal-600' ? 'selected' : ''}>Emerald / Teal</option>
                            <option value="from-rose-500 to-pink-600" ${ce.grad === 'from-rose-500 to-pink-600' ? 'selected' : ''}>Rose / Pink</option>
                            <option value="from-sky-500 to-blue-600" ${ce.grad === 'from-sky-500 to-blue-600' ? 'selected' : ''}>Sky / Blue</option>
                        </select>
                    </div>
                </div>
                <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="ce-en" ${ce.enabled !== false ? 'checked' : ''}> Active (Auto-show on every post &amp; homepage)</label>
                <div class="flex justify-end gap-2"><button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Cancel</button><button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold">Save Event</button></div>
            </form>
        `);
        document.getElementById('ce-form').onsubmit = async (e) => {
            e.preventDefault();
            const item = {
                id: existing?.id || ('ce-' + Date.now()),
                title: document.getElementById('ce-title').value.trim(),
                badge: document.getElementById('ce-badge').value.trim() || 'Offer',
                prizeText: document.getElementById('ce-prize').value.trim(),
                description: document.getElementById('ce-desc').value.trim(),
                url: document.getElementById('ce-url').value.trim() || 'events.html',
                icon: existing?.icon || 'fa-solid fa-sparkles',
                grad: document.getElementById('ce-grad').value,
                enabled: document.getElementById('ce-en').checked
            };
            if (existing) state.data.eventsConfig.customEvents[idx] = item;
            else state.data.eventsConfig.customEvents.unshift(item);
            await persist('Custom event saved across all posts & homepage!', e.target);
            if (!existing && item.enabled && Store.postToTelegramChannel) {
                const base = (state.data.seoConfig?.canonicalBaseUrl || 'https://dev.adbox.pro.bd').replace(/\/+$/, '');
                Store.postToTelegramChannel(state.data, {
                    title: `${item.badge}: ${item.title}${item.prizeText ? ` (${item.prizeText})` : ''}`,
                    category: 'Special Event / Offer',
                    description: item.description,
                    url: /^https?:\/\//i.test(item.url) ? item.url : `${base}/${item.url.replace(/^\/+/, '')}`
                });
            }
            closeModal();
            renderContent();
        };
    }

    // 7. PAGES EDITOR
    function renderPagesTab() {
        const { escapeHtml } = Store;
        const pages = state.data.pages || {};
        const slugs = Object.keys(pages);
        const cur = pages[state.selectedPageSlug] || pages[slugs[0]];
        return `
            <div class="grid grid-cols-1 lg:grid-cols-4 gap-6">
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-4 space-y-2 h-fit">
                    <div class="flex items-center justify-between mb-2">
                        <span class="text-xs font-bold uppercase admin-muted text-slate-400">Static Pages</span>
                        <button type="button" onclick="window.DevBoxAdmin.createNewPage()" class="text-xs font-bold text-indigo-600">+ New</button>
                    </div>
                    ${slugs.map(sl => `
                        <button type="button" onclick="window.DevBoxAdmin.selectPage('${escapeHtml(sl)}')"
                            class="w-full text-left px-3 py-2 rounded-xl text-sm font-semibold ${cur?.slug === sl ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 admin-surface'}">
                            ${escapeHtml(pages[sl].title)}
                        </button>
                    `).join('')}
                </div>
                <form id="page-editor-form" class="lg:col-span-3 admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Page Title</label>
                            <input type="text" id="pf-title" value="${escapeHtml(cur?.title || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input text-sm outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">URL Slug</label>
                            <input type="text" id="pf-slug" readonly value="${escapeHtml(cur?.slug || '')}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input text-sm opacity-70">
                        </div>
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">HTML Content</label>
                        <textarea id="pf-content" rows="12" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input text-xs font-mono outline-none">${escapeHtml(cur?.content || '')}</textarea>
                    </div>
                    <div class="flex justify-between items-center">
                        <a href="page.html?slug=${encodeURIComponent(cur?.slug || '')}" target="_blank" class="text-xs font-bold text-indigo-600 hover:underline">Preview Page <i class="fa-solid fa-arrow-up-right-from-square ml-1"></i></a>
                        <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">Save Page</button>
                    </div>
                </form>
            </div>
        `;
    }

    function bindPageForm() {
        const form = document.getElementById('page-editor-form');
        if (!form) return;
        form.onsubmit = async function (e) {
            e.preventDefault();
            const slug = document.getElementById('pf-slug').value;
            state.data.pages[slug] = {
                slug,
                title: document.getElementById('pf-title').value.trim(),
                content: document.getElementById('pf-content').value,
                updated_at: Store.formatDate(new Date())
            };
            await persist('Page saved!', form);
        };
    }

    // 8. USERS, LOGS & CHAT
    function renderUsersTab() {
        const { escapeHtml } = Store;
        const sub = state.userSubTab;
        let body = '';
        if (sub === 'users') {
            const allUsers = state.data.users || [];
            body = `
                <div class="admin-card bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                    <table class="w-full text-left text-sm">
                        <thead class="bg-slate-50 admin-surface text-xs uppercase text-slate-500 border-b border-slate-200">
                            <tr><th class="px-4 py-3">User</th><th class="px-4 py-3">Email</th><th class="px-4 py-3">Role &amp; Badges</th><th class="px-4 py-3">Wallet</th><th class="px-4 py-3">Referred By</th><th class="px-4 py-3">Invites</th><th class="px-4 py-3">Action</th></tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${allUsers.map((u, uIdx) => {
                                const invCount = allUsers.filter(x => (x.referredBy || '').toLowerCase() === (u.username || '').toLowerCase()).length;
                                return `
                                <tr>
                                    <td class="px-4 py-3 font-bold">${escapeHtml(u.username)}</td>
                                    <td class="px-4 py-3 admin-muted text-slate-500">${escapeHtml(u.email)}</td>
                                    <td class="px-4 py-3 space-x-1">
                                        <span class="px-2 py-0.5 rounded-md text-xs font-bold uppercase ${u.role === 'admin' ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'}">${escapeHtml(u.role)}</span>
                                        ${u.vip ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800"><i class="fa-solid fa-crown mr-1"></i>VIP</span>' : ''}
                                        ${u.tgSeller ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-sky-100 text-sky-700"><i class="fa-brands fa-telegram mr-1"></i>Seller (${Number(u.tgSalesCount || 0)})</span>` : ''}
                                        ${Store.isActivePro(u) ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-indigo-100 text-indigo-700">PRO</span>' : ''}
                                    </td>
                                    <td class="px-4 py-3 font-mono font-bold text-emerald-600">$${Number(u.walletBalance || 0).toFixed(2)}</td>
                                    <td class="px-4 py-3 text-xs">${u.referredBy ? `<span class="font-semibold text-indigo-600">@${escapeHtml(u.referredBy)}</span>` : '<span class="text-slate-400">—</span>'}</td>
                                    <td class="px-4 py-3 text-xs font-bold">${invCount}</td>
                                    <td class="px-4 py-3 whitespace-nowrap space-x-1">
                                        <button type="button" onclick="window.DevBoxAdmin.creditUserWalletAdmin(${uIdx})" class="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100">
                                            <i class="fa-solid fa-wallet mr-1"></i>± Wallet
                                        </button>
                                        <button type="button" onclick="window.DevBoxAdmin.toggleUserVipAdmin(${uIdx})" class="px-2.5 py-1 rounded-lg text-xs font-bold ${u.vip ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-600 hover:bg-amber-50'}">
                                            <i class="fa-solid fa-crown mr-1"></i>${u.vip ? 'Revoke VIP' : 'Grant VIP'}
                                        </button>
                                        <button type="button" onclick="window.DevBoxAdmin.toggleUserProAdmin(${uIdx})" class="px-2.5 py-1 rounded-lg text-xs font-bold ${Store.isActivePro(u) ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-slate-100 text-slate-600 hover:bg-indigo-50'}">
                                            ${Store.isActivePro(u) ? 'Revoke Pro' : 'Grant 30d Pro'}
                                        </button>
                                    </td>
                                </tr>`;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        } else if (sub === 'logs') {
            body = `
                <div class="admin-card bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                    <table class="w-full text-left text-sm">
                        <thead class="bg-slate-50 admin-surface text-xs uppercase text-slate-500 border-b border-slate-200">
                            <tr><th class="px-4 py-3">User</th><th class="px-4 py-3">Script</th><th class="px-4 py-3">Method &amp; Proof</th><th class="px-4 py-3">Status</th><th class="px-4 py-3">Date</th><th class="px-4 py-3">Action</th></tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${(state.data.unlockLogs || []).map(l => {
                                const st = (l.status || 'approved').toLowerCase();
                                const badgeCls = st === 'approved' ? 'bg-emerald-100 text-emerald-700' : (st === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700');
                                const proofStr = (l.proofs || []).map(p => `${p.step}: ${p.file}`).join(' | ');
                                const linkedScript = (state.data.scripts || []).find(s => s.slug === l.scriptSlug);
                                const hasLink = !!(l.deliveryUrl && l.deliveryUrl !== '#') || !!(linkedScript && linkedScript.download_url && linkedScript.download_url !== '#');
                                const needsDelivery = st === 'pending' && !hasLink;
                                return `
                                    <tr>
                                        <td class="px-4 py-3 font-bold">${escapeHtml(l.username)}</td>
                                        <td class="px-4 py-3 max-w-xs truncate">
                                            <span>${escapeHtml(l.scriptTitle)}</span>
                                            ${l.setupService ? `<div class="mt-0.5"><span class="inline-block px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">+ Setup Service ($${Number(l.setupServicePrice || 0).toFixed(0)})</span></div>` : ''}
                                            ${needsDelivery ? '<div class="mt-0.5"><span class="inline-block px-2 py-0.5 rounded bg-orange-100 text-orange-700 text-[10px] font-bold">Manual Delivery Needed</span></div>' : ''}
                                            ${l.deliveryUrl ? `<div class="text-[11px] text-emerald-600 truncate"><i class="fa-solid fa-link mr-1"></i>${escapeHtml(l.deliveryUrl)}</div>` : ''}
                                        </td>
                                        <td class="px-4 py-3 text-xs">
                                            <span class="font-semibold">${escapeHtml(l.method)}</span> ${l.amount > 0 ? `<span class="text-emerald-600 font-bold">($${Number(l.amount).toFixed(2)})</span>` : ''}
                                            ${l.transactionId ? `<div class="font-mono text-[11px] text-slate-400">TX: ${escapeHtml(l.transactionId)}</div>` : ''}
                                            ${proofStr ? `<div class="text-[11px] text-slate-400 truncate max-w-[220px]" title="${escapeHtml(proofStr)}">${escapeHtml(proofStr)}</div>` : ''}
                                        </td>
                                        <td class="px-4 py-3"><span class="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${badgeCls}">${escapeHtml(st)}</span></td>
                                        <td class="px-4 py-3 text-xs admin-muted text-slate-500">${escapeHtml(l.date)}</td>
                                        <td class="px-4 py-3 whitespace-nowrap space-x-1">
                                            ${(l.proofs && l.proofs.length) || l.transactionId ? `<button type="button" onclick="window.DevBoxAdmin.viewOrderProof(${l.id})" class="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100">Proof</button>` : ''}
                                            <button type="button" onclick="window.DevBoxAdmin.openDeliverOrderModal(${l.id})" class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-bold hover:bg-amber-100"><i class="fa-solid fa-paper-plane mr-1"></i>Deliver</button>
                                            ${st !== 'approved' ? `<button type="button" onclick="window.DevBoxAdmin.setOrderStatus(${l.id}, 'approved')" class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold hover:bg-emerald-100">Approve</button>` : ''}
                                            ${st !== 'rejected' ? `<button type="button" onclick="window.DevBoxAdmin.setOrderStatus(${l.id}, 'rejected')" class="px-2.5 py-1 rounded-lg bg-red-50 text-red-600 text-xs font-bold hover:bg-red-100">Reject</button>` : ''}
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        } else {
            const msgs = state.data.chatMessages || [];
            body = `
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                    <div class="max-h-80 overflow-y-auto space-y-3">
                        ${msgs.map(m => `
                            <div class="p-3 rounded-xl ${m.role === 'admin' ? 'bg-indigo-50 text-indigo-900 ml-8' : (m.vip ? 'bg-amber-50 border border-amber-300 mr-8' : 'bg-slate-100 admin-surface mr-8')} text-sm">
                                <p class="text-[11px] font-bold mb-0.5">${m.vip ? '<span class="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-extrabold mr-1"><i class="fa-solid fa-crown mr-0.5"></i>VIP PRIORITY</span>' : ''}${escapeHtml(m.sender)} • ${escapeHtml(m.time || '')}</p>
                                <p>${escapeHtml(m.text)}</p>
                            </div>
                        `).join('')}
                    </div>
                    <div class="flex gap-2">
                        <input type="text" id="admin-chat-reply" placeholder="Reply to support chat..." class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input text-sm outline-none">
                        <button type="button" onclick="window.DevBoxAdmin.sendChatReply()" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">Reply</button>
                    </div>
                </div>
            `;
        }

        return `
            <div class="space-y-4">
                <div class="flex gap-2 bg-slate-200/70 admin-surface p-1 rounded-2xl w-fit">
                    <button type="button" onclick="window.DevBoxAdmin.setUserSubTab('users')" class="px-4 py-2 rounded-xl text-xs font-bold ${sub === 'users' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'}">Users</button>
                    <button type="button" onclick="window.DevBoxAdmin.setUserSubTab('logs')" class="px-4 py-2 rounded-xl text-xs font-bold ${sub === 'logs' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'}">Unlock Logs</button>
                    <button type="button" onclick="window.DevBoxAdmin.setUserSubTab('chat')" class="px-4 py-2 rounded-xl text-xs font-bold ${sub === 'chat' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'}">Chat Inbox</button>
                </div>
                ${body}
            </div>
        `;
    }

    // 8b. PRO FEATURES, TOOLS & AUTOMATIONS CONTROL CENTER
    function renderFeaturesTab() {
        const { escapeHtml } = Store;
        const fc = state.data.featuresConfig || {};
        const eng = state.data.engagementConfig || {};
        const ev = state.data.eventsConfig || {};
        const cur = fc.currency || {};
        const fs = fc.flashSale || {};
        const bun = fc.bundles || {};
        const wal = fc.wallet || {};
        const ref = fc.referrals || {};
        const dt = fc.devTools || {};
        const ldm = fc.liveDemoModal || {};
        const chg = fc.changelog || {};
        const sd = fc.signedDownloads || {};
        const sms = fc.smsAutoVerify || {};
        const eml = fc.emailReceipts || {};
        const tma = fc.telegramMiniApp || {};
        const bundles = state.data.bundles || [];
        const broadcasts = (state.data.broadcastNotifications || []).slice(0, 6);

        return `
            <div class="space-y-6">
                <form id="pro-features-form" class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                        <div>
                            <h3 class="font-extrabold text-lg">Pro Features, Tools &amp; Automation Switches</h3>
                            <p class="text-xs admin-muted text-slate-500">Turn any storefront feature, tool, or Worker automation ON/OFF and customize its settings below.</p>
                        </div>
                        <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-extrabold hover:bg-indigo-700 shadow">
                            <i class="fa-solid fa-floppy-disk mr-1.5"></i> Save All Feature Toggles
                        </button>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <!-- Multi-Currency -->
                        <div class="p-4 rounded-2xl border border-slate-200 admin-surface space-y-3">
                            <div class="flex items-center justify-between">
                                <span class="font-extrabold flex items-center gap-2"><i class="fa-solid fa-coins text-amber-500"></i> Multi-Currency (USD $ / BDT ৳)</span>
                                <label class="flex items-center gap-1.5 text-xs font-bold cursor-pointer"><input type="checkbox" id="fc-cur-en" ${cur.enabled !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"> ON</label>
                            </div>
                            <div class="grid grid-cols-2 gap-2">
                                <div><label class="block text-[11px] font-bold uppercase mb-1">Default</label>
                                    <select id="fc-cur-def" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs">
                                        <option value="USD" ${cur.defaultCurrency !== 'BDT' ? 'selected' : ''}>USD ($)</option>
                                        <option value="BDT" ${cur.defaultCurrency === 'BDT' ? 'selected' : ''}>BDT (৳)</option>
                                    </select>
                                </div>
                                <div><label class="block text-[11px] font-bold uppercase mb-1">1 USD = BDT Rate</label>
                                    <input type="number" id="fc-cur-rate" min="1" value="${Number(cur.bdtRate || 120)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs">
                                </div>
                            </div>
                        </div>

                        <!-- Flash Sale -->
                        <div class="p-4 rounded-2xl border border-rose-200 bg-rose-50/30 space-y-3">
                            <div class="flex items-center justify-between">
                                <span class="font-extrabold flex items-center gap-2"><i class="fa-solid fa-bolt text-rose-500"></i> Flash Sale &amp; Countdown Banner</span>
                                <label class="flex items-center gap-1.5 text-xs font-bold cursor-pointer"><input type="checkbox" id="fc-fs-en" ${fs.enabled ? 'checked' : ''} class="w-4 h-4 accent-rose-600"> ON</label>
                            </div>
                            <div class="grid grid-cols-2 gap-2">
                                <input type="text" id="fc-fs-title" value="${escapeHtml(fs.title || 'Flash Sale — 30% OFF All Scripts!')}" placeholder="Sale Title" class="col-span-2 px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs">
                                <div><label class="block text-[11px] font-bold uppercase mb-1">Discount %</label><input type="number" id="fc-fs-pct" min="5" max="90" value="${Number(fs.discountPct || 30)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs"></div>
                                <div><label class="block text-[11px] font-bold uppercase mb-1">Ends At (Optional)</label><input type="datetime-local" id="fc-fs-end" value="${escapeHtml(fs.endsAt || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs"></div>
                            </div>
                        </div>

                        <!-- Wallet & Top-Up -->
                        <div class="p-4 rounded-2xl border border-slate-200 admin-surface space-y-3">
                            <div class="flex items-center justify-between">
                                <span class="font-extrabold flex items-center gap-2"><i class="fa-solid fa-wallet text-emerald-600"></i> User Wallet &amp; Credit Top-Up</span>
                                <label class="flex items-center gap-1.5 text-xs font-bold cursor-pointer"><input type="checkbox" id="fc-wal-en" ${wal.enabled !== false ? 'checked' : ''} class="w-4 h-4 accent-emerald-600"> ON</label>
                            </div>
                            <div>
                                <label class="block text-[11px] font-bold uppercase mb-1">Minimum Top-Up ($ USD)</label>
                                <input type="number" id="fc-wal-min" min="1" value="${Number(wal.minTopup || 5)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs">
                            </div>
                        </div>

                        <!-- Affiliate / Referrals -->
                        <div class="p-4 rounded-2xl border border-slate-200 admin-surface space-y-3">
                            <div class="flex items-center justify-between">
                                <span class="font-extrabold flex items-center gap-2"><i class="fa-solid fa-handshake-angle text-indigo-600"></i> Affiliate / Referral Commission</span>
                                <label class="flex items-center gap-1.5 text-xs font-bold cursor-pointer"><input type="checkbox" id="fc-ref-en" ${ref.enabled !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"> ON</label>
                            </div>
                            <div>
                                <label class="block text-[11px] font-bold uppercase mb-1">Auto-Credit Commission % to Referrer Wallet</label>
                                <input type="number" id="fc-ref-pct" min="1" max="80" value="${Number(ref.commissionPct || 15)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs">
                            </div>
                        </div>

                        <!-- Worker Automations -->
                        <div class="p-4 rounded-2xl border border-sky-200 bg-sky-50/30 space-y-2.5">
                            <div class="flex items-center justify-between">
                                <span class="font-extrabold flex items-center gap-2"><i class="fa-solid fa-mobile-screen-button text-sky-600"></i> bKash / Nagad SMS Auto-Verify</span>
                                <label class="flex items-center gap-1.5 text-xs font-bold cursor-pointer"><input type="checkbox" id="fc-sms-en" ${sms.enabled ? 'checked' : ''} class="w-4 h-4 accent-sky-600"> ON</label>
                            </div>
                            <div class="flex items-center justify-between gap-2">
                                <div class="flex-1"><label class="block text-[11px] font-bold uppercase mb-1">BDT Tolerance (±৳)</label><input type="number" id="fc-sms-tol" min="0" value="${Number(sms.toleranceBdt || 5)}" class="w-full px-3 py-1.5 rounded-xl border border-slate-200 admin-input text-xs"></div>
                                <button type="button" onclick="window.DevBoxAdmin.openSmsForwarderModal()" class="mt-4 px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700"><i class="fa-solid fa-circle-info mr-1"></i>Android Setup</button>
                            </div>
                        </div>

                        <!-- Signed Download Links -->
                        <div class="p-4 rounded-2xl border border-slate-200 admin-surface space-y-2.5">
                            <div class="flex items-center justify-between">
                                <span class="font-extrabold flex items-center gap-2"><i class="fa-solid fa-shield-halved text-purple-600"></i> Expiring Signed Download Links</span>
                                <label class="flex items-center gap-1.5 text-xs font-bold cursor-pointer"><input type="checkbox" id="fc-dl-en" ${sd.enabled ? 'checked' : ''} class="w-4 h-4 accent-purple-600"> ON</label>
                            </div>
                            <div>
                                <label class="block text-[11px] font-bold uppercase mb-1">Link Expiry (Minutes)</label>
                                <input type="number" id="fc-dl-ttl" min="1" max="60" value="${Number(sd.ttlMinutes || 10)}" class="w-full px-3 py-1.5 rounded-xl border border-slate-200 admin-input text-xs">
                            </div>
                        </div>
                    </div>

                    <!-- Master On/Off Toggle Grid for All Storefront Tools & Modules -->
                    <div class="pt-4 border-t border-slate-100">
                        <p class="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3">Quick Module Switches (On / Off)</p>
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs font-bold">
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-boxes-stacked text-indigo-500 mr-1.5"></i>Bundle Packs Store</span><input type="checkbox" id="fc-bun-en" ${bun.enabled !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-screwdriver-wrench text-emerald-500 mr-1.5"></i>Free Dev Tools Hub</span><input type="checkbox" id="fc-dt-en" ${dt.enabled !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-display text-rose-500 mr-1.5"></i>Interactive Demo Modal</span><input type="checkbox" id="fc-ldm-en" ${ldm.enabled !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-code-branch text-indigo-500 mr-1.5"></i>Version Changelog</span><input type="checkbox" id="fc-chg-en" ${chg.enabled !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-envelope-open-text text-amber-500 mr-1.5"></i>Auto Email Receipts</span><input type="checkbox" id="fc-eml-en" ${eml.enabled ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-brands fa-telegram text-sky-500 mr-1.5"></i>Telegram Mini App</span><input type="checkbox" id="fc-tma-en" ${tma.enabled !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-star text-amber-500 mr-1.5"></i>Ratings &amp; Reviews</span><input type="checkbox" id="fc-rev-en" ${eng.enableReviews !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-ticket text-purple-500 mr-1.5"></i>Promo Coupons</span><input type="checkbox" id="fc-cup-en" ${eng.enableCoupons !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-heart text-rose-500 mr-1.5"></i>Wishlist / Bookmarks</span><input type="checkbox" id="fc-wsh-en" ${eng.enableWishlist !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-link-slash text-slate-500 mr-1.5"></i>Broken Link Reports</span><input type="checkbox" id="fc-brk-en" ${eng.enableBrokenLinkReport !== false ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                            <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200 admin-surface cursor-pointer"><span><i class="fa-solid fa-trophy text-amber-600 mr-1.5"></i>Leaderboard</span><input type="checkbox" id="fc-lb-en" ${(ev.monthlyLeaderboard && ev.monthlyLeaderboard.enabled !== false) ? 'checked' : ''} class="w-4 h-4 accent-indigo-600"></label>
                        </div>
                    </div>
                </form>

                <!-- Bundle Packs Manager -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div>
                            <h3 class="font-extrabold text-base"><i class="fa-solid fa-boxes-stacked text-indigo-600 mr-1.5"></i> Combo Bundle Packs (${bundles.length})</h3>
                            <p class="text-xs admin-muted text-slate-500">Group multiple scripts at a discounted price — auto-unlocks all bundled scripts on approval.</p>
                        </div>
                        <button type="button" onclick="window.DevBoxAdmin.openBundleModal()" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"><i class="fa-solid fa-plus mr-1"></i> Create Bundle Pack</button>
                    </div>
                    ${bundles.length === 0 ? `<p class="text-xs text-slate-400">No bundle packs yet.</p>` : `
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                            ${bundles.map((b, i) => `
                                <div class="p-4 rounded-2xl border border-slate-200 admin-surface flex items-start justify-between gap-3">
                                    <div class="min-w-0">
                                        <div class="flex items-center gap-2">
                                            <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${b.enabled !== false ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">${b.enabled !== false ? 'ACTIVE' : 'OFF'}</span>
                                            <span class="text-xs font-extrabold text-indigo-600">$${Number(b.price || 0).toFixed(2)}</span>
                                            <span class="text-[11px] text-slate-400">(${(b.scriptSlugs || []).length} scripts)</span>
                                        </div>
                                        <p class="font-bold text-sm mt-1 truncate">${escapeHtml(b.title)}</p>
                                        <p class="text-xs text-slate-500 line-clamp-1">${escapeHtml(b.description || '')}</p>
                                    </div>
                                    <div class="flex gap-1 flex-shrink-0">
                                        <button type="button" onclick="window.DevBoxAdmin.openBundleModal(${i})" class="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">Edit</button>
                                        <button type="button" onclick="window.DevBoxAdmin.deleteBundle(${i})" class="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-bold"><i class="fa-solid fa-trash"></i></button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    `}
                </div>

                <!-- In-App Bell Notification Broadcaster -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <h3 class="font-extrabold text-base border-b border-slate-100 pb-3"><i class="fa-solid fa-bell text-amber-500 mr-1.5"></i> Send In-App Bell Notification</h3>
                    <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                        <input type="text" id="bn-title" placeholder="Notification Title (e.g. Weekend Bonus!)" class="px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        <input type="text" id="bn-url" value="bundles.html" placeholder="Target URL (e.g. bundles.html)" class="px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        <select id="bn-type" class="px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                            <option value="announcement">Announcement</option>
                            <option value="release">New Release</option>
                            <option value="event">Special Offer / Event</option>
                        </select>
                        <input type="text" id="bn-text" placeholder="Short message shown inside the Notification Bell dropdown..." class="md:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none">
                        <button type="button" onclick="window.DevBoxAdmin.sendBroadcastAlert()" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-extrabold hover:bg-indigo-600 transition">Push to Bell Now</button>
                    </div>
                    ${broadcasts.length ? `
                        <div class="flex flex-wrap gap-2 pt-1">
                            ${broadcasts.map(b => `<span class="px-2.5 py-1 rounded-lg bg-slate-100 admin-surface text-[11px] font-semibold">${escapeHtml(b.title)} (${escapeHtml(b.date || '')})</span>`).join('')}
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    function bindFeaturesForm() {
        const form = document.getElementById('pro-features-form');
        if (!form) return;
        form.onsubmit = async (e) => {
            e.preventDefault();
            state.data.featuresConfig = {
                currency: {
                    enabled: document.getElementById('fc-cur-en').checked,
                    defaultCurrency: document.getElementById('fc-cur-def').value,
                    bdtRate: Number(document.getElementById('fc-cur-rate').value || 120)
                },
                flashSale: {
                    enabled: document.getElementById('fc-fs-en').checked,
                    title: document.getElementById('fc-fs-title').value.trim(),
                    badgeText: 'FLASH SALE',
                    discountPct: Number(document.getElementById('fc-fs-pct').value || 30),
                    endsAt: document.getElementById('fc-fs-end').value
                },
                bundles: { enabled: document.getElementById('fc-bun-en').checked },
                wallet: { enabled: document.getElementById('fc-wal-en').checked, minTopup: Number(document.getElementById('fc-wal-min').value || 5) },
                referrals: { enabled: document.getElementById('fc-ref-en').checked, commissionPct: Number(document.getElementById('fc-ref-pct').value || 15), minPayout: 5 },
                devTools: { enabled: document.getElementById('fc-dt-en').checked },
                liveDemoModal: { enabled: document.getElementById('fc-ldm-en').checked },
                changelog: { enabled: document.getElementById('fc-chg-en').checked },
                signedDownloads: { enabled: document.getElementById('fc-dl-en').checked, ttlMinutes: Number(document.getElementById('fc-dl-ttl').value || 10) },
                smsAutoVerify: { enabled: document.getElementById('fc-sms-en').checked, toleranceBdt: Number(document.getElementById('fc-sms-tol').value || 5) },
                emailReceipts: { enabled: document.getElementById('fc-eml-en').checked },
                telegramMiniApp: { enabled: document.getElementById('fc-tma-en').checked }
            };
            state.data.engagementConfig = Object.assign({}, state.data.engagementConfig || {}, {
                enableReviews: document.getElementById('fc-rev-en').checked,
                enableCoupons: document.getElementById('fc-cup-en').checked,
                enableWishlist: document.getElementById('fc-wsh-en').checked,
                enableBrokenLinkReport: document.getElementById('fc-brk-en').checked
            });
            state.data.eventsConfig = state.data.eventsConfig || {};
            state.data.eventsConfig.monthlyLeaderboard = Object.assign({}, state.data.eventsConfig.monthlyLeaderboard || {}, {
                enabled: document.getElementById('fc-lb-en').checked
            });
            await persist('All feature toggles & settings saved!', form);
        };
    }

    function openBundleModal(idx = null) {
        const { escapeHtml } = Store;
        state.data.bundles = state.data.bundles || [];
        const existing = idx !== null ? state.data.bundles[idx] : null;
        const b = existing || { id: '', title: '', badge: 'Save 50%', description: '', price: 12, comparePrice: 25, scriptSlugs: [], enabled: true };
        const scripts = (state.data.scripts || []).filter(s => s.status !== 'draft');
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold">${existing ? 'Edit Bundle Pack' : 'Create Combo Bundle Pack'}</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <form id="bundle-form" class="space-y-4 text-sm">
                <div><label class="block text-xs font-bold uppercase mb-1">Bundle Title *</label><input type="text" id="bun-title" required value="${escapeHtml(b.title)}" placeholder="e.g. FinTech & SaaS Starter Pack" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none"></div>
                <div class="grid grid-cols-3 gap-3">
                    <div><label class="block text-xs font-bold uppercase mb-1">Badge</label><input type="text" id="bun-badge" value="${escapeHtml(b.badge)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input"></div>
                    <div><label class="block text-xs font-bold uppercase mb-1">Price ($)</label><input type="number" step="0.01" id="bun-price" required value="${Number(b.price || 10)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input"></div>
                    <div><label class="block text-xs font-bold uppercase mb-1">Compare ($)</label><input type="number" step="0.01" id="bun-cmp" value="${Number(b.comparePrice || 20)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input"></div>
                </div>
                <div><label class="block text-xs font-bold uppercase mb-1">Description</label><textarea id="bun-desc" rows="2" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 admin-input">${escapeHtml(b.description || '')}</textarea></div>
                <div>
                    <label class="block text-xs font-bold uppercase mb-1">Included Scripts (Tick all to include)</label>
                    <div class="max-h-48 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                        ${scripts.map(s => `
                            <label class="flex items-center gap-2 text-xs p-1.5 rounded-lg hover:bg-slate-50 cursor-pointer">
                                <input type="checkbox" class="bun-slug-cb" value="${escapeHtml(s.slug)}" ${(b.scriptSlugs || []).includes(s.slug) ? 'checked' : ''}>
                                <span class="truncate flex-1 font-semibold">${escapeHtml(s.title)}</span>
                                <span class="text-slate-400">$${Number(s.min_donation || 1).toFixed(2)}</span>
                            </label>
                        `).join('')}
                    </div>
                </div>
                <label class="flex items-center gap-2 font-bold"><input type="checkbox" id="bun-en" ${b.enabled !== false ? 'checked' : ''}> Active on Bundles Storefront</label>
                <div class="flex justify-end gap-2"><button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold">Cancel</button><button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold">Save Bundle</button></div>
            </form>
        `);
        document.getElementById('bundle-form').onsubmit = async (e) => {
            e.preventDefault();
            const title = document.getElementById('bun-title').value.trim();
            const slugs = Array.from(document.querySelectorAll('.bun-slug-cb:checked')).map(cb => cb.value);
            if (!slugs.length) return toast('Select at least 1 script for the bundle.', true);
            const item = {
                id: existing?.id || (title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + String(Date.now()).slice(-4)),
                title,
                badge: document.getElementById('bun-badge').value.trim() || 'Bundle',
                price: Number(document.getElementById('bun-price').value || 10),
                comparePrice: Number(document.getElementById('bun-cmp').value || 0),
                description: document.getElementById('bun-desc').value.trim(),
                scriptSlugs: slugs,
                enabled: document.getElementById('bun-en').checked
            };
            if (existing) state.data.bundles[idx] = item;
            else state.data.bundles.unshift(item);
            await persist('Bundle pack saved!', e.target);
            closeModal();
            renderContent();
        };
    }

    function openSmsForwarderModal() {
        const wUrl = ((state.data.telegramNotifyConfig && state.data.telegramNotifyConfig.webhookUrl) || 'https://YOUR-WORKER.workers.dev').replace(/\/+$/, '');
        openModal(`
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-extrabold"><i class="fa-solid fa-mobile-screen-button text-sky-600 mr-1.5"></i> bKash / Nagad SMS Auto-Verify Setup</h3>
                <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div class="space-y-3 text-xs text-slate-600 leading-relaxed">
                <p>Use free Android app <b>MacroDroid</b> or <b>SMS Forwarder</b> on the phone receiving bKash/Nagad SMS:</p>
                <ol class="list-decimal pl-5 space-y-1.5">
                    <li>Trigger: <b>SMS Received</b> (from <code>bKash</code> or <code>NAGAD</code> or <code>16216</code>).</li>
                    <li>Action: <b>HTTP POST Request</b> to:<br><code class="block mt-1 p-2 rounded-lg bg-slate-900 text-emerald-400 select-all">${wUrl}/sms-webhook</code></li>
                    <li>JSON Body:<pre class="mt-1 p-2.5 rounded-lg bg-slate-900 text-slate-100 overflow-x-auto">{ "secret": "devbox_sms_secret_2026", "text": "[sms_message]" }</pre></li>
                </ol>
                <p class="p-3 rounded-xl bg-amber-50 text-amber-800 border border-amber-200"><b>How it matches:</b> Worker extracts <code>TrxID</code> &amp; <code>Tk Amount</code>, finds the matching pending order, verifies BDT >= expected USD×Rate, auto-approves the order, credits referral commission, and sends Telegram + Email confirmation!</p>
            </div>
        `);
    }

    // 9. SETTINGS, FIREBASE PRODUCTION DB, SEO, BRANDING & HYBRID GITHUB SYNC
    function renderSettingsTab() {
        const { escapeHtml } = Store;
        const b = state.data.branding || {};
        const pc = state.data.pageCopy || {};
        const adm = state.data.adminConfig || {};
        const gh = adm.github || {};
        const token = Store.getGitHubToken();
        const fb = state.data.firebaseConfig || {};

        return `
            <div class="space-y-6">
                <!-- Firebase Production DB Configurator -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div class="flex items-center gap-3">
                            <div class="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center text-lg"><i class="fa-solid fa-fire"></i></div>
                            <div>
                                <h3 class="font-extrabold text-base">Firebase Production Database (Cloud Firestore + Auth)</h3>
                                <p class="text-xs admin-muted text-slate-500">Connect your free Firebase Spark project for real multi-user accounts, live task proofs, orders &amp; support chat.</p>
                            </div>
                        </div>
                        <span class="px-3 py-1 rounded-full text-xs font-bold ${Store.isFirebaseMode() ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}">
                            ${Store.isFirebaseMode() ? 'LIVE: Connected' : 'Static JSON Mode'}
                        </span>
                    </div>

                    <form id="firebase-config-form" class="space-y-4 text-sm">
                        <div class="p-3.5 rounded-xl border border-slate-200 admin-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <label class="flex items-center gap-2.5 font-bold cursor-pointer">
                                <input type="checkbox" id="fb-enabled" ${fb.enabled ? 'checked' : ''} class="w-4 h-4 accent-amber-500">
                                <span>Enable Firebase Production Mode</span>
                            </label>
                            <div class="flex flex-wrap gap-2">
                                <button type="button" onclick="window.DevBoxAdmin.openFirestoreRulesModal()" class="px-3 py-1.5 rounded-lg bg-slate-200/70 admin-surface text-xs font-bold hover:bg-slate-200">
                                    <i class="fa-solid fa-shield-halved mr-1"></i> View firestore.rules
                                </button>
                                <button type="button" onclick="window.DevBoxAdmin.seedFirestoreNow()" class="px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-bold hover:bg-amber-600">
                                    <i class="fa-solid fa-cloud-arrow-up mr-1"></i> 1-Click Seed Firestore
                                </button>
                            </div>
                        </div>

                        <div>
                            <div class="flex items-center justify-between mb-1">
                                <label class="block text-xs font-bold uppercase">Quick Paste Firebase Web Snippet (Optional)</label>
                                <button type="button" onclick="window.DevBoxAdmin.parseFirebaseSnippet()" class="text-xs font-bold text-indigo-600 hover:underline">Auto-Fill Fields</button>
                            </div>
                            <textarea id="fb-raw-snippet" rows="3" placeholder="Paste const firebaseConfig = { apiKey: &quot;...&quot;, authDomain: &quot;...&quot;, projectId: &quot;...&quot;, ... };" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input text-xs font-mono outline-none"></textarea>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            <div><label class="block text-xs font-bold uppercase mb-1">API Key</label><input type="text" id="fb-apikey" value="${escapeHtml(fb.apiKey || '')}" placeholder="AIzaSy..." class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none font-mono text-xs"></div>
                            <div><label class="block text-xs font-bold uppercase mb-1">Auth Domain</label><input type="text" id="fb-authdom" value="${escapeHtml(fb.authDomain || '')}" placeholder="your-app.firebaseapp.com" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none font-mono text-xs"></div>
                            <div><label class="block text-xs font-bold uppercase mb-1">Project ID</label><input type="text" id="fb-projid" value="${escapeHtml(fb.projectId || '')}" placeholder="your-app-id" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none font-mono text-xs"></div>
                            <div><label class="block text-xs font-bold uppercase mb-1">Storage Bucket</label><input type="text" id="fb-bucket" value="${escapeHtml(fb.storageBucket || '')}" placeholder="your-app.appspot.com" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none font-mono text-xs"></div>
                            <div><label class="block text-xs font-bold uppercase mb-1">Messaging Sender ID</label><input type="text" id="fb-sender" value="${escapeHtml(fb.messagingSenderId || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none font-mono text-xs"></div>
                            <div><label class="block text-xs font-bold uppercase mb-1">App ID</label><input type="text" id="fb-appid" value="${escapeHtml(fb.appId || '')}" placeholder="1:...:web:..." class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none font-mono text-xs"></div>
                        </div>

                        <div id="fb-status-msg" class="hidden p-3 rounded-xl text-xs font-semibold"></div>

                        <div class="flex flex-wrap items-center gap-3">
                            <button type="submit" class="px-5 py-2.5 rounded-xl bg-amber-500 text-white text-xs font-bold hover:bg-amber-600">Save Firebase Config</button>
                            <span class="text-xs admin-muted text-slate-500">Tip: After saving &amp; seeding, click <strong>Push &amp; Publish to GitHub</strong> below so live Vercel/GitHub visitors connect automatically.</span>
                        </div>
                    </form>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <!-- GitHub Live Sync -->
                <div class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-4 h-fit">
                    <div class="flex items-center gap-3 border-b border-slate-100 pb-3">
                        <div class="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center text-lg"><i class="fa-brands fa-github"></i></div>
                        <div>
                            <h3 class="font-extrabold text-base">Hybrid GitHub Repository Sync</h3>
                            <p class="text-xs admin-muted text-slate-500">Commit <code class="font-mono">data/site-data.json</code> straight to GitHub Pages</p>
                        </div>
                    </div>
                    <form id="github-sync-form" class="space-y-3 text-sm">
                        <div class="grid grid-cols-2 gap-3">
                            <div>
                                <label class="block text-xs font-bold uppercase mb-1">GitHub Username / Org</label>
                                <input type="text" id="gh-owner" value="${escapeHtml(gh.owner || '')}" placeholder="e.g. yourname" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                            </div>
                            <div>
                                <label class="block text-xs font-bold uppercase mb-1">Repository Name</label>
                                <input type="text" id="gh-repo" value="${escapeHtml(gh.repo || 'dev-box')}" placeholder="e.g. dev-box" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                            </div>
                            <div>
                                <label class="block text-xs font-bold uppercase mb-1">Branch</label>
                                <input type="text" id="gh-branch" value="${escapeHtml(gh.branch || 'main')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                            </div>
                            <div>
                                <label class="block text-xs font-bold uppercase mb-1">Data File Path</label>
                                <input type="text" id="gh-path" value="${escapeHtml(gh.filePath || 'data/site-data.json')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                            </div>
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">GitHub Personal Access Token (stored locally only)</label>
                            <input type="password" id="gh-token" value="${escapeHtml(token)}" placeholder="ghp_xxxxxxxxxxxx" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div id="gh-sync-status" class="hidden p-3 rounded-xl text-xs font-semibold"></div>
                        <div class="flex flex-wrap gap-2 pt-1">
                            <button type="submit" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 flex items-center gap-1.5">
                                <i class="fa-solid fa-cloud-arrow-up"></i> Push & Publish to GitHub
                            </button>
                            <button type="button" onclick="window.DevBoxAdmin.exportJson()" class="px-4 py-2.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100">
                                <i class="fa-solid fa-download mr-1"></i> Export JSON
                            </button>
                            <label class="px-4 py-2.5 rounded-xl bg-slate-100 admin-surface text-xs font-bold cursor-pointer">
                                <i class="fa-solid fa-upload mr-1"></i> Import JSON
                                <input type="file" accept=".json,application/json" class="hidden" onchange="window.DevBoxAdmin.importJson(this)">
                            </label>
                            <button type="button" onclick="window.DevBoxAdmin.resetFactory()" class="px-4 py-2.5 rounded-xl bg-red-50 text-red-600 text-xs font-bold hover:bg-red-100">
                                Reset Local Edits
                            </button>
                        </div>
                    </form>
                </div>

                <!-- Branding, SEO Keywords, Icons & Security -->
                <form id="branding-form" class="admin-card bg-white rounded-2xl border border-slate-200 p-6 space-y-3 text-sm">
                    <h3 class="font-extrabold text-base border-b border-slate-100 pb-3">SEO, Logo/Icons, Page Copy & Security</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Site Name</label>
                            <input type="text" id="bf-name" value="${escapeHtml(b.siteName || 'Dev-Box')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Tagline</label>
                            <input type="text" id="bf-tag" value="${escapeHtml(b.tagline || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold uppercase mb-1">Logo URL / Upload</label>
                            <div class="flex gap-2">
                                <input type="text" id="bf-logo" value="${escapeHtml(b.logoUrl || '')}" class="flex-1 px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                                <label class="px-3 py-2 rounded-xl bg-slate-100 admin-surface text-xs font-bold cursor-pointer flex items-center">
                                    Upload <input type="file" accept="image/*" class="hidden" onchange="window.DevBoxAdmin.handleImageUpload(this, 'bf-logo')">
                                </label>
                            </div>
                        </div>
                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold uppercase mb-1">Favicon / Site Icon URL / Upload</label>
                            <div class="flex gap-2">
                                <input type="text" id="bf-fav" value="${escapeHtml(b.faviconUrl || '')}" class="flex-1 px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                                <label class="px-3 py-2 rounded-xl bg-slate-100 admin-surface text-xs font-bold cursor-pointer flex items-center">
                                    Upload <input type="file" accept="image/*" class="hidden" onchange="window.DevBoxAdmin.handleImageUpload(this, 'bf-fav')">
                                </label>
                            </div>
                        </div>
                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold uppercase mb-1">SEO Meta Keywords</label>
                            <input type="text" id="bf-kw" value="${escapeHtml(b.metaKeywords || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold uppercase mb-1">SEO Meta Description</label>
                            <textarea id="bf-desc" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">${escapeHtml(b.metaDescription || '')}</textarea>
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Theme Color</label>
                            <input type="color" id="bf-color" value="${escapeHtml(b.themeColor || '#6366f1')}" class="w-full h-10 p-1 rounded-xl border border-slate-200 admin-input">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Copyright</label>
                            <input type="text" id="bf-copy" value="${escapeHtml(b.copyright || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Telegram URL</label>
                            <input type="text" id="bf-tg" value="${escapeHtml(b.telegramUrl || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">YouTube URL</label>
                            <input type="text" id="bf-yt" value="${escapeHtml(b.youtubeUrl || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Scripts Page Title</label>
                            <input type="text" id="bf-sctitle" value="${escapeHtml(pc.scriptsTitle || 'Explore Scripts')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Auth Tagline</label>
                            <input type="text" id="bf-authtag" value="${escapeHtml(pc.authTagline || 'Professional code marketplace')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Requests Page Title</label>
                            <input type="text" id="bf-reqtitle" value="${escapeHtml(pc.requestsTitle || 'Request a Project')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Requests Subtitle</label>
                            <input type="text" id="bf-reqsub" value="${escapeHtml(pc.requestsSubtitle || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold uppercase mb-1">Footer Bio</label>
                            <textarea id="bf-bio" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">${escapeHtml(b.footerBio || '')}</textarea>
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Admin Email</label>
                            <input type="email" id="bf-admemail" value="${escapeHtml(adm.adminEmail || 'admin@dev-box.com')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase mb-1">Admin Password</label>
                            <input type="text" id="bf-admpass" value="${escapeHtml(adm.adminPassword || 'admin123')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                        </div>
                    </div>
                    <div class="pt-3 border-t border-slate-100 space-y-2">
                        <h4 class="font-extrabold text-xs uppercase text-rose-600 flex items-center gap-1.5"><i class="fa-solid fa-shield-halved"></i> Hard Site Security &amp; Anti-Copy / Anti-Inspect Shield</h4>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="sec-rc" ${(state.data.securityConfig?.disableRightClick !== false) ? 'checked' : ''}> Disable Right-Click Context Menu</label>
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="sec-sel" ${(state.data.securityConfig?.disableTextSelect !== false) ? 'checked' : ''}> Anti-Copy / Disable Text Selection</label>
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="sec-dev" ${(state.data.securityConfig?.blockDevToolsKeys !== false) ? 'checked' : ''}> Block DevTools / View-Source Keys</label>
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="sec-drag" ${(state.data.securityConfig?.disableImageDrag !== false) ? 'checked' : ''}> Disable Image &amp; Link Dragging</label>
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="sec-tamper" ${(state.data.securityConfig?.antiTamperGuard !== false) ? 'checked' : ''}> Anti-Tamper &amp; Frame Protection</label>
                            <label class="flex items-center gap-2 font-semibold text-indigo-700"><input type="checkbox" id="sec-vault" ${(state.data.securityConfig?.protectScriptSecrets !== false) ? 'checked' : ''}> Hide Links &amp; ZIP Passwords in Vault</label>
                            <div class="flex items-center gap-2">
                                <span class="font-semibold">Max Login Tries:</span>
                                <input type="number" min="3" max="15" id="sec-tries" value="${Number(state.data.securityConfig?.adminMaxAttempts || 5)}" class="w-16 px-2 py-1 rounded-lg border border-slate-200 admin-input text-xs">
                            </div>
                        </div>
                        <button type="button" onclick="window.DevBoxAdmin.migrateSecretsToVault()" class="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-100">
                            <i class="fa-solid fa-vault mr-1"></i> Migrate All Script Secrets to Firestore Vault Now
                        </button>
                    </div>

                    <div class="pt-3 border-t border-slate-100 space-y-2">
                        <h4 class="font-extrabold text-xs uppercase text-indigo-600 flex items-center gap-1.5"><i class="fa-solid fa-sliders"></i> Conversion &amp; Engagement Controls</h4>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="eng-coupons" ${(state.data.engagementConfig?.enableCoupons !== false) ? 'checked' : ''}> Enable Promo Coupons on Checkout</label>
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="eng-reviews" ${(state.data.engagementConfig?.enableReviews !== false) ? 'checked' : ''}> Enable Ratings &amp; Reviews</label>
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="eng-auto-rev" ${(state.data.engagementConfig?.autoApproveReviews !== false) ? 'checked' : ''}> Auto-Approve Submitted Reviews</label>
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="eng-buy-rev" ${(state.data.engagementConfig?.requireApprovedOrderForReview) ? 'checked' : ''}> Only Verified Buyers Can Review</label>
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="eng-broken" ${(state.data.engagementConfig?.enableBrokenLinkReport !== false) ? 'checked' : ''}> Enable Broken Link Reporting</label>
                            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="eng-wish" ${(state.data.engagementConfig?.enableWishlist !== false) ? 'checked' : ''}> Enable Wishlist / Bookmarks</label>
                        </div>
                    </div>

                    <div class="pt-3 border-t border-slate-100 space-y-2.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h4 class="font-extrabold text-xs uppercase text-sky-600 flex items-center gap-1.5"><i class="fa-brands fa-telegram"></i> Instant Admin Telegram Bot Alerts</h4>
                            <button type="button" onclick="window.DevBoxAdmin.openTelegramWorkerModal()" class="px-2.5 py-1 rounded-lg bg-sky-100 text-sky-700 text-[11px] font-bold hover:bg-sky-200 transition">
                                <i class="fa-solid fa-book-open mr-1"></i> Worker Setup Guide &amp; Code
                            </button>
                        </div>
                        <label class="flex items-center gap-2 text-xs font-bold"><input type="checkbox" id="tg-en" ${(state.data.telegramNotifyConfig?.enabled) ? 'checked' : ''}> Enable Instant Telegram Notifications</label>
                        <div class="space-y-2 text-xs">
                            <div>
                                <label class="block text-[10px] font-bold uppercase mb-1">Cloudflare Worker Webhook URL (Keeps Bot Token &amp; Chat ID 100% Hidden)</label>
                                <input type="url" id="tg-webhook" value="${escapeHtml(state.data.telegramNotifyConfig?.webhookUrl || '')}" placeholder="https://devbox-alerts.yourname.workers.dev" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none font-mono">
                                <p class="text-[10px] admin-muted text-slate-400 mt-1">Paste your deployed Cloudflare Worker URL here. Click <strong>Worker Setup Guide &amp; Code</strong> above for 1-minute setup.</p>
                            </div>
                            <details class="rounded-xl border border-slate-200 admin-surface p-2.5">
                                <summary class="cursor-pointer text-[11px] font-bold text-slate-500">Optional: Node.js Hybrid Server Fallback (leave blank if using Worker URL)</summary>
                                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                                    <div>
                                        <label class="block text-[10px] font-bold uppercase mb-1">Bot Token (Node Server Only)</label>
                                        <input type="password" id="tg-token" value="${escapeHtml(state.data.telegramNotifyConfig?.botToken || '')}" placeholder="123456:ABC-DEF..." class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                                    </div>
                                    <div>
                                        <label class="block text-[10px] font-bold uppercase mb-1">Admin Chat ID (Node Server Only)</label>
                                        <input type="text" id="tg-chat" value="${escapeHtml(state.data.telegramNotifyConfig?.chatId || '')}" placeholder="e.g. 581294021" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                                    </div>
                                </div>
                            </details>
                        </div>
                        <div class="flex flex-wrap gap-3 text-xs pt-1">
                            <label class="flex items-center gap-1.5 font-semibold"><input type="checkbox" id="tg-ord" ${(state.data.telegramNotifyConfig?.onOrder !== false) ? 'checked' : ''}> Orders/VIP (with Approve Buttons + Photo)</label>
                            <label class="flex items-center gap-1.5 font-semibold"><input type="checkbox" id="tg-chat-ev" ${(state.data.telegramNotifyConfig?.onChat !== false) ? 'checked' : ''}> Support Chat (Reply Enabled)</label>
                            <label class="flex items-center gap-1.5 font-semibold"><input type="checkbox" id="tg-brk" ${(state.data.telegramNotifyConfig?.onBrokenLink !== false) ? 'checked' : ''}> Broken Links</label>
                            <label class="flex items-center gap-1.5 font-semibold"><input type="checkbox" id="tg-sub" ${(state.data.telegramNotifyConfig?.onScriptSubmit !== false) ? 'checked' : ''}> User Scripts</label>
                            <label class="flex items-center gap-1.5 font-semibold"><input type="checkbox" id="tg-chan" ${(state.data.telegramNotifyConfig?.onChannelPost !== false) ? 'checked' : ''}> Auto-Post New Releases to Channel</label>
                        </div>
                        <div class="flex flex-wrap gap-2">
                            <button type="button" onclick="window.DevBoxAdmin.testTelegramAlert()" class="px-3.5 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 text-xs font-bold hover:bg-sky-100">
                                <i class="fa-brands fa-telegram mr-1"></i> Send Test Alert
                            </button>
                            <button type="button" onclick="window.DevBoxAdmin.activateTelegramWebhook()" class="px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold hover:bg-indigo-100">
                                <i class="fa-solid fa-plug-circle-check mr-1"></i> Activate Bot Webhook (1-Click)
                            </button>
                            <button type="button" onclick="window.DevBoxAdmin.sendDailyTelegramReport()" class="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold hover:bg-emerald-100">
                                <i class="fa-solid fa-chart-column mr-1"></i> Send Daily Report Now
                            </button>
                        </div>
                    </div>

                    <div class="pt-3 border-t border-slate-100 space-y-2">
                        <h4 class="font-extrabold text-xs uppercase text-emerald-600 flex items-center gap-1.5"><i class="fa-solid fa-sitemap"></i> Google SEO, JSON-LD &amp; Sitemap / Robots Control</h4>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            <div>
                                <label class="block text-[10px] font-bold uppercase mb-1">Canonical Base URL</label>
                                <input type="url" id="seo-base" value="${escapeHtml(state.data.seoConfig?.canonicalBaseUrl || 'https://dev.adbox.pro.bd')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 admin-input outline-none">
                            </div>
                            <div class="flex flex-col justify-end gap-1.5">
                                <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="seo-jsonld" ${(state.data.seoConfig?.enableJsonLd !== false) ? 'checked' : ''}> Enable Google Schema Markup (JSON-LD)</label>
                                <label class="flex items-center gap-2 font-semibold"><input type="checkbox" id="seo-pwa" ${(state.data.seoConfig?.pwaEnabled !== false) ? 'checked' : ''}> Enable Offline PWA Cache</label>
                            </div>
                        </div>
                        <button type="button" onclick="window.DevBoxAdmin.rebuildSeoFiles()" class="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold hover:bg-emerald-100">
                            <i class="fa-solid fa-arrows-rotate mr-1"></i> Regenerate &amp; Push sitemap.xml + robots.txt
                        </button>
                    </div>

                    <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">Save SEO, Branding &amp; Security</button>
                </form>
                </div>
            </div>
        `;
    }

    function bindSettingsForms() {
        const fbForm = document.getElementById('firebase-config-form');
        if (fbForm) {
            fbForm.onsubmit = async function (e) {
                e.preventDefault();
                const cfg = {
                    enabled: document.getElementById('fb-enabled').checked,
                    apiKey: document.getElementById('fb-apikey').value.trim(),
                    authDomain: document.getElementById('fb-authdom').value.trim(),
                    projectId: document.getElementById('fb-projid').value.trim(),
                    storageBucket: document.getElementById('fb-bucket').value.trim(),
                    messagingSenderId: document.getElementById('fb-sender').value.trim(),
                    appId: document.getElementById('fb-appid').value.trim()
                };
                state.data.firebaseConfig = cfg;
                if (window.DevBoxFirebase) {
                    window.DevBoxFirebase.setLocalConfigOverride(cfg);
                }
                await persist('Firebase config saved!', fbForm);
                if (cfg.enabled && cfg.apiKey && cfg.projectId && window.DevBoxFirebase) {
                    try {
                        await window.DevBoxFirebase.init(cfg);
                        const st = document.getElementById('fb-status-msg');
                        st.className = 'p-3 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700';
                        st.textContent = `Connected to Firebase project "${cfg.projectId}". Now sign in or click "1-Click Seed Firestore" to upload initial data.`;
                        st.classList.remove('hidden');
                    } catch (err) {
                        const st = document.getElementById('fb-status-msg');
                        st.className = 'p-3 rounded-xl text-xs font-semibold bg-red-50 text-red-700';
                        st.textContent = err.message;
                        st.classList.remove('hidden');
                    }
                }
            };
        }

        const ghForm = document.getElementById('github-sync-form');
        if (ghForm) {
            ghForm.onsubmit = async function (e) {
                e.preventDefault();
                const owner = document.getElementById('gh-owner').value.trim();
                const repo = document.getElementById('gh-repo').value.trim();
                const branch = document.getElementById('gh-branch').value.trim() || 'main';
                const filePath = document.getElementById('gh-path').value.trim() || 'data/site-data.json';
                const token = document.getElementById('gh-token').value.trim();
                const statusEl = document.getElementById('gh-sync-status');

                state.data.adminConfig = state.data.adminConfig || {};
                state.data.adminConfig.github = { owner, repo, branch, filePath };
                Store.setGitHubToken(token);
                await Store.saveData(state.data);

                statusEl.className = 'p-3 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-700';
                statusEl.textContent = 'Publishing site-data.json to GitHub...';
                statusEl.classList.remove('hidden');

                try {
                    await Store.pushToGitHub({ token, owner, repo, branch, filePath, data: state.data });
                    statusEl.className = 'p-3 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700';
                    statusEl.textContent = `Published to ${owner}/${repo}@${branch}! GitHub Pages will update shortly.`;
                    updateHybridPill();
                    toast('Published to GitHub!');
                } catch (err) {
                    statusEl.className = 'p-3 rounded-xl text-xs font-semibold bg-red-50 text-red-700';
                    statusEl.textContent = err.message;
                }
            };
        }

        const bForm = document.getElementById('branding-form');
        if (bForm) {
            bForm.onsubmit = async function (e) {
                e.preventDefault();
                state.data.branding.siteName = document.getElementById('bf-name').value.trim();
                state.data.branding.tagline = document.getElementById('bf-tag').value.trim();
                state.data.branding.logoUrl = document.getElementById('bf-logo').value.trim();
                state.data.branding.faviconUrl = document.getElementById('bf-fav').value.trim();
                state.data.branding.metaKeywords = document.getElementById('bf-kw').value.trim();
                state.data.branding.metaDescription = document.getElementById('bf-desc').value.trim();
                state.data.branding.themeColor = document.getElementById('bf-color').value;
                state.data.branding.telegramUrl = document.getElementById('bf-tg').value.trim();
                state.data.branding.youtubeUrl = document.getElementById('bf-yt').value.trim();
                state.data.branding.copyright = document.getElementById('bf-copy').value.trim();
                state.data.branding.footerBio = document.getElementById('bf-bio').value.trim();
                state.data.pageCopy = state.data.pageCopy || {};
                state.data.pageCopy.scriptsTitle = document.getElementById('bf-sctitle').value.trim();
                state.data.pageCopy.authTagline = document.getElementById('bf-authtag').value.trim();
                state.data.pageCopy.requestsTitle = document.getElementById('bf-reqtitle').value.trim();
                state.data.pageCopy.requestsSubtitle = document.getElementById('bf-reqsub').value.trim();
                state.data.adminConfig.adminEmail = document.getElementById('bf-admemail').value.trim();
                state.data.adminConfig.adminPassword = document.getElementById('bf-admpass').value;
                state.data.securityConfig = {
                    disableRightClick: document.getElementById('sec-rc')?.checked !== false,
                    disableTextSelect: document.getElementById('sec-sel')?.checked !== false,
                    blockDevToolsKeys: document.getElementById('sec-dev')?.checked !== false,
                    disableImageDrag: document.getElementById('sec-drag')?.checked !== false,
                    antiTamperGuard: document.getElementById('sec-tamper')?.checked !== false,
                    protectScriptSecrets: document.getElementById('sec-vault')?.checked !== false,
                    adminMaxAttempts: Math.max(3, parseInt(document.getElementById('sec-tries')?.value || '5', 10) || 5)
                };
                state.data.engagementConfig = {
                    enableCoupons: document.getElementById('eng-coupons')?.checked !== false,
                    enableReviews: document.getElementById('eng-reviews')?.checked !== false,
                    autoApproveReviews: document.getElementById('eng-auto-rev')?.checked !== false,
                    requireApprovedOrderForReview: !!document.getElementById('eng-buy-rev')?.checked,
                    enableBrokenLinkReport: document.getElementById('eng-broken')?.checked !== false,
                    enableWishlist: document.getElementById('eng-wish')?.checked !== false
                };
                state.data.telegramNotifyConfig = {
                    enabled: !!document.getElementById('tg-en')?.checked,
                    webhookUrl: document.getElementById('tg-webhook')?.value.trim() || '',
                    botToken: document.getElementById('tg-token')?.value.trim() || '',
                    chatId: document.getElementById('tg-chat')?.value.trim() || '',
                    onOrder: document.getElementById('tg-ord')?.checked !== false,
                    onChat: document.getElementById('tg-chat-ev')?.checked !== false,
                    onBrokenLink: document.getElementById('tg-brk')?.checked !== false,
                    onScriptSubmit: document.getElementById('tg-sub')?.checked !== false,
                    onChannelPost: document.getElementById('tg-chan')?.checked !== false,
                    onNewUser: false
                };
                state.data.seoConfig = {
                    canonicalBaseUrl: (document.getElementById('seo-base')?.value.trim() || 'https://dev.adbox.pro.bd').replace(/\/+$/, ''),
                    enableJsonLd: document.getElementById('seo-jsonld')?.checked !== false,
                    robotsPolicy: 'index,follow',
                    ogImageFallback: 'assets/uploads/branding/dev-box-logo.png',
                    pwaEnabled: document.getElementById('seo-pwa')?.checked !== false
                };
                document.getElementById('sidebar-brand-name').textContent = state.data.branding.siteName;
                await persist('SEO, Engagement, Telegram Alerts & Security saved!', bForm);
            };
        }
    }

    // Boot
    async function init() {
        applyTheme();
        await Store.checkHybridServer();
        state.data = await Store.loadData();
        updateHybridPill();

        const isFb = Store.isFirebaseMode();
        const curUser = Store.getCurrentUser();
        let isAuthed = false;
        if (isFb) {
            if (curUser && curUser.role === 'admin' && window.DevBoxFirebase && typeof window.DevBoxFirebase.verifyLiveAdmin === 'function') {
                isAuthed = await window.DevBoxFirebase.verifyLiveAdmin();
                if (!isAuthed) {
                    Store.setCurrentUser(null);
                    sessionStorage.removeItem(ADMIN_SESSION_KEY);
                }
            }
        } else {
            isAuthed = (sessionStorage.getItem(ADMIN_SESSION_KEY) === 'true' || curUser?.role === 'admin');
        }

        if (!isAuthed) {
            document.getElementById('admin-login-gate').classList.remove('hidden');
            const demoBox = document.getElementById('admin-demo-box');
            const demoText = document.getElementById('admin-demo-text');
            const demoBtn = document.getElementById('demo-admin-btn');
            if (!isFb && demoBox && demoBtn) {
                const admEm = state.data.adminConfig?.adminEmail || 'admin@dev-box.com';
                const admPw = state.data.adminConfig?.adminPassword || 'admin123';
                if (demoText) {
                    demoText.innerHTML = `<p class="font-bold text-slate-800">Static Mode Admin:</p><p>Email: <code class="font-mono text-indigo-600">${Store.escapeHtml(admEm)}</code> • Pass: <code class="font-mono text-indigo-600">${Store.escapeHtml(admPw)}</code></p>`;
                }
                demoBox.classList.remove('hidden');
                demoBtn.onclick = () => {
                    document.getElementById('adm-email').value = admEm;
                    document.getElementById('adm-pass').value = admPw;
                };
            }
            const LOCK_KEY = 'devbox_adm_lock';
            document.getElementById('admin-login-form').onsubmit = async (e) => {
                e.preventDefault();
                const em = document.getElementById('adm-email').value.trim().toLowerCase();
                const pw = document.getElementById('adm-pass').value;
                const err = document.getElementById('admin-auth-err');
                err.classList.add('hidden');

                const maxTries = Number(state.data.securityConfig?.adminMaxAttempts || 5);
                let lockState = {};
                try { lockState = JSON.parse(localStorage.getItem(LOCK_KEY) || '{}'); } catch (_) {}
                if (lockState.until && Date.now() < lockState.until) {
                    const secLeft = Math.ceil((lockState.until - Date.now()) / 1000);
                    err.textContent = `Too many failed attempts. Login locked for ${secLeft}s.`;
                    err.classList.remove('hidden');
                    return;
                }
                const recordFailure = () => {
                    const fails = (lockState.fails || 0) + 1;
                    if (fails >= maxTries) {
                        lockState = { fails: 0, until: Date.now() + 60000 };
                    } else {
                        lockState = { fails, until: 0 };
                    }
                    try { localStorage.setItem(LOCK_KEY, JSON.stringify(lockState)); } catch (_) {}
                };

                if (isFb && window.DevBoxFirebase) {
                    try {
                        const profile = await window.DevBoxFirebase.loginWithUsernameOrEmail(em, pw);
                        if (profile.role !== 'admin') {
                            recordFailure();
                            await window.DevBoxFirebase.logoutUser().catch(() => {});
                            err.textContent = 'Access denied: this Firebase account does not have role "admin" in users/{uid}.';
                            err.classList.remove('hidden');
                            return;
                        }
                        localStorage.removeItem(LOCK_KEY);
                        Store.setCurrentUser(profile);
                        sessionStorage.setItem(ADMIN_SESSION_KEY, 'true');
                        state.data = await Store.loadData(true);
                        updateHybridPill();
                        document.getElementById('admin-login-gate').classList.add('hidden');
                        document.getElementById('admin-shell').classList.remove('hidden');
                        document.getElementById('sidebar-brand-name').textContent = state.data.branding?.siteName || 'Dev-Box';
                        applySidebarCollapse();
                        renderContent();
                        maybeAutoCollectOnOpen();
                    } catch (ex) {
                        recordFailure();
                        err.textContent = ex.message || 'Firebase Admin login failed.';
                        err.classList.remove('hidden');
                    }
                    return;
                }

                const cfg = state.data.adminConfig || {};
                if ((em === (cfg.adminEmail || 'admin@dev-box.com').toLowerCase() || em === 'admin') && pw === (cfg.adminPassword || 'admin123')) {
                    localStorage.removeItem(LOCK_KEY);
                    sessionStorage.setItem(ADMIN_SESSION_KEY, 'true');
                    document.getElementById('admin-login-gate').classList.add('hidden');
                    document.getElementById('admin-shell').classList.remove('hidden');
                    document.getElementById('sidebar-brand-name').textContent = state.data.branding?.siteName || 'Dev-Box';
                    applySidebarCollapse();
                    renderContent();
                    maybeAutoCollectOnOpen();
                } else {
                    recordFailure();
                    err.textContent = 'Invalid admin email or password.';
                    err.classList.remove('hidden');
                }
            };
            return;
        }

        document.getElementById('admin-shell').classList.remove('hidden');
        document.getElementById('sidebar-brand-name').textContent = state.data.branding?.siteName || 'Dev-Box';
        applySidebarCollapse();
        renderContent();
        maybeAutoCollectOnOpen();
    }

    window.DevBoxAdmin = {
        switchTab,
        toggleSidebar,
        toggleSidebarCollapse,
        toggleTheme,
        closeModal,
        openScriptModal,
        handleImageUpload,
        openCategoryModal,
        openMenuModal,
        openGatewayModal,
        applyGatewayPreset,
        generateGatewayGuideFromSteps,
        updateGuidePreview,
        openTaskModal,
        openVideoStepModal,
        deleteVideoStep: async (idx) => {
            state.data.videoTaskSteps.splice(idx, 1);
            await persist('Task step deleted!');
            renderContent();
        },
        setOrderStatus: async (orderId, status) => {
            try {
                await Store.setOrderStatus(orderId, status, state.data);
                updateHybridPill();
                showSaveBanner(`Order marked as ${status}!`, true, Store.isFirebaseMode() ? 'Synced to Cloud Firestore' : 'Saved');
                toast(`Order marked as ${status}!`);
            } catch (e) {
                showSaveBanner(`Order update failed: ${e.message}`, false);
                toast(`Order update failed: ${e.message}`, true);
            }
            renderContent();
        },
        viewOrderProof: (orderId) => {
            const { escapeHtml } = Store;
            const order = (state.data.unlockLogs || []).find(l => Number(l.id) === Number(orderId));
            if (!order) return;
            const proofsHtml = (order.proofs || []).map(p => `
                <div class="p-3 rounded-xl border border-slate-200 admin-surface space-y-2">
                    <p class="text-xs font-bold">${escapeHtml(p.step || 'Proof')} — <span class="font-mono text-slate-500">${escapeHtml(p.file || '')}</span></p>
                    ${p.previewDataUrl ? `<img src="${escapeHtml(p.previewDataUrl)}" class="w-full max-h-64 object-contain rounded-lg border border-slate-200 bg-slate-50">` : '<p class="text-xs text-slate-400">No image preview stored.</p>'}
                </div>
            `).join('');
            openModal(`
                <div class="flex items-center justify-between mb-4">
                    <h3 class="text-lg font-extrabold">Submission Proof — ${escapeHtml(order.username)}</h3>
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="space-y-3 text-sm max-h-[65vh] overflow-y-auto">
                    <p class="text-xs"><strong>Script:</strong> ${escapeHtml(order.scriptTitle)}</p>
                    <p class="text-xs"><strong>Method:</strong> ${escapeHtml(order.method)} ${order.transactionId ? `| <strong>TX ID:</strong> <code class="font-mono">${escapeHtml(order.transactionId)}</code>` : ''}</p>
                    ${proofsHtml || '<p class="text-xs text-slate-400">No uploaded screenshots.</p>'}
                </div>
                <div class="flex justify-end gap-2 mt-4 pt-3 border-t border-slate-100">
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Close</button>
                    <button type="button" onclick="window.DevBoxAdmin.closeModal(); window.DevBoxAdmin.setOrderStatus(${order.id}, 'approved')" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Approve</button>
                </div>
            `);
        },
        openDeliverOrderModal: (orderId) => {
            const { escapeHtml } = Store;
            const order = (state.data.unlockLogs || []).find(l => Number(l.id) === Number(orderId));
            if (!order) return;
            const linkedScript = (state.data.scripts || []).find(s => s.slug === order.scriptSlug);
            const curUrl = order.deliveryUrl || (linkedScript && linkedScript.download_url && linkedScript.download_url !== '#' ? linkedScript.download_url : '');
            const curPass = order.zipPassword || (linkedScript && linkedScript.zip_password) || 'dev-box-open-source';
            openModal(`
                <div class="flex items-center justify-between mb-4">
                    <h3 class="text-lg font-extrabold">Manual Delivery — ${escapeHtml(order.username)}</h3>
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <form id="deliver-order-form" class="space-y-4 text-sm">
                    <div class="p-3 rounded-xl bg-slate-50 admin-surface border border-slate-200 text-xs space-y-1">
                        <p><strong>Script:</strong> ${escapeHtml(order.scriptTitle)}</p>
                        <p><strong>Method:</strong> ${escapeHtml(order.method)} ${order.transactionId ? `| <strong>TX:</strong> ${escapeHtml(order.transactionId)}` : ''}</p>
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Delivery Download URL (Drive / Mega / Direct ZIP) *</label>
                        <input type="url" id="df-url" required value="${escapeHtml(curUrl)}" placeholder="https://drive.google.com/..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none font-mono text-xs">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">ZIP Password</label>
                        <input type="text" id="df-pass" value="${escapeHtml(curPass)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none font-mono text-xs">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase mb-1">Delivery Note to User (Optional)</label>
                        <input type="text" id="df-note" value="${escapeHtml(order.deliveryNote || '')}" placeholder="e.g. Uploaded v2.1 package. Contact support if any issue." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 admin-input outline-none text-xs">
                    </div>
                    <label class="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input type="checkbox" id="df-sync-script" class="w-4 h-4 accent-indigo-600">
                        <span>Also save this Download URL permanently to the script (for future orders)</span>
                    </label>
                    <div class="flex justify-end gap-2 pt-2">
                        <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Cancel</button>
                        <button type="submit" class="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"><i class="fa-solid fa-paper-plane mr-1"></i> Approve & Deliver Now</button>
                    </div>
                </form>
            `);
            document.getElementById('deliver-order-form').onsubmit = async (e) => {
                e.preventDefault();
                const btn = setFormSubmitting(e.target);
                const deliveryUrl = document.getElementById('df-url').value.trim();
                const zipPassword = document.getElementById('df-pass').value.trim();
                const deliveryNote = document.getElementById('df-note').value.trim();
                const alsoUpdateScript = document.getElementById('df-sync-script').checked;
                try {
                    await Store.setOrderStatus(order.id, 'approved', state.data, {
                        deliveryUrl,
                        zipPassword,
                        deliveryNote,
                        alsoUpdateScript
                    });
                    updateHybridPill();
                    closeModal();
                    showSaveBanner(`Delivered "${order.scriptTitle}" to ${order.username}!`, true, Store.isFirebaseMode() ? 'Synced to Cloud Firestore' : 'Saved');
                    toast('Order approved & delivered!', false);
                    renderContent();
                } catch (err) {
                    if (btn) { btn.disabled = false; btn.innerHTML = 'Approve & Deliver Now'; }
                    showSaveBanner('Delivery failed: ' + err.message, false);
                    toast('Delivery failed: ' + err.message, true);
                }
            };
        },
        parseFirebaseSnippet: () => {
            const raw = document.getElementById('fb-raw-snippet')?.value || '';
            const keys = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
            const map = {
                apiKey: 'fb-apikey',
                authDomain: 'fb-authdom',
                projectId: 'fb-projid',
                storageBucket: 'fb-bucket',
                messagingSenderId: 'fb-sender',
                appId: 'fb-appid'
            };
            let found = 0;
            keys.forEach(k => {
                const m = raw.match(new RegExp(k + '\\s*:\\s*["\']([^"\']+)["\']'));
                if (m && document.getElementById(map[k])) {
                    document.getElementById(map[k]).value = m[1].trim();
                    found++;
                }
            });
            toast(found ? `Parsed ${found} Firebase fields!` : 'Could not find Firebase keys in snippet.');
        },
        openTelegramWorkerModal: async () => {
            let workerCode = '';
            try {
                const res = await fetch('./cloudflare-worker/telegram-pro-worker.js?t=' + Date.now());
                if (res.ok) workerCode = await res.text();
            } catch {}
            if (!workerCode) workerCode = 'See cloudflare-worker/telegram-pro-worker.js in your repository.';
            openModal(`
                <div class="flex items-center justify-between mb-3">
                    <h3 class="text-lg font-extrabold flex items-center gap-2"><i class="fa-brands fa-telegram text-sky-500"></i> All-in-One Pro Telegram Worker Setup</h3>
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="p-3 rounded-xl bg-sky-50 border border-sky-200 text-[11px] text-sky-900 mb-3 space-y-1">
                    <p class="font-extrabold">Includes ALL 6 Pro Automations:</p>
                    <p>✅ 1-Click Order Approve/Reject • 📸 Payment Screenshots • 💬 Direct Chat Reply • 📢 Auto Channel Post • 📊 Daily Cron Report • 🤖 /latest /vip /search Commands</p>
                </div>
                <ol class="text-xs text-slate-600 space-y-1.5 list-decimal pl-4 mb-3">
                    <li><a href="https://dash.cloudflare.com" target="_blank" rel="noopener" class="text-indigo-600 font-bold underline">dash.cloudflare.com</a> → <strong>Workers &amp; Pages → Create Worker</strong>-এ গিয়ে নিচের সম্পূর্ণ কোডটি পেস্ট করুন।</li>
                    <li>কোডের ওপরে <code>CONFIG</code> অংশে আপনার <code>BOT_TOKEN</code>, <code>ADMIN_CHAT_ID</code>, <code>CHANNEL_ID</code> (ঐচ্ছিক), <code>FIREBASE_API_KEY</code> ও <code>ADMIN_PASSWORD</code> বসিয়ে <strong>Deploy</strong> দিন।</li>
                    <li>Worker লিংকটি (<code>https://....workers.dev</code>) Admin-এর <strong>Cloudflare Worker Webhook URL</strong> বক্সে বসিয়ে <strong>Save</strong> দিন।</li>
                    <li>এরপর <strong>Activate Bot Webhook (1-Click)</strong> বাটনে ক্লিক করুন—ব্যস! সব বাটন ও চ্যাট রিপ্লাই চালু হয়ে যাবে।</li>
                    <li><em>(ডেইলি রিপোর্টের জন্য Cloudflare Worker → Triggers → Cron Triggers-এ <code>0 16 * * *</code> যোগ করুন)</em></li>
                </ol>
                <pre id="tg-worker-code-pre" class="p-3 rounded-xl bg-slate-900 text-sky-300 text-[11px] font-mono overflow-x-auto max-h-64">${Store.escapeHtml(workerCode)}</pre>
                <div class="flex justify-end gap-2 mt-4">
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Close</button>
                    <button type="button" onclick="navigator.clipboard.writeText(document.getElementById('tg-worker-code-pre').textContent); window.DevBoxAdmin.closeModal();" class="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold">Copy Pro Worker Code</button>
                </div>
            `);
        },
        activateTelegramWebhook: async () => {
            const raw = (document.getElementById('tg-webhook')?.value || state.data.telegramNotifyConfig?.webhookUrl || '').trim().replace(/\/+$/, '');
            if (!raw) return toast('Paste your Cloudflare Worker URL first!', true);
            try {
                const res = await fetch(raw + '/setup-webhook');
                const out = await res.json().catch(() => ({}));
                if (res.ok && out.ok) {
                    toast('Telegram Bot Webhook activated! Approve buttons, Chat Reply & /commands are now LIVE.');
                } else {
                    toast('Webhook setup failed: check BOT_TOKEN in Worker.', true);
                }
            } catch (e) {
                toast('Could not reach Worker /setup-webhook: ' + e.message, true);
            }
        },
        sendDailyTelegramReport: async () => {
            const raw = (document.getElementById('tg-webhook')?.value || state.data.telegramNotifyConfig?.webhookUrl || '').trim();
            if (!raw) return toast('Paste your Cloudflare Worker URL first!', true);
            try {
                const res = await fetch(raw, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'daily_report' })
                });
                const out = await res.json().catch(() => ({}));
                toast(res.ok && out.ok ? 'Daily summary report sent to your Telegram!' : 'Failed: check FIREBASE_API_KEY & ADMIN_PASSWORD in Worker.', !(res.ok && out.ok));
            } catch (e) {
                toast('Worker error: ' + e.message, true);
            }
        },
        postScriptToTg: async (id) => {
            const s = (state.data.scripts || []).find(x => Number(x.id) === Number(id));
            if (!s) return;
            const ok = await Store.postToTelegramChannel(state.data, {
                title: s.title,
                category: s.category_name,
                price: s.min_donation,
                freeViaTasks: s.free_via_tasks,
                description: s.description,
                thumbnailUrl: s.thumbnail,
                url: `${(state.data.seoConfig?.canonicalBaseUrl || 'https://dev.adbox.pro.bd').replace(/\/+$/, '')}/script.html?slug=${encodeURIComponent(s.slug)}`
            });
            toast(ok ? `Posted "${s.title}" to Telegram Channel!` : 'Enable Telegram Alerts & set Worker URL first.', !ok);
        },
        openFirestoreRulesModal: async () => {
            let rulesText = '';
            try {
                const res = await fetch('./firestore.rules?t=' + Date.now());
                if (res.ok) rulesText = await res.text();
            } catch {}
            if (!rulesText) rulesText = 'See firestore.rules in the root of your repository.';
            openModal(`
                <div class="flex items-center justify-between mb-3">
                    <h3 class="text-lg font-extrabold">Production Firestore Security Rules</h3>
                    <button type="button" onclick="window.DevBoxAdmin.closeModal()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <p class="text-xs text-slate-500 mb-3">Paste these rules into <strong>Firebase Console → Firestore Database → Rules</strong> and click Publish.</p>
                <pre class="p-3 rounded-xl bg-slate-900 text-emerald-300 text-[11px] font-mono overflow-x-auto max-h-72">${Store.escapeHtml(rulesText)}</pre>
                <div class="flex justify-end gap-2 mt-4">
                    <button type="button" onclick="navigator.clipboard.writeText(document.querySelector('#admin-modal-card pre').textContent); window.DevBoxAdmin.closeModal();" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Copy Rules & Close</button>
                </div>
            `);
        },
        seedFirestoreNow: async () => {
            const cfg = {
                enabled: document.getElementById('fb-enabled')?.checked ?? state.data.firebaseConfig?.enabled ?? true,
                apiKey: (document.getElementById('fb-apikey')?.value || state.data.firebaseConfig?.apiKey || '').trim(),
                authDomain: (document.getElementById('fb-authdom')?.value || state.data.firebaseConfig?.authDomain || '').trim(),
                projectId: (document.getElementById('fb-projid')?.value || state.data.firebaseConfig?.projectId || '').trim(),
                storageBucket: (document.getElementById('fb-bucket')?.value || state.data.firebaseConfig?.storageBucket || '').trim(),
                messagingSenderId: (document.getElementById('fb-sender')?.value || state.data.firebaseConfig?.messagingSenderId || '').trim(),
                appId: (document.getElementById('fb-appid')?.value || state.data.firebaseConfig?.appId || '').trim()
            };
            const st = document.getElementById('fb-status-msg');
            if (!cfg.apiKey || !cfg.projectId) {
                if (st) {
                    st.className = 'p-3 rounded-xl text-xs font-semibold bg-red-50 text-red-700';
                    st.textContent = 'Enter your Firebase API Key and Project ID first.';
                    st.classList.remove('hidden');
                }
                return;
            }
            cfg.enabled = true;
            state.data.firebaseConfig = cfg;
            if (window.DevBoxFirebase) window.DevBoxFirebase.setLocalConfigOverride(cfg);
            if (st) {
                st.className = 'p-3 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-700';
                st.textContent = 'Connecting & seeding 69 scripts, 19 requests, and config to Firestore...';
                st.classList.remove('hidden');
            }
            try {
                const { auth, db } = await window.DevBoxFirebase.init(cfg);
                // Ensure signed-in admin user exists in Firebase Auth or ask user to create/sign-in
                if (!auth.currentUser) {
                    const adminEmail = state.data.adminConfig?.adminEmail || 'admin@dev-box.com';
                    const email = prompt('Sign in or create your Firebase Admin account first.\nEnter Admin Email:', adminEmail);
                    if (!email) return;
                    const password = prompt('Enter Firebase Admin Password (min 6 chars):');
                    if (!password) return;
                    try {
                        await auth.signInWithEmailAndPassword(email.trim(), password);
                    } catch {
                        const cred = await auth.createUserWithEmailAndPassword(email.trim(), password);
                        await db.collection('users').doc(cred.user.uid).set({
                            uid: cred.user.uid,
                            id: cred.user.uid,
                            username: 'admin',
                            email: email.trim(),
                            role: 'admin',
                            status: 'active',
                            joined: Store.formatDate(new Date())
                        });
                    }
                }
                if (auth.currentUser) {
                    await db.collection('users').doc(auth.currentUser.uid).set({
                        uid: auth.currentUser.uid,
                        id: auth.currentUser.uid,
                        username: 'admin',
                        email: auth.currentUser.email,
                        role: 'admin',
                        status: 'active',
                        joined: Store.formatDate(new Date())
                    }, { merge: true });
                    Store.setCurrentUser({
                        uid: auth.currentUser.uid,
                        id: auth.currentUser.uid,
                        username: 'admin',
                        email: auth.currentUser.email,
                        role: 'admin'
                    });
                }
                const counts = await window.DevBoxFirebase.seedAllToFirestore(state.data);
                if (st) {
                    st.className = 'p-3 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700';
                    st.textContent = `Seeded Firestore successfully! (${counts.scripts} scripts, ${counts.requests} requests, config/site & admin profile).`;
                }
                await Store.saveData(state.data, { skipFirebase: true });
                updateHybridPill();
                toast('Firestore seeded & connected!');
            } catch (err) {
                if (st) {
                    st.className = 'p-3 rounded-xl text-xs font-semibold bg-red-50 text-red-700';
                    st.textContent = 'Seed error: ' + err.message + ' — Check Firestore Rules (temporarily allow write or publish firestore.rules after promoting admin).';
                }
            }
        },
        deleteGateway: async (idx) => {
            state.data.paymentMethods.splice(idx, 1);
            await persist('Gateway deleted!');
            renderContent();
        },
        deleteTask: async (idx) => {
            state.data.promoTasks.splice(idx, 1);
            await persist('Promo task deleted!');
            renderContent();
        },
        onScriptSearch: (v) => { state.scriptSearch = v; state.scriptPage = 1; renderContent(); },
        onScriptCat: (v) => { state.scriptCat = v; state.scriptPage = 1; renderContent(); },
        onScriptStatus: (v) => { state.scriptStatus = v; state.scriptPage = 1; renderContent(); },
        setScriptPage: (p) => { state.scriptPage = p; renderContent(); },
        toggleScriptFlag: async (id, key) => {
            const s = state.data.scripts.find(x => x.id === id);
            if (s) { s[key] = !s[key]; await Store.saveScriptItem(s, state.data); updateHybridPill(); showSaveConfirmation('Script flag updated!'); renderContent(); }
        },
        toggleScriptStatus: async (id) => {
            const s = state.data.scripts.find(x => x.id === id);
            if (s) { s.status = s.status === 'draft' ? 'published' : 'draft'; await Store.saveScriptItem(s, state.data); updateHybridPill(); showSaveConfirmation('Script status updated!'); renderContent(); }
        },
        deleteScript: async (id) => {
            if (!confirm('Delete this script?')) return;
            const target = state.data.scripts.find(x => x.id === id);
            state.data.scripts = state.data.scripts.filter(x => x.id !== id);
            if (target) { await Store.deleteScriptItem(target, state.data); updateHybridPill(); showSaveConfirmation('Script deleted!'); }
            else await persist('Script deleted!');
            renderContent();
        },
        deleteCategory: async (idx) => {
            if (!confirm('Delete this category?')) return;
            state.data.categories.splice(idx, 1);
            await persist('Category deleted!');
            renderContent();
        },
        setMenuSubTab: (t) => { state.menuSubTab = t; renderContent(); },
        moveMenu: async (key, idx, dir) => {
            const arr = state.data.menus[key];
            const n = idx + dir;
            if (n < 0 || n >= arr.length) return;
            [arr[idx], arr[n]] = [arr[n], arr[idx]];
            await persist('Menu reordered!');
            renderContent();
        },
        deleteMenu: async (key, idx) => {
            state.data.menus[key].splice(idx, 1);
            await persist('Menu item removed!');
            renderContent();
        },
        moveSubMenu: async (pIdx, cIdx, dir) => {
            const arr = state.data.menus.header[pIdx].children;
            const n = cIdx + dir;
            if (n < 0 || n >= arr.length) return;
            [arr[cIdx], arr[n]] = [arr[n], arr[cIdx]];
            await persist('Sub-menu reordered!');
            renderContent();
        },
        deleteSubMenu: async (pIdx, cIdx) => {
            state.data.menus.header[pIdx].children.splice(cIdx, 1);
            await persist('Sub-menu removed!');
            renderContent();
        },
        syncBrowseSubmenu: async () => {
            const browse = state.data.menus.header.find(m => m.id === 'menu-browse' || m.label.toLowerCase() === 'browse');
            if (!browse) return;
            const sub = [
                { id: 'sub-all', label: 'All Scripts', url: 'scripts.html', icon: 'fa-solid fa-layer-group', badge: String(state.data.scripts.length), visible: true },
                { id: 'sub-free', label: 'Free via Task', url: 'scripts.html?filter=free', icon: 'fa-solid fa-gift', badge: 'FREE', visible: true }
            ];
            state.data.categories.forEach(c => {
                const cnt = state.data.scripts.filter(s => s.category === c.slug).length;
                sub.push({ id: `sub-${c.slug}`, label: c.name, url: `scripts.html?category=${c.slug}`, icon: c.icon, badge: String(cnt), visible: true });
            });
            browse.children = sub;
            await persist('Browse sub-menus synced from categories!');
            renderContent();
        },
        setReqFilter: (f) => { state.reqFilter = f; renderContent(); },
        updateRequestStatus: async (id, status) => {
            const r = state.data.requests.find(x => x.id === id);
            if (r) {
                r.status = status;
                if (!Array.isArray(r.statuses) || r.statuses.length <= 1) r.statuses = [status];
                else if (!r.statuses.includes(status)) r.statuses.push(status);
                try {
                    await Store.updateRequestItem(r, state.data);
                    showSaveBanner('Request status updated!', true, Store.isFirebaseMode() ? 'Synced to Cloud Firestore' : 'Saved');
                    toast('Request status updated!');
                } catch (e) {
                    showSaveBanner('Failed to update request: ' + e.message, false);
                    toast('Failed: ' + e.message, true);
                }
                renderContent();
            }
        },
        toggleRequestStatusTag: async (id, tag) => {
            const r = state.data.requests.find(x => x.id === id);
            if (!r) return;
            let tags = Array.isArray(r.statuses) && r.statuses.length ? [...r.statuses] : [r.status || 'pending'];
            if (tags.includes(tag)) {
                tags = tags.filter(t => t !== tag);
                if (!tags.length) tags = ['pending'];
            } else {
                if (tag !== 'pending') tags = tags.filter(t => t !== 'pending');
                tags.push(tag);
            }
            r.statuses = tags;
            r.status = tags[tags.length - 1];
            try {
                await Store.updateRequestItem(r, state.data);
                showSaveBanner(`Updated tags: ${tags.join(', ')}`, true, Store.isFirebaseMode() ? 'Synced to Cloud Firestore' : 'Saved');
                toast('Status tags updated!');
            } catch (e) {
                toast('Failed: ' + e.message, true);
            }
            renderContent();
        },
        saveRequestNote: async (id) => {
            const r = state.data.requests.find(x => x.id === id);
            const inp = document.getElementById(`req-note-${id}`);
            const urlInp = document.getElementById(`req-url-${id}`);
            if (r && inp) {
                r.admin_note = inp.value.trim();
                if (urlInp) r.scriptUrl = urlInp.value.trim();
                try {
                    await Store.updateRequestItem(r, state.data);
                    showSaveBanner('Developer note saved!', true, Store.isFirebaseMode() ? 'Synced to Cloud Firestore' : 'Saved');
                    toast('Developer note saved!');
                } catch (e) {
                    showSaveBanner('Failed to save note: ' + e.message, false);
                    toast('Failed: ' + e.message, true);
                }
            }
        },
        deleteRequest: async (id) => {
            try {
                await Store.deleteRequestItem(id, state.data);
                showSaveBanner('Request deleted!', true, Store.isFirebaseMode() ? 'Synced to Cloud Firestore' : 'Saved');
                toast('Request deleted!');
            } catch (e) {
                showSaveBanner('Failed to delete request: ' + e.message, false);
                toast('Failed: ' + e.message, true);
            }
            renderContent();
        },
        selectPage: (sl) => { state.selectedPageSlug = sl; renderContent(); },
        openSponsorModal,
        openCustomEventModal,
        openCouponModal,
        deleteCoupon: async (idx) => {
            if (!confirm('Delete this promo coupon?')) return;
            state.data.coupons.splice(idx, 1);
            await persist('Coupon deleted!');
            renderContent();
        },
        setScriptSubTab: (t) => { state.scriptSubTab = t; renderContent(); },
        moderateReview: async (revId, status) => {
            const rev = (state.data.reviews || []).find(r => Number(r.id) === Number(revId));
            if (!rev) return;
            rev.status = status;
            if (Store.isFirebaseMode() && window.DevBoxFirebase?.updateReview) {
                await window.DevBoxFirebase.updateReview(rev.id, { status });
            } else {
                await persist(`Review marked as ${status}!`);
            }
            toast(`Review ${status}!`);
            renderContent();
        },
        deleteReviewAdmin: async (revId) => {
            if (!confirm('Delete this review permanently?')) return;
            state.data.reviews = (state.data.reviews || []).filter(r => Number(r.id) !== Number(revId));
            if (Store.isFirebaseMode() && window.DevBoxFirebase?.deleteReview) {
                await window.DevBoxFirebase.deleteReview(revId);
            } else {
                await persist('Review deleted!');
            }
            toast('Review deleted.');
            renderContent();
        },
        setBrokenStatus: async (repId, status) => {
            const rep = (state.data.brokenReports || []).find(b => Number(b.id) === Number(repId));
            if (!rep) return;
            rep.status = status;
            if (Store.isFirebaseMode() && window.DevBoxFirebase?.updateBrokenReport) {
                await window.DevBoxFirebase.updateBrokenReport(rep.id, { status });
            } else {
                await persist(`Report marked as ${status}!`);
            }
            toast(`Report marked ${status}!`);
            renderContent();
        },
        deleteBrokenAdmin: async (repId) => {
            if (!confirm('Delete this broken link report?')) return;
            state.data.brokenReports = (state.data.brokenReports || []).filter(b => Number(b.id) !== Number(repId));
            if (Store.isFirebaseMode() && window.DevBoxFirebase?.deleteBrokenReport) {
                await window.DevBoxFirebase.deleteBrokenReport(repId);
            } else {
                await persist('Report deleted!');
            }
            toast('Report deleted.');
            renderContent();
        },
        migrateSecretsToVault: async () => {
            if (!Store.isFirebaseMode() || !window.DevBoxFirebase?.migrateAllScriptSecrets) {
                return toast('Connect Firebase Production Mode first to migrate secrets.', true);
            }
            toast('Migrating all script download links & ZIP passwords to private vault...');
            try {
                const count = await window.DevBoxFirebase.migrateAllScriptSecrets(state.data.scripts || []);
                toast(`Migrated ${count} script secrets to private script_secrets vault!`);
            } catch (e) {
                toast('Migration failed: ' + e.message, true);
            }
        },
        testTelegramAlert: async () => {
            const webhookUrl = (document.getElementById('tg-webhook')?.value || state.data.telegramNotifyConfig?.webhookUrl || '').trim();
            const botToken = (document.getElementById('tg-token')?.value || state.data.telegramNotifyConfig?.botToken || '').trim();
            const chatId = (document.getElementById('tg-chat')?.value || state.data.telegramNotifyConfig?.chatId || '').trim();
            const text = `<b>[Dev-Box] Admin Test Alert</b>\nStatus: Connected successfully!\nTime: ${new Date().toLocaleString()}`;
            if (webhookUrl) {
                try {
                    const res = await fetch(webhookUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ text, title: 'Admin Test Alert', eventKey: 'test' })
                    });
                    const out = await res.json().catch(() => ({}));
                    if (res.ok && out.ok !== false) {
                        toast('Test Telegram alert sent via Cloudflare Worker!');
                    } else {
                        toast('Worker returned an error. Verify BOT_TOKEN & CHAT_ID inside your Worker.', true);
                    }
                } catch (e) {
                    toast('Failed to reach Worker URL: ' + e.message, true);
                }
                return;
            }
            if (Store.isHybridServer()) {
                const ok = await Store.sendTelegramAlert(Object.assign({}, state.data, { telegramNotifyConfig: { enabled: true, botToken, chatId } }), null, 'Admin Test Alert', ['Status: Connected via Node server!']);
                toast(ok ? 'Test Telegram alert sent!' : 'Server alert failed: check Bot Token & Chat ID.', !ok);
                return;
            }
            toast('Paste your Cloudflare Worker Webhook URL first (click "Worker Setup Guide & Code").', true);
        },
        rebuildSeoFiles: async () => {
            const base = (document.getElementById('seo-base')?.value.trim() || state.data.seoConfig?.canonicalBaseUrl || 'https://dev.adbox.pro.bd').replace(/\/+$/, '');
            const today = new Date().toISOString().slice(0, 10);
            const robotsTxt = `User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /login.html\nDisallow: /register.html\nDisallow: /dashboard.html\nDisallow: /orders.html\nDisallow: /profile.html\nDisallow: /chat.html\n\nSitemap: ${base}/sitemap.xml\n`;
            const urls = [
                { loc: `${base}/`, priority: '1.0', freq: 'daily' },
                { loc: `${base}/scripts.html`, priority: '0.9', freq: 'daily' },
                { loc: `${base}/events.html`, priority: '0.85', freq: 'weekly' },
                { loc: `${base}/requests.html`, priority: '0.8', freq: 'weekly' },
                { loc: `${base}/submit-script.html`, priority: '0.7', freq: 'monthly' }
            ];
            (state.data.scripts || []).filter(s => s.status !== 'draft').forEach(s => {
                urls.push({ loc: `${base}/script.html?slug=${encodeURIComponent(s.slug)}`, priority: '0.85', freq: 'weekly' });
            });
            Object.keys(state.data.pages || {}).forEach(slug => {
                urls.push({ loc: `${base}/page.html?slug=${encodeURIComponent(slug)}`, priority: '0.5', freq: 'monthly' });
            });
            const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
                urls.map(u => `  <url><loc>${u.loc.replace(/&/g, '&amp;')}</loc><lastmod>${today}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.priority}</priority></url>`).join('\n') +
                `\n</urlset>\n`;
            let pushed = 0;
            if (Store.isHybridServer()) {
                try {
                    const r = await fetch('/api/seo-build', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseUrl: base }) });
                    if (r.ok) pushed++;
                } catch {}
            }
            const token = Store.getGitHubToken();
            const gh = state.data.adminConfig?.github || {};
            if (token && gh.owner && gh.repo) {
                try {
                    await Store.pushRawFileToGitHub({ token, owner: gh.owner, repo: gh.repo, branch: gh.branch || 'main', filePath: 'robots.txt', contentText: robotsTxt, message: 'Update robots.txt via Dev-Box Admin' });
                    await Store.pushRawFileToGitHub({ token, owner: gh.owner, repo: gh.repo, branch: gh.branch || 'main', filePath: 'sitemap.xml', contentText: sitemapXml, message: `Update sitemap.xml (${urls.length} URLs)` });
                    pushed++;
                } catch (e) {
                    toast('GitHub SEO push error: ' + e.message, true);
                }
            }
            toast(pushed ? `SEO files updated (${urls.length} URLs in sitemap.xml)!` : `Generated ${urls.length} sitemap URLs (connect GitHub token or Node server to save files).`);
        },
        deleteCustomEvent: async (idx) => {
            if (!confirm('Remove this custom event/offer?')) return;
            state.data.eventsConfig.customEvents.splice(idx, 1);
            await persist('Custom event removed!');
            renderContent();
        },
        deleteSponsor: async (idx) => {
            if (!confirm('Remove this sponsor/useful site?')) return;
            state.data.sponsors.splice(idx, 1);
            await persist('Sponsor removed!');
            renderContent();
        },
        deleteBroadcast: async (idx) => {
            state.data.broadcastNotifications.splice(idx, 1);
            await persist('Notification deleted!');
            renderContent();
        },
        pickLuckyWinner: async () => {
            const donors = (state.data.unlockLogs || []).filter(o => (o.status === 'approved' || !o.status) && Number(o.amount || 0) > 0);
            if (!donors.length) {
                toast('No approved donation entries found yet.', true);
                return;
            }
            const pick = donors[Math.floor(Math.random() * donors.length)];
            const winnerStr = `@${pick.username} (${pick.date || 'This Week'})`;
            const inp = document.getElementById('ev-lucky-winner');
            if (inp) inp.value = winnerStr;
            state.data.eventsConfig = state.data.eventsConfig || {};
            state.data.eventsConfig.luckyDraw = state.data.eventsConfig.luckyDraw || {};
            state.data.eventsConfig.luckyDraw.lastWinner = winnerStr;
            await persist(`Winner picked: ${winnerStr}`);
            toast(`Lucky Draw Winner: ${winnerStr}!`);
        },
        toggleUserVipAdmin: async (uIdx) => {
            const u = (state.data.users || [])[uIdx];
            if (!u) return;
            await Store.toggleUserVip(u, !u.vip, state.data);
            showSaveBanner(`${u.vip ? 'Granted' : 'Revoked'} VIP Crown for @${u.username}`, true);
            toast(u.vip ? 'VIP Crown Granted!' : 'VIP Crown Revoked');
            renderContent();
        },
        toggleUserProAdmin: async (uIdx) => {
            const u = (state.data.users || [])[uIdx];
            if (!u) return;
            const active = Store.isActivePro(u);
            await Store.toggleUserPro(u, !active, 30, state.data);
            showSaveBanner(`${!active ? 'Granted 30d Pro' : 'Revoked Pro'} for @${u.username}`, true);
            toast(!active ? 'Monthly Pro Granted!' : 'Pro Pass Revoked');
            renderContent();
        },
        creditUserWalletAdmin: async (uIdx) => {
            const u = (state.data.users || [])[uIdx];
            if (!u) return;
            const raw = prompt(`Current wallet balance for @${u.username}: $${Number(u.walletBalance || 0).toFixed(2)}\nEnter amount to add (or negative e.g. -5 to deduct):`, '10');
            if (raw === null) return;
            const delta = Number(raw);
            if (!Number.isFinite(delta) || delta === 0) return toast('Enter a valid non-zero amount.', true);
            const nextBal = await Store.creditUserWallet(u, delta, state.data);
            toast(`Wallet updated: $${nextBal.toFixed(2)}`);
            renderContent();
        },
        openBundleModal,
        deleteBundle: async (idx) => {
            if (!confirm('Delete this bundle pack?')) return;
            state.data.bundles.splice(idx, 1);
            await persist('Bundle deleted.');
            renderContent();
        },
        openSmsForwarderModal,
        sendBroadcastAlert: async () => {
            const title = document.getElementById('bn-title')?.value.trim();
            const text = document.getElementById('bn-text')?.value.trim();
            const url = document.getElementById('bn-url')?.value.trim() || 'scripts.html';
            const type = document.getElementById('bn-type')?.value || 'announcement';
            if (!title || !text) return toast('Enter both notification title and message.', true);
            state.data.broadcastNotifications = state.data.broadcastNotifications || [];
            state.data.broadcastNotifications.unshift({
                id: 'bn-' + Date.now(),
                title, text, url, type,
                date: Store.formatDate(new Date()),
                active: true
            });
            await persist('Notification pushed to all users\' Bell!');
            renderContent();
        },
        createNewPage: async () => {
            const title = prompt('New Page Title (e.g. Refund Policy):');
            if (!title) return;
            const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            state.data.pages[slug] = { slug, title, content: `<h2>${title}</h2><p>Edit this page content in Admin Panel.</p>`, updated_at: Store.formatDate(new Date()) };
            state.selectedPageSlug = slug;
            await persist('New page created!');
            renderContent();
        },
        setUserSubTab: (t) => { state.userSubTab = t; renderContent(); },
        sendChatReply: async () => {
            const inp = document.getElementById('admin-chat-reply');
            const text = inp?.value.trim();
            if (!text) return;
            const cur = Store.getCurrentUser();
            await Store.sendChatMessage({
                id: Date.now(),
                uid: (cur && cur.uid) || '',
                sender: 'Dev-Box Support',
                role: 'admin',
                text,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            }, state.data);
            toast('Reply sent!');
            renderContent();
        },
        exportJson: () => {
            const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'site-data.json';
            a.click();
            toast('Exported site-data.json!');
        },
        exportFullBackup: () => {
            const stamp = new Date().toISOString().slice(0, 10);
            const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `dev-box-backup-${stamp}.json`;
            a.click();
            toast(`Downloaded dev-box-backup-${stamp}.json!`);
        },
        exportCsv: (kind) => {
            const escCsv = (val) => '"' + String(val ?? '').replace(/"/g, '""') + '"';
            let headers = [];
            let rows = [];
            if (kind === 'orders') {
                headers = ['ID', 'Username', 'Script', 'Slug', 'Type', 'Method', 'Amount', 'Status', 'TX_ID', 'Delivery_URL', 'Date'];
                rows = (state.data.unlockLogs || []).map(l => [
                    l.id, l.username, l.scriptTitle, l.scriptSlug, l.type || '', l.method,
                    Number(l.amount || 0).toFixed(2), l.status || 'approved', l.transactionId || '', l.deliveryUrl || '', l.date || ''
                ]);
            } else if (kind === 'users') {
                headers = ['Username', 'Email', 'Role', 'Status', 'Referred_By', 'Joined'];
                rows = (state.data.users || []).map(u => [
                    u.username, u.email, u.role, u.status || 'active', u.referredBy || '', u.joined || ''
                ]);
            } else {
                headers = ['ID', 'Title', 'Slug', 'Category', 'Min_Donation', 'Free_Via_Tasks', 'Downloads', 'Status', 'Download_URL', 'Updated'];
                rows = (state.data.scripts || []).map(s => [
                    s.id, s.title, s.slug, s.category_name, Number(s.min_donation || 0).toFixed(2),
                    !!s.free_via_tasks, s.downloads || 0, s.status || 'published', s.download_url || '', s.updated_at || ''
                ]);
            }
            const csv = [headers.map(escCsv).join(','), ...rows.map(r => r.map(escCsv).join(','))].join('\n');
            const stamp = new Date().toISOString().slice(0, 10);
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `dev-box-${kind}-${stamp}.csv`;
            a.click();
            toast(`Exported ${kind} CSV (${rows.length} rows)!`);
        },
        importJson: (input) => {
            const file = input.files && input.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = async (ev) => {
                try {
                    const parsed = JSON.parse(ev.target.result);
                    state.data = parsed;
                    await persist('Imported JSON data!');
                    renderContent();
                } catch {
                    toast('Invalid JSON file!');
                }
            };
            reader.readAsText(file);
        },
        resetFactory: async () => {
            if (!confirm('Discard local browser edits and reload original data/site-data.json?')) return;
            state.data = await Store.resetToDefault();
            updateHybridPill();
            toast('Reset to cloned default!');
            renderContent();
        },
        setImportMode: (m) => { state.importMode = m; renderContent(); },
        toggleImportHideDupes: (v) => { state.importHideDupes = !!v; renderContent(); },
        openImportSourceModal,
        syncSavedSources,
        inspectSavedSource,
        deleteImportSource: async (idx) => {
            if (!confirm('Remove this saved source site?')) return;
            state.data.importSources.splice(idx, 1);
            await persist('Source site removed.');
            renderContent();
        },
        toggleImportSetting: async (key, val) => {
            state.data.importSettings = state.data.importSettings || {};
            state.data.importSettings[key] = !!val;
            await persist('Auto-importer setting updated.');
        },
        localizeFieldUrl: async (fieldId, titleFieldId) => {
            const inp = document.getElementById(fieldId);
            if (!inp || !inp.value.trim()) return toast('Paste an external image URL first.', true);
            const slugHint = (document.getElementById(titleFieldId)?.value || 'script').trim();
            toast('Uploading image asset to your site...');
            const out = await localizeAssetToSite(inp.value.trim(), slugHint);
            inp.value = out;
            toast('Image uploaded/saved onto your site!');
        },
        scanImportListing,
        holdSelectedScanItems,
        importSinglePostUrl,
        importFromPastedSource,
        publishHeldDraft: (idx) => {
            const held = state.data.importedDrafts || [];
            const draft = held[idx];
            if (draft) openScriptModal(null, draft);
        },
        discardHeldDraft: async (idx) => {
            if (!confirm('Discard this held post?')) return;
            state.data.importedDrafts.splice(idx, 1);
            await persist('Held post discarded.');
            renderContent();
        },
        pruneDuplicateHeld: async () => {
            const held = state.data.importedDrafts || [];
            const kept = held.filter(d => !findDuplicateScript(d, false).isDuplicate);
            const removed = held.length - kept.length;
            if (!removed) return toast('No duplicate held posts found.');
            state.data.importedDrafts = kept;
            await persist(`Removed ${removed} duplicate(s) from Hold Queue.`);
            renderContent();
        },
        clearHeldQueue: async () => {
            if (!confirm('Clear all held posts from the staging queue?')) return;
            state.data.importedDrafts = [];
            await persist('Hold Queue cleared.');
            renderContent();
        },
        adminLogout: async () => {
            sessionStorage.removeItem(ADMIN_SESSION_KEY);
            await Store.logout();
            window.location.reload();
        }
    };

    init();
})(window);
