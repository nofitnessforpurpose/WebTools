/**
 * Org-Forth - Main IDE Controller & Application Orchestrator
 * Integrates Forth Engine, Compiler, Pack Model, Memory Map, Terminal, and Preview.
 */

const FORTH_HL_CONTROLS = new Set([
    "IF", "ELSE", "THEN", "BEGIN", "AGAIN", "UNTIL", "WHILE", "REPEAT",
    "DO", "LOOP", "+LOOP", "LEAVE", "EXIT", ";", "MENU:", "ACMENU:", "DICT:", "EXPORT:"
]);

const FORTH_HL_ASM_WORDS = new Set([
    "ASM:", ";ASM", "END-ASM", "[ASM", "ASM]"
]);

const FORTH_HL_HW_WORDS = new Set([
    "LCD-CLEAR", "CLS", "LCD-PRINT", "LCD-AT", "BEEP", "TIME@", "KEY", "KEY?",
    "ON-CLEAR?", "WAIT-CLEAR", "MENU", "BYE"
]);

const FORTH_HL_PRIMS = new Set([
    "DUP", "?DUP", "DROP", "SWAP", "OVER", "ROT", "2DUP", "2DROP",
    "+", "-", "*", "/", "MOD", "/MOD", "1+", "1-", "2+", "2-",
    "ABS", "NEGATE", "MINUS", "MIN", "MAX",
    "@", "!", "+!", "?", "C@", "C!",
    ">R", "R>", "R@", "I", "J",
    "AND", "OR", "XOR", "NOT",
    "=", "<", ">", "0=", "0<", "0>",
    "EMIT", "CR", "SPACE", "SPACES", ".", "U.", ".S",
    "DECIMAL", "HEX", "CONSTANT", "2CONSTANT", "VARIABLE", "EXECUTE"
]);

function escapeForthHtml(s) {
    if (s.indexOf("&") === -1 && s.indexOf("<") === -1 && s.indexOf(">") === -1) {
        return s;
    }
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function isForthWs(ch) {
    return ch === " " || ch === "\t" || ch === "\r";
}

document.addEventListener("DOMContentLoaded", () => {
    window.app = new OrgForthApp();
});

class OrgForthApp {
    constructor() {
        const savedPack = this.loadSavedPackType();
        this.pack = new PackModel(savedPack.capacity, savedPack.title, savedPack.pagingMode);
        this.engine = new ForthEngine();
        this.compiler = new ForthCompiler6301();
        this.compilerOrg2 = typeof ForthCompilerOrg2 !== "undefined" ? new ForthCompilerOrg2() : null;

        this.projectBundle = this.loadProjectBundle();
        const activeMod = this.getActiveModule();
        this.currentSourceFile = activeMod ? activeMod.name : "main.fth";
        this.currentPackFilename = null;
        this.sourceCode = activeMod ? activeMod.content : ForthTemplates["hello"].code;

        this.activeTab = "editor";
        this.lastEditorLine = 1;
        this.theme = "dark";
        try {
            this.theme = localStorage.getItem("Org-Forth-theme") || "dark";
        } catch (e) {
            // Ignore storage quota or privacy mode errors
        }
        this.organiserOptions = this.loadOrganiserOptions();
        this.organiserViewMode = this.organiserOptions.viewMode;
        this.floatingOrganiserWin = null;
        this.simMountEl = null;
        this.previewDockedPlaceholder = null;

        this.foldManager = typeof ForthFoldManager !== "undefined" ? new ForthFoldManager() : null;
        this.currentProjection = null;
        this.activeSpanStartLine = null;
        this.peekTooltip = null;
        this.peekHideTimer = null;
        this.findMatches = [];
        this.findMatchIndex = -1;

        // Performance timers & caches for responsive typing
        this._editorHighlightRaf = null;
        this._editorStructureTimer = null;
        this._inspectorRenderTimer = null;
        this._saveSourceTimer = null;
        this._mouseMoveRaf = null;
        this._pendingMouseClientY = 0;
        this._highlightLineCache = new Map();
        this._highlightCacheSize = 0;
        this._lastEditorLineCount = 0;
        this._cachedHighlightSource = null;
        this._cachedFullHtmlLines = null;
        this._cachedVisibleHtmlLines = null;
        this._cachedHighlightProjRef = null;
        this._renderedWindow = { startIdx: 0, endIdx: 0, totalLines: 0 };
        this._gutterWindow = { startIdx: 0, endIdx: 0, totalLines: 0 };
        this._cachedEditorFullWidth = 0;

        // Code View Debugger, Stepping, Breakpoint & Inspector state
        this.debugActiveLoc = null; // { line, combinedLine, moduleId, moduleName, col, endCol, token, wordName, isBreakpoint, step }
        this.activeRunLineMap = null;
        this.moduleBreakpoints = new Map(); // moduleId -> Set<localLine>
        this.isRunningForth = false;
        this.inspectorViewMode = "docked"; // "docked" | "floating"
        this.inspectorCollapsed = false;
        this.floatingInspectorWin = null;
        this.detachedInspectorSections = new Set();
        this.floatingSectionWindows = new Map();
        this.editingInspectorTarget = null;

        if (this.foldManager) {
            this.foldManager.onFileLoaded(this.currentSourceFile, this.sourceCode);
        }

        this.initDOM();
        this.initSubsystems();
        this.bindEvents();
        this.applyTheme(this.theme);

        // Sync UI to active target model, compile initial pack & render inspector
        this.syncTargetModelUI();
        this.compileSource(false);
        this.renderDebugInspector();
        this.updateDebugBarUI();
        const initProfile = this.getTargetProfile();
        this.updateStatus(`Ready. Psion ${initProfile.displayName} Forth IDE initialized.`);
    }

    initDOM() {
        // Cache DOM elements
        this.editorWrapper = document.getElementById("code-editor-wrapper");
        this.editorTextarea = document.getElementById("code-editor-input");
        this.editorScopeGuides = document.getElementById("code-editor-scope-guides");
        this.editorDebugOverlay = document.getElementById("code-editor-debug-overlay");
        this.editorHighlight = document.getElementById("code-editor-highlight");
        this.editorGutter = document.getElementById("code-editor-gutter");
        this.editorFoldBadges = document.getElementById("code-editor-fold-badges");

        this.inspectorPanel = document.getElementById("debug-inspector-panel");
        this.inspectorMount = document.getElementById("debug-inspector-mount");

        this.findBar = document.getElementById("editor-find-bar");
        this.findInput = document.getElementById("editor-find-input");
        this.findStatus = document.getElementById("editor-find-status");

        this.statusMsg = document.getElementById("status-message");
        this.statusPack = document.getElementById("status-pack-info");
        this.statusChecksum = document.getElementById("status-checksum");
        this.statusCursor = document.getElementById("status-cursor");

        this.fileInputPack = document.getElementById("file-input-pack");
        this.fileInputSource = document.getElementById("file-input-source");
        this.fileInputModules = document.getElementById("file-input-modules");
        this.fileInputBundle = document.getElementById("file-input-bundle");

        if (this.editorTextarea) {
            this.renderEditorProjection(true);
        }
    }

    initSubsystems() {
        // Initialize Memory Map View
        const memContainer = document.getElementById("panel-memory");
        if (memContainer) {
            this.memoryMapView = new MemoryMapView(memContainer, this.pack);
        }

        // Initialize REPL Terminal
        const replContainer = document.getElementById("panel-repl");
        if (replContainer) {
            this.replConsole = new ReplConsole(replContainer, this.engine);
            this.replConsole.onAfterExecute = () => {
                this.renderDebugInspector();
                if (this.simRunner) {
                    this.simRunner.updateStackDisplay();
                }
            };
        }

        // Initialize Organiser I H.W. Preview
        const previewContainer = document.getElementById("panel-preview");
        if (previewContainer) {
            this.simMountEl = document.createElement("div");
            this.simMountEl.id = "sim-runner-mount";
            this.simMountEl.className = "sim-runner-mount";
            previewContainer.appendChild(this.simMountEl);

            this.previewDockedPlaceholder = document.createElement("div");
            this.previewDockedPlaceholder.className = "preview-floating-placeholder";
            this.previewDockedPlaceholder.style.display = "none";
            this.previewDockedPlaceholder.innerHTML = `
                <div class="preview-floating-placeholder-card">
                    <i data-lucide="smartphone" style="width: 32px; height: 32px; color: #4ec9b0; margin-bottom: 10px;"></i>
                    <h3 style="font-size: 15px; margin-bottom: 6px; color: var(--text-color);">Virtual Organiser I is in Floating Mode</h3>
                    <p style="font-size: 12px; color: #888; margin-bottom: 16px; max-width: 360px; line-height: 1.5;">
                        The Virtual Organiser is currently undocked as a floating window so you can interact with the keypad and LCD alongside the Forth Editor, REPL, or Memory Map.
                    </p>
                    <div style="display: flex; gap: 10px; justify-content: center;">
                        <button type="button" class="modal-btn primary" id="btn-placeholder-focus-float">Show Floating Organiser</button>
                        <button type="button" class="modal-btn" id="btn-placeholder-dock-tab">Switch to In-Tab Mode</button>
                    </div>
                </div>
            `;
            previewContainer.appendChild(this.previewDockedPlaceholder);

            const focusFloatBtn = this.previewDockedPlaceholder.querySelector("#btn-placeholder-focus-float");
            if (focusFloatBtn) {
                focusFloatBtn.addEventListener("click", () => this.ensureFloatingOrganiserVisible(true));
            }
            const dockTabBtn = this.previewDockedPlaceholder.querySelector("#btn-placeholder-dock-tab");
            if (dockTabBtn) {
                dockTabBtn.addEventListener("click", () => this.setOrganiserViewMode("tab", true));
            }

            if (this.organiserOptions && this.organiserOptions.speedMode) {
                this.engine.setSpeed(this.organiserOptions.speedMode);
            }

            this.simRunner = new SimRunner(this.simMountEl, this.engine);
            this.simRunner.onRunCode = () => this.handleDebugRun();
            this.simRunner.onResumeCode = () => this.handleDebugRun();
            this.simRunner.onPauseCode = () => this.handleDebugPause();
            this.simRunner.onResetCode = () => this.handleDebugReset();
            this.simRunner.onRunLine = (line) => this.runForthLine(line);
            this.simRunner.onStepCode = (mode) => this.stepForthCode(mode || "into");
            this.simRunner.onEngineStep = (info) => this.handleEngineStepUpdate(info);
            this.simRunner.onWaitKeyChange = (waiting) => {
                if (waiting) {
                    this.setDebugStatusPill("Waiting for KEY press on Organiser...", "paused");
                }
            };
            this.simRunner.onRequestFloat = () => this.setOrganiserViewMode("floating", true);
            this.simRunner.onRequestOptions = () => this.openOptionsModal("organiser");

            if (this.organiserOptions && this.organiserOptions.targetModel) {
                this.simRunner.setTargetModel(this.organiserOptions.targetModel);
            }
            this.applyOrganiserViewMode(this.organiserViewMode, false);
        }
    }

    bindEvents() {
        // Tab switching
        document.querySelectorAll(".tab").forEach(tab => {
            tab.addEventListener("click", () => {
                const target = tab.getAttribute("data-tab");
                this.switchTab(target);
            });
        });

        // Dropdown toggle handling
        document.querySelectorAll(".dropbtn").forEach(btn => {
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                const dropdown = btn.parentElement.querySelector(".dropdown-content");
                document.querySelectorAll(".dropdown-content").forEach(d => {
                    if (d !== dropdown) d.classList.remove("show");
                });
                if (dropdown) dropdown.classList.toggle("show");
            });
        });

        // Close dropdowns on outside click
        window.addEventListener("click", () => {
            document.querySelectorAll(".dropdown-content").forEach(d => d.classList.remove("show"));
        });

        // Editor input & syntax highlight sync
        if (this.editorTextarea) {
            this.editorTextarea.addEventListener("input", () => {
                this.handleEditorInput();
            });

            this.editorTextarea.addEventListener("scroll", () => {
                this.syncEditorScroll();
                this.hidePeekTooltipImmediate();
            });

            this.editorTextarea.addEventListener("keyup", () => {
                this.updateCursorStatus();
                this.checkEditorLineChange();
                this.updateCursorHoverSpan();
            });
            this.editorTextarea.addEventListener("click", () => {
                this.handleEditorClickUnfold();
                this.updateCursorStatus();
                this.checkEditorLineChange();
                this.updateCursorHoverSpan();
            });
            this.editorTextarea.addEventListener("mousemove", (e) => {
                this._pendingMouseClientY = e.clientY;
                if (this._mouseMoveRaf) return;
                this._mouseMoveRaf = requestAnimationFrame(() => {
                    this._mouseMoveRaf = null;
                    this.handleEditorMouseMoveSpan({ clientY: this._pendingMouseClientY });
                });
            });
            this.editorTextarea.addEventListener("mouseleave", () => {
                if (this.foldManager && this.foldManager.options.hoverSpanMode !== "cursor") {
                    this.setActiveHoverSpan(null);
                }
            });
            this.editorTextarea.addEventListener("blur", () => this.saveSourceCode());

            // Tab key indents in editor; F12 jumps to definition
            this.editorTextarea.addEventListener("keydown", (e) => {
                if (e.key === "Tab") {
                    e.preventDefault();
                    const start = this.editorTextarea.selectionStart;
                    const end = this.editorTextarea.selectionEnd;
                    this.editorTextarea.value = this.editorTextarea.value.substring(0, start) + "    " + this.editorTextarea.value.substring(end);
                    this.editorTextarea.selectionStart = this.editorTextarea.selectionEnd = start + 4;
                    this.handleEditorInput();
                } else if (e.key === "F12") {
                    e.preventDefault();
                    this.jumpToDefinitionAtCursor();
                }
            });
        }

        // Gutter breakpoint toggle, fold toggle, interactive drop lines & hover peek preview
        if (this.editorGutter) {
            this.editorGutter.addEventListener("click", (e) => {
                const bpBtn = e.target.closest(".gutter-bp-btn");
                const linenoEl = e.target.closest(".gutter-lineno");
                if (bpBtn || linenoEl) {
                    e.stopPropagation();
                    const lineRow = e.target.closest(".gutter-line");
                    const ln = lineRow ? parseInt(lineRow.getAttribute("data-line"), 10) : NaN;
                    if (!isNaN(ln)) {
                        this.toggleBreakpointAtLine(ln);
                    }
                    return;
                }
                const btn = e.target.closest(".gutter-fold-btn");
                if (btn) {
                    e.stopPropagation();
                    const ln = parseInt(btn.getAttribute("data-fold-line"), 10);
                    if (!isNaN(ln)) {
                        this.hidePeekTooltipImmediate();
                        this.toggleFoldAtLine(ln);
                    }
                    return;
                }
                const dropSeg = e.target.closest(".gutter-drop-segment.is-interactive");
                if (dropSeg && this.foldManager && this.foldManager.options.clickDropLineToFold) {
                    e.stopPropagation();
                    const ownerLn = parseInt(dropSeg.getAttribute("data-fold-owner"), 10);
                    if (!isNaN(ownerLn)) {
                        this.hidePeekTooltipImmediate();
                        this.toggleFoldAtLine(ownerLn);
                    }
                }
            });
            this.editorGutter.addEventListener("mouseover", (e) => {
                const collapsedBtn = e.target.closest(".gutter-fold-btn.is-collapsed");
                if (collapsedBtn) {
                    const ln = parseInt(collapsedBtn.getAttribute("data-fold-line"), 10);
                    if (!isNaN(ln)) this.showPeekTooltip(ln, collapsedBtn);
                }
                if (this.foldManager && this.foldManager.options.hoverSpanMode !== "off") {
                    const expandedBtn = e.target.closest(".gutter-fold-btn.is-expanded");
                    const dropSeg = e.target.closest(".gutter-drop-segment");
                    const lineRow = e.target.closest(".gutter-line");
                    if (expandedBtn) {
                        const ln = parseInt(expandedBtn.getAttribute("data-fold-line"), 10);
                        const rng = this.currentProjection && this.currentProjection.rangeByStartLine.get(ln);
                        this.setActiveHoverSpan(rng ? rng.startLine : null);
                    } else if (dropSeg) {
                        const ownerLn = parseInt(dropSeg.getAttribute("data-fold-owner"), 10);
                        this.setActiveHoverSpan(!isNaN(ownerLn) ? ownerLn : null);
                    } else if (lineRow) {
                        const ln = parseInt(lineRow.getAttribute("data-line"), 10);
                        const rng = !isNaN(ln) ? this.foldManager.findInnermostRangeAtLine(ln, false) : null;
                        this.setActiveHoverSpan(rng ? rng.startLine : null);
                    }
                }
            });
            this.editorGutter.addEventListener("mouseout", (e) => {
                const btn = e.target.closest(".gutter-fold-btn.is-collapsed");
                if (btn) this.scheduleHidePeekTooltip();
            });
            this.editorGutter.addEventListener("mouseleave", () => {
                if (this.foldManager && this.foldManager.options.hoverSpanMode !== "cursor") {
                    this.setActiveHoverSpan(null);
                }
            });
        }

        // Inline placeholder badge click-to-unfold & hover peek preview
        if (this.editorFoldBadges) {
            this.editorFoldBadges.addEventListener("click", (e) => {
                const badge = e.target.closest(".fold-placeholder-badge");
                if (!badge) return;
                e.stopPropagation();
                const ln = parseInt(badge.getAttribute("data-fold-line"), 10);
                if (!isNaN(ln) && this.foldManager) {
                    this.hidePeekTooltipImmediate();
                    this.foldManager.unfoldLine(ln);
                    this.renderEditorProjection(false);
                }
            });
            this.editorFoldBadges.addEventListener("mouseover", (e) => {
                const badge = e.target.closest(".fold-placeholder-badge");
                if (!badge) return;
                const ln = parseInt(badge.getAttribute("data-fold-line"), 10);
                if (!isNaN(ln)) this.showPeekTooltip(ln, badge);
            });
            this.editorFoldBadges.addEventListener("mouseout", (e) => {
                const badge = e.target.closest(".fold-placeholder-badge");
                if (badge) this.scheduleHidePeekTooltip();
            });
        }

        // Wire sidebar splitter resizer
        const sidebarEl = document.getElementById("sidebar");
        const resizerEl = document.getElementById("sidebar-resizer");
        if (sidebarEl && resizerEl) {
            let isResizing = false;
            resizerEl.addEventListener("mousedown", (e) => {
                e.preventDefault();
                isResizing = true;
                document.body.style.cursor = "col-resize";
            });
            window.addEventListener("mousemove", (e) => {
                if (!isResizing) return;
                const newWidth = Math.max(180, Math.min(520, e.clientX));
                sidebarEl.style.flex = `0 0 ${newWidth}px`;
                sidebarEl.style.width = `${newWidth}px`;
            });
            window.addEventListener("mouseup", () => {
                if (!isResizing) return;
                isResizing = false;
                document.body.style.cursor = "";
                this.refreshCachedEditorWidth();
            });
        }

        // Global editor & debugger keyboard shortcuts (F5, F6, F7, F9, F10, F11, Ctrl+F, Ctrl+Shift+[/])
        window.addEventListener("keydown", (e) => {
            // Do not hijack shortcuts while a modal dialog is open
            if (document.querySelector(".modal-overlay")) return;
            const activeTag = document.activeElement && document.activeElement.tagName ? document.activeElement.tagName.toUpperCase() : "";
            const inTerminal = document.activeElement && document.activeElement.id === "terminal-in";
            if (inTerminal && !e.key.startsWith("F")) return;

            if (e.key === "F5") {
                e.preventDefault();
                if (e.shiftKey) {
                    this.handleDebugReset();
                } else {
                    this.handleDebugRun();
                }
                return;
            }
            if (e.key === "F6") {
                e.preventDefault();
                this.handleDebugAnimate();
                return;
            }
            if (e.key === "F7") {
                e.preventDefault();
                this.compileSource(true);
                return;
            }
            if (e.key === "F9") {
                e.preventDefault();
                this.toggleBreakpointAtLine(this.getEditorLineNumber());
                return;
            }
            if (e.key === "F10") {
                e.preventDefault();
                this.stepForthCode("over");
                return;
            }
            if (e.key === "F11") {
                e.preventDefault();
                this.stepForthCode(e.shiftKey ? "out" : "into");
                return;
            }

            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "s") {
                e.preventDefault();
                this.downloadPack();
                return;
            }

            if (this.activeTab !== "editor") return;
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "f") {
                e.preventDefault();
                this.openFindBar();
            } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "[" || e.key === "{")) {
                e.preventDefault();
                this.foldAll();
            } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "]" || e.key === "}")) {
                e.preventDefault();
                this.unfoldAll();
            }
        });

        // Find bar bindings
        if (this.findInput) {
            this.findInput.addEventListener("input", () => this.updateFindMatches(true));
            this.findInput.addEventListener("keydown", (e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    this.stepFindMatch(e.shiftKey ? -1 : 1);
                } else if (e.key === "Escape") {
                    e.preventDefault();
                    this.closeFindBar();
                }
            });
        }
        this.bindButton("editor-find-next", () => this.stepFindMatch(1));
        this.bindButton("editor-find-prev", () => this.stepFindMatch(-1));
        this.bindButton("editor-find-close", () => this.closeFindBar());

        // Save state on browser tab close / refresh
        window.addEventListener("beforeunload", () => {
            this.saveSourceCode();
            this.savePackType();
        });
        window.addEventListener("pagehide", () => {
            this.saveSourceCode();
            this.savePackType();
        });

        // Toolbar Action Buttons
        this.bindButton("btn-action-compile", () => this.compileSource(true));
        this.bindButton("btn-action-run", () => this.handleDebugRun());
        this.bindButton("btn-action-new", () => this.openNewPackModal());
        this.bindButton("btn-action-open", () => this.fileInputPack && this.fileInputPack.click());
        this.bindButton("btn-action-save", () => this.downloadPack());
        this.bindButton("btn-action-mem", () => this.switchTab("memory"));
        this.bindButton("btn-action-sim", () => this.switchTab("preview"));
        this.bindButton("btn-action-term", () => this.switchTab("repl"));
        this.bindButton("btn-action-gallery", () => this.openGalleryModal());
        this.bindButton("menu-open-gallery", () => this.openGalleryModal());

        // Code View Debugger & Single-Stepping Bar Buttons
        this.bindButton("btn-dbg-run", () => this.handleDebugRun());
        this.bindButton("btn-dbg-animate", () => this.handleDebugAnimate());
        this.bindButton("btn-dbg-pause", () => this.handleDebugPause());
        this.bindButton("btn-dbg-step-into", () => this.stepForthCode("into"));
        this.bindButton("btn-dbg-step-over", () => this.stepForthCode("over"));
        this.bindButton("btn-dbg-step-out", () => this.stepForthCode("out"));
        this.bindButton("btn-dbg-reset", () => this.handleDebugReset());
        this.bindButton("btn-dbg-clear-bps", () => this.clearAllBreakpoints());
        this.bindButton("btn-dbg-float-org", () => {
            this.setOrganiserViewMode("floating", true);
            this.ensureFloatingOrganiserVisible(true);
        });
        this.bindButton("btn-dbg-toggle-inspector", () => this.toggleDebugInspectorPanel());

        const animSpeedSelect = document.getElementById("dbg-animate-speed");
        if (animSpeedSelect) {
            animSpeedSelect.addEventListener("change", (e) => {
                const ms = parseInt(e.target.value, 10) || 180;
                if (this.engine) {
                    this.engine.animateDelayMs = ms;
                }
            });
        }

        // Menu items - File
        this.bindButton("menu-new-pack", () => this.openNewPackModal());
        this.bindButton("menu-open-pack", () => this.fileInputPack && this.fileInputPack.click());
        this.bindButton("menu-open-source", () => this.fileInputSource && this.fileInputSource.click());
        this.bindButton("menu-add-modules", () => this.fileInputModules && this.fileInputModules.click());
        this.bindButton("menu-open-bundle", () => this.fileInputBundle && this.fileInputBundle.click());
        this.bindButton("menu-save-pack-op1", () => this.downloadPackOP1());
        this.bindButton("menu-save-pack-opk", () => this.downloadPackOPK());
        this.bindButton("menu-save-pack-bin", () => this.downloadPackBin());
        this.bindButton("menu-save-pack-hex", () => this.downloadPackHex(false));
        this.bindButton("menu-save-pack-hex-mapped", () => this.downloadPackHex(true));
        this.bindButton("menu-save-source", () => this.downloadSourceCode());
        this.bindButton("menu-export-combined", () => this.downloadCombinedSource());
        this.bindButton("menu-save-bundle", () => this.downloadProjectBundle());

        // Sidebar Source Files Bundle controls
        this.bindButton("btn-module-new", () => this.addNewModule());
        this.bindButton("btn-module-add", () => this.fileInputModules && this.fileInputModules.click());
        this.bindButton("btn-bundle-open", () => this.fileInputBundle && this.fileInputBundle.click());
        this.bindButton("btn-bundle-save", () => this.downloadProjectBundle());

        // Menu items - Build & Run
        this.bindButton("menu-build-pack", () => this.compileSource(true));
        this.bindButton("menu-run-vm", () => this.handleDebugRun());
        this.bindButton("menu-animate-vm", () => this.handleDebugAnimate());
        this.bindButton("menu-step-into", () => this.stepForthCode("into"));
        this.bindButton("menu-step-over", () => this.stepForthCode("over"));
        this.bindButton("menu-toggle-bp", () => this.toggleBreakpointAtLine(this.getEditorLineNumber()));
        this.bindButton("menu-launch-simorg1", () => this.launchInSimorg1());
        this.bindButton("menu-launch-simulator3", () => this.launchInSimulator3());

        // Menu items - Pack Ops
        this.bindButton("menu-pack-uv-erase", () => this.uvErasePack());
        this.bindButton("menu-pack-properties", () => this.openPackPropertiesModal());

        // Menu items - Help
        this.bindButton("menu-help-dict", () => this.openForthDictModal());
        this.bindButton("menu-help-compiler", () => this.openCompilerGuideModal());
        this.bindButton("menu-help-spec", () => this.openDesignSpecModal());
        this.bindButton("menu-help-download", () => this.openDownloadPackHelpModal());
        this.bindButton("menu-help-about", () => this.openAboutModal());

        // Menu items - View / Code Folding / Options
        this.bindButton("menu-fold-all", () => this.foldAll());
        this.bindButton("menu-unfold-all", () => this.unfoldAll());
        this.bindButton("menu-fold-level-1", () => this.foldToLevel(1));
        this.bindButton("menu-fold-level-2", () => this.foldToLevel(2));
        this.bindButton("menu-editor-find", () => this.openFindBar());
        this.bindButton("menu-view-options", () => this.openOptionsModal("organiser"));

        // Templates dropdown/selection
        document.querySelectorAll("[data-template]").forEach(el => {
            el.addEventListener("click", (e) => {
                e.preventDefault();
                const key = el.getAttribute("data-template");
                if (ForthTemplates[key]) {
                    this.loadTemplate(key);
                }
            });
        });

        // Theme toggle
        this.bindButton("btn-theme-toggle", () => this.toggleTheme());

        // File Inputs
        if (this.fileInputPack) {
            this.fileInputPack.addEventListener("change", (e) => this.handlePackFileSelected(e));
        }
        if (this.fileInputSource) {
            this.fileInputSource.addEventListener("change", (e) => this.handleSourceFileSelected(e));
        }
        if (this.fileInputModules) {
            this.fileInputModules.addEventListener("change", (e) => this.handleModuleFilesSelected(e));
        }
        if (this.fileInputBundle) {
            this.fileInputBundle.addEventListener("change", (e) => this.handleBundleFileSelected(e));
        }

        // Drag & Drop on window
        window.addEventListener("dragover", (e) => e.preventDefault());
        window.addEventListener("drop", (e) => {
            e.preventDefault();
            if (e.dataTransfer && e.dataTransfer.files.length > 0) {
                const files = Array.from(e.dataTransfer.files);
                if (files.length > 1 && files.every(f => /\.(fth|4th|txt)$/i.test(f.name))) {
                    this.importModuleFiles(files);
                } else {
                    this.handleDroppedFile(files[0]);
                }
            }
        });

        // Static Sidebar quick view nodes (editor, repl, preview) outside pack tree
        document.querySelectorAll("#sidebar .sidebar-section > .tree-node[data-view]").forEach(node => {
            node.addEventListener("click", () => {
                const view = node.getAttribute("data-view");
                if (view === "preview" && this.organiserViewMode === "floating") {
                    this.ensureFloatingOrganiserVisible(true);
                    return;
                }
                document.querySelectorAll(".tree-node").forEach(n => n.classList.remove("active"));
                node.classList.add("active");
                this.switchTab(view);
            });
        });

        const popoutOrganiserSidebar = document.getElementById("sidebar-popout-organiser");
        if (popoutOrganiserSidebar) {
            popoutOrganiserSidebar.addEventListener("click", (e) => {
                e.stopPropagation();
                const nextMode = this.organiserViewMode === "floating" ? "tab" : "floating";
                this.setOrganiserViewMode(nextMode, true, nextMode === "tab");
            });
        }

        // Initial pack layout tree & source files bundle render
        this.renderSidebarPackLayout();
        this.renderSidebarSourceFiles();

        const popoutAllSidebar = document.getElementById("sidebar-popout-all");
        if (popoutAllSidebar) {
            popoutAllSidebar.addEventListener("click", (e) => {
                e.stopPropagation();
                if (this.memoryMapView) {
                    this.memoryMapView.openAllFloatingWindows();
                }
            });
        }
    }

    bindButton(id, handler) {
        const btn = document.getElementById(id);
        if (btn) btn.addEventListener("click", handler);
    }

    loadSavedPackType() {
        const fallback = { capacity: 16384, pagingMode: "linear", title: "FORTH_BOOT" };
        try {
            const raw = localStorage.getItem("Org-Forth-pack-type");
            if (!raw) return fallback;
            const parsed = JSON.parse(raw);
            const capacity = parseInt(parsed.capacity, 10);
            if (!capacity || Number.isNaN(capacity)) return fallback;
            const pagingMode = parsed.pagingMode === "paged" || parsed.pagingMode === "linear"
                ? parsed.pagingMode
                : (capacity >= 32768 ? "paged" : "linear");
            const title = (typeof parsed.title === "string" && parsed.title.trim()) ? parsed.title.trim() : "FORTH_BOOT";
            return { capacity, pagingMode, title };
        } catch (e) {
            return fallback;
        }
    }

    savePackType() {
        try {
            if (!this.pack) return;
            localStorage.setItem("Org-Forth-pack-type", JSON.stringify({
                capacity: this.pack.capacity,
                pagingMode: this.pack.pagingMode || (this.pack.capacity >= 32768 ? "paged" : "linear"),
                title: this.pack.title || "FORTH_BOOT"
            }));
        } catch (e) {
            // Ignore storage quota or privacy mode errors
        }
    }

    loadProjectBundle() {
        const defaultContent = (() => {
            try {
                const legacy = localStorage.getItem("Org-Forth-source-code");
                return legacy !== null ? legacy : ForthTemplates["hello"].code;
            } catch (e) {
                return ForthTemplates["hello"].code;
            }
        })();
        const fallback = {
            schemaVersion: 1,
            name: (this.pack && this.pack.name) || "FORTH_BOOT",
            modules: [{ id: "mod-1", name: "main.fth", enabled: true, content: defaultContent }],
            activeModuleId: "mod-1"
        };
        try {
            const raw = localStorage.getItem("Org-Forth-project-bundle");
            if (!raw) return fallback;
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.modules) || parsed.modules.length === 0) return fallback;
            const modules = parsed.modules
                .filter(m => m && typeof m.name === "string" && typeof m.content === "string")
                .map((m, idx) => ({
                    id: m.id || `mod-${idx + 1}`,
                    name: m.name,
                    enabled: m.enabled !== false,
                    content: m.content
                }));
            if (modules.length === 0) return fallback;
            const activeModuleId = modules.some(m => m.id === parsed.activeModuleId)
                ? parsed.activeModuleId
                : modules[0].id;
            return {
                schemaVersion: 1,
                name: parsed.name || fallback.name,
                modules,
                activeModuleId
            };
        } catch (e) {
            return fallback;
        }
    }

    getActiveModule() {
        if (!this.projectBundle || !Array.isArray(this.projectBundle.modules) || this.projectBundle.modules.length === 0) {
            return null;
        }
        return this.projectBundle.modules.find(m => m.id === this.projectBundle.activeModuleId)
            || this.projectBundle.modules[0];
    }

    saveProjectBundle() {
        try {
            if (!this.projectBundle) return;
            const activeMod = this.getActiveModule();
            if (activeMod) {
                activeMod.content = this.sourceCode;
                activeMod.name = this.currentSourceFile || activeMod.name;
            }
            localStorage.setItem("Org-Forth-project-bundle", JSON.stringify(this.projectBundle));
            localStorage.setItem("Org-Forth-source-code", this.sourceCode);
        } catch (e) {
            // Ignore storage quota or privacy mode errors
        }
    }

    saveSourceCode() {
        if (this._saveSourceTimer) {
            clearTimeout(this._saveSourceTimer);
            this._saveSourceTimer = null;
        }
        this.saveProjectBundle();
    }

    scheduleSaveSourceCode(delayMs = 500) {
        if (this._saveSourceTimer) clearTimeout(this._saveSourceTimer);
        this._saveSourceTimer = setTimeout(() => {
            this._saveSourceTimer = null;
            this.saveProjectBundle();
        }, delayMs);
    }

    scheduleDebugInspectorRender(delayMs = 300) {
        if (this._inspectorRenderTimer) clearTimeout(this._inspectorRenderTimer);
        this._inspectorRenderTimer = setTimeout(() => {
            this._inspectorRenderTimer = null;
            if (!this.isRunningForth) {
                this.renderDebugInspector();
            }
        }, delayMs);
    }

    getCombinedSourceBundle() {
        if (!this.projectBundle || !Array.isArray(this.projectBundle.modules)) {
            return { combinedSource: this.sourceCode, lineMap: [], enabledCount: 1 };
        }
        const activeMod = this.getActiveModule();
        if (activeMod) activeMod.content = this.sourceCode;

        const enabledMods = this.projectBundle.modules.filter(m => m.enabled !== false);
        if (enabledMods.length === 0) {
            return { combinedSource: "", lineMap: [], enabledCount: 0 };
        }
        if (enabledMods.length === 1) {
            const lines = enabledMods[0].content.split("\n").length;
            return {
                combinedSource: enabledMods[0].content,
                lineMap: [{ moduleId: enabledMods[0].id, name: enabledMods[0].name, startLine: 1, endLine: lines }],
                enabledCount: 1
            };
        }

        const parts = [];
        const lineMap = [];
        let cursorLine = 1;
        for (let i = 0; i < enabledMods.length; i++) {
            const mod = enabledMods[i];
            const chunk = `( === MODULE: ${mod.name} === )\n${mod.content.replace(/\s+$/, "")}`;
            const lineCount = chunk.split("\n").length;
            lineMap.push({
                moduleId: mod.id,
                name: mod.name,
                startLine: cursorLine + 1,
                endLine: cursorLine + lineCount - 1
            });
            parts.push(chunk);
            cursorLine += lineCount + 1; // +1 for blank separator line in join("\n\n")
        }
        return {
            combinedSource: parts.join("\n\n") + "\n",
            lineMap,
            enabledCount: enabledMods.length
        };
    }

    resolveCombinedLocation(combinedLine) {
        const ln = parseInt(combinedLine, 10);
        const activeMod = this.getActiveModule();
        const fallback = {
            moduleId: activeMod ? activeMod.id : null,
            moduleName: this.currentSourceFile || (activeMod ? activeMod.name : ""),
            localLine: isNaN(ln) ? 1 : ln,
            combinedLine: isNaN(ln) ? 1 : ln
        };
        if (isNaN(ln) || ln < 1) return fallback;

        const lineMap = (this.activeRunLineMap && this.activeRunLineMap.length > 0)
            ? this.activeRunLineMap
            : this.getCombinedSourceBundle().lineMap;
        if (!Array.isArray(lineMap) || lineMap.length === 0) return fallback;

        for (const entry of lineMap) {
            if (ln >= entry.startLine && ln <= entry.endLine) {
                return {
                    moduleId: entry.moduleId,
                    moduleName: entry.name,
                    localLine: ln - entry.startLine + 1,
                    combinedLine: ln
                };
            }
        }
        return fallback;
    }

    hasModuleBreakpoint(moduleId, localLine) {
        const modId = moduleId || (this.getActiveModule() ? this.getActiveModule().id : "__default__");
        const set = this.moduleBreakpoints && this.moduleBreakpoints.get(modId);
        return Boolean(set && set.has(Number(localLine)));
    }

    getAllModuleBreakpoints() {
        const list = [];
        if (!this.moduleBreakpoints || this.moduleBreakpoints.size === 0) return list;
        const mods = (this.projectBundle && Array.isArray(this.projectBundle.modules))
            ? this.projectBundle.modules
            : [{ id: "__default__", name: this.currentSourceFile || "main.fth" }];
        const modOrder = new Map(mods.map((m, idx) => [m.id, idx]));
        const modById = new Map(mods.map(m => [m.id, m]));

        for (const [modId, lineSet] of this.moduleBreakpoints.entries()) {
            const mod = modById.get(modId);
            const modName = mod ? mod.name : "";
            for (const localLine of lineSet) {
                list.push({ moduleId: modId, moduleName: modName, localLine });
            }
        }
        list.sort((a, b) => {
            const oa = modOrder.has(a.moduleId) ? modOrder.get(a.moduleId) : 9999;
            const ob = modOrder.has(b.moduleId) ? modOrder.get(b.moduleId) : 9999;
            return oa !== ob ? oa - ob : a.localLine - b.localLine;
        });
        return list;
    }

    syncEngineBreakpoints() {
        if (!this.engine || !this.moduleBreakpoints) return;
        const lineMap = (this.activeRunLineMap && this.activeRunLineMap.length > 0)
            ? this.activeRunLineMap
            : this.getCombinedSourceBundle().lineMap;
        const combinedLines = [];
        if (Array.isArray(lineMap) && lineMap.length > 0) {
            for (const entry of lineMap) {
                const set = this.moduleBreakpoints.get(entry.moduleId);
                if (!set) continue;
                for (const localLn of set) {
                    const combinedLn = entry.startLine + localLn - 1;
                    if (combinedLn >= entry.startLine && combinedLn <= entry.endLine) {
                        combinedLines.push(combinedLn);
                    }
                }
            }
        } else {
            const activeMod = this.getActiveModule();
            const set = this.moduleBreakpoints.get(activeMod ? activeMod.id : "__default__");
            if (set) {
                for (const ln of set) combinedLines.push(ln);
            }
        }
        this.engine.setBreakpoints(combinedLines);
    }

    nextModuleId() {
        const existing = new Set(((this.projectBundle && this.projectBundle.modules) || []).map(m => m.id));
        let idx = 1;
        while (existing.has(`mod-${idx}`)) idx++;
        return `mod-${idx}`;
    }

    selectModule(moduleId, switchToEditor = true) {
        if (!this.projectBundle) return;
        const target = this.projectBundle.modules.find(m => m.id === moduleId);
        if (!target) return;
        const current = this.getActiveModule();
        if (current) current.content = this.sourceCode;

        this.projectBundle.activeModuleId = target.id;
        this.currentSourceFile = target.name;
        this.sourceCode = target.content;
        if (this.foldManager) {
            this.foldManager.onFileLoaded(this.currentSourceFile, this.sourceCode);
        }
        if (this.editorTextarea) {
            this.renderEditorProjection(true);
        }
        this.saveProjectBundle();
        this.renderSidebarSourceFiles();
        if (switchToEditor) this.switchTab("editor");
        this.updateStatus(`Switched to module "${target.name}"`);
    }

    addNewModule() {
        if (!this.projectBundle) return;
        const defaultName = `mod_${this.projectBundle.modules.length + 1}.fth`;
        const entered = window.prompt("New Forth module filename:", defaultName);
        if (!entered) return;
        const cleanName = entered.trim();
        if (!cleanName) return;

        const current = this.getActiveModule();
        if (current) current.content = this.sourceCode;

        const newMod = {
            id: this.nextModuleId(),
            name: cleanName,
            enabled: true,
            content: `( === ${cleanName} === )\n\n`
        };
        this.projectBundle.modules.push(newMod);
        this.selectModule(newMod.id, true);
        this.compileSource(false);
    }

    moveModule(moduleId, delta) {
        if (!this.projectBundle) return;
        const mods = this.projectBundle.modules;
        const idx = mods.findIndex(m => m.id === moduleId);
        const targetIdx = idx + delta;
        if (idx < 0 || targetIdx < 0 || targetIdx >= mods.length) return;
        const [item] = mods.splice(idx, 1);
        mods.splice(targetIdx, 0, item);
        this.saveProjectBundle();
        this.syncEngineBreakpoints();
        this.renderSidebarSourceFiles();
        this.compileSource(false);
        this.updateStatus(`Moved "${item.name}" ${delta < 0 ? "up" : "down"} in build order.`);
    }

    renameModule(moduleId) {
        if (!this.projectBundle) return;
        const mod = this.projectBundle.modules.find(m => m.id === moduleId);
        if (!mod) return;
        const entered = window.prompt("Rename Forth module:", mod.name);
        if (!entered) return;
        const cleanName = entered.trim();
        if (!cleanName) return;
        mod.name = cleanName;
        if (this.projectBundle.activeModuleId === mod.id) {
            this.currentSourceFile = cleanName;
        }
        this.saveProjectBundle();
        this.renderSidebarSourceFiles();
    }

    removeModule(moduleId) {
        if (!this.projectBundle) return;
        if (this.projectBundle.modules.length <= 1) {
            this.updateStatus("Cannot remove the last remaining source module.", true);
            return;
        }
        const idx = this.projectBundle.modules.findIndex(m => m.id === moduleId);
        if (idx < 0) return;
        const removed = this.projectBundle.modules.splice(idx, 1)[0];
        if (this.moduleBreakpoints) this.moduleBreakpoints.delete(moduleId);
        if (this.projectBundle.activeModuleId === moduleId) {
            const nextMod = this.projectBundle.modules[Math.max(0, idx - 1)];
            this.projectBundle.activeModuleId = nextMod.id;
            this.currentSourceFile = nextMod.name;
            this.sourceCode = nextMod.content;
            if (this.foldManager) this.foldManager.onFileLoaded(this.currentSourceFile, this.sourceCode);
            if (this.editorTextarea) this.renderEditorProjection(true);
        }
        this.saveProjectBundle();
        this.syncEngineBreakpoints();
        this.renderSidebarSourceFiles();
        this.compileSource(false);
        this.updateStatus(`Removed module "${removed.name}".`);
    }

    toggleModuleEnabled(moduleId) {
        if (!this.projectBundle) return;
        const mod = this.projectBundle.modules.find(m => m.id === moduleId);
        if (!mod) return;
        mod.enabled = !mod.enabled;
        this.saveProjectBundle();
        this.syncEngineBreakpoints();
        this.renderSidebarSourceFiles();
        this.compileSource(false);
    }

    renderSidebarSourceFiles() {
        const container = document.getElementById("sidebar-source-files-list");
        if (!container || !this.projectBundle) return;
        const mods = this.projectBundle.modules;
        const activeId = this.projectBundle.activeModuleId;
        container.innerHTML = "";

        mods.forEach((mod, idx) => {
            const row = document.createElement("div");
            row.className = `tree-node source-file-node${mod.id === activeId ? " active" : ""}${mod.enabled === false ? " disabled" : ""}`;
            row.title = `${mod.name} (Build order #${idx + 1})`;

            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.className = "source-enable-cb";
            cb.checked = mod.enabled !== false;
            cb.title = "Include module in build";
            cb.addEventListener("click", (e) => e.stopPropagation());
            cb.addEventListener("change", () => this.toggleModuleEnabled(mod.id));

            const icon = document.createElement("i");
            icon.setAttribute("data-lucide", "file-code");

            const label = document.createElement("span");
            label.className = "source-file-name";
            if (mod.id === activeId) label.id = "current-file-name";
            label.textContent = mod.name;

            const actions = document.createElement("span");
            actions.className = "source-file-actions";

            const mkBtn = (text, title, disabled, extraClass, onClick) => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = `source-action-btn${extraClass ? " " + extraClass : ""}`;
                btn.textContent = text;
                btn.title = title;
                btn.disabled = disabled;
                btn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    onClick();
                });
                return btn;
            };

            actions.appendChild(mkBtn("↑", "Move Up (earlier in build)", idx === 0, "", () => this.moveModule(mod.id, -1)));
            actions.appendChild(mkBtn("↓", "Move Down (later in build)", idx === mods.length - 1, "", () => this.moveModule(mod.id, 1)));
            actions.appendChild(mkBtn("✎", "Rename Module", false, "", () => this.renameModule(mod.id)));
            actions.appendChild(mkBtn("×", "Remove Module", mods.length <= 1, "danger", () => this.removeModule(mod.id)));

            row.appendChild(cb);
            row.appendChild(icon);
            row.appendChild(label);
            row.appendChild(actions);
            row.addEventListener("click", () => this.selectModule(mod.id, true));
            container.appendChild(row);
        });

        if (typeof lucide !== "undefined") {
            lucide.createIcons({ root: container });
        }
    }

    getEditorLineNumber() {
        if (!this.editorTextarea) return 1;
        const val = this.editorTextarea.value;
        const pos = this.editorTextarea.selectionStart || 0;
        let displayRow = 1;
        for (let idx = val.indexOf("\n"); idx !== -1 && idx < pos; idx = val.indexOf("\n", idx + 1)) {
            displayRow++;
        }
        if (this.currentProjection && this.currentProjection.displayLineToFullLine[displayRow - 1]) {
            return this.currentProjection.displayLineToFullLine[displayRow - 1];
        }
        return displayRow;
    }

    checkEditorLineChange() {
        const currentLine = this.getEditorLineNumber();
        if (currentLine !== this.lastEditorLine) {
            this.lastEditorLine = currentLine;
        }
    }

    switchTab(tabId) {
        if (tabId === "preview" && this.organiserViewMode === "floating") {
            this.ensureFloatingOrganiserVisible(true);
            return;
        }
        if (this.activeTab === "editor" && tabId !== "editor") {
            this.saveSourceCode();
        }
        this.activeTab = tabId;
        document.querySelectorAll(".tab").forEach(t => {
            const isSel = t.getAttribute("data-tab") === tabId;
            t.classList.toggle("active", isSel);
            t.setAttribute("aria-selected", isSel ? "true" : "false");
        });
        document.querySelectorAll(".stage-panel").forEach(p => {
            p.classList.toggle("active", p.id === `panel-${tabId}`);
        });

        if (tabId === "memory" && this.memoryMapView) {
            this.memoryMapView.render();
        }
    }

    getDefaultOrganiserOptions() {
        return {
            targetModel: "organiser1", // "organiser1" | "cm" | "xp" | "xp32" | "lz" | "lz64"
            execMode: "streaming",     // "streaming" (Mode B) | "ram" (Mode A)
            acmenuName: "FORTH",
            acmenuPos: 1,
            viewMode: "tab",           // "tab" | "floating"
            speedMode: "datapak",
            persistPosition: true,
            autoShowOnRun: true,
            floatingPos: null          // { left, top }
        };
    }

    loadOrganiserOptions() {
        const defs = this.getDefaultOrganiserOptions();
        try {
            const raw = localStorage.getItem("Org-Forth-organiser-options");
            if (!raw) return defs;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object") return defs;
            const validModels = ["organiser1", "cm", "xp", "xp32", "lz", "lz64", "pos", "pos432", "pos464"];
            return {
                targetModel: validModels.includes(parsed.targetModel) ? parsed.targetModel : defs.targetModel,
                execMode: parsed.execMode === "ram" ? "ram" : "streaming",
                acmenuName: typeof parsed.acmenuName === "string" && parsed.acmenuName.trim()
                    ? parsed.acmenuName.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)
                    : defs.acmenuName,
                acmenuPos: Number.isFinite(Number(parsed.acmenuPos)) ? Math.max(0, Math.min(15, Number(parsed.acmenuPos))) : defs.acmenuPos,
                viewMode: parsed.viewMode === "floating" ? "floating" : "tab",
                speedMode: ["datapak", "ram", "debug", "max"].includes(parsed.speedMode) ? parsed.speedMode : defs.speedMode,
                persistPosition: parsed.persistPosition !== undefined ? Boolean(parsed.persistPosition) : defs.persistPosition,
                autoShowOnRun: parsed.autoShowOnRun !== undefined ? Boolean(parsed.autoShowOnRun) : defs.autoShowOnRun,
                floatingPos: (parsed.floatingPos && typeof parsed.floatingPos.left === "number" && typeof parsed.floatingPos.top === "number")
                    ? { left: parsed.floatingPos.left, top: parsed.floatingPos.top }
                    : null
            };
        } catch (_) {
            return defs;
        }
    }

    saveOrganiserOptions(nextOpts = {}) {
        this.organiserOptions = Object.assign({}, this.getDefaultOrganiserOptions(), this.organiserOptions, nextOpts);
        this.organiserViewMode = this.organiserOptions.viewMode;
        try {
            localStorage.setItem("Org-Forth-organiser-options", JSON.stringify(this.organiserOptions));
        } catch (_) { }
    }

    getTargetProfile(targetModel = null) {
        const model = String(
            targetModel || (this.organiserOptions && this.organiserOptions.targetModel) || "organiser1"
        ).toLowerCase();
        const profiles = {
            organiser1: {
                id: "organiser1",
                family: "organiser1",
                isOrg2: false,
                displayName: "Organiser I",
                shortName: "Org I",
                packExt: "op1",
                lcdSpec: "16x1",
                previewTabLabel: "Organiser I Preview",
                previewScreenLabel: "Organiser I Screen",
                previewMenuLabel: "Organiser I LCD Preview",
                emulatorId: "simorg1",
                emulatorName: "Simorg1",
                supportsMappedHex: true
            },
            cm: {
                id: "cm",
                family: "organiser2",
                isOrg2: true,
                displayName: "Organiser II CM",
                shortName: "Org II CM",
                packExt: "opk",
                lcdSpec: "16x2",
                previewTabLabel: "Organiser II CM Preview",
                previewScreenLabel: "Organiser II CM Screen",
                previewMenuLabel: "Organiser II CM LCD Preview",
                emulatorId: "simulator3",
                emulatorName: "Simulator3",
                supportsMappedHex: false
            },
            xp: {
                id: "xp",
                family: "organiser2",
                isOrg2: true,
                displayName: "Organiser II XP",
                shortName: "Org II XP",
                packExt: "opk",
                lcdSpec: "16x2",
                previewTabLabel: "Organiser II XP Preview",
                previewScreenLabel: "Organiser II XP Screen",
                previewMenuLabel: "Organiser II XP LCD Preview",
                emulatorId: "simulator3",
                emulatorName: "Simulator3",
                supportsMappedHex: false
            },
            xp32: {
                id: "xp32",
                family: "organiser2",
                isOrg2: true,
                displayName: "Organiser II XP/LA",
                shortName: "Org II XP32",
                packExt: "opk",
                lcdSpec: "16x2",
                previewTabLabel: "Organiser II XP/LA Preview",
                previewScreenLabel: "Organiser II XP/LA Screen",
                previewMenuLabel: "Organiser II XP/LA LCD Preview",
                emulatorId: "simulator3",
                emulatorName: "Simulator3",
                supportsMappedHex: false
            },
            lz: {
                id: "lz",
                family: "organiser2",
                isOrg2: true,
                displayName: "Organiser II LZ",
                shortName: "Org II LZ",
                packExt: "opk",
                lcdSpec: "20x4",
                previewTabLabel: "Organiser II LZ Preview",
                previewScreenLabel: "Organiser II LZ Screen",
                previewMenuLabel: "Organiser II LZ LCD Preview",
                emulatorId: "simulator3",
                emulatorName: "Simulator3",
                supportsMappedHex: false
            },
            lz64: {
                id: "lz64",
                family: "organiser2",
                isOrg2: true,
                displayName: "Organiser II LZ64",
                shortName: "Org II LZ64",
                packExt: "opk",
                lcdSpec: "20x4",
                previewTabLabel: "Organiser II LZ64 Preview",
                previewScreenLabel: "Organiser II LZ64 Screen",
                previewMenuLabel: "Organiser II LZ64 LCD Preview",
                emulatorId: "simulator3",
                emulatorName: "Simulator3",
                supportsMappedHex: false
            },
            pos: {
                id: "pos",
                family: "organiser2",
                isOrg2: true,
                displayName: "Organiser II POS",
                shortName: "Org II POS",
                packExt: "opk",
                lcdSpec: "16x2",
                previewTabLabel: "Organiser II POS Preview",
                previewScreenLabel: "Organiser II POS Screen",
                previewMenuLabel: "Organiser II POS LCD Preview",
                emulatorId: "simulator3",
                emulatorName: "Simulator3",
                supportsMappedHex: false
            },
            pos432: {
                id: "pos432",
                family: "organiser2",
                isOrg2: true,
                displayName: "Organiser II POS 432",
                shortName: "Org II POS 432",
                packExt: "opk",
                lcdSpec: "20x4",
                previewTabLabel: "Organiser II POS 432 Preview",
                previewScreenLabel: "Organiser II POS 432 Screen",
                previewMenuLabel: "Organiser II POS 432 LCD Preview",
                emulatorId: "simulator3",
                emulatorName: "Simulator3",
                supportsMappedHex: false
            },
            pos464: {
                id: "pos464",
                family: "organiser2",
                isOrg2: true,
                displayName: "Organiser II POS 464",
                shortName: "Org II POS 464",
                packExt: "opk",
                lcdSpec: "20x4",
                previewTabLabel: "Organiser II POS 464 Preview",
                previewScreenLabel: "Organiser II POS 464 Screen",
                previewMenuLabel: "Organiser II POS 464 LCD Preview",
                emulatorId: "simulator3",
                emulatorName: "Simulator3",
                supportsMappedHex: false
            }
        };
        return profiles[model] || profiles.organiser1;
    }

    syncTargetModelUI() {
        const profile = this.getTargetProfile();

        if (typeof document !== "undefined") {
            document.title = `Org-Forth - ${profile.displayName} Forth IDE & Data pack Manager`;

            const saveBtn = document.getElementById("btn-action-save");
            const saveLabel = document.getElementById("btn-action-save-label");
            if (saveBtn) saveBtn.title = `Save ${profile.displayName} Data pack (.${profile.packExt})`;
            if (saveLabel) saveLabel.textContent = `Save (.${profile.packExt})`;

            const op1Menu = document.getElementById("menu-save-pack-op1");
            const opkMenu = document.getElementById("menu-save-pack-opk");
            const op1Shortcut = document.getElementById("menu-save-op1-shortcut");
            const opkShortcut = document.getElementById("menu-save-opk-shortcut");
            if (op1Menu) {
                op1Menu.style.fontWeight = profile.isOrg2 ? "400" : "600";
                op1Menu.style.opacity = profile.isOrg2 ? "0.6" : "1";
            }
            if (opkMenu) {
                opkMenu.style.fontWeight = profile.isOrg2 ? "600" : "400";
                opkMenu.style.opacity = profile.isOrg2 ? "1" : "0.6";
            }
            if (op1Shortcut) op1Shortcut.style.display = profile.isOrg2 ? "none" : "";
            if (opkShortcut) opkShortcut.style.display = profile.isOrg2 ? "" : "none";

            const mappedHexMenu = document.getElementById("menu-save-pack-hex-mapped");
            if (mappedHexMenu) {
                mappedHexMenu.style.opacity = profile.supportsMappedHex ? "1" : "0.45";
                mappedHexMenu.title = profile.supportsMappedHex
                    ? "Export Organiser I 32K/64K Datapak Mapped Intel HEX"
                    : "Datapak Mapped Intel HEX is only used for Organiser I packs";
            }

            const sim1Menu = document.getElementById("menu-launch-simorg1");
            const sim3Menu = document.getElementById("menu-launch-simulator3");
            if (sim1Menu) sim1Menu.style.opacity = profile.isOrg2 ? "0.55" : "1";
            if (sim3Menu) sim3Menu.style.opacity = profile.isOrg2 ? "1" : "0.55";

            const tabLabel = document.getElementById("tab-preview-label");
            if (tabLabel) tabLabel.textContent = profile.previewTabLabel;

            const sideLabel = document.getElementById("sidebar-preview-label");
            if (sideLabel) sideLabel.textContent = profile.previewScreenLabel;

            const menuViewLabel = document.getElementById("menu-view-preview-label");
            if (menuViewLabel) menuViewLabel.textContent = profile.previewMenuLabel;

            const simBtn = document.getElementById("btn-action-sim");
            if (simBtn) simBtn.title = profile.previewMenuLabel;
        }
    }

    setOrganiserViewMode(mode, notify = true, switchToPreviewTabOnDock = false) {
        const cleanMode = mode === "floating" ? "floating" : "tab";
        this.saveOrganiserOptions({ viewMode: cleanMode });
        this.applyOrganiserViewMode(cleanMode, switchToPreviewTabOnDock);
        if (notify) {
            const profile = this.getTargetProfile();
            this.updateStatus(
                cleanMode === "floating"
                    ? "Virtual Organiser switched to Floating Mode."
                    : `Virtual Organiser docked in ${profile.previewTabLabel} tab.`
            );
        }
    }

    applyOrganiserViewMode(mode, switchToPreviewTabOnDock = false) {
        const isFloating = mode === "floating";
        this.organiserViewMode = isFloating ? "floating" : "tab";

        const previewTab = document.querySelector('.tab[data-tab="preview"]');
        if (previewTab) {
            previewTab.style.display = isFloating ? "none" : "";
        }

        const simBtn = document.getElementById("btn-action-sim");
        if (simBtn) {
            simBtn.title = isFloating
                ? "Show / Focus Floating Virtual Organiser I"
                : "Organiser I LCD Preview";
        }

        if (this.previewDockedPlaceholder) {
            this.previewDockedPlaceholder.style.display = isFloating ? "flex" : "none";
        }

        if (isFloating) {
            this.ensureFloatingOrganiserWindow();
            const body = this.floatingOrganiserWin ? this.floatingOrganiserWin.querySelector("#floating-organiser-body") : null;
            if (body && this.simMountEl && this.simMountEl.parentNode !== body) {
                body.appendChild(this.simMountEl);
            }
            this.ensureFloatingOrganiserVisible(false);
            if (this.activeTab === "preview") {
                this.switchTab("editor");
            }
        } else {
            if (this.floatingOrganiserWin) {
                this.floatingOrganiserWin.style.display = "none";
            }
            const previewContainer = document.getElementById("panel-preview");
            if (previewContainer && this.simMountEl && this.simMountEl.parentNode !== previewContainer) {
                previewContainer.insertBefore(this.simMountEl, this.previewDockedPlaceholder);
            }
            if (switchToPreviewTabOnDock) {
                this.switchTab("preview");
            }
        }

        if (typeof lucide !== "undefined" && lucide.createIcons) {
            lucide.createIcons();
        }
    }

    getDefaultFloatingOrganiserPosition() {
        const winW = typeof window !== "undefined" ? window.innerWidth : 1280;
        return {
            left: Math.max(20, winW - 384),
            top: 84
        };
    }

    clampFloatingOrganiserPosition(left, top) {
        const winW = typeof window !== "undefined" ? window.innerWidth : 1280;
        const winH = typeof window !== "undefined" ? window.innerHeight : 800;
        const maxLeft = Math.max(10, winW - 350);
        const maxTop = Math.max(10, winH - 60);
        return {
            left: Math.max(10, Math.min(maxLeft, Math.round(left))),
            top: Math.max(10, Math.min(maxTop, Math.round(top)))
        };
    }

    resetFloatingOrganiserPosition() {
        const defPos = this.getDefaultFloatingOrganiserPosition();
        this.saveOrganiserOptions({ floatingPos: null });
        if (this.floatingOrganiserWin) {
            this.floatingOrganiserWin.style.left = `${defPos.left}px`;
            this.floatingOrganiserWin.style.top = `${defPos.top}px`;
        }
    }

    ensureFloatingOrganiserWindow() {
        if (this.floatingOrganiserWin || typeof document === "undefined") {
            return this.floatingOrganiserWin;
        }

        const winEl = document.createElement("div");
        winEl.className = "floating-organiser-window";
        winEl.id = "floating-organiser-window";

        const savedPos = (this.organiserOptions && this.organiserOptions.persistPosition && this.organiserOptions.floatingPos)
            ? this.organiserOptions.floatingPos
            : this.getDefaultFloatingOrganiserPosition();
        const clamped = this.clampFloatingOrganiserPosition(savedPos.left, savedPos.top);
        winEl.style.left = `${clamped.left}px`;
        winEl.style.top = `${clamped.top}px`;
        winEl.style.zIndex = "3500";

        winEl.innerHTML = `
            <div class="floating-window-header" id="floating-organiser-header">
                <div class="floating-window-title">
                    <i data-lucide="smartphone" style="width: 14px; height: 14px; color: #4ec9b0;"></i>
                    <span>Virtual Organiser</span>
                    <span class="tree-badge" style="background: rgba(78, 201, 176, 0.16); color: #4ec9b0; border: 1px solid rgba(78, 201, 176, 0.38); font-size: 10px; margin-left: 4px;">Floating</span>
                </div>
                <div class="floating-window-actions">
                    <button type="button" class="floating-window-btn btn-org-dock" title="Switch to In-Tab Mode (Dock into Organiser I Preview tab)">
                        <i data-lucide="panel-top" style="width: 12px; height: 12px;"></i>
                    </button>
                    <button type="button" class="floating-window-btn btn-org-options" title="Virtual Organiser Options...">
                        <i data-lucide="sliders" style="width: 12px; height: 12px;"></i>
                    </button>
                    <button type="button" class="floating-window-btn btn-win-minimize" title="Minimize / Restore window">
                        <i data-lucide="minus" style="width: 12px; height: 12px;"></i>
                    </button>
                    <button type="button" class="floating-window-btn close btn-win-close" title="Hide floating window (re-open via LCD Preview)">
                        <i data-lucide="x" style="width: 12px; height: 12px;"></i>
                    </button>
                </div>
            </div>
            <div class="floating-organiser-body" id="floating-organiser-body"></div>
        `;

        document.body.appendChild(winEl);
        this.floatingOrganiserWin = winEl;

        const bringToFront = () => {
            if (this.memoryMapView && typeof this.memoryMapView.nextZIndex === "number") {
                this.memoryMapView.nextZIndex = Math.max(this.memoryMapView.nextZIndex, 3500) + 1;
                winEl.style.zIndex = `${this.memoryMapView.nextZIndex}`;
            } else {
                winEl.style.zIndex = "3501";
            }
        };

        winEl.addEventListener("mousedown", (e) => {
            bringToFront();
            const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
            if (tag !== "SELECT" && tag !== "INPUT" && tag !== "TEXTAREA") {
                const active = document.activeElement;
                if (active && (active.tagName === "TEXTAREA" || active.tagName === "INPUT") && !winEl.contains(active)) {
                    active.blur();
                }
            }
        });

        const header = winEl.querySelector("#floating-organiser-header");
        if (header) {
            let isDragging = false;
            let startX = 0;
            let startY = 0;
            let initialLeft = 0;
            let initialTop = 0;

            header.addEventListener("mousedown", (e) => {
                if (e.target.closest(".floating-window-btn")) return;
                isDragging = true;
                startX = e.clientX;
                startY = e.clientY;
                initialLeft = winEl.offsetLeft;
                initialTop = winEl.offsetTop;
                document.body.style.userSelect = "none";

                const onMouseMove = (moveEvt) => {
                    if (!isDragging) return;
                    const nextPos = this.clampFloatingOrganiserPosition(
                        initialLeft + (moveEvt.clientX - startX),
                        initialTop + (moveEvt.clientY - startY)
                    );
                    winEl.style.left = `${nextPos.left}px`;
                    winEl.style.top = `${nextPos.top}px`;
                };

                const onMouseUp = () => {
                    if (!isDragging) return;
                    isDragging = false;
                    document.body.style.userSelect = "";
                    window.removeEventListener("mousemove", onMouseMove);
                    window.removeEventListener("mouseup", onMouseUp);
                    if (this.organiserOptions && this.organiserOptions.persistPosition) {
                        this.saveOrganiserOptions({
                            floatingPos: { left: winEl.offsetLeft, top: winEl.offsetTop }
                        });
                    }
                };

                window.addEventListener("mousemove", onMouseMove);
                window.addEventListener("mouseup", onMouseUp);
            });
        }

        const dockBtn = winEl.querySelector(".btn-org-dock");
        if (dockBtn) {
            dockBtn.addEventListener("click", () => {
                this.setOrganiserViewMode("tab", true, true);
            });
        }

        const optBtn = winEl.querySelector(".btn-org-options");
        if (optBtn) {
            optBtn.addEventListener("click", () => {
                this.openOptionsModal("organiser");
            });
        }

        const minBtn = winEl.querySelector(".btn-win-minimize");
        if (minBtn) {
            minBtn.addEventListener("click", () => {
                winEl.classList.toggle("minimized");
                const icon = minBtn.querySelector("i");
                if (icon) {
                    icon.setAttribute("data-lucide", winEl.classList.contains("minimized") ? "square" : "minus");
                    if (typeof lucide !== "undefined" && lucide.createIcons) lucide.createIcons();
                }
            });
        }

        const closeBtn = winEl.querySelector(".btn-win-close");
        if (closeBtn) {
            closeBtn.addEventListener("click", () => {
                winEl.style.display = "none";
                this.updateStatus("Floating Virtual Organiser hidden. Click 'LCD Preview' to show again.");
            });
        }

        window.addEventListener("resize", () => {
            if (!this.floatingOrganiserWin || this.floatingOrganiserWin.style.display === "none") return;
            const pos = this.clampFloatingOrganiserPosition(this.floatingOrganiserWin.offsetLeft, this.floatingOrganiserWin.offsetTop);
            this.floatingOrganiserWin.style.left = `${pos.left}px`;
            this.floatingOrganiserWin.style.top = `${pos.top}px`;
        });

        if (typeof lucide !== "undefined" && lucide.createIcons) {
            lucide.createIcons();
        }

        return winEl;
    }

    ensureFloatingOrganiserVisible(pulse = false) {
        const winEl = this.ensureFloatingOrganiserWindow();
        if (!winEl) return;
        winEl.style.display = "flex";
        if (winEl.classList.contains("minimized")) {
            winEl.classList.remove("minimized");
            const icon = winEl.querySelector(".btn-win-minimize i");
            if (icon) icon.setAttribute("data-lucide", "minus");
            if (typeof lucide !== "undefined" && lucide.createIcons) lucide.createIcons();
        }
        if (this.memoryMapView && typeof this.memoryMapView.nextZIndex === "number") {
            this.memoryMapView.nextZIndex = Math.max(this.memoryMapView.nextZIndex, 3500) + 1;
            winEl.style.zIndex = `${this.memoryMapView.nextZIndex}`;
        }
        if (pulse) {
            winEl.style.animation = "none";
            winEl.offsetHeight; // trigger reflow
            winEl.style.animation = "highlight-pulse 0.4s ease";
        }
    }

    getEditorMetrics() {
        if (this._cachedEditorMetrics) return this._cachedEditorMetrics;
        let lineHeight = 20.8;
        let topPad = 10;
        let leftPad = 10;
        if (this.editorTextarea && typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
            const cs = window.getComputedStyle(this.editorTextarea);
            const lh = parseFloat(cs.lineHeight);
            const pt = parseFloat(cs.paddingTop);
            const pl = parseFloat(cs.paddingLeft);
            if (!Number.isNaN(lh) && lh > 0) lineHeight = lh;
            if (!Number.isNaN(pt) && pt >= 0) topPad = pt;
            if (!Number.isNaN(pl) && pl >= 0) leftPad = pl;
        }
        this._cachedEditorMetrics = { lineHeight, topPad, leftPad };
        return this._cachedEditorMetrics;
    }

    getEditorViewportRange(totalLines) {
        const { lineHeight, topPad } = this.getEditorMetrics();
        const overscan = 15;
        const st = this.editorTextarea ? this.editorTextarea.scrollTop : 0;
        const ch = (this.editorTextarea && this.editorTextarea.clientHeight > 0)
            ? this.editorTextarea.clientHeight
            : 700;
        const visStart = Math.max(0, Math.floor((st - topPad) / lineHeight));
        const visEnd = Math.min(totalLines, Math.ceil((st + ch - topPad) / lineHeight));
        const startIdx = Math.max(0, visStart - overscan);
        const endIdx = Math.min(totalLines, visEnd + overscan);
        return { startIdx, endIdx, visStart, visEnd, totalLines };
    }

    refreshCachedEditorWidth() {
        if (!this.editorTextarea) return;
        this._cachedEditorMetrics = null;
        this._cachedEditorFullWidth = Math.max(this.editorTextarea.clientWidth, this.editorTextarea.scrollWidth);
    }

    syncEditorScroll() {
        if (!this.editorTextarea) return;
        const st = this.editorTextarea.scrollTop;
        const sl = this.editorTextarea.scrollLeft;
        const { lineHeight, topPad } = this.getEditorMetrics();

        // Check if virtualized viewport window needs to shift before applying transforms
        const total = this._renderedWindow ? this._renderedWindow.totalLines : 0;
        if (total > 0) {
            const ch = this.editorTextarea.clientHeight > 0 ? this.editorTextarea.clientHeight : 700;
            const visStart = Math.max(0, Math.floor((st - topPad) / lineHeight));
            const visEnd = Math.min(total, Math.ceil((st + ch - topPad) / lineHeight));
            const needTop = visStart < this._renderedWindow.startIdx + 3 && this._renderedWindow.startIdx > 0;
            const needBot = visEnd > this._renderedWindow.endIdx - 3 && this._renderedWindow.endIdx < total;
            if (needTop || needBot) {
                this.updateSyntaxHighlight(true);
                this.updateGutter();
                this.updateFoldBadges();
            }
        }

        const scopeCanvas = this.editorScopeGuides && this.editorScopeGuides.firstElementChild;
        const dbgCanvas = this.editorDebugOverlay && this.editorDebugOverlay.firstElementChild;
        const hasScopeCanvas = Boolean(scopeCanvas && scopeCanvas.classList.contains("scope-guides-canvas"));
        const hasDbgCanvas = Boolean(dbgCanvas && dbgCanvas.classList.contains("debug-overlay-canvas"));
        if (hasScopeCanvas || hasDbgCanvas) {
            const fullWidth = this._cachedEditorFullWidth || Math.max(this.editorTextarea.clientWidth, this.editorTextarea.scrollWidth);
            this._cachedEditorFullWidth = fullWidth;
            if (hasScopeCanvas) {
                scopeCanvas.style.width = `${fullWidth}px`;
                scopeCanvas.style.transform = `translate3d(${-sl}px, ${-st}px, 0)`;
            }
            if (hasDbgCanvas) {
                dbgCanvas.style.width = `${fullWidth}px`;
                dbgCanvas.style.transform = `translate3d(${-sl}px, ${-st}px, 0)`;
            }
        }

        const hlCanvas = this.editorHighlight && this.editorHighlight.firstElementChild;
        if (hlCanvas && hlCanvas.classList.contains("editor-highlight-canvas")) {
            const yOff = topPad + this._renderedWindow.startIdx * lineHeight - st;
            hlCanvas.style.transform = `translate3d(${-sl}px, ${yOff}px, 0)`;
        }

        const gutterCanvas = this.editorGutter && this.editorGutter.firstElementChild;
        if (gutterCanvas && gutterCanvas.classList.contains("editor-gutter-canvas")) {
            const gutterStartIdx = (this._gutterWindow && this._gutterWindow.totalLines > 0)
                ? this._gutterWindow.startIdx
                : this._renderedWindow.startIdx;
            const yOff = topPad + gutterStartIdx * lineHeight - st;
            gutterCanvas.style.transform = `translate3d(0, ${yOff}px, 0)`;
        }

        const badgeCanvas = this.editorFoldBadges && this.editorFoldBadges.firstElementChild;
        if (badgeCanvas && badgeCanvas.classList.contains("editor-fold-badges-canvas")) {
            badgeCanvas.style.transform = `translate3d(${-sl}px, ${-st}px, 0)`;
        }
    }

    renderEditorProjection(resetScroll = false) {
        if (!this.editorTextarea) return;
        if (this._editorHighlightRaf) {
            cancelAnimationFrame(this._editorHighlightRaf);
            this._editorHighlightRaf = null;
        }
        if (this._editorStructureTimer) {
            clearTimeout(this._editorStructureTimer);
            this._editorStructureTimer = null;
        }
        if (this.foldManager) {
            this.currentProjection = this.foldManager.buildProjection(this.sourceCode);
            this._lastEditorLineCount = this.currentProjection.fullLines.length;
            const hoverOnly = this.foldManager.options.gutterVisibility === "hover";
            if (this.editorWrapper) {
                this.editorWrapper.classList.toggle("fold-gutter-hover-only", hoverOnly);
            }
            if (this.activeSpanStartLine !== null && !this.currentProjection.rangeByStartLine.has(this.activeSpanStartLine)) {
                this.activeSpanStartLine = null;
            }
            const nextVal = this.currentProjection.displayText;
            if (this.editorTextarea.value !== nextVal) {
                const prevScrollTop = resetScroll ? 0 : this.editorTextarea.scrollTop;
                const prevScrollLeft = resetScroll ? 0 : this.editorTextarea.scrollLeft;
                this.editorTextarea.value = nextVal;
                this.editorTextarea.scrollTop = prevScrollTop;
                this.editorTextarea.scrollLeft = prevScrollLeft;
            }
        } else {
            this.currentProjection = null;
            if (this.editorTextarea.value !== this.sourceCode) {
                this.editorTextarea.value = this.sourceCode;
            }
        }
        this.refreshCachedEditorWidth();
        this.updateSyntaxHighlight();
        this.updateGutter();
        this.updateScopeGuides();
        this.updateDebugOverlay();
        this.updateFoldBadges();
        this.syncEditorScroll();
        this.updateCursorStatus();
    }

    scheduleEditorHighlight() {
        if (this._editorHighlightRaf) return;
        this._editorHighlightRaf = requestAnimationFrame(() => {
            this._editorHighlightRaf = null;
            this.updateSyntaxHighlight();
            this.syncEditorScroll();
            this.updateCursorStatus();
        });
    }

    scheduleEditorStructureUpdate(delayMs = 150) {
        if (this._editorStructureTimer) clearTimeout(this._editorStructureTimer);
        this._editorStructureTimer = setTimeout(() => {
            this._editorStructureTimer = null;
            if (!this.editorTextarea) return;
            if (this.foldManager) {
                this.currentProjection = this.foldManager.buildProjection(this.sourceCode);
                this._lastEditorLineCount = this.currentProjection.fullLines.length;
                if (this.activeSpanStartLine !== null && !this.currentProjection.rangeByStartLine.has(this.activeSpanStartLine)) {
                    this.activeSpanStartLine = null;
                }
            }
            this.refreshCachedEditorWidth();
            this.updateGutter();
            this.updateScopeGuides();
            this.updateDebugOverlay();
            this.updateFoldBadges();
            this.syncEditorScroll();
        }, delayMs);
    }

    handleEditorInput() {
        if (!this.editorTextarea) return;
        const newDisplayText = this.editorTextarea.value;
        const oldProj = this.currentProjection;
        let hasCollapsedFolds = false;
        let collapsedLineCountChanged = false;

        if (!oldProj || oldProj.hiddenLines.size === 0) {
            this.sourceCode = newDisplayText;
        } else {
            hasCollapsedFolds = true;
            // Splice edits from visible display lines back into full source without dropping hidden lines
            const oldDisplayLines = oldProj.visibleLines.map(v => v.text);
            const newDisplayLines = newDisplayText.split(/\r?\n/);

            let prefix = 0;
            while (
                prefix < oldDisplayLines.length &&
                prefix < newDisplayLines.length &&
                oldDisplayLines[prefix] === newDisplayLines[prefix]
            ) {
                prefix++;
            }

            let suffix = 0;
            while (
                suffix < (oldDisplayLines.length - prefix) &&
                suffix < (newDisplayLines.length - prefix) &&
                oldDisplayLines[oldDisplayLines.length - 1 - suffix] === newDisplayLines[newDisplayLines.length - 1 - suffix]
            ) {
                suffix++;
            }

            const fullLines = oldProj.fullLines.slice();
            const fullStartIdx = prefix < oldProj.visibleLines.length
                ? oldProj.visibleLines[prefix].fullLineNum - 1
                : fullLines.length;
            const oldEndVisibleIdx = oldDisplayLines.length - 1 - suffix;
            const fullEndIdx = oldEndVisibleIdx >= prefix && oldEndVisibleIdx < oldProj.visibleLines.length
                ? oldProj.visibleLines[oldEndVisibleIdx].fullLineNum
                : fullStartIdx;

            const inserted = newDisplayLines.slice(prefix, newDisplayLines.length - suffix);
            const lineDelta = newDisplayLines.length - oldDisplayLines.length;
            collapsedLineCountChanged = lineDelta !== 0;
            fullLines.splice(fullStartIdx, Math.max(0, fullEndIdx - fullStartIdx), ...inserted);
            this.sourceCode = fullLines.join("\n");

            if (!collapsedLineCountChanged) {
                // Keep visibleLines & fullLines in sync for single-line edits without full rebuild
                for (let k = 0; k < inserted.length; k++) {
                    if (oldProj.visibleLines[prefix + k]) {
                        oldProj.visibleLines[prefix + k].text = inserted[k];
                    }
                }
                oldProj.fullLines = fullLines;
                this._cachedHighlightProjRef = null;
            } else if (this.foldManager) {
                const updatedCollapsed = new Set();
                const editLine = fullStartIdx + 1;
                this.foldManager.collapsedLines.forEach(ln => {
                    if (ln < editLine) {
                        updatedCollapsed.add(ln);
                    } else if (ln > fullEndIdx) {
                        updatedCollapsed.add(ln + lineDelta);
                    }
                });
                this.foldManager.collapsedLines = updatedCollapsed;
            }
        }

        if (hasCollapsedFolds && collapsedLineCountChanged) {
            // Keep fold projection immediately consistent when line count changes with hidden lines
            this.renderEditorProjection(false);
        } else {
            // Fast path: coalesce highlight into rAF, debounce fold/gutter/overlay rebuilds
            this.scheduleEditorHighlight();

            // Count newlines quickly without allocating an array
            let lineCount = 1;
            for (let idx = newDisplayText.indexOf("\n"); idx !== -1; idx = newDisplayText.indexOf("\n", idx + 1)) {
                lineCount++;
            }
            const lineCountChanged = !hasCollapsedFolds && lineCount !== this._lastEditorLineCount;
            if (lineCountChanged) {
                this._lastEditorLineCount = lineCount;
                // Clear stale projection line mappings until structure update completes
                if (this.currentProjection) {
                    this.currentProjection = null;
                }
                this.scheduleEditorStructureUpdate(40);
            } else {
                this.scheduleEditorStructureUpdate(180);
            }
        }

        this.pack.isModified = true;
        this.scheduleSaveSourceCode(800);
        if (!this.isRunningForth && !this.inspectorCollapsed) {
            this.scheduleDebugInspectorRender(600);
        }
    }

    updateSyntaxHighlight(fromScroll = false) {
        if (!this.editorHighlight || !this.editorTextarea) return;
        if (!fromScroll || this._cachedHighlightSource !== this.sourceCode || !this._cachedFullHtmlLines) {
            this._cachedFullHtmlLines = this.highlightForthLines(this.sourceCode);
            this._cachedHighlightSource = this.sourceCode;
            this._cachedHighlightProjRef = null;
        }

        let visibleHtml;
        if (this.currentProjection) {
            if (this._cachedHighlightProjRef !== this.currentProjection) {
                this._cachedVisibleHtmlLines = this.currentProjection.visibleLines.map(
                    v => this._cachedFullHtmlLines[v.fullLineNum - 1] || ""
                );
                this._cachedHighlightProjRef = this.currentProjection;
            }
            visibleHtml = this._cachedVisibleHtmlLines;
        } else {
            visibleHtml = this._cachedFullHtmlLines;
        }

        const win = this.getEditorViewportRange(visibleHtml.length);
        this._renderedWindow = {
            startIdx: win.startIdx,
            endIdx: win.endIdx,
            totalLines: win.totalLines
        };

        let canvas = this.editorHighlight.firstElementChild;
        if (!canvas || !canvas.classList.contains("editor-highlight-canvas")) {
            canvas = document.createElement("div");
            canvas.className = "editor-highlight-canvas";
            this.editorHighlight.innerHTML = "";
            this.editorHighlight.appendChild(canvas);
        }
        canvas.innerHTML = visibleHtml.slice(win.startIdx, win.endIdx).join("\n") + "\n";

        const st = this.editorTextarea.scrollTop;
        const sl = this.editorTextarea.scrollLeft;
        const { lineHeight, topPad } = this.getEditorMetrics();
        canvas.style.transform = `translate3d(${-sl}px, ${topPad + win.startIdx * lineHeight - st}px, 0)`;
    }

    updateGutter() {
        if (!this.editorGutter || !this.editorTextarea) return;
        const parts = [];
        const activeMod = this.getActiveModule();
        const activeModId = activeMod ? activeMod.id : "__default__";
        const activeDebugLine = (
            this.debugActiveLoc &&
            this.debugActiveLoc.line &&
            (!this.debugActiveLoc.moduleId || this.debugActiveLoc.moduleId === activeModId)
        ) ? this.debugActiveLoc.line : null;

        const buildBpButton = (ln) => {
            const hasBp = this.hasModuleBreakpoint(activeModId, ln);
            const isExec = activeDebugLine === ln;
            const cls = [
                "gutter-bp-btn",
                hasBp ? "is-active" : "",
                isExec ? "is-exec-line" : ""
            ].filter(Boolean).join(" ");
            const icon = isExec ? (hasBp ? "&#9679;&#9654;" : "&#9654;") : "&#9679;";
            const title = hasBp
                ? `Line ${ln}: Click to remove breakpoint (F9)`
                : `Line ${ln}: Click to set breakpoint (F9)`;
            return `<button type="button" class="${cls}" data-bp-line="${ln}" title="${title}">${icon}</button>`;
        };

        const resolveGutterWindow = (lineCount) => {
            if (this._renderedWindow && this._renderedWindow.totalLines === lineCount && this._renderedWindow.endIdx > this._renderedWindow.startIdx) {
                return {
                    startIdx: this._renderedWindow.startIdx,
                    endIdx: this._renderedWindow.endIdx,
                    totalLines: lineCount
                };
            }
            return this.getEditorViewportRange(lineCount);
        };

        let win;
        if (this.currentProjection && this.foldManager) {
            const visLines = this.currentProjection.visibleLines;
            win = resolveGutterWindow(visLines.length);
            const opts = this.foldManager.options;
            const activeRange = this.activeSpanStartLine !== null
                ? this.currentProjection.rangeByStartLine.get(this.activeSpanStartLine)
                : null;
            const allowGutterDropLines = opts.dropLineLocation === "both" || opts.dropLineLocation === "gutter";
            const showGutterRails = allowGutterDropLines && (
                opts.hoverSpanMode === "always" ||
                ((opts.hoverSpanMode === "hover" || opts.hoverSpanMode === "cursor") && activeRange && !this.currentProjection.collapsedLines.has(activeRange.startLine))
            );

            for (let idx = win.startIdx; idx < win.endIdx; idx++) {
                const v = visLines[idx];
                let foldCtrl = `<span class="gutter-fold-spacer"></span>`;
                const ownerRange = this.foldManager.findInnermostRangeAtLine(v.fullLineNum, false);
                const inActiveSpan = Boolean(
                    activeRange &&
                    !this.currentProjection.collapsedLines.has(activeRange.startLine) &&
                    v.fullLineNum >= activeRange.startLine &&
                    v.fullLineNum <= activeRange.endLine
                );

                if (v.range) {
                    const icon = v.isCollapsed ? "&#9654;" : "&#9660;";
                    const cls = v.isCollapsed ? "is-collapsed" : "is-expanded";
                    const title = v.isCollapsed ? `Expand ${v.range.label} (lines ${v.range.startLine}-${v.range.endLine})` : `Collapse ${v.range.label} (lines ${v.range.startLine}-${v.range.endLine})`;
                    foldCtrl = `<button type="button" class="gutter-fold-btn ${cls}" data-fold-line="${v.fullLineNum}" title="${title.replace(/"/g, '&quot;')}">${icon}</button>`;
                } else if (showGutterRails) {
                    const railRange = inActiveSpan ? activeRange : (opts.hoverSpanMode === "always" ? ownerRange : null);
                    if (railRange && v.fullLineNum > railRange.startLine && v.fullLineNum <= railRange.endLine) {
                        const isEnd = v.fullLineNum === railRange.endLine;
                        const activeCls = inActiveSpan ? "is-active-span" : "";
                        const endCls = isEnd ? "is-span-end" : "";
                        const interactiveCls = opts.clickDropLineToFold ? "is-interactive" : "";
                        const styleCls = `style-${opts.dropLineStyle}`;
                        const colorCls = `color-${opts.dropLineColorMode} type-${railRange.type}`;
                        const railTitle = opts.clickDropLineToFold
                            ? `Click to collapse ${railRange.label} (lines ${railRange.startLine}-${railRange.endLine})`
                            : `${railRange.label} (lines ${railRange.startLine}-${railRange.endLine})`;
                        foldCtrl = `<span class="gutter-drop-segment ${styleCls} ${colorCls} ${activeCls} ${endCls} ${interactiveCls}" data-fold-owner="${railRange.startLine}" title="${railTitle.replace(/"/g, '&quot;')}"></span>`;
                    }
                }

                const hasBp = this.hasModuleBreakpoint(activeModId, v.fullLineNum);
                const isExec = activeDebugLine === v.fullLineNum;
                const rowClasses = [
                    "gutter-line",
                    (inActiveSpan && opts.highlightHoverSpan) ? "is-in-hover-span" : "",
                    hasBp ? "has-breakpoint" : "",
                    isExec ? "is-debug-active-line" : ""
                ].filter(Boolean).join(" ");
                parts.push(`<div class="${rowClasses}" data-line="${v.fullLineNum}">${buildBpButton(v.fullLineNum)}<span class="gutter-lineno" title="Click to toggle breakpoint on line ${v.fullLineNum}">${v.fullLineNum}</span>${foldCtrl}</div>`);
            }
        } else {
            const lineCount = this._lastEditorLineCount || (this._cachedFullHtmlLines ? this._cachedFullHtmlLines.length : 1);
            win = resolveGutterWindow(lineCount);
            for (let i = win.startIdx + 1; i <= win.endIdx; i++) {
                const hasBp = this.hasModuleBreakpoint(activeModId, i);
                const isExec = activeDebugLine === i;
                const rowClasses = [
                    "gutter-line",
                    hasBp ? "has-breakpoint" : "",
                    isExec ? "is-debug-active-line" : ""
                ].filter(Boolean).join(" ");
                parts.push(`<div class="${rowClasses}" data-line="${i}">${buildBpButton(i)}<span class="gutter-lineno" title="Click to toggle breakpoint on line ${i}">${i}</span><span class="gutter-fold-spacer"></span></div>`);
            }
        }

        let canvas = this.editorGutter.firstElementChild;
        if (!canvas || !canvas.classList.contains("editor-gutter-canvas")) {
            canvas = document.createElement("div");
            canvas.className = "editor-gutter-canvas";
            this.editorGutter.innerHTML = "";
            this.editorGutter.appendChild(canvas);
        }
        canvas.innerHTML = parts.join("");
        this._gutterWindow = {
            startIdx: win.startIdx,
            endIdx: win.endIdx,
            totalLines: win.totalLines
        };
        const st = this.editorTextarea.scrollTop;
        const { lineHeight, topPad } = this.getEditorMetrics();
        canvas.style.transform = `translate3d(0, ${topPad + win.startIdx * lineHeight - st}px, 0)`;
    }

    updateDebugOverlay() {
        if (!this.editorDebugOverlay) return;
        const { lineHeight, topPad, leftPad } = this.getEditorMetrics();
        const parts = [];

        const mapFullToDisplay = (fullLn) => {
            if (this.currentProjection && this.currentProjection.fullLineToDisplayLine) {
                return this.currentProjection.fullLineToDisplayLine.get(fullLn) || null;
            }
            return fullLn;
        };

        const activeMod = this.getActiveModule();
        const activeModId = activeMod ? activeMod.id : "__default__";
        const activeModBps = this.moduleBreakpoints ? this.moduleBreakpoints.get(activeModId) : null;
        const isDebugInActiveMod = Boolean(
            this.debugActiveLoc &&
            this.debugActiveLoc.line &&
            (!this.debugActiveLoc.moduleId || this.debugActiveLoc.moduleId === activeModId)
        );

        // 1. Subtle background bands on lines with active breakpoints
        if (activeModBps && activeModBps.size > 0) {
            for (const bpLn of activeModBps) {
                if (isDebugInActiveMod && this.debugActiveLoc.line === bpLn) continue;
                const dispLn = mapFullToDisplay(bpLn);
                if (!dispLn) continue;
                const topPx = topPad + (dispLn - 1) * lineHeight;
                parts.push(`<div class="debug-breakpoint-line-band" style="top:${topPx}px;height:${lineHeight}px;"></div>`);
            }
        }

        // 2. Active Execution Line Band & Token Highlight Box (only when stepping, paused, at breakpoint, or animating)
        if (isDebugInActiveMod) {
            const dispLn = mapFullToDisplay(this.debugActiveLoc.line);
            if (dispLn) {
                const topPx = topPad + (dispLn - 1) * lineHeight;
                const bpCls = this.debugActiveLoc.isBreakpoint ? " is-breakpoint" : "";
                parts.push(`<div class="debug-active-line-band${bpCls}" style="top:${topPx}px;height:${lineHeight}px;"></div>`);

                if (typeof this.debugActiveLoc.col === "number") {
                    const col = Math.max(0, this.debugActiveLoc.col);
                    const endCol = typeof this.debugActiveLoc.endCol === "number"
                        ? Math.max(col + 1, this.debugActiveLoc.endCol)
                        : col + Math.max(1, (this.debugActiveLoc.token || "").length);
                    const widthCh = Math.max(1, endCol - col);
                    parts.push(
                        `<div class="debug-active-token-box${bpCls}" style="top:${topPx + 1}px;height:${lineHeight - 2}px;left:calc(10px + ${col}ch - 2px);width:calc(${widthCh}ch + 4px);"></div>`
                    );
                }

                const stepText = this.debugActiveLoc.step || this.debugActiveLoc.token || "";
                if (stepText) {
                    const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                    const prefix = this.debugActiveLoc.isBreakpoint ? "&#9679; BP: " : "&#9654; ";
                    parts.push(
                        `<div class="debug-active-step-pill" style="top:${topPx + 1}px;">${prefix}${esc(stepText)} (TOS: ${this.engine && this.engine.dStack.length > 0 ? this.engine.dStack[this.engine.dStack.length - 1] : "empty"})</div>`
                    );
                }
            }
        }

        // 3. Find-in-Source match boxes (visible even while find input holds focus)
        if (this.findBar && this.findBar.style.display !== "none" && Array.isArray(this.findMatches) && this.findMatches.length > 0) {
            const maxBoxes = Math.min(this.findMatches.length, 250);
            for (let i = 0; i < maxBoxes; i++) {
                const m = this.findMatches[i];
                if (m.moduleId && activeModId !== "__default__" && m.moduleId !== activeModId) continue;
                const dispLn = mapFullToDisplay(m.line);
                if (!dispLn) continue;
                const topPx = topPad + (dispLn - 1) * lineHeight;
                const isCur = (i === this.findMatchIndex) ? " is-current" : "";
                parts.push(
                    `<div class="find-match-box${isCur}" style="top:${topPx + 1}px;height:${lineHeight - 2}px;left:calc(${leftPad}px + ${m.col}ch);width:${m.len}ch;"></div>`
                );
            }
        }

        this.editorDebugOverlay.innerHTML = parts.length > 0
            ? `<div class="debug-overlay-canvas">${parts.join("")}</div>`
            : "";
        this.syncEditorScroll();
    }

    updateScopeGuides() {
        if (!this.editorScopeGuides) return;
        if (!this.currentProjection || !this.foldManager) {
            this.editorScopeGuides.innerHTML = "";
            return;
        }
        const opts = this.foldManager.options;
        if (opts.hoverSpanMode === "off") {
            this.editorScopeGuides.innerHTML = "";
            return;
        }

        const proj = this.currentProjection;
        const { lineHeight, topPad } = this.getEditorMetrics();
        const parts = [];

        const activeRange = this.activeSpanStartLine !== null
            ? proj.ranges.find(r => r.startLine === this.activeSpanStartLine && !proj.collapsedLines.has(r.startLine))
            : null;

        // 1. Hover Span Background Band
        if (activeRange && opts.highlightHoverSpan) {
            const startDisp = proj.fullLineToDisplayLine.get(activeRange.startLine);
            const endDisp = proj.fullLineToDisplayLine.get(activeRange.endLine);
            if (startDisp && endDisp && endDisp >= startDisp) {
                const topPx = topPad + (startDisp - 1) * lineHeight;
                const heightPx = (endDisp - startDisp + 1) * lineHeight;
                parts.push(`<div class="scope-span-band" style="top:${topPx}px;height:${heightPx}px;"></div>`);
            }
        }

        // 2. Structural Drop Lines
        const allowCodeDropLines = opts.dropLineLocation === "both" || opts.dropLineLocation === "code";
        const rangesToDraw = !allowCodeDropLines
            ? []
            : (opts.hoverSpanMode === "always"
                ? proj.ranges.filter(r => !proj.collapsedLines.has(r.startLine))
                : (activeRange ? [activeRange] : []));

        for (const r of rangesToDraw) {
            const startDisp = proj.fullLineToDisplayLine.get(r.startLine);
            const endDisp = proj.fullLineToDisplayLine.get(r.endLine);
            if (!startDisp || !endDisp || endDisp <= startDisp) continue;

            const topPx = topPad + (startDisp - 1) * lineHeight + (lineHeight * 0.5);
            const heightPx = (endDisp - startDisp) * lineHeight;
            const leftExpr = r.indentCols > 0
                ? `calc(10px + ${r.indentCols}ch - 3px)`
                : `6px`;
            const isActive = Boolean(activeRange && activeRange.startLine === r.startLine);
            const cls = [
                "scope-drop-line",
                `style-${opts.dropLineStyle}`,
                `color-${opts.dropLineColorMode}`,
                `type-${r.type}`,
                isActive ? "is-active" : ""
            ].filter(Boolean).join(" ");

            parts.push(`<div class="${cls}" data-range-start="${r.startLine}" style="top:${topPx}px;height:${heightPx}px;left:${leftExpr};"></div>`);
        }

        this.editorScopeGuides.innerHTML = parts.length > 0
            ? `<div class="scope-guides-canvas">${parts.join("")}</div>`
            : "";
        this.syncEditorScroll();
    }

    setActiveHoverSpan(startLine) {
        const nextVal = (startLine !== null && startLine !== undefined) ? startLine : null;
        if (this.activeSpanStartLine === nextVal) return;
        this.activeSpanStartLine = nextVal;
        const opts = this.foldManager ? this.foldManager.options : null;
        const needGutterUpdate = !opts || opts.highlightHoverSpan || opts.dropLineLocation === "both" || opts.dropLineLocation === "gutter";
        if (needGutterUpdate) {
            this.updateGutter();
        }
        this.updateScopeGuides();
    }

    handleEditorMouseMoveSpan(e) {
        if (!this.foldManager || !this.currentProjection || !this.editorTextarea) return;
        const mode = this.foldManager.options.hoverSpanMode;
        if (mode !== "hover" && mode !== "always") return;

        const { lineHeight, topPad } = this.getEditorMetrics();
        const rect = this.editorTextarea.getBoundingClientRect();
        const relY = e.clientY - rect.top + this.editorTextarea.scrollTop - topPad;
        const displayIdx = Math.floor(relY / lineHeight);
        if (displayIdx < 0 || displayIdx >= this.currentProjection.displayLineToFullLine.length) {
            this.setActiveHoverSpan(null);
            return;
        }
        const fullLine = this.currentProjection.displayLineToFullLine[displayIdx];
        const rng = this.foldManager.findInnermostRangeAtLine(fullLine, false);
        this.setActiveHoverSpan(rng ? rng.startLine : null);
    }

    updateCursorHoverSpan() {
        if (!this.foldManager || !this.currentProjection) return;
        if (this.foldManager.options.hoverSpanMode !== "cursor") return;
        const fullLine = this.getEditorLineNumber();
        const rng = this.foldManager.findInnermostRangeAtLine(fullLine, false);
        this.setActiveHoverSpan(rng ? rng.startLine : null);
    }

    updateFoldBadges() {
        if (!this.editorFoldBadges) return;
        if (!this.currentProjection || this.currentProjection.collapsedLines.size === 0) {
            this.editorFoldBadges.innerHTML = "";
            return;
        }
        const visLines = this.currentProjection.visibleLines;
        const win = this.getEditorViewportRange(visLines.length);
        const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        const rows = [];
        const { lineHeight, topPad } = this.getEditorMetrics();
        for (let idx = win.startIdx; idx < win.endIdx; idx++) {
            const v = visLines[idx];
            if (!v.isCollapsed) continue;
            const lineCount = v.range.endLine - v.range.startLine;
            const topPx = topPad + idx * lineHeight;
            rows.push(`<div class="fold-badge-row" style="top:${topPx}px;"><span class="fold-badge-ghost">${esc(v.text)}</span><span class="fold-placeholder-badge" data-fold-line="${v.fullLineNum}" title="Click to unfold (${lineCount} hidden lines) or hover to peek">${esc(v.placeholderText)}</span></div>`);
        }
        if (rows.length === 0) {
            this.editorFoldBadges.innerHTML = "";
            return;
        }
        let canvas = this.editorFoldBadges.firstElementChild;
        if (!canvas || !canvas.classList.contains("editor-fold-badges-canvas")) {
            canvas = document.createElement("div");
            canvas.className = "editor-fold-badges-canvas";
            this.editorFoldBadges.innerHTML = "";
            this.editorFoldBadges.appendChild(canvas);
        }
        canvas.innerHTML = rows.join("");
        const st = this.editorTextarea ? this.editorTextarea.scrollTop : 0;
        const sl = this.editorTextarea ? this.editorTextarea.scrollLeft : 0;
        canvas.style.transform = `translate3d(${-sl}px, ${-st}px, 0)`;
    }

    updateCursorStatus() {
        if (!this.editorTextarea || !this.statusCursor) return;
        const val = this.editorTextarea.value;
        const selStart = this.editorTextarea.selectionStart;
        let displayRow = 1;
        let lastNl = -1;
        for (let idx = val.indexOf("\n"); idx !== -1 && idx < selStart; idx = val.indexOf("\n", idx + 1)) {
            displayRow++;
            lastNl = idx;
        }
        const fullRow = (this.currentProjection && this.currentProjection.displayLineToFullLine[displayRow - 1])
            ? this.currentProjection.displayLineToFullLine[displayRow - 1]
            : displayRow;
        const col = selStart - lastNl;
        this.statusCursor.textContent = `Ln ${fullRow}, Col ${col}`;
    }

    highlightForthLines(src) {
        const lines = (src || "").split(/\r?\n/);

        if (!this._highlightLineCache) {
            this._highlightLineCache = new Map();
            this._highlightCacheSize = 0;
        } else if (this._highlightCacheSize > 10000) {
            this._highlightLineCache.clear();
            this._highlightCacheSize = 0;
        }

        let inBlockComment = false;
        let braceDepth = 0;
        let inAsm = false;

        return lines.map(line => {
            const stateId = (inBlockComment ? 1 : 0) | (inAsm ? 2 : 0) | (braceDepth << 2);
            let stateMap = this._highlightLineCache.get(stateId);
            if (stateMap) {
                const cached = stateMap.get(line);
                if (cached !== undefined) {
                    inBlockComment = cached.outBlockComment;
                    braceDepth = cached.outBraceDepth;
                    inAsm = cached.outAsm;
                    return cached.html;
                }
            }

            let i = 0;
            const len = line.length;
            let result = "";
            let isDef = false;

            while (i < len) {
                if (inBlockComment) {
                    const start = i;
                    while (i < len) {
                        const ch = line[i];
                        if (ch === "{") braceDepth++;
                        else if (ch === "}" && braceDepth > 0) braceDepth--;
                        else if (ch === ")" && braceDepth === 0) {
                            i++;
                            inBlockComment = false;
                            break;
                        }
                        i++;
                    }
                    result += `<span class="tok-comment">${escapeForthHtml(line.substring(start, i))}</span>`;
                    continue;
                }

                // Whitespace: batch contiguous runs and preserve verbatim
                if (isForthWs(line[i])) {
                    const wsStart = i;
                    i++;
                    while (i < len && isForthWs(line[i])) i++;
                    result += line.substring(wsStart, i);
                    continue;
                }

                // Inside ASM blocks, ; and // start line comments
                if (inAsm && (line[i] === ";" || (line[i] === "/" && i + 1 < len && line[i + 1] === "/"))) {
                    result += `<span class="tok-comment">${escapeForthHtml(line.substring(i))}</span>`;
                    break;
                }

                // Extract whitespace-delimited token
                const start = i;
                while (i < len && !isForthWs(line[i])) {
                    i++;
                }
                const token = line.substring(start, i);
                const upper = token.toUpperCase();
                const escaped = escapeForthHtml(token);

                // Block comment opener '('
                if (token === "(") {
                    inBlockComment = true;
                    braceDepth = 0;
                    result += `<span class="tok-comment">(`;
                    const cStart = i;
                    while (i < len) {
                        const ch = line[i];
                        if (ch === "{") braceDepth++;
                        else if (ch === "}" && braceDepth > 0) braceDepth--;
                        else if (ch === ")" && braceDepth === 0) {
                            i++;
                            inBlockComment = false;
                            break;
                        }
                        i++;
                    }
                    result += `${escapeForthHtml(line.substring(cStart, i))}</span>`;
                    continue;
                }

                // Line comment '\' (highlight #region / #endregion distinctly)
                if (!inAsm && token === "\\") {
                    const rest = line.substring(start);
                    const cls = /^\\\s+#(?:region|endregion)\b/i.test(rest) ? "tok-region" : "tok-comment";
                    result += `<span class="${cls}">${escapeForthHtml(rest)}</span>`;
                    break;
                }

                // String literals ." and ,"
                if (!inAsm && (upper === '."' || upper === ',"') && i < len && isForthWs(line[i])) {
                    const closeQuote = line.indexOf('"', i + 1);
                    if (closeQuote !== -1) {
                        const fullStr = line.substring(start, closeQuote + 1);
                        result += `<span class="tok-string">${escapeForthHtml(fullStr)}</span>`;
                        i = closeQuote + 1;
                        continue;
                    }
                }

                if (upper === "ASM:" || upper === ";ASM" || upper === "[ASM") {
                    inAsm = true;
                    result += `<span class="tok-asm">${escaped}</span>`;
                    if (upper === "ASM:") isDef = true;
                    continue;
                }
                if (inAsm) {
                    if (upper === "END-ASM" || upper === "ASM]") {
                        inAsm = false;
                        result += `<span class="tok-asm">${escaped}</span>`;
                    } else if (isDef) {
                        result += `<span class="tok-def">${escaped}</span>`;
                        isDef = false;
                    } else {
                        result += escaped;
                    }
                    continue;
                }

                if (token === ":") {
                    result += `<span class="tok-def">:</span>`;
                    isDef = true;
                } else if (isDef) {
                    result += `<span class="tok-def">${escaped}</span>`;
                    isDef = false;
                } else if (FORTH_HL_CONTROLS.has(upper)) {
                    result += `<span class="tok-control">${escaped}</span>`;
                } else if (FORTH_HL_ASM_WORDS.has(upper)) {
                    result += `<span class="tok-asm">${escaped}</span>`;
                } else if (FORTH_HL_HW_WORDS.has(upper)) {
                    result += `<span class="tok-hw">${escaped}</span>`;
                } else if (FORTH_HL_PRIMS.has(upper)) {
                    result += `<span class="tok-primitive">${escaped}</span>`;
                } else if (/^-?\d+$/.test(token) || /^\$[0-9A-Fa-f]+$/.test(token) || /^%[01]+$/.test(token)) {
                    result += `<span class="tok-literal">${escaped}</span>`;
                } else {
                    result += escaped;
                }
            }

            if (!stateMap) {
                stateMap = new Map();
                this._highlightLineCache.set(stateId, stateMap);
            }
            stateMap.set(line, {
                outBlockComment: inBlockComment,
                outBraceDepth: braceDepth,
                outAsm: inAsm,
                html: result
            });
            this._highlightCacheSize++;

            return result;
        });
    }

    highlightForth(src) {
        return this.highlightForthLines(src).join("\n");
    }

    toggleFoldAtLine(fullLineNum) {
        if (!this.foldManager) return;
        if (this.foldManager.toggleFold(fullLineNum)) {
            this.renderEditorProjection(false);
        }
    }

    foldAll() {
        if (!this.foldManager) return;
        this.foldManager.foldAll(true);
        this.renderEditorProjection(false);
        this.updateStatus("Folded all multi-line blocks.");
    }

    unfoldAll() {
        if (!this.foldManager) return;
        this.foldManager.unfoldAll(true);
        this.renderEditorProjection(false);
        this.updateStatus("Unfolded all blocks.");
    }

    foldToLevel(level) {
        if (!this.foldManager) return;
        this.foldManager.foldToLevel(level);
        this.renderEditorProjection(false);
        this.updateStatus(`Folded blocks to Level ${level}.`);
    }

    handleEditorClickUnfold() {
        if (!this.foldManager || !this.foldManager.options.unfoldOnClickOrSearch || !this.currentProjection) return;
        const fullLine = this.getEditorLineNumber();
        const range = this.currentProjection.rangeByStartLine.get(fullLine);
        if (range && this.currentProjection.collapsedLines.has(fullLine)) {
            this.foldManager.unfoldLine(fullLine);
            this.renderEditorProjection(false);
        }
    }

    revealLine(fullLineNum, colOffset = 0, selectLen = 0, focusEditor = true) {
        if (!this.editorTextarea) return;
        if (this.foldManager && this.foldManager.options.unfoldOnClickOrSearch) {
            this.foldManager.unfoldContainingLine(fullLineNum, true);
        }
        this.renderEditorProjection(false);

        const displayRow = (this.currentProjection && this.currentProjection.fullLineToDisplayLine.get(fullLineNum)) || fullLineNum;
        const displayLines = this.editorTextarea.value.split("\n");
        let charOffset = 0;
        for (let i = 0; i < Math.min(displayRow - 1, displayLines.length); i++) {
            charOffset += displayLines[i].length + 1;
        }
        const start = charOffset + Math.max(0, colOffset);
        const end = start + Math.max(0, selectLen);
        if (focusEditor) {
            this.editorTextarea.focus();
        }
        this.editorTextarea.setSelectionRange(start, end);

        const { lineHeight } = this.getEditorMetrics();
        const targetScrollTop = Math.max(0, (displayRow - 1) * lineHeight - (this.editorTextarea.clientHeight / 3));
        this.editorTextarea.scrollTop = targetScrollTop;
        this.syncEditorScroll();
        this.updateCursorStatus();
    }

    jumpToDefinitionAtCursor() {
        if (!this.editorTextarea) return;
        const pos = this.editorTextarea.selectionStart || 0;
        const val = this.editorTextarea.value;
        let s = pos;
        let e = pos;
        while (s > 0 && !/\s/.test(val[s - 1])) s--;
        while (e < val.length && !/\s/.test(val[e])) e++;
        const word = val.substring(s, e).trim().toUpperCase();
        if (!word) return;

        const fullLines = this.sourceCode.split(/\r?\n/);
        for (let i = 0; i < fullLines.length; i++) {
            const m = fullLines[i].match(/(?:^|\s)(?::|ASM:)\s+([^\s]+)/i);
            if (m && m[1].toUpperCase() === word) {
                this.revealLine(i + 1, m.index + m[0].indexOf(m[1]), m[1].length);
                this.updateStatus(`Jumped to definition of ${word} at line ${i + 1}.`);
                return;
            }
        }
        this.updateStatus(`Definition not found in source: ${word}`);
    }

    showPeekTooltip(fullLineNum, anchorEl) {
        if (!this.foldManager || !this.currentProjection) return;
        const range = this.currentProjection.rangeByStartLine.get(fullLineNum);
        if (!range) return;

        if (this.peekHideTimer) {
            clearTimeout(this.peekHideTimer);
            this.peekHideTimer = null;
        }
        if (!this.peekTooltip) {
            this.peekTooltip = document.createElement("div");
            this.peekTooltip.className = "fold-peek-tooltip";
            this.peekTooltip.addEventListener("mouseenter", () => {
                if (this.peekHideTimer) {
                    clearTimeout(this.peekHideTimer);
                    this.peekHideTimer = null;
                }
            });
            this.peekTooltip.addEventListener("mouseleave", () => this.scheduleHidePeekTooltip());
            document.body.appendChild(this.peekTooltip);
        }

        const fullLines = this.currentProjection.fullLines;
        const maxPreviewLines = 18;
        const totalHidden = range.endLine - range.startLine;
        const endPreviewLine = Math.min(range.endLine, range.startLine + maxPreviewLines);
        const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

        let rowsHtml = "";
        for (let ln = range.startLine; ln <= endPreviewLine; ln++) {
            const text = fullLines[ln - 1] !== undefined ? fullLines[ln - 1] : "";
            rowsHtml += `<div class="fold-peek-line"><span class="fold-peek-lineno">${ln}</span><span>${esc(text)}</span></div>`;
        }
        if (endPreviewLine < range.endLine) {
            rowsHtml += `<div class="fold-peek-more">... +${range.endLine - endPreviewLine} more lines</div>`;
        }

        this.peekTooltip.innerHTML = `
            <div class="fold-peek-header">
                <span>${esc(range.label)} (${range.type})</span>
                <span>Lines ${range.startLine}&ndash;${range.endLine} (${totalHidden} hidden)</span>
            </div>
            <div class="fold-peek-body">${rowsHtml}</div>
        `;

        const rect = anchorEl.getBoundingClientRect();
        const top = Math.min(window.innerHeight - 220, rect.bottom + 6);
        const left = Math.min(window.innerWidth - 420, Math.max(12, rect.left));
        this.peekTooltip.style.top = `${Math.max(12, top)}px`;
        this.peekTooltip.style.left = `${left}px`;
        this.peekTooltip.style.display = "flex";
    }

    scheduleHidePeekTooltip() {
        if (this.peekHideTimer) clearTimeout(this.peekHideTimer);
        this.peekHideTimer = setTimeout(() => {
            this.hidePeekTooltipImmediate();
        }, 120);
    }

    hidePeekTooltipImmediate() {
        if (this.peekHideTimer) {
            clearTimeout(this.peekHideTimer);
            this.peekHideTimer = null;
        }
        if (this.peekTooltip) {
            this.peekTooltip.style.display = "none";
        }
    }

    openFindBar() {
        if (this.activeTab !== "editor") this.switchTab("editor");
        if (!this.findBar || !this.findInput) return;
        this.findBar.style.display = "flex";
        this.findInput.focus();
        this.findInput.select();
        this.updateFindMatches(false);
    }

    closeFindBar() {
        if (!this.findBar) return;
        this.findBar.style.display = "none";
        this.updateDebugOverlay();
        if (this.editorTextarea) this.editorTextarea.focus();
    }

    updateFindMatches(jumpToFirst = false) {
        if (!this.findInput || !this.findStatus) return;
        const query = this.findInput.value;
        this.findMatches = [];
        this.findMatchIndex = -1;

        if (!query) {
            this.findStatus.textContent = "0 matches";
            this.updateDebugOverlay();
            return;
        }

        const activeMod = this.getActiveModule();
        if (activeMod) activeMod.content = this.sourceCode;

        const modules = (this.projectBundle && Array.isArray(this.projectBundle.modules) && this.projectBundle.modules.length > 0)
            ? this.projectBundle.modules
            : [{ id: null, name: this.currentSourceFile || "main.fth", content: this.sourceCode }];

        const qLower = query.toLowerCase();
        for (const mod of modules) {
            const fullLines = String(mod.content || "").split(/\r?\n/);
            for (let i = 0; i < fullLines.length; i++) {
                const lineLower = fullLines[i].toLowerCase();
                let idx = 0;
                while ((idx = lineLower.indexOf(qLower, idx)) !== -1) {
                    this.findMatches.push({
                        moduleId: mod.id,
                        moduleName: mod.name,
                        line: i + 1,
                        col: idx,
                        len: query.length
                    });
                    idx += Math.max(1, query.length);
                }
            }
        }

        if (this.findMatches.length === 0) {
            this.findStatus.textContent = "No matches";
            this.updateDebugOverlay();
            return;
        }

        if (jumpToFirst) {
            const activeId = activeMod ? activeMod.id : null;
            const activeIdx = activeId ? this.findMatches.findIndex(m => m.moduleId === activeId) : -1;
            this.revealFindMatch(activeIdx >= 0 ? activeIdx : 0);
        } else {
            this.findStatus.textContent = `${this.findMatches.length} matches`;
        }
    }

    revealFindMatch(index) {
        if (!this.findMatches || index < 0 || index >= this.findMatches.length) return;
        this.findMatchIndex = index;
        const m = this.findMatches[index];
        const activeMod = this.getActiveModule();
        if (m.moduleId && (!activeMod || activeMod.id !== m.moduleId)) {
            this.selectModule(m.moduleId, true);
        }
        if (this.findStatus) {
            const multiModule = this.projectBundle && Array.isArray(this.projectBundle.modules) && this.projectBundle.modules.length > 1;
            const modSuffix = multiModule && m.moduleName ? ` (${m.moduleName})` : "";
            this.findStatus.textContent = `${this.findMatchIndex + 1} of ${this.findMatches.length}${modSuffix}`;
        }
        this.revealLine(m.line, m.col, m.len, false);
    }

    stepFindMatch(delta) {
        if (!this.findMatches || this.findMatches.length === 0) {
            this.updateFindMatches(true);
            return;
        }
        const nextIdx = (this.findMatchIndex + delta + this.findMatches.length) % this.findMatches.length;
        this.revealFindMatch(nextIdx);
    }

    openOptionsModal(initialTab = "organiser") {
        if (!this.foldManager) return;
        const opts = this.foldManager.options;
        const orgOpts = this.organiserOptions || this.getDefaultOrganiserOptions();
        const currentSpeed = (this.engine && this.engine.speedMode) || orgOpts.speedMode || "datapak";
        const html = `
            <div class="options-tabs">
                <button type="button" class="options-tab-btn ${initialTab === 'organiser' ? 'active' : ''}" data-opt-tab="organiser">Virtual Organiser</button>
                <button type="button" class="options-tab-btn ${initialTab === 'folding' ? 'active' : ''}" data-opt-tab="folding">Code Folding</button>
                <button type="button" class="options-tab-btn ${initialTab === 'guides' ? 'active' : ''}" data-opt-tab="guides">Hover Spans &amp; Guides</button>
                <button type="button" class="options-tab-btn ${initialTab === 'general' ? 'active' : ''}" data-opt-tab="general">Editor &amp; Dialect</button>
            </div>

            <div class="options-tab-panel ${initialTab === 'folding' ? 'active' : ''}" data-opt-panel="folding">
                <p class="options-section-desc">Configure code folding behaviour for the Org-Forth source editor.</p>

                <div class="options-row">
                    <label class="options-checkbox-label">
                        <input type="checkbox" id="opt-fold-by-default" ${opts.foldByDefault ? "checked" : ""}>
                        <span>
                            <strong>Fold by default</strong>
                            <span class="options-hint">Collapse all foldable blocks automatically when a file or template loads.</span>
                        </span>
                    </label>
                </div>

                <div class="options-row form-group">
                    <label for="opt-fold-strategy">Folding strategy:</label>
                    <select id="opt-fold-strategy" class="form-control">
                        <option value="syntax" ${opts.strategy === "syntax" ? "selected" : ""}>Syntax-based folding (strict Org-Forth stack scanner)</option>
                        <option value="indentation" ${opts.strategy === "indentation" ? "selected" : ""}>Indentation-based folding (tabs &amp; leading spaces)</option>
                    </select>
                </div>

                <div class="options-row">
                    <label class="options-checkbox-label">
                        <input type="checkbox" id="opt-fold-persist" ${opts.persistFoldState ? "checked" : ""}>
                        <span>
                            <strong>Fold state persistence</strong>
                            <span class="options-hint">Save and restore collapsed line states per file across sessions.</span>
                        </span>
                    </label>
                </div>

                <div class="options-row form-group">
                    <label for="opt-fold-gutter">Gutter icon visibility:</label>
                    <select id="opt-fold-gutter" class="form-control">
                        <option value="always" ${opts.gutterVisibility === "always" ? "selected" : ""}>Always visible</option>
                        <option value="hover" ${opts.gutterVisibility === "hover" ? "selected" : ""}>Show on hover</option>
                    </select>
                </div>

                <div class="options-row form-group">
                    <label>Placeholder summaries:</label>
                    <div class="options-inline-grid">
                        <select id="opt-fold-placeholder-style" class="form-control">
                            <option value="summary" ${opts.placeholderStyle === "summary" ? "selected" : ""}>Trimmed single-line code summary</option>
                            <option value="label" ${opts.placeholderStyle === "label" ? "selected" : ""}>Block / #region label</option>
                            <option value="ellipsis" ${opts.placeholderStyle === "ellipsis" ? "selected" : ""}>Ellipsis (...)</option>
                        </select>
                        <input type="number" id="opt-fold-placeholder-limit" class="form-control" min="8" max="200" value="${opts.placeholderMaxChars}" title="Max placeholder character length">
                    </div>
                </div>

                <div class="options-row">
                    <label class="options-checkbox-label">
                        <input type="checkbox" id="opt-fold-unfold-interaction" ${opts.unfoldOnClickOrSearch ? "checked" : ""}>
                        <span>
                            <strong>Unfold on click or search</strong>
                            <span class="options-hint">Auto-expand collapsed blocks when clicking inside, jumping to a definition (F12), or matching a text search (Ctrl+F).</span>
                        </span>
                    </label>
                </div>

                <div style="margin-top: 8px;">
                    <button type="button" class="modal-btn" id="opt-fold-reset-btn">Reset Defaults</button>
                </div>
            </div>

            <div class="options-tab-panel ${initialTab === 'guides' ? 'active' : ''}" data-opt-panel="guides">
                <p class="options-section-desc">Configure interactive hover spans and structural drop lines connecting block openers and closers.</p>

                <div class="options-row form-group">
                    <label for="opt-hover-span-mode">Interactive span &amp; drop line trigger:</label>
                    <select id="opt-hover-span-mode" class="form-control">
                        <option value="hover" ${opts.hoverSpanMode === "hover" ? "selected" : ""}>On hover (gutter icons, drop rails, or block lines)</option>
                        <option value="always" ${opts.hoverSpanMode === "always" ? "selected" : ""}>Always visible (intensify active block on hover)</option>
                        <option value="cursor" ${opts.hoverSpanMode === "cursor" ? "selected" : ""}>Follow editor cursor &amp; gutter hover</option>
                        <option value="off" ${opts.hoverSpanMode === "off" ? "selected" : ""}>Disabled</option>
                    </select>
                </div>

                <div class="options-row form-group">
                    <label for="opt-drop-line-location">Drop line display:</label>
                    <select id="opt-drop-line-location" class="form-control">
                        <option value="both" ${opts.dropLineLocation === "both" ? "selected" : ""}>Both (in gutter &amp; against code)</option>
                        <option value="gutter" ${opts.dropLineLocation === "gutter" ? "selected" : ""}>In the gutter</option>
                        <option value="code" ${opts.dropLineLocation === "code" ? "selected" : ""}>Against the code</option>
                    </select>
                </div>

                <div class="options-row form-group">
                    <label for="opt-drop-line-style">Structural drop line style:</label>
                    <select id="opt-drop-line-style" class="form-control">
                        <option value="solid" ${opts.dropLineStyle === "solid" ? "selected" : ""}>Solid vertical rail</option>
                        <option value="dashed" ${opts.dropLineStyle === "dashed" ? "selected" : ""}>Dashed vertical rail</option>
                        <option value="dotted" ${opts.dropLineStyle === "dotted" ? "selected" : ""}>Dotted vertical rail</option>
                        <option value="bracket" ${opts.dropLineStyle === "bracket" ? "selected" : ""}>Bracket scope rail (top &amp; bottom caps)</option>
                    </select>
                </div>

                <div class="options-row form-group">
                    <label for="opt-drop-line-color">Drop line color scheme:</label>
                    <select id="opt-drop-line-color" class="form-control">
                        <option value="block-type" ${opts.dropLineColorMode === "block-type" ? "selected" : ""}>Color-coded by Org-Forth block type</option>
                        <option value="accent" ${opts.dropLineColorMode === "accent" ? "selected" : ""}>Theme accent color</option>
                        <option value="subtle" ${opts.dropLineColorMode === "subtle" ? "selected" : ""}>Subtle neutral gray</option>
                    </select>
                </div>

                <div class="options-row">
                    <label class="options-checkbox-label">
                        <input type="checkbox" id="opt-highlight-hover-span" ${opts.highlightHoverSpan ? "checked" : ""}>
                        <span>
                            <strong>Highlight active block span</strong>
                            <span class="options-hint">Tint the full line span (startLine..endLine) in the gutter and code area when hovering or active.</span>
                        </span>
                    </label>
                </div>

                <div class="options-row">
                    <label class="options-checkbox-label">
                        <input type="checkbox" id="opt-click-dropline-fold" ${opts.clickDropLineToFold ? "checked" : ""}>
                        <span>
                            <strong>Click gutter drop line to fold</strong>
                            <span class="options-hint">Clicking a block's vertical drop line segment in the gutter collapses that block.</span>
                        </span>
                    </label>
                </div>
            </div>

            <div class="options-tab-panel ${initialTab === 'general' ? 'active' : ''}" data-opt-panel="general">
                <p class="options-section-desc">Active IDE &amp; FORTH-79-style dialect configuration for Psion ${this.getTargetProfile().displayName}.</p>
                <div class="options-row form-group">
                    <label for="opt-editor-theme">IDE Theme:</label>
                    <select id="opt-editor-theme" class="form-control">
                        <option value="dark" ${this.theme === "dark" ? "selected" : ""}>Dark</option>
                        <option value="light" ${this.theme === "light" ? "selected" : ""}>Light</option>
                        <option value="antigravity" ${this.theme === "antigravity" ? "selected" : ""}>Antigravity</option>
                    </select>
                </div>
                <div style="font-size: 12px; color: var(--editor-gutter-text); line-height: 1.6;">
                    <div><strong>Verified Org-Forth Block Words:</strong> <code>: ... ;</code>, <code>IF ... ELSE ... THEN</code>, <code>BEGIN ... AGAIN / UNTIL / WHILE ... REPEAT</code>, <code>DO ... LOOP / +LOOP</code>, <code>ASM: ... END-ASM</code>, <code>;ASM ... END-ASM</code>, <code>[ASM ... ASM]</code>.</div>
                    <div style="margin-top: 6px;"><strong>Strings &amp; Comments:</strong> <code>." ... "</code>, <code>," ... "</code>, <code>( { ... } )</code>, <code>\\ #region ... \\ #endregion</code>.</div>
                </div>
            </div>

            <div class="options-tab-panel ${initialTab === 'organiser' ? 'active' : ''}" data-opt-panel="organiser">
                <p class="options-section-desc">Configure target Psion Organiser model, compiler architecture, and Virtual Organiser display.</p>

                <div class="options-row form-group">
                    <label for="opt-organiser-target-model">Target Device &amp; Model:</label>
                    <select id="opt-organiser-target-model" class="form-control">
                        <option value="organiser1" ${orgOpts.targetModel === "organiser1" ? "selected" : ""}>Organiser I (HD6301, 16&times;1 LCD, .op1)</option>
                        <option value="cm" ${orgOpts.targetModel === "cm" ? "selected" : ""}>Organiser II CM (8KB RAM, 16&times;2 LCD, .opk)</option>
                        <option value="xp" ${orgOpts.targetModel === "xp" ? "selected" : ""}>Organiser II XP (16KB RAM, 16&times;2 LCD, .opk)</option>
                        <option value="xp32" ${orgOpts.targetModel === "xp32" ? "selected" : ""}>Organiser II XP / LA (32KB RAM, 16&times;2 LCD, .opk)</option>
                        <option value="lz" ${orgOpts.targetModel === "lz" ? "selected" : ""}>Organiser II LZ (32KB RAM, 20&times;4 LCD, .opk)</option>
                        <option value="lz64" ${orgOpts.targetModel === "lz64" ? "selected" : ""}>Organiser II LZ64 (64KB RAM, 20&times;4 LCD, .opk)</option>
                        <option value="pos" ${orgOpts.targetModel === "pos" ? "selected" : ""}>Organiser II POS (200/350, 16&times;2 LCD, .opk)</option>
                        <option value="pos432" ${orgOpts.targetModel === "pos432" ? "selected" : ""}>Organiser II POS 432 (32KB RAM, 20&times;4 LCD, .opk)</option>
                        <option value="pos464" ${orgOpts.targetModel === "pos464" ? "selected" : ""}>Organiser II POS 464 (64KB RAM, 20&times;4 LCD, .opk)</option>
                    </select>
                </div>

                <div class="options-row form-group" id="opt-org2-exec-group" style="${orgOpts.targetModel === 'organiser1' ? 'opacity: 0.55;' : ''}">
                    <label for="opt-organiser-exec-mode">Organiser II Execution Mode:</label>
                    <select id="opt-organiser-exec-mode" class="form-control">
                        <option value="streaming" ${orgOpts.execMode !== "ram" ? "selected" : ""}>In-Situ Pack Streaming (B. Default — OS PK$READ 32B Cache)</option>
                        <option value="ram" ${orgOpts.execMode === "ram" ? "selected" : ""}>RAM-Resident (A. Compact Packs — Embedded in DV$BOOT Cell)</option>
                    </select>
                </div>

                <div class="options-row form-group" id="opt-org2-acmenu-group" style="${orgOpts.targetModel === 'organiser1' ? 'opacity: 0.55;' : ''}">
                    <label>Organiser II Bootloader (ACMENU.BIN) Defaults:</label>
                    <div class="options-inline-grid">
                        <input type="text" id="opt-organiser-acmenu-name" class="form-control" maxlength="8" value="${orgOpts.acmenuName || 'FORTH'}" placeholder="Menu Name (e.g. FORTH)" title="Default top-level menu item name">
                        <input type="number" id="opt-organiser-acmenu-pos" class="form-control" min="0" max="15" value="${orgOpts.acmenuPos !== undefined ? orgOpts.acmenuPos : 1}" title="Top-level menu position (1 = after FIND)">
                    </div>
                    <div style="margin-top: 6px;">
                        <button type="button" class="modal-btn" id="opt-insert-acmenu-asm-btn" title="Insert ACMENU.BIN HD6303 assembly template into editor">Insert ACMENU.BIN Assembly Template</button>
                    </div>
                </div>

                <div class="options-row form-group">
                    <label for="opt-organiser-view-mode">Virtual Organiser view mode:</label>
                    <select id="opt-organiser-view-mode" class="form-control">
                        <option value="tab" ${this.organiserViewMode === "tab" ? "selected" : ""}>In-Tab Mode (Docked in ${this.getTargetProfile().previewTabLabel} tab)</option>
                        <option value="floating" ${this.organiserViewMode === "floating" ? "selected" : ""}>Floating Mode (Draggable floating window over workspace)</option>
                    </select>
                </div>

                <div class="options-row form-group">
                    <label for="opt-organiser-speed">Simulation clock rate:</label>
                    <select id="opt-organiser-speed" class="form-control">
                        <option value="datapak" ${currentSpeed === "datapak" ? "selected" : ""}>Datapak (~1.8 kHz authentic in-situ speed)</option>
                        <option value="ram" ${currentSpeed === "ram" ? "selected" : ""}>RAM (~9 kHz fast internal execution)</option>
                        <option value="debug" ${currentSpeed === "debug" ? "selected" : ""}>Slow Mo (20 Hz visual word stepping)</option>
                        <option value="max" ${currentSpeed === "max" ? "selected" : ""}>Max / Instant</option>
                    </select>
                </div>

                <div class="options-row">
                    <label class="options-checkbox-label">
                        <input type="checkbox" id="opt-organiser-persist-pos" ${orgOpts.persistPosition ? "checked" : ""}>
                        <span>
                            <strong>Remember floating window position</strong>
                            <span class="options-hint">Save and restore the floating Virtual Organiser coordinates across sessions.</span>
                        </span>
                    </label>
                </div>

                <div class="options-row">
                    <label class="options-checkbox-label">
                        <input type="checkbox" id="opt-organiser-autoshow-run" ${orgOpts.autoShowOnRun ? "checked" : ""}>
                        <span>
                            <strong>Auto-open floating Organiser on Run</strong>
                            <span class="options-hint">Automatically display and restore the floating Virtual Organiser when running Forth code in Floating Mode.</span>
                        </span>
                    </label>
                </div>

                <div style="margin-top: 8px; display: flex; gap: 8px;">
                    <button type="button" class="modal-btn" id="opt-organiser-reset-pos-btn">Reset Floating Position</button>
                    <button type="button" class="modal-btn" id="opt-organiser-reset-btn">Reset Defaults</button>
                </div>
            </div>
        `;

        this.showModal("Options", html, () => {
            const nextOpts = {
                foldByDefault: document.getElementById("opt-fold-by-default").checked,
                strategy: document.getElementById("opt-fold-strategy").value,
                persistFoldState: document.getElementById("opt-fold-persist").checked,
                gutterVisibility: document.getElementById("opt-fold-gutter").value,
                placeholderStyle: document.getElementById("opt-fold-placeholder-style").value,
                placeholderMaxChars: parseInt(document.getElementById("opt-fold-placeholder-limit").value, 10),
                unfoldOnClickOrSearch: document.getElementById("opt-fold-unfold-interaction").checked,
                hoverSpanMode: document.getElementById("opt-hover-span-mode").value,
                dropLineLocation: document.getElementById("opt-drop-line-location").value,
                dropLineStyle: document.getElementById("opt-drop-line-style").value,
                dropLineColorMode: document.getElementById("opt-drop-line-color").value,
                highlightHoverSpan: document.getElementById("opt-highlight-hover-span").checked,
                clickDropLineToFold: document.getElementById("opt-click-dropline-fold").checked
            };
            this.foldManager.saveOptions(nextOpts);
            if (nextOpts.hoverSpanMode === "cursor") {
                this.updateCursorHoverSpan();
            } else if (nextOpts.hoverSpanMode === "off") {
                this.activeSpanStartLine = null;
            }
            const selectedTheme = document.getElementById("opt-editor-theme").value;
            if (selectedTheme && selectedTheme !== this.theme) {
                this.applyTheme(selectedTheme);
            }

            const selectedTargetModel = document.getElementById("opt-organiser-target-model").value;
            const selectedExecMode = document.getElementById("opt-organiser-exec-mode").value;
            const selectedAcmenuName = (document.getElementById("opt-organiser-acmenu-name").value || "FORTH").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "FORTH";
            const selectedAcmenuPos = Math.max(0, Math.min(15, parseInt(document.getElementById("opt-organiser-acmenu-pos").value, 10) || 1));
            const selectedViewMode = document.getElementById("opt-organiser-view-mode").value;
            const selectedSpeed = document.getElementById("opt-organiser-speed").value;
            const persistPos = document.getElementById("opt-organiser-persist-pos").checked;
            const autoShowRun = document.getElementById("opt-organiser-autoshow-run").checked;

            const prevTargetModel = (this.organiserOptions && this.organiserOptions.targetModel) || "organiser1";
            const prevExecMode = (this.organiserOptions && this.organiserOptions.execMode) || "streaming";
            const prevAcmenuName = (this.organiserOptions && this.organiserOptions.acmenuName) || "FORTH";
            const prevAcmenuPos = (this.organiserOptions && this.organiserOptions.acmenuPos !== undefined) ? this.organiserOptions.acmenuPos : 1;

            this.saveOrganiserOptions({
                targetModel: selectedTargetModel,
                execMode: selectedExecMode === "ram" ? "ram" : "streaming",
                acmenuName: selectedAcmenuName,
                acmenuPos: selectedAcmenuPos,
                viewMode: selectedViewMode === "floating" ? "floating" : "tab",
                speedMode: selectedSpeed,
                persistPosition: persistPos,
                autoShowOnRun: autoShowRun
            });
            if (this.simRunner && typeof this.simRunner.setTargetModel === "function") {
                this.simRunner.setTargetModel(selectedTargetModel);
            } else if (this.engine && typeof this.engine.setTargetModel === "function") {
                this.engine.setTargetModel(selectedTargetModel);
            }
            if (this.engine && selectedSpeed) {
                this.engine.setSpeed(selectedSpeed);
            }
            if (this.simRunner) {
                this.simRunner.syncSpeedSelect();
            }
            this.syncTargetModelUI();
            this.applyOrganiserViewMode(this.organiserViewMode, false);

            const buildSettingsChanged = (
                selectedTargetModel !== prevTargetModel ||
                (selectedExecMode === "ram" ? "ram" : "streaming") !== prevExecMode ||
                selectedAcmenuName !== prevAcmenuName ||
                selectedAcmenuPos !== prevAcmenuPos
            );
            if (buildSettingsChanged) {
                this.compileSource(false);
            }

            this.renderEditorProjection(false);
            this.updateStatus(buildSettingsChanged
                ? `Options saved. Recompiled pack for ${this.getTargetProfile(selectedTargetModel).displayName} (.${this.getTargetProfile(selectedTargetModel).packExt}).`
                : "Options saved.");
        }, "620px");

        const modal = document.querySelector(".modal-overlay:last-child");
        if (modal) {
            modal.querySelectorAll(".options-tab-btn").forEach(btn => {
                btn.addEventListener("click", () => {
                    const target = btn.getAttribute("data-opt-tab");
                    modal.querySelectorAll(".options-tab-btn").forEach(b => b.classList.toggle("active", b === btn));
                    modal.querySelectorAll(".options-tab-panel").forEach(p => {
                        p.classList.toggle("active", p.getAttribute("data-opt-panel") === target);
                    });
                });
            });

            const resetBtn = modal.querySelector("#opt-fold-reset-btn");
            if (resetBtn) {
                resetBtn.addEventListener("click", () => {
                    const defs = this.foldManager.getDefaultOptions();
                    modal.querySelector("#opt-fold-by-default").checked = defs.foldByDefault;
                    modal.querySelector("#opt-fold-strategy").value = defs.strategy;
                    modal.querySelector("#opt-fold-persist").checked = defs.persistFoldState;
                    modal.querySelector("#opt-fold-gutter").value = defs.gutterVisibility;
                    modal.querySelector("#opt-fold-placeholder-style").value = defs.placeholderStyle;
                    modal.querySelector("#opt-fold-placeholder-limit").value = defs.placeholderMaxChars;
                    modal.querySelector("#opt-fold-unfold-interaction").checked = defs.unfoldOnClickOrSearch;
                    modal.querySelector("#opt-hover-span-mode").value = defs.hoverSpanMode;
                    modal.querySelector("#opt-drop-line-location").value = defs.dropLineLocation;
                    modal.querySelector("#opt-drop-line-style").value = defs.dropLineStyle;
                    modal.querySelector("#opt-drop-line-color").value = defs.dropLineColorMode;
                    modal.querySelector("#opt-highlight-hover-span").checked = defs.highlightHoverSpan;
                    modal.querySelector("#opt-click-dropline-fold").checked = defs.clickDropLineToFold;
                });
            }

            const resetPosBtn = modal.querySelector("#opt-organiser-reset-pos-btn");
            if (resetPosBtn) {
                resetPosBtn.addEventListener("click", () => {
                    this.resetFloatingOrganiserPosition();
                    this.updateStatus("Floating Virtual Organiser position reset to default.");
                });
            }

            const targetSel = modal.querySelector("#opt-organiser-target-model");
            if (targetSel) {
                targetSel.addEventListener("change", () => {
                    const isOrg1 = targetSel.value === "organiser1";
                    const eg = modal.querySelector("#opt-org2-exec-group");
                    const ag = modal.querySelector("#opt-org2-acmenu-group");
                    if (eg) eg.style.opacity = isOrg1 ? "0.55" : "1";
                    if (ag) ag.style.opacity = isOrg1 ? "0.55" : "1";
                });
            }

            const insertAcmenuBtn = modal.querySelector("#opt-insert-acmenu-asm-btn");
            if (insertAcmenuBtn) {
                insertAcmenuBtn.addEventListener("click", () => {
                    if (typeof ForthCompilerOrg2 !== "undefined") {
                        const nm = (modal.querySelector("#opt-organiser-acmenu-name")?.value || "FORTH").trim();
                        const pos = parseInt(modal.querySelector("#opt-organiser-acmenu-pos")?.value || "1", 10);
                        const tpl = ForthCompilerOrg2.getAcmenuAsmTemplate(nm, pos);
                        this.sourceCode = tpl + "\n\n" + (this.sourceCode || "");
                        this.saveSourceCode();
                        if (this.foldManager) {
                            this.foldManager.onFileLoaded(this.currentSourceFile, this.sourceCode);
                        }
                        this.renderEditorProjection(true);
                        this.updateStatus("Inserted ACMENU.BIN HD6303 assembly template into editor.");
                    }
                });
            }

            const resetOrgBtn = modal.querySelector("#opt-organiser-reset-btn");
            if (resetOrgBtn) {
                resetOrgBtn.addEventListener("click", () => {
                    const orgDefs = this.getDefaultOrganiserOptions();
                    modal.querySelector("#opt-organiser-target-model").value = orgDefs.targetModel;
                    modal.querySelector("#opt-organiser-exec-mode").value = orgDefs.execMode;
                    modal.querySelector("#opt-organiser-acmenu-name").value = orgDefs.acmenuName;
                    modal.querySelector("#opt-organiser-acmenu-pos").value = orgDefs.acmenuPos;
                    modal.querySelector("#opt-organiser-view-mode").value = orgDefs.viewMode;
                    modal.querySelector("#opt-organiser-speed").value = orgDefs.speedMode;
                    modal.querySelector("#opt-organiser-persist-pos").checked = orgDefs.persistPosition;
                    modal.querySelector("#opt-organiser-autoshow-run").checked = orgDefs.autoShowOnRun;
                    this.resetFloatingOrganiserPosition();
                });
            }
        }
    }

    preprocessSourceForActiveTarget(source, warningsOut = null) {
        const orgOpts = this.organiserOptions || this.getDefaultOrganiserOptions();
        const targetModel = (orgOpts.targetModel || "organiser1").toLowerCase();
        const execMode = orgOpts.execMode || "streaming";
        if (typeof window !== "undefined" && window.OrgForthPreprocessor && typeof window.OrgForthPreprocessor.preprocessForthSource === "function") {
            const pp = window.OrgForthPreprocessor.preprocessForthSource(source, { targetModel, execMode });
            if (Array.isArray(warningsOut) && pp.warnings && pp.warnings.length > 0) {
                warningsOut.push(...pp.warnings);
            }
            return pp.source;
        }
        return source;
    }

    compileSource(notify = true) {
        this.saveSourceCode();
        this.savePackType();
        try {
            const orgOpts = this.organiserOptions || this.getDefaultOrganiserOptions();
            const targetModel = (orgOpts.targetModel || "organiser1").toLowerCase();
            const isOrg2 = targetModel !== "organiser1" && this.compilerOrg2;
            const bundle = this.getCombinedSourceBundle();
            const rawBuildSource = bundle.combinedSource;
            if (!rawBuildSource || !rawBuildSource.trim()) {
                this.updateStatus("No enabled source modules to compile.", true);
                return;
            }
            const ppWarnings = [];
            const buildSource = this.preprocessSourceForActiveTarget(rawBuildSource, ppWarnings);
            if (ppWarnings.length > 0 && this.replConsole) {
                ppWarnings.forEach(w => this.replConsole.log(`[WARN] ${w}\n`));
            }

            let result;
            if (isOrg2) {
                result = this.compilerOrg2.compile(buildSource, {
                    targetModel,
                    execMode: orgOpts.execMode || "streaming",
                    menuName: orgOpts.acmenuName || "FORTH",
                    menuPos: orgOpts.acmenuPos !== undefined ? orgOpts.acmenuPos : 1,
                    capacity: this.pack.capacity,
                    _preprocessed: true
                });
                this.pack.loadBytes(result.binary, this.pack.name, this.pack.capacity >= 32768 ? "paged" : "linear");
                this.pack.targetDevice = "organiser2";
                this.pack.customRegions = result.regions || null;
                this.pack.eopOffset = (result.stats && result.stats.eopOffset) ? result.stats.eopOffset : null;
            } else {
                result = this.compiler.compile(buildSource, {
                    capacity: this.pack.capacity,
                    pagingMode: this.pack.pagingMode,
                    title: this.getCleanPackTitle(this.pack.name),
                    isBootable: true,
                    targetModel,
                    execMode: orgOpts.execMode || "streaming",
                    _preprocessed: true
                });
                this.pack.loadBytes(result.binary, this.pack.name, this.pack.pagingMode);
                this.pack.targetDevice = "organiser1";
                this.pack.customRegions = null;
                this.pack.eopOffset = null;
                this.pack.tokenThreadMeta = {
                    primitiveMap: this.compiler.lastPrimitiveMap || null,
                    wordThreadAddrs: this.compiler.lastWordThreadAddrs || null,
                    threadEnd: result && result.stats ? result.stats.used : null
                };
            }
            this.updatePackStatus();

            let extraMsg = "";
            if (isOrg2) {
                extraMsg = ` [Org II ${targetModel.toUpperCase()} | ${result.execMode === 'ram' ? 'RAM-Resident' : 'In-Situ Streaming'} | ExecCS: $${result.stats.execCS.toString(16).toUpperCase().padStart(4, '0')} | JT: ${result.stats.jtCount}]`;
            } else {
                const bootVer = this.pack.verifyBootloader ? this.pack.verifyBootloader() : null;
                const bootMsg = (bootVer && bootVer.isRecognized)
                    ? ` [Bootloader: ${bootVer.badge} - CRC16: ${bootVer.checksums.crc16}]`
                    : "";

                const engVer = this.pack.verifyForthEngine ? this.pack.verifyForthEngine() : null;
                const engMsg = (engVer && engVer.hasEngine)
                    ? ` [Engine: ${engVer.badge} - CRC16: ${engVer.checksums.crc16}]`
                    : "";
                extraMsg = bootMsg + engMsg;
            }

            if (this.memoryMapView) {
                this.memoryMapView.render();
                this.memoryMapView.updateAllFloatingWindows();
            }
            if (this.replConsole) {
                this.replConsole.log(`\n[Build] Compiled to ${this.pack.name} (${this.pack.capacity / 1024}KB Data pack): ${result.stats.used} bytes used.${extraMsg}\n`);
            }

            if (notify) this.updateStatus(`Build succeeded: ${result.stats.used} bytes programmed (${result.stats.percentUsed}% of ${this.pack.capacity / 1024}KB).${isOrg2 ? ` [Org II ${targetModel.toUpperCase()}]` : ""}`);
        } catch (err) {
            if (this.pack) {
                this.pack.customRegions = null;
                this.pack.eopOffset = null;
            }
            this.updateStatus(`Compilation Error: ${err.message}`, true);
            if (this.replConsole) this.replConsole.log(`\n[Build Error] ${err.message}\n`);
        }
    }

    toggleBreakpointAtLine(fullLineNum, targetModuleId = null) {
        if (!this.engine) return;
        const ln = parseInt(fullLineNum, 10);
        if (isNaN(ln) || ln < 1) return;
        const activeMod = this.getActiveModule();
        const modId = targetModuleId || (activeMod ? activeMod.id : "__default__");
        let set = this.moduleBreakpoints.get(modId);
        if (!set) {
            set = new Set();
            this.moduleBreakpoints.set(modId, set);
        }
        let added = false;
        if (set.has(ln)) {
            set.delete(ln);
            if (set.size === 0) this.moduleBreakpoints.delete(modId);
        } else {
            set.add(ln);
            added = true;
        }
        this.syncEngineBreakpoints();
        this.updateGutter();
        this.updateDebugOverlay();
        this.updateDebugBarUI();
        this.renderDebugInspector();
        const targetMod = (this.projectBundle && this.projectBundle.modules)
            ? this.projectBundle.modules.find(m => m.id === modId)
            : null;
        const modLabel = targetMod ? `${targetMod.name} ` : "";
        this.updateStatus(added ? `Breakpoint set at ${modLabel}line ${ln}.` : `Breakpoint removed at ${modLabel}line ${ln}.`);
    }

    clearAllBreakpoints() {
        if (!this.engine) return;
        if (this.moduleBreakpoints) this.moduleBreakpoints.clear();
        this.engine.clearBreakpoints();
        this.updateGutter();
        this.updateDebugOverlay();
        this.updateDebugBarUI();
        this.renderDebugInspector();
        this.updateStatus("Cleared all breakpoints.");
    }

    scrollEditorToLineSmooth(fullLineNum) {
        if (!this.editorTextarea || !fullLineNum) return;
        if (this.foldManager && this.currentProjection && this.currentProjection.hiddenLines.has(fullLineNum)) {
            this.foldManager.unfoldContainingLine(fullLineNum, true);
            this.renderEditorProjection(false);
        }
        const displayRow = (this.currentProjection && this.currentProjection.fullLineToDisplayLine.get(fullLineNum)) || fullLineNum;
        const { lineHeight, topPad } = this.getEditorMetrics();
        const rowTop = topPad + (displayRow - 1) * lineHeight;
        const rowBottom = rowTop + lineHeight;
        const viewTop = this.editorTextarea.scrollTop;
        const viewH = this.editorTextarea.clientHeight || 300;
        const margin = lineHeight * 2;

        if (rowTop < viewTop + margin || rowBottom > viewTop + viewH - margin) {
            this.editorTextarea.scrollTop = Math.max(0, rowTop - Math.floor(viewH * 0.35));
            this.syncEditorScroll();
        }
    }

    setDebugStatusPill(text, state = "idle") {
        const txtEl = document.getElementById("dbg-status-text");
        const dotEl = document.getElementById("dbg-status-dot");
        if (txtEl) {
            txtEl.textContent = text;
            txtEl.title = text;
        }
        if (dotEl) {
            dotEl.className = "dbg-status-dot" + (state && state !== "idle" ? ` state-${state}` : "");
        }
    }

    updateDebugBarUI() {
        const bpBtn = document.getElementById("btn-dbg-clear-bps");
        const bpCountEl = document.getElementById("dbg-bp-count");
        const bpCount = this.getAllModuleBreakpoints().length;
        if (bpBtn && bpCountEl) {
            bpCountEl.textContent = String(bpCount);
            bpBtn.style.display = bpCount > 0 ? "inline-flex" : "none";
        }

        const runLbl = document.getElementById("lbl-dbg-run");
        if (runLbl) {
            runLbl.textContent = (this.engine && this.engine.isPaused && this.engine.stepResolver) ? "Continue" : "Run";
        }

        const animBtn = document.getElementById("btn-dbg-animate");
        if (animBtn) {
            const isAnim = Boolean(this.isRunningForth && this.engine && this.engine.animateSteps && !this.engine.isPaused);
            animBtn.classList.toggle("active", isAnim);
        }

        const inspBtn = document.getElementById("btn-dbg-toggle-inspector");
        if (inspBtn) {
            const isShown = this.inspectorViewMode === "floating"
                ? Boolean(this.floatingInspectorWin && this.floatingInspectorWin.style.display !== "none")
                : !this.inspectorCollapsed;
            inspBtn.classList.toggle("active", isShown);
        }
    }

    handleEngineStepUpdate(info) {
        if (!info) return;

        // Only animate/highlight in Code View when single-stepping, paused, at a breakpoint, or when Animate mode is active.
        // Full-speed Run does NOT include code stepping animation.
        if (info.includeCodeAnimation) {
            let resolved = null;
            if (info.loc && info.loc.line) {
                resolved = this.resolveCombinedLocation(info.loc.line);
                const activeMod = this.getActiveModule();
                if (resolved.moduleId && (!activeMod || activeMod.id !== resolved.moduleId)) {
                    this.selectModule(resolved.moduleId, Boolean(info.isBreakpoint && this.activeTab !== "editor"));
                } else if (info.isBreakpoint && this.activeTab !== "editor") {
                    this.switchTab("editor");
                }
                this.debugActiveLoc = {
                    line: resolved.localLine,
                    combinedLine: info.loc.line,
                    moduleId: resolved.moduleId,
                    moduleName: resolved.moduleName,
                    col: info.loc.col,
                    endCol: info.loc.endCol,
                    token: info.loc.token,
                    wordName: info.loc.wordName,
                    isBreakpoint: Boolean(info.isBreakpoint),
                    step: info.step,
                    type: info.type
                };
                this.scrollEditorToLineSmooth(resolved.localLine);
                this.updateGutter();
                this.updateDebugOverlay();
            }

            const lnLabel = resolved && resolved.localLine
                ? `${resolved.moduleName ? `${resolved.moduleName} ` : ""}Ln ${resolved.localLine}`
                : "";
            const wordCtx = (info.loc && info.loc.wordName) ? ` in ${info.loc.wordName}` : "";
            if (info.isBreakpoint) {
                this.setDebugStatusPill(`Breakpoint ${lnLabel}${wordCtx} [ ${info.step} ]`, "breakpoint");
                this.updateStatus(`Breakpoint hit at ${lnLabel}: ${info.step}`);
            } else if (info.isPaused) {
                this.setDebugStatusPill(`Paused ${lnLabel}${wordCtx} [ ${info.step} ]`, "paused");
            } else if (info.isAnimating) {
                this.setDebugStatusPill(`Animating ${lnLabel}${wordCtx} [ ${info.step} ]`, "animating");
            }

            this.updateDebugBarUI();
            this.renderDebugInspector();
        } else {
            if (this.debugActiveLoc !== null) {
                this.debugActiveLoc = null;
                this.updateGutter();
                this.updateDebugOverlay();
            }
        }
    }

    handleDebugRun() {
        if (!this.engine) return;
        // Full-speed Run does not include code stepping animation
        this.engine.setAnimateSteps(false);
        this.debugActiveLoc = null;
        this.updateGutter();
        this.updateDebugOverlay();

        if (this.engine.isPaused && this.engine.stepResolver) {
            this.setDebugStatusPill("Running (Full Speed)...", "running");
            if (this.simRunner) {
                this.simRunner.setStatus("Running Forth...", "info");
            }
            this.engine.resume();
            this.updateDebugBarUI();
            return;
        }

        if (this.isRunningForth) {
            this.setDebugStatusPill("Running (Full Speed)...", "running");
            this.updateDebugBarUI();
            return;
        }

        this.runForthCode({
            animate: false,
            startPaused: false,
            keepEditor: this.activeTab === "editor"
        });
    }

    handleDebugAnimate() {
        if (!this.engine) return;
        const speedSel = document.getElementById("dbg-animate-speed");
        const delayMs = speedSel ? (parseInt(speedSel.value, 10) || 180) : (this.engine.animateDelayMs || 180);

        // If already animating and not paused, clicking Animate pauses on the current token
        if (this.isRunningForth && this.engine.animateSteps && !this.engine.isPaused) {
            this.handleDebugPause();
            return;
        }

        if (this.activeTab !== "editor") {
            this.switchTab("editor");
        }

        this.engine.setAnimateSteps(true, delayMs);

        if (this.engine.isPaused && this.engine.stepResolver) {
            this.setDebugStatusPill("Animating code steps...", "animating");
            if (this.simRunner) {
                this.simRunner.setStatus("Animating code steps...", "info");
            }
            this.engine.resume();
            this.updateDebugBarUI();
            return;
        }

        if (this.isRunningForth) {
            this.setDebugStatusPill("Animating code steps...", "animating");
            this.updateDebugBarUI();
            return;
        }

        this.runForthCode({
            animate: true,
            startPaused: false,
            keepEditor: true
        });
    }

    handleDebugPause() {
        if (!this.engine) return;
        this.engine.setAnimateSteps(false);
        this.engine.pause();
        let lnLabel = "";
        if (this.engine.currentLocation && this.engine.currentLocation.line) {
            const resolved = this.resolveCombinedLocation(this.engine.currentLocation.line);
            lnLabel = ` at ${resolved.moduleName ? `${resolved.moduleName} ` : ""}Ln ${resolved.localLine}`;
        }
        this.setDebugStatusPill(`Paused${lnLabel}`, "paused");
        if (this.simRunner) {
            this.simRunner.setStatus(`Paused${lnLabel}. Ready to step.`, "info");
        }
        this.updateDebugBarUI();
        this.renderDebugInspector();
    }

    handleDebugReset() {
        if (!this.engine) return;
        if (this.simRunner) {
            this.simRunner.stopBuzzerTone();
            this.simRunner.cmdBuffer = "";
        }
        this.engine.setAnimateSteps(false);
        this.engine.abort();
        this.engine.reset();
        this.isRunningForth = false;
        this.debugActiveLoc = null;
        this.updateGutter();
        this.updateDebugOverlay();
        this.setDebugStatusPill("Reset &bull; Ready", "idle");
        this.updateDebugBarUI();
        this.renderDebugInspector();

        if (this.simRunner) {
            this.simRunner.setLcdText("PSION ORGANISER");
            this.simRunner.setStatus("Device Cold Reset. Ready.", "info");
            this.simRunner.setStepText("-");
            this.simRunner.updateCmdDisplay();
            this.simRunner.updateStackDisplay();
        }
        this.updateStatus("Device & Forth VM Cold Reset. Ready.");
    }

    async runForthCode(options = {}) {
        const animate = Boolean(options && options.animate);
        const startPaused = Boolean(options && options.startPaused);
        const keepEditor = options && options.keepEditor !== undefined
            ? Boolean(options.keepEditor)
            : (this.activeTab === "editor");

        if (this.organiserViewMode === "floating") {
            if (!this.organiserOptions || this.organiserOptions.autoShowOnRun !== false) {
                this.ensureFloatingOrganiserVisible(false);
            }
        } else if (!keepEditor && this.activeTab !== "preview" && this.activeTab !== "repl") {
            this.switchTab("repl");
        }

        if (this.replConsole) {
            this.replConsole.log(`\n--- Running Forth Source: ${this.currentSourceFile} ---\n`);
        }

        const speedSel = document.getElementById("dbg-animate-speed");
        const delayMs = speedSel ? (parseInt(speedSel.value, 10) || 180) : (this.engine.animateDelayMs || 180);

        const runGen = (this._forthRunGen = (this._forthRunGen || 0) + 1);
        try {
            this.engine.abort();
            this.engine.reset();
            this.engine.setAnimateSteps(animate, delayMs);
            if (startPaused) {
                this.engine.isPaused = true;
                this.engine.stepMode = "into";
            }

            this.isRunningForth = true;
            if (!startPaused && !animate) {
                this.debugActiveLoc = null;
                this.updateGutter();
                this.updateDebugOverlay();
                this.setDebugStatusPill("Running (Full Speed)...", "running");
            } else if (animate) {
                this.setDebugStatusPill("Animating code steps...", "animating");
            }
            this.updateDebugBarUI();
            this.renderDebugInspector();

            const runBundle = this.getCombinedSourceBundle();
            this.activeRunLineMap = runBundle.lineMap || [];
            this.syncEngineBreakpoints();
            const runWarnings = [];
            const preprocessedRunSource = this.preprocessSourceForActiveTarget(runBundle.combinedSource, runWarnings);
            if (runWarnings.length > 0 && this.replConsole) {
                runWarnings.forEach(w => this.replConsole.log(`[WARN] ${w}\n`));
            }
            await this.engine.runAsync(preprocessedRunSource, { autoEntry: true });
            if (this._forthRunGen !== runGen) return;

            this.isRunningForth = false;
            this.engine.setAnimateSteps(false);
            this.debugActiveLoc = null;
            this.updateGutter();
            this.updateDebugOverlay();
            this.setDebugStatusPill("✓ Execution complete", "idle");
            this.updateDebugBarUI();
            this.renderDebugInspector();

            if (this.replConsole) {
                if (this.engine.outputBuffer && this.engine.outputBuffer.length > 0) {
                    this.replConsole.log(this.engine.outputBuffer);
                }
                this.replConsole.log("Execution complete.\n\nok\n");
            }
            if (this.simRunner) {
                this.simRunner.updateStackDisplay();
                this.simRunner.setStatus("✓ Execution complete", "success");
                this.simRunner.setStepText("-");
            }
            this.updateStatus("Forth execution finished.");
        } catch (err) {
            if (this._forthRunGen !== runGen) return;
            this.isRunningForth = false;
            this.engine.setAnimateSteps(false);
            this.debugActiveLoc = null;
            this.updateGutter();
            this.updateDebugOverlay();
            this.updateDebugBarUI();
            this.renderDebugInspector();

            if (err.message === "Execution halted by user") {
                this.setDebugStatusPill("Halted", "idle");
                if (this.simRunner) {
                    this.simRunner.setStatus("Halted by user", "info");
                    this.simRunner.setStepText("-");
                }
                this.updateStatus("Execution halted.");
                return;
            }
            this.setDebugStatusPill(`✗ Error: ${err.message}`, "breakpoint");
            if (this.replConsole) {
                this.replConsole.log(`\nExecution Error: ${err.message}\n`);
            }
            if (this.simRunner) {
                this.simRunner.setStatus(`✗ Error: ${err.message}`, "error");
                this.simRunner.setStepText("-");
            }
            this.updateStatus(`Runtime Error: ${err.message}`, true);
        }
    }

    async stepForthCode(mode = "into") {
        if (!this.engine) return;
        this.engine.setAnimateSteps(false);

        if (this.activeTab !== "editor" && this.organiserViewMode === "floating") {
            this.switchTab("editor");
        }

        if (this.engine.isPaused && this.engine.stepResolver) {
            if (mode === "over") {
                this.engine.stepOver();
            } else if (mode === "out") {
                this.engine.stepOut();
            } else {
                this.engine.stepInto();
            }
            this.updateDebugBarUI();
            return;
        }

        if (this.isRunningForth) {
            this.handleDebugPause();
            return;
        }

        if (this.activeTab !== "editor") {
            this.switchTab("editor");
        }
        await this.runForthCode({
            animate: false,
            startPaused: true,
            keepEditor: true
        });
    }

    toggleDebugInspectorPanel() {
        if (this.inspectorViewMode === "floating") {
            if (this.floatingInspectorWin && this.floatingInspectorWin.style.display !== "none") {
                this.floatingInspectorWin.style.display = "none";
            } else {
                this.ensureFloatingInspectorVisible(true);
            }
            this.updateDebugBarUI();
            return;
        }
        this.inspectorCollapsed = !this.inspectorCollapsed;
        if (this.inspectorPanel) {
            this.inspectorPanel.classList.toggle("collapsed", this.inspectorCollapsed);
        }
        this.updateDebugBarUI();
        if (!this.inspectorCollapsed) {
            this.renderDebugInspector();
        }
    }

    setInspectorViewMode(mode) {
        const nextMode = mode === "floating" ? "floating" : "docked";
        this.inspectorViewMode = nextMode;

        if (nextMode === "floating") {
            if (this.inspectorPanel) {
                this.inspectorPanel.classList.add("collapsed");
            }
            const winEl = this.ensureFloatingInspectorWindow();
            const body = winEl ? winEl.querySelector("#floating-inspector-body") : null;
            if (body && this.inspectorMount && this.inspectorMount.parentNode !== body) {
                body.appendChild(this.inspectorMount);
            }
            this.ensureFloatingInspectorVisible(false);
        } else {
            if (this.floatingInspectorWin) {
                this.floatingInspectorWin.style.display = "none";
            }
            if (this.inspectorPanel) {
                this.inspectorPanel.classList.remove("collapsed");
                this.inspectorCollapsed = false;
                if (this.inspectorMount && this.inspectorMount.parentNode !== this.inspectorPanel) {
                    this.inspectorPanel.appendChild(this.inspectorMount);
                }
            }
        }
        this.renderDebugInspector();
        this.updateDebugBarUI();
    }

    makeFloatingWindowDraggable(winEl, header) {
        if (!winEl || !header) return;
        let isDragging = false;
        let startX = 0;
        let startY = 0;
        let initialLeft = 0;
        let initialTop = 0;

        header.addEventListener("mousedown", (e) => {
            if (e.target.closest(".floating-window-btn")) return;
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            initialLeft = winEl.offsetLeft;
            initialTop = winEl.offsetTop;
            document.body.style.userSelect = "none";

            const onMove = (ev) => {
                if (!isDragging) return;
                const pos = this.clampFloatingOrganiserPosition(
                    initialLeft + (ev.clientX - startX),
                    initialTop + (ev.clientY - startY)
                );
                winEl.style.left = `${pos.left}px`;
                winEl.style.top = `${pos.top}px`;
            };
            const onUp = () => {
                isDragging = false;
                document.body.style.userSelect = "";
                window.removeEventListener("mousemove", onMove);
                window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
        });
    }

    getInspectorSectionMeta(sectionKey) {
        const table = {
            dstack: { title: "Data Stack", icon: "layers", dx: 0, dy: 0, width: 320, height: 240 },
            vars: { title: "Variables & Constants", icon: "database", dx: 336, dy: 0, width: 340, height: 260 },
            loop: { title: "Loop Stack", icon: "repeat", dx: 0, dy: 256, width: 320, height: 200 },
            rstack: { title: "Return & Call Stack", icon: "corner-down-left", dx: 336, dy: 276, width: 340, height: 220 },
            bps: { title: "Breakpoints", icon: "circle-dot", dx: 168, dy: 492, width: 320, height: 200 }
        };
        return table[sectionKey] || { title: sectionKey, icon: "layers", dx: 0, dy: 0, width: 320, height: 220 };
    }

    detachInspectorSection(sectionKey) {
        if (!this.detachedInspectorSections) this.detachedInspectorSections = new Set();
        this.detachedInspectorSections.add(sectionKey);
        const winEl = this.ensureFloatingSectionWindow(sectionKey);
        if (winEl) {
            winEl.style.display = "flex";
            winEl.classList.remove("minimized");
        }
        this.renderDebugInspector();
    }

    dockInspectorSection(sectionKey) {
        if (this.detachedInspectorSections) {
            this.detachedInspectorSections.delete(sectionKey);
        }
        const winEl = this.floatingSectionWindows && this.floatingSectionWindows.get(sectionKey);
        if (winEl) {
            winEl.style.display = "none";
        }
        this.renderDebugInspector();
    }

    ensureFloatingSectionWindow(sectionKey) {
        if (typeof document === "undefined") return null;
        if (!this.floatingSectionWindows) this.floatingSectionWindows = new Map();
        const existing = this.floatingSectionWindows.get(sectionKey);
        if (existing) return existing;

        const meta = this.getInspectorSectionMeta(sectionKey);
        const winEl = document.createElement("div");
        winEl.className = "floating-inspector-window floating-section-window";
        winEl.id = `floating-section-window-${sectionKey}`;
        const winW = typeof window !== "undefined" ? window.innerWidth : 1280;
        const baseLeft = Math.max(20, winW - 730);
        const pos = this.clampFloatingOrganiserPosition(baseLeft + meta.dx, 92 + meta.dy);
        winEl.style.left = `${pos.left}px`;
        winEl.style.top = `${pos.top}px`;
        winEl.style.width = `${meta.width}px`;
        winEl.style.height = `${meta.height}px`;
        winEl.style.zIndex = "3460";

        winEl.innerHTML = `
            <div class="floating-window-header" data-section-header="${sectionKey}">
                <div class="floating-window-title">
                    <i data-lucide="${meta.icon}" style="width: 14px; height: 14px; color: #58a6ff;"></i>
                    <span>${meta.title}</span>
                </div>
                <div class="floating-window-actions">
                    <button type="button" class="floating-window-btn btn-section-dock" title="Dock ${meta.title} back into Inspector">
                        <i data-lucide="panel-right" style="width: 12px; height: 12px;"></i>
                    </button>
                    <button type="button" class="floating-window-btn btn-section-minimize" title="Minimize / Restore window">
                        <i data-lucide="minus" style="width: 12px; height: 12px;"></i>
                    </button>
                    <button type="button" class="floating-window-btn close btn-section-close" title="Close and dock ${meta.title} back into Inspector">
                        <i data-lucide="x" style="width: 12px; height: 12px;"></i>
                    </button>
                </div>
            </div>
            <div class="floating-inspector-body floating-section-body" data-section-body="${sectionKey}"></div>
        `;

        document.body.appendChild(winEl);
        this.floatingSectionWindows.set(sectionKey, winEl);

        const header = winEl.querySelector(`[data-section-header="${sectionKey}"]`);
        this.makeFloatingWindowDraggable(winEl, header);

        const dockBtn = winEl.querySelector(".btn-section-dock");
        if (dockBtn) dockBtn.addEventListener("click", () => this.dockInspectorSection(sectionKey));
        const minBtn = winEl.querySelector(".btn-section-minimize");
        if (minBtn) minBtn.addEventListener("click", () => winEl.classList.toggle("minimized"));
        const closeBtn = winEl.querySelector(".btn-section-close");
        if (closeBtn) closeBtn.addEventListener("click", () => this.dockInspectorSection(sectionKey));

        if (typeof lucide !== "undefined" && lucide.createIcons) {
            lucide.createIcons({ root: winEl });
        }
        return winEl;
    }

    ensureFloatingInspectorWindow() {
        if (this.floatingInspectorWin || typeof document === "undefined") {
            return this.floatingInspectorWin;
        }

        const winEl = document.createElement("div");
        winEl.className = "floating-inspector-window";
        winEl.id = "floating-inspector-window";
        const winW = typeof window !== "undefined" ? window.innerWidth : 1280;
        winEl.style.left = `${Math.max(20, winW - 730)}px`;
        winEl.style.top = "92px";
        winEl.style.zIndex = "3450";

        winEl.innerHTML = `
            <div class="floating-window-header" id="floating-inspector-header">
                <div class="floating-window-title">
                    <i data-lucide="layers" style="width: 14px; height: 14px; color: #58a6ff;"></i>
                    <span>Stacks &amp; Variables Inspector</span>
                </div>
                <div class="floating-window-actions">
                    <button type="button" class="floating-window-btn btn-insp-dock" title="Dock Inspector back into Code View right panel">
                        <i data-lucide="panel-right" style="width: 12px; height: 12px;"></i>
                    </button>
                    <button type="button" class="floating-window-btn btn-insp-minimize" title="Minimize / Restore window">
                        <i data-lucide="minus" style="width: 12px; height: 12px;"></i>
                    </button>
                    <button type="button" class="floating-window-btn close btn-insp-close" title="Hide floating Inspector">
                        <i data-lucide="x" style="width: 12px; height: 12px;"></i>
                    </button>
                </div>
            </div>
            <div class="floating-inspector-body" id="floating-inspector-body"></div>
        `;

        document.body.appendChild(winEl);
        this.floatingInspectorWin = winEl;

        const header = winEl.querySelector("#floating-inspector-header");
        this.makeFloatingWindowDraggable(winEl, header);

        const dockBtn = winEl.querySelector(".btn-insp-dock");
        if (dockBtn) {
            dockBtn.addEventListener("click", () => this.setInspectorViewMode("docked"));
        }
        const minBtn = winEl.querySelector(".btn-insp-minimize");
        if (minBtn) {
            minBtn.addEventListener("click", () => {
                winEl.classList.toggle("minimized");
            });
        }
        const closeBtn = winEl.querySelector(".btn-insp-close");
        if (closeBtn) {
            closeBtn.addEventListener("click", () => {
                winEl.style.display = "none";
                this.updateDebugBarUI();
            });
        }

        if (typeof lucide !== "undefined" && lucide.createIcons) {
            lucide.createIcons({ root: winEl });
        }
        return winEl;
    }

    ensureFloatingInspectorVisible(pulse = false) {
        const winEl = this.ensureFloatingInspectorWindow();
        if (!winEl) return;
        winEl.style.display = "flex";
        winEl.classList.remove("minimized");
        if (pulse) {
            winEl.style.animation = "none";
            winEl.offsetHeight;
            winEl.style.animation = "highlight-pulse 0.4s ease";
        }
    }

    renderDebugInspector() {
        if (!this.inspectorMount || !this.engine) return;
        const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        const fmtHex = (n) => "$" + (Number(n) & 0xFFFF).toString(16).toUpperCase().padStart(4, "0");
        const fmtChar = (n) => {
            const c = Number(n) & 0xFFFF;
            return (c >= 32 && c <= 126) ? `'${esc(String.fromCharCode(c))}'` : "";
        };

        const dStack = this.engine.dStack || [];
        const rStack = this.engine.rStack || [];
        const loopStack = this.engine.loopStack || [];
        const callStack = this.engine.callStack || [];
        const combinedBundle = this.getCombinedSourceBundle();
        let inspectorSource = combinedBundle.combinedSource || this.sourceCode;
        try {
            inspectorSource = this.preprocessSourceForActiveTarget(inspectorSource);
        } catch (_) {
            // Keep raw source if conditional directive is currently mid-edit
        }
        const varsAndConsts = this.engine.getVariablesAndConstants(inspectorSource);
        const breakpoints = this.getAllModuleBreakpoints();

        // 1. Build Data Stack HTML (Most recent item at TOP of list; items descend as pushed)
        let dStackRowsHtml = "";
        if (dStack.length === 0) {
            dStackRowsHtml = `<div class="inspector-empty">Data stack is empty (&lt;0&gt;)</div>`;
        } else {
            for (let i = dStack.length - 1; i >= 0; i--) {
                const val = dStack[i];
                const depthFromTop = dStack.length - 1 - i;
                const slotBadge = depthFromTop === 0 ? "TOS" : (depthFromTop === 1 ? "NOS" : `-${depthFromTop}`);
                const isTos = depthFromTop === 0;
                const chPreview = fmtChar(val);
                const isEditing = this.editingInspectorTarget && this.editingInspectorTarget.kind === "dStack" && this.editingInspectorTarget.index === i;

                const valHtml = isEditing
                    ? `<input type="text" class="var-inline-input" data-edit-input="dStack" data-edit-index="${i}" value="${val}" title="Enter decimal or $hex and press Enter">`
                    : `<span class="stack-val-dec" data-start-edit="dStack" data-edit-index="${i}" title="Click to edit stack cell">${val}</span>
                       <span class="stack-val-hex" data-start-edit="dStack" data-edit-index="${i}" title="Click to edit stack cell">${fmtHex(val)}</span>
                       ${chPreview ? `<span class="stack-val-char" title="ASCII character">${chPreview}</span>` : ""}`;

                dStackRowsHtml += `
                    <div class="stack-item-card ${isTos ? "is-tos" : ""}" data-stack-idx="${i}">
                        <span class="stack-slot-badge" title="Stack depth from top: ${depthFromTop} (Array index ${i})">${slotBadge}</span>
                        <div class="stack-val-group">${valHtml}</div>
                        <div class="stack-item-actions">
                            <button type="button" class="inspector-mini-btn" data-start-edit="dStack" data-edit-index="${i}" title="Edit stack value">&#9998;</button>
                            <button type="button" class="inspector-mini-btn" data-drop-dstack="${i}" title="Remove item from stack">&times;</button>
                        </div>
                    </div>
                `;
            }
        }

        // 2. Build Variables & Constants HTML
        let varsHtml = "";
        if (varsAndConsts.length === 0) {
            varsHtml = `<div class="inspector-empty">No VARIABLE or CONSTANT declarations in source</div>`;
        } else {
            for (const item of varsAndConsts) {
                const isEditing = this.editingInspectorTarget && this.editingInspectorTarget.kind === "var" && this.editingInspectorTarget.name === item.name;
                const badgeCls = item.kind === "VARIABLE" ? "kind-variable" : (item.kind === "2CONSTANT" ? "kind-2constant" : "kind-constant");
                const badgeLbl = item.kind === "VARIABLE" ? "VAR" : (item.kind === "2CONSTANT" ? "2CONST" : "CONST");
                const canEdit = item.kind === "VARIABLE" || item.kind === "CONSTANT";

                let valArea = "";
                if (isEditing) {
                    valArea = `<input type="text" class="var-inline-input" data-edit-input="var" data-edit-name="${esc(item.name)}" value="${item.value}" title="Enter decimal or $hex and press Enter">`;
                } else {
                    valArea = `
                        <span class="stack-val-dec" ${canEdit ? `data-start-edit="var" data-edit-name="${esc(item.name)}"` : ""} title="${item.kind === 'VARIABLE' ? `16-bit @ = ${item.value} (${item.hex}), 8-bit C@ = ${item.byteValue} (${item.byteHex}) — Click to edit` : `${item.kind} value`}">${esc(item.value)}</span>
                        <span class="stack-val-hex" ${canEdit ? `data-start-edit="var" data-edit-name="${esc(item.name)}"` : ""}>${esc(item.hex)}</span>
                        ${canEdit ? `<button type="button" class="inspector-mini-btn" data-start-edit="var" data-edit-name="${esc(item.name)}" title="Modify ${esc(item.name)} value">&#9998;</button>` : ""}
                    `;
                }

                varsHtml += `
                    <div class="var-item-row ${item.allocated ? "" : "unallocated"}">
                        <div style="display:flex;align-items:center;gap:5px;min-width:0;flex:1;">
                            <span class="var-kind-badge ${badgeCls}">${badgeLbl}</span>
                            <button type="button" class="var-name-btn" data-jump-line="${item.line || 1}" title="Jump to ${esc(item.name)} definition (Line ${item.line || '?'})">${esc(item.name)}</button>
                            ${item.kind === "VARIABLE" ? `<span class="var-addr-tag" title="RAM Address">${esc(item.addrHex)}</span>` : ""}
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;">
                            ${valArea}
                        </div>
                    </div>
                `;
            }
        }

        // 3. Build Loop Stack (DO ... LOOP) HTML (Most recent / innermost I at TOP, descending to J)
        let loopRowsHtml = "";
        if (loopStack.length === 0) {
            loopRowsHtml = `<div class="inspector-empty">No active DO ... LOOP frames</div>`;
        } else {
            for (let i = loopStack.length - 1; i >= 0; i--) {
                const frame = loopStack[i];
                const depthFromTop = loopStack.length - 1 - i;
                const loopVar = depthFromTop === 0 ? "I" : (depthFromTop === 1 ? "J" : `L${depthFromTop}`);
                const isTos = depthFromTop === 0;
                const editIdx = this.editingInspectorTarget && this.editingInspectorTarget.kind === "loopIdx" && this.editingInspectorTarget.index === i;
                const editLim = this.editingInspectorTarget && this.editingInspectorTarget.kind === "loopLimit" && this.editingInspectorTarget.index === i;

                const idxHtml = editIdx
                    ? `<input type="text" class="var-inline-input" style="width:52px;" data-edit-input="loopIdx" data-edit-index="${i}" value="${frame.idx}">`
                    : `<span class="stack-val-dec" data-start-edit="loopIdx" data-edit-index="${i}" title="Click to edit loop index">${frame.idx}</span> <span class="stack-val-hex">${fmtHex(frame.idx)}</span>`;

                const limHtml = editLim
                    ? `<input type="text" class="var-inline-input" style="width:52px;" data-edit-input="loopLimit" data-edit-index="${i}" value="${frame.limit}">`
                    : `<span class="stack-val-dec" data-start-edit="loopLimit" data-edit-index="${i}" title="Click to edit loop limit">${frame.limit}</span> <span class="stack-val-hex">${fmtHex(frame.limit)}</span>`;

                loopRowsHtml += `
                    <div class="stack-item-card ${isTos ? "is-tos" : ""}">
                        <span class="stack-slot-badge" title="Loop counter ${loopVar}">${loopVar}</span>
                        <div class="stack-val-group" style="justify-content:space-between;padding-left:4px;">
                            <span>Idx: ${idxHtml}</span>
                            <span>Lim: ${limHtml}</span>
                        </div>
                    </div>
                `;
            }
        }

        // 4. Build Return Stack (>R / R>) & Call Stack HTML (Most recent at TOP, descending)
        let rStackRowsHtml = "";
        if (rStack.length === 0 && callStack.length === 0) {
            rStackRowsHtml = `<div class="inspector-empty">Return &amp; Call stacks are empty</div>`;
        } else {
            for (let i = rStack.length - 1; i >= 0; i--) {
                const val = rStack[i];
                const depthFromTop = rStack.length - 1 - i;
                const slotBadge = depthFromTop === 0 ? "R-TOS" : `R-${depthFromTop}`;
                const isTos = depthFromTop === 0;
                const isEditing = this.editingInspectorTarget && this.editingInspectorTarget.kind === "rStack" && this.editingInspectorTarget.index === i;
                const valHtml = isEditing
                    ? `<input type="text" class="var-inline-input" data-edit-input="rStack" data-edit-index="${i}" value="${val}">`
                    : `<span class="stack-val-dec" data-start-edit="rStack" data-edit-index="${i}" title="Click to edit return stack cell">${val}</span>
                       <span class="stack-val-hex" data-start-edit="rStack" data-edit-index="${i}">${fmtHex(val)}</span>`;
                rStackRowsHtml += `
                    <div class="stack-item-card ${isTos ? "is-tos" : ""}">
                        <span class="stack-slot-badge">${slotBadge}</span>
                        <div class="stack-val-group">${valHtml}</div>
                        <button type="button" class="inspector-mini-btn" data-start-edit="rStack" data-edit-index="${i}" title="Edit">&#9998;</button>
                    </div>
                `;
            }
            for (let i = callStack.length - 1; i >= 0; i--) {
                const frame = callStack[i];
                const depthFromTop = callStack.length - 1 - i;
                const isTopCall = depthFromTop === 0 && rStack.length === 0;
                rStackRowsHtml += `
                    <div class="stack-item-card ${isTopCall ? "is-tos" : ""}">
                        <span class="stack-slot-badge" style="color:#c678dd;">CALL</span>
                        <div class="stack-val-group" style="justify-content:space-between;padding-left:4px;">
                            <button type="button" class="var-name-btn" data-jump-line="${frame.defLine || frame.callerLine || 1}" title="Jump to definition">: ${esc(frame.wordName)}</button>
                            ${frame.callerLine ? `<button type="button" class="inspector-mini-btn" data-jump-line="${frame.callerLine}" title="Jump to caller at line ${frame.callerLine}">from Ln ${frame.callerLine}</button>` : ""}
                        </div>
                    </div>
                `;
            }
        }

        // 5. Build Breakpoints List HTML
        const fullLines = (this.sourceCode || "").split(/\r?\n/);
        const activeMod = this.getActiveModule();
        const modById = new Map(((this.projectBundle && this.projectBundle.modules) || []).map(m => [m.id, m]));
        let bpRowsHtml = "";
        if (breakpoints.length === 0) {
            bpRowsHtml = `<div class="inspector-empty">Click any line number in the editor gutter (or press F9) to set a breakpoint.</div>`;
        } else {
            for (const bp of breakpoints) {
                const mod = modById.get(bp.moduleId);
                const modLines = (mod && (!activeMod || mod.id !== activeMod.id))
                    ? (mod.content || "").split(/\r?\n/)
                    : fullLines;
                const snippet = (modLines[bp.localLine - 1] || "").trim().slice(0, 28);
                const modPrefix = bp.moduleName ? `${esc(bp.moduleName)} ` : "";
                bpRowsHtml += `
                    <div class="var-item-row">
                        <button type="button" class="var-name-btn" data-jump-module="${esc(bp.moduleId)}" data-jump-line="${bp.localLine}" style="color:#e06c75;" title="Jump to ${modPrefix}Line ${bp.localLine}">
                            &#9679; ${modPrefix}Ln ${bp.localLine}: <span style="color:var(--text-color);font-weight:normal;">${esc(snippet)}</span>
                        </button>
                        <button type="button" class="inspector-mini-btn" data-remove-bp-module="${esc(bp.moduleId)}" data-remove-bp="${bp.localLine}" title="Remove breakpoint">&times;</button>
                    </div>
                `;
            }
        }

        const detached = this.detachedInspectorSections || new Set();
        const sectionDefs = [
            {
                key: "dstack",
                title: `Data Stack &lt;${dStack.length}&gt;`,
                actionsHtml: `
                    <button type="button" class="inspector-mini-btn" id="btn-insp-push-dstack" title="Push a value onto the Data Stack">+ Push</button>
                    ${dStack.length > 0 ? `<button type="button" class="inspector-mini-btn" id="btn-insp-clear-dstack" title="Clear Data Stack">Clear</button>` : ""}
                `,
                bodyStyle: "",
                bodyHtml: `
                    <div class="stack-direction-hint">
                        <span>&#9650; Top of Stack (Most Recent)</span>
                        <span>Base ${this.engine.base || 10}</span>
                    </div>
                    <div class="stack-visual-well">
                        ${dStackRowsHtml}
                    </div>
                `
            },
            {
                key: "vars",
                title: `Variables &amp; Constants (${varsAndConsts.length})`,
                actionsHtml: `<span style="font-size:10px;color:var(--editor-gutter-text);font-weight:normal;">Dec / Hex</span>`,
                bodyStyle: "max-height:190px;overflow-y:auto;",
                bodyHtml: varsHtml
            },
            {
                key: "loop",
                title: `Loop Stack (${loopStack.length})`,
                actionsHtml: `<span style="font-size:10px;color:var(--editor-gutter-text);font-weight:normal;">I / J Frames</span>`,
                bodyStyle: "",
                bodyHtml: `
                    <div class="stack-visual-well" style="max-height:110px;">
                        ${loopRowsHtml}
                    </div>
                `
            },
            {
                key: "rstack",
                title: `Return &amp; Call Stack (${rStack.length + callStack.length})`,
                actionsHtml: `<span style="font-size:10px;color:var(--editor-gutter-text);font-weight:normal;">&gt;R &amp; Words</span>`,
                bodyStyle: "",
                bodyHtml: `
                    <div class="stack-visual-well" style="max-height:130px;">
                        ${rStackRowsHtml}
                    </div>
                `
            },
            {
                key: "bps",
                title: `Breakpoints (${breakpoints.length})`,
                actionsHtml: breakpoints.length > 0 ? `<button type="button" class="inspector-mini-btn" id="btn-insp-clear-bps">Clear All</button>` : "",
                bodyStyle: "max-height:120px;overflow-y:auto;",
                bodyHtml: bpRowsHtml
            }
        ];

        const renderSectionHtml = (sec, isDetached, isLastDocked) => `
            <div class="inspector-section" data-section="${sec.key}"${isLastDocked ? ' style="border-bottom:none;"' : ""}>
                <div class="inspector-section-header">
                    <span>${sec.title}</span>
                    <div style="display:flex;align-items:center;gap:4px;">
                        ${sec.actionsHtml}
                        ${!isDetached
                ? `<button type="button" class="inspector-mini-btn" data-popout-section="${sec.key}" title="Open in separate floating window">&#8599;</button>`
                : ""}
                    </div>
                </div>
                <div class="inspector-section-body"${sec.bodyStyle ? ` style="${sec.bodyStyle}"` : ""}>
                    ${sec.bodyHtml}
                </div>
            </div>
        `;

        const dockedSections = sectionDefs.filter(sec => !detached.has(sec.key));
        const dockedHtml = dockedSections.length > 0
            ? dockedSections.map((sec, idx) => renderSectionHtml(sec, false, idx === dockedSections.length - 1)).join("")
            : `<div class="inspector-empty" style="padding:16px 10px;">All sections are open in separate floating windows.<br>Close or dock any window to return it here.</div>`;

        this.inspectorMount.innerHTML = `
            <div class="inspector-header-bar">
                <span><i data-lucide="layers" style="width:12px;height:12px;vertical-align:-2px;margin-right:4px;"></i> Stacks &amp; Variables</span>
                <div style="display:flex;gap:4px;">
                    ${this.inspectorViewMode === "docked"
                ? `<button type="button" class="inspector-mini-btn" id="btn-insp-popout" title="Pop out Inspector into a floating window">&#8599; Float</button>
                           <button type="button" class="inspector-mini-btn" id="btn-insp-collapse" title="Hide Inspector panel">&times;</button>`
                : `<button type="button" class="inspector-mini-btn" id="btn-insp-dock-inline" title="Dock Inspector into Code View">Dock</button>`
            }
                </div>
            </div>
            ${dockedHtml}
        `;

        this.bindInspectorEvents(this.inspectorMount);

        for (const sec of sectionDefs) {
            if (!detached.has(sec.key)) continue;
            const winEl = this.ensureFloatingSectionWindow(sec.key);
            const bodyEl = winEl ? winEl.querySelector(`[data-section-body="${sec.key}"]`) : null;
            if (bodyEl) {
                bodyEl.innerHTML = renderSectionHtml(sec, true, true);
                this.bindInspectorEvents(bodyEl);
            }
        }
    }

    bindInspectorEvents(rootEl = this.inspectorMount) {
        if (!rootEl) return;

        rootEl.querySelectorAll("[data-popout-section]").forEach(btn => {
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                const secKey = btn.getAttribute("data-popout-section");
                if (secKey) this.detachInspectorSection(secKey);
            });
        });

        const popoutBtn = rootEl.querySelector("#btn-insp-popout");
        if (popoutBtn) {
            popoutBtn.addEventListener("click", () => this.setInspectorViewMode("floating"));
        }
        const dockInlineBtn = rootEl.querySelector("#btn-insp-dock-inline");
        if (dockInlineBtn) {
            dockInlineBtn.addEventListener("click", () => this.setInspectorViewMode("docked"));
        }
        const collapseBtn = rootEl.querySelector("#btn-insp-collapse");
        if (collapseBtn) {
            collapseBtn.addEventListener("click", () => this.toggleDebugInspectorPanel());
        }

        const pushBtn = rootEl.querySelector("#btn-insp-push-dstack");
        if (pushBtn) {
            pushBtn.addEventListener("click", () => {
                const raw = prompt("Push value onto Data Stack (e.g. 42 or $002A):", "0");
                if (raw !== null && raw.trim() !== "") {
                    const num = this.engine.parseNumber(raw.trim());
                    if (num !== null) {
                        this.engine.dStack.push(num);
                        if (this.simRunner) this.simRunner.updateStackDisplay();
                        if (this.replConsole) this.replConsole.updateStackDisplay();
                        this.renderDebugInspector();
                        this.updateDebugOverlay();
                    } else {
                        this.updateStatus(`Invalid number: ${raw}`, true);
                    }
                }
            });
        }

        const clearDStackBtn = rootEl.querySelector("#btn-insp-clear-dstack");
        if (clearDStackBtn) {
            clearDStackBtn.addEventListener("click", () => {
                this.engine.dStack.length = 0;
                if (this.simRunner) this.simRunner.updateStackDisplay();
                if (this.replConsole) this.replConsole.updateStackDisplay();
                this.renderDebugInspector();
                this.updateDebugOverlay();
            });
        }

        const clearBpsBtn = rootEl.querySelector("#btn-insp-clear-bps");
        if (clearBpsBtn) {
            clearBpsBtn.addEventListener("click", () => this.clearAllBreakpoints());
        }

        // Remove individual stack item
        rootEl.querySelectorAll("[data-drop-dstack]").forEach(btn => {
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                const idx = parseInt(btn.getAttribute("data-drop-dstack"), 10);
                if (!isNaN(idx) && idx >= 0 && idx < this.engine.dStack.length) {
                    this.engine.dStack.splice(idx, 1);
                    if (this.simRunner) this.simRunner.updateStackDisplay();
                    if (this.replConsole) this.replConsole.updateStackDisplay();
                    this.renderDebugInspector();
                    this.updateDebugOverlay();
                }
            });
        });

        // Start inline edit on stack item or variable
        rootEl.querySelectorAll("[data-start-edit]").forEach(el => {
            el.addEventListener("click", (e) => {
                e.stopPropagation();
                const kind = el.getAttribute("data-start-edit");
                const indexAttr = el.getAttribute("data-edit-index");
                const nameAttr = el.getAttribute("data-edit-name");
                this.editingInspectorTarget = {
                    kind,
                    index: indexAttr !== null ? parseInt(indexAttr, 10) : null,
                    name: nameAttr || null
                };
                this.renderDebugInspector();
                const input = document.querySelector(".var-inline-input");
                if (input) {
                    input.focus();
                    input.select();
                }
            });
        });

        // Commit or cancel inline edit input
        rootEl.querySelectorAll("[data-edit-input]").forEach(input => {
            const commit = () => {
                const kind = input.getAttribute("data-edit-input");
                const rawVal = input.value.trim();
                this.editingInspectorTarget = null;
                if (rawVal) {
                    if (kind === "var") {
                        const varName = input.getAttribute("data-edit-name");
                        this.engine.setVariableValue(varName, rawVal);
                    } else {
                        const idx = parseInt(input.getAttribute("data-edit-index"), 10);
                        this.engine.setStackItem(kind, idx, rawVal);
                    }
                    if (this.simRunner) this.simRunner.updateStackDisplay();
                    if (this.replConsole) this.replConsole.updateStackDisplay();
                }
                this.renderDebugInspector();
                this.updateDebugOverlay();
            };

            input.addEventListener("keydown", (e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    commit();
                } else if (e.key === "Escape") {
                    e.preventDefault();
                    this.editingInspectorTarget = null;
                    this.renderDebugInspector();
                }
            });
            input.addEventListener("blur", () => {
                if (this.editingInspectorTarget) {
                    commit();
                }
            });
        });

        // Jump to line in editor
        rootEl.querySelectorAll("[data-jump-line]").forEach(btn => {
            btn.addEventListener("click", () => {
                const ln = parseInt(btn.getAttribute("data-jump-line"), 10);
                const modId = btn.getAttribute("data-jump-module");
                if (!isNaN(ln) && ln >= 1) {
                    const activeMod = this.getActiveModule();
                    if (modId && modId !== "__default__" && (!activeMod || activeMod.id !== modId)) {
                        this.selectModule(modId, true);
                    } else if (this.activeTab !== "editor") {
                        this.switchTab("editor");
                    }
                    this.revealLine(ln, 0, 0);
                }
            });
        });

        // Remove individual breakpoint
        rootEl.querySelectorAll("[data-remove-bp]").forEach(btn => {
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                const ln = parseInt(btn.getAttribute("data-remove-bp"), 10);
                const modId = btn.getAttribute("data-remove-bp-module");
                if (!isNaN(ln)) {
                    this.toggleBreakpointAtLine(ln, modId || null);
                }
            });
        });
    }

    async runForthLine(line) {
        const wasPaused = Boolean(this.engine && this.engine.isPaused);
        const prevRunning = this.isRunningForth;
        const prevLoc = this.debugActiveLoc;
        try {
            if (!wasPaused) {
                this.isRunningForth = true;
                this.updateDebugBarUI();
            }
            await this.engine.runAsync(line, { immediate: true });
            if (wasPaused && this.engine.isPaused) {
                this.isRunningForth = prevRunning;
                this.debugActiveLoc = prevLoc;
            } else {
                this.isRunningForth = false;
                this.debugActiveLoc = null;
            }
            this.updateGutter();
            this.updateDebugOverlay();
            this.updateDebugBarUI();
            this.renderDebugInspector();
            if (this.replConsole) {
                this.replConsole.log(`> ${line}\n ok\n`);
            }
            if (this.simRunner) {
                this.simRunner.updateStackDisplay();
                if (!wasPaused) {
                    this.simRunner.setStatus("✓ ok", "success");
                }
            }
            this.updateStatus(`Executed: ${line}`);
        } catch (err) {
            if (wasPaused && this.engine.isPaused) {
                this.isRunningForth = prevRunning;
                this.debugActiveLoc = prevLoc;
            } else {
                this.isRunningForth = false;
                this.debugActiveLoc = null;
            }
            this.updateGutter();
            this.updateDebugOverlay();
            this.updateDebugBarUI();
            this.renderDebugInspector();
            if (err.message === "Execution halted by user") {
                if (this.simRunner) {
                    this.simRunner.setStatus("Halted", "info");
                }
                return;
            }
            if (this.replConsole) {
                this.replConsole.log(`\nError: ${err.message}\n`);
            }
            if (this.simRunner) {
                this.simRunner.setStatus(`✗ Error: ${err.message}`, "error");
            }
            this.updateStatus(`Error: ${err.message}`, true);
        }
    }

    uint8ToBase64(bytes) {
        let bin = "";
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return btoa(bin);
    }

    launchInSimorg1() {
        try {
            const profile = this.getTargetProfile();
            if (profile.isOrg2) {
                const proceed = confirm(
                    `Active target is ${profile.displayName} (.opk), which is incompatible with Simorg1 (Organiser I).\n\n` +
                    `Switch target model to Organiser I (.op1), recompile, and launch in Simorg1?`
                );
                if (!proceed) {
                    this.updateStatus(`Simorg1 launch cancelled (active target: ${profile.displayName}).`);
                    return;
                }
                this.saveOrganiserOptions({ targetModel: "organiser1" });
                if (this.simRunner && typeof this.simRunner.setTargetModel === "function") {
                    this.simRunner.setTargetModel("organiser1");
                }
                this.syncTargetModelUI();
            }
            this.compileSource(false);
            const op1Data = this.pack.exportOP1();
            const stagedName = this.getExportFilename("op1");
            // Store into localStorage for simorg1 to load into Slot 1
            const base64 = this.uint8ToBase64(op1Data);
            localStorage.setItem("simorg1_staged_pack", base64);
            localStorage.setItem("simorg1_staged_name", stagedName);

            // Open simorg1 in new window
            window.open("../simorg1/index.html?autoload=1", "_blank");
            this.updateStatus(`Pack staged as "${stagedName}" and launched in Simorg1!`);
        } catch (err) {
            this.updateStatus(`Launch error: ${err.message}`, true);
        }
    }

    launchInSimulator3() {
        try {
            const profile = this.getTargetProfile();
            if (!profile.isOrg2) {
                const proceed = confirm(
                    `Active target is Organiser I (.op1), which is incompatible with Simulator3 (Organiser II).\n\n` +
                    `Switch target model to Organiser II XP (.opk), recompile, and launch in Simulator3?`
                );
                if (!proceed) {
                    this.updateStatus("Simulator3 launch cancelled (active target: Organiser I).");
                    return;
                }
                this.saveOrganiserOptions({ targetModel: "xp" });
                if (this.simRunner && typeof this.simRunner.setTargetModel === "function") {
                    this.simRunner.setTargetModel("xp");
                }
                this.syncTargetModelUI();
            }
            this.compileSource(false);
            const opkData = this.pack.exportOPK();
            const stagedName = this.getExportFilename("opk");
            const activeModel = (this.organiserOptions && this.organiserOptions.targetModel) || "xp";
            const base64 = this.uint8ToBase64(opkData);

            localStorage.setItem("simulator3_staged_pack", base64);
            localStorage.setItem("simulator3_staged_name", stagedName);
            localStorage.setItem("simulator3_staged_model", activeModel);

            window.open("../simulator3/index.html?autoload=1", "_blank");
            this.updateStatus(`Pack staged as "${stagedName}" (${activeModel.toUpperCase()}) and launched in Simulator3!`);
        } catch (err) {
            this.updateStatus(`Launch error: ${err.message}`, true);
        }
    }

    uvErasePack() {
        if (confirm(`Perform physical UV Erase on "${this.pack.name}"?\nAll ${this.pack.capacity} bytes will be restored to erased $FF state.`)) {
            this.pack.erase();
            if (this.memoryMapView) {
                this.memoryMapView.render();
                this.memoryMapView.updateAllFloatingWindows();
            }
            this.updatePackStatus();
            this.updateStatus(`UV Wipe complete. Pack erased to $FF.`);
        }
    }

    loadTemplate(key, preferredModel = null) {
        const tpl = ForthTemplates[key];
        if (tpl) {
            this.sourceCode = tpl.code;
            this.currentSourceFile = key + ".fth";
            if (this.projectBundle) {
                this.projectBundle = {
                    schemaVersion: 1,
                    name: this.pack ? this.pack.name : "FORTH_BOOT",
                    modules: [{ id: "mod-1", name: this.currentSourceFile, enabled: true, content: this.sourceCode }],
                    activeModuleId: "mod-1"
                };
            }
            const currentModel = (this.organiserOptions && this.organiserOptions.targetModel) || "organiser1";
            const supportedModels = Array.isArray(tpl.models) && tpl.models.length > 0
                ? tpl.models
                : (tpl.targetModel ? [tpl.targetModel] : ["organiser1"]);
            let nextModel = null;
            if (preferredModel && supportedModels.includes(preferredModel)) {
                nextModel = preferredModel;
            } else if (!supportedModels.includes(currentModel)) {
                nextModel = tpl.targetModel || supportedModels[0];
            }
            if (nextModel && nextModel !== currentModel) {
                this.saveOrganiserOptions({ targetModel: nextModel });
                if (this.simRunner && typeof this.simRunner.setTargetModel === "function") {
                    this.simRunner.setTargetModel(nextModel);
                } else if (this.engine && typeof this.engine.setTargetModel === "function") {
                    this.engine.setTargetModel(nextModel);
                }
                this.syncTargetModelUI();
            }
            if (this.engine) {
                this.engine.abort();
                if (this.moduleBreakpoints) this.moduleBreakpoints.clear();
                this.activeRunLineMap = null;
                this.engine.clearBreakpoints();
                this.engine.reset();
            }
            this.isRunningForth = false;
            this.debugActiveLoc = null;
            if (this.foldManager) {
                this.foldManager.onFileLoaded(this.currentSourceFile, this.sourceCode);
            }
            if (this.editorTextarea) {
                this.renderEditorProjection(true);
            }
            this.renderSidebarSourceFiles();
            this.compileSource(false);
            this.setDebugStatusPill("Idle \u2022 Click gutter to set breakpoints", "idle");
            this.updateDebugBarUI();
            this.renderDebugInspector();
            this.updateStatus(`Loaded template: ${tpl.name}`);
        }
    }

    /**
     * Extracts clean base title from pack or filename by stripping file extensions
     * and existing capacity / paging / mapping suffixes (e.g. _32k_paged, -32k-linear).
     */
    getCleanPackTitle(rawName) {
        if (!rawName) return "FORTH_BOOT";
        let title = String(rawName).trim().replace(/\.[^.]+$/, '');
        // Extract pack title if rawName was previously generated with timestamp + settings format
        const tsMatch = title.match(/^\d{4}-\d{2}-\d{2}[ _]\d{2}-\d{2}-\d{2}\s*-\s*(.+?)\s*-\s*\d{3}\s*KB\b/i);
        if (tsMatch && tsMatch[1]) {
            title = tsMatch[1].trim();
        }
        // Strip mapping suffixes
        title = title.replace(/[-_](datapak[-_]mapped|mapped)$/i, '');
        // Strip capacity and architecture tags (e.g. _32k_paged, -32k-linear, _64k_paged, _16k_linear, _32k, etc.)
        title = title.replace(/[-_](8|16|32|64)k([-_](paged|linear))?$/i, '');
        title = title.replace(/[-_](paged|linear)$/i, '');
        title = title.trim();
        // If empty or a generated timestamp string, default to FORTH_BOOT
        if (!title || /^\d{4}-\d{2}-\d{2}/.test(title)) {
            title = "FORTH_BOOT";
        }
        return title;
    }

    /**
     * Formats architecture configuration tag (e.g. "32k_paged", "32k_linear", "16k_linear").
     */
    getPackConfigTag() {
        const cap = (this.pack && this.pack.capacity) ? this.pack.capacity : 16384;
        const capKb = Math.round(cap / 1024);
        const mode = (this.pack && this.pack.pagingMode) ? this.pack.pagingMode : (cap >= 32768 ? 'paged' : 'linear');
        return `${capKb}k_${mode}`;
    }

    /**
     * Computes canonical export base filename incorporating pack title and configuration.
     * E.g. "FORTHAPP_32k_paged", "FORTHAPP_32k_linear"
     */
    getExportBaseName() {
        const base = this.getCleanPackTitle(this.currentPackFilename || (this.pack ? this.pack.name : "FORTH_BOOT"));
        const tag = this.getPackConfigTag();
        return `${base}_${tag}`;
    }

    /**
     * Formats local date/time in filesystem-safe ISO format: YYYY-MM-DD HH-mm-ss
     */
    formatIsoTimestampForFilename(date = new Date()) {
        const pad2 = (n) => String(n).padStart(2, '0');
        const yyyy = date.getFullYear();
        const mm = pad2(date.getMonth() + 1);
        const dd = pad2(date.getDate());
        const hh = pad2(date.getHours());
        const mi = pad2(date.getMinutes());
        const ss = pad2(date.getSeconds());
        return `${yyyy}-${mm}-${dd} ${hh}-${mi}-${ss}`;
    }

    /**
     * Generates a short random lowercase alphabetic suffix (e.g. "qtgujlaz").
     */
    generateRandomFilenameSuffix(length = 8) {
        let out = '';
        for (let i = 0; i < length; i++) {
            out += String.fromCharCode(97 + Math.floor(Math.random() * 26));
        }
        return out;
    }

    /**
     * Returns full export filename with proper extension.
     * For .opk and .op1, formats as:
     *   YYYY-MM-DD HH-mm-ss - <TITLE> - <KKK> KB - <PAG|LIN> - <MODEL> - <EXEC> - <rand>.<ext>
     */
    getExportFilename(ext = "op1") {
        const cleanExt = ext.replace(/^\./, '').toLowerCase();
        if (cleanExt === "op1" || cleanExt === "opk") {
            const stamp = this.formatIsoTimestampForFilename();
            const title = this.getCleanPackTitle(this.currentPackFilename || (this.pack ? this.pack.name : "FORTH_BOOT"));
            const cap = (this.pack && this.pack.capacity) ? this.pack.capacity : 16384;
            const capKb = String(Math.round(cap / 1024)).padStart(3, '0');
            const pagingMode = (this.pack && this.pack.pagingMode) ? this.pack.pagingMode : (cap >= 32768 ? 'paged' : 'linear');
            const pagingTag = pagingMode === 'paged' ? 'PAG' : 'LIN';

            const profile = this.getTargetProfile();
            const modelMap = {
                organiser1: 'ORG1',
                cm: 'CM',
                xp: 'XP',
                xp32: 'XP32',
                lz: 'LZ',
                lz64: 'LZ64',
                pos: 'POS',
                pos432: 'POS432',
                pos464: 'POS464'
            };
            const modelTag = modelMap[profile.id] || String(profile.id || 'ORG1').toUpperCase();
            const execMode = (this.organiserOptions && this.organiserOptions.execMode) || 'streaming';
            const execTag = profile.isOrg2 ? (execMode === 'ram' ? 'RAM' : 'STRM') : 'INSITU';
            const rand = this.generateRandomFilenameSuffix(8);

            return `${stamp} - ${title} - ${capKb} KB - ${pagingTag} - ${modelTag} - ${execTag} - ${rand}.${cleanExt}`;
        }
        const base = this.getExportBaseName();
        return `${base}.${cleanExt}`;
    }

    generateDefaultPackFilename(ext = "op1") {
        return this.getExportFilename(ext);
    }

    downloadPack() {
        const profile = this.getTargetProfile();
        if (profile.isOrg2) {
            return this.downloadPackOPK();
        }
        return this.downloadPackOP1();
    }

    downloadPackOP1() {
        const profile = this.getTargetProfile();
        if (profile.isOrg2 && !this.pack.isDataPack()) {
            const proceed = confirm(
                `Active target is ${profile.displayName} (which uses .opk format).\n\n` +
                `Switch target model to Organiser I and recompile as an Organiser I .op1 pack?`
            );
            if (!proceed) {
                this.updateStatus(`Save as .op1 cancelled (active target: ${profile.displayName}).`);
                return;
            }
            this.saveOrganiserOptions({ targetModel: "organiser1" });
            if (this.simRunner && typeof this.simRunner.setTargetModel === "function") {
                this.simRunner.setTargetModel("organiser1");
            }
            this.syncTargetModelUI();
            this.compileSource(false);
        }

        const defaultName = this.getExportFilename("op1");
        const input = prompt("Save Organiser I .op1 Datapak As:", defaultName);
        if (input === null) {
            return;
        }

        let filename = input.trim();
        if (!filename) {
            filename = defaultName;
        } else if (!/\.op1$/i.test(filename)) {
            filename += ".op1";
        }

        this.currentPackFilename = filename;
        this.pack.name = this.getCleanPackTitle(filename);

        if (!this.pack.isDataPack()) {
            this.compileSource(false);
        }
        const data = this.pack.exportOP1();
        this.saveBlob(data, filename, "application/octet-stream");
        this.updatePackStatus();
        this.updateStatus(`Saved "${filename}"`);
    }

    downloadPackOPK() {
        const profile = this.getTargetProfile();
        if (!profile.isOrg2) {
            const proceed = confirm(
                `Active target is Organiser I (which uses .op1 format).\n\n` +
                `Switch target model to Organiser II XP and recompile as an Organiser II .opk pack?`
            );
            if (!proceed) {
                this.updateStatus("Save as .opk cancelled (active target: Organiser I).");
                return;
            }
            this.saveOrganiserOptions({ targetModel: "xp" });
            if (this.simRunner && typeof this.simRunner.setTargetModel === "function") {
                this.simRunner.setTargetModel("xp");
            }
            this.syncTargetModelUI();
        }
        const defaultName = this.getExportFilename("opk");
        const input = prompt("Save Organiser II .opk Data pack As:", defaultName);
        if (input === null) {
            return;
        }

        let filename = input.trim();
        if (!filename) {
            filename = defaultName;
        } else if (!/\.opk$/i.test(filename)) {
            filename += ".opk";
        }

        this.currentPackFilename = filename;
        this.pack.name = this.getCleanPackTitle(filename);
        this.compileSource(false);
        const data = this.pack.exportOPK();
        this.saveBlob(data, filename, "application/octet-stream");
        this.updatePackStatus();
        this.updateStatus(`Saved "${filename}" (${data.length} bytes)`);
    }

    downloadPackBin() {
        if (!this.pack.isDataPack()) {
            this.compileSource(false);
        }
        const data = this.pack.exportBin();
        const filename = this.getExportFilename("bin");
        this.saveBlob(data, filename, "application/octet-stream");
        this.updateStatus(`Saved "${filename}"`);
    }

    downloadPackHex(mapped = false) {
        const profile = this.getTargetProfile();
        if (mapped && !profile.supportsMappedHex) {
            this.updateStatus(`Datapak Mapped Intel HEX is only applicable to Organiser I. Exported standard Intel HEX instead.`, false);
            mapped = false;
        }
        if (!this.pack.isDataPack()) {
            this.compileSource(false);
        }
        const hex = (profile.isOrg2 && this.compilerOrg2)
            ? this.compilerOrg2.toIntelHex(this.pack.data)
            : this.compiler.toIntelHex(this.pack.data, mapped, this.pack.capacity, this.pack.pagingMode);
        const blob = new Blob([hex], { type: "text/plain" });
        const base = this.getExportBaseName();
        const filename = mapped ? `${base}_datapak_mapped.hex` : `${base}.hex`;
        this.saveBlob(blob, filename, "text/plain");
        this.updateStatus(`Exported ${mapped ? "Datapak Mapped" : "Classic"} Intel HEX "${filename}"`);
    }

    downloadSourceCode() {
        const blob = new Blob([this.sourceCode], { type: "text/plain" });
        this.saveBlob(blob, this.currentSourceFile, "text/plain");
        this.updateStatus(`Saved Forth source "${this.currentSourceFile}"`);
    }

    downloadCombinedSource() {
        const bundle = this.getCombinedSourceBundle();
        const base = this.getExportBaseName();
        const filename = `${base}_combined.fth`;
        const exportWarnings = [];
        const exportSource = this.preprocessSourceForActiveTarget(bundle.combinedSource, exportWarnings);
        if (exportWarnings.length > 0 && this.replConsole) {
            exportWarnings.forEach(w => this.replConsole.log(`[WARN] ${w}\n`));
        }
        this.saveBlob(new Blob([exportSource], { type: "text/plain" }), filename, "text/plain");
        this.updateStatus(`Exported combined Forth source "${filename}" (${bundle.enabledCount} module(s))`);
    }

    downloadProjectBundle() {
        this.saveProjectBundle();
        const orgOpts = this.organiserOptions || this.getDefaultOrganiserOptions();
        const payload = {
            schemaVersion: 1,
            name: this.pack ? this.pack.name : "FORTH_BOOT",
            targetModel: orgOpts.targetModel || "organiser1",
            capacity: this.pack ? this.pack.capacity : 16384,
            pagingMode: this.pack ? this.pack.pagingMode : "linear",
            modules: ((this.projectBundle && this.projectBundle.modules) || []).map(m => ({
                id: m.id,
                name: m.name,
                enabled: m.enabled !== false,
                content: m.content
            })),
            activeModuleId: this.projectBundle ? this.projectBundle.activeModuleId : undefined
        };
        const base = this.getExportBaseName();
        const filename = `${base}.orgforth.json`;
        this.saveBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), filename, "application/json");
        this.updateStatus(`Saved Project Bundle "${filename}" (${payload.modules.length} module(s))`);
    }

    saveBlob(blobOrBytes, filename, mimeType) {
        const blob = blobOrBytes instanceof Blob ? blobOrBytes : new Blob([blobOrBytes], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    reconcileTargetModelFromPack(filename = "") {
        if (!this.pack) return;
        const sig = this.pack.getSignature();
        const isOrg1Pack = (sig === 0x03 || sig === 0xFC);
        const isOrg2Pack = (sig === 0x01 || sig === 0x02 || sig === 0x04);
        const profile = this.getTargetProfile();

        if (isOrg1Pack && profile.isOrg2) {
            this.saveOrganiserOptions({ targetModel: "organiser1" });
            if (this.simRunner && typeof this.simRunner.setTargetModel === "function") {
                this.simRunner.setTargetModel("organiser1");
            }
            this.syncTargetModelUI();
            this.updateStatus(`Loaded Organiser I pack "${filename}". Switched target model to Organiser I.`);
        } else if (isOrg2Pack && !profile.isOrg2) {
            this.saveOrganiserOptions({ targetModel: "xp" });
            if (this.simRunner && typeof this.simRunner.setTargetModel === "function") {
                this.simRunner.setTargetModel("xp");
            }
            this.syncTargetModelUI();
            this.updateStatus(`Loaded Organiser II pack "${filename}". Switched target model to Organiser II XP.`);
        }
    }

    loadPackBuffer(arrayBuffer, fileName, actionVerb = "Loaded") {
        try {
            let raw = new Uint8Array(arrayBuffer);
            this.currentPackFilename = fileName;
            if (raw.length > 0 && raw[0] === 0x3A) {
                const text = new TextDecoder().decode(raw);
                raw = this.compiler.parseIntelHex(text);
                if (fileName.toLowerCase().includes("mapped") || (raw.length >= 32768 && raw[0] === 0xFC && raw[1] === 0xDF)) {
                    raw = this.compiler.mapDatapakToLogical(raw, raw.length);
                }
            } else if (raw.length >= 32768 && raw[0] === 0xFC && raw[1] === 0xDF) {
                raw = this.compiler.mapDatapakToLogical(raw, raw.length);
            }
            this.pack.loadBytes(raw, fileName);
            this.reconcileTargetModelFromPack(fileName);
            if (this.memoryMapView) {
                this.memoryMapView.setPack(this.pack);
                this.memoryMapView.render();
            }
            this.updatePackStatus();
            this.switchTab("memory");
            this.updateStatus(`${actionVerb} pack: ${fileName} (${this.pack.capacity / 1024} KB)`);
        } catch (err) {
            this.updateStatus(`Failed to load pack '${fileName}': ${err.message}`, true);
        }
    }

    handlePackFileSelected(e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => this.loadPackBuffer(event.target.result, file.name, "Loaded");
        reader.onerror = () => this.updateStatus(`Failed to read file '${file.name}'`, true);
        reader.readAsArrayBuffer(file);
    }

    handleSourceFileSelected(e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            this.sourceCode = event.target.result;
            this.currentSourceFile = file.name;
            const activeMod = this.getActiveModule();
            if (activeMod) {
                activeMod.name = file.name;
                activeMod.content = this.sourceCode;
            }
            if (this.engine) {
                this.engine.abort();
                if (this.moduleBreakpoints) this.moduleBreakpoints.clear();
                this.activeRunLineMap = null;
                this.engine.clearBreakpoints();
                this.engine.reset();
            }
            this.isRunningForth = false;
            this.debugActiveLoc = null;
            if (this.foldManager) {
                this.foldManager.onFileLoaded(this.currentSourceFile, this.sourceCode);
            }
            if (this.editorTextarea) {
                this.renderEditorProjection(true);
            }
            this.updateDebugBarUI();
            this.updateStatus(`Loaded Forth source: ${file.name}`);

            // Defer heavy compile, storage serialization & inspector refresh so the editor paints immediately
            requestAnimationFrame(() => {
                setTimeout(() => {
                    this.saveProjectBundle();
                    this.renderSidebarSourceFiles();
                    this.compileSource(false);
                    this.renderDebugInspector();
                }, 0);
            });
        };
        reader.readAsText(file);
        e.target.value = "";
    }

    handleModuleFilesSelected(e) {
        const files = Array.from(e.target.files || []);
        if (files.length > 0) {
            this.importModuleFiles(files);
        }
        e.target.value = "";
    }

    async importModuleFiles(files) {
        if (!this.projectBundle) return;
        const current = this.getActiveModule();
        if (current) current.content = this.sourceCode;

        const sorted = Array.from(files).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        let lastAddedId = null;
        for (const file of sorted) {
            const content = await file.text();
            const existing = this.projectBundle.modules.find(m => m.name.toLowerCase() === file.name.toLowerCase());
            if (existing) {
                existing.content = content;
                existing.enabled = true;
                lastAddedId = existing.id;
            } else {
                const newMod = {
                    id: this.nextModuleId(),
                    name: file.name,
                    enabled: true,
                    content
                };
                this.projectBundle.modules.push(newMod);
                lastAddedId = newMod.id;
            }
        }
        if (lastAddedId) {
            this.selectModule(lastAddedId, true);
            this.compileSource(false);
        }
        this.updateStatus(`Imported ${sorted.length} Forth module(s) into project bundle.`);
    }

    handleBundleFileSelected(e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const parsed = JSON.parse(event.target.result);
                this.applyProjectBundleObject(parsed, file.name);
            } catch (err) {
                this.updateStatus(`Invalid project bundle "${file.name}": ${err.message}`, true);
            }
        };
        reader.readAsText(file);
        e.target.value = "";
    }

    applyProjectBundleObject(parsed, filename = "bundle.orgforth.json") {
        if (!parsed || !Array.isArray(parsed.modules) || parsed.modules.length === 0) {
            throw new Error("Bundle must contain a non-empty 'modules' array.");
        }
        const modules = parsed.modules.map((m, idx) => ({
            id: m.id || `mod-${idx + 1}`,
            name: String(m.name || `module_${idx + 1}.fth`),
            enabled: m.enabled !== false,
            content: String(m.content || "")
        }));
        const activeModuleId = modules.some(m => m.id === parsed.activeModuleId) ? parsed.activeModuleId : modules[0].id;
        this.projectBundle = {
            schemaVersion: 1,
            name: parsed.name || "FORTH_BOOT",
            modules,
            activeModuleId
        };

        if (parsed.capacity && this.pack) {
            const cap = parseInt(parsed.capacity, 10) || this.pack.capacity;
            const pm = parsed.pagingMode === "paged" || parsed.pagingMode === "linear"
                ? parsed.pagingMode
                : (cap >= 32768 ? "paged" : "linear");
            this.pack = new PackModel(cap, parsed.name || this.pack.name, pm);
            if (this.memoryMapView) this.memoryMapView.setPack(this.pack);
        }
        if (parsed.targetModel) {
            this.saveOrganiserOptions({ targetModel: parsed.targetModel });
            if (this.simRunner && typeof this.simRunner.setTargetModel === "function") {
                this.simRunner.setTargetModel(parsed.targetModel);
            }
            this.syncTargetModelUI();
        }

        const active = this.getActiveModule();
        this.currentSourceFile = active.name;
        this.sourceCode = active.content;
        if (this.engine) {
            this.engine.abort();
            if (this.moduleBreakpoints) this.moduleBreakpoints.clear();
            this.activeRunLineMap = null;
            this.engine.clearBreakpoints();
            this.engine.reset();
        }
        this.isRunningForth = false;
        this.debugActiveLoc = null;
        if (this.foldManager) this.foldManager.onFileLoaded(this.currentSourceFile, this.sourceCode);
        if (this.editorTextarea) this.renderEditorProjection(true);
        this.saveProjectBundle();
        this.renderSidebarSourceFiles();
        this.compileSource(false);
        this.updateDebugBarUI();
        this.renderDebugInspector();
        this.updateStatus(`Loaded Project Bundle "${filename}" (${modules.length} module(s)).`);
    }

    handleDroppedFile(file) {
        if (file.name.endsWith(".orgforth.json") || file.name.endsWith(".json")) {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    this.applyProjectBundleObject(JSON.parse(e.target.result), file.name);
                } catch (err) {
                    this.updateStatus(`Invalid project bundle "${file.name}": ${err.message}`, true);
                }
            };
            reader.readAsText(file);
        } else if (file.name.endsWith(".fth") || file.name.endsWith(".4th") || file.name.endsWith(".txt")) {
            const reader = new FileReader();
            reader.onload = (e) => {
                this.sourceCode = e.target.result;
                this.currentSourceFile = file.name;
                const activeMod = this.getActiveModule();
                if (activeMod) {
                    activeMod.name = file.name;
                    activeMod.content = this.sourceCode;
                }
                if (this.engine) {
                    this.engine.abort();
                    if (this.moduleBreakpoints) this.moduleBreakpoints.clear();
                    this.activeRunLineMap = null;
                    this.engine.clearBreakpoints();
                    this.engine.reset();
                }
                this.isRunningForth = false;
                this.debugActiveLoc = null;
                if (this.foldManager) {
                    this.foldManager.onFileLoaded(this.currentSourceFile, this.sourceCode);
                }
                if (this.editorTextarea) {
                    this.renderEditorProjection(true);
                }
                this.saveProjectBundle();
                this.renderSidebarSourceFiles();
                this.compileSource(false);
                this.updateDebugBarUI();
                this.renderDebugInspector();
                this.updateStatus(`Dropped source: ${file.name}`);
            };
            reader.readAsText(file);
        } else {
            const reader = new FileReader();
            reader.onload = (e) => this.loadPackBuffer(e.target.result, file.name, "Dropped");
            reader.onerror = () => this.updateStatus(`Failed to read dropped file '${file.name}'`, true);
            reader.readAsArrayBuffer(file);
        }
    }

    updatePackStatus() {
        const analysis = this.pack.analyzeRegions();
        const checksums = this.pack.getChecksums();
        const isOrg2 = typeof this.pack.isOrganiser2Pack === 'function' ? this.pack.isOrganiser2Pack() : (this.pack.targetDevice === 'organiser2');

        if (this.statusPack) {
            const profile = this.getTargetProfile();
            const archStr = isOrg2
                ? `OPK ${profile.id.toUpperCase()}`
                : (this.pack.pagingMode === 'paged' ? 'Paged' : 'Linear');
            this.statusPack.textContent = `${this.pack.name} (${this.pack.capacity / 1024}KB ${archStr}) [Used: ${analysis.usedBytes}B, Free: ${analysis.freeBytes}B]`;
        }
        if (this.statusChecksum) {
            this.statusChecksum.textContent = `CRC16: ${checksums.crc16} | Sum16: ${checksums.additiveChecksum}`;
        }
        this.renderSidebarPackLayout();
    }

    renderSidebarPackLayout() {
        const container = document.getElementById("sidebar-pack-tree-nodes");
        if (!container || !this.pack) return;

        const analysis = this.pack.analyzeRegions();
        const capKb = this.pack.capacity / 1024;
        const packName = this.pack.name || "UNTITLED";
        const isOrg2 = typeof this.pack.isOrganiser2Pack === 'function' ? this.pack.isOrganiser2Pack() : (this.pack.targetDevice === 'organiser2');
        const archStr = isOrg2 ? 'OPK' : (this.pack.pagingMode === 'paged' ? 'Paged' : 'Linear');

        let nodesHtml = "";

        // Root Pack Node
        const packIcon = this.pack.isDataPack() ? "hard-drive" : (this.pack.isBlank() ? "disc" : "package");
        nodesHtml += `
            <div class="tree-node active" data-view="memory" data-region="overview">
                <i data-lucide="${packIcon}"></i>
                <span id="sidebar-pack-name">${packName}</span>
                <span class="tree-badge">${capKb} KB ${archStr}</span>
            </div>
        `;

        if (this.pack.isDataPack()) {
            const records = (analysis.records && analysis.records.length > 0) ? analysis.records : (typeof this.pack.parseDataRecords === 'function' ? this.pack.parseDataRecords() : []);
            const activeCount = records.filter(r => !r.isDeleted).length;

            // 1. Pack Header ($00..$09)
            nodesHtml += `
                <div class="tree-node" data-view="memory" data-region="header" style="padding-left: 24px;">
                    <i data-lucide="shield-check"></i>
                    <span>Pack Header ($00..$09)</span>
                    <button class="tree-popout-btn" data-popout-region="header" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
            `;

            // 2. Linear Records Chain ($000A..)
            nodesHtml += `
                <div class="tree-node" data-view="memory" data-region="records" style="padding-left: 24px;">
                    <i data-lucide="database"></i>
                    <span>Data Records ($000A..)</span>
                    <span class="tree-badge" style="margin-left: auto; margin-right: 4px;">${records.length} recs</span>
                    <button class="tree-popout-btn" data-popout-region="records" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
            `;

            // 3. Child nodes for individual records (show up to 50 records)
            const escAttr = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
            const displayCount = Math.min(50, records.length);
            for (let i = 0; i < displayCount; i++) {
                const rec = records[i];
                const recIcon = rec.isDeleted ? "trash-2" : (rec.type === "popl_name" ? "terminal" : (rec.type === "popl_code" ? "code" : "file-text"));
                const rawSnippet = rec.text ? (rec.text.length > 16 ? rec.text.slice(0, 16) + "..." : rec.text) : `Record $${rec.offset.toString(16).toUpperCase()}`;
                nodesHtml += `
                    <div class="tree-node" data-view="memory" data-region="record_${rec.index}" data-offset="${rec.offset}" style="padding-left: 36px; font-size: 11px;">
                        <i data-lucide="${recIcon}"></i>
                        <span title="${escAttr(rec.text || 'Record ' + rec.index)}">#${rec.index}: ${escAttr(rawSnippet)}</span>
                        <span class="tree-badge" style="margin-left: auto; font-size: 9px;">$${rec.offset.toString(16).padStart(4, "0").toUpperCase()}</span>
                    </div>
                `;
            }
            if (records.length > 50) {
                nodesHtml += `
                    <div class="tree-node" data-view="memory" data-region="records" style="padding-left: 36px; font-size: 11px; color: #888;">
                        <i data-lucide="more-horizontal"></i>
                        <span>... and ${records.length - 50} more records</span>
                    </div>
                `;
            }

            // 4. Free EPROM Space
            nodesHtml += `
                <div class="tree-node" data-view="memory" data-region="free" style="padding-left: 24px;">
                    <i data-lucide="galaxy"></i>
                    <span>Free Space ($FF)</span>
                    <span class="tree-badge" style="margin-left: auto; margin-right: 4px;">${analysis.freeBytes.toLocaleString()} B</span>
                    <button class="tree-popout-btn" data-popout-region="free" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
            `;
        } else if (this.pack.isBlank()) {
            // Blank EPROM
            nodesHtml += `
                <div class="tree-node" data-view="memory" data-region="header" style="padding-left: 24px;">
                    <i data-lucide="shield-check"></i>
                    <span>Erased Header ($00..$09)</span>
                    <button class="tree-popout-btn" data-popout-region="header" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
                <div class="tree-node" data-view="memory" data-region="free" style="padding-left: 24px;">
                    <i data-lucide="galaxy"></i>
                    <span>Free UV EPROM Space</span>
                    <span class="tree-badge" style="margin-left: auto; margin-right: 4px;">${analysis.freeBytes.toLocaleString()} B</span>
                    <button class="tree-popout-btn" data-popout-region="free" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
            `;
        } else if (this.pack.isBootable()) {
            // Forth Bootable Application Pack ($03)
            const bootVer = analysis.bootloaderVerification;
            const bootBadgeHtml = (bootVer && bootVer.isBootable && bootVer.badge)
                ? `<span class="tree-badge ${bootVer.badgeClass}" style="margin-left: auto; margin-right: 4px; font-size: 9px; padding: 1px 5px;" title="${bootVer.profile ? bootVer.profile.name + ' (' + bootVer.profile.source + ')' : ''}">${bootVer.badge}</span>`
                : "";

            const engVer = analysis.engineVerification;
            const engBadgeHtml = (engVer && engVer.hasEngine && engVer.badge)
                ? `<span class="tree-badge ${engVer.badgeClass}" style="margin-left: auto; margin-right: 4px; font-size: 9px; padding: 1px 5px;" title="${engVer.profile ? engVer.profile.name + ' (' + engVer.profile.source + ')' : ''}">${engVer.badge}</span>`
                : "";

            nodesHtml += `
                <div class="tree-node" data-view="memory" data-region="header" style="padding-left: 24px;">
                    <i data-lucide="shield-check"></i>
                    <span>Pack Header ($00)</span>
                    <button class="tree-popout-btn" data-popout-region="header" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
                <div class="tree-node" data-view="memory" data-region="bootloader" style="padding-left: 24px;">
                    <i data-lucide="file-badge"></i>
                    <span>Bootloader ($4006)</span>
                    ${bootBadgeHtml}
                    <button class="tree-popout-btn" data-popout-region="bootloader" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
                <div class="tree-node" data-view="memory" data-region="engine" style="padding-left: 24px;">
                    <i data-lucide="cpu"></i>
                    <span>Forth Engine ($41FD)</span>
                    ${engBadgeHtml}
                    <button class="tree-popout-btn" data-popout-region="engine" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
                <div class="tree-node" data-view="memory" data-region="tokens" style="padding-left: 24px;">
                    <i data-lucide="binary"></i>
                    <span>Dictionary Tokens</span>
                    <button class="tree-popout-btn" data-popout-region="tokens" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
                <div class="tree-node" data-view="memory" data-region="menu" style="padding-left: 24px;">
                    <i data-lucide="layout-grid"></i>
                    <span>OS Menu Table ($0833)</span>
                    <button class="tree-popout-btn" data-popout-region="menu" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
                <div class="tree-node" data-view="memory" data-region="free" style="padding-left: 24px;">
                    <i data-lucide="galaxy"></i>
                    <span>Free Space ($FF)</span>
                    <span class="tree-badge" style="margin-left: auto; margin-right: 4px;">${analysis.freeBytes.toLocaleString()} B</span>
                    <button class="tree-popout-btn" data-popout-region="free" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
            `;
        } else if (isOrg2 && Array.isArray(analysis.regions) && analysis.regions.length > 0) {
            const iconByType = {
                header: "shield-check",
                code: "cpu",
                dict: "binary",
                forth: "file-code",
                free: "galaxy"
            };
            const escHtml = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
            analysis.regions.forEach((reg, idx) => {
                const icon = iconByType[reg.type] || "layers";
                const addrHex = `$${reg.start.toString(16).padStart(4, "0").toUpperCase()}`;
                const badgeText = reg.type === "free"
                    ? `${analysis.freeBytes.toLocaleString()} B`
                    : `${(reg.used !== undefined ? reg.used : (reg.end - reg.start + 1)).toLocaleString()} B`;
                nodesHtml += `
                    <div class="tree-node" data-view="memory" data-region="org2_${idx}" data-offset="${reg.start}" style="padding-left: 24px;" title="${escHtml(reg.description || reg.name)}">
                        <i data-lucide="${icon}"></i>
                        <span>${escHtml(reg.name)}</span>
                        <span class="tree-badge" style="margin-left: auto; font-size: 9px;">${addrHex} &bull; ${badgeText}</span>
                    </div>
                `;
            });
        } else {
            // Custom Cartridge / Psion Organiser II Datapak ($01, $02, etc.)
            nodesHtml += `
                <div class="tree-node" data-view="memory" data-region="header" style="padding-left: 24px;">
                    <i data-lucide="shield-check"></i>
                    <span>Cartridge Header ($00..$09)</span>
                    <button class="tree-popout-btn" data-popout-region="header" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
                <div class="tree-node" data-view="memory" data-region="overview" style="padding-left: 24px;">
                    <i data-lucide="binary"></i>
                    <span>Cartridge Binary Data</span>
                    <span class="tree-badge" style="margin-left: auto; margin-right: 4px;">${analysis.usedBytes.toLocaleString()} B</span>
                </div>
                <div class="tree-node" data-view="memory" data-region="free" style="padding-left: 24px;">
                    <i data-lucide="galaxy"></i>
                    <span>Free Space ($FF)</span>
                    <span class="tree-badge" style="margin-left: auto; margin-right: 4px;">${analysis.freeBytes.toLocaleString()} B</span>
                    <button class="tree-popout-btn" data-popout-region="free" title="Open in separate window">
                        <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    </button>
                </div>
            `;
        }

        container.innerHTML = nodesHtml;
        this.bindSidebarTreeEvents(container);

        if (typeof lucide !== 'undefined' && lucide.createIcons) {
            lucide.createIcons();
        }
    }

    bindSidebarTreeEvents(container) {
        if (!container) return;
        container.querySelectorAll(".tree-node[data-view]").forEach(node => {
            node.addEventListener("click", () => {
                document.querySelectorAll(".tree-node").forEach(n => n.classList.remove("active"));
                node.classList.add("active");
                const view = node.getAttribute("data-view");
                const region = node.getAttribute("data-region");
                const offsetAttr = node.getAttribute("data-offset");
                const targetOffset = offsetAttr ? parseInt(offsetAttr, 10) : undefined;

                this.switchTab(view);
                if (view === "memory" && this.memoryMapView) {
                    if (region && region !== "overview") {
                        this.memoryMapView.inspectRegion(region, targetOffset);
                    } else {
                        this.memoryMapView.inspectRegion(null);
                    }
                }
            });
        });

        container.querySelectorAll(".tree-popout-btn[data-popout-region]").forEach(btn => {
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                const reg = btn.getAttribute("data-popout-region");
                if (this.memoryMapView) {
                    this.memoryMapView.openFloatingRegionWindow(reg);
                }
            });
        });
    }

    updateStatus(msg, isError = false) {
        if (this.statusMsg) {
            this.statusMsg.textContent = msg;
            if (isError) {
                this.statusMsg.style.backgroundColor = "#c62828";
                this.statusMsg.style.color = "#ffffff";
                this.statusMsg.style.padding = "1px 8px";
                this.statusMsg.style.borderRadius = "3px";
                this.statusMsg.style.fontWeight = "600";
            } else {
                this.statusMsg.style.backgroundColor = "transparent";
                this.statusMsg.style.color = "inherit";
                this.statusMsg.style.padding = "0";
                this.statusMsg.style.borderRadius = "0";
                this.statusMsg.style.fontWeight = "normal";
            }
        }
    }

    toggleTheme() {
        const themes = ["dark", "light", "antigravity"];
        let nextIdx = (themes.indexOf(this.theme) + 1) % themes.length;
        this.applyTheme(themes[nextIdx]);
    }

    applyTheme(themeName) {
        this.theme = themeName;
        document.documentElement.setAttribute("data-theme", themeName);
        localStorage.setItem("Org-Forth-theme", themeName);
        this.updateStatus(`Theme changed to: ${themeName}`);
    }

    openNewPackModal() {
        const profile = this.getTargetProfile();
        const isOrg2 = profile.isOrg2;
        const capOptionsHtml = isOrg2
            ? `
                <option value="8192:linear">8 KB Datapak / Rampack</option>
                <option value="16384:linear" selected>16 KB Datapak</option>
                <option value="32768:paged">32 KB Datapak / Rampack</option>
                <option value="65536:paged">64 KB Datapak / Rampack</option>
                <option value="131072:paged">128 KB Datapak</option>
            `
            : `
                <option value="8192:linear">8 KB Linear (2764 UV EPROM)</option>
                <option value="16384:linear" selected>16 KB Linear (27128 UV EPROM)</option>
                <option value="32768:paged">32 KB Paged (27256 UV EPROM)</option>
                <option value="32768:linear">32 KB Linear (27256 UV EPROM)</option>
                <option value="65536:paged">64 KB Paged (27512 UV EPROM)</option>
                <option value="65536:linear">64 KB Linear (27512 UV EPROM)</option>
            `;
        const typeOptionsHtml = isOrg2
            ? `
                <option value="boot" selected>Bootable Forth OPK Pack ($02 EPROM / DV$BOOT)</option>
            `
            : `
                <option value="boot" selected>Bootable Application Pack ($03) with Relocatable Bootloader</option>
                <option value="data">Standard Storage Data Pack ($FC)</option>
            `;

        const html = `
            <div class="form-group">
                <label>Target Device:</label>
                <input type="text" class="form-control" value="${profile.displayName} (.${profile.packExt})" disabled>
            </div>
            <div class="form-group">
                <label>Pack Title (max 8 characters):</label>
                <input type="text" id="modal-pack-title" class="form-control" value="FORTHAPP" maxlength="8">
            </div>
            <div class="form-group">
                <label>${isOrg2 ? 'Capacity:' : 'Capacity & Architecture:'}</label>
                <select id="modal-pack-cap" class="form-control">
                    ${capOptionsHtml}
                </select>
            </div>
            <div class="form-group">
                <label>Pack Type:</label>
                <select id="modal-pack-type" class="form-control">
                    ${typeOptionsHtml}
                </select>
            </div>
        `;
        this.showModal(`Create New ${profile.displayName} Data Pack (.${profile.packExt})`, html, () => {
            const title = (document.getElementById("modal-pack-title").value || "FORTHAPP").toUpperCase();
            const val = document.getElementById("modal-pack-cap").value;
            const packType = document.getElementById("modal-pack-type").value;
            const [capStr, modeStr] = val.includes(":") ? val.split(":") : [val, parseInt(val, 10) >= 32768 ? "paged" : "linear"];
            const cap = parseInt(capStr, 10);
            const pagingMode = modeStr || (cap >= 32768 ? 'paged' : 'linear');
            this.pack = new PackModel(cap, title, pagingMode);
            this.pack.targetDevice = isOrg2 ? "organiser2" : "organiser1";
            this.savePackType();
            this.currentPackFilename = null;
            if (this.memoryMapView) this.memoryMapView.setPack(this.pack);
            if (!isOrg2 && packType === "data") {
                const maxAddr = cap - 1;
                this.pack.programBlock(0, [0xFC, (maxAddr >> 8) & 0xFF, maxAddr & 0xFF, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
            } else {
                this.compileSource(false);
            }
            this.updatePackStatus();
            if (this.memoryMapView) {
                this.memoryMapView.render();
                this.memoryMapView.updateAllFloatingWindows();
            }
            this.updateStatus(`Created new ${cap / 1024}KB ${isOrg2 ? 'OPK' : (pagingMode === 'paged' ? 'Paged' : 'Linear')} pack: ${title}`);
        });
    }

    openPackPropertiesModal() {
        const analysis = this.pack.analyzeRegions();
        const checksums = this.pack.getChecksums();
        const bootVerif = analysis.bootloaderVerification;
        const engVerif = analysis.engineVerification;
        const isOrg2 = typeof this.pack.isOrganiser2Pack === 'function' ? this.pack.isOrganiser2Pack() : (this.pack.targetDevice === 'organiser2');
        const sig = this.pack.getSignature();
        const org2Types = { 0x01: "ROM", 0x02: "EPROM", 0x04: "RAM" };
        const sigDesc = this.pack.isBootable()
            ? "Bootable Application ($03)"
            : this.pack.isDataPack()
                ? "Data Pack ($FC)"
                : isOrg2
                    ? `Organiser II Datapak ($${sig.toString(16).padStart(2, "0").toUpperCase()} ${org2Types[sig] || 'Pack'})`
                    : "Erased";

        let bootSectionHtml = '';
        if (isOrg2) {
            const orgOpts = this.organiserOptions || this.getDefaultOrganiserOptions();
            bootSectionHtml = `
                <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #333;">
                    <strong style="color: #61afef; font-size: 13px;">Organiser II DV$BOOT &amp; ACMENU.BIN Metadata</strong>
                    <p style="margin: 3px 0;"><strong>Target Model:</strong> ${this.getTargetProfile().displayName}</p>
                    <p style="margin: 3px 0;"><strong>Execution Mode:</strong> ${orgOpts.execMode === 'ram' ? 'RAM-Resident ([02 80] Block)' : 'In-Situ Pack Streaming (PK$READ 32B Cache)'}</p>
                    <p style="margin: 3px 0;"><strong>Export Format:</strong> Psion Organiser II .opk (${this.pack.eopOffset ? this.pack.eopOffset + 6 : 'trimmed'} bytes)</p>
                </div>
            `;
        } else if (bootVerif && bootVerif.isBootable) {
            const badgeHtml = typeof BootloaderVerifier !== 'undefined' ? BootloaderVerifier.renderBadge(bootVerif) : `<span class="tree-badge">${bootVerif.badge}</span>`;
            bootSectionHtml = `
                <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #333;">
                    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                        <strong style="color: #61afef; font-size: 13px;">Bootloader Integrity & Verification</strong>
                        ${badgeHtml}
                    </div>
                    <p style="margin: 3px 0;"><strong>Identified Profile:</strong> ${bootVerif.profile.name} (${bootVerif.profile.type})</p>
                    <p style="margin: 3px 0;"><strong>Catalog Source:</strong> ${bootVerif.profile.source}</p>
                    <p style="margin: 3px 0;"><strong>Match Status:</strong> ${bootVerif.matchKind === 'exact' ? '<span style="color: #4ec9b0;">Exact Reference Checksum Match</span>' : (bootVerif.matchKind === 'dynamic_verified' ? '<span style="color: #4ec9b0;">Dynamic Safe Invariants Verified</span>' : '<span style="color: #dcdcaa;">Custom / Modified Stub</span>')}</p>
                    <p style="margin: 3px 0; font-family: monospace; font-size: 11px;"><strong>Stub CRC-16:</strong> ${bootVerif.checksums.crc16} | <strong>Sum16:</strong> ${bootVerif.checksums.sum16}</p>
                    <p style="margin: 3px 0; font-family: monospace; font-size: 10px; color: #8ba2c4; word-break: break-all;"><strong>SHA-256:</strong> ${bootVerif.checksums.sha256}</p>
                </div>
            `;
        } else if (bootVerif && !bootVerif.isBootable) {
            bootSectionHtml = `
                <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #333;">
                    <strong style="color: #888;">Bootloader:</strong> <span style="color: #aaa;">Cartridge does not contain a bootable 6301 stub (Non-bootable pack).</span>
                </div>
            `;
        }

        let engineSectionHtml = '';
        if (engVerif && engVerif.hasEngine) {
            const badgeHtml = typeof EngineVerifier !== 'undefined' ? EngineVerifier.renderBadge(engVerif) : `<span class="tree-badge">${engVerif.badge}</span>`;
            engineSectionHtml = `
                <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #333;">
                    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                        <strong style="color: #e5c07b; font-size: 13px;">Forth Engine Integrity & Verification</strong>
                        ${badgeHtml}
                    </div>
                    <p style="margin: 3px 0;"><strong>Identified Profile:</strong> ${engVerif.profile.name} (${engVerif.profile.type})</p>
                    <p style="margin: 3px 0;"><strong>Catalog Source:</strong> ${engVerif.profile.source}</p>
                    <p style="margin: 3px 0;"><strong>Match Status:</strong> ${engVerif.matchKind === 'exact' ? '<span style="color: #4ec9b0;">Exact Reference Checksum Match</span>' : (engVerif.matchKind === 'dynamic_verified' ? '<span style="color: #4ec9b0;">Dynamic Safe Invariants Verified</span>' : '<span style="color: #dcdcaa;">Custom / Modified Engine</span>')}</p>
                    <p style="margin: 3px 0; font-family: monospace; font-size: 11px;"><strong>Engine Stream:</strong> Cartridge $${engVerif.cartOffset.toString(16).padStart(4, "0").toUpperCase()} &rarr; RAM $${engVerif.ramDest.toString(16).padStart(4, "0").toUpperCase()} (${engVerif.streamLen} B)</p>
                    <p style="margin: 3px 0; font-family: monospace; font-size: 11px;"><strong>Engine CRC-16:</strong> ${engVerif.checksums.crc16} | <strong>Sum16:</strong> ${engVerif.checksums.sum16}</p>
                    <p style="margin: 3px 0; font-family: monospace; font-size: 10px; color: #8ba2c4; word-break: break-all;"><strong>SHA-256:</strong> ${engVerif.checksums.sha256}</p>
                </div>
            `;
        } else if (bootVerif && bootVerif.isBootable && (!engVerif || !engVerif.hasEngine)) {
            engineSectionHtml = `
                <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #333;">
                    <strong style="color: #888;">Forth Engine:</strong> <span style="color: #aaa;">No Stage 2 Forth ITC Engine detected on this cartridge.</span>
                </div>
            `;
        }

        const html = `
            <div style="font-size: 13px; line-height: 1.8;">
                <p><strong>Pack Title:</strong> ${this.pack.name}</p>
                <p><strong>Physical EPROM Capacity:</strong> ${this.pack.capacity / 1024} KB (${this.pack.capacity} bytes) — ${isOrg2 ? 'Organiser II OPK' : ((this.pack.pagingMode ? (this.pack.pagingMode.charAt(0).toUpperCase() + this.pack.pagingMode.slice(1)) : 'Linear') + ' Architecture')}</p>
                <p><strong>Signature Byte:</strong> $${sig.toString(16).padStart(2, "0").toUpperCase()} (${sigDesc})</p>
                <p><strong>Programmed Bytes:</strong> ${analysis.usedBytes.toLocaleString()} bytes</p>
                <p><strong>Free Unprogrammed Space:</strong> ${analysis.freeBytes.toLocaleString()} bytes</p>
                <p><strong>Programmed Bits (0s):</strong> ${checksums.programmedBits.toLocaleString()} / ${checksums.totalBits.toLocaleString()} (${checksums.burnPercentage}%)</p>
                <p><strong>Cartridge CRC-16:</strong> ${checksums.crc16}</p>
                <p><strong>Cartridge Sum16:</strong> ${checksums.additiveChecksum}</p>
                ${bootSectionHtml}
                ${engineSectionHtml}
            </div>
        `;
        this.showModal("Datapak Physical Properties", html);
    }

    openForthDictModal() {
        const rawWords = this.engine ? this.engine.dictionary : [];
        // Sort words alphabetically by name
        const words = [...rawWords].sort((a, b) => a.name.localeCompare(b.name));

        const engineAddrMap = {
            "DUP": "$4225",
            "DROP": "$422C",
            "SWAP": "$4207",
            "OVER": "$4210",
            "+": "$4280",
            "-": "$4288",
            "*": "$4290",
            "/": "$4298",
            "@": "$42A0",
            "!": "$42A8",
            "C@": "$42B0",
            "C!": "$42B8",
            "LCD-CLEAR": "$4310",
            "CLS": "$4310",
            "LCD-PRINT": "$4320",
            "BEEP": "$4330",
            "TIME@": "$4340",
            "EXIT": "$4206",
            "(LIT)": "$4270",
            "(.\")": "$43A0",
            "(,\")": "$43B8",
            "TYPE": "$4320",
            "CMOVE": "$457D",
            "FILL": "$458A",
            "BL": "$4594",
            "COUNT": "$459E",
            "MS": "$4548",
            "2*": "$4540",
            "2/": "$4548",
            "U<": "$4620",
            "U>": "$4628",
            "<>": "$4618",
            "0<>": "$4630",
            "TRUE": "$42F1",
            "FALSE": "$42ED",
            "SAMPLE-1SEC-TICKS": "$46DB"
        };

        const countE = words.filter(w => (w.type === "E" || engineAddrMap[w.name])).length;
        const countC = words.filter(w => w.type === "C").length;
        const countV = words.filter(w => (w.type === "V" || (!w.type && !engineAddrMap[w.name]))).length;
        const countU = words.filter(w => w.type === "U").length;

        const html = `
            <!-- Filter Bar & Legend -->
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; gap: 8px; flex-wrap: wrap;">
                <div style="display: flex; gap: 6px; align-items: center;" id="dict-filter-group">
                    <button class="dict-filter-btn active" data-filter="ALL">All (${words.length})</button>
                    <button class="dict-filter-btn" data-filter="E"><span class="dict-type-badge type-engine">E</span> Engine (${countE})</button>
                    <button class="dict-filter-btn" data-filter="C"><span class="dict-type-badge type-compiler">C</span> Compiler (${countC})</button>
                    <button class="dict-filter-btn" data-filter="V"><span class="dict-type-badge type-vm">V</span> VM / REPL (${countV})</button>
                    ${countU > 0 ? `<button class="dict-filter-btn" data-filter="U"><span class="dict-type-badge type-user">U</span> User (${countU})</button>` : ''}
                </div>
                <div style="font-size: 11px; color: #888; display: flex; align-items: center; gap: 10px;">
                    <span><span class="dict-type-badge type-engine" style="width: 14px; height: 14px; font-size: 9px;">E</span> 6301 Engine</span>
                    <span><span class="dict-type-badge type-compiler" style="width: 14px; height: 14px; font-size: 9px;">C</span> Compiler</span>
                    <span><span class="dict-type-badge type-vm" style="width: 14px; height: 14px; font-size: 9px;">V</span> VM Library</span>
                </div>
            </div>

            <!-- Search Input -->
            <div style="margin-bottom: 12px; display: flex; gap: 8px; align-items: center;">
                <input type="text" id="dict-search-input" class="form-control" placeholder="Search words, stack effects, or descriptions (e.g. DUP, BEEP, LCD, stack)..." style="flex: 1;" autocomplete="off">
                <span id="dict-word-count" style="font-size: 11px; color: #888; white-space: nowrap;">${words.length} words</span>
            </div>

            <!-- Words Table -->
            <div style="max-height: 52vh; overflow-y: auto;">
                <table style="width: 100%; border-collapse: collapse; font-size: 12px;" id="dict-table">
                    <thead>
                        <tr style="border-bottom: 2px solid var(--border-color); text-align: left; position: sticky; top: 0; background: var(--modal-bg); z-index: 2;">
                            <th style="padding: 6px 8px; width: 110px;">Word</th>
                            <th style="padding: 6px 8px; width: 150px;">Stack Effect</th>
                            <th style="padding: 6px 8px; width: 55px; text-align: center;">Type</th>
                            <th style="padding: 6px 8px;">Description</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${words.map(w => {
            const doc = w.doc || "( -- ) User defined Forth word";
            const closeParen = doc.indexOf(")");
            let stack = "";
            let desc = doc;
            if (closeParen !== -1) {
                stack = doc.substring(0, closeParen + 1).trim();
                desc = doc.substring(closeParen + 1).trim();
            }

            const typeLetter = w.type || (engineAddrMap[w.name] ? "E" : "V");
            let badgeClass = "vm";
            let tooltip = "[V] Forth-79-Style Virtual Machine Interactive Library";

            if (typeLetter === "E" || engineAddrMap[w.name]) {
                badgeClass = "engine";
                const ram = engineAddrMap[w.name] || "$41FD";
                tooltip = `[E] Engine: Native 6301 ITC Runtime Primitive in RAM (${ram})`;
            } else if (typeLetter === "C") {
                badgeClass = "compiler";
                tooltip = "[C] Compiler: Host Cross-Compiler Directive / Control Structure";
            } else if (typeLetter === "U") {
                badgeClass = "user";
                tooltip = "[U] User Word: Defined in active Forth program";
            }

            return `
                                <tr class="dict-row" data-type="${typeLetter}" style="border-bottom: 1px solid var(--border-color);">
                                    <td style="padding: 6px 8px; font-family: monospace; font-weight: bold; color: var(--accent-color);">${w.name}</td>
                                    <td style="padding: 6px 8px; font-family: monospace; color: #ce9178;">${stack}</td>
                                    <td style="padding: 6px 8px; text-align: center;">
                                        <span class="dict-type-badge type-${badgeClass}" title="${tooltip}">${typeLetter}</span>
                                    </td>
                                    <td style="padding: 6px 8px; color: var(--text-color);">${desc}</td>
                                </tr>
                            `;
        }).join("")}
                    </tbody>
                </table>
            </div>
        `;
        this.showModal("Organiser I & II Forth Vocabulary Reference", html, null, "740px");

        // Instant search and filter handlers
        let activeFilter = "ALL";
        const searchInput = document.getElementById("dict-search-input");
        const countEl = document.getElementById("dict-word-count");

        const updateVisibility = () => {
            const query = searchInput ? searchInput.value.trim().toUpperCase() : "";
            let matchCount = 0;
            document.querySelectorAll(".dict-row").forEach(row => {
                const rowType = row.getAttribute("data-type");
                const matchesType = (activeFilter === "ALL" || rowType === activeFilter);
                const text = row.textContent.toUpperCase();
                const matchesQuery = (!query || text.includes(query));
                const isVisible = matchesType && matchesQuery;
                row.style.display = isVisible ? "" : "none";
                if (isVisible) matchCount++;
            });
            if (countEl) countEl.textContent = `${matchCount} of ${words.length} words`;
        };

        if (searchInput) {
            searchInput.focus();
            searchInput.addEventListener("input", updateVisibility);
        }

        document.querySelectorAll("#dict-filter-group .dict-filter-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("#dict-filter-group .dict-filter-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                activeFilter = btn.getAttribute("data-filter");
                updateVisibility();
            });
        });
    }

    openDesignSpecModal() {
        const cardStyle = "background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 6px; padding: 12px 14px; margin-bottom: 12px;";
        const stepNumStyle = "display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--accent-color); color: #0b1117; font-weight: 700; font-size: 11px; flex-shrink: 0; margin-top: 2px;";
        const stepRowStyle = "display: flex; gap: 10px; align-items: flex-start; margin-top: 8px;";
        const badge = (text, color = "#4ec9b0") => `<span style="display:inline-block; font-size:10.5px; font-weight:600; padding:1px 6px; border-radius:3px; border:1px solid ${color}; color:${color}; margin-left:6px; vertical-align:middle;">${text}</span>`;

        const pipelineSvg = `
            <svg viewBox="0 0 680 178" width="100%" style="max-width: 680px; display: block; margin: 10px auto 6px; background: #0d131a; border: 1px solid var(--border-color); border-radius: 6px;">
                <defs>
                    <marker id="arr-spec-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#4ec9b0"/>
                    </marker>
                    <marker id="arr-spec-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#58a6ff"/>
                    </marker>
                    <marker id="arr-spec-green" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#98c379"/>
                    </marker>
                </defs>

                <!-- Source -->
                <rect x="16" y="46" width="150" height="84" rx="6" fill="#16202c" stroke="#58a6ff" stroke-width="1.5"/>
                <text x="91" y="70" text-anchor="middle" fill="#e6edf3" font-size="12" font-weight="600" font-family="sans-serif">Forth Source</text>
                <text x="91" y="88" text-anchor="middle" fill="#58a6ff" font-size="11" font-family="monospace">.fth / Editor</text>
                <text x="91" y="106" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">DICT: / MENU: / SECTION:</text>

                <!-- Branch lines from Source -->
                <path d="M 166 72 L 204 72 L 204 34 L 240 34" fill="none" stroke="#58a6ff" stroke-width="1.5" marker-end="url(#arr-spec-blue)"/>
                <line x1="166" y1="88" x2="240" y2="88" stroke="#4ec9b0" stroke-width="1.5" marker-end="url(#arr-spec-teal)"/>
                <path d="M 166 104 L 204 104 L 204 142 L 240 142" fill="none" stroke="#98c379" stroke-width="1.5" marker-end="url(#arr-spec-green)"/>

                <!-- Organiser I Compiler -->
                <rect x="244" y="14" width="210" height="40" rx="5" fill="#16202c" stroke="#58a6ff" stroke-width="1.4"/>
                <text x="349" y="31" text-anchor="middle" fill="#e6edf3" font-size="11" font-weight="600" font-family="monospace">forth_compiler_6301.js</text>
                <text x="349" y="46" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">targetModel === 'organiser1'</text>

                <line x1="454" y1="34" x2="492" y2="34" stroke="#58a6ff" stroke-width="1.5" marker-end="url(#arr-spec-blue)"/>
                <rect x="496" y="14" width="168" height="40" rx="5" fill="#131b24" stroke="#30363d" stroke-width="1"/>
                <text x="580" y="31" text-anchor="middle" fill="#58a6ff" font-size="11" font-weight="600" font-family="monospace">.op1 / .bin / .hex</text>
                <text x="580" y="46" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">Organiser I &amp; Simorg1</text>

                <!-- Organiser II Compiler -->
                <rect x="244" y="68" width="210" height="40" rx="5" fill="#16202c" stroke="#4ec9b0" stroke-width="1.4"/>
                <text x="349" y="85" text-anchor="middle" fill="#e6edf3" font-size="11" font-weight="600" font-family="monospace">forth_compiler_org2.js</text>
                <text x="349" y="100" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">cm, xp, xp32, lz, lz64, pos*</text>

                <line x1="454" y1="88" x2="492" y2="88" stroke="#4ec9b0" stroke-width="1.5" marker-end="url(#arr-spec-teal)"/>
                <rect x="496" y="68" width="168" height="40" rx="5" fill="#131b24" stroke="#30363d" stroke-width="1"/>
                <text x="580" y="85" text-anchor="middle" fill="#4ec9b0" font-size="11" font-weight="600" font-family="monospace">.opk / .bin / .hex</text>
                <text x="580" y="100" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">Organiser II &amp; Simorg2</text>

                <!-- Virtual Organiser VM -->
                <rect x="244" y="122" width="210" height="40" rx="5" fill="#16202c" stroke="#98c379" stroke-width="1.4"/>
                <text x="349" y="139" text-anchor="middle" fill="#e6edf3" font-size="11" font-weight="600" font-family="monospace">forth_engine.js</text>
                <text x="349" y="154" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">JS Forth VM + SWI Stubs</text>

                <line x1="454" y1="142" x2="492" y2="142" stroke="#98c379" stroke-width="1.5" marker-end="url(#arr-spec-green)"/>
                <rect x="496" y="122" width="168" height="40" rx="5" fill="#131b24" stroke="#30363d" stroke-width="1"/>
                <text x="580" y="139" text-anchor="middle" fill="#98c379" font-size="11" font-weight="600" font-family="sans-serif">Virtual Organiser</text>
                <text x="580" y="154" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">Live LcdDisplay Preview</text>
            </svg>
        `;

        const org1ArchSvg = `
            <svg viewBox="0 0 680 218" width="100%" style="max-width: 680px; display: block; margin: 10px auto 6px; background: #0d131a; border: 1px solid var(--border-color); border-radius: 6px;">
                <defs>
                    <marker id="arr-org1-arch" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#58a6ff"/>
                    </marker>
                </defs>

                <!-- Left: Data Pack EPROM -->
                <rect x="16" y="14" width="276" height="190" rx="6" fill="#16202c" stroke="#58a6ff" stroke-width="1.5"/>
                <text x="154" y="34" text-anchor="middle" fill="#58a6ff" font-size="11.5" font-weight="600" font-family="sans-serif">Data Pack EPROM (.op1)</text>

                <rect x="28" y="44" width="252" height="24" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="36" y="60" fill="#e5c07b" font-size="10" font-family="monospace">$0000</text>
                <text x="82" y="60" fill="#c9d1d9" font-size="10" font-family="sans-serif">$03 Bootable Signature</text>

                <rect x="28" y="74" width="252" height="36" rx="4" fill="#131b24" stroke="#58a6ff" stroke-width="1"/>
                <text x="36" y="90" fill="#58a6ff" font-size="10" font-family="monospace">$0001..$00C7</text>
                <text x="122" y="90" fill="#e6edf3" font-size="10" font-weight="600" font-family="sans-serif">Stage 1 (199 B)</text>
                <text x="36" y="103" fill="#8b949e" font-size="9.5" font-family="sans-serif">Strictly confined within Page 0 (&lt; 256 B)</text>

                <rect x="28" y="116" width="252" height="52" rx="4" fill="#131b24" stroke="#4ec9b0" stroke-width="1"/>
                <text x="36" y="132" fill="#4ec9b0" font-size="10" font-family="monospace">$00C8+</text>
                <text x="88" y="132" fill="#e6edf3" font-size="10" font-weight="600" font-family="sans-serif">Stage 2 Engine + Forth Threads</text>
                <text x="36" y="146" fill="#8b949e" font-size="9.5" font-family="sans-serif">In-situ token threads + DICT: / MENU: / SECTION:</text>
                <text x="36" y="159" fill="#8b949e" font-size="9.5" font-family="sans-serif">16-bit word aligned + $00 null-padded strings</text>

                <rect x="28" y="174" width="252" height="20" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="154" y="188" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="monospace">$FF ... End-of-Pack Marker</text>

                <!-- Transfer Arrows -->
                <line x1="292" y1="88" x2="368" y2="56" stroke="#58a6ff" stroke-width="1.5" marker-end="url(#arr-org1-arch)"/>
                <text x="330" y="61" text-anchor="middle" fill="#9cdcfe" font-size="9.5" font-family="sans-serif">OS $F82E</text>

                <line x1="292" y1="138" x2="368" y2="112" stroke="#58a6ff" stroke-width="1.5" marker-end="url(#arr-org1-arch)"/>
                <text x="330" y="116" text-anchor="middle" fill="#9cdcfe" font-size="9.5" font-family="sans-serif">Stage 1</text>

                <!-- Right: Organiser I RAM -->
                <rect x="372" y="14" width="292" height="190" rx="6" fill="#16202c" stroke="#e5c07b" stroke-width="1.5"/>
                <text x="518" y="34" text-anchor="middle" fill="#e5c07b" font-size="11.5" font-weight="600" font-family="sans-serif">Organiser I RAM ($4000..$47FF)</text>

                <rect x="384" y="44" width="268" height="24" rx="4" fill="#131b24" stroke="#58a6ff" stroke-width="1"/>
                <text x="392" y="60" fill="#58a6ff" font-size="10" font-family="monospace">$4006..$40CD</text>
                <text x="480" y="60" fill="#e6edf3" font-size="10" font-family="sans-serif">Stage 1 Bootloader</text>

                <rect x="384" y="72" width="268" height="22" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="392" y="87" fill="#9cdcfe" font-size="10" font-family="monospace">$4060..$40DE</text>
                <text x="480" y="87" fill="#c9d1d9" font-size="10" font-family="sans-serif">Forth Return Stack (RSP $D5)</text>

                <rect x="384" y="98" width="268" height="24" rx="4" fill="#131b24" stroke="#4ec9b0" stroke-width="1"/>
                <text x="392" y="114" fill="#4ec9b0" font-size="10" font-family="monospace">$41FD..$447F</text>
                <text x="480" y="114" fill="#e6edf3" font-size="10" font-family="sans-serif">Stage 2 ITC Engine (32B Cache)</text>

                <rect x="384" y="126" width="268" height="24" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="392" y="142" fill="#98c379" font-size="10" font-family="monospace">$4480..$46FF</text>
                <text x="480" y="142" fill="#c9d1d9" font-size="10" font-family="sans-serif">Primitives &amp; SEEK_PAGED (38B)</text>

                <rect x="384" y="154" width="268" height="20" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="392" y="168" fill="#e5c07b" font-size="10" font-family="monospace">$4700..$47EF</text>
                <text x="480" y="168" fill="#c9d1d9" font-size="10" font-family="sans-serif">Variables &amp; Data Stack (DSP $D7)</text>

                <rect x="384" y="178" width="268" height="20" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="392" y="192" fill="#8b949e" font-size="9.5" font-family="monospace">$47F6/$47FC</text>
                <text x="480" y="192" fill="#8b949e" font-size="9.5" font-family="sans-serif">RTC &amp; Sleep Hooks</text>
            </svg>
        `;

        const org2ArchSvg = `
            <svg viewBox="0 0 680 206" width="100%" style="max-width: 680px; display: block; margin: 10px auto 6px; background: #0d131a; border: 1px solid var(--border-color); border-radius: 6px;">
                <!-- Left: Standard CM/XP/LZ -->
                <rect x="16" y="14" width="316" height="178" rx="6" fill="#16202c" stroke="#4ec9b0" stroke-width="1.5"/>
                <text x="174" y="34" text-anchor="middle" fill="#4ec9b0" font-size="11.5" font-weight="600" font-family="sans-serif">Standard CM / XP / LZ (.opk)</text>

                <rect x="28" y="44" width="292" height="36" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="36" y="59" fill="#4ec9b0" font-size="10" font-family="monospace">$0000..$0009</text>
                <text x="122" y="59" fill="#e6edf3" font-size="10" font-family="sans-serif">10B Pack Header</text>
                <text x="36" y="73" fill="#8b949e" font-size="9.5" font-family="monospace">Flags: $4A (&lt;32K)/$4E (&gt;=32K)  Boot: $0019</text>

                <rect x="28" y="85" width="292" height="22" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="36" y="100" fill="#9cdcfe" font-size="10" font-family="monospace">$000A..$0014</text>
                <text x="122" y="100" fill="#c9d1d9" font-size="10" font-family="sans-serif">MAIN Record ($81)</text>

                <rect x="28" y="112" width="292" height="44" rx="4" fill="#131b24" stroke="#4ec9b0" stroke-width="1"/>
                <text x="36" y="128" fill="#4ec9b0" font-size="10" font-family="monospace">$0015+</text>
                <text x="90" y="128" fill="#e6edf3" font-size="10" font-weight="600" font-family="sans-serif">[02 80] Relocatable Block</text>
                <text x="36" y="141" fill="#8b949e" font-size="9.5" font-family="sans-serif">ExecLen, ACMENU Vectors (max=2),</text>
                <text x="36" y="152" fill="#8b949e" font-size="9.5" font-family="sans-serif">Runtime, ExecCS, JT, JTSum</text>

                <rect x="28" y="161" width="292" height="22" rx="4" fill="#0d131a" stroke="#98c379" stroke-width="1"/>
                <text x="36" y="176" fill="#98c379" font-size="10" font-family="monospace">Mode B:</text>
                <text x="90" y="176" fill="#c9d1d9" font-size="10" font-family="sans-serif">[02 8F] Streamed Forth Threads</text>

                <!-- Right: POS 200 / 250 / 350 / P432 / P464 -->
                <rect x="348" y="14" width="316" height="178" rx="6" fill="#16202c" stroke="#e5c07b" stroke-width="1.5"/>
                <text x="506" y="34" text-anchor="middle" fill="#e5c07b" font-size="11.5" font-weight="600" font-family="sans-serif">POS 200 / 250 / 350 / P432 / P464 (.opk)</text>

                <rect x="360" y="44" width="292" height="24" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="368" y="60" fill="#e5c07b" font-size="10" font-family="monospace">$0000..$0009</text>
                <text x="454" y="60" fill="#c9d1d9" font-size="10" font-family="sans-serif">10B Header (BootAddr &rarr; ExecLen)</text>

                <rect x="360" y="72" width="292" height="22" rx="4" fill="#0d131a" stroke="#30363d" stroke-width="1"/>
                <text x="368" y="87" fill="#9cdcfe" font-size="10" font-family="monospace">$000A..$0014</text>
                <text x="454" y="87" fill="#c9d1d9" font-size="10" font-family="sans-serif">MAIN Record ($81)</text>

                <rect x="360" y="98" width="292" height="34" rx="4" fill="#131b24" stroke="#e5c07b" stroke-width="1"/>
                <text x="368" y="113" fill="#e5c07b" font-size="10" font-family="monospace">$0015+</text>
                <text x="420" y="113" fill="#e6edf3" font-size="10" font-weight="600" font-family="sans-serif">OPL BOOT ($83) + [02 80]</text>
                <text x="368" y="126" fill="#8b949e" font-size="9.5" font-family="monospace">SWI $17 (DV$BOOT) &rarr; SWI $1B (DV$VECT)</text>

                <rect x="360" y="136" width="292" height="22" rx="4" fill="#131b24" stroke="#4ec9b0" stroke-width="1"/>
                <text x="368" y="151" fill="#4ec9b0" font-size="10" font-family="monospace">Next:</text>
                <text x="406" y="151" fill="#c9d1d9" font-size="10" font-family="sans-serif">[02 80] (maxvec=3, Vec 2 = MENU_RUNNER_0)</text>

                <rect x="360" y="162" width="292" height="22" rx="4" fill="#0d131a" stroke="#98c379" stroke-width="1"/>
                <text x="368" y="177" fill="#98c379" font-size="10" font-family="monospace">Mode B:</text>
                <text x="422" y="177" fill="#c9d1d9" font-size="10" font-family="sans-serif">[02 8F] Streamed Forth Threads</text>
            </svg>
        `;

        const html = `
            <div style="font-size: 13px; line-height: 1.6; max-height: 64vh; overflow-y: auto; padding-right: 6px;">
                <p style="margin-bottom: 12px;">
                    <strong>Org-Forth</strong> targets both the <strong>Psion Organiser I (HD6301X, 2 KB RAM)</strong> and the <strong>Psion Organiser II family (HD6303, 8&ndash;64 KB RAM: CM, XP, XP/LA, LZ, LZ64, POS 200/250/350/P432/P464)</strong>.
                </p>

                <!-- Compiler & Execution Pipeline -->
                <div style="${cardStyle}">
                    <h4 style="color: #4ec9b0; margin: 0 0 6px;">1. Compiler &amp; Execution Pipeline ${badge("Dual-Target", "#4ec9b0")}</h4>
                    <p style="margin: 0 0 6px; color: var(--text-color);">
                        A single <code>.fth</code> source file routes to the hardware-specific cross-compiler for pack export or to the built-in JS Virtual Organiser for instant interactive testing.
                    </p>
                    ${pipelineSvg}
                </div>

                <!-- Part A: Organiser I -->
                <div style="${cardStyle}">
                    <h4 style="color: #58a6ff; margin: 0 0 6px;">2. Part A &mdash; Psion Organiser I (HD6301X, 2 KB RAM) ${badge("1984 / .op1", "#58a6ff")}</h4>
                    <p style="margin: 0 0 6px; color: var(--text-color);">
                        Because the Organiser I has only 2 KB of static RAM (<code>$4000..$47FF</code>) and accesses Data packs serially through CD4024/CD4040 ripple counters, compiled Forth threads execute <em>in situ</em> from EPROM via a 32-byte rolling RAM cache:
                    </p>
                    ${org1ArchSvg}
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">1</span><div><strong>Stage 1 Bootloader (<code>$4006..$40CD</code>):</strong> 199-byte relocatable stub loaded by OS ROM <code>$F82E</code>. Confined to Page 0 (<code>&lt; 256 B</code>) for cold-boot compatibility across Linear and Paged packs; strobes <code>SPGM_B</code> (<code>AIM #$FB, $17; OIM #$04, $17</code>) on 256-byte rollovers while streaming Stage 2.</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">2</span><div><strong>Stage 2 ITC Engine (<code>$41FD..$447F</code>):</strong> Implements <code>NEXT</code> (<code>LDD 0,X; STD $DD; INX; INX; RTS</code>), zero-page pointers (<code>$D5</code> RSP, <code>$D7</code> DSP, <code>$DD</code> IP, <code>$DF..$E1</code> 32B cache), and <code>SEEK_PAGED</code> (~2.5 ms max seek vs ~1.4 s linear).</div></div>
                </div>

                <!-- Part B: Organiser II -->
                <div style="${cardStyle}">
                    <h4 style="color: #e5c07b; margin: 0 0 6px;">3. Part B &mdash; Psion Organiser II (HD6303) ${badge("CM / XP / LZ / POS / .opk", "#e5c07b")}</h4>
                    <p style="margin: 0 0 6px; color: var(--text-color);">
                        Organiser II builds emit standard <code>.opk</code> containers using the OS <code>DV$BOOT</code> / <code>ACMENU.BIN</code> relocatable <code>[02 80]</code> device format. Two execution modes are supported:
                    </p>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">B</span><div><strong>Mode B &mdash; In-Situ Streaming (Default, <code>STRM</code>):</strong> Only the <code>ACMENU.BIN</code> vectors, ITC inner interpreter, primitives, and 32-byte <code>CACHE_BUF</code> reside in RAM. Colon word threads are emitted in a <code>[02 8F]</code> long record on the pack and streamed via <code>PK$SETP</code> (#98), <code>PK$SADD</code> (#96), and <code>PK$READ</code> (#94).</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">A</span><div><strong>Mode A &mdash; RAM-Resident (<code>RAM</code>):</strong> Both primitives and Forth colon word threads are embedded inside the <code>[02 80]</code> block and relocated into RAM by <code>DV$BOOT</code> / <code>DV$LOAD</code>.</div></div>
                    ${org2ArchSvg}
                    <p style="margin: 8px 0 0; font-size: 12px; color: #c9d1d9;">
                        <strong style="color: #e5c07b;">POS Boot Mechanism:</strong> POS ROMs skip <code>DV$BOOT</code> at startup and display <code>INSERT PACK</code> / <code>DATAPACK?</code> unless an OPL <code>BOOT</code> (<code>$83</code>) procedure exists. When <code>targetModel</code> is <code>pos</code>, <code>pos432</code>, or <code>pos464</code>, the compiler prepends a compact OPL <code>BOOT</code> stub at <code>$0015</code> that invokes <code>DV$BOOT</code> and launches Vector 2 (<code>MENU_RUNNER_0</code>) via <code>DV$VECT</code>.
                    </p>
                </div>

                <!-- Part C: Virtual Organiser & Export Naming -->
                <div style="${cardStyle}; margin-bottom: 0;">
                    <h4 style="color: #98c379; margin: 0 0 6px;">4. Part C &mdash; Virtual Organiser &amp; Export Naming ${badge("VM &amp; Artifacts", "#98c379")}</h4>
                    <ul style="margin: 4px 0 0 18px;">
                        <li><strong>Virtual Organiser (<code>ForthEngine</code> + <code>LcdDisplay</code>):</strong> High-level JS Forth VM with 1&times;16 / 16&times;2 / 20&times;4 HD44780 LCD simulation, persistent contrast (<code>localStorage</code>), and JS implementations of common Organiser II <code>SWI</code> services (<code>UT$YSNO</code>, <code>KB$GETK</code>, <code>KB$TEST</code>, <code>TM$WAIT</code>, <code>TM$TGET</code>, <code>UT$UTOB</code>/<code>UT$XTOB</code>, <code>DP$SAVE</code>/<code>DP$REST</code>, <code>DP$*</code>, <code>BZ$*</code>). For full OS ROM services (<code>FL$*</code>, <code>AL$*</code>, <code>MT$*</code>, <code>ED$*</code>), launch directly in <strong>Simorg2</strong> (or <strong>Simorg1</strong> for Organiser I).</li>
                        <li><strong>Export Naming:</strong> Saved <code>.opk</code> / <code>.op1</code> files include ISO timestamp, pack title, capacity, paging mode, target model, execution mode, and an 8-char random suffix.</li>
                    </ul>
                </div>
            </div>
        `;
        this.showModal("Forth Architecture & Design Specification", html, null, "780px");
    }

    openDownloadPackHelpModal() {
        const cardStyle = "background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 6px; padding: 12px 14px; margin-bottom: 12px;";
        const stepNumStyle = "display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--accent-color); color: #0b1117; font-weight: 700; font-size: 11px; flex-shrink: 0; margin-top: 2px;";
        const stepRowStyle = "display: flex; gap: 10px; align-items: flex-start; margin-top: 8px;";

        const org2Svg = `
            <svg viewBox="0 0 680 138" width="100%" style="max-width: 680px; display: block; margin: 10px auto 6px; background: #0d131a; border: 1px solid var(--border-color); border-radius: 6px;">
                <defs>
                    <marker id="arr-org2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#4ec9b0"/>
                    </marker>
                </defs>
                <!-- PC / Browser -->
                <rect x="16" y="28" width="166" height="82" rx="6" fill="#16202c" stroke="#4ec9b0" stroke-width="1.5"/>
                <text x="99" y="52" text-anchor="middle" fill="#e6edf3" font-size="12" font-weight="600" font-family="sans-serif">PC / Browser</text>
                <text x="99" y="70" text-anchor="middle" fill="#4ec9b0" font-size="11" font-family="monospace">NFfP:LinkTool</text>
                <text x="99" y="88" text-anchor="middle" fill="#8b949e" font-size="10" font-family="sans-serif">psion-pack-reader (.opk)</text>

                <!-- Serial / BT Link -->
                <line x1="182" y1="69" x2="258" y2="69" stroke="#4ec9b0" stroke-width="1.6" marker-end="url(#arr-org2)"/>
                <text x="220" y="56" text-anchor="middle" fill="#9cdcfe" font-size="10" font-family="sans-serif">RS-232 / USB</text>
                <text x="220" y="85" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">or BT RFCOMM</text>

                <!-- Comms Link Top Slot -->
                <rect x="262" y="28" width="142" height="82" rx="6" fill="#16202c" stroke="#58a6ff" stroke-width="1.5"/>
                <text x="333" y="52" text-anchor="middle" fill="#e6edf3" font-size="12" font-weight="600" font-family="sans-serif">COMMS Link</text>
                <text x="333" y="70" text-anchor="middle" fill="#58a6ff" font-size="11" font-family="sans-serif">Top Slot (Slot D:)</text>
                <text x="333" y="88" text-anchor="middle" fill="#8b949e" font-size="10" font-family="sans-serif">COMMS &rarr; BOOT</text>

                <!-- Connection to Organiser II -->
                <line x1="404" y1="69" x2="454" y2="69" stroke="#4ec9b0" stroke-width="1.6" marker-end="url(#arr-org2)"/>

                <!-- Organiser II + Side Slots -->
                <rect x="458" y="16" width="206" height="106" rx="6" fill="#16202c" stroke="#e5c07b" stroke-width="1.5"/>
                <text x="561" y="37" text-anchor="middle" fill="#e6edf3" font-size="12" font-weight="600" font-family="sans-serif">Psion Organiser II</text>
                <rect x="472" y="48" width="178" height="28" rx="4" fill="#0d131a" stroke="#e5c07b" stroke-width="1"/>
                <text x="561" y="66" text-anchor="middle" fill="#e5c07b" font-size="10.5" font-family="sans-serif">Slot B: or C: &larr; Blank Pack</text>
                <text x="561" y="94" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">UV EPROM / 5V RAM / Flash</text>
                <text x="561" y="110" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">(Slot A: Internal RAM N/A)</text>
            </svg>
        `;

        const org1Svg = `
            <svg viewBox="0 0 680 156" width="100%" style="max-width: 680px; display: block; margin: 10px auto 6px; background: #0d131a; border: 1px solid var(--border-color); border-radius: 6px;">
                <defs>
                    <marker id="arr-org1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#58a6ff"/>
                    </marker>
                </defs>
                <!-- Step 1: Boot Pack -->
                <rect x="16" y="14" width="648" height="36" rx="5" fill="#131b24" stroke="#30363d" stroke-width="1"/>
                <text x="28" y="36" fill="#e5c07b" font-size="11" font-weight="600" font-family="sans-serif">Phase 1 (Boot):</text>
                <text x="122" y="36" fill="#c9d1d9" font-size="11" font-family="sans-serif">Insert NFfP PACK UTIL in Slot 1/2 &rarr; Run PACK: &rarr; 3. Download Pack &rarr; Driver loads into 2 KB RAM</text>

                <!-- Phase 2: Serial Transfer -->
                <rect x="16" y="62" width="166" height="80" rx="6" fill="#16202c" stroke="#58a6ff" stroke-width="1.5"/>
                <text x="99" y="84" text-anchor="middle" fill="#e6edf3" font-size="12" font-weight="600" font-family="sans-serif">PC / Web Serial</text>
                <text x="99" y="102" text-anchor="middle" fill="#58a6ff" font-size="11" font-family="monospace">NFfP Pack Util</text>
                <text x="99" y="120" text-anchor="middle" fill="#8b949e" font-size="10" font-family="sans-serif">nffp-pack-utility (.op1/.hex)</text>

                <line x1="182" y1="102" x2="256" y2="102" stroke="#58a6ff" stroke-width="1.6" marker-end="url(#arr-org1)"/>
                <text x="219" y="90" text-anchor="middle" fill="#9cdcfe" font-size="10" font-family="sans-serif">USB-RS232</text>
                <text x="219" y="118" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="monospace">9600 8N1</text>

                <rect x="260" y="62" width="144" height="80" rx="6" fill="#16202c" stroke="#4ec9b0" stroke-width="1.5"/>
                <text x="332" y="84" text-anchor="middle" fill="#e6edf3" font-size="12" font-weight="600" font-family="sans-serif">LinkUp Adapter</text>
                <text x="332" y="102" text-anchor="middle" fill="#4ec9b0" font-size="11" font-family="sans-serif">Slot 1 (or Slot 2)</text>
                <text x="332" y="120" text-anchor="middle" fill="#8b949e" font-size="10" font-family="sans-serif">Hardware Serial Module</text>

                <line x1="404" y1="102" x2="454" y2="102" stroke="#58a6ff" stroke-width="1.6" marker-end="url(#arr-org1)"/>

                <rect x="458" y="62" width="206" height="80" rx="6" fill="#16202c" stroke="#e5c07b" stroke-width="1.5"/>
                <text x="561" y="84" text-anchor="middle" fill="#e6edf3" font-size="12" font-weight="600" font-family="sans-serif">Psion Organiser I</text>
                <rect x="472" y="94" width="178" height="26" rx="4" fill="#0d131a" stroke="#e5c07b" stroke-width="1"/>
                <text x="561" y="111" text-anchor="middle" fill="#e5c07b" font-size="10.5" font-family="sans-serif">Opposite Slot &larr; Blank Pack</text>
                <text x="561" y="134" text-anchor="middle" fill="#8b949e" font-size="9.5" font-family="sans-serif">UV EPROM (21V) / 5V RAM Pack</text>
            </svg>
        `;

        const html = `
            <div style="font-size: 13px; line-height: 1.6; max-height: 64vh; overflow-y: auto; padding-right: 6px;">
                <p style="margin-bottom: 12px;">
                    After exporting a pack image from <strong>Org-Forth</strong> (<code>.opk</code> for Organiser II or <code>.op1</code> for Organiser I), use the companion browser utility for your hardware family to transfer the image onto a physical Data pack.
                </p>

                <!-- Organiser II Section -->
                <div style="${cardStyle}">
                    <h4 style="color: #4ec9b0; margin: 0 0 6px;">1. Organiser II (.opk) &mdash; NFfP:LinkTool (Preferred)</h4>
                    <p style="margin: 0 0 6px; color: var(--text-color);">
                        Organiser II models (CM, XP, LA, LZ, LZ64, POS) can use any standard OPK pack transfer tool, though the preferred companion application is <strong>NFfP:LinkTool</strong> located at:
                        <code style="color: #9cdcfe;">../psion-pack-reader/index.html</code> (<code>opk-edit-intel-hex-gemini/psion-pack-reader</code>).
                    </p>
                    ${org2Svg}
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">1</span><div><strong>Connect Hardware:</strong> Turn <strong>OFF</strong> your Organiser II. Insert the <strong>COMMS Link</strong> into the <strong>Top Slot (Slot D:)</strong>, insert your blank target pack into <strong>Slot B:</strong> or <strong>Slot C:</strong>, and connect the serial cable or Bluetooth adapter to your PC.</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">2</span><div><strong>Prepare Organiser II:</strong> Turn <strong>ON</strong> the Psion and navigate to <code>COMMS &rarr; BOOT</code>. Leave the <code>NAME:</code> prompt <strong>blank</strong> and do <strong>not</strong> press <code>EXE</code> yet.</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">3</span><div><strong>Configure in NFfP:LinkTool:</strong> Choose <strong>Write</strong> (send an <code>.opk</code> to a pack), select the target slot (<strong>Slot B:</strong> or <strong>Slot C:</strong>), load your exported <code>.opk</code> file, click <strong>Connect</strong>, and pick your serial/Bluetooth port.</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">4</span><div><strong>Start Transfer:</strong> Press <strong>EXE</strong> on the Organiser II. LinkTool injects the machine-code driver and writes the pack with real-time progress and CRC-16 verification.</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">5</span><div><strong>UV EPROM Note:</strong> Classic UV EPROM Data packs must be fully erased in a UV eraser (<code>$FF</code>) and <strong>not</strong> sized beforehand. Insert blank EPROMs only when instructed.</div></div>
                </div>

                <!-- Organiser I Section -->
                <div style="${cardStyle}">
                    <h4 style="color: #58a6ff; margin: 0 0 6px;">2. Organiser I (.op1 / .hex) &mdash; NFfP Pack Utility</h4>
                    <p style="margin: 0 0 6px; color: var(--text-color);">
                        Organiser I models use the <strong>NFfP Pack Utility</strong> located at:
                        <code style="color: #9cdcfe;">../nffp-pack-utility/web/index.html</code> (<code>opk-edit-intel-hex-gemini/nffp-pack-utility</code>), paired with the on-device <code>NFfP PACK UTIL</code> pack (<code>build/nffp_copy-32k.op1</code>).
                    </p>
                    <p style="margin: 0 0 6px; font-size: 12px; color: #9aa5b1;">
                        <strong>Link-Up Hardware Reference:</strong> General Link-Up module and serial adapter wiring details are documented at
                        <a href="https://www.jaapsch.net/psion/p1manlink.htm" target="_blank" rel="noopener noreferrer" style="color: #58a6ff;">jaapsch.net/psion/p1manlink.htm</a>.
                        <em>NFfP Pack Util replaces the original Psion LINK-UP pack; only the Link-Up hardware module and RS-232 serial adapters apply.</em>
                    </p>
                    ${org1Svg}
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">1</span><div><strong>Load Image in Browser:</strong> Open <code>nffp-pack-utility/web/index.html</code> in Chrome, Edge, or Opera (Web Serial API at <code>9600 8N1</code>). In <strong>2. Download</strong>, select your exported <code>.op1</code>, <code>.hex</code>, or <code>.bin</code> file (leave <em>HEX Input Mode</em> on <code>Auto-detect</code>).</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">2</span><div><strong>Prepare Organiser I:</strong> Boot with the <strong>NFfP PACK UTIL</strong> pack in Slot 1 (or 2), open <code>PACK:</code>, and choose <code>3. Download Pack</code>. Select the destination slot (<code>SLOT 1</code> or <code>SLOT 2</code>) and the exact target pack type (<code>1..9</code>, e.g., <code>LIN 16K EPR</code>, <code>PAG 32K EPR</code>, <code>PAG 32K RAM</code>).</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">3</span><div><strong>Swap Pack &amp; LinkUp:</strong> At <code>INS PAK+LNK +EX</code>, remove the NFfP PACK UTIL pack, insert the <strong>LinkUp adapter</strong> in one slot and the <strong>blank Data pack / 5V RAM pack</strong> in the opposite slot, then press <strong>EXE</strong>.</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">4</span><div><strong>Blank Check &amp; Transfer:</strong> For UV EPROMs, the Organiser verifies all bytes are <code>$FF</code> and shows <code>WAIT PC SERIAL..</code>. Click <strong>Connect</strong> and <strong>Start Download to Organiser</strong> in the browser; each 256-byte page is written and verified (<code>DN P000/NNN</code>).</div></div>
                    <div style="${stepRowStyle}"><span style="${stepNumStyle}">5</span><div><strong>Restore Utility Pack:</strong> At <code>REINS NFfP +EXE</code>, re-insert the NFfP PACK UTIL pack into its original boot slot and press <strong>EXE</strong> to return to the menu.</div></div>
                </div>

                <!-- Troubleshooting & Format Notes -->
                <div style="${cardStyle}; margin-bottom: 0;">
                    <h4 style="color: #e5c07b; margin: 0 0 6px;">3. Hardware Notes &amp; Troubleshooting</h4>
                    <ul style="margin: 4px 0 0 18px;">
                        <li><strong>UV EPROM Physics (<code>1 &rarr; 0</code>):</strong> EPROM bits can only transition from <code>1</code> to <code>0</code>. Non-blank EPROMs fail with <code>ERR:EPROM 0-&gt;1!</code> and must be UV-erased before reuse.</li>
                        <li><strong>Battery Level (Organiser I 21V Vpp):</strong> Weak batteries cause 21V programming voltage sag and <code>ERR:VERIFY FAIL</code>. Use fresh batteries or an external 5V/mains adapter when programming EPROMs.</li>
                        <li><strong>Standalone EPROM Programmers:</strong> If burning a bare 2764/27128/27256/27512 EPROM chip directly without the Organiser, export <strong>Data pack Mapped Intel HEX</strong> (Organiser I) or <strong>Intel HEX</strong> (Organiser II) from the File menu.</li>
                    </ul>
                </div>
            </div>
        `;
        this.showModal("Downloading Packs to Physical Hardware (.op1 / .opk)", html, null, "780px");
    }

    openCompilerGuideModal() {
        const cardStyle = "background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 6px; padding: 12px 14px; margin-bottom: 12px;";
        const techCardStyle = "background: rgba(88,166,255,0.04); border: 1px solid rgba(88,166,255,0.28); border-radius: 6px; padding: 10px 14px; margin-bottom: 10px;";
        const codeStyle = "background: #0d131a; border: 1px solid var(--border-color); border-radius: 4px; padding: 8px 10px; font-family: monospace; font-size: 12px; line-height: 1.45; overflow-x: auto; margin: 6px 0 0; color: #e6edf3; white-space: pre;";
        const badge = (text, color = "#4ec9b0") => `<span style="display:inline-block; font-size:10.5px; font-weight:600; padding:1px 6px; border-radius:3px; border:1px solid ${color}; color:${color}; margin-left:6px; vertical-align:middle;">${text}</span>`;
        const stepNumStyle = "display:inline-flex; align-items:center; justify-content:center; width:20px; height:20px; border-radius:50%; background:var(--accent-color); color:#0b1117; font-weight:700; font-size:11px; flex-shrink:0; margin-top:2px;";
        const stepRowStyle = "display:flex; gap:10px; align-items:flex-start; margin-top:8px;";

        const html = `
            <div style="font-size: 13px; line-height: 1.6; max-height: 66vh; overflow-y: auto; padding-right: 6px;">
                <p style="margin-bottom: 12px;">
                    The <strong>Org-Forth</strong> cross-compiler builds bootable Data pack images directly from <strong>FORTH-79-style / FIG-FORTH-style</strong> source code for both <strong>Psion Organiser I</strong> (<code>.op1</code>) and <strong>Psion Organiser II</strong> (<code>.opk</code>).
                </p>

                <!-- SECTION 1: MAIN WORKFLOW -->
                <div style="${cardStyle}">
                    <h4 style="margin: 0 0 6px; color: var(--accent-color);">1. Compiler Workflow (Quick Start)</h4>
                    <div style="${stepRowStyle}">
                        <span style="${stepNumStyle}">1</span>
                        <div><strong>Select Your Target Model:</strong> Choose <code>Organiser I</code> or an <code>Organiser II</code> model (<code>CM</code>, <code>XP</code>, <code>XP32</code>, <code>LZ</code>, <code>LZ64</code>, <code>POS</code>, <code>POS432</code>, <code>POS464</code>) from the <em>Options &rarr; Organiser Options</em>.</div>
                    </div>
                    <div style="${stepRowStyle}">
                        <span style="${stepNumStyle}">2</span>
                        <div><strong>Write &amp; Organize Code:</strong> Write FORTH-79-style definitions (<code>: WORD ... ;</code>). Use <code>( ... )</code> for comments (never nest <code>(</code> <code>)</code>; use <code>{ ... }</code> inside comments).</div>
                    </div>
                    <div style="${stepRowStyle}">
                        <span style="${stepNumStyle}">3</span>
                        <div><strong>Test in the Simulator:</strong> Click <strong>Run</strong> or <strong>Step</strong> to verify logic in the Virtual Organiser before writing to hardware.</div>
                    </div>
                    <div style="${stepRowStyle}">
                        <span style="${stepNumStyle}">4</span>
                        <div><strong>Compile &amp; Export:</strong> Click <strong>Compile</strong> to build the Data pack image, inspect the memory map and compiler log, then export <code>.op1</code> / <code>.opk</code> / <code>.hex</code>.</div>
                    </div>
                </div>

                <!-- SECTION 2: COMPILER DIRECTIVES & USE CASES -->
                <h4 style="margin: 14px 0 6px; color: var(--accent-color);">2. Compiler Directives &amp; Use Cases</h4>
                <p style="margin: 0 0 10px; font-size: 12.5px; color: #c9d1d9;">
                    Org-Forth separates directives into two clear syntaxes: <strong>Forth Code Directives (<code>WORD:</code>)</strong> that follow Forth's colon parsing-word style to declare program/pack constructs, and <strong>Compiler Pragmas (<code>( #... )</code>)</strong> wrapped in comments to control preprocessing and optimization.
                </p>

                <!-- 2A: FORTH CODE DIRECTIVES -->
                <h5 style="margin: 10px 0 6px; color: #e5c07b; font-size: 12.5px; text-transform: uppercase; letter-spacing: 0.4px;">2A. Forth Code Directives (<code>WORD:</code>)</h5>

                <div style="${cardStyle}">
                    <div><strong>OS Top-Level Menus:</strong> <code>MENU:</code> ${badge("Organiser I", "#e5c07b")} &amp; <code>ACMENU:</code> ${badge("Organiser II", "#58a6ff")}</div>
                    <p style="margin: 4px 0 6px; color: #c9d1d9;">Register top-level OS menu items that launch your Forth words (or ROM vectors on Org I) directly from the device's main menu.</p>
                    <pre style="${codeStyle}">( Organiser I: MENU: &lt;LABEL&gt; &lt;WORD_OR_ROM_ADDR&gt; [$FLAGS] )
MENU: RUN:   APP-MAIN
MENU: CALC:  $F977
MENU: OFF    $F061

( Organiser II: ACMENU: &lt;LABEL&gt; &lt;FORTH_WORD&gt; [POSITION] )
ACMENU: FORTH APP-MAIN 1</pre>
                </div>

                <div style="${cardStyle}">
                    <div><strong>Dictionary Exports:</strong> <code>DICT:</code> / <code>EXPORT:</code> ${badge("All Models")}</div>
                    <p style="margin: 4px 0 6px; color: #c9d1d9;">By default, compiled words are headerless to save Data pack space. List words here to emit FIG-FORTH-style dictionary headers for runtime lookup.</p>
                    <pre style="${codeStyle}">DICT: APP-MAIN CALC-TAX
EXPORT: SHOW-BANNER</pre>
                </div>

                <div style="${cardStyle}">
                    <div><strong>Boot Policy &amp; Aligned Sections:</strong> <code>BOOT-POLICY:</code> &amp; <code>SECTION:</code> ${badge("Organiser I", "#e5c07b")}</div>
                    <p style="margin: 4px 0 6px; color: #c9d1d9;">Configure Organiser I boot arbitration (<code>STRICT</code>, <code>COOPERATIVE</code>, <code>FORCE</code>) or reserve aligned Data pack overlays (defining <code>&lt;NAME&gt;</code> and <code>&lt;NAME&gt;-PAGE</code> constants).</p>
                    <pre style="${codeStyle}">BOOT-POLICY: COOPERATIVE
SECTION: FONT-DATA $0100 ALIGN 256</pre>
                </div>

                <div style="${cardStyle}">
                    <div><strong>Inline Machine Code:</strong> <code>ASM: ... END-ASM</code> / <code>CODE ... END-CODE</code> / <code>[ASM ... ASM]</code> ${badge("All Models")}</div>
                    <p style="margin: 4px 0 6px; color: #c9d1d9;">Embed native HD6301 / HD6303 assembly routines for timing-critical hardware I/O or OS <code>SWI</code> calls.</p>
                    <pre style="${codeStyle}">ASM: FAST-BEEP
  LDAA #$20
  STAA $4000
  RTS
END-ASM</pre>
                </div>

                <!-- 2B: COMPILER & PREPROCESSOR PRAGMAS -->
                <h5 style="margin: 12px 0 6px; color: #4ec9b0; font-size: 12.5px; text-transform: uppercase; letter-spacing: 0.4px;">2B. Compiler &amp; Preprocessor Pragmas (<code>( #... )</code>)</h5>

                <div style="${cardStyle}">
                    <div><strong>Model Conditional Compilation:</strong> <code>( #IF: &lt;expr&gt; )</code> &middot; <code>( #ELIF: &lt;expr&gt; )</code> &middot; <code>( #ELSE )</code> &middot; <code>( #ENDIF )</code> ${badge("All Models")}</div>
                    <p style="margin: 4px 0 6px; color: #c9d1d9;">Include or exclude code and <code>WORD:</code> directives based on the active target model, LCD size, RAM size, or execution mode.</p>
                    <div style="font-size: 12px; color: #8b949e; margin-bottom: 4px;">
                        <strong>Identifiers:</strong> <code>ORGANISER1</code> (<code>ORG1</code>), <code>ORG2</code>, <code>CM</code>, <code>XP</code>, <code>XP32</code>, <code>LZ</code>, <code>LZ64</code>, <code>POS</code>, <code>POS432</code>, <code>POS464</code>, <code>LCD16X1</code>, <code>LCD16X2</code>, <code>LCD20X4</code>, <code>RAM2K</code>&ndash;<code>RAM64K</code>, <code>EXEC-RAM</code>, <code>EXEC-STREAMING</code>.<br>
                        <strong>Operators:</strong> <code>AND</code>, <code>OR</code> (or space-separated list), <code>NOT</code> / <code>!</code>, and <code>{ ... }</code> grouping.
                    </div>
                    <pre style="${codeStyle}">( #IF: ORG1 )
  MENU: RUN: APP-MAIN
( #ELSE )
  ACMENU: APP APP-MAIN 1
( #ENDIF )

: SHOW-BANNER
  ( #IF: ORG2 AND { LCD20X4 OR RAM64K } )
    ." === ORGANISER II LZ === "
  ( #ELIF: LCD16X2 )
    ." == ORG II == "
  ( #ELSE )
    ." = ORG I = "
  ( #ENDIF )
;</pre>
                </div>

                <div style="${cardStyle}">
                    <div><strong>RAM &amp; Size Optimization:</strong> <code>( #OPTIMIZE: ... )</code> &amp; <code>( #COLON-FALLBACK: ... )</code> ${badge("Organiser I", "#e5c07b")}</div>
                    <p style="margin: 4px 0 6px; color: #c9d1d9;">Controls how the 6301 compiler balances fast RAM primitives against Data pack colon definitions within the Organiser I's 2 KB static RAM.</p>
                    <pre style="${codeStyle}">( #OPTIMIZE: AUTO )                  ( AUTO | RAM | SIZE | NONE )
( #COLON-FALLBACK: LCD-AT MAX )      ( Force listed words onto Data pack )</pre>
                </div>

                <!-- SECTION 3: SEPARATE TECHNICAL CARDS -->
                <h4 style="margin: 16px 0 8px; color: #58a6ff;">3. Technical Reference Cards (Internals)</h4>
                <p style="margin: 0 0 8px; font-size: 12px; color: #8b949e;">Expand these cards for compiler internals, memory layouts, and edge-case behaviour.</p>

                <details style="${techCardStyle}">
                    <summary style="cursor: pointer; font-weight: 600; color: #58a6ff;">
                        Technical Card A: Preprocessor Pass 0, Line Mapping &amp; Unknown Identifiers
                    </summary>
                    <div style="margin-top: 8px; font-size: 12.5px; color: #c9d1d9;">
                        <ul style="margin: 0; padding-left: 18px;">
                            <li><strong>Pass 0 Execution:</strong> Conditional directives run before <code>MENU:</code>, <code>DICT:</code>, <code>#OPTIMIZE:</code>, and assembly extraction, so non-code directives can also be gated per model.</li>
                            <li><strong>1:1 Line Preservation:</strong> Excluded lines and directive lines are replaced with blank lines rather than deleted, keeping editor breakpoints, compiler error line numbers, and debugger stepping aligned.</li>
                            <li><strong>Unknown Identifiers:</strong> Unrecognized symbols in <code>#IF:</code> / <code>#ELIF:</code> emit a <code>[WARN]</code> in the compiler/REPL log and evaluate to <code>false</code>, excluding that branch.</li>
                            <li><strong>Applies Everywhere:</strong> Preprocessing runs identically for Pack Compilation, the JS Simulator/Debugger, and <em>Export Combined Forth Source</em>.</li>
                        </ul>
                    </div>
                </details>

                <details style="${techCardStyle}">
                    <summary style="cursor: pointer; font-weight: 600; color: #58a6ff;">
                        Technical Card B: Organiser I vs. Organiser II Execution Architecture
                    </summary>
                    <div style="margin-top: 8px; font-size: 12.5px; color: #c9d1d9;">
                        <ul style="margin: 0; padding-left: 18px;">
                            <li><strong>Organiser I (<code>.op1</code>):</strong> Uses a <code>$03</code> bootable pack signature with a 199-byte bootloader (<code>$4006..$40CD</code>) that streams the Stage 2 Forth ITC engine into RAM (<code>$41FD+</code>). User colon threads stay on the Data pack and execute in-situ via a 32-byte rolling cache.</li>
                            <li><strong>Organiser II (<code>.opk</code>):</strong> Generates a standard <code>DV$BOOT</code> / <code>ACMENU.BIN</code> (<code>[02 80]</code>) relocatable native code block. Supports <strong>Mode B (Streaming)</strong> via OS <code>PK$SETP</code> / <code>PK$SADD</code> / <code>PK$READ</code> or <strong>Mode A (RAM-Resident)</strong>.</li>
                        </ul>
                    </div>
                </details>

                <details style="${techCardStyle}">
                    <summary style="cursor: pointer; font-weight: 600; color: #58a6ff;">
                        Technical Card C: Menu Limits, 16-Bit Alignment &amp; FORTH-79 Strictness
                    </summary>
                    <div style="margin-top: 8px; font-size: 12.5px; color: #c9d1d9;">
                        <ul style="margin-top: 4px; margin-bottom: 0; padding-left: 18px;">
                            <li><strong>Organiser I Menu Cap:</strong> The OS zero-page table (<code>$00B7..$00C2</code>) reserves items 0&ndash;2 for built-ins, leaving up to <strong>3 custom <code>MENU:</code> slots</strong> (<code>$00B6 = 2 + N</code>); extra <code>MENU:</code> lines are ignored.</li>
                            <li><strong>16-Bit Word Alignment:</strong> All Data pack execution tokens are strictly 2-byte aligned so 16-bit fetches never straddle the 32-byte rolling cache boundary.</li>
                            <li><strong>FORTH-79-Style Dialect:</strong> Post-1979 words (<code>?DO</code>, <code>CASE</code>, <code>S"</code>, <code>\\</code> line comments, and nested <code>( ... )</code>) are prohibited. Use <code>( ... )</code> with <code>{ ... }</code> for inner grouping.</li>
                        </ul>
                    </div>
                </details>

                <details style="${techCardStyle}">
                    <summary style="cursor: pointer; font-weight: 600; color: #58a6ff;">
                        Technical Card D: FORTH-79-Style Heritage &amp; FIG-FORTH Omissions
                    </summary>
                    <div style="margin-top: 8px; font-size: 12.5px; color: #c9d1d9;">
                        <p style="margin: 0 0 6px;"><code>Org-Forth</code> follows a <strong>FORTH-79-style</strong> dialect (<code>NOT</code> = <code>0=</code>, <code>1</code> = true flag, <code>NEGATE</code>, <code>CREATE ... ALLOT</code>) with selected FIG-FORTH-style extensions (<code>MINUS</code>, <code>AGAIN</code>, and optional 1979-style dictionary headers via <code>DICT:</code>). It does not claim full compatibility with either standard.</p>
                        <ul style="margin: 0; padding-left: 18px;">
                            <li><strong>No Resident Compiler / Disk OS:</strong> <code>INTERPRET</code>, <code>QUERY</code>, <code>EXPECT</code>, <code>BLOCK</code>, <code>LOAD</code>, <code>FORGET</code>, <code>COMPILE</code>, <code>[COMPILE]</code>, <code>SMUDGE</code>, <code>TRAVERSE</code>, and <code>-FIND</code> are omitted (host cross-compilation to read-only EPROM Data packs).</li>
                            <li><strong>No Vocabularies / Headerless Default:</strong> <code>VOCABULARY</code>, <code>DEFINITIONS</code>, <code>CONTEXT</code>, <code>CURRENT</code>, and <code>VLIST</code> are omitted; only <code>DICT:</code> / <code>EXPORT:</code> words emit headers.</li>
                            <li><strong>FORTH-79 Naming &amp; Defining Words:</strong> Uses <code>R&gt;</code> and <code>UNTIL</code> instead of FIG-FORTH <code>R</code> and <code>END</code>; <code>&lt;BUILDS ... ;ASM</code> is a compile-time template rather than runtime <code>DOES&gt;</code>.</li>
                        </ul>
                    </div>
                </details>
            </div>
        `;
        this.showModal("Compiler & Directives Guide", html, null, "820px");
    }

    openAboutModal() {
        const html = `
            <div style="font-size: 13px; line-height: 1.6;">
                <div style="text-align: center; margin-bottom: 16px;">
                    <h2 style="color: var(--accent-color);">Org-Forth v2.0</h2>
                    <p style="color: #888;">Psion Organiser I &amp; II Forth IDE, Cross-Compiler &amp; Data Pack Manager</p>
                </div>
                <p>In 1984, Psion developed a specialised <strong>&pound;500 IBM PC Forth Development System</strong> to create commercial Data pack applications for the Psion Organiser I.</p>
                <p style="margin-top: 10px;">As the Organiser I featured only 2 KB of internal RAM and a serial ripple counter for Data pack mass storage, Psion engineers used Forth Indirect Threaded Code (ITC) to execute applications <em>in situ</em> directly off Data packs.</p>
                <p style="margin-top: 10px;"><strong>Org-Forth</strong> brings that workflow into a modern web IDE for both <strong>Organiser I (HD6301, <code>.op1</code> / mapped <code>.hex</code>)</strong> and <strong>Organiser II (HD6303 CM, XP, LA, LZ, LZ64 &amp; POS, <code>.opk</code>)</strong>—supporting Mode B in-situ streaming, Mode A RAM-resident execution, POS OPL <code>BOOT</code> auto-launch, interactive Virtual Organiser debugging, Memory Map &amp; Hex inspection, and one-click launch in <strong>Simorg1</strong> and <strong>Simorg2</strong>.</p>
                <p style="margin-top: 10px;">
                    Inspired by Jaap's classic Organiser 2 emulator, assisted by Antigravity. Built on much coffee, aspiration, faded paper, and memories of developing code on the original device.
                </p>
                <p style="margin-top: 10px;">(c) Copyright NFfP 2026 - For informational, educational, and non-commercial use only.</p>
            </div>
        `;
        this.showModal("About Org-Forth", html);
    }

    openGalleryModal() {
        const categories = [
            "All",
            "Tutorials & Hardware",
            "Application Packs & Menus",
            "Organiser II",
            "Standard Pack Libraries",
            "Dictionary & System Tools"
        ];
        const currentProfile = this.getTargetProfile();
        let activeCategory = "All";
        let activeFamily = "all";   // "all" | "organiser1" | "organiser2"
        let activeOrg2Model = "all"; // "all" | "cm" | "xp" | "lz" | "pos"
        let searchQuery = "";

        const matchesModelFilter = (item) => {
            const models = Array.isArray(item.models) && item.models.length > 0
                ? item.models
                : [item.targetModel || "organiser1"];
            if (activeFamily === "all") return true;
            if (activeFamily === "organiser1") return models.includes("organiser1");
            if (activeFamily === "organiser2") {
                if (activeOrg2Model === "all") {
                    return models.some(m => m !== "organiser1");
                }
                if (activeOrg2Model === "xp") {
                    return models.includes("xp") || models.includes("xp32");
                }
                if (activeOrg2Model === "lz") {
                    return models.includes("lz") || models.includes("lz64");
                }
                if (activeOrg2Model === "pos") {
                    return models.includes("pos") || models.includes("pos432") || models.includes("pos464");
                }
                return models.includes(activeOrg2Model);
            }
            return true;
        };

        const getSelectedPreferredModel = () => {
            if (activeFamily === "organiser1") return "organiser1";
            if (activeFamily === "organiser2") {
                if (activeOrg2Model === "cm") return "cm";
                if (activeOrg2Model === "xp") return currentProfile.id === "xp32" ? "xp32" : "xp";
                if (activeOrg2Model === "lz") return currentProfile.id === "lz64" ? "lz64" : "lz";
                if (activeOrg2Model === "pos") {
                    if (currentProfile.id === "pos432" || currentProfile.id === "pos464") return currentProfile.id;
                    return "pos";
                }
                return currentProfile.isOrg2 ? currentProfile.id : "xp";
            }
            return null;
        };

        const renderGrid = (container) => {
            const grid = container.querySelector("#gallery-cards-grid");
            const org2SubGroup = container.querySelector("#gallery-org2-models");
            if (org2SubGroup) {
                org2SubGroup.style.display = activeFamily === "organiser2" ? "flex" : "none";
            }
            if (!grid) return;

            const filteredKeys = Object.keys(ForthTemplates).filter(k => {
                const item = ForthTemplates[k];
                const matchesCat = (activeCategory === "All") || (item.category === activeCategory);
                if (!matchesCat) return false;
                if (!matchesModelFilter(item)) return false;
                if (!searchQuery) return true;
                const q = searchQuery.toLowerCase();
                const titleMatch = item.name.toLowerCase().includes(q);
                const descMatch = (item.description || "").toLowerCase().includes(q);
                const tagMatch = (item.highlights || []).some(t => t.toLowerCase().includes(q));
                const modelMatch = (item.modelBadge || "").toLowerCase().includes(q);
                return titleMatch || descMatch || tagMatch || modelMatch;
            });

            if (filteredKeys.length === 0) {
                grid.innerHTML = `
                    <div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: #888;">
                        <p style="font-size: 14px; margin-bottom: 8px;">No templates or libraries match the current filter.</p>
                        <button class="gallery-tab-btn" id="gallery-reset-filter" style="margin: 0 auto;">Reset Filters</button>
                    </div>
                `;
                const resetBtn = grid.querySelector("#gallery-reset-filter");
                if (resetBtn) {
                    resetBtn.addEventListener("click", () => {
                        searchQuery = "";
                        activeCategory = "All";
                        activeFamily = "all";
                        activeOrg2Model = "all";
                        container.querySelector("#gallery-search-input").value = "";
                        container.querySelectorAll(".gallery-tab-btn").forEach(b => {
                            b.classList.toggle("active", b.getAttribute("data-cat") === "All");
                        });
                        container.querySelectorAll("[data-family]").forEach(b => {
                            b.classList.toggle("active", b.getAttribute("data-family") === "all");
                        });
                        container.querySelectorAll("[data-org2-model]").forEach(b => {
                            b.classList.toggle("active", b.getAttribute("data-org2-model") === "all");
                        });
                        renderGrid(container);
                    });
                }
                return;
            }

            grid.innerHTML = filteredKeys.map(k => {
                const item = ForthTemplates[k];
                const previewLines = (item.code || "").trim().split("\n").slice(0, 3).join("\n");
                const tagsHtml = (item.highlights || []).map(t => `<span class="gallery-tag-pill">${t}</span>`).join("");
                const modelBadge = item.modelBadge || (item.family === "organiser2" ? "Organiser II" : "Organiser I");
                return `
                    <div class="gallery-card" data-key="${k}">
                        <div class="gallery-card-header">
                            <span class="gallery-card-title">${item.name}</span>
                            <div class="gallery-badges-row">
                                <span class="gallery-model-badge">${modelBadge}</span>
                                <span class="gallery-badge">${item.category || "General"}</span>
                            </div>
                        </div>
                        <div class="gallery-tags">${tagsHtml}</div>
                        <div class="gallery-desc">${item.description || ""}</div>
                        <div class="gallery-code-preview">${escapeForthHtml(previewLines)}</div>
                        <div class="gallery-card-actions">
                            <button class="gallery-btn primary btn-gallery-load" data-key="${k}">
                                <i data-lucide="play" style="width: 12px; height: 12px;"></i> Load into Editor
                            </button>
                            <button class="gallery-btn btn-gallery-copy" data-key="${k}">
                                <i data-lucide="copy" style="width: 12px; height: 12px;"></i> Copy Code
                            </button>
                        </div>
                    </div>
                `;
            }).join("");

            if (typeof lucide !== 'undefined') lucide.createIcons({ root: grid });

            grid.querySelectorAll(".btn-gallery-load").forEach(btn => {
                btn.addEventListener("click", () => {
                    const key = btn.getAttribute("data-key");
                    this.loadTemplate(key, getSelectedPreferredModel());
                    const overlay = btn.closest(".modal-overlay");
                    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
                });
            });

            grid.querySelectorAll(".btn-gallery-copy").forEach(btn => {
                btn.addEventListener("click", async () => {
                    const key = btn.getAttribute("data-key");
                    if (ForthTemplates[key] && navigator.clipboard) {
                        try {
                            await navigator.clipboard.writeText(ForthTemplates[key].code);
                            const oldText = btn.innerHTML;
                            btn.innerHTML = `<span style="color: #4ec9b0;">Copied!</span>`;
                            setTimeout(() => { btn.innerHTML = oldText; }, 1500);
                        } catch (e) {
                            console.warn("Clipboard write failed", e);
                        }
                    }
                });
            });
        };

        const tabsHtml = categories.map(c => `
            <button class="gallery-tab-btn ${c === 'All' ? 'active' : ''}" data-cat="${c}">${c}</button>
        `).join("");

        const html = `
            <div class="gallery-container">
                <div class="gallery-search-bar">
                    <i data-lucide="search" style="width: 16px; color: #888;"></i>
                    <input type="text" id="gallery-search-input" class="gallery-search-input" placeholder="Search templates, routines, words, formulas, models..." autocomplete="off">
                </div>
                <div class="gallery-model-bar">
                    <div class="gallery-model-group">
                        <span class="gallery-model-label">Device:</span>
                        <button class="gallery-model-btn active" data-family="all">All Models</button>
                        <button class="gallery-model-btn" data-family="organiser1">Organiser I</button>
                        <button class="gallery-model-btn" data-family="organiser2">Organiser II</button>
                    </div>
                    <div class="gallery-model-group" id="gallery-org2-models" style="display: none;">
                        <span class="gallery-model-label">Org II Model:</span>
                        <button class="gallery-model-btn active" data-org2-model="all">All Org II</button>
                        <button class="gallery-model-btn" data-org2-model="cm">CM</button>
                        <button class="gallery-model-btn" data-org2-model="xp">XP / LA</button>
                        <button class="gallery-model-btn" data-org2-model="lz">LZ / LZ64</button>
                        <button class="gallery-model-btn" data-org2-model="pos">POS</button>
                    </div>
                </div>
                <div class="gallery-filter-tabs">${tabsHtml}</div>
                <div class="gallery-grid" id="gallery-cards-grid"></div>
            </div>
        `;

        this.showModal(`Templates &amp; Standard Library Browser (Active: ${currentProfile.displayName})`, html, null, "900px");

        const modalBody = document.querySelector(".modal-overlay:last-child .modal-body");
        if (modalBody) {
            if (typeof lucide !== 'undefined') lucide.createIcons({ root: modalBody });
            renderGrid(modalBody);

            const searchInput = modalBody.querySelector("#gallery-search-input");
            if (searchInput) {
                searchInput.addEventListener("input", (e) => {
                    searchQuery = e.target.value.trim();
                    renderGrid(modalBody);
                });
                searchInput.focus();
            }

            modalBody.querySelectorAll("[data-family]").forEach(btn => {
                btn.addEventListener("click", () => {
                    modalBody.querySelectorAll("[data-family]").forEach(b => b.classList.remove("active"));
                    btn.classList.add("active");
                    activeFamily = btn.getAttribute("data-family");
                    renderGrid(modalBody);
                });
            });

            modalBody.querySelectorAll("[data-org2-model]").forEach(btn => {
                btn.addEventListener("click", () => {
                    modalBody.querySelectorAll("[data-org2-model]").forEach(b => b.classList.remove("active"));
                    btn.classList.add("active");
                    activeOrg2Model = btn.getAttribute("data-org2-model");
                    renderGrid(modalBody);
                });
            });

            modalBody.querySelectorAll(".gallery-tab-btn").forEach(btn => {
                btn.addEventListener("click", () => {
                    modalBody.querySelectorAll(".gallery-tab-btn").forEach(b => b.classList.remove("active"));
                    btn.classList.add("active");
                    activeCategory = btn.getAttribute("data-cat");
                    renderGrid(modalBody);
                });
            });
        }
    }

    showModal(title, bodyHtml, okCallback = null, customWidth = null) {
        const prevFocus = document.activeElement;
        const overlay = document.createElement("div");
        overlay.className = "modal-overlay";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.innerHTML = `
            <div class="modal-content" ${customWidth ? `style="width: ${customWidth}; max-width: 92vw;"` : ""}>
                <div class="modal-header">
                    <span>${title}</span>
                    <button class="modal-close-btn" aria-label="Close dialog">&times;</button>
                </div>
                <div class="modal-body">${bodyHtml}</div>
                <div class="modal-footer">
                    <button class="modal-btn modal-cancel">Cancel</button>
                    <button class="modal-btn primary modal-ok">OK</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const close = () => {
            window.removeEventListener("keydown", onModalKeydown, true);
            if (overlay.parentNode) document.body.removeChild(overlay);
            if (prevFocus && typeof prevFocus.focus === "function") {
                try { prevFocus.focus(); } catch (_) {}
            }
        };

        const submit = () => {
            if (okCallback) okCallback();
            close();
        };

        const onModalKeydown = (e) => {
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close();
            } else if (e.key === "Enter" && e.target && e.target.tagName !== "TEXTAREA" && e.target.tagName !== "BUTTON") {
                e.preventDefault();
                e.stopPropagation();
                submit();
            }
        };
        window.addEventListener("keydown", onModalKeydown, true);

        overlay.querySelector(".modal-close-btn").addEventListener("click", close);
        overlay.querySelector(".modal-cancel").addEventListener("click", close);
        overlay.querySelector(".modal-ok").addEventListener("click", submit);

        const firstInput = overlay.querySelector("input, select, textarea, .modal-ok");
        if (firstInput && typeof firstInput.focus === "function") {
            setTimeout(() => firstInput.focus(), 0);
        }
    }
}
