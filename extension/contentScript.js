function normalizeSpace(s) {
  return (s || "").replace(/\s+/g, " ").trim();
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseNameVariant(name) {
  const trimmed = normalizeSpace(name);
  if (!trimmed) return null;

  // Accept either "First Last" or "Last, First"
  let first = "";
  let last = "";
  if (trimmed.includes(",")) {
    const [l, f] = trimmed.split(",").map((x) => normalizeSpace(x));
    last = l || "";
    first = f || "";
  } else {
    const parts = trimmed.split(" ");
    if (parts.length >= 2) {
      first = parts[0];
      last = parts[parts.length - 1];
    } else {
      // single token; match as substring
      first = trimmed;
      last = "";
    }
  }

  const full = normalizeSpace(
    last && first ? `${last}, ${first}` : trimmed
  );

  const patterns = [];
  if (first && last) {
    patterns.push(new RegExp(`\\b${escapeRegex(first)}\\s+${escapeRegex(last)}\\b`, "i"));
    patterns.push(new RegExp(`\\b${escapeRegex(last)}\\s*,\\s*${escapeRegex(first)}\\b`, "i"));
    patterns.push(new RegExp(`\\b${escapeRegex(last)}\\s+${escapeRegex(first)}\\b`, "i"));
  } else {
    patterns.push(new RegExp(escapeRegex(first), "i"));
  }

  return { input: trimmed, first, last, full, patterns };
}

function isVisible(el) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getAllMessageCandidates(root = document) {
  return Array.from(
    root.querySelectorAll(
      [
        "span.selectable-text.copyable-text",
        "span.selectable-text",
        "div.copyable-text",
      ].join(",")
    )
  );
}

function countMessages(root = document) {
  // Count DOM message text nodes (best-effort).
  return getAllMessageCandidates(root).length;
}

function findMessageScrollContainer() {
  // Try to anchor on an actual message element, then walk up to find a scrollable container.
  const firstMsg = getAllMessageCandidates().find((el) => isVisible(el));
  let el = firstMsg ? firstMsg.parentElement : null;

  while (el && el !== document.body) {
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const scrollable =
      (overflowY === "auto" || overflowY === "scroll") &&
      el.scrollHeight > el.clientHeight + 10;

    if (scrollable) return el;
    el = el.parentElement;
  }

  // Fallback
  return document.scrollingElement || document.documentElement;
}

async function autoScrollUpUntilStable() {
  const container = findMessageScrollContainer();

  let prevCount = -1;
  let stableRounds = 0;
  let loops = 0;
  const maxLoops = 80; // safety bound

  while (loops < maxLoops) {
    loops += 1;

    const currentCount = countMessages(container === document.scrollingElement ? document : container);

    if (currentCount === prevCount) {
      stableRounds += 1;
    } else {
      stableRounds = 0;
    }

    if (stableRounds >= 2) break; // no new messages across 2 scroll attempts

    prevCount = currentCount;

    // Scroll upward to trigger older message loading.
    try {
      container.scrollTop = 0;
    } catch (_e) {
      // ignore
    }

    // Wait 300–500ms for WhatsApp to render older messages.
    await sleep(400);
  }
}

function looksLikeMessageContainer(el) {
  if (!el || el === document.body) return false;
  const cls = (el.getAttribute("class") || "").toLowerCase();
  if (cls.includes("message-in") || cls.includes("message-out")) return true;
  if (el.hasAttribute("data-id")) return true;
  const testid = (el.getAttribute("data-testid") || "").toLowerCase();
  if (testid.includes("msg") || testid.includes("message")) return true;
  return false;
}

function findMessageContainer(fromEl) {
  let el = fromEl;
  for (let i = 0; i < 10 && el; i++) {
    if (looksLikeMessageContainer(el)) return el;
    el = el.parentElement;
  }
  // Fallback: WhatsApp often uses role="row" per message
  el = fromEl;
  for (let i = 0; i < 10 && el; i++) {
    if (el.getAttribute?.("role") === "row") return el;
    el = el.parentElement;
  }
  return fromEl;
}

function getMessageContainersInOrder() {
  const candidates = getAllMessageCandidates(document);
  const containers = [];
  const seen = new Set();
  for (const el of candidates) {
    if (!isVisible(el)) continue;
    const container = findMessageContainer(el);
    if (!container || seen.has(container)) continue;
    seen.add(container);
    containers.push(container);
  }
  return containers;
}

function getAllMessages() {
  // Return one item per message bubble (not surrounding messages).
  const containers = getMessageContainersInOrder();
  const messages = [];
  for (const container of containers) {
    const parts = getAllMessageCandidates(container)
      .map((n) => normalizeSpace(n.innerText || n.textContent || ""))
      .filter(Boolean);
    const text = parts.join("\n").trim();
    if (!text) continue;
    messages.push({ el: container, text });
  }
  return messages;
}

// Room-bed pattern: room (before hyphen) and bed (after hyphen), e.g. 621-01, 732-01, 7123-01
const BED_REGEX = /\b(\d+-\d+)\b/;

function findBedNumber(text) {
  const m = (text || "").match(BED_REGEX);
  return m ? m[1] : "";
}

// Sort key: [room, bed] as numbers so 0 to infinity sorts correctly (room first, then bed).
function bedSortKey(bed) {
  const m = (bed || "").match(/^(\d+)-(\d+)$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

function compareBeds(a, b) {
  const ka = bedSortKey(a);
  const kb = bedSortKey(b);
  if (!ka && !kb) return 0;
  if (!ka) return 1;
  if (!kb) return -1;
  if (ka[0] !== kb[0]) return ka[0] - kb[0]; // ascending room
  return ka[1] - kb[1]; // then ascending bed
}

function formatPatientSection({ block }) {
  // Output the extracted WhatsApp message text, with handover-style formatting.
  let text = (block || "").trim();
  if (!text) return "";

  // 1) Shape the first line:
  //    - Bold the whole "bed + name" portion
  //    - Put age (e.g. 25M) and the rest of the summary on its own line
  const parts = text.split(/\n+/);
  const firstLine = parts[0] || "";
  const restLines = parts.slice(1).join("\n");

  const m = firstLine.match(/^(\d+-\d+)\s+(.+)$/);
  if (m) {
    const bed = m[1];
    const afterBed = m[2];

    // Find age token like "25M" or "70 F"
    const ageIdx = afterBed.search(/\b\d{1,3}\s*[MFmf]\b/);
    let namePart = afterBed;
    let ageAndAfter = "";
    if (ageIdx >= 0) {
      namePart = afterBed.slice(0, ageIdx).trim();
      ageAndAfter = afterBed.slice(ageIdx).trim();
    }

    const headerLine = `**${bed} ${namePart.trim()}**`;
    const lines = [headerLine];
    if (ageAndAfter) {
      lines.push(ageAndAfter);
    }
    if (restLines.trim()) {
      lines.push(restLines.trim());
    }
    text = lines.join("\n");
  }

  // 2) Ensure key fields start on their own lines and are bolded.
  const fieldLabels = [
    "PMHx:",
    "PMH:",
    "Diet:",
    "Drain:",
    "Micro/Abx:",
    "Micro:",
    "DVTp:",
    "DVT:",
    "Plan:",
  ];

  for (const label of fieldLabels) {
    const safe = label.replace("/", "\\/");
    const re = new RegExp("\\s*(" + safe + ")", "gi");
    // Put label on a new line, then bold it.
    text = text.replace(re, "\n**$1**");
  }

  // Collapse any accidental multiple blank lines.
  text = text.replace(/\n{3,}/g, "\n\n");

  return text.trim();
}

function cleanBlurb(rawText, patient) {
  let text = (rawText || "").trim();
  if (!text) return "";

  // Prefer trimming everything before the first bed number, if present.
  const bedMatch = text.match(BED_REGEX);
  let cutIndex = bedMatch && typeof bedMatch.index === "number" ? bedMatch.index : -1;

  // If no bed number, trim before the first strong name match.
  if (cutIndex < 0 && patient?.patterns?.length) {
    for (const re of patient.patterns) {
      const m = re.exec(text);
      if (m && typeof m.index === "number") {
        cutIndex = m.index;
        break;
      }
    }
  }

  if (cutIndex > 0 && cutIndex < text.length) {
    text = text.slice(cutIndex);
  }

  return text.trim();
}

function hasAnyBedNumber(text) {
  return BED_REGEX.test(text || "");
}

function scanVisibleChat(names) {
  const parsed = names.map(parseNameVariant).filter(Boolean);
  const messages = getAllMessages();

  // Map: inputName -> { bed, nameLabel, block }. Process newest messages first so we keep the most recent per name.
  const found = new Map();

  for (let i = messages.length - 1; i >= 0; i--) {
    const msgText = messages[i].text;
    for (const p of parsed) {
      if (found.has(p.input)) continue; // already have a more recent match for this name

      const matched = p.patterns.some((re) => re.test(msgText));
      if (!matched) continue;

      const cleanedBlock = cleanBlurb(msgText, p);
      const bed = findBedNumber(cleanedBlock) || findBedNumber(msgText);
      if (!bed) continue; // require a bed/room number for this patient

      found.set(p.input, {
        bed,
        nameLabel: p.last && p.first ? `${p.last}, ${p.first}` : p.input,
        block: cleanedBlock,
      });
    }
  }

  // Build one section per bed (dedupe: same patient sent twice = same bed, show once; take most recent block).
  const seenBeds = new Set();
  const items = [];
  for (const p of parsed) {
    const hit = found.get(p.input);
    const block = hit?.block && hit.block.trim();
    const bed = hit?.bed || (block ? findBedNumber(block) : "");
    if (!block || !bed) continue;
    if (seenBeds.has(bed)) continue; // already have a section for this room (most recent wins)
    seenBeds.add(bed);

    items.push({
      bed,
      name: hit?.nameLabel || (p.last && p.first ? `${p.last}, ${p.first}` : p.input),
      block,
    });
  }

  // Always sort by room (asc), then bed (asc), regardless of message or name order
  items.sort((a, b) => compareBeds(a.bed, b.bed));

  const sections = items.map((it) => formatPatientSection({ block: it.block }));

  // Separate patients with a single blank line (no '---' divider).
  const output = sections.join("\n\n");
  const foundCount = items.length;

  return { output, foundCount };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "HANDOVER_SCAN") return;

  (async () => {
    try {
      await autoScrollUpUntilStable();
      const { output, foundCount } = scanVisibleChat(msg.names || []);
      sendResponse({ ok: true, output, foundCount });
    } catch (e) {
      sendResponse({
        ok: false,
        error:
          "Scan failed. Make sure a chat is open and messages are visible, then try again.",
      });
    }
  })();

  return true; // keep the message channel open for async response
});