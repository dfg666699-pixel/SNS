/* ================================================================
   صفحهٔ حکم Vexon — runtime v5.0
   ✅ بادبزنی مطابق HTML مرجع دقیق
   ✅ ۵ کارت برای انتخاب خال، ۱۳ کارت برای شروع
   ✅ خال‌ها مرتب: خشت، دل، گشنیز، پیک
   ✅ کارت‌ها از پایین خارج از کادر
   ✅ درگ دراپ موبایل با انیمیشن
   ✅ کارت‌های وسط میز تصادفی
   ✅ افکت شکستن میز
   ✅ چت + ایموجی + ویس
   ✅ شروع خودکار با ۴ بازیکن
   ✅ اسم متحرک برای اسم‌های طولانی
   ✅ تاج زیر اسم
   ✅ هدر لاغر و حرفه‌ای
   ✅ پشتیبانی از تمام فرمت‌های عکس پروفایل
   ✅ آلرت بازی فعال
   ✅ حداقل ۱۰۰ الماس
================================================================ */
(function () {
    'use strict';

    const STANDALONE = window.VEXON_HOKM_STANDALONE === true;

    const H = {
        token:      null,
        mode:       'list',
        me_uid:     null,
        amount:     100,
        rounds:     7,
        last_state: null,
        poll_timer: null,
        chat_timer: null,
        selected_card: null,
        app_url:    window.VEXON_CONFIG?.API_BASE || '',
        hand_order: [],
        last_chat_ts: 0,
        table_crack_timer: null,
        prev_trick_len: 0,
        rendered_chat_keys: new Set(),
        chat_unread: 0,
    };

    const fmt  = (n) => Number(n || 0).toLocaleString('en-US');
    const suit_color = (s) => (s === '♦' || s === '♥') ? 'red' : 'black';
    const suit_emoji = (s) => ({ '♠':'♠️','♥':'♥️','♦':'♦️','♣':'♣️' }[s] || s);
    const suit_fa    = (s) => ({ '♦':'خشت','♥':'دل','♣':'گشنیز','♠':'پیک' }[s] || s);

    const RANK_TO_FILE = {
        'A':'1', '2':'2', '3':'3', '4':'4', '5':'5', '6':'6', '7':'7',
        '8':'8', '9':'9', '10':'10', 'J':'11', 'Q':'12', 'K':'13'
    };
    const SUIT_TO_FILE = { '♠':'spades', '♥':'hearts', '♦':'diamonds', '♣':'clubs' };

    function card_svg_url(rank, suit) {
        const r = RANK_TO_FILE[rank];
        const s = SUIT_TO_FILE[suit];
        if (!r || !s) return null;
        return `./assets/hokm-ui/default/${r}-${s}.svg`;
    }

    // ✅ ترتیب خال‌ها مطابق HTML مرجع: خشت، دل، گشنیز، پیک
    const SUIT_ORDER = { '♦': 0, '♥': 1, '♣': 2, '♠': 3 };
    const RANK_ORDER = {
        '2':1,'3':2,'4':3,'5':4,'6':5,'7':6,'8':7,'9':8,'10':9,
        'J':10,'Q':11,'K':12,'A':13
    };

    function suit_sort(a, b) {
        const sd = (SUIT_ORDER[a.suit] ?? 0) - (SUIT_ORDER[b.suit] ?? 0);
        if (sd !== 0) return sd;
        return (RANK_ORDER[a.rank] ?? 0) - (RANK_ORDER[b.rank] ?? 0);
    }

    function get_tg_photo_url() {
        try {
            const u = window.Telegram?.WebApp?.initDataUnsafe?.user;
            if (u?.photo_url) return u.photo_url;
            return '';
        } catch (e) {
            return '';
        }
    }

    function first_name(full) {
        if (!full) return '—';
        return String(full).trim().split(/\s+/)[0].slice(0, 14);
    }

    function $(id) { return document.getElementById(id); }

    function standalone_url(token, spectate) {
        return `./hokm.html#hokm/${encodeURIComponent(token)}${spectate ? '?spectate=1' : ''}`;
    }

    function redirect_to_standalone(token, spectate) {
        window.location.replace(standalone_url(token, spectate));
    }

    function show(id) {
        ['hokmInit','hokmTablesView','hokmGameView','hokmResultView'].forEach(k => {
            const el = $(k);
            if (el) el.style.display = (k === id) ? '' : 'none';
        });
    }

    function toast(msg, ms = 2400) {
        const t = $('toast');
        if (!t) return;
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(toast._t);
        toast._t = setTimeout(() => t.classList.remove('show'), ms);
    }

    async function api(path, opts = {}) {
        const cfg = window.VEXON_CONFIG || {};
        const BASE = (cfg.API_BASE || '') + (cfg.API_PREFIX || '/api/miniapp');
        const initData = (window.Telegram?.WebApp?.initData) || '';
        const headers = Object.assign(
            {
                'Content-Type': 'application/json',
                'X-Telegram-Init-Data': initData,
            },
            opts.headers || {},
        );
        const res = await fetch(BASE + path, {
            method: opts.method || 'GET',
            headers,
            body: opts.body ? JSON.stringify(opts.body) : undefined,
            credentials: 'same-origin',
        });
        let data;
        try { data = await res.json(); } catch { data = {}; }
        if (!res.ok) {
            const m = (data && data.message) || (data && data.error) || ('HTTP ' + res.status);
            throw new Error(m);
        }
        return data;
    }

    function read_hash() {
        const h = window.location.hash || '';
        const m = h.match(/^#hokm\/([^?]+)/);
        if (!m) return null;
        const token = decodeURIComponent(m[1]);
        const params = new URLSearchParams(h.split('?')[1] || '');
        const spectate = params.get('spectate') === '1';
        return { token, spectate };
    }

    function read_start_param() {
        try {
            const sp = (window.Telegram?.WebApp?.initDataUnsafe?.start_param || '').trim();
            if (!sp) return null;
            let spectate = false;
            let token = sp;
            if (sp.startsWith('watch_') || sp.startsWith('watch-')) {
                spectate = true;
                token = sp.substring(6);
            } else if (sp.startsWith('join_') || sp.startsWith('join-')) {
                spectate = false;
                token = sp.substring(5);
            }
            if (!token) return null;
            return { token, spectate };
        } catch (e) {
            return null;
        }
    }

    async function bootstrap() {
        const sub = read_start_param() || read_hash();
        if (sub && sub.token) {
            H.token = sub.token;
            H.mode  = sub.spectate ? 'spectate' : 'play';
            try {
                window.location.hash = `#hokm/${encodeURIComponent(sub.token)}${sub.spectate ? '?spectate=1' : ''}`;
            } catch (e) { /* ignore */ }
            show('hokmGameView');
            if (!sub.spectate) {
                try {
                    await api('/hokm/join', { method: 'POST', body: { token: sub.token, photo_url: get_tg_photo_url() } });
                } catch (e) {
                    if (e.message && (e.message.includes('already_joined') || e.message.includes('full') || e.message.includes('finished'))) {
                        // ok
                    } else if (e.message && e.message.includes('active_game_exists')) {
                        // ✅ آلرت بازی فعال
                        toast('⚠️ شما یک بازی فعال دارید! به عنوان تماشاچی می‌شوید', 4000);
                        H.mode = 'spectate';
                    } else if (e.message && e.message.includes('no_diamonds')) {
                        toast('❌ موجودی الماس کافی نیست — تماشاچی می‌شوید', 3500);
                        H.mode = 'spectate';
                    } else if (e.message && e.message.includes('not_registered')) {
                        toast('❌ ابتدا در ربات ثبت‌نام کنید', 3500);
                    } else if (e.message && e.message.includes('already_started')) {
                        // بازی شروع شده — تماشاچی
                        H.mode = 'spectate';
                    }
                }
            }
            await refresh_state();
            start_polling();
            start_chat_polling();
        } else {
            H.mode = 'list';
            show('hokmTablesView');
            await load_my_balance();
            await render_tables();
        }
    }

    async function load_my_balance() {
        try {
            const me = await api('/me');
            H.me_uid = me.uid;
            const el = $('hokmMyDiamonds');
            if (el) el.textContent = fmt(me.diamonds ?? me.coins) + ' الماس';
        } catch (e) {
            const el = $('hokmMyDiamonds');
            if (el) el.textContent = '—';
        }
    }

    async function render_tables() {
        const list = $('hokmTablesList');
        if (!list) return;
        list.innerHTML = '<div class="hokm-empty">در حال بارگذاری میزها...</div>';
        try {
            const data = await api('/hokm/list');
            const tables = data.tables || [];
            if (!tables.length) {
                list.innerHTML = '<div class="hokm-empty">میز فعالی نیست — اولین نفر باش!</div>';
                return;
            }
            list.innerHTML = '';
            for (const t of tables) {
                list.appendChild(render_table_item(t));
            }
        } catch (e) {
            list.innerHTML = '<div class="hokm-empty">خطا در بارگذاری: ' + e.message + '</div>';
        }
    }

    function render_table_item(t) {
        const wrap = document.createElement('div');
        wrap.className = 'hokm-table-item' + (t.is_full ? ' full' : '');
        const creators = t.players.map(p => sanitize(first_name(p.name)) + (p.left ? ' (خروج)' : '')).join('، ');
        const empty = t.empty_seats;
        const html = `
            <div class="hokm-table-info">
                <div class="hokm-table-title">🎴 میز ${fmt(t.amount)} الماس</div>
                <div class="hokm-table-meta">👥 ${fmt(t.players.length)}/۴ نفر · ${empty ? empty + '❌ صندلی خالی' : 'پُر شده'}</div>
                <div class="hokm-table-meta">🎯 ${fmt(t.rounds || 7)} دست · جایزه ${fmt(t.total_prize)} الماس</div>
                <div class="hokm-table-meta">سازنده: ${creators || '—'}</div>
            </div>
            <div class="hokm-table-actions"></div>
        `;
        wrap.innerHTML = html;
        const actions = wrap.querySelector('.hokm-table-actions');
        if (!t.is_full && !t.started) {
            const joinBtn = document.createElement('button');
            joinBtn.className = 'hokm-mini-btn primary';
            joinBtn.textContent = '🎴 پیوستن';
            joinBtn.onclick = () => join_table(t.token);
            actions.appendChild(joinBtn);
        }
        const spBtn = document.createElement('button');
        spBtn.className = 'hokm-mini-btn';
        spBtn.textContent = '👁 تماشا';
        spBtn.onclick = () => spectate_table(t.token);
        actions.appendChild(spBtn);
        return wrap;
    }

    function sanitize(s) {
        if (!s) return '';
        const div = document.createElement('div');
        div.textContent = String(s).slice(0, 32);
        return div.innerHTML;
    }

    function escape_attr(s) {
        if (s == null) return '';
        const div = document.createElement('div');
        div.textContent = String(s);
        return div.innerHTML;
    }

    function player_initials(name) {
        const txt = String(name || '').trim();
        if (!txt) return '👤';
        return txt[0] || '👤';
    }

    // ✅ پشتیبانی از تمام فرمت‌های عکس پروفایل
    function avatar_markup(player) {
        if (player?.is_bot) {
            return '<span aria-hidden="true">🤖</span>';
        }
        const photo = String(player?.photo_url || '').trim();
        if (photo) {
            const alt = escape_attr(first_name(player?.name) || 'user');
            return `<img src="${escape_attr(photo)}" alt="${alt}" onerror="this.style.display='none';this.nextSibling.style.display='flex'"><span aria-hidden="true" style="display:none;width:100%;height:100%;align-items:center;justify-content:center">${sanitize(player_initials(player?.name))}</span>`;
        }
        return `<span aria-hidden="true">${sanitize(player_initials(player?.name))}</span>`;
    }

    async function join_table(token) {
        try {
            await api('/hokm/join', { method: 'POST', body: { token, photo_url: get_tg_photo_url() } });
            H.token = token;
            H.mode = 'play';
            window.location.hash = `#hokm/${encodeURIComponent(token)}`;
            show('hokmGameView');
            await refresh_state();
            start_polling();
            start_chat_polling();
            toast('✅ به میز پیوستی');
        } catch (e) {
            if (e.message && e.message.includes('active_game_exists')) {
                toast('⚠️ شما یک بازی فعال دارید! ابتدا بازی قبلی را پایان دهید', 4000);
            } else {
                toast('❌ ' + e.message, 3500);
            }
        }
    }

    async function spectate_table(token) {
        H.token = token;
        H.mode = 'spectate';
        window.location.hash = `#hokm/${encodeURIComponent(token)}?spectate=1`;
        show('hokmGameView');
        await refresh_state();
        start_polling();
        start_chat_polling();
    }

    function setup_create_ui() {
        document.querySelectorAll('.hokm-amt-chip').forEach(btn => {
            btn.onclick = () => {
                document.querySelectorAll('.hokm-amt-chip').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                H.amount = parseInt(btn.dataset.amt, 10);
                const inp = $('hokmAmountInput');
                if (inp) inp.value = '';
            };
        });
        const inp = $('hokmAmountInput');
        if (inp) {
            inp.oninput = () => {
                if (inp.value) {
                    document.querySelectorAll('.hokm-amt-chip').forEach(b => b.classList.remove('active'));
                    H.amount = Math.max(100, parseInt(inp.value, 10) || 100);
                }
            };
        }
        document.querySelectorAll('.hokm-rounds-chip').forEach(btn => {
            btn.onclick = () => {
                document.querySelectorAll('.hokm-rounds-chip').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                H.rounds = parseInt(btn.dataset.rounds, 10);
            };
        });
        const createBtn = $('hokmCreateBtn');
        if (createBtn) createBtn.onclick = create_table;
    }

    async function create_table() {
        const btn = $('hokmCreateBtn');
        if (btn) { btn.disabled = true; btn.textContent = '⏳ در حال ساخت...'; }
        try {
            const r = await api('/hokm/create', {
                method: 'POST', body: { amount: H.amount, rounds: H.rounds, photo_url: get_tg_photo_url() },
            });
            H.token = r.token;
            H.mode  = 'play';
            window.location.hash = `#hokm/${encodeURIComponent(r.token)}`;
            show('hokmGameView');
            await refresh_state();
            start_polling();
            start_chat_polling();
            toast('🎴 میز ساخته شد! منتظر بقیه بازیکنان باش');
        } catch (e) {
            toast('❌ ' + e.message, 4000);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '🎴 ساخت میز و ورود'; }
        }
    }

    function start_polling() {
        stop_polling();
        H.poll_timer = setInterval(() => {
            refresh_state().catch(() => {});
        }, 1500);
    }
    function stop_polling() {
        if (H.poll_timer) { clearInterval(H.poll_timer); H.poll_timer = null; }
    }

    function start_chat_polling() {
        stop_chat_polling();
        H.chat_timer = setInterval(() => {
            fetch_chat_messages().catch(() => {});
        }, 2500);
    }
    function stop_chat_polling() {
        if (H.chat_timer) { clearInterval(H.chat_timer); H.chat_timer = null; }
    }

    async function fetch_chat_messages() {
        if (!H.token) return;
        try {
            const r = await api(`/hokm/chat/list?token=${encodeURIComponent(H.token)}&since=${H.last_chat_ts}`);
            if (r.messages && r.messages.length > 0) {
                render_chat_messages(r.messages);
                H.last_chat_ts = Math.max(H.last_chat_ts, r.messages[r.messages.length - 1].ts || 0);
            }
        } catch (e) { /* ignore */ }
    }

    function render_chat_messages(messages) {
        const container = $('hokmChatMessages');
        if (!container || !Array.isArray(messages) || !messages.length) return;
        let appended = 0;
        let unreadAdded = 0;
        for (const msg of messages) {
            const key = chat_message_key(msg);
            if (!key || H.rendered_chat_keys.has(key)) continue;
            H.rendered_chat_keys.add(key);
            const div = document.createElement('div');
            div.className = 'hokm-chat-msg' + (msg.uid === H.me_uid ? ' me' : '');
            const name = sanitize(first_name(msg.name));
            let content = '';
            if (msg.type === 'voice') {
                content = `🎤 <span class="hokm-chat-name">${name}</span>: <audio src="${escape_attr(msg.text)}" controls style="width:100%;height:20px"></audio>`;
            } else {
                content = `<span class="hokm-chat-name">${name}</span>: ${sanitize(msg.text)}`;
            }
            div.innerHTML = content;
            container.appendChild(div);
            appended += 1;
            if (msg.uid !== H.me_uid && is_chat_collapsed()) unreadAdded += 1;
        }
        if (unreadAdded > 0) set_chat_unread(H.chat_unread + unreadAdded);
        if (appended > 0) {
            container.scrollTop = container.scrollHeight;
        }
        while (container.children.length > 30) {
            container.removeChild(container.firstChild);
        }
    }

    async function send_chat_message(text, type) {
        if (!H.token || !text) return;
        try {
            const body = { token: H.token, text, type: type || 'text' };
            const r = await api('/hokm/chat', { method: 'POST', body });
            if (r.message) {
                render_chat_messages([r.message]);
                H.last_chat_ts = r.message.ts || H.last_chat_ts;
            } else if (r.messages && r.messages.length) {
                render_chat_messages(r.messages);
                H.last_chat_ts = r.messages[r.messages.length - 1].ts || H.last_chat_ts;
            }
            mark_chat_read();
        } catch (e) {
            toast('❌ خطا در ارسال پیام', 2000);
        }
    }

    async function refresh_state() {
        if (!H.token) return;
        try {
            const r = await api(`/hokm/state?token=${encodeURIComponent(H.token)}${
                H.mode === 'spectate' ? '&spectate=1' : ''
            }`);
            render_state(r.game, r.spectator, r.is_participant);
        } catch (e) {
            if (e.message && (e.message.includes('not_found') || e.message.includes('not found'))) {
                stop_polling();
                stop_chat_polling();
                H.token = null;
                H.mode = 'list';
                window.location.hash = '';
                show('hokmTablesView');
                await load_my_balance();
                await render_tables();
                toast('این میز دیگر در دسترس نیست', 3000);
            }
        }
    }

    async function render_state(game, spectator, is_participant) {
        H.last_state = game;
        if (!game) return;

        if (game.finished) {
            stop_polling();
            stop_chat_polling();
            show('hokmResultView');
            render_result(game);
            return;
        }

        show('hokmGameView');

        $('hokmScoreRed').textContent  = fmt(game.scores?.red  || 0);
        $('hokmScoreBlue').textContent = fmt(game.scores?.blue || 0);
        $('hokmPrizeLabel').textContent = `💎 جایزه: ${fmt(game.total_prize)} · سهم ${fmt(game.share)}`;

        render_header_status(game, spectator, is_participant);

        if (Array.isArray(game.chat_messages) && game.chat_messages.length) {
            render_chat_messages(game.chat_messages);
            const lastMsg = game.chat_messages[game.chat_messages.length - 1];
            if (lastMsg && lastMsg.ts) H.last_chat_ts = Math.max(H.last_chat_ts, lastMsg.ts);
        }

        // ✅ هدر لاغر — تنظیم ارزان
        const headerEl = $('hokmHeader');
        const tableEl  = $('hokmTable');
        if (headerEl && tableEl) {
            const hh = headerEl.offsetHeight;
            tableEl.style.top = hh + 'px';
            document.documentElement.style.setProperty('--header-h', hh + 'px');
        }

        render_trump_suit(game);
        render_seats(game);
        render_trick(game);
        render_my_hand(game, spectator, is_participant);
        render_suit_chooser(game, spectator, is_participant);
        render_actions(game, spectator, is_participant);
    }

    function render_header_status(game, spectator, is_participant) {
        const statusEl = $('hokmStatusRow');
        if (!statusEl) return;

        const players_count = game.players.filter(p => p && !p.left).length;

        if (game.phase === 'waiting') {
            statusEl.innerHTML =
                `⏳ در انتظار بازیکنان &nbsp;·&nbsp; <strong>${players_count}/۴</strong> — بازی خودکار شروع می‌شود`;
        } else if (game.phase === 'choosing_hakem') {
            statusEl.innerHTML = '👑 در حال تعیین حاکم...';
        } else if (game.phase === 'choosing_suit') {
            const hakem = game.players.find(p => p && p.uid === game.hakem_uid);
            const hname = hakem ? sanitize(first_name(hakem.name)) : 'حاکم';
            statusEl.innerHTML = `🎯 <span class="hokm-turn-name">${hname}</span> در حال انتخاب خال حکم است`;
        } else if (game.phase === 'playing') {
            const suit_txt = game.hakem_suit
                ? ` · حکم: ${suit_emoji(game.hakem_suit)} ${suit_fa(game.hakem_suit)}`
                : '';
            if (game.turn_seat != null) {
                const cur = game.players[game.turn_seat];
                if (cur) {
                    if (cur.uid === game.me_uid) {
                        statusEl.innerHTML = `<span class="hokm-my-turn">🎮 نوبت شماست</span>${suit_txt}`;
                    } else {
                        statusEl.innerHTML = `⏳ نوبت <span class="hokm-turn-name">${sanitize(first_name(cur.name))}</span>${suit_txt}`;
                    }
                } else {
                    statusEl.innerHTML = `🎴 بازی در جریان${suit_txt}`;
                }
            } else {
                statusEl.innerHTML = `🎴 بازی در جریان${suit_txt}`;
            }
        } else {
            statusEl.textContent = phase_text(game.phase);
        }
    }

    function render_trump_suit(game) {
        const img = $('hokmTrumpSuit');
        if (!img) return;
        if (game.hakem_suit) {
            const suit_file = { '♠':'spades','♥':'hearts','♦':'diamonds','♣':'clubs' }[game.hakem_suit];
            if (suit_file) {
                img.src = `./assets/hokm-ui/suits/${suit_file}.png`;
                img.style.display = '';
                img.classList.add('visible');
            }
        } else {
            img.style.display = 'none';
            img.classList.remove('visible');
        }
    }

    function phase_text(p) {
        switch (p) {
            case 'waiting':         return '⏳ در انتظار بازیکنان';
            case 'choosing_hakem':  return '👑 در حال تعیین حاکم';
            case 'choosing_suit':   return '🎯 حاکم در حال انتخاب خال';
            case 'playing':         return '🎴 بازی در جریان';
            case 'finished':        return '🏁 پایان';
            default: return p || '—';
        }
    }


    function chat_message_key(msg) {
        if (!msg) return '';
        return [msg.uid || 0, msg.ts || 0, msg.type || '', msg.text || ''].join('|');
    }

    function is_chat_collapsed() {
        const body = $('hokmChatBody');
        return !body || body.style.display === 'none';
    }

    function set_chat_unread(count) {
        H.chat_unread = Math.max(0, Number(count) || 0);
        const badge = $('hokmChatBadge');
        const title = $('hokmChatHeaderTitle');
        const panel = $('hokmChatPanel');
        if (badge) {
            badge.style.display = H.chat_unread > 0 ? 'inline-flex' : 'none';
            badge.textContent = H.chat_unread > 99 ? '99+' : String(H.chat_unread);
        }
        if (panel) panel.classList.toggle('has-unread', H.chat_unread > 0);
        if (title && !title.dataset.boundBadge && badge && badge.parentElement !== title) {
            title.appendChild(badge);
            title.dataset.boundBadge = '1';
        }
    }

    function mark_chat_read() {
        set_chat_unread(0);
    }

    function deterministic_trick_position(signature, idx) {
        const src = `${signature}#${idx}`;
        let seed = 0;
        for (let i = 0; i < src.length; i++) {
            seed = ((seed * 31) + src.charCodeAt(i)) >>> 0;
        }
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        return {
            angle: (rand() - 0.5) * 22,
            offsetX: (rand() - 0.5) * 22,
            offsetY: (rand() - 0.5) * 16,
        };
    }

    function render_seats(game) {
        const me_uid = game.me_uid;
        let my_seat_index = -1;
        for (let i = 0; i < game.players.length; i++) {
            const p = game.players[i];
            if (p && p.uid === me_uid) { my_seat_index = i; break; }
        }

        const rotated = [];
        if (my_seat_index >= 0 && my_seat_index !== 2) {
            const offset = (my_seat_index - 2 + 4) % 4;
            for (let i = 0; i < 4; i++) rotated.push(game.players[(i + offset) % 4] || null);
        } else {
            for (let i = 0; i < 4; i++) rotated.push(game.players[i] || null);
        }

        for (let i = 0; i < 4; i++) {
            const seatEl = $('hokmSeat' + i);
            if (!seatEl) continue;
            const p = rotated[i];

            seatEl.classList.remove('empty','me','turn','hakem','left');

            const avatarEl  = seatEl.querySelector('.hokm-seat-avatar');
            const nameEl    = seatEl.querySelector('.hokm-seat-name');

            if (!p) {
                seatEl.classList.add('empty');
                if (avatarEl) avatarEl.innerHTML = '<span>👤</span>';
                if (nameEl) nameEl.innerHTML = '<span class="hokm-seat-name-text">⏳ خالی</span>';
                continue;
            }

            if (p.is_hakem) seatEl.classList.add('hakem');
            if (me_uid && p.uid === me_uid) seatEl.classList.add('me');
            if (p.left) seatEl.classList.add('left');

            if (game.phase === 'playing' && game.turn_seat != null) {
                const turn_p = game.players[game.turn_seat];
                if (turn_p && p.uid === turn_p.uid && !p.left) seatEl.classList.add('turn');
            }

            if (avatarEl) avatarEl.innerHTML = avatar_markup(p);

            const is_me = me_uid && p.uid === me_uid;
            const team_class = (p.seat % 2 === 0) ? 'red' : 'blue';
            // ✅ تاج دقیق زیر اسم — مطابق HTML
            const crown_html = p.is_hakem ? '<span class="hokm-crown">👑</span>' : '';
            const name_str = is_me ? 'You' : sanitize(first_name(p.name)) + (p.left ? ' ❌' : '');

            // ✅ اسم متحرک برای اسم‌های طولانی
            const is_long = name_str.length > 8;
            const name_class = is_long ? 'hokm-seat-name-text hokm-scroll-name' : 'hokm-seat-name-text';

            if (nameEl) {
                nameEl.innerHTML =
                    `<span class="hokm-team-dot ${team_class}"></span>` +
                    crown_html +
                    `<span class="${name_class}">${name_str}</span>`;
            }
        }
    }

    function render_trick(game) {
        const stack = $('hokmTrickStack');
        if (!stack) return;

        const prevLen = H.prev_trick_len;
        const curLen = (game.current_trick || []).length;

        if (prevLen >= 4 && curLen === 0) {
            trigger_table_crack();
        }
        H.prev_trick_len = curLen;

        stack.innerHTML = '';
        if (!game.current_trick || !game.current_trick.length) return;

        const signature = game.current_trick
            .map((play, idx) => `${idx}:${play.seat}:${play.card.rank}${play.card.suit}`)
            .join('|');

        game.current_trick.forEach((play, idx) => {
            const el = document.createElement('div');
            el.className = 'hokm-trick-card' + (play.winner ? ' winner' : '');
            const pos = deterministic_trick_position(signature, idx);
            el.style.transform = `rotate(${pos.angle}deg) translate(${pos.offsetX}px, ${pos.offsetY}px)`;
            el.style.zIndex = idx + 1;

            const svg_url = card_svg_url(play.card.rank, play.card.suit);
            if (svg_url) {
                el.innerHTML = `<img src="${svg_url}" alt="${play.card.rank}${play.card.suit}" draggable="false">`;
            } else {
                el.style.display = 'flex';
                el.style.flexDirection = 'column';
                el.style.alignItems = 'center';
                el.style.justifyContent = 'center';
                el.innerHTML = `<span style="font-size:18px;font-weight:800;color:${suit_color(play.card.suit)==='red'?'#c81c2c':'#181818'}">${play.card.rank}</span><span style="font-size:22px">${suit_emoji(play.card.suit)}</span>`;
            }
            stack.appendChild(el);
        });
    }

    // ✅ افکت شکستن میز
    function trigger_table_crack() {
        const crack = $('hokmTableCrack');
        if (!crack) return;
        crack.classList.remove('active');
        // force reflow
        void crack.offsetWidth;
        crack.classList.add('active');
        clearTimeout(H.table_crack_timer);
        H.table_crack_timer = setTimeout(() => {
            crack.classList.remove('active');
        }, 800);
    }

    /* ══ بادبزنی مطابق HTML مرجع دقیق ══ */
    /* ✅ کارت‌ها از پایین خارج از کادر باشه */
    function render_my_hand(game, spectator, is_participant) {
        const container = $('hokmFanContainer');
        if (!container) return;

        Array.from(container.querySelectorAll('.hokm-fan-card')).forEach(el => el.remove());

        const mySeat = game.players.findIndex(p => p && p.uid === game.me_uid);
        if (mySeat < 0 || spectator || !is_participant) {
            H.hand_order = [];
            return;
        }

        const myPlayer = game.players[mySeat];
        if (!myPlayer || !myPlayer.hand || !myPlayer.hand.length) {
            H.hand_order = [];
            return;
        }

        const new_hand = [...myPlayer.hand];
        const new_ids = new_hand.map(c => c.rank + c.suit).sort().join(',');
        const old_ids = H.hand_order.map(c => c.rank + c.suit).sort().join(',');

        if (new_ids !== old_ids || H.hand_order.length === 0) {
            // ✅ مرتب‌سازی مطابق HTML: خشت، دل، گشنیز، پیک
            H.hand_order = new_hand.sort(suit_sort);
        } else {
            H.hand_order = H.hand_order.filter(old =>
                new_hand.some(c => c.rank === old.rank && c.suit === old.suit)
            );
            for (const c of new_hand) {
                if (!H.hand_order.some(h => h.rank === c.rank && h.suit === c.suit)) {
                    H.hand_order.push(c);
                }
            }
        }

        render_fan_cards(game);
        H.selected_card = null;
    }

    function render_fan_cards(game, preserve_order) {
        const container = $('hokmFanContainer');
        if (!container) return;

        Array.from(container.querySelectorAll('.hokm-fan-card')).forEach(el => el.remove());

        const mySeat = game.players.findIndex(p => p && p.uid === game.me_uid);
        if (mySeat < 0) return;

        const myPlayer = game.players[mySeat];
        if (!myPlayer || !myPlayer.hand || !myPlayer.hand.length) return;

        let cards = preserve_order && preserve_order.length > 0
            ? preserve_order.filter(c => myPlayer.hand.some(h => h.rank === c.rank && h.suit === c.suit))
            : [...H.hand_order];

        for (const c of myPlayer.hand) {
            if (!cards.some(h => h.rank === c.rank && h.suit === c.suit)) {
                cards.push(c);
            }
        }

        H.hand_order = cards;

        const count = cards.length;
        if (count === 0) return;

        // ================================================================
        // ✅ دقیقاً مثل فایل HTML مرجع
        // ================================================================

        // عرض و ارتفاع کارت — دقیقاً مثل فایل مرجع
        const CARD_W = Math.min(Math.max(window.innerWidth * 0.235, 58), 122);
        const CARD_H = Math.round(CARD_W * 1.42);

        // زاویه کل — مثل فایل مرجع
        const totalAngle = count <= 5 ? count * 10 : Math.min(130, count * 10);
        const startAngle = -totalAngle / 2;
        const step = count > 1 ? totalAngle / (count - 1) : 0;

        cards.forEach((c, idx) => {
            const el = document.createElement('div');
            el.className = 'hokm-fan-card';
            el.dataset.cardId = c.rank + c.suit;
            el.dataset.idx = idx;
            el.dataset.angle = (startAngle + step * idx);

            el.style.width = CARD_W + 'px';
            el.style.height = CARD_H + 'px';

            // ============================================================
            // ✅ موقعیت دقیق مثل فایل مرجع:
            //    left: 50% + marginLeft: -نصف عرض
            //    transform-origin: 9.5vw 26.6vw (مرکز پایین کارت)
            // ============================================================
            const angle = startAngle + step * idx;
            el.style.left = '50%';
            el.style.marginLeft = `-${CARD_W / 2}px`;
            el.style.transformOrigin = `${Math.round(CARD_W / 2)}px ${CARD_H}px`;
            el.style.transform = `rotate(${angle}deg)`;
            el.style.zIndex = idx + 1;

            // کارت از پایین خارج بشه — مثل فایل مرجع
            el.style.marginBottom = `-${CARD_H * 0.15}px`;

            const svg_url = card_svg_url(c.rank, c.suit);
            if (svg_url) {
                el.innerHTML = `<img src="${svg_url}" alt="${c.rank}${c.suit}" draggable="false" style="width:100%;height:100%;display:block;border-radius:6px;">`;
            } else {
                el.style.display = 'flex';
                el.style.flexDirection = 'column';
                el.style.alignItems = 'center';
                el.style.justifyContent = 'center';
                const clr = suit_color(c.suit) === 'red' ? '#c81c2c' : '#181818';
                el.innerHTML = `<span style="font-size:14px;font-weight:800;color:${clr}">${c.rank}</span><span style="font-size:18px">${suit_emoji(c.suit)}</span>`;
            }

            // ✅ Hover — بالا آمدن کارت (مثل فایل مرجع)
            el.addEventListener('mouseenter', () => {
                if (el.classList.contains('disabled')) return;
                el.style.transform = `rotate(${angle}deg) translateY(-22px) scale(1.06)`;
                el.style.zIndex = 50;
                el.style.transition = 'transform 0.15s ease';
            });
            el.addEventListener('mouseleave', () => {
                if (el.classList.contains('selected')) return;
                el.style.transform = `rotate(${angle}deg)`;
                el.style.zIndex = idx + 1;
                el.style.transition = 'transform 0.18s ease';
            });

            // ✅ Drag & Drop
            el.draggable = true;
            el.addEventListener('dragstart', (e) => on_drag_start(e, el, c, idx));
            el.addEventListener('dragend', (e) => on_drag_end(e, el));
            el.addEventListener('dragover', (e) => on_drag_over(e, el));
            el.addEventListener('dragleave', (e) => on_drag_leave(e, el));
            el.addEventListener('drop', (e) => on_drop(e, el, idx, game));

            // ✅ Click/Touch
            el.addEventListener('click', () => on_fan_card_click(el, c, angle, idx));
            el.addEventListener('touchend', (e) => {
                e.preventDefault();
                on_fan_card_click(el, c, angle, idx);
            }, { passive: false });

            // ✅ Touch drag
            let touch_start_x = 0, touch_start_y = 0, touch_moved = false;
            el.addEventListener('touchstart', (e) => {
                if (e.touches.length > 0) {
                    touch_start_x = e.touches[0].clientX;
                    touch_start_y = e.touches[0].clientY;
                    touch_moved = false;
                }
            }, { passive: true });
            el.addEventListener('touchmove', (e) => {
                if (e.touches.length > 0) {
                    const dx = Math.abs(e.touches[0].clientX - touch_start_x);
                    const dy = Math.abs(e.touches[0].clientY - touch_start_y);
                    if (dx > 10 || dy > 10) {
                        touch_moved = true;
                    }
                }
            }, { passive: true });

            container.appendChild(el);
        });
    }

    /* ========== Drag & Drop Handlers ========== */
    let drag_src_idx = null;
    let drag_card    = null;

    function on_drag_start(e, el, card, idx) {
        drag_src_idx = idx;
        drag_card    = card;
        el.classList.add('dragging');
        if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', idx);
        }
    }

    function on_drag_end(e, el) {
        el.classList.remove('dragging');
        document.querySelectorAll('#hokmFanContainer .hokm-fan-card').forEach(c => c.classList.remove('drag-over'));
    }

    function on_drag_over(e, el) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        el.classList.add('drag-over');
    }

    function on_drag_leave(e, el) {
        el.classList.remove('drag-over');
    }

    function on_drop(e, el, target_idx, game) {
        e.preventDefault();
        el.classList.remove('drag-over');
        if (drag_src_idx === null || drag_src_idx === target_idx) return;

        const moved = H.hand_order.splice(drag_src_idx, 1)[0];
        H.hand_order.splice(target_idx, 0, moved);
        drag_src_idx = null;

        render_fan_cards(game, [...H.hand_order]);
    }

    function on_fan_card_click(el, card, angle, idx) {
        if (H.mode === 'spectate') { toast('👁 در حالت تماشاچی نمی‌توانید کارت بزنید.', 2000); return; }
        const game = H.last_state;
        if (!game) return;
        if (game.phase !== 'playing') { toast(`⏳ ${phase_text(game.phase)}`, 2000); return; }

        const mySeat = game.players.findIndex(p => p && p.uid === game.me_uid);
        if (mySeat < 0) return;

        const turnPlayer = game.players[game.turn_seat];
        if (!turnPlayer || turnPlayer.uid !== game.me_uid) {
            toast(`⏳ نوبت ${sanitize(first_name(turnPlayer?.name || 'بازیکن'))} است.`, 2000);
            return;
        }

        document.querySelectorAll('.hokm-fan-card').forEach((c, i) => {
            c.classList.remove('selected');
            const a = parseFloat(c.dataset.angle || 0);
            c.style.transform = `rotate(${a}deg)`;
            c.style.zIndex    = i + 1;
        });

        el.classList.add('selected');
        el.style.transform = `rotate(${angle}deg) translateY(-26px) scale(1.08)`;
        el.style.zIndex    = 60;
        H.selected_card    = card;

        play_card(card);
    }

    function render_suit_chooser(game, spectator, is_participant) {
        const chooser = $('hokmSuitChooser');
        if (!chooser) return;

        const show_chooser = (
            game.phase === 'choosing_suit' &&
            is_participant &&
            !spectator &&
            game.hakem_uid === game.me_uid
        );

        chooser.style.display = show_chooser ? '' : 'none';

        if (show_chooser) {
            chooser.querySelectorAll('.hokm-suit-btn').forEach(btn => {
                btn.onclick = () => choose_hokm(btn.dataset.suit);
            });
        }
    }

    // ✅ دکمه‌ها: فقط تماشا و خروج (بدون دکمه شروع)
    function render_actions(game, spectator, is_participant) {
        const actionsEl = $('hokmActions');
        const startBtn  = $('hokmStartBtn');
        const specBtn   = $('hokmSpectateBtn');
        const leaveBtn  = $('hokmLeaveBtn');

        if (startBtn) startBtn.style.display = 'none';
        if (specBtn)  specBtn.style.display  = 'none';
        if (leaveBtn) leaveBtn.style.display = 'none';
        if (actionsEl) actionsEl.style.display = 'none';

        if (specBtn && !is_participant && !spectator && game.started) {
            specBtn.style.display = '';
            if (actionsEl) actionsEl.style.display = '';
        }

        if (leaveBtn && is_participant && (game.phase === 'waiting' || game.started)) {
            leaveBtn.style.display = '';
            leaveBtn.textContent = (game.phase === 'waiting' && game.creator_id === game.me_uid) ? '❌ لغو میز' : '🚪 خروج';
        }
    }

    function render_result(game) {
        const title = $('hokmResultTitle');
        const det   = $('hokmResultDetails');
        const team_fa = (game.winner_team === 'red') ? '🔴 تیم قرمز' : '🔵 تیم آبی';
        const winners = (game.winner_team === 'red')
            ? [game.players[0], game.players[2]]
            : [game.players[1], game.players[3]];
        const losers  = (game.winner_team === 'red')
            ? [game.players[1], game.players[3]]
            : [game.players[0], game.players[2]];
        const meWon = winners.some(p => p && p.uid === game.me_uid);
        if (meWon) title.textContent = '🏆 بردی!';
        else if (losers.some(p => p && p.uid === game.me_uid)) title.textContent = '😔 باختی';
        else title.textContent = '🏁 بازی تمام شد';

        const rows = [];
        rows.push(`<div>🏆 <strong>${team_fa}</strong> برنده شد</div>`);
        rows.push(`<div>📊 نتیجه: 🔴 ${game.scores.red} · 🔵 ${game.scores.blue}</div>`);
        rows.push(`<div>🎯 حکم: ${game.hakem_suit ? suit_emoji(game.hakem_suit) + ' ' + suit_fa(game.hakem_suit) : '—'}</div>`);
        rows.push(`<div>💎 جایزه: ${fmt(game.total_prize)} الماس · سهم هر برنده ${fmt(game.share)}</div>`);
        rows.push(`<hr style="border:none;border-top:1px solid rgba(255,255,255,0.12);margin:10px 0"/>`);
        rows.push(`<div>🎉 برندگان:</div>`);
        for (const w of winners) {
            if (!w) continue;
            rows.push(`<div style="padding-right:14px">👑 ${sanitize(first_name(w.name))}${w.uid === game.hakem_uid ? ' (حاکم)' : ''}</div>`);
        }
        rows.push(`<div style="margin-top:8px">😔 بازندگان:</div>`);
        for (const l of losers) {
            if (!l) continue;
            rows.push(`<div style="padding-right:14px">💔 ${sanitize(first_name(l.name))}</div>`);
        }
        det.innerHTML = `<div class="hokm-result-winners">${rows.join('')}</div>`;

        const back = $('hokmResultBackBtn');
        if (back) back.onclick = () => {
            stop_polling();
            stop_chat_polling();
            window.location.hash = '';
            show('hokmTablesView');
            load_my_balance();
            render_tables();
        };
    }

    async function play_card(card) {
        try {
            const r = await api('/hokm/play', {
                method: 'POST',
                body: { token: H.token, rank: card.rank, suit: card.suit },
            });
            H.selected_card = null;
            await render_state(r.game, false, true);
            // ✅ اگر ترف بسته شد، افکت شکستن میز
            if (r.chain && r.chain.length > 0) {
                // اگر chain داریم یعنی بات‌ها هم بازی کردند
                trigger_table_crack();
            }
        } catch (e) {
            toast('❌ ' + e.message, 2500);
        }
    }

    async function choose_hokm(suit) {
        try {
            const r = await api('/hokm/choose', {
                method: 'POST', body: { token: H.token, suit },
            });
            await render_state(r.game, false, true);
            toast('✅ حکم انتخاب شد');
        } catch (e) {
            toast('❌ ' + e.message, 3500);
        }
    }

    async function start_game() {
        try {
            const r = await api('/hokm/start', {
                method: 'POST', body: { token: H.token },
            });
            await render_state(r.game, false, true);
            toast('🚀 بازی شروع شد');
        } catch (e) {
            toast('❌ ' + e.message, 3500);
        }
    }

    async function leave_game() {
        const game = H.last_state;
        if (!game || !H.token) return;
        const waiting = game.phase === 'waiting';
        const isCreator = game.creator_id === game.me_uid;
        const confirmText = waiting
            ? (isCreator
                ? 'لغو میز؟ اگر خارج شوید در حالت انتظار الماس همه بازیکنان برمی‌گردد.'
                : 'خروج از میز؟ الماس شما برمی‌گردد و صندلی خالی می‌شود.')
            : 'خروج از بازی؟ ربات جای شما را می‌گیرد و دیگر جایزه نمی‌گیرید.';
        if (!confirm(confirmText)) return;
        try {
            const path = (waiting && isCreator) ? '/hokm/cancel' : '/hokm/leave';
            const r = await api(path, { method: 'POST', body: { token: H.token } });
            if (waiting) {
                stop_polling();
                stop_chat_polling();
                H.token = null;
                H.mode = 'list';
                H.last_state = null;
                H.hand_order = [];
                H.last_chat_ts = 0;
                H.rendered_chat_keys = new Set();
                window.location.hash = '';
                show('hokmTablesView');
                await load_my_balance();
                await render_tables();
                toast(isCreator ? '❌ میز لغو شد و الماس‌ها برگشت' : `🚪 خارج شدی · ${fmt(r.refunded || game.amount)} الماس برگشت`);
                return;
            }
            toast('🚪 از بازی خارج شدی');
            H.mode = 'spectate';
            await refresh_state();
        } catch (e) {
            toast('❌ ' + e.message, 3500);
        }
    }

    function activate_hokm_screen() {
        const lb = document.getElementById('loadingBox');
        if (lb) lb.style.display = 'none';
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        const hokmScreen = $('screen-hokm');
        if (hokmScreen) hokmScreen.classList.add('active');
        const nav = document.getElementById('bottomNav');
        if (nav && !STANDALONE) nav.classList.remove('hidden');
        try {
            const tg = window.Telegram?.WebApp;
            if (tg?.BackButton) {
                tg.BackButton.show();
                tg.BackButton.onClick(() => {
                    window.location.hash = '';
                    window.location.reload();
                });
            }
        } catch (e) { /* ignore */ }
        window.scrollTo({ top: 0 });
    }

    async function when_hokm_dom_ready() {
        for (let i = 0; i < 25; i++) {
            if ($('screen-hokm') && $('hokmInit')) return true;
            await new Promise(r => setTimeout(r, 100));
        }
        return false;
    }

    // ✅ Setup چت پنل
    function setup_chat_panel() {
        const toggle = $('hokmChatToggle');
        const body = $('hokmChatBody');
        if (toggle && body) {
            const setOpen = (open) => {
                body.style.display = open ? '' : 'none';
                toggle.textContent = open ? '▲' : '▼';
                if (open) mark_chat_read();
            };
            toggle.onclick = (e) => {
                e.stopPropagation();
                setOpen(body.style.display === 'none');
            };
            const header = $('hokmChatHeader');
            if (header) {
                header.onclick = (e) => {
                    if (e.target === toggle) return;
                    setOpen(body.style.display === 'none');
                };
            }
        }

        const sendBtn = $('hokmChatSendBtn');
        const input = $('hokmChatInput');
        if (sendBtn && input) {
            sendBtn.onclick = () => {
                const text = input.value.trim();
                if (text) {
                    send_chat_message(text, 'text');
                    input.value = '';
                }
            };
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    const text = input.value.trim();
                    if (text) {
                        send_chat_message(text, 'text');
                        input.value = '';
                    }
                }
            });
        }

        // ✅ ایموجی بار
        const emojiBtn = $('hokmChatEmojiBtn');
        const emojiBar = $('hokmChatEmojiBar');
        if (emojiBtn && emojiBar) {
            emojiBtn.onclick = () => {
                emojiBar.style.display = emojiBar.style.display === 'none' ? 'flex' : 'none';
            };
            emojiBar.querySelectorAll('.hokm-emoji-item').forEach(item => {
                item.onclick = () => {
                    const emoji = item.textContent;
                    send_chat_message(emoji, 'emoji');
                    emojiBar.style.display = 'none';
                };
            });
        }
    }

    async function start_hokm_runtime() {
        const sub = read_start_param() || read_hash();
        if (!STANDALONE && sub && sub.token) {
            redirect_to_standalone(sub.token, sub.spectate);
            return;
        }

        const ok = await when_hokm_dom_ready();
        if (!ok) return;

        ensure_hokm_css();
        setup_create_ui();
        setup_chat_panel();
        // دکمه شروع دیگر نیازی به رویداد ندارد
        if ($('hokmSpectateBtn')) $('hokmSpectateBtn').onclick =
            () => { H.mode = 'spectate'; refresh_state().then(() => start_polling()); };
        if ($('hokmLeaveBtn'))  $('hokmLeaveBtn').onclick  = leave_game;
        if (sub && sub.token) activate_hokm_screen();
        bootstrap();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start_hokm_runtime);
    } else {
        start_hokm_runtime();
    }

    function ensure_hokm_css() {
        if (document.getElementById('hokm-css')) return;
        const link = document.createElement('link');
        link.id = 'hokm-css';
        link.rel = 'stylesheet';
        link.href = './css/hokm.css';
        document.head.appendChild(link);
    }

    window.addEventListener('hashchange', () => {
        stop_polling();
        stop_chat_polling();
        H.hand_order = [];
        H.last_chat_ts = 0;
        H.rendered_chat_keys = new Set();
        set_chat_unread(0);
        bootstrap();
    });

    window.open_hokm = function (token, spectate) {
        window.location.href = standalone_url(token, spectate);
    };

})();