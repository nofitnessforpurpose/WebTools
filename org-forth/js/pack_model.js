/**
 * Org-Forth - Organiser I Data pack Model & Signalling
 * Models 8K, 16K, 32K, and 64K Linear Data packs with bitwise EPROM programming rules ($1 -> $0).
 */

class PackModel {
    constructor(capacityBytes = 16384, name = "UNTITLED", pagingMode = null) {
        this.name = name;
        this.capacity = capacityBytes; // 8192, 16384, 32768, 65536
        this.pagingMode = pagingMode || (capacityBytes >= 32768 ? 'paged' : 'linear');
        this.targetDevice = 'organiser1';
        this.customRegions = null;
        this.eopOffset = null;
        this.tokenThreadMeta = null;
        this.data = new Uint8Array(this.capacity);
        this._regionCache = null;
        this.erase();
        this.isModified = false;
        this.invalidateCache();
    }

    invalidateCache() {
        this._regionCache = null;
    }

    /**
     * Physical UV EPROM Erase:
     * Sets all bytes to $FF (floating gates discharged).
     */
    erase() {
        for (let i = 0; i < this.capacity; i++) {
            this.data[i] = 0xFF;
        }
        this.eopOffset = null;
        this.tokenThreadMeta = null;
        this.isModified = false;
        this.invalidateCache();
    }

    /**
     * Physical EPROM Programming (21V Vpp Strobe):
     * Bits can only transition from 1 to 0!
     */
    programByte(address, byteVal) {
        if (address < 0 || address >= this.capacity) {
            throw new Error(`Address $${address.toString(16).toUpperCase()} out of bounds (Pack size: ${this.capacity})`);
        }
        const current = this.data[address];
        const target = byteVal & 0xFF;

        // Check if attempting to flip any 0 bit back to 1
        if ((current & target) !== target) {
            const forbiddenBits = (~current) & target;
            throw new Error(`Physical EPROM Error at $${address.toString(16).toUpperCase()}: Cannot flip bit 0->1 without UV erase (Current: $${current.toString(16).padStart(2, "0").toUpperCase()}, Target: $${target.toString(16).padStart(2, "0").toUpperCase()})`);
        }

        this.data[address] &= target;
        this.isModified = true;
        this.invalidateCache();
        return this.data[address];
    }

    programBlock(startAddress, bytes) {
        for (let i = 0; i < bytes.length; i++) {
            this.programByte(startAddress + i, bytes[i]);
        }
    }

    getSignature() {
        return this.data[0];
    }

    isBootable() {
        return this.data[0] === 0x03;
    }

    isDataPack() {
        return this.data[0] === 0xFC;
    }

    isBlank() {
        return this.data[0] === 0xFF;
    }

    isOrganiser2Pack() {
        const sig = this.data[0];
        return this.targetDevice === 'organiser2' || sig === 0x01 || sig === 0x02 || sig === 0x04;
    }

    verifyBootloader() {
        if (typeof BootloaderVerifier !== 'undefined') {
            return BootloaderVerifier.verify(this.data);
        } else if (typeof require !== 'undefined') {
            try {
                const bv = require('./bootloader_verifier.js');
                return bv.verify(this.data);
            } catch (_) { }
        }
        return null;
    }

    verifyForthEngine() {
        if (typeof EngineVerifier !== 'undefined') {
            return EngineVerifier.verify(this.data);
        } else if (typeof require !== 'undefined') {
            try {
                const ev = require('./engine_verifier.js');
                return ev.verify(this.data);
            } catch (_) { }
        }
        return null;
    }

    /**
     * Unpacks an Organiser I 6-bit compressed ASCII bitstream ($F12E..$F172).
     * 4 characters are packed per 3 bytes (LSB-first); code 63 ($3F) terminates.
     */
    unpack6BitText(payload) {
        const bits = [];
        for (let i = 0; i < payload.length; i++) {
            const b = payload[i];
            for (let bit = 0; bit < 8; bit++) bits.push((b >> bit) & 1);
        }
        let text = "";
        for (let i = 0; i + 6 <= bits.length; i += 6) {
            let code = 0;
            for (let b = 0; b < 6; b++) code |= (bits[i + b] << b);
            if (code === 63) break;
            text += String.fromCharCode(code + 0x20);
        }
        return text.replace(/\s+$/, '');
    }

    /**
     * Detokenizes an Organiser I POPL procedure body (record type $82/$02).
     * Each line is prefixed by a 1-byte length followed by ASCII and >= $80 keyword tokens.
     */
    decodePoplProgram(payload) {
        const tokenMap = {
            0x80: "IF ",
            0x81: "INPUT ",
            0x82: "PRINT ",
            0x83: "GOTO ",
            0x84: "STOP",
            0x85: "ONERR ",
            0x86: "OFF",
            0x87: " AND ",
            0x88: " OR ",
            0x89: "NOT ",
            0x8A: "SAVE",
            0x8B: "FIND",
            0x8C: "ERASE",
            0x8D: "EDIT",
            0x8E: "LPRINT ",
            0x8F: "PAUSE ",
            0x90: "AT ",
            0x91: "KEY",
            0x92: "CHR$(",
            0x93: "ASC(",
            0x94: "LEN(",
            0x95: "VAL(",
            0x96: "STR$(",
            0x97: "LEFT$(",
            0x98: "RIGHT$(",
            0x99: "MID$(",
            0x9A: "ABS(",
            0x9B: "SQR(",
            0x9C: "INT(",
            0x9D: "EXP(",
            0x9E: "LN(",
            0x9F: "LOG(",
            0xA0: "SIN(",
            0xA1: "COS(",
            0xA2: "TAN(",
            0xA3: "ATN(",
            0xA4: "PI",
            0xA5: "RND",
            0xA6: "PEEK(",
            0xA7: "POKE "
        };

        const lines = [];
        let p = 0;
        while (p < payload.length) {
            const lineLen = payload[p];
            if (p + 1 >= payload.length) {
                // Trailing 1-byte end marker (e.g., $06 / $0D)
                lines.push({
                    offset: p,
                    len: 1,
                    text: `[END $${lineLen.toString(16).padStart(2, "0").toUpperCase()}]`,
                    isEndMarker: true
                });
                break;
            }
            const end = Math.min(payload.length, p + 1 + lineLen);
            let out = "";
            for (let i = p + 1; i < end; i++) {
                const b = payload[i];
                if (b >= 0x20 && b <= 0x7E) {
                    out += String.fromCharCode(b);
                } else if (tokenMap[b]) {
                    out += tokenMap[b];
                } else {
                    out += `[$${b.toString(16).padStart(2, "0").toUpperCase()}]`;
                }
            }
            lines.push({ offset: p, len: lineLen, text: out.trimEnd() });
            p = end;
        }
        return lines;
    }

    /**
     * Parses the linear record chain of an Organiser I Data Pack ($FC) starting from offset $000A.
     */
    parseDataRecords() {
        const records = [];
        let ptr = 0x000A;
        const maxAddr = this.capacity;
        let lastPoplName = null;
        let lastPoplDeleted = false;

        while (ptr < maxAddr && this.data[ptr] !== 0xFF) {
            const offset = ptr;
            const b0 = this.data[ptr];
            const b1 = (ptr + 1 < maxAddr) ? this.data[ptr + 1] : 0xFF;

            // Organiser I OS ROM rule: Total record length = b0 + 1 (F134 INCB loop counter)
            let recLen = b0 + 1;
            if (recLen < 2 || ptr + recLen > maxAddr) {
                recLen = 33;
                if (ptr + recLen > maxAddr) recLen = maxAddr - ptr;
            }

            const payload = this.data.subarray(offset + 2, offset + recLen);

            let text = "";
            let type = "unknown";
            let isDeleted = (b0 === 0x00);
            let poplName = null;
            let poplLines = null;

            if (b1 === 0x81 || b1 === 0x01) {
                // POPL Procedure Name record ($81 active, $01 deleted via bit-7 clear)
                type = "popl_name";
                isDeleted = isDeleted || (b1 === 0x01);
                let ascii = "";
                for (let i = 0; i < payload.length; i++) {
                    const ch = payload[i];
                    ascii += (ch >= 0x20 && ch <= 0x7E) ? String.fromCharCode(ch) : ".";
                }
                text = ascii.trim();
                lastPoplName = text || null;
                lastPoplDeleted = isDeleted;
            } else if (b1 === 0x82 || b1 === 0x02) {
                // POPL Procedure Body record ($82 active, $02 deleted)
                type = "popl_code";
                isDeleted = isDeleted || (b1 === 0x02) || lastPoplDeleted;
                poplName = lastPoplName;
                poplLines = this.decodePoplProgram(payload);
                const codePreview = poplLines
                    .filter(l => !l.isEndMarker && l.text)
                    .map(l => l.text)
                    .join(" ; ");
                text = (poplName ? `${poplName}: ` : "") + codePreview;
            } else if (b1 === 0x00 || b1 === 0x80 || b0 === 0x22) {
                // Organiser I 6-bit compressed ASCII data record ($00 / $80)
                type = "text";
                text = this.unpack6BitText(payload);
            } else if ((b1 & 0x80) !== 0) {
                // Fallback for other high-bit-set Organiser I text records
                type = "text";
                text = this.unpack6BitText(payload);
            }

            records.push({
                index: records.length + 1,
                offset,
                length: recLen,
                status: b0,
                lenDesc: b1,
                recType: b1,
                type,
                isDeleted,
                poplName,
                poplLines,
                text,
                payload
            });

            ptr += recLen;
        }

        return records;
    }

    /**
     * Scans Data pack structure and identifies functional regions.
     */
    analyzeRegions() {
        if (this._regionCache) return this._regionCache;
        const sig = this.data[0];
        if (Array.isArray(this.customRegions) && this.customRegions.length > 0) {
            let lastProgrammed = 0;
            for (let i = this.capacity - 1; i >= 0; i--) {
                if (this.data[i] !== 0xFF) {
                    lastProgrammed = i;
                    break;
                }
            }
            const usedBytes = lastProgrammed + 1;
            this._regionCache = {
                signature: sig,
                capacity: this.capacity,
                usedBytes,
                freeBytes: Math.max(0, this.capacity - usedBytes),
                packType: "organiser2",
                records: [],
                bootloaderVerification: null,
                engineVerification: null,
                regions: this.customRegions
            };
            return this._regionCache;
        }
        const regions = [];

        // Decode declared capacity from Datapak header if $FC
        let headerDesc = "Erased Header ($FF)";
        let declaredCap = 0;
        if (sig === 0x03) {
            headerDesc = "Bootable Pack Signature ($03)";
        } else if (sig === 0xFC) {
            declaredCap = ((this.data[1] << 8) | this.data[2]) + 1;
            const capKbStr = (declaredCap >= 1024 && declaredCap <= 65536) ? `${declaredCap / 1024} KB` : `${this.capacity / 1024} KB`;
            headerDesc = `Organiser I Storage Data Pack ($FC, Declared: ${capKbStr})`;
        } else if (sig === 0x01 || sig === 0x02 || sig === 0x04) {
            const org2Types = { 0x01: "ROM", 0x02: "EPROM", 0x04: "RAM" };
            headerDesc = `Psion Organiser II Datapak ($0${sig.toString(16).toUpperCase()} ${org2Types[sig] || 'Pack'})`;
        }

        // 1. Header Region
        regions.push({
            name: "Pack Header",
            start: 0,
            end: (sig === 0x03) ? 0 : 9,
            type: "header",
            description: headerDesc
        });

        let freeStart = 0;
        let usedBytes = 0;

        const bootVer = this.verifyBootloader();
        const engVer = this.verifyForthEngine();

        if (sig === 0x03) {
            // 2. Bootloader Stub ($0001..$00C7)
            let bootDesc = "6301 Bootloader Stub loaded to static RAM at $4006";
            if (bootVer && bootVer.isRecognized && bootVer.profile) {
                bootDesc = `${bootVer.profile.name} (${bootVer.profile.source}) [CRC16: ${bootVer.checksums.crc16}]`;
            }
            regions.push({
                name: "Relocatable Bootloader",
                start: 1,
                end: 0xC7,
                type: "bootloader",
                description: bootDesc,
                verification: bootVer
            });

            // 3. Forth Runtime Engine ($00C8+ or detected cartOffset)
            let engDesc = "Stage 2 Forth ITC Inner Interpreter (loaded at $41FD)";
            let engStart = 0xC8;
            let engEnd = 0x4DF;
            if (engVer && engVer.hasEngine) {
                engStart = engVer.cartOffset;
                engEnd = engVer.cartOffset + engVer.streamLen - 1;
                if (engVer.isRecognized && engVer.profile) {
                    engDesc = `${engVer.profile.name} (${engVer.profile.source}) [CRC16: ${engVer.checksums.crc16}]`;
                }
            }
            regions.push({
                name: "Forth Runtime Engine",
                start: engStart,
                end: engEnd,
                type: "engine",
                description: engDesc,
                verification: engVer
            });

            let lastProgrammed = 0;
            for (let i = this.capacity - 1; i >= 0; i--) {
                if (this.data[i] !== 0xFF) {
                    lastProgrammed = i;
                    break;
                }
            }

            // 4. Forth Application Code & Threads (covers full compiled range)
            const codeStart = Math.max(engEnd + 1, 0x0500);
            if (lastProgrammed >= codeStart) {
                regions.push({
                    name: "Forth Dictionary & Threads",
                    start: codeStart,
                    end: lastProgrammed,
                    type: "forth_code",
                    description: "Compiled Forth word execution tokens & inline strings (16-bit ITC)"
                });
            }

            freeStart = lastProgrammed + 1;
            usedBytes = lastProgrammed + 1;
        } else if (sig === 0xFC) {
            // Storage Data Pack: Walk linear records chain
            const records = this.parseDataRecords();
            if (records.length > 0) {
                const firstRec = records[0];
                const lastRec = records[records.length - 1];
                const activeCount = records.filter(r => !r.isDeleted).length;
                const deletedCount = records.filter(r => r.isDeleted).length;
                const recordsEnd = lastRec.offset + lastRec.length;
                regions.push({
                    name: `Linear Records Chain (${records.length} records)`,
                    start: firstRec.offset,
                    end: recordsEnd - 1,
                    type: "records",
                    count: records.length,
                    activeCount,
                    deletedCount,
                    records,
                    description: `Organiser I database records chain ($000A..$${(recordsEnd - 1).toString(16).toUpperCase()})`
                });
                freeStart = recordsEnd;
                usedBytes = recordsEnd;
            } else {
                freeStart = 10;
                usedBytes = 10;
            }
        } else if (sig === 0xFF) {
            // Blank / Erased UV EPROM
            freeStart = 0;
            usedBytes = 0;
        } else {
            let lastProgrammed = 0;
            for (let i = this.capacity - 1; i >= 0; i--) {
                if (this.data[i] !== 0xFF) {
                    lastProgrammed = i;
                    break;
                }
            }
            freeStart = lastProgrammed + 1;
            usedBytes = lastProgrammed + 1;
            if (lastProgrammed >= 10) {
                regions.push({
                    name: "Raw Pack Data",
                    start: 10,
                    end: lastProgrammed,
                    type: "custom",
                    description: `Cartridge binary data ($000A..$${lastProgrammed.toString(16).toUpperCase()})`
                });
            }
        }

        if (freeStart < this.capacity) {
            regions.push({
                name: "Free EPROM Space",
                start: freeStart,
                end: this.capacity - 1,
                type: "free",
                description: `Erased UV EPROM space (${this.capacity - freeStart} bytes free)`
            });
        }

        let packTypeStr = "custom";
        if (sig === 0x03) packTypeStr = "bootable";
        else if (sig === 0xFC) packTypeStr = "data";
        else if (sig === 0xFF) packTypeStr = "blank";
        else if (sig === 0x01 || sig === 0x02 || sig === 0x04) packTypeStr = "organiser2";

        const recRegion = (sig === 0xFC) ? regions.find(r => r.type === "records") : null;
        const result = {
            signature: sig,
            capacity: this.capacity,
            usedBytes,
            freeBytes: Math.max(0, this.capacity - usedBytes),
            packType: packTypeStr,
            records: sig === 0xFC ? (recRegion && recRegion.records ? recRegion.records : this.parseDataRecords()) : [],
            bootloaderVerification: bootVer,
            engineVerification: engVer,
            regions
        };
        this._regionCache = result;
        return result;
    }

    /**
     * Computes 16-bit Additive Checksum and CRC-16.
     */
    getChecksums() {
        const checksumApi = (typeof OrgForthChecksums !== 'undefined')
            ? OrgForthChecksums
            : (typeof require === 'function' ? (() => { try { return require('./checksum_utils.js'); } catch (e) { return null; } })() : null);

        let addSum = 0;
        let crc = 0xFFFF;
        if (checksumApi && typeof checksumApi.sum16 === 'function' && typeof checksumApi.crc16 === 'function') {
            addSum = checksumApi.sum16(this.data);
            crc = checksumApi.crc16(this.data);
        }

        let programmedBits = 0;
        for (let i = 0; i < this.capacity; i++) {
            const b = this.data[i];
            if (!(checksumApi && typeof checksumApi.sum16 === 'function' && typeof checksumApi.crc16 === 'function')) {
                addSum = (addSum + b) & 0xFFFF;
                crc ^= (b << 8);
                for (let j = 0; j < 8; j++) {
                    if (crc & 0x8000) {
                        crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
                    } else {
                        crc = (crc << 1) & 0xFFFF;
                    }
                }
            }

            // Count 0 bits (programmed floating gates)
            let byteInv = (~b) & 0xFF;
            while (byteInv > 0) {
                programmedBits += (byteInv & 1);
                byteInv >>= 1;
            }
        }

        return {
            additiveChecksum: `0x${addSum.toString(16).padStart(4, "0").toUpperCase()}`,
            crc16: `0x${crc.toString(16).padStart(4, "0").toUpperCase()}`,
            programmedBits,
            totalBits: this.capacity * 8,
            burnPercentage: ((programmedBits / (this.capacity * 8)) * 100).toFixed(2)
        };
    }

    /**
     * Loads raw Uint8Array, auto-stripping OPK/OP1 6-byte header if present.
     */
    loadBytes(rawBytes, name = "LoadedPack", pagingMode = null) {
        this.name = name.replace(/\.[^.]+$/, '');
        this.tokenThreadMeta = null;
        let payload = rawBytes;

        // Check if OPK header
        if (rawBytes.length >= 6 && rawBytes[0] === 0x4F && rawBytes[1] === 0x50 && rawBytes[2] === 0x4B) {
            payload = rawBytes.subarray(6);
        } else if (rawBytes.length > 0 && rawBytes[0] === 0x3A) {
            // Intel HEX text format
            try {
                let text;
                if (typeof TextDecoder !== 'undefined') {
                    text = new TextDecoder().decode(rawBytes);
                } else {
                    text = "";
                    for (let c = 0; c < rawBytes.length; c += 0x8000) {
                        text += String.fromCharCode.apply(null, rawBytes.subarray(c, c + 0x8000));
                    }
                }
                const lines = text.split(/\r?\n/);
                let maxAddr = 0;
                let baseAddr = 0;
                const records = [];
                for (let i = 0; i < lines.length; i++) {
                    let line = lines[i].trim();
                    if (!line || line[0] !== ':') continue;
                    line = line.slice(1);
                    if (line.length < 10) continue;
                    const count = parseInt(line.slice(0, 2), 16);
                    const addr = parseInt(line.slice(2, 6), 16);
                    const type = parseInt(line.slice(6, 8), 16);
                    if (Number.isNaN(count) || Number.isNaN(addr) || Number.isNaN(type)) continue;
                    if (type === 0x00) {
                        if (line.length < 8 + count * 2) continue;
                        const dataHex = line.slice(8, 8 + count * 2);
                        const data = new Uint8Array(count);
                        let valid = true;
                        for (let b = 0; b < count; b++) {
                            const byteVal = parseInt(dataHex.slice(b * 2, b * 2 + 2), 16);
                            if (Number.isNaN(byteVal)) { valid = false; break; }
                            data[b] = byteVal;
                        }
                        if (!valid) continue;
                        const absAddr = baseAddr + addr;
                        records.push({ addr: absAddr, data });
                        if (absAddr + count > maxAddr) maxAddr = absAddr + count;
                    } else if (type === 0x02 && count === 2 && line.length >= 12) {
                        const seg = parseInt(line.slice(8, 12), 16);
                        if (!Number.isNaN(seg)) baseAddr = seg << 4;
                    } else if (type === 0x04 && count === 2 && line.length >= 12) {
                        const ext = parseInt(line.slice(8, 12), 16);
                        if (!Number.isNaN(ext)) baseAddr = ext << 16;
                    } else if (type === 0x01) {
                        break;
                    }
                }
                if (records.length > 0) {
                    let cap = 8192;
                    if (maxAddr > 65536) cap = Math.max(65536, maxAddr);
                    else if (maxAddr > 32768) cap = 65536;
                    else if (maxAddr > 16384) cap = 32768;
                    else if (maxAddr > 8192) cap = 16384;
                    else cap = Math.max(8192, maxAddr);
                    payload = new Uint8Array(cap);
                    payload.fill(0xFF);
                    for (let r of records) {
                        if (r.addr >= 0 && r.addr + r.data.length <= cap) {
                            payload.set(r.data, r.addr);
                        }
                    }
                }
            } catch (err) {
                console.warn("Could not parse Intel HEX in loadBytes:", err);
            }
        }

        const isPagedName = name.toLowerCase().includes("paged") || name.toLowerCase().includes("pgc");
        const isLinearName = name.toLowerCase().includes("linear") || name.toLowerCase().includes("lin");
        let detectedPaging = pagingMode || null;
        if (!detectedPaging) {
            if (isPagedName) detectedPaging = 'paged';
            else if (isLinearName) detectedPaging = 'linear';
            else if (payload.length >= 0x00E0 && payload[0] === 0x03) {
                if (payload[0x00DD] === 0x7E) {
                    detectedPaging = 'paged';
                } else if ((payload[0x00DD] === 0xDF && payload[0x00DE] === 0x54) ||
                    (payload.length >= 0x00E6 && payload[0x00E3] === 0xBD && payload[0x00E4] === 0xFA && payload[0x00E5] === 0x98)) {
                    detectedPaging = 'linear';
                } else if (this.pagingMode) {
                    detectedPaging = this.pagingMode;
                }
            } else if (this.pagingMode) {
                detectedPaging = this.pagingMode;
            }
        }

        // Check if 32KB/64KB Datapak physical mapping needs to be demapped to logical
        let compCls = null;
        if (typeof ForthCompiler6301 !== 'undefined') {
            compCls = ForthCompiler6301;
        } else if (typeof require !== 'undefined') {
            try {
                compCls = require('./forth_compiler_6301.js').ForthCompiler6301;
            } catch (_) { }
        }
        const is32kMapped = (payload.length >= 2 && payload[0] === 0xFC && payload[1] === 0xDF) ||
            (name.toLowerCase().includes("mapped") && payload.length <= 32768) ||
            (name.toLowerCase().includes("27256") && payload[0] === 0xFC);
        const is64kMapped = payload.length === 65536 && (name.toLowerCase().includes("mapped") || name.toLowerCase().includes("27512"));
        if (compCls && (is32kMapped || is64kMapped)) {
            const comp = new compCls();
            const targetCap = payload.length > 32768 ? 65536 : 32768;
            if (payload.length < targetCap) {
                const fullBuf = new Uint8Array(targetCap).fill(0xFF);
                fullBuf.set(payload);
                payload = fullBuf;
            }
            payload = comp.mapDatapakToLogical(payload, payload.length, detectedPaging || 'paged');
        }

        // Snap capacity to next valid EPROM size (8K, 16K, 32K, 64K)
        let cap = 8192;
        if (payload.length > 32768) cap = 65536;
        else if (payload.length > 16384) cap = 32768;
        else if (payload.length > 8192) cap = 16384;

        // If Organiser I Data Pack ($FC), check declared capacity from header bytes 1..2
        if (payload.length >= 3 && payload[0] === 0xFC) {
            const declaredCap = ((payload[1] << 8) | payload[2]) + 1;
            if (declaredCap === 8192 || declaredCap === 16384 || declaredCap === 32768 || declaredCap === 65536) {
                cap = Math.max(cap, declaredCap);
            }
        }

        this.capacity = cap;
        this.pagingMode = detectedPaging || (cap >= 32768 ? 'paged' : 'linear');
        this.customRegions = null;
        this.eopOffset = null;
        this.tokenThreadMeta = null;
        this.data = new Uint8Array(this.capacity);
        this.erase();
        this.data.set(payload.subarray(0, Math.min(payload.length, this.capacity)), 0);
        const sig = this.data[0];
        if (sig === 0x03 || sig === 0xFC) {
            this.targetDevice = 'organiser1';
        } else if (sig === 0x01 || sig === 0x02 || sig === 0x04) {
            this.targetDevice = 'organiser2';
        }
        this.isModified = false;
        this.invalidateCache();
    }

    /**
     * Resizes the Datapak capacity (e.g. 8K, 16K, 32K, 64K).
     * Preserves existing data up to new capacity and fills any newly added space with $FF (erased EPROM).
     */
    resize(newCapacity, pagingMode = null) {
        if (newCapacity === this.capacity && (pagingMode === null || pagingMode === this.pagingMode)) return;
        const oldData = this.data;
        const prevEopOffset = this.eopOffset;
        const prevTokenThreadMeta = this.tokenThreadMeta;
        this.capacity = newCapacity;
        if (pagingMode !== null) {
            this.pagingMode = pagingMode;
        } else if (newCapacity >= 32768 && !this.pagingMode) {
            this.pagingMode = 'paged';
        } else if (newCapacity < 32768) {
            this.pagingMode = 'linear';
        }
        this.data = new Uint8Array(this.capacity);
        this.data.fill(0xFF);
        this.data.set(oldData.subarray(0, Math.min(oldData.length, this.capacity)), 0);
        this.eopOffset = (typeof prevEopOffset === "number" && prevEopOffset <= this.capacity) ? prevEopOffset : null;
        this.tokenThreadMeta = prevTokenThreadMeta;
        this.isModified = true;
        this.invalidateCache();
    }

    exportOP1() {
        const len = this.capacity;
        const out = new Uint8Array(len + 6);
        out[0] = 0x4F; // 'O'
        out[1] = 0x50; // 'P'
        out[2] = 0x4B; // 'K'
        out[3] = (len >> 16) & 0xFF;
        out[4] = (len >> 8) & 0xFF;
        out[5] = len & 0xFF;
        out.set(this.data, 6);
        return out;
    }

    exportOPK() {
        if (this.targetDevice === 'organiser1' || this.data[0] === 0x03 || this.data[0] === 0xFC) {
            return this.exportOP1();
        }
        let len = this.data.length;
        if (typeof this.eopOffset === 'number' && this.eopOffset > 10 && this.eopOffset <= this.data.length) {
            len = Math.min(this.data.length, this.eopOffset + 2);
        } else {
            while (len > 10 && this.data[len - 1] === 0xFF) {
                len--;
            }
            if (len & 1) len++;
            len = Math.min(this.data.length, len + 2);
        }
        const out = new Uint8Array(len + 6);
        out[0] = 0x4F; // 'O'
        out[1] = 0x50; // 'P'
        out[2] = 0x4B; // 'K'
        out[3] = (len >> 16) & 0xFF;
        out[4] = (len >> 8) & 0xFF;
        out[5] = len & 0xFF;
        out.set(this.data.subarray(0, len), 6);
        return out;
    }

    exportBin() {
        return new Uint8Array(this.data);
    }
}

if (typeof module !== 'undefined') module.exports = { PackModel };
