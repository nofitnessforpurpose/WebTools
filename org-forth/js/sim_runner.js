/**
 * Org-Forth - Virtual Organiser I Simulator
 * Features 16-character LCD display simulation, Web Audio piezo buzzer,
 * 6x6 physical keypad matrix input, live stack inspector, and interactive execution.
 */

class SimRunner {
    constructor(containerElement, forthEngine) {
        this.container = containerElement;
        this.engine = forthEngine;
        this.audioCtx = null;
        this.activeOsc = null;
        this.lcdText = "ORGANISER I FORTH";
        this.cmdBuffer = "";
        this.menuActive = false;
        this.menuIndex = 0;
        this.statusText = "Ready";
        this.statusType = "info"; // info, success, error
        this.currentStepText = "-";

        this.onRunCode = null;    // Callback: executes editor Forth code
        this.onResumeCode = null; // Callback: resumes paused Forth code
        this.onPauseCode = null;  // Callback: pauses active Forth code
        this.onResetCode = null;  // Callback: resets engine & debug state
        this.onRunLine = null;    // Callback: executes interactive Forth line
        this.onStepCode = null;   // Callback: single-steps editor Forth code
        this.onEngineStep = null; // Callback: notifies IDE debugger of step/stack/loc
        this.onWaitKeyChange = null; // Callback: notifies IDE debugger when waiting for KEY
        this.onRequestFloat = null; // Callback: switches to floating window mode
        this.onRequestOptions = null; // Callback: opens Virtual Organiser options tab

        // Default to authentic Organiser I Datapak execution speed in Preview UI
        if (!this.engine.speedMode || this.engine.speedMode === 'max') {
            this.engine.speedMode = 'datapak';
        }

        // Initialize realistic HD44780 dot-matrix LCD display driver
        this.lcdDisplay = (this.engine && this.engine.lcdDisplay)
            ? this.engine.lcdDisplay
            : ((typeof LcdDisplay !== "undefined") ? new LcdDisplay(null) : null);
        if (this.engine && typeof this.engine.setLcdDisplay === "function" && this.lcdDisplay) {
            this.engine.setLcdDisplay(this.lcdDisplay);
        }
        this._lcdBlinkTimer = null;

        // Bind engine callbacks
        this.engine.onDisplay = (text, lcdDisp) => {
            if (lcdDisp && this.lcdDisplay === lcdDisp) {
                this.lcdText = text || this.lcdDisplay.getScreenText();
                this.lcdDisplay.refresh(true);
            } else {
                this.setLcdText(text);
            }
        };
        this.engine.onBuzzer = (freq, ms) => this.playBuzzerTone(freq, ms);
        this.engine.onStep = (info) => this.handleEngineStep(info);
        this.engine.onWaitKey = (waiting) => {
            if (waiting) {
                this.setStatus("Waiting for KEY press (EXE=5, ON=4)...", "info");
            }
            if (this.onWaitKeyChange) {
                this.onWaitKeyChange(waiting);
            }
        };

        this.render();
    }

    handleEngineStep(info) {
        this.setStepText(info.step || "-");
        this.updateStackDisplay();
        const lnStr = (info.loc && info.loc.line) ? ` Ln ${info.loc.line}` : "";
        if (info.isBreakpoint) {
            this.setStatus(`● Breakpoint${lnStr} [ ${info.step} ]`, "info");
        } else if (this.engine.isPaused) {
            this.setStatus(`Paused${lnStr} [ ${info.step} ]`, "info");
        } else if (info.isAnimating) {
            this.setStatus(`Animating${lnStr} [ ${info.step} ]`, "info");
        }
        if (this.onEngineStep) {
            this.onEngineStep(info);
        }
    }

    setStepText(text) {
        this.currentStepText = text || "-";
        const stepEl = this.container ? this.container.querySelector("#sim-step-text") : null;
        if (stepEl) {
            stepEl.textContent = this.currentStepText;
        }
    }

    setLcdText(text) {
        const cols = (this.engine && this.engine.lcdCols) ? this.engine.lcdCols : 16;
        const rows = (this.engine && this.engine.lcdRows) ? this.engine.lcdRows : 1;
        if (rows <= 1) {
            this.lcdText = (String(text || "") + " ".repeat(cols)).substring(0, cols);
        } else {
            const rawLines = String(text || "").split("\n");
            const padded = [];
            for (let r = 0; r < rows; r++) {
                padded.push(((rawLines[r] || "") + " ".repeat(cols)).substring(0, cols));
            }
            this.lcdText = padded.join("\n");
        }
        const glass = this.container ? this.container.querySelector("#org1-lcd") : null;
        if (this.lcdDisplay) {
            this.lcdDisplay.setText(this.lcdText);
        } else if (glass) {
            glass.textContent = this.lcdText;
        }
    }

    setStatus(text, type = "info") {
        this.statusText = text;
        this.statusType = type;
        const badge = this.container ? this.container.querySelector("#sim-status-badge") : null;
        if (badge) {
            badge.textContent = text;
            badge.title = text;
            badge.style.color = type === "error" ? "#f14c4c" : type === "success" ? "#4ec9b0" : "#88c0d0";
        }
    }

    updateStackDisplay() {
        const stackEl = this.container ? this.container.querySelector("#sim-stack-val") : null;
        if (stackEl && this.engine) {
            const count = this.engine.dStack.length;
            const items = this.engine.dStack.map(n => n.toString()).join(" ");
            stackEl.textContent = `<${count}> [ ${items} ]`;
        }
    }

    updateCmdDisplay() {
        const cmdEl = this.container ? this.container.querySelector("#sim-cmd-text") : null;
        if (cmdEl) {
            cmdEl.textContent = this.cmdBuffer.length > 0 ? this.cmdBuffer : " ";
        }
    }

    initAudioContext() {
        try {
            if (!this.audioCtx && typeof window !== 'undefined') {
                const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
                if (AudioCtxClass) this.audioCtx = new AudioCtxClass();
            }
            if (this.audioCtx && this.audioCtx.state === 'suspended') {
                return this.audioCtx.resume();
            }
        } catch (_) { }
        return Promise.resolve();
    }

    stopBuzzerTone() {
        if (this.activeOsc) {
            try {
                this.activeOsc.stop();
                this.activeOsc.disconnect();
            } catch (_) { }
            this.activeOsc = null;
        }
    }

    playBuzzerTone(freq = 3600, durationMs = 50) {
        try {
            const safeFreq = Math.max(20, Math.min(20000, Number(freq) || 3600));
            const safeDurMs = Math.max(5, Number(durationMs) || 50);
            const seq = (this._toneSeq = (this._toneSeq || 0) + 1);
            const startTone = () => {
                if (!this.audioCtx || this._toneSeq !== seq) return;
                this.stopBuzzerTone();
                const now = this.audioCtx.currentTime;
                const durSec = safeDurMs / 1000;
                const osc = this.audioCtx.createOscillator();
                const gain = this.audioCtx.createGain();
                osc.type = "square";
                osc.frequency.setValueAtTime(safeFreq, now);
                gain.gain.setValueAtTime(0.08, now);
                if (durSec > 0.015) {
                    gain.gain.setValueAtTime(0.08, now + durSec - 0.005);
                }
                gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
                osc.connect(gain);
                gain.connect(this.audioCtx.destination);
                this.activeOsc = osc;
                osc.onended = () => {
                    try { osc.disconnect(); } catch (_) { }
                    try { gain.disconnect(); } catch (_) { }
                    if (this.activeOsc === osc) this.activeOsc = null;
                };
                osc.start(now);
                osc.stop(now + durSec);
            };

            const resumePromise = this.initAudioContext();
            if (this.audioCtx && this.audioCtx.state === 'suspended' && resumePromise && typeof resumePromise.then === 'function') {
                resumePromise.then(startTone).catch(() => { });
            } else {
                startTone();
            }
        } catch (_) { }
    }

    setTargetModel(model) {
        if (this.engine && typeof this.engine.setTargetModel === 'function') {
            this.engine.setTargetModel(model);
            this.lcdText = this.engine.lcdText || "";
        }
        this.render();
    }

    render() {
        if (!this.container) return;
        const model = (this.engine && this.engine.targetModel) ? this.engine.targetModel.toLowerCase() : 'organiser1';
        const cols = (this.engine && this.engine.lcdCols) ? this.engine.lcdCols : 16;
        const rows = (this.engine && this.engine.lcdRows) ? this.engine.lcdRows : 1;
        const brandLabel = model === 'organiser1'
            ? 'ORGANISER I'
            : `ORGANISER II ${model.toUpperCase()}`;
        const contrastLvl = this.lcdDisplay ? this.lcdDisplay.getContrastLevel() : 5;
        const esc = (s) => String(s !== null && s !== undefined ? s : "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
        const lcdInnerHtml = this.lcdDisplay
            ? `<canvas id="org1-lcd-canvas" class="org1-lcd-canvas"></canvas>`
            : `${esc(this.lcdText)}`;
        this.container.innerHTML = `
            <div class="org1-preview-container">
                <div class="org1-casing">
                    <div class="org1-brand">
                        <span style="font-size: 10px; font-weight: normal; color: #aaa;">${esc(brandLabel)} (${cols}&times;${rows})</span>
                    </div>

                    <!-- Screen Bezel & LCD Glass -->
                    <div class="org1-screen-bezel">
                        <div class="org1-lcd-glass" id="org1-lcd">${lcdInnerHtml}</div>
                    </div>

                    <!-- Interactive Command Buffer & Telemetry -->
                    <div class="org1-telemetry-box">
                        <div class="org1-telemetry-row">
                            <span class="org1-telemetry-label">Keypad In:</span>
                            <span id="sim-cmd-text" class="org1-telemetry-val" style="color: #58a6ff; font-weight: bold;">${esc(this.cmdBuffer || " ")}</span>
                        </div>
                        <div class="org1-telemetry-row" style="color: #e5c07b;">
                            <span class="org1-telemetry-label" style="color: inherit;">Stack:</span>
                            <span id="sim-stack-val" class="org1-telemetry-val">&lt;0&gt; [ ]</span>
                        </div>
                        <div class="org1-telemetry-row">
                            <span class="org1-telemetry-label">Step (Op):</span>
                            <span id="sim-step-text" class="org1-telemetry-val" style="color: #4ec9b0; font-family: monospace; font-weight: bold;">${esc(this.currentStepText)}</span>
                        </div>
                        <div class="org1-telemetry-row" style="border-top: 1px solid #222; padding-top: 3px; margin-top: 1px;">
                            <span class="org1-telemetry-label">State:</span>
                            <span id="sim-status-badge" class="org1-telemetry-val" style="color: #88c0d0;" title="${esc(this.statusText)}">${esc(this.statusText)}</span>
                        </div>
                    </div>

                    <!-- 6x6 Keypad Matrix -->
                    <div class="org1-keypad-mini" id="org1-keypad">
                        <button class="org1-key" data-key="A">A</button>
                        <button class="org1-key" data-key="B">B</button>
                        <button class="org1-key" data-key="C">C</button>
                        <button class="org1-key" data-key="D">D</button>
                        <button class="org1-key" data-key="E">E</button>
                        <button class="org1-key" data-key="F">F</button>

                        <button class="org1-key" data-key="G">G</button>
                        <button class="org1-key" data-key="H">H</button>
                        <button class="org1-key" data-key="I">I</button>
                        <button class="org1-key" data-key="J">J</button>
                        <button class="org1-key" data-key="K">K</button>
                        <button class="org1-key" data-key="L">L</button>

                        <button class="org1-key" data-key="M">M</button>
                        <button class="org1-key" data-key="N">N</button>
                        <button class="org1-key" data-key="O">O</button>
                        <button class="org1-key" data-key="P">P</button>
                        <button class="org1-key" data-key="Q">Q</button>
                        <button class="org1-key" data-key="R">R</button>

                        <button class="org1-key" data-key="S">S</button>
                        <button class="org1-key" data-key="T">T</button>
                        <button class="org1-key" data-key="U">U</button>
                        <button class="org1-key" data-key="V">V</button>
                        <button class="org1-key" data-key="W">W</button>
                        <button class="org1-key" data-key="X">X</button>

                        <button class="org1-key" data-key="Y">Y</button>
                        <button class="org1-key" data-key="Z">Z</button>
                        <button class="org1-key" data-key="UP">&uarr;</button>
                        <button class="org1-key" data-key="DOWN">&darr;</button>
                        <button class="org1-key" data-key="SPACE">SP</button>
                        <button class="org1-key" data-key="DEL">DEL</button>

                        <button class="org1-key fn" data-key="CLEAR">ON</button>
                        <button class="org1-key fn" data-key="MODE">MODE</button>
                        <button class="org1-key" data-key="LEFT">&larr;</button>
                        <button class="org1-key" data-key="RIGHT">&rarr;</button>
                        <button class="org1-key exe" data-key="EXE" style="grid-column: span 2;">EXE</button>
                    </div>

                    <!-- Rate Selection & Contrast Controls -->
                    <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; margin-top: 14px; margin-bottom: 8px; font-size: 11px; color: #aaa; gap: 8px;">
                        <div style="display: flex; align-items: center; gap: 4px;">
                            <span style="font-weight: 500;">Rate:</span>
                            <select id="sim-speed-select" style="background: #181c20; color: #58a6ff; border: 1px solid #28343e; border-radius: 4px; padding: 3px 4px; font-size: 11px; cursor: pointer;">
                                <option value="datapak">Datapak (~1.8 kHz)</option>
                                <option value="ram">RAM (~9 kHz)</option>
                                <option value="debug">Slow Mo (20 Hz)</option>
                                <option value="max">Max / Instant</option>
                            </select>
                        </div>
                        <div class="org1-contrast-ctrl" title="Adjust LCD Contrast">
                            <span style="font-weight: 500;">LCD:</span>
                            <button type="button" class="org1-contrast-btn" id="btn-lcd-contrast-dn" title="Decrease Contrast">-</button>
                            <span id="sim-contrast-val" style="min-width: 14px; text-align: center; color: #8fa886; font-weight: 600;">${contrastLvl}</span>
                            <button type="button" class="org1-contrast-btn" id="btn-lcd-contrast-up" title="Increase Contrast">+</button>
                        </div>
                    </div>

                    <!-- Action Controls Grid -->
                    <div style="display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: 6px; width: 100%;">
                        <button class="modal-btn primary" id="btn-org1-run" title="Run / Resume Forth">&#9654; Run</button>
                        <button class="modal-btn" id="btn-org1-pause" title="Pause execution">&#10074;&#10074; Pause</button>
                        <button class="modal-btn" id="btn-org1-step" title="Step next Forth word">&#8677; Step</button>
                        <button class="modal-btn danger" id="btn-org1-reset" title="Cold Reset / Abort">&#9632; Reset</button>
                    </div>
                </div>

                <div class="org1-preview-tip" style="margin-top: 14px; font-size: 11px; color: #888; text-align: center; max-width: 320px; line-height: 1.4;">
                    <p>Tip: Choose a target <strong>Clock Rate</strong> to simulate realistic Organiser I execution. Use <strong>Step</strong> to single-step through Forth words or <strong>Pause</strong> / <strong>Run</strong> at any point.</p>
                    <div class="org1-in-tab-actions" style="margin-top: 10px; display: flex; justify-content: center; gap: 8px;">
                        <button type="button" class="modal-btn" id="btn-sim-float-mode" title="Pop out Virtual Organiser into a draggable floating window" style="font-size: 11px; padding: 4px 10px; display: inline-flex; align-items: center; gap: 5px;">
                            <i data-lucide="external-link" style="width: 12px; height: 12px;"></i> Float Window
                        </button>
                        <button type="button" class="modal-btn" id="btn-sim-options" title="Configure Virtual Organiser display options" style="font-size: 11px; padding: 4px 10px; display: inline-flex; align-items: center; gap: 5px;">
                            <i data-lucide="sliders" style="width: 12px; height: 12px;"></i> Options...
                        </button>
                    </div>
                </div>
            </div>
        `;

        if (this.lcdDisplay) {
            const canvasEl = this.container.querySelector("#org1-lcd-canvas");
            this.lcdDisplay.setGeometry(cols, rows);
            if (canvasEl) {
                this.lcdDisplay.setCanvas(canvasEl);
            }
            if (this.lcdText && this.lcdDisplay.getScreenText().trim() === "") {
                this.lcdDisplay.setText(this.lcdText);
            } else {
                this.lcdDisplay.refresh(true);
            }
            if (this._lcdBlinkTimer) {
                clearInterval(this._lcdBlinkTimer);
            }
            this._lcdBlinkTimer = setInterval(() => {
                if (this.lcdDisplay && this.isInteractiveActive()) {
                    this.lcdDisplay.refresh(false);
                }
            }, 150);
        }

        this.bindEvents();
        this.updateStackDisplay();
    }

    syncSpeedSelect() {
        const speedSel = this.container ? this.container.querySelector("#sim-speed-select") : null;
        if (speedSel && this.engine) {
            speedSel.value = this.engine.speedMode || "datapak";
        }
    }

    isInteractiveActive() {
        if (!this.container) return false;
        const floatingWin = this.container.closest(".floating-organiser-window");
        if (floatingWin) {
            return floatingWin.style.display !== "none" && !floatingWin.classList.contains("minimized");
        }
        const previewPanel = document.getElementById("panel-preview");
        return Boolean(previewPanel && previewPanel.classList.contains("active"));
    }

    bindEvents() {
        // Keypad buttons
        const keys = this.container.querySelectorAll(".org1-key");
        keys.forEach(btn => {
            btn.addEventListener("click", () => {
                const key = btn.getAttribute("data-key");
                this.handleKeyInput(key);
            });
        });

        // In-tab mode switch & options buttons
        const floatBtn = this.container.querySelector("#btn-sim-float-mode");
        if (floatBtn) {
            floatBtn.addEventListener("click", () => {
                if (this.onRequestFloat) this.onRequestFloat();
            });
        }
        const optBtn = this.container.querySelector("#btn-sim-options");
        if (optBtn) {
            optBtn.addEventListener("click", () => {
                if (this.onRequestOptions) this.onRequestOptions();
            });
        }

        // Speed select
        const speedSel = this.container.querySelector("#sim-speed-select");
        if (speedSel) {
            speedSel.value = this.engine.speedMode || "datapak";
            speedSel.addEventListener("change", (e) => {
                this.engine.setSpeed(e.target.value);
                this.setStatus(`Rate: ${e.target.value}`, "info");
            });
        }

        // LCD Contrast buttons
        const contrastDnBtn = this.container.querySelector("#btn-lcd-contrast-dn");
        const contrastUpBtn = this.container.querySelector("#btn-lcd-contrast-up");
        const contrastValEl = this.container.querySelector("#sim-contrast-val");
        if (contrastDnBtn && this.lcdDisplay) {
            contrastDnBtn.addEventListener("click", () => {
                this.lcdDisplay.decreaseContrast();
                if (contrastValEl) contrastValEl.textContent = String(this.lcdDisplay.getContrastLevel());
            });
        }
        if (contrastUpBtn && this.lcdDisplay) {
            contrastUpBtn.addEventListener("click", () => {
                this.lcdDisplay.increaseContrast();
                if (contrastValEl) contrastValEl.textContent = String(this.lcdDisplay.getContrastLevel());
            });
        }

        // Run Forth button
        const runBtn = this.container.querySelector("#btn-org1-run");
        if (runBtn) {
            runBtn.addEventListener("click", () => {
                this.playBuzzerTone(3600, 30);
                if (this.engine.isPaused && this.engine.stepResolver) {
                    this.setStatus("Resuming execution...", "info");
                    if (this.onResumeCode) {
                        this.onResumeCode();
                    } else {
                        this.engine.resume();
                    }
                } else {
                    this.setStatus("Executing Forth...", "info");
                    if (this.onRunCode) {
                        this.onRunCode();
                    }
                }
            });
        }

        // Pause button
        const pauseBtn = this.container.querySelector("#btn-org1-pause");
        if (pauseBtn) {
            pauseBtn.addEventListener("click", () => {
                this.playBuzzerTone(3200, 25);
                if (this.onPauseCode) {
                    this.onPauseCode();
                } else {
                    this.engine.pause();
                    this.setStatus("Paused. Ready to step.", "info");
                }
            });
        }

        // Step button
        const stepBtn = this.container.querySelector("#btn-org1-step");
        if (stepBtn) {
            stepBtn.addEventListener("click", () => {
                this.playBuzzerTone(3400, 20);
                if (this.onStepCode) {
                    this.onStepCode("into");
                } else if (this.engine.isPaused && this.engine.stepResolver) {
                    this.setStatus("Stepping...", "info");
                    this.engine.step();
                } else if (this.onRunCode) {
                    this.engine.pause();
                    this.onRunCode();
                }
            });
        }

        // Cold reset
        const resetBtn = this.container.querySelector("#btn-org1-reset");
        if (resetBtn) {
            resetBtn.addEventListener("click", () => {
                this.stopBuzzerTone();
                this.playBuzzerTone(2400, 60);
                this.cmdBuffer = "";
                if (this.onResetCode) {
                    this.onResetCode();
                } else {
                    this.engine.abort();
                    this.engine.reset();
                    this.setLcdText("PSION ORGANISER");
                    this.setStatus("Device Cold Reset. Ready.", "info");
                    this.setStepText("-");
                    this.updateCmdDisplay();
                    this.updateStackDisplay();
                }
            });
        }

        // Clean up any previously attached window listeners before re-binding
        this.unbindWindowEvents();

        // Unlock Web Audio Context on any user interaction in the IDE
        if (typeof window !== 'undefined' && window.addEventListener) {
            this._boundUnlockAudio = () => this.initAudioContext();
            window.addEventListener("pointerdown", this._boundUnlockAudio, { passive: true });
            window.addEventListener("keydown", this._boundUnlockAudio, { passive: true });

            // Physical Keyboard listener when preview container or floating organiser is active
            this._boundWindowKeydown = (e) => {
                if (!this.isInteractiveActive()) return;
                if (e.ctrlKey || e.metaKey || e.altKey) return;
                if (typeof document !== "undefined" && document.querySelector(".modal-overlay")) return;

                // Don't capture if user is in an input field, textarea, or select
                const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
                if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;

                if (e.key === "Enter") {
                    e.preventDefault();
                    this.handleKeyInput("EXE");
                } else if (e.key === "Backspace") {
                    e.preventDefault();
                    this.handleKeyInput("DEL");
                } else if (e.key === "Escape") {
                    e.preventDefault();
                    this.handleKeyInput("CLEAR");
                } else if (e.key === " ") {
                    e.preventDefault();
                    this.handleKeyInput("SPACE");
                } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    this.handleKeyInput("UP");
                } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    this.handleKeyInput("DOWN");
                } else if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    this.handleKeyInput("LEFT");
                } else if (e.key === "ArrowRight") {
                    e.preventDefault();
                    this.handleKeyInput("RIGHT");
                } else if (/^[a-zA-Z0-9\+\-\*\/\.\$\%\=\<\>\@\!\:\;\"\(\)\?\#]$/.test(e.key)) {
                    e.preventDefault();
                    this.handleKeyInput(e.key.toUpperCase());
                }
            };
            window.addEventListener("keydown", this._boundWindowKeydown);
        }
    }

    unbindWindowEvents() {
        if (typeof window === 'undefined' || !window.removeEventListener) return;
        if (this._boundUnlockAudio) {
            window.removeEventListener("pointerdown", this._boundUnlockAudio);
            window.removeEventListener("keydown", this._boundUnlockAudio);
            this._boundUnlockAudio = null;
        }
        if (this._boundWindowKeydown) {
            window.removeEventListener("keydown", this._boundWindowKeydown);
            this._boundWindowKeydown = null;
        }
    }

    destroy() {
        this.unbindWindowEvents();
        this.stopBuzzerTone();
        if (this.audioCtx && typeof this.audioCtx.close === 'function') {
            try { this.audioCtx.close(); } catch (_) { }
            this.audioCtx = null;
        }
        if (this.engine) {
            this.engine.onDisplay = null;
            this.engine.onBuzzer = null;
            this.engine.onStep = null;
            this.engine.onWaitKey = null;
        }
        if (this._lcdBlinkTimer) {
            clearInterval(this._lcdBlinkTimer);
            this._lcdBlinkTimer = null;
        }
    }

    enterMenu() {
        const items = this.engine && this.engine.menuItems ? this.engine.menuItems : [];
        if (items.length === 0) {
            this.setStatus("No MENU: items defined.", "info");
            return false;
        }
        this.menuActive = true;
        if (this.menuIndex >= items.length) this.menuIndex = 0;
        this.renderMenu();
        return true;
    }

    renderMenu() {
        const items = this.engine && this.engine.menuItems ? this.engine.menuItems : [];
        if (items.length === 0) {
            this.menuActive = false;
            return;
        }
        const item = items[this.menuIndex];
        this.setLcdText(`> ${item.label}`);
        this.setStatus(`Menu [${this.menuIndex + 1}/${items.length}]: ${item.label} -> ${item.target}`, "info");
    }

    handleKeyInput(key) {
        if (this.engine && (this.engine.waitingKeyResolver || this.engine._isAsyncExecution)) {
            this.playBuzzerTone(3600, 20);
            const keyCodeMap = {
                "FIND": 1,
                "SAVE": 2,
                "MODE": 3,
                "CLEAR": 4,
                "ON": 4,
                "EXE": 5,
                "LEFT": 6,
                "RIGHT": 7,
                "DEL": 8,
                "UP": 2,
                "DOWN": 1,
                "SPACE": 32,
                "SP": 32
            };
            if (!key || typeof key !== "string") return;
            const code = keyCodeMap[key] !== undefined ? keyCodeMap[key] : key.charCodeAt(0);
            this.setStatus(`KEY pressed: ${key} (code ${code})`, "info");
            this.engine.provideKey(code);
            return;
        }
        if (this.menuActive) {
            const items = this.engine && this.engine.menuItems ? this.engine.menuItems : [];
            if (items.length === 0) {
                this.menuActive = false;
            } else if (key === "UP" || key === "LEFT") {
                this.playBuzzerTone(3600, 20);
                this.menuIndex = (this.menuIndex - 1 + items.length) % items.length;
                this.renderMenu();
                return;
            } else if (key === "DOWN" || key === "RIGHT") {
                this.playBuzzerTone(3600, 20);
                this.menuIndex = (this.menuIndex + 1) % items.length;
                this.renderMenu();
                return;
            } else if (key === "EXE") {
                this.playBuzzerTone(4000, 35);
                const item = items[this.menuIndex];
                this.menuActive = false;
                this.setStatus(`Menu -> ${item.target}`, "info");
                const targetUpper = (item.target || "").toUpperCase();
                const hasWord = Boolean(this.engine && typeof this.engine.findWord === "function" && this.engine.findWord(targetUpper));
                if (!hasWord && this.onRunCode) {
                    Promise.resolve(this.onRunCode()).then(() => {
                        if (this.onRunLine) {
                            this.onRunLine(item.target);
                        } else if (this.engine) {
                            this.engine.executeWord(item.target);
                        }
                        this.updateStackDisplay();
                    }).catch((err) => {
                        this.setStatus(`✗ Error: ${err && err.message ? err.message : err}`, "error");
                    });
                    return;
                }
                if (this.onRunLine) {
                    this.onRunLine(item.target);
                } else if (this.engine) {
                    this.engine.executeWord(item.target);
                }
                this.updateStackDisplay();
                return;
            } else if (key === "CLEAR" || key === "MODE") {
                this.playBuzzerTone(2800, 40);
                this.menuActive = false;
                this.setLcdText("READY");
                this.setStatus("Menu exited.", "info");
                return;
            }
        }
        if (key === "MODE") {
            this.playBuzzerTone(3600, 20);
            this.enterMenu();
            return;
        }
        if (key === "EXE") {
            this.playBuzzerTone(4000, 35);
            if (this.cmdBuffer.trim().length > 0) {
                const line = this.cmdBuffer.trim();
                this.cmdBuffer = "";
                this.updateCmdDisplay();
                this.setStatus(`Executing: ${line}`, "info");
                if (this.onRunLine) {
                    this.onRunLine(line);
                } else if (this.onRunCode) {
                    this.onRunCode();
                }
            } else {
                this.setStatus("Executing active Forth...", "info");
                if (this.onRunCode) this.onRunCode();
            }
            this.updateStackDisplay();
        } else if (key === "CLEAR") {
            this.playBuzzerTone(2800, 40);
            this.cmdBuffer = "";
            this.setLcdText("READY");
            this.setStatus("Cleared. Ready.", "info");
            this.updateCmdDisplay();
        } else if (key === "DEL") {
            this.playBuzzerTone(3600, 15);
            if (this.cmdBuffer.length > 0) {
                this.cmdBuffer = this.cmdBuffer.substring(0, this.cmdBuffer.length - 1);
                this.updateCmdDisplay();
            }
        } else if (key === "SPACE" || key === "SP") {
            this.playBuzzerTone(3600, 15);
            this.cmdBuffer += " ";
            this.updateCmdDisplay();
        } else if (key === "UP" || key === "DOWN" || key === "LEFT" || key === "RIGHT") {
            this.playBuzzerTone(3600, 20);
        } else {
            // Letter or character
            this.playBuzzerTone(3600, 20);
            this.cmdBuffer += key;
            this.updateCmdDisplay();
        }
    }
}

if (typeof module !== 'undefined') module.exports = { SimRunner };
