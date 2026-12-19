<p align="center">
  <img src="assets/mj-dark.png" alt="MJ Voice Agent लोगो" width="96" height="96" />
</p>

<h1 align="center">MJ Voice Agent</h1>

<p align="center">
  <strong>English, Hindi या Hinglish में बोलिए — MJ आपका कंप्यूटर तेज़ और सुरक्षित तरीके से चलाता है।</strong>
</p>

<p align="center">
  <a href="README.md">English README</a> ·
  <a href="GUIDE.md">पूरा गाइड (GUIDE.md)</a> ·
  <a href="docs/reports/OLLAMA_CHECK.md">Ollama लाइव चेक (8/8 PASS)</a> ·
  <a href="docs/QA_MATRIX.md">QA मैट्रिक्स</a>
</p>

> **श्रेय (Credits):** MJ को [Jiwa](https://github.com/AryaBandhu/jiwa) (Aryabandhu और Yashu Developer, MIT) के ऊपर बनाया गया है, जो Opensky (Saad Kamal और सहयोगी, MIT) पर आधारित है। MJ में नया Chocolate truffle डिज़ाइन, पूरा डैशबोर्ड **Settings** टैब, लोकल **Ollama** UI व स्मार्ट मॉडल राउटर, Hindi/Hinglish सुधार, इको-रोकथाम, और सख़्त सुरक्षा नियम जोड़े गए हैं। मेंटेनर: Priya Ranjan।

---

## डाउनलोड

अभी केवल **Windows 11 (x64)** असली मशीन पर टेस्ट हुआ है। macOS और Linux अभी **untested / experimental** हैं ([PLATFORMS.md](docs/PLATFORMS.md))।

- **फ़ाइल:** `MJ-2.0.0-win-x64-Setup.exe` (`122.33 MB`)
- **SHA-256:** `d7b292ed59f75c0a1758efc9dbe4e3125e45692a09da62fa48a0333311b8ede3`
- यह बिल्ड अभी **unsigned** है, इसलिए Windows SmartScreen चेतावनी दिखा सकता है। चलाने से पहले `Get-FileHash .\MJ-2.0.0-win-x64-Setup.exe -Algorithm SHA256` से हैश मिलाएँ।

## 4 आसान स्टेप्स में शुरू करें

1. **इंस्टॉल करें:** `MJ-2.0.0-win-x64-Setup.exe` चलाएँ।
2. **मॉडल जोड़ें (मुफ़्त और ऑफ़लाइन):**
   - [Ollama](https://ollama.com/download) इंस्टॉल करके चालू करें (`ollama serve`)।
   - अपने लैपटॉप के हिसाब से मॉडल डाउनलोड करें (जैसे `ollama pull qwen2.5vl:7b` या `ollama pull qwen2.5:3b`)।
   - MJ → **Connections → Local models (Ollama)** में **Test connection** दबाएँ।
   - चाहें तो **Add API key** से Gemini / OpenAI / OpenRouter की अपनी key भी जोड़ सकते हैं (OS `safeStorage` में सुरक्षित रहती है)।
3. **अनुमतियाँ जाँचें:** **Settings → Access & Permissions** में माइक अनुमति देखें।
4. **बोलें या लिखें:** *"Hey MJ"* चालू करें या `Ctrl + Space` से फ़्लोटिंग बार खोलें।

## क्या-क्या कह सकते हैं

| आप बोलें | क्या होगा |
|---|---|
| `Notepad kholo` / `नोटपैड खोलो` | Notepad खुल जाएगा |
| `Niche scroll karo` / `नीचे स्क्रॉल करो` | स्क्रीन नीचे स्क्रॉल होगी |
| `Number dikhao` / `नंबर दिखाओ` | क्लिक करने लायक नंबर दिखेंगे |
| `YouTube par AI tutorials search karo` | YouTube पर खोज खुलेगी |
| `Tab band karo` / `टैब बंद करो` | टैब बंद होगा (Half Permission में पहले पूछेगा) |
| `Ruko` / `रुको` | चलता काम तुरंत रुक जाएगा |

## सुरक्षा और प्राइवेसी

- **दो मोड:** **Half Permission** (डिफ़ॉल्ट) और **Full Permission**। Full Permission में भी **पेमेंट (`pay`), डिलीट (`delete`), सेंड (`send`), कमांड रन (`run`), और सहमति (`agree`) हमेशा पहले पूछेंगे**।
- **तुरंत रोकें:** दो बार `Esc` दबाएँ या `"stop"` / `"ruko"` बोलें।
- **`local-only` मोड:** ऑन करने पर कोई भी डेटा किसी क्लाउड सर्वर पर नहीं जाता ([router.test.js](test/router.test.js))।
- **मापे गए नतीजे** (HP Victus 15, RTX 3050 6GB, Windows 11, 2026-12-20): Ollama `qwen2.5vl:7b` warm TTFT **`254.4 ms`**, स्टार्टअप **`1,519 ms`**, idle RAM **`457.2 MB`** ([OLLAMA_CHECK.md](docs/reports/OLLAMA_CHECK.md), [POLISH_PHASE_2_REPORT.md](docs/reports/POLISH_PHASE_2_REPORT.md))।

## लाइसेंस और श्रेय

MIT License ([LICENSE](LICENSE) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md))। Jiwa (Aryabandhu & Yashu Developer) और Opensky (Saad Kamal & contributors) के सभी कॉपीराइट नोटिस सुरक्षित रखे गए हैं।
