# Project Context

## Overview
<!-- What is this project? One-liner description -->


## Goal
<!-- What problem does this solve? What's the end result you want? -->


## Target Users
<!-- Who will use this? -->


## Features
<!-- List the main features / functionality -->
-
-
-

## Tech Stack
<!-- Languages, frameworks, libraries, APIs, etc. -->
- Frontend:
- Backend:
- Database:
- APIs:
- Other:

## Architecture
<!-- How do the pieces fit together? Data flow, key components -->


## Pages / Views
<!-- List the screens or views in the app -->
-
-
-

## Data Model
<!-- What data are you storing / working with? Key entities and fields -->


## Third-Party Integrations
<!-- Any external services, APIs, auth providers, etc. -->


## Design / UI Notes
<!-- Colors, layout preferences, inspiration links, etc. -->


## Constraints / Requirements
<!-- Deadlines, browser support, performance targets, etc. -->


## Current Status
<!-- What's done, what's in progress, what's left -->


## References
<!-- Links, docs, screenshots, mockups, etc. -->


## Notes
<!-- Anything else that doesn't fit above -->

Great idea! Let's think through this properly before touching any code. Here's how I'd break down the problem:

## The Core Challenge

Websites like Crunchbase have two types of content:

1. **Static HTML** — visible in the DOM, scrapeable directly
2. **Dynamic/Gated content** — loaded via APIs, behind login walls, or rendered by JavaScript after page load

The image you shared is a perfect example — some data is visible (Growth Score, CB Rank, Total Funding), but the juicy stuff (contacts, financials) is locked behind Crunchbase Pro.

---

## How the Extension Would Work — 3 Layers

**Layer 1 — DOM Scraper (the foundation)**
The extension injects a content script into whatever page you're on, grabs the raw HTML/DOM, and extracts all visible text, tables, numbers, labels. This works on *any* website instantly.

**Layer 2 — AI Extraction (the brain)**
Raw DOM is noisy. You pass it to Claude (via API) with a prompt like *"extract all company data from this HTML as structured JSON"* — and it figures out what's a label vs a value, ignores nav/footer junk, and returns clean data.

**Layer 3 — Schema Mapping (your output)**
You define what you want — e.g. for Crunchbase: `{company, funding, founded, employees, score}` — and the AI maps the extracted data into your schema. Works even if the website redesigns.

---

## Tech Stack I'd Recommend

| Component | Choice | Why |
|---|---|---|
| Extension framework | Vanilla JS (Manifest V3) | No overhead, full Chrome API access |
| Scraping | `document.body.innerText` + `innerHTML` | Gets everything visible |
| AI brain | Claude API (claude-sonnet-4) | Best at structured extraction |
| Storage | Chrome `storage.sync` | Saves your extracted data across sessions |
| Export | JSON / CSV download | Easy to use elsewhere |

---

## The Big Questions to Decide Before We Code

Let me ask a few things to nail the design:Once you answer these, I can map out the exact architecture and we can start building it piece by piece. The good news — this is totally buildable, and the AI layer means it'll work on *any* website without writing custom scrapers for each one. 🚀



Smart thinking — multi-model fallback is actually more robust than relying on one API. Let me map out how the fallback chain would work.

---

## The AI Fallback Chain

```
User clicks Extract
        │
        ▼
┌───────────────────┐
│  GEMINI API       │  ← Primary (fast, great at structured extraction)
│  gemini-1.5-flash │    Your Gemini key
└────────┬──────────┘
         │ fails / rate limited / timeout
         ▼
┌───────────────────┐
│  HUGGING FACE     │  ← Fallback 1
│  Mistral-7B /     │    Your HF key
│  Zephyr-7B        │
└────────┬──────────┘
         │ fails
         ▼
┌───────────────────┐
│  HUGGING FACE     │  ← Fallback 2
│  Llama-3-8B       │    Same HF key, different model
└────────┬──────────┘
         │ all fail
         ▼
┌───────────────────┐
│  REGEX FALLBACK   │  ← Last resort, no AI
│  Basic text parse │    Always works
└───────────────────┘
```

---

## Best Models for This Task

| Priority | Model | Why Good for Scraping |
|---|---|---|
| 1st | `gemini-1.5-flash` | Fast, cheap, huge context window (handles big pages) |
| 2nd | `mistralai/Mistral-7B-Instruct-v0.3` | Great instruction following on HF |
| 3rd | `HuggingFaceH4/zephyr-7b-beta` | Reliable JSON output |
| 4th | `meta-llama/Meta-Llama-3-8B-Instruct` | Strong fallback |
| Last | Regex parser | No AI, just text extraction |

---

## The Fallback Logic in Code (preview)

```js
const AI_PROVIDERS = [
  {
    name: "Gemini",
    call: (prompt) => callGemini(prompt),        // your Gemini key
  },
  {
    name: "HF-Mistral",
    call: (prompt) => callHuggingFace(prompt, "mistralai/Mistral-7B-Instruct-v0.3"),
  },
  {
    name: "HF-Zephyr", 
    call: (prompt) => callHuggingFace(prompt, "HuggingFaceH4/zephyr-7b-beta"),
  },
  {
    name: "HF-Llama3",
    call: (prompt) => callHuggingFace(prompt, "meta-llama/Meta-Llama-3-8B-Instruct"),
  },
  {
    name: "Regex",
    call: (text) => regexFallback(text),          // no API needed
  }
];

async function extractWithFallback(pageContent) {
  for (const provider of AI_PROVIDERS) {
    try {
      const result = await provider.call(pageContent);
      if (result) return { data: result, usedProvider: provider.name };
    } catch (err) {
      console.warn(`${provider.name} failed, trying next...`);
      continue;
    }
  }
}
```

---

## One Thing to Flag ⚠️

Hugging Face free inference API has **cold starts** — the model can take 20-30 seconds to wake up if it hasn't been used recently. The fix:

- **Gemini goes first** (always warm, always fast)
- HF models only kick in if Gemini fails
- Show a status message in the popup like *"Gemini failed, trying backup model..."* so you know what's happening

---

## Ready to confirm the final plan?Answer these and we code immediately — starting with `manifest.json` and working through every file. 🚀
Q: Which fallback order do you prefer?
A: Gemini → HF Mistral → HF Zephyr → HF Llama3 → Regex

Q: Should the extension have a settings page to store your API keys?
A: Yes — enter keys in popup settings page, option one is correct but you hav to understnad once i give mine to the exttensio it should have itand save it , not like all the ltimei am giving it again and agian , it cn store some where in the local browser that we can dicuss but pls mention where, cuase we need to also look for the security issue

Q: Which site templates to build first? (Select all that apply)
A: Any site (free-form only)


Great, let me address the security question first, then we build everything.

---

## Where Keys Are Stored & Security Reality

**`chrome.storage.local`** — this is what we'll use. Here's what you need to know:

| | Detail |
|---|---|
| **Where** | Chrome's profile folder on your disk (`AppData/Local/Google/Chrome/...`) |
| **Who can read** | Only this extension — fully sandboxed from websites |
| **Encrypted?** | No — it's plaintext on disk. Fine for personal use, not for distributing the extension publicly |
| **Survives restart?** | Yes — enter once, stored forever until you clear it |
| **Risk** | Someone with physical access to your PC *could* dig it out — same risk as any locally stored password |

**Bottom line:** For personal use only — totally fine. We'll also add a "Clear Keys" button so you can wipe them anytime.

---

Now let's build the whole thing. Every file, fully working.Now let me create a simple icon and a README, then zip everything:Your extension is ready. Here's exactly what was built and how to install it:

---

## Install in 3 Steps

1. **Unzip** the downloaded file
2. Go to `chrome://extensions` → enable **Developer Mode** (top right toggle)
3. Click **"Load unpacked"** → select the `smartscraper` folder

---

## What's Inside

**`service-worker.js`** — The full fallback chain. Gemini goes first (fast, 20s timeout), then HF Mistral/Zephyr/Llama (35s timeout each to handle cold starts), then regex as the indestructible last resort. Each failure is logged to console so you can always see what happened.

**`popup.html/js`** — Clean dark UI. Shows which AI model was actually used, live status while working, result preview, and one-click copy.

**`settings.html/js`** — Enter your keys once, they're saved to `chrome.storage.local` and never asked for again. Show/hide password toggle, save button, and a clear button in case you need to wipe them.

**Key security detail:** Keys live in Chrome's sandboxed local storage — only this extension can read them, not any website you visit.

---

## First Run Checklist

- Open Settings (⚙️) → paste your Gemini key + HuggingFace key → Save
- Go to Crunchbase (or any page) → click ⚡ → click Extract
- The badge will show which model ran (e.g. "Gemini Flash")