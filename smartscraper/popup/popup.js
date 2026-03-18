// popup.js — UI logic for Extract + Deep Capture tabs

// ── Extract tab elements ──
const extractBtn     = document.getElementById('extractBtn');
const btnIcon        = document.getElementById('btnIcon');
const btnText        = document.getElementById('btnText');
const extractStatus  = document.getElementById('extractStatus');
const extractResult  = document.getElementById('extractResult');
const extractPreview = document.getElementById('extractPreview');
const copyExtractBtn = document.getElementById('copyExtractBtn');
const modelBadge     = document.getElementById('modelBadge');
const modelName      = document.getElementById('modelName');

// ── Deep Capture tab elements ──
const deepCaptureBtn = document.getElementById('deepCaptureBtn');
const dcBtnIcon      = document.getElementById('dcBtnIcon');
const dcBtnText      = document.getElementById('dcBtnText');
const crawlToggle    = document.getElementById('crawlToggle');
const dcStatus       = document.getElementById('dcStatus');
const dcProgress     = document.getElementById('dcProgress');
const dcProgressFill = document.getElementById('dcProgressFill');
const dcResult       = document.getElementById('dcResult');
const dcPreview      = document.getElementById('dcPreview');
const copyDcBtn      = document.getElementById('copyDcBtn');
const downloadDcBtn  = document.getElementById('downloadDcBtn');

// ── Screen Capture elements ──
const captureBtn     = document.getElementById('captureBtn');
const capBtnIcon     = document.getElementById('capBtnIcon');
const capBtnText     = document.getElementById('capBtnText');
const capProgress    = document.getElementById('capProgress');
const capProgressFill = document.getElementById('capProgressFill');
const capStatus      = document.getElementById('capStatus');
const capResult      = document.getElementById('capResult');
const capPreview     = document.getElementById('capPreview');
const copyCapBtn     = document.getElementById('copyCapBtn');
const formatNotesBtn = document.getElementById('formatNotesBtn');
const downloadCapBtn = document.getElementById('downloadCapBtn');

// ── Shared ──
const noKeysBanner   = document.getElementById('noKeysBanner');
const openSettings   = document.getElementById('openSettings');
const goToSettings   = document.getElementById('goToSettings');

let extractedText = '';
let capturedMarkdown = '';
let capturedOcrText = '';

// ── Tab switching ─────────────────────────────────────────────────────────
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
  });
});

// ── On load: check if keys exist ──────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  const keys = await getStoredKeys();
  if (!keys.geminiKey && !keys.hfKey && !keys.groqKey) {
    noKeysBanner.style.display = 'block';
  }
});

// ── Settings buttons ──────────────────────────────────────────────────────
openSettings.addEventListener('click', () => chrome.runtime.openOptionsPage());
goToSettings?.addEventListener('click', () => chrome.runtime.openOptionsPage());

// ── Crawl toggle ──────────────────────────────────────────────────────────
crawlToggle.addEventListener('click', () => {
  const isOn = crawlToggle.classList.toggle('on');
  crawlToggle.setAttribute('aria-checked', isOn);
});

// ════════════════════════════════════════════════════════════════════════════
// ═══ TAB 1: EXTRACT (AI JSON extraction) ═══
// ════════════════════════════════════════════════════════════════════════════

extractBtn.addEventListener('click', async () => {
  setExtractLoading(true);
  showStatus(extractStatus, 'Grabbing page content...', 'info');
  extractResult.classList.remove('visible');
  extractedText = '';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('Could not get active tab.');

    // Check if we can inject into this page
    if (isRestrictedUrl(tab.url)) {
      throw new Error('Cannot extract from this page (browser internal page).');
    }

    let pageData;
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: grabPageContent,
      });
      pageData = result;
    } catch (injectErr) {
      throw new Error('Cannot access this page. Try a regular website.');
    }

    if (!pageData?.text) throw new Error('Could not read page content. Try refreshing.');

    showStatus(extractStatus, 'Sending to AI for extraction...', 'info');

    const response = await chrome.runtime.sendMessage({
      type: 'EXTRACT',
      payload: pageData,
    });

    if (response.error) throw new Error(response.error);

    extractedText = response.data;
    setModelBadge(response.provider || 'Unknown', 'success');
    showStatus(extractStatus, `✅ Extracted using ${response.provider}`, 'success');
    showResultPanel(extractResult, extractPreview, extractedText);

  } catch (err) {
    showStatus(extractStatus, `❌ ${err.message}`, 'error');
    setModelBadge('Failed', 'error');
  } finally {
    setExtractLoading(false);
  }
});

// ── Copy extract result ──
copyExtractBtn.addEventListener('click', () => copyToClipboard(extractedText, copyExtractBtn));

// ════════════════════════════════════════════════════════════════════════════
// ═══ TAB 2: DEEP CAPTURE (full context for AI training) ═══
// ════════════════════════════════════════════════════════════════════════════

deepCaptureBtn.addEventListener('click', async () => {
  const shouldCrawl = crawlToggle.classList.contains('on');
  setDcLoading(true);
  dcResult.classList.remove('visible');
  dcProgress.classList.add('visible');
  dcProgressFill.style.width = '10%';
  capturedMarkdown = '';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('Could not get active tab.');

    if (isRestrictedUrl(tab.url)) {
      throw new Error('Cannot capture from this page (browser internal page).');
    }

    showStatus(dcStatus, 'Deep scanning current page...', 'info');
    dcProgressFill.style.width = '20%';

    let deepData;
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: deepCapturePage,
      });
      deepData = result;
    } catch (injectErr) {
      throw new Error('Cannot access this page. Try a regular website.');
    }

    if (!deepData) throw new Error('Could not capture page data.');

    dcProgressFill.style.width = '40%';

    if (shouldCrawl) {
      showStatus(dcStatus, 'Crawling linked pages (up to 5)...', 'info');

      // Clear any previous result
      await chrome.storage.local.remove(['_dcResult', '_dcProgress']);

      // Listen for progress updates from service worker
      const progressListener = (changes) => {
        if (changes._dcProgress?.newValue) {
          const p = changes._dcProgress.newValue;
          if (p.status === 'crawling') {
            const pct = 40 + Math.round((p.current / p.total) * 50);
            dcProgressFill.style.width = `${pct}%`;
            showStatus(dcStatus, `Crawling page ${p.current + 1} of ${p.total}...`, 'info');
          }
        }
      };
      chrome.storage.onChanged.addListener(progressListener);

      let result = null;
      try {
        // sendMessage may return undefined if the message channel times out
        const response = await chrome.runtime.sendMessage({
          type: 'DEEP_CAPTURE',
          payload: { rootPage: deepData, crawl: true, tabId: tab.id },
        });
        if (response && response.markdown) {
          result = response;
        }
      } catch (msgErr) {
        console.warn('[SmartScraper] sendMessage failed, checking storage...', msgErr);
      }

      // If sendMessage didn't return result, poll storage (MV3 message channel often dies on long ops)
      if (!result) {
        result = await waitForStorageResult('_dcResult', 120000); // 2 min max
      }

      chrome.storage.onChanged.removeListener(progressListener);
      await chrome.storage.local.remove(['_dcResult', '_dcProgress']);

      if (!result || !result.markdown) {
        throw new Error('Crawl completed but could not retrieve results. Try fewer pages.');
      }

      capturedMarkdown = result.markdown;
      dcProgressFill.style.width = '100%';
      const pageCount = result.pagesCapt || 1;
      showStatus(dcStatus, `✅ Captured ${pageCount} page${pageCount > 1 ? 's' : ''} — ${capturedMarkdown.length.toLocaleString()} chars`, 'success');
    } else {
      // Single page — build markdown locally from deep data
      const response = await chrome.runtime.sendMessage({
        type: 'DEEP_CAPTURE',
        payload: { rootPage: deepData, crawl: false },
      });

      if (response.error) throw new Error(response.error);
      capturedMarkdown = response.markdown;

      dcProgressFill.style.width = '100%';
      showStatus(dcStatus, `✅ Captured — ${capturedMarkdown.length.toLocaleString()} chars`, 'success');
    }

    showResultPanel(dcResult, dcPreview, capturedMarkdown);

  } catch (err) {
    showStatus(dcStatus, `❌ ${err.message}`, 'error');
  } finally {
    setDcLoading(false);
    setTimeout(() => { dcProgress.classList.remove('visible'); }, 800);
  }
});

// ── Copy & Download buttons ──
copyDcBtn.addEventListener('click', () => copyToClipboard(capturedMarkdown, copyDcBtn));

downloadDcBtn.addEventListener('click', () => {
  if (!capturedMarkdown) return;
  const blob = new Blob([capturedMarkdown], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  // Generate filename from page title
  const title = capturedMarkdown.match(/^# (.+)/m)?.[1] || 'deep-capture';
  a.download = `${title.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 50)}.md`;
  a.click();
  URL.revokeObjectURL(url);
});

// ════════════════════════════════════════════════════════════════════════════
// ═══ SCREEN CAPTURE — Screenshot → Gemini Vision OCR ═══
// ════════════════════════════════════════════════════════════════════════════

captureBtn.addEventListener('click', async () => {
  captureBtn.disabled = true;
  capBtnIcon.textContent = '⏳';
  capBtnText.textContent = 'Capturing...';
  capResult.classList.remove('visible');
  capProgress.classList.add('visible');
  capProgressFill.style.width = '10%';
  capturedOcrText = '';

  try {
    showStatus(capStatus, '📸 Taking screenshot...', 'info');
    capProgressFill.style.width = '25%';

    // captureVisibleTab grabs whatever is on screen — fully automatic
    const screenshotDataUrl = await chrome.tabs.captureVisibleTab(null, {
      format: 'jpeg',
      quality: 85,
    });

    if (!screenshotDataUrl) throw new Error('Screenshot failed.');

    showStatus(capStatus, '🤖 Analyzing with Gemini Vision...', 'info');
    capProgressFill.style.width = '50%';

    const response = await chrome.runtime.sendMessage({
      type: 'YOUTUBE_EXTRACT',
      payload: { screenshotDataUrl },
    });

    capProgressFill.style.width = '100%';

    if (response.error) throw new Error(response.error);

    capturedOcrText = response.text;
    showStatus(capStatus, `✅ Text extracted via ${response.provider}`, 'success');
    showResultPanel(capResult, capPreview, capturedOcrText);

  } catch (err) {
    showStatus(capStatus, `❌ ${err.message}`, 'error');
  } finally {
    captureBtn.disabled = false;
    capBtnIcon.textContent = '📸';
    capBtnText.textContent = 'Capture & Extract Text';
    setTimeout(() => { capProgress.classList.remove('visible'); }, 800);
  }
});

// ── Format Notes — sends raw OCR text to AI for clean markdown notes ──
formatNotesBtn.addEventListener('click', async () => {
  if (!capturedOcrText) return;
  const origText = formatNotesBtn.textContent;
  formatNotesBtn.textContent = '⏳...';
  formatNotesBtn.disabled = true;

  try {
    showStatus(capStatus, '📝 Formatting into notes...', 'info');

    const response = await chrome.runtime.sendMessage({
      type: 'FORMAT_NOTES',
      payload: { rawText: capturedOcrText },
    });

    if (response.error) throw new Error(response.error);

    capturedOcrText = response.notes;
    showStatus(capStatus, `✅ Formatted with ${response.provider}`, 'success');
    showResultPanel(capResult, capPreview, capturedOcrText);
  } catch (err) {
    showStatus(capStatus, `❌ ${err.message}`, 'error');
  } finally {
    formatNotesBtn.textContent = origText;
    formatNotesBtn.disabled = false;
  }
});

// ── Copy & Download ──
copyCapBtn.addEventListener('click', () => copyToClipboard(capturedOcrText, copyCapBtn));

downloadCapBtn.addEventListener('click', () => {
  if (!capturedOcrText) return;
  const blob = new Blob([capturedOcrText], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `screen-capture-${Date.now()}.md`;
  a.click();
  URL.revokeObjectURL(url);
});

// ════════════════════════════════════════════════════════════════════════════
// ═══ SHARED HELPERS ═══
// ════════════════════════════════════════════════════════════════════════════

function setExtractLoading(loading) {
  extractBtn.disabled = loading;
  btnIcon.textContent = loading ? '⏳' : '⚡';
  btnText.textContent = loading ? 'Extracting...' : 'Extract Page Data';
  if (loading) setModelBadge('Working...', 'loading');
}

function setDcLoading(loading) {
  deepCaptureBtn.disabled = loading;
  dcBtnIcon.textContent = loading ? '⏳' : '📄';
  dcBtnText.textContent = loading ? 'Capturing...' : 'Capture Full Context';
}

function showStatus(el, msg, type) {
  el.textContent = msg;
  el.className = `status-msg ${type}`;
}

function showResultPanel(section, preview, text) {
  preview.textContent = text.length > 3000 ? text.slice(0, 3000) + '\n\n... (truncated preview)' : text;
  section.classList.add('visible');
}

function setModelBadge(name, state) {
  modelName.textContent = name;
  modelBadge.className = `model-badge ${state}`;
}

async function copyToClipboard(text, btn) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  const orig = btn.textContent;
  btn.textContent = '✅ Copied';
  btn.classList.add('copied');
  setTimeout(() => { btn.textContent = orig; btn.classList.remove('copied'); }, 2000);
}

function getStoredKeys() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['geminiKey', 'hfKey', 'groqKey'], (result) => {
      resolve({ geminiKey: result.geminiKey || '', hfKey: result.hfKey || '', groqKey: result.groqKey || '' });
    });
  });
}

function isRestrictedUrl(url) {
  if (!url) return true;
  return url.startsWith('chrome://') || url.startsWith('chrome-extension://') ||
         url.startsWith('about:') || url.startsWith('edge://') ||
         url.startsWith('brave://') || url.startsWith('devtools://');
}

// Poll chrome.storage.local for a result key (fallback for when sendMessage channel dies)
function waitForStorageResult(key, maxWaitMs = 120000) {
  return new Promise((resolve) => {
    const startTime = Date.now();

    // Also listen for storage changes for faster detection
    const listener = (changes) => {
      if (changes[key]?.newValue) {
        chrome.storage.onChanged.removeListener(listener);
        resolve(changes[key].newValue);
      }
    };
    chrome.storage.onChanged.addListener(listener);

    const poll = () => {
      if (Date.now() - startTime > maxWaitMs) {
        chrome.storage.onChanged.removeListener(listener);
        resolve(null);
        return;
      }
      chrome.storage.local.get([key], (result) => {
        if (result[key]) {
          chrome.storage.onChanged.removeListener(listener);
          resolve(result[key]);
        } else {
          setTimeout(poll, 2000);
        }
      });
    };
    // Start polling after a short delay (give sendMessage a chance first)
    setTimeout(poll, 3000);
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ═══ CONTENT SCRIPTS (injected into target page) ═══
// ════════════════════════════════════════════════════════════════════════════

// Basic grab for AI extraction
function grabPageContent() {
  const url   = window.location.href;
  const title = document.title;
  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('script, style, noscript, nav, footer, iframe, svg').forEach(el => el.remove());
  const text = (clone.innerText || clone.textContent || '')
    .replace(/\s{3,}/g, '\n\n')
    .trim()
    .slice(0, 12000);
  const metaDesc = document.querySelector('meta[name="description"]')?.content || '';
  return { url, title, text, metaDesc };
}

// Deep capture — comprehensive page data extraction
function deepCapturePage() {
  const data = {
    url: window.location.href,
    title: document.title,
    capturedAt: new Date().toISOString(),
  };

  // Meta tags
  const metas = {};
  document.querySelectorAll('meta[name], meta[property]').forEach(m => {
    const key = m.getAttribute('name') || m.getAttribute('property');
    if (key) metas[key] = m.content;
  });
  data.meta = metas;

  // Canonical URL
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) data.canonicalUrl = canonical.href;

  // Favicon
  const favicon = document.querySelector('link[rel="icon"], link[rel="shortcut icon"]');
  if (favicon) data.favicon = favicon.href;

  // Heading structure
  const headings = [];
  document.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(h => {
    const text = h.textContent.trim();
    if (text) headings.push({ level: parseInt(h.tagName[1]), text });
  });
  data.headings = headings;

  // Main text content (cleaned)
  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('script, style, noscript, iframe, svg').forEach(el => el.remove());
  data.textContent = (clone.innerText || '')
    .replace(/\s{3,}/g, '\n\n')
    .trim()
    .slice(0, 50000); // 50k chars for deep capture

  // Links (same-domain + external)
  const baseHost = window.location.hostname;
  const internalLinks = new Set();
  const externalLinks = new Set();
  document.querySelectorAll('a[href]').forEach(a => {
    try {
      const url = new URL(a.href, window.location.origin);
      if (url.hostname === baseHost) {
        internalLinks.add(url.pathname + url.search);
      } else if (url.protocol.startsWith('http')) {
        externalLinks.add(url.href);
      }
    } catch {}
  });
  data.internalLinks = [...internalLinks].slice(0, 100);
  data.externalLinks = [...externalLinks].slice(0, 50);

  // Images with alt text
  const images = [];
  document.querySelectorAll('img[src]').forEach(img => {
    const src = img.src;
    const alt = img.alt?.trim();
    if (src && !src.startsWith('data:')) images.push({ src, alt: alt || undefined });
  });
  data.images = images.slice(0, 30);

  // Tables
  const tables = [];
  document.querySelectorAll('table').forEach(table => {
    const rows = [];
    table.querySelectorAll('tr').forEach(tr => {
      const cells = [];
      tr.querySelectorAll('th, td').forEach(cell => cells.push(cell.textContent.trim()));
      if (cells.some(c => c)) rows.push(cells);
    });
    if (rows.length > 0) tables.push(rows);
  });
  data.tables = tables.slice(0, 10);

  // JSON-LD structured data
  const jsonLd = [];
  document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
    try { jsonLd.push(JSON.parse(s.textContent)); } catch {}
  });
  if (jsonLd.length) data.structuredData = jsonLd;

  // OpenGraph data (already in metas, but let's be explicit)
  const og = {};
  document.querySelectorAll('meta[property^="og:"]').forEach(m => {
    og[m.getAttribute('property')] = m.content;
  });
  if (Object.keys(og).length) data.openGraph = og;

  // Forms (field names/types)
  const forms = [];
  document.querySelectorAll('form').forEach(form => {
    const fields = [];
    form.querySelectorAll('input, select, textarea').forEach(el => {
      fields.push({
        tag: el.tagName.toLowerCase(),
        type: el.type || undefined,
        name: el.name || undefined,
        placeholder: el.placeholder || undefined,
      });
    });
    if (fields.length) forms.push({ action: form.action, method: form.method, fields });
  });
  if (forms.length) data.forms = forms.slice(0, 5);

  return data;
}
