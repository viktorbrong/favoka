/* ============ Фавока — каталог формочек для мозаики ============ */
(function () {
  "use strict";

  var DATA = window.FAVOKA_DATA || { categories: [], products: [] };
  var EXTRA = window.FAVOKA_EXTRA || { categories: [], products: [] };   // «Другие формочки» (кнопка «Экстра»)
  var CFG = window.FAVOKA_CONFIG || {};
  var PRODUCTS = DATA.products || [];
  var BY_SLUG = {};
  PRODUCTS.forEach(function (p) { BY_SLUG[p.slug] = p; });
  (EXTRA.products || []).forEach(function (p) { BY_SLUG[p.slug] = p; });

  var CART_KEY = "favoka_cart_v2";
  var ORDER_KEY = "favoka_last_order_v1";
  // «бан» формочек (админ-режим, пароль администратора 587587): забаненные (можно восстановить) и удалённые навсегда
  var BAN_KEY = "favoka_banned_v1";
  var DEL_KEY = "favoka_deleted_v1";
  var OLD_BAN_KEY = "favoka_extra_banned_v1";
  var ADMIN_PASS = "587587";
  var RELAY_BASE = String(CFG.relayUrl || "https://favoka-orders-relay.netlify.app/api/orders").replace(/\/api\/orders\/?$/, "");
  var BAN_URL = RELAY_BASE + "/api/bans";
  function loadList(key) {
    try {
      var a = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(a) ? a.filter(function (s) { return typeof s === "string"; }) : [];
    } catch (e) { return []; }
  }
  function saveList(key, arr) { try { localStorage.setItem(key, JSON.stringify(arr)); } catch (e) {} }
  function isHiddenSlug(slug) { return state.banned.indexOf(slug) !== -1 || state.deleted.indexOf(slug) !== -1; }
  function uniqPush(arr, s) { if (arr.indexOf(s) === -1) arr.push(s); }
  var CAPTIONS = ["С мозаикой", "Пустая форма", "Размеры", "Вид сзади"];
  var CUSTOMER = CFG.customer || {};
  var DEFAULT_COMMENT = CUSTOMER.comment != null ? String(CUSTOMER.comment) : "";
  var FIXED_NAME = CUSTOMER.name != null ? String(CUSTOMER.name) : "";
  var FIXED_PHONE = CUSTOMER.phone != null ? String(CUSTOMER.phone) : "";

  // красивый рукописный шрифт для надписи «Мозаика» на заставке входа (Marck Script, кириллица + латиница)
  var INTRO_FONT = null;
  try {
    if (window.FontFace && document.fonts) {
      var _ff1 = new FontFace("Marck Script", "url(fonts/marck-script-cyrillic.woff2)");
      var _ff2 = new FontFace("Marck Script", "url(fonts/marck-script-latin.woff2)");
      INTRO_FONT = Promise.all([_ff1.load(), _ff2.load()].map(function (p) {
        return p.then(function (ff) { try { document.fonts.add(ff); } catch (e) {} return ff; }).catch(function () {});
      }));
    }
  } catch (e) {}

  var state = {
    view: "catalog",
    category: "Все",
    query: "",
    sort: "pop",
    cart: loadCart(),
    orderSuccess: false,
    orderText: "",
    draft: { comment: DEFAULT_COMMENT },
    pdfBlob: null,
    pdfName: "",
    pdfStatus: "",       // "sent" | "not_configured" | "failed"
    submittingOrder: false,
    currentSlug: null,
    galleryIdx: 0,
    cardImg: 0,          // какое фото показывать на карточках каталога (0..3), меняется кнопкой «Фото»
    extraMode: false,    // открыта страница «Другие формочки» (кнопка «Экстра» / «Прошлое»)
    prevHash: "#/",      // куда вернуться кнопкой «Прошлое»
    restoreScroll: null,
    banned: loadList(BAN_KEY),    // slug-и в бане (скрыты, можно восстановить)
    deleted: loadList(DEL_KEY),   // slug-и удалённые навсегда (скрыты, не показываются в списке «Бан»)
    bansChecked: false,           // список банов уже запрашивали с relay в этой сессии
    admin: false,                 // вошёл с паролем администратора (587587)
    banMode: 0,                   // 0 — обычный, 1 — крестики вкл (везде), 2 — крестики выкл, 3 — страница «Бан»
    banPrevHash: "#/"             // куда вернуться со страницы «Бан»
  };
  try { state.restoreScroll = Number(sessionStorage.getItem("favoka_cat_scroll") || "") || null; } catch (e) {}
  // перенос старых локальных банов Экстра в общий список
  try {
    var _oldBan = JSON.parse(localStorage.getItem(OLD_BAN_KEY) || "[]");
    if (Array.isArray(_oldBan)) _oldBan.forEach(function (s) { if (typeof s === "string") uniqPush(state.banned, s); });
    localStorage.removeItem(OLD_BAN_KEY);
  } catch (e) {}

  // ------------------------------------------------------------ utils
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function norm(s) { return String(s || "").toLowerCase().replace(/ё/g, "е").trim(); }
  function plural(n, forms) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }
  function pcs(n) { return n + " " + plural(n, ["штука", "штуки", "штук"]); }
  function sizeText(p) { return p.w + " × " + p.h + " мм"; }

  function loadCart() {
    try {
      var arr = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (i) { return i && BY_SLUG[i.slug] && i.qty > 0; })
                .map(function (i) { return { slug: i.slug, qty: Math.max(1, Math.min(999, parseInt(i.qty, 10) || 1)) }; });
    } catch (e) { return []; }
  }
  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (e) {}
    updateBadge();
    updateCardCartButtons();
  }
  function cartCount() { return state.cart.reduce(function (s, i) { return s + i.qty; }, 0); }
  function addToCart(slug, qty) {
    // если формочка уже в корзине — количество заменяется на выбранное, а не суммируется
    var it = state.cart.filter(function (i) { return i.slug === slug; })[0];
    var existed = !!it;
    if (it) it.qty = qty; else state.cart.push({ slug: slug, qty: qty });
    saveCart();
    return existed;
  }
  function setCartQty(slug, qty) {
    if (qty < 1) { state.cart = state.cart.filter(function (i) { return i.slug !== slug; }); }
    else { state.cart.forEach(function (i) { if (i.slug === slug) i.qty = Math.min(999, qty); }); }
    saveCart();
  }
  function updateBadge() {
    var badge = $("#cartBadge"), n = cartCount();
    badge.textContent = n > 99 ? "99+" : String(n);
    badge.hidden = n === 0;
    var btn = $("#cartBtn");
    btn.setAttribute("aria-label", "Открыть корзину, товаров: " + n);
    btn.classList.remove("bump"); void btn.offsetWidth; if (n > 0) btn.classList.add("bump");
  }

  var toastTimer = null;
  function showToast(text) {
    var t = $("#toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2100);
  }

  // ------------------------------------------------------------ catalog
  var SORTS = {
    pop: { label: "По популярности", fn: function (a, b) { return a.id - b.id; } },
    name: { label: "По названию (А–Я)", fn: function (a, b) { return a.name.localeCompare(b.name, "ru"); } },
    small: { label: "Сначала компактные", fn: function (a, b) { return (a.w * a.h) - (b.w * b.h) || a.id - b.id; } },
    big: { label: "Сначала большие", fn: function (a, b) { return (b.w * b.h) - (a.w * a.h) || a.id - b.id; } }
  };

  function filteredProducts() {
    var q = norm(state.query);
    var src = state.extraMode ? (EXTRA.products || []) : PRODUCTS;
    var list = src.filter(function (p) {
      if (isHiddenSlug(p.slug)) return false;   // забанена или удалена навсегда — не показываем
      if (state.category !== "Все" && p.category !== state.category) return false;
      if (q && norm(p.name).indexOf(q) === -1) return false;
      return true;
    });
    return list.sort(SORTS[state.sort].fn);
  }

  function syncTopbarHeight() {
    var tb = document.querySelector(".topbar");
    var h = tb ? Math.round(tb.getBoundingClientRect().height) : 100;
    document.documentElement.style.setProperty("--topbar-h", h + "px");
  }

  // кнопка в шапке: «Экстра» (открыть «Другие формочки») / «Прошлое» (вернуться назад с этой страницы)
  function updateExtraBtn() {
    var b = $("#extraBtn"); if (!b) return;
    var onExtra = !!(state.extraMode && state.view === "catalog");
    b.textContent = onExtra ? "Прошлое" : "Экстра";
    b.setAttribute("aria-label", onExtra ? "Вернуться на прошлую страницу" : "Другие формочки — новогодняя коллекция");
    b.classList.toggle("on-extra", onExtra);
  }

  var CART_ICON_SVG = '<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M4 5h2.2l2.1 10.2a2 2 0 0 0 2 1.6h6.9a2 2 0 0 0 2-1.5L21 8H7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10.5" cy="20" r="1.5" fill="currentColor"/><circle cx="17.5" cy="20" r="1.5" fill="currentColor"/></svg>';

  function cartQtyOf(slug) {
    var n = 0;
    state.cart.forEach(function (i) { if (i.slug === slug) n = i.qty; });
    return n;
  }
  // цифры «сколько в корзине» на кнопках-корзинках в карточках каталога
  function updateCardCartButtons() {
    $$(".card-cart").forEach(function (b) {
      var n = cartQtyOf(b.getAttribute("data-slug"));
      var num = b.querySelector(".card-cart-num");
      if (num) { num.hidden = !(n > 0); num.textContent = n > 0 ? String(n) : ""; }
      b.classList.toggle("has", n > 0);
      b.setAttribute("aria-label", (n > 0 ? "В корзине " + n + " шт.: " : "Добавить в корзину: ") + ((BY_SLUG[b.getAttribute("data-slug")] || {}).name || ""));
    });
  }
  function bumpCardCart(slug) {
    $$('.card-cart[data-slug="' + slug + '"]').forEach(function (b) {
      var num = b.querySelector(".card-cart-num");
      if (num && !num.hidden) { num.classList.remove("pop"); void num.offsetWidth; num.classList.add("pop"); }
    });
  }
  // левая кнопка по корзинке в карточке: +1 (1 → 2 → 3 → 4 …), правая: −1 (… → 1 → 0, при нуле — убрать)
  var _lpFired = false;   // на телефоне: долгое нажатие = «правая кнопка» (уменьшить)
  var _lastTouchAt = 0;
  function incFromCard(slug) {
    var p = BY_SLUG[slug]; if (!p) return 0;
    var n = Math.min(999, cartQtyOf(slug) + 1);
    addToCart(slug, n);
    showToast("В корзине: " + p.name + " — " + n + " шт.");
    bumpCardCart(slug);
    return n;
  }
  function decFromCard(slug) {
    var p = BY_SLUG[slug]; if (!p) return 0;
    var cur = cartQtyOf(slug); if (cur <= 0) return 0;
    var n = cur - 1;
    if (n <= 0) {
      setCartQty(slug, 0);
      showToast("Убрано из корзины: " + p.name);
    } else {
      addToCart(slug, n);
      showToast("В корзине: " + p.name + " — " + n + " шт.");
      bumpCardCart(slug);
    }
    return n;
  }

  // ------------------------------------------------------------ админ-режим «Бан»: крестики везде, список забаненных, восстановление
  function refreshCatalogKeepScroll() {
    if (state.view !== "catalog") return;
    var y = window.scrollY || 0;
    renderCatalog(state.extraMode);
    requestAnimationFrame(function () { window.scrollTo(0, y); });
  }
  function refreshCurrentView() {
    if (state.view === "ban") { renderBanPage(); return; }
    if (state.view === "catalog") { refreshCatalogKeepScroll(); return; }
    if (state.view === "product" && state.currentSlug) { renderProduct(state.currentSlug, true); }
  }
  // кнопка «Бан» в подвале (видна только администратору, после входа с паролем 587587)
  // Цикл нажатий: 0 → 1 крестики вкл (везде) → 2 крестики выкл → 3 страница «Бан» → 0 обычный вид
  function updateAdminBtn() {
    var b = $("#adminBanBtn"); if (!b) return;
    if (!state.admin) { b.hidden = true; return; }
    b.hidden = false;
    var m = state.banMode;
    b.classList.toggle("bid-on", m === 1);
    b.classList.toggle("bid-list", m === 3);
    if (m === 1) b.textContent = "Бан: крестики вкл";
    else if (m === 3) b.textContent = "Бан: список (" + state.banned.length + ")";
    else b.textContent = "Бан: выкл";
    b.title = "Админ-режим «Бан»: 1-е нажатие — крестики на всех карточках (и в каталоге, и в Экстре); 2-е — крестики скрыть; 3-е — открыть список забаненных (восстановить / удалить навсегда); ещё раз — выключить";
    b.setAttribute("aria-label", "Админ-режим Бан. " + b.textContent + ". Нажмите, чтобы переключить");
  }
  function postBan(slug, action) {
    try {
      fetch(BAN_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: slug, action: action }) })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d && d.ok) {
            if (Array.isArray(d.banned)) { state.banned = d.banned.filter(function (s) { return BY_SLUG[s]; }); saveList(BAN_KEY, state.banned); }
            if (Array.isArray(d.deleted)) { state.deleted = d.deleted.filter(function (s) { return BY_SLUG[s]; }); saveList(DEL_KEY, state.deleted); }
            updateAdminBtn();
          }
        }).catch(function () {});
    } catch (e) {}
  }
  function loadBansFromRelay() {
    state.bansChecked = true;
    try {
      fetch(BAN_URL, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d) return;
        var changed = false;
        if (Array.isArray(d.banned)) {
          var mb = d.banned.filter(function (s) { return BY_SLUG[s]; });
          state.banned.forEach(function (s) { if (mb.indexOf(s) === -1) mb.push(s); });
          if (mb.length !== state.banned.length) changed = true;
          state.banned = mb; saveList(BAN_KEY, mb);
        }
        if (Array.isArray(d.deleted)) {
          var md = d.deleted.filter(function (s) { return BY_SLUG[s]; });
          state.deleted.forEach(function (s) { if (md.indexOf(s) === -1) md.push(s); });
          if (md.length !== state.deleted.length) changed = true;
          state.deleted = md; saveList(DEL_KEY, md);
        }
        updateAdminBtn();
        if (changed) refreshCurrentView();
      }).catch(function () {});
    } catch (e) {}
  }
  // клик по крестику на карточке каталога (крестики видны только в админ-режиме «крестики вкл»)
  function banProduct(slug) {
    var p = BY_SLUG[slug]; if (!p) return;
    if (!state.admin || state.banMode !== 1) return;
    uniqPush(state.banned, slug);
    state.deleted = state.deleted.filter(function (s) { return s !== slug; });
    saveList(BAN_KEY, state.banned); saveList(DEL_KEY, state.deleted);
    if (cartQtyOf(slug) > 0) setCartQty(slug, 0);   // и из корзины убрать
    postBan(slug, "ban");
    showToast("В бан: " + p.name + " (" + p.sku + ")");
    updateAdminBtn();
    refreshCatalogKeepScroll();
  }
  function unbanProduct(slug) {
    var p = BY_SLUG[slug];
    state.banned = state.banned.filter(function (s) { return s !== slug; });
    saveList(BAN_KEY, state.banned);
    postBan(slug, "unban");
    showToast("Восстановлено: " + (p ? p.name + " (" + p.sku + ")" : slug));
    updateAdminBtn();
    refreshCurrentView();
  }
  function deleteForever(slug) {
    var p = BY_SLUG[slug];
    state.banned = state.banned.filter(function (s) { return s !== slug; });
    uniqPush(state.deleted, slug);
    saveList(BAN_KEY, state.banned); saveList(DEL_KEY, state.deleted);
    if (cartQtyOf(slug) > 0) setCartQty(slug, 0);
    postBan(slug, "delete");
    showToast("Удалено навсегда: " + (p ? p.name + " (" + p.sku + ")" : slug));
    updateAdminBtn();
    refreshCurrentView();
  }
  function onAdminBanClick() {
    if (!state.admin) return;
    var m = state.banMode;
    if (m === 0) {                 // 1-е нажатие: крестики появляются везде
      state.banMode = 1;
      updateAdminBtn();
      if (state.view === "ban") goToCatalogHash(state.banPrevHash);
      else if (state.view === "catalog") refreshCatalogKeepScroll();
      showToast("Крестики включены: нажмите × на карточке, чтобы отправить её в бан");
    } else if (m === 1) {          // 2-е нажатие: крестики исчезают
      state.banMode = 2;
      updateAdminBtn();
      if (state.view === "catalog") refreshCatalogKeepScroll();
      showToast("Крестики скрыты");
    } else if (m === 2) {          // 3-е нажатие: страница «Бан» со всеми забаненными
      state.banMode = 3;
      if (state.view === "catalog" || state.view === "product") {
        state.banPrevHash = (location.hash && location.hash !== "#/ban") ? location.hash : (state.extraMode ? "#/extra" : "#/");
      }
      updateAdminBtn();
      if (location.hash === "#/ban") renderBanPage(); else location.hash = "#/ban";
    } else {                       // из списка «Бан»: выключить режим
      state.banMode = 0;
      updateAdminBtn();
      goToCatalogHash(state.banPrevHash || "#/");
      showToast("Бан-режим выключен");
    }
  }
  function goToCatalogHash(h) {
    h = (h && h !== "#/ban") ? h : "#/";
    if (location.hash === h) router(); else location.hash = h;
  }
  function renderBanPage() {
    if (!state.admin) { location.hash = "#/"; return; }
    state.view = "ban";
    state.banMode = 3;
    state.extraMode = false;
    document.body.setAttribute("data-view", "catalog");
    document.body.setAttribute("data-extra", "0");
    document.title = "Бан — забаненные формочки | Фавока";
    var ids = state.banned.filter(function (s) { return BY_SLUG[s]; });
    var cards = ids.map(function (s) {
      var p = BY_SLUG[s];
      return '<article class="banned-item" data-slug="' + p.slug + '">' +
        '<div class="banned-img"><img src="' + p.imgs[0] + '" alt="' + esc(p.name) + '" loading="lazy" width="200" height="200"></div>' +
        '<div class="banned-info">' +
          '<div class="banned-name">' + esc(p.name) + '</div>' +
          '<div class="banned-meta">Арт. ' + esc(p.sku) + ' · ' + sizeText(p) + ' · ' + (p.extra ? 'Экстра' : 'Каталог') + '</div>' +
          '<div class="banned-actions">' +
            '<button type="button" class="btn-ghost ban-restore" data-slug="' + p.slug + '">Восстановить</button>' +
            '<button type="button" class="btn-ghost ban-delete" data-slug="' + p.slug + '">Удалить навсегда</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join("");
    var app = $("#app");
    app.innerHTML =
      '<div class="cat-sticky" id="catSticky">' +
        '<section class="cat-head"><div>' +
          '<h1>Бан</h1>' +
          '<p>Забаненные формочки скрыты из основного каталога и раздела «Другие формочки». Их можно восстановить или удалить навсегда. Кнопка «Бан» в подвале: 1 — крестики вкл, 2 — крестики выкл, 3 — этот список, ещё раз — выключить.</p>' +
        '</div><span class="leaf-note">Забанено: ' + ids.length + '</span></section>' +
      '</div>' +
      '<div class="banned-list">' + (ids.length ? cards : '<div class="empty-state"><div class="big">✓</div><h3>Забаненных нет</h3><p>Нажмите «Бан» в подвале — на карточках появятся крестики ×, нажмите на крестик у ненужной формочки, и она попадёт сюда.</p></div>') + '</div>';
    syncTopbarHeight();
    updateExtraBtn();
    updateAdminBtn();
    $$(".ban-restore", app).forEach(function (b) { b.addEventListener("click", function () { unbanProduct(b.getAttribute("data-slug")); }); });
    $$(".ban-delete", app).forEach(function (b) { b.addEventListener("click", function () { deleteForever(b.getAttribute("data-slug")); }); });
  }

  function cardCartBtn(p, inCart, extraClass) {
    return '<button class="card-cart' + (extraClass ? ' ' + extraClass : '') + (inCart > 0 ? ' has' : '') + '" type="button" data-slug="' + p.slug + '" aria-label="' + (inCart > 0 ? 'В корзине ' + inCart + ' шт.: ' : 'Добавить в корзину: ') + esc(p.name) + '" title="ЛКМ — +1 в корзину, ПКМ — −1">' +
      CART_ICON_SVG +
      '<span class="card-cart-num"' + (inCart > 0 ? '' : ' hidden') + '>' + (inCart > 0 ? inCart : '') + '</span>' +
    '</button>';
  }

  function cardHTML(p) {
    var ci = state.cardImg || 0;
    var href = "#/p/" + encodeURIComponent(p.slug);
    var inCart = cartQtyOf(p.slug);
    return (
      '<article class="card" data-slug="' + p.slug + '">' +
        '<div class="card-img">' +
          '<a class="card-img-link" href="' + href + '" aria-label="' + esc(p.name) + ' — открыть карточку">' +
            '<img src="' + p.imgs[ci] + '" alt="' + esc(p.name) + ' — ' + CAPTIONS[ci] + '" loading="lazy" decoding="async" width="420" height="420">' +
          '</a>' +
          '<span class="sku-chip">Арт. ' + esc(p.sku) + '</span>' +
          ((state.admin && state.view === "catalog" && state.banMode === 1 && !isHiddenSlug(p.slug))
            ? '<button class="card-ban" type="button" data-slug="' + p.slug + '" aria-label="Отправить в бан: ' + esc(p.name) + '" title="В бан (×) — скрыть формочку для всех">×</button>'
            : '') +
          cardCartBtn(p, inCart, 'card-cart-img') +   /* на телефоне — кружок в углу картинки */
        '</div>' +
        '<div class="card-body">' +
          '<div class="card-head">' +
            '<a class="card-name" href="' + href + '">' + esc(p.name) + '</a>' +
            cardCartBtn(p, inCart, 'card-cart-body') +  /* на ПК — продолговатая кнопка справа от названия */
          '</div>' +
          '<div class="card-meta"><span class="size">' + sizeText(p) + '</span><span class="thick">≈ 7 мм</span></div>' +
        '</div>' +
      '</article>'
    );
  }

  // сменить фото на всех карточках каталога (1 — с мозаикой, 2 — пустая, 3 — размеры, 4 — вид сзади)
  function applyCardImg() {
    var ci = state.cardImg || 0;
    $$("#grid .card").forEach(function (card) {
      var p = BY_SLUG[card.getAttribute("data-slug")];
      if (!p) return;
      var img = card.querySelector(".card-img img");
      if (img) { img.src = p.imgs[ci]; img.alt = p.name + " — " + CAPTIONS[ci]; }
    });
    var n = $("#viewNum"), c = $("#viewCap");
    if (n) n.textContent = (ci + 1) + "/4";
    if (c) c.textContent = CAPTIONS[ci];
    var btn = $("#viewBtn");
    if (btn) btn.setAttribute("aria-label", "Фото на карточках: " + CAPTIONS[ci] + ". Нажмите, чтобы сменить");
  }

  // прокрутка строки категорий перетаскиванием мышью (на телефоне работает обычный свайп)
  var chipsDraggedAt = 0;
  function initChipsDrag(box) {
    if (!box) return;
    var down = false, moved = false, startX = 0, startLeft = 0, pid = null;
    box.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch") return;
      if (e.button !== undefined && e.button !== 0) return;
      down = true; moved = false; startX = e.clientX; startLeft = box.scrollLeft; pid = e.pointerId;
    });
    box.addEventListener("pointermove", function (e) {
      if (!down) return;
      var dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 6) {
        moved = true; box.classList.add("dragging");
        try { box.setPointerCapture(pid); } catch (err) {}
      }
      if (moved) { box.scrollLeft = startLeft - dx; if (e.cancelable) e.preventDefault(); }
    });
    function end(e) {
      if (!down) return;
      down = false;
      box.classList.remove("dragging");
      try { if (pid != null && box.hasPointerCapture && box.hasPointerCapture(pid)) box.releasePointerCapture(pid); } catch (err) {}
      if (moved) chipsDraggedAt = Date.now();
      moved = false;
    }
    box.addEventListener("pointerup", end);
    box.addEventListener("pointercancel", end);
    box.addEventListener("lostpointercapture", end);
  }

  function renderCatalog(extraMode) {
    state.view = "catalog";
    var wantExtra = !!extraMode;
    var modeChanged = (wantExtra !== !!state.extraMode);
    if (modeChanged) {
      state.category = "Все"; state.query = "";
      var si = $("#searchInput"); if (si) si.value = "";
      var sc = $("#searchClear"); if (sc) sc.hidden = true;
    }
    state.extraMode = wantExtra;
    document.body.setAttribute("data-view", "catalog");
    document.body.setAttribute("data-extra", wantExtra ? "1" : "0");
    var src = (wantExtra ? (EXTRA.products || []) : PRODUCTS).filter(function (p) { return !isHiddenSlug(p.slug); });
    var cats = wantExtra ? (EXTRA.categories || []) : DATA.categories;
    document.title = wantExtra ? "Другие формочки — новогодние формочки для мозаики | Фавока"
                               : "Фавока — формочки из фанеры для мозаики и декора";
    var chips = ['<button class="chip' + (state.category === "Все" ? " active" : "") + '" data-cat="Все" type="button">Все <span>' + src.length + '</span></button>'];
    cats.forEach(function (c) {
      var n = src.filter(function (p) { return p.category === c; }).length;
      chips.push('<button class="chip' + (state.category === c ? " active" : "") + '" data-cat="' + esc(c) + '" type="button">' + esc(c) + ' <span>' + n + '</span></button>');
    });
    var sortOpts = Object.keys(SORTS).map(function (k) {
      return '<option value="' + k + '"' + (state.sort === k ? " selected" : "") + '>' + SORTS[k].label + '</option>';
    }).join("");

    var app = $("#app");
    app.innerHTML =
      '<div class="cat-sticky" id="catSticky">' +
      '<section class="cat-head">' +
        '<div>' +
          (wantExtra
            ? '<h1>Другие формочки</h1>' +
              '<p>Новогодняя коллекция: ' + src.length + ' формочек для мозаики из колотого камня, стекла и декора — шары, снежинки, ёлочки, снеговики, звёзды, подарки и сказочные герои. Общая толщина ≈ 7&nbsp;мм.</p>'
            : '<h1>Формочки для мозаики<span class="hide-sm"> и декора</span></h1>' +
              '<p>Фигурки из натуральной фанеры: сверху ободок, снизу — цельное фанерное дно. Общая толщина ≈ 7&nbsp;мм.</p>') +
        '</div>' +
        '<span class="leaf-note"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14zm0 0c2-5 6-8 10-10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' + (wantExtra ? 'Новогодняя коллекция · ' + src.length + ' форм' : 'Фанера 4 + 4 мм · ' + src.length + ' форм') + '</span>' +
      '</section>' +
      '<div class="chips" role="tablist" aria-label="Категории">' + chips.join("") + '</div>' +
      '<div class="toolbar">' +
        '<div class="result-count" id="resultCount"></div>' +
        '<div class="toolbar-right">' +
          '<button class="view-btn" id="viewBtn" type="button" aria-label="Фото на карточках: ' + CAPTIONS[state.cardImg || 0] + '. Нажмите, чтобы сменить">' +
            '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10.2" r="1.6" fill="currentColor"/><path d="M4.5 17.2l4.6-4.1 3.5 3.1 2.6-2.3 4.3 3.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
            '<span>Фото: <b id="viewNum">' + ((state.cardImg || 0) + 1) + '/4</b><span class="vb-cap"> · <span id="viewCap">' + CAPTIONS[state.cardImg || 0] + '</span></span></span>' +
          '</button>' +
          '<label class="sort-wrap"><span>Сортировка:</span><select id="sortSelect" aria-label="Сортировка">' + sortOpts + '</select></label>' +
        '</div>' +
      '</div>' +
      '</div>' +
      '<div class="grid" id="grid"></div>';

    syncTopbarHeight();
    $("#grid").innerHTML = gridHTML();
    updateCount();

    initChipsDrag($(".chips", app));
    // events
    $$(".chip", app).forEach(function (ch) {
      ch.addEventListener("click", function () {
        if (Date.now() - chipsDraggedAt < 350) return;
        state.category = ch.getAttribute("data-cat");
        $$(".chip", app).forEach(function (c) { c.classList.toggle("active", c === ch); });
        $("#grid").innerHTML = gridHTML();
        updateCount();
      });
    });
    $("#sortSelect").addEventListener("change", function (e) {
      state.sort = e.target.value;
      $("#grid").innerHTML = gridHTML();
      updateCount();
    });
    $("#viewBtn").addEventListener("click", function () {
      state.cardImg = ((state.cardImg || 0) + 1) % 4;
      applyCardImg();
    });

    updateExtraBtn();
    updateAdminBtn();
    if (wantExtra && !state.bansChecked) loadBansFromRelay();   // подтянуть общий список «забаненных» с relay
    if (modeChanged) {
      window.scrollTo(0, 0);
    } else if (state.restoreScroll != null) {
      var y = state.restoreScroll; state.restoreScroll = null;
      requestAnimationFrame(function () { window.scrollTo(0, y); });
    }
  }

  function gridHTML() {
    var list = filteredProducts();
    if (!list.length) {
      return '<div class="empty-state"><div class="big">🔍</div><h3>Ничего не нашлось</h3><p>Попробуйте изменить запрос или выбрать другую категорию.</p><button class="btn-ghost" type="button" id="resetFilters">Сбросить фильтры</button></div>';
    }
    return list.map(cardHTML).join("");
  }

  function updateCount() {
    var list = filteredProducts();
    var el = $("#resultCount");
    if (!el) return;
    var total = list.length;
    el.innerHTML = (state.query ? 'Найдено: <b>' + total + '</b> ' + plural(total, ["формочка", "формочки", "формочек"]) : 'Показано: <b>' + total + '</b> ' + plural(total, ["формочка", "формочки", "формочек"]));
    if (!total) {
      var rb = $("#resetFilters");
      if (rb) rb.addEventListener("click", resetFilters);
    }
  }

  function resetFilters() {
    state.category = "Все"; state.query = "";
    $("#searchInput").value = "";
    $("#searchClear").hidden = true;
    renderCatalog(state.extraMode);
  }

  // ------------------------------------------------------------ product
  function renderProduct(slug) {
    var p = BY_SLUG[slug];
    if (!p) { location.hash = "#/"; return; }
    if (isHiddenSlug(slug)) { location.hash = p.extra ? "#/extra" : "#/"; return; }   // забанена/удалена — обратно в каталог
    state.view = "product";
    document.body.setAttribute("data-view", "product");
    state.currentSlug = slug;
    state.galleryIdx = state.cardImg || 0;   // открыть ту же фотографию, которая была на превью карточки
    document.title = p.name + " — формочка для мозаики из фанеры, толщина ≈ 7 мм | Фавока";
    var slides = p.imgs.map(function (src, i) {
      return '<div class="slide"><img src="' + src + '" alt="' + esc(p.name) + ' — ' + CAPTIONS[i] + '" draggable="false" width="900" height="900"></div>';
    }).join("");
    var dots = p.imgs.map(function (_, i) {
      return '<button class="g-dot' + (i === 0 ? " active" : "") + '" type="button" data-i="' + i + '" aria-label="Фото ' + (i + 1) + '"></button>';
    }).join("");
    var thumbs = p.imgs.map(function (src, i) {
      return '<button class="g-thumb' + (i === 0 ? " active" : "") + '" type="button" data-i="' + i + '" aria-label="' + CAPTIONS[i] + '"><img src="' + src + '" alt="" loading="lazy" width="200" height="200"></button>';
    }).join("");
    var pool = (p.extra ? (EXTRA.products || []) : PRODUCTS).filter(function (x) { return !isHiddenSlug(x.slug); });
    var similar = pool.filter(function (x) { return x.category === p.category && x.slug !== p.slug; }).slice(0, 12);
    if (similar.length < 6) {
      pool.forEach(function (x) {
        if (similar.length < 10 && x.slug !== p.slug && !similar.some(function (s) { return s.slug === x.slug; })) similar.push(x);
      });
    }
    var backHref = p.extra ? "#/extra" : "#/";
    var backText = p.extra ? "Другие формочки" : "Все формочки";

    var isChess = p.category === "Шахматы";
    var pSub = isChess
      ? "Формочка для мозаики из колотого камня, стекла и декора. Верхняя часть — фигурная рамка из фанеры с перегородками (несколько окон), нижняя — цельное фанерное дно. Камень насыпается в каждое окно."
      : "Формочка для мозаики из колотого камня, стекла и декора. Верхняя часть — ободок из фанеры, нижняя — цельное фанерное дно. Внутри — сплошная форма без перегородок.";
    var specHTML =
      '<div class="spec-row"><span class="k">Артикул</span><span class="v">' + esc(p.sku) + '</span></div>' +
      '<div class="spec-row"><span class="k">Размер</span><span class="v">' + p.w + ' × ' + p.h + ' мм <small>(Ш × В)</small></span></div>' +
      '<div class="spec-row"><span class="k">Общая толщина</span><span class="v">≈ 7 мм</span></div>' +
      '<div class="spec-row"><span class="k">Нижняя подложка</span><span class="v">фанера ≈ 4 мм</span></div>' +
      '<div class="spec-row"><span class="k">Верхняя часть</span><span class="v">' + (isChess ? 'фигурная рамка с перегородками ≈ 4 мм' : 'ободок ≈ 4 мм') + '</span></div>' +
      '<div class="spec-row"><span class="k">Материал</span><span class="v">берёзовая фанера</span></div>' +
      '<div class="spec-row"><span class="k">Внутренняя область</span><span class="v">' + (isChess ? 'несколько окон (основание, ножка, воротничок и др.)' : 'сплошная, без перегородок') + '</span></div>';
    var buyNoteHTML = '<div class="buy-note"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v6M12 7.2v.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Цена не указана: стоимость зависит от партии. Добавьте нужное количество в корзину и оформите заявку — мы свяжемся и рассчитаем заказ.</span></div>';

    $("#app").innerHTML =
      '<nav class="crumbs" aria-label="Навигация">' +
        '<a class="back-link" href="' + backHref + '" id="backLink">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' + backText + '</a>' +
        '<span class="trail">' + esc(p.category) + ' / ' + esc(p.name) + '</span>' +
      '</nav>' +
      '<div class="product">' +
        '<div class="gallery-col">' +
          '<div class="gallery" id="gallery">' +
            '<span class="g-counter" id="gCounter">1 / ' + p.imgs.length + '</span>' +
            '<span class="g-caption" id="gCaption">' + CAPTIONS[0] + '</span>' +
            '<div class="gallery-track" id="gTrack">' + slides + '</div>' +
            '<button class="g-arrow prev" id="gPrev" type="button" aria-label="Предыдущее фото"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
            '<button class="g-arrow next" id="gNext" type="button" aria-label="Следующее фото"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
          '</div>' +
          '<div class="g-dots" id="gDots">' + dots + '</div>' +
          '<div class="g-thumbs" id="gThumbs">' + thumbs + '</div>' +
          '<div class="swipe-hint"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Листайте фото влево-вправо</div>' +
        '</div>' +
        '<div class="info-col">' +
          '<div class="tags-row"><span class="cat-tag">' + esc(p.category) + '</span><span class="sku-tag">Артикул: ' + esc(p.sku) + '</span></div>' +
          '<h1 class="p-title">' + esc(p.name) + '</h1>' +
          '<div class="mobile-facts"><span>' + p.w + ' × ' + p.h + ' мм</span><span>толщина ≈ 7 мм</span><span>фанера 4 + 4 мм</span></div>' +
          '<p class="p-sub">' + pSub + '</p>' +
          '<div class="spec-list">' + specHTML + '</div>' +
          '<div class="buy-box">' +
            '<div class="qty-row">' +
              '<span class="qty-label">Количество</span>' +
              '<div class="stepper" id="stepper">' +
                '<button type="button" id="qMinus" aria-label="Уменьшить количество">−</button>' +
                '<input id="qInput" type="number" inputmode="numeric" min="1" max="999" value="1" aria-label="Количество">' +
                '<button type="button" id="qPlus" aria-label="Увеличить количество">+</button>' +
              '</div>' +
            '</div>' +
            '<div class="presets">' +
              '<button class="preset" type="button" data-qty="10">10 шт.</button>' +
              '<button class="preset" type="button" data-qty="20">20 шт.</button>' +
              '<button class="preset" type="button" data-qty="30">30 шт.</button>' +
              '<button class="preset" type="button" data-qty="40">40 шт.</button>' +
              '<button class="preset" type="button" data-qty="50">50 шт.</button>' +
            '</div>' +
            '<div class="preset-note">Нажимайте несколько раз — количество сложится: 20 × 3 = 60 шт.</div>' +
            '<button class="btn-primary" id="addToCart" type="button">' +
              '<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M4 5h2.2l2.1 10.2a2 2 0 0 0 2 1.6h6.9a2 2 0 0 0 2-1.5L21 8H7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10.5" cy="20" r="1.5" fill="currentColor"/><circle cx="17.5" cy="20" r="1.5" fill="currentColor"/></svg>' +
              '<span id="addLabel">В корзину</span>' +
            '</button>' +
            buyNoteHTML +
          '</div>' +
          '<div class="feature-row">' +
            '<div class="feature"><b>≈ 7 мм</b>общая толщина</div>' +
            '<div class="feature"><b>4 + 4 мм</b>подложка и ободок</div>' +
            '<div class="feature"><b>Без перегородок</b>сплошная форма</div>' +
          '</div>' +
          '<details class="m-more"><summary>Характеристики и описание</summary>' +
            '<p class="m-more-text">' + pSub + '</p>' +
            '<div class="spec-list">' + specHTML + '</div>' +
            buyNoteHTML +
          '</details>' +
        '</div>' +
      '</div>' +
      (similar.length ? '<section class="similar"><h2>Похожие формочки</h2><div class="similar-row">' + similar.map(cardHTML).join("") + '</div></section>' : '');

    initGallery(p);
    initProductControls(p);
    updateExtraBtn();
    syncTopbarHeight();
    window.scrollTo(0, 0);
  }

  function initGallery(p) {
    var track = $("#gTrack"), counter = $("#gCounter"), caption = $("#gCaption");
    var dots = $$("#gDots .g-dot"), thumbs = $$("#gThumbs .g-thumb"), prev = $("#gPrev"), next = $("#gNext");
    var n = p.imgs.length;
    var idx = Math.max(0, Math.min(n - 1, state.galleryIdx || 0));
    function setActive(i) {
      idx = Math.max(0, Math.min(n - 1, i));
      state.galleryIdx = idx;
      counter.textContent = (idx + 1) + " / " + n;
      caption.textContent = CAPTIONS[idx];
      dots.forEach(function (d, k) { d.classList.toggle("active", k === idx); });
      thumbs.forEach(function (d, k) { d.classList.toggle("active", k === idx); });
      prev.disabled = idx === 0;
      next.disabled = idx === n - 1;
    }
    function go(i) {
      i = Math.max(0, Math.min(n - 1, i));
      track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" });
      setActive(i);
    }
    var scrollTimer = null;
    track.addEventListener("scroll", function () {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(function () {
        var i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
        if (i !== idx) setActive(i);
      }, 40);
    }, { passive: true });
    prev.addEventListener("click", function () { go(idx - 1); });
    next.addEventListener("click", function () { go(idx + 1); });
    dots.forEach(function (d) { d.addEventListener("click", function () { go(+d.getAttribute("data-i")); }); });
    thumbs.forEach(function (d) { d.addEventListener("click", function () { go(+d.getAttribute("data-i")); }); });
    window.addEventListener("resize", function () {
      if (state.view === "product" && document.body.contains(track)) track.scrollLeft = state.galleryIdx * track.clientWidth;
    });
    // keyboard arrows on gallery
    var gallery = $("#gallery");
    gallery.setAttribute("tabindex", "0");
    gallery.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { e.preventDefault(); go(idx - 1); }
      if (e.key === "ArrowRight") { e.preventDefault(); go(idx + 1); }
    });
    setActive(idx);
    // сразу прокрутить ленту к нужному фото (тому, что было на превью)
    function syncTrack() { if (document.body.contains(track)) track.scrollLeft = idx * track.clientWidth; }
    syncTrack();
    requestAnimationFrame(syncTrack);
    setTimeout(syncTrack, 80);
  }

  function initProductControls(p) {
    var qInput = $("#qInput"), addBtn = $("#addToCart");
    var qty = 1;
    function setQty(v, silent) {
      qty = Math.max(1, Math.min(999, parseInt(v, 10) || 1));
      qInput.value = qty;
      if (!silent) updateAddLabel();
    }
    function updateAddLabel() { $("#addLabel").textContent = "В корзину · " + qty + " шт."; }
    $("#qMinus").addEventListener("click", function () { setQty(qty - 1); });
    $("#qPlus").addEventListener("click", function () { setQty(qty + 1); });
    qInput.addEventListener("input", function () { var v = parseInt(qInput.value.replace(/\D/g, ""), 10); qty = isNaN(v) ? 1 : Math.max(1, Math.min(999, v)); updateAddLabel(); });
    qInput.addEventListener("blur", function () { setQty(qty); });
    $$(".preset").forEach(function (b) {
      b.addEventListener("click", function () {
        var add = +b.getAttribute("data-qty");
        // первое нажатие задаёт количество, каждое следующее — прибавляет
        setQty(qty <= 1 ? add : qty + add);
      });
    });
    addBtn.addEventListener("click", function () {
      var existed = addToCart(p.slug, qty);
      showToast((existed ? "Количество обновлено: " : "В корзине: ") + p.name + " — " + qty + " шт.");
    });
    var back = $("#backLink");
    if (back) back.addEventListener("click", function () {
      try { sessionStorage.setItem("favoka_cat_scroll", String(window.__catScroll || 0)); } catch (e) {}
    });
    setQty(1, true);
    updateAddLabel();
  }

  // ------------------------------------------------------------ cart drawer
  function renderDrawer() {
    var body = $("#drawerBody");
    if (state.orderSuccess) {
      body.innerHTML = orderSuccessHTML();
      bindOrderSuccess();
      return;
    }
    if (!state.cart.length) {
      body.innerHTML =
        '<div class="drawer-empty">' +
          '<div class="emoji">🧺</div>' +
          '<h3>В корзине пока пусто</h3>' +
          '<p>Выберите формочку в каталоге и добавьте нужное количество — хоть 20 штук.</p>' +
          '<button class="btn-primary sm" type="button" id="emptyGo">К формочкам</button>' +
        '</div>';
      $("#emptyGo").addEventListener("click", function () { closeDrawer(); location.hash = "#/"; });
      return;
    }
    var items = state.cart.map(function (i) {
      var p = BY_SLUG[i.slug]; if (!p) return "";
      return (
        '<div class="cart-item" data-slug="' + p.slug + '">' +
          '<img src="' + p.imgs[0] + '" alt="" width="64" height="64">' +
          '<div class="ci-info">' +
            '<div class="ci-name">' + esc(p.name) + '</div>' +
            '<div class="ci-size">Арт. ' + esc(p.sku) + ' · ' + sizeText(p) + '</div>' +
            '<div class="ci-bottom">' +
              '<div class="stepper sm">' +
                '<button type="button" data-act="minus" aria-label="Уменьшить">−</button>' +
                '<input type="number" inputmode="numeric" min="1" max="999" value="' + i.qty + '" data-act="input" aria-label="Количество">' +
                '<button type="button" data-act="plus" aria-label="Увеличить">+</button>' +
              '</div>' +
              '<button class="ci-remove" type="button" data-act="remove">Убрать</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join("");
    var d = state.draft;
    body.innerHTML =
      '<div class="cart-list">' + items + '</div>' +
      '<div class="cart-summary"><span>Всего в заявке</span><b>' + cartCount() + ' шт.</b></div>' +
      '<div class="cart-actions"><button class="btn-ghost" type="button" id="clearCart">Очистить корзину</button><button class="btn-ghost" type="button" id="continueShopping">Добавить ещё</button></div>' +
      '<form class="checkout" id="checkoutForm" novalidate>' +
        '<h3>Оформить заявку</h3>' +
        '<p class="hint">Проверьте состав заказа. После отправки сформируется PDF с контурами фигур и количеством — он уйдёт в Telegram-бот заказов.</p>' +
        '<div class="field locked"><label for="cName">Ваше имя</label><input id="cName" name="name" type="text" value="' + esc(FIXED_NAME) + '" readonly tabindex="-1" aria-readonly="true"></div>' +
        '<div class="field locked"><label for="cPhone">Телефон</label><input id="cPhone" name="phone" type="tel" value="' + esc(FIXED_PHONE) + '" readonly tabindex="-1" aria-readonly="true"></div>' +
        '<div class="field"><label for="cComment">Комментарий <span class="edit-mark">можно менять</span></label><textarea id="cComment" name="comment" placeholder="Сроки, пожелания к заказу">' + esc(d.comment != null ? d.comment : DEFAULT_COMMENT) + '</textarea></div>' +
        '<button class="btn-primary" type="submit" id="submitOrder">Отправить заявку</button>' +
      '</form>';

    bindCartEvents();
  }

  function bindCartEvents() {
    var body = $("#drawerBody");
    $$(".cart-item", body).forEach(function (row) {
      var slug = row.getAttribute("data-slug");
      var input = $('input[data-act="input"]', row);
      var item = state.cart.filter(function (i) { return i.slug === slug; })[0];
      $('[data-act="minus"]', row).addEventListener("click", function () { setCartQty(slug, (item ? item.qty : 1) - 1); renderDrawer(); });
      $('[data-act="plus"]', row).addEventListener("click", function () { setCartQty(slug, (item ? item.qty : 1) + 1); renderDrawer(); });
      $('[data-act="remove"]', row).addEventListener("click", function () { setCartQty(slug, 0); renderDrawer(); });
      input.addEventListener("change", function () {
        var v = parseInt(input.value.replace(/\D/g, ""), 10);
        setCartQty(slug, isNaN(v) ? 1 : v); renderDrawer();
      });
    });
    var clearBtn = $("#clearCart");
    if (clearBtn) clearBtn.addEventListener("click", function () { state.cart = []; saveCart(); renderDrawer(); });
    var cont = $("#continueShopping");
    if (cont) cont.addEventListener("click", function () { closeDrawer(); });
    var form = $("#checkoutForm");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (state.submittingOrder) return;
      state.draft.comment = ($("#cComment") ? $("#cComment").value : DEFAULT_COMMENT).trim();
      submitOrder();
    });
  }

  function buildOrderText() {
    var lines = [];
    lines.push("Заявка с сайта «" + (CFG.brand || "Фавока") + "»");
    lines.push("Формочки для мозаики из фанеры, общая толщина ≈ 7 мм");
    lines.push("");
    var n = 0, totalQty = 0;
    state.cart.forEach(function (i) {
      var p = BY_SLUG[i.slug]; if (!p) return;
      n++; totalQty += i.qty;
      lines.push(n + ") Арт. " + p.sku + " · " + p.name + " — " + sizeText(p) + " — " + i.qty + " шт.");
    });
    lines.push("");
    lines.push("Итого: " + totalQty + " шт. (" + n + " " + plural(n, ["позиция", "позиции", "позиций"]) + ")");
    lines.push("Имя: " + FIXED_NAME);
    lines.push("Телефон: " + FIXED_PHONE);
    if (state.draft.comment) lines.push("Комментарий: " + state.draft.comment);
    lines.push("");
    lines.push("Дата: " + new Date().toLocaleString("ru-RU"));
    return lines.join("\n");
  }

  // ------------------------------------------------------------ PDF заказа (1:1 в мм, чёрно-белые контуры)
  var _pdfAssets = null;
  function loadScriptOnce(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error("Не удалось загрузить " + src)); };
      document.head.appendChild(s);
    });
  }
  function arrayBufferToBase64(buf) {
    var bytes = new Uint8Array(buf), binary = "", chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  function ensurePdfAssets() {
    if (_pdfAssets) return Promise.resolve(_pdfAssets);
    var jobs = [];
    if (!window.jspdf || !window.jspdf.jsPDF) jobs.push(loadScriptOnce("vendor/jspdf.umd.min.js"));
    if (!window.FAVOKA_SHAPES) jobs.push(loadScriptOnce("js/shapes.js"));
    var regP = fetch("fonts/PT_Sans-Web-Regular.ttf").then(function (r) { if (!r.ok) throw new Error("font regular"); return r.arrayBuffer(); });
    var boldP = fetch("fonts/PT_Sans-Web-Bold.ttf").then(function (r) { if (!r.ok) throw new Error("font bold"); return r.arrayBuffer(); });
    return Promise.all(jobs.concat([regP, boldP])).then(function (res) {
      _pdfAssets = { reg: res[res.length - 2], bold: res[res.length - 1] };
      return _pdfAssets;
    });
  }
  function addPdfFonts(doc, assets) {
    doc.addFileToVFS("PTSans-Regular.ttf", arrayBufferToBase64(assets.reg));
    doc.addFont("PTSans-Regular.ttf", "PTSans", "normal");
    doc.addFileToVFS("PTSans-Bold.ttf", arrayBufferToBase64(assets.bold));
    doc.addFont("PTSans-Bold.ttf", "PTSans", "bold");
  }
  function buildOrderPDF(cart, assets) {
    var JsPDF = window.jspdf.jsPDF;
    var shapes = window.FAVOKA_SHAPES || {};
    var doc = null;
    var M = 14;    // поля страницы, мм
    var CAP = 30;  // место под подпись, мм
    cart.forEach(function (it) {
      var p = BY_SLUG[it.slug], sh = shapes[it.slug];
      if (!p || !sh || !sh.cmds || sh.cmds.length < 3) return;
      // своя страница под каждую фигурку, масштаб 1:1 в миллиметрах
      var w = sh.w, h = sh.h;
      var pageW = Math.max(120, Math.ceil(w + 2 * M + 10));
      var pageH = Math.ceil(M + h + CAP + M);
      var fmt = [pageW, pageH];
      var orient = pageW >= pageH ? "landscape" : "portrait";
      if (!doc) {
        doc = new JsPDF({ unit: "mm", format: fmt, orientation: orient, compress: true });
        addPdfFonts(doc, assets);
      } else {
        doc.addPage(fmt, orient);
      }
      var ox = (pageW - w) / 2;  // 1:1 по центру страницы
      var oy = M;
      // контур фигуры: чёрная обводка без заливки, замкнутый векторный путь (кривые Безье из CDR)
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.25);
      doc.setLineJoin("round");
      doc.setLineCap("round");
      var path = [], cmds = sh.cmds;
      for (var q = 0; q < cmds.length; q++) {
        var c = cmds[q], op = c[0];
        if (op === "M") path.push({ op: "m", c: [ox + c[1], oy + c[2]] });
        else if (op === "L") path.push({ op: "l", c: [ox + c[1], oy + c[2]] });
        else if (op === "C") path.push({ op: "c", c: [ox + c[1], oy + c[2], ox + c[3], oy + c[4], ox + c[5], oy + c[6]] });
        else if (op === "Z") path.push({ op: "h" });
      }
      doc.path(path);
      doc.stroke();
      // отверстия (например, в шарике домика) — тоже контуром
      var holes = sh.holes || [];
      for (var j = 0; j < holes.length; j++) doc.circle(ox + holes[j].x, oy + holes[j].y, holes[j].r, "S");
      // подпись под фигурой: количество и артикул
      var capY = M + h + 12;
      doc.setTextColor(0, 0, 0);
      doc.setFont("PTSans", "bold");
      doc.setFontSize(24);
      doc.text(it.qty + " шт.", pageW / 2, capY, { align: "center" });
      doc.setFont("PTSans", "normal");
      doc.setFontSize(9);
      doc.text(p.sku + " · " + p.name + " · " + p.w + " × " + p.h + " мм", pageW / 2, capY + 7.5, { align: "center" });
    });
    if (!doc) throw new Error("Пустой заказ");
    var d = new Date();
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    var stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes());
    return { blob: doc.output("blob"), filename: "zakaz-favoka-" + stamp + ".pdf" };
  }

  function telegramConfigured() {
    return !!(CFG.telegram && CFG.telegram.botToken && CFG.telegram.chatId);
  }
  function sendPdfToTelegram(blob, filename, caption) {
    if (!telegramConfigured()) return Promise.resolve("not_configured");
    return new Promise(function (resolve) {
      var finished = false;
      var timer = setTimeout(function () { if (!finished) { finished = true; resolve("failed"); } }, 9000);
      function finish(status) { if (!finished) { finished = true; clearTimeout(timer); resolve(status); } }
      try {
        var fd = new FormData();
        fd.append("chat_id", String(CFG.telegram.chatId));
        fd.append("caption", caption.length > 1024 ? caption.slice(0, 1020) + "…" : caption);
        fd.append("document", new File([blob], filename, { type: "application/pdf" }));
        // mode:"no-cors": запрос уходит в Telegram, ответ браузер не показывает
        fetch("https://api.telegram.org/bot" + CFG.telegram.botToken + "/sendDocument", {
          method: "POST", body: fd, mode: "no-cors"
        }).then(function () { finish("sent"); }, function () { finish("failed"); });
      } catch (e) {
        finish("failed");
      }
    });
  }

  function sendViaRelay(cart, comment) {
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} }, 15000);
    var payload = {
      items: cart.map(function (i) { return { slug: i.slug, qty: i.qty }; }),
      comment: comment || ""
    };
    return fetch(CFG.relayUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      return r.json().then(function (d) { return d; }, function () { return {}; });
    }).then(function (d) {
      clearTimeout(timer);
      if (d && d.sent && d.ok) return "sent";
      if (d && d.error) state.relayError = String(d.error);
      return "failed";
    }, function () { clearTimeout(timer); return "failed"; });
  }

  function downloadPdf() {
    if (!state.pdfBlob) return;
    var url = URL.createObjectURL(state.pdfBlob);
    var a = document.createElement("a");
    a.href = url; a.download = state.pdfName || "zakaz-favoka.pdf";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
  }

  function submitOrder() {
    if (state.submittingOrder || !state.cart.length) return;
    state.submittingOrder = true;
    var btn = $("#submitOrder");
    if (btn) { btn.disabled = true; btn.classList.add("loading"); btn.textContent = "Формируем PDF…"; }
    var cartSnapshot = state.cart.slice();
    state.orderText = buildOrderText();
    ensurePdfAssets().then(function (assets) {
      var pdf = buildOrderPDF(cartSnapshot, assets);
      state.pdfBlob = pdf.blob;
      state.pdfName = pdf.filename;
      if (CFG.relayUrl) return sendViaRelay(cartSnapshot, state.draft.comment);
      return sendPdfToTelegram(pdf.blob, pdf.filename, state.orderText);
    }).then(function (status) {
      state.pdfStatus = status;
      try { localStorage.setItem(ORDER_KEY, state.orderText); } catch (e) {}
      if (status !== "failed") {
        state.cart = [];
        saveCart();
        state.draft.comment = DEFAULT_COMMENT;
      }
      state.orderSuccess = true;
      renderDrawer();
      var db = $("#drawerBody"); if (db) db.scrollTop = 0;
      showToast(status === "sent" ? "Заявка отправлена в Telegram" : (status === "failed" ? "PDF готов, но отправить не удалось" : "PDF с заказом готов"));
    }).catch(function (err) {
      if (window.console && console.error) console.error(err);
      showToast("Не удалось сформировать PDF. Попробуйте ещё раз.");
      if (btn) { btn.disabled = false; btn.classList.remove("loading"); btn.textContent = "Отправить заявку"; }
    }).then(function () { state.submittingOrder = false; });
  }

  function orderSuccessHTML() {
    var t = state.orderText || "";
    var st = state.pdfStatus || "not_configured";
    var sent = st === "sent", failed = st === "failed", notConf = !telegramConfigured();
    var title = sent ? "Заявка отправлена!" : (failed ? "PDF готов, но не отправлен" : "PDF с заказом готов!");
    var icon = failed
      ? '<svg viewBox="0 0 24 24" width="38" height="38" aria-hidden="true"><path d="M12 7v6M12 16.5v.3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/></svg>'
      : '<svg viewBox="0 0 24 24" width="38" height="38" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var desc;
    if (sent) desc = "PDF с фигурками и количеством отправлен в Telegram-бот заказов. Копия файла — по кнопке ниже.";
    else if (failed) desc = "Не получилось отправить файл в Telegram. Скачайте PDF и отправьте его в чат вручную или попробуйте ещё раз.";
    else desc = (notConf ? "PDF сформирован. Скачайте файл и отправьте его в Telegram-бот заказов." : "Скачайте PDF и отправьте его в Telegram-бот заказов.") + " Внутри — чёрно-белые контуры фигур в кривых и количество под каждой.";
    return (
      '<div class="order-success' + (failed ? ' failed' : '') + '">' +
        '<div class="success-icon">' + icon + '</div>' +
        '<h3>' + title + '</h3>' +
        '<p>' + desc + '</p>' +
        '<div class="order-btns">' +
          '<button class="btn-primary sm" type="button" id="downloadPdf"><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Скачать PDF</button>' +
          (failed ? '<button class="btn-primary light sm" type="button" id="retrySend">Отправить в Telegram ещё раз</button>' : '') +
        '</div>' +
        '<details class="order-details"><summary>Текст заявки</summary>' +
          '<textarea class="order-text" id="orderText" readonly>' + esc(t) + '</textarea>' +
          '<button class="btn-ghost" type="button" id="copyOrder">Скопировать текст заявки</button>' +
        '</details>' +
        '<div class="order-btns" style="margin-top:12px">' +
          '<button class="btn-ghost" type="button" id="finishOrder">' + (failed ? 'Вернуться в корзину' : 'Продолжить покупки') + '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function bindOrderSuccess() {
    var dl = $("#downloadPdf");
    if (dl) dl.addEventListener("click", downloadPdf);
    var copyBtn = $("#copyOrder");
    if (copyBtn) copyBtn.addEventListener("click", function () {
      var text = state.orderText || "";
      function done() { showToast("Текст заявки скопирован"); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, fallback);
      } else fallback();
      function fallback() {
        var ta = $("#orderText"); if (!ta) return; ta.focus(); ta.select();
        try { document.execCommand("copy"); done(); } catch (e) { showToast("Выделите текст и скопируйте вручную"); }
      }
    });
    var retry = $("#retrySend");
    if (retry) retry.addEventListener("click", function () {
      if (!state.pdfBlob) return;
      retry.disabled = true; retry.textContent = "Отправляем…";
      sendPdfToTelegram(state.pdfBlob, state.pdfName, state.orderText).then(function (status) {
        state.pdfStatus = status;
        if (status === "sent") { state.cart = []; saveCart(); state.draft.comment = DEFAULT_COMMENT; }
        renderDrawer();
        var db = $("#drawerBody"); if (db) db.scrollTop = 0;
        showToast(status === "sent" ? "Отправлено в Telegram" : "Снова не удалось отправить");
      });
    });
    var fin = $("#finishOrder");
    if (fin) fin.addEventListener("click", function () {
      var wasFailed = state.pdfStatus === "failed";
      closeDrawer();
      if (wasFailed) { openDrawer(); return; }
      if (state.view !== "catalog") location.hash = "#/";
    });
  }

  function openDrawer() {
    state.orderSuccess = false;
    renderDrawer();
    $("#drawer").classList.add("open");
    $("#drawer").setAttribute("aria-hidden", "false");
    var ov = $("#overlay"); ov.hidden = false; requestAnimationFrame(function () { ov.classList.add("show"); });
    document.body.style.overflow = "hidden";
    setTimeout(function () { var c = $("#drawerClose"); if (c) c.focus(); }, 60);
  }
  function closeDrawer() {
    $("#drawer").classList.remove("open");
    $("#drawer").setAttribute("aria-hidden", "true");
    var ov = $("#overlay"); ov.classList.remove("show");
    setTimeout(function () { if (!$("#drawer").classList.contains("open")) ov.hidden = true; }, 260);
    document.body.style.overflow = "";
    state.orderSuccess = false;
  }

  // ------------------------------------------------------------ search & routing
  function initSearch() {
    var inp = $("#searchInput"), clr = $("#searchClear");
    inp.addEventListener("input", function () {
      state.query = inp.value;
      clr.hidden = !inp.value;
      if (state.view !== "catalog") {
        state.category = "Все";
        if (location.hash !== "#/" && location.hash !== "") location.hash = "#/";
        else renderCatalog();
      } else {
        var g = $("#grid"); if (g) { g.innerHTML = gridHTML(); updateCount(); }
        var chips = $$(".chip"); chips.forEach(function (c) { c.classList.toggle("active", c.getAttribute("data-cat") === state.category); });
      }
    });
    clr.addEventListener("click", function () { inp.value = ""; state.query = ""; clr.hidden = true; inp.focus(); if (state.view === "catalog") { $("#grid").innerHTML = gridHTML(); updateCount(); } });
  }

  function syncCategoryChips() {
    $$(".chip").forEach(function (c) { c.classList.toggle("active", c.getAttribute("data-cat") === state.category); });
  }

  function router() {
    var h = location.hash || "#/";
    if (h !== "#/ban" && state.banMode === 3) { state.banMode = 0; updateAdminBtn(); }
    if (h === "#/ban") {
      if (!state.admin) { location.hash = "#/"; return; }
      renderBanPage();
      return;
    }
    if (state.view === "catalog" && !state.restoreScroll) {
      window.__catScroll = window.scrollY || 0;
    }
    if (h.indexOf("#/p/") === 0) {
      if (state.view === "catalog") {
        window.__catScroll = window.scrollY || 0;
        try { sessionStorage.setItem("favoka_cat_scroll", String(window.__catScroll)); } catch (e) {}
      }
      renderProduct(decodeURIComponent(h.slice(4)));
    } else if (h === "#/extra") {
      // страница «Другие формочки» (кнопка «Экстра» → «Прошлое»)
      state.restoreScroll = null;
      renderCatalog(true);
    } else {
      var saved = null;
      try { saved = Number(sessionStorage.getItem("favoka_cat_scroll") || ""); } catch (e) {}
      // restore only when coming back from a product
      state.restoreScroll = (state.view === "product" && saved) ? saved : null;
      renderCatalog(false);
    }
  }

  function onExtraBtnClick() {
    if (state.extraMode && state.view === "catalog") {
      // «Прошлое» — вернуться туда, откуда пришли на «Другие формочки» (по умолчанию — в каталог)
      var back = state.prevHash || "#/";
      if (back === "#/extra") back = "#/";
      location.hash = back;
    } else {
      // «Экстра» — запомнить текущее место и открыть «Другие формочки»
      var cur = location.hash || "#/";
      if (cur !== "#/extra") state.prevHash = cur;
      location.hash = "#/extra";
    }
  }

  // ------------------------------------------------------------ звук ошибки + голос «Пароль введён неправильно»
  var _errAudioCtx = null;
  function playErrorBuzz() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!_errAudioCtx) _errAudioCtx = new AC();
      var ctx = _errAudioCtx;
      if (ctx.state === "suspended") { try { ctx.resume(); } catch (e) {} }
      var t0 = ctx.currentTime;
      // короткое дребезжащее «тр-р»: два низких толчка расстроенными пилами
      [[0, 165, 0.17, 0.16], [0.2, 135, 0.24, 0.15]].forEach(function (p) {
        [1, 1.07].forEach(function (det, k) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = "sawtooth";
          o.frequency.setValueAtTime(p[1] * det, t0 + p[0]);
          o.frequency.exponentialRampToValueAtTime(p[1] * det * 0.68, t0 + p[0] + p[2]);
          g.gain.setValueAtTime(0.0001, t0 + p[0]);
          g.gain.exponentialRampToValueAtTime(p[3] / (k + 1), t0 + p[0] + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + p[0] + p[2]);
          o.connect(g); g.connect(ctx.destination);
          o.start(t0 + p[0]); o.stop(t0 + p[0] + p[2] + 0.02);
        });
      });
    } catch (e) {}
  }
  function pickRuVoice() {
    try {
      var vs = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
      var ru = vs.filter(function (v) { return /^ru/i.test(v.lang || ""); });
      if (!ru.length) return null;
      // приятный женский голос: сначала известные женские голоса, мужские — в самый конец
      var female = ["irina", "milena", "svetlana", "daria", "alena", "katya", "oksana", "yana", "tatyana", "tatiana", "elena", "лена", "ирина", "female", "женск", "google", "yandex", "microsoft"];
      var male = ["dmitry", "dmitri", "pavel", "artem", "artemiy", "aleksandr", "alexander", "yuri", "yuriy", "maksim", "maxim", "male", "мужск"];
      var list = ru.filter(function (v) { var n = (v.name || "").toLowerCase(); return !male.some(function (m) { return n.indexOf(m) !== -1; }); });
      if (!list.length) list = ru;
      for (var i = 0; i < female.length; i++) {
        for (var j = 0; j < list.length; j++) {
          if ((list[j].name || "").toLowerCase().indexOf(female[i]) !== -1) return list[j];
        }
      }
      return list[0];
    } catch (e) { return null; }
  }
  // заранее записанный нежный женский голос (нейроголос, audio/wrong-password.mp3);
  // синтез браузера — только запасной вариант, если файл не загрузился/не проигрался
  var _wrongVoice = null;
  function preloadWrongVoice() {
    try {
      if (!_wrongVoice) {
        _wrongVoice = new Audio("audio/wrong-password.mp3");
        _wrongVoice.preload = "auto";
        _wrongVoice.volume = 0.8;   // на 20% потише
        try { _wrongVoice.load(); } catch (e) {}
      }
    } catch (e) {}
  }
  function sayWrongPasswordFallback() {
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      var u = new SpeechSynthesisUtterance("Пароль введён неправильно");
      u.lang = "ru-RU"; u.rate = 0.95; u.pitch = 1.1; u.volume = 0.8;
      var v = pickRuVoice(); if (v) { u.voice = v; if (v.lang) u.lang = v.lang; }
      window.speechSynthesis.cancel();
      setTimeout(function () { try { window.speechSynthesis.speak(u); } catch (e) {} }, 40);
    } catch (e) {}
  }
  var _sayTimer = null;
  function speakWrongNow() {
    try {
      preloadWrongVoice();
      if (_wrongVoice) {
        try { _wrongVoice.pause(); _wrongVoice.currentTime = 0; } catch (e0) {}
        var pr = _wrongVoice.play();
        if (pr && pr.then) pr.then(function () {}, function () { sayWrongPasswordFallback(); });
        return;
      }
    } catch (e1) {}
    sayWrongPasswordFallback();
  }
  // delayMs — пауза после дребезжащего звука, прежде чем женский голос скажет фразу
  function sayWrongPassword(delayMs) {
    var wait = typeof delayMs === "number" ? delayMs : 0;
    if (_sayTimer) { clearTimeout(_sayTimer); _sayTimer = null; }
    try { if (_wrongVoice) _wrongVoice.pause(); } catch (e) {}
    if (wait > 0) _sayTimer = setTimeout(function () { _sayTimer = null; speakWrongNow(); }, wait);
    else speakWrongNow();
  }

  // «полустеклянный» звук появления мозаики (~3 с): шумовой «вууш» + россыпь стеклянных
  // звоночков-капель (негармонические обертоны, как у стекла) + восходящее арпеджио в середине
  function _glassTing(ctx, t, f, vol, dur, pan) {
    var out = ctx.createGain(); out.gain.value = 1;
    var node = out;
    if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan || 0; out.connect(p); p.connect(ctx.destination); node = out; }
    else { out.connect(ctx.destination); }
    var nyq = (ctx.sampleRate || 48000) * 0.42;
    [[1, 1], [2.756, 0.32], [5.404, 0.12]].forEach(function (h) {
      if (f * h[0] > nyq) return;   // выше предела слышимости/Найквиста — пропускаем
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(f * h[0], t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * h[1]), t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (h[0] === 1 ? 1 : 0.55));
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }
  function playMosaicGlassSound() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!_errAudioCtx) _errAudioCtx = new AC();
      var ctx = _errAudioCtx;
      if (ctx.state === "suspended") { try { ctx.resume(); } catch (e) {} }
      var t0 = ctx.currentTime;
      // 1) воздушная волна «лист → мозаика» (0…1.85 с — под длительность заставки без паузы)
      var dur = 1.85;
      var len = Math.floor(ctx.sampleRate * dur);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      var src = ctx.createBufferSource(); src.buffer = buf;
      var bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.7;
      bp.frequency.setValueAtTime(480, t0);
      bp.frequency.exponentialRampToValueAtTime(3400, t0 + 0.9);
      bp.frequency.exponentialRampToValueAtTime(2100, t0 + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.085, t0 + 0.55);
      g.gain.exponentialRampToValueAtTime(0.05, t0 + 1.1);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(bp); bp.connect(g); g.connect(ctx.destination);
      src.start(t0); src.stop(t0 + dur + 0.05);
      // 2) россыпь стеклянных «капель»: сборка (0.06…0.85 с), затем раскрытие (0.9…1.6 с)
      var scale = [1318.5, 1568.0, 1760.0, 2093.0, 2349.3, 2637.0, 3136.0, 3520.0, 4186.0];
      function pick() { return scale[(Math.random() * scale.length) | 0] * (Math.random() < 0.25 ? 0.5 : 1); }
      var n1 = 16, k;
      for (k = 0; k < n1; k++) {
        var tt = t0 + 0.06 + Math.random() * 0.82;
        var dens = 0.04 + Math.random() * 0.05;
        _glassTing(ctx, tt, pick(), dens, 0.25 + Math.random() * 0.28, Math.random() * 1.4 - 0.7);
      }
      // восходящее арпеджио в момент, когда мозаика собралась и сразу раскрывается
      [1568.0, 1975.5, 2349.3, 2637.0, 3136.0].forEach(function (f, j) {
        _glassTing(ctx, t0 + 0.84 + j * 0.05, f, 0.075, 0.42, -0.5 + j * 0.25);
      });
      // раскрытие: чуть более редкие и звонкие капли + мягкий финальный «шиммер»
      for (k = 0; k < 12; k++) {
        var tt2 = t0 + 0.95 + Math.random() * 0.65;
        _glassTing(ctx, tt2, pick() * 1.25, 0.035 + Math.random() * 0.035, 0.3 + Math.random() * 0.3, Math.random() * 1.4 - 0.7);
      }
      [1046.5, 1318.5, 1568.0, 2093.0].forEach(function (f, j) {
        _glassTing(ctx, t0 + 1.42 + j * 0.06, f, 0.05, 0.45, -0.3 + j * 0.2);
      });
    } catch (e) {}
  }

  // «мозаика из белого листа» при верном пароле (~3 с):
  // сначала на белом листе от центра к краям вырастают цветные плитки-чипы (палитра «Фавоки»),
  // затем мозаика раскрывается от центра и сайт проявляется.
  function playMosaicIntro(done) {
    var reduce = false;
    try { reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
    var old = document.getElementById("mosaicIntro"); if (old) old.remove();
    document.body.classList.remove("intro-open");
    if (reduce) { if (done) done(); return; }
    var wrap = document.createElement("div");
    wrap.id = "mosaicIntro"; wrap.className = "mosaic-intro"; wrap.setAttribute("aria-hidden", "true");
    var cv = document.createElement("canvas"); wrap.appendChild(cv);
    document.body.appendChild(wrap);
    document.body.classList.add("intro-open");
    var ctx = cv.getContext("2d");
    var DPR = Math.min(2, window.devicePixelRatio || 1);
    var W = window.innerWidth, H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + "px"; cv.style.height = H + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    var PAL = ["#005a61", "#0a727a", "#16908f", "#0b6468", "#0e7f83", "#d94c16", "#e8682f", "#f08a4b", "#c9431a", "#f3e6d0", "#e6d2b4", "#fbf6ee", "#d8c19c", "#7fa89a", "#a9c7bd", "#e7b25a", "#f4cf8a", "#6b4a2f", "#8c6239"];
    var cell = W < 640 ? 24 : 34;
    var cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
    var cx = W / 2, cy = H / 2, maxD = Math.sqrt(cx * cx + cy * cy);
    var tiles = [];
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var x = c * cell + cell / 2, y = r * cell + cell / 2;
      var d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / maxD;
      // без паузы: волна сборки сразу переходит в волну раскрытия (мозаика собралась — тут же расходится)
      var appear = Math.min(0.62, 0.02 + d * 0.46 + Math.random() * 0.16);       // сборка: от центра к краям (~0.02…0.92 с)
      var vanish = Math.min(1.34, 0.80 + d * 0.42 + Math.random() * 0.14);       // раскрытие «штор»: стартует с 0.80 с, тоже от центра
      tiles.push({ x: x, y: y, col: PAL[(Math.random() * PAL.length) | 0], a: appear, b: vanish, rot: (Math.random() - 0.5) * 1.0, drift: 0.35 + Math.random() * 0.65, white: Math.random() < 0.07 });
    }
    var TOTAL = 1850, start = performance.now(), raf = 0, finished = false;

    // ---------- надпись «Мозаика»: крупные буквы красивым рукописным шрифтом, внутри букв — мозаичные плитки
    var wordCv = null, wordW = 0, wordH = 0, wordY = 0;
    function buildWord(fontReady) {
      wordCv = null;
      try {
        var fam = fontReady ? '"Marck Script", ' : '';
        var fs = Math.max(56, Math.min(H * 0.26, W * 0.2, 190));
        function fstr(size) { return '700 ' + size + 'px ' + fam + '"Segoe Script", "Georgia", cursive'; }
        var mc0 = document.createElement("canvas").getContext("2d");
        mc0.font = fstr(fs);
        var tw = mc0.measureText("Мозаика").width;
        var maxW = W * 0.84;
        if (tw > maxW) { fs = fs * maxW / tw; }
        var font = fstr(fs);
        mc0.font = font; tw = Math.min(mc0.measureText("Мозаика").width, maxW);
        var pad = Math.ceil(fs * 0.36) + 14;
        wordW = Math.ceil(tw + pad * 2); wordH = Math.ceil(fs * 1.46 + pad * 2);
        // маска букв
        var mask = document.createElement("canvas"); mask.width = wordW; mask.height = wordH;
        var mc = mask.getContext("2d");
        mc.font = font; mc.textAlign = "center"; mc.textBaseline = "middle";
        mc.fillStyle = "#fff"; mc.fillText("Мозаика", wordW / 2, wordH / 2 - fs * 0.05);
        wordCv = document.createElement("canvas"); wordCv.width = wordW; wordCv.height = wordH;
        var wc = wordCv.getContext("2d");
        // тёмно-бирюзовая обводка с тенью
        wc.save();
        wc.font = font; wc.textAlign = "center"; wc.textBaseline = "middle";
        wc.shadowColor = "rgba(40,25,10,.35)"; wc.shadowBlur = fs * 0.075; wc.shadowOffsetY = fs * 0.04;
        wc.lineJoin = "round"; wc.lineWidth = Math.max(5, fs * 0.095); wc.strokeStyle = "#005a61";
        wc.strokeText("Мозаика", wordW / 2, wordH / 2 - fs * 0.05);
        wc.restore();
        // мозаичная плиточная заливка (только внутри букв)
        var pat = document.createElement("canvas"); pat.width = wordW; pat.height = wordH;
        var pc = pat.getContext("2d");
        var cs = Math.max(8, Math.round(fs * 0.1));
        var gap = Math.max(1.5, cs * 0.13), sz = cs - gap;
        var cols = ["#005a61", "#0a727a", "#16908f", "#0b6468", "#0e7f83", "#d94c16", "#e8682f", "#f08a4b", "#c9431a", "#e7b25a", "#7fa89a", "#a9c7bd", "#6b4a2f", "#8c6239", "#e6d2b4", "#d8c19c"];
        for (var yy = 0; yy * cs < wordH; yy++) for (var xx = 0; xx * cs < wordW; xx++) {
          var col = cols[((xx * 7 + yy * 13) % cols.length + cols.length) % cols.length];
          var px0 = xx * cs + gap / 2 + ((xx + yy) % 2 ? cs * 0.05 : -cs * 0.03), py0 = yy * cs + gap / 2;
          pc.fillStyle = col; rr(pc, px0, py0, sz, sz, sz * 0.16); pc.fill();
          pc.fillStyle = "rgba(255,255,255,.26)"; rr(pc, px0 + sz * 0.12, py0 + sz * 0.1, sz * 0.34, sz * 0.16, sz * 0.06); pc.fill();
        }
        pc.globalCompositeOperation = "destination-in";
        pc.drawImage(mask, 0, 0);
        // тонкий светлый контур по краю букв
        wc.save();
        wc.font = font; wc.textAlign = "center"; wc.textBaseline = "middle";
        wc.lineJoin = "round"; wc.lineWidth = Math.max(1.8, fs * 0.024); wc.strokeStyle = "rgba(255,255,255,.92)";
        wc.strokeText("Мозаика", wordW / 2, wordH / 2 - fs * 0.05);
        wc.restore();
        // мозаичные плитки внутри букв — поверх обводки (чтобы буквы были цветной мозаикой)
        wc.drawImage(pat, 0, 0);
        wordY = Math.round((H - wordH) / 2);
      } catch (e) { wordCv = null; }
    }
    buildWord(false);
    if (INTRO_FONT && INTRO_FONT.then) {
      INTRO_FONT.then(function () { try { if (!finished && document.fonts && document.fonts.check('700 100px "Marck Script"')) buildWord(true); } catch (e) {} });
    }
    function easeOutBack(p) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); }
    function easeInCubic(p) { return p * p * p; }
    function rr(c2, x0, y0, w0, h0, rd) {
      c2.beginPath();
      c2.moveTo(x0 + rd, y0); c2.lineTo(x0 + w0 - rd, y0); c2.quadraticCurveTo(x0 + w0, y0, x0 + w0, y0 + rd);
      c2.lineTo(x0 + w0, y0 + h0 - rd); c2.quadraticCurveTo(x0 + w0, y0 + h0, x0 + w0 - rd, y0 + h0);
      c2.lineTo(x0 + rd, y0 + h0); c2.quadraticCurveTo(x0, y0 + h0, x0, y0 + h0 - rd);
      c2.lineTo(x0, y0 + rd); c2.quadraticCurveTo(x0, y0, x0 + rd, y0); c2.closePath();
    }
    // спрайты плиток (готовим один раз): рисовать ~1300 готовых картинок на кадр намного быстрее,
    // чем каждый раз строить градиенты — анимация идёт плавно даже на слабых устройствах
    var sprites = {};
    function tileSprite(col, white) {
      var key = white ? "w" : col;
      if (sprites[key]) return sprites[key];
      var px = Math.max(28, Math.round(cell * DPR * 1.5));
      var sc = document.createElement("canvas"); sc.width = px; sc.height = px;
      var c2 = sc.getContext("2d");
      var pad = px * 0.04, w0 = px - 2 * pad, rd = Math.max(2, w0 * 0.13);
      c2.fillStyle = col; rr(c2, pad, pad, w0, w0, rd); c2.fill();
      if (!white) {
        var gr = c2.createLinearGradient(pad, pad, px - pad, px - pad);
        gr.addColorStop(0, "rgba(255,255,255,.40)"); gr.addColorStop(0.5, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(0,0,0,.12)");
        c2.fillStyle = gr; rr(c2, pad, pad, w0, w0, rd); c2.fill();
        c2.fillStyle = "rgba(255,255,255,.28)";
        rr(c2, pad + w0 * 0.13, pad + w0 * 0.12, w0 * 0.30, w0 * 0.15, w0 * 0.06); c2.fill();
      }
      sprites[key] = sc; return sc;
    }
    PAL.forEach(function (c) { tileSprite(c, false); });
    tileSprite("#ffffff", true);
    function finish() {
      if (finished) return; finished = true;
      if (raf) cancelAnimationFrame(raf);
      document.body.classList.remove("intro-open");
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      if (done) done();
    }
    function frame(now) {
      if (finished) return;
      var t = (now - start) / 1000;
      // фон прозрачный: под мозаикой ВСЕГДА виден сам сайт (canvas — как занавес поверх страницы)
      ctx.clearRect(0, 0, W, H);
      // «белый лист»: в начале непрозрачный, затем (0.72→1.08 с) тает — сайт проявляется под плитками,
      // а плитки расходятся от центра, как шторы, и мозаика исчезает, открывая страницу
      var sheetA = t <= 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.36);
      sheetA = sheetA * sheetA * (3 - 2 * sheetA);
      if (sheetA > 0.002) { ctx.fillStyle = "rgba(253,250,244," + sheetA + ")"; ctx.fillRect(0, 0, W, H); }
      var gap = Math.max(1.6, cell * 0.08);
      for (var i = 0; i < tiles.length; i++) {
        var q = tiles[i];
        var pa = (t - q.a) / 0.30;
        if (pa <= 0) continue;
        var pd = (t - q.b) / 0.42;
        if (pd >= 1) continue;
        var sc, al;
        if (pa < 1) { sc = Math.max(0, easeOutBack(pa)); al = Math.min(1, pa * 2.4); } else { sc = 1; al = 1; }
        var dx = 0, dy = 0, rot = 0;
        if (pd > 0) {
          var e = pd * pd * (3 - 2 * pd);   // плавное раскрытие «штор»
          sc *= (1 - 0.72 * e); al *= (1 - e * e);
          dx = (q.x - cx) * 0.26 * e * q.drift;   // плитки уходят в стороны от центра
          dy = (q.y - cy) * 0.05 * e * q.drift;
          rot = q.rot * e * 0.7;
        }
        if (sc <= 0.002 || al <= 0.002) continue;
        var ds = ((cell - gap) * sc) / 0.92;   // спрайт имеет поля 4% с каждой стороны
        var spr = sprites[q.white ? "w" : q.col];
        ctx.save();
        ctx.globalAlpha = al;
        ctx.translate(q.x + dx, q.y + dy);
        if (rot) ctx.rotate(rot);
        ctx.drawImage(spr, -ds / 2, -ds / 2, ds, ds);
        ctx.restore();
      }
      // надпись «Мозаика»: проявляется на собранной мозаике (0.34→0.60 с), затем вместе с плитками
      // расходится «двумя половинами» (0.78→1.28 с) и исчезает
      if (wordCv && t >= 0.34) {
        var wa = Math.min(1, (t - 0.34) / 0.26);
        wa = wa * wa * (3 - 2 * wa);
        var oe = 0;
        if (t > 0.78) { var pe = Math.min(1, (t - 0.78) / 0.50); oe = pe * pe * (3 - 2 * pe); }
        var wal = wa * (1 - oe * oe);
        if (wal > 0.004) {
          var wsc = 1.10 - 0.10 * wa + 0.06 * oe;
          ctx.save();
          ctx.globalAlpha = wal;
          ctx.translate(W / 2, wordY + wordH / 2);
          ctx.scale(wsc, wsc);
          var shift = oe * W * 0.36, hw = wordW / 2;
          // левая половина слова уходит влево
          ctx.save(); ctx.translate(-shift, -oe * H * 0.04); ctx.rotate(-0.06 * oe);
          ctx.drawImage(wordCv, 0, 0, hw, wordH, -hw, -wordH / 2, hw, wordH);
          ctx.restore();
          // правая половина слова уходит вправо
          ctx.save(); ctx.translate(shift, -oe * H * 0.04); ctx.rotate(0.06 * oe);
          ctx.drawImage(wordCv, hw, 0, wordW - hw, wordH, 0, -wordH / 2, wordW - hw, wordH);
          ctx.restore();
          ctx.restore();
        }
      }
      if (t < TOTAL / 1000) raf = requestAnimationFrame(frame);
      else finish();
    }
    raf = requestAnimationFrame(frame);
    // страховка: если вкладка была в фоне и кадры не шли — снять оверлей через 3.6 с
    setTimeout(function () { if ((performance.now() - start) >= TOTAL - 40) finish(); }, TOTAL + 600);
  }

  // ------------------------------------------------------------ сезонно-суточная анимация на экране входа
  // Сезон по месяцу (зима/весна/лето/осень), время суток по часам (утро 5–11, день 11–17, вечер 17–22, ночь 22–5).
  // Внизу слева — деревня (избы со светящимися окнами, ёлки/деревья, забор), внизу справа — город
  // (дома с окнами: вечером светится большинство окон, ночью — лишь часть, днём окна не горят).
  // Небо, земля и погода (снег / лепестки / зелень / листья) зависят и от сезона, и от времени суток.
  var _lockSceneRaf = 0, _lockSceneResize = null, _lockSceneKeyDown = null, _lockSceneKeyUp = null, _lockStartGame = null;
  function getSeason(d) {
    var m = (d || new Date()).getMonth();
    if (m === 11 || m === 0 || m === 1) return "winter";
    if (m >= 2 && m <= 4) return "spring";
    if (m >= 5 && m <= 7) return "summer";
    return "autumn";
  }
  function getDayPeriod(d) {
    var h = (d || new Date()).getHours();
    if (h >= 5 && h < 11) return "morning";
    if (h >= 11 && h < 17) return "day";
    if (h >= 17 && h < 22) return "evening";
    return "night";
  }
  function stopLockScene() {
    if (_lockSceneRaf) { cancelAnimationFrame(_lockSceneRaf); _lockSceneRaf = 0; }
    if (_lockSceneResize) { window.removeEventListener("resize", _lockSceneResize); _lockSceneResize = null; }
    if (_lockSceneKeyDown) { window.removeEventListener("keydown", _lockSceneKeyDown); _lockSceneKeyDown = null; }
    if (_lockSceneKeyUp) { window.removeEventListener("keyup", _lockSceneKeyUp); _lockSceneKeyUp = null; }
    _lockStartGame = null;
  }
  function initLockScene() {
    var ls = $("#lockScreen"); if (!ls) return;
    stopLockScene();
    var cv = $("#lockScene");
    if (!cv) {
      cv = document.createElement("canvas"); cv.id = "lockScene"; cv.className = "lock-scene";
      cv.setAttribute("aria-hidden", "true"); ls.insertBefore(cv, ls.firstChild);
    }
    var ctx = cv.getContext("2d");
    var season = getSeason(), period = getDayPeriod();
    // вероятность, что окно горит: вечером — большинство, ночью — только часть, днём — не горят
    var LIT_P = period === "evening" ? 0.62 : period === "night" ? 0.33 : period === "morning" ? 0.10 : 0.0;
    var reduce = false; try { reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
    var W = 0, H = 0, DPR = 1, gh = 100, gTop = 0, parts = [];
    var stars = [], meteors = [], skyPlanes = [];
    var nextMeteor = 0, nextSkyPlane = 0, mini = null, keys = {};
    var bg = document.createElement("canvas"), bgx = bg.getContext("2d");
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function randColor(arr) { return arr[(Math.random() * arr.length) | 0]; }

    function pal() {
      var SKY = {
        winter: { night: ["#07142c", "#11254b", "#1e3a64"], evening: ["#1c2b58", "#5e4c84", "#ef8a52"], morning: ["#8eb6e3", "#d6dff1", "#ffe2c4"], day: ["#8fc0ea", "#bcdcf4", "#eaf3fb"] },
        spring: { night: ["#06152b", "#10294d", "#1c3c64"], evening: ["#243463", "#86507f", "#f3936b"], morning: ["#7ab2e6", "#c0dcf2", "#ffe3d3"], day: ["#6fb6f2", "#a8d6f7", "#e9f6ff"] },
        summer: { night: ["#05142a", "#0d2a4d", "#183f64"], evening: ["#2a376b", "#9a4f7e", "#ff9a5e"], morning: ["#74b9ef", "#bfe0f7", "#fff0cf"], day: ["#58a8ec", "#99d2f6", "#e6f6ff"] },
        autumn: { night: ["#0a1226", "#18223f", "#2b3048"], evening: ["#2a2a57", "#7d4672", "#f28c4a"], morning: ["#8aa6cf", "#d9cfd8", "#ffd9ac"], day: ["#94b8dc", "#cbdce8", "#f5e8d0"] }
      };
      var dark = (period === "night" || period === "evening");
      var TS = {
        night: { dark: true, wall: "#0f1d36", wall2: "#16263f", roof: "#0a1528", far: "rgba(8,20,44,.55)", farSnow: "rgba(190,210,235,.16)", cw: ["#0e1b33", "#142440", "#0b1730"] },
        evening: { dark: true, wall: "#232c49", wall2: "#2c3554", roof: "#19223c", far: "rgba(30,35,70,.45)", farSnow: "rgba(190,210,235,.14)", cw: ["#1c2742", "#26314f", "#19233d"] },
        morning: { dark: false, wall: "#dfd0b9", wall2: "#ecdfcb", roof: "#96725f", far: "rgba(110,130,170,.42)", farSnow: "", cw: ["#8ea6c4", "#a8bcd6", "#7b93b3"] },
        day: { dark: false, wall: "#d8c6ac", wall2: "#e6d6bf", roof: "#8b6a58", far: "rgba(90,120,160,.42)", farSnow: "", cw: ["#8ea6c4", "#a8bcd6", "#7b93b3"] }
      }[period];
      return { sky: SKY[season][period], dark: dark, wall: TS.wall, wall2: TS.wall2, roof: TS.roof, far: TS.far, cw: TS.cw, t: TS };
    }
    function groundColors() {
      var d = (period === "night" || period === "evening");
      if (season === "winter") return { a: period === "night" ? "#8ea6c6" : period === "evening" ? "#dcd6ea" : "#f6fafe", b: period === "night" ? "#637b9d" : period === "evening" ? "#bcb7d6" : "#d5e4f4" };
      if (season === "spring") return { a: period === "night" ? "#1f3d35" : period === "evening" ? "#3e5b45" : "#86c86e", b: period === "night" ? "#162e29" : period === "evening" ? "#2c4435" : "#63a852" };
      if (season === "summer") return { a: period === "night" ? "#1b3a2c" : period === "evening" ? "#365a3c" : "#68ba5a", b: period === "night" ? "#12291f" : period === "evening" ? "#264230" : "#4a9946" };
      return { a: period === "night" ? "#3a2f2c" : period === "evening" ? "#7a5236" : "#c98a4a", b: period === "night" ? "#2a2220" : period === "evening" ? "#5a3a26" : "#a86a36" };
    }

    // ---------- статичные элементы фона (рисуются один раз на offscreen-canvas)
    function drawSunBg(x, y, r, col) {
      var gr = bgx.createRadialGradient(x, y, r * 0.3, x, y, r * 5);
      gr.addColorStop(0, "rgba(255,224,130,.68)"); gr.addColorStop(0.35, "rgba(255,214,130,.30)"); gr.addColorStop(1, "rgba(255,214,130,0)");
      bgx.fillStyle = gr; bgx.beginPath(); bgx.arc(x, y, r * 5, 0, 6.283); bgx.fill();
      bgx.save(); bgx.translate(x, y); bgx.strokeStyle = "rgba(255,210,100,.5)"; bgx.lineWidth = 3; bgx.lineCap = "round";
      for (var i = 0; i < 12; i++) {
        var a = i * Math.PI / 6, l1 = r * 1.35, l2 = r * (i % 2 ? 1.8 : 2.15);
        bgx.beginPath(); bgx.moveTo(Math.cos(a) * l1, Math.sin(a) * l1); bgx.lineTo(Math.cos(a) * l2, Math.sin(a) * l2); bgx.stroke();
      }
      bgx.restore();
      bgx.fillStyle = col; bgx.beginPath(); bgx.arc(x, y, r, 0, 6.283); bgx.fill();
      bgx.fillStyle = "rgba(255,255,255,.35)"; bgx.beginPath(); bgx.arc(x - r * 0.25, y - r * 0.25, r * 0.45, 0, 6.283); bgx.fill();
    }
    function drawMoonBg(x, y, r) {
      var gr = bgx.createRadialGradient(x, y, r * 0.4, x, y, r * 4.2);
      gr.addColorStop(0, "rgba(235,240,255,.30)"); gr.addColorStop(1, "rgba(235,240,255,0)");
      bgx.fillStyle = gr; bgx.beginPath(); bgx.arc(x, y, r * 4.2, 0, 6.283); bgx.fill();
      bgx.fillStyle = "#eef3fc"; bgx.beginPath(); bgx.arc(x, y, r, 0, 6.283); bgx.fill();
      bgx.fillStyle = "rgba(178,194,220,.6)";
      [[-0.3, -0.25, 0.26], [0.28, 0.12, 0.2], [-0.1, 0.38, 0.15], [0.36, -0.34, 0.12]].forEach(function (q) {
        bgx.beginPath(); bgx.arc(x + q[0] * r, y + q[1] * r, q[2] * r, 0, 6.283); bgx.fill();
      });
    }
    function drawFir(c, x, baseY, h, col, snow) {
      var w = h * 0.54;
      c.fillStyle = col;
      c.fillRect(x - h * 0.045, baseY - h * 0.16, h * 0.09, h * 0.16);
      for (var i = 0; i < 3; i++) {
        var ty = baseY - h * 0.11 - i * h * 0.235;
        var tw = w * (1 - i * 0.2), th = h * 0.34;
        c.beginPath(); c.moveTo(x, ty - th); c.lineTo(x + tw / 2, ty); c.lineTo(x - tw / 2, ty); c.closePath(); c.fill();
      }
      if (snow) {
        c.fillStyle = "rgba(255,255,255,.93)";
        for (var j = 0; j < 3; j++) {
          var sy = baseY - h * 0.11 - j * h * 0.235, sw = w * (1 - j * 0.2) * 0.5, tipY = sy - h * 0.34;
          c.beginPath(); c.moveTo(x, tipY + 2); c.lineTo(x + sw * 0.62, sy - h * 0.12); c.quadraticCurveTo(x, sy - h * 0.05, x - sw * 0.62, sy - h * 0.12); c.closePath(); c.fill();
        }
      }
    }
    function drawBareTree(c, x, baseY, h) {
      c.strokeStyle = "#5d4939"; c.lineCap = "round"; c.lineWidth = Math.max(2.2, h * 0.06);
      c.beginPath(); c.moveTo(x, baseY); c.lineTo(x, baseY - h * 0.55); c.stroke();
      c.lineWidth = Math.max(1.6, h * 0.042);
      [[-0.28, 0.72], [0.26, 0.68], [-0.16, 0.9], [0.18, 0.88]].forEach(function (b) {
        c.beginPath(); c.moveTo(x, baseY - h * b[1] * 0.62); c.lineTo(x + h * b[0] * 0.7, baseY - h * b[1]); c.stroke();
        c.beginPath(); c.moveTo(x + h * b[0] * 0.35, baseY - h * b[1] * 0.8); c.lineTo(x + h * b[0] * 1.0, baseY - h * b[1] * 1.06); c.stroke();
      });
      c.fillStyle = "rgba(255,255,255,.85)";
      [[-0.22, 0.74], [0.2, 0.7], [0.14, 0.9]].forEach(function (b) { c.beginPath(); c.arc(x + h * b[0] * 0.7, baseY - h * b[1], Math.max(1.5, h * 0.03), 0, 6.283); c.fill(); });
    }
    function roundTree(c, x, baseY, h, crownCol, P, dotCol) {
      var tr = Math.max(2.5, h * 0.06);
      c.fillStyle = P.dark ? "#0c1a2e" : "#6b4a2f";
      c.fillRect(x - tr / 2, baseY - h * 0.38, tr, h * 0.38);
      var cy = baseY - h * 0.62, rr = h * 0.33;
      c.fillStyle = crownCol;
      c.beginPath(); c.arc(x - rr * 0.42, cy + rr * 0.18, rr * 0.72, 0, 6.283); c.arc(x + rr * 0.42, cy + rr * 0.15, rr * 0.74, 0, 6.283); c.arc(x, cy - rr * 0.25, rr * 0.8, 0, 6.283); c.fill();
      if (dotCol) {
        c.fillStyle = dotCol;
        for (var i = 0; i < 18; i++) {
          var a = i * 2.4, rad = rr * (0.22 + 0.6 * (((i * 37) % 100) / 100));
          c.beginPath(); c.arc(x + Math.cos(a) * rad * 1.2, cy + Math.sin(a) * rad * 0.85 - rr * 0.15, Math.max(1.2, rr * 0.11), 0, 6.283); c.fill();
        }
      }
      if (P.dark && season === "winter") {
        c.fillStyle = "rgba(255,255,255,.78)";
        c.beginPath(); c.ellipse(x, cy - rr * 0.7, rr * 0.45, rr * 0.16, 0, 0, 6.283); c.fill();
      }
    }
    function villageTree(c, x, baseY, h, P) {
      if (season === "winter") {
        var col = P.dark ? "#12303a" : "#2d6b57";
        drawFir(c, x, baseY, h, col, true);
      } else if (season === "spring") roundTree(c, x, baseY, h, "#7fc66b", P, "#ffc0d8");
      else if (season === "summer") roundTree(c, x, baseY, h, "#3f9e4b", P, "#8fd46a");
      else roundTree(c, x, baseY, h, "#e07b2e", P, "#ffd35e");
    }
    function drawWindow(c, x, y, w0, h0, lit, P, frame) {
      if (frame) { c.fillStyle = P.dark ? "#202b46" : "#ead9c2"; c.fillRect(x - w0 * 0.15, y - h0 * 0.13, w0 * 1.30, h0 * 1.26); }
      if (lit) {
        c.save(); c.shadowColor = "rgba(255,206,105,.95)"; c.shadowBlur = Math.max(6, w0 * 0.7);
        c.fillStyle = season === "winter" ? "#ffd873" : "#ffe08a";
        c.fillRect(x, y, w0, h0);
        c.restore();
      } else {
        c.fillStyle = P.dark ? "#18243d" : "#9fc0de";
        c.fillRect(x, y, w0, h0);
        if (!P.dark) { c.fillStyle = "rgba(255,255,255,.4)"; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w0 * 0.62, y); c.lineTo(x, y + h0 * 0.72); c.closePath(); c.fill(); }
      }
      c.strokeStyle = P.dark ? "#0c1526" : "#6e4f36"; c.lineWidth = Math.max(1, w0 * 0.1);
      c.beginPath(); c.moveTo(x + w0 / 2, y); c.lineTo(x + w0 / 2, y + h0); c.moveTo(x, y + h0 / 2); c.lineTo(x + w0, y + h0 / 2); c.stroke();
    }
    function drawIzba(c, x, baseY, w0, h0, P, roofSnow) {
      var wall = P.dark ? P.wall : (season === "winter" ? "#c29a76" : "#c49a72");
      var roof = roofSnow ? (P.dark ? "#b9c6dd" : "#f3f7fc") : (P.dark ? P.roof : "#8a5238");
      c.fillStyle = wall; c.fillRect(x, baseY - h0, w0, h0);
      // брёвна сруба
      c.strokeStyle = P.dark ? "rgba(0,0,0,.25)" : "rgba(90,55,25,.28)"; c.lineWidth = 1;
      for (var ly = baseY - h0 + h0 * 0.2; ly < baseY - 1; ly += Math.max(3, h0 * 0.17)) { c.beginPath(); c.moveTo(x, ly); c.lineTo(x + w0, ly); c.stroke(); }
      // двускатная крыша
      var roofH = h0 * 0.62, ov = w0 * 0.09;
      c.fillStyle = roof;
      c.beginPath(); c.moveTo(x - ov, baseY - h0); c.lineTo(x + w0 / 2, baseY - h0 - roofH); c.lineTo(x + w0 + ov, baseY - h0); c.closePath(); c.fill();
      // труба
      c.fillStyle = wall; c.fillRect(x + w0 * 0.67, baseY - h0 - roofH * 0.72, w0 * 0.12, roofH * 0.6);
      if (roofSnow) { c.fillStyle = P.dark ? "#e6eefb" : "#ffffff"; c.fillRect(x + w0 * 0.65, baseY - h0 - roofH * 0.8, w0 * 0.16, roofH * 0.12); }
      // окна
      var wins = [[x + w0 * 0.14, baseY - h0 * 0.7, w0 * 0.26, h0 * 0.36], [x + w0 * 0.6, baseY - h0 * 0.7, w0 * 0.26, h0 * 0.36]];
      var anyLit = false;
      wins.forEach(function (wn, k) {
        var lit = Math.random() < LIT_P;
        if (lit) anyLit = true;
        drawWindow(c, wn[0], wn[1], wn[2], wn[3], lit, P, true);
      });
      if (!anyLit && LIT_P > 0.4 && Math.random() < 0.85) {   // вечером в каждой избе горит хотя бы одно окно
        drawWindow(c, wins[0][0], wins[0][1], wins[0][2], wins[0][3], true, P, true);
      }
      var aw = w0 * 0.17, ah = aw * 0.95;
      drawWindow(c, x + w0 / 2 - aw / 2, baseY - h0 - roofH * 0.5, aw, ah, Math.random() < LIT_P * 0.8, P, false);
      // дверь
      c.fillStyle = P.dark ? "#0b1526" : "#6b452c";
      c.fillRect(x + w0 * 0.44, baseY - h0 * 0.4, w0 * 0.13, h0 * 0.4);
    }
    function drawFence(c, x, baseY, len, h, P) {
      var post = Math.max(3, h * 0.12), step = post * 2.6;
      c.fillStyle = P.dark ? "#141f36" : "#9b7a56";
      for (var px = x; px <= x + len; px += step) c.fillRect(px, baseY - h, post, h);
      c.fillRect(x - post * 0.2, baseY - h * 0.72, len + post * 1.2, Math.max(2, post * 0.45));
      c.fillRect(x - post * 0.2, baseY - h * 0.38, len + post * 1.2, Math.max(2, post * 0.45));
      if (season === "winter" && P.dark) { c.fillStyle = "rgba(255,255,255,.75)"; c.fillRect(x - post * 0.2, baseY - h * 0.78, len + post * 1.2, Math.max(1.5, post * 0.2)); }
    }
    function drawVillage(c, P, gc, gTop) {
      var base = gTop + 6;
      var vW = W * 0.44, s = clamp(vW / 300, 0.5, 1.28);
      var x = W * 0.02 + 6 * s;
      villageTree(c, x + 8 * s, base, gh * 0.92 * Math.min(1, s + 0.15), P);
      if (season === "winter") drawBareTree(c, x + 25 * s, base, gh * 0.62, P);
      x += 32 * s;
      // изба 1
      var w1 = 64 * s, h1 = 37 * s;
      drawIzba(c, x, base, w1, h1, P, season === "winter");
      x += w1 + 9 * s;
      // забор
      var fl = 16 * s; drawFence(c, x, base, fl, 15 * s, P);
      x += fl + 9 * s;
      // изба 2 (поменьше)
      var w2 = 48 * s, h2 = 29 * s;
      drawIzba(c, x, base, w2, h2, P, season === "winter");
      x += w2 + 8 * s;
      // дерево и третья избушка, если есть место
      var xLimit = W * 0.47;
      if (x + 20 * s < xLimit) {
        villageTree(c, x + 10 * s, base, gh * 0.8, P);
        x += 24 * s;
      }
      if (x + 34 * s < xLimit) {
        var w3 = 36 * s, h3 = 23 * s;
        drawIzba(c, x, base, w3, h3, P, season === "winter");
        x += w3 + 6 * s;
        drawFence(c, x, base, Math.min(24 * s, Math.max(8, xLimit - x - 4)), 12 * s, P);
      }
      // дым из труб (статичный, лёгкий)
      if (season === "winter" || P.dark) {
        for (var k = 0; k < 2; k++) {
          c.fillStyle = P.dark ? "rgba(210,220,240,.14)" : "rgba(255,255,255,.4)";
          var sx = (k === 0 ? 0.02 + 6 / 300 + 32 / 300 + 0.67 : 0.02 + 6 / 300 + 32 / 300 + (64 + 9 + 16 + 9) / 300 + 0.67) * W;
          c.beginPath(); c.arc(sx + 6, gTop - gh * 0.95, 7, 0, 6.283); c.arc(sx + 12, gTop - gh * 1.08, 9, 0, 6.283); c.fill();
        }
      }
    }
    function drawBuilding(c, x, baseY, bw, hh, P, isTall, idx) {
      var wall = P.dark ? (idx % 2 ? P.wall : P.wall2) : P.cw[idx % P.cw.length];
      var top = baseY - hh;
      c.fillStyle = wall; c.fillRect(x, top, bw, hh);
      if (isTall) {
        c.fillStyle = wall; c.fillRect(x + bw * 0.22, top - gh * 0.14, bw * 0.56, gh * 0.14);
        c.beginPath(); c.moveTo(x + bw * 0.5 - 2, top - gh * 0.14); c.lineTo(x + bw * 0.5, top - gh * 0.36); c.lineTo(x + bw * 0.5 + 2, top - gh * 0.14); c.closePath(); c.fill();
        c.fillStyle = "#ff5a4a"; c.beginPath(); c.arc(x + bw * 0.5, top - gh * 0.36, Math.max(1.6, gh * 0.02), 0, 6.283); c.fill();
        c.fillStyle = P.dark ? P.roof : "#7286a0"; c.fillRect(x - 1, top - Math.max(3, gh * 0.035), bw + 2, Math.max(3, gh * 0.035));
      } else {
        c.fillStyle = P.dark ? P.roof : "#7286a0"; c.fillRect(x - 1, top - Math.max(2.5, gh * 0.035), bw + 2, Math.max(2.5, gh * 0.035));
        if (idx % 3 === 0) { c.fillStyle = wall; c.fillRect(x + bw * 0.62, top - gh * 0.12, bw * 0.16, gh * 0.09); }
        if (idx % 4 === 1) { c.strokeStyle = P.dark ? "#26324e" : "#5e7390"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + bw * 0.3, top - gh * 0.03); c.lineTo(x + bw * 0.3, top - gh * 0.2); c.stroke(); }
      }
      var cols = Math.max(2, Math.round(bw / (gh * 0.115)));
      var cellW = bw / cols, ww = cellW * 0.46, wh = gh * 0.075, stepY = gh * 0.135;
      var rows = Math.floor((hh - gh * 0.1) / stepY);
      for (var r = 0; r < rows; r++) {
        for (var j = 0; j < cols; j++) {
          var wx = x + j * cellW + (cellW - ww) / 2, wy = top + gh * 0.075 + r * stepY;
          if (Math.random() < LIT_P) {
            c.save(); c.shadowColor = "rgba(255,205,105,.9)"; c.shadowBlur = Math.max(3, ww * 0.55);
            c.fillStyle = (idx + r + j) % 3 === 0 ? "#ffe7a3" : "#ffd56b";
            c.fillRect(wx, wy, ww, wh);
            c.restore();
          } else {
            c.fillStyle = P.dark ? ((idx + j) % 2 ? "#0b152a" : "#111e36") : "#a8c4df";
            c.fillRect(wx, wy, ww, wh);
            if (!P.dark) { c.fillStyle = "rgba(255,255,255,.42)"; c.fillRect(wx, wy, ww * 0.45, wh * 0.45); }
          }
        }
      }
    }
    function drawCity(c, P, gTop) {
      var right = W * 0.988, left = W * 0.585;
      var cw = right - left;
      var n = clamp(Math.round(cw / (gh * 0.44)), 4, 13);
      var bw = cw / n;
      var tallIdx = Math.max(1, n - 2);
      // парк у города (слева от домов)
      var parkX = left + Math.min(10, bw * 0.25);
      if (left - W * 0.46 > 8) {
        if (season === "winter") drawFir(c, parkX, gTop + 8, gh * 0.6, P.dark ? "#12303a" : "#2d6b57", true);
        else villageTree(c, parkX, gTop + 8, gh * 0.6, P);
      }
      for (var i = n - 1; i >= 0; i--) {
        var x0 = left + i * bw;
        var isTall = (i === tallIdx);
        var hh = gh * (isTall ? 1.75 : rnd(0.5, 1.2));
        if (i === n - 1) hh = gh * 1.28;
        if (i === n - 3) hh = Math.max(hh, gh * 1.05);
        drawBuilding(c, x0, gTop + 5, bw + 1, hh, P, isTall, i);
      }
    }
    function drawGroundDetails(c, P, gc, gTop) {
      var i, x, y;
      if (season === "winter") {
        c.fillStyle = "rgba(255,255,255,.8)";
        for (i = 0; i < 9; i++) { x = rnd(0, W); var r = rnd(gh * 0.22, gh * 0.5); c.beginPath(); c.ellipse(x, gTop + gh - rnd(0, gh * 0.35), r, r * 0.2, 0, 0, 6.283); c.fill(); }
        c.fillStyle = P.dark ? "rgba(35,55,95,.45)" : "rgba(150,175,205,.32)";
        for (i = 0; i < 6; i++) { x = rnd(0, W); c.beginPath(); c.ellipse(x, gTop + gh * rnd(0.55, 0.95), rnd(18, 42), 4, 0, 0, 6.283); c.fill(); }
      } else if (season === "spring" || season === "summer") {
        var cols = season === "spring" ? ["#ffffff", "#ffe07a", "#ffc0d8", "#ff9ec4"] : ["#ffe066", "#ff8f6b", "#ffffff", "#ffb3d1"];
        for (i = 0; i < Math.round(W / 24); i++) {
          x = rnd(0, W); y = gTop + gh * rnd(0.3, 0.95);
          c.fillStyle = P.dark ? "rgba(230,240,255,.32)" : cols[(Math.random() * cols.length) | 0];
          c.beginPath(); c.arc(x, y, rnd(1.3, 2.4), 0, 6.283); c.fill();
        }
        c.strokeStyle = P.dark ? "rgba(18,45,38,.75)" : "rgba(40,110,52,.55)"; c.lineWidth = 1.4; c.lineCap = "round";
        for (i = 0; i < Math.round(W / 32); i++) { x = rnd(0, W); y = gTop + gh * rnd(0.38, 1.0); c.beginPath(); c.moveTo(x, y); c.lineTo(x + rnd(-3, 3), y - rnd(4, 9)); c.stroke(); }
      } else {
        var lcols = ["#d94c16", "#e8682f", "#e7b25a", "#c9431a", "#8c4a1f", "#f0b24a"];
        for (i = 0; i < Math.round(W / 20); i++) {
          x = rnd(0, W); y = gTop + gh * rnd(0.28, 0.98);
          c.save(); c.translate(x, y); c.rotate(rnd(0, 3.14)); c.globalAlpha = P.dark ? 0.55 : 0.9; c.fillStyle = lcols[(Math.random() * lcols.length) | 0];
          c.beginPath(); c.ellipse(0, 0, rnd(2.2, 4.4), rnd(1.2, 2.2), 0, 0, 6.283); c.fill(); c.restore();
        }
      }
    }

    function buildBg() {
      gh = clamp(H * 0.125, 82, 128);
      gTop = H - gh;
      bg.width = cv.width; bg.height = cv.height;
      bgx.setTransform(DPR, 0, 0, DPR, 0, 0);
      var P = pal(), gc = groundColors();
      var sky = P.sky;
      var g = bgx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, sky[0]); g.addColorStop(0.56, sky[1]); g.addColorStop(1, sky[2]);
      bgx.fillStyle = g; bgx.fillRect(0, 0, W, H);
      // звёзды рисуются в анимации (медленно мерцают) — см. drawStars
      // луна / солнце
      if (period === "night") drawMoonBg(W * 0.83, Math.max(50, H * 0.15), 24);
      else if (period === "evening") drawSunBg(W * 0.24, gTop - 18, 30, "#ffb661");
      else if (period === "morning") drawSunBg(W * 0.17, Math.max(60, H * 0.2), 27, "#ffe08a");
      else drawSunBg(W * 0.83, Math.max(60, H * 0.14), 32, "#ffe27a");

      // земля (нижняя полоса с лёгким холмом)
      var gg = bgx.createLinearGradient(0, gTop - 6, 0, H);
      gg.addColorStop(0, gc.a); gg.addColorStop(1, gc.b);
      bgx.fillStyle = gg;
      bgx.beginPath();
      bgx.moveTo(0, H); bgx.lineTo(0, gTop + 8);
      bgx.quadraticCurveTo(W * 0.25, gTop - 4, W * 0.5, gTop + 5);
      bgx.quadraticCurveTo(W * 0.75, gTop + 12, W, gTop);
      bgx.lineTo(W, H); bgx.closePath(); bgx.fill();

      // дальний план — мягкие холмы
      bgx.fillStyle = P.far;
      bgx.beginPath(); bgx.moveTo(0, gTop + 12);
      bgx.quadraticCurveTo(W * 0.16, gTop - gh * 0.42, W * 0.34, gTop + 6);
      bgx.quadraticCurveTo(W * 0.5, gTop - gh * 0.16, W * 0.66, gTop + 9);
      bgx.quadraticCurveTo(W * 0.8, gTop - gh * 0.3, W, gTop + 6);
      bgx.lineTo(W, gTop + 22); bgx.lineTo(0, gTop + 22); bgx.closePath(); bgx.fill();
      if (season === "winter" && period !== "day" && period !== "morning") {
        // снежные шапки на дальних холмах
        bgx.fillStyle = "rgba(220,235,255,.22)";
        bgx.beginPath(); bgx.moveTo(0, gTop + 12); bgx.quadraticCurveTo(W * 0.16, gTop - gh * 0.42, W * 0.34, gTop + 6); bgx.quadraticCurveTo(W * 0.16, gTop - gh * 0.3, 0, gTop + 18); bgx.closePath(); bgx.fill();
      }

      drawVillage(bgx, P, gc, gTop);
      drawCity(bgx, P, gTop);
      drawGroundDetails(bgx, P, gc, gTop);
    }

    function build() {
      parts = [];
      // звёзды (мерцают ночью и вечером), метеоры раз в ~20 с, самолёт раз в ~3 мин
      stars = [];
      if (period === "night" || period === "evening") {
        var ns = Math.round(W * H / (period === "night" ? 7500 : 24000));
        for (var si = 0; si < ns; si++) stars.push({ x: Math.random() * W, y: Math.random() * H * 0.72, r: Math.random() * 1.35 + 0.35, a: (period === "night" ? 0.95 : 0.5) * (0.35 + Math.random() * 0.65), ph: rnd(0, 6.28), sp: rnd(0.35, 0.95), big: Math.random() < 0.07 });
      }
      meteors = []; skyPlanes = []; mini = null; keys = {};
      nextMeteor = rnd(4, 9);
      nextSkyPlane = rnd(8, 16);
      var i, n;
      if (season === "winter") {
        n = Math.round(Math.min(120, Math.max(48, W * H / 14000)));
        for (i = 0; i < n; i++) {
          var cr = Math.random() < 0.16;
          parts.push({ k: cr ? "crystal" : "flake", x: rnd(0, W), y: rnd(0, H), r: cr ? rnd(5, 11) : rnd(1.4, 4), vy: rnd(16, 50), ph: rnd(0, 6.28), sw: rnd(8, 28), rot: rnd(0, 6.28), vr: rnd(-0.6, 0.6), a: rnd(0.5, 0.95) });
        }
      } else if (season === "spring") {
        n = Math.round(Math.min(70, Math.max(28, W * H / 24000)));
        for (i = 0; i < n; i++) parts.push({ k: "petal", x: rnd(0, W), y: rnd(0, H), r: rnd(4, 9.5), vy: rnd(22, 52), ph: rnd(0, 6.28), sw: rnd(14, 40), rot: rnd(0, 6.28), vr: rnd(-1.4, 1.4), col: randColor(["#ffc2d1", "#ffb0c4", "#ffe0ea", "#fff3f7", "#f7c9d9"]), a: rnd(0.6, 0.92) });
        if (period !== "night") {
          parts.push({ k: "bfly", x: W * 0.2, y: H * 0.62, s: 9, ph: 0.3, ax: W * 0.26, ay: H * 0.08, sp: 0.55, col: "#f39ab8" });
          parts.push({ k: "bfly", x: W * 0.7, y: H * 0.72, s: 8, ph: 2.1, ax: W * 0.22, ay: H * 0.06, sp: 0.42, col: "#ffc857" });
          parts.push({ k: "bfly", x: W * 0.45, y: H * 0.3, s: 7, ph: 4.0, ax: W * 0.18, ay: H * 0.09, sp: 0.33, col: "#ffffff" });
        }
      } else if (season === "summer") {
        n = Math.round(Math.min(34, Math.max(14, W * H / 42000)));
        for (i = 0; i < n; i++) parts.push({ k: "leaf", x: rnd(0, W), y: rnd(0, H), r: rnd(7, 15), vy: rnd(18, 46), ph: rnd(0, 6.28), sw: rnd(20, 55), rot: rnd(0, 6.28), vr: rnd(-1.1, 1.1), flipPh: rnd(0, 6.28), col: randColor(["#2e8b3d", "#3fa34d", "#5db85a", "#7cc95b", "#2f7d4f", "#98d46b"]), a: rnd(0.55, 0.9) });
        if (period !== "night") {
          for (i = 0; i < 3; i++) parts.push({ k: "bfly", x: W * (0.25 + i * 0.25), y: H * (0.55 + i * 0.08), s: 8 + (i % 2), ph: i * 1.9 + 0.5, ax: W * 0.22, ay: H * 0.08, sp: 0.42 + i * 0.07, col: ["#ffd23f", "#ff9f43", "#fff3b0"][i] });
        }
        for (i = 0; i < 40; i++) parts.push({ k: "grass", x: rnd(-10, W + 10), h: rnd(12, 40), ph: rnd(0, 6.28), w: rnd(2.2, 4), col: randColor(period === "night" ? ["#1f4a35", "#275a40", "#1a3f2e"] : ["#2f8f3a", "#3fa34d", "#58b857", "#2b7a3d"]), a: rnd(0.5, 0.85) });
      } else {
        n = Math.round(Math.min(60, Math.max(28, W * H / 19000)));
        for (i = 0; i < n; i++) {
          var big = Math.random() < 0.3;
          parts.push({ k: "leaf", x: rnd(0, W), y: rnd(0, H), r: big ? rnd(12, 19) : rnd(6, 11), vy: big ? rnd(46, 82) : rnd(26, 52), ph: rnd(0, 6.28), sw: rnd(26, 64), rot: rnd(0, 6.28), vr: rnd(-1.8, 1.8), flipPh: rnd(0, 6.28), col: randColor(["#d94c16", "#e8682f", "#c9431a", "#e7b25a", "#f0b24a", "#b5651d", "#8c4a1f", "#f4cf8a"]), a: rnd(0.7, 0.95) });
        }
      }
      // ночью весной/летом вместо бабочек — светлячки
      if (period === "night" && (season === "spring" || season === "summer")) {
        for (i = 0; i < 9; i++) parts.push({ k: "firefly", x: rnd(W * 0.08, W * 0.92), y: rnd(H * 0.42, H * 0.86), ph: rnd(0, 6.28), sp: rnd(0.35, 0.75), ax: rnd(22, 70), ay: rnd(10, 34), r: rnd(1.6, 2.6) });
      }
    }
    function resize() {
      W = ls.clientWidth || window.innerWidth; H = ls.clientHeight || window.innerHeight;
      DPR = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      cv.style.width = W + "px"; cv.style.height = H + "px";
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      buildBg();
      build();
    }

    function drawLeaf(c, x, y, s, rot, col, flip, a) {
      c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate(rot); c.scale(Math.max(0.18, Math.abs(flip)) * (flip < 0 ? -1 : 1), 1);
      c.fillStyle = col;
      c.beginPath(); c.moveTo(0, -s); c.quadraticCurveTo(s * 0.9, -s * 0.25, 0, s); c.quadraticCurveTo(-s * 0.9, -s * 0.25, 0, -s); c.fill();
      c.strokeStyle = "rgba(60,30,10,.28)"; c.lineWidth = Math.max(0.7, s * 0.1);
      c.beginPath(); c.moveTo(0, -s * 0.8); c.lineTo(0, s * 0.85); c.stroke();
      c.restore();
    }
    function drawButterfly(c, x, y, s, col, flap, rot) {
      c.save(); c.globalAlpha = 0.9; c.translate(x, y); c.rotate(rot);
      var f = 0.25 + 0.75 * Math.abs(Math.sin(flap));
      c.fillStyle = col;
      for (var sgn = -1; sgn <= 1; sgn += 2) {
        c.save(); c.scale(sgn * f, 1);
        c.beginPath(); c.ellipse(s * 0.85, -s * 0.35, s * 0.85, s * 0.62, 0.35, 0, 6.283); c.fill();
        c.beginPath(); c.ellipse(s * 0.62, s * 0.5, s * 0.55, s * 0.45, -0.4, 0, 6.283); c.fill();
        c.restore();
      }
      c.fillStyle = "rgba(60,40,30,.75)"; c.beginPath(); c.ellipse(0, 0, s * 0.13, s * 0.75, 0, 0, 6.283); c.fill();
      c.restore();
    }

    // ---------- звёзды медленно мерцают ночью и вечером
    function drawStars(t) {
      if (!stars.length) return;
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
        ctx.globalAlpha = s.a * tw;
        ctx.fillStyle = "#fdfdff";
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
        if (s.big && tw > 0.55) {
          ctx.globalAlpha = s.a * (tw - 0.45) * 0.9;
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1;
          var L = s.r * 4.5 * (tw - 0.3);
          ctx.beginPath(); ctx.moveTo(s.x - L, s.y); ctx.lineTo(s.x + L, s.y); ctx.moveTo(s.x, s.y - L); ctx.lineTo(s.x, s.y + L); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    // ---------- падающие «камни с космоса» (метеоры): раз в ~20 секунд, ночью и вечером
    function spawnMeteor() {
      var fromLeft = Math.random() < 0.5;
      var sx = fromLeft ? rnd(W * 0.08, W * 0.45) : rnd(W * 0.55, W * 0.92);
      var sy = rnd(H * 0.02, H * 0.2);
      var dir = fromLeft ? 1 : -1;
      var sp = rnd(560, 820);
      var ang = rnd(0.5, 0.9);
      meteors.push({ x: sx, y: sy, vx: dir * sp * Math.cos(ang), vy: sp * Math.sin(ang), life: 0, max: rnd(0.75, 1.05), trail: [], hue: Math.random() < 0.5 ? "255,236,170" : "200,225,255" });
    }
    function updateMeteors(t, dt) {
      if (!(period === "night" || period === "evening")) return;
      nextMeteor -= dt;
      if (nextMeteor <= 0) { spawnMeteor(); nextMeteor = rnd(17, 23); }
      for (var i = meteors.length - 1; i >= 0; i--) {
        var m = meteors[i];
        m.life += dt;
        if (m.life > m.max) { meteors.splice(i, 1); continue; }
        m.x += m.vx * dt; m.y += m.vy * dt;
        m.trail.push({ x: m.x, y: m.y });
        if (m.trail.length > 22) m.trail.shift();
      }
    }
    function drawMeteors() {
      for (var i = 0; i < meteors.length; i++) {
        var m = meteors[i], n = m.trail.length, k = 1 - m.life / m.max;
        for (var j = 1; j < n; j++) {
          var p0 = m.trail[j - 1], p1 = m.trail[j];
          var f = j / n;
          ctx.strokeStyle = "rgba(" + m.hue + "," + (0.55 * f * k) + ")";
          ctx.lineWidth = Math.max(0.6, 3.6 * f);
          ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        }
        var g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 16);
        g.addColorStop(0, "rgba(255,255,255," + (0.95 * k) + ")"); g.addColorStop(0.3, "rgba(" + m.hue + "," + (0.85 * k) + ")"); g.addColorStop(1, "rgba(" + m.hue + ",0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, 16, 0, 6.283); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255," + k + ")"; ctx.beginPath(); ctx.arc(m.x, m.y, 2.2, 0, 6.283); ctx.fill();
      }
    }
    // ---------- самолёты: обычный рейс слева направо раз в ~3 минуты; в игре — истребитель игрока
    // вид сбоку, детальный: градиенты, кабина, винт, звезда, киль, выхлоп
    function drawStar5(c, cx, cy, r, fill, stroke) {
      c.beginPath();
      for (var i = 0; i < 10; i++) {
        var rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5;
        if (i === 0) c.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      c.closePath();
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1.2; c.stroke(); }
    }
    function drawSidePlane(c, x, y, sc, face, pal, t) {
      // face = 1 — нос вправо, face = -1 — нос влево (враги)
      c.save(); c.translate(x, y); c.scale(face * sc, sc);
      c.lineCap = "round";
      // след / выхлоп
      c.strokeStyle = "rgba(255,255,255,.18)"; c.lineWidth = 3.5;
      c.beginPath(); c.moveTo(-50, 2); c.lineTo(-128, 7); c.stroke();
      // дальнее крыло
      c.fillStyle = pal.wing2;
      c.beginPath(); c.moveTo(-4, -2); c.lineTo(-26, -15); c.lineTo(-10, -16); c.lineTo(12, -2); c.closePath(); c.fill();
      // фюзеляж с градиентом
      var g = c.createLinearGradient(0, -14, 0, 12);
      g.addColorStop(0, pal.top); g.addColorStop(0.45, pal.body); g.addColorStop(1, pal.belly);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-46, -2);
      c.quadraticCurveTo(-42, -12, -22, -13);
      c.lineTo(26, -12);
      c.quadraticCurveTo(48, -10, 58, 0);
      c.quadraticCurveTo(45, 10, 24, 11);
      c.lineTo(-20, 10);
      c.quadraticCurveTo(-42, 9, -46, -2);
      c.closePath(); c.fill();
      // брюхо-полоса
      c.fillStyle = pal.stripe;
      c.beginPath(); c.moveTo(-36, 6); c.lineTo(36, 5); c.quadraticCurveTo(24, 11, 10, 11); c.lineTo(-20, 10); c.closePath(); c.fill();
      // киль с цветной полосой
      c.fillStyle = pal.body;
      c.beginPath(); c.moveTo(-46, -2); c.lineTo(-64, -30); c.lineTo(-49, -27); c.lineTo(-31, -9); c.closePath(); c.fill();
      c.fillStyle = pal.accent;
      c.beginPath(); c.moveTo(-55, -17); c.lineTo(-64, -30); c.lineTo(-55, -28); c.lineTo(-47, -15); c.closePath(); c.fill();
      // горизонтальный стабилизатор
      c.fillStyle = pal.wing;
      c.beginPath(); c.moveTo(-42, 0); c.lineTo(-70, 3); c.lineTo(-66, 9); c.lineTo(-36, 6); c.closePath(); c.fill();
      // основное крыло
      c.fillStyle = pal.wing;
      c.beginPath(); c.moveTo(8, -3); c.lineTo(-24, 24); c.lineTo(-8, 26); c.lineTo(24, 0); c.closePath(); c.fill();
      c.fillStyle = pal.accent;
      c.beginPath(); c.moveTo(-24, 24); c.lineTo(-8, 26); c.lineTo(-14, 25); c.lineTo(-27, 23.3); c.closePath(); c.fill();
      // кабина
      c.fillStyle = pal.glass;
      c.beginPath(); c.moveTo(14, -11.5); c.quadraticCurveTo(29, -11.5, 40, -4.5); c.quadraticCurveTo(27, -5, 14, -6); c.closePath(); c.fill();
      c.fillStyle = "rgba(255,255,255,.55)";
      c.beginPath(); c.moveTo(18, -10.3); c.quadraticCurveTo(28, -10, 34.5, -6.2); c.quadraticCurveTo(26, -6.8, 18, -7.5); c.closePath(); c.fill();
      // звезда на фюзеляже
      drawStar5(c, -10, -2.5, 8, pal.starFill, pal.starEdge);
      // винт (вращается)
      var ph = (t || 0) * 55 + x * 0.03;
      c.fillStyle = "rgba(255,255,255," + (0.22 + 0.12 * Math.abs(Math.sin(ph))) + ")";
      c.beginPath(); c.ellipse(60, 0, 4.8, 24, 0, 0, 6.283); c.fill();
      c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(55, 0); c.lineTo(66, 0); c.stroke();
      c.fillStyle = pal.accent;
      c.beginPath(); c.arc(55, 0, 4.4, 0, 6.283); c.fill();
      c.restore();
    }
    var PAL_PLAYER = { top: "#ffffff", body: "#e9eff8", belly: "#b7c6da", stripe: "#0f8a8f", wing: "#d6e0ee", wing2: "#aabace", accent: "#d94c16", glass: "#7fd0f2", starFill: "#d94c16", starEdge: "#fff3e0" };
    var PAL_ENEMY = { top: "#c96d77", body: "#9c3b48", belly: "#6c2332", stripe: "#38131f", wing: "#8a3040", wing2: "#67212f", accent: "#ffb199", glass: "#e8a0a0", starFill: "#ffe27a", starEdge: "#38131f" };
    var PAL_ENEMY2 = { top: "#8f99ad", body: "#57617a", belly: "#373f53", stripe: "#1f2538", wing: "#4c556c", wing2: "#373f57", accent: "#ff6b57", glass: "#ffd0c0", starFill: "#ff5a4a", starEdge: "#222a3e" };
    var PAL_SKY = { top: "#ffffff", body: "#e9eef6", belly: "#bcc8da", stripe: "#c3cede", wing: "#d2dbe8", wing2: "#a6b3c7", accent: "#0f8a8f", glass: "#8ec9f0", starFill: "#0f8a8f", starEdge: "#ffffff" };

    function spawnSkyPlane() {
      skyPlanes.push({ x: -90, y: rnd(Math.max(80, H * 0.13), Math.max(120, gTop - gh * 1.15)), vx: rnd(120, 165), vy: rnd(-5, 5), sc: rnd(1.0, 1.3), ph: rnd(0, 6.28) });
    }
    function updateSkyPlanes(t, dt) {
      if (mini) return;
      nextSkyPlane -= dt;
      if (nextSkyPlane <= 0) { spawnSkyPlane(); nextSkyPlane = 180 + rnd(-8, 8); }
      for (var i = skyPlanes.length - 1; i >= 0; i--) {
        var p = skyPlanes[i];
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.x > W + 110) skyPlanes.splice(i, 1);
      }
    }
    function drawSkyPlanes(t) {
      for (var i = 0; i < skyPlanes.length; i++) {
        var p = skyPlanes[i];
        drawSidePlane(ctx, p.x, p.y, p.sc, 1, PAL_SKY, t);
        if (Math.sin(t * 6 + p.ph) > 0.2) { ctx.fillStyle = "#ff5a4a"; ctx.beginPath(); ctx.arc(p.x - 54 * p.sc, p.y - 20 * p.sc, 2.4 * p.sc, 0, 6.283); ctx.fill(); }
      }
    }

    // ---------- мини-игра «Самолёт»: >36 пробелов в поле пароля — вылетает истребитель слева;
    // стрелки — управление, Пробел — пулемёт + ракета (одна в воздухе), Alt — парашютист, Esc — выйти
    // окно входа («квадрат с паролем») плавно скрывается/возвращается (CSS-переход .45s)
    function setCardHidden(hidden) {
      var card = document.querySelector(".lock-card"); if (!card) return;
      card.classList.toggle("lock-card-hidden", !!hidden);
      if (hidden) {
        try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
      }
    }
    function startGame() {
      skyPlanes = []; keys = {};
      try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e0) {}
      setCardHidden(true);   // плавно убираем окно входа, чтобы не мешало играть
      mini = { x: -56, y: Math.max(120, H * 0.38), lives: 3, inv: 1.3, fire: 0.12, nextEnemy: 1.8, score: 0, bullets: [], ebullets: [], enemies: [], booms: [], paras: [], rocket: null, rockets: 0, aa: null, aaNext: 5.0, over: false, t: 0, entered: false };
    }
    function boom(x, y, col, size) { mini.booms.push({ x: x, y: y, r: 4, max: size || 34, life: 0, dur: size > 55 ? 0.6 : 0.42, col: col || "255,196,90" }); }
    function hitPlayer() {
      var m = mini; m.lives--; m.inv = 1.6;
      boom(m.x, m.y, "120,190,255", 34);
      if (m.lives <= 0) { m.over = true; boom(m.x, m.y, "255,120,80", 70); setCardHidden(false); }   // самолёт сбит — окно входа плавно возвращается
    }
    // ракета: одна в воздухе; сначала падает вниз из-под самолёта, потом зажигается и летит в цель
    function launchRocket() {
      if (!mini || mini.over || mini.rocket || mini.x < -20) return;
      mini.rockets = (mini.rockets || 0) + 1;
      mini.rocket = { x: mini.x + 2, y: mini.y + 16, vx: 40, vy: 140, phase: "drop", pt: 0, ang: Math.PI / 2, trail: [] };
      boom(mini.x + 2, mini.y + 20, "255,220,150", 10);
    }
    function explodeRocket(x, y) {
      var m = mini; m.rocket = null;
      boom(x, y, "255,170,80", 82); boom(x, y, "255,235,170", 48);
      for (var k = m.enemies.length - 1; k >= 0; k--) { var e = m.enemies[k]; if (Math.hypot(e.x - x, e.y - y) < 92) { boom(e.x, e.y, "255,150,70", 42); m.enemies.splice(k, 1); m.score++; } }
      if (m.aa && Math.hypot(m.aa.x - x, (m.aa.y - 16) - y) < 110) damageAA(5);
      // осколки задевают и вражеские пули рядом
      for (var q = m.ebullets.length - 1; q >= 0; q--) { if (Math.hypot(m.ebullets[q].x - x, m.ebullets[q].y - y) < 70) m.ebullets.splice(q, 1); }
    }
    function updateRocket(t, dt) {
      var m = mini; var r = m.rocket; if (!r) return;
      if (r.phase === "drop") {
        r.pt += dt; r.vy += 700 * dt; r.vx += 25 * dt;
        r.x += r.vx * dt; r.y += r.vy * dt;
        r.ang = Math.atan2(r.vy, r.vx);
        r.trail.push({ x: r.x, y: r.y, a: 0.25 }); if (r.trail.length > 26) r.trail.shift();
        if (r.pt > 0.30) { r.phase = "fly"; r.pt = 0; r.vx = 150; r.vy = 80; }
        return;
      }
      // цель: ближайший враг впереди или ПВО внизу
      var tx = W + 240, ty = r.y, hasT = false, best = 1e9;
      for (var i = 0; i < m.enemies.length; i++) { var e = m.enemies[i]; var dx = e.x - r.x; if (dx > -20 && dx < best) { best = dx; tx = e.x; ty = e.y; hasT = true; } }
      if (m.aa && (m.aa.x - r.x) > -20) { var d2 = Math.abs(m.aa.x - r.x) + 120; if (!hasT || d2 < best + 80) { tx = m.aa.x; ty = m.aa.y - 16; hasT = true; } }
      var spd = Math.min(820, 210 + r.pt * 1500);
      r.pt += dt;
      var desired = Math.atan2(ty - r.y, tx - r.x);
      var da = desired - r.ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      r.ang += Math.max(-4.8 * dt, Math.min(4.8 * dt, da));
      r.x += Math.cos(r.ang) * spd * dt; r.y += Math.sin(r.ang) * spd * dt;
      for (var q = 0; q < r.trail.length; q++) r.trail[q].a *= 0.94;
      r.trail.push({ x: r.x, y: r.y, a: 1 }); if (r.trail.length > 30) r.trail.shift();
      var hit = false;
      for (var k = m.enemies.length - 1; k >= 0; k--) { var en = m.enemies[k]; if (Math.hypot(en.x - r.x, en.y - r.y) < 32 + 20 * en.sc) { explodeRocket(r.x, r.y); hit = true; break; } }
      if (!hit && m.aa && Math.abs(r.x - m.aa.x) < 62 && Math.abs(r.y - (m.aa.y - 16)) < 40) { explodeRocket(r.x, r.y); hit = true; }
      if (!hit && (r.x > W + 80 || r.x < -80 || r.y > H + 80 || r.y < -80)) m.rocket = null;
    }
    // парашютист: Alt — выпрыгивает из самолёта; если его подбили, он не исчезает, а падает вниз
    function dropParatrooper() {
      if (!mini || mini.over) return;
      if (mini.paras.length >= 3) return;
      mini.paras.push({ x: mini.x - 30, y: mini.y + 20, vy: 44, vx: 14, state: "chute", ph: rnd(0, 6.28), rot: 0 });
    }
    // ПВО: машинка выезжает из-за города справа, останавливается и стреляет по нашему самолёту
    function spawnAA() {
      var m = mini, sc = Math.max(0.85, Math.min(1.2, W / 1250));
      m.aa = { x: W + 100, tx: W * 0.78, y: gTop + gh * 0.64, hp: 7, state: "drive", fireCd: 1.4, sc: sc, wheel: 0 };
    }
    function damageAA(d) {
      var m = mini, aa = m.aa; if (!aa) return;
      aa.hp -= d;
      if (aa.hp <= 0) { boom(aa.x, aa.y - 18, "255,150,60", 72); boom(aa.x, aa.y - 18, "255,230,160", 44); m.score += 2; m.aa = null; m.aaNext = 9 + rnd(0, 4); }
    }
    function updateGame(t, dt) {
      if (!mini) return;
      var m = mini; m.t += dt;
      if (!m.over) {
        // стрелки: вверх/вниз — высота, влево/вправо — скорость (истребитель сам летит слева направо)
        var vy = 0; if (keys.ArrowUp) vy -= 330; if (keys.ArrowDown) vy += 330;
        var sp = m.entered ? 175 : 260; if (keys.ArrowRight) sp += 175; if (keys.ArrowLeft) sp -= 190;
        m.y += vy * dt; m.x += sp * dt;
        m.y = Math.max(H * 0.06, Math.min(gTop - gh * 0.45, m.y));
        if (m.x > 0) m.entered = true;
        if (m.x > W * 0.74) { m.x = -56; m.entered = false; }
        m.inv -= dt;
        // пулемёт: с зажатым пробелом — очередью (как из пулемёта), без него — короткие очереди сами
        m.fire -= dt;
        if (m.fire <= 0) {
          var rapid = !!(keys.Space || keys[" "]);
          m.fire = rapid ? 0.075 : 0.30;
          if (m.x > -30) m.bullets.push({ x: m.x + 46, y: m.y - 4, vx: 900 });
        }
        // враги вылетают справа (пореже) и летят навстречу
        if (m.entered) m.nextEnemy -= dt;
        if (m.nextEnemy <= 0 && m.entered) {
          m.nextEnemy = Math.max(1.7, 3.0 - m.score * 0.05) + rnd(0, 0.8);
          m.enemies.push({ x: W + 50, y: rnd(Math.max(70, H * 0.1), Math.max(110, gTop - gh * 0.5)), vx: -rnd(135, 185), vy: rnd(-22, 22), hp: Math.random() < 0.2 ? 2 : 1, fireCd: rnd(0.7, 1.6), ph: rnd(0, 6.28), sc: rnd(1.05, 1.3), pal: Math.random() < 0.5 ? PAL_ENEMY : PAL_ENEMY2 });
        }
        // ПВО
        if (!m.aa) { m.aaNext -= dt; if (m.aaNext <= 0 && m.entered) spawnAA(); }
        else {
          var aa = m.aa;
          if (aa.state === "drive") { aa.x -= 110 * dt; aa.wheel += dt * 10; if (aa.x <= aa.tx) { aa.x = aa.tx; aa.state = "shoot"; } }
          else {
            aa.fireCd -= dt;
            if (aa.fireCd <= 0) {
              aa.fireCd = rnd(1.35, 1.95);
              var ax = aa.x, ay = aa.y - 30 * aa.sc;
              var dxa = m.x - ax, dya = m.y - ay, dla = Math.hypot(dxa, dya) || 1, asp = 310;
              m.ebullets.push({ x: ax + dxa / dla * 30, y: ay + dya / dla * 30, vx: dxa / dla * asp, vy: dya / dla * asp, aa: true });
              boom(ax, ay, "255,220,120", 14);
            }
          }
        }
      }
      updateRocket(t, dt);
      // пули игрока
      for (var i = m.bullets.length - 1; i >= 0; i--) {
        var b = m.bullets[i]; b.x += b.vx * dt;
        if (b.x > W + 20) { m.bullets.splice(i, 1); continue; }
        var hitB = false;
        if (m.aa && Math.abs(b.x - m.aa.x) < 46 * m.aa.sc && Math.abs(b.y - (m.aa.y - 16)) < 26) { m.bullets.splice(i, 1); damageAA(1); continue; }
        for (var j = m.enemies.length - 1; j >= 0; j--) {
          var e = m.enemies[j];
          if (Math.abs(b.x - e.x) < 34 * e.sc && Math.abs(b.y - e.y) < 18 * e.sc) {
            m.bullets.splice(i, 1); e.hp--;
            if (e.hp <= 0) { boom(e.x, e.y, "255,160,70", 42); m.enemies.splice(j, 1); m.score++; }
            else { boom(b.x, b.y, "255,225,150", 14); }
            break;
          }
        }
      }
      // враги
      for (var k = m.enemies.length - 1; k >= 0; k--) {
        var en = m.enemies[k];
        if (!m.over) {
          en.x += en.vx * dt; en.y += (en.vy + Math.sin(t * 1.9 + en.ph) * 26) * dt;
          en.y = Math.max(H * 0.07, Math.min(gTop - gh * 0.4, en.y));
          en.fireCd -= dt;
          if (en.fireCd <= 0 && en.x < W * 0.96 && en.x > m.x + 40) {
            en.fireCd = rnd(1.2, 2.2);
            var dx = m.x - en.x, dy = m.y - en.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
            m.ebullets.push({ x: en.x - 30, y: en.y, vx: dx / dl * 290, vy: dy / dl * 290 });
          }
        }
        if (en.x < -80) m.enemies.splice(k, 1);
      }
      // пули врагов и ПВО
      for (var q = m.ebullets.length - 1; q >= 0; q--) {
        var eb = m.ebullets[q]; eb.x += eb.vx * dt; eb.y += eb.vy * dt;
        if (eb.x < -30 || eb.x > W + 30 || eb.y < -30 || eb.y > H + 30) { m.ebullets.splice(q, 1); continue; }
        if (!m.over && m.inv <= 0 && Math.abs(eb.x - m.x) < 28 && Math.abs(eb.y - m.y) < 15) { m.ebullets.splice(q, 1); hitPlayer(); }
      }
      // парашютисты
      for (var pi = m.paras.length - 1; pi >= 0; pi--) {
        var pr = m.paras[pi];
        if (pr.state === "chute") { pr.y += pr.vy * dt; pr.x += (pr.vx + Math.sin(t * 1.2 + pr.ph) * 11) * dt; }
        else { pr.vy += 540 * dt; pr.y += pr.vy * dt; pr.x += pr.vx * 0.4 * dt; pr.rot += 2.8 * dt; }
        if (pr.state === "chute" && !m.over) {
          for (var pq = m.ebullets.length - 1; pq >= 0; pq--) {
            var peb = m.ebullets[pq];
            if (Math.hypot(peb.x - pr.x, peb.y - (pr.y - 14)) < 20) {
              m.ebullets.splice(pq, 1); pr.state = "fall"; pr.vy = 70; boom(pr.x, pr.y - 14, "255,200,150", 18); break;
            }
          }
        }
        if (pr.y > gTop + gh * 0.42) {
          if (pr.state === "chute") m.score += 1;
          boom(pr.x, gTop + gh * 0.42, "255,240,200", 14);
          m.paras.splice(pi, 1);
        }
      }
      // столкновение с врагом
      if (!m.over) for (var w = m.enemies.length - 1; w >= 0; w--) {
        var en2 = m.enemies[w];
        if (Math.abs(en2.x - m.x) < 38 && Math.abs(en2.y - m.y) < 20) {
          boom(en2.x, en2.y, "255,140,70", 38); m.enemies.splice(w, 1);
          if (m.inv <= 0) hitPlayer();
        }
      }
      // взрывы
      for (var z = m.booms.length - 1; z >= 0; z--) { var bo = m.booms[z]; bo.life += dt; bo.r = bo.max * Math.min(1, bo.life / bo.dur); if (bo.life >= bo.dur) m.booms.splice(z, 1); }
    }
    function drawAA(c, aa, t, m) {
      c.save(); c.translate(aa.x, aa.y);
      // тень
      c.fillStyle = "rgba(0,0,0,.28)"; c.beginPath(); c.ellipse(0, 6 * aa.sc, 50 * aa.sc, 8 * aa.sc, 0, 0, 6.283); c.fill();
      c.scale(aa.sc, aa.sc);
      // кузов (олив)
      var bg = c.createLinearGradient(0, -30, 0, 8); bg.addColorStop(0, "#86a26a"); bg.addColorStop(0.5, "#587449"); bg.addColorStop(1, "#3a5031");
      c.fillStyle = bg;
      c.beginPath(); c.moveTo(-46, -6); c.lineTo(-46, -20); c.lineTo(24, -20); c.lineTo(40, -30); c.lineTo(50, -30); c.lineTo(54, -12); c.lineTo(54, -6); c.closePath(); c.fill();
      // кабина
      c.fillStyle = "#b9d7e8"; c.beginPath(); c.moveTo(34, -27); c.lineTo(46, -27); c.lineTo(50, -16); c.lineTo(34, -16); c.closePath(); c.fill();
      c.fillStyle = "rgba(255,255,255,.5)"; c.beginPath(); c.moveTo(36, -26); c.lineTo(42, -26); c.lineTo(40, -17); c.lineTo(36, -17); c.closePath(); c.fill();
      // колёса
      [-30, -8, 32].forEach(function (wx) {
        c.fillStyle = "#1d2320"; c.beginPath(); c.arc(wx, -2, 9, 0, 6.283); c.fill();
        c.fillStyle = "#93a08f"; c.beginPath(); c.arc(wx, -2, 3.6, 0, 6.283); c.fill();
        c.strokeStyle = "#4a5648"; c.lineWidth = 1.3;
        c.beginPath(); c.moveTo(wx + Math.cos(aa.wheel) * 6.5, -2 + Math.sin(aa.wheel) * 6.5); c.lineTo(wx - Math.cos(aa.wheel) * 6.5, -2 - Math.sin(aa.wheel) * 6.5); c.stroke();
      });
      c.restore();
      // зенитная пушка (целится в самолёт)
      var bx = aa.x - 6 * aa.sc, by = aa.y - 30 * aa.sc;
      var g = Math.atan2(m.y - by, m.x - bx);
      c.save(); c.translate(bx, by);
      c.fillStyle = "#4d6640"; c.beginPath(); c.arc(0, 0, 11 * aa.sc, 0, 6.283); c.fill();
      c.fillStyle = "#71915c"; c.beginPath(); c.arc(0, 0, 6 * aa.sc, 0, 6.283); c.fill();
      c.strokeStyle = "#2f3e2a"; c.lineWidth = 5 * aa.sc; c.lineCap = "round";
      c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(g) * 36 * aa.sc, Math.sin(g) * 36 * aa.sc); c.stroke();
      c.strokeStyle = "#8aa574"; c.lineWidth = 2 * aa.sc;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(g) * 34 * aa.sc, Math.sin(g) * 34 * aa.sc); c.stroke();
      c.restore();
    }
    function drawGame(t) {
      var m = mini; if (!m) return;
      // ПВО
      if (m.aa) drawAA(ctx, m.aa, t, m);
      // пули игрока — светящиеся трассы
      ctx.lineCap = "round";
      for (var i = 0; i < m.bullets.length; i++) {
        var b = m.bullets[i];
        ctx.strokeStyle = "rgba(255,236,150,.35)"; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(b.x - 26, b.y); ctx.lineTo(b.x + 6, b.y); ctx.stroke();
        ctx.strokeStyle = "rgba(255,246,200,.98)"; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(b.x - 22, b.y); ctx.lineTo(b.x + 5, b.y); ctx.stroke();
      }
      // пули врагов и ПВО
      for (var q = 0; q < m.ebullets.length; q++) {
        var eb = m.ebullets[q];
        var col = eb.aa ? "255,190,90" : "255,120,110";
        ctx.fillStyle = "rgba(" + col + ",.35)"; ctx.beginPath(); ctx.arc(eb.x, eb.y, eb.aa ? 9 : 7, 0, 6.283); ctx.fill();
        ctx.fillStyle = "rgb(" + col + ")"; ctx.beginPath(); ctx.arc(eb.x, eb.y, eb.aa ? 4 : 3, 0, 6.283); ctx.fill();
      }
      // враги (носом влево)
      for (var k = 0; k < m.enemies.length; k++) drawSidePlane(ctx, m.enemies[k].x, m.enemies[k].y, m.enemies[k].sc, -1, m.enemies[k].pal, t);
      // ракета
      if (m.rocket) {
        var r = m.rocket;
        for (var ri = 0; ri < r.trail.length; ri++) {
          var tr = r.trail[ri], fa = ri / r.trail.length;
          ctx.fillStyle = "rgba(215,222,235," + (0.42 * tr.a * fa) + ")";
          ctx.beginPath(); ctx.arc(tr.x, tr.y, 2 + fa * 5, 0, 6.283); ctx.fill();
        }
        ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.ang + Math.PI / 2); ctx.scale(1.45, 1.45);
        var fl = (r.phase === "fly" ? 15 : 6) + 6 * Math.abs(Math.sin(t * 42 + r.x));
        var fg = ctx.createLinearGradient(0, 10, 0, 10 + fl);
        fg.addColorStop(0, "rgba(255,255,225,.96)"); fg.addColorStop(0.4, "rgba(255,180,60,.9)"); fg.addColorStop(1, "rgba(255,80,40,0)");
        ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(-4.6, 9); ctx.quadraticCurveTo(0, 10 + fl, 4.6, 9); ctx.closePath(); ctx.fill();
        var rg = ctx.createLinearGradient(-6, 0, 6, 0); rg.addColorStop(0, "#f2f5fa"); rg.addColorStop(0.5, "#cfd6e0"); rg.addColorStop(1, "#8f99a8");
        ctx.fillStyle = rg; ctx.beginPath(); ctx.moveTo(0, -17); ctx.quadraticCurveTo(6.2, -8, 5, 7); ctx.lineTo(-5, 7); ctx.quadraticCurveTo(-6.2, -8, 0, -17); ctx.fill();
        ctx.fillStyle = "#d94c16"; ctx.beginPath(); ctx.moveTo(0, -17); ctx.quadraticCurveTo(4.8, -10, 4.2, -4.5); ctx.lineTo(-4.2, -4.5); ctx.quadraticCurveTo(-4.8, -10, 0, -17); ctx.fill();
        ctx.fillStyle = "#8f2f12";
        ctx.beginPath(); ctx.moveTo(-5, 3); ctx.lineTo(-11.5, 12.5); ctx.lineTo(-4.6, 8.5); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(5, 3); ctx.lineTo(11.5, 12.5); ctx.lineTo(4.6, 8.5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.fillRect(-1.2, -3, 2.4, 9);
        ctx.restore();
      }
      // парашютисты
      for (var pi = 0; pi < m.paras.length; pi++) {
        var pr = m.paras[pi];
        ctx.save(); ctx.translate(pr.x, pr.y);
        if (pr.state === "chute") {
          var sw = Math.sin(t * 1.6 + pr.ph) * 3.5;
          ctx.strokeStyle = "rgba(245,245,245,.85)"; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(-17, -32 + sw); ctx.lineTo(-3.5, -12); ctx.moveTo(17, -32 + sw); ctx.lineTo(3.5, -12); ctx.moveTo(0, -39 + sw); ctx.lineTo(-0.8, -12); ctx.stroke();
          var cg = ctx.createLinearGradient(0, -46, 0, -28); cg.addColorStop(0, "#ffffff"); cg.addColorStop(1, "#d4dde9");
          ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(-22, -29 + sw); ctx.quadraticCurveTo(0, -58 + sw, 22, -29 + sw); ctx.quadraticCurveTo(0, -35 + sw, -22, -29 + sw); ctx.fill();
          ctx.fillStyle = "rgba(217,76,22,.9)"; ctx.beginPath(); ctx.moveTo(-22, -29 + sw); ctx.quadraticCurveTo(-11, -48 + sw, 0, -52 + sw); ctx.quadraticCurveTo(-6, -40 + sw, -8, -32 + sw); ctx.closePath(); ctx.fill();
          ctx.fillStyle = "rgba(15,138,143,.9)"; ctx.beginPath(); ctx.moveTo(22, -29 + sw); ctx.quadraticCurveTo(11, -48 + sw, 0, -52 + sw); ctx.quadraticCurveTo(6, -40 + sw, 8, -32 + sw); ctx.closePath(); ctx.fill();
        } else {
          ctx.save(); ctx.rotate(pr.rot); ctx.fillStyle = "rgba(230,235,242,.85)"; ctx.beginPath(); ctx.ellipse(6, -24, 14, 6, 0.7, 0, 6.283); ctx.fill(); ctx.restore();
        }
        // человечек
        ctx.fillStyle = "#e9c59b"; ctx.beginPath(); ctx.arc(0, -9, 4.6, 0, 6.283); ctx.fill();
        ctx.fillStyle = "#6b4a2f"; ctx.beginPath(); ctx.arc(0, -11, 4.6, Math.PI, 0); ctx.fill();
        ctx.fillStyle = "#3d5a80"; ctx.fillRect(-4.4, -4.8, 8.8, 12.5);
        ctx.fillStyle = "#2c4160"; ctx.fillRect(-4.4, 2, 8.8, 2.2);
        ctx.strokeStyle = "#3d5a80"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-3, 7.5); ctx.lineTo(-6.5, 15); ctx.moveTo(3, 7.5); ctx.lineTo(6.5, 15); ctx.moveTo(-4.4, -2); ctx.lineTo(-9, 3.5); ctx.moveTo(4.4, -2); ctx.lineTo(9, 3.5); ctx.stroke();
        ctx.restore();
      }
      // взрывы
      for (var z = 0; z < m.booms.length; z++) {
        var bo = m.booms[z], f = 1 - bo.life / bo.dur;
        ctx.strokeStyle = "rgba(" + bo.col + "," + (0.9 * f) + ")"; ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.arc(bo.x, bo.y, bo.r, 0, 6.283); ctx.stroke();
        ctx.fillStyle = "rgba(255,244,200," + (0.85 * f) + ")";
        for (var s = 0; s < 7; s++) { var a = s * 0.9 + bo.life * 6; ctx.beginPath(); ctx.arc(bo.x + Math.cos(a) * bo.r * 0.85, bo.y + Math.sin(a) * bo.r * 0.85, 2.2 * f + 0.6, 0, 6.283); ctx.fill(); }
      }
      // истребитель игрока (мигает при неуязвимости)
      var blink = m.inv > 0 && !m.over && Math.floor(m.t * 12) % 2 === 0;
      if (!blink && (!m.over || Math.floor(m.t * 8) % 2 === 0)) drawSidePlane(ctx, m.x, m.y, 1.55, 1, PAL_PLAYER, t);
      // HUD
      ctx.save();
      ctx.textBaseline = "middle";
      for (var hI = 0; hI < 3; hI++) {
        ctx.globalAlpha = hI < m.lives ? 1 : 0.25;
        drawSidePlane(ctx, 46 + hI * 64, 32, 0.68, 1, hI < m.lives ? PAL_PLAYER : { top: "#aab6c8", body: "#8fa0b5", belly: "#6c7c91", stripe: "#5b6a7e", wing: "#8496ab", wing2: "#6f8096", accent: "#7b8ca1", glass: "#9fb2c4", starFill: "#7b8ca1", starEdge: "#aab6c8" }, 0);
      }
      ctx.globalAlpha = 1;
      ctx.font = '700 22px "Segoe UI", Arial, sans-serif'; ctx.fillStyle = "rgba(255,255,255,.95)";
      ctx.textAlign = "left"; ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 7;
      ctx.fillText("Счёт: " + m.score, 240, 32);
      if (m.over) {
        // окно входа уже вернулось в центр — пишем результат выше него
        ctx.textAlign = "center"; ctx.font = '700 34px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = "#ffffff"; ctx.fillText("Самолёт сбит!", W / 2, 86);
        ctx.font = '600 17px "Segoe UI", Arial, sans-serif'; ctx.fillStyle = "rgba(255,255,255,.92)";
        ctx.fillText("Счёт: " + m.score + " · Пробел — сыграть ещё раз · Esc — выйти", W / 2, 120);
      } else {
        ctx.textAlign = "center"; ctx.font = '600 14px "Segoe UI", Arial, sans-serif'; ctx.fillStyle = "rgba(255,255,255,.85)";
        ctx.fillText("← → ↑ ↓ — управление · Пробел — пулемёт и ракета (одна в воздухе) · Alt — парашютист · Esc — выйти", W / 2, H - 14);
      }
      ctx.restore();
    }

    function draw(t, dt) {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(bg, 0, 0, W, H);   // небо, луна/солнце, деревня и город
      // мерцающие звёзды, метеоры, самолёты
      drawStars(t);
      updateMeteors(t, dt);
      drawMeteors();
      if (mini) { updateGame(t, dt); }
      else {
        updateSkyPlanes(t, dt);
        drawSkyPlanes(t);
        // подсказка про игру
        ctx.save(); ctx.font = '600 12.5px "Segoe UI", Arial, sans-serif'; ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 6;
        ctx.fillStyle = "rgba(255,255,255," + (0.42 + 0.18 * Math.sin(t * 1.5)) + ")";
        ctx.fillText("Секрет: > 36 пробелов в пароле — игра «Самолёт» · Q — скрыть/показать окно входа", 16, 24);
        ctx.restore();
      }
      var i, p;
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        if (p.k === "flake" || p.k === "crystal" || p.k === "petal" || p.k === "leaf") {
          if (dt > 0) {
            p.y += p.vy * dt;
            p.x += Math.sin(t * 0.9 + p.ph) * p.sw * dt;
            if (p.rot != null) p.rot += (p.vr || 0) * dt;
            if (p.y > H + 24) { p.y = -24; p.x = rnd(-10, W + 10); }
            if (p.x < -40) p.x = W + 30; else if (p.x > W + 40) p.x = -30;
          }
          if (p.k === "flake") {
            // снежинка: белая серединка с голубоватым краем и синим ореолом — не сливается с белым фоном
            ctx.globalAlpha = p.a * 0.45; ctx.fillStyle = "#7fa6d8";                 // мягкий синий ореол
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.6, 0, 6.283); ctx.fill();
            ctx.globalAlpha = p.a; ctx.fillStyle = "#c6dcfa";                         // голубоватый край
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
            ctx.fillStyle = "#ffffff";                                                // белая серединка
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.6, 0, 6.283); ctx.fill();
            ctx.strokeStyle = "rgba(105,145,205,.9)"; ctx.lineWidth = Math.max(0.9, p.r * 0.28);
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.stroke();          // синеватый контур
            ctx.globalAlpha = 1;
          } else if (p.k === "crystal") {
            ctx.save(); ctx.globalAlpha = p.a; ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.lineCap = "round";
            // два прохода: сначала голубовато-синий контур (чуть толще), поверх — белые лучи
            for (var pass = 0; pass < 2; pass++) {
              ctx.strokeStyle = pass === 0 ? "rgba(95,140,205,.92)" : "rgba(255,255,255,.98)";
              ctx.lineWidth = pass === 0 ? Math.max(2.6, p.r * 0.36) : Math.max(1.1, p.r * 0.16);
              for (var k = 0; k < 6; k++) {
                var a2 = k * Math.PI / 3;
                var ex = Math.cos(a2) * p.r, ey = Math.sin(a2) * p.r;
                ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.stroke();
                for (var sgn = -1; sgn <= 1; sgn += 2) {
                  var ba = a2 + sgn * 0.9, bx = ex * 0.62, by = ey * 0.62;
                  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(ba) * p.r * 0.3, by + Math.sin(ba) * p.r * 0.3); ctx.stroke();
                }
              }
            }
            ctx.restore();
          } else if (p.k === "petal") {
            ctx.save(); ctx.globalAlpha = p.a; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
            ctx.fillStyle = p.col; ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.58, 0, 0, 6.283); ctx.fill();
            ctx.restore();
          } else { // leaf
            var fl = Math.cos(t * 1.8 + p.flipPh);
            drawLeaf(ctx, p.x, p.y, p.r, p.rot, p.col, fl, p.a);
          }
        } else if (p.k === "bfly") {
          if (dt > 0) { p.ph += p.sp * dt; }
          var bx2 = p.x + Math.sin(p.ph) * p.ax, by2 = p.y + Math.cos(p.ph * 1.7) * p.ay;
          drawButterfly(ctx, bx2, by2, p.s, p.col, t * 11 + i * 1.3, Math.sin(p.ph) * 0.4);
        } else if (p.k === "firefly") {
          if (dt > 0) { p.ph += p.sp * dt; }
          var fx = p.x + Math.sin(p.ph) * p.ax, fy = p.y + Math.cos(p.ph * 1.3) * p.ay;
          var pul = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.8 + p.ph * 2));
          var fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, p.r * 5);
          fg.addColorStop(0, "rgba(232,255,150," + (0.85 * pul) + ")"); fg.addColorStop(0.4, "rgba(210,255,120," + (0.35 * pul) + ")"); fg.addColorStop(1, "rgba(210,255,120,0)");
          ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(fx, fy, p.r * 5, 0, 6.283); ctx.fill();
          ctx.fillStyle = "rgba(245,255,190," + pul + ")"; ctx.beginPath(); ctx.arc(fx, fy, p.r, 0, 6.283); ctx.fill();
        } else if (p.k === "grass") {
          ctx.save(); ctx.globalAlpha = p.a; ctx.strokeStyle = p.col; ctx.lineWidth = p.w; ctx.lineCap = "round";
          var gx = p.x, gy = H + 4, bend = Math.sin(t * 1.3 + p.ph) * 10 + 4;
          ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + bend * 0.35, gy - p.h * 0.6, gx + bend, gy - p.h); ctx.stroke();
          ctx.restore();
        }
      }
      if (mini) drawGame(t);   // мини-игра «Самолёт» поверх всего
    }
    _lockStartGame = startGame;
    _lockSceneKeyDown = function (e) {
      if (!document.body.classList.contains("locked")) return;
      var k = e.key;
      // Q (или Й на русской раскладке) — плавно скрыть/показать окно входа
      if (k === "q" || k === "Q" || k === "й" || k === "Й") {
        e.preventDefault();
        var lc = document.querySelector(".lock-card");
        if (lc) setCardHidden(!lc.classList.contains("lock-card-hidden"));
        return;
      }
      if (mini) {
        if (k === "Escape") { e.preventDefault(); mini = null; keys = {}; setCardHidden(false); return; }
        if (k === " " || k === "Spacebar" || e.code === "Space") {
          e.preventDefault();
          if (mini.over) { startGame(); } else { if (!e.repeat) launchRocket(); keys.Space = true; }
          return;
        }
        if (k === "Alt") { e.preventDefault(); if (!e.repeat) dropParatrooper(); return; }
        if (k === "ArrowUp" || k === "ArrowDown" || k === "ArrowLeft" || k === "ArrowRight") { e.preventDefault(); keys[k] = true; return; }
      }
    };
    _lockSceneKeyUp = function (e) {
      var k = e.key;
      if (k === " " || k === "Spacebar" || e.code === "Space") { keys.Space = false; keys[" "] = false; }
      keys[k] = false;
    };
    window.addEventListener("keydown", _lockSceneKeyDown);
    window.addEventListener("keyup", _lockSceneKeyUp);
    // небольшой отладочный доступ к состоянию сцены (используется в автотестах, на вид не влияет)
    try { window.__lockSceneState = function () { return { season: season, period: period, stars: stars.length, meteors: meteors.length, planes: skyPlanes.length, mini: mini ? { over: mini.over, score: mini.score, lives: mini.lives, enemies: mini.enemies.length, bullets: mini.bullets.length, ebullets: mini.ebullets.length, x: Math.round(mini.x), y: Math.round(mini.y), entered: mini.entered, rocket: !!mini.rocket, rockets: mini.rockets || 0, paras: mini.paras.length, aa: mini.aa ? mini.aa.state : null, cardHidden: (function () { var c = document.querySelector(".lock-card"); return !!(c && c.classList.contains("lock-card-hidden")); })() } : null }; }; } catch (e8) {}
    resize();
    _lockSceneResize = function () { resize(); if (reduce) draw(0, 0); };
    window.addEventListener("resize", _lockSceneResize);
    if (reduce) { draw(0, 0); return; }
    var last = 0, t = 0;
    function frame(now) {
      if (!last) last = now;
      var dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      draw(t, dt);
      _lockSceneRaf = requestAnimationFrame(frame);
    }
    _lockSceneRaf = requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------ пароль на вход
  // Пароль спрашивается при КАЖДОМ открытии сайта/приложения и не запоминается между запусками
  // (раньше он сохранялся в localStorage и второй раз не спрашивался — это убрано).
  var unlocked = false;
  var ALLOWED_PASSWORDS = [
    "587587",
    "89199927000", "9199927000", "+79199927000", "79199927000",
    "89999889123", "9999889123", "+79999889123", "79999889123"
  ];
  function normalizePass(v) {
    return String(v || "").replace(/[\s\-()\u00A0]/g, "").trim();
  }
  function isUnlocked() {
    return unlocked === true;
  }
  function grantAccess(isAdmin) {
    unlocked = true;
    state.admin = !!isAdmin;
  }
  function lockSite() {
    unlocked = false;
    try { localStorage.removeItem("favoka_access_v1"); } catch (e) {}
    location.reload();
  }
  // ------------------------------------------------------------ счётчик посещений (бегущие цифры в подвале)
  var VISIT_NS = "favoka-mosaic-site", VISIT_KEY = "visits";
  function formatCounter(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }
  function animateCounter(el, target) {
    var dur = 1400, t0 = null;
    function step(ts) {
      if (t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      el.textContent = formatCounter(Math.round(target * e));
      if (k < 1) requestAnimationFrame(step);
      else { el.textContent = formatCounter(target); el.classList.remove("tick"); void el.offsetWidth; el.classList.add("tick"); }
    }
    requestAnimationFrame(step);
  }
  function initVisitCounter() {
    var els = $$("[data-visit-counter]");
    if (!els.length) return;
    var cached = 0;
    try { cached = Number(localStorage.getItem("favoka_visits_shown") || "0") || 0; } catch (e) {}
    els.forEach(function (el) { el.textContent = formatCounter(cached || 1); });
    var counted = false;
    try { counted = sessionStorage.getItem("favoka_visit_counted") === "1"; } catch (e) {}
    var url = "https://abacus.jasoncameron.dev/" + (counted ? "get" : "hit") + "/" + VISIT_NS + "/" + VISIT_KEY;
    fetch(url, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      var v = Number(d && d.value);
      if (!isFinite(v) || v <= 0) throw new Error("bad counter");
      try { sessionStorage.setItem("favoka_visit_counted", "1"); localStorage.setItem("favoka_visits_shown", String(v)); } catch (e) {}
      els.forEach(function (el) { animateCounter(el, v); });
    }).catch(function () {});
  }

  function startApp(withIntro) {
    stopLockScene();   // анимация экрана входа больше не нужна
    var ls = $("#lockScreen");
    document.body.classList.remove("locked");
    document.body.classList.remove("unlocking");
    if (ls) ls.hidden = true;
    if (withIntro) {
      // «мозаика из белого листа» (~3 с) + полустеклянный звук
      playMosaicIntro();
      playMosaicGlassSound();
    }
    // старое «запомнить пароль» больше не используется
    try { localStorage.removeItem("favoka_access_v1"); } catch (e) {}
    $("#year").textContent = new Date().getFullYear();
    initVisitCounter();
    initSearch();
    syncTopbarHeight();
    window.addEventListener("resize", syncTopbarHeight);
    window.addEventListener("load", syncTopbarHeight);
    var exb = $("#extraBtn"); if (exb) exb.addEventListener("click", onExtraBtnClick);
    // кнопка-корзинка в карточке каталога: +1 шт. в корзину, не открывая карточку
    var appEl = $("#app");
    if (appEl) appEl.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var banBtn = t.closest(".card-ban");
      if (banBtn) {
        e.preventDefault(); e.stopPropagation();
        banProduct(banBtn.getAttribute("data-slug"));
        return;
      }
      var cartBtn = t.closest(".card-cart");
      if (cartBtn) {
        e.preventDefault(); e.stopPropagation();
        if (_lpFired) return;   // это было долгое нажатие на телефоне (уменьшение) — не добавляем
        var slug = cartBtn.getAttribute("data-slug");
        if (!BY_SLUG[slug]) return;
        incFromCard(slug);
        var svg = cartBtn.querySelector("svg");
        if (svg) { svg.style.transform = "scale(1.15)"; setTimeout(function () { svg.style.transform = ""; }, 140); }
        return;
      }
      // клик по самой карточке (мимо ссылок и кнопки) — открыть карточку товара
      var card = t.closest(".card");
      if (card && !t.closest("a") && !t.closest("button")) {
        var sl = card.getAttribute("data-slug");
        if (sl) location.hash = "#/p/" + encodeURIComponent(sl);
      }
    });
    // правая кнопка мыши по корзинке в карточке: −1 шт. (4 → 3 → 2 → 1 → убрать)
    appEl && appEl.addEventListener("contextmenu", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var cartBtn = t.closest(".card-cart");
      if (!cartBtn) return;
      e.preventDefault(); e.stopPropagation();
      if (Date.now() - _lastTouchAt < 1500) return;   // на телефоне уменьшение делает долгое нажатие, не дублируем
      var slug = cartBtn.getAttribute("data-slug");
      decFromCard(slug);
    });
    // на телефоне «правой кнопки» нет: долгое нажатие (~0,55 с) на корзинке уменьшает количество
    var _lpTimer = null, _lpStart = null;
    function lpCancel() { if (_lpTimer) { clearTimeout(_lpTimer); _lpTimer = null; } _lpStart = null; }
    if (appEl) {
      appEl.addEventListener("touchstart", function (e) {
        var t = e.target;
        var cartBtn = t && t.closest && t.closest(".card-cart");
        if (!cartBtn || !e.touches || e.touches.length !== 1) return;
        _lastTouchAt = Date.now();
        _lpFired = false;
        _lpStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        var slug = cartBtn.getAttribute("data-slug");
        if (_lpTimer) clearTimeout(_lpTimer);
        _lpTimer = setTimeout(function () {
          _lpTimer = null; _lpStart = null; _lpFired = true;
          decFromCard(slug);
          try { if (navigator.vibrate) navigator.vibrate(18); } catch (e0) {}
        }, 550);
      }, { passive: true });
      appEl.addEventListener("touchmove", function (e) {
        if (!_lpTimer || !_lpStart || !e.touches || !e.touches[0]) return;
        if (Math.abs(e.touches[0].clientX - _lpStart.x) > 10 || Math.abs(e.touches[0].clientY - _lpStart.y) > 10) lpCancel();
      }, { passive: true });
      appEl.addEventListener("touchend", function () {
        var fired = _lpFired;
        lpCancel();
        if (fired) setTimeout(function () { _lpFired = false; }, 450);   // чтобы следующий обычный тап сработал
      }, { passive: true });
      appEl.addEventListener("touchcancel", function () { lpCancel(); setTimeout(function () { _lpFired = false; }, 450); }, { passive: true });
    }
    $("#cartBtn").addEventListener("click", openDrawer);
    $("#drawerClose").addEventListener("click", closeDrawer);
    $("#overlay").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("#drawer").classList.contains("open")) closeDrawer(); });
    // save catalog scroll position continuously
    window.addEventListener("scroll", function () { if (state.view === "catalog") window.__catScroll = window.scrollY || 0; }, { passive: true });
    updateBadge();
    window.addEventListener("hashchange", router);
    router();
    loadBansFromRelay();
    var adminBtn = $("#adminBanBtn"); if (adminBtn) adminBtn.addEventListener("click", onAdminBanClick);
    updateAdminBtn();
    var lockBtn = $("#lockSite"); if (lockBtn) lockBtn.addEventListener("click", lockSite);
  }
  function initLock() {
    var form = $("#lockForm"), input = $("#lockInput"), err = $("#lockError");
    if (!form || !input) { startApp(); return; }
    initLockScene();   // сезонная анимация вокруг окна входа (снежинки / лепестки / зелень / листья)
    // заранее загружаем запись голоса (и на всякий случай будим список голосов браузера)
    preloadWrongVoice();
    try { if (window.speechSynthesis) { window.speechSynthesis.getVoices(); } } catch (e) {}
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 80);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = normalizePass(input.value);
      if (v !== "" && ALLOWED_PASSWORDS.indexOf(v) !== -1) {
        if (_sayTimer) { clearTimeout(_sayTimer); _sayTimer = null; }   // отменить отложенную фразу, если она ещё не сказана
        try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e0) {}
        grantAccess(v === ADMIN_PASS);
        startApp(true);
      } else {
        if (err) err.hidden = false;
        input.value = "";
        try { input.focus(); } catch (e2) {}
        var card = form.closest(".lock-card");
        if (card) { card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake"); }
        playErrorBuzz();       // дребезжащее «тр-р»
        // пауза (~0,9 с) после звука — и только потом женский голос: «Пароль введён неправильно»
        sayWrongPassword(900);
      }
    });
    input.addEventListener("input", function () {
      if (err) err.hidden = true;
      // секрет: больше 36 пробелов в поле пароля — запускается мини-игра «Самолёт»
      if (_lockStartGame && (input.value.match(/ /g) || []).length > 36) {
        input.value = "";
        if (err) err.hidden = true;
        _lockStartGame();
      }
    });
  }
  function init() {
    if (isUnlocked()) startApp();
    else initLock();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
