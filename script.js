import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDb_vhwUibPrC9GnXt9zIiE_kQq0BQSCew',
  authDomain: 'uke-gov.firebaseapp.com',
  projectId: 'uke-gov',
  storageBucket: 'uke-gov.firebasestorage.app',
  messagingSenderId: '933965002530',
  appId: '1:933965002530:web:af0944d455973c232e977b'
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// Definicja 14 tablic numeracji pogrupowanych w sekcje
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

// ================= OSZCZĘDZANIE LIMITÓW SPARK (CACHE TTL + DEDUPLIKACJA) =================
const CACHE_PREFIX = 'uke_spark_cache_v1_';
const DB_DATE_TTL_MS = 10 * 60 * 1000;      // 10 minut dla daty bazy
const PLAN_RULES_TTL_MS = 10 * 60 * 1000;   // 10 minut dla planu numeracji
const PHONE_LOOKUP_TTL_MS = 5 * 60 * 1000;  // 5 minut dla pojedynczych numerów / NRNP
const TABLES_TTL_MS = 5 * 60 * 1000;        // 5 minut dla tablic numeracji
const ANNOUNCEMENTS_TTL_MS = 2 * 60 * 1000; // 2 minuty dla komunikatów
const CONTACT_TTL_MS = 5 * 60 * 1000;       // 5 minut dla danych kontaktowych i oddziałów

const memoryCache = new Map();
const inFlightRequests = new Map();

function readCache(key, ttlMs) {
  const now = Date.now();

  const memItem = memoryCache.get(key);
  if (memItem && (now - memItem.savedAt) < ttlMs) {
    return memItem.value;
  }

  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.savedAt === 'number' && (now - parsed.savedAt) < ttlMs) {
        memoryCache.set(key, parsed);
        return parsed.value;
      }
    }
  } catch (e) {
    // Ignoruj błędy sessionStorage
  }

  return null;
}

function writeCache(key, value) {
  const entry = { value, savedAt: Date.now() };
  memoryCache.set(key, entry);
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch (e) {
    // Ignoruj przepełnienie sessionStorage
  }
}

function clearMemoryAndSessionCache(key) {
  memoryCache.delete(key);
  try {
    sessionStorage.removeItem(CACHE_PREFIX + key);
  } catch (e) {
    // Ignoruj błędy sessionStorage
  }
}

async function cachedRequest(key, ttlMs, fetcher) {
  const cached = readCache(key, ttlMs);
  if (cached !== null) {
    return cached;
  }

  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }

  const promise = (async () => {
    try {
      const result = await fetcher();
      if (result !== null && result !== undefined) {
        writeCache(key, result);
      }
      return result;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, promise);
  return promise;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text == null ? '' : String(text);
  return div.innerHTML;
}

function toMillis(val) {
  if (!val) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'object' && typeof val.toDate === 'function') {
    const t = val.toDate().getTime();
    return Number.isFinite(t) ? t : 0;
  }
  if (val instanceof Date) {
    const t = val.getTime();
    return Number.isFinite(t) ? t : 0;
  }
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatDateTimeShortPl(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

// Pomocniczy dostęp do danych kontaktowych oraz oddziałów UKE (contactBranches)
window.ukeFetchContactData = async function ukeFetchContactData(forceRefresh = false) {
  if (forceRefresh) {
    clearMemoryAndSessionCache('contact_main_and_branches');
  }
  return cachedRequest('contact_main_and_branches', CONTACT_TTL_MS, async () => {
    const [mainSnap, branchesSnap] = await Promise.all([
      getDoc(doc(db, 'contactInfo', 'main')),
      getDocs(collection(db, 'contactBranches'))
    ]);

    const mainInfo = mainSnap.exists() ? { id: mainSnap.id, ...(mainSnap.data() || {}) } : null;
    const branches = [];
    branchesSnap.forEach((d) => {
      branches.push({ id: d.id, ...(d.data() || {}) });
    });
    branches.sort((a, b) => String(a.orgName || '').localeCompare(String(b.orgName || ''), 'pl'));

    return { mainInfo, branches };
  });
};

document.addEventListener('DOMContentLoaded', () => {
  const now = new Date();
  const yearEl = document.getElementById('currentYear');
  const dbDateEl = document.getElementById('dbDate');

  const todayFormatted =
    now.toLocaleDateString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }) + ' r.';

  if (yearEl) {
    yearEl.textContent = String(now.getFullYear());
  }

  if (dbDateEl) {
    dbDateEl.textContent = todayFormatted;
  }

  // ================= NAWIGACJA BOCZNA: DOSTAWCA USŁUG, TABLICA NUMERACJI, KOMUNIKATY =================
  const navProviderLink = document.getElementById('navProviderLink');
  const navNumberingTableLink = document.getElementById('navNumberingTableLink');
  const navAnnouncementsLink = document.getElementById('navAnnouncementsLink');
  const toggleProviderSubmenuBtn = document.getElementById('toggleProviderSubmenuBtn');
  const providerSubmenu = document.getElementById('providerSubmenu');
  const viewProvider = document.getElementById('viewProvider');
  const viewNumberingTable = document.getElementById('viewNumberingTable');
  const viewAnnouncements = document.getElementById('viewAnnouncements');

  const numberingTablesContainer = document.getElementById('numberingTablesContainer');
  const ntLoadingNote = document.getElementById('ntLoadingNote');
  const ntGlobalFilterInput = document.getElementById('ntGlobalFilterInput');
  const ntExpandAllBtn = document.getElementById('ntExpandAllBtn');
  const ntCollapseAllBtn = document.getElementById('ntCollapseAllBtn');
  const ntRefreshBtn = document.getElementById('ntRefreshBtn');

  const publicAnnouncementsContainer = document.getElementById('publicAnnouncementsContainer');
  const announcementsMetaText = document.getElementById('announcementsMetaText');
  const refreshPublicAnnouncementsBtn = document.getElementById('refreshPublicAnnouncementsBtn');

  let loadedTablesMap = {};
  let tablesLoadedOnce = false;

  if (toggleProviderSubmenuBtn && providerSubmenu) {
    toggleProviderSubmenuBtn.addEventListener('click', () => {
      const isOpen = providerSubmenu.classList.toggle('open');
      toggleProviderSubmenuBtn.classList.toggle('expanded', isOpen);
      toggleProviderSubmenuBtn.setAttribute('aria-expanded', String(isOpen));
      toggleProviderSubmenuBtn.innerHTML = isOpen ? '&#9662;' : '&#9656;';
    });
  }

  async function fetchAllNumberingTablesData(forceRefresh = false) {
    if (forceRefresh) {
      clearMemoryAndSessionCache('numbering_tables_all');
    }
    return cachedRequest('numbering_tables_all', TABLES_TTL_MS, async () => {
      const [metaSnap, dataSnap] = await Promise.all([
        getDocs(collection(db, 'numberingTablesMeta')),
        getDocs(collection(db, 'numberingTablesData'))
      ]);

      const result = {};
      NUMBERING_TABLE_DEFINITIONS.forEach((def) => {
        result[def.id] = {
          ...def,
          meta: null,
          columns: [],
          rows: []
        };
      });

      metaSnap.forEach((d) => {
        if (result[d.id]) {
          result[d.id].meta = d.data();
        }
      });

      const chunksByTable = {};
      dataSnap.forEach((d) => {
        const docData = d.data() || {};
        const tId = docData.tableId;
        if (!tId || !result[tId]) return;
        if (!chunksByTable[tId]) chunksByTable[tId] = [];
        chunksByTable[tId].push(docData);
      });

      Object.keys(chunksByTable).forEach((tId) => {
        const chunks = chunksByTable[tId].sort((a, b) => (a.chunkIndex || 0) - (b.chunkIndex || 0));
        result[tId].columns = chunks[0]?.columns || result[tId].meta?.columns || [];
        result[tId].rows = chunks.flatMap((c) => (Array.isArray(c.rows) ? c.rows : []));
      });

      return result;
    });
  }

  function renderNumberingTablesView() {
    if (!numberingTablesContainer) return;
    const filterText = (ntGlobalFilterInput?.value || '').trim().toLowerCase();

    const categoriesMap = new Map();
    NUMBERING_TABLE_DEFINITIONS.forEach((def) => {
      if (!categoriesMap.has(def.category)) {
        categoriesMap.set(def.category, []);
      }
      categoriesMap.get(def.category).push(def);
    });

    numberingTablesContainer.innerHTML = '';

    categoriesMap.forEach((defs, categoryName) => {
      const categorySection = document.createElement('section');
      categorySection.className = 'nt-category-block';

      const catHeader = document.createElement('h2');
      catHeader.className = 'nt-category-title';
      catHeader.textContent = categoryName;
      categorySection.appendChild(catHeader);

      defs.forEach((def) => {
        const entry = loadedTablesMap[def.id] || { columns: [], rows: [], meta: null };
        const allRows = Array.isArray(entry.rows) ? entry.rows : [];
        const cols = Array.isArray(entry.columns) && entry.columns.length > 0
          ? entry.columns
          : (allRows[0] ? Object.keys(allRows[0]) : []);

        const filteredRows = filterText
          ? allRows.filter((row) =>
              cols.some((col) => String(row[col] || '').toLowerCase().includes(filterText))
            )
          : allRows;

        const detailsEl = document.createElement('details');
        detailsEl.className = 'nt-table-accordion';
        if (allRows.length > 0 && (!filterText || filteredRows.length > 0)) {
          detailsEl.open = true;
        }

        const summaryEl = document.createElement('summary');
        summaryEl.className = 'nt-table-summary';
        summaryEl.innerHTML = `
          <span class="nt-table-summary-title">${escapeHtml(def.title)}</span>
          <span class="nt-table-badge">${filteredRows.length}${filterText ? ` / ${allRows.length}` : ''} wpisów</span>
        `;
        detailsEl.appendChild(summaryEl);

        const bodyDiv = document.createElement('div');
        bodyDiv.className = 'nt-table-body';

        if (entry.meta && entry.meta.lastFileName) {
          const metaBar = document.createElement('div');
          metaBar.className = 'nt-table-meta';
          const dateInfo = entry.meta.headerDate || (entry.meta.updatedAt ? new Date(entry.meta.updatedAt).toLocaleDateString('pl-PL') : '');
          metaBar.innerHTML = `Źródło XML: <strong>${escapeHtml(entry.meta.lastFileName)}</strong>${dateInfo ? ` · Stan na dzień: <strong>${escapeHtml(dateInfo)}</strong>` : ''}`;
          bodyDiv.appendChild(metaBar);
        }

        if (allRows.length === 0) {
          const emptyP = document.createElement('p');
          emptyP.className = 'nt-empty-note';
          emptyP.textContent = 'Brak zaimportowanych danych dla tej tablicy. Dane można wgrać w Panelu deweloperów → Tablice danych.';
          bodyDiv.appendChild(emptyP);
        } else if (filteredRows.length === 0) {
          const emptyP = document.createElement('p');
          emptyP.className = 'nt-empty-note';
          emptyP.textContent = 'Brak wierszy pasujących do wpisanego filtra.';
          bodyDiv.appendChild(emptyP);
        } else {
          const MAX_RENDER = 300;
          const visibleRows = filteredRows.slice(0, MAX_RENDER);

          const wrap = document.createElement('div');
          wrap.className = 'table-responsive';

          const table = document.createElement('table');
          table.className = 'data-table';

          const thead = document.createElement('thead');
          thead.innerHTML = `<tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr>`;
          table.appendChild(thead);

          const tbody = document.createElement('tbody');
          visibleRows.forEach((r) => {
            const tr = document.createElement('tr');
            tr.innerHTML = cols.map((c) => `<td>${escapeHtml(r[c] ?? '—')}</td>`).join('');
            tbody.appendChild(tr);
          });
          table.appendChild(tbody);
          wrap.appendChild(table);
          bodyDiv.appendChild(wrap);

          if (filteredRows.length > MAX_RENDER) {
            const limitNote = document.createElement('div');
            limitNote.className = 'nt-limit-note';
            limitNote.textContent = `Wyświetlono pierwsze ${MAX_RENDER} z ${filteredRows.length} rekordów. Użyj pola wyszukiwania powyżej, aby zawęzić wyniki.`;
            bodyDiv.appendChild(limitNote);
          }
        }

        detailsEl.appendChild(bodyDiv);
        categorySection.appendChild(detailsEl);
      });

      numberingTablesContainer.appendChild(categorySection);
    });
  }

  async function ensureNumberingTablesLoaded(forceRefresh = false) {
    if (tablesLoadedOnce && !forceRefresh) {
      renderNumberingTablesView();
      return;
    }

    if (ntLoadingNote) {
      ntLoadingNote.style.display = 'inline-block';
      ntLoadingNote.textContent = 'Ładowanie tablic numeracji z bazy danych...';
    }

    try {
      loadedTablesMap = await fetchAllNumberingTablesData(forceRefresh);
      tablesLoadedOnce = true;
      if (ntLoadingNote) {
        ntLoadingNote.style.display = 'none';
      }
      renderNumberingTablesView();
    } catch (err) {
      if (ntLoadingNote) {
        ntLoadingNote.style.display = 'inline-block';
        ntLoadingNote.textContent = `Błąd odczytu tablic numeracji: ${err.message || err}`;
      }
    }
  }

  async function fetchActiveAnnouncements(forceRefresh = false) {
    if (forceRefresh) {
      clearMemoryAndSessionCache('announcements_active');
    }
    return cachedRequest('announcements_active', ANNOUNCEMENTS_TTL_MS, async () => {
      const snap = await getDocs(collection(db, 'announcements'));
      const currentNow = Date.now();
      const items = [];

      snap.forEach((d) => {
        const data = d.data() || {};
        const expiresAt = toMillis(data.expiresAt);
        if (expiresAt > 0 && expiresAt <= currentNow) {
          return;
        }
        items.push({
          id: d.id,
          title: String(data.title || 'Komunikat').trim(),
          content: String(data.content || '').trim(),
          priority: String(data.priority || 'info').trim(),
          author: String(data.authorName || data.author || '').trim(),
          createdAt: toMillis(data.createdAt || data.updatedAt),
          expiresAt
        });
      });

      items.sort((a, b) => b.createdAt - a.createdAt);
      return items;
    });
  }

  async function loadAnnouncementsView(forceRefresh = false) {
    if (!publicAnnouncementsContainer || !announcementsMetaText) return;
    announcementsMetaText.textContent = 'Pobieranie aktualnych komunikatów...';
    publicAnnouncementsContainer.innerHTML = '<div class="contact-empty-state">Trwa pobieranie komunikatów z bazy danych...</div>';

    try {
      const items = await fetchActiveAnnouncements(forceRefresh);
      if (items.length === 0) {
        announcementsMetaText.textContent = 'Brak aktywnych komunikatów';
        publicAnnouncementsContainer.innerHTML = '<div class="contact-empty-state">Obecnie nie ma żadnych aktywnych komunikatów.</div>';
        return;
      }

      announcementsMetaText.textContent = `Aktywnych komunikatów: ${items.length}`;
      publicAnnouncementsContainer.innerHTML = items.map((item) => {
        const borderColor = item.priority === 'urgent'
          ? '#b91c1c'
          : (item.priority === 'warning' ? '#d98200' : '#15418c');
        const badgeLabel = item.priority === 'urgent'
          ? 'Pilny'
          : (item.priority === 'warning' ? 'Ważny' : 'Informacyjny');
        const metaParts = [];
        if (item.createdAt) metaParts.push(`Opublikowano: ${formatDateTimeShortPl(item.createdAt)}`);
        if (item.author) metaParts.push(`Autor: ${escapeHtml(item.author)}`);
        if (item.expiresAt > 0) metaParts.push(`Ważny do: ${formatDateTimeShortPl(item.expiresAt)}`);

        return `
          <article class="contact-card" style="border-left-color: ${borderColor};">
            <div class="contact-org-name" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
              <span>${escapeHtml(item.title)}</span>
              <span class="nt-table-badge">${escapeHtml(badgeLabel)}</span>
            </div>
            <p class="description-text" style="white-space:pre-line; margin-bottom:10px;">${escapeHtml(item.content)}</p>
            ${metaParts.length ? `<div class="nt-table-meta" style="margin-bottom:0;">${metaParts.join(' · ')}</div>` : ''}
          </article>
        `;
      }).join('');
    } catch (err) {
      announcementsMetaText.textContent = 'Błąd pobierania komunikatów';
      publicAnnouncementsContainer.innerHTML = `<div class="contact-error-state">Nie udało się pobrać komunikatów: ${escapeHtml(err.message || err)}</div>`;
    }
  }

  window.loadPublicAnnouncements = () => loadAnnouncementsView(false);

  function switchMainView(targetView) {
    const isTable = targetView === 'numbering-table';
    const isAnnouncements = targetView === 'announcements';
    const isProvider = !isTable && !isAnnouncements;

    if (viewProvider) viewProvider.style.display = isProvider ? 'block' : 'none';
    if (viewNumberingTable) viewNumberingTable.style.display = isTable ? 'block' : 'none';
    if (viewAnnouncements) viewAnnouncements.style.display = isAnnouncements ? 'block' : 'none';

    if (navProviderLink) {
      navProviderLink.classList.toggle('active', isProvider);
      if (isProvider) {
        navProviderLink.setAttribute('aria-current', 'page');
      } else {
        navProviderLink.removeAttribute('aria-current');
      }
    }

    if (navNumberingTableLink) {
      navNumberingTableLink.classList.toggle('active', isTable);
      if (isTable) {
        navNumberingTableLink.setAttribute('aria-current', 'page');
      } else {
        navNumberingTableLink.removeAttribute('aria-current');
      }
    }

    if (navAnnouncementsLink) {
      navAnnouncementsLink.classList.toggle('active', isAnnouncements);
      if (isAnnouncements) {
        navAnnouncementsLink.setAttribute('aria-current', 'page');
      } else {
        navAnnouncementsLink.removeAttribute('aria-current');
      }
    }

    if (isTable) {
      if (providerSubmenu && !providerSubmenu.classList.contains('open') && toggleProviderSubmenuBtn) {
        providerSubmenu.classList.add('open');
        toggleProviderSubmenuBtn.classList.add('expanded');
        toggleProviderSubmenuBtn.setAttribute('aria-expanded', 'true');
        toggleProviderSubmenuBtn.innerHTML = '&#9662;';
      }
      document.title = 'Tablica numeracji - Urząd Komunikacji Elektronicznej';
      ensureNumberingTablesLoaded(false);
    } else if (isAnnouncements) {
      document.title = 'Komunikaty - Urząd Komunikacji Elektronicznej';
      loadAnnouncementsView(false);
    } else {
      document.title = 'Dostawca usług - Urząd Komunikacji Elektronicznej';
    }
  }

  function goToAnnouncements(event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }

    if (viewAnnouncements) {
      if (window.location.hash !== '#komunikaty') {
        try {
          history.replaceState(null, '', '#komunikaty');
        } catch (_) {
          window.location.hash = '#komunikaty';
        }
      }
      switchMainView('announcements');
      return;
    }

    const pathname = window.location.pathname || '/';
    const baseDir = pathname.endsWith('/')
      ? pathname
      : pathname.slice(0, pathname.lastIndexOf('/') + 1);
    window.location.href = `${baseDir}#komunikaty`;
  }

  window.goToAnnouncements = goToAnnouncements;

  if (navProviderLink) {
    navProviderLink.addEventListener('click', (e) => {
      e.preventDefault();
      try {
        history.replaceState(null, '', '#dostawca-uslug');
      } catch (_) {
        window.location.hash = '#dostawca-uslug';
      }
      switchMainView('provider');
    });
  }

  if (navNumberingTableLink) {
    navNumberingTableLink.addEventListener('click', (e) => {
      e.preventDefault();
      try {
        history.replaceState(null, '', '#tablica-numeracji');
      } catch (_) {
        window.location.hash = '#tablica-numeracji';
      }
      switchMainView('numbering-table');
    });
  }

  if (navAnnouncementsLink) {
    navAnnouncementsLink.addEventListener('click', (e) => goToAnnouncements(e));
  }

  if (refreshPublicAnnouncementsBtn) {
    refreshPublicAnnouncementsBtn.addEventListener('click', () => loadAnnouncementsView(true));
  }

  window.addEventListener('hashchange', () => {
    const h = window.location.hash.toLowerCase();
    if (h === '#komunikaty') {
      switchMainView('announcements');
    } else if (h === '#tablica-numeracji') {
      switchMainView('numbering-table');
    } else if (h === '#dostawca-uslug') {
      switchMainView('provider');
    }
  });

  if (ntGlobalFilterInput) {
    ntGlobalFilterInput.addEventListener('input', renderNumberingTablesView);
  }

  if (ntExpandAllBtn) {
    ntExpandAllBtn.addEventListener('click', () => {
      numberingTablesContainer.querySelectorAll('.nt-table-accordion').forEach((d) => {
        d.open = true;
      });
    });
  }

  if (ntCollapseAllBtn) {
    ntCollapseAllBtn.addEventListener('click', () => {
      numberingTablesContainer.querySelectorAll('.nt-table-accordion').forEach((d) => {
        d.open = false;
      });
    });
  }

  if (ntRefreshBtn) {
    ntRefreshBtn.addEventListener('click', () => ensureNumberingTablesLoaded(true));
  }

  const initialHash = window.location.hash.toLowerCase();
  const initialParams = new URLSearchParams(window.location.search);
  if (initialHash === '#komunikaty' || initialParams.get('tab') === 'komunikaty') {
    switchMainView('announcements');
  } else if (initialHash === '#tablica-numeracji' || initialParams.get('tab') === 'tablica-numeracji') {
    switchMainView('numbering-table');
  }

  // ================= PLIKI COOKIES =================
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
        const parsed = JSON.parse(savedConsent);
        cookieAnalytics.checked = Boolean(parsed.analytics);
      } catch (e) {
        cookieBanner.classList.add('visible');
      }
    }
  }

  function toggleCookieDetails() {
    const isOpen = cookieDetails.classList.toggle('open');
    saveCustomBtn.style.display = isOpen ? 'inline-block' : 'none';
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

    localStorage.setItem(
      COOKIE_STORAGE_KEY,
      JSON.stringify({
        essential: true,
        analytics: analytics,
        timestamp: new Date().toISOString()
      })
    );
    cookieBanner.classList.remove('visible');
  }

  function openCookieBanner() {
    cookieBanner.classList.add('visible');
  }

  document.getElementById('cookieAcceptAllBtn').addEventListener('click', () => saveCookies('all'));
  document.getElementById('cookieEssentialBtn').addEventListener('click', () => saveCookies('essential'));
  saveCustomBtn.addEventListener('click', () => saveCookies('custom'));
  document.getElementById('cookieDetailsToggleBtn').addEventListener('click', toggleCookieDetails);
  document.getElementById('openCookieBtn').addEventListener('click', openCookieBanner);

  initCookieBanner();

  // ================= WYSZUKIWARKA NUMERÓW =================
  const HISTORY_STORAGE_KEY = 'uke_recent_numbers_v1';

  const searchForm = document.getElementById('searchForm');
  const phoneInput = document.getElementById('phoneInput');
  const clearInputBtn = document.getElementById('clearInputBtn');
  const resultBox = document.getElementById('resultBox');
  const resultMeta = document.getElementById('resultMeta');
  const portabilityAlert = document.getElementById('portabilityAlert');
  const copyResultBtn = document.getElementById('copyResultBtn');
  const copyBtnText = document.getElementById('copyBtnText');
  const historyPanel = document.getElementById('historyPanel');
  const historyList = document.getElementById('historyList');

  let searchHistory = [];
  let lastPlainResult = '';

  function buildValidDate(day, month, year) {
    const d = Number(day);
    const m = Number(month);
    const y = Number(year);
    if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
    if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;

    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      return null;
    }
    return dt;
  }

  function formatDateObject(dt) {
    return (
      dt.toLocaleDateString('pl-PL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      }) + ' r.'
    );
  }

  function extractValidDate(rawDate) {
    if (!rawDate) return null;

    if (rawDate instanceof Date) {
      return Number.isNaN(rawDate.getTime()) ? null : rawDate;
    }

    if (typeof rawDate === 'object') {
      if (typeof rawDate.toDate === 'function') {
        const dt = rawDate.toDate();
        return Number.isNaN(dt.getTime()) ? null : dt;
      }
      if (typeof rawDate.seconds === 'number') {
        const dt = new Date(rawDate.seconds * 1000);
        return Number.isNaN(dt.getTime()) ? null : dt;
      }
      return null;
    }

    const str = String(rawDate).trim();
    if (!str) return null;

    const plMatch = str.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s*r\.)?$/);
    if (plMatch) {
      return buildValidDate(plMatch[1], plMatch[2], plMatch[3]);
    }

    const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (isoMatch) {
      return buildValidDate(isoMatch[3], isoMatch[2], isoMatch[1]);
    }

    const slashMatch = str.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
    if (slashMatch) {
      return buildValidDate(slashMatch[1], slashMatch[2], slashMatch[3]);
    }

    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) {
      const parsed = new Date(str);
      if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 1990 && parsed.getFullYear() <= 2100) {
        return parsed;
      }
    }

    return null;
  }

  function pickNewestDate(candidates) {
    let newest = null;
    for (const candidate of candidates) {
      const dt = extractValidDate(candidate);
      if (dt && (!newest || dt.getTime() > newest.getTime())) {
        newest = dt;
      }
    }
    return newest;
  }

  async function fetchLatestDbDateFromFirestore() {
    return cachedRequest('latest_db_date', DB_DATE_TTL_MS, async () => {
      const candidates = [];

      try {
        const latestSnap = await getDoc(doc(db, 'nrnp_imports', 'latest'));
        if (latestSnap.exists()) {
          const d = latestSnap.data() || {};
          candidates.push(d.headerDate, d.date, d.importedAt, d.updatedAt);
        }
      } catch (e) {
        // Ignoruj błąd odczytu nrnp_imports/latest
      }

      try {
        const filesQuery = query(
          collection(db, 'numberingPlanFiles'),
          orderBy('uploadedAt', 'desc'),
          limit(3)
        );
        const filesSnap = await getDocs(filesQuery);
        filesSnap.forEach((docSnap) => {
          const f = docSnap.data() || {};
          candidates.push(f.headerDate, f.uploadedAt, f.updatedAt);
        });
      } catch (e) {
        // Kolekcja może nie istnieć lub brakować indeksu
      }

      const newestDate = pickNewestDate(candidates);
      return newestDate ? formatDateObject(newestDate) : todayFormatted;
    });
  }

  async function syncDbDateFromNrnpImport() {
    if (!dbDateEl) return;
    dbDateEl.textContent = todayFormatted;

    try {
      const fetchedDate = await fetchLatestDbDateFromFirestore();
      if (fetchedDate) {
        dbDateEl.textContent = fetchedDate;
      }
    } catch (e) {
      dbDateEl.textContent = todayFormatted;
    }
  }

  async function lookupPhoneInFirestore(number) {
    return cachedRequest(`phone_${number}`, PHONE_LOOKUP_TTL_MS, async () => {
      try {
        const snap = await getDoc(doc(db, 'phoneNumbers', number));
        if (snap.exists()) {
          const data = snap.data();
          return {
            operator: data.operator,
            type: data.type || 'Numer z bazy Firebase',
            source: 'baza numerów w Firebase'
          };
        }
      } catch (e) {
        // Ignoruj błąd odczytu pojedynczego numeru
      }
      return null;
    });
  }

  async function lookupNrnpInFirestore(queryValue) {
    const upper = String(queryValue || '').trim().toUpperCase();
    if (!upper) return null;

    return cachedRequest(`nrnp_${upper}`, PHONE_LOOKUP_TTL_MS, async () => {
      try {
        const directSnap = await getDoc(doc(db, 'nrnp_numbers', upper));
        if (directSnap.exists()) {
          const d = directSnap.data() || {};
          const providerName = d.provider?.name || 'Nieznany dostawca';
          const providerId = d.provider?.id ? ` (ID: ${d.provider.id})` : '';
          return {
            operator: `${providerName}${providerId}`,
            type: d.routingTypeName || 'Wpis NRNP',
            source: `nrnp_numbers (${d.routingNumber || upper}${d.zone?.name ? `, ${d.zone.name}` : ''})`
          };
        }
      } catch (e) {
        // Ignoruj błąd odczytu nrnp_numbers
      }
      return null;
    });
  }

  function extractRulesFromDocs(snapshot, fallbackSourceLabel) {
    const rules = [];
    snapshot.forEach((d) => {
      const data = d.data() || {};
      const entries = Array.isArray(data.entries) ? data.entries : [data];

      entries.forEach((entry) => {
        if (!entry || !entry.operator) return;
        const cleanPrefixes = Array.isArray(entry.prefixes)
          ? entry.prefixes.map((p) => String(p).replace(/\D+/g, '')).filter(Boolean)
          : [];

        if (cleanPrefixes.length > 0) {
          rules.push({
            operator: String(entry.operator).trim(),
            type: String(entry.type || 'Sieć ruchoma').trim(),
            prefixes: cleanPrefixes,
            sourceLabel: data.fileName
              ? `${fallbackSourceLabel} (${data.fileName})`
              : fallbackSourceLabel
          });
        }
      });
    });
    return rules;
  }

  async function getCachedPlanRules() {
    return cachedRequest('numbering_plan_rules', PLAN_RULES_TTL_MS, async () => {
      const rules = [];
      try {
        const planSnap = await getDocs(collection(db, 'numberingPlan'));
        rules.push(...extractRulesFromDocs(planSnap, 'plan numeracji w bazie'));
      } catch (e) {
        // Ignoruj błąd odczytu numberingPlan
      }
      return rules;
    });
  }

  async function lookupOperatorInDbPlan(number) {
    try {
      const rules = await getCachedPlanRules();
      const maxLen = Math.min(8, number.length - 1);
      for (let len = maxLen; len >= 2; len--) {
        const sub = number.substring(0, len);
        for (const rule of rules) {
          if (rule.prefixes.includes(sub)) {
            return {
              operator: rule.operator,
              type: rule.type,
              source: `${rule.sourceLabel}, prefiks ${sub}`
            };
          }
        }
      }
    } catch (e) {
      // Ignoruj błąd dopasowania prefiksu
    }
    return null;
  }

  function setPortabilityAlertVisible(visible) {
    portabilityAlert.classList.toggle('visible', Boolean(visible));
  }

  function loadHistory() {
    try {
      const raw = sessionStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          searchHistory = parsed.slice(0, 6);
        }
      }
    } catch (e) {
      searchHistory = [];
    }
    renderHistory();
  }

  function persistHistory() {
    try {
      sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(searchHistory));
    } catch (e) {
      // Ignoruj błędy pamięci sesji
    }
  }

  function toggleClearButton() {
    clearInputBtn.style.display = phoneInput.value.length > 0 ? 'block' : 'none';
  }

  function clearInput() {
    phoneInput.value = '';
    toggleClearButton();
    resultBox.innerHTML = '';
    resultMeta.textContent = '';
    setPortabilityAlertVisible(false);
    copyResultBtn.style.display = 'none';
    lastPlainResult = '';
    phoneInput.focus();
  }

  function normalizePhoneNumber(rawInput) {
    let cleaned = rawInput.trim().replace(/[\s\-().]/g, '');
    if (cleaned.startsWith('+48')) {
      cleaned = cleaned.slice(3);
    } else if (cleaned.startsWith('0048')) {
      cleaned = cleaned.slice(4);
    }
    return cleaned;
  }

  function addToHistory(number) {
    searchHistory = searchHistory.filter((item) => item !== number);
    searchHistory.unshift(number);
    if (searchHistory.length > 6) {
      searchHistory.pop();
    }
    persistHistory();
    renderHistory();
  }

  function clearHistory() {
    searchHistory = [];
    persistHistory();
    renderHistory();
  }

  function renderHistory() {
    if (searchHistory.length === 0) {
      historyPanel.style.display = 'none';
      return;
    }

    historyPanel.style.display = 'block';
    historyList.innerHTML = '';

    searchHistory.forEach((num) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-chip';
      btn.textContent = num;
      btn.addEventListener('click', () => {
        phoneInput.value = num;
        toggleClearButton();
        executeSearch(num);
      });
      li.appendChild(btn);
      historyList.appendChild(li);
    });
  }

  async function executeSearch(normalizedNumber) {
    resultBox.innerHTML = '<span class="result-info">Sprawdzanie numeru w bazie...</span>';
    resultMeta.textContent = '';

    const isNineDigitPhone = /^\d{9}$/.test(normalizedNumber);
    const phoneMatch = isNineDigitPhone ? await lookupPhoneInFirestore(normalizedNumber) : null;
    const nrnpMatch = await lookupNrnpInFirestore(normalizedNumber);
    const planMatch = isNineDigitPhone ? await lookupOperatorInDbPlan(normalizedNumber) : null;
    const match = phoneMatch || nrnpMatch || planMatch;

    if (match) {
      resultBox.innerHTML = `Operatorem numeru <strong>${normalizedNumber}</strong> jest ${match.operator}`;
      resultMeta.textContent = `Rodzaj sieci: ${match.type} · Źródło: ${match.source}`;
      lastPlainResult = `Operatorem numeru ${normalizedNumber} jest ${match.operator}`;
      copyResultBtn.style.display = 'inline-flex';
    } else {
      resultBox.innerHTML = '<span class="result-error">Podany numer telefonu nie figuruję w bazie PLI CBD</span>';
      resultMeta.textContent = `Sprawdzany numer: ${normalizedNumber}`;
      lastPlainResult = '';
      copyResultBtn.style.display = 'none';
    }

    setPortabilityAlertVisible(true);
    addToHistory(normalizedNumber);
  }

  function copyResult() {
    if (!lastPlainResult) return;
    navigator.clipboard.writeText(lastPlainResult).then(() => {
      copyBtnText.textContent = 'Skopiowano';
      setTimeout(() => {
        copyBtnText.textContent = 'Kopiuj wynik';
      }, 1800);
    });
  }

  function handleSearch(event) {
    event.preventDefault();
    const rawTrimmed = phoneInput.value.trim();
    const normalized = normalizePhoneNumber(rawTrimmed);

    if (!normalized) {
      resultBox.innerHTML = '<span class="result-error">Wprowadź numer telefonu przed rozpoczęciem wyszukiwania.</span>';
      resultMeta.textContent = '';
      setPortabilityAlertVisible(false);
      copyResultBtn.style.display = 'none';
      return;
    }

    const isNineDigitPhone = /^\d{9}$/.test(normalized);
    const isNrnpCode = /^[A-Za-z0-9_-]{2,18}$/.test(rawTrimmed) && /[A-Za-z]/.test(rawTrimmed);

    if (!isNineDigitPhone && !isNrnpCode) {
      resultBox.innerHTML = '<span class="result-error">Niepoprawny format numeru. Wymagany jest 9-cyfrowy krajowy numer abonenta lub kod NRNP.</span>';
      resultMeta.textContent = '';
      setPortabilityAlertVisible(false);
      copyResultBtn.style.display = 'none';
      return;
    }

    const queryKey = isNineDigitPhone ? normalized : rawTrimmed.toUpperCase();
    phoneInput.value = queryKey;
    toggleClearButton();
    executeSearch(queryKey);
  }

  phoneInput.addEventListener('input', toggleClearButton);
  clearInputBtn.addEventListener('click', clearInput);
  searchForm.addEventListener('submit', handleSearch);
  copyResultBtn.addEventListener('click', copyResult);
  document.getElementById('clearHistoryBtn').addEventListener('click', clearHistory);

  loadHistory();
  syncDbDateFromNrnpImport();
});
