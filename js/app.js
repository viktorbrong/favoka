/* ============ Фавока — каталог формочек для мозаики ============ */
(function () {
  "use strict";

  var DATA = window.FAVOKA_DATA || { categories: [], products: [] };
  var CFG = window.FAVOKA_CONFIG || {};
  var PRODUCTS = DATA.products || [];
  var BY_SLUG = {};
  PRODUCTS.forEach(function (p) { BY_SLUG[p.slug] = p; });

  var CART_KEY = "favoka_cart_v2";
  var ORDER_KEY = "favoka_last_order_v1";
  var CAPTIONS = ["С мозаикой", "Пустая форма", "Размеры", "Вид сзади"];

  var state = {
    view: "catalog",
    category: "Все",
    query: "",
    sort: "pop",
    cart: loadCart(),
    orderSuccess: false,
    orderText: "",
    draft: { name: "", contact: "", comment: "" },
    currentSlug: null,
    galleryIdx: 0,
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
    var it = state.cart.filter(function (i) { return i.slug === slug; })[0];
    if (it) it.qty = Math.min(999, it.qty + qty); else state.cart.push({ slug: slug, qty: qty });
    saveCart();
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
    var list = PRODUCTS.filter(function (p) {
      if (state.category !== "Все" && p.category !== state.category) return false;
      if (q && norm(p.name).indexOf(q) === -1) return false;
      return true;
    });
    return list.sort(SORTS[state.sort].fn);
  }

  function cardHTML(p) {
    return (
      '<a class="card" href="#/p/' + encodeURIComponent(p.slug) + '" data-slug="' + p.slug + '">' +
        '<div class="card-img">' +
          '<img src="' + p.imgs[0] + '" alt="' + esc(p.name) + ' — фанерная формочка для мозаики" loading="lazy" decoding="async" width="420" height="420">' +
          '<span class="sku-chip">Арт. ' + esc(p.sku) + '</span>' +
        '</div>' +
        '<div class="card-body">' +
          '<div class="card-name">' + esc(p.name) + '</div>' +
          '<div class="card-meta"><span class="size">' + sizeText(p) + '</span><span class="thick">≈ 7 мм</span></div>' +
        '</div>' +
      '</a>'
    );
  }

  function renderCatalog() {
    state.view = "catalog";
    document.title = "Фавока — формочки из фанеры для мозаики и декора";
    var chips = ['<button class="chip' + (state.category === "Все" ? " active" : "") + '" data-cat="Все" type="button">Все <span>' + PRODUCTS.length + '</span></button>'];
    DATA.categories.forEach(function (c) {
      var n = PRODUCTS.filter(function (p) { return p.category === c; }).length;
      chips.push('<button class="chip' + (state.category === c ? " active" : "") + '" data-cat="' + esc(c) + '" type="button">' + esc(c) + ' <span>' + n + '</span></button>');
    });
    var sortOpts = Object.keys(SORTS).map(function (k) {
      return '<option value="' + k + '"' + (state.sort === k ? " selected" : "") + '>' + SORTS[k].label + '</option>';
    }).join("");

    var app = $("#app");
    app.innerHTML =
      '<section class="cat-head">' +
        '<div>' +
          '<h1>Формочки для мозаики<span class="hide-sm"> и декора</span></h1>' +
          '<p>Фигурки из натуральной фанеры: сверху ободок, снизу — цельное фанерное дно. Общая толщина ≈ 7&nbsp;мм. Насыпайте колотый камень или стекло — и мозаика готова.</p>' +
        '</div>' +
        '<span class="leaf-note"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14zm0 0c2-5 6-8 10-10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Фанера 4 + 4 мм · ' + PRODUCTS.length + ' форм</span>' +
      '</section>' +
      '<div class="chips" role="tablist" aria-label="Категории">' + chips.join("") + '</div>' +
      '<div class="toolbar">' +
        '<div class="result-count" id="resultCount"></div>' +
        '<label class="sort-wrap"><span>Сортировка:</span><select id="sortSelect" aria-label="Сортировка">' + sortOpts + '</select></label>' +
      '</div>' +
      '<div class="grid" id="grid"></div>';

    $("#grid").innerHTML = gridHTML();
    updateCount();

    // events
    $$(".chip", app).forEach(function (ch) {
      ch.addEventListener("click", function () {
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

    if (state.restoreScroll != null) {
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
    renderCatalog();
  }

  // ------------------------------------------------------------ product
  function renderProduct(slug) {
    var p = BY_SLUG[slug];
    if (!p) { location.hash = "#/"; return; }
    state.view = "product";
    state.currentSlug = slug;
    state.galleryIdx = 0;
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
    var similar = PRODUCTS.filter(function (x) { return x.category === p.category && x.slug !== p.slug; }).slice(0, 12);
    if (similar.length < 6) {
      PRODUCTS.forEach(function (x) {
        if (similar.length < 10 && x.slug !== p.slug && !similar.some(function (s) { return s.slug === x.slug; })) similar.push(x);
      });
    }

    $("#app").innerHTML =
      '<nav class="crumbs" aria-label="Навигация">' +
        '<a class="back-link" href="#/" id="backLink">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Все формочки</a>' +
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
          '<p class="p-sub">Формочка для мозаики из колотого камня, стекла и декора. Верхняя часть — ободок из фанеры, нижняя — цельное фанерное дно. Внутри — сплошная форма без перегородок.</p>' +
          '<div class="spec-list">' +
            '<div class="spec-row"><span class="k">Артикул</span><span class="v">' + esc(p.sku) + '</span></div>' +
            '<div class="spec-row"><span class="k">Размер</span><span class="v">' + p.w + ' × ' + p.h + ' мм <small>(Ш × В)</small></span></div>' +
            '<div class="spec-row"><span class="k">Общая толщина</span><span class="v">≈ 7 мм</span></div>' +
            '<div class="spec-row"><span class="k">Нижняя подложка</span><span class="v">фанера ≈ 4 мм</span></div>' +
            '<div class="spec-row"><span class="k">Верхняя часть</span><span class="v">ободок ≈ 4 мм</span></div>' +
            '<div class="spec-row"><span class="k">Материал</span><span class="v">берёзовая фанера</span></div>' +
            '<div class="spec-row"><span class="k">Внутренняя область</span><span class="v">сплошная, без перегородок</span></div>' +
          '</div>' +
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
              '<button class="preset" type="button" data-qty="50">50 шт.</button>' +
            '</div>' +
            '<button class="btn-primary" id="addToCart" type="button">' +
              '<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M4 5h2.2l2.1 10.2a2 2 0 0 0 2 1.6h6.9a2 2 0 0 0 2-1.5L21 8H7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10.5" cy="20" r="1.5" fill="currentColor"/><circle cx="17.5" cy="20" r="1.5" fill="currentColor"/></svg>' +
              '<span id="addLabel">В корзину</span>' +
            '</button>' +
            '<div class="buy-note"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v6M12 7.2v.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Цена не указана: стоимость зависит от партии. Добавьте нужное количество в корзину и оформите заявку — мы свяжемся и рассчитаем заказ.</span></div>' +
          '</div>' +
          '<div class="feature-row">' +
            '<div class="feature"><b>≈ 7 мм</b>общая толщина</div>' +
            '<div class="feature"><b>4 + 4 мм</b>подложка и ободок</div>' +
            '<div class="feature"><b>Без перегородок</b>сплошная форма</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      (similar.length ? '<section class="similar"><h2>Похожие формочки</h2><div class="similar-row">' + similar.map(cardHTML).join("") + '</div></section>' : '');

    initGallery(p);
    initProductControls(p);
    window.scrollTo(0, 0);
  }

  function initGallery(p) {
    var track = $("#gTrack"), counter = $("#gCounter"), caption = $("#gCaption");
    var dots = $$("#gDots .g-dot"), thumbs = $$("#gThumbs .g-thumb"), prev = $("#gPrev"), next = $("#gNext");
    var n = p.imgs.length;
    var idx = 0;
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
    setActive(0);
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
    $$(".preset").forEach(function (b) { b.addEventListener("click", function () { setQty(+b.getAttribute("data-qty")); }); });
    addBtn.addEventListener("click", function () {
      addToCart(p.slug, qty);
      showToast("В корзине: " + p.name + " — " + qty + " шт.");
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
        '<p class="hint">Цены нет на сайте — мы получим заявку, свяжемся с вами и рассчитаем стоимость.</p>' +
        '<div class="field" id="fName"><label for="cName">Ваше имя *</label><input id="cName" name="name" type="text" autocomplete="name" placeholder="Как к вам обращаться" value="' + esc(d.name) + '"></div>' +
        '<div class="field" id="fContact"><label for="cContact">Телефон, Telegram или e-mail *</label><input id="cContact" name="contact" type="text" autocomplete="tel" placeholder="+7 900 000-00-00 или @nickname" value="' + esc(d.contact) + '"></div>' +
        '<div class="field"><label for="cComment">Комментарий</label><textarea id="cComment" name="comment" placeholder="Город, сроки, пожелания к заказу">' + esc(d.comment) + '</textarea></div>' +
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
      var name = $("#cName").value.trim(), contact = $("#cContact").value.trim(), comment = $("#cComment").value.trim();
      state.draft = { name: name, contact: contact, comment: comment };
      var ok = true;
      $("#fName").classList.toggle("error", !name);
      $("#fContact").classList.toggle("error", contact.length < 3);
      if (!name) { ok = false; $("#cName").focus(); }
      else if (contact.length < 3) { ok = false; $("#cContact").focus(); }
      if (!ok) { showToast("Заполните имя и контакт для связи"); return; }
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
    lines.push("Имя: " + state.draft.name);
    lines.push("Контакт: " + state.draft.contact);
    if (state.draft.comment) lines.push("Комментарий: " + state.draft.comment);
    lines.push("");
    lines.push("Дата: " + new Date().toLocaleString("ru-RU"));
    return lines.join("\n");
  }

  function submitOrder() {
    state.orderText = buildOrderText();
    try { localStorage.setItem(ORDER_KEY, state.orderText); } catch (e) {}
    state.orderSuccess = true;
    // cart becomes empty: the order is fixed in the text
    state.cart = [];
    saveCart();
    renderDrawer();
    var db = $("#drawerBody"); if (db) db.scrollTop = 0;
    showToast("Заявка готова — скопируйте и отправьте нам");
  }

  function orderSuccessHTML() {
    var wa = "", tg = "", mail = "";
    var t = state.orderText || "";
    if (CFG.whatsapp) wa = "https://wa.me/" + encodeURIComponent(CFG.whatsapp) + "?text=" + encodeURIComponent(t);
    if (CFG.telegram) tg = "https://t.me/share/url?url=" + encodeURIComponent("https://favoka.ru") + "&text=" + encodeURIComponent(t);
    if (CFG.email) mail = "mailto:" + CFG.email + "?subject=" + encodeURIComponent("Заявка с сайта Фавока") + "&body=" + encodeURIComponent(t);
    return (
      '<div class="order-success">' +
        '<div class="success-icon"><svg viewBox="0 0 24 24" width="38" height="38" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
        '<h3>Заявка готова!</h3>' +
        '<p>Мы сохранили её в этом браузере. Скопируйте текст и отправьте нам удобным способом — менеджер свяжется с вами, уточнит детали и рассчитает заказ.</p>' +
        '<textarea class="order-text" id="orderText" readonly>' + esc(t) + '</textarea>' +
        '<div class="order-btns">' +
          '<button class="btn-primary sm" type="button" id="copyOrder"><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8" fill="none" stroke="currentColor" stroke-width="2"/></svg>Скопировать заявку</button>' +
          (wa ? '<a class="btn-primary light sm" href="' + wa + '" target="_blank" rel="noopener">Отправить в WhatsApp</a>' : '') +
          (tg ? '<a class="btn-primary light sm" href="' + tg + '" target="_blank" rel="noopener">Отправить в Telegram</a>' : '') +
          (mail ? '<a class="btn-primary light sm" href="' + mail + '">Отправить на e-mail</a>' : '') +
          '<button class="btn-ghost" type="button" id="finishOrder">Продолжить покупки</button>' +
        '</div>' +
      '</div>'
    );
  }

  function bindOrderSuccess() {
    var copyBtn = $("#copyOrder");
    if (copyBtn) copyBtn.addEventListener("click", function () {
      var text = state.orderText || "";
      function done() { showToast("Заявка скопирована в буфер обмена"); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, fallback);
      } else fallback();
      function fallback() {
        var ta = $("#orderText"); ta.focus(); ta.select();
        try { document.execCommand("copy"); done(); } catch (e) { showToast("Выделите текст и скопируйте вручную"); }
      }
    });
    var fin = $("#finishOrder");
    if (fin) fin.addEventListener("click", function () { closeDrawer(); if (state.view !== "catalog") location.hash = "#/"; });
  }

  function openDrawer() {
    state.orderSuccess = false;
    if (!state.cart.length) state.draft = state.draft || { name: "", contact: "", comment: "" };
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
    } else {
      var saved = null;
      try { saved = Number(sessionStorage.getItem("favoka_cat_scroll") || ""); } catch (e) {}
      // restore only when coming back from a product
      state.restoreScroll = (state.view === "product" && saved) ? saved : null;
      renderCatalog();
    }
  }

  function init() {
    $("#year").textContent = new Date().getFullYear();
    initSearch();
    $("#cartBtn").addEventListener("click", openDrawer);
    $("#drawerClose").addEventListener("click", closeDrawer);
    $("#overlay").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("#drawer").classList.contains("open")) closeDrawer(); });
    // save catalog scroll position continuously
    window.addEventListener("scroll", function () { if (state.view === "catalog") window.__catScroll = window.scrollY || 0; }, { passive: true });
    updateBadge();
    window.addEventListener("hashchange", router);
    router();
    // if fonts/layout shift, make sure first image loaded nicely (no-op)
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
