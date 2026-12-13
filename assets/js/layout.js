/**
 * Dev-Box Dynamic Layout Renderer (Header, Notifications, Dark Mode, Announcements, PWA, Footer, Toast)
 */
(function (window) {
    const {
        escapeHtml, getCurrentUser, logout,
        captureReferralFromUrl, getNotifications, markNotificationSeen, markAllNotificationsSeen,
        consumeShowWelcomeModal, getCurrency, setCurrency, formatPrice, getActiveFlashSale
    } = window.DevBoxStore;

    const DEFAULT_LOGO = 'assets/uploads/branding/dev-box-logo.png';
    const DEFAULT_FAVICON = 'assets/uploads/branding/dev-box-favicon.png';
    const PUBLIC_THEME_KEY = 'devbox_public_theme';

    let deferredInstallPrompt = null;
    let lastLoadedData = null;

    // 1. Apply Public Dark Mode immediately (skipped on admin.html which has its own theme)
    function isPublicDark() {
        return localStorage.getItem(PUBLIC_THEME_KEY) === 'dark';
    }

    function applyPublicTheme() {
        if (window.location.pathname.endsWith('admin.html')) return;
        const dark = isPublicDark();
        document.documentElement.classList.toggle('dark-theme', dark);
        if (document.body) document.body.classList.toggle('dark-theme', dark);
        document.querySelectorAll('.public-theme-icon').forEach(ic => {
            ic.className = dark
                ? 'public-theme-icon fa-solid fa-sun text-amber-400'
                : 'public-theme-icon fa-solid fa-moon';
        });
    }

    function togglePublicTheme() {
        const next = isPublicDark() ? 'light' : 'dark';
        localStorage.setItem(PUBLIC_THEME_KEY, next);
        applyPublicTheme();
    }

    applyPublicTheme();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyPublicTheme);
    }

    // 2. Capture ?ref=username referral codes on any landing page
    if (captureReferralFromUrl) captureReferralFromUrl();

    // 3. Register PWA Service Worker & Capture Install Prompt
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        document.querySelectorAll('.pwa-install-btn').forEach(btn => btn.classList.remove('hidden'));
    });

    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js').catch(() => {});
        });
    }

    async function triggerPwaInstall() {
        if (deferredInstallPrompt) {
            deferredInstallPrompt.prompt();
            try { await deferredInstallPrompt.userChoice; } catch {}
            deferredInstallPrompt = null;
            document.querySelectorAll('.pwa-install-btn').forEach(btn => btn.classList.add('hidden'));
            return;
        }
        const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
        showToast(isIos ? 'Tap Share → "Add to Home Screen" to install Dev-Box!' : 'Use your browser menu → "Install app" / "Add to Home screen"');
    }

    function isActivePath(url) {
        const path = window.location.pathname.split('/').pop() || 'index.html';
        const target = (url || '').split('?')[0].split('#')[0];
        if (target === '' || target === './') return path === 'index.html' || path === '';
        return path === target;
    }

    function setMetaTag(attrName, attrVal, content) {
        if (!content) return;
        let el = document.querySelector(`meta[${attrName}="${attrVal}"]`);
        if (!el) {
            el = document.createElement('meta');
            el.setAttribute(attrName, attrVal);
            document.head.appendChild(el);
        }
        el.setAttribute('content', content);
    }

    function syncSeoMeta(data, customTitle, customDesc, customImg) {
        const branding = (data && data.branding) || {};
        const title = customTitle || `${branding.siteName || 'Dev-Box'} - ${branding.tagline || 'Premium Source Code Marketplace'}`;
        const desc = customDesc || branding.metaDescription || '';
        const kw = branding.metaKeywords || '';
        const img = customImg || branding.logoUrl || DEFAULT_LOGO;
        const theme = branding.themeColor || '#6366f1';

        document.title = title;
        setMetaTag('name', 'description', desc);
        setMetaTag('name', 'keywords', kw);
        setMetaTag('name', 'theme-color', theme);
        setMetaTag('property', 'og:type', 'website');
        setMetaTag('property', 'og:url', window.location.href);
        setMetaTag('property', 'og:title', title);
        setMetaTag('property', 'og:description', desc);
        setMetaTag('property', 'og:image', img);

        const favUrl = branding.faviconUrl || DEFAULT_FAVICON;
        let link = document.querySelector("link[rel='icon']");
        if (!link) {
            link = document.createElement('link');
            link.rel = 'icon';
            document.head.appendChild(link);
        }
        link.href = favUrl;

        if (!document.querySelector("link[rel='manifest']")) {
            const man = document.createElement('link');
            man.rel = 'manifest';
            man.href = 'manifest.json';
            document.head.appendChild(man);
        }
        if (!document.querySelector("link[rel='apple-touch-icon']")) {
            const apple = document.createElement('link');
            apple.rel = 'apple-touch-icon';
            apple.href = favUrl;
            document.head.appendChild(apple);
        }

        if (theme) {
            document.documentElement.style.setProperty('--brand-primary', theme);
        }
    }

    let shieldAttached = false;
    function applySecurityShield(data) {
        const sec = (data && data.securityConfig) || {};
        const noSelect = sec.disableTextSelect !== false;
        const noRightClick = sec.disableRightClick !== false;
        const noDevKeys = sec.blockDevToolsKeys !== false;
        const noDrag = sec.disableImageDrag !== false;

        document.body.classList.toggle('devbox-shield', noSelect);

        // Frame-busting on production domains (allow localhost / sandbox preview iframes)
        if (sec.antiTamperGuard !== false && window.top !== window.self) {
            const host = window.location.hostname || '';
            const isPreviewHost = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.e2b.app');
            if (!isPreviewHost) {
                try { window.top.location = window.self.location; } catch {}
            }
        }

        if (shieldAttached) return;
        shieldAttached = true;

        if (noRightClick) {
            document.addEventListener('contextmenu', function (e) {
                if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
                e.preventDefault();
                showToast('Protected by Dev-Box Security Shield');
            });
        }

        if (noDrag) {
            document.addEventListener('dragstart', function (e) {
                e.preventDefault();
            });
        }

        if (noSelect) {
            document.addEventListener('copy', function (e) {
                if (e.target && e.target.closest && e.target.closest('input, textarea, code.select-all')) return;
                e.preventDefault();
                showToast('Direct copying is disabled on this site.');
            });
            document.addEventListener('cut', function (e) {
                if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
                e.preventDefault();
            });
        }

        if (noDevKeys) {
            document.addEventListener('keydown', function (e) {
                const k = (e.key || '').toUpperCase();
                const ctrlOrCmd = e.ctrlKey || e.metaKey;
                const isF12 = e.key === 'F12' || e.keyCode === 123;
                const isInspect = ctrlOrCmd && e.shiftKey && ['I', 'J', 'C', 'K'].includes(k);
                const isMacInspect = e.metaKey && e.altKey && ['I', 'J', 'C', 'U'].includes(k);
                const isSourceSavePrint = ctrlOrCmd && ['U', 'S', 'P'].includes(k);
                const isCopyOut = ctrlOrCmd && k === 'C' && !(e.target && e.target.closest && e.target.closest('input, textarea, code.select-all'));
                if (isF12 || isInspect || isMacInspect || isSourceSavePrint || isCopyOut) {
                    e.preventDefault();
                    e.stopPropagation();
                    showToast('Action blocked by Dev-Box Security Shield');
                    return false;
                }
            }, true);
        }
    }

    function renderHeader(data, containerId = 'site-header') {
        const el = document.getElementById(containerId);
        if (!el) return;

        lastLoadedData = data;
        applySecurityShield(data);
        const featCfg = (data && data.featuresConfig) || {};
        if (featCfg.telegramMiniApp?.enabled !== false && window.Telegram && window.Telegram.WebApp) {
            try { window.Telegram.WebApp.ready(); window.Telegram.WebApp.expand(); } catch {}
        }
        const branding = data.branding || {};
        const logoSrc = branding.logoUrl || DEFAULT_LOGO;
        const baseHeaderMenus = (data.menus && data.menus.header) || [];
        const headerMenus = baseHeaderMenus.slice();
        if (featCfg.bundles?.enabled !== false && !headerMenus.some(m => String(m.url || '').includes('bundles.html'))) {
            headerMenus.push({ label: 'Bundles', url: 'bundles.html', icon: 'fa-solid fa-boxes-stacked', visible: true });
        }
        if (featCfg.devTools?.enabled !== false && !headerMenus.some(m => String(m.url || '').includes('tools.html'))) {
            headerMenus.push({ label: 'Dev Tools', url: 'tools.html', icon: 'fa-solid fa-screwdriver-wrench', visible: true });
        }
        const user = getCurrentUser();
        const dark = isPublicDark();
        const notifs = getNotifications ? getNotifications(data) : [];
        const unreadCount = notifs.filter(n => n.unread).length;

        syncSeoMeta(data);
        applyPublicTheme();

        // Desktop Navigation + Sub-menus
        const navHtml = headerMenus
            .filter(m => m.visible !== false)
            .map(m => {
                const active = isActivePath(m.url);
                const children = (m.children || []).filter(c => c.visible !== false);
                if (children.length > 0) {
                    const useTwoCol = children.length > 6;
                    const subItemsHtml = children.map(c => {
                        const targetAttr = c.newTab ? 'target="_blank" rel="noopener"' : '';
                        const badgeHtml = c.badge
                            ? `<span class="ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full ${c.badge === 'FREE' || c.badge === 'Live' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}">${escapeHtml(c.badge)}</span>`
                            : '';
                        return `
                            <a href="${escapeHtml(c.url)}" ${targetAttr}
                               class="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 transition">
                                <i class="${escapeHtml(c.icon || 'fa-solid fa-folder')} w-4 text-center text-indigo-500"></i>
                                <span class="truncate">${escapeHtml(c.label)}</span>
                                ${badgeHtml}
                            </a>
                        `;
                    }).join('');

                    return `
                        <div class="relative nav-item-group">
                            <a href="${escapeHtml(m.url)}" ${m.newTab ? 'target="_blank" rel="noopener"' : ''}
                               class="inline-flex items-center gap-1.5 py-2 ${active ? 'text-indigo-600' : 'text-slate-600 hover:text-slate-900'} transition">
                                <span>${escapeHtml(m.label)}</span>
                                <i class="fa-solid fa-chevron-down text-[10px] opacity-60 transition-transform group-hover:rotate-180"></i>
                            </a>
                            <div class="nav-dropdown-menu absolute left-0 top-full pt-2 z-[10000] ${useTwoCol ? 'w-[420px] max-w-[90vw]' : 'w-64 max-w-[90vw]'}">
                                <div class="bg-white rounded-2xl shadow-2xl border border-slate-100 p-2.5">
                                    <div class="grid ${useTwoCol ? 'grid-cols-2' : 'grid-cols-1'} gap-1 max-h-[65vh] overflow-y-auto">
                                        ${subItemsHtml}
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;
                }
                return `
                    <a href="${escapeHtml(m.url)}" ${m.newTab ? 'target="_blank" rel="noopener"' : ''}
                       class="py-2 ${active ? 'text-indigo-600' : 'text-slate-600 hover:text-slate-900'} transition">
                        ${escapeHtml(m.label)}
                    </a>
                `;
            }).join('');

        // Notification Bell Html
        const notifColorMap = {
            emerald: 'bg-emerald-100 text-emerald-600',
            amber: 'bg-amber-100 text-amber-600',
            red: 'bg-red-100 text-red-600',
            indigo: 'bg-indigo-100 text-indigo-600'
        };
        const notifItemsHtml = notifs.length ? notifs.map(n => `
            <a href="${escapeHtml(n.url || 'dashboard.html')}" onclick="window.DevBoxLayout.openNotifItem('${escapeHtml(n.id)}', event, '${escapeHtml(n.url || '')}')"
               class="flex items-start gap-3 px-4 py-3 hover:bg-slate-50 transition border-b border-slate-50 ${n.unread ? 'bg-indigo-50/40' : ''}">
                <div class="w-8 h-8 rounded-xl ${notifColorMap[n.color] || notifColorMap.indigo} flex items-center justify-center flex-shrink-0 mt-0.5 text-xs">
                    <i class="${escapeHtml(n.icon || 'fa-solid fa-bell')}"></i>
                </div>
                <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between gap-2">
                        <p class="text-xs font-bold text-slate-800 truncate">${escapeHtml(n.title)}</p>
                        ${n.unread ? '<span class="w-2 h-2 rounded-full bg-indigo-600 flex-shrink-0"></span>' : ''}
                    </div>
                    <p class="text-[11px] text-slate-500 line-clamp-2 mt-0.5">${escapeHtml(n.text)}</p>
                    <p class="text-[10px] text-slate-400 mt-1">${escapeHtml(n.time || '')}</p>
                </div>
            </a>
        `).join('') : `
            <div class="p-6 text-center text-xs text-slate-400">
                <i class="fa-regular fa-bell-slash text-xl mb-2 block"></i>
                No notifications yet.
            </div>
        `;

        const notifBellHtml = `
            <div class="relative" id="notif-dropdown-container">
                <button type="button" onclick="window.DevBoxLayout.toggleNotifDropdown()" title="Notifications"
                    class="relative w-9 h-9 md:w-10 md:h-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 transition">
                    <i class="fa-regular fa-bell text-base md:text-lg"></i>
                    ${unreadCount > 0 ? `<span id="notif-badge" class="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-extrabold flex items-center justify-center shadow">${unreadCount > 9 ? '9+' : unreadCount}</span>` : ''}
                </button>
                <div id="notif-dropdown" class="absolute right-0 mt-2 w-80 max-w-[92vw] bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden hidden z-[10000]">
                    <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                        <span class="text-xs font-extrabold uppercase tracking-wider text-slate-700">Notifications</span>
                        ${unreadCount > 0 ? `<button type="button" onclick="window.DevBoxLayout.markAllNotifsRead()" class="text-[11px] font-bold text-indigo-600 hover:underline">Mark all read</button>` : ''}
                    </div>
                    <div class="max-h-80 overflow-y-auto">${notifItemsHtml}</div>
                </div>
            </div>
        `;

        const curCode = getCurrency ? getCurrency(data) : 'USD';
        const currencyToggleBtn = (featCfg.currency?.enabled !== false && setCurrency) ? `
            <button type="button" onclick="window.DevBoxLayout.toggleCurrency()" title="Switch Currency (USD / BDT)"
                class="hidden md:inline-flex px-2.5 h-9 rounded-full bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-extrabold items-center gap-1 transition border border-slate-200 whitespace-nowrap flex-shrink-0">
                <span>${curCode === 'BDT' ? '৳ BDT' : '$ USD'}</span>
            </button>
        ` : '';
        const mobileCurrencyBtn = (featCfg.currency?.enabled !== false && setCurrency) ? `
            <button type="button" onclick="window.DevBoxLayout.toggleCurrency()" title="Switch Currency (USD / BDT)"
                class="md:hidden px-3 h-10 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-extrabold flex items-center justify-center gap-1 transition border border-indigo-200 whitespace-nowrap flex-shrink-0">
                <span>${curCode === 'BDT' ? '৳ BDT' : '$ USD'}</span>
            </button>
        ` : '';

        const themeToggleBtn = `
            <button type="button" onclick="window.DevBoxLayout.togglePublicTheme()" title="Toggle Dark Mode"
                class="w-9 h-9 md:w-10 md:h-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 transition" aria-label="Toggle dark mode">
                <i class="public-theme-icon ${dark ? 'fa-solid fa-sun text-amber-400' : 'fa-solid fa-moon'} text-base"></i>
            </button>
        `;

        // User Actions / Profile Dropdown (Dev-Box logged-in & logged-out header)
        let userActionsHtml = '';
        if (user) {
            const initials = (user.username || 'U').slice(0, 1).toUpperCase();
            const isVip = !!user.vip;
            const isPro = !isVip && window.DevBoxStore && window.DevBoxStore.isActivePro && window.DevBoxStore.isActivePro(user);
            const hasPass = isVip || isPro;
            userActionsHtml = `
                ${currencyToggleBtn}
                ${themeToggleBtn}
                ${notifBellHtml}
                <a href="chat.html" title="Support Chat" class="relative w-9 h-9 md:w-10 md:h-10 rounded-full hover:bg-indigo-50 flex items-center justify-center text-indigo-600 transition">
                    <i class="fa-solid fa-comment-dots text-base md:text-lg"></i>
                </a>
                <div class="relative" id="profile-dropdown-container">
                    <button type="button" onclick="window.DevBoxLayout.toggleProfileDropdown()" class="flex items-center gap-2 focus:outline-none">
                        <div class="relative w-9 h-9 rounded-full ${hasPass ? 'bg-gradient-to-tr from-amber-500 to-yellow-400 ring-2 ring-amber-300' : 'bg-gradient-to-tr from-indigo-500 to-purple-500'} text-white flex items-center justify-center font-bold shadow-md">
                            ${escapeHtml(initials)}
                            ${hasPass ? '<span title="VIP / Pro Member" class="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center border border-white"><i class="fa-solid fa-crown"></i></span>' : ''}
                        </div>
                        <span class="hidden md:flex items-center gap-1 text-sm font-semibold text-slate-700 max-w-[130px] truncate">
                            <span class="truncate">${escapeHtml(user.username)}</span>
                            ${isVip ? '<i class="fa-solid fa-crown text-amber-500 text-xs flex-shrink-0" title="VIP Crown"></i>' : (isPro ? '<span class="px-1 py-0.2 rounded bg-amber-100 text-amber-700 text-[9px] font-extrabold">PRO</span>' : '')}
                        </span>
                        <i class="fa-solid fa-chevron-down text-xs text-slate-400 hidden md:block"></i>
                    </button>
                    <div id="profile-dropdown" class="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-100 py-2 hidden z-[10000]">
                        <div class="px-4 py-2 border-b border-slate-100 mb-1">
                            <p class="text-xs font-bold text-slate-800 truncate flex items-center gap-1.5">
                                <span>${escapeHtml(user.username)}</span>
                                ${isVip ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[9px] font-extrabold"><i class="fa-solid fa-crown mr-0.5"></i>VIP</span>' : (isPro ? '<span class="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-extrabold">PRO</span>' : '')}
                            </p>
                            <p class="text-[11px] text-slate-400 truncate">${escapeHtml(user.email || '')}</p>
                        </div>
                        <a href="dashboard.html" class="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-indigo-600">
                            <i class="fa-solid fa-gauge w-4 mr-2 text-slate-400"></i> Dashboard
                        </a>
                        <a href="events.html" class="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-amber-600 font-semibold">
                            <i class="fa-solid fa-crown w-4 mr-2 text-amber-500"></i> Events &amp; VIP Crown
                        </a>
                        <a href="submit-script.html" class="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-indigo-600">
                            <i class="fa-solid fa-cloud-arrow-up w-4 mr-2 text-indigo-500"></i> Post a Script
                        </a>
                        <a href="dashboard.html#wishlist" class="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-indigo-600">
                            <i class="fa-solid fa-heart w-4 mr-2 text-rose-400"></i> Saved Scripts
                        </a>
                        <a href="orders.html" class="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-indigo-600">
                            <i class="fa-solid fa-clock-rotate-left w-4 mr-2 text-slate-400"></i> My Activity
                        </a>
                        <a href="profile.html" class="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-indigo-600">
                            <i class="fa-solid fa-user-gear w-4 mr-2 text-slate-400"></i> Settings
                        </a>
                        ${user.role === 'admin' ? `
                            <a href="admin.html" class="block px-4 py-2 text-sm font-semibold text-indigo-600 hover:bg-indigo-50">
                                <i class="fa-solid fa-sliders w-4 mr-2"></i> Admin Panel
                            </a>
                        ` : ''}
                        <div class="h-px bg-slate-100 my-1"></div>
                        <button type="button" onclick="window.DevBoxLayout.handleLogout()"
                            class="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50">
                            <i class="fa-solid fa-power-off w-4 mr-2"></i> Logout
                        </button>
                    </div>
                </div>
            `;
        } else {
            userActionsHtml = `
                ${currencyToggleBtn}
                ${themeToggleBtn}
                ${notifBellHtml}
                <a href="login.html" class="hidden md:block text-sm font-semibold text-slate-600 hover:text-indigo-600 transition">Log in</a>
                <a href="register.html" class="px-4 md:px-5 py-2 md:py-2.5 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs md:text-sm font-bold shadow-lg shadow-indigo-500/30 hover:scale-105 transition-transform">Sign Up Free</a>
            `;
        }

        // Mobile Drawer Menu
        const mobileDrawerHtml = headerMenus
            .filter(m => m.visible !== false)
            .map((m, idx) => {
                const children = (m.children || []).filter(c => c.visible !== false);
                if (children.length > 0) {
                    const subHtml = children.map(c => `
                        <a href="${escapeHtml(c.url)}" ${c.newTab ? 'target="_blank" rel="noopener"' : ''}
                           class="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-600">
                            <i class="${escapeHtml(c.icon || 'fa-solid fa-folder')} w-4 text-center text-indigo-500"></i>
                            <span>${escapeHtml(c.label)}</span>
                            ${c.badge ? `<span class="ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">${escapeHtml(c.badge)}</span>` : ''}
                        </a>
                    `).join('');
                    return `
                        <div class="border-b border-slate-100 pb-2">
                            <button type="button" onclick="document.getElementById('mob-sub-${idx}').classList.toggle('hidden')"
                                class="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-50">
                                <span class="flex items-center gap-2.5">
                                    <i class="${escapeHtml(m.icon || 'fa-solid fa-circle')} w-4 text-center text-indigo-600"></i>
                                    ${escapeHtml(m.label)}
                                </span>
                                <i class="fa-solid fa-chevron-down text-xs text-slate-400"></i>
                            </button>
                            <div id="mob-sub-${idx}" class="hidden pl-4 mt-1 space-y-0.5">
                                ${subHtml}
                            </div>
                        </div>
                    `;
                }
                return `
                    <a href="${escapeHtml(m.url)}" ${m.newTab ? 'target="_blank" rel="noopener"' : ''}
                       class="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-50 border-b border-slate-100">
                        <i class="${escapeHtml(m.icon || 'fa-solid fa-circle')} w-4 text-center text-indigo-600"></i>
                        ${escapeHtml(m.label)}
                    </a>
                `;
            }).join('');

        const drawerFooterHtml = user ? `
            <div class="p-4 border-t border-slate-100 space-y-2">
                <div class="grid grid-cols-2 gap-2">
                    <a href="dashboard.html" class="py-2.5 text-center rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold">Dashboard</a>
                    <a href="orders.html" class="py-2.5 text-center rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">My Activity</a>
                </div>
                <button type="button" onclick="window.DevBoxLayout.handleLogout()" class="w-full py-2.5 text-center rounded-xl border border-red-200 text-red-600 text-xs font-bold">Logout (${escapeHtml(user.username)})</button>
            </div>
        ` : `
            <div class="p-4 border-t border-slate-100 flex gap-2">
                <a href="login.html" class="flex-1 py-2.5 text-center rounded-xl border border-slate-200 text-sm font-bold text-slate-700">Log in</a>
                <a href="register.html" class="flex-1 py-2.5 text-center rounded-xl bg-indigo-600 text-white text-sm font-bold">Sign Up</a>
            </div>
        `;

        const ann = data.announcement || {};
        const bgColors = {
            indigo: 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white',
            emerald: 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white',
            amber: 'bg-amber-500 text-slate-950',
            rose: 'bg-gradient-to-r from-rose-600 to-pink-600 text-white'
        };
        const flashSale = getActiveFlashSale ? getActiveFlashSale(data) : null;
        const flashBarHtml = flashSale ? `
            <div class="w-full px-4 py-1.5 text-center text-xs font-extrabold bg-gradient-to-r from-rose-600 via-orange-500 to-amber-500 text-white flex flex-wrap items-center justify-center gap-2">
                <span class="px-2 py-0.5 rounded-full bg-white/20 text-[10px] uppercase tracking-wider"><i class="fa-solid fa-bolt mr-1"></i>${escapeHtml(flashSale.badgeText)}</span>
                <a href="scripts.html" class="hover:underline">${escapeHtml(flashSale.title)}</a>
                ${flashSale.endsAt ? `<span id="flash-sale-countdown" class="font-mono px-2 py-0.5 rounded bg-slate-950/30 text-[11px]">--:--:--</span>` : ''}
            </div>
        ` : '';

        const topBarHtml = flashBarHtml + ((ann.topBarEnabled && ann.topBarText) ? `
            <div class="w-full px-4 py-2 text-center text-xs font-bold ${bgColors[ann.topBarBg] || bgColors.indigo} flex items-center justify-center gap-2">
                <i class="fa-solid fa-bullhorn"></i>
                ${ann.topBarUrl
                    ? `<a href="${escapeHtml(ann.topBarUrl)}" class="underline-offset-2 hover:underline">${escapeHtml(ann.topBarText)}</a>`
                    : `<span>${escapeHtml(ann.topBarText)}</span>`}
            </div>
        ` : '');

        el.className = 'sticky top-0 z-[9999] bg-white border-b border-slate-200 shadow-sm isolate';
        el.innerHTML = `
            ${topBarHtml}
            <div class="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 h-16 flex items-center justify-between gap-2 md:gap-4">
                <div class="flex items-center gap-2 sm:gap-2.5 min-w-0">
                    <button type="button" onclick="window.DevBoxLayout.toggleMobileDrawer(true)"
                        class="md:hidden w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200 transition flex-shrink-0" aria-label="Open menu">
                        <i class="fa-solid fa-bars"></i>
                    </button>
                    <a href="index.html" class="flex items-center gap-2 text-xl font-extrabold text-indigo-600 flex-shrink-0">
                        <img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(branding.siteName || 'Dev-Box')}" class="h-7 sm:h-8 max-w-[125px] sm:max-w-none object-contain">
                    </a>
                </div>

                <!-- Desktop Navigation & Search -->
                <div class="hidden md:flex items-center flex-1 max-w-3xl px-2 lg:px-6 gap-4 lg:gap-6 min-w-0">
                    <nav class="flex items-center gap-3.5 lg:gap-5 text-[13px] lg:text-sm font-semibold text-slate-600 flex-shrink-0 whitespace-nowrap">
                        ${navHtml}
                    </nav>

                    <div class="relative hidden lg:block flex-1 max-w-md">
                        <div class="flex items-center w-full bg-slate-100 hover:bg-slate-50 border border-slate-200 focus-within:bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-100 rounded-full transition-all cursor-text overflow-hidden">
                            <div class="pl-4 pr-2 text-slate-400">
                                <i class="fa-solid fa-magnifying-glass text-sm"></i>
                            </div>
                            <input type="text" id="search-input" autocomplete="off" placeholder="Search scripts..."
                                class="w-full py-2 pr-4 bg-transparent border-none outline-none focus:ring-0 text-sm text-slate-700">
                        </div>
                        <div id="search-results" class="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden hidden z-[10000]">
                            <div id="search-loading" class="hidden p-4 text-center text-sm text-slate-500"><i class="fa-solid fa-spinner fa-spin mr-2"></i> Searching...</div>
                            <div id="search-list" class="max-h-[60vh] overflow-y-auto divide-y divide-slate-50"></div>
                        </div>
                    </div>
                </div>

                <!-- User Actions -->
                <div class="flex items-center gap-1.5 sm:gap-2 md:gap-3 flex-shrink-0">
                    ${userActionsHtml}
                </div>
            </div>

            <!-- Mobile & Tablet Search + Currency Row -->
            <div class="lg:hidden px-3 sm:px-4 pb-3 relative z-50">
                <div class="flex items-center gap-2 w-full">
                    <div class="flex items-center flex-1 min-w-0 bg-slate-100 border border-slate-200 focus-within:bg-white focus-within:border-indigo-500 rounded-full transition-all overflow-hidden">
                        <div class="pl-3.5 pr-2 text-slate-400">
                            <i class="fa-solid fa-magnifying-glass text-sm"></i>
                        </div>
                        <input type="text" id="mobile-search-input" autocomplete="off" placeholder="Search scripts..."
                            class="w-full py-2 pr-3 bg-transparent border-none outline-none focus:ring-0 text-sm text-slate-700">
                    </div>
                    ${mobileCurrencyBtn}
                </div>
                <div id="mobile-search-results" class="absolute top-full left-3 right-3 sm:left-4 sm:right-4 mt-2 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden hidden z-[10000]">
                    <div id="mobile-search-list" class="max-h-[60vh] overflow-y-auto divide-y divide-slate-50"></div>
                </div>
            </div>

            <!-- Mobile Slide-over Drawer with Menus & Sub-Menus -->
            <div id="mobile-menu-drawer" class="fixed inset-0 z-[10050] hidden">
                <div class="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onclick="window.DevBoxLayout.toggleMobileDrawer(false)"></div>
                <div class="relative w-80 max-w-[85vw] h-full bg-white shadow-2xl flex flex-col">
                    <div class="p-4 border-b border-slate-100 flex items-center justify-between">
                        <img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(branding.siteName || 'Dev-Box')}" class="h-7 object-contain">
                        <button type="button" onclick="window.DevBoxLayout.toggleMobileDrawer(false)" class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                    <div class="flex-1 overflow-y-auto p-3 space-y-1">
                        ${mobileDrawerHtml}
                        <a href="events.html" class="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border-b border-amber-100">
                            <i class="fa-solid fa-crown w-4 text-center text-amber-500"></i> Events, VIP &amp; Giveaways
                        </a>
                        <a href="submit-script.html" class="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-50 border-b border-slate-100">
                            <i class="fa-solid fa-cloud-arrow-up w-4 text-center text-indigo-600"></i> Post Your Script
                        </a>
                        ${user ? `
                            <a href="dashboard.html" class="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-50 border-b border-slate-100">
                                <i class="fa-solid fa-gauge w-4 text-center text-indigo-600"></i> Dashboard
                            </a>
                            <a href="orders.html" class="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-50 border-b border-slate-100">
                                <i class="fa-solid fa-clock-rotate-left w-4 text-center text-indigo-600"></i> My Activity
                            </a>
                        ` : ''}
                        ${user && user.role === 'admin' ? `
                            <a href="admin.html" class="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-indigo-600 bg-indigo-50 mt-3">
                                <i class="fa-solid fa-gauge-high w-4 text-center"></i>
                                Admin Panel
                            </a>
                        ` : ''}
                        <button type="button" onclick="window.DevBoxLayout.triggerPwaInstall()" class="pwa-install-btn w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 mt-3 transition">
                            <i class="fa-solid fa-mobile-screen-button w-4 text-center"></i>
                            Install Dev-Box App
                        </button>
                        ${(featCfg.currency?.enabled !== false && setCurrency) ? `
                            <button type="button" onclick="window.DevBoxLayout.toggleCurrency()" class="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 mt-2 transition">
                                <span class="flex items-center gap-2.5"><i class="fa-solid fa-coins w-4 text-center"></i>Currency</span>
                                <span class="px-2.5 py-0.5 rounded-full bg-white text-indigo-700 text-xs font-extrabold border border-indigo-200">${curCode === 'BDT' ? '৳ BDT' : '$ USD'}</span>
                            </button>
                        ` : ''}
                    </div>
                    ${drawerFooterHtml}
                </div>
            </div>
        `;

        bindLiveSearch(data);
    }

    function bindLiveSearch(data) {
        const searchInput = document.getElementById('search-input');
        const mobileSearchInput = document.getElementById('mobile-search-input');
        const searchResults = document.getElementById('search-results');
        const searchList = document.getElementById('search-list');
        const searchLoading = document.getElementById('search-loading');
        const mobileSearchResults = document.getElementById('mobile-search-results');
        const mobileSearchList = document.getElementById('mobile-search-list');
        let searchTimeout;

        function performSearch(query, isMobile) {
            const q = query.trim().toLowerCase();
            if (q.length < 2) {
                if (isMobile) mobileSearchResults.classList.add('hidden');
                else searchResults.classList.add('hidden');
                return;
            }
            if (!isMobile) {
                searchResults.classList.remove('hidden');
                searchLoading.classList.add('hidden');
            } else {
                mobileSearchResults.classList.remove('hidden');
            }

            const matches = (data.scripts || [])
                .filter(s => s.status !== 'draft' && (
                    s.title.toLowerCase().includes(q) ||
                    (s.category_name || '').toLowerCase().includes(q) ||
                    (s.description || '').toLowerCase().includes(q)
                ))
                .slice(0, 8);

            let html = '';
            if (matches.length === 0) {
                html = `<div class="p-6 text-center text-sm text-slate-500">No scripts found for "<strong>${escapeHtml(query)}</strong>"</div>`;
            } else {
                html = matches.map(item => {
                    const thumb = item.thumbnail
                        ? `<img src="${escapeHtml(item.thumbnail)}" class="w-10 h-10 rounded object-cover flex-shrink-0">`
                        : `<div class="w-10 h-10 rounded bg-slate-100 flex items-center justify-center text-slate-400 flex-shrink-0"><i class="fa-solid fa-image"></i></div>`;
                    const priceText = formatPrice ? formatPrice(Number(item.min_donation || 1), data) : `$${Number(item.min_donation || 1).toFixed(2)}`;
                    const badge = item.free_via_tasks
                        ? `<span class="text-[9px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ml-2 flex-shrink-0">Free</span>`
                        : `<span class="text-[9px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-bold ml-2 flex-shrink-0">${priceText}</span>`;
                    return `<a href="script.html?slug=${encodeURIComponent(item.slug)}" class="flex items-center gap-3 p-3 hover:bg-slate-50 transition">${thumb}<div class="flex-1 min-w-0"><p class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(item.title)}</p><p class="text-xs text-slate-500">${escapeHtml(item.category_name)}</p></div>${badge}</a>`;
                }).join('');
            }
            if (isMobile) mobileSearchList.innerHTML = html;
            else searchList.innerHTML = html;
        }

        if (searchInput) {
            searchInput.addEventListener('input', function () {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => performSearch(this.value, false), 180);
            });
        }
        if (mobileSearchInput) {
            mobileSearchInput.addEventListener('input', function () {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => performSearch(this.value, true), 180);
            });
        }

        document.addEventListener('click', function (e) {
            if (searchResults && !searchResults.contains(e.target) && e.target !== searchInput) {
                searchResults.classList.add('hidden');
            }
            if (mobileSearchResults && !mobileSearchResults.contains(e.target) && e.target !== mobileSearchInput) {
                mobileSearchResults.classList.add('hidden');
            }
            const pdContainer = document.getElementById('profile-dropdown-container');
            const pd = document.getElementById('profile-dropdown');
            if (pdContainer && pd && !pdContainer.contains(e.target)) {
                pd.classList.add('hidden');
            }
            const ndContainer = document.getElementById('notif-dropdown-container');
            const nd = document.getElementById('notif-dropdown');
            if (ndContainer && nd && !ndContainer.contains(e.target)) {
                nd.classList.add('hidden');
            }
        });
    }

    function renderFooter(data, containerId = 'site-footer') {
        const el = document.getElementById(containerId);
        if (!el) return;

        const branding = data.branding || {};
        const logoSrc = branding.logoUrl || DEFAULT_LOGO;
        const parentName = branding.parentName || 'ADBOX';
        const parentUrl = branding.parentUrl || 'https://www.adbox.pro.bd';
        const footerLinks = (data.menus && data.menus.footer) || [];
        const mobileNav = (data.menus && data.menus.mobileBottom) || [];

        const linksHtml = footerLinks
            .filter(l => l.visible !== false)
            .map(l => {
                const isExt = /^https?:\/\//i.test(l.url || '');
                return `<a href="${escapeHtml(l.url)}" ${isExt ? 'target="_blank" rel="noopener"' : ''} class="hover:text-indigo-600 transition">${escapeHtml(l.label)}</a>`;
            })
            .join('');

        const mobileNavItems = mobileNav
            .filter(m => m.visible !== false)
            .slice(0, 5)
            .map(m => {
                const active = isActivePath(m.url);
                return `
                    <a href="${escapeHtml(m.url)}" class="flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${active ? 'text-indigo-600' : 'text-slate-500'}">
                        <i class="${escapeHtml(m.icon)} text-lg"></i>
                        <span>${escapeHtml(m.label)}</span>
                    </a>
                `;
            }).join('');

        el.innerHTML = `
            <footer class="bg-white border-t border-slate-200 mt-auto pb-24 md:pb-0">
                <div class="max-w-4xl mx-auto px-4 py-12 text-center">
                    <a href="index.html" class="inline-flex items-center gap-2 text-2xl font-extrabold text-slate-800 mb-3">
                        <img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(branding.siteName || 'Dev-Box')}" class="h-10 object-contain">
                    </a>

                    <div class="mb-4">
                        <a href="${escapeHtml(parentUrl)}" target="_blank" rel="noopener"
                           class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 transition">
                            <i class="fa-solid fa-layer-group text-[10px]"></i>
                            <span>A Project by ${escapeHtml(parentName)}</span>
                            <i class="fa-solid fa-arrow-up-right-from-square text-[9px] opacity-70"></i>
                        </a>
                    </div>

                    <p class="text-sm text-slate-500 leading-relaxed max-w-2xl mx-auto mb-8">
                        ${escapeHtml(branding.footerBio || '')}
                    </p>

                    <div class="flex items-center justify-center gap-4 mb-8">
                        ${branding.telegramUrl ? `<a href="${escapeHtml(branding.telegramUrl)}" target="_blank" rel="noopener" class="w-10 h-10 rounded-full bg-blue-500 text-white flex items-center justify-center hover:bg-blue-600 transition shadow-sm"><i class="fa-brands fa-telegram text-lg"></i></a>` : ''}
                        ${branding.youtubeUrl ? `<a href="${escapeHtml(branding.youtubeUrl)}" target="_blank" rel="noopener" class="w-10 h-10 rounded-full bg-red-500 text-white flex items-center justify-center hover:bg-red-600 transition shadow-sm"><i class="fa-brands fa-youtube text-lg"></i></a>` : ''}
                    </div>

                    <div class="h-px bg-slate-100 w-full mb-6"></div>

                    <div class="flex flex-col md:flex-row items-center justify-between gap-4 text-sm text-slate-500">
                        <p>${escapeHtml(branding.copyright || '© 2026 Dev-Box. All rights reserved.')} • Powered by <a href="${escapeHtml(parentUrl)}" target="_blank" rel="noopener" class="font-bold text-indigo-600 hover:underline">${escapeHtml(parentName)}</a></p>
                        <div class="flex flex-wrap justify-center gap-4">
                            ${linksHtml}
                        </div>
                    </div>
                </div>
            </footer>

            <!-- Mobile Bottom Navigation (5 Items) -->
            <nav class="md:hidden fixed bottom-0 left-0 right-0 z-[100] bg-white border-t border-slate-200 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]" style="padding-bottom: env(safe-area-inset-bottom, 0px);">
                <div class="grid grid-cols-5 h-16">
                    ${mobileNavItems}
                </div>
            </nav>

            <!-- Global Toast Notification -->
            <div id="toast" class="fixed top-20 left-1/2 -translate-x-1/2 z-[10000] transform -translate-y-20 opacity-0 transition-all duration-300 ease-out flex items-center gap-3 px-5 py-3 rounded-full bg-slate-900 text-white shadow-xl pointer-events-none">
                <div class="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center flex-shrink-0">
                    <i class="fa-solid fa-check text-xs text-white"></i>
                </div>
                <span id="toast-message" class="text-sm font-medium">Copied to clipboard!</span>
            </div>
        `;

        renderAnnouncementAndMaintenance(data);
        applyPublicTheme();
        const wg = (data && data.welcomeGuide) || {};
        if (wg.enabled !== false && wg.showModalOnLogin !== false && consumeShowWelcomeModal && consumeShowWelcomeModal()) {
            openWelcomeGuideModal(data);
        }
    }

    function openWelcomeGuideModal(dataArg) {
        const data = dataArg || lastLoadedData;
        if (!data) return;
        const wg = data.welcomeGuide || {};
        const ev = data.eventsConfig || {};
        const tgChannel = ev.telegramChannelUrl || (data.branding && data.branding.telegramUrl) || '';
        const tgGroup = ev.telegramGroupUrl || (data.branding && data.branding.telegramGroupUrl) || '';
        const existing = document.getElementById('devbox-welcome-modal');
        if (existing) existing.remove();

        const steps = (wg.instructions || []).map((line, i) => `
            <li class="flex items-start gap-2.5 text-xs text-slate-600">
                <span class="w-5 h-5 rounded-full bg-indigo-100 text-indigo-600 font-extrabold flex items-center justify-center flex-shrink-0 text-[10px]">${i + 1}</span>
                <span class="leading-relaxed">${escapeHtml(line)}</span>
            </li>
        `).join('');

        const modal = document.createElement('div');
        modal.id = 'devbox-welcome-modal';
        modal.className = 'fixed inset-0 z-[10070] flex items-center justify-center p-4';
        modal.innerHTML = `
            <div class="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onclick="document.getElementById('devbox-welcome-modal').remove()"></div>
            <div class="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 md:p-8 z-10 max-h-[90vh] overflow-y-auto">
                <button type="button" onclick="document.getElementById('devbox-welcome-modal').remove()" class="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center hover:bg-slate-200"><i class="fa-solid fa-xmark"></i></button>
                <div class="flex items-center gap-3 mb-4">
                    <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center text-xl shadow-lg flex-shrink-0">
                        <i class="fa-solid fa-rocket"></i>
                    </div>
                    <div>
                        <h3 class="text-xl font-extrabold text-slate-900">${escapeHtml(wg.title || 'Welcome to Dev-Box!')}</h3>
                        <p class="text-xs text-indigo-600 font-bold">Quick-Start Instructions &amp; Community Events</p>
                    </div>
                </div>
                <p class="text-sm text-slate-600 leading-relaxed mb-4">${escapeHtml(wg.welcomeMessage || '')}</p>
                ${steps ? `<div class="bg-slate-50 rounded-2xl p-4 border border-slate-100 mb-4"><p class="text-[11px] font-extrabold uppercase text-slate-500 mb-2.5">How to Get Started</p><ul class="space-y-2">${steps}</ul></div>` : ''}
                ${(data.hero && Array.isArray(data.hero.steps) && data.hero.steps.some(s => s.snapshotUrl)) ? `
                    <div class="mb-5">
                        <p class="text-[11px] font-extrabold uppercase text-slate-500 mb-2">Live Site Task Snapshots (Click to Enlarge)</p>
                        <div class="grid grid-cols-3 gap-2">
                            ${data.hero.steps.filter(s => s.snapshotUrl).map(s => `
                                <a href="${escapeHtml(s.snapshotUrl)}" target="_blank" rel="noopener" class="group block rounded-xl overflow-hidden border border-slate-200 hover:border-indigo-400 transition bg-slate-50">
                                    <img src="${escapeHtml(s.snapshotUrl)}" alt="${escapeHtml(s.title)}" class="w-full aspect-video object-cover">
                                    <p class="text-[10px] font-bold text-slate-700 px-1.5 py-1 truncate text-center">Step ${escapeHtml(s.num)}: ${escapeHtml(s.title)}</p>
                                </a>
                            `).join('')}
                        </div>
                    </div>
                ` : ''}
                ${(tgChannel || tgGroup) ? `
                    <div class="p-3.5 rounded-2xl bg-sky-50 border border-sky-100 mb-5">
                        <p class="text-xs font-bold text-sky-900 mb-2"><i class="fa-brands fa-telegram text-sky-500 mr-1"></i> Join Official Telegram for Giveaways &amp; Updates</p>
                        <div class="flex flex-wrap gap-2">
                            ${tgChannel ? `<a href="${escapeHtml(tgChannel)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-xl bg-sky-500 text-white text-xs font-bold hover:bg-sky-600 transition"><i class="fa-brands fa-telegram mr-1"></i> Join Channel</a>` : ''}
                            ${tgGroup ? `<a href="${escapeHtml(tgGroup)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-xl bg-white border border-sky-200 text-sky-700 text-xs font-bold hover:bg-sky-100 transition"><i class="fa-solid fa-users mr-1"></i> Join Group</a>` : ''}
                        </div>
                    </div>
                ` : ''}
                <div class="flex flex-col sm:flex-row gap-2">
                    <a href="${escapeHtml(wg.guideBtnUrl || 'scripts.html')}" onclick="document.getElementById('devbox-welcome-modal').remove()" class="flex-1 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-bold text-sm text-center shadow-md">
                        ${escapeHtml(wg.guideBtnText || 'Explore Scripts')}
                    </a>
                    <a href="events.html" onclick="document.getElementById('devbox-welcome-modal').remove()" class="flex-1 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-bold text-sm text-center hover:bg-amber-100">
                        <i class="fa-solid fa-crown mr-1 text-amber-500"></i> Events &amp; VIP
                    </a>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    function renderAnnouncementAndMaintenance(data) {
        const ann = (data && data.announcement) || {};
        const user = getCurrentUser();
        const isAdmin = user && user.role === 'admin';
        const pageName = window.location.pathname.split('/').pop() || 'index.html';
        const isAuthOrAdmin = ['admin.html', 'login.html', 'register.html'].includes(pageName);

        // Maintenance Overlay
        const existingMaint = document.getElementById('devbox-maintenance-overlay');
        if (existingMaint) existingMaint.remove();
        if (ann.maintenanceMode && !isAuthOrAdmin) {
            if (isAdmin) {
                const badge = document.createElement('div');
                badge.id = 'devbox-maintenance-overlay';
                badge.className = 'fixed bottom-20 md:bottom-4 right-4 z-[10020] px-3.5 py-2 rounded-full bg-amber-500 text-slate-950 text-xs font-extrabold shadow-lg flex items-center gap-2';
                badge.innerHTML = '<i class="fa-solid fa-wrench"></i> Maintenance Mode Active (Admin Bypass)';
                document.body.appendChild(badge);
            } else {
                const overlay = document.createElement('div');
                overlay.id = 'devbox-maintenance-overlay';
                overlay.className = 'fixed inset-0 z-[10080] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-6 text-center text-white';
                overlay.innerHTML = `
                    <div class="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
                        <div class="w-16 h-16 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-3xl mx-auto mb-5">
                            <i class="fa-solid fa-screwdriver-wrench"></i>
                        </div>
                        <h2 class="text-2xl font-extrabold mb-2">${escapeHtml(ann.maintenanceTitle || 'Scheduled Maintenance')}</h2>
                        <p class="text-sm text-slate-300 leading-relaxed mb-6">${escapeHtml(ann.maintenanceMessage || 'We are upgrading Dev-Box. Please check back shortly!')}</p>
                        <div class="flex flex-col gap-2">
                            <button type="button" onclick="window.location.reload()" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 font-bold text-sm transition">Refresh Page</button>
                            <a href="login.html" class="text-xs text-slate-400 hover:text-white pt-1">Admin Sign In</a>
                        </div>
                    </div>
                `;
                document.body.appendChild(overlay);
                return;
            }
        }

        // Announcement Popup Modal
        const existingPopup = document.getElementById('devbox-announcement-popup');
        if (existingPopup) existingPopup.remove();
        if (ann.popupEnabled && (ann.popupTitle || ann.popupMessage) && !isAuthOrAdmin) {
            const sig = `${ann.popupTitle || ''}|${ann.popupMessage || ''}`;
            if (sessionStorage.getItem('devbox_popup_dismissed') === sig) return;
            const modal = document.createElement('div');
            modal.id = 'devbox-announcement-popup';
            modal.className = 'fixed inset-0 z-[10060] flex items-center justify-center p-4';
            modal.innerHTML = `
                <div class="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onclick="window.DevBoxLayout.dismissAnnouncementPopup()"></div>
                <div id="announcement-popup-card" class="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 md:p-7 z-10 text-center">
                    <button type="button" onclick="window.DevBoxLayout.dismissAnnouncementPopup()" class="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center hover:bg-slate-200"><i class="fa-solid fa-xmark"></i></button>
                    <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center text-2xl mx-auto mb-4 shadow-lg">
                        <i class="fa-solid fa-bullhorn"></i>
                    </div>
                    <h3 class="text-xl font-extrabold text-slate-900 mb-2">${escapeHtml(ann.popupTitle || 'Announcement')}</h3>
                    <p class="text-sm text-slate-500 leading-relaxed mb-6">${escapeHtml(ann.popupMessage || '')}</p>
                    <div class="space-y-2">
                        ${ann.popupBtnText ? `
                            <a href="${escapeHtml(ann.popupBtnUrl || 'scripts.html')}" onclick="window.DevBoxLayout.dismissAnnouncementPopup()"
                               class="flex items-center justify-center w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-bold text-sm shadow-lg hover:opacity-95 transition">
                                ${escapeHtml(ann.popupBtnText)}
                            </a>
                        ` : ''}
                        <button type="button" onclick="window.DevBoxLayout.dismissAnnouncementPopup()" class="w-full py-2 text-xs font-semibold text-slate-400 hover:text-slate-700">Dismiss</button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        }
    }

    function dismissAnnouncementPopup() {
        const ann = (lastLoadedData && lastLoadedData.announcement) || {};
        const sig = `${ann.popupTitle || ''}|${ann.popupMessage || ''}`;
        sessionStorage.setItem('devbox_popup_dismissed', sig);
        const el = document.getElementById('devbox-announcement-popup');
        if (el) el.remove();
    }

    function toggleNotifDropdown() {
        const nd = document.getElementById('notif-dropdown');
        const pd = document.getElementById('profile-dropdown');
        if (pd) pd.classList.add('hidden');
        if (nd) nd.classList.toggle('hidden');
    }

    function openNotifItem(id, event, url) {
        if (markNotificationSeen && id) markNotificationSeen(id);
        if (url === '#open-welcome-guide') {
            if (event && event.preventDefault) event.preventDefault();
            const nd = document.getElementById('notif-dropdown');
            if (nd) nd.classList.add('hidden');
            openWelcomeGuideModal(lastLoadedData);
        }
    }

    function markAllNotifsRead() {
        if (markAllNotificationsSeen && lastLoadedData) {
            markAllNotificationsSeen(lastLoadedData);
            renderHeader(lastLoadedData);
            showToast('All notifications marked as read');
        }
    }

    function showToast(message) {
        const toast = document.getElementById('toast');
        const msgEl = document.getElementById('toast-message');
        if (!toast || !msgEl) return;
        msgEl.innerText = message;
        toast.classList.remove('-translate-y-20', 'opacity-0');
        toast.classList.add('translate-y-0', 'opacity-100');
        setTimeout(() => {
            toast.classList.remove('translate-y-0', 'opacity-100');
            toast.classList.add('-translate-y-20', 'opacity-0');
        }, 3000);
    }

    function copyText(text, label) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => showToast((label || 'Text') + ' copied!'));
        } else {
            showToast((label || 'Text') + ' copied!');
        }
    }

    function toggleProfileDropdown() {
        const pd = document.getElementById('profile-dropdown');
        if (pd) pd.classList.toggle('hidden');
    }

    function toggleMobileDrawer(open) {
        const drawer = document.getElementById('mobile-menu-drawer');
        if (!drawer) return;
        if (open) drawer.classList.remove('hidden');
        else drawer.classList.add('hidden');
    }

    async function handleLogout() {
        await logout();
        window.location.href = 'index.html';
    }

    // Smart iOS double-tap zoom prevention (app-like feel without blocking rapid clicks or pinch-zoom)
    (function initTouchZoomGuard() {
        let lastTouchEnd = 0;
        let lastTouchTarget = null;
        document.addEventListener('touchend', function (e) {
            if (e.touches && e.touches.length > 0) return;
            const target = e.target && e.target.closest ? e.target.closest('a, button, input, select, textarea, label, [role="button"]') : null;
            if (target) {
                lastTouchEnd = 0;
                lastTouchTarget = null;
                return;
            }
            const now = Date.now();
            if (lastTouchTarget === e.target && now - lastTouchEnd <= 300) {
                e.preventDefault();
            }
            lastTouchEnd = now;
            lastTouchTarget = e.target;
        }, { passive: false });
    })();

    function toggleCurrency() {
        if (!setCurrency || !getCurrency) return;
        const next = getCurrency(lastLoadedData) === 'BDT' ? 'USD' : 'BDT';
        setCurrency(next);
        window.location.reload();
    }

    (function startFlashSaleTicker() {
        setInterval(() => {
            const el = document.getElementById('flash-sale-countdown');
            if (!el || !lastLoadedData) return;
            const fs = getActiveFlashSale ? getActiveFlashSale(lastLoadedData) : null;
            if (!fs || !fs.endsAt) return;
            const diff = Math.max(0, new Date(fs.endsAt).getTime() - Date.now());
            if (diff <= 0) { el.textContent = 'ENDED'; return; }
            const d = Math.floor(diff / 86400000);
            const h = Math.floor((diff % 86400000) / 3600000);
            const m = Math.floor((diff % 3600000) / 60000);
            const s = Math.floor((diff % 60000) / 1000);
            const pad = n => String(n).padStart(2, '0');
            el.textContent = (d > 0 ? `${d}d ` : '') + `${pad(h)}:${pad(m)}:${pad(s)}`;
        }, 1000);
    })();

    window.showToast = showToast;
    window.copyText = copyText;
    window.DevBoxLayout = {
        syncSeoMeta,
        renderHeader,
        renderFooter,
        showToast,
        copyText,
        toggleCurrency,
        toggleProfileDropdown,
        toggleMobileDrawer,
        handleLogout,
        togglePublicTheme,
        toggleNotifDropdown,
        openNotifItem,
        markAllNotifsRead,
        dismissAnnouncementPopup,
        openWelcomeGuideModal,
        triggerPwaInstall
    };
})(window);
