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
    restoreScroll: null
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

  function cardHTML(p) {
    var ci = state.cardImg || 0;
    return (
      '<a class="card" href="#/p/' + encodeURIComponent(p.slug) + '" data-slug="' + p.slug + '">' +
        '<div class="card-img">' +
          '<img src="' + p.imgs[ci] + '" alt="' + esc(p.name) + ' — ' + CAPTIONS[ci] + '" loading="lazy" decoding="async" width="420" height="420">' +
          '<span class="sku-chip">Арт. ' + esc(p.sku) + '</span>' +
        '</div>' +
        '<div class="card-body">' +
          '<div class="card-name">' + esc(p.name) + '</div>' +
          '<div class="card-meta"><span class="size">' + sizeText(p) + '</span><span class="thick">≈ 7 мм</span></div>' +
        '</div>' +
      '</a>'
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
    var src = wantExtra ? (EXTRA.products || []) : PRODUCTS;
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
    var pool = p.extra ? (EXTRA.products || []) : PRODUCTS;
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

  function startApp() {
    document.body.classList.remove("locked");
    var ls = $("#lockScreen"); if (ls) ls.hidden = true;
    // старое «запомнить пароль» больше не используется
    try { localStorage.removeItem("favoka_access_v1"); } catch (e) {}
    $("#year").textContent = new Date().getFullYear();
    initVisitCounter();
    initSearch();
    syncTopbarHeight();
    window.addEventListener("resize", syncTopbarHeight);
    window.addEventListener("load", syncTopbarHeight);
    var exb = $("#extraBtn"); if (exb) exb.addEventListener("click", onExtraBtnClick);
    $("#cartBtn").addEventListener("click", openDrawer);
    $("#drawerClose").addEventListener("click", closeDrawer);
    $("#overlay").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("#drawer").classList.contains("open")) closeDrawer(); });
    // save catalog scroll position continuously
    window.addEventListener("scroll", function () { if (state.view === "catalog") window.__catScroll = window.scrollY || 0; }, { passive: true });
    updateBadge();
    window.addEventListener("hashchange", router);
    router();
    var lockBtn = $("#lockSite"); if (lockBtn) lockBtn.addEventListener("click", lockSite);
  }
  function initLock() {
    var form = $("#lockForm"), input = $("#lockInput"), err = $("#lockError");
    if (!form || !input) { startApp(); return; }
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 80);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = normalizePass(input.value);
      if (v !== "" && ALLOWED_PASSWORDS.indexOf(v) !== -1) {
        grantAccess();
        startApp();
      } else {
        if (err) err.hidden = false;
        input.value = "";
        try { input.focus(); } catch (e2) {}
        var card = form.closest(".lock-card");
        if (card) { card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake"); }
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
