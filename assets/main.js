(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ------------------------------------------------------------------
     Header: current section + darker bar below the hero
  ------------------------------------------------------------------ */
  const nav = $(".nav");
  const hero = $("#top");
  const navLinks = $$(".nav__links a");
  const sections = navLinks.map((a) => $(a.getAttribute("href")));
  const visible = new Set();

  function markCurrent() {
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const current = atEnd ? sections[sections.length - 1] : sections.find((s) => visible.has(s));
    navLinks.forEach((a, i) => {
      if (sections[i] === current) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    });
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? visible.add(e.target) : visible.delete(e.target);
    markCurrent();
  }, { rootMargin: "-30% 0px -60% 0px" });
  sections.forEach((s) => io.observe(s));
  window.addEventListener("scrollend", markCurrent, { passive: true });

  new IntersectionObserver(([e]) => {
    nav.classList.toggle("is-down", !e.isIntersecting);
  }, { rootMargin: "-120px 0px 0px 0px" }).observe(hero);

  /* ------------------------------------------------------------------
     Stack annotations light up their layer
  ------------------------------------------------------------------ */
  const stack = $("#stack");
  const setHl = (layer) => {
    if (layer) stack.dataset.hl = layer;
    else delete stack.dataset.hl;
    stack.dispatchEvent(new CustomEvent("stack:hl", { detail: layer || null }));
  };
  $$(".stack__notes li").forEach((li) => {
    const a = $("a", li);
    const on = () => setHl(li.dataset.layer);
    a.addEventListener("pointerenter", on);
    a.addEventListener("focus", on);
    a.addEventListener("pointerleave", () => setHl(null));
    a.addEventListener("blur", () => setHl(null));
  });

  /* ------------------------------------------------------------------
     Records: HTML holds the baseline; refresh it when the source answers
  ------------------------------------------------------------------ */
  const status = $("#status");
  const today = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric" }).format(new Date());
  const pad = (n) => String(n).padStart(2, "0");
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  function row(href, desc, sub, metaA, metaB, datetime) {
    const li = el("li");
    const a = el("a", "row");
    a.href = href;
    const d = el("span", "row__desc", desc);
    if (sub) d.append(el("small", null, sub));
    const m = el("span", "row__meta");
    const t = el("time", null, metaB);
    t.dateTime = datetime;
    m.append(el("span", null, metaA), t);
    a.append(d, m);
    li.append(a);
    return li;
  }

  async function refreshPRs() {
    const q = encodeURIComponent("author:z3rotig4r type:pr is:merged -user:z3rotig4r");
    const res = await fetch(`https://api.github.com/search/issues?q=${q}&sort=created&order=desc&per_page=6`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error(`PR ${res.status}`);
    const data = await res.json();
    if (!data.total_count || !data.items?.length) return false;
    const items = data.items.map((it) => {
      const when = new Date(it.pull_request?.merged_at || it.closed_at);
      const ym = `${when.getFullYear()}-${pad(when.getMonth() + 1)}`;
      return row(it.html_url, it.title, null, it.repository_url.split("/").pop(), ym.replace("-", "."), ym);
    });
    $("#prList").replaceChildren(...items);
    $$("[data-pr-total]").forEach((n) => { n.textContent = data.total_count; });
    return true;
  }

  async function refreshPosts() {
    const res = await fetch("https://z3rotig4r.github.io/feed.xml");
    if (!res.ok) throw new Error(`feed ${res.status}`);
    const xml = new DOMParser().parseFromString(await res.text(), "application/xml");
    const entries = Array.from(xml.getElementsByTagName("entry")).slice(0, 5);
    if (!entries.length) return false;
    const items = entries.map((en) => {
      const raw = en.getElementsByTagName("title")[0]?.textContent.trim() || "";
      const href = en.getElementsByTagName("link")[0]?.getAttribute("href") || "https://z3rotig4r.github.io";
      const published = en.getElementsByTagName("published")[0]?.textContent || "";
      const m = raw.match(/^\[([^\]]+)\]\s*(.*)$/);
      const category = en.getElementsByTagName("category")[0]?.getAttribute("term") || (m ? m[1] : "");
      const [title, sub] = (m ? m[2] : raw).split(/\s+[\u2014\u2013-]\s+/, 2);
      const day = published.slice(0, 10);
      return row(href, title, sub || null, category, day.replaceAll("-", "."), day);
    });
    $("#postList").replaceChildren(...items);
    return true;
  }

  Promise.allSettled([refreshPRs(), refreshPosts()]).then((results) => {
    if (results.some((r) => r.status === "fulfilled" && r.value)) {
      $$("[data-pr-asof]").forEach((n) => { n.textContent = today; });
    }
    const failed = results.filter((r) => r.status === "rejected").length;
    if (failed) status.textContent = "일부 기록을 새로 받지 못했습니다. 저장된 기록을 표시합니다.";
  });

  /* ------------------------------------------------------------------
     3D stack: desktop only, after load, once
  ------------------------------------------------------------------ */
  const wide = window.matchMedia("(min-width: 901px)").matches;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saveData = navigator.connection?.saveData === true;
  if (wide && !calm && !saveData) {
    const start = () => import("./scene.js").then((m) => m.mount(stack)).catch(() => {
      stack.classList.remove("is-3d");
    });
    const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(start, { timeout: 2000 }) : setTimeout(start, 300));
    if (document.readyState === "complete") idle();
    else window.addEventListener("load", idle, { once: true });
  }
})();
