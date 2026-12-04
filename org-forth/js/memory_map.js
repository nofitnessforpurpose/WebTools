/**
 * Org-Forth - Visual Memory Map & Interactive Hex/ASCII Inspector
 * Features region breakdown (Bootloader, Forth Engine, Token Thread),
 * annotated 6301 disassembly, token stream decoding, and byte highlighting.
 */

class MemoryMapView {
    constructor(containerElement, packModel) {
        this.container = containerElement;
        this.pack = packModel;
        this.currentOffset = 0;
        this.rowsPerPage = 32; // 512 bytes per page
        this.activeRegion = null; // null (overview), "bootloader", "engine", "forth_code" / "tokens"
        this.floatingWindows = new Map(); // regionKey -> DOMElement
        this.nextZIndex = 3000;
    }

    setPack(packModel) {
        this.pack = packModel;
        this.currentOffset = 0;
        this.render();
        this.updateAllFloatingWindows();
    }

    inspectRegion(region, targetOffset) {
        if (!region || region === "overview") {
            this.activeRegion = null;
            this.currentOffset = 0;
        } else if (region === "header") {
            this.activeRegion = "header";
            this.currentOffset = 0x0000;
        } else if (region === "records") {
            this.activeRegion = "records";
            this.currentOffset = (targetOffset !== undefined) ? Math.floor(targetOffset / 16) * 16 : 0x0000;
        } else if (region.startsWith("record_")) {
            this.activeRegion = region;
            if (targetOffset !== undefined) {
                this.currentOffset = Math.floor(targetOffset / 16) * 16;
            } else {
                const recIdx = parseInt(region.replace("record_", ""), 10);
                const records = (this.pack && typeof this.pack.parseDataRecords === 'function') ? this.pack.parseDataRecords() : [];
                const targetRec = records.find(r => r.index === recIdx);
                this.currentOffset = targetRec ? Math.floor(targetRec.offset / 16) * 16 : 0x0000;
            }
        } else if (region === "bootloader") {
            this.activeRegion = "bootloader";
            this.currentOffset = 0x0000;
        } else if (region === "engine") {
            this.activeRegion = "engine";
            this.currentOffset = 0x00C0;
        } else if (region === "tokens" || region === "forth_code") {
            this.activeRegion = "forth_code";
            this.currentOffset = 0x02B0;
        } else if (region === "menu") {
            this.activeRegion = "menu";
            this.currentOffset = 0x0830;
        } else if (region === "config") {
            this.activeRegion = "config";
            this.currentOffset = 0x10A0;
        } else if (region === "free") {
            this.activeRegion = "free";
            const analysis = this.pack ? this.pack.analyzeRegions() : null;
            const freeReg = analysis ? analysis.regions.find(r => r.type === "free") : null;
            this.currentOffset = freeReg ? Math.floor(freeReg.start / 16) * 16 : 0x1100;
        } else if (targetOffset !== undefined) {
            this.activeRegion = region;
            this.currentOffset = Math.floor(targetOffset / 16) * 16;
        } else if (region.startsWith("org2_") && this.pack && Array.isArray(this.pack.customRegions)) {
            const idx = parseInt(region.replace("org2_", ""), 10);
            const reg = this.pack.customRegions[idx];
            this.activeRegion = region;
            this.currentOffset = reg ? Math.floor(reg.start / 16) * 16 : 0x0000;
        }
        this.render();
    }

    render() {
        if (!this.container || !this.pack) return;
        const analysis = this.pack.analyzeRegions();
        const checksums = this.pack.getChecksums();

        const isOrg2 = typeof this.pack.isOrganiser2Pack === 'function' ? this.pack.isOrganiser2Pack() : (this.pack.targetDevice === 'organiser2');
        const sig = this.pack.getSignature();
        const org2Types = { 0x01: "ROM", 0x02: "EPROM", 0x04: "RAM" };
        const formatLabel = this.pack.isBootable()
            ? "Bootable Application Pack ($03)"
            : this.pack.isDataPack()
                ? "Data Pack ($FC)"
                : isOrg2
                    ? `Organiser II Datapak ($${sig.toString(16).padStart(2, "0").toUpperCase()} ${org2Types[sig] || 'Pack'})`
                    : "Erased / Blank ($FF)";
        const archLabel = isOrg2
            ? "Organiser II OPK Datapak"
            : `${this.pack.pagingMode ? (this.pack.pagingMode === 'paged' ? 'Paged' : 'Linear') : 'Linear'} Datapak`;

        this.container.innerHTML = `
            <div class="memory-map-view">
                <!-- Summary Card -->
                <div style="background-color: var(--toolbar-bg); padding: 14px 18px; border-radius: 6px; border: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <h3 style="font-size: 15px; margin-bottom: 4px; color: var(--accent-color);">
                            ${this.escapeHtml(this.pack.name)} — ${this.pack.capacity / 1024} KB ${archLabel}
                        </h3>
                        <p style="font-size: 12px; color: #888;">
                            Format: ${formatLabel} |
                            Used: ${analysis.usedBytes.toLocaleString()} bytes (${((analysis.usedBytes / this.pack.capacity) * 100).toFixed(1)}%) |
                            Free: ${analysis.freeBytes.toLocaleString()} bytes
                        </p>
                    </div>
                    <div style="text-align: right; font-family: monospace; font-size: 11px;">
                        <div>CRC-16: <strong style="color: #61afef;">${checksums.crc16}</strong></div>
                        <div>Sum16:  <strong style="color: #98c379;">${checksums.additiveChecksum}</strong></div>
                        <div>EPROM Burn: <strong>${checksums.burnPercentage}%</strong></div>
                    </div>
                </div>

                <!-- Visual Memory Bar -->
                <div>
                    <div style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 6px; color: #aaa;">
                        <span>$0000</span>
                        <span>Capacity: ${this.pack.capacity / 1024} KB ($${this.pack.capacity.toString(16).toUpperCase()}) — Click block to inspect</span>
                    </div>
                    <div class="memory-bar-container">
                        ${this.renderMemoryBarBlocks(analysis)}
                    </div>
                </div>

                <!-- Legend & Multi-Window Inspector Controls -->
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 10px;">
                    <div class="memory-legend" style="margin-top: 0;">
                        ${this.renderLegendItems()}
                    </div>
                    <button class="modal-btn" id="btn-popout-all-windows" title="Open separate floating windows for each Datapak layout entry" style="padding: 2px 8px; font-size: 11px; display: inline-flex; align-items: center; gap: 4px;">
                        <i data-lucide="copy-plus" style="width: 12px; height: 12px;"></i> Pop Out All Windows
                    </button>
                </div>

                <!-- Optional Dedicated Region Inspector Card -->
                ${this.renderRegionDetailCard()}

                <!-- Hex / ASCII Inspector Header & Controls -->
                <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <h4 style="font-size: 13px;">EPROM Hex & ASCII Inspector</h4>
                        ${this.activeRegion ? `<span class="tree-badge" style="background: var(--input-bg); color: var(--accent-color);">Filtered: ${this.escapeHtml(this.activeRegion)}</span>` : ''}
                    </div>
                    <div style="display: flex; gap: 8px; align-items: center;">
                        <button class="modal-btn" id="btn-hex-prev" ${this.currentOffset === 0 ? "disabled" : ""}>&larr; Prev Page</button>
                        <span style="font-family: monospace; font-size: 12px;" id="hex-page-info">
                            Offset $${this.currentOffset.toString(16).padStart(4, "0").toUpperCase()} - $${Math.min(this.pack.capacity - 1, this.currentOffset + (this.rowsPerPage * 16) - 1).toString(16).padStart(4, "0").toUpperCase()}
                        </span>
                        <button class="modal-btn" id="btn-hex-next" ${this.currentOffset + (this.rowsPerPage * 16) >= this.pack.capacity ? "disabled" : ""}>Next Page &rarr;</button>
                    </div>
                </div>

                <!-- Hex Table -->
                <div class="hex-table-container">
                    <table class="hex-table">
                        <thead>
                            <tr>
                                <th>Offset</th>
                                <th>00 01 02 03 04 05 06 07  08 09 0A 0B 0C 0D 0E 0F</th>
                                <th>Decoded ASCII</th>
                            </tr>
                        </thead>
                        <tbody id="hex-dump-tbody">
                            ${this.renderHexRows()}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        this.bindEvents();
    }

    renderLegendItems() {
        if (!this.pack) return "";
        if (this.pack.isDataPack()) {
            return `
                <div class="legend-item" data-legend-reg="header" style="cursor: pointer;"><div class="legend-color mem-header"></div> Pack Header ($00..$09)</div>
                <div class="legend-item" data-legend-reg="records" style="cursor: pointer;"><div class="legend-color mem-records"></div> Linear Records ($000A..)</div>
                <div class="legend-item" data-legend-reg="free" style="cursor: pointer;"><div class="legend-color mem-free"></div> Free UV EPROM ($FF)</div>
            `;
        }
        if (this.pack.isBlank()) {
            return `
                <div class="legend-item" data-legend-reg="header" style="cursor: pointer;"><div class="legend-color mem-header"></div> Pack Header ($00..$09)</div>
                <div class="legend-item" data-legend-reg="free" style="cursor: pointer;"><div class="legend-color mem-free"></div> Free UV EPROM ($FF)</div>
            `;
        }
        return `
            <div class="legend-item" data-legend-reg="header" style="cursor: pointer;"><div class="legend-color mem-header"></div> Pack Header ($00)</div>
            <div class="legend-item" data-legend-reg="bootloader" style="cursor: pointer;"><div class="legend-color mem-boot"></div> 6301 Bootloader ($01..$C5)</div>
            <div class="legend-item" data-legend-reg="engine" style="cursor: pointer;"><div class="legend-color mem-engine"></div> Forth ITC Engine ($C6..$2B4)</div>
            <div class="legend-item" data-legend-reg="forth_code" style="cursor: pointer;"><div class="legend-color mem-threads"></div> Forth Threads ($2B5+)</div>
            <div class="legend-item" data-legend-reg="menu" style="cursor: pointer;"><div class="legend-color mem-menu"></div> OS Menu ($0833)</div>
            <div class="legend-item" data-legend-reg="free" style="cursor: pointer;"><div class="legend-color mem-free"></div> Free UV EPROM ($FF)</div>
        `;
    }

    getModelContext() {
        const isOrg2Pack = this.pack
            ? (typeof this.pack.isOrganiser2Pack === 'function'
                ? this.pack.isOrganiser2Pack()
                : (this.pack.targetDevice === 'organiser2'))
            : false;
        const profile = (typeof window !== 'undefined' && window.app && typeof window.app.getTargetProfile === 'function')
            ? window.app.getTargetProfile()
            : null;
        const isBootableOrg1 = this.pack && typeof this.pack.isBootable === 'function' && this.pack.isBootable();
        const isDataPack = this.pack && typeof this.pack.isDataPack === 'function' && this.pack.isDataPack();
        const isOrg2 = isOrg2Pack || (!isBootableOrg1 && !isDataPack && !!(profile && profile.isOrg2));
        const modelName = isOrg2
            ? (profile && profile.isOrg2 ? profile.displayName : "Organiser II")
            : "Organiser I";
        return { isOrg2, modelName, cpu: isOrg2 ? "HD6303" : "HD6301" };
    }

    renderAsmTable(headerTitle, rows, accentColor = "var(--accent-color, #61afef)") {
        const ctx = this.getModelContext();
        return `
            <div class="asm-listing-box">
                <div class="asm-listing-header" style="color: ${this.escapeHtml(accentColor)};">
                    <span>${this.escapeHtml(headerTitle)}</span>
                    <span style="font-size: 10px; color: var(--sidebar-header-text, #777); font-weight: normal; font-family: sans-serif;">${ctx.cpu} Assembly Listing</span>
                </div>
                <table class="asm-table">
                    <thead>
                        <tr>
                            <th style="padding: 3px 8px; width: 65px; min-width: 65px;">Address</th>
                            <th style="padding: 3px 8px; width: 85px; min-width: 85px;">Bytes</th>
                            <th style="padding: 3px 8px; width: 135px; min-width: 135px;">Instruction</th>
                            <th style="padding: 3px 8px;">Comment</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.map(r => {
            const trimmed = (r.inst || "").trim();
            const firstSpace = trimmed.indexOf(" ");
            let mnem = trimmed;
            let op = "";
            if (firstSpace !== -1) {
                mnem = trimmed.substring(0, firstSpace);
                op = trimmed.substring(firstSpace + 1).trim();
            }
            return `
                                <tr>
                                    <td class="asm-cell-addr">${this.escapeHtml(r.addr)}</td>
                                    <td class="asm-cell-bytes">${this.escapeHtml(r.bytes)}</td>
                                    <td class="asm-cell-inst">
                                        <span class="asm-mnemonic">${this.escapeHtml(mnem)}</span>${op ? `<span class="asm-operand">${this.escapeHtml(op)}</span>` : ""}
                                    </td>
                                    <td class="asm-cell-comment">${this.escapeHtml(r.comment || "")}</td>
                                </tr>
                            `;
        }).join("")}
                    </tbody>
                </table>
            </div>
        `;
    }

    getRegionMetadata(regionKey) {
        if (regionKey === "records" || (regionKey && regionKey.startsWith("record_"))) {
            const records = (this.pack && typeof this.pack.parseDataRecords === 'function') ? this.pack.parseDataRecords() : [];
            const activeCount = records.filter(r => !r.isDeleted).length;
            const deletedCount = records.filter(r => r.isDeleted).length;
            const subtitle = (regionKey && regionKey.startsWith("record_"))
                ? `Record #${regionKey.replace("record_", "")}`
                : `${records.length} Records (${activeCount} Active${deletedCount > 0 ? `, ${deletedCount} Del` : ""})`;
            return {
                title: `Linear Data Records Chain ($000A..)`,
                icon: "database",
                color: "#4ec9b0",
                badgeBg: "rgba(78, 201, 176, 0.15)",
                badgeText: subtitle
            };
        }
        if (regionKey === "header") {
            const ctx = this.getModelContext();
            const sig = this.pack ? this.pack.data[0] : 0xFF;
            const sigHex = "$" + (sig !== undefined ? sig.toString(16).padStart(2, "0").toUpperCase() : "FF");
            return {
                title: ctx.isOrg2 ? `Organiser II OPK Header ($0000..$0009)` : "Pack Header Structure ($0000..$0009)",
                icon: "shield-check",
                color: "#e06c75",
                badgeBg: "rgba(224, 108, 117, 0.15)",
                badgeText: ctx.isOrg2 ? `${ctx.modelName} · ${sigHex}` : `Datapak ID: ${sigHex}`
            };
        }
        if (regionKey === "bootloader") {
            const ctx = this.getModelContext();
            if (ctx.isOrg2) {
                const customRegs = (this.pack && Array.isArray(this.pack.customRegions)) ? this.pack.customRegions : [];
                const codeReg = customRegs.find(r => r.type === "code");
                const badgeText = codeReg && codeReg.used
                    ? `${ctx.modelName} · ${codeReg.used} B`
                    : `${ctx.modelName} · DV$BOOT`;
                return {
                    title: `${ctx.cpu} Bootloader & ACMENU.BIN (DV$BOOT → Relocatable RAM)`,
                    icon: "file-badge",
                    color: "#61afef",
                    badgeBg: "rgba(97, 175, 239, 0.15)",
                    badgeText
                };
            }
            let badgeText = "199 Bytes Machine Code";
            if (this.pack && typeof this.pack.verifyBootloader === 'function') {
                const v = this.pack.verifyBootloader();
                if (v && v.isBootable) {
                    badgeText = v.badge;
                }
            }
            return {
                title: "6301 Bootloader Stub (Datapak $0001..$00C7 → RAM $4006)",
                icon: "file-badge",
                color: "#61afef",
                badgeBg: "rgba(97, 175, 239, 0.15)",
                badgeText: badgeText
            };
        }
        if (regionKey === "engine") {
            const ctx = this.getModelContext();
            if (ctx.isOrg2) {
                const customRegs = (this.pack && Array.isArray(this.pack.customRegions)) ? this.pack.customRegions : [];
                const codeReg = customRegs.find(r => r.type === "code");
                return {
                    title: `${ctx.cpu} Forth ITC Runtime Engine (Relocatable RAM)`,
                    icon: "cpu",
                    color: "#e5c07b",
                    badgeBg: "rgba(229, 192, 123, 0.15)",
                    badgeText: codeReg && codeReg.used ? `${ctx.modelName} · ${codeReg.used} B` : `${ctx.modelName} · HD6303`
                };
            }
            let badgeText = "495 Bytes Runtime";
            if (this.pack && typeof this.pack.verifyForthEngine === 'function') {
                const v = this.pack.verifyForthEngine();
                if (v && v.hasEngine) {
                    badgeText = v.badge;
                }
            }
            return {
                title: "Stage 2 Forth ITC Runtime Engine (Datapak $00C6..$02B4 → RAM $41FD)",
                icon: "cpu",
                color: "#e5c07b",
                badgeBg: "rgba(229, 192, 123, 0.15)",
                badgeText: badgeText
            };
        }
        if (regionKey === "forth_code" || regionKey === "tokens") {
            const ctx = this.getModelContext();
            const tokenRows = this.decodeTokenThread();
            return {
                title: ctx.isOrg2
                    ? `Compiled Forth Token Thread (${ctx.modelName} [02 8F])`
                    : "Compiled Forth Token Thread (Datapak $02B5+)",
                icon: "binary",
                color: "#98c379",
                badgeBg: "rgba(152, 195, 121, 0.15)",
                badgeText: `${tokenRows.length} Tokens Decoded`
            };
        }
        if (regionKey === "menu") {
            const ctx = this.getModelContext();
            return {
                title: ctx.isOrg2 ? "OS Menu Registration (ACMENU.BIN)" : "OS Menu Entries ($0833..$0900)",
                icon: "layout-grid",
                color: "#56b6c2",
                badgeBg: "rgba(86, 182, 194, 0.15)",
                badgeText: ctx.isOrg2 ? `${ctx.modelName} · TL$ADDI` : "Top-Level Menu Table"
            };
        }
        if (regionKey === "free") {
            return {
                title: "Free Unprogrammed UV EPROM Space ($FF)",
                icon: "sparkles",
                color: "#7f848e",
                badgeBg: "rgba(127, 132, 142, 0.15)",
                badgeText: "Erased State ($FF)"
            };
        }
        return {
            title: `Datapak Region: ${regionKey}`,
            icon: "box",
            color: "#61afef",
            badgeBg: "#182d49",
            badgeText: "Datapak Block"
        };
    }

    renderRegionContentOnly(regionKey) {
        if (regionKey === "records" || (regionKey && regionKey.startsWith("record_"))) {
            const records = (this.pack && typeof this.pack.parseDataRecords === 'function') ? this.pack.parseDataRecords() : [];
            if (records.length === 0) {
                return `
                    <p class="region-detail-desc">
                        No active or deleted linear data records detected after cartridge offset <code>$000A</code>.
                    </p>
                `;
            }

            const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
            const formatTypeLabel = (r) => {
                const rt = r.recType !== undefined ? r.recType : r.lenDesc;
                const hex = "$" + rt.toString(16).padStart(2, "0").toUpperCase();
                if (r.type === "popl_name") return `${hex} ${r.isDeleted ? "(POPL DEL)" : "(POPL NAME)"}`;
                if (r.type === "popl_code") return `${hex} ${r.isDeleted ? "(CODE DEL)" : "(POPL CODE)"}`;
                if (r.type === "text") return `${hex} ${r.isDeleted ? "(TEXT DEL)" : "(6-BIT)"}`;
                return `${hex} ${r.isDeleted ? "(DEL)" : "(RAW)"}`;
            };

            let detailHtml = "";
            if (regionKey.startsWith("record_")) {
                const recIdx = parseInt(regionKey.replace("record_", ""), 10);
                const sel = records.find(r => r.index === recIdx);
                if (sel) {
                    const hexAddr = "$" + sel.offset.toString(16).padStart(4, "0").toUpperCase();
                    let bodyHtml = "";
                    if (sel.type === "popl_code" && Array.isArray(sel.poplLines) && sel.poplLines.length > 0) {
                        bodyHtml = `
                            <div class="asm-listing-box asm-listing-box--popl">
                                <table class="asm-table">
                                    <thead>
                                        <tr>
                                            <th style="padding: 3px 8px; width: 65px;">Offset</th>
                                            <th style="padding: 3px 8px; width: 50px;">Len</th>
                                            <th style="padding: 3px 8px;">Detokenized POPL Source${sel.poplName ? ` (${esc(sel.poplName)})` : ""}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${sel.poplLines.map(ln => `
                                            <tr>
                                                <td class="asm-cell-addr">$${(sel.offset + 2 + ln.offset).toString(16).padStart(4, "0").toUpperCase()}</td>
                                                <td class="asm-cell-bytes">${ln.len} B</td>
                                                <td class="asm-cell-comment" style="color: ${ln.isEndMarker ? '#7f848e' : '#98c379'}; font-family: monospace;">${esc(ln.text)}</td>
                                            </tr>
                                        `).join("")}
                                    </tbody>
                                </table>
                            </div>
                        `;
                    } else {
                        bodyHtml = `
                            <div class="record-binary-payload" style="margin-top: 8px; padding: 8px 10px; background: rgba(0,0,0,0.22); border: 1px solid var(--border-color); border-radius: 4px; font-family: monospace; font-size: 12px; color: #e5c07b; white-space: pre-wrap; word-break: break-word;">${esc(sel.text || "(Binary payload)")}</div>
                        `;
                    }

                    detailHtml = `
                        <div class="record-detail-panel" style="margin-bottom: 10px; padding: 10px 12px; background: rgba(78, 201, 176, 0.08); border: 1px solid rgba(78, 201, 176, 0.35); border-radius: 5px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                                <span style="font-size: 12px; font-weight: 600; color: #4ec9b0;">
                                    Record #${sel.index} &middot; ${hexAddr} &middot; ${sel.length} B &middot; ${formatTypeLabel(sel)}
                                </span>
                                <button type="button" class="modal-btn" data-inspect-region="records" style="padding: 2px 8px; font-size: 11px;">All Records</button>
                            </div>
                            ${bodyHtml}
                        </div>
                    `;
                }
            }

            const selectedIdx = regionKey.startsWith("record_") ? parseInt(regionKey.replace("record_", ""), 10) : -1;

            return `
                <p class="region-detail-desc">
                    Organiser I linear mass storage records chain starting at offset <code>$000A</code>. Text records (<code>$00</code>/<code>$80</code>) use 6-bit compressed ASCII (4 chars per 3 bytes); POPL procedures use <code>$81</code>/<code>$01</code> (ASCII name) + <code>$82</code> (tokenized bytecode). Click any row to inspect and highlight it in the Hex Inspector.
                </p>
                ${detailHtml}
                <div class="asm-listing-box asm-listing-box--records">
                    <table class="asm-table">
                        <thead>
                            <tr>
                                <th style="padding: 3px 8px; width: 45px; min-width: 45px;">Rec #</th>
                                <th style="padding: 3px 8px; width: 65px; min-width: 65px;">Offset</th>
                                <th style="padding: 3px 8px; width: 55px; min-width: 55px;">Length</th>
                                <th style="padding: 3px 8px; width: 125px; min-width: 125px;">Type</th>
                                <th style="padding: 3px 8px;">Decoded Record Content</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${records.map(r => {
                const isSel = r.index === selectedIdx;
                const typeColor = r.isDeleted ? '#e06c75' : (r.type === 'popl_name' || r.type === 'popl_code' ? '#61afef' : '#4ec9b0');
                const textColor = r.isDeleted ? '#888' : (r.type === 'popl_code' ? '#98c379' : '#e5c07b');
                const preview = r.text ? (r.text.length > 90 ? r.text.slice(0, 90) + '...' : r.text) : '(Binary payload)';
                return `
                                <tr class="record-row-inspect" data-jump-offset="${r.offset}" data-record-index="${r.index}" style="cursor: pointer; ${isSel ? 'background: rgba(78, 201, 176, 0.14);' : ''} ${r.isDeleted ? 'opacity: 0.65;' : ''}">
                                    <td class="asm-cell-addr">#${r.index}</td>
                                    <td class="asm-cell-addr">$${r.offset.toString(16).padStart(4, "0").toUpperCase()}</td>
                                    <td class="asm-cell-bytes">${r.length} B</td>
                                    <td class="asm-cell-inst" style="color: ${typeColor}; font-weight: bold;">${formatTypeLabel(r)}</td>
                                    <td class="asm-cell-comment" title="${esc(r.text)}" style="color: ${textColor}; font-weight: 500; font-family: monospace;">${esc(preview)}</td>
                                </tr>`;
            }).join("")}
                        </tbody>
                    </table>
                </div>
            `;
        }

        if (regionKey === "header") {
            const ctx = this.getModelContext();
            const d = this.pack ? this.pack.data : [];
            const sig = d[0];
            const sigHex = "$" + (sig !== undefined ? sig.toString(16).padStart(2, "0").toUpperCase() : "FF");
            const hex2 = (v) => "$" + ((v !== undefined ? v : 0xFF) & 0xFF).toString(16).padStart(2, "0").toUpperCase();

            if (ctx.isOrg2) {
                const org2Types = { 0x01: "ROM Pack", 0x02: "UV EPROM Pack", 0x04: "RAM Pack" };
                const sizeKb = d[1] !== undefined ? d[1] * 8 : (this.pack ? this.pack.capacity / 1024 : 32);
                const csum = d.length > 9 ? `${hex2(d[8])}${hex2(d[9]).slice(1)}` : "$FFFF";
                const headerRows = [
                    { addr: "$0000", bytes: sigHex, inst: "OPK_FLAGS", comment: `; ${ctx.modelName} ${org2Types[sig] || "OPK Pack"}` },
                    { addr: "$0001", bytes: hex2(d[1]), inst: "PACK_SIZE", comment: `; ${sizeKb} KB (${d[1] !== undefined ? d[1] : 0} × 8 KB pages)` },
                    { addr: "$0002..$0005", bytes: `${hex2(d[2])} ${hex2(d[3])} ${hex2(d[4])} ${hex2(d[5])}`, inst: "TIMESTAMP", comment: "; Pack creation date/time + boot priority" },
                    { addr: "$0006..$0007", bytes: `${hex2(d[6])} ${hex2(d[7])}`, inst: "BOOT_PTR", comment: "; Bootable MAIN record pointer" },
                    { addr: "$0008..$0009", bytes: `${hex2(d[8])} ${hex2(d[9])}`, inst: "HDR_CSUM", comment: `; 16-bit header checksum (${csum})` }
                ];
                return `
                    <p class="region-detail-desc">
                        Organiser II OPK 10-byte pack header (<code>$0000..$0009</code>) for <strong>${ctx.modelName}</strong>. Identifies pack type (ROM/EPROM/RAM), 8 KB page count, timestamp, priority, and 16-bit header checksum verified on insertion.
                    </p>
                    ${this.renderAsmTable(`// --- ${ctx.modelName} OPK Pack Header ($0000..$0009) ---`, headerRows, "#e06c75")}
                `;
            }

            const formatName = sig === 0x03 ? "Bootable Application Pack ($03)" : (sig === 0xFC ? "Data Pack ($FC)" : "Erased / Blank EPROM ($FF)");
            let headerRows = [];

            if (this.pack && this.pack.isDataPack()) {
                const declaredCap = ((this.pack.data[1] << 8) | this.pack.data[2]) + 1;
                headerRows = [
                    { addr: "$0000", bytes: "$FC", inst: "PACK_TYPE", comment: "; Organiser I Standard Linear Data Pack" },
                    { addr: "$0001", bytes: "$" + (this.pack.data[1] !== undefined ? this.pack.data[1].toString(16).padStart(2, "0").toUpperCase() : "FF"), inst: "CAP_HIGH", comment: `; Declared capacity ceiling high byte (${declaredCap / 1024} KB)` },
                    { addr: "$0002", bytes: "$" + (this.pack.data[2] !== undefined ? this.pack.data[2].toString(16).padStart(2, "0").toUpperCase() : "FF"), inst: "CAP_LOW", comment: `; Declared capacity ceiling low byte ($${(declaredCap - 1).toString(16).toUpperCase()})` },
                    { addr: "$0003..$0009", bytes: "$FF x 7", inst: "RESERVED", comment: "; 7-byte unprogrammed reserved header area" }
                ];
            } else {
                headerRows = [
                    { addr: "$0000", bytes: sigHex, inst: "PACK_TYPE", comment: `; ${formatName}` },
                    { addr: "$0001", bytes: "$" + (this.pack.data[1] !== undefined ? this.pack.data[1].toString(16).padStart(2, "0").toUpperCase() : "FF"), inst: "BOOT_ENTRY", comment: "; Start of relocatable 6301 bootloader stub" },
                    { addr: "$0002", bytes: "$" + (this.pack.data[2] !== undefined ? this.pack.data[2].toString(16).padStart(2, "0").toUpperCase() : "FF"), inst: "PARAM_FLAG", comment: "; Parameter and zero-page flags" },
                    { addr: "$0003", bytes: "$" + (this.pack.data[3] !== undefined ? this.pack.data[3].toString(16).padStart(2, "0").toUpperCase() : "FF"), inst: "PACK_SIG", comment: "; Organiser I hardware identifier" }
                ];
            }
            return `
                <p class="region-detail-desc">
                    Cartridge offset <code>$0000</code> dictates the Organiser I boot behavior. A signature of <code>$03</code> denotes a bootable application pack with an auto-executing 6301 stub at <code>$0001</code>. A value of <code>$FC</code> denotes standard filesystem data records, and <code>$FF</code> indicates an unprogrammed UV EPROM.
                </p>
                ${this.renderAsmTable("// --- Datapak Header Bytes ($0000..$0009) ---", headerRows, "#e06c75")}
            `;
        }

        if (regionKey === "bootloader") {
            const ctx = this.getModelContext();
            if (ctx.isOrg2) {
                const d = (this.pack && this.pack.data) ? this.pack.data : [];
                const hex2 = (v) => "$" + ((v !== undefined ? v : 0xFF) & 0xFF).toString(16).padStart(2, "0").toUpperCase();
                const hex4 = (v) => "$" + ((v !== undefined ? v : 0) & 0xFFFF).toString(16).padStart(4, "0").toUpperCase();
                const execLen = d.length > 0x1A ? ((d[0x19] << 8) | d[0x1A]) : 0;
                const customRegs = (this.pack && Array.isArray(this.pack.customRegions)) ? this.pack.customRegions : [];
                const codeReg = customRegs.find(r => r.type === "code");
                const dictReg = customRegs.find(r => r.type === "dict");
                const execStartHex = codeReg ? hex4(codeReg.start) : "$001B";
                const jtStartHex = dictReg ? hex4(dictReg.start) : "—";

                const org2BootRows = [
                    { addr: "$0000:", bytes: `${hex2(d[0])} ${hex2(d[1])}`, inst: "OPK_HDR", comment: `; ${ctx.modelName} Pack Flags & Size (${hex2(d[0])} = OPK type)` },
                    { addr: "$000A:", bytes: "4D 41 49 4E", inst: "DIR_MAIN", comment: "; 11-byte MAIN directory entry (bootable code file)" },
                    { addr: "$0015:", bytes: "02 80", inst: "REC_LONG", comment: "; [02 80] Long binary record header for DV$LOAD" },
                    { addr: "$0019:", bytes: `${hex2(d[0x19])} ${hex2(d[0x1A])}`, inst: `LEN ${execLen}`, comment: `; Executable HD6303 block length (${execLen} bytes)` },
                    { addr: `${execStartHex}:`, bytes: "BD .. ..", inst: "DV$BOOT", comment: "; Relocatable entry: OS copies block to RAM & relocates" },
                    { addr: "ACMENU:", bytes: "OS SWI", inst: "TL$ADDI", comment: "; Install Forth app entry into Organiser II top-level menu" },
                    { addr: "REMOVE:", bytes: "OS SWI", inst: "TL$DELI", comment: "; Remove app menu entry cleanly on pack removal / reset" },
                    { addr: `${jtStartHex}:`, bytes: "CS + JT", inst: "DV$LOAD", comment: "; ExecCS + Relocation Jump Table (JT) + JTSum verification" }
                ];

                return `
                    <p class="region-detail-desc">
                        On <strong>${ctx.modelName}</strong> (${ctx.cpu}), bootable Datapaks do <em>not</em> use the Organiser I <code>$03</code> / <code>$4006</code> stub.
                        Instead, the OS <code>DV$BOOT</code> / <code>DV$LOAD</code> loader reads the <code>MAIN</code> directory record (<code>$000A..$0014</code>) and <code>[02 80]</code> long record (<code>$0015..$001A</code>), verifies <code>ExecCS</code> and the Relocation Jump Table (<code>JT</code> / <code>JTSum</code>), and invokes <code>ACMENU.BIN</code> (<code>TL$ADDI</code> / <code>TL$DELI</code>) to register the Forth application on the main menu.
                    </p>
                    ${this.renderAsmTable(`// --- ${ctx.modelName} (${ctx.cpu}) DV$BOOT & ACMENU.BIN Loader Structure ---`, org2BootRows, "#61afef")}
                `;
            }

            const verification = (this.pack && typeof this.pack.verifyBootloader === 'function')
                ? this.pack.verifyBootloader()
                : (typeof BootloaderVerifier !== 'undefined' && this.pack ? BootloaderVerifier.verify(this.pack.data) : null);
            const verifyCardHtml = (typeof BootloaderVerifier !== 'undefined' && verification)
                ? BootloaderVerifier.renderCard(verification)
                : "";

            const bootloaderRows = [
                { addr: "$4006:", bytes: "86 01", inst: "LDAA #$01", comment: "; Check if pack already initialized" },
                { addr: "$4008:", bytes: "B1 00 49", inst: "CMPA $0049", comment: "; Compare against zero-page boot flag" },
                { addr: "$400B:", bytes: "26 01", inst: "BNE  $400E", comment: "; Branch if not yet initialized" },
                { addr: "$400D:", bytes: "39", inst: "RTS", comment: "; Already active, return cleanly" },
                { addr: "$400E:", bytes: "B7 00 49", inst: "STAA $0049", comment: "; Set active flag in zero-page" },
                { addr: "$4011:", bytes: "96 72", inst: "LDAA $72", comment: "; Active slot mask ($10=Slot 1, $20=Slot 2)" },
                { addr: "$401C:", bytes: "CE 00 C6", inst: "LDX  #$00C6", comment: "; Seek Stage 2 Forth Engine in cartridge" },
                { addr: "$4026:", bytes: "CE 02 00", inst: "LDX  #$0200", comment: "; Stream 512 bytes off Datapak ripple bus" },
                { addr: "$4034:", bytes: "CC 41 FD", inst: "LDD  #$41FD", comment: "; RAM destination: External RAM $41FD" },
                { addr: "$4049:", bytes: "A7 00", inst: "STAA ,X", comment: "; Write Forth engine byte into static RAM" },
                { addr: "$4063:", bytes: "BD 41 FD", inst: "JSR  $41FD", comment: "; Initialize Forth runtime in RAM" },
                { addr: "$40B5:", bytes: "B7 47 F9", inst: "STAA $47F9", comment: "; Hook OCI Timer interrupt ($47F9)" },
                { addr: "$40B8:", bytes: "B7 47 F6", inst: "STAA $47F6", comment: "; Hook 1Hz RTC Tick interrupt ($47F6)" },
                { addr: "$40CA:", bytes: "39", inst: "RTS", comment: "; Return to Organiser Menu Loop ($0833)" }
            ];

            return `
                ${verifyCardHtml}
                <p class="region-detail-desc">
                    When a bootable Datapak ($03) is inserted, the Organiser I OS cold-boot routine copies this 199-byte machine code stub into external static RAM at <code>$4006</code> and executes it.
                    The stub disables bus contention, streams the Stage 2 Forth Engine from cartridge offset <code>$00C6</code> into RAM at <code>$41FD</code>, hooks the OCI timer (<code>$47F9</code>) and 1Hz RTC tick (<code>$47F6</code>), and returns cleanly to the OS loop.
                </p>
                ${this.renderAsmTable("// --- 6301 Relocatable Bootloader Assembly Listing ($4006..$40CC) ---", bootloaderRows, "#61afef")}
            `;
        }

        if (regionKey === "engine") {
            const ctx = this.getModelContext();
            if (ctx.isOrg2) {
                const org2EngineRows = [
                    { addr: "NEXT:", bytes: "EC 00", inst: "LDD  0,X", comment: "; Fetch 16-bit execution token from IP (X)" },
                    { addr: "NEXT+2:", bytes: "08 08", inst: "INX / INX", comment: "; Advance Forth Instruction Pointer (IP += 2)" },
                    { addr: "DOCOL:", bytes: "ED ..", inst: "STD  RSTACK", comment: "; Push caller IP onto Return Stack, enter word" },
                    { addr: "EXIT:", bytes: "EC ..", inst: "PUL RSTACK", comment: "; Pop Return Stack into IP and continue NEXT" },
                    { addr: "STREAM:", bytes: "OS SWI", inst: "PK$READ", comment: "; In-situ [02 8F] pack streaming via Organiser II OS" },
                    { addr: "OS_SWI:", bytes: "3F ..", inst: "SWI  DP$...", comment: "; Native HD6303 OS service calls (LCD, KB, BEEP, RTC)" }
                ];
                return `
                    <p class="region-detail-desc">
                        <strong>${ctx.modelName}</strong> (${ctx.cpu}) relocatable Indirect Threaded Code (ITC) runtime engine. Loaded and relocated into system RAM by <code>DV$LOAD</code>, dispatching native ${ctx.cpu} primitives, OS <code>SWI</code> services, and in-situ <code>[02 8F]</code> Datapak token threads.
                    </p>
                    ${this.renderAsmTable(`// --- ${ctx.modelName} (${ctx.cpu}) Forth ITC Runtime Engine ---`, org2EngineRows, "#e5c07b")}
                `;
            }

            const verification = (this.pack && typeof this.pack.verifyForthEngine === 'function')
                ? this.pack.verifyForthEngine()
                : (typeof EngineVerifier !== 'undefined' && this.pack ? EngineVerifier.verify(this.pack.data) : null);
            const verifyCardHtml = (typeof EngineVerifier !== 'undefined' && verification)
                ? EngineVerifier.renderCard(verification)
                : "";

            const engineRows = [
                { addr: "$41FD:", bytes: "DF DD", inst: "STX  $DD", comment: "; Entry: Cache page manager" },
                { addr: "$4201:", bytes: "CC 43 ED", inst: "LDD  #$43ED", comment: "; Thread dictionary pointer in RAM" },
                { addr: "$4206:", bytes: "39", inst: "RTS", comment: "; EXIT word return vector" },
                { addr: "$4207:", bytes: "8D 23", inst: "BSR  $422C", comment: "; SWAP primitive dispatch" },
                { addr: "$4210:", bytes: "8D 12", inst: "BSR  $4225", comment: "; OVER primitive dispatch" },
                { addr: "$4225:", bytes: "EC 00", inst: "LDD  0,X", comment: "; === THE CANONICAL FORTH NEXT FETCH PRIMITIVE ===" },
                { addr: "$4227:", bytes: "DD DD", inst: "STD  $DD", comment: "; Target execution token address" },
                { addr: "$4229:", bytes: "08", inst: "INX", comment: "; Advance Forth Instruction Pointer (IP += 2)" },
                { addr: "$422A:", bytes: "08", inst: "INX", comment: "; Advance IP second byte" },
                { addr: "$422B:", bytes: "39", inst: "RTS", comment: "; Dispatch Forth word action" },
                { addr: "$4243:", bytes: "8C 40 00", inst: "CPX  #$4000", comment: "; Check if address is in RAM or Datapak EPROM?" },
                { addr: "$4248:", bytes: "8D 19", inst: "BSR  $4263", comment: "; If in Datapak: stream page in-situ via data pack bus" }
            ];

            return `
                ${verifyCardHtml}
                <p class="region-detail-desc">
                    Indirect Threaded Code (ITC) inner interpreter. Because the Organiser I features only 2 KB of internal RAM, this runtime executes Forth words <em>in situ</em> directly off the Data pack cartridge using an address-translation cache.
                </p>
                ${this.renderAsmTable("// --- 6301 Forth ITC Inner Interpreter Assembly Listing ($41FD..$42B4) ---", engineRows, "#e5c07b")}
            `;
        }

        if (regionKey === "forth_code" || regionKey === "tokens") {
            const ctx = this.getModelContext();
            const tokenRows = this.decodeTokenThread();
            const desc = ctx.isOrg2
                ? `The compiled representation of your active Forth source code for <strong>${ctx.modelName}</strong>. Statements are compiled into 16-bit execution tokens (<code>[02 8F]</code> streaming record or RAM-resident block) terminated by <code>EXIT</code>.`
                : `The compiled representation of your active Forth source code. In Forth, statements are compiled into a sequential array of 16-bit word addresses (execution tokens) followed by literal arguments and terminated with <code>EXIT</code> (<code>$4206</code>).`;
            return `
                <p class="region-detail-desc">${desc}</p>
                <div class="asm-listing-box">
                    <table class="asm-table">
                        <thead>
                            <tr>
                                <th style="padding: 3px 8px; width: 120px; min-width: 120px;">Datapak Offset</th>
                                <th style="padding: 3px 8px; width: 100px; min-width: 100px;">16-Bit Token</th>
                                <th style="padding: 3px 8px;">Decoded Forth Operation</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${tokenRows.map(r => `
                                <tr>
                                    <td class="asm-cell-addr" style="width: 120px; min-width: 120px;">${r.offset}</td>
                                    <td class="asm-cell-inst" style="width: 100px; min-width: 100px; font-weight: bold;">${r.token}</td>
                                    <td class="asm-cell-comment" style="color: #98c379; font-weight: bold; font-style: normal;">${r.meaning}</td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            `;
        }

        if (regionKey === "menu") {
            const ctx = this.getModelContext();
            if (ctx.isOrg2) {
                const orgOpts = (typeof window !== 'undefined' && window.app && window.app.organiserOptions) ? window.app.organiserOptions : {};
                const appName = orgOpts.acmenuName || "FORTH";
                const appPos = orgOpts.acmenuPos !== undefined ? orgOpts.acmenuPos : 1;
                const escAppName = this.escapeHtml(appName);
                const org2MenuRows = [
                    { addr: "TL$ADDI", bytes: "SWI $76", inst: `ADD "${appName}"`, comment: `; Register '${appName}' in top-level menu at slot #${appPos}` },
                    { addr: "TL$DELI", bytes: "SWI $77", inst: `DEL "${appName}"`, comment: "; Remove menu item cleanly when pack is unplugged" },
                    { addr: "RUNNER", bytes: "LDX #IP", inst: "EXEC_FORTH", comment: "; Launch compiled Forth entry word on menu selection" }
                ];
                return `
                    <p class="region-detail-desc">
                        On <strong>${this.escapeHtml(ctx.modelName)}</strong>, top-level menu items are not stored in a fixed <code>$0833</code> table. Instead, <code>ACMENU.BIN</code> vectors invoke Organiser II OS services (<code>TL$ADDI</code> / <code>TL$DELI</code>) to dynamically insert and remove <code>${escAppName}</code> at menu position <code>${this.escapeHtml(appPos)}</code>.
                    </p>
                    ${this.renderAsmTable(`// --- ${ctx.modelName} ACMENU.BIN Menu Registration ---`, org2MenuRows, "#56b6c2")}
                `;
            }
            const menuRows = [
                { addr: "$0833", bytes: "RUN:", inst: "EXEC_APP", comment: "; Launch primary compiled Forth word" },
                { addr: "$0838", bytes: "SETUP:", inst: "RUN_SETUP", comment: "; Configure baud rate, parity, & display" },
                { addr: "$083E", bytes: "OFF:", inst: "SYS_OFF", comment: "; Enter Organiser deep sleep powerdown" }
            ];
            return `
                <p class="region-detail-desc">
                    Organiser I top-level menu entries registered into the system menu loop (e.g. <code>RUN:</code>, <code>SETUP:</code>, <code>OFF:</code>). Each menu item defines an ASCII label terminating in a colon followed by a two-byte execution token vector.
                </p>
                ${this.renderAsmTable("// --- OS Menu Records & Action Vectors ($0833..$0900) ---", menuRows, "#56b6c2")}
            `;
        }

        if (regionKey === "free") {
            const analysis = this.pack ? this.pack.analyzeRegions() : { usedBytes: 0, freeBytes: 0 };
            const freeStart = analysis.usedBytes;
            const freeBytes = analysis.freeBytes;
            const freeStartHex = "$" + freeStart.toString(16).padStart(4, "0").toUpperCase();
            const freeEndHex = "$" + (this.pack ? (this.pack.capacity - 1).toString(16).padStart(4, "0").toUpperCase() : "FFFF");
            return `
                <p class="region-detail-desc">
                    Un-programmed physical UV EPROM storage (${freeBytes.toLocaleString()} bytes from <code>${freeStartHex}</code> to <code>${freeEndHex}</code>). All bits remain in the erased logic-high (<code>$FF</code> / <code>%11111111</code>) state, ready to be burned with additional Forth dictionary words or application records.
                </p>
                <div style="background-color: var(--editor-bg); border: 1px solid var(--border-color); border-radius: 4px; padding: 10px; font-family: monospace; font-size: 11px; color: var(--text-color);">
                    <div>EPROM Physical Bit State: All bits = 1 (Float High)</div>
                    <div>Burnable Headroom: ${freeBytes.toLocaleString()} bytes available</div>
                    <div>Erase Method: Requires 15-20 min exposure to 253.7 nm UV-C radiation via quartz window</div>
                </div>
            `;
        }

        return "";
    }

    renderRegionDetailCard(regionType = this.activeRegion) {
        const reg = regionType || this.activeRegion;
        if (!reg) return "";

        const meta = this.getRegionMetadata(reg);
        const contentHtml = this.renderRegionContentOnly(reg);
        if (!contentHtml) return "";

        return `
            <div class="region-detail-card" style="border-color: ${meta.color};">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <span style="font-weight: bold; color: ${meta.color}; font-size: 13px; display: flex; align-items: center; gap: 6px;">
                        <i data-lucide="${meta.icon}"></i> ${this.escapeHtml(meta.title)}
                    </span>
                    <div style="display: flex; gap: 8px; align-items: center;">
                        <span class="tree-badge" style="background: ${meta.badgeBg}; color: ${meta.color}; border: 1px solid ${meta.color};">${this.escapeHtml(meta.badgeText)}</span>
                        <button class="modal-btn btn-popout-region" data-region="${this.escapeHtml(reg)}" title="Open this region in a separate floating window" style="padding: 1px 8px; font-size: 11px; display: inline-flex; align-items: center; gap: 4px;">
                            <i data-lucide="external-link" style="width: 12px; height: 12px;"></i> Pop Out Window
                        </button>
                        <button class="modal-btn" id="btn-close-region-detail" style="padding: 1px 8px; font-size: 11px;">Show Overview &times;</button>
                    </div>
                </div>
                ${contentHtml}
            </div>
        `;
    }

    openFloatingRegionWindow(regionKey) {
        if (!regionKey) return null;
        if (typeof document === 'undefined') return null;

        // If already open, bring to front, un-minimize, and pulse
        if (this.floatingWindows.has(regionKey)) {
            const existing = this.floatingWindows.get(regionKey);
            if (existing) {
                if (existing.classList.contains("minimized")) {
                    existing.classList.remove("minimized");
                    const icon = existing.querySelector(".btn-win-minimize i");
                    if (icon) icon.setAttribute("data-lucide", "minus");
                }
                this.bringWindowToFront(existing);
                existing.style.animation = "none";
                existing.offsetHeight; // trigger reflow
                existing.style.animation = "highlight-pulse 0.4s ease";
                if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
                return existing;
            }
        }

        const meta = this.getRegionMetadata(regionKey);
        const windowEl = document.createElement("div");
        windowEl.className = "floating-region-window";
        windowEl.setAttribute("data-region-key", regionKey);
        windowEl.style.borderColor = meta.color;

        // Cascade positions based on current count
        const count = this.floatingWindows.size;
        const offsetStep = 32;
        const maxW = (typeof window !== 'undefined' ? window.innerWidth : 1200);
        const maxH = (typeof window !== 'undefined' ? window.innerHeight : 800);
        const left = Math.max(20, Math.min(maxW - 540, 80 + ((count % 10) * offsetStep)));
        const top = Math.max(20, Math.min(maxH - 360, 90 + ((count % 10) * offsetStep)));
        windowEl.style.left = `${left}px`;
        windowEl.style.top = `${top}px`;
        windowEl.style.zIndex = `${this.nextZIndex++}`;

        windowEl.innerHTML = `
            <div class="floating-window-header">
                <div class="floating-window-title" style="color: ${meta.color};">
                    <i data-lucide="${meta.icon}" style="width: 14px; height: 14px;"></i>
                    <span>${this.escapeHtml(meta.title)}</span>
                    <span class="tree-badge" style="background: ${meta.badgeBg}; color: ${meta.color}; font-size: 10px; margin-left: 6px;">${this.escapeHtml(meta.badgeText)}</span>
                </div>
                <div class="floating-window-actions">
                    <button class="floating-window-btn btn-ext-popout" title="Open in separate OS browser window">
                        <i data-lucide="external-link" style="width: 12px; height: 12px;"></i>
                    </button>
                    <button class="floating-window-btn btn-win-minimize" title="Minimize / Restore window">
                        <i data-lucide="minus" style="width: 12px; height: 12px;"></i>
                    </button>
                    <button class="floating-window-btn close btn-win-close" title="Close window">
                        <i data-lucide="x" style="width: 12px; height: 12px;"></i>
                    </button>
                </div>
            </div>
            <div class="floating-window-body">
                ${this.renderRegionContentOnly(regionKey)}
            </div>
        `;

        document.body.appendChild(windowEl);
        this.floatingWindows.set(regionKey, windowEl);
        this.setupFloatingWindowEvents(windowEl, regionKey);

        if (typeof lucide !== 'undefined' && lucide.createIcons) {
            lucide.createIcons();
        }

        return windowEl;
    }

    openAllFloatingWindows() {
        const ctx = this.getModelContext();
        const regions = (this.pack && this.pack.isDataPack())
            ? ["header", "records", "free"]
            : ctx.isOrg2
                ? ["header", "bootloader", "engine", "forth_code", "menu"]
                : (this.pack && this.pack.isBlank())
                    ? ["header", "free"]
                    : ["header", "bootloader", "engine", "forth_code", "menu", "config"];
        regions.forEach(reg => {
            this.openFloatingRegionWindow(reg);
        });
    }

    bringWindowToFront(windowEl) {
        this.nextZIndex = Math.max(this.nextZIndex, 3000) + 1;
        windowEl.style.zIndex = `${this.nextZIndex}`;
    }

    setupFloatingWindowEvents(windowEl, regionKey) {
        const header = windowEl.querySelector(".floating-window-header");
        let isDragging = false;
        let startX = 0, startY = 0;
        let initialLeft = 0, initialTop = 0;

        windowEl.addEventListener("mousedown", () => {
            this.bringWindowToFront(windowEl);
        });

        if (header) {
            header.addEventListener("mousedown", (e) => {
                if (e.target.closest(".floating-window-btn")) return;
                isDragging = true;
                startX = e.clientX;
                startY = e.clientY;
                initialLeft = windowEl.offsetLeft;
                initialTop = windowEl.offsetTop;
                if (typeof document !== 'undefined') document.body.style.userSelect = "none";

                const onMouseMove = (moveEvt) => {
                    if (!isDragging) return;
                    const deltaX = moveEvt.clientX - startX;
                    const deltaY = moveEvt.clientY - startY;
                    const maxW = (typeof window !== 'undefined' ? window.innerWidth : 1200) - 100;
                    const maxH = (typeof window !== 'undefined' ? window.innerHeight : 800) - 40;
                    const newLeft = Math.max(0, Math.min(maxW, initialLeft + deltaX));
                    const newTop = Math.max(0, Math.min(maxH, initialTop + deltaY));
                    windowEl.style.left = `${newLeft}px`;
                    windowEl.style.top = `${newTop}px`;
                };

                const onMouseUp = () => {
                    isDragging = false;
                    if (typeof document !== 'undefined') document.body.style.userSelect = "";
                    if (typeof window !== 'undefined') {
                        window.removeEventListener("mousemove", onMouseMove);
                        window.removeEventListener("mouseup", onMouseUp);
                        window.removeEventListener("blur", onMouseUp);
                    }
                };

                if (typeof window !== 'undefined') {
                    window.addEventListener("mousemove", onMouseMove);
                    window.addEventListener("mouseup", onMouseUp);
                    window.addEventListener("blur", onMouseUp);
                }
            });
        }

        // Minimize / Restore button
        const minBtn = windowEl.querySelector(".btn-win-minimize");
        if (minBtn) {
            minBtn.addEventListener("click", () => {
                windowEl.classList.toggle("minimized");
                const icon = minBtn.querySelector("i");
                if (icon) {
                    if (windowEl.classList.contains("minimized")) {
                        icon.setAttribute("data-lucide", "square");
                    } else {
                        icon.setAttribute("data-lucide", "minus");
                    }
                    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
                }
            });
        }

        // Close button
        const closeBtn = windowEl.querySelector(".btn-win-close");
        if (closeBtn) {
            closeBtn.addEventListener("click", () => {
                windowEl.remove();
                this.floatingWindows.delete(regionKey);
            });
        }

        // External OS Browser Popout button
        const extBtn = windowEl.querySelector(".btn-ext-popout");
        if (extBtn) {
            extBtn.addEventListener("click", () => {
                this.openExternalBrowserWindow(regionKey);
            });
        }
    }

    openExternalBrowserWindow(regionKey) {
        if (typeof window === 'undefined') return;
        const meta = this.getRegionMetadata(regionKey);
        const contentHtml = this.renderRegionContentOnly(regionKey);
        const win = window.open("", `_blank_datapak_${regionKey}`, "width=760,height=540,resizable=yes,scrollbars=yes");
        if (!win) {
            alert("Pop-up window was blocked by your browser. Please allow popups for this site.");
            return;
        }

        const currentTheme = (typeof document !== 'undefined' && document.documentElement && document.documentElement.getAttribute("data-theme")) || "dark";

        const html = `<!DOCTYPE html>
<html data-theme="${this.escapeHtml(currentTheme)}">
<head>
    <meta charset="UTF-8">
    <title>${this.escapeHtml(meta.title)} — Datapak Region Inspector</title>
    <link rel="stylesheet" href="css/base.css">
    <link rel="stylesheet" href="css/components.css">
    <style>
        body {
            background-color: var(--bg-color, #1e1e1e);
            color: var(--text-color, #d4d4d4);
            margin: 0;
            padding: 16px;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            overflow-y: auto;
        }
        .header-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding-bottom: 12px;
            margin-bottom: 14px;
            border-bottom: 1px solid var(--border-color, #3e3e3e);
        }
        .header-title {
            font-size: 14px;
            font-weight: bold;
            color: ${this.escapeHtml(meta.color)};
            display: flex;
            align-items: center;
            gap: 8px;
        }
    </style>
</head>
<body>
    <div class="header-bar">
        <div class="header-title">
            <span>${this.escapeHtml(meta.title)}</span>
            <span class="tree-badge" style="background: ${this.escapeHtml(meta.badgeBg)}; color: ${this.escapeHtml(meta.color)};">${this.escapeHtml(meta.badgeText)}</span>
        </div>
        <span style="font-size: 11px; color: #888;">${(this.pack && typeof this.pack.isOrganiser2Pack === 'function' && this.pack.isOrganiser2Pack()) ? 'Organiser II Datapak Inspector' : 'Organiser I Datapak Inspector'}</span>
    </div>
    ${contentHtml}
</body>
</html>`;
        win.document.open();
        win.document.write(html);
        win.document.close();
    }

    updateAllFloatingWindows() {
        this.floatingWindows.forEach((windowEl, regionKey) => {
            const meta = this.getRegionMetadata(regionKey);
            const titleSpan = windowEl.querySelector(".floating-window-title span:first-of-type");
            if (titleSpan) {
                titleSpan.textContent = meta.title;
            }
            const body = windowEl.querySelector(".floating-window-body");
            if (body) {
                body.innerHTML = this.renderRegionContentOnly(regionKey);
                body.querySelectorAll(".record-row-inspect").forEach(row => {
                    row.addEventListener("click", () => {
                        const off = parseInt(row.getAttribute("data-offset"), 10);
                        if (!isNaN(off)) {
                            this.jumpToOffset(off);
                            if (typeof window !== 'undefined' && window.app) {
                                window.app.switchTab("memory");
                            }
                        }
                    });
                });
                body.querySelectorAll("[data-inspect-region]").forEach(btn => {
                    btn.addEventListener("click", () => {
                        const targetReg = btn.getAttribute("data-inspect-region");
                        if (targetReg) {
                            this.openFloatingRegionWindow(targetReg);
                        }
                    });
                });
            }
            const badge = windowEl.querySelector(".tree-badge");
            if (badge) {
                badge.textContent = meta.badgeText;
            }
        });
        if (typeof lucide !== 'undefined' && lucide.createIcons) {
            lucide.createIcons();
        }
    }

    destroy() {
        if (this.floatingWindows) {
            this.floatingWindows.forEach((windowEl) => {
                if (windowEl && windowEl.parentNode) {
                    windowEl.parentNode.removeChild(windowEl);
                }
            });
            this.floatingWindows.clear();
        }
    }

    getForthOpDescription(name) {
        if (!name) return "";
        const info = {
            "CLS": "( -- ) Clear 16-char LCD display",
            "LCD-CLEAR": "( -- ) Clear 16-char LCD display",
            "LCD-AT": "( pos -- ) Move LCD cursor to position (0..15)",
            "LCD-PRINT": "( addr len -- ) Print string on LCD",
            "TYPE": "( addr len -- ) Print string on LCD",
            "EMIT": "( ch -- ) Output ASCII character to LCD",
            "SPACE": "( -- ) Output space character",
            "SPACES": "( n -- ) Output n spaces",
            "CR": "( -- ) Advance / reset LCD line",
            ".S": "( -- ) Display stack contents",
            "BL": "( -- 32 ) Push ASCII space ($20)",
            "COUNT": "( addr -- addr+1 len ) Unpack counted string",
            "CMOVE": "( src dst n -- ) Copy n bytes",
            "FILL": "( addr n byte -- ) Fill n bytes with value",
            "BEEP": "( -- ) Sound piezo chime",
            "MS": "( ms -- ) Delay for ms milliseconds",
            "TIME@": "( -- s m h ) Read RTC clock",
            "KEY": "( -- ch ) Wait for keypress",
            "KEY?": "( -- flag ) Check if key is pressed",
            "ON-CLEAR?": "( -- flag ) Check ON/CLEAR key",
            "SAMPLE-1SEC-TICKS": "( -- ticks ) Read 1Hz RTC tick counter",
            "DUP": "( n -- n n ) Duplicate top of stack",
            "?DUP": "( n -- n n | 0 ) Duplicate if non-zero",
            "DROP": "( n -- ) Discard top of stack",
            "2DUP": "( a b -- a b a b ) Duplicate top pair",
            "2DROP": "( a b -- ) Discard top pair",
            "SWAP": "( a b -- b a ) Swap top two items",
            "OVER": "( a b -- a b a ) Copy second item to top",
            "ROT": "( a b c -- b c a ) Rotate top three items",
            ">R": "( n -- ) ( R: -- n ) Move to Return Stack",
            "R>": "( -- n ) ( R: n -- ) Pop from Return Stack",
            "I": "( -- n ) Copy innermost loop index",
            "R@": "( -- n ) Copy top of Return Stack",
            "J": "( -- n ) Copy outer loop index",
            "LEAVE": "( -- ) Exit DO..LOOP on next iteration",
            "+": "( a b -- a+b ) 16-bit signed addition",
            "-": "( a b -- a-b ) 16-bit signed subtraction",
            "*": "( a b -- a*b ) 16-bit multiplication",
            "/": "( a b -- a/b ) 16-bit signed division",
            "MOD": "( a b -- rem ) Remainder of a / b",
            "/MOD": "( a b -- rem quot ) Divide with remainder",
            "1+": "( n -- n+1 ) Increment by 1",
            "1-": "( n -- n-1 ) Decrement by 1",
            "2+": "( n -- n+2 ) Increment by 2",
            "2-": "( n -- n-2 ) Decrement by 2",
            "2*": "( n -- n*2 ) Arithmetic shift left",
            "2/": "( n -- n/2 ) Arithmetic shift right",
            "NEGATE": "( n -- -n ) Two's complement negate",
            "MINUS": "( n -- -n ) Two's complement negate",
            "ABS": "( n -- |n| ) Absolute value",
            "MIN": "( a b -- min ) Minimum of top two",
            "MAX": "( a b -- max ) Maximum of top two",
            "AND": "( a b -- a&b ) Bitwise AND",
            "OR": "( a b -- a|b ) Bitwise OR",
            "XOR": "( a b -- a^b ) Bitwise XOR",
            "=": "( a b -- flag ) True (-1) if equal",
            "<>": "( a b -- flag ) True (-1) if not equal",
            "<": "( a b -- flag ) True (-1) if a < b",
            ">": "( a b -- flag ) True (-1) if a > b",
            "U<": "( u1 u2 -- flag ) Unsigned less-than",
            "U>": "( u1 u2 -- flag ) Unsigned greater-than",
            "0=": "( n -- flag ) True (-1) if n == 0",
            "NOT": "( n -- flag ) Logical / bitwise NOT",
            "0<": "( n -- flag ) True (-1) if n < 0",
            "0>": "( n -- flag ) True (-1) if n > 0",
            "0<>": "( n -- flag ) True (-1) if n != 0",
            "TRUE": "( -- -1 ) Push true flag ($FFFF)",
            "FALSE": "( -- 0 ) Push false flag ($0000)",
            "@": "( addr -- n ) Fetch 16-bit word",
            "!": "( n addr -- ) Store 16-bit word",
            "+!": "( n addr -- ) Add n to 16-bit word at addr",
            "C@": "( addr -- byte ) Fetch 8-bit byte",
            "C!": "( byte addr -- ) Store 8-bit byte",
            "DECIMAL": "( -- ) Set number base to 10",
            "HEX": "( -- ) Set number base to 16",
            ".": "( n -- ) Print signed number",
            "U.": "( u -- ) Print unsigned number",
            "?": "( addr -- ) Fetch and print 16-bit value",
            "EXECUTE": "( xt -- ) Execute word at token address",
            "STANDBY": "( -- ) Enter Organiser standby mode",
            "SLEEP": "( -- ) Enter Organiser standby mode",
            "OFF": "( -- ) Power down Organiser",
            "POWER-DOWN": "( -- ) Power down Organiser",
            "MENU": "( -- ) Return to Organiser top-level menu",
            "BYE": "( -- ) Return to Organiser top-level menu",
            "LATEST": "( -- addr ) Push latest dictionary NFA",
            "EXIT": "( -- ) Return from colon word (pop Return Stack)"
        };
        const primary = name.split(" / ")[0].trim();
        return info[primary] || info[name.trim()] || "";
    }

    decodeTokenThread() {
        const legacyPrimitiveMap = {
            0x4225: "DUP",
            0x422C: "DROP",
            0x4207: "SWAP",
            0x4210: "OVER",
            0x4280: "+ (Add)",
            0x4288: "- (Subtract)",
            0x4290: "* (Multiply)",
            0x4298: "/ (Divide)",
            0x42A0: "@ (Fetch 16-bit)",
            0x42A8: "! (Store 16-bit)",
            0x42B0: "C@ (Fetch byte)",
            0x42B8: "C! (Store byte)",
            0x4310: "CLS / LCD-CLEAR (Clear 16-char LCD)",
            0x4320: "LCD-PRINT (Print to LCD)",
            0x4330: "BEEP (Sound piezo chime)",
            0x4340: "TIME@ (Read RTC clock)",
            0x4270: "(LIT)",
            0x4206: "EXIT (Return from word)",
            0x4430: "CLS / LCD-CLEAR (Clear 16-char LCD)",
            0x4440: "(.\") / LCD-PRINT (Print to LCD)",
            0x4464: "(LIT)",
            0x4476: "BEEP (Sound piezo chime)",
            0x448E: "EXIT (Return from word)"
        };

        const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        const bin = this.pack && this.pack.data ? this.pack.data : new Uint8Array(0);
        const cap = this.pack ? this.pack.capacity : bin.length;
        const meta = this.pack ? this.pack.tokenThreadMeta : null;

        // Build address -> primitive name map (compiler metadata takes precedence over legacy defaults)
        const addrToPrim = new Map();
        const rawPrimName = new Map();
        if (meta && meta.primitiveMap) {
            for (const [name, addr] of Object.entries(meta.primitiveMap)) {
                if (typeof addr !== "number") continue;
                const existing = addrToPrim.get(addr);
                if (!existing) {
                    addrToPrim.set(addr, name);
                    rawPrimName.set(addr, name);
                } else if (!existing.split(" / ").includes(name)) {
                    addrToPrim.set(addr, `${existing} / ${name}`);
                }
            }
        } else {
            for (const [addrStr, name] of Object.entries(legacyPrimitiveMap)) {
                const addr = Number(addrStr);
                addrToPrim.set(addr, name);
                rawPrimName.set(addr, name);
            }
        }

        // Build address -> colon word name map (from compiler metadata + Stage 2 menu runners)
        const addrToWord = new Map();
        if (meta && meta.wordThreadAddrs) {
            for (const [name, addr] of Object.entries(meta.wordThreadAddrs)) {
                if (typeof addr === "number" && addr >= 0x02B5 && addr < cap) {
                    addrToWord.set(addr, name);
                }
            }
        }

        // Scan Stage 2 Engine for menu runner patterns: 7F 00 40 CE <hi> <lo> DF DD BD 41 FD
        const scanEnd = Math.min(cap - 10, 0x0500);
        for (let i = 0x00C6; i < scanEnd; i++) {
            if (bin[i] === 0x7F && bin[i + 1] === 0x00 && bin[i + 2] === 0x40 &&
                bin[i + 3] === 0xCE && bin[i + 6] === 0xDF && bin[i + 7] === 0xDD &&
                bin[i + 8] === 0xBD && bin[i + 9] === 0x41 && bin[i + 10] === 0xFD) {
                const entryAddr = (bin[i + 4] << 8) | bin[i + 5];
                if (entryAddr >= 0x02B5 && entryAddr < cap && !addrToWord.has(entryAddr)) {
                    addrToWord.set(entryAddr, "Menu Entry Thread");
                }
            }
        }

        // Determine thread start address:
        // 1. Earliest known colon/menu thread address
        // 2. Legacy pack if $02B5 holds a legacy primitive token
        // 3. Default compiler thread base ($0500), skipping any leading $0000 gap
        let ptr = 0x0500;
        if (addrToWord.size > 0) {
            ptr = Math.min(...addrToWord.keys());
        } else if (cap > 0x02B6) {
            const firstAt2B5 = (bin[0x02B5] << 8) | bin[0x02B6];
            if (legacyPrimitiveMap[firstAt2B5]) {
                ptr = 0x02B5;
            }
        }

        const endLimit = (this.pack && this.pack.tokenThreadMeta) ? cap : Math.min(cap, 0x0833);
        while (ptr + 1 < endLimit && bin[ptr] === 0x00 && bin[ptr + 1] === 0x00) {
            ptr += 2;
        }

        const rows = [];
        let lastWasExit = false;

        while (ptr + 1 < endLimit && bin[ptr] !== 0xFF) {
            const wordAddr = (bin[ptr] << 8) | bin[ptr + 1];
            const offsetStr = "$" + ptr.toString(16).padStart(4, "0").toUpperCase();
            const hexWordStr = "$" + wordAddr.toString(16).padStart(4, "0").toUpperCase();
            const wordLabel = addrToWord.has(ptr) ? `[${esc(addrToWord.get(ptr))}] ` : "";

            // Stop if we hit $0000 padding after an EXIT
            if (wordAddr === 0x0000) {
                if (lastWasExit) break;
                rows.push({
                    offset: offsetStr,
                    token: hexWordStr,
                    meaning: `${wordLabel}NOP / Pad ($0000)`
                });
                ptr += 2;
                continue;
            }
            lastWasExit = false;

            const primName = rawPrimName.get(wordAddr) || addrToPrim.get(wordAddr) || "";
            const isLit = primName === "(LIT)" || wordAddr === 0x4270 || wordAddr === 0x4464;
            const isStr = primName === '(.")' || primName === '(,")' || wordAddr === 0x4440;
            const isBranch = primName === "(BRANCH)" || primName === "(0BRANCH)" || primName === "(LOOP)" || primName === "(+LOOP)";

            if (isLit && ptr + 3 < endLimit) {
                const val = (bin[ptr + 2] << 8) | bin[ptr + 3];
                const signedVal = val > 0x7FFF ? val - 0x10000 : val;
                rows.push({
                    offset: offsetStr,
                    token: hexWordStr,
                    meaning: `${wordLabel}(LIT) ${signedVal} ($${val.toString(16).padStart(4, "0").toUpperCase()}) — Push 16-bit literal onto Data Stack`
                });
                ptr += 4;
            } else if (isStr && ptr + 2 < endLimit) {
                const strLen = bin[ptr + 2];
                const strEnd = Math.min(endLimit, ptr + 3 + strLen);
                let text = "";
                for (let j = ptr + 3; j < strEnd; j++) {
                    const ch = bin[j];
                    text += (ch >= 32 && ch <= 126) ? String.fromCharCode(ch) : ".";
                }
                const labelOp = primName === '(,")' ? '(,")' : '(.")';
                const strDesc = primName === '(,")' ? "Push inline string addr & len" : "Print inline string to LCD";
                rows.push({
                    offset: offsetStr,
                    token: hexWordStr,
                    meaning: `${wordLabel}${labelOp} "${esc(text)}" — ${strDesc}`
                });
                ptr = ptr + 3 + strLen;
                if (ptr & 1) ptr += 1; // word-alignment pad byte
            } else if (isBranch && ptr + 3 < endLimit) {
                const target = (bin[ptr + 2] << 8) | bin[ptr + 3];
                const targetHex = "$" + target.toString(16).padStart(4, "0").toUpperCase();
                const branchDescs = {
                    "(BRANCH)": `Unconditional jump to ${targetHex}`,
                    "(0BRANCH)": `Branch to ${targetHex} if top of stack = 0`,
                    "(LOOP)": `Increment loop index by 1; loop to ${targetHex}`,
                    "(+LOOP)": `Add n to loop index; loop to ${targetHex}`
                };
                rows.push({
                    offset: offsetStr,
                    token: hexWordStr,
                    meaning: `${wordLabel}${esc(primName)} -> ${targetHex} — ${branchDescs[primName] || "Branch"}`
                });
                ptr += 4;
            } else {
                // Heuristic for loaded packs without compiler metadata: detect inline counted string after RAM primitive
                let handledHeuristicStr = false;
                if (!addrToPrim.has(wordAddr) && wordAddr >= 0x4200 && wordAddr < 0x4800 && ptr + 4 < endLimit) {
                    const candLen = bin[ptr + 2];
                    if (candLen >= 2 && candLen <= 64 && ptr + 3 + candLen <= endLimit) {
                        let allPrintable = true;
                        let text = "";
                        for (let j = ptr + 3; j < ptr + 3 + candLen; j++) {
                            const ch = bin[j];
                            if (ch < 0x20 || ch > 0x7E) {
                                allPrintable = false;
                                break;
                            }
                            text += String.fromCharCode(ch);
                        }
                        if (allPrintable) {
                            rows.push({
                                offset: offsetStr,
                                token: hexWordStr,
                                meaning: `${wordLabel}String Primitive "${esc(text)}" — Inline counted string (${candLen} chars)`
                            });
                            ptr = ptr + 3 + candLen;
                            if (ptr & 1) ptr += 1;
                            handledHeuristicStr = true;
                        }
                    }
                }
                if (handledHeuristicStr) continue;

                let meaning;
                if (addrToPrim.has(wordAddr)) {
                    const pName = addrToPrim.get(wordAddr);
                    const pDesc = this.getForthOpDescription(pName);
                    meaning = pDesc ? `${esc(pName)} — ${esc(pDesc)}` : esc(pName);
                } else if (addrToWord.has(wordAddr)) {
                    meaning = `CALL ${esc(addrToWord.get(wordAddr))} — Execute user colon definition`;
                } else if (wordAddr === 0x4200) {
                    meaning = "User Word Execution — Enter colon definition (DOCOL)";
                } else if (wordAddr >= 0x4700 && wordAddr < 0x4800) {
                    meaning = `RAM Variable / Buffer Address (${hexWordStr})`;
                } else if (wordAddr >= 0x4000 && wordAddr < 0x4800) {
                    meaning = `RAM Primitive (${hexWordStr}) — Native 6301 routine in Stage 2 Engine`;
                } else if (wordAddr >= 0x0500 && wordAddr < endLimit) {
                    const dir = wordAddr <= ptr ? "backward" : "forward";
                    meaning = `Thread / Branch Target (${hexWordStr}) — ${dir} jump or word call`;
                } else {
                    const signedVal = wordAddr > 0x7FFF ? wordAddr - 0x10000 : wordAddr;
                    const valStr = signedVal !== wordAddr ? `${signedVal} / ${wordAddr}` : `${wordAddr}`;
                    const asciiHint = (wordAddr >= 0x20 && wordAddr <= 0x7E)
                        ? `, ASCII '${esc(String.fromCharCode(wordAddr))}'`
                        : "";
                    meaning = `Inline Literal / Operand: ${valStr} (${hexWordStr}${asciiHint})`;
                }
                rows.push({
                    offset: offsetStr,
                    token: hexWordStr,
                    meaning: `${wordLabel}${meaning}`
                });
                ptr += 2;
                if (primName === "EXIT" || wordAddr === 0x4206 || wordAddr === 0x448E) {
                    lastWasExit = true;
                }
            }
        }

        return rows;
    }

    renderMemoryBarBlocks(analysis) {
        let html = "";
        const total = this.pack.capacity;
        for (const reg of analysis.regions) {
            const size = (reg.end - reg.start) + 1;
            const pct = Math.max(0.5, (size / total) * 100);
            let cssClass = "mem-free";
            if (reg.type === "header") cssClass = "mem-header";
            else if (reg.type === "records") cssClass = "mem-records";
            else if (reg.type === "bootloader") cssClass = "mem-boot";
            else if (reg.type === "engine") cssClass = "mem-engine";
            else if (reg.type === "forth_code") cssClass = "mem-threads";
            else if (reg.type === "menu") cssClass = "mem-menu";
            else if (reg.type === "config") cssClass = "mem-config";
            else if (reg.type === "free") cssClass = "mem-free";

            const isSelected = (this.activeRegion === reg.type || (this.activeRegion && this.activeRegion.startsWith("record_") && reg.type === "records"));
            const activeStyle = isSelected ? "outline: 2px solid #fff; z-index: 10;" : "";

            html += `<div class="mem-block ${cssClass}" data-region-type="${reg.type}" style="width: ${pct}%; cursor: pointer; ${activeStyle}" title="${this.escapeHtml(reg.name)} ($${reg.start.toString(16).toUpperCase()}..$${reg.end.toString(16).toUpperCase()}) — Click to inspect"></div>`;
        }
        return html;
    }

    escapeHtml(str) {
        if (str === null || str === undefined) return "";
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    getByteRegion(byteAddr, b) {
        if (this.pack) {
            if (this.pack.isBlank()) return "free";
            const analysis = this.pack.analyzeRegions();
            if (analysis && Array.isArray(analysis.regions)) {
                for (let i = 0; i < analysis.regions.length; i++) {
                    const r = analysis.regions[i];
                    if (byteAddr >= r.start && byteAddr <= r.end) {
                        return r.type || "free";
                    }
                }
            }
        }
        return "free";
    }

    renderHexRows() {
        let html = "";
        const end = Math.min(this.pack.capacity, this.currentOffset + (this.rowsPerPage * 16));

        // Harmonized palette across bar, legend, cards, and hex inspector
        const palette = {
            header: { hex: "#e06c75", rgba: "rgba(224, 108, 117, 0.25)", text: "#e06c75" },
            records: { hex: "#4ec9b0", rgba: "rgba(78, 201, 176, 0.25)", text: "#4ec9b0" },
            bootloader: { hex: "#61afef", rgba: "rgba(97, 175, 239, 0.25)", text: "#61afef" },
            engine: { hex: "#e5c07b", rgba: "rgba(229, 192, 123, 0.25)", text: "#e5c07b" },
            forth_code: { hex: "#98c379", rgba: "rgba(152, 195, 121, 0.25)", text: "#98c379" },
            menu: { hex: "#56b6c2", rgba: "rgba(86, 182, 194, 0.25)", text: "#56b6c2" },
            config: { hex: "#c678dd", rgba: "rgba(198, 120, 221, 0.25)", text: "#c678dd" },
            free: { hex: "#3e4451", rgba: "rgba(62, 68, 81, 0.3)", text: "#5c6370" }
        };

        let selectedRecRange = null;
        if (this.activeRegion && this.activeRegion.startsWith("record_") && this.pack && typeof this.pack.parseDataRecords === 'function') {
            const recIdx = parseInt(this.activeRegion.replace("record_", ""), 10);
            const targetRec = this.pack.parseDataRecords().find(r => r.index === recIdx);
            if (targetRec) {
                selectedRecRange = { start: targetRec.offset, end: targetRec.offset + targetRec.length - 1 };
            }
        }

        for (let rowAddr = this.currentOffset; rowAddr < end; rowAddr += 16) {
            let hexBytes = "";
            let asciiStr = "";

            for (let col = 0; col < 16; col++) {
                const byteAddr = rowAddr + col;
                if (byteAddr < this.pack.capacity) {
                    const b = this.pack.data[byteAddr];
                    const hexStr = b.toString(16).padStart(2, "0").toUpperCase();
                    const regType = this.getByteRegion(byteAddr, b);
                    const pal = palette[regType] || palette.free;
                    const isActive = selectedRecRange
                        ? (byteAddr >= selectedRecRange.start && byteAddr <= selectedRecRange.end)
                        : (this.activeRegion === regType || (this.activeRegion === "tokens" && regType === "forth_code"));

                    let colorStyle = "";
                    if (isActive) {
                        colorStyle = `color: ${pal.hex}; font-weight: bold; background: ${pal.rgba}; border-radius: 2px; text-shadow: 0 0 3px ${pal.hex};`;
                    } else if (this.activeRegion) {
                        colorStyle = `color: ${pal.text}; opacity: 0.45;`;
                    } else {
                        colorStyle = `color: ${pal.text}; ${regType !== 'free' ? 'font-weight: 500;' : ''}`;
                    }

                    hexBytes += `<span style="${colorStyle}">${hexStr}</span>${col === 7 ? "  " : " "}`;

                    // ASCII representation
                    if (b >= 32 && b <= 126) {
                        const rawChar = String.fromCharCode(b);
                        const escapedChar = rawChar === "<" ? "&lt;" : (rawChar === ">" ? "&gt;" : (rawChar === "&" ? "&amp;" : rawChar));
                        if (isActive) {
                            asciiStr += `<span style="color: ${pal.hex}; font-weight: bold; background: ${pal.rgba}; border-radius: 2px;">${escapedChar}</span>`;
                        } else if (this.activeRegion) {
                            asciiStr += `<span style="color: ${pal.text}; opacity: 0.45;">${escapedChar}</span>`;
                        } else {
                            asciiStr += `<span style="color: ${pal.text};">${escapedChar}</span>`;
                        }
                    } else {
                        asciiStr += `<span style="color: #444;">.</span>`;
                    }
                } else {
                    hexBytes += "   ";
                    asciiStr += " ";
                }
            }

            html += `
                <tr>
                    <td class="hex-addr">$${rowAddr.toString(16).padStart(4, "0").toUpperCase()}</td>
                    <td class="hex-bytes">${hexBytes}</td>
                    <td class="hex-ascii">${asciiStr}</td>
                </tr>
            `;
        }
        return html;
    }

    updateHexGridOnly() {
        const tbody = this.container.querySelector("#hex-dump-tbody");
        if (tbody) {
            tbody.innerHTML = this.renderHexRows();
        }
        const pageInfo = this.container.querySelector("#hex-page-info");
        if (pageInfo) {
            const startHex = this.currentOffset.toString(16).padStart(4, "0").toUpperCase();
            const endHex = Math.min(this.pack.capacity - 1, this.currentOffset + (this.rowsPerPage * 16) - 1).toString(16).padStart(4, "0").toUpperCase();
            pageInfo.textContent = `Offset $${startHex} - $${endHex}`;
        }
        const prevBtn = this.container.querySelector("#btn-hex-prev");
        const nextBtn = this.container.querySelector("#btn-hex-next");
        if (prevBtn) prevBtn.disabled = (this.currentOffset === 0);
        if (nextBtn) nextBtn.disabled = (this.currentOffset + (this.rowsPerPage * 16) >= this.pack.capacity);
    }

    bindEvents() {
        const prevBtn = this.container.querySelector("#btn-hex-prev");
        const nextBtn = this.container.querySelector("#btn-hex-next");

        if (prevBtn) {
            prevBtn.addEventListener("click", () => {
                this.currentOffset = Math.max(0, this.currentOffset - (this.rowsPerPage * 16));
                this.updateHexGridOnly();
            });
        }

        if (nextBtn) {
            nextBtn.addEventListener("click", () => {
                if (this.currentOffset + (this.rowsPerPage * 16) < this.pack.capacity) {
                    this.currentOffset += (this.rowsPerPage * 16);
                    this.updateHexGridOnly();
                }
            });
        }

        // Memory bar block clicks
        this.container.querySelectorAll(".mem-block[data-region-type]").forEach(block => {
            block.addEventListener("click", () => {
                const regType = block.getAttribute("data-region-type");
                this.inspectRegion(regType);
            });
        });

        // Legend clicks
        this.container.querySelectorAll(".legend-item[data-legend-reg]").forEach(item => {
            item.addEventListener("click", () => {
                const regType = item.getAttribute("data-legend-reg");
                this.inspectRegion(regType);
            });
        });

        // Record row inspection clicks
        this.container.querySelectorAll(".record-row-inspect[data-jump-offset]").forEach(row => {
            row.addEventListener("click", () => {
                const offset = parseInt(row.getAttribute("data-jump-offset"), 10);
                const recIdx = row.getAttribute("data-record-index");
                if (recIdx) {
                    this.inspectRegion(`record_${recIdx}`, offset);
                } else {
                    this.currentOffset = Math.floor(offset / 16) * 16;
                    this.render();
                }
            });
        });

        // Inline region switch buttons (e.g., "All Records")
        this.container.querySelectorAll("[data-inspect-region]").forEach(btn => {
            btn.addEventListener("click", () => {
                this.inspectRegion(btn.getAttribute("data-inspect-region"));
            });
        });

        // Close region detail card button
        const closeBtn = this.container.querySelector("#btn-close-region-detail");
        if (closeBtn) {
            closeBtn.addEventListener("click", () => {
                this.inspectRegion(null);
            });
        }

        // Pop out region into separate floating window
        this.container.querySelectorAll(".btn-popout-region").forEach(btn => {
            btn.addEventListener("click", () => {
                const reg = btn.getAttribute("data-region") || this.activeRegion;
                this.openFloatingRegionWindow(reg);
            });
        });

        // Pop out all windows button
        const popoutAllBtn = this.container.querySelector("#btn-popout-all-windows");
        if (popoutAllBtn) {
            popoutAllBtn.addEventListener("click", () => {
                this.openAllFloatingWindows();
            });
        }

        // Refresh lucide icons if loaded
        if (typeof lucide !== 'undefined' && lucide.createIcons) {
            lucide.createIcons();
        }
    }

    destroy() {
        if (this.floatingWindows) {
            this.floatingWindows.forEach((windowEl) => {
                if (windowEl && windowEl.parentNode) {
                    windowEl.parentNode.removeChild(windowEl);
                }
            });
            this.floatingWindows.clear();
        }
    }
}

if (typeof module !== 'undefined') module.exports = { MemoryMapView };
