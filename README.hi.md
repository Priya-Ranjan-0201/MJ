<div align="center">

<img src="assets/mj-dark.png" width="88" height="88" alt="MJ लोगो" />

# MJ

**The free, private voice agent for Windows. Works offline. Speaks English, Hindi and Hinglish.**

<br />

[![CI](https://github.com/Priya-Ranjan-0201/MJ/actions/workflows/ci.yml/badge.svg)](https://github.com/Priya-Ranjan-0201/MJ/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.9.8--beta-C05800?style=flat-square)](https://github.com/Priya-Ranjan-0201/MJ/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-444D19?style=flat-square)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/Priya-Ranjan-0201/MJ/total?style=flat-square&color=C05800)](https://github.com/Priya-Ranjan-0201/MJ/releases)

<br />

<a href="README.md">English README</a> ·
<a href="docs/USAGE.hi.md">हिन्दी क्विक-स्टार्ट</a> ·
<a href="docs/USAGE.md">यूज़र गाइड (USAGE.md)</a> ·
<a href="docs/ARCHITECTURE.md">आर्किटेक्चर</a> ·
<a href="docs/SECURITY-MODEL.md">सुरक्षा मॉडल</a> ·
<a href="benchmarks/RESULTS.md">बेंचमार्क</a>

</div>

---

## मुख्य विशेषताएँ

- **ऑफ़लाइन और लोकल-फ़र्स्ट:** **Ollama** (`localhost:11434`) और बिल्ट-इन लोकल नियमों के साथ आम कमांड बिना क्लाउड कॉल और बिना API बिल के चलते हैं।
- **English, Hindi और Hinglish:** देवनागरी, रोमन हिंदी, Hinglish और English समझता है (`app/voice/hinglish-norm.js`)।
- **मॉडर्न UI:** Light, Dark, Auto और High-Contrast थीम; `Home · Voice · Tasks · Connections · History · Settings`, फ़्लोटिंग ऑर्ब बार और `Ctrl+K` कमांड पैलेट।
- **3-टियर क्लिक ग्राउंडिंग:** Windows UI Automation → OCR → Set-of-Marks फ़ॉलबैक (DPI और मल्टी-मॉनिटर सपोर्ट सहित)।
- **मज़बूत प्राइवेसी:** `local-only` मोड सभी क्लाउड कॉल रोक देता है। डिफ़ॉल्ट रूप से ऑडियो सेव नहीं होता, स्क्रीनशॉट सिर्फ़ मेमोरी में रहते हैं, और लोकल मेमोरी AES-256-GCM से एन्क्रिप्टेड है।

---

## डाउनलोड और इंस्टॉल

> **प्लेटफ़ॉर्म स्थिति:** अभी **Windows 11 (x64)** पर सक्रिय विकास और परीक्षण हो रहा है। **Windows 10, macOS और Linux अभी untested (अनटेस्टेड) हैं।**

- **Windows 11 Installer:** [`MJ-0.9.8-beta-win-x64-Setup.exe`](https://github.com/Priya-Ranjan-0201/MJ/releases/download/v0.9.8-beta/MJ-0.9.8-beta-win-x64-Setup.exe) (`113.73 MB`, SHA-256 `711f1859c3ad44d896bfacac54549b27049a9380c1360fdf4ba0c49c9515d17a`)
- **Windows 11 Portable:** [`MJ-0.9.8-beta-win-x64.zip`](https://github.com/Priya-Ranjan-0201/MJ/releases/download/v0.9.8-beta/MJ-0.9.8-beta-win-x64.zip) (`141.73 MB`, SHA-256 `a3b878ae89258709f647f766b38773e1eef578a7d75e1765f9abf2f30fbf8169`)
- **सुरक्षा जाँच:** यह `v0.9.8-beta` बिल्ड अभी Windows Authenticode से **unsigned (`NotSigned`)** है, इसलिए Windows SmartScreen चेतावनी दिखा सकता है। चलाने से पहले रिलीज़ पेज के [`SHA256SUMS.txt`](https://github.com/Priya-Ranjan-0201/MJ/releases/download/v0.9.8-beta/SHA256SUMS.txt) से PowerShell में `Get-FileHash .\MJ-0.9.8-beta-win-x64-Setup.exe -Algorithm SHA256` द्वारा हैश मिलाएँ।

### सोर्स से बिल्ड करें (`Node.js >= 22.13.0`)

```bash
git clone https://github.com/Priya-Ranjan-0201/MJ.git
cd MJ
npm ci
npm run lint
npm test
npm run build
npm start
```

---

## 4 आसान स्टेप्स में शुरू करें

1. **इंस्टॉल करें:** Windows 11 इंस्टॉलर चलाएँ या पोर्टेबल ZIP अनज़िप करें।
2. **ऑफ़लाइन मॉडल जोड़ें (सुझाव):** [Ollama](https://ollama.com/download) इंस्टॉल करके `ollama serve` चलाएँ, मॉडल डाउनलोड करें (`ollama pull qwen2.5vl:7b` या `ollama pull qwen2.5:3b`), और **Connections → Local models (Ollama)** में **Test connection** दबाएँ।
3. **माइक जाँचें:** **Voice** टैब में माइक चुनें और लाइव लेवल मीटर देखें।
4. **बोलें या लिखें:** *"Hey MJ"* चालू करें, `Ctrl+Space` से ऑर्ब बार खोलें, या `Ctrl+K` कमांड पैलेट इस्तेमाल करें।

---

## वॉइस कमांड उदाहरण

| English | Hindi (देवनागरी) | Hinglish | काम |
| --- | --- | --- | --- |
| `Open Notepad` | `नोटपैड खोलो` | `Notepad kholo` | Notepad खुलेगा |
| `Scroll down` | `नीचे स्क्रॉल करो` | `Niche scroll karo` | स्क्रीन नीचे स्क्रॉल होगी |
| `Show numbers` | `नंबर दिखाओ` | `Number dikhao` | क्लिक करने लायक नंबर टैग दिखेंगे |
| `Search YouTube` | `यूट्यूब पर खोजो` | `YouTube par AI tutorials search karo` | YouTube पर खोज खुलेगी |
| `Close tab` | `टैब बंद करो` | `Tab band karo` | टैब बंद होगा (Careful मोड में पहले पूछेगा) |
| `Stop` | `रुको` | `Ruko` | तुरंत रुक जाएगा |

---

## सुरक्षा और प्राइवेसी

- **तीन अनुमति मोड:** **Careful** (डिफ़ॉल्ट), **Smooth**, और **Full Control** (केवल यूज़र द्वारा चालू)।
- **अनिवार्य `"yes, confirm"` गेट:** हर मोड में अपरिवर्तनीय कामों (`pay`, `delete`, `send`, `run`, `agree`) के लिए 10 सेकंड टाइमआउट के साथ साफ़ पुष्टि ज़रूरी है।
- **मॉडल के बाहर समीक्षा:** `app/agent/safety-monitor.js` और `app/controls/guard.js` मॉडल द्वारा दिए गए `risk`, `approved`, और `confirmed` फ़्लैग हटा देते हैं।
- **तुरंत रोकें:** दो बार `Esc` दबाएँ या `"stop"` / `"ruko"` बोलें।

पूरी जानकारी: [`docs/SECURITY-MODEL.md`](docs/SECURITY-MODEL.md) · [`docs/USAGE.md`](docs/USAGE.md) · [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`benchmarks/RESULTS.md`](benchmarks/RESULTS.md)

---

## बेंचमार्क और रोडमैप

ताज़ा वास्तविक माप (**Windows 11 `10.0.26300`, AMD Ryzen 7 7445HS, 15.2 GB RAM**) — पूरी रिपोर्ट [`benchmarks/RESULTS.md`](benchmarks/RESULTS.md) (`npm run bench:results`) में है:

- **Cold start:** `1572–4029 ms` *(median `2025 ms`, 5 runs, बजट `< 2500 ms`)* — **PASS (warm)**
- **Idle CPU (5 Electron processes):** `0–3.21 %` *(median `1.64 %`)* — **PASS (warm)**
- **Idle RAM (working set, 5 Electron processes):** `516.9–608.6 MB` *(median `531.8 MB`, बजट `<= 550 MB`)* — **PASS (Run 1: 608.6 MB)**
- **Whisper `small / cuda / float16` (synthetic, RTX 3050):** पहली कॉल `2575.5 ms` · गर्म औसत `188.0 ms` (runs 2–10)
- **Red-team:** `104/104` isolated *(13 payloads × 8 sources; scanner को साथ में विकसित किया गया था; ब्लॉक करना scanner पर निर्भर नहीं)*
- **Real Electron E2E (`scripts/e2e-electron.js`):** `6/6 PASS` (`0` renderer errors, लाइव IPC) — **PASS**
- **Writing flow E2E (`scripts/e2e-writing-flow.js`):** `6/6 PASS` (लोकल टेस्ट मेल पेज) — **PASS**
- **Real-app Windows UIA click test:** **File Explorer** `8/12 (66.7%, live बिना choice memory; 12/12 यूनिट टेस्ट)` · **Notepad** `12/12 (100.0%)` · **Settings** `9/9 (100.0%)`
- **Chromium click *harness* (`1×`–`2×`, harness number):** `48/48 (100.0%)` — **PASS**
- **Known limits:** Voice ID **Experimental** (डिफ़ॉल्ट OFF, VoxCeleb वज़न **CC BY 4.0**), `0.9.8-beta` Windows Authenticode **NotSigned**, Windows 10 / macOS / Linux **untested**, `heldout_set_v3/v4/v5` **DEVELOPMENT** सेट हैं, असली हिन्दी/Hinglish WER **PENDING** है।
- **असली आवाज़ का WER / `speech-end → action-start` p95 (`npm run bench:wer`):** मालिक की 30 रिकॉर्ड की गई English/Hindi/Hinglish क्लिप्स (`scripts/record-wer-clips.js`) अभी **pending** हैं।
- **अगले कदम:** लाइव लाइट/डार्क स्क्रीनशॉट व डेमो GIF (`npm run visuals`), Windows कोड साइनिंग (SignPath Foundation OSS / Azure Trusted Signing), RAM घटाने पर काम, और **Windows 10**, **macOS**, **Linux** (**untested**) पर साफ़ इंस्टॉल टेस्ट।

---

## योगदान व लाइसेंस

योगदान के लिए [`CONTRIBUTING.md`](CONTRIBUTING.md) और [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) देखें। सुरक्षा रिपोर्ट: [`SECURITY.md`](SECURITY.md)।

MIT License · [LICENSE](LICENSE) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

**Built with care by Priya Ranjan**
