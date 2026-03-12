const $ = (id) => document.getElementById(id);

function setStatus(text) {
  $("status").textContent = text || "";
}

function normalizeNamesInput(raw) {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function scanChat() {
  const names = normalizeNamesInput($("names").value);
  $("output").value = "";
  $("copy").disabled = true;

  if (names.length === 0) {
    setStatus("Enter at least one patient name.");
    return;
  }

  const tab = await getActiveTab();
  if (!tab?.id) {
    setStatus("Could not find an active tab.");
    return;
  }

  if (!tab.url?.startsWith("https://web.whatsapp.com/")) {
    setStatus("Open WhatsApp Web (web.whatsapp.com) first.");
    return;
  }

  setStatus("Scanning visible chat messages…");

  try {
    const response = await chrome.tabs.sendMessage(tab.id, {
      type: "HANDOVER_SCAN",
      names,
    });

    if (!response?.ok) {
      setStatus(response?.error || "Scan failed.");
      return;
    }

    $("output").value = response.output || "";
    $("copy").disabled = !response.output;
    setStatus(
      `Done. Found ${response.foundCount ?? 0} / ${names.length} patients.`
    );
  } catch (e) {
    // Common if the content script is not injected yet
    setStatus(
      "Could not scan. Refresh WhatsApp Web and open a chat, then try again."
    );
  }
}

async function copyOutput() {
  const text = $("output").value;
  if (!text) return;
  try {
    // Google Docs will not render Markdown bold (**text**).
    // We provide rich HTML to the clipboard so bolding is preserved on paste.
    const escapeHtml = (s) =>
      s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&#039;");

    // Convert **bold** to <b>bold</b> and newlines to <br>.
    // Keep it simple: no nested markdown, just bold spans we generate.
    const html = escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/\n/g, "<br>");

    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([text], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(text);
    }
    setStatus("Copied to clipboard.");
  } catch (e) {
    setStatus("Copy failed. Try selecting the text and copying manually.");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  $("scan").addEventListener("click", scanChat);
  $("copy").addEventListener("click", copyOutput);
});