/* Клезмерська музика в сучасному Києві — поведінка сторінки.
   Програвач: два <audio> (плюс і мінус), грає один; перемикання — на тій самій секунді.
   Ноти: стрічка сторінок зі scroll-snap, лічильник, повзунок, лупа на весь екран. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const D = JSON.parse($("#data").textContent);
  const T = D.t;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  /* ---------- шапка, паралакс героя ---------- */
  const hd = $("#hd");
  const hero = $(".hero");
  let lastY = scrollY, ticking = false;
  function onScroll() {
    ticking = false;
    const y = scrollY;
    hd.classList.toggle("is-scrolled", y > 40);
    if (y > 500 && y > lastY + 6) hd.classList.add("is-hidden");
    else if (y < lastY - 6 || y < 500) hd.classList.remove("is-hidden");
    lastY = y;
    if (hero && !reduce) {
      const p = Math.min(1, Math.max(0, y / hero.offsetHeight));
      hero.style.setProperty("--p", p.toFixed(4));
    }
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* ---------- появи ---------- */
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }),
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  $$("[data-reveal]").forEach((el) => (el.closest(".hero") ? requestAnimationFrame(() => el.classList.add("in")) : io.observe(el)));

  /* ---------- довга стаття: згорнути після 6 абзаців ---------- */
  const prose = $(".prose");
  if (prose && $$(":scope > p:not(.sign)", prose).length > 8) {
    prose.classList.add("is-folded");
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "more"; btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = `<span>${T.more}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;
    $$(":scope > p", prose)[5].after(btn);
    btn.addEventListener("click", () => {
      const open = prose.classList.toggle("is-folded") === false;
      btn.setAttribute("aria-expanded", String(open));
      $("span", btn).textContent = open ? T.less : T.more;
      prose.append(btn);
      if (!open) { $$(":scope > p", prose)[5].after(btn); prose.scrollIntoView({ behavior: reduce ? "auto" : "smooth" }); }
    });
  }

  /* ---------- активний пункт меню ---------- */
  const navLinks = $$(".hd__nav a");
  const navIo = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) navLinks.forEach((a) => a.classList.toggle("is-on", a.getAttribute("href") === "#" + e.target.id));
  }), { rootMargin: "-45% 0px -50% 0px" });
  ["about", "pieces", "score", "download"].forEach((id) => { const s = document.getElementById(id); if (s) navIo.observe(s); });

  /* ---------- хвилі ---------- */
  const css = getComputedStyle(document.documentElement);
  const C_ACC = css.getPropertyValue("--acc").trim() || "#db7134";
  const C_BASE = "rgba(244,239,230,.2)";
  const C_HOVER = "rgba(244,239,230,.42)";
  function drawWave(canvas, peaks, prog, hover) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || !peaks) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const bar = w < 420 ? 2 : 3, gap = 2;
    const n = Math.max(8, Math.floor((w + gap) / (bar + gap)));
    for (let i = 0; i < n; i++) {
      const pk = peaks[Math.min(peaks.length - 1, Math.floor((i / n) * peaks.length))];
      const bh = Math.max(2, pk * h * 0.96);
      const x = i * (bar + gap);
      const f = (x + bar / 2) / w;
      c.fillStyle = f <= prog ? C_ACC : (hover != null && f <= hover ? C_HOVER : C_BASE);
      c.beginPath();
      if (c.roundRect) c.roundRect(x, (h - bh) / 2, bar, bh, 1.5); else c.rect(x, (h - bh) / 2, bar, bh);
      c.fill();
    }
  }

  /* ---------- програвач ---------- */
  const aPlus = $("#aPlus"), aMinus = $("#aMinus");
  const rows = $$(".pc");
  const mp = $("#mp"), mpPlay = $("#mpPlay"), mpTitle = $("#mpTitle"), mpTime = $("#mpTime"), mpWave = $("#mpWave");
  const S = { i: -1, mode: "plus" };
  const el = (m) => (m === "plus" ? aPlus : aMinus);
  const cur = () => el(S.mode);
  const other = () => el(S.mode === "plus" ? "minus" : "plus");
  const piece = (i = S.i) => D.pieces[i];
  const dur = () => { const a = cur(); return (isFinite(a.duration) && a.duration) || (piece() && piece().dur) || 0; };

  function setSrc(a, url) {
    if (url) { if (a.getAttribute("src") !== url) { a.src = url; a.preload = "auto"; } }
    else { a.removeAttribute("src"); a.load(); }
  }
  function load(i) {
    aPlus.pause(); aMinus.pause();
    S.i = i;
    const p = piece();
    if (!p[S.mode]) S.mode = p.plus ? "plus" : "minus";
    setSrc(aPlus, p.plus); setSrc(aMinus, p.minus);
    mpTitle.textContent = `${String(i + 1).padStart(2, "0")} · ${p.title}`;
    if (mp.hidden) { mp.hidden = false; document.body.classList.add("has-mp"); requestAnimationFrame(() => mp.classList.add("is-on")); }
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: p.title, artist: D.artist || "", album: D.album || "",
          artwork: [{ src: D.cover, sizes: "700x990", type: "image/webp" }],
        });
      } catch (e) { /* старі браузери */ }
    }
    ui();
  }
  async function play(i, at) {
    if (i !== S.i) load(i);
    const a = cur();
    if (at != null) seekTo(at);
    try { await a.play(); } catch (e) { /* автоплей заборонено — чекаємо дотику */ }
  }
  function pause() { aPlus.pause(); aMinus.pause(); }
  function toggle(i) { if (i === S.i && !cur().paused) pause(); else play(i); }
  function seekTo(frac) {
    const d = dur(); if (!d) return;
    const t = Math.max(0, Math.min(d - 0.05, frac * d));
    [aPlus, aMinus].forEach((a) => {
      if (!a.getAttribute("src")) return;
      if (a.readyState >= 1) a.currentTime = t;
      else a.addEventListener("loadedmetadata", () => { a.currentTime = t; }, { once: true });
    });
    paint();
  }
  function setMode(m) {
    if (m === S.mode) return;
    const p = piece();
    if (p && !p[m]) return;
    if (!p) { S.mode = m; ui(); return; }
    const from = cur(), to = el(m), t = from.currentTime || 0, was = !from.paused;
    S.mode = m;
    const go = () => { try { to.currentTime = t; } catch (e) { /* */ } if (was) to.play().then(() => from.pause()).catch(() => from.pause()); else from.pause(); };
    if (to.readyState >= 1) go(); else to.addEventListener("loadedmetadata", go, { once: true });
    if (!was) from.pause();
    ui();
  }
  function next() {
    for (let k = S.i + 1; k < D.pieces.length; k++) if (D.pieces[k].plus || D.pieces[k].minus) return play(k, 0);
    pause(); seekTo(0);
  }
  function prev() {
    if (cur().currentTime > 4) return seekTo(0);
    for (let k = S.i - 1; k >= 0; k--) if (D.pieces[k].plus || D.pieces[k].minus) return play(k, 0);
    seekTo(0);
  }

  function ui() {
    const playing = S.i >= 0 && !cur().paused;
    rows.forEach((r) => {
      const i = +r.dataset.i, on = i === S.i;
      r.classList.toggle("is-current", on);
      const b = $(".play", r);
      if (b) {
        b.classList.toggle("is-playing", on && playing);
        b.setAttribute("aria-label", `${on && playing ? T.pause : T.play}: ${D.pieces[i].title}`);
      }
      $$(".seg button", r).forEach((s) => s.setAttribute("aria-pressed", String(s.dataset.mode === S.mode)));
    });
    mpPlay.classList.toggle("is-playing", playing);
    mpPlay.setAttribute("aria-label", playing ? T.pause : T.play);
    const p = piece();
    $$("button", $("#mpSeg")).forEach((s) => {
      s.setAttribute("aria-pressed", String(s.dataset.mode === S.mode));
      s.disabled = !!p && !p[s.dataset.mode];
    });
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = playing ? "playing" : "paused";
    paint();
  }

  const waves = new Map(); // canvas → {peaks, i}
  $$(".pc .wave").forEach((w) => waves.set($("canvas", w), { i: +w.dataset.wave, el: w }));
  const hoverAt = new Map();
  function paint() {
    const d = dur();
    const prog = S.i >= 0 && d ? cur().currentTime / d : 0;
    waves.forEach((v, cv) => {
      const pr = v.i === S.i ? prog : 0;
      drawWave(cv, D.pieces[v.i].peaks, pr, hoverAt.get(cv));
      v.el.setAttribute("aria-valuenow", String(Math.round(pr * 100)));
    });
    if (S.i >= 0) {
      const cv = $("canvas", mpWave);
      drawWave(cv, piece().peaks, prog, hoverAt.get(cv));
      mpWave.setAttribute("aria-valuenow", String(Math.round(prog * 100)));
      mpTime.textContent = `${fmt(cur().currentTime)} / ${fmt(d)}`;
    }
  }
  let raf = 0;
  function loop() { paint(); raf = !cur().paused ? requestAnimationFrame(loop) : 0; }

  [aPlus, aMinus].forEach((a) => {
    a.addEventListener("play", () => { if (a === cur()) { ui(); if (!raf) raf = requestAnimationFrame(loop); } });
    a.addEventListener("pause", () => { if (a === cur()) ui(); });
    a.addEventListener("ended", () => { if (a === cur()) next(); });
    a.addEventListener("loadedmetadata", paint);
  });

  // кнопки у рядках
  rows.forEach((r) => {
    const i = +r.dataset.i;
    const b = $(".play", r);
    if (b) b.addEventListener("click", () => toggle(i));
    $$(".seg button", r).forEach((s) => s.addEventListener("click", () => {
      if (S.i !== i) { S.mode = s.dataset.mode; play(i); } else setMode(s.dataset.mode);
    }));
  });
  mpPlay.addEventListener("click", () => toggle(S.i));
  // «Слухати» в герої: одразу грає перший твір із записом
  const listen = $("[data-listen]");
  const firstAudio = D.pieces.findIndex((p) => p.plus || p.minus);
  if (listen && firstAudio >= 0) listen.addEventListener("click", (e) => {
    e.preventDefault();
    const row = $(`.pc[data-i="${firstAudio}"]`);
    if (row) row.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    if (S.i !== firstAudio || cur().paused) play(firstAudio);
  });
  $$("#mpSeg button").forEach((s) => s.addEventListener("click", () => setMode(s.dataset.mode)));
  $("#mpClose").addEventListener("click", () => {
    pause(); mp.classList.remove("is-on"); document.body.classList.remove("has-mp");
    setTimeout(() => { if (!mp.classList.contains("is-on")) mp.hidden = true; }, 600);
  });

  // перемотка по хвилі (миша, палець)
  function bindSeek(wrap, getI) {
    const cv = $("canvas", wrap);
    const frac = (e) => { const r = wrap.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
    let drag = false;
    wrap.addEventListener("pointerdown", (e) => {
      const i = getI(); if (i < 0) return;
      drag = true; wrap.setPointerCapture(e.pointerId);
      if (i !== S.i) play(i, frac(e)); else seekTo(frac(e));
    });
    wrap.addEventListener("pointermove", (e) => {
      if (drag) seekTo(frac(e));
      else if (e.pointerType === "mouse") { hoverAt.set(cv, frac(e)); paint(); }
    });
    const end = () => { drag = false; };
    wrap.addEventListener("pointerup", end);
    wrap.addEventListener("pointercancel", end);
    wrap.addEventListener("pointerleave", () => { hoverAt.delete(cv); paint(); });
    wrap.addEventListener("keydown", (e) => {
      if (S.i < 0) return;
      const d = dur(); if (!d) return;
      const step = 5 / d;
      const p = cur().currentTime / d;
      if (e.key === "ArrowRight") { seekTo(p + step); e.preventDefault(); }
      if (e.key === "ArrowLeft") { seekTo(p - step); e.preventDefault(); }
      if (e.key === " " || e.key === "Enter") { toggle(S.i); e.preventDefault(); }
    });
  }
  $$(".pc .wave").forEach((w) => bindSeek(w, () => +w.dataset.wave));
  bindSeek(mpWave, () => S.i);

  if ("mediaSession" in navigator) {
    const ms = navigator.mediaSession;
    const h = (n, f) => { try { ms.setActionHandler(n, f); } catch (e) { /* */ } };
    h("play", () => play(S.i)); h("pause", pause);
    h("nexttrack", next); h("previoustrack", prev);
    h("seekto", (d) => { const t = dur(); if (t) seekTo(d.seekTime / t); });
  }

  let rz = 0;
  addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(paint); });
  // перший рендер хвиль, коли шрифти й розкладка готові
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(paint));
  const waveIo = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) paint(); }));
  waves.forEach((v) => waveIo.observe(v.el));

  /* ---------- ноти ---------- */
  const sv = $("#sv");
  if (sv) {
    const track = $(".sv__track", sv), pgs = $$(".sv__pg", sv), N = pgs.length;
    const bPrev = $(".sv__arrow--prev", sv), bNext = $(".sv__arrow--next", sv);
    const curEl = $(".sv__cur", sv), range = $(".sv__range", sv), chips = $$(".chip", sv), chipBox = $(".sv__chips", sv);
    const step = () => (N > 1 ? pgs[1].offsetLeft - pgs[0].offsetLeft : track.clientWidth) || 1;
    const perView = () => Math.max(1, Math.round((track.clientWidth + 1) / step()));
    const idx = () => Math.min(N - 1, Math.max(0, Math.round(track.scrollLeft / step())));
    const goTo = (page, smooth = true) => track.scrollTo({ left: (Math.min(N, Math.max(1, page)) - 1) * step(), behavior: smooth && !reduce ? "smooth" : "auto" });
    let svTick = false;
    function svUpdate() {
      svTick = false;
      const i = idx(), pv = perView();
      const a = i + 1, b = Math.min(N, i + pv);
      curEl.textContent = b > a ? `${a}–${b}` : String(a);
      if (document.activeElement !== range) range.value = String(a);
      bPrev.disabled = i <= 0;
      bNext.disabled = i >= N - pv;
      let active = null;
      chips.forEach((c) => {
        const from = +c.dataset.from, to = +c.dataset.to || N;
        const on = a >= from && a <= to;
        c.classList.toggle("is-on", on);
        if (on) active = c;
      });
      if (active) {
        const l = active.offsetLeft - chipBox.offsetLeft, r = l + active.offsetWidth;
        if (l < chipBox.scrollLeft || r > chipBox.scrollLeft + chipBox.clientWidth)
          chipBox.scrollTo({ left: l - 12, behavior: reduce ? "auto" : "smooth" });
      }
    }
    track.addEventListener("scroll", () => { if (!svTick) { svTick = true; requestAnimationFrame(svUpdate); } }, { passive: true });
    bPrev.addEventListener("click", () => goTo(idx() + 1 - perView()));
    bNext.addEventListener("click", () => goTo(idx() + 1 + perView()));
    range.addEventListener("input", () => goTo(+range.value, false));
    track.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { goTo(idx() + 1 + perView()); e.preventDefault(); }
      if (e.key === "ArrowLeft") { goTo(idx() + 1 - perView()); e.preventDefault(); }
    });
    chips.forEach((c) => c.addEventListener("click", () => goTo(+c.dataset.goto)));
    addEventListener("resize", () => requestAnimationFrame(svUpdate));
    svUpdate();

    // «Ноти» в рядку твору → до переглядача на потрібну сторінку
    $$(".pc [data-goto]").forEach((b) => b.addEventListener("click", () => {
      $("#score").scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
      goTo(+b.dataset.goto, false);
    }));

    // лупа
    const lb = $("#lb"), lbImg = $("#lbImg"), lbN = $("#lbN"), lbScroll = $("#lbScroll");
    let li = 0;
    const show = (i) => {
      li = (i + N) % N;
      const img = $("img", pgs[li]);
      lbImg.src = img.dataset.lg; lbImg.alt = img.alt;
      lbN.textContent = `${li + 1} / ${N}`;
      lbScroll.scrollTo(0, 0);
      [li - 1, li + 1].forEach((k) => { if (k >= 0 && k < N) { const im = new Image(); im.src = $("img", pgs[k]).dataset.lg; } });
    };
    const open = (i) => {
      show(i); lb.classList.remove("is-zoom");
      document.documentElement.style.overflow = "hidden";
      lb.showModal();
    };
    lb.addEventListener("close", () => { document.documentElement.style.overflow = ""; goTo(li + 1, false); });
    $$(".sv__zoom", sv).forEach((b, i) => b.addEventListener("click", () => open(i)));
    lbImg.addEventListener("click", () => lb.classList.toggle("is-zoom"));
    $("#lbPrev").addEventListener("click", () => show(li - 1));
    $("#lbNext").addEventListener("click", () => show(li + 1));
    $("#lbClose").addEventListener("click", () => lb.close());
    lb.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { show(li + 1); e.preventDefault(); }
      if (e.key === "ArrowLeft") { show(li - 1); e.preventDefault(); }
    });
    // свайп у лупі (без збільшення)
    let sx = null;
    lbScroll.addEventListener("touchstart", (e) => { sx = e.touches.length === 1 && !lb.classList.contains("is-zoom") ? e.touches[0].clientX : null; }, { passive: true });
    lbScroll.addEventListener("touchend", (e) => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 60) show(li + (dx < 0 ? 1 : -1));
      sx = null;
    });
  }
})();
