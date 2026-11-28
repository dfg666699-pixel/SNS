/* ================================================================
   Vexon Self — API client
   همه فراخوانی‌های HTTP به سرور Railway اینجا انجام می‌شود.
   احراز هویت: telegram initData به‌صورت header ارسال می‌شود و
   سرور آن را با HMAC(BOT_TOKEN) اعتبارسنجی می‌کند.
================================================================ */
(function () {
    const cfg = window.VEXON_CONFIG || {};
    const BASE = (cfg.API_BASE || "") + (cfg.API_PREFIX || "/api/miniapp");

    function initData() {
        try {
            return (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData) || "";
        } catch (e) { return ""; }
    }

    async function call(path, options = {}) {
        const url = BASE + path;
        const headers = Object.assign({
            "Content-Type": "application/json",
            "X-Telegram-Init-Data": initData()
        }, options.headers || {});

        const res = await fetch(url, {
            method: options.method || "GET",
            headers: headers,
            body: options.body ? JSON.stringify(options.body) : undefined,
            credentials: "same-origin"
        });

        let data = null;
        try { data = await res.json(); } catch (e) {}
        if (!res.ok) {
            const msg = (data && data.error) || ("HTTP " + res.status);
            throw new Error(msg);
        }
        return data;
    }

    window.VexonAPI = {
        // GET
        me:           () => call("/me"),
        status:       () => call("/status"),
        profile:      () => call("/profile"),
        referral:     () => call("/referral"),
        plans:        () => call("/plans"),
        diamondPacks:    () => call("/diamond-packs"),
        supportInfo:  () => call("/support"),
        orderHistory: () => call("/order-history"),
        // FIX: sync دوطرفه — وضعیت واقعی از ربات
        syncStatus:   () => call("/sync-status"),

        // ─── FIX: اصلاح APIهای POST برای بازی حکم ──────────────────────────
        // این توابع توسط hokm.js برای ارتباط با سرور استفاده می‌شوند

        // POST: ساخت میز جدید
        createTable: (amount, rounds) => call("/hokm/create", {
            method: "POST",
            body: { amount: amount || 500, rounds: rounds || 7 }
        }),

        // POST: پیوستن به میز
        joinTable: (token) => call("/hokm/join", {
            method: "POST",
            body: { token: token }
        }),

        // POST: تماشای میز
        spectateTable: (token) => call("/hokm/spectate", {
            method: "POST",
            body: { token: token }
        }),

        // POST: شروع بازی (فقط سازنده)
        startGame: (token) => call("/hokm/start", {
            method: "POST",
            body: { token: token }
        }),

        // POST: انتخاب خال حکم (فقط حاکم)
        chooseSuit: (token, suit) => call("/hokm/choose", {
            method: "POST",
            body: { token: token, suit: suit }
        }),

        // FIX #2: اصلاح ارسال کارت — card_id ارسال می‌شود
        // این تابع توسط on_card_click در hokm.js صدا زده می‌شود
        playCard: (token, cardId) => {
            // cardId فرمت: rank+suit  مثل "A♠" یا "10♥"
            // برای اطمینان از سازگاری با سرور، rank و suit را جدا می‌کنیم
            let rank, suit;
            if (cardId && cardId.length >= 2) {
                // استخراج suit از آخرین کاراکتر
                const suits = ["♠", "♥", "♦", "♣"];
                const lastChar = cardId.slice(-1);
                if (suits.includes(lastChar)) {
                    suit = lastChar;
                    rank = cardId.slice(0, -1);
                } else {
                    // fallback: کل رشته را rank بفرست
                    rank = cardId;
                    suit = "♠";
                }
            } else {
                // fallback
                rank = cardId || "A";
                suit = "♠";
            }
            return call("/hokm/play", {
                method: "POST",
                body: { token: token, rank: rank, suit: suit }
            });
        },

        // POST: خروج از بازی (جایگزینی با ربات)
        leaveGame: (token) => call("/hokm/leave", {
            method: "POST",
            body: { token: token }
        }),

        // POST: لغو میز (فقط سازنده، قبل از شروع)
        cancelTable: (token) => call("/hokm/cancel", {
            method: "POST",
            body: { token: token }
        }),

        // GET: دریافت وضعیت میز (با polling)
        getState: (token, spectate) => {
            let url = `/hokm/state?token=${encodeURIComponent(token)}`;
            if (spectate) url += "&spectate=1";
            return call(url);
        },

        // GET: لیست میزهای فعال
        listTables: () => call("/hokm/list"),

        // ─── سایر POSTها ──────────────────────────────────────────────────

        togglePower:    (on)      => call("/power",          { method: "POST", body: { on: !!on } }),
        buyDiamonds: (packId, diamonds) => call("/buy-diamonds", { method: "POST", body: { pack_id: packId, diamonds: diamonds || 0 } }),
        buyPlan:        (planId)  => call("/buy-plan",       { method: "POST", body: { plan_id: planId } }),
        submitReceipt:  (payload) => call("/submit-receipt", { method: "POST", body: payload }),
        contactSupport: (msg)     => call("/support",        { method: "POST", body: { message: msg } }),
        // FIX: logout واقعی — نشست را revoke و از DB پاک می‌کند
        logout:         ()        => call("/logout",         { method: "POST", body: {} }),
    };
})();