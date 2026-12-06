(function () {
  "use strict";

  const CPU_LEVELS = {
    slow: {
      key: "slow",
      label: "のんびり",
      description: "小2〜3年生レベル（ゆっくり・ミスは控えめ）",
      baseIntervalMs: 320,
      jitterRatio: 0.45,
      wordTransitionBaseMs: 560,
      wordTransitionJitterRatio: 0.35,
      mistakeChance: 0.055,
      mistakePauseMs: 280,
      maxMistakesPerMatch: 6,
      smileStepGain: 0.025
    },
    normal: {
      key: "normal",
      label: "通常",
      description: "小5〜6年生レベル（のんびりより速い・ミス少し）",
      baseIntervalMs: 165,
      jitterRatio: 0.42,
      wordTransitionBaseMs: 380,
      wordTransitionJitterRatio: 0.35,
      mistakeChance: 0.032,
      mistakePauseMs: 200,
      maxMistakesPerMatch: 4,
      smileStepGain: 0.025
    },
    fast: {
      key: "fast",
      label: "速い",
      description: "速い学生・ICTの先生レベル（高テンポ・ミス少なめ）",
      baseIntervalMs: 92,
      jitterRatio: 0.38,
      wordTransitionBaseMs: 260,
      wordTransitionJitterRatio: 0.32,
      mistakeChance: 0.018,
      mistakePauseMs: 145,
      maxMistakesPerMatch: 3,
      smileStepGain: 0.025
    },
    master: {
      key: "master",
      label: "達人",
      description: "トップタイパーレベル（超高速・ミス1〜2回程度）",
      baseIntervalMs: 54,
      jitterRatio: 0.35,
      wordTransitionBaseMs: 175,
      wordTransitionJitterRatio: 0.3,
      mistakeChance: 0.009,
      mistakePauseMs: 115,
      maxMistakesPerMatch: 2,
      smileStepGain: 0.025
    }
  };

  const LEVEL_ALIASES = {
    nonbiri: "slow",
    leisurely: "slow",
    relaxed: "slow",
    "のんびり": "slow",
    slow: "slow",
    normal: "normal",
    "通常": "normal",
    fast: "fast",
    "速い": "fast",
    master: "master",
    "達人": "master"
  };

  const DURATION_SEC = 60.0;

  const state = {
    selectedLevel: null,
    isRunning: false,
    battleStarted: false,
    startTimeMs: 0,
    playerSmileCount: 0,
    cpuSmileCount: 0,
    cpuMeterProgress: 0,
    cpuSmileStep: 0,
    cpuCombo: 0,
    cpuMistakeCount: 0,
    cpuIsRecoveringMistake: false,
    cpuIsTransitioningWord: false,
    cpuCurrentWord: null,
    cpuCharIndex: 0,
    cpuTimerId: null,
    playerTimerId: null,
    battleFinished: false
  };

  function resolveLevelKey(levelKey) {
    if (!levelKey) return "normal";
    const normalized = String(levelKey).trim().toLowerCase();
    if (CPU_LEVELS[normalized]) return normalized;
    if (LEVEL_ALIASES[normalized]) return LEVEL_ALIASES[normalized];
    if (LEVEL_ALIASES[String(levelKey).trim()]) return LEVEL_ALIASES[String(levelKey).trim()];
    return "normal";
  }

  function getModalEl(id) {
    return document.getElementById(id);
  }

  function showModal(id) {
    const el = getModalEl(id);
    if (!el) return;
    el.style.display = "flex";
    el.classList.add("active");
  }

  function hideModal(id) {
    const el = getModalEl(id);
    if (!el) return;
    el.style.display = "none";
    el.classList.remove("active");
  }

  function hideAllBattleModals() {
    hideModal("otherModeModal");
    hideModal("cpuBattleModal");
  }

  function normalizeWordItem(item) {
    if (!item || typeof item !== "object") return null;
    const displayText = String(item.text || item.kana || item.romaji || "").trim();
    const kana = String(item.kana || item.text || item.romaji || "").trim();
    const romaji = String(item.romaji || "")
      .toLowerCase()
      .replace(/[^a-z0-9-?!]/g, "")
      .trim();

    if (!romaji) return null;
    return {
      text: displayText || kana || romaji,
      kana: kana || displayText || romaji,
      romaji: romaji
    };
  }

  function getWordSystemRef() {
    if (typeof window.WordSystem !== "undefined" && window.WordSystem) {
      return window.WordSystem;
    }
    if (typeof WordSystem !== "undefined" && WordSystem) {
      return WordSystem;
    }
    return null;
  }

  function getWordPool() {
    const wordSys = getWordSystemRef();
    if (!wordSys) {
      return [];
    }

    const pools = [
      wordSys.earlyWords,
      wordSys.midWords,
      wordSys.phenomenonAndProverbs,
      wordSys.sentences
    ];

    const merged = [];
    for (let i = 0; i < pools.length; i += 1) {
      if (Array.isArray(pools[i])) {
        for (let j = 0; j < pools[i].length; j += 1) {
          const normalized = normalizeWordItem(pools[i][j]);
          if (normalized) {
            merged.push(normalized);
          }
        }
      }
    }

    return merged;
  }

  function pickNextCpuWord() {
    const pool = getWordPool();
    if (pool.length === 0) {
      return { text: "", kana: "", romaji: "" };
    }
    const idx = Math.floor(Math.random() * pool.length);
    return pool[idx];
  }

  function applyBattleSplitLayout(active) {
    const screenGame = document.getElementById("screenGame");
    const splitBox = document.getElementById("cpuBattleSplitView");
    const meterContainer = screenGame ? screenGame.querySelector(".smile-meter-container") : null;
    if (!screenGame || !splitBox) return;

    const isMobile = window.innerWidth <= 800;

    if (active) {
      screenGame.classList.add("cpu-battle-active");
      screenGame.style.display = "grid";
      screenGame.style.gridTemplateColumns = isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))";
      screenGame.style.gridTemplateRows = isMobile ? "none" : "1fr";
      screenGame.style.height = isMobile ? "auto" : "460px";
      screenGame.style.alignItems = "stretch";
      screenGame.style.gap = "14px";
      screenGame.style.maxWidth = "1040px";
      screenGame.style.width = "100%";

      // 自分の画面の笑顔メーターを表示維持
      if (meterContainer) {
        meterContainer.style.display = "";
      }

      splitBox.style.display = "flex";
      splitBox.style.flexDirection = "column";
      splitBox.style.gap = "0";
      splitBox.style.width = "100%";
      splitBox.style.height = isMobile ? "auto" : "100%";
      splitBox.style.alignSelf = "stretch";
      splitBox.style.marginTop = "0";
    } else {
      screenGame.classList.remove("cpu-battle-active");
      screenGame.style.display = "";
      screenGame.style.gridTemplateColumns = "";
      screenGame.style.gridTemplateRows = "";
      screenGame.style.height = "";
      screenGame.style.alignItems = "";
      screenGame.style.gap = "";
      screenGame.style.maxWidth = "";

      if (meterContainer) {
        meterContainer.style.display = "";
      }

      splitBox.style.display = "none";
      splitBox.style.height = "";
      splitBox.style.alignSelf = "";
    }
  }

  function syncCpuFaceSources() {
    const normalLayer = document.getElementById("cpuFaceNormalLayer");
    const smileLayer = document.getElementById("cpuFaceSmileLayer");
    const playerNormal = document.getElementById("faceNormalLayer");
    const playerSmile = document.getElementById("faceSmileLayer");
    const playerFallback = document.getElementById("faceImage");

    if (normalLayer && playerNormal && playerNormal.getAttribute("src")) {
      normalLayer.setAttribute("src", playerNormal.getAttribute("src"));
    } else if (normalLayer && playerFallback && playerFallback.getAttribute("src")) {
      normalLayer.setAttribute("src", playerFallback.getAttribute("src"));
    }

    if (smileLayer && playerSmile && playerSmile.getAttribute("src")) {
      smileLayer.setAttribute("src", playerSmile.getAttribute("src"));
    }
  }

  function getPlayerRomajiFontFamily() {
    const typingWordBox = document.getElementById("typingWord");
    if (typingWordBox) {
      const candidate =
        typingWordBox.querySelector(".romaji, .romaji-guide, [data-romaji], span:last-child") ||
        typingWordBox;
      const computed = window.getComputedStyle(candidate);
      if (computed && computed.fontFamily) {
        return computed.fontFamily;
      }
    }
    return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
  }

  function applyCpuRomajiFontStyle(romajiEl) {
    if (!romajiEl) return;
    romajiEl.style.fontFamily = getPlayerRomajiFontFamily();
    romajiEl.style.fontSize = "0.95rem";
    romajiEl.style.letterSpacing = "0.06em";
  }

  function ensureBattleUiElements() {
    const screenGame = document.getElementById("screenGame");
    const parentBox = screenGame || document.getElementById("screenHome") || document.body;

    let splitBox = document.getElementById("cpuBattleSplitView");
    if (!splitBox) {
      splitBox = document.createElement("div");
      splitBox.id = "cpuBattleSplitView";
      splitBox.style.cssText = [
        "display: none",
        "width: 100%",
        "height: 100%",
        "align-self: stretch",
        "flex-direction: column",
        "box-sizing: border-box",
        "z-index: 5"
      ].join(";");

      splitBox.innerHTML = [
        '<div id="cpuBattleCpuPane" style="flex:1 1 auto;width:100%;height:100%;min-width:0;border:2px solid #eab308;border-radius:12px;padding:12px 15px;background:#ffffff;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:8px;">',
        '  <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">',
        '    <div id="cpuPaneTitle" style="font-weight:bold;font-size:0.95rem;color:#92400e;">コンピュータ</div>',
        '    <div id="cpuSmileText" style="font-size:0.95rem;font-weight:bold;color:#b45309;">笑顔にした数: 0回</div>',
        "  </div>",
        '  <div id="cpuFaceDisplayArea" style="position:relative;width:150px;height:150px;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;">',
        '    <img id="cpuFaceNormalLayer" src="./assets/img/faces/default_normal.png" alt="CPU表情" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain;z-index:1;pointer-events:none;">',
        '    <img id="cpuFaceSmileLayer" src="./assets/img/faces/default_smile.png" alt="CPU笑顔" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain;z-index:2;opacity:0;transition:opacity 0.05s ease-out;pointer-events:none;">',
        "  </div>",
        '  <div style="width:100%;max-width:260px;height:10px;background-color:#e5e7eb;border-radius:6px;overflow:hidden;border:1px solid #d1d5db;flex-shrink:0;">',
        '    <div id="cpuSmileMeterFill" style="height:100%;width:0%;background:linear-gradient(90deg,#f59e0b,#10b981);transition:width 0.1s ease;"></div>',
        "  </div>",
        '  <div style="width:100%;text-align:center;">',
        '    <div id="cpuWordDisplay" style="font-size:1.15rem;font-weight:bold;color:#1f2937;min-height:1.4em;word-break:break-all;margin-bottom:2px;"></div>',
        '    <div id="cpuRomajiDisplay" style="font-size:0.95rem;color:#4b5563;letter-spacing:0.06em;word-break:break-all;min-height:1.2em;"></div>',
        "  </div>",
        "</div>"
      ].join("");

      parentBox.appendChild(splitBox);
      syncCpuFaceSources();
      applyCpuRomajiFontStyle(document.getElementById("cpuRomajiDisplay"));
    }

    let resultBox = document.getElementById("cpuBattleResultOverlay");
    if (!resultBox) {
      resultBox = document.createElement("div");
      resultBox.id = "cpuBattleResultOverlay";
      resultBox.style.cssText = [
        "display: none",
        "position: fixed",
        "inset: 0",
        "background: rgba(0,0,0,0.55)",
        "z-index: 4000",
        "align-items: center",
        "justify-content: center",
        "padding: 16px"
      ].join(";");

      resultBox.innerHTML = [
        '<div style="background:#ffffff;border-radius:12px;padding:24px;max-width:400px;width:100%;box-shadow:0 12px 30px rgba(0,0,0,0.25);text-align:center;">',
        '  <h3 id="cpuResultWinnerText" style="margin-bottom:14px;font-size:1.25rem;color:#111827;">対戦結果</h3>',
        '  <div style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;padding:12px;margin-bottom:10px;">',
        '    <div style="font-size:0.85rem;color:#6b7280;">あなたの笑顔にした数</div>',
        '    <div id="cpuResultPlayerScore" style="font-size:1.3rem;font-weight:bold;color:#2563eb;">0回</div>',
        "  </div>",
        '  <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:12px;margin-bottom:18px;">',
        '    <div id="cpuResultCpuLabel" style="font-size:0.85rem;color:#6b7280;">コンピュータの笑顔にした数</div>',
        '    <div id="cpuResultCpuScore" style="font-size:1.3rem;font-weight:bold;color:#d97706;">0回</div>',
        "  </div>",
        '  <div style="display:flex;gap:10px;justify-content:center;">',
        '    <button type="button" class="btn-primary" id="cpuResultRetryBtn">もう一度</button>',
        '    <button type="button" class="btn-secondary" id="cpuResultCloseBtn">閉じる</button>',
        "  </div>",
        "</div>"
      ].join("");

      document.body.appendChild(resultBox);

      const retryBtn = document.getElementById("cpuResultRetryBtn");
      const closeBtn = document.getElementById("cpuResultCloseBtn");

      if (retryBtn) {
        retryBtn.addEventListener("click", function () {
          hideCpuResult();
          if (state.selectedLevel) {
            startCpuBattle(state.selectedLevel);
          }
        });
      }

      if (closeBtn) {
        closeBtn.addEventListener("click", function () {
          hideCpuResult();
          cleanupBattleTimers();
          state.isRunning = false;
          state.battleStarted = false;
          state.battleFinished = false;
          applyBattleSplitLayout(false);
          if (typeof window.returnToHomeFromCpuBattle === "function") {
            window.returnToHomeFromCpuBattle();
          }
        });
      }
    }
  }

  function syncPlayerSmileCount() {
    const smileEl = document.getElementById("smileCountDisplay");
    if (smileEl) {
      const parsed = parseInt(smileEl.textContent, 10);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        state.playerSmileCount = parsed;
      }
    }
    const playerSmileText = document.getElementById("cpuPlayerSmileText");
    if (playerSmileText) {
      playerSmileText.textContent = "笑顔にした数: " + state.playerSmileCount + "回";
    }
  }

  function hasPlayerStartedTypingByTimer() {
    const timerEl = document.getElementById("timerDisplay");
    if (!timerEl) return false;
    const raw = String(timerEl.textContent || "").replace(/[^0-9.]/g, "");
    const sec = parseFloat(raw);
    if (Number.isNaN(sec)) return false;
    return sec < DURATION_SEC - 0.05;
  }

  function beginBattleMotion() {
    if (!state.isRunning || state.battleFinished || state.battleStarted) return;
    state.battleStarted = true;
    state.startTimeMs = performance.now();

    if (!state.cpuCurrentWord || !state.cpuCurrentWord.romaji) {
      state.cpuCurrentWord = pickNextCpuWord();
      state.cpuCharIndex = 0;
      renderCpuTypingDisplay(false);
    }

    scheduleNextCpuStep();
  }

  function showCpuResult() {
    syncPlayerSmileCount();
    ensureBattleUiElements();
    const box = document.getElementById("cpuBattleResultOverlay");
    const winnerEl = document.getElementById("cpuResultWinnerText");
    const playerScoreEl = document.getElementById("cpuResultPlayerScore");
    const cpuLabelEl = document.getElementById("cpuResultCpuLabel");
    const cpuScoreEl = document.getElementById("cpuResultCpuScore");

    const levelCfg = CPU_LEVELS[state.selectedLevel] || CPU_LEVELS.normal;

    if (playerScoreEl) {
      playerScoreEl.textContent = state.playerSmileCount + "回";
    }
    if (cpuLabelEl) {
      cpuLabelEl.textContent = "コンピュータ（" + levelCfg.label + "）の笑顔にした数";
    }
    if (cpuScoreEl) {
      cpuScoreEl.textContent = state.cpuSmileCount + "回";
    }

    if (winnerEl) {
      if (state.playerSmileCount > state.cpuSmileCount) {
        winnerEl.textContent = "あなたの勝ち！";
      } else if (state.playerSmileCount < state.cpuSmileCount) {
        winnerEl.textContent = "コンピュータの勝ち！";
      } else {
        winnerEl.textContent = "引き分け！";
      }
    }

    if (box) {
      box.style.display = "flex";
    }
  }

  function hideCpuResult() {
    const box = document.getElementById("cpuBattleResultOverlay");
    if (box) {
      box.style.display = "none";
    }
  }

  function renderCpuTypingDisplay(isMistakeFlash) {
    const wordEl = document.getElementById("cpuWordDisplay");
    const romajiEl = document.getElementById("cpuRomajiDisplay");
    const smileEl = document.getElementById("cpuSmileText");
    const meterFillEl = document.getElementById("cpuSmileMeterFill");
    const smileLayerEl = document.getElementById("cpuFaceSmileLayer");

    syncCpuFaceSources();
    applyCpuRomajiFontStyle(romajiEl);

    if (!state.cpuCurrentWord || !state.cpuCurrentWord.romaji) {
      state.cpuCurrentWord = pickNextCpuWord();
      state.cpuCharIndex = 0;
    }

    const word = state.cpuCurrentWord;
    const romajiText = word.romaji || "";
    const idx = Math.min(state.cpuCharIndex, romajiText.length);
    const typedPart = romajiText.slice(0, idx);
    const restPart = romajiText.slice(idx);

    if (wordEl) {
      wordEl.textContent = word.text || word.kana || "";
    }

    if (romajiEl) {
      romajiEl.innerHTML = "";
      const typedSpan = document.createElement("span");
      typedSpan.textContent = typedPart;
      typedSpan.style.color = "#16a34a";
      typedSpan.style.fontWeight = "bold";

      const mistakeOrCursorSpan = document.createElement("span");
      if (isMistakeFlash && restPart.length > 0) {
        mistakeOrCursorSpan.textContent = restPart.charAt(0);
        mistakeOrCursorSpan.style.color = "#dc2626";
        mistakeOrCursorSpan.style.backgroundColor = "#fee2e2";
        mistakeOrCursorSpan.style.fontWeight = "bold";
        const afterMistakeSpan = document.createElement("span");
        afterMistakeSpan.textContent = restPart.slice(1);
        afterMistakeSpan.style.color = "#6b7280";
        romajiEl.appendChild(typedSpan);
        romajiEl.appendChild(mistakeOrCursorSpan);
        romajiEl.appendChild(afterMistakeSpan);
      } else {
        mistakeOrCursorSpan.textContent = restPart;
        mistakeOrCursorSpan.style.color = "#6b7280";
        romajiEl.appendChild(typedSpan);
        romajiEl.appendChild(mistakeOrCursorSpan);
      }
    }

    if (smileEl) {
      smileEl.textContent = "笑顔にした数: " + state.cpuSmileCount + "回";
    }

    const clampedProgress = Math.max(0, Math.min(1, state.cpuMeterProgress));
    if (meterFillEl) {
      meterFillEl.style.width = (clampedProgress * 100).toFixed(1) + "%";
    }

    if (smileLayerEl) {
      smileLayerEl.style.opacity = isMistakeFlash ? "0" : clampedProgress.toFixed(2);
    }
  }

  function computeNextCpuDelayMs(levelCfg) {
    const jitter = (Math.random() * 2 - 1) * levelCfg.jitterRatio;
    const surgeRoll = Math.random();
    let burstFactor = 1.0;
    if (surgeRoll < 0.14) {
      // たまに一瞬だけ速く打つ（スパート）
      burstFactor = 0.72;
    } else if (surgeRoll > 0.8) {
      // たまに指が引っかかって少し遅くなる
      burstFactor = 1.38;
    }
    const raw = levelCfg.baseIntervalMs * burstFactor * (1 + jitter);
    return Math.max(24, Math.round(raw));
  }

  function computeWordTransitionDelayMs(levelCfg) {
    const base = levelCfg.wordTransitionBaseMs || 320;
    const ratio = levelCfg.wordTransitionJitterRatio || 0.3;
    const jitter = (Math.random() * 2 - 1) * ratio;
    return Math.max(90, Math.round(base * (1 + jitter)));
  }

  function finishBattleNow() {
    if (state.battleFinished) return;
    state.battleFinished = true;
    state.isRunning = false;
    state.battleStarted = false;
    cleanupBattleTimers();
    showCpuResult();
  }

  function scheduleNextCpuStep() {
    if (!state.isRunning || !state.battleStarted || state.battleFinished) return;

    const levelCfg = CPU_LEVELS[state.selectedLevel] || CPU_LEVELS.normal;
    const delay = state.cpuIsTransitioningWord
      ? computeWordTransitionDelayMs(levelCfg)
      : computeNextCpuDelayMs(levelCfg);

    state.cpuTimerId = window.setTimeout(function () {
      if (!state.isRunning || !state.battleStarted || state.battleFinished) return;

      if (state.cpuIsTransitioningWord) {
        state.cpuIsTransitioningWord = false;
        state.cpuCurrentWord = pickNextCpuWord();
        state.cpuCharIndex = 0;
        renderCpuTypingDisplay(false);
        scheduleNextCpuStep();
        return;
      }

      if (!state.cpuCurrentWord || !state.cpuCurrentWord.romaji) {
        state.cpuCurrentWord = pickNextCpuWord();
        state.cpuCharIndex = 0;
      }

      const activeRomaji = (state.cpuCurrentWord && state.cpuCurrentWord.romaji) || "";
      if (activeRomaji.length === 0) {
        state.cpuCurrentWord = pickNextCpuWord();
        state.cpuCharIndex = 0;
        renderCpuTypingDisplay(false);
        scheduleNextCpuStep();
        return;
      }

      const canMistake =
        !state.cpuIsRecoveringMistake &&
        state.cpuMistakeCount < levelCfg.maxMistakesPerMatch &&
        state.cpuSmileCount > 0 &&
        Math.random() < levelCfg.mistakeChance;

      if (canMistake) {
        state.cpuIsRecoveringMistake = true;
        state.cpuMistakeCount += 1;
        state.cpuCombo = 0;
        renderCpuTypingDisplay(true);

        state.cpuTimerId = window.setTimeout(function () {
          if (!state.isRunning || !state.battleStarted || state.battleFinished) return;
          state.cpuIsRecoveringMistake = false;
          renderCpuTypingDisplay(false);
          scheduleNextCpuStep();
        }, levelCfg.mistakePauseMs);
        return;
      }

      state.cpuCharIndex += 1;
      state.cpuCombo += 1;

      const comboMult = Math.min(2.5, 1.0 + state.cpuCombo * 0.05);
      state.cpuMeterProgress += levelCfg.smileStepGain * comboMult;
      if (state.cpuMeterProgress >= 1.0) {
        state.cpuMeterProgress = 0;
        if (state.cpuSmileStep === 0) {
          state.cpuSmileCount += 1;
        } else {
          state.cpuSmileCount += state.cpuSmileStep * 100;
        }
        state.cpuSmileStep += 1;
      }

      if (state.cpuCharIndex >= activeRomaji.length) {
        state.cpuCharIndex = activeRomaji.length;
        state.cpuIsTransitioningWord = true;
      }

      renderCpuTypingDisplay(false);
      scheduleNextCpuStep();
    }, delay);
  }

  function cleanupBattleTimers() {
    if (state.cpuTimerId !== null) {
      window.clearTimeout(state.cpuTimerId);
      state.cpuTimerId = null;
    }
    if (state.playerTimerId !== null) {
      window.clearInterval(state.playerTimerId);
      state.playerTimerId = null;
    }
  }

  function startCpuBattle(levelKey) {
    const resolvedKey = resolveLevelKey(levelKey);
    const levelCfg = CPU_LEVELS[resolvedKey] || CPU_LEVELS.normal;
    cleanupBattleTimers();
    hideAllBattleModals();
    hideCpuResult();
    ensureBattleUiElements();

    state.selectedLevel = levelCfg.key;
    state.isRunning = true;
    state.battleStarted = false;
    state.battleFinished = false;
    state.startTimeMs = 0;
    state.playerSmileCount = 0;
    state.cpuSmileCount = 0;
    state.cpuMeterProgress = 0;
    state.cpuSmileStep = 0;
    state.cpuCombo = 0;
    state.cpuMistakeCount = 0;
    state.cpuIsRecoveringMistake = false;
    state.cpuIsTransitioningWord = false;
    state.cpuCurrentWord = pickNextCpuWord();
    state.cpuCharIndex = 0;

    const playerSmileEl = document.getElementById("smileCountDisplay");
    if (playerSmileEl) {
      playerSmileEl.textContent = "0";
    }

    const cpuTitle = document.getElementById("cpuPaneTitle");
    const playerSmileText = document.getElementById("cpuPlayerSmileText");

    applyBattleSplitLayout(true);
    if (cpuTitle) cpuTitle.textContent = "コンピュータ（" + levelCfg.label + "）";
    if (playerSmileText) playerSmileText.textContent = "笑顔にした数: 0回";

    renderCpuTypingDisplay(false);

    if (typeof window.startGameFromCpuBattle === "function") {
      window.startGameFromCpuBattle(levelCfg.key);
    } else {
      const screenHome = document.getElementById("screenHome");
      const screenGame = document.getElementById("screenGame");
      if (screenHome) screenHome.style.display = "none";
      if (screenGame) screenGame.style.display = "flex";
    }

    state.playerTimerId = window.setInterval(function () {
      if (!state.isRunning || state.battleFinished) return;
      syncPlayerSmileCount();

      if (!state.battleStarted && hasPlayerStartedTypingByTimer()) {
        beginBattleMotion();
      }

      if (state.battleStarted) {
        const elapsedSec = (performance.now() - state.startTimeMs) / 1000;
        if (elapsedSec >= DURATION_SEC) {
          finishBattleNow();
        }
      }
    }, 100);
  }

  function finishPlayerSide(elapsedMs) {
    if (!state.isRunning && !state.battleFinished) return;
    finishBattleNow();
  }

  function cancelCpuBattle() {
    cleanupBattleTimers();
    state.isRunning = false;
    state.battleStarted = false;
    state.battleFinished = false;
    state.cpuIsTransitioningWord = false;
    state.playerSmileCount = 0;
    state.cpuSmileCount = 0;
    hideCpuResult();
    applyBattleSplitLayout(false);
  }

  function bindUiEvents() {
    ensureBattleUiElements();

    const openOtherModeBtn = document.getElementById("openOtherModeModalBtn");
    if (openOtherModeBtn) {
      openOtherModeBtn.addEventListener("click", function () {
        hideModal("cpuBattleModal");
        showModal("otherModeModal");
      });
    }

    const openCpuBattleBtn = document.getElementById("openCpuBattleModalBtn");
    if (openCpuBattleBtn) {
      openCpuBattleBtn.addEventListener("click", function () {
        hideModal("otherModeModal");
        showModal("cpuBattleModal");
      });
    }

    const levelButtons = document.querySelectorAll("[data-cpu-level]");
    levelButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        const lvl = btn.getAttribute("data-cpu-level");
        startCpuBattle(lvl);
      });
    });

    const closeButtons = document.querySelectorAll(
      "#otherModeModal .btn-close-modal, #cpuBattleModal .btn-close-modal"
    );
    closeButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        const targetId = btn.getAttribute("data-target");
        if (targetId) {
          hideModal(targetId);
        } else {
          hideAllBattleModals();
        }
      });
    });

    window.addEventListener("resize", function () {
      if (state.isRunning) {
        applyBattleSplitLayout(true);
      }
    });

    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && (state.isRunning || document.getElementById("cpuBattleResultOverlay")?.style.display === "flex")) {
        cancelCpuBattle();
        return;
      }

      if (
        state.isRunning &&
        !state.battleStarted &&
        !state.battleFinished &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        typeof e.key === "string" &&
        e.key.length === 1
      ) {
        beginBattleMotion();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindUiEvents);
  } else {
    bindUiEvents();
  }

  window.CpuBattle = {
    levels: CPU_LEVELS,
    start: startCpuBattle,
    finishPlayer: finishPlayerSide,
    cancel: cancelCpuBattle,
    isActive: function () {
      return state.isRunning;
    }
  };
})();