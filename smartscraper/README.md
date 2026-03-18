# ⚡ SmartScraper — Chrome Extension

Extract structured data from **any website** using AI, plus capture full page context for AI training/documentation.

---

## 🚀 Installation

1. Open Chrome → go to `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** → select the `smartscraper` folder
4. The ⚡ icon appears in your toolbar

---

## 🔑 First Setup

1. Click ⚡ icon → click ⚙ (settings)
2. Enter your **Gemini API key** → [Get free key](https://aistudio.google.com/app/apikey)
3. Enter your **HuggingFace key** (optional backup) → [Get key](https://huggingface.co/settings/tokens)
4. Click **Save** — stored once, never asked again

---

## Two Modes

### ⚡ Extract (Tab 1)
Quick AI-powered JSON extraction from any page.
- Click **Extract Page Data** → AI returns structured JSON
- Copy to clipboard with one click
- Fallback chain: Gemini → HF Mistral → HF Zephyr → HF Llama3 → Regex

### 📄 Deep Capture (Tab 2)
Comprehensive page context capture for AI training/documentation.
- Captures: text, headings, meta tags, OpenGraph, JSON-LD, tables, links, images, forms
- **Crawl mode**: follow same-domain links (up to 5 pages)
- Output: rich Markdown document
- Copy to clipboard or download as `.md` file
- Use to feed AI models context about a product/website you're learning

---

## 🔄 AI Fallback Chain

| Priority | Model | API |
|---|---|---|
| 1 | Gemini 1.5 Flash | Gemini (primary) |
| 2 | Mistral-7B-Instruct | HuggingFace |
| 3 | Zephyr-7B-Beta | HuggingFace |
| 4 | Llama-3-8B-Instruct | HuggingFace |
| 5 | Regex Parser | No API needed |

---

## 🔒 Security

- Keys stored in `chrome.storage.local` — sandboxed to this extension only
- No data sent anywhere except the AI APIs you configured
- **Clear Keys** button to wipe anytime
- Personal use only

---

## 📁 Files

```
smartscraper/
├── manifest.json
├── popup/
│   ├── popup.html          Main UI (Extract + Deep Capture tabs)
│   ├── popup.js            All popup logic
│   ├── settings.html       API keys & configuration
│   └── settings.js         Settings logic
├── background/
│   └── service-worker.js   AI fallback chain + deep capture + crawl
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```
