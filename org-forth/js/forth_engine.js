/**
 * Org-Forth - Interactive Forth Virtual Machine & Runtime Engine
 * Models Forth-79-style / FIG-Forth-style words plus primitives.
 */

class ForthEngine {
    constructor() {
        this.onOutput = null;    // Callback (text)
        this.onDisplay = null;   // Callback (lcdText, lcdDisplay)
        this.onBuzzer = null;    // Callback (freq, durationMs)
        this.onStep = null;      // Callback ({ step, type, loc, isPaused, isBreakpoint, isAnimating, includeCodeAnimation, dStack, rStack, loopStack, callStack })
        this.targetModel = 'organiser1'; // 'organiser1' | 'cm' | 'xp' | 'xp32' | 'lz' | 'lz64' | 'pos' | 'pos432' | 'pos464'
        this.lcdCols = 16;
        this.lcdRows = 1;
        this.lcdDisplay = (typeof LcdDisplay !== 'undefined') ? new LcdDisplay(null, 16, 1) : null;
        this.speedMode = 'max';  // 'max' | 'datapak' | 'ram' | 'debug'
        this.breakpoints = new Set();
        this.animateSteps = false;
        this.animateDelayMs = 180;
        this.isPaused = false;
        this.isAborted = false;
        this._isImmediateRepl = false;
        this._runEpoch = 0;
        this.stepResolver = null;
        this.stepCounter = 0;
        this.reset();
        //              1234567890123456 
        this.lcdText = "ORG I - FORTH";
        for (let i = 0; i < 16; i++) {
            this.lcdBuffer[i] = i < this.lcdText.length ? this.lcdText[i] : " ";
        }
        this.syncLcdDisplayFromBuffer();
    }

    setLcdDisplay(lcdDisplay) {
        this.lcdDisplay = lcdDisplay || null;
        if (this.lcdDisplay) {
            this.lcdDisplay.setGeometry(this.lcdCols, this.lcdRows);
            this.syncLcdDisplayFromBuffer();
        }
    }

    syncLcdDisplayFromBuffer() {
        if (!this.lcdDisplay || !this.lcdBuffer) return;
        const cols = this.lcdCols || 16;
        const rows = this.lcdRows || 1;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const ch = this.lcdBuffer[r * cols + c];
                const code = (typeof ch === 'string' && ch.length > 0) ? (ch.charCodeAt(0) & 0xFF) : 32;
                this.lcdDisplay.writeCharAt(c, r, code);
            }
        }
        this.lcdDisplay.setCursorAt(this.cursorCol || 0, this.cursorRow || 0);
    }

    syncBufferFromLcdDisplay() {
        if (!this.lcdDisplay) return;
        const cols = this.lcdCols || 16;
        const rows = this.lcdRows || 1;
        if (!this.lcdBuffer || this.lcdBuffer.length !== cols * rows) {
            this.lcdBuffer = new Array(cols * rows).fill(" ");
        }
        const cursorAddr = this.lcdDisplay._cursorPos;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const addr = (typeof this.lcdDisplay.getVisibleDdramAddr === 'function')
                    ? this.lcdDisplay.getVisibleDdramAddr(c, r)
                    : this.lcdDisplay.coordToDdramAddr(c, r);
                const code = this.lcdDisplay._ddram[addr] & 0xFF;
                this.lcdBuffer[r * cols + c] = String.fromCharCode(code);
                if (this.lcdDisplay._ptrToScreen && addr === cursorAddr) {
                    this.cursorCol = c;
                    this.cursorRow = r;
                }
            }
        }
    }

    getLcdPortRole(addr) {
        if (this.targetModel === 'organiser1') {
            if ((addr & 0xFFFE) === 0x2000) {
                return (addr & 1) === 0 ? 'cmd' : 'data';
            }
        } else {
            if (addr === 0x0180) return 'cmd';
            if (addr === 0x0181) return 'data';
        }
        return null;
    }

    getModelLcdGeometry(model = this.targetModel) {
        const m = (model || 'organiser1').toLowerCase();
        if (m === 'lz' || m === 'lz64') return { cols: 20, rows: 4, modelByte: m === 'lz64' ? 13 : 14 };
        if (m === 'pos432' || m === 'pos464') return { cols: 20, rows: 4, modelByte: m === 'pos464' ? 0x1D : 0x8E };
        if (m === 'cm' || m === 'xp' || m === 'xp32' || m === 'pos') {
            return { cols: 16, rows: 2, modelByte: m === 'cm' ? 0 : (m === 'xp32' || m === 'pos' ? 2 : 1) };
        }
        return { cols: 16, rows: 1, modelByte: 0 };
    }

    setTargetModel(model) {
        this.targetModel = (model || 'organiser1').toLowerCase();
        const geom = this.getModelLcdGeometry(this.targetModel);
        this.lcdCols = geom.cols;
        this.lcdRows = geom.rows;
        this.reset();
        const title = this.targetModel === 'organiser1'
            ? "ORG I - FORTH"
            : `ORG II ${this.targetModel.toUpperCase()} FORTH`;
        for (let i = 0; i < Math.min(title.length, this.lcdCols); i++) {
            this.lcdBuffer[i] = title[i];
        }
        this.lcdText = this.formatLcdText();
        this.syncLcdDisplayFromBuffer();
        if (this.onDisplay) this.onDisplay(this.lcdText, this.lcdDisplay);
    }

    formatLcdText() {
        if (!this.lcdBuffer) return " ".repeat(this.lcdCols);
        if (this.lcdRows <= 1) return this.lcdBuffer.slice(0, this.lcdCols).join("");
        const lines = [];
        for (let r = 0; r < this.lcdRows; r++) {
            lines.push(this.lcdBuffer.slice(r * this.lcdCols, (r + 1) * this.lcdCols).join(""));
        }
        return lines.join("\n");
    }

    reset() {
        this._runEpoch = (this._runEpoch || 0) + 1;
        // Preserve external subscriber callbacks, breakpoints, animation & speed configuration across resets
        const savedOnOutput = this.onOutput;
        const savedOnDisplay = this.onDisplay;
        const savedOnBuzzer = this.onBuzzer;
        const savedOnStep = this.onStep;
        const savedOnWaitKey = this.onWaitKey;
        const savedOnPowerOff = this.onPowerOff;
        const savedSpeedMode = this.speedMode;
        const savedBreakpoints = this.breakpoints instanceof Set ? new Set(this.breakpoints) : new Set();
        const savedAnimateSteps = Boolean(this.animateSteps);
        const savedAnimateDelayMs = Number(this.animateDelayMs) || 180;

        // Cleanly unblock any pending single-step/pause resolver, animation timer, KEY wait, or active BEEP timer
        if (this._activeBeepCancel) {
            this._activeBeepCancel();
            this._activeBeepCancel = null;
        }
        if (this._activeAnimateCancel) {
            this._activeAnimateCancel();
            this._activeAnimateCancel = null;
        }
        if (this.waitingKeyResolver) {
            const kr = this.waitingKeyResolver;
            this.waitingKeyResolver = null;
            kr(4);
        }
        if (this.stepResolver) {
            this.isAborted = true;
            const r = this.stepResolver;
            this.stepResolver = null;
            r();
        }

        const savedTargetModel = this.targetModel || 'organiser1';
        const geom = this.getModelLcdGeometry(savedTargetModel);
        this.targetModel = savedTargetModel;
        this.lcdCols = geom.cols;
        this.lcdRows = geom.rows;

        this.dStack = [];        // Data Stack
        this.rStack = [];        // Return Stack
        this.loopStack = [];     // DO LOOP Index & Limit Stack
        this.callStack = [];     // Active Colon Word Call Stack
        this.controlStack = [];  // Compilation Control Flow Stack
        this.memory = new Uint8Array(65536); // 64K simulated address space
        this.here = (savedTargetModel === 'organiser1') ? 0x4800 : 0x3800; // Simulated user RAM
        this.base = 10;          // Number base
        this.isCompiling = false;
        this.currentWord = null;
        this.dictionary = [];    // List of words: { name, isImmediate, action, code, codeMeta, doc }
        this.outputBuffer = "";
        this.lcdBuffer = new Array(this.lcdCols * this.lcdRows).fill(" ");
        this.lcdText = this.formatLcdText();
        this.cursorCol = 0;
        this.cursorRow = 0;
        this._savedDisplayStack = [];
        if (this.lcdDisplay) {
            this.lcdDisplay.setGeometry(this.lcdCols, this.lcdRows);
            this.lcdDisplay.reset();
        }

        // Pre-populate Organiser II system memory bytes for preview parity
        this.memory[0xFFE8] = geom.modelByte;
        this.memory[0x2092] = this.lcdRows;
        this.memory[0x2093] = this.lcdCols;
        this.memory[0x2184] = (this.lcdRows === 4) ? 1 : 0;
        const now = new Date();
        this.memory[0x20C5] = (now.getFullYear() - 1900) & 0xFF;
        this.memory[0x20C6] = now.getMonth() & 0xFF;
        this.memory[0x20C7] = (now.getDate() - 1) & 0xFF;
        this.memory[0x20C8] = now.getHours() & 0xFF;
        this.memory[0x20C9] = now.getMinutes() & 0xFF;
        this.memory[0x20CA] = now.getSeconds() & 0xFF;

        this.speedMode = savedSpeedMode || 'max';
        this.breakpoints = savedBreakpoints;
        this.animateSteps = savedAnimateSteps;
        this.animateDelayMs = savedAnimateDelayMs;
        this.isPaused = false;
        this.isAborted = false;
        this.isExited = false;
        this.pendingKey = undefined;
        this.stepResolver = null;
        this.stepCounter = 0;
        this.stepMode = null;        // 'into' | 'over' | 'out' | null
        this.stepOverDepth = -1;
        this.stepOutDepth = -1;
        this.currentLocation = null; // { line, col, endCol, token, wordName }
        this._skipBreakpointLine = null;

        this.onOutput = savedOnOutput || null;
        this.onDisplay = savedOnDisplay || null;
        this.onBuzzer = savedOnBuzzer || null;
        this.onStep = savedOnStep || null;
        this.onWaitKey = savedOnWaitKey || null;
        this.onPowerOff = savedOnPowerOff || null;

        this.initDictionary();
    }

    toggleBreakpoint(line) {
        const ln = Number(line);
        if (!ln || ln < 1) return false;
        if (!this.breakpoints) this.breakpoints = new Set();
        if (this.breakpoints.has(ln)) {
            this.breakpoints.delete(ln);
            return false;
        } else {
            this.breakpoints.add(ln);
            return true;
        }
    }

    hasBreakpoint(line) {
        return Boolean(this.breakpoints && this.breakpoints.has(Number(line)));
    }

    setBreakpoints(lines) {
        this.breakpoints = new Set(Array.from(lines || []).map(Number).filter(n => n >= 1));
    }

    clearBreakpoints() {
        if (this.breakpoints) this.breakpoints.clear();
    }

    setAnimateSteps(enabled, delayMs) {
        this.animateSteps = Boolean(enabled);
        if (delayMs !== undefined && !isNaN(Number(delayMs))) {
            this.animateDelayMs = Math.max(10, Number(delayMs));
        }
        if (!this.animateSteps && this._activeAnimateCancel) {
            this._activeAnimateCancel();
        }
    }

    getBatchConfig() {
        switch (this.speedMode) {
            case 'debug':
                // Slow-motion debug: 20 Hz (50ms per step)
                return { batchSize: 1, delayMs: 50 };
            case 'datapak':
                // Organiser I Datapak in-situ paging (~1,800 ops/sec, ~30 ops per 16.6ms frame)
                return { batchSize: 30, delayMs: 0 };
            case 'ram':
                // Organiser I internal RAM execution (~9,000 ops/sec, ~150 ops per 16.6ms frame)
                return { batchSize: 150, delayMs: 0 };
            case 'max':
            default:
                return { batchSize: Infinity, delayMs: 0 };
        }
    }

    setSpeed(mode) {
        this.speedMode = mode;
        this.stepCounter = 0;
    }

    stepInto() {
        this.stepMode = 'into';
        this.isPaused = true;
        this._skipBreakpointLine = null;
        if (this._activeAnimateCancel) {
            this._activeAnimateCancel();
        }
        if (this.stepResolver) {
            const r = this.stepResolver;
            this.stepResolver = null;
            r();
        }
    }

    step() {
        this.stepInto();
    }

    stepOver() {
        this.stepMode = 'over';
        this.stepOverDepth = this.callStack ? this.callStack.length : 0;
        this.isPaused = false;
        this._skipBreakpointLine = null;
        if (this._activeAnimateCancel) {
            this._activeAnimateCancel();
        }
        if (this.stepResolver) {
            const r = this.stepResolver;
            this.stepResolver = null;
            r();
        }
    }

    stepOut() {
        const curDepth = this.callStack ? this.callStack.length : 0;
        if (curDepth > 0) {
            this.stepMode = 'out';
            this.stepOutDepth = curDepth - 1;
            this.isPaused = false;
            this._skipBreakpointLine = null;
            if (this._activeAnimateCancel) {
                this._activeAnimateCancel();
            }
            if (this.stepResolver) {
                const r = this.stepResolver;
                this.stepResolver = null;
                r();
            }
        } else {
            this.stepOver();
        }
    }

    pause() {
        this.isPaused = true;
        this.stepMode = null;
        if (this._activeAnimateCancel) {
            this._activeAnimateCancel();
        }
    }

    resume() {
        this.isPaused = false;
        this.stepMode = null;
        this._skipBreakpointLine = this.currentLocation ? this.currentLocation.line : null;
        if (this.stepResolver) {
            const r = this.stepResolver;
            this.stepResolver = null;
            r();
        }
    }

    _sleepCancellable(ms, rejectOnAbort = true) {
        const epoch = this._runEpoch;
        if (!this._activeTimers) this._activeTimers = new Set();
        return new Promise((resolve, reject) => {
            let settled = false;
            const cancel = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                this._activeTimers.delete(cancel);
                if (rejectOnAbort) reject(new Error("Execution halted by user"));
                else resolve();
            };
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                this._activeTimers.delete(cancel);
                if (rejectOnAbort && (this.isAborted || this._runEpoch !== epoch)) {
                    reject(new Error("Execution halted by user"));
                } else {
                    resolve();
                }
            }, ms);
            this._activeTimers.add(cancel);
        });
    }

    abort() {
        this._runEpoch = (this._runEpoch || 0) + 1;
        this.isAborted = true;
        this.stepMode = null;
        if (this._activeTimers && this._activeTimers.size > 0) {
            const cancels = Array.from(this._activeTimers);
            this._activeTimers.clear();
            for (const fn of cancels) fn();
        }
        if (this._activeBeepCancel) {
            this._activeBeepCancel();
            this._activeBeepCancel = null;
        }
        if (this._activeAnimateCancel) {
            this._activeAnimateCancel();
            this._activeAnimateCancel = null;
        }
        if (this.waitingKeyResolver) {
            const kr = this.waitingKeyResolver;
            this.waitingKeyResolver = null;
            kr(4);
        }
        if (this.stepResolver) {
            const r = this.stepResolver;
            this.stepResolver = null;
            r();
        }
    }

    async yieldIfNeeded(stepLabel = "", stepType = "", loc = null) {
        if (this.isAborted) {
            throw new Error("Execution halted by user");
        }
        if (this._isImmediateRepl) {
            return false;
        }

        if (loc) {
            this.currentLocation = loc;
        }

        if (this._skipBreakpointLine !== null && (!loc || loc.line !== this._skipBreakpointLine)) {
            this._skipBreakpointLine = null;
        }

        let hitBreakpoint = false;
        if (loc && loc.line && this.breakpoints && this.breakpoints.has(loc.line)) {
            if (this._skipBreakpointLine !== loc.line) {
                hitBreakpoint = true;
                this.isPaused = true;
                this.stepMode = null;
                this._skipBreakpointLine = loc.line;
            }
        }

        const currentDepth = this.callStack ? this.callStack.length : 0;
        if (this.stepMode === 'over' && currentDepth <= this.stepOverDepth) {
            this.isPaused = true;
            this.stepMode = null;
        } else if (this.stepMode === 'out' && currentDepth <= this.stepOutDepth) {
            this.isPaused = true;
            this.stepMode = null;
        } else if (this.stepMode === 'into') {
            this.isPaused = true;
            this.stepMode = null;
        }

        const isSteppingOrAnimating = Boolean(
            this.isPaused ||
            hitBreakpoint ||
            (this.animateSteps && !this.stepMode)
        );

        if (this.onStep) {
            this.onStep({
                step: stepLabel,
                type: stepType,
                loc: this.currentLocation,
                isPaused: this.isPaused,
                isBreakpoint: hitBreakpoint,
                isAnimating: Boolean(this.animateSteps && !this.isPaused && !this.stepMode),
                includeCodeAnimation: isSteppingOrAnimating,
                dStack: [...this.dStack],
                rStack: [...this.rStack],
                loopStack: this.loopStack.map(f => ({ ...f })),
                callStack: this.callStack ? this.callStack.map(f => ({ ...f })) : []
            });
        }

        // Single-step / Pause / Breakpoint gate
        if (this.isPaused) {
            const epoch = this._runEpoch;
            await new Promise(resolve => {
                this.stepResolver = resolve;
            });
            if (this.isAborted || this._runEpoch !== epoch) {
                throw new Error("Execution halted by user");
            }
            return true;
        }

        // Animated stepping delay gate (only when not fast-forwarding a Step Over / Step Out)
        if (this.animateSteps && !this.stepMode) {
            const epoch = this._runEpoch;
            await new Promise(resolve => {
                const delay = Math.max(10, Number(this.animateDelayMs) || 180);
                const timer = setTimeout(() => {
                    this._activeAnimateCancel = null;
                    resolve();
                }, delay);
                this._activeAnimateCancel = () => {
                    clearTimeout(timer);
                    this._activeAnimateCancel = null;
                    resolve();
                };
            });
            if (this.isAborted || this._runEpoch !== epoch) {
                throw new Error("Execution halted by user");
            }
            if (this.isPaused) {
                if (this.onStep) {
                    this.onStep({
                        step: stepLabel,
                        type: stepType,
                        loc: this.currentLocation,
                        isPaused: true,
                        isBreakpoint: false,
                        isAnimating: false,
                        includeCodeAnimation: true,
                        dStack: [...this.dStack],
                        rStack: [...this.rStack],
                        loopStack: this.loopStack.map(f => ({ ...f })),
                        callStack: this.callStack ? this.callStack.map(f => ({ ...f })) : []
                    });
                }
                const pauseEpoch = this._runEpoch;
                await new Promise(resolve => {
                    this.stepResolver = resolve;
                });
                if (this.isAborted || this._runEpoch !== pauseEpoch) {
                    throw new Error("Execution halted by user");
                }
            }
            return true;
        }

        if (this.speedMode === 'max') {
            this.stepCounter++;
            if (this.stepCounter >= 2000) {
                this.stepCounter = 0;
                const epoch = this._runEpoch;
                await new Promise(r => {
                    if (typeof requestAnimationFrame === 'function') {
                        requestAnimationFrame(r);
                    } else {
                        setTimeout(r, 0);
                    }
                });
                if (this.isAborted || this._runEpoch !== epoch) return true;
                return true;
            }
            return false;
        }

        const config = this.getBatchConfig();
        this.stepCounter++;

        if (this.stepCounter >= config.batchSize) {
            this.stepCounter = 0;
            const epoch = this._runEpoch;
            if (config.delayMs > 0) {
                await this._sleepCancellable(config.delayMs, true);
            } else {
                await new Promise(r => {
                    if (typeof requestAnimationFrame === 'function') {
                        requestAnimationFrame(r);
                    } else {
                        setTimeout(r, 16);
                    }
                });
            }
            if (this.isAborted || this._runEpoch !== epoch) {
                throw new Error("Execution halted by user");
            }
            return true;
        }
        return false;
    }

    _writeCharsToLcdBuffer(str, interpretControlChars = true) {
        const cols = this.lcdCols || 16;
        const rows = this.lcdRows || 1;
        if (!this.lcdBuffer || this.lcdBuffer.length !== cols * rows) {
            this.lcdBuffer = new Array(cols * rows).fill(" ");
        }
        for (let i = 0; i < str.length; i++) {
            const ch = str[i];
            if (interpretControlChars && (ch === '\n' || ch === '\r')) {
                this.cursorCol = 0;
                if (ch === '\n' && rows > 1) {
                    if (this.cursorRow + 1 < rows) {
                        this.cursorRow++;
                    } else {
                        for (let r = 0; r < rows - 1; r++) {
                            for (let c = 0; c < cols; c++) {
                                this.lcdBuffer[r * cols + c] = this.lcdBuffer[(r + 1) * cols + c];
                            }
                        }
                        for (let c = 0; c < cols; c++) {
                            this.lcdBuffer[(rows - 1) * cols + c] = " ";
                        }
                    }
                }
            } else {
                const row = Math.max(0, Math.min(rows - 1, this.cursorRow || 0));
                if (this.cursorCol < cols) {
                    this.lcdBuffer[row * cols + this.cursorCol] = ch;
                    this.cursorCol++;
                } else if (rows > 1) {
                    if (row + 1 < rows) {
                        this.cursorRow = row + 1;
                        this.cursorCol = 1;
                        this.lcdBuffer[this.cursorRow * cols] = ch;
                    } else {
                        for (let r = 0; r < rows - 1; r++) {
                            for (let c = 0; c < cols; c++) {
                                this.lcdBuffer[r * cols + c] = this.lcdBuffer[(r + 1) * cols + c];
                            }
                        }
                        for (let c = 0; c < cols; c++) {
                            this.lcdBuffer[(rows - 1) * cols + c] = " ";
                        }
                        this.lcdBuffer[(rows - 1) * cols] = ch;
                        this.cursorCol = 1;
                    }
                } else {
                    // Auto-scroll 16-character single-line display
                    this.lcdBuffer.shift();
                    this.lcdBuffer.push(ch);
                }
            }
        }
        this.lcdText = this.formatLcdText();
        this.syncLcdDisplayFromBuffer();
        if (this.onDisplay) this.onDisplay(this.lcdText, this.lcdDisplay);
    }

    print(str) {
        this.outputBuffer += str;
        if (this.onOutput) this.onOutput(str);
        this._writeCharsToLcdBuffer(str, true);
    }

    initDictionary() {
        const addWord = (name, action, isImmediate = false, doc = "", type = "V") => {
            this.dictionary.unshift({ name: name.toUpperCase(), action, isImmediate, doc, type });
        };

        // --- Stack Manipulation ---
        addWord("DUP", () => {
            if (this.dStack.length === 0) throw new Error("Stack underflow in DUP");
            this.dStack.push(this.dStack[this.dStack.length - 1]);
        }, false, "( x -- x x ) Duplicate top stack item", "E");

        addWord("?DUP", () => {
            if (this.dStack.length === 0) throw new Error("Stack underflow in ?DUP");
            const top = this.dStack[this.dStack.length - 1];
            if (top !== 0) this.dStack.push(top);
        }, false, "( x -- 0 | x x ) Duplicate if non-zero", "E");

        addWord("DROP", () => {
            if (this.dStack.length > 0) this.dStack.pop();
        }, false, "( x -- ) Discard top stack item", "E");

        addWord("SWAP", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in SWAP");
            const a = this.dStack.pop();
            const b = this.dStack.pop();
            this.dStack.push(a, b);
        }, false, "( x1 x2 -- x2 x1 ) Swap top two items", "E");

        addWord("OVER", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in OVER");
            this.dStack.push(this.dStack[this.dStack.length - 2]);
        }, false, "( x1 x2 -- x1 x2 x1 ) Copy second item to top", "E");

        addWord("ROT", () => {
            if (this.dStack.length < 3) throw new Error("Stack underflow in ROT");
            const c = this.dStack.pop();
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            this.dStack.push(b, c, a);
        }, false, "( x1 x2 x3 -- x2 x3 x1 ) Rotate top three items", "E");

        addWord("2DUP", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in 2DUP");
            const a = this.dStack[this.dStack.length - 2];
            const b = this.dStack[this.dStack.length - 1];
            this.dStack.push(a, b);
        }, false, "( d -- d d ) Duplicate top pair", "E");

        addWord("2DROP", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in 2DROP");
            this.dStack.pop();
            this.dStack.pop();
        }, false, "( d -- ) Discard top pair", "E");

        // --- Arithmetic & Logic ---
        addWord("+", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in +");
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            this.dStack.push((a + b) | 0);
        }, false, "( n1 n2 -- sum ) Add", "E");

        addWord("-", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in -");
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            this.dStack.push((a - b) | 0);
        }, false, "( n1 n2 -- diff ) Subtract", "E");

        addWord("*", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in *");
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            this.dStack.push(Math.imul(a, b));
        }, false, "( n1 n2 -- prod ) Multiply", "E");

        addWord("/", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in /");
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            if (b === 0) throw new Error("Division by zero");
            this.dStack.push((a / b) | 0);
        }, false, "( n1 n2 -- quot ) Integer divide", "E");

        addWord("MOD", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in MOD");
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            if (b === 0) throw new Error("Division by zero in MOD");
            this.dStack.push(a % b);
        }, false, "( n1 n2 -- rem ) Remainder", "E");

        addWord("/MOD", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in /MOD");
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            if (b === 0) throw new Error("Division by zero in /MOD");
            this.dStack.push(a % b, (a / b) | 0);
        }, false, "( n1 n2 -- rem quot ) Divide and remainder", "E");

        addWord("1+", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 1+");
            this.dStack[this.dStack.length - 1] = (this.dStack[this.dStack.length - 1] + 1) | 0;
        }, false, "( n -- n+1 ) Increment by 1", "E");

        addWord("1-", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 1-");
            this.dStack[this.dStack.length - 1] = (this.dStack[this.dStack.length - 1] - 1) | 0;
        }, false, "( n -- n-1 ) Decrement by 1", "E");

        addWord("2+", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 2+");
            this.dStack[this.dStack.length - 1] = (this.dStack[this.dStack.length - 1] + 2) | 0;
        }, false, "( n -- n+2 ) Increment by 2", "E");

        addWord("2-", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 2-");
            this.dStack[this.dStack.length - 1] = (this.dStack[this.dStack.length - 1] - 2) | 0;
        }, false, "( n -- n-2 ) Decrement by 2", "E");

        addWord("2*", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 2*");
            this.dStack[this.dStack.length - 1] = (this.dStack[this.dStack.length - 1] << 1) | 0;
        }, false, "( n -- n2 ) Arithmetic left shift by 1 (ASLD)", "E");

        addWord("2/", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 2/");
            this.dStack[this.dStack.length - 1] = (this.dStack[this.dStack.length - 1] >> 1) | 0;
        }, false, "( n -- n2 ) Arithmetic right shift by 1 (ASRA)", "E");

        addWord("ABS", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in ABS");
            this.dStack.push(Math.abs(this.dStack.pop()));
        }, false, "( n -- u ) Absolute value", "E");

        addWord("NEGATE", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in NEGATE");
            this.dStack.push((-this.dStack.pop()) | 0);
        }, false, "( n -- -n ) Two's complement negation (FORTH-79)", "E");

        addWord("MINUS", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in MINUS");
            this.dStack.push((-this.dStack.pop()) | 0);
        }, false, "( n -- -n ) Two's complement negation (FIG-FORTH)", "E");

        addWord("MIN", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in MIN");
            this.dStack.push(Math.min(this.dStack.pop(), this.dStack.pop()));
        }, false, "( n1 n2 -- min ) Minimum value", "E");

        addWord("MAX", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in MAX");
            this.dStack.push(Math.max(this.dStack.pop(), this.dStack.pop()));
        }, false, "( n1 n2 -- max ) Maximum value", "E");

        addWord("AND", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in AND");
            this.dStack.push(this.dStack.pop() & this.dStack.pop());
        }, false, "( x1 x2 -- x3 ) Bitwise AND", "E");

        addWord("OR", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in OR");
            this.dStack.push(this.dStack.pop() | this.dStack.pop());
        }, false, "( x1 x2 -- x3 ) Bitwise OR", "E");

        addWord("XOR", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in XOR");
            this.dStack.push(this.dStack.pop() ^ this.dStack.pop());
        }, false, "( x1 x2 -- x3 ) Bitwise XOR", "E");

        // --- Comparisons ---
        addWord("=", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in =");
            this.dStack.push(this.dStack.pop() === this.dStack.pop() ? 1 : 0);
        }, false, "( n1 n2 -- flag ) True if equal", "E");

        addWord("<", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in <");
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            this.dStack.push(a < b ? 1 : 0);
        }, false, "( n1 n2 -- flag ) True if n1 < n2", "E");

        addWord(">", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in >");
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            this.dStack.push(a > b ? 1 : 0);
        }, false, "( n1 n2 -- flag ) True if n1 > n2", "E");

        addWord("0=", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 0=");
            this.dStack.push(this.dStack.pop() === 0 ? 1 : 0);
        }, false, "( n -- flag ) True if 0", "E");

        addWord("NOT", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in NOT");
            this.dStack.push(this.dStack.pop() === 0 ? 1 : 0);
        }, false, "( flag -- !flag ) Logical inversion, synonym for 0= (FORTH-79)", "E");

        addWord("0<", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 0<");
            this.dStack.push(this.dStack.pop() < 0 ? 1 : 0);
        }, false, "( n -- flag ) True if negative", "E");

        addWord("0>", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 0>");
            this.dStack.push(this.dStack.pop() > 0 ? 1 : 0);
        }, false, "( n -- flag ) True if positive (FORTH-79)", "E");

        addWord("<>", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in <>");
            const b = this.dStack.pop();
            const a = this.dStack.pop();
            this.dStack.push(a !== b ? 1 : 0);
        }, false, "( n1 n2 -- flag ) True if not equal", "E");

        addWord("0<>", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in 0<>");
            this.dStack.push(this.dStack.pop() !== 0 ? 1 : 0);
        }, false, "( n -- flag ) True if non-zero", "E");

        addWord("U<", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in U<");
            const b = this.dStack.pop() >>> 0;
            const a = this.dStack.pop() >>> 0;
            this.dStack.push(a < b ? 1 : 0);
        }, false, "( u1 u2 -- flag ) True if unsigned u1 < u2 (FORTH-79)", "E");

        addWord("U>", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in U>");
            const b = this.dStack.pop() >>> 0;
            const a = this.dStack.pop() >>> 0;
            this.dStack.push(a > b ? 1 : 0);
        }, false, "( u1 u2 -- flag ) True if unsigned u1 > u2", "E");

        addWord("TRUE", () => {
            this.dStack.push(-1);
        }, false, "( -- -1 ) Standard boolean true constant (-1)", "E");

        addWord("FALSE", () => {
            this.dStack.push(0);
        }, false, "( -- 0 ) Standard boolean false constant (0)", "E");

        // --- Memory Access ---
        addWord("@", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in @");
            const addr = this.dStack.pop() & 0xFFFF;
            const val = (this.memory[addr] << 8) | this.memory[(addr + 1) & 0xFFFF];
            this.dStack.push((val & 0x8000) ? val - 0x10000 : val);
        }, false, "( a-addr -- x ) Fetch 16-bit word from memory", "E");

        addWord("!", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in !");
            const addr = this.dStack.pop() & 0xFFFF;
            const val = this.dStack.pop() & 0xFFFF;
            this.memory[addr] = (val >> 8) & 0xFF;
            this.memory[(addr + 1) & 0xFFFF] = val & 0xFF;
        }, false, "( x a-addr -- ) Store 16-bit word into memory", "E");

        addWord("+!", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in +!");
            const addr = this.dStack.pop() & 0xFFFF;
            const inc = this.dStack.pop();
            const cur = (this.memory[addr] << 8) | this.memory[(addr + 1) & 0xFFFF];
            const signedCur = (cur & 0x8000) ? cur - 0x10000 : cur;
            const next = (signedCur + inc) & 0xFFFF;
            this.memory[addr] = (next >> 8) & 0xFF;
            this.memory[(addr + 1) & 0xFFFF] = next & 0xFF;
        }, false, "( n a-addr -- ) Add n to 16-bit number at a-addr", "E");

        addWord("?", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in ?");
            const addr = this.dStack.pop() & 0xFFFF;
            const val = (this.memory[addr] << 8) | this.memory[(addr + 1) & 0xFFFF];
            const signedVal = (val & 0x8000) ? val - 0x10000 : val;
            this.print(signedVal.toString(this.base) + " ");
        }, false, "( a-addr -- ) Display 16-bit number at a-addr");

        addWord("C@", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in C@");
            const addr = this.dStack.pop() & 0xFFFF;
            const lcdRole = this.lcdDisplay ? this.getLcdPortRole(addr) : null;
            if (lcdRole === 'cmd') {
                this.dStack.push(this.lcdDisplay.getStatus());
                return;
            }
            if (lcdRole === 'data') {
                this.dStack.push(this.lcdDisplay.getData());
                return;
            }
            this.dStack.push(this.memory[addr]);
        }, false, "( c-addr -- char ) Fetch 8-bit byte from memory", "E");

        addWord("C!", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in C!");
            const addr = this.dStack.pop() & 0xFFFF;
            const char = this.dStack.pop() & 0xFF;
            this.memory[addr] = char;
            const lcdRole = this.lcdDisplay ? this.getLcdPortRole(addr) : null;
            if (lcdRole === 'cmd') {
                this.lcdDisplay.command(char);
                this.syncBufferFromLcdDisplay();
                this.lcdText = this.lcdDisplay.getScreenText();
                if (this.onDisplay) this.onDisplay(this.lcdText, this.lcdDisplay);
                return;
            }
            if (lcdRole === 'data') {
                this.lcdDisplay.setData(char);
                this.syncBufferFromLcdDisplay();
                this.lcdText = this.lcdDisplay.getScreenText();
                if (this.onDisplay) this.onDisplay(this.lcdText, this.lcdDisplay);
                return;
            }
            // Clearing OS key latch ($0081) also clears pendingKey in the simulator
            if (addr === 0x0081 && char === 0) {
                this.pendingKey = undefined;
            }
        }, false, "( char c-addr -- ) Store 8-bit byte into memory", "E");

        addWord("CMOVE", () => {
            if (this.dStack.length < 3) throw new Error("Stack underflow in CMOVE");
            const u = this.dStack.pop() & 0xFFFF;
            const to = this.dStack.pop() & 0xFFFF;
            const from = this.dStack.pop() & 0xFFFF;
            for (let i = 0; i < u; i++) {
                this.memory[(to + i) & 0xFFFF] = this.memory[(from + i) & 0xFFFF];
            }
        }, false, "( from to u -- ) Forth-79-style Memory Block Move", "E");

        addWord("FILL", () => {
            if (this.dStack.length < 3) throw new Error("Stack underflow in FILL");
            const b = this.dStack.pop() & 0xFF;
            const u = this.dStack.pop() & 0xFFFF;
            const addr = this.dStack.pop() & 0xFFFF;
            for (let i = 0; i < u; i++) {
                this.memory[(addr + i) & 0xFFFF] = b;
            }
        }, false, "( addr u b -- ) Forth-79-style Memory Fill", "E");

        addWord("BL", () => {
            this.dStack.push(32);
        }, false, "( -- 32 ) Forth-79-style blank/space character constant", "E");

        addWord("COUNT", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in COUNT");
            const cAddr = this.dStack.pop() & 0xFFFF;
            const len = this.memory[cAddr];
            this.dStack.push((cAddr + 1) & 0xFFFF);
            this.dStack.push(len);
        }, false, "( c-addr -- addr len ) Convert counted string to address and length (FORTH-79)", "E");

        // --- Number Base (FORTH-79 / FIG-FORTH) ---
        addWord("DECIMAL", () => {
            this.base = 10;
        }, false, "( -- ) Set number conversion base to decimal (10)");

        addWord("HEX", () => {
            this.base = 16;
        }, false, "( -- ) Set number conversion base to hexadecimal (16) (FIG-FORTH)");

        // --- Return Stack & Loop Control ---
        addWord(">R", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in >R");
            this.rStack.push(this.dStack.pop());
        }, false, "( x -- ) ( R: -- x ) Push onto return stack", "E");

        addWord("R>", () => {
            if (this.rStack.length < 1) throw new Error("Return stack underflow in R>");
            this.dStack.push(this.rStack.pop());
        }, false, "( -- x ) ( R: x -- ) Pop from return stack", "E");

        addWord("R@", () => {
            if (this.rStack.length < 1) throw new Error("Return stack underflow in R@");
            this.dStack.push(this.rStack[this.rStack.length - 1]);
        }, false, "( -- x ) ( R: x -- x ) Copy return stack top", "E");

        addWord("I", () => {
            if (this.loopStack.length === 0) throw new Error("I used outside DO LOOP");
            this.dStack.push(this.loopStack[this.loopStack.length - 1].idx);
        }, false, "( -- n ) Current DO LOOP index", "E");

        addWord("J", () => {
            if (this.loopStack.length < 2) throw new Error("J used outside nested DO LOOP");
            this.dStack.push(this.loopStack[this.loopStack.length - 2].idx);
        }, false, "( -- n ) Outer DO LOOP index", "E");

        addWord("LEAVE", () => {
            if (this.loopStack.length === 0) throw new Error("LEAVE used outside DO LOOP");
            const frame = this.loopStack[this.loopStack.length - 1];
            frame.idx = frame.limit;
        }, false, "( -- ) Force termination of DO LOOP at next LOOP / +LOOP", "E");

        // --- Terminal & Output ---
        addWord("EMIT", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in EMIT");
            const code = this.dStack.pop() & 0xFF;
            this.print(String.fromCharCode(code));
        }, false, "( char -- ) Print character");

        addWord("CR", () => {
            this.print("\n");
        }, false, "( -- ) Print newline");

        addWord("SPACE", () => {
            this.print(" ");
        }, false, "( -- ) Print a space");

        addWord("SPACES", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in SPACES");
            const n = Math.max(0, this.dStack.pop());
            this.print(" ".repeat(n));
        }, false, "( n -- ) Print n spaces");

        addWord(".", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in .");
            const val = this.dStack.pop();
            this.print(val.toString(this.base) + " ");
        }, false, "( n -- ) Print top signed number followed by space");

        addWord("U.", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in U.");
            const val = this.dStack.pop() & 0xFFFF;
            this.print(val.toString(this.base).toUpperCase() + " ");
        }, false, "( u -- ) Print top unsigned 16-bit number followed by space");

        addWord(".S", () => {
            this.print(`<${this.dStack.length}> ` + this.dStack.join(" ") + "\n");
        }, false, "( -- ) Display contents of the data stack");

        // --- Organiser I & II Primitives ---
        addWord("LCD-CLEAR", () => {
            const cols = this.lcdCols || 16;
            const rows = this.lcdRows || 1;
            this.lcdBuffer = new Array(cols * rows).fill(" ");
            this.cursorCol = 0;
            this.cursorRow = 0;
            if (this.lcdDisplay) {
                this.lcdDisplay.command(0x01);
            }
            this.lcdText = this.formatLcdText();
            if (this.onDisplay) this.onDisplay(this.lcdText, this.lcdDisplay);
            this.outputBuffer += "[LCD Cleared]\n";
            if (this.onOutput) this.onOutput("[LCD Cleared]\n");
        }, false, "( -- ) Clear the LCD display", "E");

        addWord("CLS", () => {
            this.executeWord("LCD-CLEAR");
        }, false, "( -- ) Alias for LCD-CLEAR", "E");

        addWord("LCD-PRINT", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in LCD-PRINT (addr len)");
            const len = Math.max(0, this.dStack.pop());
            const addr = this.dStack.pop() & 0xFFFF;
            let str = "";
            for (let i = 0; i < len; i++) {
                const byte = this.memory[(addr + i) & 0xFFFF];
                str += String.fromCharCode(byte);
            }
            this._writeCharsToLcdBuffer(str, false);
            this.outputBuffer += `[LCD: "${str}"]\n`;
            if (this.onOutput) this.onOutput(`[LCD: "${str}"]\n`);
        }, false, "( addr len -- ) Print string to LCD display", "E");

        addWord("TYPE", () => {
            this.executeWord("LCD-PRINT");
        }, false, "( addr len -- ) Forth-79-style Terminal Output (synonym for LCD-PRINT)", "E");

        addWord("MS", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in MS");
            const ms = Math.max(0, this.dStack.pop());
            if (ms > 0 && (this._isAsyncExecution || this.isPaused || this.speedMode !== 'max')) {
                return this._sleepCancellable(ms, true);
            }
        }, false, "( ms -- ) Calibrated synchronous millisecond delay (native RAM primitive)", "E");

        addWord("SAMPLE-1SEC-TICKS", () => {
            this.dStack.push(0);
        }, false, "( -- ticks ) Sample hardware FRC timer ticks across 1-second RTC tick window", "E");

        addWord("LCD-AT", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in LCD-AT (col row)");
            const row = this.dStack.pop();
            const col = this.dStack.pop();
            const maxRow = Math.max(0, (this.lcdRows || 1) - 1);
            const maxCol = Math.max(0, (this.lcdCols || 16) - 1);
            this.cursorRow = Math.max(0, Math.min(maxRow, row));
            this.cursorCol = Math.max(0, Math.min(maxCol, col));
            if (this.lcdDisplay) {
                this.lcdDisplay.setCursorAt(this.cursorCol, this.cursorRow);
                if (this.onDisplay) this.onDisplay(this.lcdText, this.lcdDisplay);
            }
        }, false, "( col row -- ) Set cursor coordinate on LCD", "E");

        addWord("BEEP", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in BEEP");
            const arg2 = this.dStack.pop() & 0xFFFF;
            const arg1 = this.dStack.pop() & 0xFFFF;
            let freq, dur;
            if (!this.targetModel || this.targetModel === 'organiser1') {
                // Organiser I hardware-native signature: ( cycles pitch_delay -- )
                const cycles = arg1;
                const delay = Math.max(1, arg2 & 0xFF);
                if (cycles === 0) return;
                const cpuCyclesPerToneCycle = 24 + 10 * delay;
                freq = Math.max(100, Math.min(8000, Math.round(921600 / cpuCyclesPerToneCycle)));
                dur = Math.max(5, Math.round((cycles * cpuCyclesPerToneCycle) / 921.6));
            } else {
                // Organiser II SWI BZ$TONE signature: ( duration pitch_period -- )
                dur = Math.max(5, arg1);
                freq = arg2 > 0 ? Math.max(100, Math.min(8000, Math.round(115200 / arg2))) : 1000;
            }
            if (this.onBuzzer) this.onBuzzer(freq, dur);
            this.outputBuffer += `[Buzzer: ${freq}Hz for ${dur}ms]\n`;
            if (this.onOutput) this.onOutput(`[Buzzer: ${freq}Hz for ${dur}ms]\n`);
            if (dur > 0 && (this._isAsyncExecution || this.isPaused || this.speedMode !== 'max')) {
                return this._sleepCancellable(dur, true);
            }
        }, false, "( cycles pitch_delay -- ) Sound piezoelectric buzzer (Org I hardware-native)", "E");

        addWord("TIME@", () => {
            const now = new Date();
            this.dStack.push(now.getSeconds());
            this.dStack.push(now.getMinutes());
            this.dStack.push(now.getHours());
            this.dStack.push(now.getDate());
            this.dStack.push(now.getMonth() + 1);
            this.dStack.push(now.getFullYear());
        }, false, "( -- sec min hr day mo yr ) Read Organiser I Real Time Clock", "E");

        addWord("KEY", () => {
            if (this.pendingKey !== undefined) {
                const k = this.pendingKey;
                this.pendingKey = undefined;
                this.memory[0x0081] = 0;
                this.memory[0x0084] = 0;
                this.dStack.push(k);
                return;
            }
            if (this._isAsyncExecution) {
                if (this.onWaitKey) this.onWaitKey(true);
                const keyEpoch = this._runEpoch;
                return new Promise((resolve, reject) => {
                    this.waitingKeyResolver = (code) => {
                        this.waitingKeyResolver = null;
                        this.memory[0x0081] = 0;
                        this.memory[0x0084] = 0;
                        if (this.onWaitKey) this.onWaitKey(false);
                        if (this.isAborted || this._runEpoch !== keyEpoch) {
                            reject(new Error("Execution halted by user"));
                            return;
                        }
                        this.dStack.push(code);
                        resolve();
                    };
                });
            }
            this.dStack.push(4);
        }, false, "( -- char ) Read keyboard character code", "E");

        addWord("KEY?", () => {
            // Returns true (1) if key is pending or OS new-key latch ($0081) is non-zero
            const hasKey = this.pendingKey !== undefined || this.memory[0x0081] !== 0;
            this.dStack.push(hasKey ? 1 : 0);
        }, false, "( -- flag ) Poll keyboard matrix", "E");

        addWord("ON-CLEAR?", () => {
            // Returns true (1) if pending key or OS key latch ($0081/$0084) is ON/CLEAR (code 4)
            const isOn = this.pendingKey === 4 || this.memory[0x0081] === 4 || this.memory[0x0084] === 4;
            this.dStack.push(isOn ? 1 : 0);
        }, false, "( -- flag ) Test if ON/CLEAR key is pressed", "E");

        addWord("WAIT-CLEAR", () => {
            if (this.onOutput) this.onOutput(" [WAIT ON/CLEAR] ");
        }, false, "( -- ) Wait for ON/CLEAR key release", "E");

        addWord("MENU", () => {
            if (this.onOutput) this.onOutput(" [OS MENU] ");
            this.isExited = true;
            return "EXIT";
        }, false, "( -- ) Clean return to Organiser I OS menu", "E");

        addWord("BYE", () => {
            if (this.onOutput) this.onOutput(" [OS MENU] ");
            this.isExited = true;
            return "EXIT";
        }, false, "( -- ) Synonym for MENU: return to Organiser I OS menu", "E");

        addWord("EXIT", () => {
            return "EXIT";
        }, false, "( -- ) Terminate active Forth execution thread", "E");

        addWord("EXECUTE", () => {
            if (this.dStack.length < 1) throw new Error("Stack underflow in EXECUTE");
            const target = this.dStack.pop() & 0xFFFF;
            if (target === 0xF061 || (target >= 0x2E00 && target <= 0x2FFF)) {
                const cols = this.lcdCols || 16;
                const rows = this.lcdRows || 1;
                this.lcdBuffer = new Array(cols * rows).fill(" ");
                if (this.lcdDisplay) this.lcdDisplay.switchOff();
                this.lcdText = this.formatLcdText();
                if (this.onDisplay) this.onDisplay(this.lcdText, this.lcdDisplay);
                this.outputBuffer += " [POWER OFF ($F061)] \n";
                if (this.onOutput) this.onOutput(" [POWER OFF ($F061)] \n");
                if (this.onPowerOff) this.onPowerOff();
                this.isExited = true;
                return "EXIT";
            }
        }, false, "( addr -- ) Execute subroutine or execution token at addr", "E");

        addWord("'LATEST", () => {
            this.dStack.push(0x4344);
        }, false, "( -- addr ) Return RAM address of dictionary head pointer ($4344)", "V");

        addWord("'DICT-HEAD", () => {
            this.dStack.push(0x4344);
        }, false, "( -- addr ) Synonym for 'LATEST ($4344)", "V");

        addWord("LATEST", () => {
            const addr = 0x4344;
            const nfa = (this.memory[addr] << 8) | this.memory[addr + 1];
            this.dStack.push(nfa);
        }, false, "( -- nfa ) Return Name Field Address of latest exported word", "V");

        addWord("STANDBY", () => {
            this.outputBuffer += " [STANDBY SLEEP] \n";
            if (this.onOutput) this.onOutput(" [STANDBY SLEEP] \n");
        }, false, "( -- ) Low-power standby sleep", "E");

        addWord("OFF", () => {
            const cols = this.lcdCols || 16;
            const rows = this.lcdRows || 1;
            this.lcdBuffer = new Array(cols * rows).fill(" ");
            if (this.lcdDisplay) this.lcdDisplay.switchOff();
            this.lcdText = this.formatLcdText();
            if (this.onDisplay) this.onDisplay(this.lcdText, this.lcdDisplay);
            this.outputBuffer += " [POWER OFF] \n";
            if (this.onOutput) this.onOutput(" [POWER OFF] \n");
            if (this.onPowerOff) this.onPowerOff();
            this.isExited = true;
            return "EXIT";
        }, false, "( -- ) Trip power-down latch", "E");

        addWord("'ON-SLEEP", () => {
            this.dStack.push(0x4348);
        }, false, "( -- addr ) Address of ON-SLEEP hook vector", "V");

        // --- Organiser II OS Service Primitives ---
        addWord("MODEL@", () => {
            this.dStack.push(this.memory[0xFFE8] & 0xFF);
        }, false, "( -- model ) Read Organiser II machine type byte ($FFE8: 0=CM, 1=XP, 13=LZ64, 14=LZ, 29=POS464, 142=POS432)", "E");

        addWord("BELL", () => {
            if (this.onBuzzer) this.onBuzzer(2000, 80);
            this.outputBuffer += "[SWI BZ$BELL]\n";
            if (this.onOutput) this.onOutput("[SWI BZ$BELL]\n");
        }, false, "( -- ) Sound standard Organiser II key/notification bell (SWI BZ$BELL #14)", "E");

        addWord("ALARM", () => {
            if (this.onBuzzer) this.onBuzzer(3200, 180);
            this.outputBuffer += "[SWI BZ$ALRM]\n";
            if (this.onOutput) this.onOutput("[SWI BZ$ALRM]\n");
        }, false, "( -- ) Sound Organiser II alarm tone (SWI BZ$ALRM #13)", "E");

        addWord(">CSTR", () => {
            if (this.dStack.length < 2) throw new Error("Stack underflow in >CSTR (addr len)");
            this.dStack.pop(); // len
            const addr = this.dStack.pop() & 0xFFFF;
            this.dStack.push((addr - 1) & 0xFFFF);
        }, false, "( addr len -- c-addr ) Convert string slice to length-prefixed c-addr", "E");

        addWord("SWI", () => {
            if (this.dStack.length < 3) throw new Error("Stack underflow in SWI (d x swi#)");
            const swiNum = this.dStack.pop() & 0xFF;
            const xIn = this.dStack.pop() & 0xFFFF;
            const dIn = this.dStack.pop() & 0xFFFF;
            let dOut = dIn;
            let xOut = xIn;
            let cFlag = 0;

            if (swiNum === 12) { // BT$SWOF
                this.executeWord("OFF");
            } else if (swiNum === 13) { // BZ$ALRM
                if (this.onBuzzer) this.onBuzzer(3200, 180);
            } else if (swiNum === 14) { // BZ$BELL
                if (this.onBuzzer) this.onBuzzer(2000, 80);
            } else if (swiNum === 15) { // BZ$TONE (D=pitch, X=duration)
                const freq = dIn > 0 ? Math.max(100, Math.min(8000, Math.round(115200 / dIn))) : 2000;
                if (this.onBuzzer) this.onBuzzer(freq, xIn || 50);
            } else if (swiNum === 16) { // DP$EMIT (A = char)
                const ch = (dIn >> 8) & 0xFF;
                if (ch === 12) {
                    this.executeWord("LCD-CLEAR");
                } else if (ch === 13 || ch === 10) {
                    this.print("\n");
                } else if (ch >= 32 && ch < 127) {
                    this.print(String.fromCharCode(ch));
                }
            } else if (swiNum === 17) { // DP$PRNT (X = addr, B = len)
                const len = dIn & 0xFF;
                let s = "";
                for (let i = 0; i < len; i++) {
                    s += String.fromCharCode(this.memory[(xIn + i) & 0xFFFF] || 32);
                }
                this.print(s);
            } else if (swiNum === 18) { // DP$REST (restore saved display buffer & cursor)
                if (this._savedDisplayStack && this._savedDisplayStack.length > 0) {
                    const saved = this._savedDisplayStack.pop();
                    this.lcdBuffer = saved.buffer.slice();
                    this.cursorCol = saved.cursorCol;
                    this.cursorRow = saved.cursorRow;
                    this.syncLcdDisplayFromBuffer();
                    this.lcdText = this.formatLcdText();
                    if (this.onDisplay) this.onDisplay(this.lcdText, this.lcdDisplay);
                }
            } else if (swiNum === 19) { // DP$SAVE (save current display buffer & cursor)
                if (!this._savedDisplayStack) this._savedDisplayStack = [];
                this._savedDisplayStack.push({
                    buffer: (this.lcdBuffer || []).slice(),
                    cursorCol: this.cursorCol || 0,
                    cursorRow: this.cursorRow || 0
                });
            } else if (swiNum === 20) { // DP$STAT (A = pos)
                const pos = (dIn >> 8) & 0xFF;
                const cols = this.lcdCols || 16;
                const rows = this.lcdRows || 1;
                this.cursorRow = Math.max(0, Math.min(rows - 1, Math.floor(pos / cols)));
                this.cursorCol = Math.max(0, Math.min(cols - 1, pos % cols));
                if (this.lcdDisplay) {
                    this.lcdDisplay.setCursorAt(this.cursorCol, this.cursorRow);
                }
            } else if (swiNum === 21 || swiNum === 110 || swiNum === 111) { // DP$VIEW / UT$DDSP / UT$DISP
                const addr = xIn;
                const len = this.memory[addr] || 0;
                let s = "";
                for (let i = 1; i <= Math.min(len, 80); i++) {
                    s += String.fromCharCode(this.memory[(addr + i) & 0xFFFF] || 32);
                }
                if (s) this.print(s);
            } else if (swiNum === 72) { // KB$GETK (blocks for keypress in async mode)
                if (this.pendingKey !== undefined) {
                    const k = this.pendingKey;
                    this.pendingKey = undefined;
                    dOut = k & 0xFF;
                } else if (this._isAsyncExecution) {
                    if (this.onWaitKey) this.onWaitKey(true);
                    const keyEpoch = this._runEpoch;
                    return new Promise((resolve, reject) => {
                        this.waitingKeyResolver = (code) => {
                            this.waitingKeyResolver = null;
                            if (this.onWaitKey) this.onWaitKey(false);
                            if (this.isAborted || this._runEpoch !== keyEpoch) {
                                reject(new Error("Execution halted by user"));
                                return;
                            }
                            this.dStack.push(code & 0xFF);
                            this.dStack.push(xOut & 0xFFFF);
                            this.dStack.push(0);
                            resolve();
                        };
                    });
                } else {
                    dOut = 13;
                }
            } else if (swiNum === 75) { // KB$TEST
                dOut = this.pendingKey !== undefined ? (this.pendingKey & 0xFF) : 0;
                if (this.pendingKey !== undefined) this.pendingKey = undefined;
            } else if (swiNum === 106) { // TM$TGET (X = 6-byte buffer)
                const now = new Date();
                this.memory[xIn & 0xFFFF] = (now.getFullYear() - 1900) & 0xFF;
                this.memory[(xIn + 1) & 0xFFFF] = now.getMonth() & 0xFF;
                this.memory[(xIn + 2) & 0xFFFF] = (now.getDate() - 1) & 0xFF;
                this.memory[(xIn + 3) & 0xFFFF] = now.getHours() & 0xFF;
                this.memory[(xIn + 4) & 0xFFFF] = now.getMinutes() & 0xFF;
                this.memory[(xIn + 5) & 0xFFFF] = now.getSeconds() & 0xFF;
            } else if (swiNum === 108) { // TM$WAIT (D = ticks at 20Hz = 50ms/tick)
                const ticks = dIn & 0xFFFF;
                const waitMs = ticks * 50;
                if (waitMs > 0 && (this._isAsyncExecution || this.isPaused || this.speedMode !== 'max')) {
                    const waitEpoch = this._runEpoch;
                    return new Promise((resolve, reject) => {
                        const timer = setTimeout(() => {
                            this._activeBeepCancel = null;
                            if (this.isAborted || this._runEpoch !== waitEpoch) {
                                reject(new Error("Execution halted by user"));
                                return;
                            }
                            this.dStack.push(0);
                            this.dStack.push(xOut & 0xFFFF);
                            this.dStack.push(0);
                            resolve();
                        }, waitMs);
                        this._activeBeepCancel = () => {
                            clearTimeout(timer);
                            this._activeBeepCancel = null;
                            reject(new Error("Execution halted by user"));
                        };
                    });
                }
                dOut = 0;
            } else if (swiNum === 122 || swiNum === 124) { // UT$UTOB (decimal) / UT$XTOB (hex)
                const val = dIn & 0xFFFF;
                const str = (swiNum === 124) ? val.toString(16).toUpperCase() : val.toString(10);
                for (let i = 0; i < str.length; i++) {
                    this.memory[(xIn + i) & 0xFFFF] = str.charCodeAt(i);
                }
                dOut = str.length & 0xFFFF;
                xOut = (xIn + str.length) & 0xFFFF;
            } else if (swiNum === 125) { // UT$YSNO (waits for Y/y/N/n; returns B='Y'/'N', C=1 if 'Y'/'y')
                const checkYsnoKey = (k) => {
                    if (k === 0x59 || k === 0x79) return { d: 0x59, c: 1 }; // 'Y' / 'y'
                    if (k === 0x4E || k === 0x6E || k === 4) return { d: 0x4E, c: 0 }; // 'N' / 'n' / ON/CLEAR
                    return null;
                };
                let resolvedYsno = false;
                if (this.pendingKey !== undefined) {
                    const k = this.pendingKey;
                    this.pendingKey = undefined;
                    const res = checkYsnoKey(k);
                    if (res) {
                        dOut = res.d;
                        cFlag = res.c;
                        resolvedYsno = true;
                    }
                }
                if (!resolvedYsno && this._isAsyncExecution) {
                    const keyEpoch = this._runEpoch;
                    const waitOneKey = () => new Promise((resolve, reject) => {
                        if (this.onWaitKey) this.onWaitKey(true);
                        this.waitingKeyResolver = (code) => {
                            this.waitingKeyResolver = null;
                            if (this.onWaitKey) this.onWaitKey(false);
                            if (this.isAborted || this._runEpoch !== keyEpoch) {
                                reject(new Error("Execution halted by user"));
                                return;
                            }
                            resolve(code & 0xFF);
                        };
                    });
                    return (async () => {
                        while (true) {
                            const code = await waitOneKey();
                            const res = checkYsnoKey(code);
                            if (res) {
                                this.dStack.push(res.d & 0xFFFF);
                                this.dStack.push(xOut & 0xFFFF);
                                this.dStack.push(res.c);
                                return;
                            }
                        }
                    })();
                } else {
                    dOut = 0x59; // Sync fallback: 'Y'
                    cFlag = 1;
                }
            } else if (swiNum === 130) { // DP$MSET
                const mode = (dIn >> 8) & 0x01;
                this.memory[0x2184] = mode;
            } else {
                this.outputBuffer += `[SWI #${swiNum} D=$${dIn.toString(16)} X=$${xIn.toString(16)}]\n`;
                if (this.onOutput) this.onOutput(`[SWI #${swiNum} D=$${dIn.toString(16)} X=$${xIn.toString(16)}]\n`);
            }

            this.dStack.push(dOut & 0xFFFF);
            this.dStack.push(xOut & 0xFFFF);
            this.dStack.push(cFlag);
        }, false, "( d x swi# -- d_out x_out c_flag ) Execute Organiser II OS SWI service", "E");

        if (typeof ORG2_SWI_NAMES !== 'undefined') {
            for (const [swiName, swiCode] of Object.entries(ORG2_SWI_NAMES)) {
                addWord(swiName, () => {
                    this.dStack.push(swiCode);
                }, false, `( -- ${swiCode} ) Organiser II SWI #${swiCode}`, "V");
            }
        }

        // --- Compiler Directives & Control Structures ---
        addWord("DICT:", null, true, "( <words...> -- ) Declare words exported to pack dictionary", "C");
        addWord("EXPORT:", null, true, "( <words...> -- ) Synonym for DICT:", "C");
        addWord("MENU:", null, true, "( <label> <word> -- ) Declare Organiser I top-level menu item", "C");
        addWord("ACMENU:", null, true, "( <label> <word> [pos] -- ) Declare Organiser II top-level ACMENU.BIN item", "C");
        addWord("BOOT-POLICY:", null, true, "( <mode> -- ) Declare Organiser I boot arbitration policy", "C");
        addWord("SECTION:", null, true, "( <name> <size> [ALIGN <n>] -- ) Declare aligned Data pack section", "C");
        addWord(":", null, true, "( <name> -- ) Begin colon word definition", "C");
        addWord(";", null, true, "( -- ) Terminate colon word definition", "C");
        addWord("(", null, true, "( ccc<paren> -- ) Begin FORTH-79 / FIG-FORTH comment", "C");
        addWord("CONSTANT", null, false, "( n <name> -- ) Define named constant", "C");
        addWord("VARIABLE", null, false, "( <name> -- ) Allocate 2-byte static RAM variable", "C");
        addWord("IF", null, true, "( flag -- ) Conditional branch if false / zero", "C");
        addWord("ELSE", null, true, "( -- ) Alternative branch for IF block", "C");
        addWord("THEN", null, true, "( -- ) End of IF / ELSE conditional block", "C");
        addWord("BEGIN", null, true, "( -- ) Mark loop destination address", "C");
        addWord("AGAIN", null, true, "( -- ) Unconditional loop back to BEGIN (FIG-FORTH)", "C");
        addWord("WHILE", null, true, "( flag -- ) Exit BEGIN loop if condition false", "C");
        addWord("REPEAT", null, true, "( -- ) Unconditional branch back to BEGIN", "C");
        addWord("UNTIL", null, true, "( flag -- ) Loop back to BEGIN until condition is true", "C");
        addWord("DO", null, true, "( limit start -- ) Begin counted loop", "C");
        addWord("LOOP", null, true, "( -- ) Increment index by 1 and loop to DO", "C");
        addWord("+LOOP", null, true, "( n -- ) Add n to index and loop to DO until boundary crossed", "C");
        addWord('."', null, true, '( "ccc<quote>" -- ) Compile/print literal string to LCD', "C");
        addWord(',"', null, true, '( "ccc<quote>" -- addr len ) Compile literal string and push ( addr len )', "C");
        addWord("(LIT)", null, false, "( -- n ) Synthesized token: fetch 16-bit literal from thread", "C");
    }

    provideKey(code) {
        if (this.waitingKeyResolver) {
            const r = this.waitingKeyResolver;
            this.waitingKeyResolver = null;
            this.memory[0x0081] = 0;
            this.memory[0x0084] = 0;
            r(code);
        } else {
            this.pendingKey = code;
            const byteCode = code & 0xFF;
            this.memory[0x0081] = byteCode;
            this.memory[0x0084] = byteCode;
        }
    }

    findWord(name) {
        const target = name.toUpperCase();
        return this.dictionary.find(w => w.name === target) || null;
    }

    readWord16(addr) {
        const a = addr & 0xFFFF;
        const raw = (this.memory[a] << 8) | this.memory[(a + 1) & 0xFFFF];
        return (raw & 0x8000) ? raw - 0x10000 : raw;
    }

    writeWord16(addr, val) {
        const a = addr & 0xFFFF;
        const v = Number(val) & 0xFFFF;
        this.memory[a] = (v >> 8) & 0xFF;
        this.memory[(a + 1) & 0xFFFF] = v & 0xFF;
    }

    formatHex16(val) {
        const u = Number(val) & 0xFFFF;
        return "$" + u.toString(16).toUpperCase().padStart(4, "0");
    }

    getVariablesAndConstants(sourceFallback = "") {
        const items = [];
        const seen = new Set();

        // Collect live defined VARIABLE, CONSTANT, 2CONSTANT from dictionary in chronological order
        for (let i = this.dictionary.length - 1; i >= 0; i--) {
            const w = this.dictionary[i];
            if (!w || !w.kind || seen.has(w.name)) continue;
            if (w.kind === "VARIABLE") {
                seen.add(w.name);
                const signedVal = this.readWord16(w.addr);
                const unsignedVal = signedVal & 0xFFFF;
                const cByte = this.memory[w.addr & 0xFFFF];
                items.push({
                    name: w.name,
                    kind: "VARIABLE",
                    allocated: true,
                    addr: w.addr,
                    addrHex: this.formatHex16(w.addr),
                    value: signedVal,
                    unsignedValue: unsignedVal,
                    hex: this.formatHex16(unsignedVal),
                    byteValue: cByte,
                    byteHex: "$" + cByte.toString(16).toUpperCase().padStart(2, "0"),
                    line: w.defLine || null
                });
            } else if (w.kind === "CONSTANT") {
                seen.add(w.name);
                const signedVal = (w.value & 0x8000) ? ((w.value & 0xFFFF) - 0x10000) : (w.value | 0);
                items.push({
                    name: w.name,
                    kind: "CONSTANT",
                    allocated: true,
                    addr: null,
                    addrHex: "-",
                    value: signedVal,
                    unsignedValue: signedVal & 0xFFFF,
                    hex: this.formatHex16(signedVal),
                    line: w.defLine || null
                });
            } else if (w.kind === "2CONSTANT") {
                seen.add(w.name);
                items.push({
                    name: w.name,
                    kind: "2CONSTANT",
                    allocated: true,
                    addr: null,
                    addrHex: "-",
                    value: `${w.value1} ${w.value2}`,
                    value1: w.value1,
                    value2: w.value2,
                    hex: `${this.formatHex16(w.value1)} ${this.formatHex16(w.value2)}`,
                    line: w.defLine || null
                });
            }
        }

        // Also scan sourceFallback for any declared VARIABLE / CONSTANT not yet executed
        if (sourceFallback && typeof sourceFallback === "string") {
            try {
                const toks = this.tokenizeWithLoc(sourceFallback);
                for (let i = 0; i < toks.length; i++) {
                    const u = toks[i].upper;
                    if (u === "VARIABLE" && i + 1 < toks.length) {
                        const vTok = toks[i + 1];
                        const vName = vTok.upper;
                        if (!seen.has(vName)) {
                            seen.add(vName);
                            items.push({
                                name: vName,
                                kind: "VARIABLE",
                                allocated: false,
                                addr: null,
                                addrHex: "pending",
                                value: 0,
                                unsignedValue: 0,
                                hex: "$0000",
                                byteValue: 0,
                                byteHex: "$00",
                                line: toks[i].line
                            });
                        }
                        i++;
                    } else if (u === "CONSTANT" && i + 1 < toks.length) {
                        const cTok = toks[i + 1];
                        const cName = cTok.upper;
                        if (!seen.has(cName)) {
                            seen.add(cName);
                            const prevNum = i > 0 ? this.parseNumber(toks[i - 1].text) : 0;
                            const val = prevNum !== null ? prevNum : 0;
                            items.push({
                                name: cName,
                                kind: "CONSTANT",
                                allocated: false,
                                addr: null,
                                addrHex: "-",
                                value: val,
                                unsignedValue: val & 0xFFFF,
                                hex: this.formatHex16(val),
                                line: toks[i].line
                            });
                        }
                        i++;
                    } else if (u === "2CONSTANT" && i + 1 < toks.length) {
                        const cTok = toks[i + 1];
                        const cName = cTok.upper;
                        if (!seen.has(cName)) {
                            seen.add(cName);
                            const n2 = i > 0 ? (this.parseNumber(toks[i - 1].text) || 0) : 0;
                            const n1 = i > 1 ? (this.parseNumber(toks[i - 2].text) || 0) : 0;
                            items.push({
                                name: cName,
                                kind: "2CONSTANT",
                                allocated: false,
                                addr: null,
                                addrHex: "-",
                                value: `${n1} ${n2}`,
                                value1: n1,
                                value2: n2,
                                hex: `${this.formatHex16(n1)} ${this.formatHex16(n2)}`,
                                line: toks[i].line
                            });
                        }
                        i++;
                    }
                }
            } catch (_) {
                // Ignore syntax errors in uncompiled editor draft during static scan
            }
        }

        return items;
    }

    setVariableValue(name, rawInput) {
        const target = String(name || "").toUpperCase();
        const parsed = typeof rawInput === "number" ? rawInput : this.parseNumber(String(rawInput).trim());
        if (parsed === null || isNaN(parsed)) return false;

        let entry = this.dictionary.find(w => w.name === target && (w.kind === "VARIABLE" || w.kind === "CONSTANT"));
        if (!entry) {
            // If VARIABLE wasn't allocated yet, allocate it now so the user can pre-set it
            const addr = this.here;
            this.here += 2;
            entry = {
                name: target,
                kind: "VARIABLE",
                addr,
                action: () => this.dStack.push(addr),
                isImmediate: false,
                doc: `( -- addr )`,
                type: "U"
            };
            this.dictionary.unshift(entry);
        }

        if (entry.kind === "VARIABLE") {
            this.writeWord16(entry.addr, parsed);
            return true;
        } else if (entry.kind === "CONSTANT") {
            entry.value = parsed | 0;
            return true;
        }
        return false;
    }

    setStackItem(stackName, indexFromBottom, rawInput) {
        const parsed = typeof rawInput === "number" ? rawInput : this.parseNumber(String(rawInput).trim());
        if (parsed === null || isNaN(parsed)) return false;
        const val = parsed | 0;

        if (stackName === "dStack") {
            if (indexFromBottom >= 0 && indexFromBottom < this.dStack.length) {
                this.dStack[indexFromBottom] = val;
                return true;
            }
        } else if (stackName === "rStack") {
            if (indexFromBottom >= 0 && indexFromBottom < this.rStack.length) {
                this.rStack[indexFromBottom] = val;
                return true;
            }
        } else if (stackName === "loopIdx") {
            if (indexFromBottom >= 0 && indexFromBottom < this.loopStack.length) {
                this.loopStack[indexFromBottom].idx = val;
                return true;
            }
        } else if (stackName === "loopLimit") {
            if (indexFromBottom >= 0 && indexFromBottom < this.loopStack.length) {
                this.loopStack[indexFromBottom].limit = val;
                return true;
            }
        }
        return false;
    }

    executeStepsSync(steps) {
        let pc = 0;
        const maxSteps = 100000;
        let stepCount = 0;

        while (pc < steps.length) {
            if (++stepCount > maxSteps) throw new Error("Infinite loop detected in Forth word");
            const step = steps[pc];

            if (typeof step === 'function') {
                const res = step();
                if (res === 'EXIT' || this.isExited) return;
                pc++;
            } else if (step && step.type === 'ENDWORD') {
                pc++;
            } else if (step && step.type === 'BRANCH') {
                pc = step.target;
            } else if (step && step.type === '0BRANCH') {
                if (this.dStack.length < 1) throw new Error("Stack underflow in IF/WHILE/UNTIL");
                const cond = this.dStack.pop();
                if (cond === 0) {
                    pc = step.target;
                } else {
                    pc++;
                }
            } else if (step && step.type === 'DO') {
                if (this.dStack.length < 2) throw new Error("Stack underflow in DO (limit start)");
                const start = this.dStack.pop();
                const limit = this.dStack.pop();
                this.loopStack.push({ idx: start, limit });
                pc++;
            } else if (step && step.type === 'LOOP') {
                if (this.loopStack.length === 0) throw new Error("LOOP without DO");
                const frame = this.loopStack[this.loopStack.length - 1];
                frame.idx++;
                if (frame.idx < frame.limit) {
                    pc = step.target;
                } else {
                    this.loopStack.pop();
                    pc++;
                }
            } else if (step && step.type === '+LOOP') {
                if (this.loopStack.length === 0) throw new Error("+LOOP without DO");
                if (this.dStack.length < 1) throw new Error("Stack underflow in +LOOP");
                const inc = this.dStack.pop();
                const frame = this.loopStack[this.loopStack.length - 1];
                frame.idx += inc;
                if ((inc >= 0 && frame.idx < frame.limit) || (inc < 0 && frame.idx >= frame.limit)) {
                    pc = step.target;
                } else {
                    this.loopStack.pop();
                    pc++;
                }
            } else if (typeof step === 'string') {
                const word = this.dictionary.find(w => w.name === step.toUpperCase());
                if (!word) throw new Error(`Unknown word: "${step}"`);
                if (typeof word.action === 'function') {
                    const res = word.action();
                    if (res === 'EXIT' || this.isExited) return;
                } else if (Array.isArray(word.code)) {
                    this.executeStepsSync(word.code);
                    if (this.isExited) return;
                }
                pc++;
            } else if (typeof step === 'number') {
                this.dStack.push(step);
                pc++;
            } else {
                pc++;
            }
        }
    }

    async executeStepsAsync(steps, codeMeta = null, wordName = null) {
        let pc = 0;
        const maxSteps = 1000000;
        let stepCount = 0;

        while (pc < steps.length) {
            if (this.isAborted) throw new Error("Execution halted by user");
            if (++stepCount > maxSteps) throw new Error("Infinite loop detected in Forth word");
            const step = steps[pc];
            const meta = (codeMeta && codeMeta[pc]) ? codeMeta[pc] : null;
            const loc = meta ? {
                line: meta.line,
                col: meta.col,
                endCol: meta.endCol,
                token: meta.token,
                wordName: wordName || meta.wordName || null
            } : null;

            if (step && step.type === 'ENDWORD') {
                if (!this._isImmediateRepl && loc && loc.line && this.breakpoints && this.breakpoints.has(loc.line)) {
                    await this.yieldIfNeeded(";", "control", loc);
                }
                pc++;
                continue;
            }

            let stepLabel = "";
            let stepType = "step";
            if (typeof step === 'string') {
                stepLabel = step;
                stepType = "word";
            } else if (typeof step === 'number') {
                stepLabel = (meta && meta.token) ? meta.token : step.toString();
                stepType = "literal";
            } else if (step && step.type) {
                stepLabel = (meta && meta.token) ? meta.token : step.type;
                stepType = "control";
            } else if (typeof step === 'function') {
                stepLabel = step.stepLabel || (meta && meta.token) || '." ..."';
                stepType = step.stepType || "string";
            }

            const didYield = await this.yieldIfNeeded(stepLabel, stepType, loc);
            if (didYield) stepCount = 0;

            if (typeof step === 'function') {
                const res = step();
                if (res instanceof Promise) await res;
                if (res === 'EXIT' || this.isExited) return;
                pc++;
            } else if (step && step.type === 'BRANCH') {
                if (step.target <= pc) this._skipBreakpointLine = null;
                pc = step.target;
            } else if (step && step.type === '0BRANCH') {
                if (this.dStack.length < 1) throw new Error("Stack underflow in IF/WHILE/UNTIL");
                const cond = this.dStack.pop();
                if (cond === 0) {
                    if (step.target <= pc) this._skipBreakpointLine = null;
                    pc = step.target;
                } else {
                    pc++;
                }
            } else if (step && step.type === 'DO') {
                if (this.dStack.length < 2) throw new Error("Stack underflow in DO (limit start)");
                const start = this.dStack.pop();
                const limit = this.dStack.pop();
                this.loopStack.push({ idx: start, limit, line: loc ? loc.line : null, wordName: wordName || null });
                pc++;
            } else if (step && step.type === 'LOOP') {
                if (this.loopStack.length === 0) throw new Error("LOOP without DO");
                const frame = this.loopStack[this.loopStack.length - 1];
                frame.idx++;
                if (frame.idx < frame.limit) {
                    if (step.target <= pc) this._skipBreakpointLine = null;
                    pc = step.target;
                } else {
                    this.loopStack.pop();
                    pc++;
                }
            } else if (step && step.type === '+LOOP') {
                if (this.loopStack.length === 0) throw new Error("+LOOP without DO");
                if (this.dStack.length < 1) throw new Error("Stack underflow in +LOOP");
                const inc = this.dStack.pop();
                const frame = this.loopStack[this.loopStack.length - 1];
                frame.idx += inc;
                if ((inc >= 0 && frame.idx < frame.limit) || (inc < 0 && frame.idx >= frame.limit)) {
                    if (step.target <= pc) this._skipBreakpointLine = null;
                    pc = step.target;
                } else {
                    this.loopStack.pop();
                    pc++;
                }
            } else if (typeof step === 'string') {
                const word = this.dictionary.find(w => w.name === step.toUpperCase());
                if (!word) throw new Error(`Unknown word: "${step}"`);
                if (typeof word.action === 'function') {
                    const res = word.action(loc);
                    if (res instanceof Promise) await res;
                    if (res === 'EXIT' || this.isExited) return;
                } else if (Array.isArray(word.code)) {
                    this.callStack.push({
                        wordName: word.name,
                        defLine: word.defLine || null,
                        callerLine: loc ? loc.line : null,
                        callerCol: loc ? loc.col : null
                    });
                    try {
                        await this.executeStepsAsync(word.code, word.codeMeta, word.name);
                    } finally {
                        this.callStack.pop();
                    }
                    if (this.isExited) return;
                }
                pc++;
            } else if (typeof step === 'number') {
                this.dStack.push(step);
                pc++;
            } else {
                pc++;
            }
        }
    }

    executeSteps(steps, codeMeta = null, wordName = null) {
        if (this._isAsyncExecution || this.isPaused || this.animateSteps || (this.breakpoints && this.breakpoints.size > 0) || this.speedMode !== 'max') {
            return this.executeStepsAsync(steps, codeMeta, wordName);
        }
        return this.executeStepsSync(steps);
    }

    executeWord(name) {
        const word = this.findWord(name);
        if (!word) throw new Error(`Unknown word: "${name}"`);
        if (typeof word.action === 'function') {
            const res = word.action(this.currentLocation);
            if (res instanceof Promise) return res;
            return;
        }
        if (Array.isArray(word.code)) {
            return this.executeSteps(word.code, word.codeMeta, word.name);
        }
    }

    _logConsole(msg) {
        this.outputBuffer += msg;
        if (this.onOutput) this.onOutput(msg);
    }

    _registerAsmWord(asmWordName, defLine) {
        this.dictionary.unshift({
            name: asmWordName,
            defLine,
            action: () => {
                if (asmWordName === "FAST-AND") {
                    if (this.dStack.length < 2) throw new Error("Stack underflow in FAST-AND");
                    const n2 = this.dStack.pop();
                    const n1 = this.dStack.pop();
                    this.dStack.push((n1 & n2) & 0xFFFF);
                } else if (asmWordName === "FAST-OR") {
                    if (this.dStack.length < 2) throw new Error("Stack underflow in FAST-OR");
                    const n2 = this.dStack.pop();
                    const n1 = this.dStack.pop();
                    this.dStack.push((n1 | n2) & 0xFFFF);
                } else if (asmWordName === "FAST-XOR") {
                    if (this.dStack.length < 2) throw new Error("Stack underflow in FAST-XOR");
                    const n2 = this.dStack.pop();
                    const n1 = this.dStack.pop();
                    this.dStack.push((n1 ^ n2) & 0xFFFF);
                } else if (asmWordName === "FAST-CMOVE") {
                    if (this.dStack.length < 3) throw new Error("Stack underflow in FAST-CMOVE");
                    const count = this.dStack.pop();
                    const dst = this.dStack.pop();
                    const s = this.dStack.pop();
                    for (let b = 0; b < count; b++) {
                        this.memory[(dst + b) & 0xFFFF] = this.memory[(s + b) & 0xFFFF];
                    }
                } else if (asmWordName === "PULSE-BUZZER") {
                    if (this.dStack.length < 1) throw new Error("Stack underflow in PULSE-BUZZER");
                    const cycles = this.dStack.pop();
                    if (this.onBuzzer) this.onBuzzer(3600, 30);
                    this._logConsole(`[Buzzer Pulse: ${cycles} cycles]\n`);
                } else {
                    // Log to console only; never clobber the Virtual Organiser LCD with simulator notices
                    this._logConsole(`[${asmWordName}: native machine code skipped in Virtual Organiser; use Simorg1/Simulator3 or hardware]\n`);
                }
            },
            isImmediate: false,
            doc: "( native machine code )",
            type: "C"
        });
    }

    _compileCompletedWord(finishedWord) {
        finishedWord.action = (callerLoc = null) => {
            if (this._isAsyncExecution || this.isPaused || this.animateSteps || (this.breakpoints && this.breakpoints.size > 0) || this.speedMode !== 'max') {
                const locToUse = callerLoc || this.currentLocation || null;
                this.callStack.push({
                    wordName: finishedWord.name,
                    defLine: finishedWord.defLine || null,
                    callerLine: locToUse ? locToUse.line : null,
                    callerCol: locToUse ? locToUse.col : null
                });
                return Promise.resolve(
                    this.executeStepsAsync(finishedWord.code, finishedWord.codeMeta, finishedWord.name)
                ).finally(() => {
                    this.callStack.pop();
                });
            }
            return this.executeStepsSync(finishedWord.code);
        };
        this.dictionary.unshift(finishedWord);
    }

    runSync(source) {
        try {
            this.isExited = false;
            const richTokens = this.tokenizeWithLoc(source);
            let i = 0;

            while (i < richTokens.length) {
                const tok = richTokens[i];
                const token = tok.text;
                const upper = tok.upper;

                // Native 6301 Assembly Word: `ASM: name ... END-ASM`
                if (upper === "ASM:" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after 'ASM:'");
                    const asmWordName = richTokens[i++].upper;
                    const asmTokens = [];
                    while (i < richTokens.length && richTokens[i].upper !== "END-ASM") {
                        asmTokens.push(richTokens[i++].text);
                    }
                    if (i < richTokens.length && richTokens[i].upper === "END-ASM") i++;
                    this._registerAsmWord(asmWordName, defLine);
                    continue;
                }

                // Inline 6301 Assembly Block: `[ASM ... ASM]`
                if (upper === "[ASM") {
                    const asmStartTok = tok;
                    i++;
                    const inlineAsm = [];
                    while (i < richTokens.length && richTokens[i].upper !== "ASM]") {
                        inlineAsm.push(richTokens[i++].text);
                    }
                    if (i < richTokens.length && richTokens[i].upper === "ASM]") i++;
                    if (this.isCompiling) {
                        const fn = () => { };
                        fn.stepLabel = "[ASM...ASM]";
                        fn.stepType = "asm";
                        this.currentWord.code.push(fn);
                        this.currentWord.codeMeta.push({
                            line: asmStartTok.line,
                            col: asmStartTok.col,
                            endCol: asmStartTok.endCol,
                            token: "[ASM]",
                            wordName: this.currentWord.name
                        });
                    }
                    continue;
                }

                // Defining Word Machine Action: `<BUILDS ... ; / ;ASM ... END-ASM ;`
                if (upper === "<BUILDS" && this.isCompiling) {
                    i++;
                    while (i < richTokens.length) {
                        const t = richTokens[i].upper;
                        if (t === ";") {
                            i++;
                            break;
                        }
                        if (t === ";ASM") {
                            while (i < richTokens.length && richTokens[i].upper !== "END-ASM") i++;
                            if (i < richTokens.length && richTokens[i].upper === "END-ASM") i++;
                            if (i < richTokens.length && richTokens[i].text === ";") i++;
                            break;
                        }
                        i++;
                    }
                    this.isCompiling = false;
                    this.currentWord = null;
                    continue;
                }

                // 2CONSTANT <name>
                if (upper === "2CONSTANT" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after '2CONSTANT'");
                    const constName = richTokens[i++].upper;
                    if (this.dStack.length < 2) throw new Error("Stack underflow in 2CONSTANT");
                    const d2 = this.dStack.pop();
                    const d1 = this.dStack.pop();
                    const entry = {
                        name: constName,
                        kind: "2CONSTANT",
                        value1: d1,
                        value2: d2,
                        defLine,
                        action: () => {
                            this.dStack.push(entry.value1);
                            this.dStack.push(entry.value2);
                        },
                        isImmediate: false,
                        doc: "( -- " + d1 + " " + d2 + " ) Double constant",
                        type: "U"
                    };
                    this.dictionary.unshift(entry);
                    continue;
                }

                // Word compilation start: `: name`
                if (upper === ":" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after ':'");
                    const wordName = richTokens[i].upper;
                    this.currentWord = {
                        name: wordName,
                        code: [],
                        codeMeta: [],
                        defLine,
                        isImmediate: false,
                        doc: "( -- ) User defined Forth word",
                        type: "U"
                    };
                    this.controlStack = [];
                    this.isCompiling = true;
                    i++;
                    continue;
                }

                // Word compilation end: `;`
                if (upper === ";" && this.isCompiling) {
                    const finishedWord = this.currentWord;
                    finishedWord.code.push({ type: 'ENDWORD' });
                    finishedWord.codeMeta.push({
                        line: tok.line,
                        col: tok.col,
                        endCol: tok.endCol,
                        token: ";",
                        wordName: finishedWord.name
                    });
                    this._compileCompletedWord(finishedWord);
                    this.currentWord = null;
                    this.isCompiling = false;
                    i++;
                    continue;
                }

                // Dictionary export directives: `DICT: word1 word2 ...` or `EXPORT: ...`
                if (upper === "DICT:" || upper === "EXPORT:") {
                    const dictLine = tok.line;
                    while (i + 1 < richTokens.length && richTokens[i + 1].line === dictLine && !richTokens[i + 1].text.startsWith(":") && !richTokens[i + 1].text.startsWith("(") && richTokens[i + 1].upper !== "ASM:" && !richTokens[i + 1].text.startsWith("MENU:") && !richTokens[i + 1].text.startsWith("ACMENU:") && !richTokens[i + 1].text.startsWith("DICT:") && !richTokens[i + 1].text.startsWith("EXPORT:")) {
                        i++;
                        if (!this.exportedWords) this.exportedWords = [];
                        this.exportedWords.push(richTokens[i].upper);
                    }
                    i++;
                    continue;
                }

                // Boot arbitration directive (Organiser I compiler-only): `BOOT-POLICY: STRICT|COOPERATIVE|FORCE`
                if (upper === "BOOT-POLICY:") {
                    i += 2;
                    continue;
                }

                // Section overlay directive: `SECTION: <name> <size> [ALIGN <align>]`
                if (upper === "SECTION:") {
                    const secLine = tok.line;
                    const secName = (i + 1 < richTokens.length) ? richTokens[i + 1].upper : null;
                    i += 3; // skip SECTION:, <name>, <size>
                    if (i < richTokens.length && richTokens[i].upper === "ALIGN") {
                        i += 2; // skip ALIGN, <align>
                    }
                    if (secName) {
                        this.dictionary.unshift({
                            name: secName,
                            kind: "CONSTANT",
                            value: 0x7000,
                            defLine: secLine,
                            action: () => this.dStack.push(0x7000),
                            isImmediate: false,
                            doc: `( -- $7000 ) SECTION ${secName} address`,
                            type: "U"
                        });
                        this.dictionary.unshift({
                            name: secName + "-PAGE",
                            kind: "CONSTANT",
                            value: 0x70,
                            defLine: secLine,
                            action: () => this.dStack.push(0x70),
                            isImmediate: false,
                            doc: `( -- $70 ) SECTION ${secName} page`,
                            type: "U"
                        });
                    }
                    continue;
                }

                // Menu declaration directive: `MENU: label target [$flags]` or `ACMENU: label target [pos]`
                if (upper === "MENU:" || upper === "ACMENU:") {
                    const menuLine = tok.line;
                    i++;
                    const label = (i < richTokens.length) ? richTokens[i].text : "";
                    i++;
                    const target = (i < richTokens.length) ? richTokens[i].text : "";
                    let flags = null;
                    if (i + 1 < richTokens.length && /^(?:\$[0-9a-fA-F]+|0x[0-9a-fA-F]+|\d+)$/i.test(richTokens[i + 1].text)) {
                        i++;
                        const raw = richTokens[i].text;
                        flags = raw.startsWith("$")
                            ? parseInt(raw.slice(1), 16) & 0xFFFF
                            : raw.toLowerCase().startsWith("0x")
                                ? parseInt(raw.slice(2), 16) & 0xFFFF
                                : parseInt(raw, 10) & 0xFFFF;
                    }
                    if (!this.menuItems) this.menuItems = [];
                    this.menuItems.push({ label, target, flags, line: menuLine });
                    i++;
                    continue;
                }

                // String printing: `." hello "`
                if (upper === '."') {
                    const quoteTok = tok;
                    i++;
                    const str = (i < richTokens.length) ? richTokens[i].text : "";
                    if (this.isCompiling) {
                        const fn = () => this.print(str);
                        fn.stepLabel = `." ${str}"`;
                        fn.stepType = "string";
                        this.currentWord.code.push(fn);
                        this.currentWord.codeMeta.push({
                            line: quoteTok.line,
                            col: quoteTok.col,
                            endCol: quoteTok.endCol,
                            token: `." ${str}"`,
                            wordName: this.currentWord.name
                        });
                    } else {
                        this.print(str);
                    }
                    i++;
                    continue;
                }

                // String literal push: `," hello "` -> pushes ( addr len )
                if (upper === ',"') {
                    const quoteTok = tok;
                    i++;
                    const str = (i < richTokens.length) ? richTokens[i].text : "";
                    const strAddr = this.here;
                    for (let c = 0; c < str.length; c++) {
                        this.memory[(strAddr + c) & 0xFFFF] = str.charCodeAt(c) & 0xFF;
                    }
                    this.here = (this.here + str.length + 1) & ~1; // Even-align here
                    const strLen = str.length;
                    if (this.isCompiling) {
                        const fn = () => {
                            this.dStack.push(strAddr);
                            this.dStack.push(strLen);
                        };
                        fn.stepLabel = `," ${str}"`;
                        fn.stepType = "string";
                        this.currentWord.code.push(fn);
                        this.currentWord.codeMeta.push({
                            line: quoteTok.line,
                            col: quoteTok.col,
                            endCol: quoteTok.endCol,
                            token: `," ${str}"`,
                            wordName: this.currentWord.name
                        });
                    } else {
                        this.dStack.push(strAddr);
                        this.dStack.push(strLen);
                    }
                    i++;
                    continue;
                }

                // Control flow in compilation
                if (this.isCompiling) {
                    const metaObj = {
                        line: tok.line,
                        col: tok.col,
                        endCol: tok.endCol,
                        token: tok.text,
                        wordName: this.currentWord.name
                    };
                    if (upper === "IF") {
                        const instr = { type: '0BRANCH', target: -1 };
                        this.currentWord.code.push(instr);
                        this.currentWord.codeMeta.push(metaObj);
                        this.controlStack.push(instr);
                        i++;
                        continue;
                    }
                    if (upper === "ELSE") {
                        const ifInstr = this.controlStack.pop();
                        const elseInstr = { type: 'BRANCH', target: -1 };
                        this.currentWord.code.push(elseInstr);
                        this.currentWord.codeMeta.push(metaObj);
                        ifInstr.target = this.currentWord.code.length;
                        this.controlStack.push(elseInstr);
                        i++;
                        continue;
                    }
                    if (upper === "THEN") {
                        const prevInstr = this.controlStack.pop();
                        if (prevInstr) prevInstr.target = this.currentWord.code.length;
                        i++;
                        continue;
                    }
                    if (upper === "BEGIN") {
                        this.controlStack.push(this.currentWord.code.length);
                        i++;
                        continue;
                    }
                    if (upper === "WHILE") {
                        const instr = { type: '0BRANCH', target: -1 };
                        this.currentWord.code.push(instr);
                        this.currentWord.codeMeta.push(metaObj);
                        this.controlStack.push(instr);
                        i++;
                        continue;
                    }
                    if (upper === "REPEAT") {
                        const whileInstr = this.controlStack.pop();
                        const beginAddr = this.controlStack.pop();
                        this.currentWord.code.push({ type: 'BRANCH', target: beginAddr });
                        this.currentWord.codeMeta.push(metaObj);
                        if (whileInstr) whileInstr.target = this.currentWord.code.length;
                        i++;
                        continue;
                    }
                    if (upper === "UNTIL") {
                        const beginAddr = this.controlStack.pop();
                        this.currentWord.code.push({ type: '0BRANCH', target: beginAddr });
                        this.currentWord.codeMeta.push(metaObj);
                        i++;
                        continue;
                    }
                    if (upper === "AGAIN") {
                        const beginAddr = this.controlStack.pop();
                        this.currentWord.code.push({ type: 'BRANCH', target: beginAddr });
                        this.currentWord.codeMeta.push(metaObj);
                        i++;
                        continue;
                    }
                    if (upper === "DO") {
                        this.currentWord.code.push({ type: 'DO' });
                        this.currentWord.codeMeta.push(metaObj);
                        this.controlStack.push(this.currentWord.code.length);
                        i++;
                        continue;
                    }
                    if (upper === "LOOP") {
                        const loopStart = this.controlStack.pop();
                        this.currentWord.code.push({ type: 'LOOP', target: loopStart });
                        this.currentWord.codeMeta.push(metaObj);
                        i++;
                        continue;
                    }
                    if (upper === "+LOOP") {
                        const loopStart = this.controlStack.pop();
                        this.currentWord.code.push({ type: '+LOOP', target: loopStart });
                        this.currentWord.codeMeta.push(metaObj);
                        i++;
                        continue;
                    }
                }

                // CONSTANT <name>
                if (upper === "CONSTANT" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after CONSTANT");
                    const name = richTokens[i].upper;
                    const val = this.dStack.pop();
                    const entry = {
                        name,
                        kind: "CONSTANT",
                        value: val,
                        defLine,
                        action: () => this.dStack.push(entry.value),
                        isImmediate: false,
                        doc: `( -- ${val} )`,
                        type: "U"
                    };
                    this.dictionary.unshift(entry);
                    i++;
                    continue;
                }

                // VARIABLE <name>
                if (upper === "VARIABLE" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after VARIABLE");
                    const name = richTokens[i].upper;
                    const addr = this.here;
                    this.here += 2; // Allocate 2 bytes
                    this.dictionary.unshift({
                        name,
                        kind: "VARIABLE",
                        addr,
                        defLine,
                        action: () => this.dStack.push(addr),
                        isImmediate: false,
                        doc: `( -- addr )`,
                        type: "U"
                    });
                    i++;
                    continue;
                }

                // Check if existing word
                const word = this.findWord(token);
                if (word) {
                    if (this.isCompiling && !word.isImmediate) {
                        this.currentWord.code.push(word.name);
                        this.currentWord.codeMeta.push({
                            line: tok.line,
                            col: tok.col,
                            endCol: tok.endCol,
                            token: tok.text,
                            wordName: this.currentWord.name
                        });
                    } else {
                        if (typeof word.action === 'function') {
                            const res = word.action();
                            if (res === 'EXIT' || this.isExited) break;
                        } else if (Array.isArray(word.code)) {
                            this.executeStepsSync(word.code);
                            if (this.isExited) break;
                        }
                    }
                    i++;
                    continue;
                }

                // Number literal check
                const num = this.parseNumber(token);
                if (num !== null) {
                    if (this.isCompiling) {
                        this.currentWord.code.push(num);
                        this.currentWord.codeMeta.push({
                            line: tok.line,
                            col: tok.col,
                            endCol: tok.endCol,
                            token: tok.text,
                            wordName: this.currentWord.name
                        });
                    } else {
                        this.dStack.push(num);
                    }
                    i++;
                    continue;
                }

                if (token.startsWith('."')) {
                    throw new Error(`Syntax Error in '${token}': In Forth, '."' is a distinct dictionary word that must be followed by a space delimiter. Write '." ${token.substring(2)}' instead of '${token}' (the separating space is a syntax delimiter and is not part of the printed string).`);
                }
                if (token.startsWith(',"')) {
                    throw new Error(`Syntax Error in '${token}': In Forth, ',"' is a distinct dictionary word that must be followed by a space delimiter. Write '," ${token.substring(2)}' instead of '${token}' (the separating space is a syntax delimiter and is not part of the string).`);
                }

                throw new Error(`Unknown Forth word or token: "${token}"`);
            }

            return this.outputBuffer;
        } catch (err) {
            this.isCompiling = false;
            this.currentWord = null;
            this.controlStack = [];
            this.loopStack = [];
            this.rStack = [];
            this.callStack = [];
            throw err;
        }
    }

    async runAsync(source, options = {}) {
        const immediate = Boolean(options && options.immediate);
        const runEpoch = this._runEpoch;
        const prevAsync = this._isAsyncExecution;
        const prevImmediate = this._isImmediateRepl;
        const prevPaused = this.isPaused;
        const prevStepMode = this.stepMode;
        const prevStepCounter = this.stepCounter;
        const prevIsAborted = this.isAborted;
        const prevIsExited = this.isExited;
        const prevLoc = this.currentLocation;
        const savedCallStack = immediate ? this.callStack.map(f => ({ ...f })) : null;
        const savedRStack = immediate ? [...this.rStack] : null;
        const savedLoopStack = immediate ? this.loopStack.map(f => ({ ...f })) : null;

        this._isAsyncExecution = true;
        this._isImmediateRepl = immediate;
        try {
            this.isAborted = false;
            this.isExited = false;
            if (!immediate) {
                this.stepCounter = 0;
            }
            const richTokens = this.tokenizeWithLoc(source);
            let i = 0;
            let executedTopLevelRuntime = false;

            while (i < richTokens.length) {
                if (this.isAborted) throw new Error("Execution halted by user");
                const tok = richTokens[i];
                const token = tok.text;
                const upper = tok.upper;
                const tokLoc = {
                    line: tok.line,
                    col: tok.col,
                    endCol: tok.endCol,
                    token: tok.text,
                    wordName: null
                };

                // Native 6301 Assembly Word: `ASM: name ... END-ASM`
                if (upper === "ASM:" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after 'ASM:'");
                    const asmWordName = richTokens[i++].upper;
                    const asmTokens = [];
                    while (i < richTokens.length && richTokens[i].upper !== "END-ASM") {
                        asmTokens.push(richTokens[i++].text);
                    }
                    if (i < richTokens.length && richTokens[i].upper === "END-ASM") i++;
                    this._registerAsmWord(asmWordName, defLine);
                    continue;
                }

                // Inline 6301 Assembly Block: `[ASM ... ASM]`
                if (upper === "[ASM") {
                    const asmStartTok = tok;
                    i++;
                    const inlineAsm = [];
                    while (i < richTokens.length && richTokens[i].upper !== "ASM]") {
                        inlineAsm.push(richTokens[i++].text);
                    }
                    if (i < richTokens.length && richTokens[i].upper === "ASM]") i++;
                    if (this.isCompiling) {
                        const fn = () => { };
                        fn.stepLabel = "[ASM...ASM]";
                        fn.stepType = "asm";
                        this.currentWord.code.push(fn);
                        this.currentWord.codeMeta.push({
                            line: asmStartTok.line,
                            col: asmStartTok.col,
                            endCol: asmStartTok.endCol,
                            token: "[ASM]",
                            wordName: this.currentWord.name
                        });
                    }
                    continue;
                }

                // Defining Word Machine Action: `<BUILDS ... ; / ;ASM ... END-ASM ;`
                if (upper === "<BUILDS" && this.isCompiling) {
                    i++;
                    while (i < richTokens.length) {
                        const t = richTokens[i].upper;
                        if (t === ";") {
                            i++;
                            break;
                        }
                        if (t === ";ASM") {
                            while (i < richTokens.length && richTokens[i].upper !== "END-ASM") i++;
                            if (i < richTokens.length && richTokens[i].upper === "END-ASM") i++;
                            if (i < richTokens.length && richTokens[i].text === ";") i++;
                            break;
                        }
                        i++;
                    }
                    this.isCompiling = false;
                    this.currentWord = null;
                    continue;
                }

                // 2CONSTANT <name>
                if (upper === "2CONSTANT" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after '2CONSTANT'");
                    const nameTok = richTokens[i++];
                    const constName = nameTok.upper;
                    await this.yieldIfNeeded(`2CONSTANT ${constName}`, "def", {
                        line: defLine,
                        col: tok.col,
                        endCol: nameTok.endCol,
                        token: `2CONSTANT ${constName}`,
                        wordName: null
                    });
                    if (this.dStack.length < 2) throw new Error("Stack underflow in 2CONSTANT");
                    const d2 = this.dStack.pop();
                    const d1 = this.dStack.pop();
                    const entry = {
                        name: constName,
                        kind: "2CONSTANT",
                        value1: d1,
                        value2: d2,
                        defLine,
                        action: () => {
                            this.dStack.push(entry.value1);
                            this.dStack.push(entry.value2);
                        },
                        isImmediate: false,
                        doc: "( -- " + d1 + " " + d2 + " ) Double constant",
                        type: "U"
                    };
                    this.dictionary.unshift(entry);
                    continue;
                }

                // Word compilation start: `: name`
                if (upper === ":" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after ':'");
                    const wordName = richTokens[i].upper;
                    this.currentWord = {
                        name: wordName,
                        code: [],
                        codeMeta: [],
                        defLine,
                        isImmediate: false,
                        doc: "( -- ) User defined Forth word",
                        type: "U"
                    };
                    this.controlStack = [];
                    this.isCompiling = true;
                    i++;
                    continue;
                }

                // Word compilation end: `;`
                if (upper === ";" && this.isCompiling) {
                    const finishedWord = this.currentWord;
                    finishedWord.code.push({ type: 'ENDWORD' });
                    finishedWord.codeMeta.push({
                        line: tok.line,
                        col: tok.col,
                        endCol: tok.endCol,
                        token: ";",
                        wordName: finishedWord.name
                    });
                    this._compileCompletedWord(finishedWord);
                    this.currentWord = null;
                    this.isCompiling = false;
                    i++;
                    continue;
                }

                // Dictionary export directives: `DICT: word1 word2 ...` or `EXPORT: ...`
                if (upper === "DICT:" || upper === "EXPORT:") {
                    const dictLine = tok.line;
                    while (i + 1 < richTokens.length && richTokens[i + 1].line === dictLine && !richTokens[i + 1].text.startsWith(":") && !richTokens[i + 1].text.startsWith("(") && richTokens[i + 1].upper !== "ASM:" && !richTokens[i + 1].text.startsWith("MENU:") && !richTokens[i + 1].text.startsWith("ACMENU:") && !richTokens[i + 1].text.startsWith("DICT:") && !richTokens[i + 1].text.startsWith("EXPORT:")) {
                        i++;
                        if (!this.exportedWords) this.exportedWords = [];
                        this.exportedWords.push(richTokens[i].upper);
                    }
                    i++;
                    continue;
                }

                // Boot arbitration directive (Organiser I compiler-only): `BOOT-POLICY: STRICT|COOPERATIVE|FORCE`
                if (upper === "BOOT-POLICY:") {
                    i += 2;
                    continue;
                }

                // Section overlay directive: `SECTION: <name> <size> [ALIGN <align>]`
                if (upper === "SECTION:") {
                    const secLine = tok.line;
                    const secName = (i + 1 < richTokens.length) ? richTokens[i + 1].upper : null;
                    i += 3; // skip SECTION:, <name>, <size>
                    if (i < richTokens.length && richTokens[i].upper === "ALIGN") {
                        i += 2; // skip ALIGN, <align>
                    }
                    if (secName) {
                        this.dictionary.unshift({
                            name: secName,
                            kind: "CONSTANT",
                            value: 0x7000,
                            defLine: secLine,
                            action: () => this.dStack.push(0x7000),
                            isImmediate: false,
                            doc: `( -- $7000 ) SECTION ${secName} address`,
                            type: "U"
                        });
                        this.dictionary.unshift({
                            name: secName + "-PAGE",
                            kind: "CONSTANT",
                            value: 0x70,
                            defLine: secLine,
                            action: () => this.dStack.push(0x70),
                            isImmediate: false,
                            doc: `( -- $70 ) SECTION ${secName} page`,
                            type: "U"
                        });
                    }
                    continue;
                }

                // Menu declaration directive: `MENU: label target [$flags]` or `ACMENU: label target [pos]`
                if (upper === "MENU:" || upper === "ACMENU:") {
                    const menuLine = tok.line;
                    i++;
                    const label = (i < richTokens.length) ? richTokens[i].text : "";
                    i++;
                    const target = (i < richTokens.length) ? richTokens[i].text : "";
                    let flags = null;
                    if (i + 1 < richTokens.length && /^(?:\$[0-9a-fA-F]+|0x[0-9a-fA-F]+|\d+)$/i.test(richTokens[i + 1].text)) {
                        i++;
                        const raw = richTokens[i].text;
                        flags = raw.startsWith("$")
                            ? parseInt(raw.slice(1), 16) & 0xFFFF
                            : raw.toLowerCase().startsWith("0x")
                                ? parseInt(raw.slice(2), 16) & 0xFFFF
                                : parseInt(raw, 10) & 0xFFFF;
                    }
                    if (!this.menuItems) this.menuItems = [];
                    this.menuItems.push({ label, target, flags, line: menuLine });
                    i++;
                    continue;
                }

                // String printing: `." hello "`
                if (upper === '."') {
                    const quoteTok = tok;
                    i++;
                    const str = (i < richTokens.length) ? richTokens[i].text : "";
                    if (this.isCompiling) {
                        const fn = () => this.print(str);
                        fn.stepLabel = `." ${str}"`;
                        fn.stepType = "string";
                        this.currentWord.code.push(fn);
                        this.currentWord.codeMeta.push({
                            line: quoteTok.line,
                            col: quoteTok.col,
                            endCol: quoteTok.endCol,
                            token: `." ${str}"`,
                            wordName: this.currentWord.name
                        });
                    } else {
                        executedTopLevelRuntime = true;
                        await this.yieldIfNeeded(`." ${str}"`, "string", {
                            line: quoteTok.line,
                            col: quoteTok.col,
                            endCol: quoteTok.endCol,
                            token: `." ${str}"`,
                            wordName: null
                        });
                        this.print(str);
                    }
                    i++;
                    continue;
                }

                // String literal push: `," hello "` -> pushes ( addr len )
                if (upper === ',"') {
                    const quoteTok = tok;
                    i++;
                    const str = (i < richTokens.length) ? richTokens[i].text : "";
                    const strAddr = this.here;
                    for (let c = 0; c < str.length; c++) {
                        this.memory[(strAddr + c) & 0xFFFF] = str.charCodeAt(c) & 0xFF;
                    }
                    this.here = (this.here + str.length + 1) & ~1; // Even-align here
                    const strLen = str.length;
                    if (this.isCompiling) {
                        const fn = () => {
                            this.dStack.push(strAddr);
                            this.dStack.push(strLen);
                        };
                        fn.stepLabel = `," ${str}"`;
                        fn.stepType = "string";
                        this.currentWord.code.push(fn);
                        this.currentWord.codeMeta.push({
                            line: quoteTok.line,
                            col: quoteTok.col,
                            endCol: quoteTok.endCol,
                            token: `," ${str}"`,
                            wordName: this.currentWord.name
                        });
                    } else {
                        executedTopLevelRuntime = true;
                        await this.yieldIfNeeded(`," ${str}"`, "string", {
                            line: quoteTok.line,
                            col: quoteTok.col,
                            endCol: quoteTok.endCol,
                            token: `," ${str}"`,
                            wordName: null
                        });
                        this.dStack.push(strAddr);
                        this.dStack.push(strLen);
                    }
                    i++;
                    continue;
                }

                // Control flow in compilation
                if (this.isCompiling) {
                    const metaObj = {
                        line: tok.line,
                        col: tok.col,
                        endCol: tok.endCol,
                        token: tok.text,
                        wordName: this.currentWord.name
                    };
                    if (upper === "IF") {
                        const instr = { type: '0BRANCH', target: -1 };
                        this.currentWord.code.push(instr);
                        this.currentWord.codeMeta.push(metaObj);
                        this.controlStack.push(instr);
                        i++;
                        continue;
                    }
                    if (upper === "ELSE") {
                        const ifInstr = this.controlStack.pop();
                        const elseInstr = { type: 'BRANCH', target: -1 };
                        this.currentWord.code.push(elseInstr);
                        this.currentWord.codeMeta.push(metaObj);
                        ifInstr.target = this.currentWord.code.length;
                        this.controlStack.push(elseInstr);
                        i++;
                        continue;
                    }
                    if (upper === "THEN") {
                        const prevInstr = this.controlStack.pop();
                        if (prevInstr) prevInstr.target = this.currentWord.code.length;
                        i++;
                        continue;
                    }
                    if (upper === "BEGIN") {
                        this.controlStack.push(this.currentWord.code.length);
                        i++;
                        continue;
                    }
                    if (upper === "WHILE") {
                        const instr = { type: '0BRANCH', target: -1 };
                        this.currentWord.code.push(instr);
                        this.currentWord.codeMeta.push(metaObj);
                        this.controlStack.push(instr);
                        i++;
                        continue;
                    }
                    if (upper === "REPEAT") {
                        const whileInstr = this.controlStack.pop();
                        const beginAddr = this.controlStack.pop();
                        this.currentWord.code.push({ type: 'BRANCH', target: beginAddr });
                        this.currentWord.codeMeta.push(metaObj);
                        if (whileInstr) whileInstr.target = this.currentWord.code.length;
                        i++;
                        continue;
                    }
                    if (upper === "UNTIL") {
                        const beginAddr = this.controlStack.pop();
                        this.currentWord.code.push({ type: '0BRANCH', target: beginAddr });
                        this.currentWord.codeMeta.push(metaObj);
                        i++;
                        continue;
                    }
                    if (upper === "AGAIN") {
                        const beginAddr = this.controlStack.pop();
                        this.currentWord.code.push({ type: 'BRANCH', target: beginAddr });
                        this.currentWord.codeMeta.push(metaObj);
                        i++;
                        continue;
                    }
                    if (upper === "DO") {
                        this.currentWord.code.push({ type: 'DO' });
                        this.currentWord.codeMeta.push(metaObj);
                        this.controlStack.push(this.currentWord.code.length);
                        i++;
                        continue;
                    }
                    if (upper === "LOOP") {
                        const loopStart = this.controlStack.pop();
                        this.currentWord.code.push({ type: 'LOOP', target: loopStart });
                        this.currentWord.codeMeta.push(metaObj);
                        i++;
                        continue;
                    }
                    if (upper === "+LOOP") {
                        const loopStart = this.controlStack.pop();
                        this.currentWord.code.push({ type: '+LOOP', target: loopStart });
                        this.currentWord.codeMeta.push(metaObj);
                        i++;
                        continue;
                    }
                }

                // CONSTANT <name>
                if (upper === "CONSTANT" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after CONSTANT");
                    const nameTok = richTokens[i];
                    const name = nameTok.upper;
                    await this.yieldIfNeeded(`CONSTANT ${name}`, "def", {
                        line: defLine,
                        col: tok.col,
                        endCol: nameTok.endCol,
                        token: `CONSTANT ${name}`,
                        wordName: null
                    });
                    const val = this.dStack.pop();
                    const entry = {
                        name,
                        kind: "CONSTANT",
                        value: val,
                        defLine,
                        action: () => this.dStack.push(entry.value),
                        isImmediate: false,
                        doc: `( -- ${val} )`,
                        type: "U"
                    };
                    this.dictionary.unshift(entry);
                    i++;
                    continue;
                }

                // VARIABLE <name>
                if (upper === "VARIABLE" && !this.isCompiling) {
                    const defLine = tok.line;
                    i++;
                    if (i >= richTokens.length) throw new Error("Unexpected end of source after VARIABLE");
                    const nameTok = richTokens[i];
                    const name = nameTok.upper;
                    await this.yieldIfNeeded(`VARIABLE ${name}`, "def", {
                        line: defLine,
                        col: tok.col,
                        endCol: nameTok.endCol,
                        token: `VARIABLE ${name}`,
                        wordName: null
                    });
                    const addr = this.here;
                    this.here += 2; // Allocate 2 bytes
                    this.dictionary.unshift({
                        name,
                        kind: "VARIABLE",
                        addr,
                        defLine,
                        action: () => this.dStack.push(addr),
                        isImmediate: false,
                        doc: `( -- addr )`,
                        type: "U"
                    });
                    i++;
                    continue;
                }

                // Check if existing word
                const word = this.findWord(token);
                if (word) {
                    if (this.isCompiling && !word.isImmediate) {
                        this.currentWord.code.push(word.name);
                        this.currentWord.codeMeta.push({
                            line: tok.line,
                            col: tok.col,
                            endCol: tok.endCol,
                            token: tok.text,
                            wordName: this.currentWord.name
                        });
                    } else {
                        executedTopLevelRuntime = true;
                        await this.yieldIfNeeded(word.name, "word", tokLoc);
                        if (typeof word.action === 'function') {
                            const res = word.action(tokLoc);
                            if (res instanceof Promise) await res;
                            if (res === 'EXIT' || this.isExited) break;
                        } else if (Array.isArray(word.code)) {
                            this.callStack.push({
                                wordName: word.name,
                                defLine: word.defLine || null,
                                callerLine: tokLoc.line,
                                callerCol: tokLoc.col
                            });
                            try {
                                await this.executeStepsAsync(word.code, word.codeMeta, word.name);
                            } finally {
                                this.callStack.pop();
                            }
                            if (this.isExited) break;
                        }
                    }
                    i++;
                    continue;
                }

                // Number literal check
                const num = this.parseNumber(token);
                if (num !== null) {
                    if (this.isCompiling) {
                        this.currentWord.code.push(num);
                        this.currentWord.codeMeta.push({
                            line: tok.line,
                            col: tok.col,
                            endCol: tok.endCol,
                            token: tok.text,
                            wordName: this.currentWord.name
                        });
                    } else {
                        // Only yield on top-level literal if it isn't immediately followed by CONSTANT / 2CONSTANT, or if stepping/breakpoint
                        await this.yieldIfNeeded(token, "literal", tokLoc);
                        this.dStack.push(num);
                    }
                    i++;
                    continue;
                }

                if (token.startsWith('."')) {
                    throw new Error(`Syntax Error in '${token}': In Forth, '."' is a distinct dictionary word that must be followed by a space delimiter. Write '." ${token.substring(2)}' instead of '${token}' (the separating space is a syntax delimiter and is not part of the printed string).`);
                }
                if (token.startsWith(',"')) {
                    throw new Error(`Syntax Error in '${token}': In Forth, ',"' is a distinct dictionary word that must be followed by a space delimiter. Write '," ${token.substring(2)}' instead of '${token}' (the separating space is a syntax delimiter and is not part of the string).`);
                }

                throw new Error(`Unknown Forth word or token: "${token}"`);
            }

            // If running/stepping from IDE and source had only definitions + MENU: bindings, invoke first defined MENU: target word
            if (options && options.autoEntry && !executedTopLevelRuntime && !this.isExited && !this.isAborted && Array.isArray(this.menuItems)) {
                for (const item of this.menuItems) {
                    if (!item || !item.target || item.target.startsWith("$")) continue;
                    const entryWord = this.findWord(item.target);
                    if (entryWord && entryWord.type === "U") {
                        const entryLoc = {
                            line: item.line || entryWord.defLine || 1,
                            col: 0,
                            endCol: item.target.length,
                            token: entryWord.name,
                            wordName: null
                        };
                        await this.yieldIfNeeded(entryWord.name, "word", entryLoc);
                        if (typeof entryWord.action === "function") {
                            const res = entryWord.action(entryLoc);
                            if (res instanceof Promise) await res;
                        }
                        break;
                    }
                }
            }

            return this.outputBuffer;
        } catch (err) {
            // Guarantee engine compilation and stack state are restored on error (only if this run is still current)
            if (immediate || this._runEpoch === runEpoch) {
                this.isCompiling = false;
                this.currentWord = null;
                this.controlStack = [];
                if (immediate) {
                    this.loopStack = savedLoopStack;
                    this.rStack = savedRStack;
                    this.callStack = savedCallStack;
                } else {
                    this.loopStack = [];
                    this.rStack = [];
                    this.callStack = [];
                    this.isPaused = false;
                    this.stepMode = null;
                    this.stepResolver = null;
                }
            }
            throw err;
        } finally {
            if (immediate || this._runEpoch === runEpoch) {
                this._isAsyncExecution = prevAsync;
                this._isImmediateRepl = prevImmediate;
                if (immediate) {
                    this.isPaused = prevPaused;
                    this.stepMode = prevStepMode;
                    this.stepCounter = prevStepCounter;
                    this.isAborted = prevIsAborted;
                    this.isExited = prevIsExited;
                    this.currentLocation = prevLoc;
                } else if (!this.isPaused) {
                    this.stepResolver = null;
                }
            }
        }
    }

    run(source) {
        if (this.isPaused || this.animateSteps || (this.breakpoints && this.breakpoints.size > 0) || this.speedMode !== 'max') {
            return this.runAsync(source);
        }
        return this.runSync(source);
    }

    parseNumber(str) {
        let s = str;
        let base = this.base;
        if (s.startsWith("$")) {
            base = 16;
            s = s.substring(1);
        } else if (s.startsWith("%")) {
            base = 2;
            s = s.substring(1);
        }
        if (base === 16 && !/^-?[0-9a-fA-F]+$/.test(s)) return null;
        if (base === 10 && !/^-?\d+$/.test(s)) return null;
        if (base === 2 && !/^-?[01]+$/.test(s)) return null;
        const val = parseInt(s, base);
        return isNaN(val) ? null : val;
    }

    tokenizeWithLoc(src) {
        const tokens = [];
        let i = 0;
        const len = src.length;
        let line = 1;
        let lineStart = 0;

        const advanceChar = () => {
            if (src[i] === '\n') {
                line++;
                lineStart = i + 1;
            }
            i++;
        };

        while (i < len) {
            // Skip whitespace while tracking line & column
            while (i < len && /\s/.test(src[i])) {
                advanceChar();
            }
            if (i >= len) break;

            // Parenthetical comment `(` (FORTH-79 / FIG-FORTH)
            if (src[i] === '(' && (i + 1 >= len || /\s/.test(src[i + 1]))) {
                advanceChar();
                while (i < len && src[i] !== ')') {
                    advanceChar();
                }
                if (i < len && src[i] === ')') {
                    advanceChar();
                }
                continue;
            }

            // Backslash line comment `\` (e.g. `\ #region` fold comments)
            if (src[i] === '\\' && (i + 1 >= len || /\s/.test(src[i + 1]))) {
                while (i < len && src[i] !== '\n') {
                    i++;
                }
                continue;
            }

            // Word token
            const wordStart = i;
            const wordLine = line;
            const wordCol = i - lineStart;
            while (i < len && !/\s/.test(src[i])) {
                i++;
            }
            const word = src.substring(wordStart, i);
            const upper = word.toUpperCase();
            const wordEndCol = i - lineStart;

            // Check for missing whitespace delimiter after '."' or ',"'
            if ((upper.startsWith('."') || upper.startsWith(',"')) && upper.length > 2) {
                throw new Error(`Syntax Error in '${word}': In Forth, '${word.substring(0, 2)}' is a distinct dictionary word that must be followed by a space delimiter. Write '${word.substring(0, 2)} ${word.substring(2)}' instead of '${word}' (the separating space is a syntax delimiter and is not part of the string).`);
            }

            // String literal word: `."` or `,"`
            if (upper === '."' || upper === ',"') {
                if (i < len && src[i] !== '\n' && src[i] !== '\r' && /\s/.test(src[i])) {
                    i++; // Skip single leading whitespace delimiter
                }
                const strStart = i;
                const strCol = i - lineStart;
                while (i < len && src[i] !== '"' && src[i] !== '\n' && src[i] !== '\r') {
                    i++;
                }
                if (i >= len || src[i] !== '"') {
                    const preview = src.substring(strStart, Math.min(strStart + 24, len)).split(/[\r\n]/)[0].trim();
                    throw new Error(`Syntax Error: Unterminated string literal after '${upper}' — expected terminating '"' delimiter (found: '${upper} ${preview}')`);
                }
                const strContent = src.substring(strStart, i);
                if (i < len && src[i] === '"') i++; // Skip closing quote
                const fullEndCol = i - lineStart;

                tokens.push({
                    text: upper,
                    upper,
                    line: wordLine,
                    col: wordCol,
                    endCol: fullEndCol,
                    len: fullEndCol - wordCol
                });
                tokens.push({
                    text: strContent,
                    upper: strContent.toUpperCase(),
                    line: wordLine,
                    col: strCol,
                    endCol: fullEndCol - 1,
                    len: strContent.length,
                    isStringLiteral: true
                });
                continue;
            }

            tokens.push({
                text: word,
                upper,
                line: wordLine,
                col: wordCol,
                endCol: wordEndCol,
                len: word.length
            });
        }

        return tokens;
    }

    tokenize(src) {
        return this.tokenizeWithLoc(src).map(t => t.text);
    }
}

if (typeof module !== 'undefined') module.exports = { ForthEngine };
