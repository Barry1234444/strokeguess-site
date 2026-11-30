import {
  ensureAudio,
  isMuted,
  setMuted,
  playStrike,
  playSpace,
  playReturn,
  playBackspace,
} from "./audio.js";

/** Mac-style layout: each cell is { code, label, sub?, className? } */
const LAYOUT = [
  [
    { code: "Digit1", label: "1", sub: "!" },
    { code: "Digit2", label: "2", sub: "@" },
    { code: "Digit3", label: "3", sub: "#" },
    { code: "Digit4", label: "4", sub: "$" },
    { code: "Digit5", label: "5", sub: "%" },
    { code: "Digit6", label: "6", sub: "^" },
    { code: "Digit7", label: "7", sub: "&" },
    { code: "Digit8", label: "8", sub: "*" },
    { code: "Digit9", label: "9", sub: "(" },
    { code: "Digit0", label: "0", sub: ")" },
    { code: "Minus", label: "-", sub: "_" },
    { code: "Equal", label: "=", sub: "+" },
    { code: "Backspace", label: "⌫", className: "wider" },
  ],
  [
    { code: "KeyQ", label: "Q" },
    { code: "KeyW", label: "W" },
    { code: "KeyE", label: "E" },
    { code: "KeyR", label: "R" },
    { code: "KeyT", label: "T" },
    { code: "KeyY", label: "Y" },
    { code: "KeyU", label: "U" },
    { code: "KeyI", label: "I" },
    { code: "KeyO", label: "O" },
    { code: "KeyP", label: "P" },
    { code: "BracketLeft", label: "[", sub: "{" },
    { code: "BracketRight", label: "]", sub: "}" },
  ],
  [
    { code: "KeyA", label: "A" },
    { code: "KeyS", label: "S" },
    { code: "KeyD", label: "D" },
    { code: "KeyF", label: "F" },
    { code: "KeyG", label: "G" },
    { code: "KeyH", label: "H" },
    { code: "KeyJ", label: "J" },
    { code: "KeyK", label: "K" },
    { code: "KeyL", label: "L" },
    { code: "Semicolon", label: ";", sub: ":" },
    { code: "Quote", label: "'", sub: '"' },
    { code: "Enter", label: "⏎", className: "enter" },
  ],
  [
    { code: "ShiftLeft", label: "⇧", className: "wide" },
    { code: "KeyZ", label: "Z" },
    { code: "KeyX", label: "X" },
    { code: "KeyC", label: "C" },
    { code: "KeyV", label: "V" },
    { code: "KeyB", label: "B" },
    { code: "KeyN", label: "N" },
    { code: "KeyM", label: "M" },
    { code: "Comma", label: ",", sub: "<" },
    { code: "Period", label: ".", sub: ">" },
    { code: "Slash", label: "/", sub: "?" },
    { code: "ShiftRight", label: "⇧", className: "wide" },
  ],
  [{ code: "Space", label: "␣  space", className: "space" }],
];

const COLS = 42;
const MAX_LINES = 8;

const stage = document.getElementById("stage");
const keyboardEl = document.getElementById("keyboard");
const completedLinesEl = document.getElementById("completedLines");
const currentLineEl = document.getElementById("currentLine");
const carriage = document.getElementById("carriage");
const typewriter = document.getElementById("typewriter");
const hammer = document.getElementById("hammer");
const typebars = [...document.querySelectorAll(".typebar")];
const muteBtn = document.getElementById("muteBtn");
const clearBtn = document.getElementById("clearBtn");
const mobileInput = document.getElementById("mobileInput");
const focusHint = document.getElementById("focusHint");

/** @type {Map<string, HTMLButtonElement>} */
const keyMap = new Map();
const pressedCodes = new Set();

let lines = [""];
let col = 0;
let shiftHeld = false;
let barIndex = 0;
let focused = false;

function buildKeyboard() {
  keyboardEl.innerHTML = "";
  for (const row of LAYOUT) {
    const rowEl = document.createElement("div");
    rowEl.className = "kb-row";
    for (const key of row) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `key${key.className ? ` ${key.className}` : ""}`;
      btn.dataset.code = key.code;
      btn.setAttribute("aria-label", key.label);
      const glyph = document.createElement("span");
      glyph.className = "glyph";
      glyph.textContent = key.label;
      btn.appendChild(glyph);
      if (key.sub) {
        const sub = document.createElement("span");
        sub.className = "sub";
        sub.textContent = key.sub;
        btn.appendChild(sub);
      }
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        focusStage();
        ensureAudio();
        handleVirtualPress(key.code, true);
      });
      btn.addEventListener("pointerup", () => handleVirtualPress(key.code, false));
      btn.addEventListener("pointerleave", () => {
        if (pressedCodes.has(key.code)) handleVirtualPress(key.code, false);
      });
      rowEl.appendChild(btn);
      keyMap.set(key.code, btn);
      // Mirror ShiftLeft/Right both highlight either
      if (key.code === "ShiftLeft" || key.code === "ShiftRight") {
        // already mapped individually
      }
    }
    keyboardEl.appendChild(rowEl);
  }
}

function setKeyVisual(code, down) {
  const el = keyMap.get(code);
  if (el) el.classList.toggle("pressed", down);
  if (code === "ShiftLeft" || code === "ShiftRight") {
    keyMap.get("ShiftLeft")?.classList.toggle("pressed", down || shiftHeld);
    keyMap.get("ShiftRight")?.classList.toggle("pressed", down || shiftHeld);
  }
}

function updatePaper() {
  const completed = lines.slice(0, -1).slice(-(MAX_LINES - 1));
  completedLinesEl.textContent = completed.length ? `${completed.join("\n")}\n` : "";
  currentLineEl.textContent = lines[lines.length - 1] || "";
  // Subtle platen shift — paper text uses fixed strike-point layout
  const progress = Math.min(col / COLS, 1);
  carriage.style.transform = `translateX(${(-progress * 4).toFixed(2)}%)`;
}

function strikeVisual() {
  const bar = typebars[barIndex % typebars.length];
  barIndex += 1;
  bar.classList.remove("striking");
  void bar.offsetWidth;
  bar.classList.add("striking");
  hammer.classList.remove("flash");
  void hammer.offsetWidth;
  hammer.classList.add("flash");
}

function advanceLine() {
  typewriter.classList.add("advancing", "returning");
  lines.push("");
  if (lines.length > 40) lines = lines.slice(-40);
  col = 0;
  updatePaper();
  playReturn();
  window.setTimeout(() => {
    typewriter.classList.remove("advancing", "returning");
  }, 360);
}

function typeChar(ch) {
  if (ch === "\n") {
    advanceLine();
    return;
  }
  let line = lines[lines.length - 1];
  if (col >= COLS) {
    advanceLine();
    line = lines[lines.length - 1];
  }
  lines[lines.length - 1] = line + ch;
  col += 1;
  updatePaper();
  strikeVisual();
  if (ch === " ") playSpace();
  else playStrike();
}

function doBackspace() {
  let line = lines[lines.length - 1];
  if (line.length > 0) {
    lines[lines.length - 1] = line.slice(0, -1);
    col = Math.max(0, col - 1);
  } else if (lines.length > 1) {
    lines.pop();
    col = lines[lines.length - 1].length;
  }
  updatePaper();
  playBackspace();
}

function codeToChar(code, key) {
  if (code === "Space") return " ";
  if (code === "Enter") return "\n";
  if (code.startsWith("Key") && code.length === 4) {
    const letter = code.slice(3);
    return shiftHeld ? letter : letter.toLowerCase();
  }
  if (code.startsWith("Digit")) {
    const n = code.slice(5);
    const shifted = {
      1: "!",
      2: "@",
      3: "#",
      4: "$",
      5: "%",
      6: "^",
      7: "&",
      8: "*",
      9: "(",
      0: ")",
    };
    return shiftHeld ? shifted[n] || n : n;
  }
  const map = {
    Minus: shiftHeld ? "_" : "-",
    Equal: shiftHeld ? "+" : "=",
    BracketLeft: shiftHeld ? "{" : "[",
    BracketRight: shiftHeld ? "}" : "]",
    Semicolon: shiftHeld ? ":" : ";",
    Quote: shiftHeld ? '"' : "'",
    Comma: shiftHeld ? "<" : ",",
    Period: shiftHeld ? ">" : ".",
    Slash: shiftHeld ? "?" : "/",
  };
  if (map[code] !== undefined) return map[code];
  // Fallback for mobile / odd keys
  if (key && key.length === 1) return key;
  return null;
}

function onKeyDown(e) {
  if (!focused && e.target !== mobileInput) return;
  const code = e.code || "";
  if (
    [
      "Space",
      "Enter",
      "Backspace",
      "ShiftLeft",
      "ShiftRight",
      "Tab",
    ].includes(code) ||
    code.startsWith("Key") ||
    code.startsWith("Digit")
  ) {
    e.preventDefault();
  }

  ensureAudio();

  if (code === "ShiftLeft" || code === "ShiftRight") {
    shiftHeld = true;
    pressedCodes.add(code);
    setKeyVisual(code, true);
    return;
  }

  if (pressedCodes.has(code) && !e.repeat) return;
  if (e.repeat && (code === "Backspace" || code.startsWith("Key") || code === "Space")) {
    // allow repeat for typing
  } else if (pressedCodes.has(code)) {
    return;
  }

  pressedCodes.add(code);
  setKeyVisual(code, true);

  if (code === "Backspace") {
    doBackspace();
    return;
  }

  const ch = codeToChar(code, e.key);
  if (ch !== null) typeChar(ch);
}

function onKeyUp(e) {
  const code = e.code || "";
  pressedCodes.delete(code);
  if (code === "ShiftLeft" || code === "ShiftRight") {
    shiftHeld = e.getModifierState?.("Shift") || false;
    if (!shiftHeld) {
      setKeyVisual("ShiftLeft", false);
      setKeyVisual("ShiftRight", false);
    }
    return;
  }
  setKeyVisual(code, false);
}

function handleVirtualPress(code, down) {
  if (down) {
    const fake = {
      code,
      key:
        code === "Space"
          ? " "
          : code === "Enter"
            ? "Enter"
            : code === "Backspace"
              ? "Backspace"
              : code.startsWith("Key")
                ? code.slice(3)
                : "",
      preventDefault() {},
      repeat: false,
      getModifierState: () => shiftHeld,
    };
    if (code === "ShiftLeft" || code === "ShiftRight") {
      shiftHeld = true;
      pressedCodes.add(code);
      setKeyVisual(code, true);
      return;
    }
    onKeyDown(fake);
  } else {
    if (code === "ShiftLeft" || code === "ShiftRight") {
      shiftHeld = false;
      pressedCodes.delete(code);
      setKeyVisual(code, false);
      return;
    }
    onKeyUp({ code, getModifierState: () => false });
  }
}

function focusStage() {
  focused = true;
  stage.classList.add("is-focused");
  stage.focus({ preventScroll: true });
  ensureAudio();
  // On touch devices, also focus hidden input to open soft keyboard
  if (window.matchMedia("(max-width: 720px), (pointer: coarse)").matches) {
    mobileInput.focus({ preventScroll: true });
  }
}

function blurCheck() {
  window.setTimeout(() => {
    if (
      document.activeElement !== stage &&
      document.activeElement !== mobileInput &&
      !stage.contains(document.activeElement)
    ) {
      focused = false;
      stage.classList.remove("is-focused");
    }
  }, 0);
}

function clearPaper() {
  lines = [""];
  col = 0;
  updatePaper();
}

function syncMuteUi() {
  const m = isMuted();
  muteBtn.setAttribute("aria-pressed", String(m));
  muteBtn.textContent = m ? "🔇 静音" : "🔊 音效";
}

// Mobile: map beforeinput / input for soft keyboard characters
mobileInput.addEventListener("beforeinput", (e) => {
  if (!e.data && e.inputType !== "insertLineBreak" && e.inputType !== "deleteContentBackward") {
    return;
  }
  e.preventDefault();
  ensureAudio();
  focusStage();
  if (e.inputType === "insertLineBreak") {
    typeChar("\n");
    highlightApprox("Enter");
    return;
  }
  if (e.inputType === "deleteContentBackward") {
    doBackspace();
    highlightApprox("Backspace");
    return;
  }
  if (e.data) {
    for (const ch of e.data) {
      typeChar(ch);
      highlightChar(ch);
    }
  }
  mobileInput.value = "";
});

function highlightApprox(code) {
  setKeyVisual(code, true);
  window.setTimeout(() => setKeyVisual(code, false), 120);
}

function highlightChar(ch) {
  if (ch === " ") {
    highlightApprox("Space");
    return;
  }
  const upper = ch.toUpperCase();
  if (/^[A-Z]$/.test(upper)) {
    highlightApprox(`Key${upper}`);
    return;
  }
  if (/^[0-9]$/.test(ch)) {
    highlightApprox(`Digit${ch}`);
  }
}

stage.addEventListener("pointerdown", () => focusStage());
focusHint?.addEventListener("click", () => focusStage());
stage.addEventListener("blur", blurCheck);
mobileInput.addEventListener("blur", blurCheck);

window.addEventListener("keydown", onKeyDown);
window.addEventListener("keyup", onKeyUp);
window.addEventListener("blur", () => {
  pressedCodes.clear();
  shiftHeld = false;
  for (const el of keyMap.values()) el.classList.remove("pressed");
});

muteBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  setMuted(!isMuted());
  syncMuteUi();
  if (!isMuted()) ensureAudio();
});

clearBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  clearPaper();
});

buildKeyboard();
updatePaper();
syncMuteUi();

// Seed a gentle welcome line once focused the first time — skip, keep blank paper
stage.focus({ preventScroll: true });
focused = true;
stage.classList.add("is-focused");
