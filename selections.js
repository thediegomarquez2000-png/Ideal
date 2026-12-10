/*
  Client selections: lets a viewer mark items across every tab, review them,
  and create a printable PDF. Reads window.CLOSET_DATA (data.js). Selections
  are kept in this browser only (localStorage).
*/
(function () {
  "use strict";
  var D = window.CLOSET_DATA || {};
  var P = D.project || {};
  var JSPDF_URL = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
  var LOGO_URL = "assets/ideal-logo-sharp-Cij-RsQU.svg";
  var STORE_KEY = "closet-selections:" + (P.client || "site") + ":" + (P.address || "");

  /* ---------- catalog of selectable items ---------- */
  var SECTIONS = [
    { key: "walls-1-and-6", label: "Renderings of Wall 1 (Walls 1 & 6)", map: function (it) {
      return { title: it.name, sub: it.note || "", img: it.images.smoked || it.images.clear, alts: [it.images.clear, it.images.smoked, (it.thumbs || {}).clear, (it.thumbs || {}).smoked] }; } },
    { key: "wall-2", label: "Renderings of Wall 2", map: function (it) {
      return { title: it.name, sub: it.note || "", img: it.images.smoked || it.images.clear, alts: [it.images.clear, it.images.smoked, (it.thumbs || {}).clear, (it.thumbs || {}).smoked] }; } },
    { key: "accessories", label: "Salice accessories", map: simple },
    { key: "samples", label: "Shinnoki samples", map: simple },
    { key: "aluminum", label: "Aluminum finishes", map: simple },
    { key: "doorshape", label: "Aluminum door shape", map: simple },
    { key: "inspiration", label: "Inspiration", map: simple },
    { key: "master-design", label: "Shop Design", list: function () { return ((D["master-design"] || {}).sheets) || []; }, map: function (it) {
      return { title: it.title, sub: "Sheet " + it.id, img: it.image, alts: [it.thumb] }; } }
  ];
  function simple(it) { return { title: it.title, sub: it.description || "", img: it.image, alts: [it.thumb] }; }

  var ITEMS = {};      // key -> item
  var BY_PATH = {};    // image path -> key
  SECTIONS.forEach(function (s) {
    var list = s.list ? s.list() : (D[s.key] || []);
    list.forEach(function (it) {
      var m = s.map(it);
      if (!m.img) return;
      var key = s.key + ":" + it.id;
      ITEMS[key] = { key: key, section: s.key, label: s.label, title: m.title, sub: m.sub, img: m.img };
      [m.img].concat(m.alts || []).forEach(function (p) { if (p) BY_PATH[norm(p)] = key; });
    });
  });

  function norm(p) { return String(p).replace(/^\.?\/+/, ""); }
  function keyForSrc(src) {
    if (!src || src.indexOf("data:") === 0) return null;
    var path;
    try { path = decodeURI(new URL(src, location.href).pathname); } catch (e) { return null; }
    path = path.replace(/^\/+/, "");
    // The page may be served under a sub-path; try shorter tails until one matches.
    var parts = path.split("/");
    for (var i = 0; i < parts.length; i++) {
      var k = BY_PATH[parts.slice(i).join("/")];
      if (k) return k;
    }
    return null;
  }

  /* ---------- state ---------- */
  var state = { keys: [], notes: "" };
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && Array.isArray(saved.keys)) {
      state.keys = saved.keys.filter(function (k) { return ITEMS[k]; });
      state.notes = typeof saved.notes === "string" ? saved.notes : "";
    }
  } catch (e) { /* storage unavailable: start empty */ }
  function persist() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} }
  function has(k) { return state.keys.indexOf(k) !== -1; }
  function toggle(k) {
    if (!ITEMS[k]) return;
    if (has(k)) state.keys.splice(state.keys.indexOf(k), 1); else state.keys.push(k);
    persist(); refresh();
  }

  /* ---------- styles ---------- */
  var css = [
    ".sel-chip{position:absolute;left:6px;top:6px;z-index:2;display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;font:600 11px/1.3 'DM Sans',system-ui,sans-serif;letter-spacing:.02em;background:rgba(25,27,25,.82);color:#f0eee8;border:1px solid rgba(240,238,232,.35);cursor:pointer;user-select:none}",
    ".sel-chip:hover{background:rgba(25,27,25,.95)}",
    ".sel-chip.on{background:#d9c7a8;color:#191b19;border-color:#d9c7a8}",
    ".sel-chip:focus-visible,.sel-main:focus-visible,.sel-fab:focus-visible,.sel-drawer button:focus-visible{outline:2px solid #d9c7a8;outline-offset:2px}",
    ".sel-main{position:absolute;left:16px;top:16px;z-index:3;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:10px 16px;border-radius:6px;font:600 14px/1 'DM Sans',system-ui,sans-serif;background:#191b19;color:#f0eee8;border:1px solid #454940;cursor:pointer}",
    ".sel-main.on{background:#d9c7a8;color:#191b19;border-color:#d9c7a8}",
    "@media (max-width:760px){.sel-main{left:8px;top:8px;min-height:40px;padding:8px 12px;font-size:13px}}",
    ".sel-fab{position:fixed;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:900;display:inline-flex;align-items:center;gap:10px;min-height:48px;padding:12px 18px;border-radius:999px;font:600 15px/1 'DM Sans',system-ui,sans-serif;background:#d9c7a8;color:#191b19;border:0;box-shadow:0 6px 24px rgba(0,0,0,.45);cursor:pointer}",
    ".sel-fab .n{display:inline-grid;place-items:center;min-width:24px;height:24px;padding:0 6px;border-radius:999px;background:#191b19;color:#d9c7a8;font-size:13px;font-variant-numeric:tabular-nums}",
    ".sel-backdrop{position:fixed;inset:0;z-index:950;background:rgba(0,0,0,.55)}",
    ".sel-drawer{position:fixed;top:0;right:0;bottom:0;z-index:960;width:min(440px,100%);display:flex;flex-direction:column;background:#20231f;color:#f0eee8;border-left:1px solid #454940;font:400 15px/1.5 'DM Sans',system-ui,sans-serif;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}",
    ".sel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:20px max(20px,env(safe-area-inset-right,0px)) 12px 20px;border-bottom:1px solid #454940}",
    ".sel-head h2{margin:0;font:400 30px/1.1 'Entrance Serif',Georgia,serif}",
    ".sel-head p{margin:4px 0 0;color:#b9b5aa;font-size:13px}",
    ".sel-x{flex:none;width:44px;height:44px;border-radius:6px;background:transparent;color:#f0eee8;border:1px solid #454940;font-size:22px;line-height:1;cursor:pointer}",
    ".sel-body{flex:1;overflow:auto;padding:8px 20px 16px}",
    ".sel-group{margin-top:16px}",
    ".sel-group h3{margin:0 0 8px;font:600 11px/1.4 'DM Sans',system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#b9b5aa}",
    ".sel-row{display:grid;grid-template-columns:72px 1fr auto;gap:12px;align-items:center;padding:8px 0;border-top:1px solid #2e322c}",
    ".sel-row img{width:72px;height:54px;object-fit:cover;border-radius:4px;background:#292c28}",
    ".sel-row .t{min-width:0}.sel-row .t b{display:block;font-weight:600;font-size:14px;overflow-wrap:anywhere}.sel-row .t span{display:block;color:#b9b5aa;font-size:12px}",
    ".sel-rm{min-height:36px;padding:6px 10px;border-radius:6px;background:transparent;color:#d9c7a8;border:1px solid #454940;font:600 12px/1 'DM Sans',system-ui,sans-serif;cursor:pointer}",
    ".sel-empty{margin:24px 0;color:#b9b5aa}",
    ".sel-notes label{display:block;margin:20px 0 6px;font-weight:600;font-size:13px}",
    ".sel-notes textarea{width:100%;box-sizing:border-box;min-height:84px;padding:10px;border-radius:6px;background:#191b19;color:#f0eee8;border:1px solid #454940;font:400 14px/1.45 'DM Sans',system-ui,sans-serif;resize:vertical}",
    ".sel-foot{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:14px max(20px,env(safe-area-inset-right,0px)) 18px 20px;border-top:1px solid #454940}",
    ".sel-pdf{flex:1 1 auto;min-height:48px;border-radius:6px;background:#d9c7a8;color:#191b19;border:0;font:600 15px/1 'DM Sans',system-ui,sans-serif;cursor:pointer}",
    ".sel-pdf[disabled]{opacity:.55;cursor:default}",
    ".sel-clear{min-height:48px;padding:0 14px;border-radius:6px;background:transparent;color:#f0eee8;border:1px solid #454940;font:600 13px/1 'DM Sans',system-ui,sans-serif;cursor:pointer}",
    ".sel-status{flex-basis:100%;margin:0;color:#b9b5aa;font-size:13px;min-height:1.4em}",
    ".sel-confirm{flex-basis:100%;display:flex;gap:8px;align-items:center;font-size:13px}",
    "@media (prefers-reduced-motion:no-preference){.sel-drawer{animation:sel-in .18s ease-out}@keyframes sel-in{from{transform:translateX(24px);opacity:0}to{transform:none;opacity:1}}}"
  ].join("\n");

  /* ---------- DOM helpers ---------- */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  var fab, fabCount, drawer, backdrop, statusEl, pdfBtn;
  var open = false, busy = false, confirmingClear = false;

  function mount() {
    document.head.appendChild(el("style", { text: css }));
    fabCount = el("span", { "class": "n", text: "0" });
    fab = el("button", { "class": "sel-fab", type: "button", "aria-haspopup": "dialog", onclick: function () { setOpen(true); } },
      [document.createTextNode("My selections"), fabCount]);
    document.body.appendChild(fab);
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
    document.addEventListener("keydown", function (e) { if (open && e.key === "Escape") setOpen(false); });
    refresh();
  }

  var pending = false;
  function schedule() { if (!pending) { pending = true; requestAnimationFrame(function () { pending = false; decorate(); }); } }

  /* Add a select chip to every catalog card, and a button on each main viewer. */
  function decorate() {
    var thumbs = document.querySelectorAll(".finish-card .thumbnail img, .design-card .thumbnail img, button .thumbnail img");
    for (var i = 0; i < thumbs.length; i++) {
      var img = thumbs[i], box = img.parentNode, key = keyForSrc(img.currentSrc || img.src);
      var chip = box.querySelector(":scope > .sel-chip");
      if (!key) { if (chip) chip.remove(); continue; }
      if (!chip) {
        chip = el("span", { "class": "sel-chip", role: "button", tabindex: "0" });
        chip.addEventListener("click", chipClick);
        chip.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") chipClick.call(this, e); });
        box.appendChild(chip);
      }
      setChip(chip, key);
    }
    var stages = document.querySelectorAll(".image-stage");
    for (var j = 0; j < stages.length; j++) {
      var stage = stages[j];
      var main = stage.querySelector(".picture img");
      var k2 = main ? keyForSrc(main.currentSrc || main.src) : null;
      var btn = stage.querySelector(":scope > .sel-main");
      if (!k2) { if (btn) btn.remove(); continue; }
      if (!btn) {
        btn = el("button", { "class": "sel-main", type: "button" });
        btn.addEventListener("click", function (e) { e.stopPropagation(); toggle(this.dataset.key); });
        stage.appendChild(btn);
      }
      var on = has(k2), label = on ? "\u2713 Selected" : "\uff0b Add to selections";
      if (btn.dataset.key !== k2) btn.dataset.key = k2;
      if (btn.textContent !== label) btn.textContent = label;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", (on ? "Remove " : "Add ") + ITEMS[k2].title + (on ? " from" : " to") + " your selections");
    }
  }
  function setChip(chip, key) {
    var on = has(key), label = on ? "\u2713 Selected" : "\uff0b Select";
    if (chip.dataset.key !== key) chip.dataset.key = key;
    if (chip.textContent !== label) chip.textContent = label;
    chip.classList.toggle("on", on);
    chip.setAttribute("aria-pressed", on ? "true" : "false");
    chip.setAttribute("aria-label", (on ? "Remove " : "Add ") + ITEMS[key].title + (on ? " from" : " to") + " your selections");
  }
  function chipClick(e) {
    // Keep the card's own click (which changes the viewer) from firing.
    e.preventDefault(); e.stopPropagation();
    toggle(this.dataset.key);
  }

  function refresh() {
    if (!fab) return;
    var n = state.keys.length;
    if (fabCount.textContent !== String(n)) fabCount.textContent = String(n);
    fab.setAttribute("aria-label", "My selections, " + n + " item" + (n === 1 ? "" : "s"));
    decorate();
    if (open) renderDrawer();
  }

  /* ---------- drawer ---------- */
  function setOpen(v) {
    open = v;
    if (v) {
      backdrop = el("div", { "class": "sel-backdrop", onclick: function () { setOpen(false); } });
      drawer = el("div", { "class": "sel-drawer", role: "dialog", "aria-modal": "true", "aria-labelledby": "sel-title" });
      document.body.appendChild(backdrop); document.body.appendChild(drawer);
      confirmingClear = false;
      renderDrawer();
      var x = drawer.querySelector(".sel-x"); if (x) x.focus();
    } else {
      if (drawer) drawer.remove(); if (backdrop) backdrop.remove();
      drawer = backdrop = null;
      fab.focus();
    }
  }

  function renderDrawer() {
    if (!drawer) return;
    var keepStatus = statusEl ? statusEl.textContent : "";
    var notesFocused = document.activeElement && document.activeElement.id === "sel-notes";
    drawer.textContent = "";
    var n = state.keys.length;
    drawer.appendChild(el("div", { "class": "sel-head" }, [
      el("div", null, [
        el("h2", { id: "sel-title", text: "My selections" }),
        el("p", { text: n ? n + " item" + (n === 1 ? "" : "s") + " selected" : "Nothing selected yet" })
      ]),
      el("button", { "class": "sel-x", type: "button", "aria-label": "Close", text: "\u00d7", onclick: function () { setOpen(false); } })
    ]));
    var body = el("div", { "class": "sel-body" });
    if (!n) {
      body.appendChild(el("p", { "class": "sel-empty", text: "Use \u201c\uff0b Select\u201d on any picture, or \u201c\uff0b Add to selections\u201d on the large view, in any tab. Your choices collect here, ready to turn into a printable PDF." }));
    }
    SECTIONS.forEach(function (s) {
      var keys = state.keys.filter(function (k) { return ITEMS[k].section === s.key; });
      if (!keys.length) return;
      var g = el("div", { "class": "sel-group" }, [el("h3", { text: s.label })]);
      keys.forEach(function (k) {
        var it = ITEMS[k];
        g.appendChild(el("div", { "class": "sel-row" }, [
          el("img", { src: it.img, alt: "", loading: "lazy" }),
          el("div", { "class": "t" }, [el("b", { text: it.title }), it.sub ? el("span", { text: it.sub }) : null]),
          el("button", { "class": "sel-rm", type: "button", text: "Remove", "aria-label": "Remove " + it.title, onclick: function () { toggle(k); } })
        ]));
      });
      body.appendChild(g);
    });
    var ta = el("textarea", { id: "sel-notes", placeholder: "Anything IDEAL should know about these choices" });
    ta.value = state.notes;
    ta.addEventListener("input", function () { state.notes = ta.value; persist(); });
    body.appendChild(el("div", { "class": "sel-notes" }, [el("label", { "for": "sel-notes", text: "Notes (included in the PDF)" }), ta]));
    drawer.appendChild(body);

    var foot = el("div", { "class": "sel-foot" });
    pdfBtn = el("button", { "class": "sel-pdf", type: "button", text: busy ? "Creating PDF\u2026" : "Create PDF", onclick: createPdf });
    if (!n || busy) pdfBtn.disabled = true;
    foot.appendChild(pdfBtn);
    if (n && !confirmingClear) foot.appendChild(el("button", { "class": "sel-clear", type: "button", text: "Clear all", onclick: function () { confirmingClear = true; renderDrawer(); } }));
    if (n && confirmingClear) {
      foot.appendChild(el("div", { "class": "sel-confirm" }, [
        document.createTextNode("Remove all " + n + " selections?"),
        el("button", { "class": "sel-clear", type: "button", text: "Yes, clear", onclick: function () { state.keys = []; persist(); confirmingClear = false; refresh(); } }),
        el("button", { "class": "sel-clear", type: "button", text: "Keep", onclick: function () { confirmingClear = false; renderDrawer(); } })
      ]));
    }
    statusEl = el("p", { "class": "sel-status", role: "status", text: keepStatus });
    foot.appendChild(statusEl);
    drawer.appendChild(foot);
    if (notesFocused) { var t = drawer.querySelector("#sel-notes"); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
  }
  function say(msg) { if (statusEl) statusEl.textContent = msg; }

  /* ---------- PDF ---------- */
  var jspdfPromise = null;
  function loadJsPdf() {
    if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
    if (!jspdfPromise) jspdfPromise = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = JSPDF_URL; s.async = true;
      s.onload = function () { window.jspdf && window.jspdf.jsPDF ? res(window.jspdf.jsPDF) : rej(new Error("jsPDF missing")); };
      s.onerror = function () { jspdfPromise = null; rej(new Error("Could not load the PDF tool")); };
      document.head.appendChild(s);
    });
    return jspdfPromise;
  }

  function loadImage(url, maxSide, transparentBg) {
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () {
        var w = im.naturalWidth || 1200, h = im.naturalHeight || 800;
        var s = Math.min(1, maxSide / Math.max(w, h));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
        var g = c.getContext("2d");
        if (!transparentBg) { g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height); }
        g.drawImage(im, 0, 0, c.width, c.height);
        try {
          res({ data: transparentBg ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.86), w: c.width, h: c.height, fmt: transparentBg ? "PNG" : "JPEG" });
        } catch (e) { res(null); }
      };
      im.onerror = function () { res(null); };
      im.src = url;
    });
  }

  function today() {
    try { return new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }); }
    catch (e) { return new Date().toDateString(); }
  }

  async function buildPdf() {
    var JsPDF = await loadJsPdf();
    var doc = new JsPDF({ unit: "pt", format: "letter" });
    var W = 612, H = 792, M = 44;
    var ink = [41, 37, 33], muted = [112, 106, 98], line = [214, 208, 198];

    // Header
    var logo = await loadImage(LOGO_URL, 640, true);
    var y = M;
    if (logo) { var lw = 150, lh = lw * logo.h / logo.w; doc.addImage(logo.data, logo.fmt, M, y, lw, lh); y += lh + 6; }
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor.apply(doc, muted);
    doc.text("IDEAL CUSTOM CABINETRY", M, y + 8);
    doc.setFont("times", "normal"); doc.setFontSize(26); doc.setTextColor.apply(doc, ink);
    doc.text("Closet selections", W - M, M + 22, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor.apply(doc, muted);
    doc.text("Prepared " + today(), W - M, M + 40, { align: "right" });
    y += 26;
    doc.setDrawColor.apply(doc, line); doc.setLineWidth(0.75); doc.line(M, y, W - M, y); y += 18;

    var facts = [["Client", P.client], ["Address", P.address], ["Room", P.room], ["Contractor", P.contractor]].filter(function (f) { return f[1]; });
    var colW = (W - 2 * M) / Math.max(1, facts.length);
    facts.forEach(function (f, i) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor.apply(doc, muted);
      doc.text(f[0].toUpperCase(), M + i * colW, y);
      doc.setFontSize(11); doc.setTextColor.apply(doc, ink);
      doc.text(doc.splitTextToSize(String(f[1]), colW - 10), M + i * colW, y + 15);
    });
    y += 36;
    doc.setFontSize(10); doc.setTextColor.apply(doc, muted);
    doc.text(state.keys.length + " item" + (state.keys.length === 1 ? "" : "s") + " selected", M, y); y += 14;
    doc.line(M, y, W - M, y); y += 20;

    // Notes
    if (state.notes.trim()) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor.apply(doc, muted);
      doc.text("NOTES", M, y); y += 13;
      doc.setFont("helvetica", "normal"); doc.setFontSize(10.5); doc.setTextColor.apply(doc, ink);
      var noteLines = doc.splitTextToSize(state.notes.trim(), W - 2 * M);
      noteLines.forEach(function (ln) { if (y > H - M - 30) { doc.addPage(); y = M; } doc.text(ln, M, y); y += 14; });
      y += 12;
    }

    // Items, grouped by section, two per row
    var gap = 20, cellW = (W - 2 * M - gap) / 2, imgH = 168, capH = 40, rowH = imgH + capH + 14;
    var done = 0, total = state.keys.length;
    for (var si = 0; si < SECTIONS.length; si++) {
      var s = SECTIONS[si];
      var keys = state.keys.filter(function (k) { return ITEMS[k].section === s.key; });
      if (!keys.length) continue;
      if (y + 22 + rowH > H - M - 20) { doc.addPage(); y = M; }
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor.apply(doc, muted);
      doc.text(s.label.toUpperCase(), M, y); y += 12;
      for (var i = 0; i < keys.length; i += 2) {
        if (y + rowH > H - M - 20) { doc.addPage(); y = M; }
        for (var c = 0; c < 2 && i + c < keys.length; c++) {
          var it = ITEMS[keys[i + c]], x = M + c * (cellW + gap);
          say("Adding pictures\u2026 " + (++done) + " of " + total);
          var pic = await loadImage(it.img, 1400, false);
          doc.setFillColor(246, 244, 240); doc.rect(x, y, cellW, imgH, "F");
          if (pic) {
            var sc = Math.min(cellW / pic.w, imgH / pic.h), pw = pic.w * sc, ph = pic.h * sc;
            doc.addImage(pic.data, pic.fmt, x + (cellW - pw) / 2, y + (imgH - ph) / 2, pw, ph);
          }
          doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor.apply(doc, ink);
          doc.text(doc.splitTextToSize(it.title, cellW)[0], x, y + imgH + 16);
          if (it.sub) {
            doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor.apply(doc, muted);
            doc.text(doc.splitTextToSize(it.sub, cellW)[0], x, y + imgH + 30);
          }
        }
        y += rowH;
      }
      y += 6;
    }

    // Footer on every page
    var pages = doc.internal.getNumberOfPages();
    for (var p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor.apply(doc, muted);
      doc.text("IDEAL Custom Cabinetry \u00b7 " + (P.client || "") + " \u00b7 " + (P.room || "") + " selections", M, H - 24);
      doc.text("Page " + p + " of " + pages, W - M, H - 24, { align: "right" });
      doc.text("Colors vary by screen and printer. Confirm final finishes with physical samples.", M, H - 12);
    }
    return doc;
  }

  function fileName() {
    var who = (P.client || "Client").replace(/[^\w\s-]/g, "").trim();
    return who + " - " + (P.room || "Closet") + " selections.pdf";
  }

  async function createPdf() {
    if (busy || !state.keys.length) return;
    busy = true; renderDrawer(); say("Preparing your PDF\u2026");
    var doc;
    try { doc = await buildPdf(); }
    catch (e) { busy = false; renderDrawer(); say("The PDF couldn't be created. Check your internet connection and try again."); return; }
    var name = fileName(), blob = doc.output("blob");
    var downloads = null;
    if (window.claude && typeof window.claude.use === "function") {
      try { downloads = await window.claude.use("downloads"); } catch (e) { downloads = null; }
    }
    busy = false; renderDrawer();
    if (downloads) {
      try { await downloads.save({ filename: name, data: blob }); say("Saved \u201c" + name + "\u201d. Open it to print."); }
      catch (e) {
        if (e && e.code === "declined") say("Download cancelled.");
        else if (e && e.code === "rate_limited") say("A save prompt is already open. Finish that one, then try again.");
        else say("This view can't save files. Open the site in a browser and try again.");
      }
    } else {
      try { doc.save(name); say("Downloaded \u201c" + name + "\u201d. Open it to print."); }
      catch (e) { say("The download was blocked by the browser."); }
    }
  }

  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
