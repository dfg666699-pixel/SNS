/* ================================================================
   Vexon Self — Runtime Config
   این مقادیر در زمان اجرا از سرور Railway خوانده می‌شود.
   VEXON_CONFIG را قبل از app.js در window می‌گذاریم.
================================================================ */
window.VEXON_CONFIG = {
    // Base URL خالی = همون origin ای که Mini App روش سرو می‌شه (Railway)
    API_BASE: "",
    // مسیر API داخل سرور
    API_PREFIX: "/api/miniapp",
    // نسخه‌ی UI
    VERSION: "2.0.0"
};
