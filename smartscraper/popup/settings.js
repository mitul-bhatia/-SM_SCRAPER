// settings.js — handles API key storage and configuration

const geminiKeyInput  = document.getElementById('geminiKey');
const hfKeyInput      = document.getElementById('hfKey');
const groqKeyInput    = document.getElementById('groqKey');
const crawlLimitInput = document.getElementById('crawlLimit');
const frameCountInput = document.getElementById('frameCount');
const saveBtn         = document.getElementById('saveBtn');
const clearBtn        = document.getElementById('clearBtn');
const toast           = document.getElementById('toast');

// ── Load saved settings on open ───────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get(['geminiKey', 'hfKey', 'groqKey', 'crawlLimit', 'frameCount'], (result) => {
    if (result.geminiKey) geminiKeyInput.value = result.geminiKey;
    if (result.hfKey)     hfKeyInput.value     = result.hfKey;
    if (result.groqKey)   groqKeyInput.value   = result.groqKey;
    if (result.crawlLimit) crawlLimitInput.value = result.crawlLimit;
    if (result.frameCount) frameCountInput.value = result.frameCount;
  });
});

// ── Toggle key visibility ─────────────────────────────────────────────────
document.querySelectorAll('.toggle-vis').forEach(btn => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.target);
    if (input.type === 'password') {
      input.type = 'text';
      btn.textContent = '🙈';
    } else {
      input.type = 'password';
      btn.textContent = '👁';
    }
  });
});

// ── Save settings ─────────────────────────────────────────────────────────
saveBtn.addEventListener('click', () => {
  const geminiKey  = geminiKeyInput.value.trim();
  const hfKey      = hfKeyInput.value.trim();
  const groqKey    = groqKeyInput.value.trim();
  const crawlLimit = Math.min(20, Math.max(1, parseInt(crawlLimitInput.value) || 5));
  const frameCount = Math.min(10, Math.max(1, parseInt(frameCountInput.value) || 5));
  crawlLimitInput.value = crawlLimit;
  frameCountInput.value = frameCount;

  if (!geminiKey && !hfKey && !groqKey) {
    showToast('⚠️ Enter at least one API key.', 'error');
    return;
  }

  chrome.storage.local.set({ geminiKey, hfKey, groqKey, crawlLimit, frameCount }, () => {
    if (chrome.runtime.lastError) {
      showToast('❌ Failed to save: ' + chrome.runtime.lastError.message, 'error');
    } else {
      showToast('✅ Settings saved!');
    }
  });
});

// ── Clear keys ────────────────────────────────────────────────────────────
clearBtn.addEventListener('click', () => {
  if (!confirm('Are you sure you want to clear all saved API keys?')) return;
  chrome.storage.local.remove(['geminiKey', 'hfKey', 'groqKey'], () => {
    geminiKeyInput.value = '';
    hfKeyInput.value     = '';
    groqKeyInput.value   = '';
    showToast('🗑 Keys cleared.', 'error');
  });
});

// ── Toast helper ──────────────────────────────────────────────────────────
function showToast(msg, type = 'success') {
  toast.textContent = msg;
  toast.className = `toast show ${type === 'error' ? 'error' : ''}`;
  setTimeout(() => { toast.className = 'toast'; }, 3000);
}
