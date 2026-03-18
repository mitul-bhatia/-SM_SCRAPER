// background/service-worker.js
// AI extraction + Deep Capture with multi-page crawl

chrome.runtime.onInstalled.addListener(() => {
  console.log('SmartScraper AI installed.');
});

// ── Listen for messages from popup ───────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'EXTRACT') {
    handleExtraction(message.payload)
      .then(result => sendResponse(result))
      .catch(err  => sendResponse({ error: err.message }));
    return true;
  }

  if (message.type === 'DEEP_CAPTURE') {
    handleDeepCapture(message.payload)
      .then(result => sendResponse(result))
      .catch(err  => sendResponse({ error: err.message }));
    return true;
  }

  if (message.type === 'YOUTUBE_EXTRACT') {
    handleYouTubeExtract(message.payload)
      .then(result => sendResponse(result))
      .catch(err  => sendResponse({ error: err.message }));
    return true;
  }

  if (message.type === 'FORMAT_NOTES') {
    handleFormatNotes(message.payload)
      .then(result => sendResponse(result))
      .catch(err  => sendResponse({ error: err.message }));
    return true;
  }
});

// ════════════════════════════════════════════════════════════════════════════
// ═══ EXTRACT — AI JSON extraction with fallback chain ═══
// ════════════════════════════════════════════════════════════════════════════

async function handleExtraction(pageData) {
  const keys = await getStoredKeys();
  const prompt = buildPrompt(pageData);

  const chain = [
    {
      name: 'Gemini Flash',
      available: !!keys.geminiKey,
      fn: () => callGemini(keys.geminiKey, prompt),
    },
    {
      name: 'Groq Llama 3.3',
      available: !!keys.groqKey,
      fn: () => callGroqExtract(keys.groqKey, prompt),
    },
    {
      name: 'HF Mistral',
      available: !!keys.hfKey,
      fn: () => callHuggingFace(keys.hfKey, 'mistralai/Mistral-7B-Instruct-v0.3', prompt),
    },
    {
      name: 'HF Zephyr',
      available: !!keys.hfKey,
      fn: () => callHuggingFace(keys.hfKey, 'HuggingFaceH4/zephyr-7b-beta', prompt),
    },
    {
      name: 'HF Llama 3',
      available: !!keys.hfKey,
      fn: () => callHuggingFace(keys.hfKey, 'meta-llama/Meta-Llama-3-8B-Instruct', prompt),
    },
    {
      name: 'Regex Parser',
      available: true,
      fn: () => regexFallback(pageData),
    },
  ];

  for (const provider of chain) {
    if (!provider.available) {
      console.log(`[SmartScraper] Skipping ${provider.name} — no key.`);
      continue;
    }
    try {
      console.log(`[SmartScraper] Trying ${provider.name}...`);
      const data = await provider.fn();
      if (data && data.trim()) {
        console.log(`[SmartScraper] ✅ Success with ${provider.name}`);
        return { data, provider: provider.name };
      }
    } catch (err) {
      console.warn(`[SmartScraper] ❌ ${provider.name} failed: ${err.message}`);
    }
  }

  return { error: 'All AI providers failed. Check your API keys in Settings.' };
}

// ════════════════════════════════════════════════════════════════════════════
// ═══ DEEP CAPTURE — Full context extraction for AI training ═══
// ════════════════════════════════════════════════════════════════════════════

async function handleDeepCapture(payload) {
  const { rootPage, crawl, tabId } = payload;
  const pages = [rootPage];

  if (crawl && tabId && rootPage.internalLinks?.length > 0) {
    const baseUrl = new URL(rootPage.url);
    const visited = new Set([baseUrl.pathname + baseUrl.search]);
    const toVisit = rootPage.internalLinks
      .filter(link => !visited.has(link))
      .slice(0, 4); // max 4 more pages

    for (let i = 0; i < toVisit.length; i++) {
      const path = toVisit[i];
      try {
        const fullUrl = baseUrl.origin + path;
        console.log(`[SmartScraper] Crawling (${i + 1}/${toVisit.length}): ${fullUrl}`);

        // Write progress to storage so popup can track even if message channel dies
        await chrome.storage.local.set({
          _dcProgress: { current: i + 1, total: toVisit.length + 1, status: 'crawling' },
        });

        await chrome.tabs.update(tabId, { url: fullUrl });
        await waitForTabLoad(tabId);
        await new Promise(r => setTimeout(r, 500));

        const results = await chrome.scripting.executeScript({
          target: { tabId },
          func: deepCapturePageFn,
        });

        const pageData = results?.[0]?.result;
        if (pageData?.textContent) {
          pages.push(pageData);
          visited.add(path);
        }
      } catch (err) {
        console.warn(`[SmartScraper] Failed to crawl ${path}: ${err.message}`);
      }
    }

    // Navigate back to original URL
    try {
      await chrome.tabs.update(tabId, { url: rootPage.url });
    } catch {}
  }

  const markdown = buildMarkdownDocument(pages);
  const result = { markdown, pagesCapt: pages.length };

  // Always persist result to storage — sendResponse may be stale for long crawls
  await chrome.storage.local.set({
    _dcResult: result,
    _dcProgress: { status: 'done' },
  });

  return result;
}

// ════════════════════════════════════════════════════════════════════════════
// ═══ SCREEN CAPTURE — Screenshot → Vision OCR (Groq → Gemini fallback) ═══
// ════════════════════════════════════════════════════════════════════════════

async function handleYouTubeExtract(payload) {
  const keys = await getStoredKeys();
  const { screenshotDataUrl } = payload;

  if (!keys.groqKey && !keys.geminiKey) {
    return { error: 'No API key available. Add a Groq or Gemini key in Settings.' };
  }

  if (!screenshotDataUrl) {
    return { error: 'No screenshot received.' };
  }

  const base64Data = screenshotDataUrl.split(',')[1];
  const mimeType = screenshotDataUrl.match(/data:([^;]+)/)?.[1] || 'image/jpeg';
  const visionPrompt = 'Extract ALL text, data, numbers, labels, and information visible in this image. Include chart data, statistics, titles, UI text, and any readable content. Return everything as plain text, preserving the structure as much as possible.';

  // Try Groq Vision first (fast, free tier)
  if (keys.groqKey) {
    try {
      console.log('[SmartScraper] Trying Groq Vision...');
      const text = await callGroqVision(keys.groqKey, visionPrompt, base64Data, mimeType);
      if (text?.trim()) return { text, provider: 'Groq Vision' };
    } catch (err) {
      console.warn(`[SmartScraper] Groq Vision failed: ${err.message}`);
    }
  }

  // Fallback to Gemini Vision
  if (keys.geminiKey) {
    try {
      console.log('[SmartScraper] Trying Gemini Vision...');
      const text = await analyzeImageWithGemini(keys.geminiKey, base64Data, mimeType);
      if (text?.trim()) return { text, provider: 'Gemini Vision' };
    } catch (err) {
      console.warn(`[SmartScraper] Gemini Vision failed: ${err.message}`);
    }
  }

  return { error: 'All vision providers failed. Check your API keys and quota.' };
}

// ════════════════════════════════════════════════════════════════════════════
// ═══ FORMAT NOTES — Raw text → Clean Markdown notes ═══
// ════════════════════════════════════════════════════════════════════════════

async function handleFormatNotes(payload) {
  const keys = await getStoredKeys();
  const { rawText } = payload;

  if (!rawText) return { error: 'No text to format.' };

  const notePrompt = `You are a note-taking assistant. Convert this raw extracted text into clean, well-organized Markdown notes. Include all key points, data, statistics, and insights. Use headers, bullet points, and bold for emphasis. Be thorough but concise. Remove any UI artifacts or irrelevant text.\n\nRaw text:\n${rawText.slice(0, 30000)}`;

  // Try Groq first, then Gemini
  if (keys.groqKey) {
    try {
      console.log('[SmartScraper] Formatting notes with Groq...');
      const notes = await callGroq(keys.groqKey, notePrompt);
      if (notes) return { notes, provider: 'Groq' };
    } catch (err) {
      console.warn(`[SmartScraper] Groq failed: ${err.message}`);
    }
  }

  if (keys.geminiKey) {
    try {
      console.log('[SmartScraper] Formatting notes with Gemini...');
      const notes = await callGeminiText(keys.geminiKey, notePrompt);
      if (notes) return { notes, provider: 'Gemini' };
    } catch (err) {
      console.warn(`[SmartScraper] Gemini notes failed: ${err.message}`);
    }
  }

  return { error: 'No AI provider available for formatting. Add a Groq or Gemini key in Settings.' };
}

// Analyze an image with Gemini Vision
async function analyzeImageWithGemini(apiKey, base64Data, mimeType) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: 'Extract ALL text, data, numbers, labels, and information visible in this image. Include chart data, statistics, titles, UI text, and any readable content. Return everything as plain text, preserving the structure as much as possible.' },
          { inline_data: { mime_type: mimeType, data: base64Data } },
        ],
      }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 4096 },
    }),
  }, 30000);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`${res.status}: ${err?.error?.message || res.statusText}`);
  }

  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

// Analyze an image with Groq Vision (llama-4-scout supports image input)
async function callGroqVision(apiKey, prompt, base64Data, mimeType) {
  const res = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Data}` } },
        ],
      }],
      temperature: 0.1,
      max_tokens: 4096,
    }),
  }, 30000);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`${res.status}: ${err?.error?.message || res.statusText}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

// Call Groq for JSON extraction (used in fallback chain)
async function callGroqExtract(apiKey, prompt) {
  const res = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.1-8b-instant',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.1,
      max_tokens: 2048,
    }),
  }, 20000);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Groq API error ${res.status}: ${err?.error?.message || res.statusText}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Groq returned empty response.');
  return cleanJsonResponse(text);
}

// Call Groq chat API (for notes/formatting)
async function callGroq(apiKey, prompt) {
  const res = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      max_tokens: 4096,
    }),
  }, 30000);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`${res.status}: ${err?.error?.message || res.statusText}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

// Call Gemini text-only API
async function callGeminiText(apiKey, prompt) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 4096 },
    }),
  }, 25000);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`${res.status}: ${err?.error?.message || res.statusText}`);
  }

  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

// Deep capture function to inject into pages during crawl
function deepCapturePageFn() {
  const data = {
    url: window.location.href,
    title: document.title,
    capturedAt: new Date().toISOString(),
  };

  const metas = {};
  document.querySelectorAll('meta[name], meta[property]').forEach(m => {
    const key = m.getAttribute('name') || m.getAttribute('property');
    if (key) metas[key] = m.content;
  });
  data.meta = metas;

  const headings = [];
  document.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(h => {
    const text = h.textContent.trim();
    if (text) headings.push({ level: parseInt(h.tagName[1]), text });
  });
  data.headings = headings;

  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('script, style, noscript, iframe, svg').forEach(el => el.remove());
  data.textContent = (clone.innerText || '').replace(/\s{3,}/g, '\n\n').trim().slice(0, 50000);

  const baseHost = window.location.hostname;
  const internalLinks = new Set();
  const externalLinks = new Set();
  document.querySelectorAll('a[href]').forEach(a => {
    try {
      const url = new URL(a.href, window.location.origin);
      if (url.hostname === baseHost) internalLinks.add(url.pathname + url.search);
      else if (url.protocol.startsWith('http')) externalLinks.add(url.href);
    } catch {}
  });
  data.internalLinks = [...internalLinks].slice(0, 100);
  data.externalLinks = [...externalLinks].slice(0, 50);

  const images = [];
  document.querySelectorAll('img[src]').forEach(img => {
    if (img.src && !img.src.startsWith('data:'))
      images.push({ src: img.src, alt: img.alt?.trim() || undefined });
  });
  data.images = images.slice(0, 30);

  const tables = [];
  document.querySelectorAll('table').forEach(table => {
    const rows = [];
    table.querySelectorAll('tr').forEach(tr => {
      const cells = [];
      tr.querySelectorAll('th, td').forEach(cell => cells.push(cell.textContent.trim()));
      if (cells.some(c => c)) rows.push(cells);
    });
    if (rows.length) tables.push(rows);
  });
  data.tables = tables.slice(0, 10);

  const jsonLd = [];
  document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
    try { jsonLd.push(JSON.parse(s.textContent)); } catch {}
  });
  if (jsonLd.length) data.structuredData = jsonLd;

  return data;
}

// Wait for tab to finish loading (with timeout)
function waitForTabLoad(tabId, maxWaitMs = 15000) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const check = () => {
      if (Date.now() - startTime > maxWaitMs) {
        resolve(); // resolve anyway after timeout — try to capture what we can
        return;
      }
      chrome.tabs.get(tabId, (tab) => {
        if (chrome.runtime.lastError) {
          reject(new Error('Tab no longer exists'));
          return;
        }
        if (tab.status === 'complete') resolve();
        else setTimeout(check, 500);
      });
    };
    setTimeout(check, 1500);
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ═══ MARKDOWN DOCUMENT BUILDER ═══
// ════════════════════════════════════════════════════════════════════════════

function buildMarkdownDocument(pages) {
  const root = pages[0];
  const domain = new URL(root.url).hostname;
  const lines = [];

  lines.push(`# ${root.title || domain}`);
  lines.push('');
  lines.push(`> Deep capture of **${domain}** — ${pages.length} page${pages.length > 1 ? 's' : ''} captured`);
  lines.push(`> Generated: ${new Date().toISOString()}`);
  lines.push('');

  // Site-level metadata
  if (root.meta) {
    const desc = root.meta.description || root.meta['og:description'] || '';
    if (desc) {
      lines.push(`## Overview`);
      lines.push('');
      lines.push(desc);
      lines.push('');
    }
  }

  // OpenGraph summary
  if (root.openGraph) {
    const og = root.openGraph;
    if (og['og:site_name'] || og['og:type']) {
      lines.push('## Site Info');
      lines.push('');
      if (og['og:site_name']) lines.push(`- **Site Name:** ${og['og:site_name']}`);
      if (og['og:type']) lines.push(`- **Type:** ${og['og:type']}`);
      if (og['og:locale']) lines.push(`- **Locale:** ${og['og:locale']}`);
      lines.push('');
    }
  }

  // Structured data (JSON-LD)
  if (root.structuredData?.length) {
    lines.push('## Structured Data (JSON-LD)');
    lines.push('');
    lines.push('```json');
    lines.push(JSON.stringify(root.structuredData, null, 2));
    lines.push('```');
    lines.push('');
  }

  // Each page's content
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const isRoot = i === 0;

    lines.push(`---`);
    lines.push('');
    lines.push(`## ${isRoot ? '📄 Main Page' : `📄 Page ${i + 1}`}: ${page.title || 'Untitled'}`);
    lines.push('');
    lines.push(`**URL:** ${page.url}`);
    lines.push('');

    // Heading outline
    if (page.headings?.length > 0) {
      lines.push('### Page Structure');
      lines.push('');
      for (const h of page.headings) {
        const indent = '  '.repeat(h.level - 1);
        lines.push(`${indent}- ${h.text}`);
      }
      lines.push('');
    }

    // Main text content
    if (page.textContent) {
      lines.push('### Content');
      lines.push('');
      lines.push(page.textContent);
      lines.push('');
    }

    // Tables
    if (page.tables?.length > 0) {
      lines.push('### Tables');
      lines.push('');
      for (const table of page.tables) {
        if (table.length === 0) continue;
        // First row as header
        const header = table[0];
        lines.push('| ' + header.join(' | ') + ' |');
        lines.push('| ' + header.map(() => '---').join(' | ') + ' |');
        for (let r = 1; r < table.length; r++) {
          lines.push('| ' + table[r].join(' | ') + ' |');
        }
        lines.push('');
      }
    }

    // Images
    if (page.images?.length > 0) {
      const imagesWithAlt = page.images.filter(img => img.alt);
      if (imagesWithAlt.length > 0) {
        lines.push('### Images');
        lines.push('');
        for (const img of imagesWithAlt) {
          lines.push(`- **${img.alt}**: ${img.src}`);
        }
        lines.push('');
      }
    }
  }

  // External links section
  const allExternal = new Set();
  for (const page of pages) {
    (page.externalLinks || []).forEach(l => allExternal.add(l));
  }
  if (allExternal.size > 0) {
    lines.push('---');
    lines.push('');
    lines.push('## External Links');
    lines.push('');
    for (const link of allExternal) {
      lines.push(`- ${link}`);
    }
    lines.push('');
  }

  // Internal links not crawled
  if (root.internalLinks?.length > 0) {
    lines.push('## Site Pages (discovered)');
    lines.push('');
    const origin = new URL(root.url).origin;
    for (const path of root.internalLinks.slice(0, 30)) {
      lines.push(`- ${origin}${path}`);
    }
    lines.push('');
  }

  // Forms
  if (root.forms?.length) {
    lines.push('## Forms');
    lines.push('');
    for (const form of root.forms) {
      lines.push(`- **Action:** ${form.action || 'N/A'} (${form.method || 'GET'})`);
      for (const f of form.fields) {
        lines.push(`  - ${f.tag}${f.type ? `[${f.type}]` : ''}: ${f.name || f.placeholder || '(unnamed)'}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

// ════════════════════════════════════════════════════════════════════════════
// ═══ AI API CALLS ═══
// ════════════════════════════════════════════════════════════════════════════

function buildPrompt(pageData) {
  return `You are a precise data extraction assistant.
Extract ALL meaningful structured information from this webpage content.
Return ONLY a valid JSON object. No markdown code blocks. No explanation. No preamble.

Rules:
- Use clear, descriptive key names
- Group related fields logically
- Include ALL visible data (numbers, names, descriptions, stats, links, dates)
- If a field is missing, omit it (don't include nulls)
- For lists, use arrays

URL: ${pageData.url}
Page Title: ${pageData.title}
Meta Description: ${pageData.metaDesc || 'N/A'}

Page Content:
${pageData.text}

Respond with ONLY the JSON object:`;
}

async function callGemini(apiKey, prompt) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 2048 },
    }),
  }, 20000);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Gemini API error ${res.status}: ${err?.error?.message || res.statusText}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned empty response.');
  return cleanJsonResponse(text);
}

async function callHuggingFace(apiKey, model, prompt) {
  const endpoint = `https://api-inference.huggingface.co/models/${model}`;

  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      inputs: prompt,
      parameters: { max_new_tokens: 1500, temperature: 0.1, return_full_text: false },
    }),
  }, 35000);

  if (res.status === 503) throw new Error(`${model} is loading (cold start).`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`HF error ${res.status}: ${err?.error || res.statusText}`);
  }

  const data = await res.json();
  let text = '';
  if (Array.isArray(data)) text = data[0]?.generated_text || '';
  else text = data?.generated_text || '';
  if (!text) throw new Error(`${model} returned empty response.`);
  return cleanJsonResponse(text);
}

function regexFallback(pageData) {
  const text = pageData.text;
  const result = {
    _extracted_by: 'regex_fallback',
    url: pageData.url,
    title: pageData.title,
    meta_description: pageData.metaDesc || undefined,
  };

  const emails = [...new Set(text.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g) || [])];
  if (emails.length) result.emails = emails;

  const phones = [...new Set(text.match(/(\+?\d[\d\s\-().]{7,}\d)/g) || [])].slice(0, 5);
  if (phones.length) result.phones = phones;

  const urls = [...new Set(text.match(/https?:\/\/[^\s"'<>]+/g) || [])].slice(0, 10);
  if (urls.length) result.links = urls;

  const money = [...new Set(text.match(/\$[\d.,]+[MBKmb]?/g) || [])].slice(0, 10);
  if (money.length) result.monetary_values = money;

  const years = [...new Set(text.match(/\b(19|20)\d{2}\b/g) || [])];
  if (years.length) result.years_mentioned = years;

  result.content_preview = text.slice(0, 500);
  return JSON.stringify(result, null, 2);
}

// ════════════════════════════════════════════════════════════════════════════
// ═══ UTILITIES ═══
// ════════════════════════════════════════════════════════════════════════════

function cleanJsonResponse(text) {
  let clean = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  const start = clean.indexOf('{');
  const end   = clean.lastIndexOf('}');
  if (start !== -1 && end !== -1) {
    clean = clean.slice(start, end + 1);
  }

  JSON.parse(clean); // validates — throws if invalid
  return clean;
}

function fetchWithTimeout(url, options, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

function getStoredKeys() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['geminiKey', 'hfKey', 'groqKey'], (result) => {
      resolve({ geminiKey: result.geminiKey || '', hfKey: result.hfKey || '', groqKey: result.groqKey || '' });
    });
  });
}
