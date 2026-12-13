(() => {
  "use strict";

  /** Artist / organizer names of an event; several are stored as "A; B". */
  const splitNames = (v) => [...new Set(String(v || "").split(";").map((x) => x.trim()).filter(Boolean))];

  const SETTINGS_KEY = "events-site-settings-v1";
  const ALL_VIEWS = ["cards", "rails", "table", "posters", "calendar", "directory", "map", "starred"];
  const ALL_FILTERS = ["search", "categories", "venues", "toggles"];
  const VIEW_LABELS = {
    cards: "Cards",
    rails: "Rails",
    table: "Table",
    posters: "Posters",
    calendar: "Calendar",
    directory: "Directory",
    map: "Map",
    starred: "Starred",
  };
  const FILTER_LABELS = {
    search: "Search",
    categories: "Categories",
    venues: "Venues",
    toggles: "Event toggles",
  };
  const CAL_MODES = ["month", "week", "day", "agenda"];
  const RAILS_LAYOUTS = ["days", "cards"];
  const THEMES = ["light", "dark", "system"];
  const THEME_LABELS = { light: "Light", dark: "Dark", system: "System" };
  const THEME_ICON_PATHS = {
    light:
      "M6.76 4.84l-1.8-1.79-1.41 1.41 1.79 1.8 1.42-1.42zM1 13h3v-2H1v2zm10-9h2V1h-2v3zm9.04-.55l-1.41-1.41-1.79 1.8 1.41 1.41 1.79-1.8zM17.24 18.16l1.79 1.8 1.41-1.41-1.8-1.79-1.4 1.4zM20 11v2h3v-2h-3zm-8 9h2v3h-2v-3zM4.96 19.55l1.41 1.41 1.79-1.8-1.41-1.41-1.79 1.8zM12 6a6 6 0 1 0 0 12A6 6 0 0 0 12 6z",
    dark: "M12 2a10 10 0 1 0 10 10A8 8 0 0 1 12 2z",
    system:
      "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9H4V6zm0 11h16v1a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1zm6 2h4v1h-4v-1z",
  };
  const LANG_FLAGS = { en: "icons/flag-gb.svg", el: "icons/flag-gr.svg" };

  const state = {
    data: null,
    events: [],
    filtered: [],
    view: "cards",
    density: "cards",
    calMode: "month",
    railsLayout: "days",
    railsHorizon: "",
    railsLoading: false,
    focusMonth: null,
    agendaDay: "",
    categories: new Set(),
    venues: new Set(),
    catMode: "or",
    search: "",
    dateFrom: "",
    dateTo: "",
    hideAllDay: false,
    hideMultiDay: false,
    starred: new Set(),
    cardsPerRow: 3,
    groupToolbar: true,
    lang: "en",
    theme: "system",
    rawEvents: [],
    enabledViews: new Set(ALL_VIEWS),
    hiddenViews: new Set(),
    hiddenFilters: new Set(),
    printEnabled: true,
    prevView: "cards",
    map: null,
    clusters: null,
    mapHome: null,
    mapSelectedId: null,
    miniMap: null,
    calendar: null,
    selected: null,
    heroSrc: "",
    deferredInstall: null,
    _ignoreDatesSet: false,
    artists: {},
    organizers: {},
    venueCatalog: {},
    entity: null,
    entityFromEventId: null,
    detailFromEntity: null,
    directoryTab: "artists",
    directorySearch: "",
    directorySort: "count",
    entityInfoCollapsed: false,
    barsBottom: false,
    /* List order: "date" (soonest first) or "grouped" (groups in groupOrder, each by date). */
    listOrder: "date",
    groupOrder: ["oneoff", "ongoing", "weekly"],
  };

  const GROUP_KEYS = ["oneoff", "ongoing", "weekly"];
  const GROUP_LABELS = { oneoff: "One-off events", ongoing: "Ongoing (exhibitions, runs)", weekly: "Weekly / recurring" };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  function parseEnabledViews() {
    const list = window.SITE_VIEWS;
    if (Array.isArray(list) && list.length) {
      const set = new Set();
      list.forEach((row) => {
        if (!Array.isArray(row) || row.length < 2) return;
        const name = String(row[0] || "").toLowerCase();
        if (ALL_VIEWS.includes(name) && row[1]) set.add(name);
      });
      return set.size ? set : new Set(ALL_VIEWS);
    }
    const raw = (document.body.dataset.views || "").trim();
    if (!raw) return new Set(ALL_VIEWS);
    const set = new Set(
      raw
        .split(/[\s,]+/)
        .map((v) => v.trim().toLowerCase())
        .filter((v) => ALL_VIEWS.includes(v))
    );
    return set.size ? set : new Set(ALL_VIEWS);
  }

  function parsePrintEnabled() {
    if (typeof window.SITE_PRINT === "boolean") return window.SITE_PRINT;
    const raw = (document.body.dataset.print || "true").trim().toLowerCase();
    return !["0", "false", "off", "no"].includes(raw);
  }

  function applyViewConfig() {
    $$(".top .views > .view-btn").forEach((btn) => {
      btn.classList.toggle("hidden", !viewIsAvailable(btn.dataset.view));
    });
    $$(".top-view-btn").forEach((btn) => {
      btn.classList.toggle("hidden", !viewIsAvailable(btn.dataset.view));
    });
    syncViewsDropdown();
    updatePrintButton();
    applyFilterVisibility();
    requestAnimationFrame(refreshHScrollFades);
  }

  function viewIsAvailable(name) {
    return state.enabledViews.has(name) && !state.hiddenViews.has(name);
  }

  function applyFilterVisibility() {
    ALL_FILTERS.forEach((key) => {
      $$(`[data-filter="${key}"]`).forEach((el) => {
        el.classList.toggle("ui-hidden", state.hiddenFilters.has(key));
      });
    });
    const catsBtn = $("#btn-cats");
    if (catsBtn) catsBtn.classList.toggle("ui-hidden", state.hiddenFilters.has("categories"));
    const venuesBtn = $("#btn-venues");
    if (venuesBtn) venuesBtn.classList.toggle("ui-hidden", state.hiddenFilters.has("venues"));
    const togglesBtn = $("#btn-event-toggles");
    if (togglesBtn) togglesBtn.classList.toggle("ui-hidden", state.hiddenFilters.has("toggles"));
    requestAnimationFrame(refreshHScrollFades);
  }

  function viewLabel(name) {
    const btn = $(`.top .views > .view-btn[data-view="${name}"]`);
    return (btn && btn.textContent.trim()) || name;
  }

  function syncViewsDropdown() {
    $$(".top .views > .view-btn").forEach((btn) => {
      const on = btn.dataset.view === state.view;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function closeViewsDropdown() {}

  function closeLangDropdown() {
    $("#lang-dd-menu")?.classList.add("hidden");
    $("#lang-dd-btn")?.setAttribute("aria-expanded", "false");
  }

  function closeThemeDropdown() {
    $("#theme-dd-menu")?.classList.add("hidden");
    $("#theme-dd-btn")?.setAttribute("aria-expanded", "false");
  }

  function closeActionDropdowns() {
    closeLangDropdown();
    closeThemeDropdown();
    closeShareDropdown();
  }

  function toggleLangDropdown(e) {
    if (e) e.stopPropagation();
    const menu = $("#lang-dd-menu");
    const btn = $("#lang-dd-btn");
    if (!menu || !btn) return;
    const open = menu.classList.contains("hidden");
    closeThemeDropdown();
    if (open) {
      menu.classList.remove("hidden");
      btn.setAttribute("aria-expanded", "true");
    } else {
      closeLangDropdown();
    }
  }

  function toggleThemeDropdown(e) {
    if (e) e.stopPropagation();
    const menu = $("#theme-dd-menu");
    const btn = $("#theme-dd-btn");
    if (!menu || !btn) return;
    const open = menu.classList.contains("hidden");
    closeLangDropdown();
    if (open) {
      menu.classList.remove("hidden");
      btn.setAttribute("aria-expanded", "true");
    } else {
      closeThemeDropdown();
    }
  }

  function bindLongPress(el, { onShort, onLong, ms = 550 } = {}) {
    if (!el) return;
    const MOVE_PX = 10;
    let timer = null;
    let firedLong = false;
    let settled = false;
    let moved = false;
    let x0 = 0;
    let y0 = 0;
    const clear = () => {
      if (timer != null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    const settleShort = (e) => {
      if (settled || moved || firedLong) return;
      settled = true;
      clear();
      if (onShort) onShort(e);
    };
    el.addEventListener("pointerdown", (e) => {
      if (e.button != null && e.button !== 0) return;
      firedLong = false;
      settled = false;
      moved = false;
      x0 = e.clientX;
      y0 = e.clientY;
      clear();
      timer = setTimeout(() => {
        if (settled || moved) return;
        settled = true;
        firedLong = true;
        clear();
        try {
          window.getSelection()?.removeAllRanges();
        } catch (_) {}
        if (onLong) onLong(e);
      }, ms);
    });
    el.addEventListener("pointermove", (e) => {
      if (settled || moved) return;
      if (Math.hypot(e.clientX - x0, e.clientY - y0) > MOVE_PX) {
        moved = true;
        clear();
      }
    });
    el.addEventListener("pointerup", settleShort);
    // Android may cancel instead of pointerup — fire short once if still a tap.
    el.addEventListener("pointercancel", settleShort);
    el.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "touch") return;
      clear();
    });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  function bindSwipeCycle(el, { onCycle, onTap, threshold = 28 } = {}) {
    if (!el) return;
    let x0 = null;
    let y0 = null;
    let pid = null;
    el.addEventListener("pointerdown", (e) => {
      if (e.button != null && e.button !== 0) return;
      x0 = e.clientX;
      y0 = e.clientY;
      pid = e.pointerId;
      try {
        el.setPointerCapture(e.pointerId);
      } catch (_) {}
    });
    const finish = (e) => {
      if (x0 == null || (pid != null && e.pointerId !== pid)) return;
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      x0 = null;
      y0 = null;
      pid = null;
      if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * 1.2) {
        e.preventDefault();
        e.stopPropagation();
        if (onCycle) onCycle(dx < 0 ? 1 : -1);
        return;
      }
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && onTap) onTap(e);
    };
    el.addEventListener("pointerup", finish);
    el.addEventListener("pointercancel", () => {
      x0 = null;
      y0 = null;
      pid = null;
    });
  }

  function cycleLang(dir) {
    const langs = ["en", "el"];
    const i = Math.max(0, langs.indexOf(state.lang));
    setLang(langs[(i + dir + langs.length) % langs.length]);
  }

  function cycleTheme(dir) {
    const i = Math.max(0, THEMES.indexOf(state.theme));
    setTheme(THEMES[(i + dir + THEMES.length) % THEMES.length]);
  }

  function applyToolbarLayout() {
    document.body.classList.remove("toolbar-rail");
    requestAnimationFrame(refreshHScrollFades);
  }

  function updateTogglesButton() {
    const btn = $("#btn-event-toggles");
    if (!btn) return;
    btn.classList.toggle("active", state.hideAllDay || state.hideMultiDay);
  }

  function updatePrintButton() {
    const btn = $("#btn-print");
    if (!btn) return;
    const on = Boolean(state.printEnabled) && state.view !== "rails";
    btn.disabled = !on;
    btn.setAttribute("aria-disabled", on ? "false" : "true");
    btn.title = on ? "Print" : "Print not available in this view";
    btn.classList.remove("hidden");
  }

  function siteShareUrl() {
    return `${location.origin}${location.pathname}${location.search}`;
  }

  function closeShareDropdown() {
    $("#share-dd-menu")?.classList.add("hidden");
    $("#btn-share-site")?.setAttribute("aria-expanded", "false");
  }

  function openShareDropdown() {
    const menu = $("#share-dd-menu");
    const btn = $("#btn-share-site");
    if (!menu || !btn) return;
    const url = siteShareUrl();
    const title = document.title || "Events";
    const wa = menu.querySelector('[data-site-share="whatsapp"]');
    const fb = menu.querySelector('[data-site-share="facebook"]');
    const x = menu.querySelector('[data-site-share="x"]');
    const mail = menu.querySelector('[data-site-share="mail"]');
    if (wa) wa.href = `https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`;
    if (fb) fb.href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
    if (x) x.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`;
    if (mail) mail.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`;
    const nativeBtn = menu.querySelector('[data-site-share="native"]');
    if (nativeBtn) nativeBtn.classList.toggle("hidden", !navigator.share);
    menu.classList.remove("hidden");
    btn.setAttribute("aria-expanded", "true");
  }

  function toggleShareDropdown(e) {
    if (e) e.stopPropagation();
    closeLangDropdown();
    closeThemeDropdown();
    const menu = $("#share-dd-menu");
    if (!menu) return;
    if (menu.classList.contains("hidden")) openShareDropdown();
    else closeShareDropdown();
  }

  async function shareSiteNative() {
    const url = siteShareUrl();
    const title = document.title || "Events";
    if (!navigator.share) return false;
    try {
      await navigator.share({ title, url, text: title });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function onShareSiteClick(e) {
    if (e) e.stopPropagation();
    /* Coarse + Web Share: system sheet only (dismiss must not open desktop menu). */
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      await shareSiteNative();
      closeShareDropdown();
      return;
    }
    toggleShareDropdown(e);
  }

  function firstEnabledView() {
    return ALL_VIEWS.find((v) => viewIsAvailable(v)) || "cards";
  }

  function firstEnabledBrowseView() {
    return (
      ["cards", "rails", "table", "posters", "calendar"].find((v) => viewIsAvailable(v)) ||
      firstEnabledView()
    );
  }

  function toggleTopView(name) {
    if (!name) return;
    if (name === "list") name = "cards";
    if (state.view === name) {
      setView(state.prevView || firstEnabledBrowseView());
      return;
    }
    if (state.view !== "map" && state.view !== "starred") {
      state.prevView = state.view;
    }
    setView(name);
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return;
      if (data.view === "list") data.view = "cards";
      if (ALL_VIEWS.includes(data.view)) state.view = data.view;
      state.density = state.view === "table" ? "table" : "cards";
      const month = data.focusMonth || data.listMonth;
      if (typeof month === "string" && /^\d{4}-\d{2}$/.test(month)) state.focusMonth = month;
      if (Array.isArray(data.categories)) state.categories = new Set(data.categories.filter(Boolean));
      if (Array.isArray(data.venues)) state.venues = new Set(data.venues.filter(Boolean));
      else if (typeof data.location === "string" && data.location) state.venues = new Set([data.location]);
      if (typeof data.search === "string") state.search = data.search;
      if (typeof data.dateFrom === "string") state.dateFrom = data.dateFrom;
      if (typeof data.dateTo === "string") state.dateTo = data.dateTo;
      state.hideAllDay = Boolean(data.hideAllDay);
      state.hideMultiDay = Boolean(data.hideMultiDay);
      if (Array.isArray(data.starred)) {
        state.starred = new Set(data.starred.filter(Boolean).map(String));
      }
      if ([1, 2, 3].includes(Number(data.cardsPerRow))) {
        state.cardsPerRow = Number(data.cardsPerRow);
      } else if (Number(data.cardsPerRow) === 4) {
        state.cardsPerRow = 3;
      }
      if (typeof data.groupToolbar === "boolean") state.groupToolbar = data.groupToolbar;
      if (data.lang === "en" || data.lang === "el") state.lang = data.lang;
      if (THEMES.includes(data.theme)) state.theme = data.theme;
      if (CAL_MODES.includes(data.calMode)) state.calMode = data.calMode;
      if (RAILS_LAYOUTS.includes(data.railsLayout)) state.railsLayout = data.railsLayout;
      if (typeof data.railsHorizon === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.railsHorizon)) {
        state.railsHorizon = data.railsHorizon;
      }
      if (data.catMode === "and" || data.catMode === "or") state.catMode = data.catMode;
      if (Array.isArray(data.hiddenViews)) {
        state.hiddenViews = new Set(data.hiddenViews.filter((v) => ALL_VIEWS.includes(v)));
      }
      if (Array.isArray(data.hiddenFilters)) {
        state.hiddenFilters = new Set(data.hiddenFilters.filter((v) => ALL_FILTERS.includes(v)));
      }
      if (typeof data.barsBottom === "boolean") state.barsBottom = data.barsBottom;
      if (typeof data.entityInfoCollapsed === "boolean") {
        state.entityInfoCollapsed = data.entityInfoCollapsed;
      }
      if (data.listOrder === "date" || data.listOrder === "grouped") state.listOrder = data.listOrder;
      if (Array.isArray(data.groupOrder)) {
        const order = data.groupOrder.filter((k) => GROUP_KEYS.includes(k));
        GROUP_KEYS.forEach((k) => {
          if (!order.includes(k)) order.push(k);
        });
        state.groupOrder = order;
      }
      if (data.directorySort === "count" || data.directorySort === "az") state.directorySort = data.directorySort;
    } catch (_) {
      /* ignore */
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          view: state.view,
          focusMonth: state.focusMonth,
          categories: [...state.categories],
          venues: [...state.venues],
          catMode: state.catMode,
          search: state.search,
          dateFrom: state.dateFrom,
          dateTo: state.dateTo,
          hideAllDay: state.hideAllDay,
          hideMultiDay: state.hideMultiDay,
          starred: [...state.starred],
          cardsPerRow: state.cardsPerRow,
          groupToolbar: state.groupToolbar,
          lang: state.lang,
          theme: state.theme,
          calMode: state.calMode,
          railsLayout: state.railsLayout,
          railsHorizon: state.railsHorizon,
          hiddenViews: [...state.hiddenViews],
          hiddenFilters: [...state.hiddenFilters],
          entityInfoCollapsed: state.entityInfoCollapsed,
          barsBottom: state.barsBottom,
          listOrder: state.listOrder,
          groupOrder: state.groupOrder,
          directorySort: state.directorySort,
        })
      );
    } catch (_) {
      /* ignore */
    }
  }

  function pickLocalized(ev, base) {
    const active = (ev[base] || "").trim();
    const original = (ev[`${base}Original`] || "").trim();
    const translated = (ev[`${base}Translated`] || "").trim();
    if (state.lang === "el") return original || active || translated;
    return translated || active || original;
  }

  function projectEvent(ev) {
    return {
      ...ev,
      title: pickLocalized(ev, "title"),
      notes: pickLocalized(ev, "notes"),
      location:
        state.lang === "el"
          ? (ev.locationOriginal || ev.location || ev.locationTranslated || "").trim()
          : (ev.locationTranslated || ev.location || ev.locationOriginal || "").trim(),
    };
  }

  function rebuildEventsFromLang() {
    const source = state.rawEvents.length
      ? state.rawEvents
      : Array.isArray(state.data && state.data.events)
        ? state.data.events
        : [];
    state.events = source.map(projectEvent).sort(sortSoonest);
  }

  function priceShouldShow(price) {
    return Boolean(String(price || "").trim());
  }

  function parseMediaGrid(text) {
    const raw = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (!raw.trim()) return [];
    const rows = [];
    for (const line of raw.split("\n")) {
      const stripped = line.trim();
      if (!stripped) {
        if (rows.length && rows[rows.length - 1].length) rows.push([]);
        continue;
      }
      const tokens = stripped.split(/\s+/).filter(Boolean);
      if (!tokens.length) continue;
      if (rows.length && rows[rows.length - 1].length === 0) rows[rows.length - 1] = tokens;
      else rows.push(tokens);
    }
    return rows.filter((r) => r.length);
  }

  function youtubeId(token) {
    const m = String(token || "").match(
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/i
    );
    return m ? m[1] : "";
  }

  function vimeoId(token) {
    const m = String(token || "").match(/vimeo\.com\/(?:video\/)?(\d+)/i);
    return m ? m[1] : "";
  }

  function resolveMediaSrc(token) {
    const t = String(token || "").trim();
    if (!t) return "";
    if (/^https?:\/\//i.test(t)) return t;
    if (t.startsWith("img/") || t.startsWith("icons/") || t.startsWith("data/")) return t;
    if (t.startsWith("docs/img/")) return t.slice(5);
    if (t.includes("/") || /\.(jpe?g|png|gif|webp|avif|svg)$/i.test(t)) {
      return t.replace(/^docs\//, "");
    }
    return t;
  }

  function renderMediaGrid(host, mediaText) {
    if (!host) return;
    host.innerHTML = "";
    const rows = Array.isArray(mediaText) ? mediaText : parseMediaGrid(mediaText);
    if (!rows.length) {
      host.classList.add("hidden");
      return;
    }
    host.classList.remove("hidden");
    rows.forEach((tokens) => {
      const row = document.createElement("div");
      row.className = "media-grid-row";
      tokens.forEach((token) => {
        const cell = document.createElement("div");
        cell.className = "media-grid-cell";
        const yt = youtubeId(token);
        const vim = vimeoId(token);
        if (yt) {
          const iframe = document.createElement("iframe");
          iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(yt)}`;
          iframe.title = "YouTube";
          iframe.allow =
            "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
          iframe.allowFullscreen = true;
          cell.appendChild(iframe);
        } else if (vim) {
          const iframe = document.createElement("iframe");
          iframe.src = `https://player.vimeo.com/video/${encodeURIComponent(vim)}`;
          iframe.title = "Vimeo";
          iframe.allow = "autoplay; fullscreen; picture-in-picture";
          iframe.allowFullscreen = true;
          cell.appendChild(iframe);
        } else {
          const src = resolveMediaSrc(token);
          const img = document.createElement("img");
          img.src = src;
          img.alt = "";
          img.loading = "lazy";
          img.addEventListener("click", () => openLightbox(src, ""));
          cell.appendChild(img);
        }
        row.appendChild(cell);
      });
      host.appendChild(row);
    });
  }

  function entityKindLabel(kind) {
    if (kind === "artist") return state.lang === "el" ? "Καλλιτέχνης" : "Artist";
    if (kind === "venue") return state.lang === "el" ? "Χώρος" : "Venue";
    return state.lang === "el" ? "Διοργανωτής" : "Organizer";
  }

  function findEntity(kind, name) {
    const key = String(name || "").trim();
    if (!key) return null;
    const store =
      kind === "artist"
        ? state.artists
        : kind === "organizer"
          ? state.organizers
          : state.venueCatalog;
    const hit = store && store[key];
    if (hit) return { ...hit, name: hit.name || key, kind };
    return { name: key, kind, notes: "", website: "", media: "", mediaRows: [] };
  }

  function eventsForEntity(kind, name) {
    const key = String(name || "").trim();
    if (!key) return [];
    return state.events.filter((ev) => {
      if (kind === "artist") return splitNames(ev.artist).includes(key);
      if (kind === "organizer") return splitNames(ev.organizer).includes(key);
      return (ev.locationKey || "").trim() === key || (ev.location || "").trim() === key;
    });
  }

  function entityDisplayName(ent) {
    if (!ent) return "";
    const key = (ent.name || "").trim();
    const original = (ent.nameOriginal || key).trim();
    const translated = (ent.nameTranslated || "").trim();
    if (state.lang === "el") return original || translated || key;
    return translated || original || key;
  }

  function closeEntity() {
    const panel = $("#entity");
    if (!panel) return;
    panel.classList.add("hidden");
    const sheet = panel.querySelector(".entity-sheet");
    if (sheet) {
      sheet.classList.remove("is-dragging");
      sheet.style.transform = "";
    }
    state.entity = null;
    state.entityFromEventId = null;
    const back = $("[data-entity-back]");
    if (back) back.classList.add("hidden");
    if (/^#(a|v|o)=/.test(location.hash)) {
      history.replaceState(null, "", location.pathname + location.search);
    }
    unlockDetailPageScroll();
  }

  function openEntity(kind, name, { fromEventId = null } = {}) {
    const ent = findEntity(kind, name);
    if (!ent) return;
    const fromId =
      fromEventId ||
      (state.selected && state.selected.id) ||
      state.entityFromEventId ||
      null;
    closeDetail();
    closeMapSheet();
    state.entityFromEventId = fromId;
    state.entity = { kind, name: ent.name };
    const hashKey = kind === "artist" ? "a" : kind === "organizer" ? "o" : "v";
    location.hash = `${hashKey}=${encodeURIComponent(ent.name)}`;
    const panel = $("#entity");
    panel.classList.remove("hidden");
    lockDetailPageScroll();
    const back = $("[data-entity-back]");
    if (back) back.classList.toggle("hidden", !state.entityFromEventId);
    $("#entity-kicker").textContent = entityKindLabel(kind);
    $("#entity-title").textContent = entityDisplayName(ent);
    const meta = $("#entity-meta");
    const bits = [];
    if (kind === "artist" && ent.genre) bits.push(ent.genre);
    const alt =
      state.lang === "el"
        ? (ent.nameTranslated || "").trim()
        : (ent.nameOriginal || ent.name || "").trim();
    const shown = entityDisplayName(ent);
    if (alt && alt !== shown) bits.push(alt);
    meta.textContent = bits.join(" · ");
    meta.classList.toggle("hidden", !bits.length);
    const web = $("#entity-website");
    if (ent.website) {
      const href = /^https?:\/\//i.test(ent.website) ? ent.website : `https://${ent.website}`;
      web.href = href;
      web.textContent = ent.website.replace(/^https?:\/\//i, "");
      web.classList.remove("hidden");
    } else {
      web.removeAttribute("href");
      web.classList.add("hidden");
    }
    const notesEl = $("#entity-notes");
    const notesHtml = formatNotesHtml(ent.notes || "");
    if (notesHtml) {
      notesEl.innerHTML = notesHtml;
      notesEl.classList.remove("hidden");
    } else {
      notesEl.textContent = "";
      notesEl.classList.add("hidden");
    }
    renderMediaGrid($("#entity-media"), ent.mediaRows && ent.mediaRows.length ? ent.mediaRows : ent.media);
    const list = $("#entity-events");
    const empty = $("#entity-events-empty");
    list.innerHTML = "";
    const upcoming = eventsForEntity(kind, ent.name);
    empty.classList.toggle("hidden", upcoming.length > 0);
    upcoming.forEach((ev) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "entity-event-card";
      const thumb = document.createElement("span");
      thumb.className = "entity-event-thumb";
      const src = imageUrl(ev, true) || imageUrl(ev, false);
      if (src) thumb.style.backgroundImage = `url('${escapeAttr(src)}')`;
      const title = document.createElement("span");
      title.className = "entity-event-title";
      title.textContent = ev.title || "Untitled";
      const when = document.createElement("span");
      when.className = "entity-event-when";
      when.textContent = fmtWhen(ev);
      btn.append(thumb, title, when);
      btn.addEventListener("click", () => {
        const fromEntity = { kind, name: ent.name };
        closeEntity();
        openDetail(ev.id, { fromEntity });
      });
      list.appendChild(btn);
    });
    const infoFold = $('[data-entity-fold="info"]');
    if (infoFold) infoFold.open = !state.entityInfoCollapsed;
    const upcomingFold = $('[data-entity-fold="upcoming"]');
    if (upcomingFold) upcomingFold.open = true;
  }

  function syncLangButtons() {
    const flag = $("#lang-dd-flag");
    if (flag) flag.src = LANG_FLAGS[state.lang] || LANG_FLAGS.en;
    const btn = $("#lang-dd-btn");
    if (btn) {
      btn.title = state.lang === "el" ? "Ελληνικά" : "English";
      btn.setAttribute("aria-label", btn.title);
    }
    $$("#lang-dd-menu [data-lang]").forEach((item) => {
      item.classList.toggle("active", item.dataset.lang === state.lang);
    });
    document.documentElement.lang = state.lang === "el" ? "el" : "en";
  }

  function syncThemeUi() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const icon = $("#theme-dd-icon");
    if (icon) {
      const path = THEME_ICON_PATHS[state.theme] || THEME_ICON_PATHS.system;
      icon.innerHTML = `<path fill="currentColor" d="${path}"/>`;
    }
    const btn = $("#theme-dd-btn");
    if (btn) {
      btn.title = THEME_LABELS[state.theme] || "Theme";
      btn.setAttribute("aria-label", btn.title);
    }
    $$("#theme-dd-menu [data-theme-choice]").forEach((item) => {
      item.classList.toggle("active", item.dataset.themeChoice === state.theme);
    });
  }

  function setTheme(theme) {
    if (!THEMES.includes(theme)) return;
    state.theme = theme;
    syncThemeUi();
    saveSettings();
    closeThemeDropdown();
  }

  function setLang(lang) {
    if (lang !== "en" && lang !== "el") return;
    const changed = state.lang !== lang;
    state.lang = lang;
    if (changed) state.venues.clear();
    rebuildEventsFromLang();
    syncLangButtons();
    saveSettings();
    renderCategoryPicker();
    renderLocationFilter();
    applyFilters();
    tickClock();
    renderUpdateInfo();
    if (state.selected) {
      const id = state.selected.id;
      if (!$("#detail").classList.contains("hidden")) openDetail(id, { keepFromEntity: true });
    }
    if (state.entity && $("#entity") && !$("#entity").classList.contains("hidden")) {
      openEntity(state.entity.kind, state.entity.name, {
        fromEventId: state.entityFromEventId,
      });
    }
    if (state.view === "directory") renderDirectory();
    closeLangDropdown();
  }

  function applySettingsToForm() {
    $("#search").value = state.search || "";
    $("#date-from").value = state.dateFrom || "";
    $("#date-to").value = state.dateTo || "";
    $("#hide-allday").checked = state.hideAllDay;
    $("#hide-multiday").checked = state.hideMultiDay;
    updateHideToggleCounts();
    updateTogglesButton();
    applyCardsPerRow();
    applyBarsBottom();
  }

  /* Settings → Top bars at the bottom (thumb reach on phones). */
  /* Pinch zoom on, text selection off unless chosen in Settings → Touch (rhodes-kit, shared by the Rhodes apps). */
  if (window.RK && window.RK.applyViewPrefs) window.RK.applyViewPrefs({ zoom: true, select: false });

  function applyBarsBottom() {
    document.body.classList.toggle("bars-bottom", !!state.barsBottom);
    const top = $(".top");
    if (!top || top._barsObs || typeof ResizeObserver === "undefined") return;
    top._barsObs = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--top-h", `${top.offsetHeight}px`)
    );
    top._barsObs.observe(top);
  }

  /* Logo = home: the first view, this month, no search or filters, back to the top. */
  function goHome() {
    clearCategoryFilter();
    clearLocationFilter();
    state.hideAllDay = false;
    state.hideMultiDay = false;
    const a = $("#hide-allday");
    const m = $("#hide-multiday");
    if (a) a.checked = false;
    if (m) m.checked = false;
    updateTogglesButton();
    state.search = "";
    const input = $("#search");
    if (input) input.value = "";
    state.focusMonth = monthKeyFromDate(new Date());
    syncRangeToFocusMonth();
    updateRangeBtn();
    setView(firstEnabledView());
    applyFilters();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyCardsPerRow() {
    const n = [1, 2, 3].includes(state.cardsPerRow) ? state.cardsPerRow : 3;
    state.cardsPerRow = n;
    document.documentElement.style.setProperty("--cards-per-row", String(n));
  }

  function updateRangeBtn() {
    /* date control lives in month picker */
  }

  function todayISO() {
    return isoDate(new Date());
  }

  function isoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function parseISO(value) {
    if (!value) return null;
    const [y, m, d] = value.split("-").map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }

  function addDays(date, n) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + n);
    return d;
  }

  function eventExplicitDates(ev) {
    const raw = (ev && ev.dates) || [];
    if (!Array.isArray(raw) || !raw.length) return [];
    return [...new Set(raw.map((d) => String(d || "").slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  }

  function eventStart(ev) {
    const picked = eventExplicitDates(ev);
    if (picked.length) return picked[0];
    return ev.date || "";
  }

  function eventEnd(ev) {
    const picked = eventExplicitDates(ev);
    if (picked.length) return picked[picked.length - 1];
    return ev.endDate || ev.date || "";
  }

  function isMultiDay(ev) {
    return eventExplicitDates(ev).length > 1 || Boolean(ev.endDate && ev.endDate !== ev.date);
  }

  function isAllDay(ev) {
    return !(ev.time || "").trim();
  }

  /** Within one calendar day: multi all-day → all-day → multi timed → timed; then time; then title. */
  function eventSortTier(ev) {
    const multi = isMultiDay(ev);
    const allDay = isAllDay(ev);
    if (multi && allDay) return 0;
    if (allDay) return 1;
    if (multi) return 2;
    return 3;
  }

  function sortWithinDay(a, b) {
    const tierCmp = eventSortTier(a) - eventSortTier(b);
    if (tierCmp) return tierCmp;
    const timeCmp = (a.time || "").localeCompare(b.time || "");
    if (timeCmp) return timeCmp;
    return (a.title || "").localeCompare(b.title || "", undefined, { sensitivity: "base" });
  }

  /** Cross-day lists: start date, then same within-day order. */
  function sortSoonest(a, b) {
    const dateCmp = (a.date || "").localeCompare(b.date || "");
    if (dateCmp) return dateCmp;
    return sortWithinDay(a, b);
  }

  const RECUR_LABELS = { 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat", 7: "Sun" };
  const ICS_BYDAY = { 1: "MO", 2: "TU", 3: "WE", 4: "TH", 5: "FR", 6: "SA", 7: "SU" };

  function normalizeRecurWeekdays(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
      const code = Number(item);
      if (!Number.isInteger(code) || code < 1 || code > 7 || seen.has(code)) continue;
      seen.add(code);
      out.push(code);
    }
    return out.sort((a, b) => a - b);
  }

  function formatRecurWeekdays(ev) {
    return normalizeRecurWeekdays(ev && ev.recurWeekdays)
      .map((c) => RECUR_LABELS[c])
      .join(", ");
  }

  function eventOccursOn(ev, iso) {
    const picked = eventExplicitDates(ev);
    if (picked.length) return picked.includes(iso);
    if (!iso || !eventStart(ev)) return false;
    if (eventStart(ev) > iso || eventEnd(ev) < iso) return false;
    if (!isMultiDay(ev)) return true;
    const days = normalizeRecurWeekdays(ev.recurWeekdays);
    if (!days.length) return true;
    const d = parseISO(iso);
    if (!d) return false;
    const isoDow = ((d.getDay() + 6) % 7) + 1; // Mon=1 … Sun=7
    return days.includes(isoDow);
  }

  /** Group events under every day they occur (weekday filter when set).
   *  Optional from/to ISO strings clip listed days (inclusive). */
  function groupEventsByOccurrenceDay(events, { from = "", to = "" } = {}) {
    const grouped = new Map();
    (events || []).forEach((ev) => {
      const start = eventStart(ev);
      const end = eventEnd(ev);
      if (!start) return;
      let d = parseISO(start);
      const last = parseISO(end) || d;
      if (!d || !last) return;
      while (d <= last) {
        const iso = isoDate(d);
        if (from && iso < from) {
          d = addDays(d, 1);
          continue;
        }
        if (to && iso > to) break;
        if (eventOccursOn(ev, iso)) {
          if (!grouped.has(iso)) grouped.set(iso, []);
          grouped.get(iso).push(ev);
        }
        d = addDays(d, 1);
      }
    });
    return grouped;
  }

  /** Agenda day floor: explicit From filter, else today (hide unfiltered past days). */
  function agendaDayFloor() {
    return state.dateFrom || todayISO();
  }

  function agendaDayCeil() {
    return state.dateTo || "";
  }

  function overlapsCustomRange(ev) {
    const start = eventStart(ev);
    const end = eventEnd(ev);
    if (!start) return false;
    if (state.dateFrom && end < state.dateFrom) return false;
    if (state.dateTo && start > state.dateTo) return false;
    return true;
  }

  /** "oneoff" | "ongoing" (multi-day run, e.g. an exhibition) | "weekly" (runs on set weekdays). */
  function eventKind(ev) {
    if (!isMultiDay(ev)) return "oneoff";
    return normalizeRecurWeekdays(ev.recurWeekdays).length ? "weekly" : "ongoing";
  }

  /** Next day on or after today (or after the start) that a multi-day event happens. */
  function nextOccurrence(ev) {
    const today = todayISO();
    let d = parseISO(eventStart(ev) > today ? eventStart(ev) : today);
    const last = parseISO(eventEnd(ev));
    for (let i = 0; d && last && d <= last && i < 400; i += 1) {
      const iso = isoDate(d);
      if (eventOccursOn(ev, iso)) return iso;
      d = addDays(d, 1);
    }
    return "";
  }

  function fmtDay(iso, withYear = false) {
    const d = parseISO(iso);
    if (!d) return "";
    const opts = { weekday: "short", month: "short", day: "numeric" };
    if (withYear) opts.year = "numeric";
    return d.toLocaleDateString(undefined, opts);
  }

  function fmtShortDay(iso) {
    const d = parseISO(iso);
    return d ? d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
  }

  /** Card / list line. Runs read as what happens next, not as a long date range. */
  function fmtWhen(ev) {
    const start = parseISO(ev.date);
    if (!start) return ev.time || "";
    const kind = eventKind(ev);
    const time = ev.time ? ` · ${ev.time}` : "";
    if (kind === "oneoff") {
      return `${fmtDay(ev.date, true)}${time}`;
    }
    const today = todayISO();
    const until = `until ${fmtShortDay(eventEnd(ev))}`;
    if (kind === "weekly") {
      const next = nextOccurrence(ev);
      const days = formatRecurWeekdays(ev);
      const nextBit = next ? (next === today ? " · today" : ` · next ${fmtDay(next)}`) : "";
      return `Every ${days}${time}${nextBit} · ${until}`;
    }
    if (eventStart(ev) <= today) return `Open now${time} · ${until}`;
    return `From ${fmtDay(ev.date)}${time} · ${until}`;
  }

  /** Order a list: soonest first, or in the visitor's group order (Settings → Order). */
  function orderForList(list) {
    const sorted = list.slice().sort(sortSoonest);
    if (state.listOrder !== "grouped") return { flat: sorted, groups: null };
    const groups = state.groupOrder.map((key) => ({ key, label: GROUP_LABELS[key], items: [] }));
    const byKey = Object.fromEntries(groups.map((g) => [g.key, g]));
    sorted.forEach((ev) => byKey[eventKind(ev)].items.push(ev));
    const kept = groups.filter((g) => g.items.length);
    return { flat: kept.flatMap((g) => g.items), groups: kept };
  }

  function imageUrl(ev, thumb) {
    const path = thumb ? ev.thumb || ev.image : ev.image || ev.thumb;
    return path || "";
  }

  function navigateUrl(ev) {
    if (ev.lat == null || ev.lng == null) return "";
    return `https://www.google.com/maps/dir/?api=1&destination=${ev.lat},${ev.lng}`;
  }

  function monthKey(ev) {
    return (ev.date || "").slice(0, 7);
  }

  function monthLabelFromKey(key) {
    const [y, m] = (key || "").split("-").map(Number);
    if (!y || !m) return key || "";
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }

  function monthKeyFromDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function isStarred(id) {
    return state.starred.has(String(id || ""));
  }

  function toggleStar(id, ev) {
    if (ev) ev.stopPropagation();
    const key = String(id || "");
    if (!key) return;
    if (state.starred.has(key)) state.starred.delete(key);
    else state.starred.add(key);
    saveSettings();
    syncStarButtons(key);
    if (state.view === "starred") applyFilters();
  }

  function starButton(id) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "star-btn";
    btn.dataset.star = String(id || "");
    btn.setAttribute("aria-label", isStarred(id) ? "Unstar event" : "Star event");
    btn.setAttribute("aria-pressed", isStarred(id) ? "true" : "false");
    btn.textContent = isStarred(id) ? "★" : "☆";
    btn.addEventListener("click", (e) => toggleStar(id, e));
    return btn;
  }

  function clearAllStars() {
    if (!state.starred.size) return;
    state.starred.clear();
    saveSettings();
    $$(".star-btn").forEach((btn) => {
      btn.textContent = "☆";
      btn.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-label", "Star event");
    });
    if (state.view === "starred") applyFilters();
  }

  function syncStarButtons(id) {
    const on = isStarred(id);
    const key = String(id);
    $$(".star-btn").forEach((btn) => {
      if (String(btn.dataset.star || "") !== key) return;
      btn.textContent = on ? "★" : "☆";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", on ? "Unstar event" : "Star event");
    });
  }

  function matchesFiltersIgnoringHide(ev) {
    if (state.categories.size) {
      const cats = ev.category || [];
      const selected = [...state.categories];
      const ok =
        state.catMode === "and"
          ? selected.every((c) => cats.includes(c))
          : selected.some((c) => cats.includes(c));
      if (!ok) return false;
    }
    if (state.venues.size && !state.venues.has(ev.location || "")) return false;
    if (state.view !== "starred" && (state.dateFrom || state.dateTo)) {
      if (!overlapsCustomRange(ev)) return false;
    }
    if (state.search) {
      const hay = [ev.title, ev.location, ev.artist, ev.organizer, ev.notes, ...(ev.category || [])]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(state.search)) return false;
    }
    return true;
  }

  function matchesFilters(ev) {
    if (state.hideAllDay && isAllDay(ev)) return false;
    if (state.hideMultiDay && isMultiDay(ev)) return false;
    return matchesFiltersIgnoringHide(ev);
  }

  function updateHideToggleCounts() {
    let allDay = 0;
    let multi = 0;
    for (const ev of state.events) {
      if (!matchesFiltersIgnoringHide(ev)) continue;
      if (state.view === "starred") {
        const today = todayISO();
        if (!(isStarred(ev.id) && eventEnd(ev) >= today)) continue;
      }
      if (isAllDay(ev)) allDay += 1;
      if (isMultiDay(ev)) multi += 1;
    }
    const a = $("#hide-allday-count");
    const m = $("#hide-multiday-count");
    if (a) a.textContent = String(allDay);
    if (m) m.textContent = String(multi);
  }

  function applyFilters() {
    let list = state.events.filter(matchesFilters);
    if (state.view === "starred") {
      const today = todayISO();
      list = list.filter((ev) => isStarred(ev.id) && eventEnd(ev) >= today);
    }
    state.filtered = list.sort(sortSoonest);
    ensureFocusMonth();
    saveSettings();
    updateHideToggleCounts();
    syncFiltersButton();
    renderAll();
  }

  function availableMonthKeys() {
    return [...new Set(state.filtered.map(monthKey).filter(Boolean))].sort();
  }

  function ensureFocusMonth() {
    if (state.focusMonth && /^\d{4}-\d{2}$/.test(state.focusMonth)) return;
    const keys = availableMonthKeys();
    const now = monthKeyFromDate(new Date());
    state.focusMonth = keys.includes(now) ? now : keys[0] || now;
  }

  function setFocusMonth(key, fromCalendar = false) {
    if (!key || !/^\d{4}-\d{2}$/.test(key)) return;
    const changed = key !== state.focusMonth;
    state.focusMonth = key;
    if (!fromCalendar) {
      syncRangeToFocusMonth();
      updateRangeBtn();
    }
    if (changed) saveSettings();
    if (!fromCalendar && state.view === "calendar") {
      const today = todayISO();
      if (!state.agendaDay || state.agendaDay.slice(0, 7) !== key) {
        state.agendaDay = today.slice(0, 7) === key ? today : `${key}-01`;
      }
    }
    syncOpenPickersToFocusMonth();
    if (fromCalendar) {
      updateMonthNav();
      return;
    }
    applyFilters();
  }

  function syncRangeToFocusMonth() {
    const key = state.focusMonth;
    if (!key || !/^\d{4}-\d{2}$/.test(key)) return;
    const [y, m] = key.split("-").map(Number);
    const first = `${key}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const last = `${key}-${String(lastDay).padStart(2, "0")}`;
    const today = todayISO();
    let from = first;
    if (from < today && last >= today) from = today;
    state.dateFrom = from;
    state.dateTo = last;
    const fromEl = $("#date-from");
    const toEl = $("#date-to");
    if (fromEl) fromEl.value = state.dateFrom;
    if (toEl) toEl.value = state.dateTo;
  }

  function syncOpenPickersToFocusMonth() {
    const key = state.focusMonth;
    if (!key || !/^\d{4}-\d{2}$/.test(key)) return;
    const [y, m] = key.split("-").map(Number);
    const rangePopup = $("#range-popup");
    if (rangePopup && !rangePopup.classList.contains("hidden")) {
      rangeState.monthL = new Date(y, m - 1, 1);
      renderDatesPopup();
    }
  }

  function setView(name) {
    if (!name) return;
    if (name === "list") name = "cards";
    if (!viewIsAvailable(name)) name = firstEnabledView();
    state.view = name;
    const isBrowse = name === "cards" || name === "table";
    const isList = isBrowse || name === "starred";
    const usesMonthNav = isList || name === "posters";
    state.density = name === "table" ? "table" : "cards";
    document.body.classList.toggle("view-map", name === "map");
    document.body.classList.toggle("view-list", isBrowse);
    document.body.classList.toggle("view-rails", name === "rails");
    document.body.classList.toggle("view-starred", name === "starred");
    document.body.classList.toggle("view-calendar", name === "calendar");
    document.body.classList.toggle("view-posters", name === "posters");
    document.body.classList.toggle("view-directory", name === "directory");
    $("#month-nav").classList.toggle(
      "hidden",
      name === "rails" || name === "directory" || !usesMonthNav
    );
    $("#month-prev").classList.toggle("hidden", name === "starred");
    $("#month-next").classList.toggle("hidden", name === "starred");
    const clearStars = $("#stars-clear");
    if (clearStars) clearStars.classList.toggle("hidden", name !== "starred");
    const dateFrom = $("#date-from");
    const dateTo = $("#date-to");
    if (dateFrom) dateFrom.disabled = name === "starred";
    if (dateTo) dateTo.disabled = name === "starred";
    $$(".top .views > .view-btn").forEach((btn) => {
      const on = btn.dataset.view === name;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    $$(".top-view-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === name);
    });
    syncViewsDropdown();
    closeViewsDropdown();
    ["list", "rails", "calendar", "map", "posters", "directory"].forEach((id) => {
      const el = $(`#view-${id}`);
      if (!el) return;
      const on = id === "list" ? isList : id === name;
      el.classList.toggle("active", on);
      el.hidden = !on;
    });
    saveSettings();
    updatePrintButton();
    applyFilters();
    if (name === "directory") renderDirectory();
    if (name === "map") {
      requestAnimationFrame(() => {
        ensureMap();
        if (state.map) state.map.invalidateSize();
        const focus = state._mapFocus;
        state._mapFocus = null;
        if (focus && focus.lat != null && focus.lng != null && state.map) {
          state.map.setView([Number(focus.lat), Number(focus.lng)], 15);
          const focused = findEvent(focus.id);
          if (focused) showMapSheet(focused);
        } else {
          fitMap();
        }
      });
    }
    if (name === "rails") {
      ensureRailsHorizon();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => renderRails());
      });
    }
    if (name === "calendar") {
      requestAnimationFrame(() => {
        ensureCalendar();
        setFocusMonth(state.focusMonth || monthKeyFromDate(new Date()), true);
        if (!state.agendaDay) state.agendaDay = todayISO();
        applyCalMode(state.calMode, true);
      });
    }
  }

  function allCategories() {
    const cats = new Set();
    state.events.forEach((ev) => (ev.category || []).forEach((c) => cats.add(c)));
    return [...cats].sort((a, b) => a.localeCompare(b));
  }

  function syncFilterAllBtn(sel, size) {
    const btn = $(sel);
    if (!btn) return;
    btn.disabled = !size;
  }

  function updateCatButton() {
    const topBtn = $("#btn-cats");
    const n = state.categories.size;
    if (topBtn) topBtn.classList.toggle("active", n > 0);
    syncCatModeButtons();
  }

  function updateLocButton() {
    const topBtn = $("#btn-venues");
    const n = state.venues.size;
    if (topBtn) topBtn.classList.toggle("active", n > 0);
  }

  function syncCatModeButtons() {
    $$("[data-cat-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.catMode === state.catMode);
    });
  }

  function countEventsWithCategory(cat) {
    return state.events.filter((ev) => (ev.category || []).includes(cat)).length;
  }

  function countEventsAtVenue(loc) {
    return state.events.filter((ev) => (ev.location || "") === loc).length;
  }

  function filterCheckLabels(hostSel, query) {
    const q = (query || "").trim().toLowerCase();
    $$(`${hostSel} label`).forEach((label) => {
      const text = (label.textContent || "").toLowerCase();
      label.classList.toggle("hidden", Boolean(q) && !text.includes(q));
    });
  }

  function renderCategoryPicker() {
    const list = allCategories();
    const host = $("#cat-checks");
    if (!host) return;
    host.innerHTML = "";
    if (!list.length) {
      $("#btn-cats")?.classList.add("hidden");
      state.categories.clear();
      updateCatButton();
      return;
    }
    if (!$("#btn-cats")?.classList.contains("ui-hidden")) {
      $("#btn-cats")?.classList.remove("hidden");
    }
    [...state.categories].forEach((c) => {
      if (!list.includes(c)) state.categories.delete(c);
    });
    list.forEach((cat) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = cat;
      input.checked = state.categories.has(cat);
      input.addEventListener("change", () => {
        if (input.checked) state.categories.add(cat);
        else state.categories.delete(cat);
        updateCatButton();
        applyFilters();
      });
      label.appendChild(input);
      label.appendChild(document.createTextNode(`${cat} (${countEventsWithCategory(cat)})`));
      host.appendChild(label);
    });
    filterCheckLabels("#cat-checks", ($("#cat-search") || {}).value);
    updateCatButton();
  }

  function allVenues() {
    return [...new Set(state.events.map((e) => e.location).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );
  }

  function renderLocationFilter() {
    const list = allVenues();
    const host = $("#loc-checks");
    if (!host) return;
    host.innerHTML = "";
    if (list.length < 2) {
      $("#btn-venues")?.classList.add("hidden");
      state.venues.clear();
      updateLocButton();
      return;
    }
    if (!$("#btn-venues")?.classList.contains("ui-hidden")) {
      $("#btn-venues")?.classList.remove("hidden");
    }
    [...state.venues].forEach((v) => {
      if (!list.includes(v)) state.venues.delete(v);
    });
    list.forEach((loc) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = loc;
      input.checked = state.venues.has(loc);
      input.addEventListener("change", () => {
        if (input.checked) state.venues.add(loc);
        else state.venues.delete(loc);
        updateLocButton();
        applyFilters();
      });
      label.appendChild(input);
      label.appendChild(document.createTextNode(`${loc} (${countEventsAtVenue(loc)})`));
      host.appendChild(label);
    });
    filterCheckLabels("#loc-checks", ($("#loc-search") || {}).value);
    updateLocButton();
  }

  function toggleCategoryFilter(name, { closeDetailAfter = false } = {}) {
    const cat = String(name || "").trim();
    if (!cat) return;
    if (state.categories.has(cat)) state.categories.delete(cat);
    else state.categories.add(cat);
    $$("#cat-checks input").forEach((input) => {
      if (input.value === cat) input.checked = state.categories.has(cat);
    });
    updateCatButton();
    saveSettings();
    if (closeDetailAfter) closeDetail();
    applyFilters();
  }

  function clearCategoryFilter() {
    state.categories.clear();
    $$("#cat-checks input").forEach((input) => {
      input.checked = false;
    });
    updateCatButton();
    applyFilters();
  }

  function clearLocationFilter() {
    state.venues.clear();
    $$("#loc-checks input").forEach((input) => {
      input.checked = false;
    });
    updateLocButton();
    applyFilters();
  }

  function closeFilterPopups() {
    $("#cat-popup")?.classList.add("hidden");
    $("#loc-popup")?.classList.add("hidden");
    $("#toggles-popup")?.classList.add("hidden");
    $("#btn-cats")?.setAttribute("aria-expanded", "false");
    $("#btn-venues")?.setAttribute("aria-expanded", "false");
    $("#btn-event-toggles")?.setAttribute("aria-expanded", "false");
    removeBackdrop();
  }

  function toggleFilterPopup(popupSel, btnSel, e) {
    if (e) e.stopPropagation();
    closeActionDropdowns();
    const popup = $(popupSel);
    const btn = $(btnSel);
    if (!popup) return;
    const wasOpen = !popup.classList.contains("hidden");
    $("#cat-popup")?.classList.add("hidden");
    $("#loc-popup")?.classList.add("hidden");
    $("#toggles-popup")?.classList.add("hidden");
    $("#btn-cats")?.setAttribute("aria-expanded", "false");
    $("#btn-venues")?.setAttribute("aria-expanded", "false");
    $("#btn-event-toggles")?.setAttribute("aria-expanded", "false");
    if (!wasOpen) {
      if (popupSel === "#cat-popup") renderCategoryPicker();
      if (popupSel === "#loc-popup") renderLocationFilter();
      if (popupSel === "#toggles-popup") updateHideToggleCounts();
      popup.classList.remove("hidden");
      if (btn) btn.setAttribute("aria-expanded", "true");
      addBackdrop(popup, closeFilterPopups);
    } else {
      closeFilterPopups();
    }
  }

  function updateHScrollFade(wrap) {
    if (!wrap) return;
    const scroller = wrap.querySelector(".hscroll");
    const start = wrap.querySelector('[data-hscroll-fade="start"]');
    const end = wrap.querySelector('[data-hscroll-fade="end"]');
    if (!scroller) return;
    const canScroll = scroller.scrollWidth > scroller.clientWidth + 4;
    const atStart = scroller.scrollLeft <= 4;
    const atEnd = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 4;
    if (start) start.classList.toggle("hidden", !canScroll || atStart);
    if (end) end.classList.toggle("hidden", !canScroll || atEnd);
  }

  function bindHScroll(wrap) {
    if (!wrap) return;
    const scroller = wrap.querySelector(".hscroll");
    if (!scroller) return;
    const update = () => updateHScrollFade(wrap);
    scroller.addEventListener("scroll", update, { passive: true });
    update();
  }

  function refreshHScrollFades() {
    $$(".hscroll-wrap").forEach(updateHScrollFade);
  }

  function chipPreviewHtml(categories, limit = 3) {
    const all = (categories || []).filter(Boolean);
    if (!all.length) return "";
    const selected = all.filter((c) => state.categories.has(c));
    const rest = all.filter((c) => !state.categories.has(c));
    const ordered = [...selected, ...rest];
    const shown = ordered.slice(0, limit);
    const extra = ordered.length - shown.length;
    let html = shown
      .map((c) => {
        const on = state.categories.has(c) ? " active" : "";
        return `<button type="button" class="chip${on}" data-cat="${escapeAttr(c)}">${escapeHtml(c)}</button>`;
      })
      .join("");
    if (extra > 0) {
      html += `<span class="chip chip-more" title="${escapeAttr(ordered.slice(limit).join(", "))}">+${extra}</span>`;
    }
    return html;
  }

  function cardButton(ev) {
    const article = document.createElement("article");
    article.className = "event-card";
    article.tabIndex = 0;
    const thumb = imageUrl(ev, true) || imageUrl(ev, false);
    const full = imageUrl(ev, false) || thumb;
    const cats = chipPreviewHtml(ev.category || [], 3);
    const imgHtml = thumb
      ? `<img class="thumb-img" src="${escapeAttr(thumb)}" alt="" loading="lazy" data-full="${escapeAttr(full)}" />`
      : "";
    article.innerHTML = `
      <div class="thumb">${imgHtml}</div>
      <div class="body">
        <h3>${escapeHtml(ev.title || "Untitled")}</h3>
        <p class="meta${eventKind(ev) === "oneoff" ? "" : " meta-when-ongoing"}">${escapeHtml(fmtWhen(ev))}</p>
        <p class="meta">${escapeHtml([ev.location || "", priceShouldShow(ev.price) ? String(ev.price).trim() : ""].filter(Boolean).join(" · "))}</p>
        <div class="card-chips">${cats}</div>
      </div>`;
    article.prepend(starButton(ev.id));
    article.querySelectorAll(".card-chips [data-cat]").forEach((chip) => {
      chip.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleCategoryFilter(chip.dataset.cat);
      });
    });
    article.addEventListener("click", () => openDetail(ev.id));
    article.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openDetail(ev.id);
      }
    });
    return article;
  }

  function tableRow(ev) {
    const tr = document.createElement("tr");
    const thumb = imageUrl(ev, true) || imageUrl(ev, false);
    const imgHtml = thumb
      ? `<img src="${escapeAttr(thumb)}" alt="" loading="lazy" />`
      : "";
    const starTd = document.createElement("td");
    starTd.className = "col-star";
    starTd.appendChild(starButton(ev.id));
    tr.appendChild(starTd);
    tr.insertAdjacentHTML(
      "beforeend",
      `
      <td class="col-img">${imgHtml}</td>
      <td class="col-date">${escapeHtml(ev.date || "")}</td>
      <td class="col-date">${escapeHtml(ev.endDate || "")}</td>
      <td class="col-time">${escapeHtml(ev.time || "")}</td>
      <td>${escapeHtml(ev.title || "")}</td>
      <td>${escapeHtml(ev.location || "")}</td>`
    );
    tr.addEventListener("click", () => openDetail(ev.id));
    return tr;
  }

  function overlapsMonth(ev, key) {
    const [y, m] = key.split("-").map(Number);
    if (!y || !m) return false;
    const monthStart = `${key}-01`;
    const monthEnd = isoDate(new Date(y, m, 0));
    const start = eventStart(ev);
    const end = eventEnd(ev);
    return Boolean(start && end >= monthStart && start <= monthEnd);
  }

  function updateMonthNav() {
    const btn = $("#month-title");
    if (state.view === "starred") {
      btn.textContent = "Starred";
      $("#month-prev").disabled = true;
      $("#month-next").disabled = true;
      return;
    }
    const keys = availableMonthKeys();
    const cur = state.focusMonth || "";
    btn.textContent = monthLabelFromKey(cur) || "Upcoming";
    $("#month-prev").disabled = !keys.some((k) => k < cur);
    $("#month-next").disabled = !keys.some((k) => k > cur);
  }

  function setBrandTitle(count) {
    const base = (state.data && state.data.title) || "Rhodes Events";
    const titleEl = $("#site-title");
    if (!titleEl) return;
    if (count == null || count === "") {
      titleEl.textContent = base;
      return;
    }
    titleEl.textContent = `${base} (${count})`;
  }

  function localeTag() {
    return state.lang === "el" ? "el-GR" : "en-GB";
  }

  function fmtClock(d) {
    const loc = localeTag();
    const day = d.toLocaleDateString(loc, { weekday: "short" });
    const date = d.toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric" });
    return `${day} ${date}`;
  }

  function fmtStamp(value) {
    if (!value) return "";
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString(localeTag(), {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function tickClock() {
    const el = $("#clock-now");
    if (!el) return;
    const now = new Date();
    el.dateTime = now.toISOString().slice(0, 10);
    el.textContent = fmtClock(now);
  }

  function startClock() {
    tickClock();
    if (state._clockTimer) clearInterval(state._clockTimer);
    state._clockTimer = setInterval(tickClock, 60_000);
  }

  function renderUpdateInfo() {
    const appEl = $("#info-app-updated");
    const dataEl = $("#info-data-updated");
    if (!appEl || !dataEl) return;
    // Same line on every Rhodes site (rhodes-kit): "App 28 Nov, 14:05 · Data 06 Nov, 15:22", English only.
    const fmt = (v) => (v && window.RK && window.RK.formatStamp ? window.RK.formatStamp(v) : "") || "—";
    appEl.textContent = `App ${fmt(state.appUpdatedAt)}`;
    dataEl.textContent = `Data ${fmt(state.data && state.data.generated)}`;
  }

  async function detectAppUpdated() {
    let best = null;
    const tryHeader = async (url) => {
      try {
        const res = await fetch(url, { method: "HEAD", cache: "no-store" });
        const raw = res.headers.get("last-modified");
        if (!raw) return;
        const d = new Date(raw);
        if (!Number.isNaN(d.getTime()) && (!best || d > best)) best = d;
      } catch (_) {}
    };
    await Promise.all([tryHeader("index.html"), tryHeader("js/site.js"), tryHeader("css/site.css")]);
    if (!best) {
      const d = new Date(document.lastModified);
      if (!Number.isNaN(d.getTime())) best = d;
    }
    state.appUpdatedAt = best;
    renderUpdateInfo();
  }

  function clearResultCount() {
    const el = $("#result-count");
    if (el) el.textContent = "";
  }

  function renderList() {
    ensureFocusMonth();
    updateMonthNav();
    const ordered = orderForList(
      state.view === "starred"
        ? state.filtered.slice()
        : state.filtered.filter((ev) => overlapsMonth(ev, state.focusMonth))
    );
    const monthEvents = ordered.flat;

    const cards = $("#list-cards");
    const tbody = $("#list-table-body");
    const tableWrap = $("#list-table-wrap");
    cards.innerHTML = "";
    tbody.innerHTML = "";
    const useTable = state.density === "table";
    cards.classList.toggle("hidden", useTable);
    tableWrap.classList.toggle("hidden", !useTable);
    const groups = ordered.groups || [{ key: "", label: "", items: monthEvents }];
    const showHeads = Boolean(ordered.groups) && ordered.groups.length > 1;
    groups.forEach((group) => {
      if (showHeads) {
        if (useTable) {
          const tr = document.createElement("tr");
          tr.className = "list-group-row";
          tr.innerHTML = `<td colspan="7">${escapeHtml(group.label)}</td>`;
          tbody.appendChild(tr);
        } else {
          const h = document.createElement("h3");
          h.className = "list-group-head";
          h.textContent = group.label;
          cards.appendChild(h);
        }
      }
      group.items.forEach((ev) => (useTable ? tbody : cards).appendChild(useTable ? tableRow(ev) : cardButton(ev)));
    });

    setBrandTitle(monthEvents.length);
    clearResultCount();
    $("#list-empty").classList.toggle("hidden", monthEvents.length > 0);
    if (state.view === "starred") {
      $("#list-empty").textContent = "No starred upcoming events.";
    } else {
      $("#list-empty").textContent = state.events.length
        ? "Nothing matches these filters."
        : "No upcoming events.";
    }
  }

  function endOfWeekDate(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const day = x.getDay();
    x.setDate(x.getDate() + (day === 0 ? 0 : 7 - day));
    return x;
  }

  function endOfNextWeekDate(from = new Date()) {
    const end = endOfWeekDate(from);
    end.setDate(end.getDate() + 7);
    return end;
  }

  function ensureRailsHorizon() {
    const today = todayISO();
    const min = isoDate(endOfNextWeekDate(new Date()));
    if (!state.railsHorizon || state.railsHorizon < today) state.railsHorizon = min;
    else if (state.railsHorizon < min) state.railsHorizon = min;
  }

  function railsDayKeys() {
    ensureRailsHorizon();
    const keys = [];
    let d = parseISO(todayISO());
    const end = parseISO(state.railsHorizon);
    if (!d || !end) return keys;
    while (d <= end) {
      keys.push(isoDate(d));
      d = addDays(d, 1);
    }
    return keys;
  }

  function railsEvents() {
    const today = todayISO();
    const end = state.railsHorizon || today;
    return state.filtered.filter((ev) => eventEnd(ev) >= today && eventStart(ev) <= end);
  }

  function updateRailsFade() {
    const scroller = $("#rails-scroll");
    const fadeEnd = $("#rails-fade");
    const fadeStart = $("#rails-fade-start");
    if (!scroller || !fadeEnd) return;
    const canScroll = scroller.scrollWidth > scroller.clientWidth + 4;
    const atStart = scroller.scrollLeft <= 8;
    const atEnd = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 8;
    if (fadeStart) fadeStart.classList.toggle("hidden", !canScroll || atStart);
    fadeEnd.classList.toggle("hidden", !canScroll || atEnd);
  }

  function syncRailsLayoutUi() {
    $$(".rails-mode-btn").forEach((btn) => {
      const on = btn.dataset.railsLayout === state.railsLayout;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    const wrap = $(".rails-wrap");
    if (wrap) {
      wrap.classList.toggle("rails-layout-days", state.railsLayout === "days");
      wrap.classList.toggle("rails-layout-cards", state.railsLayout === "cards");
    }
  }

  function applyRailsLayout(layout, skipSave = false) {
    if (!RAILS_LAYOUTS.includes(layout)) layout = "days";
    state.railsLayout = layout;
    syncRailsLayoutUi();
    if (!skipSave) saveSettings();
    if (state.view === "rails") {
      renderRails();
      const sc = $("#rails-scroll");
      if (sc) sc.scrollLeft = 0;
    }
  }

  function renderRailsDays(track, events) {
    const byDay = new Map();
    railsDayKeys().forEach((day) => byDay.set(day, []));
    events.forEach((ev) => {
      railsDayKeys().forEach((day) => {
        if (eventOccursOn(ev, day)) byDay.get(day).push(ev);
      });
    });
    let total = 0;
    railsDayKeys().forEach((day) => {
      const items = byDay.get(day).slice().sort(sortWithinDay);
      total += items.length;
      const col = document.createElement("div");
      col.className = "rails-day";
      const d = parseISO(day);
      const head = document.createElement("header");
      head.className = "rails-day-head";
      head.innerHTML = `<span class="rails-dow">${d.toLocaleDateString(undefined, {
        weekday: "short",
      })}</span><span class="rails-date-sep" aria-hidden="true">·</span><span class="rails-date">${d.toLocaleDateString(
        undefined,
        { month: "short", day: "numeric" }
      )}</span>`;
      col.appendChild(head);
      const list = document.createElement("div");
      list.className = "rails-day-events";
      if (!items.length) {
        const none = document.createElement("p");
        none.className = "rails-none muted";
        none.textContent = "—";
        list.appendChild(none);
      } else {
        items.forEach((ev) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "rails-card";
          const thumb = imageUrl(ev, true) || imageUrl(ev, false);
          btn.innerHTML = `${
            thumb ? `<span class="rails-thumb" style="background-image:url('${escapeAttr(thumb)}')"></span>` : ""
          }<span class="rails-card-body"><strong>${escapeHtml(ev.title || "Untitled")}</strong><span class="rails-meta">${escapeHtml(
            ev.time || "All day"
          )}${ev.location ? ` · ${escapeHtml(ev.location)}` : ""}</span></span>`;
          btn.addEventListener("click", () => openDetail(ev.id));
          list.appendChild(btn);
        });
      }
      col.appendChild(list);
      track.appendChild(col);
    });
    return total;
  }

  function renderRailsCards(track, events) {
    const seen = new Set();
    const unique = [];
    events
      .slice()
      .sort(sortSoonest)
      .forEach((ev) => {
        const id = String(ev.id || "");
        if (!id || seen.has(id)) return;
        seen.add(id);
        unique.push(ev);
      });
    unique.forEach((ev) => {
      const slide = document.createElement("div");
      slide.className = "rails-slide";
      const card = cardButton(ev);
      card.classList.add("rails-slide-card");
      slide.appendChild(card);
      track.appendChild(slide);
    });
    return unique.length;
  }

  function renderRails() {
    const track = $("#rails-track");
    const empty = $("#rails-empty");
    if (!track) return;
    ensureRailsHorizon();
    syncRailsLayoutUi();
    const events = railsEvents();
    track.innerHTML = "";
    const total =
      state.railsLayout === "cards" ? renderRailsCards(track, events) : renderRailsDays(track, events);
    if (empty) {
      empty.classList.toggle("hidden", total > 0);
      empty.textContent = state.events.length ? "No events in this period." : "No upcoming events.";
    }
    if (state.view === "rails") {
      setBrandTitle(total);
      clearResultCount();
    }
    const sc = $("#rails-scroll");
    if (sc && state.railsLayout === "days") sc.scrollLeft = 0;
    requestAnimationFrame(updateRailsFade);
  }

  function extendRailsHorizon() {
    if (state.railsLoading) return;
    const end = parseISO(state.railsHorizon);
    if (!end) return;
    state.railsLoading = true;
    const loader = $("#rails-loader");
    if (loader) loader.classList.remove("hidden");
    // ponytail: client-side data only; short delay signals loading next week chunk
    setTimeout(() => {
      const next = endOfWeekDate(addDays(end, 1));
      state.railsHorizon = isoDate(next);
      state.railsLoading = false;
      if (loader) loader.classList.add("hidden");
      saveSettings();
      renderRails();
    }, 400);
  }

  function onRailsScroll() {
    updateRailsFade();
    const scroller = $("#rails-scroll");
    if (!scroller || state.railsLoading || state.view !== "rails") return;
    if (scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 48) {
      extendRailsHorizon();
    }
  }

  function applyCalMode(mode, skipSave = false) {
    if (!CAL_MODES.includes(mode)) mode = "month";
    state.calMode = mode;
    CAL_MODES.forEach((m) => document.body.classList.toggle(`cal-mode-${m}`, m === mode));
    $$(".cal-mode-btn").forEach((btn) => {
      const on = btn.dataset.calMode === mode;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    const layout = $(".cal-layout");
    const agendaFull = $("#cal-agenda-full");
    const dayAgenda = $("#day-agenda");
    if (layout) layout.classList.toggle("hidden", mode === "agenda");
    if (agendaFull) agendaFull.classList.toggle("hidden", mode !== "agenda");
    if (dayAgenda) dayAgenda.classList.toggle("hidden", mode !== "month");
    if (mode === "agenda") {
      renderCalAgendaNav();
      renderCalAgendaFull();
    } else {
      renderCustomCalendar();
    }
    if (!skipSave) saveSettings();
  }

  function calFocusDate() {
    if (state.agendaDay) {
      const d = parseISO(state.agendaDay);
      if (d) return d;
    }
    if (state.focusMonth) {
      const [y, m] = state.focusMonth.split("-").map(Number);
      if (y && m) return new Date(y, m - 1, 1);
    }
    return new Date();
  }

  function shiftCal(unit, delta) {
    const d = calFocusDate();
    if (unit === "month") {
      const next = new Date(d.getFullYear(), d.getMonth() + delta, 1);
      const key = monthKeyFromDate(next);
      const today = todayISO();
      state.agendaDay = today.slice(0, 7) === key ? today : `${key}-01`;
      setFocusMonth(key, true);
      renderCustomCalendar();
      return;
    }
    if (unit === "week") {
      const next = addDays(d, delta * 7);
      state.agendaDay = isoDate(next);
      setFocusMonth(monthKeyFromDate(next), true);
      renderCustomCalendar();
      return;
    }
    const next = addDays(d, delta);
    state.agendaDay = isoDate(next);
    setFocusMonth(monthKeyFromDate(next), true);
    renderCustomCalendar();
  }

  function goCalToday() {
    const today = todayISO();
    state.agendaDay = today;
    setFocusMonth(today.slice(0, 7), true);
    if (state.calMode === "agenda") {
      state.dateFrom = today;
      state.dateTo = "";
      const fromEl = $("#date-from");
      const toEl = $("#date-to");
      if (fromEl) fromEl.value = state.dateFrom;
      if (toEl) toEl.value = state.dateTo;
      applyFilters();
      return;
    }
    renderCustomCalendar();
  }

  function renderCalNav(titleText, openMonthPicker) {
    const nav = $("#cal-nav-bar");
    if (!nav) return;
    nav.innerHTML = "";
    const left = document.createElement("div");
    left.className = "cal-nav-left";
    const mkBtn = (label, cls, onClick) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = cls;
      b.textContent = label;
      b.addEventListener("click", onClick);
      return b;
    };
    left.appendChild(mkBtn("‹", "cal-nav-btn", () => {
      if (state.calMode === "month") shiftCal("month", -1);
      else if (state.calMode === "week") shiftCal("week", -1);
      else shiftCal("day", -1);
    }));
    left.appendChild(mkBtn("›", "cal-nav-btn", () => {
      if (state.calMode === "month") shiftCal("month", 1);
      else if (state.calMode === "week") shiftCal("week", 1);
      else shiftCal("day", 1);
    }));
    left.appendChild(mkBtn("Today", "cal-nav-today", goCalToday));
    const title = document.createElement("button");
    title.type = "button";
    title.className = "cal-nav-title";
    title.textContent = titleText;
    if (openMonthPicker) title.addEventListener("click", openMonthPopup);
    nav.appendChild(left);
    nav.appendChild(title);
  }

  function renderCalAgendaNav() {
    const nav = $("#cal-nav-bar");
    if (!nav) return;
    nav.innerHTML = "";
    const left = document.createElement("div");
    left.className = "cal-nav-left";
    const mkBtn = (label, cls, onClick) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = cls;
      b.textContent = label;
      b.addEventListener("click", onClick);
      return b;
    };
    left.appendChild(mkBtn("Today", "cal-nav-today", goCalToday));
    const title = document.createElement("button");
    title.type = "button";
    title.className = "cal-nav-title";
    title.textContent = "Agenda";
    title.addEventListener("click", openRangePopup);
    nav.appendChild(left);
    nav.appendChild(title);
  }

  function appendAgendaRows(host, items, { thumbs = true } = {}) {
    host.innerHTML = "";
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "agenda-empty";
      empty.textContent = "No events this day.";
      host.appendChild(empty);
      return;
    }
    items.forEach((ev) => {
      const row = document.createElement("article");
      row.className = "agenda-row" + (isAllDay(ev) ? " all-day" : "");
      if (thumbs) {
        const thumb = imageUrl(ev, true) || imageUrl(ev, false);
        const img = document.createElement("img");
        img.className = "agenda-thumb" + (thumb ? "" : " no-img");
        if (thumb) {
          img.src = thumb;
          img.alt = "";
          img.loading = "lazy";
        }
        row.appendChild(img);
      }
      const info = document.createElement("div");
      info.className = "agenda-info";
      const name = document.createElement("h3");
      name.className = "agenda-title";
      name.textContent = ev.title || "Untitled";
      const meta = document.createElement("p");
      meta.className = "agenda-meta";
      const timePart = ev.time || "All day";
      const locPart = (ev.location || "").trim();
      meta.textContent = locPart ? `${timePart} · ${locPart}` : timePart;
      info.appendChild(name);
      info.appendChild(meta);
      row.appendChild(info);
      row.appendChild(starButton(ev.id));
      row.addEventListener("click", (e) => {
        if (e.target.closest(".star-btn")) return;
        openDetail(ev.id);
      });
      host.appendChild(row);
    });
  }

  function renderCalAgendaFull() {
    const host = $("#cal-agenda-full");
    if (!host) return;
    host.innerHTML = "";
    const grouped = groupEventsByOccurrenceDay(state.filtered, {
      from: agendaDayFloor(),
      to: agendaDayCeil(),
    });
    const days = [...grouped.keys()].sort();
    if (!days.length) {
      const empty = document.createElement("p");
      empty.className = "agenda-empty";
      empty.textContent = "No upcoming events.";
      host.appendChild(empty);
      return;
    }
    days.forEach((day) => {
      const d = parseISO(day);
      const head = document.createElement("h2");
      head.className = "cal-agenda-day-title";
      head.textContent = d.toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      });
      host.appendChild(head);
      const list = document.createElement("div");
      list.className = "cal-agenda-day-list";
      appendAgendaRows(list, grouped.get(day).slice().sort(sortWithinDay), { thumbs: true });
      host.appendChild(list);
    });
  }

  function eventsOnDay(iso) {
    return state.filtered.filter((ev) => eventOccursOn(ev, iso)).sort(sortWithinDay);
  }

  function selectAgendaDay(iso) {
    if (!iso) return;
    state.agendaDay = iso;
    paintAgendaDay();
    renderAgenda();
  }

  function paintAgendaDay() {
    $$("#calendar .cal-day").forEach((el) => {
      el.classList.toggle("agenda-selected", el.getAttribute("data-date") === state.agendaDay);
    });
  }

  function renderAgenda() {
    const title = $("#agenda-title");
    const list = $("#agenda-list");
    if (!title || !list) return;
    const day = parseISO(state.agendaDay);
    title.textContent = day
      ? day.toLocaleDateString(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        })
      : "Select a day";
    appendAgendaRows(list, state.agendaDay ? eventsOnDay(state.agendaDay) : []);
  }

  function renderMonthGrid(host) {
    ensureFocusMonth();
    const [y, m] = state.focusMonth.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const startPad = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(y, m, 0).getDate();
    const prevDays = new Date(y, m - 1, 0).getDate();
    const today = todayISO();
    const cells = [];
    for (let i = 0; i < startPad; i++) {
      const day = prevDays - startPad + i + 1;
      const d = new Date(y, m - 2, day);
      cells.push({ iso: isoDate(d), num: day, muted: true });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(y, m - 1, day);
      cells.push({ iso: isoDate(d), num: day, muted: false });
    }
    while (cells.length % 7 !== 0) {
      const i = cells.length - startPad - daysInMonth + 1;
      const d = new Date(y, m, i);
      cells.push({ iso: isoDate(d), num: d.getDate(), muted: true });
    }
    const grid = document.createElement("div");
    grid.className = "cal-month";
    const dows = document.createElement("div");
    dows.className = "cal-dows";
    const narrow = window.matchMedia("(max-width: 599px)").matches;
    for (let i = 0; i < 7; i++) {
      const d = new Date(2024, 0, 1 + i);
      const cell = document.createElement("div");
      cell.className = "cal-dow";
      cell.textContent = d.toLocaleDateString(undefined, { weekday: narrow ? "narrow" : "short" });
      dows.appendChild(cell);
    }
    grid.appendChild(dows);
    const body = document.createElement("div");
    body.className = "cal-days";
    cells.forEach(({ iso, num, muted }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-day" + (muted ? " muted" : "") + (iso === today ? " today" : "");
      btn.dataset.date = iso;
      btn.innerHTML = `<span class="cal-day-num">${num}</span>`;
      const count = eventsOnDay(iso).length;
      if (count) {
        const badge = document.createElement("span");
        badge.className = "cal-day-count";
        badge.textContent = String(count);
        btn.appendChild(badge);
      }
      btn.addEventListener("click", () => selectAgendaDay(iso));
      body.appendChild(btn);
    });
    grid.appendChild(body);
    host.appendChild(grid);
    paintAgendaDay();
    renderAgenda();
  }

  function renderWeekBoard(host) {
    const focus = calFocusDate();
    const start = printWeekStart(focus);
    const wrap = document.createElement("div");
    wrap.className = "cal-week-scroll rails-like";
    const track = document.createElement("div");
    track.className = "cal-week-track";
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      const iso = isoDate(d);
      const col = document.createElement("div");
      col.className = "rails-day cal-week-day" + (iso === state.agendaDay ? " selected" : "");
      const head = document.createElement("button");
      head.type = "button";
      head.className = "rails-day-head";
      const dow = d.toLocaleDateString(undefined, { weekday: "short" });
      const date = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
      head.innerHTML = `<span class="rails-dow">${escapeHtml(dow)}</span><span class="rails-date-sep" aria-hidden="true">·</span><span class="rails-date">${escapeHtml(
        date
      )}</span>`;
      head.addEventListener("click", () => {
        state.agendaDay = iso;
        applyCalMode("day");
      });
      col.appendChild(head);
      const list = document.createElement("div");
      list.className = "rails-day-events";
      const items = eventsOnDay(iso);
      if (!items.length) {
        const empty = document.createElement("p");
        empty.className = "rails-none muted";
        empty.textContent = "—";
        list.appendChild(empty);
      } else {
        items.forEach((ev) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "rails-card";
          const thumb = imageUrl(ev, true) || imageUrl(ev, false);
          btn.innerHTML = `${
            thumb ? `<span class="rails-thumb" style="background-image:url('${escapeAttr(thumb)}')"></span>` : ""
          }<span class="rails-card-body"><strong>${escapeHtml(
            ev.title || "Untitled"
          )}</strong><span class="rails-meta">${escapeHtml(ev.time || "All day")}${
            ev.location ? ` · ${escapeHtml(ev.location)}` : ""
          }</span></span>`;
          btn.addEventListener("click", () => openDetail(ev.id));
          list.appendChild(btn);
        });
      }
      col.appendChild(list);
      track.appendChild(col);
    }
    wrap.appendChild(track);
    host.appendChild(wrap);
    wrap.scrollLeft = 0;
  }

  function renderDayBoard(host) {
    const iso = state.agendaDay || todayISO();
    const wrap = document.createElement("div");
    wrap.className = "cal-day-board";
    appendAgendaRows(wrap, eventsOnDay(iso));
    host.appendChild(wrap);
  }

  function renderCustomCalendar() {
    const el = $("#calendar");
    if (!el || state.calMode === "agenda") return;
    ensureFocusMonth();
    if (!state.agendaDay) {
      const today = todayISO();
      const key = state.focusMonth;
      state.agendaDay = today.slice(0, 7) === key ? today : `${key}-01`;
    }
    el.innerHTML = "";
    const focus = calFocusDate();
    if (state.calMode === "month") {
      renderCalNav(
        focus.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
        true
      );
      renderMonthGrid(el);
    } else if (state.calMode === "week") {
      const start = printWeekStart(focus);
      const end = addDays(start, 6);
      const title = `${start.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })} – ${end.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
      renderCalNav(title, true);
      renderWeekBoard(el);
    } else {
      renderCalNav(
        focus.toLocaleDateString(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        }),
        true
      );
      renderDayBoard(el);
    }
  }

  function ensureCalendar() {
    if (!state.agendaDay) {
      const today = todayISO();
      const key = state.focusMonth || monthKeyFromDate(new Date());
      state.agendaDay = today.slice(0, 7) === key ? today : `${key}-01`;
    }
    state.calendar = true;
  }

  function syncCalendar() {
    if (state.view !== "calendar" || !state.calendar) return;
    if (state.calMode === "agenda") {
      renderCalAgendaNav();
      renderCalAgendaFull();
    } else {
      renderCustomCalendar();
    }
  }

  function renderPosters() {
    ensureFocusMonth();
    updateMonthNav();
    const host = $("#poster-mosaic");
    const empty = $("#posters-empty");
    if (!host) return;
    host.innerHTML = "";
    const monthEvents = orderForList(
      state.filtered
        .filter((ev) => overlapsMonth(ev, state.focusMonth))
        .filter((ev) => imageUrl(ev, false) || imageUrl(ev, true))
    ).flat;
    monthEvents.forEach((ev) => {
      const img = imageUrl(ev, false) || imageUrl(ev, true);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "poster-tile";
      btn.style.backgroundImage = `url('${escapeAttr(img)}')`;
      btn.setAttribute("aria-label", ev.title || "Event");
      btn.addEventListener("click", () => openDetail(ev.id));
      host.appendChild(btn);
    });
    setBrandTitle(monthEvents.length);
    clearResultCount();
    if (empty) {
      empty.classList.toggle("hidden", monthEvents.length > 0);
      empty.textContent = state.events.length
        ? "No posters this month."
        : "No upcoming events.";
    }
  }

  function clusterBoundsTiny(bounds, map) {
    if (!bounds || typeof bounds.isValid !== "function" || !bounds.isValid()) return true;
    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    // Stacked venue only — nearby-but-separate places should zoom, not spiderfy.
    if (map && typeof map.distance === "function") {
      return map.distance(sw, ne) < 45;
    }
    return Math.abs(ne.lat - sw.lat) < 0.0003 && Math.abs(ne.lng - sw.lng) < 0.0003;
  }

  function ensureMap() {
    if (state.map) return;
    if (typeof L === "undefined") return;
    const center = state.data?.center || { lat: 36.451456, lng: 28.2234119, zoom: 12 };
    state.mapHome = {
      lat: Number(center.lat),
      lng: Number(center.lng),
      zoom: Number(center.zoom) || 12,
    };
    state.map = L.map("map", { scrollWheelZoom: true }).setView(
      [state.mapHome.lat, state.mapHome.lng],
      state.mapHome.zoom
    );
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(state.map);
    state.clusters = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 36,
      spiderfyOnMaxZoom: true,
      zoomToBoundsOnClick: false,
      iconCreateFunction(cluster) {
        const n = cluster.getChildCount();
        let size = "small";
        if (n >= 100) size = "large";
        else if (n >= 10) size = "medium";
        return L.divIcon({
          html: `<div><span>${n}</span></div>`,
          className: `marker-cluster marker-cluster-${size}`,
          iconSize: L.point(28, 28),
        });
      },
    });
    state.clusters.on("clusterclick", (e) => {
      const cluster = e.layer;
      const map = state.map;
      // Faded center while spiderfied: click collapses back to the cluster.
      if (state.clusters._spiderfied === cluster) {
        cluster.unspiderfy();
        return;
      }
      const bounds = cluster.getBounds();
      const maxZ = Math.min(18, map.getMaxZoom());
      if (clusterBoundsTiny(bounds, map) || map.getZoom() >= maxZ) {
        cluster.spiderfy();
        return;
      }
      // Prefer zoom. fitBounds often no-ops when the group already fits the view —
      // that used to force spiderfy; nudge +1 zoom instead so nearby venues separate.
      const zoomBefore = map.getZoom();
      let wantZoom = zoomBefore + 1;
      try {
        wantZoom = Math.max(
          zoomBefore + 1,
          Math.min(maxZ, map.getBoundsZoom(bounds.pad(0.2), false))
        );
      } catch (_) {
        /* getBoundsZoom can throw on degenerate bounds */
      }
      if (wantZoom > zoomBefore) {
        map.setView(bounds.getCenter(), Math.min(maxZ, wantZoom));
        return;
      }
      map.fitBounds(bounds.pad(0.25), { maxZoom: maxZ });
    });
    state.map.addLayer(state.clusters);
    const resetBtn = $("#map-reset");
    const fitBtn = $("#map-fit");
    if (resetBtn && !resetBtn.dataset.bound) {
      resetBtn.dataset.bound = "1";
      resetBtn.addEventListener("click", resetMapHome);
    }
    if (fitBtn && !fitBtn.dataset.bound) {
      fitBtn.dataset.bound = "1";
      fitBtn.addEventListener("click", fitMap);
    }
    renderMarkers();
  }

  function resetMapHome() {
    if (!state.map) return;
    const home = state.mapHome || state.data?.center || { lat: 36.451456, lng: 28.2234119, zoom: 12 };
    state.map.setView([Number(home.lat), Number(home.lng)], Number(home.zoom) || 12);
  }

  function markerIcon(ev, selected) {
    const img = imageUrl(ev, true) || imageUrl(ev, false);
    const on = selected === true || (selected == null && ev && ev.id === state.mapSelectedId);
    return L.divIcon({
      className: "leaflet-marker-photo-wrap" + (on ? " is-selected" : ""),
      html: `<div class="leaflet-marker-photo${on ? " is-selected" : ""}" style="${
        img ? `background-image:url('${escapeAttr(img)}')` : "background:#0a5c56"
      }"></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
  }

  function renderMarkers() {
    if (!state.map || !state.clusters) return;
    state.clusters.clearLayers();
    state.filtered
      .filter((ev) => ev.lat != null && ev.lng != null)
      .forEach((ev) => {
        const marker = L.marker([Number(ev.lat), Number(ev.lng)], {
          icon: markerIcon(ev),
        });
        marker._eventRef = ev;
        marker.on("click", () => showMapSheet(ev));
        state.clusters.addLayer(marker);
      });
  }

  function refreshMapSelectionIcons() {
    if (!state.clusters) return;
    state.clusters.eachLayer((marker) => {
      const ev = marker._eventRef;
      if (!ev || typeof marker.setIcon !== "function") return;
      marker.setIcon(markerIcon(ev));
    });
  }

  function fitMap() {
    if (!state.map || !state.clusters || !state.clusters.getLayers().length) return;
    state.map.fitBounds(state.clusters.getBounds().pad(0.2));
  }

  function showMapSheet(ev) {
    const sheet = $("#map-sheet");
    const thumb = imageUrl(ev, true) || imageUrl(ev, false);
    const maps = navigateUrl(ev);
    state.mapSelectedId = ev.id;
    refreshMapSelectionIcons();
    sheet.classList.remove("hidden");
    sheet.innerHTML = `
      <button type="button" class="map-sheet-close" data-close-sheet aria-label="Close">\u00d7</button>
      <div class="thumb" style="${thumb ? `background-image:url('${escapeAttr(thumb)}')` : ""}"></div>
      <div>
        <h3>${escapeHtml(ev.title || "")}</h3>
        <p class="meta">${escapeHtml(fmtWhen(ev)) }</p>
        <p class="meta">${escapeHtml(ev.location || "")}</p>
      </div>
      <div class="sheet-actions" aria-label="Event actions">
        <button type="button" class="icon-btn circle-btn icon-btn-primary" data-open aria-label="Details" title="Details">
          <svg class="icon-svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path fill="currentColor" d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm4 18H6V4h7v5h5v11zM8 12h8v2H8v-2zm0 4h8v2H8v-2z"/>
          </svg>
        </button>
        ${
          (ev.url || "").trim()
            ? `<a class="icon-btn circle-btn tickets-btn" href="${escapeAttr(
                /^https?:\/\//i.test(String(ev.url).trim()) ? String(ev.url).trim() : `https://${String(ev.url).trim()}`
              )}" target="_blank" rel="noopener" aria-label="More info" title="${escapeAttr(
                urlDisplayLabel(ev.url) || "More info"
              )}">
            <svg class="icon-svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path fill="currentColor" d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"/>
            </svg>
          </a>`
            : ""
        }
        ${
          maps
            ? `<a class="icon-btn circle-btn navigate-btn" href="${escapeAttr(maps)}" target="_blank" rel="noopener" aria-label="Directions" title="Directions">
            <svg class="icon-svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path fill="currentColor" d="M12 2 4.5 20.29l.71.71L12 18l6.79 3 .71-.71z"/>
            </svg>
          </a>`
            : ""
        }
        <div class="cal-menu-wrap">
          <button type="button" class="icon-btn circle-btn" data-cal-btn aria-haspopup="true" aria-expanded="false" aria-label="Calendar" title="Calendar">
            <svg class="icon-svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path fill="currentColor" d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-2 .9-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zM5 8V6h14v2H5z"/>
            </svg>
          </button>
          <div class="cal-menu hidden" data-cal-menu role="menu">
            <a class="cal-menu-item" data-gcal href="${escapeAttr(googleCalUrl(ev))}" target="_blank" rel="noopener" role="menuitem">Google Calendar</a>
            <button type="button" class="cal-menu-item" data-ics role="menuitem">Download .ics</button>
          </div>
        </div>
        <div class="cal-menu-wrap">
          <button type="button" class="icon-btn circle-btn" data-share-btn aria-haspopup="true" aria-expanded="false" aria-label="Share" title="Share">
            <svg class="icon-svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path fill="currentColor" d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/>
            </svg>
          </button>
          <div class="cal-menu hidden" data-share-menu role="menu">
            <button type="button" data-share="copy" class="cal-menu-item" role="menuitem">Copy link</button>
            <a data-share="whatsapp" class="cal-menu-item" target="_blank" rel="noopener" role="menuitem">WhatsApp</a>
            <a data-share="facebook" class="cal-menu-item" target="_blank" rel="noopener" role="menuitem">Facebook</a>
            <a data-share="x" class="cal-menu-item" target="_blank" rel="noopener" role="menuitem">X</a>
            <a data-share="mail" class="cal-menu-item" role="menuitem">Mail</a>
          </div>
        </div>
      </div>`;
    sheet.querySelector("[data-close-sheet]").addEventListener("click", closeMapSheet);
    sheet.querySelector("[data-open]").addEventListener("click", () => openDetail(ev.id));
    bindCalMenu(sheet.querySelector("[data-cal-btn]"), sheet.querySelector("[data-cal-menu]"), () =>
      downloadIcs(ev)
    );
    const shareMenu = sheet.querySelector("[data-share-menu]");
    sheet.querySelector("[data-share-btn]").addEventListener("click", (e) => {
      e.stopPropagation();
      shareEvent(ev, shareMenu);
    });
    shareMenu.querySelector('[data-share="copy"]').addEventListener("click", async () => {
      const url = eventShareUrl(ev);
      const copyBtn = shareMenu.querySelector('[data-share="copy"]');
      try {
        await navigator.clipboard.writeText(url);
        copyBtn.textContent = "Copied";
        setTimeout(() => {
          copyBtn.textContent = "Copy link";
        }, 1200);
      } catch (_) {
        prompt("Copy this link", url);
      }
      closeCalMenus();
    });
    shareMenu.querySelectorAll("a.cal-menu-item").forEach((a) =>
      a.addEventListener("click", () => closeCalMenus())
    );
  }

  function closeMapSheet() {
    const sheet = $("#map-sheet");
    if (!sheet) return;
    sheet.classList.add("hidden");
    sheet.innerHTML = "";
    state.mapSelectedId = null;
    refreshMapSelectionIcons();
  }

  function renderAll() {
    renderList();
    if (state.view === "rails") renderRails();
    if (state.view === "posters") renderPosters();
    if (state.view === "calendar") syncCalendar();
    if (state.view === "directory") renderDirectory();
    if (state.map) {
      renderMarkers();
      if (state.view === "map") fitMap();
    }
    if (state.view === "calendar" || state.view === "map" || state.view === "directory") {
      setBrandTitle(state.filtered.length);
      clearResultCount();
    }
  }

  function urlDisplayLabel(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    try {
      const href = /^https?:\/\//i.test(s) ? s : `https://${s}`;
      const host = new URL(href).host.replace(/^www\./i, "");
      return host || s.replace(/^https?:\/\//i, "");
    } catch (_) {
      return s.replace(/^https?:\/\//i, "");
    }
  }

  function directoryNames(tab) {
    const store = tab === "organizers" ? state.organizers : tab === "venues" ? state.venueCatalog : state.artists;
    const names = new Set(
      Object.keys(store || {})
        .map((n) => String(n || "").trim())
        .filter(Boolean)
    );
    if (tab === "venues") {
      state.events.forEach((ev) => {
        const key = (ev.locationKey || ev.location || "").trim();
        if (key) names.add(key);
      });
    }
    return names;
  }

  function renderDirectory() {
    const list = $("#directory-list");
    const empty = $("#directory-empty");
    if (!list) return;
    // Tabs with no entries are hidden; an empty tab falls through to the first one with entries.
    const tabs = ["artists", "organizers", "venues"];
    const filled = tabs.filter((t) => directoryNames(t).size > 0);
    let tab = tabs.includes(state.directoryTab) ? state.directoryTab : "artists";
    if (filled.length && !filled.includes(tab)) tab = filled[0];
    state.directoryTab = tab;
    $$("[data-directory-tab]").forEach((btn) => {
      const on = btn.dataset.directoryTab === tab;
      btn.hidden = filled.length > 0 && !filled.includes(btn.dataset.directoryTab);
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    $$("[data-directory-sort]").forEach((btn) =>
      btn.setAttribute("aria-pressed", String(btn.dataset.directorySort === state.directorySort))
    );
    const searchInput = $("#directory-search");
    if (searchInput && searchInput.value !== state.directorySearch) {
      searchInput.value = state.directorySearch;
    }
    const clearBtn = $("#directory-search-clear");
    if (clearBtn) clearBtn.classList.toggle("hidden", !state.directorySearch.trim());

    let store;
    let kind;
    if (tab === "organizers") {
      store = state.organizers;
      kind = "organizer";
    } else if (tab === "venues") {
      store = state.venueCatalog;
      kind = "venue";
    } else {
      store = state.artists;
      kind = "artist";
    }
    const nameSet = new Set(
      Object.keys(store || {})
        .map((n) => String(n || "").trim())
        .filter(Boolean)
    );
    if (kind === "venue") {
      state.events.forEach((ev) => {
        const key = (ev.locationKey || ev.location || "").trim();
        if (key) nameSet.add(key);
      });
    }
    const q = state.directorySearch.trim().toLowerCase();
    const label = (n) => entityDisplayName(findEntity(kind, n) || { name: n });
    const counts = new Map([...nameSet].map((n) => [n, eventsForEntity(kind, n).length]));
    const names = [...nameSet]
      .filter((n) => {
        if (!q) return true;
        const ent = findEntity(kind, n) || { name: n };
        const hay = `${n} ${ent.nameTranslated || ""} ${ent.nameOriginal || ""} ${entityDisplayName(ent)}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) =>
        (state.directorySort === "count" ? counts.get(b) - counts.get(a) : 0) ||
        label(a).localeCompare(label(b), undefined, { sensitivity: "base" })
      );
    list.innerHTML = "";
    if (!names.length) {
      empty?.classList.remove("hidden");
      empty.textContent = q ? "No matches." : "No entries yet.";
      return;
    }
    empty?.classList.add("hidden");
    names.forEach((name) => {
      const ent = findEntity(kind, name) || { name };
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "directory-row";
      const title = document.createElement("span");
      title.className = "directory-row-title";
      title.textContent = entityDisplayName(ent) || name;
      const meta = document.createElement("span");
      meta.className = "directory-row-meta";
      const upcoming = counts.get(name) || 0;
      meta.textContent = upcoming ? `${upcoming} upcoming` : "";
      btn.append(title, meta);
      btn.addEventListener("click", () => openEntity(kind, name));
      list.appendChild(btn);
    });
  }

  function findEvent(id) {
    return state.events.find((ev) => ev.id === id);
  }

  function openLightbox(src, alt) {
    if (!src) return;
    const box = $("#lightbox");
    const img = $("#lightbox-img");
    img.src = src;
    img.alt = alt || "";
    box.classList.remove("hidden");
  }

  function closeLightbox() {
    $("#lightbox").classList.add("hidden");
    $("#lightbox-img").removeAttribute("src");
  }

  let detailScrollY = 0;
  let detailClickBlockUntil = 0;
  let detailScrollBlockUntil = 0;

  function blockDetailGhostClick(ms = 450) {
    detailClickBlockUntil = Date.now() + ms;
  }

  function blockDetailGhostScroll(ms = 400) {
    detailScrollBlockUntil = Date.now() + ms;
  }

  function installDetailInteractionGuards() {
    if (installDetailInteractionGuards.done) return;
    installDetailInteractionGuards.done = true;
    const swallowGhost = (e) => {
      if (Date.now() >= detailClickBlockUntil) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };
    const swallowGhostScroll = (e) => {
      if (Date.now() >= detailScrollBlockUntil) return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("click", swallowGhost, true);
    document.addEventListener("pointerup", swallowGhost, true);
    document.addEventListener("touchmove", swallowGhostScroll, { capture: true, passive: false });
    document.addEventListener("wheel", swallowGhostScroll, { capture: true, passive: false });
  }

  function lockDetailPageScroll() {
    if (document.body.classList.contains("detail-open")) return;
    detailScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    document.body.classList.add("detail-open");
    document.body.style.position = "fixed";
    document.body.style.top = `-${detailScrollY}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
  }

  function restoreDetailPageScroll(y) {
    window.scrollTo({ top: y, left: 0, behavior: "instant" });
  }

  function unlockDetailPageScroll() {
    if (!document.body.classList.contains("detail-open")) return;
    // Keep lock while entity drawer is open (closeDetail's deferred unlock must not fight it).
    if ($("#entity") && !$("#entity").classList.contains("hidden")) return;
    if ($("#detail") && !$("#detail").classList.contains("hidden")) return;
    const y = detailScrollY;
    document.body.classList.remove("detail-open");
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    restoreDetailPageScroll(y);
    requestAnimationFrame(() => restoreDetailPageScroll(y));
  }

  function syncDetailBackUi() {
    const show = Boolean(state.detailFromEntity);
    $$("[data-detail-back]").forEach((btn) => btn.classList.toggle("hidden", !show));
  }

  function openDetail(id, opts = {}) {
    const ev = findEvent(id);
    if (!ev) return;
    const fromEntity = opts.fromEntity;
    if (fromEntity && fromEntity.kind && fromEntity.name) {
      state.detailFromEntity = { kind: fromEntity.kind, name: fromEntity.name };
    } else if (!opts.keepFromEntity) {
      state.detailFromEntity = null;
    }
    state.selected = ev;
    location.hash = `e=${encodeURIComponent(id)}`;
    $("#detail").classList.remove("hidden");
    syncDetailBackUi();
    const hero = $("#detail-hero");
    const img = imageUrl(ev, false) || imageUrl(ev, true);
    const small = imageUrl(ev, true);
    state.heroSrc = img;
    // Show the small picture the card already loaded, then swap in the full one once it has arrived.
    hero.style.backgroundImage = small && small !== img ? `url('${escapeAttr(small)}')` : "";
    hero.classList.toggle("img-none", !img);
    hero.classList.remove("img-missing");
    hero.classList.toggle("img-loading", Boolean(img));
    if (img) {
      const pre = new Image();
      pre.onload = () => {
        if (state.heroSrc !== img) return;
        hero.style.backgroundImage = `url('${escapeAttr(img)}')`;
        hero.classList.remove("img-loading");
      };
      pre.onerror = () => {
        if (state.heroSrc !== img) return;
        hero.classList.remove("img-loading");
        if (!small || small === img) hero.classList.add("img-missing");
      };
      pre.src = img;
    }
    hero.disabled = !img;
    $("#detail-title").textContent = ev.title || "Untitled";
    const star = $("#detail-star");
    star.dataset.star = String(ev.id || "");
    star.textContent = isStarred(ev.id) ? "★" : "☆";
    star.setAttribute("aria-pressed", isStarred(ev.id) ? "true" : "false");
    star.setAttribute("aria-label", isStarred(ev.id) ? "Unstar event" : "Star event");
    $("#detail-when").textContent = fmtWhen(ev);
    const priceEl = $("#detail-price");
    if (priceShouldShow(ev.price)) {
      priceEl.textContent = String(ev.price).trim();
      priceEl.classList.remove("hidden");
    } else {
      priceEl.textContent = "";
      priceEl.classList.add("hidden");
    }
    const where = $("#detail-where");
    where.textContent = ev.location || "";
    const venueKey = (ev.locationKey || "").trim();
    const canVenue = Boolean(venueKey || ev.location);
    where.classList.toggle("location-link", canVenue);
    where.classList.toggle("entity-link", canVenue);
    if (canVenue) {
      where.setAttribute("role", "link");
      where.tabIndex = 0;
      where.setAttribute("title", "Open venue");
      where.onclick = () => openEntity("venue", venueKey || ev.location, { fromEventId: ev.id });
      where.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openEntity("venue", venueKey || ev.location, { fromEventId: ev.id });
        }
      };
    } else {
      where.removeAttribute("role");
      where.removeAttribute("tabindex");
      where.removeAttribute("title");
      where.onclick = null;
      where.onkeydown = null;
    }
    // An event can name several artists / organizers ("A; B"): each name links to its own page.
    const fillNames = (el, kind, value) => {
      const names = splitNames(value);
      el.classList.toggle("hidden", !names.length);
      el.classList.remove("entity-link");
      el.removeAttribute("role");
      el.removeAttribute("tabindex");
      el.onclick = null;
      el.onkeydown = null;
      el.innerHTML = names
        .map((n) => `<span class="entity-link" role="link" tabindex="0" data-entity="${escapeHtml(n)}">${escapeHtml(entityDisplayName(findEntity(kind, n)) || n)}</span>`)
        .join('<span class="name-sep">, </span>');
      el.querySelectorAll("[data-entity]").forEach((span) => {
        const go = () => openEntity(kind, span.dataset.entity, { fromEventId: ev.id });
        span.onclick = go;
        span.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            go();
          }
        };
      });
    };
    fillNames($("#detail-artist"), "artist", ev.artist);
    fillNames($("#detail-organizer"), "organizer", ev.organizer);
    const lineupSec = $("#detail-lineup-label")?.closest(".detail-section");
    if (lineupSec) lineupSec.classList.toggle("hidden", !ev.artist && !ev.organizer);
    const cats = $("#detail-cats");
    cats.innerHTML = "";
    (ev.category || []).forEach((c) => {
      const span = document.createElement("button");
      span.type = "button";
      span.className = "chip" + (state.categories.has(c) ? " active" : "");
      span.textContent = c;
      span.dataset.cat = c;
      span.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleCategoryFilter(c, { closeDetailAfter: true });
      });
      cats.appendChild(span);
    });
    const notesEl = $("#detail-notes");
    const notesHtml = formatNotesHtml(ev.notes);
    if (notesHtml) {
      notesEl.innerHTML = notesHtml;
      notesEl.classList.remove("hidden");
    } else {
      notesEl.textContent = "";
      notesEl.classList.add("hidden");
    }
    $("#share-menu")?.classList.add("hidden");
    $("#btn-share")?.setAttribute("aria-expanded", "false");
    $("#btn-gcal").href = googleCalUrl(ev);
    const hasCoords = ev.lat != null && ev.lng != null;
    $("#detail-map-hint").classList.toggle("hidden", hasCoords || !ev.location);
    const tickets = $("#btn-tickets");
    const ticketUrl = (ev.url || "").trim();
    if (tickets) {
      if (ticketUrl) {
        tickets.href = /^https?:\/\//i.test(ticketUrl) ? ticketUrl : `https://${ticketUrl}`;
        tickets.title = urlDisplayLabel(ticketUrl) || "More info";
        tickets.classList.remove("hidden");
      } else {
        tickets.removeAttribute("href");
        tickets.title = "More info";
        tickets.classList.add("hidden");
      }
    }
    const nav = $("#btn-navigate");
    const maps = navigateUrl(ev);
    if (maps) {
      nav.href = maps;
      nav.classList.remove("hidden");
    } else {
      nav.removeAttribute("href");
      nav.classList.add("hidden");
    }
    renderMiniMap(ev);
    const sheet = $(".detail-sheet");
    if (sheet) {
      sheet.classList.remove("is-dragging");
      sheet.style.transform = "";
      const panel = sheet.querySelector(".detail-scroll") || sheet.querySelector(".detail-panel");
      if (panel) panel.scrollTop = 0;
    }
    lockDetailPageScroll();
  }

  function bindDetailDrawer() {
    installDetailInteractionGuards();
    const detail = $("#detail");
    const sheet = $(".detail-sheet");
    const chrome = sheet?.querySelector("[data-detail-drag]");
    const panel = sheet?.querySelector(".detail-scroll") || sheet?.querySelector(".detail-panel");
    if (!sheet || !chrome) return;
    const drag = bindPullToDismiss({ sheet, chrome, panel, onClose: closeDetail, skipSelector: ".detail-close" });

    detail.addEventListener(
      "wheel",
      (e) => {
        if (!$("#detail").classList.contains("hidden") && !e.target.closest(".detail-panel")) {
          e.preventDefault();
        }
      },
      { passive: false }
    );
    detail.addEventListener(
      "touchmove",
      (e) => {
        if ($("#detail").classList.contains("hidden")) return;
        if (e.target.closest(".detail-panel") && !drag.active()) return;
        e.preventDefault();
      },
      { passive: false }
    );
  }

  /* Venue / artist / organizer page: same pull-down-to-close as the event drawer. */
  function bindEntityDrawer() {
    const root = $("#entity");
    const sheet = root?.querySelector(".entity-sheet");
    const chrome = sheet?.querySelector(".entity-sheet-chrome");
    const panel = sheet?.querySelector(".entity-scroll");
    if (!sheet || !chrome) return;
    const drag = bindPullToDismiss({ sheet, chrome, panel, onClose: closeEntity, skipSelector: "a, button" });
    root.addEventListener(
      "touchmove",
      (e) => {
        if (root.classList.contains("hidden")) return;
        if (e.target.closest(".entity-scroll") && !drag.active()) return;
        e.preventDefault();
      },
      { passive: false }
    );
  }

  /** Drag the header (or pull the list down while it is at its top) to close a bottom sheet. */
  function bindPullToDismiss({ sheet, chrome, panel, onClose, skipSelector }) {
    /* Dismiss when pulled past this fraction of the viewport height (was 0.5). */
    const DISMISS_RATIO = 0.22;
    const ARM_PX = 8;

    let startY = 0;
    let currentY = 0;
    let dragging = false;
    let dragMoved = false;
    let captureEl = null;
    let panelArmed = false;
    let panelDragging = false;
    let atTopPullStartY = null;

    const resetSheet = () => {
      sheet.classList.remove("is-dragging");
      sheet.style.transform = "";
      dragging = false;
      currentY = 0;
      dragMoved = false;
      captureEl = null;
      panelArmed = false;
      panelDragging = false;
      atTopPullStartY = null;
    };

    const beginSheetDrag = (e, el) => {
      dragging = true;
      dragMoved = false;
      startY = e.clientY;
      currentY = 0;
      captureEl = el;
      sheet.classList.add("is-dragging");
      el.setPointerCapture?.(e.pointerId);
    };

    const moveSheetDrag = (e) => {
      if (!dragging) return;
      const nextY = Math.max(0, e.clientY - startY);
      if (nextY > ARM_PX) dragMoved = true;
      if (!dragMoved) return;
      currentY = nextY;
      sheet.style.transform = `translateY(${currentY}px)`;
      e.preventDefault();
    };

    const finishSheetDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      captureEl?.releasePointerCapture?.(e.pointerId);
      const shouldClose = currentY > window.innerHeight * DISMISS_RATIO;
      const moved = dragMoved;
      if (shouldClose) {
        e.preventDefault();
        e.stopPropagation();
        blockDetailGhostClick();
        blockDetailGhostScroll();
        resetSheet();
        onClose();
        return;
      }
      if (moved) blockDetailGhostClick(300);
      resetSheet();
    };

    const interactivePanelTarget = (el) =>
      !!el?.closest?.(
        "a, button, input, textarea, select, label, .leaflet-container, .mini-map, .entity-link, [data-close], [data-entity-close], [role='menu'], [role='menuitem']"
      );

    chrome.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (skipSelector && e.target.closest(skipSelector)) return;
      beginSheetDrag(e, chrome);
    });
    chrome.addEventListener("pointermove", moveSheetDrag);
    chrome.addEventListener("pointerup", finishSheetDrag);
    chrome.addEventListener("pointercancel", resetSheet);

    if (panel) {
      panel.addEventListener("pointerdown", (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        if (interactivePanelTarget(e.target)) return;
        panelArmed = true;
        panelDragging = false;
        startY = e.clientY;
        currentY = 0;
        dragMoved = false;
        /* Only track pull-to-dismiss from top; re-arm after scroll-up without releasing. */
        atTopPullStartY = panel.scrollTop <= 0 ? e.clientY : null;
      });

      panel.addEventListener(
        "pointermove",
        (e) => {
          if (panelDragging || dragging) {
            moveSheetDrag(e);
            return;
          }
          if (!panelArmed) return;

          if (panel.scrollTop > 0) {
            atTopPullStartY = null;
            return;
          }

          /* Arrived back at top mid-gesture (scroll down then up): start measuring pull here. */
          if (atTopPullStartY == null) {
            atTopPullStartY = e.clientY;
            return;
          }

          const pull = e.clientY - atTopPullStartY;
          if (pull <= ARM_PX) return;

          panelDragging = true;
          beginSheetDrag(e, panel);
          startY = e.clientY - pull;
          currentY = Math.max(0, pull);
          dragMoved = true;
          sheet.style.transform = `translateY(${currentY}px)`;
          e.preventDefault();
        },
        { passive: false }
      );

      const endPanel = (e) => {
        if (panelDragging || dragging) {
          panelDragging = false;
          finishSheetDrag(e);
          return;
        }
        panelArmed = false;
        atTopPullStartY = null;
      };
      panel.addEventListener("pointerup", endPanel);
      panel.addEventListener("pointercancel", () => {
        panelArmed = false;
        panelDragging = false;
        atTopPullStartY = null;
        if (dragging) resetSheet();
      });
    }

    return { active: () => panelDragging || dragging };
  }

  function openLocationOnMap(ev) {
    if (!ev || !ev.location || !state.enabledViews.has("map")) return;
    closeDetail();
    state.venues = new Set([ev.location]);
    renderLocationFilter();
    state._mapFocus = {
      id: ev.id,
      lat: ev.lat,
      lng: ev.lng,
    };
    setView("map");
  }

  function closeDetail() {
    const sheet = $(".detail-sheet");
    if (sheet) {
      sheet.classList.remove("is-dragging");
      sheet.style.transform = "";
    }
    $("#detail").classList.add("hidden");
    if (state.miniMap) {
      state.miniMap.remove();
      state.miniMap = null;
    }
    if (location.hash.startsWith("#e=")) {
      history.replaceState(null, "", location.pathname + location.search);
    }
    state.selected = null;
    state.heroSrc = "";
    state.detailFromEntity = null;
    syncDetailBackUi();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => unlockDetailPageScroll());
    });
  }

  function renderMiniMap(ev) {
    const host = $("#detail-mini-map");
    if (state.miniMap) {
      state.miniMap.remove();
      state.miniMap = null;
    }
    if (ev.lat == null || ev.lng == null || typeof L === "undefined") {
      host.classList.add("hidden");
      return;
    }
    host.classList.remove("hidden");
    host.innerHTML = "";
    requestAnimationFrame(() => {
      state.miniMap = L.map(host, {
        zoomControl: false,
        attributionControl: false,
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
      }).setView([ev.lat, ev.lng], 15);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(
        state.miniMap
      );
      L.marker([ev.lat, ev.lng], { icon: markerIcon(ev) }).addTo(state.miniMap);
      const fix = () => {
        if (!state.miniMap) return;
        state.miniMap.invalidateSize();
        state.miniMap.setView([ev.lat, ev.lng], 15);
      };
      requestAnimationFrame(fix);
      setTimeout(fix, 120);
    });
  }

  function icsDate(ev, end) {
    const date = end ? ev.endDate || ev.date : ev.date;
    const compact = (date || "").replace(/-/g, "");
    if (!ev.time || end) {
      if (end) {
        const d = parseISO(ev.endDate || ev.date);
        if (!d) return compact;
        return isoDate(addDays(d, 1)).replace(/-/g, "");
      }
      return compact;
    }
    const [hh, mm] = ev.time.split(":");
    return `${compact}T${hh}${mm}00`;
  }

  function weeklyRrule(ev) {
    const days = normalizeRecurWeekdays(ev.recurWeekdays);
    if (!days.length || !isMultiDay(ev)) return "";
    const byday = days.map((c) => ICS_BYDAY[c]).join(",");
    const untilDay = (ev.endDate || ev.date || "").replace(/-/g, "");
    if (!untilDay) return "";
    const until = ev.time ? `${untilDay}T205959Z` : `${untilDay}T235959Z`;
    return `RRULE:FREQ=WEEKLY;BYDAY=${byday};UNTIL=${until}`;
  }

  function icsBody(ev) {
    const timed = Boolean(ev.time);
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
    const uid = `${ev.id || "event"}@event-manager`;
    const summary = escapeIcs(ev.title || "Event");
    const desc = escapeIcs((ev.notes || "").replace(/\r?\n/g, "\\n"));
    const loc = escapeIcs(ev.location || "");
    const url = ev.url ? `URL:${ev.url}\r\n` : "";
    const rrule = weeklyRrule(ev);
    // Weekly series: single-day DTSTART/DTEND + RRULE (not continuous span).
    const seriesEv = rrule ? { ...ev, endDate: "" } : ev;
    if (timed) {
      return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Event Manager//EN",
        "CALSCALE:GREGORIAN",
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${icsDate(seriesEv, false)}`,
        `DTEND:${icsDate({ ...seriesEv, time: bumpHour(seriesEv.time) }, false)}`,
        rrule,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${desc}`,
        `LOCATION:${loc}`,
        url.trim(),
        "END:VEVENT",
        "END:VCALENDAR",
      ]
        .filter(Boolean)
        .join("\r\n");
    }
    return [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Event Manager//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(seriesEv, false)}`,
      `DTEND;VALUE=DATE:${icsDate(seriesEv, true)}`,
      rrule,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      `LOCATION:${loc}`,
      url.trim(),
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .filter(Boolean)
      .join("\r\n");
  }

  function bumpHour(time) {
    const [hh, mm] = (time || "00:00").split(":").map(Number);
    const d = new Date(2000, 0, 1, hh || 0, mm || 0);
    d.setHours(d.getHours() + 2);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function downloadIcs(ev) {
    const blob = new Blob([icsBody(ev)], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(ev.title || "event").replace(/[^\w\-]+/g, "_").slice(0, 40)}.ics`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function googleCalUrl(ev) {
    const text = encodeURIComponent(ev.title || "Event");
    const details = encodeURIComponent(ev.notes || "");
    const location = encodeURIComponent(ev.location || "");
    let dates;
    if (ev.time) {
      dates = `${icsDate(ev, false)}/${icsDate({ ...ev, time: bumpHour(ev.time) }, false)}`;
    } else {
      dates = `${icsDate(ev, false)}/${icsDate(ev, true)}`;
    }
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${dates}&details=${details}&location=${location}`;
  }

  function eventShareUrl(ev) {
    const dir = location.pathname.replace(/[^/]*$/, "");
    // Published event pages (e/<id>.html) carry the event's own title and poster for link previews.
    if (state.data && state.data.eventPages && ev.pageId) {
      return `${location.origin}${dir}e/${encodeURIComponent(ev.pageId)}.html`;
    }
    const base = `${location.origin}${location.pathname}${location.search}`;
    return `${base}#e=${encodeURIComponent(ev.id)}`;
  }

  function fillShareMenuLinks(ev, menu) {
    if (!menu || !ev) return;
    const url = eventShareUrl(ev);
    const title = ev.title || "Event";
    const text = `${title}\n${fmtWhen(ev)}${ev.location ? `\n${ev.location}` : ""}`;
    const wa = menu.querySelector('[data-share="whatsapp"]');
    if (wa) wa.href = `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
    const fb = menu.querySelector('[data-share="facebook"]');
    if (fb) fb.href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
    const x = menu.querySelector('[data-share="x"]');
    if (x) x.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`;
    const mail = menu.querySelector('[data-share="mail"]');
    if (mail) mail.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${text}\n${url}`)}`;
  }

  async function shareEvent(ev, shareHost) {
    const url = eventShareUrl(ev);
    const title = ev.title || "Event";
    const text = `${title}\n${fmtWhen(ev)}${ev.location ? `\n${ev.location}` : ""}`;
    /* Touch: system share sheet. Desktop/fine pointer: calendar-style popup. */
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, text, url });
      } catch (_) {
        /* cancel or error */
      }
      return;
    }
    const menu = shareHost || $("#share-menu");
    if (!menu) return;
    fillShareMenuLinks(ev, menu);
    /* Legacy map sheet row: just reveal inline links */
    if (menu.classList.contains("share-row")) {
      menu.classList.toggle("hidden");
      return;
    }
    const btn = menu.closest(".cal-menu-wrap")?.querySelector("[aria-haspopup]") || $("#btn-share");
    if (!btn) return;
    const open = menu.classList.contains("hidden");
    closeCalMenus(open ? menu : null);
    menu.classList.toggle("hidden", !open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function closeCalMenus(except) {
    $$(".cal-menu").forEach((menu) => {
      if (menu === except) return;
      menu.classList.add("hidden");
      const wrap = menu.closest(".cal-menu-wrap");
      const btn = wrap && wrap.querySelector("[aria-haspopup]");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  }

  function bindCalMenu(btn, menu, onIcs) {
    if (!btn || !menu) return;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = menu.classList.contains("hidden");
      closeCalMenus(open ? menu : null);
      menu.classList.toggle("hidden", !open);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    const ics = menu.querySelector("[data-ics], #btn-ics");
    if (ics && onIcs) {
      ics.addEventListener("click", () => {
        onIcs();
        closeCalMenus();
      });
    }
    menu.querySelectorAll("a.cal-menu-item").forEach((a) =>
      a.addEventListener("click", () => closeCalMenus())
    );
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function safeNoteHref(raw) {
    const url = String(raw || "").trim();
    if (/^https?:\/\//i.test(url)) return url;
    if (/^www\./i.test(url)) return `https://${url}`;
    return "";
  }

  function unwrapMarkdownFence(text) {
    const raw = String(text || "").trim();
    const m = raw.match(/^```(?:markdown|md)?\s*\r?\n([\s\S]*?)\r?\n```$/i);
    return m ? m[1].trim() : raw;
  }

  function mapNotesTextSegments(html, fn) {
    return String(html || "").replace(/(<[^>]+>)|([^<]+)/g, (_m, tag, text) => (tag ? tag : fn(text)));
  }

  function applyNotesInlineMd(html) {
    return mapNotesTextSegments(html, (text) => {
      let out = text;
      out = out.replace(/`([^`\n]+)`/g, "<code>$1</code>");
      out = out.replace(/~~(.+?)~~/g, "<del>$1</del>");
      out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      out = out.replace(/__(.+?)__/g, "<strong>$1</strong>");
      out = out.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");
      out = out.replace(/(^|[^A-Za-z0-9_])_([^_\n]+?)_(?![A-Za-z0-9_])/g, "$1<em>$2</em>");
      return out;
    });
  }

  function linkifyNotesHtml(html) {
    let out = html;
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, url) => {
      const href = safeNoteHref(url);
      if (!href) return `[${label}](${url})`;
      return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    // Bare URLs anywhere inline (not only after whitespace / line start).
    // No capturing groups — replace callback is (match, offset, string).
    out = out.replace(/(?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]\]]/gi, (url, offset, full) => {
      const prev = offset > 0 ? full[offset - 1] : "";
      if (prev && /[\w/=\"'`]/.test(prev)) return url;
      const before = full.slice(0, offset);
      if (/href=["']?$/i.test(before)) return url;
      const lastOpen = before.lastIndexOf("<a ");
      const lastClose = before.lastIndexOf("</a>");
      if (lastOpen > lastClose) return url;
      const href = safeNoteHref(url);
      if (!href) return url;
      return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${url}</a>`;
    });
    return out;
  }

  function notesListItemMatch(line) {
    const m = String(line || "").match(/^(\s*)([-*+]|\d+\.)\s+(?:\[([ xX])\]\s+)?(.*)$/);
    if (!m) return null;
    return {
      indent: m[1].replace(/\t/g, "  ").length,
      ordered: /^\d+\.$/.test(m[2]),
      task: m[3] == null ? null : String(m[3]).toLowerCase(),
      text: m[4] || "",
    };
  }

  function isNotesBlockStart(line) {
    return (
      /^(#{1,3})\s+/.test(line) ||
      /^>\s?/.test(line) ||
      /^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line) ||
      notesListItemMatch(line) != null
    );
  }

  /** Nested ul/ol including GFM task items `- [ ]` / `- [x]`. */
  function formatNotesList(lines, start) {
    const first = notesListItemMatch(lines[start]);
    if (!first) return null;
    const base = first.indent;
    const ordered = first.ordered;
    const items = [];
    let anyTask = false;
    let i = start;
    while (i < lines.length) {
      if (!String(lines[i] || "").trim()) break;
      const item = notesListItemMatch(lines[i]);
      if (!item || item.indent < base || item.ordered !== ordered) break;
      if (item.indent > base) break;
      i += 1;
      let nested = "";
      if (i < lines.length) {
        const next = notesListItemMatch(lines[i]);
        if (next && next.indent > base) {
          const sub = formatNotesList(lines, i);
          if (sub) {
            nested = sub.html;
            i = sub.next;
          }
        }
      }
      let body = item.text;
      if (item.task != null) {
        anyTask = true;
        const checked = item.task === "x";
        body =
          `<label class="task-item">` +
          `<input type="checkbox" disabled${checked ? " checked" : ""}>` +
          `<span>${item.text}</span></label>`;
      }
      items.push(`<li>${body}${nested}</li>`);
    }
    const tag = ordered ? "ol" : "ul";
    const cls = anyTask ? ' class="task-list"' : "";
    return { html: `<${tag}${cls}>${items.join("")}</${tag}>`, next: i };
  }

  /** Escape first, then linkify + inline MD, then block structure. */
  function formatNotesBlocks(escaped) {
    const lines = String(escaped || "").split(/\r?\n/);
    const parts = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i += 1;
        continue;
      }
      if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
        parts.push("<hr>");
        i += 1;
        continue;
      }
      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      if (heading) {
        const level = heading[1].length + 1;
        parts.push(`<h${level}>${heading[2]}</h${level}>`);
        i += 1;
        continue;
      }
      if (/^>\s?/.test(line)) {
        const quote = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          quote.push(lines[i].replace(/^>\s?/, ""));
          i += 1;
        }
        parts.push(`<blockquote><p>${quote.join("<br>")}</p></blockquote>`);
        continue;
      }
      if (notesListItemMatch(line)) {
        const list = formatNotesList(lines, i);
        if (list) {
          parts.push(list.html);
          i = list.next;
          continue;
        }
      }
      const para = [];
      while (i < lines.length && lines[i].trim() && !isNotesBlockStart(lines[i])) {
        para.push(lines[i]);
        i += 1;
      }
      parts.push(`<p>${para.join("<br>")}</p>`);
    }
    return parts.join("");
  }

  function formatNotesHtml(text) {
    const raw = unwrapMarkdownFence(text);
    let html = escapeHtml(raw);
    if (!html) return "";
    // Linkify on flat text first so bare/markdown URLs work inline and at line start;
    // then inline MD on text segments only (won't touch href= / <a>).
    html = linkifyNotesHtml(html);
    html = applyNotesInlineMd(html);
    return formatNotesBlocks(html);
  }

  function escapeAttr(value) {
    return String(value || "").replace(/'/g, "%27").replace(/"/g, "&quot;");
  }

  function escapeIcs(value) {
    return String(value || "")
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  function shiftMonth(delta) {
    const keys = availableMonthKeys();
    const cur = state.focusMonth || "";
    const next =
      delta < 0 ? [...keys].reverse().find((k) => k < cur) : keys.find((k) => k > cur);
    if (!next) return;
    setFocusMonth(next);
  }

  function printEventsForMonth(key) {
    return state.filtered.filter((ev) => overlapsMonth(ev, key)).sort(sortSoonest);
  }

  function printFocusDate() {
    if (state.agendaDay) {
      const d = parseISO(state.agendaDay);
      if (d) return d;
    }
    return calFocusDate();
  }

  function printWeekStart(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const day = x.getDay();
    const offset = day === 0 ? 6 : day - 1;
    x.setDate(x.getDate() - offset);
    return x;
  }

  function printEventsForCurrentView() {
    ensureFocusMonth();
    if (state.view === "starred" || state.view === "map") {
      return state.filtered.slice().sort(sortSoonest);
    }
    if (state.view === "cards" || state.view === "table" || state.view === "posters") {
      return printEventsForMonth(state.focusMonth || monthKeyFromDate(new Date()));
    }
    return state.filtered.slice().sort(sortSoonest);
  }

  function truncatePrintText(value, max) {
    const t = String(value || "").trim();
    if (!t) return "";
    if (t.length <= max) return t;
    return `${t.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
  }

  function printSiteUrl() {
    const host = location.hostname || "";
    if (host === "localhost" || host === "127.0.0.1" || !host) {
      return "https://alexofrhodes.github.io/Rhodes-Events";
    }
    const path = (location.pathname || "").replace(/\/index\.html$/i, "").replace(/\/$/, "");
    return `${location.origin}${path}` || "https://alexofrhodes.github.io/Rhodes-Events";
  }

  function wrapPrintHtml(bodyHtml) {
    const url = printSiteUrl();
    const title = (state.data && state.data.title) || document.title || "Events";
    return `<div class="print-shell">
      <header class="print-brand">
        <img class="print-brand-icon" src="icons/icon-192.png" alt="" width="36" height="36" />
        <div class="print-brand-text">
          <div class="print-brand-title">${escapeHtml(title)}</div>
          <div class="print-brand-url">${escapeHtml(url)}</div>
        </div>
        <img class="print-brand-qr" src="icons/site-qr.png" alt="QR code for site" width="72" height="72" />
      </header>
      <div class="print-body">${bodyHtml}</div>
      <footer class="print-footer">
        <p class="print-footer-note">Details may change without notice; confirm with the venue or organizer.</p>
      </footer>
    </div>`;
  }

  function printChipHtml(ev, locMax) {
    const time = ev.time || "All day";
    const loc = locMax ? truncatePrintText(ev.location, locMax) : "";
    const locHtml = loc ? ` <span class="print-chip-loc">· ${escapeHtml(loc)}</span>` : "";
    return `<div class="print-chip"><span class="print-chip-time">${escapeHtml(time)}</span> ${escapeHtml(
      ev.title || "Untitled"
    )}${locHtml}</div>`;
  }

  function printListRowHtml(ev) {
    const thumb = imageUrl(ev, true) || imageUrl(ev, false);
    return `<div class="print-list-row">${
      thumb ? `<img src="${escapeAttr(thumb)}" alt="" />` : '<span class="print-list-ph"></span>'
    }<div><strong>${escapeHtml(ev.title || "Untitled")}</strong><span class="meta">${escapeHtml(
      fmtWhen(ev)
    )}${ev.location ? ` · ${escapeHtml(ev.location)}` : ""}</span></div></div>`;
  }

  function buildPrintMonthHtml() {
    const focus = printFocusDate();
    const y = focus.getFullYear();
    const m = focus.getMonth();
    const key = `${y}-${String(m + 1).padStart(2, "0")}`;
    const events = printEventsForMonth(key);
    const first = new Date(y, m, 1);
    const startPad = (first.getDay() - 1 + 7) % 7;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const dow = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(2000, 0, 3 + i);
      dow.push(d.toLocaleDateString(undefined, { weekday: "short" }));
    }
    let cells = "";
    for (let i = 0; i < startPad; i++) cells += '<div class="print-cal-cell empty"></div>';
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${key}-${String(day).padStart(2, "0")}`;
      const dayEvents = events.filter((ev) => eventOccursOn(ev, iso)).slice().sort(sortWithinDay);
      cells += `<div class="print-cal-cell"><div class="print-cal-daynum">${day}</div>${dayEvents
        .map((ev) => printChipHtml(ev, 14))
        .join("")}</div>`;
    }
    const title = focus.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    return `<h1>Month — ${escapeHtml(title)}</h1>
      <div class="print-cal-dows">${dow.map((d) => `<div>${escapeHtml(d)}</div>`).join("")}</div>
      <div class="print-cal-grid">${cells}</div>`;
  }

  function buildPrintWeekHtml() {
    const start = printWeekStart(printFocusDate());
    const end = addDays(start, 6);
    const title = `${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${end.toLocaleDateString(
      undefined,
      { month: "short", day: "numeric", year: "numeric" }
    )}`;
    let cols = "";
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      const iso = isoDate(d);
      const items = eventsOnDay(iso);
      cols += `<div class="print-week-col"><div class="print-week-head">${escapeHtml(
        d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" })
      )}</div>${items.map((ev) => printChipHtml(ev, 20)).join("") || '<p class="print-empty">—</p>'}</div>`;
    }
    return `<h1>Week — ${escapeHtml(title)}</h1><div class="print-week-grid">${cols}</div>`;
  }

  function buildPrintDayHtml() {
    const d = printFocusDate();
    const iso = isoDate(d);
    const items = eventsOnDay(iso);
    const title = d.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    const cards = items
      .map((ev) => {
        const thumb = imageUrl(ev, true) || imageUrl(ev, false);
        const notes = (ev.notes || "").trim().slice(0, 280);
        const notesHtml = notes ? formatNotesHtml(notes) : "";
        return `<article class="print-day-card">${
          thumb ? `<img src="${escapeAttr(thumb)}" alt="" />` : ""
        }<div><h3>${escapeHtml(ev.title || "Untitled")}</h3><p class="meta">${escapeHtml(fmtWhen(ev))}${
          ev.location ? ` · ${escapeHtml(ev.location)}` : ""
        }</p>${notesHtml ? `<div class="notes">${notesHtml}</div>` : ""}</div></article>`;
      })
      .join("");
    return `<h1>Day — ${escapeHtml(title)}</h1>${cards || '<p class="print-empty">No events this day.</p>'}`;
  }

  function buildPrintAgendaHtml() {
    const grouped = groupEventsByOccurrenceDay(state.filtered, {
      from: agendaDayFloor(),
      to: agendaDayCeil(),
    });
    const days = [...grouped.keys()].sort();
    if (!days.length) return `<h1>Agenda</h1><p class="print-empty">No upcoming events.</p>`;

    const rowHtml = (ev) => {
      const thumb = imageUrl(ev, true) || imageUrl(ev, false);
      return `<div class="print-agenda-row">${
        thumb ? `<img src="${escapeAttr(thumb)}" alt="" />` : ""
      }<div><strong>${escapeHtml(ev.title || "Untitled")}</strong><span class="meta">${escapeHtml(
        ev.time || "All day"
      )}${ev.location ? ` · ${escapeHtml(ev.location)}` : ""}</span></div></div>`;
    };

    let html = "<h1>Agenda</h1>";
    days.forEach((day) => {
      const d = parseISO(day);
      const items = grouped.get(day).slice().sort(sortWithinDay);
      const tight = items.length <= 2 ? " print-agenda-tight" : "";
      const label = escapeHtml(
        d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
      );
      html += `<section class="print-agenda-section${tight}">`;
      html += `<div class="print-agenda-keep"><h2 class="print-agenda-day">${label}</h2>`;
      if (items.length) html += rowHtml(items[0]);
      html += "</div>";
      items.slice(1).forEach((ev) => {
        html += rowHtml(ev);
      });
      html += "</section>";
    });
    return html;
  }

  function buildPrintTableHtml() {
    const events = printEventsForCurrentView();
    const title = (state.data && state.data.title) || "Events";
    let rows = events
      .map((ev) => {
        const thumb = imageUrl(ev, true) || imageUrl(ev, false);
        return `<tr>
          <td class="print-thumb">${thumb ? `<img src="${escapeAttr(thumb)}" alt="" />` : ""}</td>
          <td>${escapeHtml(ev.date || "")}</td>
          <td>${escapeHtml(ev.endDate || "")}</td>
          <td>${escapeHtml(ev.time || "")}</td>
          <td>${escapeHtml(ev.title || "")}</td>
          <td>${escapeHtml(ev.location || "")}</td>
        </tr>`;
      })
      .join("");
    if (!rows) rows = `<tr><td colspan="6">No events.</td></tr>`;
    return `<h1>${escapeHtml(title)} (${events.length})</h1>
      <table class="print-table">
        <thead><tr><th></th><th>Start</th><th>End</th><th>Time</th><th>Title</th><th>Location</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  function buildPrintListHtml(heading) {
    const events = printEventsForCurrentView();
    const title = heading || (state.data && state.data.title) || "Events";
    if (!events.length) return `<h1>${escapeHtml(title)}</h1><p class="print-empty">No events.</p>`;
    return `<h1>${escapeHtml(title)} (${events.length})</h1>${events.map(printListRowHtml).join("")}`;
  }

  function buildPrintPostersHtml() {
    const events = printEventsForCurrentView();
    const title = (state.data && state.data.title) || "Posters";
    if (!events.length) return `<h1>${escapeHtml(title)}</h1><p class="print-empty">No events.</p>`;
    const tiles = events
      .map((ev) => {
        const thumb = imageUrl(ev, true) || imageUrl(ev, false);
        return `<article class="print-poster-tile">${
          thumb ? `<img src="${escapeAttr(thumb)}" alt="" />` : '<div class="print-poster-ph"></div>'
        }<div class="print-poster-cap"><strong>${escapeHtml(ev.title || "Untitled")}</strong><span class="meta">${escapeHtml(
          fmtWhen(ev)
        )}${ev.location ? ` · ${escapeHtml(ev.location)}` : ""}</span></div></article>`;
      })
      .join("");
    return `<h1>${escapeHtml(title)} (${events.length})</h1><div class="print-poster-grid">${tiles}</div>`;
  }

  function buildPrintMapHtml() {
    const events = printEventsForCurrentView();
    const title = "Map — venues";
    if (!events.length) return `<h1>${escapeHtml(title)}</h1><p class="print-empty">No events.</p>`;
    const rows = events
      .map((ev) => {
        return `<div class="print-list-row print-map-row"><div><strong>${escapeHtml(
          ev.title || "Untitled"
        )}</strong><span class="meta">${escapeHtml(fmtWhen(ev))}${
          ev.location ? ` · ${escapeHtml(ev.location)}` : ""
        }</span></div></div>`;
      })
      .join("");
    return `<h1>${escapeHtml(title)} (${events.length})</h1>${rows}`;
  }

  function buildPrintHtml() {
    if (state.view === "calendar") {
      const mode = state.calMode || "month";
      if (mode === "week") return buildPrintWeekHtml();
      if (mode === "day") return buildPrintDayHtml();
      if (mode === "agenda") return buildPrintAgendaHtml();
      return buildPrintMonthHtml();
    }
    if (state.view === "table") return buildPrintTableHtml();
    if (state.view === "posters") return buildPrintPostersHtml();
    if (state.view === "map") return buildPrintMapHtml();
    if (state.view === "starred") return buildPrintListHtml("Starred");
    return buildPrintListHtml((state.data && state.data.title) || "Events");
  }

  function fillPrintHost() {
    const host = $("#print-cal");
    if (!host) return;
    host.innerHTML = wrapPrintHtml(buildPrintHtml());
  }

  function openPrintPreview() {
    if (state.view === "rails" || !state.printEnabled) return;
    fillPrintHost();
    const preview = $("#print-preview");
    if (!preview) return;
    preview.classList.remove("hidden");
    document.body.classList.add("print-preview-open");
    $("#print-preview-close")?.focus();
  }

  function closePrintPreview() {
    const preview = $("#print-preview");
    if (preview) preview.classList.add("hidden");
    document.body.classList.remove("print-preview-open", "printing-cal");
    const host = $("#print-cal");
    if (host) host.innerHTML = "";
  }

  function printFromPreview() {
    if (state.view === "rails" || !state.printEnabled) return;
    fillPrintHost();
    const source = $("#print-cal");
    if (!source) return;
    /* Chromium/Edge often print only the viewport when content lives in a
       fixed fullscreen overlay. Print a detached sheet on body instead.
       Clear the preview copy so it cannot print a second time. */
    document.querySelectorAll("#print-cal-sheet").forEach((el) => el.remove());
    const html = source.innerHTML;
    const sheet = document.createElement("div");
    sheet.id = "print-cal-sheet";
    sheet.className = "print-cal print-cal-sheet";
    sheet.innerHTML = html;
    source.innerHTML = "";
    document.body.appendChild(sheet);
    document.body.classList.add("printing-cal", "printing-sheet");
    const cleanup = () => {
      document.body.classList.remove("printing-cal", "printing-sheet");
      sheet.remove();
      if (source && !source.innerHTML) source.innerHTML = html;
    };
    const mq = window.matchMedia("print");
    const onMq = (e) => {
      if (!e.matches) {
        cleanup();
        mq.removeEventListener("change", onMq);
      }
    };
    try {
      mq.addEventListener("change", onMq);
    } catch (_) {}
    window.print();
    setTimeout(() => {
      if (!mq.matches) cleanup();
    }, 2000);
  }

  function printPage() {
    openPrintPreview();
  }

  window.addEventListener("afterprint", () => {
    const sheet = document.getElementById("print-cal-sheet");
    const source = $("#print-cal");
    const html = sheet ? sheet.innerHTML : "";
    document.body.classList.remove("printing-cal", "printing-sheet");
    if (sheet) sheet.remove();
    if (source && !source.innerHTML && html) source.innerHTML = html;
  });

  /* ===== Dates popup (Month | Range tabs) ===== */
  let rangeState = { picking: null, from: "", to: "", monthL: null };
  let datesTab = "range";

  function openMonthPopup() {
    openDatesPopup("month");
  }

  function openRangePopup() {
    openDatesPopup("range");
  }

  function openDatesPopup(tab) {
    datesTab = tab === "month" ? "month" : "range";
    const popup = $("#range-popup");
    popup.classList.remove("hidden");
    rangeState.from = state.dateFrom;
    rangeState.to = state.dateTo;
    rangeState.picking = "from";
    const seed =
      (state.focusMonth && /^\d{4}-\d{2}$/.test(state.focusMonth) && state.focusMonth) ||
      (rangeState.from && rangeState.from.slice(0, 7)) ||
      monthKeyFromDate(new Date());
    const [y, m] = seed.split("-").map(Number);
    rangeState.monthL = new Date(y, m - 1, 1);
    renderDatesPopup();
    addBackdrop(popup, closeRangePopup);
  }

  function closeRangePopup() {
    $("#range-popup").classList.add("hidden");
    $("#month-popup")?.classList.add("hidden");
    removeBackdrop();
  }

  function closeMonthPopup() {
    closeRangePopup();
  }

  function applyRange(from, to) {
    state.dateFrom = from || "";
    state.dateTo = to || "";
    $("#date-from").value = state.dateFrom;
    $("#date-to").value = state.dateTo;
    updateRangeBtn();
    if (from && /^\d{4}-\d{2}/.test(from)) {
      state.focusMonth = from.slice(0, 7);
    }
    applyFilters();
    closeRangePopup();
  }

  function renderDatesPopup() {
    const popup = $("#range-popup");
    if (!popup) return;
    let html = '<div class="dates-tabs">';
    html += '<div class="settings-choices settings-split dates-tab-btns">';
    html += `<button type="button" data-dates-tab="month" class="${datesTab === "month" ? "active" : ""}">Month</button>`;
    html += `<button type="button" data-dates-tab="range" class="${datesTab === "range" ? "active" : ""}">Range</button>`;
    html += "</div>";
    html += '<button type="button" class="month-popup-close dates-close" aria-label="Close">\u00d7</button>';
    html += "</div>";
    if (datesTab === "month") html += renderMonthTabHtml();
    else html += renderRangeTabHtml();
    popup.innerHTML = html;

    popup.querySelector(".dates-close")?.addEventListener("click", closeRangePopup);
    popup.querySelectorAll("[data-dates-tab]").forEach((btn) =>
      btn.addEventListener("click", () => {
        datesTab = btn.dataset.datesTab === "month" ? "month" : "range";
        renderDatesPopup();
      })
    );
    if (datesTab === "month") bindMonthTab(popup);
    else bindRangeTab(popup);
  }

  function renderMonthTabHtml() {
    const cur = state.focusMonth || monthKeyFromDate(new Date());
    const [selY, selM] = cur.split("-").map(Number);
    const allKeys = new Set(state.events.map(monthKey).filter(Boolean));
    const yearSet = new Set([...allKeys].map((k) => Number(k.split("-")[0])));
    yearSet.add(new Date().getFullYear());
    const years = [...yearSet].sort();
    let html = '<div class="month-popup-grid"><div class="month-popup-years">';
    years.forEach((y) => {
      const hasEvents = [...allKeys].some((k) => k.startsWith(`${y}-`));
      const cls = (y === selY ? "active" : "") + (hasEvents ? "" : " muted");
      html += `<button type="button" data-y="${y}" class="${cls.trim()}">${y}</button>`;
    });
    html += '</div><div class="month-popup-months">';
    const mNames = Array.from({ length: 12 }, (_, i) =>
      new Date(2000, i, 1).toLocaleDateString(undefined, { month: "short" })
    );
    mNames.forEach((name, i) => {
      const m = i + 1;
      const key = `${selY}-${String(m).padStart(2, "0")}`;
      const hasEvents = allKeys.has(key);
      const active = m === selM ? " active" : "";
      const muted = hasEvents ? "" : " muted";
      const dis = hasEvents ? "" : " disabled";
      html += `<button type="button" data-m="${m}" class="${(active + muted).trim()}"${dis}>${name}</button>`;
    });
    html += "</div></div>";
    return html;
  }

  function bindMonthTab(popup) {
    const cur = state.focusMonth || monthKeyFromDate(new Date());
    const [selY, selM] = cur.split("-").map(Number);
    const allKeys = new Set(state.events.map(monthKey).filter(Boolean));
    let pickY = selY;
    const updateMonths = () => {
      popup.querySelectorAll(".month-popup-months button").forEach((btn) => {
        const m = Number(btn.dataset.m);
        const k = `${pickY}-${String(m).padStart(2, "0")}`;
        const has = allKeys.has(k);
        btn.classList.toggle("muted", !has);
        btn.disabled = !has;
        btn.classList.toggle("active", m === selM && pickY === selY);
      });
    };
    popup.querySelectorAll(".month-popup-years button").forEach((btn) =>
      btn.addEventListener("click", () => {
        pickY = Number(btn.dataset.y);
        popup.querySelectorAll(".month-popup-years button").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        updateMonths();
      })
    );
    popup.querySelectorAll(".month-popup-months button").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        const m = Number(btn.dataset.m);
        setFocusMonth(`${pickY}-${String(m).padStart(2, "0")}`);
        closeRangePopup();
      })
    );
  }

  function renderRangeTabHtml() {
    const today = todayISO();
    const now = new Date();
    const dayOfWeek = now.getDay() || 7;
    const weekStart = addDays(now, 1 - dayOfWeek);
    const weekEnd = addDays(weekStart, 6);
    const y = now.getFullYear();
    const m = now.getMonth();
    let html = '<div class="range-presets">';
    html += `<button type="button" data-preset="today">From today</button>`;
    html += `<button type="button" data-preset="week">This week</button>`;
    html += `<button type="button" data-preset="month">This month</button>`;
    html += `<button type="button" data-preset="next">Next month</button>`;
    html += "</div>";
    html += '<div class="range-cals">';
    html += renderRangeMonth(rangeState.monthL);
    const monthR = new Date(rangeState.monthL.getFullYear(), rangeState.monthL.getMonth() + 1, 1);
    html += renderRangeMonth(monthR);
    html += "</div>";
    html += '<div class="range-popup-actions">';
    html += '<button type="button" class="btn ghost" data-cancel>Cancel</button>';
    html += '<button type="button" class="btn primary" data-ok>OK</button>';
    html += "</div>";
    return html;
  }

  function bindRangeTab(popup) {
    const today = todayISO();
    const now = new Date();
    const dayOfWeek = now.getDay() || 7;
    const weekStart = addDays(now, 1 - dayOfWeek);
    const weekEnd = addDays(weekStart, 6);
    const y = now.getFullYear();
    const m = now.getMonth();
    popup.querySelector("[data-cancel]")?.addEventListener("click", closeRangePopup);
    popup.querySelector("[data-ok]")?.addEventListener("click", () => {
      applyRange(rangeState.from || "", rangeState.to || "");
    });
    popup.querySelectorAll("[data-preset]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const p = btn.dataset.preset;
        if (p === "today") applyRange(today, "");
        else if (p === "week") applyRange(isoDate(weekStart), isoDate(weekEnd));
        else if (p === "month") {
          applyRange(isoDate(new Date(y, m, 1)), isoDate(new Date(y, m + 1, 0)));
        } else if (p === "next") {
          applyRange(isoDate(new Date(y, m + 1, 1)), isoDate(new Date(y, m + 2, 0)));
        }
      })
    );
    popup.querySelectorAll(".range-cal-head button").forEach((btn) =>
      btn.addEventListener("click", () => {
        const d = Number(btn.dataset.dir);
        rangeState.monthL = new Date(
          rangeState.monthL.getFullYear(),
          rangeState.monthL.getMonth() + d,
          1
        );
        renderDatesPopup();
      })
    );
    popup.querySelectorAll(".range-cal-grid .day:not(.other)").forEach((el) =>
      el.addEventListener("click", () => {
        const iso = el.dataset.date;
        if (rangeState.picking === "from") {
          rangeState.from = iso;
          rangeState.to = "";
          rangeState.picking = "to";
          renderDatesPopup();
        } else {
          if (iso < rangeState.from) {
            rangeState.to = rangeState.from;
            rangeState.from = iso;
          } else {
            rangeState.to = iso;
          }
          rangeState.picking = "from";
          renderDatesPopup();
        }
      })
    );
  }

  function renderRangePopup() {
    renderDatesPopup();
  }

  function renderRangeMonth(d) {
    const y = d.getFullYear();
    const m = d.getMonth();
    const label = d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    let html = '<div class="range-cal">';
    html += '<div class="range-cal-head">';
    html += `<button data-dir="-1" aria-label="Previous">‹</button>`;
    html += `<span>${escapeHtml(label)}</span>`;
    html += `<button data-dir="1" aria-label="Next">›</button>`;
    html += "</div>";
    html += '<div class="range-cal-grid">';
    const dow = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
    dow.forEach((n) => { html += `<span class="dow">${n}</span>`; });
    const first = new Date(y, m, 1);
    let startDay = first.getDay() || 7;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    for (let i = 1; i < startDay; i++) html += '<span class="day other"></span>';
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      let cls = "day";
      if (rangeState.from && iso === rangeState.from) cls += " range-start";
      if (rangeState.to && iso === rangeState.to) cls += " range-end";
      if (rangeState.from && rangeState.to && iso > rangeState.from && iso < rangeState.to) cls += " in-range";
      html += `<span class="${cls}" data-date="${iso}">${day}</span>`;
    }
    html += "</div></div>";
    return html;
  }

  /* ===== Backdrop helper ===== */
  let _backdrop = null;
  // A tap that closes a popup must not also act on the page under it.
  let swallowClickUntil = 0;
  function addBackdrop(popup, closeFn) {
    removeBackdrop();
    _backdrop = document.createElement("div");
    _backdrop.className = "popup-backdrop";
    // Ignore the same-gesture click/up that opened the popup (Android ghost close).
    const ignoreUntil = performance.now() + 320;
    const onClose = (e) => {
      if (performance.now() < ignoreUntil) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      swallowClickUntil = performance.now() + 400;
      closeFn(e);
    };
    _backdrop.addEventListener("click", onClose);
    _backdrop.addEventListener("pointerup", onClose);
    document.body.appendChild(_backdrop);
    // While a popup is open the page underneath must not scroll (wheel or swipe over the popup).
    document.documentElement.classList.add("popup-open");
  }
  function removeBackdrop() {
    if (_backdrop) {
      _backdrop.remove();
      _backdrop = null;
    }
    document.documentElement.classList.remove("popup-open");
  }

  /* ===== Settings popup ===== */
  function openSettingsPopup() {
    closeActionDropdowns();
    closeFilterPopups();
    const popup = $("#settings-popup");
    popup.classList.remove("hidden");
    renderSettingsPopup();
    addBackdrop(popup, closeSettingsPopup);
  }

  function closeSettingsPopup() {
    $("#settings-popup").classList.add("hidden");
    removeBackdrop();
  }

  function renderSettingsPopup() {
    const popup = $("#settings-popup");
    let html = '<div class="settings-popup-head"><span>Settings</span>';
    html += '<button type="button" class="month-popup-close" aria-label="Close">\u00d7</button></div>';
    html += '<div class="settings-row"><label>Cards max Columns</label><div class="settings-choices">';
    [1, 2, 3].forEach((n) => {
      const active = state.cardsPerRow === n ? " active" : "";
      html += `<button type="button" data-cols="${n}" class="${active.trim()}">${n}</button>`;
    });
    html += "</div></div>";
    html += '<div class="settings-duo">';
    html += '<div class="settings-row settings-block"><label>Views</label><div class="settings-toggles">';
    ALL_VIEWS.forEach((view) => {
      if (!state.enabledViews.has(view)) return;
      const checked = !state.hiddenViews.has(view) ? " checked" : "";
      html += `<label><input type="checkbox" data-show-view="${view}"${checked} /> ${VIEW_LABELS[view] || view}</label>`;
    });
    html += "</div></div>";
    html += '<div class="settings-row settings-block"><label>Filters</label><div class="settings-toggles">';
    ALL_FILTERS.forEach((key) => {
      const checked = !state.hiddenFilters.has(key) ? " checked" : "";
      html += `<label><input type="checkbox" data-show-filter="${key}"${checked} /> ${FILTER_LABELS[key] || key}</label>`;
    });
    html += "</div></div></div>";
    const infoCollapsed = state.entityInfoCollapsed ? " checked" : "";
    html += '<div class="settings-row settings-block"><label>Touch</label><div id="settings-view-prefs" class="settings-toggles"></div></div>';
    html += `<label class="settings-check" title="Header and toolbar sit at the bottom of the screen, near your thumb"><input type="checkbox" data-bars-bottom${state.barsBottom ? " checked" : ""} /> Top bars at the bottom</label>`;
    html += `<label class="settings-check" title="On venue, artist and organizer pages, show upcoming events first and keep the Info section (description, links) closed until tapped"><input type="checkbox" data-entity-info-collapsed${infoCollapsed} /> Venue / artist pages: start with Info folded</label>`;
    html += '<div class="settings-row settings-block settings-order"><label>Order</label><div class="settings-choices">';
    html += `<button type="button" data-list-order="date" class="${state.listOrder === "date" ? "active" : ""}">By date</button>`;
    html += `<button type="button" data-list-order="grouped" class="${state.listOrder === "grouped" ? "active" : ""}">Grouped</button>`;
    html += "</div>";
    if (state.listOrder === "grouped") {
      html += '<ol class="settings-order-list">';
      state.groupOrder.forEach((key, i) => {
        html += `<li><span>${escapeHtml(GROUP_LABELS[key])}</span>`;
        html += `<button type="button" data-group-move="${key}" data-dir="-1" aria-label="Move up"${i === 0 ? " disabled" : ""}>↑</button>`;
        html += `<button type="button" data-group-move="${key}" data-dir="1" aria-label="Move down"${i === state.groupOrder.length - 1 ? " disabled" : ""}>↓</button></li>`;
      });
      html += "</ol>";
    }
    html += "</div>";
    popup.innerHTML = html;
    popup.querySelector(".month-popup-close").addEventListener("click", closeSettingsPopup);
    popup.querySelectorAll("[data-cols]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.cardsPerRow = Number(btn.dataset.cols);
        applyCardsPerRow();
        saveSettings();
        popup.querySelectorAll("[data-cols]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      })
    );
    popup.querySelectorAll("[data-show-view]").forEach((input) =>
      input.addEventListener("change", () => {
        const view = input.dataset.showView;
        if (input.checked) state.hiddenViews.delete(view);
        else state.hiddenViews.add(view);
        if (!viewIsAvailable(state.view)) state.view = firstEnabledView();
        applyViewConfig();
        setView(state.view);
        saveSettings();
      })
    );
    popup.querySelectorAll("[data-show-filter]").forEach((input) =>
      input.addEventListener("change", () => {
        const key = input.dataset.showFilter;
        if (input.checked) state.hiddenFilters.delete(key);
        else state.hiddenFilters.add(key);
        applyFilterVisibility();
        saveSettings();
      })
    );
    popup.querySelectorAll("[data-list-order]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.listOrder = btn.dataset.listOrder === "grouped" ? "grouped" : "date";
        saveSettings();
        renderSettingsPopup();
        renderAll();
        $("#settings-popup .settings-order-list")?.scrollIntoView({ block: "end", behavior: "smooth" });
      })
    );
    popup.querySelectorAll("[data-group-move]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const order = state.groupOrder.slice();
        const i = order.indexOf(btn.dataset.groupMove);
        const j = i + Number(btn.dataset.dir);
        if (i < 0 || j < 0 || j >= order.length) return;
        [order[i], order[j]] = [order[j], order[i]];
        state.groupOrder = order;
        saveSettings();
        renderSettingsPopup();
        renderAll();
      })
    );
    popup.querySelector("[data-entity-info-collapsed]")?.addEventListener("change", (e) => {
      state.entityInfoCollapsed = Boolean(e.target.checked);
      saveSettings();
    });
    if (window.RK && window.RK.viewPrefsControl) window.RK.viewPrefsControl(popup.querySelector("#settings-view-prefs"));
    popup.querySelector("[data-bars-bottom]")?.addEventListener("change", (e) => {
      state.barsBottom = Boolean(e.target.checked);
      applyBarsBottom();
      saveSettings();
    });
  }

  async function promptInstall() {
    const ev = state.deferredInstall;
    if (!ev) return;
    state.deferredInstall = null;
    ev.prompt();
    try {
      await ev.userChoice;
    } catch (_) {}
    updateInstallUi();
  }

  function updateInstallUi() {
    const canInstall = Boolean(state.deferredInstall);
    const aboutBtn = $("#about-install");
    if (aboutBtn) {
      aboutBtn.disabled = !canInstall;
      aboutBtn.title = canInstall
        ? "Install this app"
        : "Install not available in this browser (or already installed)";
    }
  }

  function registerPwa() {
    if (!("serviceWorker" in navigator)) return;
    const localTest =
      /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !/[?&]sw=1/.test(location.search);
    if (localTest) {
      // Local testing (_serve.bat): no offline worker, so edits show on reload. Add ?sw=1 to test offline.
      navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
      if (window.caches) caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
      return;
    }
    const secure =
      location.protocol === "https:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1";
    if (!secure) return;

    // Clear prior reload guard so a later SW update can refresh again this session.
    try {
      sessionStorage.removeItem("em-sw-reloaded");
    } catch (_) {}

    // New SW took control — reload once so the tab runs fresh shell JS/CSS.
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        try {
          if (sessionStorage.getItem("em-sw-reloaded") === "1") return;
          sessionStorage.setItem("em-sw-reloaded", "1");
        } catch (_) {}
        location.reload();
      });
    }

    navigator.serviceWorker
      .register("service-worker.js", { scope: "./" })
      .then((reg) => {
        const poke = () => {
          try {
            reg.update();
          } catch (_) {}
        };
        poke();
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") poke();
        });
      })
      .catch(() => {});

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredInstall = e;
      updateInstallUi();
    });
    window.addEventListener("appinstalled", () => {
      state.deferredInstall = null;
      updateInstallUi();
    });
  }

  /* ---------- More menu (theme, print, share, settings, about) ---------- */
  function closeMoreMenu() {
    $("#more-dd-menu")?.classList.add("hidden");
    $("#more-dd-btn")?.setAttribute("aria-expanded", "false");
  }

  function syncMoreTheme() {
    $$("[data-more-theme]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.moreTheme === state.theme)));
  }

  function bindMoreMenu() {
    const btn = $("#more-dd-btn");
    const menu = $("#more-dd-menu");
    if (!btn || !menu) return;
    // The share menu opens under the More button now.
    const share = $("#share-dd-menu");
    if (share) $("#more-dd").appendChild(share);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeActionDropdowns();
      closeFiltersMenu();
      const open = menu.classList.contains("hidden");
      menu.classList.toggle("hidden", !open);
      btn.setAttribute("aria-expanded", String(open));
      syncMoreTheme();
      const print = menu.querySelector('[data-more="print"]');
      if (print) {
        const ok = Boolean(state.printEnabled) && state.view !== "rails";
        print.disabled = !ok;
        print.title = ok ? "" : "Print is not available in this view";
      }
    });
    menu.addEventListener("click", async (e) => {
      const theme = e.target.closest("[data-more-theme]");
      if (theme) {
        e.stopPropagation();
        setTheme(theme.dataset.moreTheme);
        syncMoreTheme();
        return;
      }
      const item = e.target.closest("[data-more]");
      if (!item) return;
      e.stopPropagation();
      closeMoreMenu();
      const what = item.dataset.more;
      if (what === "print") openPrintPreview();
      else if (what === "settings") openSettingsPopup();
      else if (what === "about") {
        updateInstallUi();
        $("#about").classList.remove("hidden");
      } else if (what === "share") {
        if (navigator.share && window.matchMedia("(pointer: coarse)").matches) await shareSiteNative();
        else openShareDropdown();
      }
    });
  }

  /* ---------- Filters menu (categories, venues, all-day / multi-day) ---------- */
  function closeFiltersMenu() {
    $("#filters-dd-menu")?.classList.add("hidden");
    $("#btn-filters")?.setAttribute("aria-expanded", "false");
  }

  function filterHiddenBySettings(sel) {
    const el = $(sel);
    return !el || el.classList.contains("ui-hidden") || el.classList.contains("hidden");
  }

  function syncFiltersButton() {
    const btn = $("#btn-filters");
    if (!btn) return;
    const n = state.categories.size + state.venues.size + (state.hideAllDay ? 1 : 0) + (state.hideMultiDay ? 1 : 0);
    btn.classList.toggle("active", n > 0);
    const badge = $("#filters-badge");
    if (badge) {
      badge.textContent = String(n);
      badge.classList.toggle("hidden", n === 0);
    }
    const counts = {
      cats: state.categories.size,
      venues: state.venues.size,
      toggles: (state.hideAllDay ? 1 : 0) + (state.hideMultiDay ? 1 : 0),
    };
    $$("[data-filter-count]").forEach((el) => {
      const c = counts[el.dataset.filterCount] || 0;
      el.textContent = c ? String(c) : "";
    });
    const map = { cats: "#btn-cats", venues: "#btn-venues", toggles: "#btn-event-toggles" };
    let any = false;
    Object.entries(map).forEach(([key, sel]) => {
      const item = $(`[data-open-filter="${key}"]`);
      const off = filterHiddenBySettings(sel);
      if (item) item.classList.toggle("hidden", off);
      if (!off) any = true;
    });
    $("#filters-dd")?.classList.toggle("hidden", !any);
    $('[data-open-filter="clear"]')?.classList.toggle("hidden", n === 0);
  }

  function bindFiltersMenu() {
    const btn = $("#btn-filters");
    const menu = $("#filters-dd-menu");
    if (!btn || !menu) return;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeActionDropdowns();
      closeMoreMenu();
      syncFiltersButton();
      const open = menu.classList.contains("hidden");
      menu.classList.toggle("hidden", !open);
      btn.setAttribute("aria-expanded", String(open));
    });
    menu.addEventListener("click", (e) => {
      const item = e.target.closest("[data-open-filter]");
      if (!item) return;
      e.stopPropagation();
      closeFiltersMenu();
      const what = item.dataset.openFilter;
      if (what === "cats") toggleFilterPopup("#cat-popup", "#btn-filters", e);
      else if (what === "venues") toggleFilterPopup("#loc-popup", "#btn-filters", e);
      else if (what === "toggles") toggleFilterPopup("#toggles-popup", "#btn-filters", e);
      else if (what === "clear") {
        clearCategoryFilter();
        clearLocationFilter();
        state.hideAllDay = false;
        state.hideMultiDay = false;
        const a = $("#hide-allday");
        const m = $("#hide-multiday");
        if (a) a.checked = false;
        if (m) m.checked = false;
        updateTogglesButton();
        applyFilters();
      }
    });
  }

  function bindUi() {
    $$(".top .views > .view-btn").forEach((btn) =>
      btn.addEventListener("click", () => setView(btn.dataset.view))
    );
    $$(".top-view-btn").forEach((btn) =>
      btn.addEventListener("click", () => toggleTopView(btn.dataset.view))
    );
    $$("[data-directory-tab]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const t = btn.dataset.directoryTab;
        state.directoryTab = t === "organizers" || t === "venues" ? t : "artists";
        renderDirectory();
      })
    );
    const dirSearch = $("#directory-search");
    if (dirSearch) {
      dirSearch.addEventListener("input", () => {
        state.directorySearch = dirSearch.value || "";
        renderDirectory();
      });
    }
    $("#directory-search-clear")?.addEventListener("click", () => {
      state.directorySearch = "";
      if (dirSearch) dirSearch.value = "";
      renderDirectory();
      dirSearch?.focus();
    });
    bindLongPress($("#btn-cats"), {
      onShort: (e) => toggleFilterPopup("#cat-popup", "#btn-cats", e),
      onLong: () => {
        clearCategoryFilter();
        saveSettings();
      },
    });
    bindLongPress($("#btn-venues"), {
      onShort: (e) => toggleFilterPopup("#loc-popup", "#btn-venues", e),
      onLong: () => {
        clearLocationFilter();
        saveSettings();
      },
    });
    $("#btn-event-toggles")?.addEventListener("click", (e) =>
      toggleFilterPopup("#toggles-popup", "#btn-event-toggles", e)
    );
    bindSwipeCycle($("#lang-dd-btn"), {
      onCycle: cycleLang,
      onTap: toggleLangDropdown,
    });
    bindSwipeCycle($("#theme-dd-btn"), {
      onCycle: cycleTheme,
      onTap: toggleThemeDropdown,
    });
    $$("#lang-dd-menu [data-lang]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        setLang(btn.dataset.lang);
      })
    );
    $$("#theme-dd-menu [data-theme-choice]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        setTheme(btn.dataset.themeChoice);
      })
    );
    // Capture phase: a click outside an open dropdown only closes it, it never reaches the page.
    const DROPDOWNS = [
      ["#lang-dd-menu", "#lang-dd"],
      ["#theme-dd-menu", "#theme-dd"],
      ["#share-dd-menu", "#share-dd, #more-dd"],
      ["#more-dd-menu", "#more-dd"],
      ["#filters-dd-menu", "#filters-dd"],
    ];
    const isOpen = (el) => el && !el.classList.contains("hidden");
    document.addEventListener(
      "click",
      (e) => {
        if (performance.now() < swallowClickUntil) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        const open = DROPDOWNS.filter(([menu]) => isOpen($(menu)));
        const calOpen = $$(".cal-menu").some(isOpen);
        if (!open.length && !calOpen) return;
        if (open.some(([, wrap]) => e.target.closest(wrap)) || (calOpen && e.target.closest(".cal-menu-wrap"))) return;
        closeLangDropdown();
        closeThemeDropdown();
        closeShareDropdown();
        closeMoreMenu();
        closeFiltersMenu();
        closeCalMenus();
        e.preventDefault();
        e.stopPropagation();
      },
      true
    );
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#lang-dd")) closeLangDropdown();
      if (!e.target.closest("#theme-dd")) closeThemeDropdown();
      if (!e.target.closest("#share-dd") && !e.target.closest("#more-dd")) closeShareDropdown();
      if (!e.target.closest("#more-dd")) closeMoreMenu();
      if (!e.target.closest("#filters-dd")) closeFiltersMenu();
    });
    bindMoreMenu();
    bindFiltersMenu();
    $$("[data-directory-sort]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.directorySort = btn.dataset.directorySort === "az" ? "az" : "count";
        saveSettings();
        renderDirectory();
      })
    );
    const logo = $(".top .brand-logo");
    if (logo) {
      logo.setAttribute("role", "button");
      logo.setAttribute("tabindex", "0");
      logo.title = "Home";
      logo.addEventListener("click", goHome);
      logo.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          goHome();
        }
      });
    }
    if (window.RK) {
      window.RK.switcher($("#ev-apps"), "events");
      window.RK.whatsNew(
        "events",
        "2026.11",
        "Rhodes Events joins the Rhodes apps: a tidier header, \u201cuntil\u201d dates for exhibitions and weekly nights, and Settings \u2192 Order."
      );
    }
    $("#btn-print")?.addEventListener("click", (e) => {
      e.stopPropagation();
      openPrintPreview();
    });
    $("#print-preview-print")?.addEventListener("click", (e) => {
      e.stopPropagation();
      printFromPreview();
    });
    $("#print-preview-close")?.addEventListener("click", (e) => {
      e.stopPropagation();
      closePrintPreview();
    });
    $("#btn-share-site")?.addEventListener("click", onShareSiteClick);
    $("#share-dd-menu")?.addEventListener("click", async (e) => {
      const item = e.target.closest("[data-site-share]");
      if (!item) return;
      e.stopPropagation();
      const kind = item.dataset.siteShare;
      if (kind === "native") {
        await shareSiteNative();
        closeShareDropdown();
      } else if (kind === "copy") {
        try {
          await navigator.clipboard.writeText(siteShareUrl());
          item.textContent = "Copied";
          setTimeout(() => {
            item.textContent = "Copy link";
          }, 1200);
        } catch (_) {
          prompt("Copy this link", siteShareUrl());
        }
      } else {
        closeShareDropdown();
      }
    });
    $("#btn-settings").addEventListener("click", (e) => {
      e.stopPropagation();
      openSettingsPopup();
    });
    $("#btn-about").addEventListener("click", () => {
      updateInstallUi();
      $("#about").classList.remove("hidden");
    });
    $("#about-install")?.addEventListener("click", () => promptInstall());
    $("#detail-star").addEventListener("click", (e) => {
      if (state.selected) toggleStar(state.selected.id, e);
    });
    /* Venue open is bound in openDetail (entity page). Long-press map optional via Place section map. */
    $$("[data-about-close]").forEach((el) =>
      el.addEventListener("click", () => $("#about").classList.add("hidden"))
    );
    $("#month-prev").addEventListener("click", () => shiftMonth(-1));
    $("#month-next").addEventListener("click", () => shiftMonth(1));
    $("#month-title").addEventListener("click", openMonthPopup);
    $$(".cal-mode-btn").forEach((btn) =>
      btn.addEventListener("click", () => applyCalMode(btn.dataset.calMode))
    );
    $$(".rails-mode-btn").forEach((btn) =>
      btn.addEventListener("click", () => applyRailsLayout(btn.dataset.railsLayout))
    );
    const railsScroll = $("#rails-scroll");
    if (railsScroll) {
      railsScroll.addEventListener("scroll", onRailsScroll, { passive: true });
    }
    $("#stars-clear").addEventListener("click", clearAllStars);
    $("#search").addEventListener("input", (e) => {
      state.search = (e.target.value || "").trim().toLowerCase();
      applyFilters();
    });
    $("#search-clear")?.addEventListener("click", () => {
      const input = $("#search");
      if (input) input.value = "";
      state.search = "";
      applyFilters();
    });
    $("#date-from")?.addEventListener("change", (e) => {
      state.dateFrom = e.target.value || "";
      applyFilters();
    });
    $("#date-to")?.addEventListener("change", (e) => {
      state.dateTo = e.target.value || "";
      applyFilters();
    });
    $("#loc-all")?.addEventListener("click", clearLocationFilter);
    $("#cat-all")?.addEventListener("click", clearCategoryFilter);
    $("#hide-allday").addEventListener("change", (e) => {
      state.hideAllDay = e.target.checked;
      updateTogglesButton();
      saveSettings();
      applyFilters();
    });
    $("#hide-multiday").addEventListener("change", (e) => {
      state.hideMultiDay = e.target.checked;
      updateTogglesButton();
      saveSettings();
      applyFilters();
    });
    $("#cat-done").addEventListener("click", closeFilterPopups);
    $("#loc-done").addEventListener("click", closeFilterPopups);
    $("#toggles-done")?.addEventListener("click", closeFilterPopups);
    $("#cat-clear").addEventListener("click", clearCategoryFilter);
    $("#loc-clear").addEventListener("click", clearLocationFilter);
    $("#cat-search")?.addEventListener("input", (e) => {
      filterCheckLabels("#cat-checks", e.target.value);
    });
    $("#loc-search")?.addEventListener("input", (e) => {
      filterCheckLabels("#loc-checks", e.target.value);
    });
    $("#cat-search-clear")?.addEventListener("click", () => {
      const input = $("#cat-search");
      if (input) input.value = "";
      filterCheckLabels("#cat-checks", "");
    });
    $("#loc-search-clear")?.addEventListener("click", () => {
      const input = $("#loc-search");
      if (input) input.value = "";
      filterCheckLabels("#loc-checks", "");
    });
    $$("[data-cat-mode]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.catMode = btn.dataset.catMode === "and" ? "and" : "or";
        syncCatModeButtons();
        saveSettings();
        applyFilters();
      })
    );
    $$(".filter-popup").forEach((popup) =>
      popup.addEventListener("click", (e) => e.stopPropagation())
    );
    bindHScroll($(".views-wrap"));
    /* filters rail uses thin scrollbar; grouped mode uses sheet */
    $("#detail-hero").addEventListener("click", () => {
      if (state.heroSrc) openLightbox(state.heroSrc, state.selected?.title || "");
    });
    $$("[data-lightbox-close]").forEach((el) => el.addEventListener("click", closeLightbox));
    $("#lightbox").addEventListener("click", (e) => {
      if (e.target.id === "lightbox") closeLightbox();
    });
    $$("[data-close]").forEach((el) => el.addEventListener("click", closeDetail));
    bindDetailDrawer();
    bindEntityDrawer();
    // Image states for every <img> on the page: pulse while loading, "No image" if it fails.
    document.addEventListener(
      "load",
      (e) => {
        if (e.target.tagName === "IMG") e.target.classList.add("img-ok");
      },
      true
    );
    document.addEventListener(
      "error",
      (e) => {
        const img = e.target;
        if (img.tagName !== "IMG") return;
        img.classList.add("img-missing");
        img.parentElement?.classList.add("img-missing-box");
      },
      true
    );
    bindCalMenu($("#btn-cal"), $("#cal-menu"), () => state.selected && downloadIcs(state.selected));
    $("#btn-share").addEventListener("click", (e) => {
      e.stopPropagation();
      if (state.selected) shareEvent(state.selected);
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".cal-menu-wrap")) closeCalMenus();
    });
    $("#share-menu")?.querySelector('[data-share="copy"]')?.addEventListener("click", async () => {
      if (!state.selected) return;
      const url = eventShareUrl(state.selected);
      const copyBtn = $("#share-menu")?.querySelector('[data-share="copy"]');
      try {
        await navigator.clipboard.writeText(url);
        if (copyBtn) copyBtn.textContent = "Copied";
        setTimeout(() => {
          if (copyBtn) copyBtn.textContent = "Copy link";
        }, 1200);
      } catch (_) {
        prompt("Copy this link", url);
      }
      closeCalMenus();
    });
    $("#share-menu")?.querySelectorAll("a.cal-menu-item").forEach((a) =>
      a.addEventListener("click", () => closeCalMenus())
    );
    const scrollTopBtn = $("#scroll-top");
    let scrollIdle;
    const onScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop;
      scrollTopBtn.classList.toggle("visible", y > 240);
      scrollTopBtn.classList.add("moving");
      clearTimeout(scrollIdle);
      scrollIdle = setTimeout(() => scrollTopBtn.classList.remove("moving"), 700);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    scrollTopBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    window.addEventListener("hashchange", readHash);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if ($("#print-preview") && !$("#print-preview").classList.contains("hidden")) closePrintPreview();
        else if ([...$$(".cal-menu")].some((m) => !m.classList.contains("hidden"))) closeCalMenus();
        else if ($("#lang-dd-menu") && !$("#lang-dd-menu").classList.contains("hidden")) closeLangDropdown();
        else if ($("#theme-dd-menu") && !$("#theme-dd-menu").classList.contains("hidden")) closeThemeDropdown();
        else if ($("#share-dd-menu") && !$("#share-dd-menu").classList.contains("hidden")) closeShareDropdown();
        else if (![...$$(".filter-popup")].every((p) => p.classList.contains("hidden"))) closeFilterPopups();
        else if (!$("#settings-popup").classList.contains("hidden")) closeSettingsPopup();
        else if (!$("#range-popup").classList.contains("hidden")) closeRangePopup();
        else if (!$("#lightbox").classList.contains("hidden")) closeLightbox();
        else if (!$("#about").classList.contains("hidden")) $("#about").classList.add("hidden");
        else if ($("#entity") && !$("#entity").classList.contains("hidden")) closeEntity();
        else if (!$("#detail").classList.contains("hidden")) closeDetail();
        else if (!$("#map-sheet").classList.contains("hidden")) closeMapSheet();
      }
    });
    $$("[data-entity-close]").forEach((el) => el.addEventListener("click", closeEntity));
    $$("[data-entity-back]").forEach((el) =>
      el.addEventListener("click", () => {
        const id = state.entityFromEventId;
        closeEntity();
        if (id) openDetail(id);
      })
    );
    $$("[data-detail-back]").forEach((el) =>
      el.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const ent = state.detailFromEntity;
        if (!ent) return;
        state.detailFromEntity = null;
        closeDetail();
        openEntity(ent.kind, ent.name);
      })
    );
    window.addEventListener("resize", () => {
      applyToolbarLayout();
      refreshHScrollFades();
      if (state.view === "calendar" && state.calMode !== "agenda") {
        renderCustomCalendar();
      }
    });
  }

  function readHash() {
    const h = location.hash || "";
    const ev = h.match(/^#e=(.+)$/);
    if (ev) {
      openDetail(decodeURIComponent(ev[1]), { keepFromEntity: true });
      return;
    }
    const artist = h.match(/^#a=(.+)$/);
    if (artist) {
      openEntity("artist", decodeURIComponent(artist[1]));
      return;
    }
    const organizer = h.match(/^#o=(.+)$/);
    if (organizer) {
      openEntity("organizer", decodeURIComponent(organizer[1]));
      return;
    }
    const venue = h.match(/^#v=(.+)$/);
    if (venue) {
      openEntity("venue", decodeURIComponent(venue[1]));
    }
  }

  async function boot() {
    state.enabledViews = parseEnabledViews();
    state.printEnabled = parsePrintEnabled();
    loadSettings();
    syncThemeUi();
    syncLangButtons();
    ensureRailsHorizon();
    const today = todayISO();
    /* Always open on "from today" — don't restore a stale saved range/month as the landing window */
    state.dateFrom = today;
    state.dateTo = "";
    state.focusMonth = monthKeyFromDate(new Date());
    if (!state.enabledViews.has(state.view)) state.view = firstEnabledView();
    applyViewConfig();
    applyToolbarLayout();
    bindUi();
    registerPwa();
    applySettingsToForm();
    try {
      const res = await fetch("data/public.json", { cache: "no-store" });
      state.data = await res.json();
    } catch (_) {
      state.data = {
        title: "Rhodes Events",
        events: [],
        center: { lat: 36.451456, lng: 28.2234119, zoom: 12 },
      };
    }
    if (!state.data.title || state.data.title === "Events") state.data.title = "Rhodes Events";
    document.title = state.data.title;
    setBrandTitle();
    state.rawEvents = (Array.isArray(state.data.events) ? state.data.events : []).slice();
    state.artists = state.data.artists && typeof state.data.artists === "object" ? state.data.artists : {};
    state.organizers =
      state.data.organizers && typeof state.data.organizers === "object" ? state.data.organizers : {};
    state.venueCatalog =
      state.data.venues && typeof state.data.venues === "object" ? state.data.venues : {};
    if (!(state.venues instanceof Set)) state.venues = new Set();
    rebuildEventsFromLang();
    syncLangButtons();
    startClock();
    renderUpdateInfo();
    detectAppUpdated();
    renderCategoryPicker();
    renderLocationFilter();
    setView(state.view || firstEnabledView());
    readHash();
  }

  boot();
})();
