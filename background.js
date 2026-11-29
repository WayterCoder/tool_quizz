const API_KEY = ""; // Dán mã API của bạn vào đây

chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({
        id: "solveQuiz",
        title: "Giải câu trắc nghiệm này với AI",
        contexts: ["selection"]
    });
    chrome.contextMenus.create({
        id: "snipQuiz",
        title: "Khoanh vùng chụp ảnh giải trắc nghiệm (Alt+Shift+S)",
        contexts: ["all"]
    });
});

// Lắng nghe menu chuột phải
chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === "solveQuiz" && info.selectionText) {
        handleTextSolve(tab.id, info.selectionText);
    } else if (info.menuItemId === "snipQuiz") {
        startSnipping(tab.id);
    }
});

// Lắng nghe phím tắt Alt+Shift+S
chrome.commands.onCommand.addListener((command, tab) => {
    if (command === "snip-screen" && tab) {
        startSnipping(tab.id);
    }
});

// Lắng nghe tin nhắn từ popup hoặc công cụ cắt ảnh
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "startSnipFromPopup") {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) startSnipping(tabs[0].id);
        });
    } else if (request.action === "captureArea" && sender.tab) {
        captureAndSolve(sender.tab.id, request.area);
    }
});

function startSnipping(tabId) {
    chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ["content.js"]
    });
}

async function handleTextSolve(tabId, text) {
    showAlertOnPage(tabId, "Đang phân tích câu hỏi...");
    const answer = await askGemini([{ text: `Đây là một câu hỏi trắc nghiệm. Hãy chỉ ra đáp án đúng nhất trước, sau đó giải thích cực kỳ ngắn gọn trong 1-2 câu:\n\n${text}` }]);
    showAlertOnPage(tabId, answer);
}

async function captureAndSolve(tabId, area) {
    showAlertOnPage(tabId, "Đang chụp và phân tích hình ảnh...");
    try {
        // Chụp toàn bộ tab hiện tại
        const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: "png" });

        // Cắt đúng vùng đã khoanh bằng OffscreenCanvas trong Service Worker
        const croppedBase64 = await cropImage(dataUrl, area);

        const parts = [
            { text: "Đây là ảnh chụp một câu hỏi trắc nghiệm. Hãy chỉ ra đáp án đúng nhất trước, sau đó giải thích cực kỳ ngắn gọn trong 1-2 câu." },
            { inline_data: { mime_type: "image/png", data: croppedBase64 } }
        ];

        const answer = await askGemini(parts);
        showAlertOnPage(tabId, answer);
    } catch (err) {
        showAlertOnPage(tabId, "Lỗi chụp ảnh: " + err.message);
    }
}

async function cropImage(dataUrl, area) {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);

    const dpr = area.devicePixelRatio || 1;
    const x = Math.round(area.x * dpr);
    const y = Math.round(area.y * dpr);
    const w = Math.round(area.width * dpr);
    const h = Math.round(area.height * dpr);

    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, x, y, w, h, 0, 0, w, h);

    const croppedBlob = await canvas.convertToBlob({ type: "image/png" });
    const buffer = await croppedBlob.arrayBuffer();

    // Chuyển ArrayBuffer sang chuỗi Base64
    let binary = "";
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

async function askGemini(parts) {
    const models = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
    let lastError = "";

    for (const model of models) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${API_KEY}`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);

        try {
            const response = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: controller.signal,
                body: JSON.stringify({ contents: [{ parts: parts }] })
            });
            clearTimeout(timeoutId);

            const data = await response.json();
            const replyText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (replyText) return replyText;

            lastError = `[${model}]: ${data?.error?.message || "Lỗi không xác định"}`;
        } catch (err) {
            clearTimeout(timeoutId);
            lastError = `[${model}]: ${err.name === "AbortError" ? "Quá thời gian chờ" : err.message}`;
        }
    }
    return "Không thể lấy đáp án:\n" + lastError;
}

function showAlertOnPage(tabId, message) {
    chrome.scripting.executeScript({
        target: { tabId: tabId },
        func: (msg) => {
            let box = document.getElementById("ai-quiz-toast");
            if (!box) {
                box = document.createElement("div");
                box.id = "ai-quiz-toast";
                Object.assign(box.style, {
                    position: "fixed", bottom: "20px", right: "20px", width: "320px",
                    maxHeight: "300px", overflowY: "auto", backgroundColor: "#1e1e2e",
                    color: "#ffffff", padding: "14px 16px", borderRadius: "10px",
                    boxShadow: "0 8px 24px rgba(0,0,0,0.3)", zIndex: "2147483647",
                    fontFamily: "sans-serif", fontSize: "14px", lineHeight: "1.5",
                    border: "1px solid #45475a"
                });
                document.body.appendChild(box);
            }

            box.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; border-bottom:1px solid #313244; padding-bottom:6px;">
          <strong style="color:#89b4fa;">AI Quiz Solver</strong>
          <button id="ai-quiz-close" style="background:none; border:none; color:#f38ba8; cursor:pointer; font-weight:bold; font-size:16px;">✕</button>
        </div>
        <div style="white-space: pre-wrap;">${msg}</div>
      `;
            document.getElementById("ai-quiz-close").onclick = () => box.remove();
        },
        args: [String(message)]
    });
}