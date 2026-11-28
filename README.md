<div align="center">
  <img src="resources/extras/vexon.jpg" alt="Vexon" width="120" style="border-radius: 50%"/>

  <h1>Vexon</h1>
  <p><b>یوزربات شخصی تلگرام — ساخته‌شده با Python و Telethon</b></p>

  <p>
    <img src="https://img.shields.io/badge/Python-3.11-3776AB?style=for-the-badge&logo=python&logoColor=white"/>
    <img src="https://img.shields.io/badge/Telethon-1.44-2CA5E0?style=for-the-badge&logo=telegram&logoColor=white"/>
    <img src="https://img.shields.io/badge/Deploy-Railway-0B0D0E?style=for-the-badge&logo=railway&logoColor=white"/>
    <img src="https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white"/>
  </p>
</div>

---

## 📁 ساختار پروژه

```
Vexon_Self/
├── pyVexon/               # هسته‌ی اصلی بات
│   ├── _misc/            # دکوراتورها، دستیار، start handler
│   ├── dB/               # لایه‌ی دیتابیس
│   ├── fns/              # توابع کمکی
│   └── startup/          # اتصال، لودر، راه‌اندازی
├── saas/                 # پنل مدیریت، بازی‌ها، سرویس‌ها
├── webapp/               # رابط وب (Mini App)
├── resources/            # تصاویر و فایل‌های استاتیک
├── Dockerfile
└── railway.json
```

---

## ⚙️ پیش‌نیازها

| مورد | از کجا |
|:---|:---|
| `API_ID` و `API_HASH` | [my.telegram.org](https://my.telegram.org) → API development tools |
| `PANEL_BOT_TOKEN` | ساخت بات از [@BotFather](https://t.me/BotFather) |
| **Redis** | پلاگین Redis در Railway |

---

## 🚀 راه‌اندازی

### ۱ — آپلود به GitHub

```bash
git init
git add .
git commit -m "init: Vexon"
git branch -M main
git remote add origin https://github.com/<USERNAME>/<REPO>.git
git push -u origin main
```

> 🔒 ریپو را **Private** بسازید.

---

### ۲ — دیپلوی در Railway

**گام ۱** — وارد [railway.app](https://railway.app) شوید

**گام ۲** — پروژه جدید بسازید:
`New Project` → `Deploy from GitHub repo` → ریپوی خود را انتخاب کنید

**گام ۳** — Redis اضافه کنید:
`+ New` → `Database` → `Add Redis`

**گام ۴** — متغیرها را در تب `Variables` وارد کنید:

<br>

**🔑 Telegram API**

| متغیر | توضیح |
|:---|:---|
| `API_ID` | عدد api_id از my.telegram.org |
| `API_HASH` | رشته‌ی api_hash از my.telegram.org |
| `ADMIN_ID` | آیدی عددی اکانت ادمین اصلی |

<br>

**👤 اکانت SaaS**

| متغیر | توضیح |
|:---|:---|
| `SAAS_ADMIN_ID` | آیدی عددی ادمین پنل |
| `SAAS_API_ID` | api_id اکانت SaaS |
| `SAAS_API_HASH` | api_hash اکانت SaaS |

<br>

**🤖 ربات‌ها**

| متغیر | توضیح |
|:---|:---|
| `BOT_TOKEN` | توکن ربات دستیار — خالی بماند تا خودکار ساخته شود |
| `PANEL_BOT_TOKEN` | توکن ربات پنل از BotFather |
| `PANEL_BOT_USERNAME` | یوزرنیم ربات پنل (بدون @) |
| `SAAS_BOT_USERNAME` | یوزرنیم ربات SaaS |

<br>

**💳 اطلاعات پرداخت**

| متغیر | توضیح |
|:---|:---|
| `SAAS_CARD` | شماره کارت برای پرداخت |
| `SAAS_CARD_OWNER` | نام صاحب کارت |
| `SAAS_SUPPORT` | یوزرنیم پشتیبانی |
| `SAAS_NAME` | نام نمایشی سرویس |

<br>

**📢 کانال و گروه**

| متغیر | توضیح |
|:---|:---|
| `SAAS_CHANNEL_LINK` | لینک کانال اصلی |
| `SAAS_CHANNEL_LINK2` | لینک کانال دوم |
| `SAAS_GROUP_LINK` | لینک گروه |

<br>

**🌐 سرویس‌ها**

| متغیر | توضیح |
|:---|:---|
| `MINIAPP_BASE_URL` | آدرس Railway برای Mini App |
| `OPENROUTER_API_KEY` | کلید API هوش مصنوعی |
| `REDIS_URL` | `${{Redis.REDIS_URL}}` |

<br>

**گام ۵** — دکمه‌ی `Deploy` را بزنید — بعد از ۱ تا ۲ دقیقه بات آنلاین می‌شود.

---

## 🔄 آپدیت

هر تغییری در کد بدهید و `git push` کنید — Railway به‌صورت خودکار دوباره build و deploy می‌کند.