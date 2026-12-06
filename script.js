/* =========================================================
   ProTech — script.js  (كل منطق الموقع في ملف واحد)
   الموقع صفحة واحدة (index.html) والتنقل بين الأقسام بالـ hash:
   #/home  #/machines  #/store  #/product/<id>  #/team  #/settings
   فايربيز (db / auth) جاي من firebase.js
   ========================================================= */

let WHATSAPP_ADMIN = "201000000000";   // بيتغيّر تلقائيًا من إعدادات الأدمن
let SETTINGS = {};                      // settings/site_config
let MEDIA = [];                         // كل مستندات site_media
let MY_LIKES = new Set();               // إعجابات المستخدم الحالي
let SITE_WALLETS = {};
const VIEWS = ['home', 'machines', 'store', 'product', 'team', 'settings'];
let lastView = null;
let navDepth = 0;

/* ---------- أدوات صغيرة ---------- */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SHOW_PRICES = false;   // غيّرها لـ true لو عايز الأسعار ترجع تظهر في الموقع
const money = (n) => `${Number(n || 0).toLocaleString('en-US')} ج.م`;
const byId = (id) => MEDIA.find((m) => m.id === id);
const byCat = (cat) => MEDIA.filter((m) => m.category === cat);

let toastTimer;
function toast(msg) {
  const el = $('siteToast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

/* ---------- الهيدر + البانل الجانبي ---------- */
window.addEventListener('scroll', () => $('siteHeader').classList.toggle('scrolled', window.scrollY > 10));
function openMobilePanel() { $('mobilePanelOverlay').classList.add('open'); }
function closeMobilePanel() { $('mobilePanelOverlay').classList.remove('open'); }
$('navToggle').addEventListener('click', openMobilePanel);

/* ---------- الوضع الليلي ---------- */
function applySavedTheme() {
  const saved = localStorage.getItem('protech-theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  document.querySelectorAll('.theme-switch').forEach((s) => s.classList.toggle('on', saved === 'dark'));
}
function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('protech-theme', next);
  applySavedTheme();
}
applySavedTheme();

/* ---------- اللغة (عربي / إنجليزي) ---------- */
const TRANSLATIONS = {
  en: {
    nav_home: 'Home', nav_machines: 'Machines', nav_store: 'Store', nav_team: 'Team', nav_settings: 'Settings',
    hero_eyebrow: 'ProTech · Sales, Service & Genuine Ink',
    hero_title: '25+ Years of Experience in Printer Sales & Maintenance',
    hero_desc: 'Digital printing machines for sale, full technical support and maintenance, and genuine ink & toner for every type — with real warranty and follow-up until your machine runs perfectly.',
    hero_cta_shop: 'Shop Ink Now', hero_cta_consult: 'Request Technical Consultation',
    quick_title: 'What do you need right now?', quick_inks: 'Ink', quick_machines: 'Machines',
    quick_maintenance: 'Request Maintenance', quick_parts: 'Spare Parts',
    services_title: 'Everything You Need Under One Roof', faq_title: 'Frequently Asked Questions',
    mp_dark_mode: 'Dark Mode', mp_language: 'Language', mp_quick_actions: 'Quick Access',
    mp_cart: 'Cart', mp_whatsapp: 'WhatsApp Us', mp_maintenance: 'Request Maintenance'
  }
};
function applyLanguage(lang) {
  const dict = TRANSLATIONS[lang];
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    if (el.dataset.orig === undefined) el.dataset.orig = el.innerHTML;
    if (el.dataset.custom) return; // نص جاي من الأدمن — ما نغيّرهوش
    el.innerHTML = (dict && dict[el.getAttribute('data-i18n')]) || el.dataset.orig;
  });
  document.documentElement.setAttribute('lang', lang === 'en' ? 'en' : 'ar');
  document.documentElement.setAttribute('dir', lang === 'en' ? 'ltr' : 'rtl');
  document.querySelectorAll('.mp-lang-btn, .lang-choice').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
  localStorage.setItem('protech-lang', lang);
}
function setLanguage(lang) { applyLanguage(lang); }

/* ---------- الصفحة الرئيسية: reveal + عدّاد + سلايدر + أسئلة شائعة ---------- */
const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in-view'); revealObserver.unobserve(e.target); } });
}, { threshold: 0.15 });
document.querySelectorAll('.reveal').forEach((el) => revealObserver.observe(el));

function animateCounter(el) {
  const target = parseInt(el.dataset.target, 10), duration = 1400, start = performance.now();
  (function step(now) {
    const p = Math.min((now - start) / duration, 1);
    el.textContent = p < 1 ? Math.floor(p * target) : target;
    if (p < 1) requestAnimationFrame(step); else el.dataset.done = '1';
  })(start);
}
const counterObserver = new IntersectionObserver((entries) => {
  entries.forEach((e) => { if (e.isIntersecting) { animateCounter(e.target); counterObserver.unobserve(e.target); } });
}, { threshold: 0.5 });
document.querySelectorAll('.counter').forEach((el) => counterObserver.observe(el));

/* ---------- سلايدر البانر (الصور من تبويب "سلايدر الرئيسية" في الأدمن) ---------- */
const HERO_DEFAULT = 'صور/WhatsApp  2026-08-09 at 2.35.41 PM.jpeg';
let heroItems = [], heroIdx = 0, heroTimer = null, heroSig = '';
const heroMs = () => { const s = Number(SETTINGS.heroInterval); return (s >= 1 && s <= 30 ? s : 3) * 1000; };
const heroBg = (u) => `url("${String(u).replace(/"/g, '%22')}")`;

function heroSchedule() {
  clearTimeout(heroTimer);
  if (heroItems.length < 2) return;                       // عنصر واحد: مفيش تبديل
  const next = () => heroGo(heroIdx + 1);
  const v = document.querySelector('#heroSlides .hero-slide.active video');
  if (v) { v.onended = next; v.onerror = next; heroTimer = setTimeout(next, 60000); }   // الفيديو بيكمّل للآخر (أقصى دقيقة)
  else heroTimer = setTimeout(next, heroMs());
}
const heroRestart = heroSchedule;
function heroGo(i) {
  const slides = document.querySelectorAll('#heroSlides .hero-slide'), dots = document.querySelectorAll('#heroDots .slide-dot');
  if (!slides.length) return;
  heroIdx = (i + slides.length) % slides.length;
  slides.forEach((s, n) => {
    s.classList.toggle('active', n === heroIdx);
    const v = s.querySelector('video');
    if (v) {
      if (n === heroIdx) { v.currentTime = 0; const p = v.play(); if (p && p.catch) p.catch(() => { clearTimeout(heroTimer); heroTimer = setTimeout(() => heroGo(heroIdx + 1), heroMs()); }); }
      else v.pause();
    }
  });
  dots.forEach((d, n) => d.classList.toggle('active', n === heroIdx));
  heroSchedule();
}
function renderHeroSlider() {
  const sorted = byCat('hero_slide').filter((m) => m.imageUrl || m.videoUrl).sort((a, b) =>
    (a.order ?? 1e9) - (b.order ?? 1e9) || ((a.createdAt && a.createdAt.seconds) || 0) - ((b.createdAt && b.createdAt.seconds) || 0));
  const items = sorted.length ? sorted.map((m) => m.videoUrl ? { url: m.videoUrl, video: true } : { url: m.imageUrl }) : [{ url: HERO_DEFAULT }];
  const sig = items.map((i) => (i.video ? 'v:' : 'i:') + i.url).join('|') + '@' + heroMs();
  if (sig === heroSig) return;
  heroSig = sig; heroItems = items;
  items.forEach((i) => { if (!i.video) { const im = new Image(); im.src = i.url; } });   // تحميل مسبق للصور
  $('heroSlides').innerHTML = items.map((i) => i.video
    ? `<div class="hero-slide"><video muted playsinline webkit-playsinline preload="auto" ${items.length === 1 ? 'loop' : ''} src="${esc(i.url)}"></video></div>`
    : `<div class="hero-slide" style='background-image:${heroBg(i.url).replace(/'/g, '%27')}'></div>`).join('');
  $('heroDots').innerHTML = items.map((i, n) => `<button type="button" class="slide-dot" aria-label="عنصر ${n + 1}"></button>`).join('');
  document.querySelectorAll('#heroDots .slide-dot').forEach((d, n) => d.addEventListener('click', () => heroGo(n)));
  $('heroSlider').classList.toggle('single', items.length < 2);
  heroIdx = 0; heroGo(0);
}
$('heroPrev').addEventListener('click', () => heroGo(heroIdx - 1));
$('heroNext').addEventListener('click', () => heroGo(heroIdx + 1));
(function heroSwipe() {   // سحب بالصباع على الموبايل
  let x0 = null; const el = $('heroSlider');
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) heroGo(heroIdx + (dx < 0 ? 1 : -1));
  }, { passive: true });
})();

document.querySelectorAll('.faq-item').forEach((item) => {
  item.querySelector('.faq-q').addEventListener('click', () => {
    const wasOpen = item.classList.contains('open');
    document.querySelectorAll('.faq-item').forEach((i) => i.classList.remove('open'));
    if (!wasOpen) item.classList.add('open');
  });
});

/* ---------- النوافذ (Modals) + Lightbox ---------- */
function openConsultationModal() { $('consultationModal').classList.add('open'); }
function closeConsultationModal() { $('consultationModal').classList.remove('open'); }
function openMaintenanceModal() { $('maintenanceModal').classList.add('open'); }
function closeMaintenanceModal() { $('maintenanceModal').classList.remove('open'); }
function openLightbox(src) { $('lightboxImg').src = src; $('myLightbox').classList.add('open'); }
function closeLightbox() { $('myLightbox').classList.remove('open'); }
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeConsultationModal(); closeMaintenanceModal(); closeCartModal(); closeLightbox(); closeMobilePanel(); closeQuoteModal(); closeLegal(); }
});

/* ---------- حفظ الطلبات (بتظهر في تاب "الطلبات" بالأدمن) ---------- */
function saveOrder(data) {
  return db.collection('orders').add({ ...data, status: 'pending', createdAt: firebase.firestore.FieldValue.serverTimestamp() })
    .catch((err) => console.error('saveOrder error:', err.message));
}

function sendMaintenanceRequest(event) {
  event.preventDefault();
  const form = event.target;
  const customerName = form.customerName.value.trim(), machine = form.machine.value.trim();
  const issue = form.issue.value.trim(), phone = form.phone.value.trim();
  saveOrder({ type: 'maintenance', customerName, phone, details: `الماكينة: ${machine} — المشكلة: ${issue}` });
  const message = `طلب صيانة جديد من موقع ProTech%0A` +
    `اسم العميل: ${encodeURIComponent(customerName)}%0Aنوع الماكينة: ${encodeURIComponent(machine)}%0A` +
    `المشكلة: ${encodeURIComponent(issue)}%0Aرقم التواصل: ${encodeURIComponent(phone)}`;
  window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${message}`, '_blank');
  form.reset(); closeMaintenanceModal();
  return false;
}

/* ---------- طلب عرض سعر ---------- */
function openQuoteModal(product) {
  const f = $('quoteForm');
  if (product && typeof product === 'string') f.product.value = product;
  $('quoteModal').classList.add('open');
}
function closeQuoteModal() { $('quoteModal').classList.remove('open'); }
function sendQuoteRequest(event) {
  event.preventDefault();
  const form = event.target;
  const customerName = form.customerName.value.trim(), phone = form.phone.value.trim();
  const product = form.product.value.trim(), notes = form.notes.value.trim();
  saveOrder({ type: 'quote', customerName, phone, details: `المطلوب: ${product}${notes ? ' — ملاحظات: ' + notes : ''}` });
  const message = `طلب عرض سعر من موقع ProTech%0A` +
    `الاسم: ${encodeURIComponent(customerName)}%0Aرقم التواصل: ${encodeURIComponent(phone)}%0A` +
    `المطلوب: ${encodeURIComponent(product)}` + (notes ? `%0Aملاحظات: ${encodeURIComponent(notes)}` : '');
  window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${message}`, '_blank');
  form.reset(); closeQuoteModal();
  toast('تم تسجيل طلبك — هنرد عليك بالسعر قريبًا');
  return false;
}

/* ---------- الصفحات القانونية (نصوص افتراضية — الأدمن يقدر يعدّلها من الإعدادات) ---------- */
const LEGAL_TITLES = { privacy: 'سياسة الخصوصية', warranty: 'الضمان والاسترجاع', terms: 'شروط الاستخدام' };
const LEGAL_DEFAULTS = {
  privacy: `# البيانات اللي بنجمعها
لما تطلب عرض سعر أو صيانة أو تسجّل حساب، بنحفظ اسمك ورقم تليفونك وإيميلك (لو كتبته) وتفاصيل طلبك.

# بنستخدمها في إيه
بنستخدمها بس عشان نرد على طلبك ونتابع معاك التوريد أو الصيانة أو الضمان.

# مشاركة البيانات
مش بنبيع بياناتك ولا بنشاركها مع أي جهة تانية، إلا لو ده لازم لتنفيذ طلبك (زي شركة الشحن) أو لو القانون طلب كده.

# حفظ البيانات
بياناتك بتتحفظ على خدمات Google Firebase. وبتتحمي بإعدادات أمان الخدمة.

# حقوقك
تقدر في أي وقت تطلب تعديل بياناتك أو حذفها بالتواصل معانا من أرقامنا الموجودة في الموقع.`,
  warranty: `# الضمان
الماكينات وقطع الغيار اللي بنوردها ليها ضمان. مدة الضمان وشروطه بتختلف حسب نوع الماكينة أو القطعة، وبتتحدد وتتكتب للعميل وقت الشراء.

# اللي الضمان مش بيغطيه
الأعطال الناتجة عن سوء الاستخدام، أو التشغيل بأحبار أو مواد غير مناسبة للماكينة، أو الصيانة عند جهة غير معتمدة، أو الحوادث والكهرباء غير المستقرة.

# الأحبار والمواد
الأحبار والمواد المغلقة بتتراجع بالشروط اللي بنتفق عليها وقت الشراء. المنتجات المفتوحة أو المستخدمة مش بتترجع.

# إزاي تطلب ضمان أو استرجاع
كلمنا على واتساب ومعاك اسمك وتفاصيل الطلب، وفريقنا هيراجع الحالة ويرد عليك.`,
  terms: `# استخدام الموقع
الموقع بيعرض منتجاتنا وخدماتنا ويسهّل التواصل معانا. باستخدامك له بتوافق على الشروط دي.

# الأسعار والتوفر
الأسعار والتوفر بيتأكدوا معانا مباشرة وقت الطلب، ومش بتظهر في الموقع. عرض السعر اللي بنبعته ليك هو اللي بيتعمل بيه.

# الطلبات
طلبك عبر الموقع بيتحول لطلب فعلي بعد ما فريقنا يأكد معاك التفاصيل والسعر وطريقة الدفع.

# المحتوى
الصور والنصوص والشعارات في الموقع ملك ProTech ومينفعش استخدامها بدون إذن.

# التعديلات
ممكن نعدّل الشروط دي من وقت للتاني، واستمرارك في استخدام الموقع معناه موافقتك على التعديلات.`
};
function openLegal(kind) {
  const custom = (SETTINGS[kind + 'Text'] || '').trim();
  const text = custom || LEGAL_DEFAULTS[kind] || '';
  $('legalTitle').textContent = LEGAL_TITLES[kind] || '';
  $('legalBody').innerHTML = text.split(/\n{1,}/).map((line) => line.trim()).filter(Boolean).map((line) =>
    line.startsWith('#') ? `<h4>${esc(line.replace(/^#+\s*/, ''))}</h4>` : `<p>${esc(line)}</p>`).join('');
  $('legalModal').classList.add('open');
}
function closeLegal() { $('legalModal').classList.remove('open'); }

/* =========================================================
   السلة (localStorage — المفتاح protech_cart)
   ========================================================= */
function getCart() { try { return JSON.parse(localStorage.getItem('protech_cart') || '[]'); } catch (e) { return []; } }
function saveCart(cart) { localStorage.setItem('protech_cart', JSON.stringify(cart)); updateCartBadge(); }
function updateCartBadge() {
  const count = getCart().reduce((s, i) => s + (i.qty || 1), 0);
  ['cart-count', 'cart-count-mp'].forEach((id) => { if ($(id)) $(id).textContent = count; });
}
function addToCart(title, price, qty) {
  qty = qty || 1;
  const cart = getCart();
  const existing = cart.find((i) => i.title === title && i.price === (price || 0));
  if (existing) existing.qty = (existing.qty || 1) + qty;
  else cart.push({ title, price: price || 0, qty });
  saveCart(cart);
  toast(`تمت إضافة (${title}) إلى السلة`);
}
function addToCartById(id, qty) { const it = byId(id); if (it) addToCart(it.title || 'منتج', it.price || 0, qty || 1); }
function buyNowById(id, qty) { addToCartById(id, qty); openCartModal(); }
function changeCartQty(idx, delta) {
  const cart = getCart();
  if (!cart[idx]) return;
  cart[idx].qty = Math.max(1, (cart[idx].qty || 1) + delta);
  saveCart(cart); renderCart();
}
function removeFromCart(idx) { const cart = getCart(); cart.splice(idx, 1); saveCart(cart); renderCart(); }
function clearCart() {
  if (!getCart().length) return;
  if (!confirm('تفريغ السلة بالكامل؟')) return;
  saveCart([]); renderCart();
}
function renderCart() {
  const cart = getCart(), box = $('cartItemsContainer');
  let total = 0;
  box.innerHTML = cart.length ? '' : '<p style="text-align:center;color:var(--muted);padding:14px 0">السلة فاضية دلوقتي</p>';
  cart.forEach((item, idx) => {
    const price = item.price || 0, qty = item.qty || 1;
    total += price * qty;
    const row = document.createElement('div');
    row.className = 'cart-row';
    row.innerHTML = `
      <span>${esc(item.title)}
        <span class="qty-mini"><button onclick="changeCartQty(${idx},-1)">−</button><b>${qty}</b><button onclick="changeCartQty(${idx},1)">+</button></span>
      </span>
      <span style="display:flex;align-items:center;gap:10px">
        ${SHOW_PRICES ? `<b>${money(price * qty)}</b>` : ''}
        <button onclick="removeFromCart(${idx})" style="background:none;border:none;color:#e11d48;font-size:17px">&times;</button>
      </span>`;
    box.appendChild(row);
  });
  $('cartTotalPrice').textContent = money(total);
  $('cartTotalPrice').parentElement.style.display = SHOW_PRICES ? '' : 'none';
}
function openCartModal() { renderCart(); renderPaymentOptions(); if ($('paymentMethodBox')) $('paymentMethodBox').style.display = SHOW_PRICES ? '' : 'none'; $('cartModal').classList.add('open'); }
function closeCartModal() { $('cartModal').classList.remove('open'); }

/* ---------- طرق الدفع ---------- */
const PAYMENT_METHOD_LABELS = { cash: 'الدفع عند الاستلام', wallet: 'محفظة إلكترونية', card: 'فيزا / بطاقة' };
const WALLET_LABELS = { vodafone: 'فودافون كاش', etisalat: 'اتصالات كاش', orange: 'أورانج كاش' };
let selectedPaymentMethod = 'cash';
let selectedWalletProvider = null;

function renderPaymentOptions() {
  selectedPaymentMethod = 'cash'; selectedWalletProvider = null;
  $('paymentMethodBox').innerHTML = `
    <label class="pm-label">طريقة الدفع</label>
    <div class="pm-cards">
      <button type="button" class="pm-card active" data-method="cash" onclick="selectPaymentMethod('cash')"><i class="fa-solid fa-truck-fast"></i><span>${PAYMENT_METHOD_LABELS.cash}</span></button>
      <button type="button" class="pm-card" data-method="wallet" onclick="selectPaymentMethod('wallet')"><i class="fa-solid fa-wallet"></i><span>${PAYMENT_METHOD_LABELS.wallet}</span></button>
      <button type="button" class="pm-card" data-method="card" onclick="selectPaymentMethod('card')"><i class="fa-solid fa-credit-card"></i><span>${PAYMENT_METHOD_LABELS.card}</span></button>
    </div>
    <div id="paymentDetailBox"></div>`;
  renderPaymentDetail();
}
function selectPaymentMethod(method) {
  selectedPaymentMethod = method; selectedWalletProvider = null;
  document.querySelectorAll('.pm-card').forEach((c) => c.classList.toggle('active', c.dataset.method === method));
  renderPaymentDetail();
}
function renderPaymentDetail() {
  const box = $('paymentDetailBox');
  if (!box) return;
  if (selectedPaymentMethod === 'cash') box.innerHTML = `<p class="pm-note"><i class="fa-solid fa-circle-check"></i> هتدفع نقدًا وقت الاستلام مباشرة.</p>`;
  else if (selectedPaymentMethod === 'card') box.innerHTML = `<p class="pm-note"><i class="fa-solid fa-circle-info"></i> بعد تأكيد الطلب، هيتواصل معاك فريقنا على واتساب برابط دفع آمن بالفيزا.</p>`;
  else box.innerHTML = `
      <div class="wallet-providers">
        <button type="button" class="wp-chip" data-provider="vodafone" onclick="selectWalletProvider('vodafone')"><i class="fa-solid fa-wallet" style="color:#e60000"></i> فودافون كاش</button>
        <button type="button" class="wp-chip" data-provider="etisalat" onclick="selectWalletProvider('etisalat')"><i class="fa-solid fa-wallet" style="color:#00a651"></i> اتصالات كاش</button>
        <button type="button" class="wp-chip" data-provider="orange" onclick="selectWalletProvider('orange')"><i class="fa-solid fa-wallet" style="color:#ff7900"></i> أورانج كاش</button>
      </div>
      <div id="walletStepsBox"></div>`;
}
function selectWalletProvider(provider) {
  selectedWalletProvider = provider;
  document.querySelectorAll('.wp-chip').forEach((c) => c.classList.toggle('active', c.dataset.provider === provider));
  const number = SITE_WALLETS[provider], steps = $('walletStepsBox');
  if (!number) {
    steps.innerHTML = `<p class="pm-note" style="color:#e5484d"><i class="fa-solid fa-triangle-exclamation"></i> لسه مفيش رقم ${WALLET_LABELS[provider]} متاح، اختار طريقة تانية.</p>`;
    return;
  }
  steps.innerHTML = `
    <div class="pm-steps">
      <div class="pm-step"><span class="step-num">1</span>
        <div>حوّل المبلغ على رقم <b class="mono-num">${esc(number)}</b> (${WALLET_LABELS[provider]})
          <button type="button" class="copy-btn" onclick="copyWalletNumber(this,'${esc(number)}')"><i class="fa-solid fa-copy"></i> نسخ</button></div></div>
      <div class="pm-step"><span class="step-num">2</span><div><input type="tel" id="cartPaymentRef" placeholder="اكتب رقمك اللي حوّلت منه"></div></div>
    </div>`;
}
function copyWalletNumber(btn, number) {
  navigator.clipboard.writeText(number).then(() => {
    const original = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> اتنسخ';
    setTimeout(() => (btn.innerHTML = original), 1800);
  });
}

function downloadInvoice() {
  const cart = getCart();
  if (!cart.length) { toast('السلة فاضية، مفيش فاتورة لتنزيلها.'); return; }
  let total = 0, text = 'فاتورة ProTech\n===================\n';
  cart.forEach((item) => {
    const price = item.price || 0, qty = item.qty || 1;
    total += price * qty;
    text += SHOW_PRICES ? `${item.title} × ${qty} = ${price * qty} ج.م\n` : `${item.title} × ${qty}\n`;
  });
  text += SHOW_PRICES ? `===================\nالإجمالي: ${total} ج.م` : '===================';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  link.download = 'protech-invoice.txt';
  link.click();
}

function checkoutToWhatsApp() {
  const cart = getCart();
  if (!cart.length) { toast('السلة فاضية، ضيف منتجات الأول.'); return; }
  const customerName = $('cartCustomerName').value.trim(), customerPhone = $('cartCustomerPhone').value.trim();
  if (!customerName || !customerPhone) { alert('من فضلك اكتب اسمك ورقم تليفونك قبل إتمام الطلب.'); return; }

  let paymentRef = '', paymentLabel = PAYMENT_METHOD_LABELS.cash, paymentStatus = 'not_required';
  if (selectedPaymentMethod === 'wallet') {
    if (!selectedWalletProvider) { alert('اختار نوع المحفظة الأول.'); return; }
    paymentRef = ($('cartPaymentRef') || {}).value ? $('cartPaymentRef').value.trim() : '';
    if (!paymentRef) { alert('اكتب رقمك اللي حوّلت منه قبل تأكيد الطلب.'); return; }
    paymentLabel = `محفظة إلكترونية — ${WALLET_LABELS[selectedWalletProvider]}`;
    paymentStatus = 'awaiting_confirmation';
  } else if (selectedPaymentMethod === 'card') {
    paymentLabel = 'فيزا / بطاقة (هيتواصل معاك فريقنا برابط دفع آمن)';
    paymentStatus = 'awaiting_link';
  }

  let total = 0;
  const itemsList = [];
  let message = (SHOW_PRICES ? 'طلب شراء جديد من موقع ProTech' : 'استفسار عن أسعار من موقع ProTech') + '%0A%0A';
  message += `اسم العميل: ${encodeURIComponent(customerName)}%0Aرقم التليفون: ${encodeURIComponent(customerPhone)}%0A`;
  if (SHOW_PRICES) message += `طريقة الدفع: ${encodeURIComponent(paymentLabel)}%0A`;
  if (paymentRef) message += `رقم التحويل منه: ${encodeURIComponent(paymentRef)}%0A`;
  message += '%0A';
  cart.forEach((item) => {
    const price = item.price || 0, qty = item.qty || 1;
    total += price * qty;
    itemsList.push(SHOW_PRICES ? `${item.title} × ${qty} = ${price * qty} ج.م` : `${item.title} × ${qty}`);
    message += SHOW_PRICES ? `${encodeURIComponent(item.title)} × ${qty} = ${price * qty} ج.م%0A` : `${encodeURIComponent(item.title)} × ${qty}%0A`;
  });
  if (SHOW_PRICES) message += `%0Aالإجمالي: ${total} ج.م`;

  saveOrder({
    type: 'purchase', customerName, phone: customerPhone, details: itemsList.join(' | '), total,
    paymentMethod: selectedPaymentMethod, walletProvider: selectedWalletProvider, paymentRef, paymentStatus
  });
  window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${message}`, '_blank');
}

updateCartBadge();
window.addEventListener('storage', (e) => { if (e.key === 'protech_cart') updateCartBadge(); });

/* =========================================================
   إعدادات الموقع العامة (settings/site_config) — بتتحدّث لايف من الأدمن
   ========================================================= */
const SOCIAL_ICON_MAP = {
  whatsapp: 'fa-brands fa-whatsapp', facebook: 'fa-brands fa-facebook-f', instagram: 'fa-brands fa-instagram',
  tiktok: 'fa-brands fa-tiktok', youtube: 'fa-brands fa-youtube', email: 'fa-solid fa-envelope',
  website: 'fa-solid fa-globe', phone: 'fa-solid fa-phone'
};

function updateWaLink(el, phone) { el.href = el.href.replace(/wa\.me\/\d+/, 'wa.me/' + phone); }

let adsTimer;
function applySiteSettings() {
  const s = SETTINGS;
  if (s.phone1) document.querySelectorAll('[data-wa="phone1"]').forEach((el) => updateWaLink(el, s.phone1));
  if (s.phone2) document.querySelectorAll('[data-wa="phone2"]').forEach((el) => updateWaLink(el, s.phone2));
  if (s.cartPhone || s.phone1) WHATSAPP_ADMIN = s.cartPhone || s.phone1;

  // البار العلوي
  const bar = $('topbar');
  if (s.topbarStatus || s.topbarHours) {
    bar.style.display = 'flex';
    bar.querySelector('.topbar-status').innerHTML = s.topbarStatus ? `<span class="dot"></span> ${esc(s.topbarStatus)}` : '';
    bar.querySelector('.topbar-hours').innerHTML = s.topbarHours ? `<i class="fa-regular fa-clock"></i> ${esc(s.topbarHours)}` : '';
  } else bar.style.display = 'none';

  // شريط الإعلان الثابت
  let promo = $('promoBanner');
  if (s.promoEnabled && s.promoText) {
    if (!promo) {
      promo = document.createElement('div');
      promo.id = 'promoBanner'; promo.className = 'promo-banner';
      $('siteHeader').insertAdjacentElement('afterend', promo);
    }
    promo.innerHTML = `<span><i class="fa-solid fa-bullhorn"></i> ${esc(s.promoText)}</span>
      ${s.promoLink ? `<a href="${esc(s.promoLink)}" target="_blank">التفاصيل</a>` : ''}
      <button aria-label="إغلاق" onclick="this.parentElement.remove()">&times;</button>`;
  } else if (promo) promo.remove();

  SITE_WALLETS = { vodafone: s.walletVodafone || '', etisalat: s.walletEtisalat || '', orange: s.walletOrange || '' };

  // السوشيال: من الأدمن، ولو فاضي بنبنيه من رقم الواتساب والإيميل
  const socials = (Array.isArray(s.socialLinks) && s.socialLinks.length) ? s.socialLinks.slice() : [];
  if (!socials.length) {
    if (s.phone1) socials.push({ platform: 'whatsapp', url: 'https://wa.me/' + s.phone1 });
    if (s.contactEmail) socials.push({ platform: 'email', url: 'mailto:' + s.contactEmail });
  }
  $('footerSocial').innerHTML = socials.map((l) =>
    `<a href="${esc(l.url)}" target="_blank" rel="noopener"><i class="${SOCIAL_ICON_MAP[l.platform] || 'fa-solid fa-link'}"></i></a>`).join('');

  // بيانات التواصل والعنوان
  const hours = s.workHours || s.topbarHours || '';
  const mapHref = s.mapLink || (s.address ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.address) : '');
  const rows = [];
  if (s.phone1) rows.push({ icon: 'fa-solid fa-phone', label: 'تليفون / واتساب', html: `<a href="tel:+${esc(s.phone1)}" dir="ltr">+${esc(s.phone1)}</a>` });
  if (s.phone2) rows.push({ icon: 'fa-solid fa-phone', label: 'رقم تاني', html: `<a href="tel:+${esc(s.phone2)}" dir="ltr">+${esc(s.phone2)}</a>` });
  if (s.contactEmail) rows.push({ icon: 'fa-solid fa-envelope', label: 'الإيميل', html: `<a href="mailto:${esc(s.contactEmail)}">${esc(s.contactEmail)}</a>` });
  if (s.address) rows.push({ icon: 'fa-solid fa-location-dot', label: 'العنوان', html: esc(s.address) });
  if (hours) rows.push({ icon: 'fa-regular fa-clock', label: 'مواعيد العمل', html: esc(hours) });
  if (rows.length) {
    $('footerContact').innerHTML = rows.map((r) => `<li><i class="${r.icon}"></i> <span>${r.html}</span></li>`).join('');
  }
  const mapBtn = $('footerMapBtn');
  mapBtn.style.display = mapHref ? 'inline-flex' : 'none';
  if (mapHref) mapBtn.href = mapHref;

  // قسم "موقعنا" في الرئيسية
  const loc = $('locationSection');
  loc.style.display = (s.address || mapHref) ? '' : 'none';
  if (s.address || mapHref) {
    $('locationInfo').innerHTML = rows.map((r) => `<div class="loc-row"><i class="${r.icon}"></i><div><small>${r.label}</small><div>${r.html}</div></div></div>`).join('') +
      (mapHref ? `<a class="btn btn-primary" href="${esc(mapHref)}" target="_blank" rel="noopener" style="margin-top:14px"><i class="fa-solid fa-location-arrow"></i> اتجاهات على الخريطة</a>` : '');
    const q = s.address || '';
    const src = q ? 'https://www.google.com/maps?q=' + encodeURIComponent(q) + '&output=embed' : '';
    const mapBox = $('locationMap');
    if (src && mapBox.dataset.src !== src) {
      mapBox.dataset.src = src;
      mapBox.innerHTML = `<iframe src="${esc(src)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="موقعنا على الخريطة" allowfullscreen></iframe>`;
    }
    mapBox.style.display = src ? '' : 'none';
  }
  if (Array.isArray(s.consultationNumbers) && s.consultationNumbers.length) {
    $('consultationNumbersList').innerHTML = s.consultationNumbers.map((c) =>
      `<a class="wa-choice" href="https://wa.me/${esc(c.phone)}" target="_blank"><i class="fa-brands fa-whatsapp"></i> ${esc(c.name || 'تواصل معنا')}</a>`).join('');
  }

  // أرقام الثقة في الرئيسية (لو الأدمن عدّلها)
  document.querySelectorAll('.stats-strip .stat-box').forEach((box, i) => {
    const v = parseInt(s['stat' + (i + 1) + 'Value'], 10), l = (s['stat' + (i + 1) + 'Label'] || '').trim();
    const counter = box.querySelector('.counter');
    if (!isNaN(v) && counter) { counter.dataset.target = v; if (counter.dataset.done) counter.textContent = v; }
    if (l) box.querySelector('p').textContent = l;
  });

  // الإعلانات الدوّارة في الرئيسية
  const adsEl = $('adsStrip'), ads = (Array.isArray(s.ads) ? s.ads : []).filter((a) => a.text);
  clearInterval(adsTimer);
  if (ads.length) {
    adsEl.style.display = 'flex';
    let i = 0;
    const render = () => {
      const ad = ads[i % ads.length];
      adsEl.innerHTML = ad.link ? `<a href="${esc(ad.link)}" target="_blank">${esc(ad.text)}</a>` : `<span>${esc(ad.text)}</span>`;
    };
    render();
    if (ads.length > 1) adsTimer = setInterval(() => { i++; render(); }, 4000);
  } else adsEl.style.display = 'none';
}

function watchSettings() {
  db.collection('settings').doc('site_config').onSnapshot((doc) => {
    SETTINGS = doc.exists ? doc.data() : {};
    applySiteSettings();
    renderCurrentView();
  }, (err) => console.error('settings error:', err.message));
}

/* ---------- بيانات site_media (كل الأقسام من اشتراك واحد) ---------- */
function watchMedia() {
  db.collection('site_media').onSnapshot((snap) => {
    const real = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    // الأقسام اللي مفيهاش ماكينات حقيقية بنعرض فيها الصور الافتراضية عشان مفيش قسم يفضل فاضي
    const have = new Set(real.map((m) => m.category));
    MEDIA = real.concat((window.SEED_MACHINES || []).filter((m) => !have.has(m.category)));
    renderCurrentView();
  }, (err) => console.error('media error:', err.message));
}

/* بانر الصفحة (من تبويب "البانرات" في الأدمن) — الصورة والنص الافتراضيين بيفضلوا لو الأدمن ماحطش حاجة */
function applyBanner(key, heroEl, titleEl, descEl) {
  const b = byCat(key)[0];
  if (!b) return;
  if (b.title && titleEl) { titleEl.textContent = b.title; titleEl.dataset.custom = '1'; }
  if (b.desc && descEl) { descEl.textContent = b.desc; descEl.dataset.custom = '1'; }
  if (b.imageUrl && heroEl) {
    heroEl.style.backgroundImage = `linear-gradient(0deg, rgba(10,20,32,.55), rgba(10,20,32,.55)), url('${b.imageUrl}')`;
    heroEl.style.backgroundSize = 'cover';
  }
}

/* =========================================================
   مكوّنات العرض المشتركة
   ========================================================= */
const catLabel = (cat) => cat === 'inks' ? 'الأحبار' : cat === 'متجر_مكن' ? 'ماكينات للبيع' : cat === 'team' ? 'الفريق' : (cat || 'عام');
const skeletons = (n) => Array.from({ length: n }, () => '<div class="skeleton-card"><div class="sk-thumb"></div><div class="sk-line" style="width:70%"></div><div class="sk-line" style="width:45%"></div></div>').join('');

const IMG_FALLBACK = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#f0f0f0"/><text x="200" y="158" font-family="sans-serif" font-size="22" fill="#999" text-anchor="middle">ProTech</text></svg>');
function mediaThumb(item) {
  if (item.videoUrl && item.videoUrl.trim()) {
    return `<div style="position:relative"><video muted preload="metadata" src="${esc(item.videoUrl)}#t=0.5" ${item.imageUrl ? `poster="${esc(item.imageUrl)}"` : ''}></video>
      <span class="play-overlay"><i class="fa-solid fa-play"></i></span></div>`;
  }
  return `<img src="${esc(item.imageUrl || IMG_FALLBACK)}" alt="${esc(item.title)}" loading="lazy" onerror="this.onerror=null;this.src=IMG_FALLBACK">`;
}

function itemCard(item) {
  const price = Number(item.price) || 0, liked = MY_LIKES.has(item.id);
  return `<div class="ink-card" onclick="location.hash='#/product/${item.id}'">
    <div>${mediaThumb(item)}<h3>${esc(item.title || 'بدون عنوان')}</h3>
      ${SHOW_PRICES && price ? `<p class="price">${money(price)}</p>` : ''}</div>
    <div class="card-actions">
      <button class="btn-add-cart" onclick="event.stopPropagation(); addToCartById('${item.id}')"><i class="fa-solid fa-cart-plus"></i> أضف للسلة</button>
      <button class="btn-buy-now" data-title="${esc(item.title || '')}" onclick="event.stopPropagation(); openQuoteModal(this.dataset.title)"><i class="fa-solid fa-tag"></i> اسأل عن السعر</button>
    </div>
    ${item.seed ? '' : `<button class="btn-like ${liked ? 'liked' : ''}" onclick="event.stopPropagation(); toggleLike('${item.id}')" aria-label="إعجاب"><i class="fa-${liked ? 'solid' : 'regular'} fa-heart"></i> <span>${item.likes || 0}</span></button>`}
  </div>`;
}

function sortNewest(list) {
  return list.slice().sort((a, b) => ((b.createdAt && b.createdAt.seconds) || 0) - ((a.createdAt && a.createdAt.seconds) || 0));
}

/* =========================================================
   الرئيسية
   ========================================================= */
function renderHome() {
  renderHeroSlider();
  // أحدث المنتجات من المتجر
  const feat = sortNewest(byCat('inks').concat(byCat('متجر_مكن'))).filter((m) => m.imageUrl).slice(0, 2);
  $('featuredSection').style.display = feat.length ? '' : 'none';
  $('featuredItems').innerHTML = feat.map(itemCard).join('');
  // معرض الأعمال (صور وفيديوهات)
  const works = byCat('work_item').filter((m) => m.imageUrl || m.videoUrl).sort((a, b) =>
    (a.order ?? 1e9) - (b.order ?? 1e9) || ((a.createdAt && a.createdAt.seconds) || 0) - ((b.createdAt && b.createdAt.seconds) || 0));
  $('worksSection').style.display = works.length ? '' : 'none';
  const wsig = works.map((w) => (w.videoUrl || w.imageUrl) + '|' + (w.caption || '')).join('~');
  if (wsig !== $('worksTrack').dataset.sig) {
    $('worksTrack').dataset.sig = wsig;
    $('worksTrack').innerHTML = works.map((w) => `
      <figure class="work-card ${w.videoUrl ? 'is-video' : ''}">
        ${w.videoUrl
          ? `<video controls playsinline preload="metadata" src="${esc(w.videoUrl)}#t=0.1" onplay="pauseOtherWorks(this)"></video>`
          : `<img src="${esc(w.imageUrl)}" alt="${esc(w.caption || 'من أعمالنا')}" loading="lazy" onclick="openLightbox(this.src)">`}
        ${w.caption ? `<figcaption>${esc(w.caption)}</figcaption>` : ''}
      </figure>`).join('');
  }
  // معرض الشهادات
  const track = $('galleryTrack'), certs = byCat('certificates');
  if (!MEDIA.length) return;
  track.innerHTML = certs.length ? certs.map((c) => `
      <div class="gallery-item" onclick="openLightbox('${esc(c.imageUrl)}')">
        <img src="${esc(c.imageUrl)}" alt="${esc(c.title || 'شهادة')}" loading="lazy" onerror="this.closest('.gallery-item').classList.add('img-missing')">
        <span class="cap">${esc(c.title || '')}</span></div>`).join('')
    : '<p style="color:var(--muted);padding:16px 4px;font-size:13.5px">لا توجد شهادات مضافة بعد.</p>';
}

/* =========================================================
   المكن: نوع → ماركة → (مقاس/نوع) → الموديلات / قطع الغيار
   ========================================================= */
const BRANDS = ['Bloprint', 'STP', 'Aprint'];
const MACH_TYPES = {
  outdoor: { label: 'أوت دور', imgKey: 'أوت دور', icon: 'fa-sun', prefix: '', subs: ['5.3', '3.2'], subTitle: (s) => `مقاس ${s}` },
  eco: { label: 'إيكو سولفينت', imgKey: 'إكو سولفينت', icon: 'fa-leaf', prefix: 'إيكو ', subs: ['5.3', '3.2'], subTitle: (s) => `مقاس ${s}` },
  uv: { label: 'UV', imgKey: 'UV_MAIN', icon: 'fa-lightbulb', prefix: 'UV ', subs: ['فلات بد', 'رول تو رول', 'هيبرد', 'DTF', '7 في 1'], subTitle: (s) => s },
  lamination: { label: 'لمينيشن', imgKey: 'لمينيشن', icon: 'fa-layer-group', cat: 'لمينيشن' },
  plotter: { label: 'بلوتر / ولتريلوتر', imgKey: 'بلوتر / ولتريلوتر', icon: 'fa-pen-ruler', cat: 'بلوتر / ولتريلوتر' }
};

function machineBannerKey(type, brand, sub) {
  if (type === 'uv' && brand) return `banner_uv_${brand.toLowerCase()}`;
  if ((type === 'outdoor' || type === 'eco') && brand && sub) return `banner_${type}_${brand.toLowerCase()}_${String(sub).replace('.', '')}`;
  return 'banner_videos';
}

function seedImg(cat) {
  const m = (window.SEED_MACHINES || []).find((x) => x.category === cat);
  return m ? m.imageUrl : '';
}
// صورة بديلة لمربع القسم لو مفيش صورة متحطة من لوحة التحكم
function catFallback(type, brand, sub) {
  const T = MACH_TYPES[type];
  if (!T) return '';
  if (T.cat) return seedImg(T.cat);
  if (brand && sub) return seedImg(`${T.prefix}${brand} ${sub}`);
  if (brand) return seedImg(`${T.prefix}${brand} ${T.subs[0]}`);
  return seedImg(`${T.prefix}Aprint ${T.subs[0]}`);
}
function catCard(label, href, imgKey, icon, small, fallback) {
  const img = (SETTINGS.categoryImages || {})[imgKey] || fallback || '';
  const iconStyle = img ? `style="background-image:url('${esc(img)}')"` : '';
  return `<button class="cat-card" data-cat="${esc(imgKey)}" onclick="location.hash='${href}'">
    <div class="m-icon" ${iconStyle}>${img ? '' : `<i class="fa-solid ${icon}"></i>`}</div>
    <h3>${esc(label)}</h3>${small ? `<small>${esc(small)}</small>` : ''}</button>`;
}

function renderMachines(args) {
  const [type, brand, sub, tab] = args;
  const T = MACH_TYPES[type];
  const cats = $('machinesCats'), items = $('machinesItems'), tabs = $('machinesTabs');
  cats.classList.add('hidden'); items.classList.add('hidden'); tabs.classList.add('hidden');

  // مسار التنقل (breadcrumb)
  let crumb = `<a href="#/home">الرئيسية</a> / `;
  crumb += T ? `<a href="#/machines">المكن</a>` : `<b>المكن</b>`;
  if (T) crumb += ` / ${brand || T.cat ? `<a href="#/machines/${type}">${esc(T.label)}</a>` : `<b>${esc(T.label)}</b>`}`;
  if (T && brand && T.subs) crumb += ` / ${sub ? `<a href="#/machines/${type}/${encodeURIComponent(brand)}">${esc(brand)}</a>` : `<b>${esc(brand)}</b>`}`;
  if (T && brand && sub) crumb += ` / <b>${esc(T.subTitle ? T.subTitle(sub) : sub)}</b>`;
  $('machinesCrumb').innerHTML = crumb;

  // البانر
  $('machinesTitle').textContent = T ? (brand ? `${T.label} — ${brand}${sub ? ' ' + (T.subTitle ? T.subTitle(sub) : sub) : ''}` : T.label) : 'ماكينات الطباعة';
  $('machinesDesc').textContent = 'اختار القسم المناسب وشوف الموديلات والفيديوهات المتاحة.';
  $('machinesHero').style.backgroundImage = '';
  if (!MEDIA.length) { cats.classList.remove('hidden'); cats.innerHTML = skeletons(4); return; }
  applyBanner(machineBannerKey(type, brand, sub), $('machinesHero'), $('machinesTitle'), $('machinesDesc'));

  // المستوى 1: أنواع الماكينات
  if (!T) {
    cats.classList.remove('hidden');
    cats.innerHTML = Object.entries(MACH_TYPES).map(([k, t]) => catCard(t.label, `#/machines/${k}`, t.imgKey, t.icon, '', catFallback(k))).join('');
    return;
  }
  // لمينيشن / بلوتر: قايمة مباشرة
  if (T.cat) { showMachineItems(byCat(T.cat)); return; }

  // المستوى 2: الماركة
  if (!brand) {
    cats.classList.remove('hidden');
    cats.innerHTML = BRANDS.map((b) => catCard(b, `#/machines/${type}/${encodeURIComponent(b)}`, `shared_${b.toLowerCase()}`, 'fa-print', '', catFallback(type, b))).join('');
    return;
  }
  // المستوى 3: المقاس / نوع الماكينة
  if (!sub) {
    cats.classList.remove('hidden');
    cats.innerHTML = T.subs.map((s) => catCard(T.subTitle(s), `#/machines/${type}/${encodeURIComponent(brand)}/${encodeURIComponent(s)}`, `shared_${brand.toLowerCase()}`, 'fa-print', '', catFallback(type, brand, s))).join('');
    return;
  }
  // المستوى 4: الموديلات أو قطع الغيار
  const parts = tab === 'parts', base = `${T.prefix}${brand} ${sub}`;
  const baseHash = `#/machines/${type}/${encodeURIComponent(brand)}/${encodeURIComponent(sub)}`;
  tabs.classList.remove('hidden');
  tabs.innerHTML = `
    <button class="store-tab ${parts ? '' : 'active'}" onclick="location.hash='${baseHash}'"><i class="fa-solid fa-print"></i> الماكينات</button>
    <button class="store-tab ${parts ? 'active' : ''}" onclick="location.hash='${baseHash}/parts'"><i class="fa-solid fa-gears"></i> قطع الغيار</button>`;
  showMachineItems(byCat(parts ? `${base} - قطع غيار` : base));
}

function showMachineItems(list) {
  const box = $('machinesItems');
  box.classList.remove('hidden');
  box.innerHTML = list.length ? sortNewest(list).map(itemCard).join('') : '<p class="empty-note">لا توجد عناصر في هذا القسم حاليًا.</p>';
}

/* =========================================================
   المتجر: الأحبار / ماكينات للبيع / قطع الغيار (صور من GitHub)
   ========================================================= */
const GITHUB_OWNER = 'hmztzyadtarq-wq';
const GITHUB_REPO = 'pro-tech1.com';
const SPARE_PARTS_FOLDER = 'صورقطع-غيار';
let PARTS_CACHE = null;
let PARTS_LOADING = null;

let STORE_Q = '';
let STORE_TIMER = null;
const normAr = (t) => String(t || '').toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

function onStoreSearch() {
  clearTimeout(STORE_TIMER);
  STORE_TIMER = setTimeout(() => {
    STORE_Q = $('storeSearch').value.trim();
    $('storeSearchClear').classList.toggle('hidden', !STORE_Q);
    renderStore(parseHash().args);
  }, 160);
}
function clearStoreSearch() {
  $('storeSearch').value = ''; STORE_Q = '';
  $('storeSearchClear').classList.add('hidden');
  renderStore(parseHash().args);
  $('storeSearch').focus();
}

function partCard(f) {
  const label = f.name.replace(/\.(jpe?g|png|webp|gif)$/i, '').replace(/[-_]+/g, ' ');
  return `<div class="ink-card part-card" onclick="openLightbox('${esc(f.download_url)}')">
    <div><img src="${esc(f.download_url)}" alt="${esc(label)}" loading="lazy"><h3>${esc(label)}</h3></div>
    <div class="card-actions">
      <button class="btn-add-cart" data-title="${esc(label)}" onclick="event.stopPropagation(); addToCart(this.dataset.title, 0, 1)"><i class="fa-solid fa-cart-plus"></i> أضف للسلة</button>
      <button class="btn-buy-now" data-title="${esc(label)}" onclick="event.stopPropagation(); openQuoteModal(this.dataset.title)"><i class="fa-solid fa-tag"></i> اسأل عن السعر</button>
    </div>
  </div>`;
}

function renderStore(args) {
  const bucket = ['all', 'inks', 'machines', 'parts'].includes(args[0]) ? args[0] : 'all';
  document.querySelectorAll('#view-store .store-tab').forEach((b) => b.classList.toggle('active', b.dataset.bucket === bucket));
  const grid = $('storeItems');

  const needParts = bucket === 'all' || bucket === 'parts';
  if (needParts && PARTS_CACHE === null) loadParts().then(() => { if (parseHash().name === 'store') renderStore(parseHash().args); });
  if (!MEDIA.length) { grid.innerHTML = skeletons(8); $('storeMeta').textContent = ''; return; }

  const words = normAr(STORE_Q).split(/\s+/).filter(Boolean);
  const hit = (text) => !words.length || words.every((w) => normAr(text).includes(w));
  const itemHit = (it) => hit(`${it.title || ''} ${it.desc || ''} ${catLabel(it.category)}`);

  const groups = [];
  if (bucket === 'all' || bucket === 'inks')
    groups.push({ title: 'الأحبار', key: 'inks', cards: sortNewest(byCat('inks')).filter(itemHit).map(itemCard) });
  if (bucket === 'all' || bucket === 'machines')
    groups.push({ title: 'المكن', key: 'machines', cards: sortNewest(byCat('متجر_مكن')).filter(itemHit).map(itemCard) });
  if (needParts) {
    if (PARTS_CACHE === null) groups.push({ title: 'قطع الغيار', key: 'parts', loading: true, cards: [] });
    else groups.push({ title: 'قطع الغيار', key: 'parts', cards: PARTS_CACHE.filter((f) => hit(f.name)).map(partCard) });
  }

  const total = groups.reduce((n, g) => n + g.cards.length, 0);
  const titles = { all: 'كل المنتجات', inks: 'الأحبار', machines: 'الماكينات المعروضة للبيع', parts: 'قطع الغيار' };
  $('storeTitle').textContent = STORE_Q ? `نتائج البحث عن «${STORE_Q}»` : titles[bucket];
  $('storeMeta').textContent = `${total} منتج`;

  const single = bucket !== 'all';
  let html = '';
  groups.forEach((g) => {
    if (g.loading) { html += `<p class="empty-note">جاري تحميل قطع الغيار...</p>`; return; }
    if (!g.cards.length) return;
    if (!single) html += `<div class="store-group-title"><h3>${g.title}</h3><a href="#/store/${g.key}">عرض الكل (${g.cards.length}) <i class="fa-solid fa-arrow-left"></i></a></div>`;
    html += g.cards.join('');
  });
  if (!html) html = `<p class="empty-note">${STORE_Q ? 'مفيش نتايج للبحث ده. جرّب كلمة تانية أو اطلب عرض سعر وهنساعدك.' : 'لا توجد منتجات في هذا القسم حاليًا.'}</p>`;
  grid.innerHTML = html;
}

function loadParts() {
  if (PARTS_LOADING) return PARTS_LOADING;
  PARTS_LOADING = fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodeURIComponent(SPARE_PARTS_FOLDER)}`)
    .then((res) => { if (!res.ok) throw new Error('تعذر قراءة المجلد'); return res.json(); })
    .then((files) => { PARTS_CACHE = files.filter((f) => f.type === 'file' && /\.(jpe?g|png|webp|gif)$/i.test(f.name)); })
    .catch((err) => { PARTS_CACHE = []; console.error('loadParts error:', err); });
  return PARTS_LOADING;
}

/* =========================================================
   تفاصيل المنتج / الماكينة
   ========================================================= */
function goBack() { if (navDepth > 0) history.back(); else location.hash = '#/store'; }

function renderProduct(args) {
  const box = $('detailsContent'), id = args[0], item = byId(id);
  if (!MEDIA.length) { box.innerHTML = '<div class="details-card"><div class="skeleton-line" style="height:260px"></div><div><div class="skeleton-line" style="width:40%"></div><div class="skeleton-line" style="width:80%;height:26px"></div><div class="skeleton-line" style="width:100%"></div></div></div>'; return; }
  if (!item) {
    box.innerHTML = `<div class="not-found"><i class="fa-regular fa-face-frown"></i><p>العنصر ده مش موجود أو اتشال.</p><a href="#/store" class="btn btn-primary" style="margin-top:16px">رجوع للمتجر</a></div>`;
    return;
  }
  const qtyNow = ($('qtyInput') && $('qtyInput').dataset.id === id) ? $('qtyInput').value : '1';
  const price = Number(item.price) || 0, liked = MY_LIKES.has(id);
  const media = item.videoUrl && item.videoUrl.trim()
    ? `<video controls ${item.imageUrl ? `poster="${esc(item.imageUrl)}"` : ''} src="${esc(item.videoUrl)}"></video>`
    : `<img src="${esc(item.imageUrl || 'https://via.placeholder.com/500')}" alt="${esc(item.title)}" onclick="openLightbox(this.src)">`;

  box.innerHTML = `
    <div class="details-card">
      <div class="details-media">${media}</div>
      <div class="details-info">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <span class="details-cat">${esc(catLabel(item.category))}</span>
          <button class="btn-like ${liked ? 'liked' : ''}" style="border-radius:999px;padding:6px 14px;font-weight:700" onclick="toggleLike('${id}')"><i class="fa-${liked ? 'solid' : 'regular'} fa-heart"></i> <span>${item.likes || 0}</span></button>
        </div>
        <h1>${esc(item.title || 'بدون عنوان')}</h1>
        ${SHOW_PRICES && price ? `<div class="details-price">${money(price)}</div>` : ''}
        <p class="details-desc">${esc(item.desc || 'لا يوجد وصف حاليًا.')}</p>
        <div class="qty-row"><span>الكمية</span>
          <div class="qty-control"><button onclick="changeQty(1)">+</button><input type="text" id="qtyInput" data-id="${id}" value="${esc(qtyNow)}" readonly><button onclick="changeQty(-1)">−</button></div></div>
        <div class="details-actions">
          <button class="btn btn-primary" onclick="addToCartById('${id}', currentQty())"><i class="fa-solid fa-cart-plus"></i> أضف للسلة</button>
          <button class="btn btn-outline-dark" data-title="${esc(item.title || '')}" onclick="openQuoteModal(this.dataset.title)"><i class="fa-solid fa-tag"></i> اسأل عن السعر</button>
          <a href="https://wa.me/${WHATSAPP_ADMIN}?text=${encodeURIComponent('عايز أسأل عن: ' + (item.title || ''))}" target="_blank" class="btn btn-outline-dark"><i class="fa-brands fa-whatsapp"></i> واتساب</a>
        </div>
      </div>
    </div>`;
}
function currentQty() { return parseInt(($('qtyInput') || {}).value, 10) || 1; }
function changeQty(delta) { const i = $('qtyInput'); i.value = Math.max(1, (parseInt(i.value, 10) || 1) + delta); }

/* =========================================================
   الفريق
   ========================================================= */
function renderTeam() {
  applyBanner('banner_team', $('teamHero'), $('teamTitle'), $('teamDesc'));
  const grid = $('teamGrid');
  if (!MEDIA.length) { grid.innerHTML = skeletons(3); return; }
  const list = sortNewest(byCat('team')).reverse();
  grid.innerHTML = list.length ? list.map((m) => {
    const wa = (m.whatsapp || m.phone || '').replace(/\D/g, '');
    return `<div class="team-card">
      <img src="${esc(m.imageUrl || 'https://via.placeholder.com/110')}" alt="${esc(m.title)}" onclick="openLightbox(this.src)">
      <h3>${esc(m.title)}</h3><p>${esc(m.desc || '')}</p>
      <div class="team-links">
        ${wa ? `<a class="wa" target="_blank" href="https://wa.me/${wa}"><i class="fa-brands fa-whatsapp"></i> واتساب</a>` : ''}
        ${m.phone ? `<a href="tel:${esc(m.phone)}"><i class="fa-solid fa-phone"></i> اتصال</a>` : ''}
        ${m.extraLink ? `<a target="_blank" href="${esc(m.extraLink)}"><i class="fa-solid fa-link"></i> ${esc(m.extraLinkLabel || 'رابط')}</a>` : ''}
      </div></div>`;
  }).join('') : '<p class="empty-note">لا يوجد أعضاء مضافين بعد.</p>';
}

/* =========================================================
   الحساب + الإعجابات + الإعدادات
   ========================================================= */
function switchAuthTab(tab) {
  $('tabLogin').classList.toggle('active', tab === 'login');
  $('tabSignup').classList.toggle('active', tab === 'signup');
  $('loginForm').classList.toggle('hidden', tab !== 'login');
  $('signupForm').classList.toggle('hidden', tab !== 'signup');
}
function doLogin(event) {
  event.preventDefault();
  $('loginError').textContent = '';
  auth.signInWithEmailAndPassword($('loginEmail').value.trim(), $('loginPassword').value)
    .catch(() => { $('loginError').textContent = 'بيانات الدخول غير صحيحة.'; });
  return false;
}
function forgotPassword() {
  const email = $('loginEmail').value.trim();
  if (!email) { $('loginError').textContent = 'اكتب إيميلك الأول وبعدين دوس "نسيت كلمة المرور".'; return false; }
  auth.sendPasswordResetEmail(email)
    .then(() => { $('loginError').style.color = '#10b981'; $('loginError').textContent = 'بعتنالك رابط تغيير كلمة المرور على الإيميل.'; })
    .catch(() => { $('loginError').style.color = '#e5484d'; $('loginError').textContent = 'تعذر الإرسال — تأكد من الإيميل.'; });
  return false;
}
function doSignup(event) {
  event.preventDefault();
  const email = $('signupEmail').value.trim(), phone = $('signupPhone').value.trim(), password = $('signupPassword').value;
  $('signupError').textContent = '';
  auth.createUserWithEmailAndPassword(email, password).then((cred) =>
    db.collection('users').doc(cred.user.uid).set({ email, phone, createdAt: firebase.firestore.FieldValue.serverTimestamp() })
  ).catch((err) => {
    $('signupError').textContent = err.code === 'auth/email-already-in-use' ? 'الإيميل ده مسجل بالفعل — جرب تسجيل الدخول.' : 'حصل خطأ: ' + err.message;
  });
  return false;
}
function doLogout() { auth.signOut(); }

function getCurrentUser() { return auth.currentUser; }
function requireLogin(label) {
  if (getCurrentUser()) return true;
  if (confirm(`محتاج تسجل دخولك الأول عشان ${label || 'تكمل'}. تحب تروح لصفحة الإعدادات دلوقتي؟`)) location.hash = '#/settings';
  return false;
}

function toggleLike(id) {
  if (id.indexOf('seed-') === 0) return;
  if (!requireLogin('تسجل إعجابك')) return;
  const uid = getCurrentUser().uid, item = byId(id), likeId = `${uid}_${id}`;
  const likeRef = db.collection('likes').doc(likeId), mediaRef = db.collection('site_media').doc(id);
  const isLiked = MY_LIKES.has(id);
  if (isLiked) {
    MY_LIKES.delete(id);
    likeRef.delete(); mediaRef.update({ likes: firebase.firestore.FieldValue.increment(-1) });
  } else {
    MY_LIKES.add(id);
    likeRef.set({
      userId: uid, itemId: id, itemTitle: (item && item.title) || '',
      itemType: item && item.category === 'inks' ? 'product' : 'machine',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    mediaRef.update({ likes: firebase.firestore.FieldValue.increment(1) });
  }
  renderCurrentView();
}

function loadMyLikes(uid) {
  const box = $('myLikesBox');
  box.innerHTML = '<p class="empty-hint">جاري التحميل...</p>';
  db.collection('likes').where('userId', '==', uid).get().then((snap) => {
    MY_LIKES = new Set(snap.docs.map((d) => d.data().itemId));
    renderCurrentView();
    if (snap.empty) { box.innerHTML = '<p class="empty-hint">لسه مسجلتش أي إعجاب.</p>'; return; }
    const typeLabels = { product: 'منتج', machine: 'ماكينة' };
    const rows = snap.docs.map((d) => d.data()).sort((a, b) => ((b.createdAt && b.createdAt.seconds) || 0) - ((a.createdAt && a.createdAt.seconds) || 0));
    box.innerHTML = `<div class="likes-list">${rows.map((l) => `
      <div class="like-row" onclick="location.hash='#/product/${esc(l.itemId)}'"><span class="title">${esc(l.itemTitle)}</span><span class="type">${typeLabels[l.itemType] || ''}</span></div>`).join('')}</div>`;
  }).catch((err) => { box.innerHTML = '<p class="empty-hint">حصل خطأ في التحميل.</p>'; console.error(err); });
}

auth.onAuthStateChanged((user) => {
  $('loggedOutView').classList.toggle('hidden', !!user);
  $('loggedInView').classList.toggle('hidden', !user);
  if (user) {
    $('currentUserEmail').textContent = user.email;
    loadMyLikes(user.uid);
  } else {
    MY_LIKES = new Set();
    $('myLikesBox').innerHTML = '<p class="empty-hint">سجّل دخولك عشان تشوف المنتجات والماكينات اللي عجبتك.</p>';
    renderCurrentView();
  }
});

/* =========================================================
   الراوتر (التنقل بين الأقسام بالـ hash)
   ========================================================= */
function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return { name: VIEWS.includes(parts[0]) ? parts[0] : 'home', args: parts.slice(1) };
}

function renderCurrentView() {
  const { name, args } = parseHash();
  ({ home: renderHome, machines: renderMachines, store: renderStore, product: renderProduct, team: renderTeam, settings: () => {} }[name])(args);
}

function router() {
  const { name } = parseHash();
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  const navName = name === 'product' ? 'store' : name;
  document.querySelectorAll('[data-route]').forEach((b) => b.classList.toggle('active', b.dataset.route === navName));
  if (name !== lastView || name === 'machines' || name === 'store') window.scrollTo({ top: 0, behavior: 'instant' });
  lastView = name;
  renderCurrentView();
}

// أزرار التنقل (الهيدر + البانل + الشريط السفلي)
document.querySelectorAll('[data-route]').forEach((b) => b.addEventListener('click', () => { location.hash = `#/${b.dataset.route}`; }));
window.addEventListener('hashchange', () => { navDepth++; router(); });

/* ---------- تشغيل ---------- */
applyLanguage(localStorage.getItem('protech-lang') || 'ar');
if (!location.hash) location.replace('#/home');
router();
watchSettings();
watchMedia();


/* ---------- معرض الأعمال: أسهم تمرير + إيقاف باقي الفيديوهات ---------- */
function scrollWorks(dir) {
  const t = $('worksTrack');
  t.scrollBy({ left: dir * Math.max(260, t.clientWidth * 0.8), behavior: 'smooth' });
}
function pauseOtherWorks(cur) {
  document.querySelectorAll('#worksTrack video').forEach((v) => { if (v !== cur) v.pause(); });
}
