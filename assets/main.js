(() => {
  "use strict";

  /* ------------------------------------------------------------------
     Depth gauge: which layer of the stack the reader is in
  ------------------------------------------------------------------ */
  const gauge = document.getElementById("gauge");
  const nav = document.querySelector(".nav");
  const hero = document.getElementById("top");
  const fill = document.getElementById("gaugeFill");
  const links = Array.from(gauge.querySelectorAll("a"));
  const layers = links.map((a) => document.querySelector(a.getAttribute("href")));
  let queued = false;

  function updateGauge() {
    queued = false;
    const mid = window.scrollY + window.innerHeight / 2;
    const first = layers[0].offsetTop;
    const last = layers[layers.length - 1];
    const end = last.offsetTop + last.offsetHeight;
    gauge.classList.toggle("is-visible", mid >= first - window.innerHeight * 0.2 && mid <= end);
    nav.classList.toggle("is-solid", window.scrollY > hero.offsetHeight - 80);
    let active = -1;
    layers.forEach((el, i) => {
      if (mid >= el.offsetTop && mid < el.offsetTop + el.offsetHeight) active = i;
    });
    links.forEach((a, i) => a.classList.toggle("is-on", i === active));
    const p = Math.min(1, Math.max(0, (mid - first) / (end - first)));
    fill.style.height = `${p * 100}%`;
  }
  window.addEventListener("scroll", () => {
    if (!queued) { queued = true; requestAnimationFrame(updateGauge); }
  }, { passive: true });
  window.addEventListener("resize", updateGauge);
  updateGauge();

  /* ------------------------------------------------------------------
     Public repositories, live from GitHub
  ------------------------------------------------------------------ */
  const USER = "z3rotig4r";
  const list = document.getElementById("repoList");
  const CACHE_KEY = `repos:${USER}`;
  const month = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long" });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function render(repos) {
    if (!repos.length) {
      list.innerHTML = '<li class="repo-list__status">아직 공개한 저장소가 없습니다.</li>';
      return;
    }
    list.innerHTML = repos.map((r) => `
      <li>
        <a href="${esc(r.html_url)}" target="_blank" rel="noopener">
          <span class="repo__name">${esc(r.name)}</span>
          <span class="repo__desc">${r.description ? esc(r.description) : ""}</span>
          <span class="repo__meta">${r.language ? `<b>${esc(r.language)}</b>` : ""}<span>${month.format(new Date(r.pushed_at))} 수정</span></span>
        </a>
      </li>`).join("");
  }

  async function loadRepos() {
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (cached) return render(JSON.parse(cached));
    try {
      const res = await fetch(`https://api.github.com/users/${USER}/repos?per_page=100&sort=pushed`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const repos = (await res.json())
        .filter((r) => !r.fork && !r.archived)
        .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at))
        .slice(0, 6)
        .map(({ name, html_url, description, language, pushed_at }) => ({ name, html_url, description, language, pushed_at }));
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(repos));
      render(repos);
    } catch {
      list.innerHTML = '<li class="repo-list__status">GitHub에서 저장소 목록을 받지 못했습니다. 아래 버튼으로 GitHub에서 직접 확인하세요.</li>';
    }
  }
  loadRepos();
})();
