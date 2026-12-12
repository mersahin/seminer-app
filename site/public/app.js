// Almanya'da Emlak – interactions (no third-party scripts, no cookies; language choice in localStorage)
(() => {
  const root = document.documentElement;
  root.classList.add("js");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- language (TR default, DE via data-de) ---------- */
  const STRINGS = {
    tr: {
      sending: "Gönderiliyor…",
      fail: "Mesaj gönderilemedi. Lütfen tekrar dene ya da iletisim@almanyada-emlak.com adresine yaz.",
      check: "Lütfen işaretli alanları kontrol et.",
      title: "Almanya'da Emlak · Çok yakında",
    },
    de: {
      sending: "Wird gesendet…",
      fail: "Senden fehlgeschlagen. Bitte versuche es erneut oder schreib an iletisim@almanyada-emlak.com.",
      check: "Bitte prüfe die markierten Felder.",
      title: "Almanya'da Emlak · Bald online",
    },
  };
  let lang = "tr";
  const nodes = [...document.querySelectorAll("[data-de]")];
  nodes.forEach((n) => (n.dataset.tr = n.textContent));
  const setLang = (l) => {
    lang = l === "de" ? "de" : "tr";
    root.lang = lang;
    root.dataset.lang = lang;
    nodes.forEach((n) => (n.textContent = n.dataset[lang]));
    document.querySelectorAll("[data-set-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.setLang === lang)));
    const li = document.querySelector('input[name="lang"]');
    if (li) li.value = lang;
    if (document.body.dataset.page !== "legal") document.title = STRINGS[lang].title;
    try { localStorage.setItem("lang", lang); } catch {}
  };
  document.querySelectorAll("[data-set-lang]").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.setLang)));
  let initial = "tr";
  try { initial = localStorage.getItem("lang") || (/^de\b/i.test(navigator.language) && !/tr/i.test(navigator.languages?.join(",") || "") ? "de" : "tr"); } catch {}
  if (new URLSearchParams(location.search).get("lang")) initial = new URLSearchParams(location.search).get("lang");
  if (initial !== "tr") setLang(initial);

  /* ---------- year ---------- */
  document.querySelectorAll("[data-year]").forEach((n) => (n.textContent = new Date().getFullYear()));

  /* ---------- nav state ---------- */
  const nav = document.querySelector(".nav");
  const onScroll = () => nav && nav.classList.toggle("scrolled", scrollY > 20);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- reveal on scroll (staggered) ---------- */
  const groups = new Map();
  document.querySelectorAll(".reveal").forEach((el) => {
    const parent = el.parentElement;
    const i = groups.get(parent) || 0;
    groups.set(parent, i + 1);
    el.style.setProperty("--d", `${Math.min(i * 0.09, 0.5)}s`);
  });
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }),
    { threshold: 0.15, rootMargin: "0px 0px -40px 0px" },
  );
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

  /* ---------- animated counters ---------- */
  const countIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      const el = e.target;
      countIO.unobserve(el);
      const to = parseFloat(el.dataset.to);
      const dec = parseInt(el.dataset.decimals || "0", 10);
      const fmt = (v) => v.toFixed(dec).replace(".", lang === "de" || lang === "tr" ? "," : ".");
      if (reduce) { el.textContent = fmt(to); return; }
      const t0 = performance.now();
      const dur = 1600;
      const tick = (t) => {
        const p = Math.min((t - t0) / dur, 1);
        el.textContent = fmt(to * (1 - Math.pow(1 - p, 4)));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, { threshold: 0.6 });
  document.querySelectorAll(".count").forEach((el) => countIO.observe(el));

  /* ---------- timeline progress ---------- */
  const tl = document.querySelector(".timeline");
  if (tl) {
    const steps = [...tl.querySelectorAll(".step")];
    const upd = () => {
      const r = tl.getBoundingClientRect();
      const mid = innerHeight * 0.6;
      const p = Math.max(0, Math.min(1, (mid - r.top) / r.height));
      tl.style.setProperty("--progress", p.toFixed(3));
      steps.forEach((s) => s.classList.toggle("on", s.getBoundingClientRect().top + 32 < mid));
    };
    addEventListener("scroll", upd, { passive: true });
    addEventListener("resize", upd);
    upd();
  }

  /* ---------- countdown ---------- */
  const cd = document.querySelector(".countdown");
  if (cd) {
    const target = new Date(cd.dataset.target).getTime();
    const out = Object.fromEntries([...cd.querySelectorAll("[data-cd]")].map((n) => [n.dataset.cd, n]));
    const pad = (n) => String(n).padStart(2, "0");
    const run = () => {
      let s = Math.max(0, Math.floor((target - Date.now()) / 1000));
      const d = Math.floor(s / 86400); s %= 86400;
      const h = Math.floor(s / 3600); s %= 3600;
      const m = Math.floor(s / 60); s %= 60;
      out.d.textContent = pad(d); out.h.textContent = pad(h); out.m.textContent = pad(m); out.s.textContent = pad(s);
    };
    run();
    setInterval(run, 1000);
  }

  /* ---------- pointer effects (desktop only) ---------- */
  if (!reduce && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    document.querySelectorAll(".tilt").forEach((card) => {
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        card.style.setProperty("--ry", `${(x - 0.5) * 8}deg`);
        card.style.setProperty("--rx", `${(0.5 - y) * 8}deg`);
        card.style.setProperty("--mx", `${x * 100}%`);
        card.style.setProperty("--my", `${y * 100}%`);
      });
      card.addEventListener("pointerleave", () => { card.style.setProperty("--rx", "0deg"); card.style.setProperty("--ry", "0deg"); });
    });
    document.querySelectorAll(".magnetic").forEach((b) => {
      b.addEventListener("pointermove", (e) => {
        const r = b.getBoundingClientRect();
        b.style.setProperty("--x", `${(e.clientX - r.left - r.width / 2) * 0.18}px`);
        b.style.setProperty("--y", `${(e.clientY - r.top - r.height / 2) * 0.3}px`);
      });
      b.addEventListener("pointerleave", () => { b.style.setProperty("--x", "0px"); b.style.setProperty("--y", "0px"); });
    });
    const art = document.querySelector(".hero-art");
    if (art) {
      const back = art.querySelector(".row.back"), moon = art.querySelector(".moon");
      addEventListener("pointermove", (e) => {
        const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
        art.style.transform = `translate(${x * -10}px, ${y * -6}px)`;
        if (back) back.style.translate = `${x * 14}px 0`;
        if (moon) moon.style.translate = `${x * 22}px ${y * 12}px`;
      }, { passive: true });
    }
  }

  /* ---------- contact form ---------- */
  const form = document.getElementById("contact-form");
  if (form) {
    const status = form.querySelector(".form-status");
    form.elements.t.value = String(Date.now());
    const validators = {
      name: (v) => v.trim().length >= 2,
      email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()),
      message: (v) => v.trim().length >= 10,
    };
    const mark = (name, ok) => form.elements[name].closest(".field").classList.toggle("invalid", !ok);
    Object.keys(validators).forEach((k) => form.elements[k].addEventListener("blur", (e) => { if (e.target.value) mark(k, validators[k](e.target.value)); }));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      status.textContent = ""; status.className = "form-status";
      let ok = true;
      for (const [k, fn] of Object.entries(validators)) { const v = fn(form.elements[k].value); mark(k, v); ok = ok && v; }
      const consent = form.elements.consent.checked;
      form.querySelector(".err-consent").classList.toggle("show", !consent);
      if (!ok || !consent) {
        status.textContent = STRINGS[lang].check; status.classList.add("bad");
        form.querySelector(".invalid input, .invalid textarea, input[name=consent]:not(:checked)")?.focus();
        return;
      }
      form.classList.add("sending");
      status.textContent = STRINGS[lang].sending;
      try {
        const body = Object.fromEntries(new FormData(form));
        body.consent = true;
        const res = await fetch("/api/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || res.status);
        form.classList.add("done");
        form.querySelector(".success").focus();
      } catch {
        status.textContent = STRINGS[lang].fail; status.classList.add("bad");
      } finally {
        form.classList.remove("sending");
      }
    });
  }
})();
