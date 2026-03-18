# SmartScraper Architectural Plan

## Overview
SmartScraper is a Chrome Extension (Manifest V3) designed for AI-powered data extraction from any webpage. It features multi-model fallback, deep page crawling, and screen capture OCR.

## 1. Extension Architecture

The extension consists of three main components:

### A. Popup UI (`popup/`)
- **popup.html/js**: The main interface with tabs for 'Extract', 'Deep Capture', and 'Screen Capture'.
- **settings.html/js**: A dedicated page for managing API keys (Gemini, Groq, Hugging Face).

### B. Background Service Worker (`background/service-worker.js`)
- The central orchestrator that handles message requests from the popup.
- Manages the AI Fallback Chain for extraction and note formatting.
- Executes multi-page crawls during 'Deep Capture'.
- Interfaces with external AI APIs (Google Gemini, Groq, Hugging Face).

### C. Content Scripts (Injected Dynamically)
- **grabPageContent()**: Injected into the active tab to extract the DOM text and basic metadata for standard extraction.
- **deepCapturePage()**: Injected into pages during 'Deep Capture' to extract comprehensive data including JSON-LD, tables, links, images, and form structures.

## 2. Data Flow

1.  **Trigger**: User clicks a button in the Popup (e.g., "Extract Page Data").
2.  **Extraction**: The Popup queries the active tab and injects a content script to capture the DOM.
3.  **Processing**: The Popup sends the captured DOM data to the Background Service Worker.
4.  **AI Execution**:
    -   The Background Worker retrieves stored API keys from `chrome.storage.local`.
    -   It builds a prompt and attempts extraction using the **AI Fallback Chain**.
5.  **Return**: The result (JSON or Markdown) is sent back to the Popup.
6.  **Display**: The Popup displays a preview and provides options to copy or download the data.

## 3. AI Fallback Chain

To ensure reliability, the extension uses a prioritized list of AI providers:
1.  **Google Gemini** (`gemini-2.0-flash`): Primary, fast, large context window.
2.  **Groq** (`llama-3.1-8b-instant`): Secondary, extremely fast.
3.  **Hugging Face Inference API**:
    -   Mistral-7B-Instruct
    -   Zephyr-7B-Beta
    -   Llama-3-8B-Instruct
4.  **Regex Parser**: Final local fallback for basic data extraction (emails, phones, URLs) if all AI providers fail.

## 4. Special Features

### Deep Capture (Multi-page Crawl)
- Navigates through internal links (up to 5 pages) on the same domain.
- Aggregates data into a comprehensive Markdown document.
- Uses `chrome.tabs.update` and `chrome.scripting.executeScript` for programmatic navigation and extraction.

### Screen Capture (OCR + AI Formatting)
- Uses `chrome.tabs.captureVisibleTab` to take a screenshot.
- Sends the image to **Groq Vision** or **Gemini Vision** for OCR.
- Optional **Format Notes** step uses AI to turn raw OCR text into organized Markdown.

## 5. Security & Storage

- **Storage**: API keys and persistent crawl progress are stored in `chrome.storage.local`.
- **Security**: Data is sandboxed to the extension. While keys are stored in plaintext on disk (standard for local-use extensions), they are never exposed to the websites being scraped.
- **Privacy**: No user data is sent to external servers other than the configured AI APIs.

## 6. Directory Structure

```
smartscraper/
├── manifest.json          # Extension Manifest V3
├── background/
│   └── service-worker.js  # Main orchestration logic
├── popup/
│   ├── popup.html/js      # Main UI and interactions
│   └── settings.html/js   # API key management
├── icons/                 # Extension icons
├── templates/             # (Proposed) JSON schemas for site-specific templates
└── README.md              # User instructions
```
