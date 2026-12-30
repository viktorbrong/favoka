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
  // «крестики» удаления на карточках «Других формочек» (Экстра): работают только сегодня до 24:00
  var BAN_KEY = "favoka_extra_banned_v1";
  var BAN_DEADLINE = new Date(2026, 11, 31, 0, 0, 0).getTime();   // 31 декабря 2026, 00:00 по местному времени
  var RELAY_BASE = String(CFG.relayUrl || "https://favoka-orders-relay.netlify.app/api/orders").replace(/\/api\/orders\/?$/, "");
  var BAN_URL = RELAY_BASE + "/api/bans";
  function loadBanned() {
    try {
      var a = JSON.parse(localStorage.getItem(BAN_KEY) || "[]");
      return Array.isArray(a) ? a.filter(function (s) { return typeof s === "string"; }) : [];
    } catch (e) { return []; }
  }
  function banActive() { return Date.now() < BAN_DEADLINE; }
  function isBannedExtra(slug) { return state.bannedExtras.indexOf(slug) !== -1; }
  var CAPTIONS = ["С мозаикой", "Пустая форма", "Размеры", "Вид сзади"];
  var CUSTOMER = CFG.customer || {};
  var DEFAULT_COMMENT = CUSTOMER.comment != null ? String(CUSTOMER.comment) : "";
  var FIXED_NAME = CUSTOMER.name != null ? String(CUSTOMER.name) : "";
  var FIXED_PHONE = CUSTOMER.phone != null ? String(CUSTOMER.phone) : "";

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
    bannedExtras: loadBanned(),   // slug-и формочек Экстра, убранных крестиком (в бан)
    bansChecked: false           // список банов уже запрашивали с relay в этой сессии
  };
  try { state.restoreScroll = Number(sessionStorage.getItem("favoka_cat_scroll") || "") || null; } catch (e) {}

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
      if (state.extraMode && isBannedExtra(p.slug)) return false;   // карточка в бане — не показываем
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

  // ------------------------------------------------------------ бан формочек Экстра (крестик на карточке)
  function refreshCatalogKeepScroll() {
    if (state.view !== "catalog") return;
    var y = window.scrollY || 0;
    renderCatalog(state.extraMode);
    requestAnimationFrame(function () { window.scrollTo(0, y); });
  }
  function loadBansFromRelay() {
    state.bansChecked = true;
    try {
      fetch(BAN_URL, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d || !Array.isArray(d.banned)) return;
        var merged = d.banned.slice();
        state.bannedExtras.forEach(function (s) { if (merged.indexOf(s) === -1) merged.push(s); });
        var changed = merged.length !== state.bannedExtras.length;
        state.bannedExtras = merged;
        try { localStorage.setItem(BAN_KEY, JSON.stringify(merged)); } catch (e) {}
        if (changed && state.extraMode && state.view === "catalog") refreshCatalogKeepScroll();
      }).catch(function () {});
    } catch (e) {}
  }
  // нажали крестик на карточке «Других формочек»: карточка уходит в бан (скрывается у всех посетителей)
  function banExtra(slug) {
    var p = BY_SLUG[slug];
    if (!p || !p.extra) return;
    if (!banActive()) { showToast("Удалять можно было только до 00:00 — время вышло"); refreshCatalogKeepScroll(); return; }
    if (!isBannedExtra(slug)) state.bannedExtras.push(slug);
    try { localStorage.setItem(BAN_KEY, JSON.stringify(state.bannedExtras)); } catch (e) {}
    if (cartQtyOf(slug) > 0) setCartQty(slug, 0);   // и из корзины тоже убрать
    showToast("Убрано из «Других формочек»: " + p.name + " (" + p.sku + ")");
    try {
      fetch(BAN_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: slug }) })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d && Array.isArray(d.banned)) {
            state.bannedExtras = d.banned;
            try { localStorage.setItem(BAN_KEY, JSON.stringify(d.banned)); } catch (e2) {}
          }
        }).catch(function () {});
    } catch (e1) {}
    refreshCatalogKeepScroll();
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
          ((state.extraMode && banActive() && !isBannedExtra(p.slug))
            ? '<button class="card-ban" type="button" data-slug="' + p.slug + '" aria-label="Убрать из «Других формочек»: ' + esc(p.name) + '" title="Убрать из «Других формочек» (в бан)">×</button>'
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
    var src = wantExtra ? (EXTRA.products || []).filter(function (p) { return !isBannedExtra(p.slug); }) : PRODUCTS;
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
    if (p.extra && isBannedExtra(slug)) { location.hash = "#/extra"; return; }   // убранная формочка — на страницу «Другие формочки»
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
    var pool = p.extra ? (EXTRA.products || []).filter(function (x) { return !isBannedExtra(x.slug); }) : PRODUCTS;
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
      if (t < TOTAL / 1000) raf = requestAnimationFrame(frame);
      else finish();
    }
    raf = requestAnimationFrame(frame);
    // страховка: если вкладка была в фоне и кадры не шли — снять оверлей через 3.6 с
    setTimeout(function () { if ((performance.now() - start) >= TOTAL - 40) finish(); }, TOTAL + 600);
  }

  // ------------------------------------------------------------ сезонная анимация на экране входа
  // зима — падающие снежинки, весна — солнце, лепестки и бабочки, лето — солнце, зелень и бабочки,
  // осень — летящие осенние листья. Сезон определяется по текущему месяцу.
  var _lockSceneRaf = 0, _lockSceneResize = null;
  function getSeason(d) {
    var m = (d || new Date()).getMonth();
    if (m === 11 || m === 0 || m === 1) return "winter";
    if (m >= 2 && m <= 4) return "spring";
    if (m >= 5 && m <= 7) return "summer";
    return "autumn";
  }
  function stopLockScene() {
    if (_lockSceneRaf) { cancelAnimationFrame(_lockSceneRaf); _lockSceneRaf = 0; }
    if (_lockSceneResize) { window.removeEventListener("resize", _lockSceneResize); _lockSceneResize = null; }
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
    var season = getSeason();
    var reduce = false; try { reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
    var W = 0, H = 0, DPR = 1, parts = [], t0 = 0;
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function randColor(arr) { return arr[(Math.random() * arr.length) | 0]; }

    function build() {
      parts = [];
      var i, n;
      if (season === "winter") {
        n = Math.round(Math.min(110, Math.max(46, W * H / 15000)));
        for (i = 0; i < n; i++) {
          var cr = Math.random() < 0.16;
          parts.push({ k: cr ? "crystal" : "flake", x: rnd(0, W), y: rnd(0, H), r: cr ? rnd(5, 11) : rnd(1.4, 4), vy: rnd(16, 50), ph: rnd(0, 6.28), sw: rnd(8, 28), rot: rnd(0, 6.28), vr: rnd(-0.6, 0.6), a: rnd(0.45, 0.95) });
        }
      } else if (season === "spring") {
        n = Math.round(Math.min(70, Math.max(28, W * H / 24000)));
        for (i = 0; i < n; i++) parts.push({ k: "petal", x: rnd(0, W), y: rnd(0, H), r: rnd(4, 9.5), vy: rnd(22, 52), ph: rnd(0, 6.28), sw: rnd(14, 40), rot: rnd(0, 6.28), vr: rnd(-1.4, 1.4), col: randColor(["#ffc2d1", "#ffb0c4", "#ffe0ea", "#fff3f7", "#f7c9d9"]), a: rnd(0.6, 0.92) });
        parts.push({ k: "bfly", x: W * 0.2, y: H * 0.62, s: 9, ph: 0.3, ax: W * 0.26, ay: H * 0.08, sp: 0.55, col: "#f39ab8" });
        parts.push({ k: "bfly", x: W * 0.7, y: H * 0.72, s: 8, ph: 2.1, ax: W * 0.22, ay: H * 0.06, sp: 0.42, col: "#ffc857" });
        parts.push({ k: "bfly", x: W * 0.45, y: H * 0.3, s: 7, ph: 4.0, ax: W * 0.18, ay: H * 0.09, sp: 0.33, col: "#ffffff" });
      } else if (season === "summer") {
        n = Math.round(Math.min(34, Math.max(14, W * H / 42000)));
        for (i = 0; i < n; i++) parts.push({ k: "leaf", x: rnd(0, W), y: rnd(0, H), r: rnd(7, 15), vy: rnd(18, 46), ph: rnd(0, 6.28), sw: rnd(20, 55), rot: rnd(0, 6.28), vr: rnd(-1.1, 1.1), flipPh: rnd(0, 6.28), col: randColor(["#2e8b3d", "#3fa34d", "#5db85a", "#7cc95b", "#2f7d4f", "#98d46b"]), a: rnd(0.55, 0.9) });
        for (i = 0; i < 3; i++) parts.push({ k: "bfly", x: W * (0.25 + i * 0.25), y: H * (0.55 + i * 0.08), s: 8 + (i % 2), ph: i * 1.9 + 0.5, ax: W * 0.22, ay: H * 0.08, sp: 0.42 + i * 0.07, col: ["#ffd23f", "#ff9f43", "#fff3b0"][i] });
        for (i = 0; i < 46; i++) parts.push({ k: "grass", x: rnd(-10, W + 10), h: rnd(26, 78), ph: rnd(0, 6.28), w: rnd(2.2, 4.2), col: randColor(["#2f8f3a", "#3fa34d", "#58b857", "#2b7a3d"]), a: rnd(0.55, 0.9) });
      } else {
        n = Math.round(Math.min(60, Math.max(28, W * H / 19000)));
        for (i = 0; i < n; i++) {
          var big = Math.random() < 0.3;
          parts.push({ k: "leaf", x: rnd(0, W), y: rnd(0, H), r: big ? rnd(12, 19) : rnd(6, 11), vy: big ? rnd(46, 82) : rnd(26, 52), ph: rnd(0, 6.28), sw: rnd(26, 64), rot: rnd(0, 6.28), vr: rnd(-1.8, 1.8), flipPh: rnd(0, 6.28), col: randColor(["#d94c16", "#e8682f", "#c9431a", "#e7b25a", "#f0b24a", "#b5651d", "#8c4a1f", "#f4cf8a"]), a: rnd(0.7, 0.95) });
        }
      }
    }
    function resize() {
      W = ls.clientWidth || window.innerWidth; H = ls.clientHeight || window.innerHeight;
      DPR = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      cv.style.width = W + "px"; cv.style.height = H + "px";
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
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
    function drawSun(c, x, y, rr, t) {
      var pulse = 1 + 0.04 * Math.sin(t * 1.6);
      var g = c.createRadialGradient(x, y, rr * 0.3, x, y, rr * 5.2 * pulse);
      g.addColorStop(0, "rgba(255,226,120,.62)"); g.addColorStop(0.35, "rgba(255,225,130,.28)"); g.addColorStop(1, "rgba(255,225,130,0)");
      c.fillStyle = g; c.beginPath(); c.arc(x, y, rr * 5.2 * pulse, 0, 6.283); c.fill();
      c.save(); c.translate(x, y); c.rotate(t * 0.12);
      c.strokeStyle = "rgba(255,206,84,.55)"; c.lineWidth = 3; c.lineCap = "round";
      for (var i = 0; i < 12; i++) {
        var a = i * Math.PI / 6, l1 = rr * 1.35, l2 = rr * (i % 2 ? 1.8 : 2.15) * pulse;
        c.beginPath(); c.moveTo(Math.cos(a) * l1, Math.sin(a) * l1); c.lineTo(Math.cos(a) * l2, Math.sin(a) * l2); c.stroke();
      }
      c.restore();
      c.fillStyle = "#ffe27a"; c.beginPath(); c.arc(x, y, rr * pulse, 0, 6.283); c.fill();
      c.fillStyle = "rgba(255,255,255,.35)"; c.beginPath(); c.arc(x - rr * 0.25, y - rr * 0.25, rr * 0.45, 0, 6.283); c.fill();
    }

    function draw(t, dt) {
      ctx.clearRect(0, 0, W, H);
      var i, p, cyc;
      // лёгкая сезонная дымка
      var wg = ctx.createLinearGradient(0, 0, 0, H);
      if (season === "winter") { wg.addColorStop(0, "rgba(205,225,245,.20)"); wg.addColorStop(1, "rgba(235,242,250,.10)"); }
      else if (season === "spring") { wg.addColorStop(0, "rgba(255,225,236,.26)"); wg.addColorStop(1, "rgba(205,235,190,.24)"); }
      else if (season === "summer") { wg.addColorStop(0, "rgba(255,240,180,.24)"); wg.addColorStop(1, "rgba(170,225,140,.26)"); }
      else { wg.addColorStop(0, "rgba(255,214,160,.20)"); wg.addColorStop(1, "rgba(232,160,80,.24)"); }
      ctx.fillStyle = wg; ctx.fillRect(0, 0, W, H);

      if (season === "spring") drawSun(ctx, W - Math.min(110, W * 0.13), Math.max(86, H * 0.12), 30, t);
      if (season === "summer") drawSun(ctx, Math.min(110, W * 0.13), Math.max(86, H * 0.12), 34, t);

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
            ctx.globalAlpha = p.a; ctx.fillStyle = "#ffffff";
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
            ctx.globalAlpha = 1;
          } else if (p.k === "crystal") {
            ctx.save(); ctx.globalAlpha = p.a; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
            ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.lineWidth = Math.max(1.2, p.r * 0.16); ctx.lineCap = "round";
            for (var k = 0; k < 6; k++) {
              var a2 = k * Math.PI / 3;
              var ex = Math.cos(a2) * p.r, ey = Math.sin(a2) * p.r;
              ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.stroke();
              for (var sgn = -1; sgn <= 1; sgn += 2) {
                var ba = a2 + sgn * 0.9, bx = ex * 0.62, by = ey * 0.62;
                ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(ba) * p.r * 0.3, by + Math.sin(ba) * p.r * 0.3); ctx.stroke();
              }
            }
            ctx.restore();
          } else if (p.k === "petal") {
            ctx.save(); ctx.globalAlpha = p.a; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
            ctx.fillStyle = p.col; ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.58, 0, 0, 6.283); ctx.fill();
            ctx.restore();
          } else { // leaf
            var fl = Math.cos(t * (p.k === "leaf" ? 1.9 : 1.6) + p.flipPh);
            drawLeaf(ctx, p.x, p.y, p.r, p.rot, p.col, fl, p.a);
          }
        } else if (p.k === "bfly") {
          if (dt > 0) { p.ph += p.sp * dt; }
          var bx2 = p.x + Math.sin(p.ph) * p.ax, by2 = p.y + Math.cos(p.ph * 1.7) * p.ay;
          drawButterfly(ctx, bx2, by2, p.s, p.col, t * 11 + i * 1.3, Math.sin(p.ph) * 0.4);
        } else if (p.k === "grass") {
          ctx.save(); ctx.globalAlpha = p.a; ctx.strokeStyle = p.col; ctx.lineWidth = p.w; ctx.lineCap = "round";
          var gx = p.x, gy = H + 4, bend = Math.sin(t * 1.3 + p.ph) * 12 + 5;
          ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + bend * 0.35, gy - p.h * 0.6, gx + bend, gy - p.h); ctx.stroke();
          ctx.restore();
        }
      }
    }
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
  function grantAccess() {
    unlocked = true;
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
        banExtra(banBtn.getAttribute("data-slug"));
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
    // в момент дедлайна (31 декабря 00:00) крестики должны исчезнуть сами
    var msToDeadline = BAN_DEADLINE - Date.now();
    if (msToDeadline > 0 && msToDeadline < 2147483000) {
      setTimeout(function () {
        if (state.extraMode && state.view === "catalog") refreshCatalogKeepScroll();
      }, msToDeadline + 300);
    }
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
        grantAccess();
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
    input.addEventListener("input", function () { if (err) err.hidden = true; });
  }
  function init() {
    if (isUnlocked()) startApp();
    else initLock();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
