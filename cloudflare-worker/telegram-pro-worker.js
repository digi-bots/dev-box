/**
 * Dev-Box All-in-One Pro Worker (Telegram Bot + SMS Auto-Verify + Wallet + Signed Downloads + Email Receipts)
 * Features:
 * 1. Instant Admin Alerts + Payment Screenshot Photo (sendPhoto)
 * 2. 1-Click Approve / Reject Orders directly from Telegram inline buttons
 * 3. Auto-Post new Scripts & Custom Offers to Public Telegram Channel
 * 4. Reply to User Support Chat directly by replying to the Telegram alert
 * 5. Daily Summary Report via Cloudflare Cron Trigger (plus /report command)
 * 6. Visitor Bot Commands: /start (+ Mini App button), /latest, /vip, /search <keyword>
 * 7. bKash / Nagad / Rocket SMS Auto-Verify (POST /sms-webhook)
 * 8. Expiring Signed Download Links (POST /sign-download & GET /dl?token=...)
 * 9. Secure Wallet Pay (POST /wallet-pay) + Referral Commission Auto-Credit
 * 10. Automated HTML Email Receipts via Resend API (optional RESEND_API_KEY)
 *
 * Setup:
 * 1. Paste this entire file into Cloudflare Workers -> worker.js
 * 2. Fill in the CONFIG values below (or set them as Worker Environment Variables)
 * 3. Deploy -> Open https://YOUR-WORKER.workers.dev/setup-webhook in browser once!
 * 4. Optional Cron Trigger: Workers -> Triggers -> Cron Triggers -> "0 16 * * *" (10 PM BDT)
 */

const CONFIG = {
  BOT_TOKEN: 'PASTE_YOUR_BOT_TOKEN_HERE',
  ADMIN_CHAT_ID: 'PASTE_YOUR_ADMIN_CHAT_ID_HERE',
  CHANNEL_ID: '', // Optional: e.g. '@adboxchannel' or '-1001234567890'
  SITE_URL: 'https://dev.adbox.pro.bd',
  FIREBASE_API_KEY: 'PASTE_FIREBASE_WEB_API_KEY',
  FIREBASE_PROJECT_ID: 'dev-box-80d74',
  ADMIN_EMAIL: 'admin@dev.adbox.pro.bd',
  ADMIN_PASSWORD: 'PASTE_ADMIN_FIREBASE_PASSWORD',
  WEBHOOK_SECRET: 'devbox_tg_secret_2026',
  SMS_SECRET: 'devbox_sms_secret_2026',
  DOWNLOAD_SIGNING_SECRET: 'devbox_dl_sign_2026',
  RESEND_API_KEY: '', // Optional: e.g. 're_xxxx' from resend.com for automated order emails
  FROM_EMAIL: 'Dev-Box <orders@dev.adbox.pro.bd>'
};

function cfg(env, key) {
  return (env && env[key]) || CONFIG[key] || '';
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  };
}

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() }
  });
}

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// --- HMAC-SHA256 Signed Token Helpers (for Expiring Download Links) ---
function toBase64Url(bufOrStr) {
  const bytes = typeof bufOrStr === 'string' ? new TextEncoder().encode(bufOrStr) : new Uint8Array(bufOrStr);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function signPayload(payloadObj, secret) {
  const data = toBase64Url(JSON.stringify(payloadObj));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return `${data}.${toBase64Url(sig)}`;
}

async function verifyPayload(token, secret) {
  const [data, sig] = String(token || '').split('.');
  if (!data || !sig) return null;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('HMAC', key, fromBase64Url(sig), new TextEncoder().encode(data));
  if (!ok) return null;
  const obj = JSON.parse(new TextDecoder().decode(fromBase64Url(data)));
  if (!obj.exp || obj.exp < Date.now()) return null;
  return obj;
}

// --- Firestore & Auth REST Helpers ---
function fromFsVal(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFsVal);
  if ('mapValue' in v) {
    const out = {};
    const fields = v.mapValue.fields || {};
    for (const k of Object.keys(fields)) out[k] = fromFsVal(fields[k]);
    return out;
  }
  return null;
}

function fromFsDoc(doc) {
  const out = {};
  const fields = (doc && doc.fields) || {};
  for (const k of Object.keys(fields)) out[k] = fromFsVal(fields[k]);
  return out;
}

function toFsVal(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsVal) } };
  if (typeof v === 'object') {
    const fields = {};
    for (const k of Object.keys(v)) fields[k] = toFsVal(v[k]);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

async function getAdminToken(env) {
  const apiKey = cfg(env, 'FIREBASE_API_KEY');
  const email = cfg(env, 'ADMIN_EMAIL');
  const password = cfg(env, 'ADMIN_PASSWORD');
  if (!apiKey || apiKey.startsWith('PASTE_') || !password || password.startsWith('PASTE_')) {
    throw new Error('Firebase Admin credentials are not configured in Worker.');
  }
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const data = await res.json();
  if (!res.ok || !data.idToken) throw new Error(data.error?.message || 'Admin auth failed');
  return data.idToken;
}

async function verifyUserIdToken(env, idToken) {
  const apiKey = cfg(env, 'FIREBASE_API_KEY');
  if (!apiKey || !idToken) return null;
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken })
  });
  if (!res.ok) return null;
  const data = await res.json();
  const u = data.users && data.users[0];
  return u ? { uid: u.localId, email: u.email || '' } : null;
}

async function fsGet(env, path, token = '') {
  const proj = cfg(env, 'FIREBASE_PROJECT_ID');
  const url = `https://firestore.googleapis.com/v1/projects/${proj}/databases/(default)/documents/${path}`;
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(url, { headers });
  if (!res.ok) return null;
  const json = await res.json();
  if (json.documents) return json.documents.map(fromFsDoc);
  return fromFsDoc(json);
}

async function fsPatch(env, path, fieldsObj, token) {
  const proj = cfg(env, 'FIREBASE_PROJECT_ID');
  const keys = Object.keys(fieldsObj);
  const mask = keys.map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const url = `https://firestore.googleapis.com/v1/projects/${proj}/databases/(default)/documents/${path}?${mask}`;
  const fields = {};
  for (const k of keys) fields[k] = toFsVal(fieldsObj[k]);
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ fields })
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

async function fsSet(env, path, obj, token) {
  const proj = cfg(env, 'FIREBASE_PROJECT_ID');
  const url = `https://firestore.googleapis.com/v1/projects/${proj}/databases/(default)/documents/${path}`;
  const fields = {};
  for (const k of Object.keys(obj)) fields[k] = toFsVal(obj[k]);
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ fields })
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// --- Email Receipt Helper (Resend API) ---
async function sendEmailReceipt(env, toEmail, order, siteCfg) {
  const apiKey = cfg(env, 'RESEND_API_KEY');
  if (!apiKey || !toEmail) return;
  if (siteCfg && siteCfg.featuresConfig && siteCfg.featuresConfig.emailReceipts && !siteCfg.featuresConfig.emailReceipts.enabled) return;
  const siteUrl = cfg(env, 'SITE_URL').replace(/\/+$/, '');
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px">
      <h2 style="color:#4f46e5;margin:0 0 8px">Order Approved — Dev-Box</h2>
      <p style="color:#475569;font-size:14px">Hi <b>${escHtml(order.username || 'Developer')}</b>, your request has been approved!</p>
      <div style="background:#f8fafc;border-radius:12px;padding:16px;margin:16px 0;font-size:13px;color:#334155">
        <p style="margin:4px 0"><b>Order ID:</b> #${escHtml(order.id)}</p>
        <p style="margin:4px 0"><b>Item:</b> ${escHtml(order.scriptTitle || order.type)}</p>
        <p style="margin:4px 0"><b>Amount:</b> $${Number(order.amount || 0).toFixed(2)} (${escHtml(order.method || '')})</p>
        ${order.zipPassword ? `<p style="margin:4px 0"><b>ZIP Password:</b> <code>${escHtml(order.zipPassword)}</code></p>` : ''}
        ${order.licenseKey ? `<p style="margin:4px 0"><b>License Key:</b> <code>${escHtml(order.licenseKey)}</code></p>` : ''}
      </div>
      <a href="${siteUrl}/orders.html" style="display:inline-block;padding:12px 20px;background:#4f46e5;color:#fff;text-decoration:none;border-radius:10px;font-weight:bold;font-size:13px">Open My Downloads</a>
    </div>
  `;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        from: cfg(env, 'FROM_EMAIL') || 'Dev-Box <orders@dev.adbox.pro.bd>',
        to: [toEmail],
        subject: `Order #${order.id} Approved — ${order.scriptTitle || order.type}`,
        html
      })
    });
  } catch {}
}

// --- Telegram API Helpers ---
async function tgCall(env, method, payload, isForm = false) {
  const token = cfg(env, 'BOT_TOKEN');
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: isForm ? undefined : { 'Content-Type': 'application/json' },
    body: isForm ? payload : JSON.stringify(payload)
  });
  return res.json().catch(() => ({ ok: false }));
}

async function sendPhotoOrText(env, chatId, text, photoUrl, replyMarkup = null) {
  if (photoUrl) {
    try {
      const cap = String(text || '').slice(0, 1000);
      if (photoUrl.startsWith('data:image/')) {
        const m = photoUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
        if (m) {
          const bin = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
          const ext = m[1].includes('png') ? 'png' : 'jpg';
          const fd = new FormData();
          fd.append('chat_id', String(chatId));
          fd.append('photo', new Blob([bin], { type: m[1] }), `proof.${ext}`);
          fd.append('caption', cap);
          fd.append('parse_mode', 'HTML');
          if (replyMarkup) fd.append('reply_markup', JSON.stringify(replyMarkup));
          const out = await tgCall(env, 'sendPhoto', fd, true);
          if (out && out.ok) return out;
        }
      } else if (/^https?:\/\//i.test(photoUrl)) {
        const payload = { chat_id: chatId, photo: photoUrl, caption: cap, parse_mode: 'HTML' };
        if (replyMarkup) payload.reply_markup = replyMarkup;
        const out = await tgCall(env, 'sendPhoto', payload);
        if (out && out.ok) return out;
      }
    } catch {}
  }
  const msgPayload = {
    chat_id: chatId,
    text: String(text || '').slice(0, 3800),
    parse_mode: 'HTML',
    disable_web_page_preview: true
  };
  if (replyMarkup) msgPayload.reply_markup = replyMarkup;
  return tgCall(env, 'sendMessage', msgPayload);
}

// --- Business Actions ---
async function creditReferrerIfEligible(env, order, siteCfg, token) {
  const refCfg = (siteCfg && siteCfg.featuresConfig && siteCfg.featuresConfig.referrals) || {};
  if (refCfg.enabled === false || Number(order.amount || 0) <= 0 || order.method === 'Wallet Balance' || order.referralCredited) return false;
  let refUsername = order.referredBy || '';
  if (!refUsername && order.uid) {
    const buyer = await fsGet(env, `users/${order.uid}`, token);
    refUsername = (buyer && buyer.referredBy) || '';
  }
  if (!refUsername || refUsername.toLowerCase() === String(order.username || '').toLowerCase()) return false;
  const users = (await fsGet(env, 'users?pageSize=200', token)) || [];
  const referrer = users.find(u => String(u.username || '').toLowerCase() === refUsername.toLowerCase());
  if (!referrer || !referrer.uid) return false;
  const pct = Number(refCfg.commissionPct || 15);
  const comm = Number(((Number(order.amount || 0) * pct) / 100).toFixed(2));
  if (comm <= 0) return false;
  await fsPatch(env, `users/${referrer.uid}`, {
    walletBalance: Number((Number(referrer.walletBalance || 0) + comm).toFixed(2)),
    referralEarnings: Number((Number(referrer.referralEarnings || 0) + comm).toFixed(2)),
    referralCount: Number(referrer.referralCount || 0) + 1
  }, token);
  return true;
}

async function processOrderDecision(env, orderId, decision) {
  const token = await getAdminToken(env);
  const order = await fsGet(env, `orders/${orderId}`, token);
  if (!order) throw new Error(`Order #${orderId} not found.`);
  if (order.status === decision) return { order, already: true };

  const updates = { status: decision };
  const siteUrl = cfg(env, 'SITE_URL').replace(/\/+$/, '');
  const siteCfg = await fsGet(env, 'config/site', token);

  if (decision === 'approved') {
    const special = ['VIP Access', 'Pro Monthly', 'Sponsor Request', 'Script Submission', 'TG Seller App', 'TG Seller Activity', 'Request Bounty', 'Wallet Top-up', 'Bundle Pack'];
    if (order.type === 'Wallet Top-up' && order.uid) {
      const u = await fsGet(env, `users/${order.uid}`, token);
      const nextBal = Number((Number(u?.walletBalance || 0) + Number(order.amount || 0)).toFixed(2));
      await fsPatch(env, `users/${order.uid}`, { walletBalance: nextBal }, token);
      updates.deliveryNote = `$${Number(order.amount || 0).toFixed(2)} added to your Dev-Box Wallet!`;
    } else if (order.type === 'Bundle Pack' && order.uid) {
      const bSlugs = Array.isArray(order.bundleSlugs) ? order.bundleSlugs : [];
      const u = await fsGet(env, `users/${order.uid}`, token);
      const prev = Array.isArray(u?.unlockedScripts) ? u.unlockedScripts : [];
      const merged = Array.from(new Set([...prev, ...bSlugs]));
      await fsPatch(env, `users/${order.uid}`, { unlockedScripts: merged }, token);
      updates.deliveryUrl = `${siteUrl}/dashboard.html`;
      updates.deliveryNote = `Bundle Pack unlocked (${bSlugs.length} scripts ready)!`;
    } else if (order.type === 'VIP Access' && order.uid) {
      await fsPatch(env, `users/${order.uid}`, {
        vip: true,
        vipSince: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
      }, token);
      updates.deliveryNote = 'VIP Crown Lifetime Access activated!';
    } else if (order.type === 'Pro Monthly' && order.uid) {
      const days = Number(siteCfg?.eventsConfig?.proMonthly?.durationDays || 30);
      const ms = Date.now() + days * 86400000;
      await fsPatch(env, `users/${order.uid}`, { proExpiresAt: new Date(ms).toISOString(), proExpiresAtMs: ms }, token);
      updates.deliveryNote = `Monthly Pro Pass activated for ${days} days!`;
    } else if (order.type === 'TG Seller App' && order.uid) {
      const tgUser = (order.tgPayload && order.tgPayload.tgUsername) || '';
      await fsPatch(env, `users/${order.uid}`, { tgSeller: true, tgUsername: tgUser }, token);
      updates.deliveryNote = 'Telegram Shop Seller approved!';
    } else if (order.type === 'TG Seller Activity' && order.uid) {
      const u = await fsGet(env, `users/${order.uid}`, token);
      const act = order.tgActivityPayload || {};
      await fsPatch(env, `users/${order.uid}`, {
        tgSeller: true,
        tgSalesCount: Number(u?.tgSalesCount || 0) + 1,
        tgSalesVolume: Number(u?.tgSalesVolume || 0) + Number(act.saleAmount || order.amount || 0)
      }, token);
      updates.deliveryNote = 'Verified @adboxshopbot sale credited!';
    } else if (order.type === 'Script Submission' && order.scriptPayload) {
      const sp = Object.assign({}, order.scriptPayload);
      sp.id = sp.id || Date.now();
      sp.slug = sp.slug || (sp.title || 'script').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + String(sp.id).slice(-4);
      sp.status = 'published';
      sp.submittedBy = order.username || 'User';
      sp.publishedAt = new Date().toISOString();
      sp.downloads = sp.downloads || 0;
      await fsSet(env, `scripts/${sp.slug}`, sp, token);
      updates.deliveryUrl = `script.html?slug=${encodeURIComponent(sp.slug)}`;
      updates.deliveryNote = 'Your script has been published live!';
    } else if (order.type === 'Sponsor Request' && order.sponsorPayload) {
      const sponsors = Array.isArray(siteCfg?.sponsors) ? siteCfg.sponsors : [];
      const sp = order.sponsorPayload;
      const spId = 'sp-' + order.id;
      if (!sponsors.some(x => x.id === spId)) {
        sponsors.unshift({
          id: spId,
          name: sp.name || order.scriptTitle,
          url: sp.url || siteUrl,
          logoUrl: sp.logoUrl || 'assets/uploads/branding/dev-box-favicon.png',
          role: sp.role || '',
          badge: sp.pinned ? 'Pinned Sponsor' : 'Sponsored',
          pinned: !!sp.pinned,
          enabled: true
        });
        await fsPatch(env, 'config/site', { sponsors }, token);
      }
      updates.deliveryNote = 'Your sponsor card is now live on Dev-Box!';
    } else if (!special.includes(order.type) && order.scriptSlug) {
      const sec = await fsGet(env, `script_secrets/${order.scriptSlug}`, token);
      const pub = await fsGet(env, `scripts/${order.scriptSlug}`, token);
      const dl = (sec && sec.download_url) || (pub && pub.download_url) || order.deliveryUrl || '';
      const zp = (sec && sec.zip_password) || (pub && pub.zip_password) || order.zipPassword || 'dev-box-open-source';
      if (dl && dl !== '#') {
        updates.deliveryUrl = dl;
        updates.manualDelivery = false;
      }
      updates.zipPassword = zp;
      if (order.uid) {
        const u = await fsGet(env, `users/${order.uid}`, token);
        const arr = Array.isArray(u?.unlockedScripts) ? u.unlockedScripts : [];
        if (!arr.includes(order.scriptSlug)) arr.push(order.scriptSlug);
        await fsPatch(env, `users/${order.uid}`, { unlockedScripts: arr }, token);
      }
    }

    const credited = await creditReferrerIfEligible(env, order, siteCfg, token);
    if (credited) updates.referralCredited = true;

    if (order.uid) {
      const buyer = await fsGet(env, `users/${order.uid}`, token);
      if (buyer && buyer.email) {
        await sendEmailReceipt(env, buyer.email, Object.assign({}, order, updates), siteCfg);
      }
    }
  }
  await fsPatch(env, `orders/${orderId}`, updates, token);
  return { order: Object.assign({}, order, updates), already: false };
}

// --- SMS Auto-Verify Parser (bKash / Nagad / Rocket) ---
function parseMobileBankingSms(text) {
  const s = String(text || '');
  const amtMatch = s.match(/(?:received|cash\s*in|payment\s*of)\s*(?:tk|bdt)\.?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i)
    || s.match(/(?:tk|bdt)\.?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  const trxMatch = s.match(/(?:trxid|txn\s*id|txnid|trx\s*id)[:\s#-]*([A-Z0-9]{6,20})/i);
  if (!amtMatch || !trxMatch) return null;
  return {
    amountBdt: Number(amtMatch[1].replace(/,/g, '')),
    trxId: trxMatch[1].trim().toUpperCase()
  };
}

async function buildDailyReport(env) {
  const token = await getAdminToken(env);
  const [orders, users, reports, scripts] = await Promise.all([
    fsGet(env, 'orders?pageSize=200', token).then(r => r || []),
    fsGet(env, 'users?pageSize=200', token).then(r => r || []),
    fsGet(env, 'broken_reports?pageSize=100', token).then(r => r || []),
    fsGet(env, 'scripts?pageSize=200').then(r => r || [])
  ]);
  const since = Date.now() - 86400000;
  const recentOrders = orders.filter(o => new Date(o.timestamp || 0).getTime() >= since);
  const approvedRev = orders.filter(o => o.status === 'approved').reduce((s, o) => s + Number(o.amount || 0), 0);
  const todayRev = recentOrders.filter(o => o.status === 'approved').reduce((s, o) => s + Number(o.amount || 0), 0);
  const pendingCount = orders.filter(o => o.status === 'pending').length;
  const openBroken = reports.filter(b => b.status === 'open').length;
  return [
    '<b>📊 Dev-Box Daily Summary Report</b>',
    `📦 Scripts Published: <b>${scripts.filter(s => s.status !== 'draft').length}</b>`,
    `👥 Total Registered Users: <b>${users.length}</b>`,
    `🆕 Orders (Last 24h): <b>${recentOrders.length}</b> ($${todayRev.toFixed(2)})`,
    `💰 Total Approved Revenue: <b>$${approvedRev.toFixed(2)}</b>`,
    `⏳ Pending Orders: <b>${pendingCount}</b>`,
    `🔗 Open Broken Link Reports: <b>${openBroken}</b>`,
    `\n🔗 <a href="${cfg(env, 'SITE_URL')}/admin.html">Open Admin Panel</a>`
  ].join('\n');
}

async function handleTelegramUpdate(env, update) {
  const adminId = String(cfg(env, 'ADMIN_CHAT_ID'));
  const siteUrl = cfg(env, 'SITE_URL').replace(/\/+$/, '');

  // 1. Inline Button Callback (Approve / Reject Order)
  if (update.callback_query) {
    const cq = update.callback_query;
    if (String(cq.from?.id) !== adminId) {
      await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Unauthorized!', show_alert: true });
      return;
    }
    const [action, orderId] = String(cq.data || '').split(':');
    if ((action === 'approve' || action === 'reject') && orderId) {
      const decision = action === 'approve' ? 'approved' : 'rejected';
      try {
        await processOrderDecision(env, orderId, decision);
        const badge = decision === 'approved' ? '✅ APPROVED' : '❌ REJECTED';
        await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: `Order #${orderId} ${badge}!` });
        const msg = cq.message;
        const origText = msg.caption || msg.text || `Order #${orderId}`;
        const updatedText = `${origText}\n\n<b>Status: ${badge}</b>`;
        if (msg.caption !== undefined) {
          await tgCall(env, 'editMessageCaption', { chat_id: msg.chat.id, message_id: msg.message_id, caption: updatedText.slice(0, 1000), parse_mode: 'HTML' });
        } else {
          await tgCall(env, 'editMessageText', { chat_id: msg.chat.id, message_id: msg.message_id, text: updatedText.slice(0, 3800), parse_mode: 'HTML' });
        }
      } catch (e) {
        await tgCall(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Error: ' + e.message.slice(0, 120), show_alert: true });
      }
    }
    return;
  }

  const msg = update.message;
  if (!msg || !msg.text) return;
  const chatId = msg.chat.id;
  const text = msg.text.trim();

  // 2. Admin Reply to Support Chat Message
  if (String(msg.from?.id) === adminId && msg.reply_to_message) {
    const refTxt = msg.reply_to_message.text || msg.reply_to_message.caption || '';
    const m = refTxt.match(/#uid:([A-Za-z0-9_-]+)/);
    if (m) {
      try {
        const token = await getAdminToken(env);
        const id = Date.now();
        await fsSet(env, `chats/${id}`, {
          id,
          uid: m[1],
          username: 'Support Team',
          sender: 'admin',
          text,
          date: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
          timestamp: new Date().toISOString()
        }, token);
        await tgCall(env, 'sendMessage', { chat_id: chatId, text: '💬 Reply sent directly to user Support Inbox!', reply_to_message_id: msg.message_id });
      } catch (e) {
        await tgCall(env, 'sendMessage', { chat_id: chatId, text: 'Reply failed: ' + e.message });
      }
      return;
    }
  }

  // 3. Bot Commands (Visitors & Admin)
  if (text.startsWith('/start') || text.startsWith('/help')) {
    const siteCfg = await fsGet(env, 'config/site');
    const miniEnabled = siteCfg?.featuresConfig?.telegramMiniApp?.enabled !== false;
    const kb = [
      miniEnabled ? [{ text: '📱 Open Dev-Box Mini App', web_app: { url: siteUrl } }] : [],
      [{ text: '🌐 Open Website', url: siteUrl }],
      [{ text: '👑 Get VIP All-Access', url: `${siteUrl}/events.html#vip-access` }]
    ].filter(r => r.length > 0);
    await tgCall(env, 'sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: `<b>Welcome to Dev-Box Bot!</b>\nUse commands below to explore scripts &amp; VIP access:\n\n• <code>/latest</code> — Latest published scripts\n• <code>/vip</code> — VIP All-Access &amp; Pro Pass\n• <code>/search keyword</code> — Find scripts`,
      reply_markup: { inline_keyboard: kb }
    });
    return;
  }

  if (text.startsWith('/vip')) {
    const siteCfg = await fsGet(env, 'config/site');
    const vip = siteCfg?.eventsConfig?.vip || {};
    const pro = siteCfg?.eventsConfig?.proMonthly || {};
    await tgCall(env, 'sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: `<b>👑 VIP Crown &amp; Monthly Pro Pass</b>\nAccess ALL source codes with <b>1-Click (No donation or task!)</b>\n\n• <b>Monthly Pro:</b> $${Number(pro.price || 6.99).toFixed(2)} / ${Number(pro.durationDays || 30)} days\n• <b>VIP Lifetime:</b> $${Number(vip.price || 29.99).toFixed(2)} once`,
      reply_markup: { inline_keyboard: [[{ text: '🚀 Unlock VIP / Pro Now', url: `${siteUrl}/events.html#vip-access` }]] }
    });
    return;
  }

  if (text.startsWith('/latest') || text.startsWith('/search')) {
    const query = text.startsWith('/search') ? text.replace(/^\/search\s*/i, '').trim().toLowerCase() : '';
    if (text.startsWith('/search') && !query) {
      await tgCall(env, 'sendMessage', { chat_id: chatId, text: 'Usage: /search banking (or any keyword)' });
      return;
    }
    const scripts = (await fsGet(env, 'scripts?pageSize=120')) || [];
    const list = scripts
      .filter(s => s.status !== 'draft')
      .filter(s => !query || `${s.title} ${s.category_name} ${s.slug}`.toLowerCase().includes(query))
      .sort((a, b) => Number(b.id || 0) - Number(a.id || 0))
      .slice(0, 5);
    if (!list.length) {
      await tgCall(env, 'sendMessage', { chat_id: chatId, text: 'No matching scripts found.' });
      return;
    }
    const lines = list.map((s, i) => `${i + 1}. <b>${escHtml(s.title)}</b> — $${Number(s.min_donation || 1).toFixed(2)}${s.free_via_tasks ? ' (Free via Task)' : ''}\n   🔗 ${siteUrl}/script.html?slug=${encodeURIComponent(s.slug)}`);
    await tgCall(env, 'sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      text: `<b>${query ? `🔍 Results for "${escHtml(query)}"` : '🔥 Latest Scripts on Dev-Box'}</b>\n\n${lines.join('\n\n')}`
    });
    return;
  }

  if (text.startsWith('/report') && String(msg.from?.id) === adminId) {
    try {
      const rep = await buildDailyReport(env);
      await tgCall(env, 'sendMessage', { chat_id: chatId, text: rep, parse_mode: 'HTML', disable_web_page_preview: true });
    } catch (e) {
      await tgCall(env, 'sendMessage', { chat_id: chatId, text: 'Report error: ' + e.message });
    }
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders() });
    const url = new URL(request.url);

    // 1. Expiring Signed Download Redirect
    if (request.method === 'GET' && url.pathname === '/dl') {
      const tokenParam = url.searchParams.get('token') || '';
      const payload = await verifyPayload(tokenParam, cfg(env, 'DOWNLOAD_SIGNING_SECRET')).catch(() => null);
      if (!payload) {
        return new Response('Download link expired or invalid. Please click Download on Dev-Box again.', { status: 403 });
      }
      let targetUrl = payload.url || '';
      if (!targetUrl && payload.slug) {
        const adminTok = await getAdminToken(env);
        const sec = await fsGet(env, `script_secrets/${payload.slug}`, adminTok);
        const pub = await fsGet(env, `scripts/${payload.slug}`);
        targetUrl = (sec && sec.download_url) || (pub && pub.download_url) || '';
      }
      if (!targetUrl || targetUrl === '#') {
        return new Response('Download URL not found.', { status: 404 });
      }
      return Response.redirect(targetUrl, 302);
    }

    // 2. Activate Telegram Webhook
    if (request.method === 'GET' && url.pathname === '/setup-webhook') {
      const webhookUrl = `${url.origin}/tg-webhook`;
      const res = await tgCall(env, 'setWebhook', {
        url: webhookUrl,
        secret_token: cfg(env, 'WEBHOOK_SECRET'),
        allowed_updates: ['message', 'callback_query']
      });
      return jsonResp({ ok: !!res.ok, webhookUrl, telegram: res });
    }

    if (request.method === 'GET') {
      return new Response('Dev-Box All-in-One Pro Worker Active! Endpoints: /setup-webhook, /tg-webhook, /sms-webhook, /wallet-pay, /sign-download, /dl', {
        headers: { 'Content-Type': 'text/plain', ...corsHeaders() }
      });
    }

    // 3. Telegram Bot Incoming Updates
    if (url.pathname === '/tg-webhook') {
      const secret = cfg(env, 'WEBHOOK_SECRET');
      const hdr = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
      if (secret && hdr && hdr !== secret) return jsonResp({ error: 'Invalid secret' }, 403);
      const update = await request.json().catch(() => ({}));
      await handleTelegramUpdate(env, update);
      return jsonResp({ ok: true });
    }

    // 4. bKash / Nagad / Rocket SMS Auto-Verify Endpoint
    if (url.pathname === '/sms-webhook') {
      const body = await request.json().catch(() => ({}));
      if (cfg(env, 'SMS_SECRET') && body.secret !== cfg(env, 'SMS_SECRET')) {
        return jsonResp({ ok: false, error: 'Invalid SMS secret' }, 403);
      }
      const parsed = parseMobileBankingSms(body.text || body.message || '');
      if (!parsed) return jsonResp({ ok: false, skipped: 'No TrxID/Amount matched in SMS' });

      const adminTok = await getAdminToken(env);
      const siteCfg = await fsGet(env, 'config/site', adminTok);
      const bdtRate = Number(siteCfg?.featuresConfig?.currency?.bdtRate || 120);
      const tolBdt = Number(siteCfg?.featuresConfig?.smsAutoVerify?.toleranceBdt || 5);
      const orders = (await fsGet(env, 'orders?pageSize=200', adminTok)) || [];
      const match = orders.find(o =>
        String(o.status || '').toLowerCase() === 'pending' &&
        String(o.transactionId || '').trim().toUpperCase() === parsed.trxId
      );
      if (!match) return jsonResp({ ok: false, skipped: `No pending order with TrxID ${parsed.trxId}` });

      const expectedBdt = Math.round(Number(match.amount || 0) * bdtRate);
      if (parsed.amountBdt + tolBdt < expectedBdt) {
        await tgCall(env, 'sendMessage', {
          chat_id: cfg(env, 'ADMIN_CHAT_ID'),
          parse_mode: 'HTML',
          text: `⚠️ <b>SMS Amount Mismatch</b>\nOrder #${match.id} expects ~৳${expectedBdt}, SMS received ৳${parsed.amountBdt} (TrxID: <code>${parsed.trxId}</code>). Manual review needed.`
        });
        return jsonResp({ ok: false, error: 'Amount below expected BDT' });
      }
      await processOrderDecision(env, match.id, 'approved');
      await tgCall(env, 'sendMessage', {
        chat_id: cfg(env, 'ADMIN_CHAT_ID'),
        parse_mode: 'HTML',
        text: `⚡ <b>SMS Auto-Approved Order #${match.id}!</b>\nUser: @${escHtml(match.username)}\nItem: ${escHtml(match.scriptTitle || match.type)}\nTrxID: <code>${parsed.trxId}</code> • Received: <b>৳${parsed.amountBdt}</b>`
      });
      return jsonResp({ ok: true, approvedOrderId: match.id, trxId: parsed.trxId });
    }

    // 5. Generate Expiring Signed Download Link
    if (url.pathname === '/sign-download') {
      const body = await request.json().catch(() => ({}));
      const slug = String(body.slug || '').trim();
      const ttlMin = Math.max(1, Math.min(60, Number(body.ttlMinutes || 10)));
      if (!slug) return jsonResp({ ok: false, error: 'Missing slug' }, 400);
      const authUser = body.idToken ? await verifyUserIdToken(env, body.idToken) : null;
      const adminTok = await getAdminToken(env);
      const sec = await fsGet(env, `script_secrets/${slug}`, adminTok);
      const pub = await fsGet(env, `scripts/${slug}`);
      let allowed = !!body.rawUrl;
      if (authUser) {
        const u = await fsGet(env, `users/${authUser.uid}`, adminTok);
        const isVip = !!(u && (u.vip || (Number(u.proExpiresAtMs || 0) > Date.now())));
        const unlocked = Array.isArray(u?.unlockedScripts) && u.unlockedScripts.includes(slug);
        if (isVip || unlocked || (u && u.role === 'admin')) allowed = true;
      }
      if (!allowed) return jsonResp({ ok: false, error: 'Access denied' }, 403);
      const dlTarget = (sec && sec.download_url) || (pub && pub.download_url) || body.rawUrl || '';
      if (!dlTarget || dlTarget === '#') return jsonResp({ ok: false, error: 'Download URL not set' }, 404);
      const token = await signPayload({
        slug,
        url: dlTarget,
        uid: authUser ? authUser.uid : 'guest',
        exp: Date.now() + ttlMin * 60000
      }, cfg(env, 'DOWNLOAD_SIGNING_SECRET'));
      return jsonResp({ ok: true, signedUrl: `${url.origin}/dl?token=${encodeURIComponent(token)}`, expiresInMinutes: ttlMin });
    }

    // 6. Secure Wallet Balance Payment
    if (url.pathname === '/wallet-pay') {
      const body = await request.json().catch(() => ({}));
      const authUser = await verifyUserIdToken(env, body.idToken || '');
      if (!authUser) return jsonResp({ ok: false, error: 'Invalid login session.' }, 401);

      const adminTok = await getAdminToken(env);
      const u = await fsGet(env, `users/${authUser.uid}`, adminTok);
      if (!u) return jsonResp({ ok: false, error: 'User profile not found.' }, 404);
      const cost = Number(body.amount || 0);
      const bal = Number(u.walletBalance || 0);
      if (cost <= 0 || bal < cost) return jsonResp({ ok: false, error: 'Insufficient wallet balance.' }, 400);

      const newBal = Number((bal - cost).toFixed(2));
      const orderId = Date.now();
      const order = {
        id: orderId,
        uid: authUser.uid,
        username: u.username || authUser.email.split('@')[0],
        scriptSlug: body.slug || 'wallet-item',
        scriptTitle: body.scriptTitle || body.type || 'Item',
        type: body.type || 'Donation',
        method: 'Wallet Balance',
        amount: cost,
        status: 'pending',
        transactionId: `WLT-${orderId}`,
        bundleSlugs: Array.isArray(body.bundleSlugs) ? body.bundleSlugs : [],
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
        timestamp: new Date().toISOString()
      };
      await fsPatch(env, `users/${authUser.uid}`, { walletBalance: newBal }, adminTok);
      await fsSet(env, `orders/${orderId}`, order, adminTok);
      const res = await processOrderDecision(env, orderId, 'approved');
      await tgCall(env, 'sendMessage', {
        chat_id: cfg(env, 'ADMIN_CHAT_ID'),
        parse_mode: 'HTML',
        text: `💳 <b>Wallet Instant Payment (#${orderId})</b>\nUser: @${escHtml(order.username)}\nItem: ${escHtml(order.scriptTitle)}\nPaid: <b>$${cost.toFixed(2)}</b> (New Bal: $${newBal.toFixed(2)})`
      });
      return jsonResp({ ok: true, newBalance: newBal, order: res.order });
    }

    // 7. Site Outgoing Alerts & Channel Posts
    const body = await request.json().catch(() => ({}));
    const action = body.action || 'alert';
    const meta = body.meta || {};
    const adminChatId = cfg(env, 'ADMIN_CHAT_ID');
    const siteUrl = cfg(env, 'SITE_URL').replace(/\/+$/, '');

    if (action === 'daily_report') {
      const rep = await buildDailyReport(env);
      const out = await tgCall(env, 'sendMessage', { chat_id: adminChatId, text: rep, parse_mode: 'HTML', disable_web_page_preview: true });
      return jsonResp({ ok: !!out.ok });
    }

    if (meta.kind === 'channel_post') {
      const targetChannel = cfg(env, 'CHANNEL_ID') || adminChatId;
      const postUrl = meta.url || siteUrl;
      const caption = [
        `<b>🚀 ${escHtml(meta.title || 'New Release on Dev-Box')}</b>`,
        meta.category ? `📁 Category: <b>${escHtml(meta.category)}</b>` : '',
        meta.price !== undefined ? `💎 Min Donation: <b>$${Number(meta.price || 1).toFixed(2)}</b>${meta.freeViaTasks ? ' • 🎁 <i>Free via Tasks!</i>' : ''}` : '',
        meta.description ? `\n${escHtml(String(meta.description).slice(0, 260))}` : ''
      ].filter(Boolean).join('\n');
      const kb = { inline_keyboard: [[{ text: '📥 Get Source Code / Offer', url: postUrl }]] };
      const out = await sendPhotoOrText(env, targetChannel, caption, meta.thumbnailUrl || '', kb);
      return jsonResp({ ok: !!out.ok, result: out });
    }

    let replyMarkup = null;
    if (meta.kind === 'order' && meta.orderId && meta.status === 'pending') {
      replyMarkup = {
        inline_keyboard: [[
          { text: '✅ Approve Order', callback_data: `approve:${meta.orderId}` },
          { text: '❌ Reject Order', callback_data: `reject:${meta.orderId}` }
        ]]
      };
    }

    let finalText = String(body.text || 'Dev-Box Alert');
    if (meta.kind === 'chat' && meta.uid) {
      finalText += `\n\n<i>Reply to this message to send an answer directly!</i>\n<code>#uid:${escHtml(meta.uid)}</code>`;
    }

    const out = await sendPhotoOrText(env, adminChatId, finalText, meta.photoDataUrl || '', replyMarkup);
    return jsonResp({ ok: !!out.ok, result: out });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      try {
        const rep = await buildDailyReport(env);
        await tgCall(env, 'sendMessage', {
          chat_id: cfg(env, 'ADMIN_CHAT_ID'),
          text: rep,
          parse_mode: 'HTML',
          disable_web_page_preview: true
        });
      } catch {}
    })());
  }
};
