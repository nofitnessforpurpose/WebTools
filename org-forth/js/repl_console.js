/**
 * Org-Forth - Interactive Forth REPL Terminal & Stack Inspector
 */

class ReplConsole {
    constructor(containerElement, forthEngine) {
        this.container = containerElement;
        this.engine = forthEngine;
        this.history = [];
        this.historyIndex = -1;

        this.render();
        this.bindEvents();

        // Print initial banner reflecting active target architecture
        const isOrg2 = this.engine && this.engine.targetModel && this.engine.targetModel !== "organiser1";
        const archBanner = isOrg2
            ? `Psion Organiser II (${String(this.engine.targetModel).toUpperCase()}) Forth Interactive Console`
            : "Psion Organiser I Forth Interactive Console (1984 Architecture)";
        this.log(`${archBanner}\nType 'WORDS' to list dictionary, or enter Forth expressions directly.\nType '.S' to inspect stack.\n\nok\n`);
    }

    log(text) {
        const out = this.container ? this.container.querySelector("#terminal-out") : null;
        if (out) {
            out.textContent += text;
            out.scrollTop = out.scrollHeight;
        }
        this.updateStackDisplay();
    }

    clear() {
        const out = this.container ? this.container.querySelector("#terminal-out") : null;
        if (out) out.textContent = "";
        this.updateStackDisplay();
    }

    updateStackDisplay() {
        const display = this.container ? this.container.querySelector("#stack-indicator") : null;
        if (display && this.engine) {
            const count = this.engine.dStack.length;
            const items = this.engine.dStack.map(n => n.toString()).join(" ");
            display.textContent = `Data Stack <${count}>: [ ${items} ]`;
        }
    }

    executeLine(line) {
        this._execChain = (this._execChain || Promise.resolve())
            .then(() => this._executeLineInternal(line))
            .catch((err) => {
                this.log(`\nError: ${err && err.message ? err.message : err}\n`);
            });
        return this._execChain;
    }

    async _executeLineInternal(line) {
        const trimmed = line.trim();
        if (!trimmed) return;

        this.history.push(trimmed);
        this.historyIndex = this.history.length;

        this.log(`> ${trimmed}\n`);

        if (trimmed.toUpperCase() === "CLEAR" || trimmed.toUpperCase() === "CLS") {
            this.clear();
            return;
        }

        if (trimmed.toUpperCase() === "WORDS") {
            const wordNames = this.engine.dictionary.map(w => w.name).join(" ");
            this.log(`Dictionary Words:\n${wordNames}\n\nok\n`);
            return;
        }

        try {
            this.engine.outputBuffer = "";
            const prevOnOutput = this.engine.onOutput;
            let streamedOutput = false;
            this.engine.onOutput = (str) => {
                streamedOutput = true;
                this.log(str);
                if (prevOnOutput) prevOnOutput(str);
            };
            try {
                await this.engine.runAsync(trimmed, { immediate: true });
            } finally {
                this.engine.onOutput = prevOnOutput;
            }
            if (!streamedOutput && this.engine.outputBuffer.length > 0) {
                this.log(this.engine.outputBuffer);
            }
            this.log(" ok\n");
            if (typeof this.onAfterExecute === "function") {
                this.onAfterExecute(trimmed, null);
            }
        } catch (err) {
            this.log(`\nError: ${err.message}\n`);
            if (typeof this.onAfterExecute === "function") {
                this.onAfterExecute(trimmed, err);
            }
        }
    }

    render() {
        if (!this.container) return;
        this.container.innerHTML = `
            <div class="terminal-container">
                <div class="terminal-header">
                    <span>FORTH INTERACTIVE REPL</span>
                    <div style="display: flex; gap: 8px;">
                        <button class="modal-btn" id="btn-repl-words" style="padding: 2px 8px; font-size: 11px;">WORDS</button>
                        <button class="modal-btn" id="btn-repl-clear" style="padding: 2px 8px; font-size: 11px;">Clear</button>
                    </div>
                </div>

                <div class="terminal-output" id="terminal-out"></div>

                <div class="stack-display" id="stack-indicator">
                    Data Stack <0>: [ ]
                </div>

                <div class="terminal-input-row">
                    <span class="terminal-prompt">&gt;</span>
                    <input type="text" class="terminal-input" id="terminal-in" placeholder="Enter Forth expression (e.g. 10 20 + .)" autofocus autocomplete="off" spellcheck="false">
                </div>
            </div>
        `;
    }

    bindEvents() {
        if (!this.container) return;
        const input = this.container.querySelector("#terminal-in");
        if (input) {
            input.addEventListener("keydown", (e) => {
                if (e.key === "Enter") {
                    const text = input.value;
                    input.value = "";
                    this.executeLine(text);
                } else if (e.key === "ArrowUp") {
                    if (this.historyIndex > 0) {
                        this.historyIndex--;
                        input.value = this.history[this.historyIndex];
                    }
                    e.preventDefault();
                } else if (e.key === "ArrowDown") {
                    if (this.historyIndex < this.history.length - 1) {
                        this.historyIndex++;
                        input.value = this.history[this.historyIndex];
                    } else {
                        this.historyIndex = this.history.length;
                        input.value = "";
                    }
                    e.preventDefault();
                }
            });
        }

        const clearBtn = this.container.querySelector("#btn-repl-clear");
        if (clearBtn) clearBtn.addEventListener("click", () => this.clear());

        const wordsBtn = this.container.querySelector("#btn-repl-words");
        if (wordsBtn) wordsBtn.addEventListener("click", () => this.executeLine("WORDS"));
    }
}

if (typeof module !== 'undefined') module.exports = { ReplConsole };
