/**
 * Dev-Box Pro Telegram Bot + Cloudflare Worker (All-in-One)
 * Features:
 * 1. Instant Admin Alerts + Payment Screenshot Photo (sendPhoto)
 * 2. 1-Click Approve / Reject Orders directly from Telegram inline buttons
 * 3. Auto-Post new Scripts & Custom Offers to Public Telegram Channel
 * 4. Reply to User Support Chat directly by replying to the Telegram alert
 * 5. Daily Summary Report via Cloudflare Cron Trigger (plus /report command)
 * 6. Visitor Bot Commands: /start, /latest, /vip, /search <keyword>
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
  CHANNEL_ID: '', // Optional: e.g. '@adboxchannel' or '-1001234567890' for auto-posting new scripts/offers
  SITE_URL: 'https://dev.adbox.pro.bd',
  FIREBASE_API_KEY: 'PASTE_FIREBASE_WEB_API_KEY',
  FIREBASE_PROJECT_ID: 'dev-box-80d74',
  ADMIN_EMAIL: 'admin@dev.adbox.pro.bd',
  ADMIN_PASSWORD: 'PASTE_ADMIN_FIREBASE_PASSWORD',
  WEBHOOK_SECRET: 'devbox_tg_secret_2026'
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

// --- Firestore REST Helpers ---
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
async function processOrderDecision(env, orderId, decision) {
  const token = await getAdminToken(env);
  const order = await fsGet(env, `orders/${orderId}`, token);
  if (!order) throw new Error(`Order #${orderId} not found.`);
  if (order.status === decision) return { order, already: true };

  const updates = { status: decision };
  const siteUrl = cfg(env, 'SITE_URL').replace(/\/+$/, '');
  if (decision === 'approved') {
    const special = ['VIP Access', 'Pro Monthly', 'Sponsor Request', 'Script Submission', 'TG Seller App', 'TG Seller Activity', 'Request Bounty'];
    if (order.type === 'VIP Access' && order.uid) {
      await fsPatch(env, `users/${order.uid}`, {
        vip: true,
        vipSince: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
      }, token);
      updates.deliveryNote = 'VIP Crown Lifetime Access activated via Telegram Admin!';
    } else if (order.type === 'Pro Monthly' && order.uid) {
      const ms = Date.now() + 30 * 86400000;
      await fsPatch(env, `users/${order.uid}`, { proExpiresAt: new Date(ms).toISOString(), proExpiresAtMs: ms }, token);
      updates.deliveryNote = 'Monthly Pro Pass activated for 30 days!';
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
      const siteCfg = await fsGet(env, 'config/site', token);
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
  }
  await fsPatch(env, `orders/${orderId}`, updates, token);
  return { order: Object.assign({}, order, updates), already: false };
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
        const res = await processOrderDecision(env, orderId, decision);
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
    await tgCall(env, 'sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: `<b>Welcome to Dev-Box Bot!</b>\nUse commands below to explore scripts &amp; VIP access:\n\n• <code>/latest</code> — Latest published scripts\n• <code>/vip</code> — VIP All-Access &amp; Pro Pass\n• <code>/search keyword</code> — Find scripts`,
      reply_markup: {
        inline_keyboard: [
          [{ text: '🌐 Open Dev-Box Store', url: siteUrl }],
          [{ text: '👑 Get VIP All-Access', url: `${siteUrl}/events.html#vip-access` }]
        ]
      }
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

    // Activate Telegram Webhook (visit /setup-webhook once after deploying)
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
      return new Response('Dev-Box Pro Telegram Worker Active! Visit /setup-webhook once to enable buttons & chat replies.', {
        headers: { 'Content-Type': 'text/plain', ...corsHeaders() }
      });
    }

    // Telegram Bot Incoming Updates (Buttons, Chat Replies, Commands)
    if (url.pathname === '/tg-webhook') {
      const secret = cfg(env, 'WEBHOOK_SECRET');
      const hdr = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
      if (secret && hdr && hdr !== secret) return jsonResp({ error: 'Invalid secret' }, 403);
      const update = await request.json().catch(() => ({}));
      await handleTelegramUpdate(env, update);
      return jsonResp({ ok: true });
    }

    // Site Outgoing Alerts & Channel Posts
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

    // Feature 2: Auto-Post Script / Custom Offer to Public Channel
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

    // Feature 1 + 4: Order Alert with Screenshot + 1-Click Approve / Reject Buttons
    let replyMarkup = null;
    if (meta.kind === 'order' && meta.orderId && meta.status === 'pending') {
      replyMarkup = {
        inline_keyboard: [[
          { text: '✅ Approve Order', callback_data: `approve:${meta.orderId}` },
          { text: '❌ Reject Order', callback_data: `reject:${meta.orderId}` }
        ]]
      };
    }

    // Feature 3: Tag Support Chat Alerts with #uid for Direct Reply
    let finalText = String(body.text || 'Dev-Box Alert');
    if (meta.kind === 'chat' && meta.uid) {
      finalText += `\n\n<i>Reply to this message to send an answer directly!</i>\n<code>#uid:${escHtml(meta.uid)}</code>`;
    }

    const out = await sendPhotoOrText(env, adminChatId, finalText, meta.photoDataUrl || '', replyMarkup);
    return jsonResp({ ok: !!out.ok, result: out });
  },

  // Feature 5: Cloudflare Cron Trigger Daily Report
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
