import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDb_vhwUibPrC9GnXt9zIiE_kQq0BQSCew',
  authDomain: 'uke-gov.firebaseapp.com',
  projectId: 'uke-gov',
  storageBucket: 'uke-gov.firebasestorage.app',
  messagingSenderId: '933965002530',
  appId: '1:933965002530:web:af0944d455973c232e977b'
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const db = getFirestore(app);

const SPARK_CACHE_PREFIX = 'uke_spark_cache_v1_';
const SPARK_CACHE_TTL_MS = 3 * 60 * 1000;

function readSparkCache(key) {
  try {
    const raw = sessionStorage.getItem(SPARK_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== 'number') return null;
    if ((Date.now() - parsed.ts) > SPARK_CACHE_TTL_MS) {
      sessionStorage.removeItem(SPARK_CACHE_PREFIX + key);
      return null;
    }
    return parsed.data;
  } catch (e) {
    return null;
  }
}

function writeSparkCache(key, data) {
  try {
    sessionStorage.setItem(SPARK_CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), data }));
  } catch (e) {
    // Ignoruj błędy sessionStorage
  }
}

function parseValidTimestamp(rawValue) {
  if (!rawValue) return null;
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return rawValue > 0 ? rawValue : null;
  }
  if (typeof rawValue === 'object' && typeof rawValue.toDate === 'function') {
    const d = rawValue.toDate();
    const ts = d instanceof Date ? d.getTime() : NaN;
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  }
  if (rawValue instanceof Date) {
    const ts = rawValue.getTime();
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  }
  const str = String(rawValue).trim();
  if (!str) return null;

  const plMatch = str.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:,?\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (plMatch) {
    const dt = new Date(
      Number(plMatch[3]),
      Number(plMatch[2]) - 1,
      Number(plMatch[1]),
      Number(plMatch[4] || 0),
      Number(plMatch[5] || 0),
      Number(plMatch[6] || 0)
    );
    const ts = dt.getTime();
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  }

  const parsed = Date.parse(str);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function formatPlDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const rrrr = d.getFullYear();
  return `${dd}.${mm}.${rrrr} r.`;
}

function formatDateTimePl(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function isAnnouncementExpired(ann, nowMs = Date.now()) {
  if (!ann || ann.persistent !== false) return false;
  const expTs = parseValidTimestamp(ann.expiresAt);
  if (!expTs) return false;
  return nowMs >= expTs;
}

function getAnnouncementPriorityBadge(priority) {
  const p = String(priority || 'info').toLowerCase();
  if (p === 'urgent') return '<span class="ann-public-badge ann-public-urgent">Pilny</span>';
  if (p === 'warning') return '<span class="ann-public-badge ann-public-warning">Ważny</span>';
  return '<span class="ann-public-badge ann-public-info">Informacyjny</span>';
}

const NUMBERING_TABLE_DEFINITIONS = [
  {
    id: 'pstn',
    category: 'Stacjonarne publiczne sieci telekomunikacyjne',
    title: 'Tablica Zagospodarowania Numeracji abonenckiej dla stacjonarnej publicznej sieci telekomunikacyjnej PSTN'
  },
  {
    id: 'plmn',
    category: 'Ruchome (komórkowe) publiczne sieci telekomunikacyjne',
    title: 'Tablica Zagospodarowania Numeracji abonenckiej dla ruchomej publicznej sieci telekomunikacyjnej PLMN'
  },
  {
    id: 'mnc',
    category: 'Ruchome (komórkowe) publiczne sieci telekomunikacyjne',
    title: 'Tablica Zagospodarowania kodów sieci ruchomej MNC'
  },
  {
    id: 'ndsi',
    category: 'Sieci teleinformatyczne (Internet)',
    title: 'Tablica Zagospodarowania Numeracji dostępu do sieci teleinformatycznych NDSI'
  },
  {
    id: 'aus',
    category: 'Numery abonenckich usług specjalnych (AUS)',
    title: 'Tablica Zagospodarowania Numeracji abonenckich usług specjalnych AUS (5D)'
  },
  {
    id: 'hesc',
    category: 'Numeracja abonenckich usług specjalnych oraz zharmonizowanych usług o walorze społecznym',
    title: 'Tablice numeracji HESC z zakresu 116 i 118'
  },
  {
    id: 'in',
    category: 'Sieci inteligentne (70, 80)',
    title: 'Tablica Zagospodarowania Numeracji dostępu do usług sieci inteligentnych IN'
  },
  {
    id: 'nds',
    category: 'Sieci operatorów usług międzystrefowych i międzynarodowych oraz połączeń z sieci stacjonarnej do sieci komórkowej',
    title: 'Tablica Zagospodarowania Numeracji dostępu do sieci NDS'
  },
  {
    id: 'ispc',
    category: 'Sieci operatorów usług międzystrefowych i międzynarodowych oraz połączeń z sieci stacjonarnej do sieci komórkowej',
    title: 'Tablica Zagospodarowania Numeracji Międzynarodowych Punktów Sygnalizacyjnych ISPC'
  },
  {
    id: 'nspc',
    category: 'Sieci operatorów usług międzystrefowych i międzynarodowych oraz połączeń z sieci stacjonarnej do sieci komórkowej',
    title: 'Tablica Zagospodarowania Numeracji Krajowych Punktów Sygnalizacyjnych NSPC'
  },
  {
    id: 'voip',
    category: 'Usługi wykorzystujące technologię IP',
    title: 'Tablica Zagospodarowania Numeracji niegeograficznej (o wyróżniku sieci WST AB=39) dla świadczenia usług telefonii wykorzystującej pakietową transmisję danych w technologii IP (VoIP)'
  },
  {
    id: 'nrnp',
    category: 'Numery rutingowe',
    title: 'Tablica Zagospodarowania numerów rutingowych NR NP'
  },
  {
    id: 'm2m',
    category: 'Ruchome (komórkowe) publiczne sieci telekomunikacyjne',
    title: 'Tablica Zagospodarowania Numeracji maszyna - maszyna'
  },
  {
    id: 'orvc',
    category: 'Wykaz numerów',
    title: 'Wykaz numerów przeznaczonych wyłącznie do odbierania połączeń głosowych'
  }
];

const FALLBACK_PREFIX_RULES = [
  { operator: 'Polkomtel Sp. z o.o. (RPT: 3)', type: 'Sieć ruchoma (GSM/LTE/5G)', prefixes: ['601', '603', '605', '607', '609', '661', '663', '665', '667', '669', '691', '693', '695', '697', '721', '723', '725', '727', '781', '783', '785', '883', '885', '887'] },
  { operator: 'Orange Polska S.A. (RPT: 1)', type: 'Sieć ruchoma', prefixes: ['500', '501', '502', '503', '504', '505', '506', '507', '508', '509', '510', '511', '512', '513', '514', '515', '516', '517', '518', '519', '600', '602', '604', '606', '608', '780', '782', '784', '786', '787', '788', '789'] },
  { operator: 'T-Mobile Polska S.A. (RPT: 2)', type: 'Sieć ruchoma', prefixes: ['602', '604', '606', '608', '451', '452', '453', '690', '692', '694', '696', '698', '880', '881', '882', '884', '886', '888', '889'] },
  { operator: 'P4 Sp. z o.o. (RPT: 4)', type: 'Sieć ruchoma', prefixes: ['530', '531', '532', '533', '534', '535', '536', '537', '538', '539', '570', '571', '572', '573', '574', '575', '576', '577', '578', '579', '790', '791', '792', '793', '794', '795', '796', '797', '798', '799'] },
  { operator: 'Netia S.A. (RPT: 22)', type: 'Sieć stacjonarna (strefa numeracyjna)', prefixes: ['22', '12', '32', '61', '71', '58', '91', '42', '85', '52', '81', '17'] },
  { operator: 'Premium Mobile Sp. z o.o. (RPT: 11264)', type: 'Operator wirtualny (MVNO)', prefixes: ['730', '731', '732', '733', '734', '735', '736', '737', '739'] },
  { operator: 'Vectra S.A. (RPT: 214)', type: 'Sieć stacjonarna / MVNO', prefixes: ['58', '22', '32', '728', '729'] }
];

document.addEventListener('DOMContentLoaded', () => {
  const yearEl = document.getElementById('currentYear');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // ================= COOKIES =================
  const COOKIE_STORAGE_KEY = 'uke_cookie_consent_v1';
  const cookieBanner = document.getElementById('cookieBanner');
  const cookieDetails = document.getElementById('cookieDetails');
  const cookieAnalytics = document.getElementById('cookieAnalytics');
  const saveCustomBtn = document.getElementById('saveCustomBtn');

  function initCookieBanner() {
    const savedConsent = localStorage.getItem(COOKIE_STORAGE_KEY);
    if (!savedConsent) {
      cookieBanner.classList.add('visible');
    } else {
      try {
        cookieAnalytics.checked = Boolean(JSON.parse(savedConsent).analytics);
      } catch (e) {
        cookieBanner.classList.add('visible');
      }
    }
  }

  function saveCookies(mode) {
    let analytics = false;
    if (mode === 'all') {
      analytics = true;
      cookieAnalytics.checked = true;
    } else if (mode === 'custom') {
      analytics = cookieAnalytics.checked;
    } else {
      cookieAnalytics.checked = false;
    }
    localStorage.setItem(COOKIE_STORAGE_KEY, JSON.stringify({ essential: true, analytics, timestamp: new Date().toISOString() }));
    cookieBanner.classList.remove('visible');
  }

  document.getElementById('cookieAcceptAllBtn').addEventListener('click', () => saveCookies('all'));
  document.getElementById('cookieEssentialBtn').addEventListener('click', () => saveCookies('essential'));
  saveCustomBtn.addEventListener('click', () => saveCookies('custom'));
  document.getElementById('cookieDetailsToggleBtn').addEventListener('click', () => {
    const isOpen = cookieDetails.classList.toggle('open');
    saveCustomBtn.style.display = isOpen ? 'inline-block' : 'none';
  });
  document.getElementById('openCookieBtn').addEventListener('click', () => cookieBanner.classList.add('visible'));
  initCookieBanner();

  // ================= NAWIGACJA WIDOKÓW =================
  const viewProvider = document.getElementById('viewProvider');
  const viewNumberingTable = document.getElementById('viewNumberingTable');
  const viewAnnouncements = document.getElementById('viewAnnouncements');
  const navProviderLink = document.getElementById('navProviderLink');
  const navNumberingTableLink = document.getElementById('navNumberingTableLink');
  const navAnnouncementsLink = document.getElementById('navAnnouncementsLink');
  const toggleProviderSubmenuBtn = document.getElementById('toggleProviderSubmenuBtn');
  const providerSubmenu = document.getElementById('providerSubmenu');

  if (toggleProviderSubmenuBtn && providerSubmenu) {
    toggleProviderSubmenuBtn.addEventListener('click', () => {
      const isOpen = providerSubmenu.classList.toggle('open');
      toggleProviderSubmenuBtn.classList.toggle('expanded', isOpen);
      toggleProviderSubmenuBtn.setAttribute('aria-expanded', String(isOpen));
      toggleProviderSubmenuBtn.innerHTML = isOpen ? '&#9662;' : '&#9656;';
    });
  }

  let loadedNumberingTables = null;
  let loadedAnnouncementsList = null;

  function showMainView(viewName, updateHash = true) {
    const isTable = viewName === 'numbering-table';
    const isAnnouncements = viewName === 'announcements';
    const isProvider = !isTable && !isAnnouncements;

    viewProvider.style.display = isProvider ? 'block' : 'none';
    viewNumberingTable.style.display = isTable ? 'block' : 'none';
    viewAnnouncements.style.display = isAnnouncements ? 'block' : 'none';

    navProviderLink.classList.toggle('active', isProvider);
    navNumberingTableLink.classList.toggle('active', isTable);
    if (navAnnouncementsLink) {
      navAnnouncementsLink.classList.toggle('active', isAnnouncements);
    }

    if (isProvider) {
      navProviderLink.setAttribute('aria-current', 'page');
      navNumberingTableLink.removeAttribute('aria-current');
      navAnnouncementsLink?.removeAttribute('aria-current');
      document.title = 'Dostawca usług - Urząd Komunikacji Elektronicznej';
      if (updateHash && window.location.hash !== '#dostawca-uslug') {
        history.replaceState(null, '', '#dostawca-uslug');
      }
    } else if (isTable) {
      navNumberingTableLink.setAttribute('aria-current', 'page');
      navProviderLink.removeAttribute('aria-current');
      navAnnouncementsLink?.removeAttribute('aria-current');
      document.title = 'Tablica numeracji - Urząd Komunikacji Elektronicznej';
      if (updateHash && window.location.hash !== '#tablica-numeracji') {
        history.replaceState(null, '', '#tablica-numeracji');
      }
      if (!loadedNumberingTables) {
        loadAndRenderNumberingTables(false);
      }
    } else if (isAnnouncements) {
      navAnnouncementsLink?.setAttribute('aria-current', 'page');
      navProviderLink.removeAttribute('aria-current');
      navNumberingTableLink.removeAttribute('aria-current');
      document.title = 'Komunikaty - Urząd Komunikacji Elektronicznej';
      if (updateHash && window.location.hash !== '#komunikaty') {
        history.replaceState(null, '', '#komunikaty');
      }
      loadAndRenderPublicAnnouncements(false);
    }
  }

  navProviderLink.addEventListener('click', (e) => {
    e.preventDefault();
    showMainView('provider', true);
  });

  navNumberingTableLink.addEventListener('click', (e) => {
    e.preventDefault();
    showMainView('numbering-table', true);
  });

  if (navAnnouncementsLink) {
    navAnnouncementsLink.addEventListener('click', (e) => {
      e.preventDefault();
      showMainView('announcements', true);
    });
  }

  window.goToAnnouncements = function goToAnnouncements(event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    showMainView('announcements', true);
  };

  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#tablica-numeracji') {
      showMainView('numbering-table', false);
    } else if (window.location.hash === '#komunikaty') {
      showMainView('announcements', false);
    } else {
      showMainView('provider', false);
    }
  });

  // ================= KOMUNIKATY PUBLICZNE =================
  const publicAnnouncementsContainer = document.getElementById('publicAnnouncementsContainer');
  const announcementsMetaText = document.getElementById('announcementsMetaText');
  const refreshPublicAnnouncementsBtn = document.getElementById('refreshPublicAnnouncementsBtn');

  function renderPublicAnnouncements(list) {
    if (!publicAnnouncementsContainer) return;
    const nowMs = Date.now();
    const activeList = (list || []).filter((ann) => !isAnnouncementExpired(ann, nowMs));

    if (announcementsMetaText) {
      announcementsMetaText.textContent = `Aktywnych komunikatów: ${activeList.length} · Stan na: ${formatDateTimePl(nowMs)}`;
    }

    if (activeList.length === 0) {
      publicAnnouncementsContainer.innerHTML = '<div class="contact-empty-state">Obecnie brak aktywnych komunikatów.</div>';
      return;
    }

    publicAnnouncementsContainer.innerHTML = '';
    activeList.forEach((ann) => {
      const createdTs = parseValidTimestamp(ann.createdAt);
      const expTs = parseValidTimestamp(ann.expiresAt);
      const authorStr = String(ann.authorName || ann.createdBy || '').trim();
      const expiryInfo = (ann.persistent !== false || !expTs)
        ? 'Bezterminowy'
        : `Ważny do: ${formatDateTimePl(expTs)}`;

      const card = document.createElement('article');
      card.className = 'ann-public-card';
      card.innerHTML = `
        <div class="ann-public-header">
          <h2 class="ann-public-title">${escapeHtml(ann.title || 'Komunikat')}</h2>
          ${getAnnouncementPriorityBadge(ann.priority)}
        </div>
        <div class="ann-public-body">${escapeHtml(ann.content || '')}</div>
        <div class="ann-public-footer">
          <span>${createdTs ? `Opublikowano: ${escapeHtml(formatDateTimePl(createdTs))}` : 'Komunikat UKE'}${authorStr ? ` · autor: ${escapeHtml(authorStr)}` : ''}</span>
          <span>${escapeHtml(expiryInfo)}</span>
        </div>
      `;
      publicAnnouncementsContainer.appendChild(card);
    });
  }

  async function loadAndRenderPublicAnnouncements(forceRefresh = false) {
    if (!publicAnnouncementsContainer) return;

    if (!forceRefresh) {
      const cached = readSparkCache('public_announcements');
      if (Array.isArray(cached)) {
        loadedAnnouncementsList = cached;
        renderPublicAnnouncements(cached);
        return;
      }
    }

    if (announcementsMetaText) {
      announcementsMetaText.textContent = 'Pobieranie komunikatów z bazy danych...';
    }

    try {
      const snap = await getDocs(collection(db, 'announcements'));
      const list = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...(d.data() || {}) });
      });
      list.sort((a, b) => (parseValidTimestamp(b.createdAt) || 0) - (parseValidTimestamp(a.createdAt) || 0));
      loadedAnnouncementsList = list;
      writeSparkCache('public_announcements', list);
      renderPublicAnnouncements(list);
    } catch (err) {
      if (announcementsMetaText) {
        announcementsMetaText.textContent = 'Błąd pobierania komunikatów.';
      }
      publicAnnouncementsContainer.innerHTML = `<div class="contact-error-state">Nie udało się pobrać komunikatów: ${escapeHtml(err.message || err)}</div>`;
    }
  }

  if (refreshPublicAnnouncementsBtn) {
    refreshPublicAnnouncementsBtn.addEventListener('click', () => {
      loadAndRenderPublicAnnouncements(true);
    });
  }

  setInterval(() => {
    if (viewAnnouncements && viewAnnouncements.style.display !== 'none' && Array.isArray(loadedAnnouncementsList)) {
      renderPublicAnnouncements(loadedAnnouncementsList);
    }
  }, 15000);

  // ================= TABLICA NUMERACJI =================
  const ntGlobalFilterInput = document.getElementById('ntGlobalFilterInput');
  const ntExpandAllBtn = document.getElementById('ntExpandAllBtn');
  const ntCollapseAllBtn = document.getElementById('ntCollapseAllBtn');
  const ntRefreshBtn = document.getElementById('ntRefreshBtn');
  const ntLoadingNote = document.getElementById('ntLoadingNote');
  const numberingTablesContainer = document.getElementById('numberingTablesContainer');

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
  }

  async function fetchAllNumberingTablesData() {
    const [metaSnap, dataSnap] = await Promise.all([
      getDocs(collection(db, 'numberingTablesMeta')),
      getDocs(collection(db, 'numberingTablesData'))
    ]);

    const metaMap = {};
    metaSnap.forEach((d) => {
      metaMap[d.id] = d.data();
    });

    const rowsByTableId = {};
    const colsByTableId = {};
    const chunksByTableId = {};

    dataSnap.forEach((d) => {
      const docData = d.data() || {};
      const tId = docData.tableId;
      if (!tId) return;
      if (!chunksByTableId[tId]) chunksByTableId[tId] = [];
      chunksByTableId[tId].push({
        chunkIndex: Number(docData.chunkIndex || 0),
        columns: Array.isArray(docData.columns) ? docData.columns : [],
        rows: Array.isArray(docData.rows) ? docData.rows : []
      });
    });

    Object.keys(chunksByTableId).forEach((tId) => {
      chunksByTableId[tId].sort((a, b) => a.chunkIndex - b.chunkIndex);
      const mergedRows = [];
      let mergedCols = [];
      chunksByTableId[tId].forEach((ch) => {
        if (ch.columns.length > mergedCols.length) mergedCols = ch.columns;
        mergedRows.push(...ch.rows);
      });
      rowsByTableId[tId] = mergedRows;
      colsByTableId[tId] = mergedCols;
    });

    return NUMBERING_TABLE_DEFINITIONS.map((def) => {
      const meta = metaMap[def.id] || {};
      const rows = rowsByTableId[def.id] || [];
      const columns = (colsByTableId[def.id] && colsByTableId[def.id].length > 0)
        ? colsByTableId[def.id]
        : (Array.isArray(meta.columns) ? meta.columns : []);
      return {
        ...def,
        rows,
        columns,
        lastFileName: meta.lastFileName || '',
        updatedAt: meta.updatedAt || ''
      };
    });
  }

  function renderNumberingTables(tablesList, filterText = '') {
    const query = (filterText || '').trim().toLowerCase();
    numberingTablesContainer.innerHTML = '';

    let totalMatchingRows = 0;
    let totalAllRows = 0;

    const groupedByCategory = new Map();
    tablesList.forEach((t) => {
      totalAllRows += t.rows.length;
      const filteredRows = !query
        ? t.rows
        : t.rows.filter((r) => {
          const titleMatch = t.title.toLowerCase().includes(query) || t.category.toLowerCase().includes(query);
          if (titleMatch) return true;
          return Object.values(r).some((val) => String(val ?? '').toLowerCase().includes(query));
        });

      totalMatchingRows += filteredRows.length;

      if (!groupedByCategory.has(t.category)) {
        groupedByCategory.set(t.category, []);
      }
      groupedByCategory.get(t.category).push({
        ...t,
        filteredRows
      });
    });

    const shouldAutoExpand = Boolean(query) && totalMatchingRows > 0 && totalMatchingRows <= 400;

    groupedByCategory.forEach((categoryTables, categoryName) => {
      const catSection = document.createElement('section');
      catSection.className = 'nt-category-group';

      const catHeading = document.createElement('h2');
      catHeading.className = 'nt-category-heading';
      catHeading.textContent = categoryName;
      catSection.appendChild(catHeading);

      categoryTables.forEach((tbl) => {
        const card = document.createElement('div');
        card.className = 'nt-accordion-card' + (shouldAutoExpand ? ' open' : '');

        const headerBtn = document.createElement('button');
        headerBtn.type = 'button';
        headerBtn.className = 'nt-accordion-header';
        headerBtn.setAttribute('aria-expanded', String(shouldAutoExpand));

        const countLabel = query
          ? `${tbl.filteredRows.length} / ${tbl.rows.length} rekordów`
          : `${tbl.rows.length} rekordów`;

        headerBtn.innerHTML = `
          <span class="nt-accordion-title">${escapeHtml(tbl.title)}</span>
          <span class="nt-accordion-meta">
            <span class="prefix-count-badge">${escapeHtml(countLabel)}</span>
            <span class="nt-chevron">${shouldAutoExpand ? '&#9652;' : '&#9662;'}</span>
          </span>
        `;

        const bodyDiv = document.createElement('div');
        bodyDiv.className = 'nt-accordion-body';

        if (tbl.filteredRows.length === 0) {
          bodyDiv.innerHTML = tbl.rows.length === 0
            ? '<div class="nt-empty-table">Brak zaimportowanych danych dla tej tablicy. Zaimportuj plik XML w panelu dewelopera (zakładka „Tablice danych”).</div>'
            : '<div class="nt-empty-table">Brak rekordów pasujących do wpisanego filtra w tej tablicy.</div>';
        } else {
          const cols = (tbl.columns && tbl.columns.length > 0)
            ? tbl.columns
            : Object.keys(tbl.filteredRows[0] || {});

          const maxPreview = 500;
          const displayRows = tbl.filteredRows.slice(0, maxPreview);

          const thHtml = cols.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
          const trHtml = displayRows.map((row) => {
            const tds = cols.map((c) => `<td>${escapeHtml(row[c] ?? '—')}</td>`).join('');
            return `<tr>${tds}</tr>`;
          }).join('');

          const limitNote = tbl.filteredRows.length > maxPreview
            ? `<div class="nt-limit-note">Wyświetlono pierwsze ${maxPreview} z ${tbl.filteredRows.length} pasujących rekordów. Zawęź wyszukiwanie, aby zobaczyć konkretny wpis.</div>`
            : '';

          bodyDiv.innerHTML = `
            <div class="table-responsive">
              <table class="data-table nt-data-table">
                <thead><tr>${thHtml}</tr></thead>
                <tbody>${trHtml}</tbody>
              </table>
            </div>
            ${limitNote}
          `;
        }

        headerBtn.addEventListener('click', () => {
          const isOpen = card.classList.toggle('open');
          headerBtn.setAttribute('aria-expanded', String(isOpen));
          const chev = headerBtn.querySelector('.nt-chevron');
          if (chev) chev.innerHTML = isOpen ? '&#9652;' : '&#9662;';
        });

        card.appendChild(headerBtn);
        card.appendChild(bodyDiv);
        catSection.appendChild(card);
      });

      numberingTablesContainer.appendChild(catSection);
    });

    if (query) {
      ntLoadingNote.innerHTML = `Wynik filtrowania dla „<strong>${escapeHtml(filterText.trim())}</strong>”: <strong>${totalMatchingRows}</strong> rekordów (łącznie we wszystkich tablicach: ${totalAllRows}).`;
    } else {
      ntLoadingNote.innerHTML = `Załadowano <strong>${NUMBERING_TABLE_DEFINITIONS.length}</strong> tablic numeracji (łącznie rekordów w bazie: <strong>${totalAllRows}</strong>). Kliknij wybraną tablicę, aby rozwinąć jej zawartość.`;
    }
  }

  async function loadAndRenderNumberingTables(forceRefresh = false) {
    if (!forceRefresh) {
      const cached = readSparkCache('numbering_tables_all');
      if (Array.isArray(cached)) {
        loadedNumberingTables = cached;
        renderNumberingTables(loadedNumberingTables, ntGlobalFilterInput.value);
        return;
      }
    }

    ntLoadingNote.textContent = 'Ładowanie tablic numeracji z bazy danych...';
    try {
      loadedNumberingTables = await fetchAllNumberingTablesData();
      writeSparkCache('numbering_tables_all', loadedNumberingTables);
      renderNumberingTables(loadedNumberingTables, ntGlobalFilterInput.value);
    } catch (err) {
      ntLoadingNote.innerHTML = `<span class="result-error">Błąd ładowania tablic numeracji: ${escapeHtml(err.message || err)}</span>`;
    }
  }

  ntGlobalFilterInput.addEventListener('input', () => {
    if (!loadedNumberingTables) {
      loadAndRenderNumberingTables(false);
      return;
    }
    renderNumberingTables(loadedNumberingTables, ntGlobalFilterInput.value);
  });

  ntExpandAllBtn.addEventListener('click', () => {
    numberingTablesContainer.querySelectorAll('.nt-accordion-card').forEach((card) => {
      card.classList.add('open');
      const btn = card.querySelector('.nt-accordion-header');
      const chev = card.querySelector('.nt-chevron');
      if (btn) btn.setAttribute('aria-expanded', 'true');
      if (chev) chev.innerHTML = '&#9652;';
    });
  });

  ntCollapseAllBtn.addEventListener('click', () => {
    numberingTablesContainer.querySelectorAll('.nt-accordion-card').forEach((card) => {
      card.classList.remove('open');
      const btn = card.querySelector('.nt-accordion-header');
      const chev = card.querySelector('.nt-chevron');
      if (btn) btn.setAttribute('aria-expanded', 'false');
      if (chev) chev.innerHTML = '&#9662;';
    });
  });

  ntRefreshBtn.addEventListener('click', () => {
    loadAndRenderNumberingTables(true);
  });

  if (window.location.hash === '#tablica-numeracji') {
    showMainView('numbering-table', false);
  } else if (window.location.hash === '#komunikaty') {
    showMainView('announcements', false);
  } else {
    showMainView('provider', false);
  }

  // ================= WYSZUKIWARKA DOSTAWCY USŁUG =================
  const HISTORY_STORAGE_KEY = 'uke_recent_searches_v1';
  const MAX_HISTORY_ITEMS = 8;

  const searchForm = document.getElementById('searchForm');
  const phoneInput = document.getElementById('phoneInput');
  const clearInputBtn = document.getElementById('clearInputBtn');
  const resultBox = document.getElementById('resultBox');
  const resultMeta = document.getElementById('resultMeta');
  const copyResultBtn = document.getElementById('copyResultBtn');
  const copyBtnText = document.getElementById('copyBtnText');
  const portabilityAlert = document.getElementById('portabilityAlert');
  const historyPanel = document.getElementById('historyPanel');
  const historyList = document.getElementById('historyList');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');
  const dbDateEl = document.getElementById('dbDate');

  let cachedPlanRules = null;

  async function hydrateLatestDbDate() {
    if (!dbDateEl) return;

    const cachedDate = readSparkCache('latest_db_date');
    if (cachedDate) {
      dbDateEl.textContent = cachedDate;
      return;
    }

    let latestTs = 0;
    const consider = (rawVal) => {
      const ts = parseValidTimestamp(rawVal);
      if (ts && ts > latestTs) {
        latestTs = ts;
      }
    };

    try {
      const [planFilesSnap, nrnpImportsSnap] = await Promise.all([
        getDocs(collection(db, 'numberingPlanFiles')),
        getDocs(collection(db, 'nrnp_imports'))
      ]);

      planFilesSnap.forEach((d) => {
        const data = d.data() || {};
        consider(data.headerDate);
        consider(data.uploadedAt);
      });

      nrnpImportsSnap.forEach((d) => {
        const data = d.data() || {};
        consider(data.headerDate);
        consider(data.importedAt);
      });

      if (latestTs > 0) {
        const formatted = formatPlDate(latestTs);
        dbDateEl.textContent = formatted;
        writeSparkCache('latest_db_date', formatted);
      }
    } catch (e) {
      // Pozostaw domyślną datę z HTML w razie błędu połączenia
    }
  }

  hydrateLatestDbDate();

  function normalizePhone(raw) {
    let cleaned = (raw || '').trim().replace(/[\s\-().]/g, '');
    if (cleaned.startsWith('+48')) cleaned = cleaned.slice(3);
    else if (cleaned.startsWith('0048')) cleaned = cleaned.slice(4);
    return cleaned;
  }

  function isValidNrnpCode(val) {
    return /^\d{4,12}$/.test(val);
  }

  async function fetchNumberingPlanRules(forceRefresh = false) {
    if (!forceRefresh && Array.isArray(cachedPlanRules)) {
      return cachedPlanRules;
    }

    if (!forceRefresh) {
      const cached = readSparkCache('numbering_plan_rules');
      if (Array.isArray(cached) && cached.length > 0) {
        cachedPlanRules = cached;
        return cachedPlanRules;
      }
    }

    try {
      const snap = await getDocs(collection(db, 'numberingPlan'));
      const rules = [];
      snap.forEach((d) => {
        const data = d.data();
        if (data && data.operator && Array.isArray(data.prefixes) && data.prefixes.length > 0) {
          rules.push({
            operator: String(data.operator).trim(),
            type: String(data.type || 'Sieć ruchoma').trim(),
            prefixes: data.prefixes.map((p) => String(p).trim()).filter(Boolean)
          });
        }
      });
      if (rules.length > 0) {
        cachedPlanRules = rules;
        writeSparkCache('numbering_plan_rules', rules);
        return rules;
      }
    } catch (e) {
      // Fallback do wbudowanego planu numeracji
    }
    cachedPlanRules = FALLBACK_PREFIX_RULES;
    return cachedPlanRules;
  }

  function lookupByNumberingPlan(normalizedNumber, rules) {
    let bestMatch = null;
    for (const entry of rules) {
      for (const prefix of entry.prefixes) {
        if (normalizedNumber.startsWith(prefix)) {
          if (!bestMatch || prefix.length > bestMatch.prefix.length) {
            bestMatch = {
              operator: entry.operator,
              type: entry.type,
              prefix
            };
          }
        }
      }
    }
    return bestMatch;
  }

  function updateClearButtonVisibility() {
    clearInputBtn.style.display = phoneInput.value.length > 0 ? 'flex' : 'none';
  }

  function resetCopyButton() {
    copyResultBtn.classList.remove('copied');
    copyBtnText.textContent = 'Kopiuj wynik';
  }

  function getPlainResultText() {
    return (resultBox.innerText || resultBox.textContent || '').trim();
  }

  function updateCopyButtonVisibility() {
    const hasText = getPlainResultText().length > 0;
    const isError = resultBox.querySelector('.result-error') !== null;
    copyResultBtn.style.display = hasText && !isError ? 'inline-flex' : 'none';
  }

  function setResultHtml(html, showAlert = false) {
    resultBox.innerHTML = html;
    portabilityAlert.classList.toggle('visible', showAlert);
    resetCopyButton();
    updateCopyButtonVisibility();
  }

  function readHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeHistory(items) {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)));
  }

  function renderHistory() {
    const items = readHistory();
    historyList.innerHTML = '';

    if (items.length === 0) {
      historyPanel.classList.remove('visible');
      return;
    }

    historyPanel.classList.add('visible');
    items.forEach((entry) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-chip';
      btn.title = `Sprawdź ponownie: ${entry.number} (${entry.operator})`;
      btn.innerHTML = `
        <span class="history-chip-number">${escapeHtml(entry.number)}</span>
        <span class="history-chip-operator">${escapeHtml(entry.operator)}</span>
      `;
      btn.addEventListener('click', () => {
        phoneInput.value = entry.number;
        updateClearButtonVisibility();
        performLookup(entry.number, { recordHistory: false });
      });
      li.appendChild(btn);
      historyList.appendChild(li);
    });
  }

  function pushHistory(number, operator) {
    const items = readHistory().filter((item) => item.number !== number);
    items.unshift({ number, operator, checkedAt: new Date().toISOString() });
    writeHistory(items);
    renderHistory();
  }

  async function lookupPhoneNumber(normalized) {
    const cachedPhone = readSparkCache(`phone_${normalized}`);
    if (cachedPhone) {
      return {
        source: 'db',
        operator: cachedPhone.operator,
        type: cachedPhone.type || 'Sieć ruchoma'
      };
    }

    try {
      const phoneSnap = await getDoc(doc(db, 'phoneNumbers', normalized));
      if (phoneSnap.exists()) {
        const data = phoneSnap.data();
        writeSparkCache(`phone_${normalized}`, data);
        return {
          source: 'db',
          operator: data.operator,
          type: data.type || 'Sieć ruchoma'
        };
      }
    } catch (err) {
      // W razie błędu odczytu pojedynczego dokumentu przejdź do planu numeracji
    }

    const planRules = await fetchNumberingPlanRules(false);
    const planMatch = lookupByNumberingPlan(normalized, planRules);
    if (planMatch) {
      return {
        source: 'plan',
        operator: planMatch.operator,
        type: planMatch.type,
        prefix: planMatch.prefix
      };
    }

    return null;
  }

  async function lookupNrnpCode(code) {
    const snap = await getDoc(doc(db, 'nrnp_numbers', code));
    if (!snap.exists()) return null;
    return snap.data();
  }

  async function performLookup(rawValue, options = { recordHistory: true }) {
    const cleaned = normalizePhone(rawValue);
    resultMeta.textContent = '';

    if (!cleaned) {
      setResultHtml('<span class="result-error">Wprowadź 9-cyfrowy numer telefonu lub kod NRNP.</span>', false);
      return;
    }

    if (!/^\d+$/.test(cleaned)) {
      setResultHtml('<span class="result-error">Numer telefonu lub kod NRNP może składać się wyłącznie z cyfr.</span>', false);
      return;
    }

    if (/^\d{9}$/.test(cleaned)) {
      setResultHtml('<span class="result-info">Wyszukiwanie dostawcy usług w bazie danych...</span>', false);
      try {
        const match = await lookupPhoneNumber(cleaned);
        if (match) {
          const sourceNote = match.source === 'db'
            ? 'Źródło: baza numerów PLI CBD (wpis bezpośredni)'
            : `Źródło: plan numeracji (dopasowany prefiks: ${match.prefix})`;

          setResultHtml(
            `Dla numeru <strong>${escapeHtml(cleaned)}</strong> aktualny dostawca usług to: <strong>${escapeHtml(match.operator)}</strong> <span class="result-type">(${escapeHtml(match.type)})</span>`,
            true
          );
          resultMeta.textContent = `${sourceNote} · Stan na dzień: ${dbDateEl ? dbDateEl.textContent : '30.11.2026 r.'}`;
          if (options.recordHistory) {
            pushHistory(cleaned, match.operator);
          }
        } else {
          setResultHtml(
            `Dla numeru <strong>${escapeHtml(cleaned)}</strong> nie znaleziono przypisanego dostawcy usług w bazie danych ani w planie numeracji.`,
            false
          );
        }
      } catch (err) {
        setResultHtml(`<span class="result-error">Błąd połączenia z bazą danych: ${escapeHtml(err.message || err)}</span>`, false);
      }
      return;
    }

    if (isValidNrnpCode(cleaned)) {
      setResultHtml('<span class="result-info">Wyszukiwanie numeru rutingowego NRNP w bazie danych...</span>', false);
      try {
        const nrnp = await lookupNrnpCode(cleaned);
        if (nrnp) {
          const providerName = nrnp.provider?.name || 'Nie podano operatora';
          const providerId = nrnp.provider?.id ? ` (RPT: ${nrnp.provider.id})` : '';
          const zoneName = nrnp.zone?.name || '';
          const zoneSymbol = nrnp.zone?.symbol ? ` [${nrnp.zone.symbol}]` : '';
          const routingType = nrnp.routingTypeName || '';
          const area = nrnp.area || '';

          const detailsParts = [];
          if (routingType) detailsParts.push(`Rodzaj: ${routingType}`);
          if (zoneName || zoneSymbol) detailsParts.push(`Strefa: ${zoneName}${zoneSymbol}`);
          if (area) detailsParts.push(`Obszar: ${area}`);
          if (nrnp.modifyDate) detailsParts.push(`Modyfikacja: ${nrnp.modifyDate}`);

          setResultHtml(
            `Kod NRNP <strong>${escapeHtml(nrnp.routingNumber)}</strong> – operator: <strong>${escapeHtml(providerName)}${escapeHtml(providerId)}</strong>${detailsParts.length ? `<div class="result-nrnp-details">${escapeHtml(detailsParts.join(' · '))}</div>` : ''}`,
            false
          );
          resultMeta.textContent = `Źródło: baza numerów rutingowych NRNP · Plik: ${nrnp.sourceFile || 'NRNP.xml'}`;
          if (options.recordHistory) {
            pushHistory(cleaned, `${providerName}${providerId}`);
          }
        } else {
          setResultHtml(
            `Dla kodu NRNP <strong>${escapeHtml(cleaned)}</strong> nie znaleziono wpisu w bazie numerów rutingowych.`,
            false
          );
        }
      } catch (err) {
        setResultHtml(`<span class="result-error">Błąd wyszukiwania kodu NRNP: ${escapeHtml(err.message || err)}</span>`, false);
      }
      return;
    }

    setResultHtml('<span class="result-error">Wprowadź poprawny 9-cyfrowy numer telefonu lub kod NRNP.</span>', false);
  }

  phoneInput.addEventListener('input', updateClearButtonVisibility);

  clearInputBtn.addEventListener('click', () => {
    phoneInput.value = '';
    updateClearButtonVisibility();
    resultMeta.textContent = '';
    setResultHtml('', false);
    phoneInput.focus();
  });

  copyResultBtn.addEventListener('click', async () => {
    const textToCopy = getPlainResultText();
    if (!textToCopy) return;

    try {
      await navigator.clipboard.writeText(textToCopy);
      copyResultBtn.classList.add('copied');
      copyBtnText.textContent = 'Skopiowano';
      setTimeout(() => {
        resetCopyButton();
      }, 2000);
    } catch (e) {
      const textarea = document.createElement('textarea');
      textarea.value = textToCopy;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      copyResultBtn.classList.add('copied');
      copyBtnText.textContent = 'Skopiowano';
      setTimeout(() => {
        resetCopyButton();
      }, 2000);
    }
  });

  clearHistoryBtn.addEventListener('click', () => {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
    renderHistory();
  });

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    performLookup(phoneInput.value, { recordHistory: true });
  });

  updateClearButtonVisibility();
  updateCopyButtonVisibility();
  renderHistory();
});
