// Shared 4-Column Footer Component
export function renderFooter(target, { root = "./" } = {}) {
  if (!target) return;
  const year = new Date().getFullYear();
  target.innerHTML = `
    <footer class="eg-footer">
      <div class="eg-footer-grid">
        <div class="eg-footer-col">
          <a class="eg-brand" href="${root}" style="margin-bottom:8px">
            <img src="${root}assets/img/logo.png" alt="EntryGo" width="24" height="24">
            <span>EntryGo</span>
          </a>
          <p style="margin:8px 0 0;font-size:14px;color:var(--eg-text-2)">Fast, secure QR entry for every event.</p>
        </div>
        <div class="eg-footer-col">
          <h4>Product</h4>
          <ul>
            <li><a href="${root}">Organiser</a></li>
            <li><a href="${root}gate/">Gate Scanner</a></li>
            <li><a href="${root}p/">Pass View</a></li>
          </ul>
        </div>
        <div class="eg-footer-col">
          <h4>Support</h4>
          <ul>
            <li><a href="mailto:entrygo@shahdhairyah.in" class="eg-support-btn">Contact support</a></li>
            <li><a href="mailto:entrygo@shahdhairyah.in">entrygo@shahdhairyah.in</a></li>
          </ul>
        </div>
        <div class="eg-footer-col">
          <h4>Resources</h4>
          <ul>
            <li><a href="${root}sitemap.xml" target="_blank" rel="noopener">Sitemap</a></li>
            <li><a href="https://github.com/shahdhairyah/EntryGo" target="_blank" rel="noopener">GitHub</a></li>
          </ul>
        </div>
      </div>
      <div class="eg-footer-bottom">
        <span>&copy; ${year} EntryGo. Built by <a href="https://www.shahdhairyah.in/" target="_blank" rel="noopener">Shah Dhairya</a>.</span>
        <span class="eg-status-pill">
          <span class="eg-status-dot" aria-hidden="true"></span>
          <span>All systems operational</span>
        </span>
      </div>
    </footer>
  `;
}
