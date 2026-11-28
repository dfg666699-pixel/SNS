/* ========================================================
   TELEGRAM WEB APP INTEGRATION
======================================================== */
const tg = window.Telegram?.WebApp;
let hapticSupported = false;

function initTelegram() {
    if (!tg) return;
    try {
        tg.ready();
        tg.expand();
        tg.disableVerticalSwipes?.();

        const tp = tg.themeParams || {};
        if (tp.bg_color) document.documentElement.style.setProperty('--tg-bg', tp.bg_color);
        if (tp.text_color) document.documentElement.style.setProperty('--tg-text', tp.text_color);
        if (tp.hint_color) document.documentElement.style.setProperty('--tg-hint', tp.hint_color);

        tg.setHeaderColor?.('#060608');
        tg.setBackgroundColor?.('#020711');

        hapticSupported = !!tg.HapticFeedback;
        tg.BackButton?.onClick(() => back());
    } catch (e) { /* ignore */ }
}

function haptic(type = 'light') {
    if (!hapticSupported) return;
    try {
        if (['light','medium','heavy','rigid','soft'].includes(type)) tg.HapticFeedback.impactOccurred(type);
        else if (['success','warning','error'].includes(type)) tg.HapticFeedback.notificationOccurred(type);
        else if (type === 'selection') tg.HapticFeedback.selectionChanged();
    } catch(e) { /* silent */ }
}

/* ========================================================
   PARTICLE BACKGROUND (optimized)
======================================================== */
const canvas = document.getElementById('particleCanvas');
const ctx = canvas.getContext('2d');
let particles = [], animationId;
const DPR = Math.min(window.devicePixelRatio || 1, 2);

function resizeCanvas() {
    canvas.width = window.innerWidth * DPR;
    canvas.height = window.innerHeight * DPR;
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    ctx.scale(DPR, DPR);
    initParticles();
}
window.addEventListener('resize', () => {
    ctx.setTransform(1,0,0,1,0,0);
    resizeCanvas();
});

class Particle {
    constructor() { this.reset(); }
    reset() {
        this.x = Math.random() * window.innerWidth;
        this.y = Math.random() * window.innerHeight;
        this.size = Math.random() * 1.4 + 0.4;
        this.speedX = (Math.random() - 0.5) * 0.25;
        this.speedY = (Math.random() - 0.5) * 0.25;
        this.opacity = Math.random() * 0.5 + 0.15;
    }
    update() {
        this.x += this.speedX;
        this.y += this.speedY;
        if (this.x > window.innerWidth) this.x = 0;
        if (this.x < 0) this.x = window.innerWidth;
        if (this.y > window.innerHeight) this.y = 0;
        if (this.y < 0) this.y = window.innerHeight;
    }
    draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(134, 231, 255, ${this.opacity})`;
        ctx.fill();
    }
}

function initParticles() {
    particles = [];
    const area = window.innerWidth * window.innerHeight;
    const count = Math.min(25, Math.floor(area / 50000));
    for (let i = 0; i < count; i++) particles.push(new Particle());
}

function drawLines() {
    const maxDist = 70;
    const maxDistSq = maxDist * maxDist; // reduced distance
    // Batch lines into opacity buckets to minimize strokeStyle changes
    const buckets = [[], [], [], []]; // 4 opacity levels
    for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
            const dx = particles[i].x - particles[j].x;
            const dy = particles[i].y - particles[j].y;
            const distSq = dx*dx + dy*dy;
            if (distSq < maxDistSq) {
                const t = 1 - Math.sqrt(distSq) / maxDist;
                const b = Math.min(3, (t * 4) | 0);
                buckets[b].push(particles[i].x, particles[i].y, particles[j].x, particles[j].y);
            }
        }
    }
    ctx.lineWidth = 0.5;
    const opacities = [0.06, 0.12, 0.19, 0.27];
    for (let b = 0; b < 4; b++) {
        if (!buckets[b].length) continue;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(134,231,255,${opacities[b]})`;
        for (let k = 0; k < buckets[b].length; k += 4) {
            ctx.moveTo(buckets[b][k], buckets[b][k+1]);
            ctx.lineTo(buckets[b][k+2], buckets[b][k+3]);
        }
        ctx.stroke();
    }
}

let lastFrame = 0;
let _lineFrame = 0;
let _isScrolling = false;
let _scrollTimer = null;

function animateParticles(ts) {
    if (!_isScrolling && ts - lastFrame > 50) {   // 20fps — کمتر از 30fps قبلی
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        for (const p of particles) { p.update(); p.draw(); }
        if (++_lineFrame % 4 === 0) drawLines();  // خطوط هر 4 فریم
        lastFrame = ts;
    }
    animationId = requestAnimationFrame(animateParticles);
}

// توقف انیمیشن در حین اسکرول — اصلی‌ترین دلیل لگ
window.addEventListener('scroll', () => {
    _isScrolling = true;
    clearTimeout(_scrollTimer);
    _scrollTimer = setTimeout(() => {
        _isScrolling = false;
        lastFrame = 0;
    }, 250);
}, { passive: true });

document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(animationId); }
    else { animationId = requestAnimationFrame(animateParticles); }
});

resizeCanvas();
animationId = requestAnimationFrame(animateParticles);

/* ========================================================
   STATE
======================================================== */
let isLoggedIn = false;
let isPowerOn = false;
let _userData = null;
let _statusData = null;
let _referralData = null;
let _diamondPacks = null;
let _supportInfo = null;
const history_stack = [];
const NAV_BAR = document.getElementById('bottomNav');

// ─── Receipt state ────────────────────────────────────────────────────────
let _currentBuyPackId = '';
let _receiptPhotoBase64 = null;
let _receiptPhotoMime = 'image/jpeg';
// قفل ارسال — جلوگیری از دابل‌تپ / cancel+retry
let _receiptSubmitting = false;

/* ========================================================
   TYPEWRITER
======================================================== */
function typewriter(el, texts, speeds, cb) {
    let ci = 0, ti = 0, isDel = false;
    function type() {
        if (ti >= texts.length) { cb?.(); return; }
        const full = texts[ti];
        const speed = speeds[ti] || 60;
        if (!isDel) {
            el.innerHTML = full.substring(0, ci + 1) + '<span class="cursor"></span>';
            ci++;
            if (ci === full.length) { isDel = true; setTimeout(type, 700); return; }
        } else {
            el.innerHTML = full.substring(0, ci - 1) + '<span class="cursor"></span>';
            ci--;
            if (ci === 0) { isDel = false; ti++; setTimeout(type, 300); return; }
        }
        setTimeout(type, isDel ? 30 : speed);
    }
    type();
}

/* ========================================================
   REAL LOADING — واقعی (API call)
======================================================== */
async function startLoading() {
    // FIX ویندوز: صبر کن initData آماده بشه (Telegram Desktop ممکن است تأخیر داشته باشد)
    const _waitForInitData = () => new Promise(resolve => {
        if (tg?.initData) return resolve(tg.initData);
        let tries = 0;
        const iv = setInterval(() => {
            tries++;
            if (tg?.initData || tries >= 20) {
                clearInterval(iv);
                resolve(tg?.initData || '');
            }
        }, 100);
    });
    await _waitForInitData();

    const ring = document.getElementById('progressRing');
    const ringPct = document.getElementById('ringPct');
    const barFill = document.getElementById('loadingBarFill');
    const timerEl = document.getElementById('timer');
    const loadingTitle = document.getElementById('loadingTitle');
    const loadingSub = document.getElementById('loadingSub');
    const tw = document.getElementById('typewriterText');

    const messages = [
        '🔍 بررسی اعتبار …',
        '📡 اتصال به سرور …',
        '🔄 بارگذاری اطلاعات …',
        '🔑 احراز هویت …',
        '✅ اتصال برقرار شد',
        '🎉 خوش آمدید!'
    ];
    const titles = [
        '⏳ در حال اتصال',
        '📡 برقراری ارتباط',
        '🔄 همگام‌سازی',
        '🔐 تأیید هویت',
        '✅ اتصال موفق',
        '🎉 خوش آمدید!'
    ];

    let sec = 0;
    const tInt = setInterval(() => {
        sec++;
        const m = String(Math.floor(sec/60)).padStart(2,'0');
        const s = String(sec%60).padStart(2,'0');
        timerEl.textContent = `⏱ ${m}:${s}`;
    }, 1000);

    typewriter(tw, messages, [50,45,55,50,60,70]);

    let pct = 0;
    // FIX 1: مرحله ۱ سریع‌تر (30ms به جای 60ms) تا لگ کمتر دیده بشه
    const phase1 = setInterval(() => {
        pct = Math.min(pct + 3, 30);
        _updateRing(ring, ringPct, barFill, loadingTitle, loadingSub, titles, pct);
        if (pct >= 30) clearInterval(phase1);
    }, 30);

    // مرحله ۲: درخواست واقعی به API
    await new Promise(r => setTimeout(r, 600));
    try {
        const [meData, stData, refData, packData, supData] = await Promise.all([
            VexonAPI.me().catch(() => null),
            VexonAPI.status().catch(() => null),
            VexonAPI.referral().catch(() => null),
            VexonAPI.diamondPacks().catch(() => null),
            VexonAPI.supportInfo().catch(() => null),
        ]);
        _userData = meData;
        _statusData = stData;
        _referralData = refData;
        _diamondPacks = packData;
        _supportInfo = supData;
    } catch(e) {
        console.warn('API load error:', e);
    }

    const phase3 = setInterval(() => {
        pct = Math.min(pct + 1 + Math.floor(Math.random()*2), 100);
        _updateRing(ring, ringPct, barFill, loadingTitle, loadingSub, titles, pct);
        if (pct % 20 === 0) haptic('light');
        if (pct >= 100) {
            clearInterval(phase3);
            clearInterval(tInt);
            isLoggedIn = true;
            // FIX #7: وضعیت واقعی سلف — از هر دو status و bot_status چک کن
            isPowerOn = _statusData?.bot_status === 'running';
            haptic('success');

            _applyUserData();

            const lb = document.getElementById('loadingBox');
            lb.style.transition = 'all .6s var(--ease)';
            lb.style.opacity = '0';
            lb.style.transform = 'scale(.95)';
            setTimeout(() => {
                lb.style.display = 'none';
                const db = document.getElementById('dashboard');
                db.style.display = 'block';
                db.style.opacity = '0';
                db.style.transform = 'translateY(20px)';
                requestAnimationFrame(() => {
                    db.style.transition = 'all .55s var(--ease)';
                    db.style.opacity = '1';
                    db.style.transform = 'translateY(0)';
                });
                NAV_BAR.classList.remove('hidden');
                const name = _userData?.first_name || tg?.initDataUnsafe?.user?.first_name || 'کاربر';
                toast(`✅ خوش آمدی ${name}`, 'success');
            }, 500);
            setTimeout(runProgress, 700);
        }
    }, 70);
}

function _updateRing(ring, ringPct, barFill, loadingTitle, loadingSub, titles, pct) {
    ring.style.setProperty('--pct', pct + '%');
    ringPct.textContent = pct + '%';
    barFill.style.width = pct + '%';
    const idx = Math.min(Math.floor(pct/20), titles.length - 1);
    loadingTitle.textContent = titles[idx];
    loadingSub.textContent = pct > 80 ? '✨ تقریباً آماده…' : pct > 50 ? '⚙️ در حال پردازش…' : '⏳ لطفاً چند لحظه صبر کنید…';
    let color = 'var(--red)';
    if (pct > 80) color = 'var(--green)';
    else if (pct > 50) color = 'var(--amber)';
    ring.style.setProperty('--ring-color', color);
}

/* ========================================================
   اعمال داده‌های واقعی روی UI
======================================================== */
function _applyUserData() {
    const me = _userData || {};
    const st = _statusData || {};
    const tgUser = tg?.initDataUnsafe?.user || {};

    const uid    = me.uid    || tgUser.id    || '—';
    const uname  = me.username ? '@' + me.username : (tgUser.username ? '@' + tgUser.username : (me.first_name || tgUser.first_name || 'کاربر'));
    const fname  = me.first_name || tgUser.first_name || 'کاربر';
    const balance = me.diamonds ?? me.coins ?? st.diamonds ?? st.coins ?? 0;

    // FIX 3: شماره تلفن — از status (که phone داره) و profile می‌گیریم
    const phone  = st.phone || me.phone || '—';
    const plan   = me.plan   || '—';
    // FIX #7: وضعیت running از هر سه منبع چک می‌شود
    const running = st.bot_status === 'running' || me.bot_status === 'running';

    _setText('profileUID',      uid);
    _setText('profileUsername', uname);
    _setText('profilePhone',    phone);
    _setText('profilePlan',     _planLabel(plan));

    syncBalance(balance);

    // FIX: نوار وضعیت واقعی — براساس وضعیت اصلی کاربر
    // logged_in از /me یا /status می‌آید: true = session دارد = مرحله ۲ فعال
    const hasSession = !!(me.logged_in ?? st.logged_in ?? me.session ?? false);
    isPowerOn = running;
    // FIX: دکمه power را هم آپدیت کن (بدون toast چون هنوز loading هست)
    _applyPowerState(running, false);
    _applySteps(hasSession, running);

    // نمایش روز باقی‌مانده از remaining_seconds (تبدیل صحیح)
    const _remSec0 = st.remaining_seconds ?? 0;
    const _daysLeft0 = Math.floor(_remSec0 / 86400);
    _setText('daysLeft', _daysLeft0 > 0 ? _daysLeft0 : (st.days_left ?? 0));

    // نمایش زمان دقیق باقی‌مانده در لود اولیه
    const _timeDetailed0 = _fmtTime(_remSec0) ?? '⚠️ الماس‌ای نداری — سلف خاموش می‌شه';
    _setText('timeLeftDetailed', _timeDetailed0);

    _setText('statusPhone', phone);

    if (_referralData) {
        const rd = _referralData;
        const link = rd.link || '';
        const refEl = document.getElementById('refLink');
        if (refEl) refEl.innerHTML = `<span class="copy-badge">برای کپی ضربه بزنید</span><br>${link}`;
        _setText('refCount',      rd.referrals_count ?? 0);
        _setText('refActive',     '—');
        const earned = (rd.referrals_count ?? 0) * (rd.bonus_per_ref ?? 10);
        _setText('refEarned',     earned);
        const toGold = Math.max(0, 10 - (rd.referrals_count ?? 0));
        _setText('refToGold', toGold);
        _setText('refCountBig', rd.referrals_count ?? 0);
        _setText('bonusPerRef', rd.bonus_per_ref ?? 10);
    }

    if (_diamondPacks?.packs) {
        _renderDiamondPacks(_diamondPacks.packs, _diamondPacks.unit_price ?? 50);
    }

    if (_supportInfo) {
        _renderSupportInfo(_supportInfo);
    }
}

function _setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
}

function _planLabel(plan) {
    const map = { bronze: '🥉 برنزی', silver: '🥈 نقره‌ای', gold: '🥇 طلایی' };
    return map[plan] || (plan && plan !== '—' ? plan : 'بدون پلن');
}

function _fmtTime(seconds) {
    if (!seconds || seconds <= 0) return null;
    const minutes = Math.floor(seconds / 60);
    const hours   = Math.floor(minutes / 60);
    const days    = Math.floor(hours / 24);
    const months  = Math.floor(days / 30);
    const years   = Math.floor(months / 12);

    const n = (v) => `\u200f${v}`;
    if (years >= 1) {
        const remMonths = months % 12;
        return remMonths ? `${n(years)} سال و ${n(remMonths)} ماه` : `${n(years)} سال`;
    } else if (months >= 1) {
        const remDays = days % 30;
        return remDays ? `${n(months)} ماه و ${n(remDays)} روز` : `${n(months)} ماه`;
    } else if (days >= 1) {
        const remHours = hours % 24;
        return remHours ? `${n(days)} روز و ${n(remHours)} ساعت` : `${n(days)} روز`;
    } else if (hours >= 1) {
        const remMins = minutes % 60;
        return remMins ? `${n(hours)} ساعت و ${n(remMins)} دقیقه` : `${n(hours)} ساعت`;
    } else if (minutes >= 1) {
        return `${n(minutes)} دقیقه`;
    }
    return 'کمتر از یک دقیقه';
}

function _renderDiamondPacks(packs, unitPrice) {
    const grid = document.getElementById('diamondPackGrid');
    if (!grid) return;
    grid.innerHTML = '';
    packs.forEach(p => {
        const div = document.createElement('div');
        div.className = 'cost-item';
        div.onclick = () => { setDiamonds(p.diamonds ?? p.coins); haptic('selection'); };
        const label = (p.diamonds ?? p.coins) >= 1000 ? ((p.diamonds ?? p.coins)/1000) + 'K' : (p.diamonds ?? p.coins);
        div.innerHTML = `<div class="c-val">${label}</div><div class="c-lbl">${Number(p.price).toLocaleString('fa')} تومان</div>`;
        grid.appendChild(div);
    });
    _setText('unitDiamondPrice', unitPrice + ' تومان');
}

function _renderSupportInfo(info) {
    const sid = info.support_id || '@admin';
    const adminEl = document.getElementById('supportAdminLink');
    if (adminEl) {
        adminEl.textContent = sid;
        adminEl.onclick = () => openTgLink('https://t.me/' + sid.replace('@',''));
    }
}

/* ========================================================
   NAVIGATION
======================================================== */
// Always start a newly selected tab at the top of the document.
// Some mobile WebViews can restore the previous scroll position after a
// display/animation change, so we reset immediately and once more on the
// next frames/tick for reliable Telegram Mini App behavior.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
function resetTabScroll() {
    const top = () => {
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
    };
    top();
    requestAnimationFrame(() => {
        top();
        requestAnimationFrame(top);
    });
    setTimeout(top, 80);
}

function navigate(screen) {
    if (!isLoggedIn && screen !== 'home') {
        toast('⚠️ لطفاً تا پایان بارگذاری صبر کنید', 'warn');
        haptic('warning');
        return;
    }
    haptic('selection');

    const cur = document.querySelector('.screen.active');
    if (cur && cur.id !== 'screen-' + screen) {
        cur.classList.remove('active');
        history_stack.push(cur.id);
    }
    const next = document.getElementById('screen-' + screen);
    if (next) { next.classList.remove('active'); void next.offsetWidth; next.classList.add('active'); }

    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.dataset.screen === screen);
    });

    if (screen === 'home' && isLoggedIn) {
        document.getElementById('loadingBox').style.display = 'none';
        document.getElementById('dashboard').style.display = 'block';
    }

    // بارگذاری تاریخچه سفارش‌ها هر بار که صفحه orders باز می‌شود
    if (screen === 'orders' && isLoggedIn) {
        _ordersLoaded = false;
        loadOrderHistory();
    }

    if (tg?.BackButton) {
        if (screen === 'home') tg.BackButton.hide();
        else tg.BackButton.show();
    }

    resetTabScroll();
}

function back() {
    haptic('light');
    const cur = document.querySelector('.screen.active');
    if (cur) cur.classList.remove('active');
    const prev = history_stack.pop() || 'screen-home';
    const el = document.getElementById(prev);
    if (el) { el.classList.remove('active'); void el.offsetWidth; el.classList.add('active'); }
    const screenName = prev.replace('screen-', '');
    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.dataset.screen === screenName);
    });
    if (tg?.BackButton && screenName === 'home') tg.BackButton.hide();
}

/* ========================================================
   PROGRESS BAR
======================================================== */
function runProgress() {
    // FIX: runProgress دیگر مراحل را set نمی‌کند — _applySteps مسئول آن است
    // فقط نوار progress را انیمیت می‌کنیم
    const hasSession = _userData?.logged_in ?? _statusData?.logged_in ?? false;
    const target = isPowerOn ? 100 : (hasSession ? 50 : 25);
    animateProgress(target);
}

/* ========================================================
   POWER TOGGLE — واقعی (API call)
======================================================== */
async function togglePower() {
    if (!isLoggedIn) { toast('⚠️ منتظر بمانید تا بارگذاری کامل شود','warn'); haptic('warning'); return; }

    const nextState = !isPowerOn;
    const toggle = document.getElementById('powerToggle');
    const label = document.getElementById('powerLabel');
    const sub   = document.getElementById('powerSub');

    toggle.classList.add('loading');
    label.textContent = nextState ? '⏳ روشن می‌شود…' : '⏳ خاموش می‌شود…';
    sub.textContent   = 'لطفاً صبر کنید…';
    haptic('light');

    try {
        const res = await VexonAPI.togglePower(nextState);
        if (res?.ok) {
            isPowerOn = nextState;
            _applyPowerState(isPowerOn, true);
            // FIX: sync از طریق polling /sync-status انجام می‌شود (sendData مینی‌اپ را می‌بندد)
        } else {
            const errMsg = res?.message || 'خطا در تغییر وضعیت';
            toast('❌ ' + errMsg, 'error');
            haptic('error');
            _applyPowerState(isPowerOn, false);
        }
    } catch(e) {
        const errMsg = e.message === 'not_logged_in'
            ? 'ابتدا با شماره تلفن وارد شوید'
            : (e.message || 'خطای اتصال');
        toast('❌ ' + errMsg, 'error');
        haptic('error');
        _applyPowerState(isPowerOn, false);
    } finally {
        toggle.classList.remove('loading');
    }
}

/* ========================================================
   FIX: وضعیت واقعی مراحل نوار پیشرفت
   s1 = ثبت‌نام  → همیشه on (کاربر که مینی‌اپ را باز کرده ثبت‌نام کرده)
   s2 = اتصال    → فقط اگر session داشته باشد (لاگین انجام داده)
   s3 = فعال     → فقط اگر سلف در حال اجراست
   s4 = آنلاین   → همراه s3
======================================================== */
function _applySteps(hasSession, isRunning) {
    const s1 = document.getElementById('s1');
    const s2 = document.getElementById('s2');
    const s3 = document.getElementById('s3');
    const s4 = document.getElementById('s4');

    // s1: ثبت‌نام — همیشه سبز (کاربر که اینجاست ثبت‌نام کرده)
    s1?.classList.remove('on', 'done');
    s1?.classList.add(isRunning ? 'on' : 'done');

    // s2: اتصال — سبز اگه سلف روشنه، قرمز اگه session داره ولی خاموشه
    s2?.classList.remove('on', 'done');
    if (hasSession) s2?.classList.add(isRunning ? 'on' : 'done');

    // s3 و s4: فعال/آنلاین — فقط اگر سلف running باشد سبز
    s3?.classList.remove('on', 'done');
    s4?.classList.remove('on', 'done');
    if (isRunning) {
        s3?.classList.add('on');
        s4?.classList.add('on');
    }

    // درصد نوار پیشرفت
    let pct = 25;
    if (hasSession) pct = 50;
    if (isRunning)  pct = 100;
    animateProgress(pct);
}

function _applyPowerState(on, withToast) {
    const toggle = document.getElementById('powerToggle');
    const label  = document.getElementById('powerLabel');
    const sub    = document.getElementById('powerSub');
    const badge  = document.getElementById('statusBadge');
    const pBadge = document.getElementById('profileBadge');

    // وضعیت session را از داده‌های موجود بخوان
    const hasSession = !!(_userData?.logged_in ?? _statusData?.logged_in ?? _userData?.session ?? false);

    if (on) {
        toggle.className = 'power-toggle on';
        label.textContent = 'روشن';
        sub.textContent   = 'سلف شما فعال است';
        if (badge)  { badge.className  = 'badge badge-green'; badge.textContent  = 'فعال'; }
        if (pBadge) { pBadge.className = 'badge badge-green'; pBadge.textContent = 'فعال'; }
        _applySteps(true, true);
        if (withToast) { toast('⚡ سلف با موفقیت روشن شد!', 'success'); haptic('success'); }
    } else {
        toggle.className = 'power-toggle off';
        label.textContent = 'خاموش';
        sub.textContent   = 'برای روشن ضربه بزنید';
        if (badge)  { badge.className  = 'badge badge-red'; badge.textContent  = 'غیرفعال'; }
        if (pBadge) { pBadge.className = 'badge badge-red'; pBadge.textContent = 'غیرفعال'; }
        _applySteps(hasSession, false);
        if (withToast) { toast('🔴 سلف خاموش شد', 'error'); haptic('heavy'); }
    }
}



function animateProgress(target) {
    const fill = document.getElementById('prog-fill');
    const lbl = document.getElementById('pct-lbl');
    let v = parseInt(lbl.textContent) || 0;
    const step = v < target ? 2 : -1;
    const t = setInterval(() => {
        v += step;
        if ((step > 0 && v >= target) || (step < 0 && v <= target)) { v = target; clearInterval(t); }
        fill.style.width = v + '%';
        lbl.textContent = v + '%';
    }, 30);
}

/* ========================================================
   FIX: اطلاع‌رسانی به ربات
   توجه: tg.sendData() مینی‌اپ را می‌بندد و نباید به جای sync استفاده شود.
   sync دوطرفه از طریق polling /sync-status انجام می‌شود.
   این تابع فقط برای ارسال نهایی (مثل رسید) نگه داشته شده.
======================================================== */
function _notifyBot(action, payload) {
    // NOTE: sendData مینی‌اپ را می‌بندد — فقط در آخر فلوی خرید استفاده کن
    try {
        if (tg?.sendData) {
            tg.sendData(JSON.stringify({ action, ...payload }));
        }
    } catch(e) { /* silent */ }
}

/* ========================================================
   DIAMOND INPUT
======================================================== */
function setDiamonds(n) {
    const inp = document.getElementById('diamond-amount');
    if (inp) {
        inp.value = n;
        inp.dispatchEvent(new Event('input'));
    }
    haptic('selection');
}

/* ========================================================
   FIX 2: خرید الماس — ۲ مرحله‌ای با آپلود رسید
======================================================== */
async function submitBuy() {
    const n = parseInt(document.getElementById('diamond-amount').value) || 0;
    if (n < 1) { toast('⚠️ مقدار الماس را وارد کنید', 'warn'); haptic('warning'); return; }
    if (n < 500) { toast('⚠️ حداقل خرید 500 الماس است', 'warn'); haptic('warning'); return; }

    const btn = document.querySelector('#screen-buydiamonds .btn-primary');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ در حال ثبت…'; }
    haptic('light');

    try {
        // FIX #4: ارسال تعداد الماس به api_buy_diamonds تا create_diamond_request بشه
        const res = await VexonAPI.buyDiamonds('c_custom_' + n, n);
        if (res?.ok) {
            _currentBuyPackId = 'c_custom_' + n;
            const unitPrice = _diamondPacks?.unit_price ?? 50;
            const price = (n * unitPrice).toLocaleString('fa');
            const card     = res.card_number    || '—';
            const owner    = res.card_owner     || '—';
            const tracking = res.tracking_code  || '—';
            const issuedAt = res.issued_at      || '—';

            // نمایش مرحله ۲ — فاکتور کامل با کد پیگیری
            _setText('receiptTracking', tracking);
            _setText('receiptIssuedAt', issuedAt);
            _setText('receiptAmount',   price + ' تومان');
            _setText('receiptCard',     card);
            _setText('receiptOwner',    owner);
            // نگه‌داشتن tracking برای submitReceipt
            window._currentTrackingCode = tracking;

            // ریست عکس قبلی
            _receiptPhotoBase64 = null;
            document.getElementById('receiptPreview').src = '';
            document.getElementById('receiptPreviewWrap').style.display = 'none';
            document.getElementById('receiptPlaceholder').style.display = '';
            document.getElementById('receiptPhotoInput').value = '';
            document.getElementById('receipt-note').value = '';

            document.getElementById('buy-step-1').style.display = 'none';
            document.getElementById('buy-step-2').style.display = '';

            haptic('success');
            toast('💳 اطلاعات پرداخت آماده است', 'success');
        } else {
            toast('❌ ' + (res?.message || 'خطا در ثبت'), 'error');
            haptic('error');
        }
    } catch(e) {
        const errMsg = e.message || 'خطای اتصال';
        // اگر رسید قبلاً در انتظار تأیید است
        if (errMsg.includes('pending_receipt') || errMsg.includes('قبلاً رسید')) {
            toast('⏳ رسید قبلی شما هنوز در انتظار تأیید است', 'warn');
            haptic('warning');
        } else {
            toast('❌ ' + errMsg, 'error');
            haptic('error');
        }
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'ثبت درخواست خرید'; }
    }
}

function backToBuyStep1() {
    // اگر در حال ارسال رسید هستیم، اجازه برگشت نده
    if (_receiptSubmitting) {
        toast('⏳ رسید در حال ارسال است — صبر کنید', 'warn');
        return;
    }
    // ریست وضعیت عکس هنگام برگشت
    _receiptPhotoBase64 = null;
    _receiptPhotoMime   = 'image/jpeg';
    const inp = document.getElementById('receiptPhotoInput');
    if (inp) inp.value = '';
    const preview = document.getElementById('receiptPreview');
    if (preview) preview.src = '';
    const previewWrap = document.getElementById('receiptPreviewWrap');
    if (previewWrap) previewWrap.style.display = 'none';
    const ph = document.getElementById('receiptPlaceholder');
    if (ph) {
        ph.style.display = '';
        // ریست به حالت اولیه
        ph.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:40px;height:40px;color:var(--text-muted);margin-bottom:8px"><path stroke-linecap="round" stroke-linejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z"/></svg>
            <p style="font-size:13px;color:var(--text-muted)">📸 عکس رسید را آپلود کنید</p>
            <p style="font-size:11px;color:var(--text-dim)">ضربه بزنید تا از گالری انتخاب کنید</p>`;
    }
    const btn = document.getElementById('submitReceiptBtn');
    if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<span class="btn-icon">📤</span> ارسال رسید';
        btn.style.background = '';
    }
    document.getElementById('buy-step-2').style.display = 'none';
    document.getElementById('buy-step-1').style.display = '';
    haptic('light');
}

/**
 * فشرده‌سازی تصویر قبل از آپلود — سرعت ارسال را چند برابر می‌کند
 * maxW/maxH: حداکثر ابعاد خروجی (px)
 * quality: کیفیت JPEG (0-1)
 */
function _compressImage(file, maxW, maxH, quality) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = (e) => {
            const img = new Image();
            img.onerror = reject;
            img.onload = () => {
                let w = img.width, h = img.height;
                if (w > maxW || h > maxH) {
                    const ratio = Math.min(maxW / w, maxH / h);
                    w = Math.round(w * ratio);
                    h = Math.round(h * ratio);
                }
                const canvas = document.createElement('canvas');
                canvas.width  = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                // خروجی همیشه JPEG برای سازگاری بیشتر
                const dataUrl = canvas.toDataURL('image/jpeg', quality);
                resolve(dataUrl);
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

function onReceiptPhotoSelected(input) {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
        toast('⚠️ حجم عکس نباید بیشتر از ۲۰ مگابایت باشد', 'warn');
        input.value = '';
        return;
    }

    // نمایش loading تا compress تموم بشه
    const placeholder = document.getElementById('receiptPlaceholder');
    if (placeholder) placeholder.innerHTML = '<p style="color:var(--text-muted);font-size:13px">⏳ در حال آماده‌سازی تصویر…</p>';

    // فشرده‌سازی: max 1600×1600، کیفیت ۸۲٪
    _compressImage(file, 1600, 1600, 0.82)
        .then((dataUrl) => {
            _receiptPhotoBase64 = dataUrl.split(',')[1];
            _receiptPhotoMime   = 'image/jpeg';
            document.getElementById('receiptPreview').src = dataUrl;
            document.getElementById('receiptPreviewWrap').style.display = '';
            if (placeholder) placeholder.style.display = 'none';
            document.getElementById('receiptPreviewWrap').style.display = '';
            haptic('selection');
        })
        .catch(() => {
            // fallback: بدون compress
            const reader = new FileReader();
            reader.onload = (ev) => {
                const dataUrl = ev.target.result;
                _receiptPhotoBase64 = dataUrl.split(',')[1];
                _receiptPhotoMime   = file.type || 'image/jpeg';
                document.getElementById('receiptPreview').src = dataUrl;
                document.getElementById('receiptPreviewWrap').style.display = '';
                if (placeholder) placeholder.style.display = 'none';
                haptic('selection');
            };
            reader.readAsDataURL(file);
        })
        .finally(() => {
            // بازگردانی اسکرول بعد از انتخاب عکس — بعضی موبایل‌ها scroll رو قفل می‌کنند
            requestAnimationFrame(() => {
                document.body.style.overflow = '';
                document.body.style.position = '';
                document.body.style.touchAction = '';
                document.documentElement.style.overflow = '';
            });
        });
}

async function submitReceipt() {
    if (!_receiptPhotoBase64) {
        toast('⚠️ لطفاً عکس رسید را انتخاب کنید', 'warn');
        haptic('warning');
        return;
    }

    // ─── قفل: جلوگیری از دابل‌کلیک / cancel+retry ──────────────────────
    if (_receiptSubmitting) {
        toast('⏳ در حال ارسال — صبر کنید…', 'warn');
        return;
    }
    _receiptSubmitting = true;

    const note       = document.getElementById('receipt-note').value.trim();
    const amountText = (document.getElementById('receiptAmount') || {}).textContent || '';
    const btn        = document.getElementById('submitReceiptBtn');

    // نمایش state ارسال
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="btn-icon">⏳</span> در حال ارسال…';
    }
    haptic('light');

    try {
        const _diamondAmt = parseInt(document.getElementById('diamond-amount')?.value) || 0;
        const result = await VexonAPI.submitReceipt({
            kind:    'buy_diamonds',
            ref:     _currentBuyPackId,
            text:    note,
            photo:   _receiptPhotoBase64,
            mime:    _receiptPhotoMime,
            amount:  amountText,
            diamonds: _diamondAmt,
        });

        haptic('success');

        // اگر قبلاً ارسال شده بود — سرور already_sent برمی‌گرداند
        if (result && result.already_sent) {
            toast('✅ رسید شما قبلاً ارسال شده — در انتظار تأیید است', 'success');
        } else {
            toast('✅ رسید با موفقیت ارسال شد — در انتظار تأیید ادمین', 'success');
        }

        // اطلاع به ربات — از طریق API انجام شده، sendData نمی‌زنیم (مینی‌اپ را می‌بندد)
        // _notifyBot('receipt_submitted', { kind: 'buy_diamonds', ref: _currentBuyPackId });

        // ─── نمایش صفحه تأیید — مینی‌اپ را نمی‌بندیم ───────────────────
        // ریست فرم
        _receiptPhotoBase64 = null;
        _receiptPhotoMime   = 'image/jpeg';
        document.getElementById('receiptPhotoInput').value = '';
        document.getElementById('receiptPreview').src = '';
        document.getElementById('receiptPreviewWrap').style.display = 'none';
        const ph = document.getElementById('receiptPlaceholder');
        if (ph) {
            ph.style.display = '';
            ph.innerHTML = `
                <div style="text-align:center;padding:20px 0">
                    <div style="font-size:48px;margin-bottom:12px">✅</div>
                    <p style="font-size:15px;font-weight:700;color:var(--green-2);margin-bottom:6px">رسید ارسال شد!</p>
                    <p style="font-size:12.5px;color:var(--text-muted);line-height:1.7">
                        منتظر تأیید ادمین باشید<br>
                        معمولاً کمتر از ۳۰ دقیقه
                    </p>
                </div>`;
        }
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="btn-icon">✅</span> ارسال شد';
            btn.style.background = 'var(--green-2, #27ae60)';
        }

        // بعد از ۳ ثانیه به صفحه اصلی برو (بدون بستن مینی‌اپ)
        setTimeout(() => {
            backToBuyStep1();
            navigate('home');
            // ریست دکمه برای استفاده‌های بعدی
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<span class="btn-icon">📤</span> ارسال رسید';
                btn.style.background = '';
            }
        }, 3000);

    } catch(e) {
        const errMsg = e.message || 'خطا در ارسال رسید';
        // اگر 409 (در حال پردازش روی سرور)
        if (errMsg.includes('409') || errMsg.includes('در حال پردازش')) {
            toast('⏳ رسید در حال پردازش است — لطفاً صبر کنید', 'warn');
        } else {
            toast('❌ ' + errMsg, 'error');
        }
        haptic('error');
        // ریست دکمه
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span class="btn-icon">📤</span> ارسال رسید';
        }
    } finally {
        // آزادسازی قفل
        _receiptSubmitting = false;
    }
}

/* ========================================================
   پشتیبانی — واقعی (API call)
======================================================== */
async function submitSupport() {
    const msg = document.getElementById('support-msg').value.trim();
    if (!msg) { toast('⚠️ پیام را وارد کنید','warn'); haptic('warning'); return; }

    const btn = document.querySelector('#screen-support .btn-support');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ ارسال…'; }
    haptic('light');

    try {
        await VexonAPI.contactSupport(msg);
        toast('✅ پیام شما با موفقیت ارسال شد', 'success');
        haptic('success');
        document.getElementById('support-msg').value = '';
        updateCharCount();
        setTimeout(back, 1400);
    } catch(e) {
        toast('❌ ' + (e.message || 'خطا در ارسال'), 'error');
        haptic('error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<span class="btn-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></span>ارسال'; }
    }
}

function updateCharCount() {
    const el = document.getElementById('support-msg');
    const c = document.getElementById('charCount');
    if (el && c) c.textContent = (el.value.length || 0) + ' / 1000';
}

/* ========================================================
   COPY & SHARE
======================================================== */
function copyLink(el) {
    const text = el.innerText.replace('برای کپی ضربه بزنید','').trim();
    const done = () => { toast('✅ لینک کپی شد!','success'); haptic('success'); };
    if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(fallbackCopy(text, done));
    } else fallbackCopy(text, done)();
}
function fallbackCopy(text, cb) {
    return () => {
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); cb?.(); } catch(e) {}
        document.body.removeChild(ta);
    };
}

// FIX 5: shareLink — فقط یک بار share می‌کنه (بدون duplication)
function shareLink() {
    // لینک رفرال خالص (بدون badge text)
    const refEl = document.getElementById('refLink');
    const rawText = refEl ? refEl.innerText : '';
    const link = (_referralData?.link) ||
                 rawText.replace('برای کپی ضربه بزنید','').trim() || '';

    if (!link) {
        toast('⚠️ لینک دعوت هنوز بارگذاری نشده', 'warn');
        return;
    }

    const bonusAmount = _referralData?.bonus_per_ref ?? 10;
    // متن share فقط یک link داره — url و text جداست تا تلگرام دوبار paste نکنه
    const shareText = `🚀 با Vexon Self اکانتت ۲۴ ساعته آنلاین باش!\n🎁 با لینک من ثبت‌نام کن و ${bonusAmount} الماس هدیه بگیر:`;

    if (tg?.openTelegramLink) {
        // FIX 5: url=link و text=shareText — تلگرام link رو یه بار کنار text می‌ذاره
        tg.openTelegramLink(
            'https://t.me/share/url?url=' + encodeURIComponent(link) +
            '&text=' + encodeURIComponent(shareText)
        );
    } else if (navigator.share) {
        navigator.share({ title: 'Vexon Self', text: shareText + '\n' + link });
    } else {
        copyLink(refEl);
    }
    haptic('light');
}

function openTgLink(url) {
    haptic('light');
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, '_blank');
}

function openPanel() {
    // FIX: مستقیم به پنل ربات می‌رود — کاربر نیازی به تایپ دستی ندارد
    haptic('light');
    const botUsername = (_supportInfo?.bot_username || '').replace('@', '');
    if (botUsername) {
        const url = 'https://t.me/' + botUsername;
        if (tg?.openTelegramLink) {
            tg.openTelegramLink(url);
        } else {
            window.open(url, '_blank');
        }
    } else {
        toast('🎛 از ربات کلمه ".پنل" را ارسال کنید', 'success');
    }
}

/* ========================================================
   MODAL / CONFIRM
======================================================== */
let modalCallback = null;
function showConfirm(title, text, confirmText='تأیید', cb) {
    haptic('light');
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalText').textContent = text;
    document.getElementById('modalConfirm').textContent = confirmText;
    modalCallback = cb;
    document.getElementById('modalBackdrop').classList.add('show');
}
function closeModal(confirmed) {
    document.getElementById('modalBackdrop').classList.remove('show');
    haptic(confirmed ? 'medium' : 'light');
    if (confirmed && modalCallback) modalCallback();
    modalCallback = null;
}

async function _doLogout() {
    // FIX: logout واقعی — API call می‌زند، نشست را revoke و از DB پاک می‌کند
    try {
        await VexonAPI.logout();
    } catch(e) {
        // حتی اگر API خطا داد، UI رو reset می‌کنیم
        console.warn('[logout] API error (continuing):', e);
    }
    // ریست وضعیت داخلی
    isPowerOn = false;
    isLoggedIn = false;
    _userData = null;
    _statusData = null;
    _applyPowerState(false, false);
    haptic('success');
    toast('✅ با موفقیت از سلف خارج شدید', 'success');
    setTimeout(() => navigate('home'), 1300);
}

function confirmLogout() {
    if (tg?.showPopup) {
        tg.showPopup({
            title: 'خروج از سلف',
            message: 'با خروج از سلف، نشست فعلی پاک می‌شود.\nالماس‌ها و اطلاعات حساب حفظ می‌مانند.',
            buttons: [
                { id: 'yes', type: 'destructive', text: 'خروج' },
                { id: 'no', type: 'cancel' }
            ]
        }, (id) => {
            if (id === 'yes') _doLogout();
        });
    } else {
        showConfirm('آیا مطمئنی؟', 'با خروج از سلف، نشست فعلی پاک می‌شود. الماس‌ها و اطلاعات حساب حفظ می‌مانند.', 'خروج', _doLogout);
    }
}

/* ========================================================
   TOAST
======================================================== */
let _tt;
function toast(msg, type='') {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast show' + (type ? ' ' + type : '');
    clearTimeout(_tt);
    _tt = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ========================================================
   BALANCE SYNC
======================================================== */
function syncBalance(val) {
    const formatted = Number(val).toLocaleString('en-US');
    ['mainBalance','statusBalance','currentBalance','profileBalance',
     'miniDiamond1','miniDiamond2','miniDiamond3','miniDiamond4','miniDiamond5']
    .forEach(id => { const el = document.getElementById(id); if (el) el.textContent = formatted; });
}

/* ========================================================
   REFRESH — بارگذاری مجدد داده‌ها از API
   FIX: sync دوطرفه — syncStatus endpoint وضعیت واقعی پنل ربات را می‌خواند
   یعنی اگر از داخل ربات سلف روشن/خاموش شد، مینی‌اپ هم بلافاصله آپدیت می‌شود
======================================================== */
async function refreshData() {
    try {
        const [meData, stData, syncData] = await Promise.all([
            VexonAPI.me().catch(() => null),
            VexonAPI.status().catch(() => null),
            VexonAPI.syncStatus().catch(() => null),
        ]);
        if (meData) _userData = meData;
        if (stData) _statusData = stData;

        const balance = (_userData?.diamonds ?? _userData?.coins ?? _statusData?.diamonds ?? _statusData?.coins ?? 0);
        syncBalance(balance);
        // نمایش روز باقی‌مانده از remaining_seconds (تبدیل صحیح)
        const remSec = stData?.remaining_seconds ?? 0;
        const daysLeftCalc = Math.floor(remSec / 86400);
        _setText('daysLeft', daysLeftCalc > 0 ? daysLeftCalc : (stData?.days_left ?? 0));

        // نمایش زمان دقیق باقی‌مانده
        const timeDetailed = _fmtTime(remSec) ?? '⚠️ الماس‌ای نداری — سلف خاموش می‌شه';
        _setText('timeLeftDetailed', timeDetailed);

        const phone = stData?.phone || meData?.phone || '—';
        _setText('statusPhone',  phone);
        _setText('profilePhone', phone);

        // FIX #7: sync دوطرفه — وضعیت واقعی را از ربات بخوان
        if (syncData) {
            // is_running از سرور برمی‌گردد (boolean)؛ bot_status هم چک می‌شود
            const newRunning   = syncData.is_running === true || syncData.bot_status === 'running';
            const newHasSession = syncData.has_session ?? (_userData?.logged_in ?? false);

            // اگر وضعیت عوض شده بود UI را بدون toast آپدیت کن
            if (newRunning !== isPowerOn) {
                isPowerOn = newRunning;
                const toggle = document.getElementById('powerToggle');
                const label  = document.getElementById('powerLabel');
                const sub    = document.getElementById('powerSub');
                const badge  = document.getElementById('statusBadge');
                const pBadge = document.getElementById('profileBadge');
                if (newRunning) {
                    if (toggle) toggle.className = 'power-toggle on';
                    if (label)  label.textContent = 'روشن';
                    if (sub)    sub.textContent   = 'سلف شما فعال است';
                    if (badge)  { badge.className = 'badge badge-green'; badge.textContent = 'فعال'; }
                    if (pBadge) { pBadge.className = 'badge badge-green'; pBadge.textContent = 'فعال'; }
                } else {
                    if (toggle) toggle.className = 'power-toggle off';
                    if (label)  label.textContent = 'خاموش';
                    if (sub)    sub.textContent   = 'برای روشن ضربه بزنید';
                    if (badge)  { badge.className = 'badge badge-red'; badge.textContent = 'غیرفعال'; }
                    if (pBadge) { pBadge.className = 'badge badge-red'; pBadge.textContent = 'غیرفعال'; }
                }
            }
            // مراحل نوار را همیشه آپدیت کن
            _applySteps(newHasSession, newRunning);
        }
    } catch(e) { /* silent */ }
}

/* ========================================================
   COPY HELPERS (tracking code & card number)
======================================================== */
function copyTracking() {
    const el = document.getElementById('receiptTracking');
    const txt = (el?.textContent || '').trim();
    if (!txt || txt === '—') return;
    const done = () => { toast('📋 کد پیگیری کپی شد!', 'success'); haptic('success'); };
    if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).then(done).catch(() => fallbackCopy(txt, done)());
    } else fallbackCopy(txt, done)();
}
function copyCard() {
    const el = document.getElementById('receiptCard');
    const txt = (el?.textContent || '').trim().replace(/\s/g, '');
    if (!txt || txt === '—') return;
    const done = () => { toast('💳 شماره کارت کپی شد!', 'success'); haptic('success'); };
    if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).then(done).catch(() => fallbackCopy(txt, done)());
    } else fallbackCopy(txt, done)();
}

/* ========================================================
   PURCHASE HISTORY SCREEN
======================================================== */
let _ordersLoaded = false;

async function loadOrderHistory() {
    const loadWrap  = document.getElementById('ordersLoadingWrap');
    const emptyWrap = document.getElementById('ordersEmptyWrap');
    const listWrap  = document.getElementById('ordersList');
    const miniDiamonds  = document.getElementById('miniDiamondOrders');

    if (miniDiamonds) miniDiamonds.textContent = (_userData?.diamonds ?? _userData?.coins ?? _statusData?.diamonds ?? _statusData?.coins ?? '—') + ' 💎';

    if (loadWrap)  loadWrap.style.display  = '';
    if (emptyWrap) emptyWrap.style.display = 'none';
    if (listWrap)  listWrap.style.display  = 'none';

    try {
        const res = await VexonAPI.orderHistory();
        const orders = res?.orders || [];

        if (loadWrap) loadWrap.style.display = 'none';

        if (orders.length === 0) {
            if (emptyWrap) emptyWrap.style.display = '';
            return;
        }

        if (listWrap) {
            listWrap.innerHTML = '';
            orders.forEach((o, i) => {
                const statusColor = {
                    '✅ تأیید شد':           'var(--green-2)',
                    '❌ رد شد':              'var(--red-1)',
                    '📨 رسید ارسال شد':     'var(--amber)',
                    '⏳ در انتظار پرداخت':  'var(--text-muted)',
                }[o.status_label] || 'var(--text-muted)';

                const priceStr = (o.price || 0).toLocaleString('fa') + ' تومان';
                const diamondsStr = (o.diamonds ?? o.coins ?? 0).toLocaleString('fa') + ' الماس';
                const card = document.createElement('div');
                card.className = `info-card fi fi-${(i % 5) + 1}`;
                card.style.cssText = 'margin-bottom:12px';
                card.innerHTML = `
                    <div class="card-accent" style="background:${statusColor}"></div>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                        <span style="font-size:13px;font-weight:700;color:var(--text-main)">${diamondsStr}</span>
                        <span style="font-size:12px;font-weight:600;color:${statusColor}">${o.status_label}</span>
                    </div>
                    <div class="info-row" style="padding:4px 0">
                        <span class="key">📋 کد پیگیری</span>
                        <span class="val" style="font-family:monospace;font-size:12px;color:var(--red-1);cursor:pointer"
                              onclick="navigator.clipboard?.writeText('${o.tracking_code}').then(()=>toast('کپی شد','success')).catch(()=>{})"
                              title="برای کپی ضربه بزنید">${o.tracking_code}</span>
                    </div>
                    <div class="info-row" style="padding:4px 0">
                        <span class="key">💎 مبلغ</span>
                        <span class="val val-amber">${priceStr}</span>
                    </div>
                    <div class="info-row" style="padding:4px 0;border-bottom:none">
                        <span class="key">📅 تاریخ</span>
                        <span class="val" style="font-size:12px">${o.date}</span>
                    </div>
                `;
                listWrap.appendChild(card);
            });
            listWrap.style.display = '';
        }
        _ordersLoaded = true;
    } catch(e) {
        if (loadWrap) loadWrap.style.display = 'none';
        if (emptyWrap) {
            emptyWrap.style.display = '';
            const p = emptyWrap.querySelector('p');
            if (p) p.textContent = 'خطا در دریافت سفارش‌ها';
        }
    }
}

/* ========================================================
   INIT
======================================================== */
function _vexonBoot() {
    initTelegram();

    const inp = document.getElementById('diamond-amount');
    if (inp) inp.addEventListener('input', () => {
        const n = parseInt(inp.value) || 0;
        const unitPrice = _diamondPacks?.unit_price ?? 50;
        const hint = document.getElementById('diamond-price-hint');
        if (n > 0) hint.innerHTML = 'مبلغ قابل پرداخت: <b>' + (n*unitPrice).toLocaleString('fa') + '</b> تومان';
        else hint.innerHTML = 'مبلغ قابل پرداخت: <b>—</b>';
    });

    const sup = document.getElementById('support-msg');
    if (sup) sup.addEventListener('input', updateCharCount);

    document.querySelectorAll('.action-btn, .quick-tile, .cost-item, .nav-item').forEach(b => {
        b.addEventListener('touchstart', () => haptic('light'), { passive: true });
    });

    // FIX 1: تاخیر کمتر (250ms به جای 500ms) تا لگ اولیه کمتر باشه
    setTimeout(startLoading, 250);

    // FIX: هر ۱۵ ثانیه sync — تغییرات پنل ربات سریع در مینی‌اپ منعکس می‌شود
    setInterval(() => { if (isLoggedIn) refreshData(); }, 15000);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _vexonBoot);
} else {
    _vexonBoot();
}

// Scroll is now instant — pull-to-refresh prevention removed (caused delay on scroll).
// overscroll-behavior: none در CSS کافیست و delay ایجاد نمی‌کند.
