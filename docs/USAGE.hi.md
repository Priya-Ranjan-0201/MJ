# MJ Voice Agent — क्विक-स्टार्ट गाइड (`docs/USAGE.hi.md`)

**MJ** Windows के लिए एक मुफ़्त, प्राइवेट और ऑफ़लाइन-फ़र्स्ट वॉइस एजेंट है जो English, हिन्दी और Hinglish समझता है।

> **प्लेटफ़ॉर्म स्थिति:** **Windows 11 (x64)** पर जाँचा गया। **Windows 10, macOS और Linux अभी untested हैं।**

## 1. इंस्टॉल और SHA-256 जाँच

1. `MJ-0.9.1-beta-win-x64-Setup.exe` डाउनलोड करें।
2. PowerShell में हैश मिलाएँ:
   ```powershell
   Get-FileHash .\MJ-0.9.1-beta-win-x64-Setup.exe -Algorithm SHA256
   ```
3. बीटा बिल्ड अभी **unsigned** है — हैश मिलने पर ही **More info → Run anyway** चुनें।

## 2. लोकल Ollama जोड़ें (ऑफ़लाइन)

1. [Ollama](https://ollama.com/download) इंस्टॉल करें और चलाएँ (`ollama serve`)।
2. मॉडल डाउनलोड करें (`ollama pull qwen2.5:3b` या `ollama pull qwen2.5vl:3b`)।
3. **Connections → Local models (Ollama)** में **Test connection** दबाएँ।

## 3. उपयोगी शॉर्टकट

- **`Ctrl+Space`:** फ़्लोटिंग ऑर्ब / बार खोलें
- **`Ctrl+K`:** कमांड पैलेट खोलें
- **`?`:** कीबोर्ड शॉर्टकट सूची देखें
- **`Esc` (दो बार):** तुरंत रोकें (Emergency Stop)
