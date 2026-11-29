(() => {
    // Tránh tạo trùng lớp phủ nếu bấm nhiều lần
    if (document.getElementById("ai-snip-overlay")) return;

    // Ẩn hộp kết quả cũ nếu đang mở để không bị chụp dính vào ảnh
    const oldToast = document.getElementById("ai-quiz-toast");
    if (oldToast) oldToast.remove();

    const overlay = document.createElement("div");
    overlay.id = "ai-snip-overlay";
    Object.assign(overlay.style, {
        position: "fixed", top: "0", left: "0", width: "100vw", height: "100vh",
        backgroundColor: "rgba(0, 0, 0, 0.35)", zIndex: "2147483646",
        cursor: "crosshair", userSelect: "none"
    });

    const selectionBox = document.createElement("div");
    Object.assign(selectionBox.style, {
        position: "fixed", border: "2px dashed #89b4fa",
        backgroundColor: "rgba(137, 180, 250, 0.15)", display: "none",
        pointerEvents: "none", zIndex: "2147483647"
    });

    document.body.appendChild(overlay);
    document.body.appendChild(selectionBox);

    let startX = 0, startY = 0, isDragging = false;

    const cleanup = () => {
        overlay.remove();
        selectionBox.remove();
        document.removeEventListener("keydown", onKeyDown);
    };

    const onKeyDown = (e) => {
        if (e.key === "Escape") cleanup(); // Bấm ESC để hủy chụp
    };
    document.addEventListener("keydown", onKeyDown);

    overlay.addEventListener("mousedown", (e) => {
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        selectionBox.style.left = startX + "px";
        selectionBox.style.top = startY + "px";
        selectionBox.style.width = "0px";
        selectionBox.style.height = "0px";
        selectionBox.style.display = "block";
    });

    overlay.addEventListener("mousemove", (e) => {
        if (!isDragging) return;
        const x = Math.min(e.clientX, startX);
        const y = Math.min(e.clientY, startY);
        const w = Math.abs(e.clientX - startX);
        const h = Math.abs(e.clientY - startY);
        Object.assign(selectionBox.style, {
            left: x + "px", top: y + "px", width: w + "px", height: h + "px"
        });
    });

    overlay.addEventListener("mouseup", (e) => {
        if (!isDragging) return;
        isDragging = false;

        const x = Math.min(e.clientX, startX);
        const y = Math.min(e.clientY, startY);
        const width = Math.abs(e.clientX - startX);
        const height = Math.abs(e.clientY - startY);

        cleanup();

        // Chỉ gửi chụp nếu vùng kéo đủ lớn (> 15px)
        if (width > 15 && height > 15) {
            // Đợi 50ms để lớp phủ biến mất hoàn toàn rồi mới chụp
            setTimeout(() => {
                chrome.runtime.sendMessage({
                    action: "captureArea",
                    area: { x, y, width, height, devicePixelRatio: window.devicePixelRatio }
                });
            }, 50);
        }
    });
})();