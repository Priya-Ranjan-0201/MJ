<p align="center">
  <img src="assets/mj-dark.png" alt="MJ Voice Agent लोगो" width="96" height="96" />
</p>

<h1 align="center">MJ Voice Agent</h1>

<p align="center">
  <strong>The free, private voice agent for Windows. Works offline. Speaks English, Hindi and Hinglish.</strong>
</p>

<p align="center">
  <a href="README.md">English README</a> ·
  <a href="docs/USAGE.md">पूरा गाइड (USAGE.md)</a> ·
  <a href="docs/ARCHITECTURE.md">आर्किटेक्चर</a> ·
  <a href="docs/SECURITY-MODEL.md">सुरक्षा मॉडल</a>
</p>

> **नोट:** MIT License · [LICENSE](LICENSE) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) · मेंटेनर: Priya Ranjan।

---

## डाउनलोड

अभी केवल **Windows 11 (x64)** पर विकास और परीक्षण हो रहा है। **Windows 10, macOS और Linux अभी untested (अपरिचित / अनटेस्टेड) हैं।**

- **फ़ाइल:** `MJ-0.9.0-beta-win-x64-Setup.exe`
- यह बीटा बिल्ड अभी **unsigned** है, इसलिए Windows SmartScreen चेतावनी दिखा सकता है। चलाने से पहले रिलीज़ पेज के `SHA256SUMS.txt` से `Get-FileHash .\MJ-0.9.0-beta-win-x64-Setup.exe -Algorithm SHA256` द्वारा हैश मिलाएँ।

## 4 आसान स्टेप्स में शुरू करें

1. **इंस्टॉल करें:** `MJ-0.9.0-beta-win-x64-Setup.exe` चलाएँ।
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
- पूरी जानकारी के लिए [`docs/SECURITY-MODEL.md`](docs/SECURITY-MODEL.md) और [`docs/USAGE.md`](docs/USAGE.md) देखें।

## लाइसेंस और श्रेय

MIT License ([LICENSE](LICENSE) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md))।

**Built with ❤️ by Priya Ranjan**
