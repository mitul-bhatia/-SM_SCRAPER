# SmartScraper AI Architecture

SmartScraper is a Chrome Extension (Manifest V3) designed for AI-powered data extraction and deep page context capture. It leverages a multi-model AI fallback chain to ensure reliability and high-quality structured output.

## 🏗 Component Diagram

The following diagram illustrates the relationship between the extension's internal components, Chrome APIs, and external AI services.

```mermaid
graph TD
    subgraph "Chrome Extension Environment"
        UI["Popup UI (popup.html/js)"]
        Settings["Settings (settings.html/js)"]
        SW["Service Worker (service-worker.js)"]
        Storage[("chrome.storage.local")]
    end

    subgraph "Active Browser Tab"
        CS["Content Scripts (injected functions)"]
        DOM["Webpage DOM"]
    end

    subgraph "External AI Services"
        Gemini["Google Gemini API"]
        Groq["Groq Cloud API"]
        HF["Hugging Face Inference API"]
    end

    UI <-->|chrome.runtime.sendMessage| SW
    Settings <-->|chrome.storage| Storage
    SW <-->|chrome.storage| Storage
    SW -->|chrome.scripting.executeScript| CS
    CS <-->|Reads/Captures| DOM
    SW <-->|fetch| Gemini
    SW <-->|fetch| Groq
    SW <-->|fetch| HF
```

---

## 🔄 Workflow Sequences

### 1. Extract Workflow (Tab 1)
Extracts structured JSON from the current page using AI.

```mermaid
sequenceDiagram
    participant P as Popup (popup.js)
    participant CS as Content Script (grabPageContent)
    participant SW as Service Worker (service-worker.js)
    participant AI as AI Providers

    P->>P: User clicks "Extract"
    P->>CS: chrome.scripting.executeScript
    CS-->>P: Returns pageData (text, meta, title)
    P->>SW: sendMessage({type: 'EXTRACT', payload: pageData})
    SW->>SW: buildPrompt(pageData)
    loop Fallback Chain (Gemini -> Groq -> HF -> Regex)
        SW->>AI: fetch(API_KEY, prompt)
        AI-->>SW: Returns response
        Note right of SW: Stop at first success
    end
    SW-->>P: {data: JSON, provider: modelName}
    P->>P: Display & Copy to Clipboard
```

### 2. Deep Capture Workflow (Tab 2)
Captures comprehensive page data (headings, links, tables, images, JSON-LD) across multiple pages.

```mermaid
sequenceDiagram
    participant P as Popup (popup.js)
    participant SW as Service Worker (service-worker.js)
    participant T as Browser Tabs

    P->>P: User clicks "Deep Capture" (Crawl ON)
    P->>SW: sendMessage({type: 'DEEP_CAPTURE', crawl: true})
    SW->>SW: Initialize visited set
    loop Max 5 pages
        SW->>T: chrome.tabs.update(nextUrl)
        T->>T: Wait for Tab Load
        SW->>T: executeScript(deepCapturePageFn)
        T-->>SW: returns deepPageData
        SW->>SW: storage.set({_dcProgress: ...})
        Note over P,SW: Popup updates UI via storage listener
    end
    SW->>SW: buildMarkdownDocument(allCollectedPages)
    SW->>SW: storage.set({_dcResult: markdown})
    SW-->>P: {markdown: ..., pagesCapt: ...}
    P->>P: Show Result & Enable Download
```

---

## 🤖 AI Fallback Chain

To maximize uptime and capability, the extension uses a prioritized fallback system:

1.  **Google Gemini 1.5/2.0 Flash**: Primary model. Fast, high rate limits, and massive context window.
2.  **Groq (Llama 3.1/3.3)**: Secondary fallback for extraction and primary for vision/notes if Gemini is unavailable. Extremely fast inference.
3.  **Hugging Face Inference API**: Tertiary fallback using open-source models (Mistral, Zephyr, Llama 3).
4.  **Regex Parser**: Final fail-safe. No AI required; extracts emails, phones, and links using pattern matching.

---

## 🔒 Security & Storage

-   **Sandboxed Storage**: All API keys and settings are stored in `chrome.storage.local`. This data is sandboxed to the extension and cannot be accessed by websites.
-   **Direct API Communication**: API calls are made directly from the Service Worker to the AI providers. No third-party proxy is used.
-   **Clearance**: A "Clear Keys" button in settings allows users to immediately wipe all sensitive data from the browser profile.
