// Shared Header Component (64px sticky, Lucide 1.75 stroke icons, theme toggle)
export function renderHeader(target, { active = "organiser", root = "./" } = {}) {
  if (!target) return;
  const sunIcon = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
  const moonIcon = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;

  target.innerHTML = `
    <header class="eg-header">
      <div class="eg-header-inner">
        <a class="eg-brand" href="${root}">
          <img src="${root}assets/img/logo.png" alt="EntryGo" width="28" height="28">
          <span>EntryGo</span>
        </a>
        <nav class="eg-nav" aria-label="Primary">
          <a class="eg-nav-link" href="${root}" ${active === "organiser" ? 'aria-current="page"' : ""}>Organiser</a>
          <a class="eg-nav-link" href="${root}gate/" ${active === "gate" ? 'aria-current="page"' : ""}>Gate Scanner</a>
          <a class="eg-nav-link" href="${root}p/" ${active === "pass" ? 'aria-current="page"' : ""}>My Pass</a>
        </nav>
        <div class="eg-header-actions">
          <button type="button" class="eg-icon-btn" id="egThemeToggle" aria-label="Toggle theme" title="Toggle light/dark theme">
            ${document.documentElement.getAttribute("data-theme") === "dark" ? sunIcon : moonIcon}
          </button>
        </div>
      </div>
    </header>
  `;

  const btn = target.querySelector("#egThemeToggle");
  btn?.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark" ||
      (!document.documentElement.hasAttribute("data-theme") && window.matchMedia("(prefers-color-scheme: dark)").matches);
    const next = isDark ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("entrygo_theme", next); } catch {}
    btn.innerHTML = next === "dark" ? sunIcon : moonIcon;
  });
}
