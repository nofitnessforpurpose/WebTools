/**
 * Org-Forth - Forth Cross-Compiler for Hitachi HD6301 & Organiser I
 * Compiles Forth source into an Organiser I Bootable Datapak binary image ($03)
 * using authentic in-situ Datapak paging and ripple-counter streaming.
 */

const OPCODES_INHERENT = {
    ABA: 0x1B, ASLA: 0x48, ASLB: 0x58, ASLD: 0x05,
    ASRA: 0x47, ASRB: 0x57, CBA: 0x11, CLC: 0x0C,
    CLI: 0x0E, CLRA: 0x4F, CLRB: 0x5F, CLV: 0x0A,
    COMA: 0x43, COMB: 0x53, DAA: 0x19, DECA: 0x4A,
    DECB: 0x5A, DES: 0x34, DEX: 0x09, INCA: 0x4C,
    INCB: 0x5C, INS: 0x31, INX: 0x08, LSLA: 0x48,
    LSLB: 0x58, LSLD: 0x05, LSRA: 0x44, LSRB: 0x54,
    LSRD: 0x04, MUL: 0x3D, NEGA: 0x40, NEGB: 0x50,
    NOP: 0x01, PSHA: 0x36, PSHB: 0x37, PSHX: 0x3C,
    PULA: 0x32, PULB: 0x33, PULX: 0x38, ROLA: 0x49,
    ROLB: 0x59, RORA: 0x46, RORB: 0x56, RTI: 0x3B,
    RTS: 0x39, SBA: 0x10, SEC: 0x0D, SEI: 0x0F,
    SEV: 0x0B, SLP: 0x1A, SWI: 0x3F, TAB: 0x16,
    TAP: 0x06, TBA: 0x17, TPA: 0x07, TSTA: 0x4D,
    TSTB: 0x5D, TSX: 0x30, TXS: 0x35, WAI: 0x3E,
    XGDX: 0x18
};

const OPCODES_MEM = {
    LDAA: { imm: 0x86, dir: 0x96, ind: 0xA6, ext: 0xB6, bits16: false },
    LDAB: { imm: 0xC6, dir: 0xD6, ind: 0xE6, ext: 0xF6, bits16: false },
    STAA: { dir: 0x97, ind: 0xA7, ext: 0xB7, bits16: false },
    STAB: { dir: 0xD7, ind: 0xE7, ext: 0xF7, bits16: false },
    LDD: { imm: 0xCC, dir: 0xDC, ind: 0xEC, ext: 0xFC, bits16: true },
    STD: { dir: 0xDD, ind: 0xED, ext: 0xFD, bits16: true },
    LDX: { imm: 0xCE, dir: 0xDE, ind: 0xEE, ext: 0xFE, bits16: true },
    STX: { dir: 0xDF, ind: 0xEF, ext: 0xFF, bits16: true },
    LDS: { imm: 0x8E, dir: 0x9E, ind: 0xAE, ext: 0xBE, bits16: true },
    STS: { dir: 0x9F, ind: 0xAF, ext: 0xBF, bits16: true },
    ADDA: { imm: 0x8B, dir: 0x9B, ind: 0xAB, ext: 0xBB, bits16: false },
    ADDB: { imm: 0xCB, dir: 0xDB, ind: 0xEB, ext: 0xFB, bits16: false },
    ADDD: { imm: 0xC3, dir: 0xD3, ind: 0xE3, ext: 0xF3, bits16: true },
    SUBA: { imm: 0x80, dir: 0x90, ind: 0xA0, ext: 0xB0, bits16: false },
    SUBB: { imm: 0xC0, dir: 0xD0, ind: 0xE0, ext: 0xF0, bits16: false },
    SUBD: { imm: 0x83, dir: 0x93, ind: 0xA3, ext: 0xB3, bits16: true },
    ADCA: { imm: 0x89, dir: 0x99, ind: 0xA9, ext: 0xB9, bits16: false },
    ADCB: { imm: 0xC9, dir: 0xD9, ind: 0xE9, ext: 0xF9, bits16: false },
    SBCA: { imm: 0x82, dir: 0x92, ind: 0xA2, ext: 0xB2, bits16: false },
    SBCB: { imm: 0xC2, dir: 0xD2, ind: 0xE2, ext: 0xF2, bits16: false },
    ANDA: { imm: 0x84, dir: 0x94, ind: 0xA4, ext: 0xB4, bits16: false },
    ANDB: { imm: 0xC4, dir: 0xD4, ind: 0xE4, ext: 0xF4, bits16: false },
    ORAA: { imm: 0x8A, dir: 0x9A, ind: 0xAA, ext: 0xBA, bits16: false },
    ORAB: { imm: 0xCA, dir: 0xDA, ind: 0xEA, ext: 0xFA, bits16: false },
    EORA: { imm: 0x88, dir: 0x98, ind: 0xA8, ext: 0xB8, bits16: false },
    EORB: { imm: 0xC8, dir: 0xD8, ind: 0xE8, ext: 0xF8, bits16: false },
    CMPA: { imm: 0x81, dir: 0x91, ind: 0xA1, ext: 0xB1, bits16: false },
    CMPB: { imm: 0xC1, dir: 0xD1, ind: 0xE1, ext: 0xF1, bits16: false },
    CPX: { imm: 0x8C, dir: 0x9C, ind: 0xAC, ext: 0xBC, bits16: true },
    BITA: { imm: 0x85, dir: 0x95, ind: 0xA5, ext: 0xB5, bits16: false },
    BITB: { imm: 0xC5, dir: 0xD5, ind: 0xE5, ext: 0xF5, bits16: false },
    JSR: { dir: 0x9D, ind: 0xAD, ext: 0xBD, bits16: true },
    JMP: { ind: 0x6E, ext: 0x7E, bits16: true }
};

const OPCODES_SINGLE = {
    CLR: { ind: 0x6F, ext: 0x7F },
    NEG: { ind: 0x60, ext: 0x70 },
    COM: { ind: 0x63, ext: 0x73 },
    LSR: { ind: 0x64, ext: 0x74 },
    ROR: { ind: 0x66, ext: 0x76 },
    ASR: { ind: 0x67, ext: 0x77 },
    ASL: { ind: 0x68, ext: 0x78 },
    LSL: { ind: 0x68, ext: 0x78 },
    ROL: { ind: 0x69, ext: 0x79 },
    DEC: { ind: 0x6A, ext: 0x7A },
    INC: { ind: 0x6C, ext: 0x7C },
    TST: { ind: 0x6D, ext: 0x7D }
};

const OPCODES_BIT = {
    AIM: { dir: 0x71, ind: 0x61 },
    OIM: { dir: 0x72, ind: 0x62 },
    EIM: { dir: 0x75, ind: 0x65 },
    TIM: { dir: 0x7B, ind: 0x6B }
};

const BRANCH_OPS = {
    BRA: 0x20, BRN: 0x21, BHI: 0x22, BLS: 0x23,
    BCC: 0x24, BHS: 0x24, BCS: 0x25, BLO: 0x25,
    BNE: 0x26, BEQ: 0x27, BVC: 0x28, BVS: 0x29,
    BPL: 0x2A, BMI: 0x2B, BGE: 0x2C, BLT: 0x2D,
    BGT: 0x2E, BLE: 0x2F, BSR: 0x8D
};

const DEFAULT_SYMBOLS = {
    DSP: 0xD7, RSP: 0xD5, IP: 0xDD, TOS: 0xD9, NOS: 0xDB,
    NEXT: 0x4225, POP_D: 0x42CE, POP_2: 0x42DF,
    PUSH_D: 0x42C5, PUSH_NEXT: 0x42E7, PUSH_TRUE: 0x42F1,
    PUSH_FALSE: 0x42ED, LCD_PUTC: 0x42F6,
    PORT1: 0x14, PORT2: 0x15, PORT6: 0x17,
    LCD_CMD: 0x2000, LCD_DATA: 0x2001
};

function parseVal(str, symbols = {}) {
    str = str.trim();
    if (!str) throw new Error('Empty numeric or symbol operand');
    const parts = str.split(/([+-])/);
    let total = 0;
    let op = '+';
    for (const p of parts) {
        const s = p.trim();
        if (s === '+' || s === '-') {
            op = s;
        } else if (s) {
            let v = 0;
            const u = s.toUpperCase();
            if (symbols[u] !== undefined) v = symbols[u];
            else if (DEFAULT_SYMBOLS[u] !== undefined) v = DEFAULT_SYMBOLS[u];
            else if (/^\$[0-9A-F]+$/i.test(s)) v = parseInt(s.substring(1), 16);
            else if (/^0X[0-9A-F]+$/i.test(u)) v = parseInt(s.substring(2), 16);
            else if (/^%[01]+$/.test(s)) v = parseInt(s.substring(1), 2);
            else if (/^\d+$/.test(s)) v = parseInt(s, 10);
            else throw new Error('Unknown symbol or numeric operand: ' + s);
            if (op === '+') total += v;
            else total -= v;
        }
    }
    return total;
}

function assemble6301(asmText, extraSymbols = {}) {
    const symbols = { ...DEFAULT_SYMBOLS, ...extraSymbols };
    const items = [];
    const cleanedAsm = asmText.replace(/(FCC\s+["'][^"'\r\n]*["'])|\([\s\S]*?\)/gi, (m, fcc) => fcc || '');
    const lines = cleanedAsm.split('\n');

    for (let rawLine of lines) {
        let line = rawLine.replace(/;.*$/, '').replace(/\/\/.*$/, '').replace(/\([\s\S]*?\)/g, '').trim();
        if (!line) continue;

        const mLabel = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
        if (mLabel) {
            items.push(mLabel[1] + ':');
            line = mLabel[2].trim();
            if (!line) continue;
        }

        const match = line.match(/^([a-zA-Z]+)(?:\s+(.*))?$/);
        if (!match) continue;
        const mnemonic = match[1].toUpperCase();
        const operand = match[2] ? match[2].trim() : '';

        if (BRANCH_OPS[mnemonic] !== undefined) {
            if (!operand) throw new Error('Branch mnemonic ' + mnemonic + ' requires target label');
            items.push(mnemonic, operand);
            continue;
        }

        if (OPCODES_INHERENT[mnemonic] !== undefined) {
            items.push(OPCODES_INHERENT[mnemonic]);
            continue;
        }

        if (OPCODES_BIT[mnemonic] !== undefined) {
            const mBit = operand.match(/^#([^,]+),\s*(.+)$/);
            if (!mBit) throw new Error('Invalid operand format for ' + mnemonic + ': expected #mask, dest');
            const immVal = parseVal(mBit[1], symbols) & 0xFF;
            const destStr = mBit[2].trim();
            if (/,X$/i.test(destStr)) {
                const offVal = parseVal(destStr.replace(/,X$/i, ''), symbols) & 0xFF;
                items.push(OPCODES_BIT[mnemonic].ind, immVal, offVal);
            } else {
                const dirVal = parseVal(destStr, symbols) & 0xFF;
                items.push(OPCODES_BIT[mnemonic].dir, immVal, dirVal);
            }
            continue;
        }

        if (OPCODES_SINGLE[mnemonic] !== undefined) {
            if (/,X$/i.test(operand)) {
                const offVal = parseVal(operand.replace(/,X$/i, ''), symbols) & 0xFF;
                items.push(OPCODES_SINGLE[mnemonic].ind, offVal);
            } else {
                const addr = parseVal(operand, symbols);
                items.push(OPCODES_SINGLE[mnemonic].ext, (addr >> 8) & 0xFF, addr & 0xFF);
            }
            continue;
        }

        if (OPCODES_MEM[mnemonic] !== undefined) {
            const spec = OPCODES_MEM[mnemonic];
            if (operand.startsWith('#')) {
                if (spec.imm === undefined) throw new Error('Immediate mode not supported for ' + mnemonic);
                const val = parseVal(operand.substring(1), symbols);
                if (spec.bits16) {
                    items.push(spec.imm, (val >> 8) & 0xFF, val & 0xFF);
                } else {
                    items.push(spec.imm, val & 0xFF);
                }
            } else if (/,X$/i.test(operand)) {
                if (spec.ind === undefined) throw new Error('Indexed mode not supported for ' + mnemonic);
                const offStr = operand.replace(/,X$/i, '').trim();
                const offVal = offStr ? (parseVal(offStr, symbols) & 0xFF) : 0;
                items.push(spec.ind, offVal);
            } else {
                const val = parseVal(operand, symbols);
                if (val <= 0xFF && spec.dir !== undefined) {
                    items.push(spec.dir, val & 0xFF);
                } else if (spec.ext !== undefined) {
                    items.push(spec.ext, (val >> 8) & 0xFF, val & 0xFF);
                } else {
                    throw new Error('Invalid addressing mode for ' + mnemonic + ' with operand ' + operand);
                }
            }
            continue;
        }

        throw new Error('Unsupported assembly mnemonic: ' + mnemonic);
    }

    return asm(items);
}

function asm(items) {
    const labels = {};
    let offset = 0;
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (typeof item === 'string' && item.endsWith(':')) {
            labels[item.slice(0, -1)] = offset;
        } else if (typeof item === 'string' && BRANCH_OPS[item] !== undefined) {
            offset += 2;
            i++;
        } else if (typeof item === 'number') {
            offset += 1;
        } else if (Array.isArray(item)) {
            offset += item.length;
        }
    }
    const bytes = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (typeof item === 'string' && item.endsWith(':')) {
            continue;
        } else if (typeof item === 'string' && BRANCH_OPS[item] !== undefined) {
            const op = BRANCH_OPS[item];
            const targetLabel = items[++i];
            if (labels[targetLabel] === undefined) {
                throw new Error('Unknown label: ' + targetLabel);
            }
            const rel = labels[targetLabel] - (bytes.length + 2);
            if (rel < -128 || rel > 127) {
                throw new Error('Branch out of range to ' + targetLabel + ': ' + rel);
            }
            bytes.push(op, rel & 0xFF);
        } else if (typeof item === 'number') {
            bytes.push(item);
        } else if (Array.isArray(item)) {
            bytes.push(...item);
        }
    }
    return bytes;
}





class ForthCompiler6301 {
    constructor() {
        this.targetCapacity = 16384; // Default 16 KB (27128)
        this.packTitle = "FORTHAPP";
        this.menuEntries = ["RUN:", "SETUP:", "  OFF:"];
    }

    /**
     * Compiles Forth source into an Organiser I Datapak Uint8Array binary image.
     */
    compile(source, options = {}) {
        const capacity = typeof options === 'number' ? options : (options.capacity || this.targetCapacity);
        const isBootable = options.isBootable !== false;
        const pagingMode = options.pagingMode || (capacity >= 32768 ? 'paged' : 'linear');
        const isPaged = pagingMode === 'paged';
        const title = (options.title || this.packTitle).toUpperCase().substring(0, 8);

        // Allocate blank EPROM image filled with $FF (erased UV EPROM state)
        const image = new Uint8Array(capacity);
        for (let i = 0; i < capacity; i++) image[i] = 0xFF;

        const compilationLog = [];
        compilationLog.push(`Compiling for Organiser I Datapak (${capacity / 1024} KB, ${isPaged ? 'Page-Counted' : 'Linear'})...`);

        if (!isBootable) {
            // Standard Storage Datapak ($FC)
            image[0] = 0xFC;
            const sizeMinusOne = capacity - 1;
            image[1] = (sizeMinusOne >> 8) & 0xFF;
            image[2] = sizeMinusOne & 0xFF;
            compilationLog.push(`Generated standard $FC Datapak header (Capacity: ${capacity} bytes).`);
            return {
                binary: image,
                log: compilationLog,
                stats: { capacity, used: 10, free: capacity - 10 }
            };
        }

        // ====================================================================
        // 1. APPLICATION PACK BOOTLOADER STUB ($0000..$00C7)
        // ====================================================================
        image[0] = 0x03; // Bootable Pack Signature

        // Pass 0: Model-based conditional compilation preprocessing ( #IF: / #ELIF: / #ELSE / #ENDIF )
        const preproc = typeof OrgForthPreprocessor !== 'undefined'
            ? OrgForthPreprocessor
            : (typeof require !== 'undefined' ? require('./forth_preprocessor.js') : null);
        if (preproc && typeof preproc.preprocessForthSource === 'function' && !options._preprocessed) {
            const ppResult = preproc.preprocessForthSource(source, {
                targetModel: options.targetModel || 'organiser1',
                execMode: options.execMode || 'streaming'
            });
            source = ppResult.source;
            for (const w of ppResult.warnings) {
                compilationLog.push(`[WARN] ${w}`);
            }
        }

        // Preprocess user assembly blocks: ASM: ... END-ASM and [ASM ... ASM]
        // Extract assembly blocks BEFORE stripping (...) comments so FCC "(...)" literals are preserved.
        const userAsmBlocks = [];
        const inlineAsmBlocks = [];
        const doubleConstants = {};

        let inlineAsmCount = 0;
        let cleanSource = source.replace(
            /(?:^|\s)((?:ASM:|CODE)\s+([^\s]+)([\s\S]*?)(?:END-ASM|END-CODE))|(\[ASM([\s\S]*?)ASM\])|(;ASM[\s\S]*?END-ASM)|([.,]"\s+[^"\r\n]*")|\([\s\S]*?\)/gi,
            (m, asmBlock, asmName, asmCode, inlineBlock, inlineCode, semiBlock, strLit) => {
                if (asmBlock) {
                    userAsmBlocks.push({ name: asmName.toUpperCase(), code: asmCode.trim() });
                    return " ";
                }
                if (inlineBlock) {
                    const inlineName = "__INLINE_ASM_" + (inlineAsmCount++) + "__";
                    inlineAsmBlocks.push({ name: inlineName, code: inlineCode.trim() });
                    return " " + inlineName + " ";
                }
                if (semiBlock) return " ";
                if (strLit) return strLit;
                return "";
            }
        );

        // Parse SECTION: <name> <size> [ALIGN <align>] declarations for pack-aligned overlays
        const declaredSections = [];
        const sectionLookup = {};
        const sectionPlaceholderSymbols = {};
        const sectionRegex = /^[ \t]*SECTION:\s+([A-Za-z0-9_.\-]+)\s+(\$[0-9A-Fa-f]+|0x[0-9A-Fa-f]+|\d+)(?:\s+ALIGN\s+(\$[0-9A-Fa-f]+|0x[0-9A-Fa-f]+|\d+))?[ \t]*$/gim;
        const parseNum = (s) => {
            if (!s) return 0;
            if (s.startsWith('$')) return parseInt(s.slice(1), 16);
            if (/^0x/i.test(s)) return parseInt(s.slice(2), 16);
            return parseInt(s, 10);
        };
        cleanSource = cleanSource.replace(sectionRegex, (m, name, sizeStr, alignStr) => {
            const secName = name.toUpperCase();
            const secSize = parseNum(sizeStr);
            const secAlign = alignStr ? Math.max(1, parseNum(alignStr)) : 256;
            declaredSections.push({ name: secName, size: secSize, align: secAlign });
            sectionLookup[secName] = { name: secName, isPage: false };
            sectionLookup[secName + '-PAGE'] = { name: secName, isPage: true };
            sectionPlaceholderSymbols[secName] = 0x7000;
            sectionPlaceholderSymbols[secName + '_PAGE'] = 0x70;
            return " ";
        });

        // Parse user-defined DICT: / EXPORT: declarations
        const dictList = this.parseDictDeclarations(source);
        const exportedDictSet = new Set(dictList);
        if (exportedDictSet.size > 0) {
            compilationLog.push(`Found ${exportedDictSet.size} dictionary export declarations: ${Array.from(exportedDictSet).join(', ')}`);
        }

        // Parse compile-time RAM optimization directives: ( #OPTIMIZE: AUTO|RAM|NONE ) & ( #COLON-FALLBACK: ... )
        const optDirectives = this.parseOptimizeDirectives(source);
        const optimizeMode = (options.optimizeRam || optDirectives.mode || 'auto').toLowerCase();
        const explicitFallbacks = new Set([
            ...optDirectives.fallbacks,
            ...((options.colonFallback || []).map(w => String(w).toUpperCase()))
        ]);

        // Parse BOOT-POLICY: STRICT | COOPERATIVE | FORCE (default: STRICT)
        let bootPolicy = options.bootPolicy ? String(options.bootPolicy).toUpperCase() : 'STRICT';
        const bootPolicyRegex = /^[ \t]*BOOT-POLICY:[ \t]+([A-Za-z0-9_-]+)[ \t]*$/gim;
        cleanSource = cleanSource.replace(bootPolicyRegex, (m, mode) => {
            const upperMode = mode.toUpperCase();
            if (!['STRICT', 'COOPERATIVE', 'FORCE'].includes(upperMode)) {
                throw new Error(`Invalid BOOT-POLICY '${mode}'. Expected STRICT, COOPERATIVE, or FORCE.`);
            }
            if (!options.bootPolicy) bootPolicy = upperMode;
            return " ";
        });
        compilationLog.push(`Boot Arbitration Policy: ${bootPolicy}.`);

        // Parse user-defined MENU: declarations or fallback to defaults
        const declaredMenus = this.parseMenuDeclarations(source);
        const menuList = (declaredMenus && declaredMenus.length > 0) ? declaredMenus : [
            { label: "RUN:", target: "RUN" },
            { label: "OFF", target: "$F061" }
        ];
        compilationLog.push(`Configured ${menuList.length} top-level menu item(s): [${menuList.map(m => m.label).join(", ")}].`);

        // Stage 2 Cartridge offset starts at $00C8 (immediately after 199-byte bootloader at $0001..$00C7)
        const stage2Offset = 0x00C8;
        const ramToCart = (ramAddr) => stage2Offset + (ramAddr - 0x41FD);

        function writeRAMBytes(ramAddr, bytes) {
            const cartOff = ramToCart(ramAddr);
            if (cartOff < 0 || cartOff + bytes.length > capacity) {
                throw new Error(`RAM/Cartridge write out of bounds at $${ramAddr.toString(16).toUpperCase()} (${bytes.length} bytes, capacity ${capacity}).`);
            }
            for (let i = 0; i < bytes.length; i++) image[cartOff + i] = bytes[i];
        }

        // ====================================================================
        // 2. STAGE 2 FORTH IN-SITU RUNTIME ENGINE & PAGER (RAM $41FD..$4350)
        // ====================================================================
        const dictHeadAddr = 0x4344;
        const onSleepVectorAddr = 0x4348;
        const standbyHandlerAddr = 0x434A;
        const cacheBufferAddr = 0x4390;

        // INIT_RUN at $41FD (20 bytes, $41FD..$4211):
        writeRAMBytes(0x41FD, [
            0xCC, 0x47, 0x80,       // $41FD: LDD #$4780
            0xDD, 0xD7,             // $4200: STD $D7 (DSP grows downward from $4780)
            0xCC, 0x40, 0x60,       // $4202: LDD #$4060 (RSP in low scratchpad RAM $4060..$40DE, isolated from CPU stack at $47EF)
            0xDD, 0xD5,             // $4205: STD $D5
            0x4F, 0x5F,             // $4207: CLRA; CLRB
            0xDD, 0xDF,             // $4209: STD $DF (Cache page start = 0)
            0xDD, 0xE1,             // $420B: STD $E1 (Cache page end = 0)
            0x7E, 0x42, 0x25,       // $420D: JMP $4225 (NEXT)
            0x01                    // $4210: NOP pad (aligns to $4212 for SEEK_PACK)
        ]);

        // Placeholder for SEEK_PACK at $4212 (19 bytes, $4212..$4224):
        // Wired dynamically below based on isPaged vs linear mode.
        writeRAMBytes(0x4212, new Uint8Array(19).fill(0x01));

        // NEXT at $4225 (32 bytes, $4225..$4244):
        writeRAMBytes(0x4225, asm([
            'next_start:',
            0xBD, 0x42, 0x48,       // JSR $4248 (FETCH_IP -> token in D)
            0x80, 0x40,             // SUBA #$40
            0x81, 0x08,             // CMPA #$08
            'BCC', 'is_colon',      // If A < $40 or A >= $48 -> Datapak colon word
            0x8B, 0x40,             // ADDA #$40 (restore token in D)
            0x18,                   // XGDX
            0x6E, 0x00,             // JMP 0,X (execute primitive in RAM!)
            'is_colon:',
            0x8B, 0x40,             // ADDA #$40 (restore callee token)
            0xDE, 0xD5,             // LDX $D5 (RSP)
            0xDD, 0xD9,             // STD $D9 (save callee token)
            0xDC, 0xDD,             // LDD $DD (caller IP)
            0xED, 0x00,             // STD 0,X (push caller IP to Return Stack)
            0x08, 0x08,             // INX; INX
            0xDF, 0xD5,             // STX $D5 (save RSP)
            0xDC, 0xD9,             // LDD $D9
            0xDD, 0xDD,             // STD $DD (Forth IP = callee token thread)
            'BRA', 'next_start'     // BRA $4225 (NEXT)
        ]));

        // FETCH_IP at $4248 (27 bytes, $4248..$4262):
        writeRAMBytes(0x4248, asm([
            0xDE, 0xDD,             // LDX $DD
            0x9C, 0xDF,             // CPX $DF
            'BCS', 'f_miss',
            0x9C, 0xE1,             // CPX $E1
            'BCS', 'f_hit',
            'f_miss:',
            0xBD, 0x42, 0xA7,       // JSR $42A7 (PAGE_CACHE)
            'f_hit:',
            0xDC, 0xDD,             // LDD $DD
            0x93, 0xDF,             // SUBD $DF
            0xD3, 0xE7,             // ADDD $E7
            0x18,                   // XGDX
            0xEC, 0x00,             // LDD 0,X (read 16-bit token from cache)
            0xDE, 0xDD,             // LDX $DD
            0x08, 0x08,             // INX; INX
            0xDF, 0xDD,             // STX $DD
            0x39                    // RTS
        ].flat()));

        // FETCH_BYTE at $426E (26 bytes, $426E..$4287):
        writeRAMBytes(0x426E, asm([
            0xDE, 0xDD,             // LDX $DD
            0x9C, 0xDF,             // CPX $DF
            'BCS', 'fb_miss',
            0x9C, 0xE1,             // CPX $E1
            'BCS', 'fb_hit',
            'fb_miss:',
            0xBD, 0x42, 0xA7,       // JSR $42A7 (PAGE_CACHE)
            'fb_hit:',
            0xDC, 0xDD,             // LDD $DD
            0x93, 0xDF,             // SUBD $DF
            0xD3, 0xE7,             // ADDD $E7
            0x18,                   // XGDX
            0xA6, 0x00,             // LDAA 0,X (read byte from cache)
            0xDE, 0xDD,             // LDX $DD
            0x08,                   // INX
            0xDF, 0xDD,             // STX $DD
            0x39                    // RTS
        ]));

        // READ_32 at $4293 (20 bytes, $4293..$42A6):
        writeRAMBytes(0x4293, asm([
            0xFE, 0x00, 0xE7,       // LDX $00E7 (pointer to cache buffer)
            0xC6, 0x20,             // LDAB #32
            'rd_lp:',
            0x96, 0x03,             // LDAA $03 (Port 3 Datapak data)
            0xA7, 0x00,             // STAA 0,X
            0x08,                   // INX
            0x75, 0x01, 0x17,       // EIM #$01, $17 (Toggle SCLK)
            0x5A,                   // DECB
            'BNE', 'rd_lp',
            0x72, 0x30, 0x17,       // OIM #$30, $17 (Deselect Datapak)
            0x39                    // RTS
        ]));

        // PAGE_CACHE at $42A7 (30 bytes, $42A7..$42C4):
        writeRAMBytes(0x42A7, asm([
            0x9C, 0xDF,             // CPX $DF
            'BCS', 'do_page',
            0x9C, 0xE1,             // CPX $E1
            'BCS', 'page_ok',
            'do_page:',
            0x3C,                   // PSHX
            0x18,                   // XGDX
            0xC4, 0xE0,             // ANDB #$E0 (align cartridge address to 32-byte boundary)
            0x18,                   // XGDX
            0xDF, 0xDF,             // STX $DF (cache page start)
            0xBD, 0x42, 0x12,       // JSR $4212 (SEEK_PACK)
            0xBD, 0x42, 0x93,       // JSR $4293 (READ_32)
            0xDC, 0xDF,             // LDD $DF
            0xC3, 0x00, 0x20,       // ADDD #$0020
            0xDD, 0xE1,             // STD $E1 (cache page end = start + 32)
            0x38,                   // PULX
            'page_ok:',
            0x39                    // RTS
        ]));

        // PUSH_D at $42C5 (9 bytes, $42C5..$42CD):
        writeRAMBytes(0x42C5, [
            0xDE, 0xD7,             // LDX $D7 (DSP)
            0x09, 0x09,             // DEX; DEX
            0xDF, 0xD7,             // STX $D7
            0xED, 0x00,             // STD 0,X
            0x39                    // RTS
        ]);

        // POP_D at $42CE (17 bytes, $42CE..$42DE):
        writeRAMBytes(0x42CE, asm([
            0xDE, 0xD7,             // LDX $D7
            0x8C, 0x47, 0x80,       // CPX #$4780
            'BCC', 'empty',
            0xEC, 0x00,             // LDD 0,X
            0x08, 0x08,             // INX; INX
            0xDF, 0xD7,             // STX $D7
            0x39,                   // RTS
            'empty:',
            0x4F, 0x5F, 0x39        // CLRA; CLRB; RTS
        ]));

        // POP_2 at $42DF (8 bytes, $42DF..$42E6):
        writeRAMBytes(0x42DF, [
            0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> n2 in D)
            0xDD, 0xD9,             // STD $D9
            0x7E, 0x42, 0xCE        // JMP $42CE (tail-call POP_D -> n1 in D)
        ]);

        // PUSH_NEXT at $42E7 (6 bytes, $42E7..$42EC):
        writeRAMBytes(0x42E7, [
            0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D)
            0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
        ]);

        // PUSH_FALSE ($42ED, 4 bytes) & PUSH_TRUE ($42F1, 5 bytes):
        writeRAMBytes(0x42ED, [
            0x4F, 0x5F,             // CLRA; CLRB
            0x20, 0xF6,             // BRA $42E7 (PUSH_NEXT)
            0xCC, 0x00, 0x01,       // LDD #$0001 (FORTH-79 TRUE)
            0x20, 0xF1              // BRA $42E7 (PUSH_NEXT)
        ]);

        // LCD_PUTC at $42F6 (22 bytes, $42F6..$430B):
        writeRAMBytes(0x42F6, asm([
            0x37,                   // PSHB
            'wait_lcd:',
            0xF6, 0x20, 0x00,       // LDAB $2000
            'BMI', 'wait_lcd',
            0xC1, 0x08,             // CMPB #$08
            'BNE', 'write_ch',
            0xC6, 0xC0,             // LDAB #$C0
            0xF7, 0x20, 0x00,       // STAB $2000
            'BRA', 'wait_lcd',
            'write_ch:',
            0xB7, 0x20, 0x01,       // STAA $2001
            0x33,                   // PULB
            0x39                    // RTS
        ]));

        // DIVMOD16 at $430C (39 bytes, $430C..$4332):
        const divmod16Addr = 0x430C;
        writeRAMBytes(divmod16Addr, asm([
            0xDD, 0xDB,             // STD $DB
            0x4F, 0x5F,             // CLRA; CLRB
            0xDC, 0xD9,             // LDD $D9
            'BEQ', 'div_z',
            0x4F, 0x5F,             // CLRA; CLRB
            0xCE, 0x00, 0x10,       // LDX #$0010
            'div_lp:',
            0x78, 0x00, 0xDC,       // ASL $00DC
            0x79, 0x00, 0xDB,       // ROL $00DB
            0x59, 0x49,             // ROLB; ROLA
            0x93, 0xD9,             // SUBD $D9
            'BCS', 'restore',
            0x7C, 0x00, 0xDC,       // INC $00DC
            'BRA', 'next_b',
            'restore:',
            0xD3, 0xD9,             // ADDD $D9
            'next_b:',
            0x09,                   // DEX
            'BNE', 'div_lp',
            0x39,                   // RTS
            'div_z:',
            0xDD, 0xDB,             // STD $DB
            0x39                    // RTS
        ]));

        // DOCOL helper at $4333 (16 bytes, $4333..$4342):
        const docolAddr = 0x4333;
        writeRAMBytes(docolAddr, [
            0xDE, 0xD5,             // LDX $D5 (RSP)
            0xDC, 0xDD,             // LDD $DD (caller IP)
            0xED, 0x00,             // STD 0,X (push to Return Stack)
            0x08, 0x08,             // INX; INX
            0xDF, 0xD5,             // STX $D5
            0x38,                   // PULX (pop word thread address)
            0xDF, 0xDD,             // STX $DD (Forth IP = callee token)
            0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
        ]);

        // BASE register at $4346:
        const baseAddr = 0x4346;
        writeRAMBytes(baseAddr, [0x00, 0x0A]);

        // DICT_HEAD (LATEST) pointer at $4368 (2 bytes, default $0000 = no exported words):
        writeRAMBytes(dictHeadAddr, [0x00, 0x00]);

        // ON_SLEEP_VECTOR at $4348 (2 bytes, default $0000 = no custom hook):
        writeRAMBytes(onSleepVectorAddr, [0x00, 0x00]);

        // STANDBY_HANDLER at $434A (hooked from OS vector $47FC):
        // If ON_SLEEP_VECTOR != 0, run hook Forth thread and then continue to standby resume;
        // else resume immediately. Clears $40 (inactivity counter), $5C (pack hold), and $64,
        // then calls $F9FD (ROM SYS_PREPARE_SLOTS) and JMP $F04A (ROM SYS_STANDBY_RESUME).
        const standbyTailBytes = [
            0x7F, 0x00, 0x40,       // CLR $40 (clear auto-off inactivity counter on wake)
            0x7F, 0x00, 0x5C,       // CLR $5C (clear pack power-off hold flag)
            0x7F, 0x00, 0x64,       // CLR $64 (reset filing system record pointer)
            0xBD, 0xF9, 0xFD,       // JSR $F9FD (ROM SYS_PREPARE_SLOTS)
            0x7E, 0xF0, 0x4A        // JMP $F04A (ROM SYS_STANDBY_RESUME)
        ];
        writeRAMBytes(standbyHandlerAddr, asm([
            0xFE, (onSleepVectorAddr >> 8) & 0xFF, onSleepVectorAddr & 0xFF, // LDX $4348
            'BEQ', 'stdby_done',
            0xDF, 0xDD,             // STX $DD (IP = hook thread)
            0xCC, 0x40, 0x60,       // LDD #$4060
            0xDD, 0xD5,             // STD $D5 (RSP = low scratchpad)
            0xBD, 0x42, 0x25,       // JSR $4225 (NEXT)
            'stdby_done:',
            0x7E, 0x00, 0x00        // JMP standbyTailAddr (patched once primPtr is known)
        ]));

        // RTC_PACK_MONITOR at $4362 (hooked from OS 2Hz RTC vector $47F6):
        // 1. Guards against ROM $F061..$F06D power-off re-entry stack leak (executes RTI if already in $F061..$F06D).
        // 2. Monitors cartridge presence via ROM $FAAC when idling in OS menu/clock loop ($F0xx).
        // 3. On pack removal: jumps to rtcCleanupAddr to unhook vectors and restore virgin ROM menu.
        const rtcHandlerAddr = 0x4362;
        const rtcCleanupBytes = asm([
            0x97, 0x70,             // STAA $70 (SYS_RAM_HOOK_FLAGS = 0, unhook RAM vectors)
            0x97, 0x49,             // STAA $49 (INIT_FLAG = 0)
            0xC6, 0x05,             // LDAB #$05
            0xD7, 0xB6,             // STAB $B6 (Restore menu items = 5)
            0xCC, 0xF9, 0x48,       // LDD #$F948 (Default ROM ERASE: menu descriptor)
            0xDD, 0xBD,             // STD $BD (Restore item 3 descriptor pointer = $F948 ERASE:)
            0xC6, 0x87,             // LDAB #$87 (D = $F987, Default ROM OFF: menu descriptor)
            0xDD, 0xBF,             // STD $BF (Restore item 4 descriptor pointer = $F987 OFF:)
            0xC6, 0x77,             // LDAB #$77 (D = $F977, Default ROM CALC: menu descriptor)
            0xDD, 0xC1,             // STD $C1 (Restore item 5 descriptor pointer = $F977 CALC:)
            0x7E, 0xF4, 0x59        // JMP $F459 (Chain to ROM RTC handler)
        ]);
        const rtcMonitorBytes = asm([
            0xD6, 0x40,             // LDAB $40
            'BMI', 'rtc_chain',     // If sleeping / cold reset ($80), chain to OS
            0x30,                   // TSX (X = SP + 1; 5,X..6,X is interrupted PC)
            0xA6, 0x05,             // LDAA 5,X (Load PCH of interrupted code)
            0x80, 0xF0,             // SUBA #$F0 (Only probe when idling in OS ROM $F0xx loop; leaves A = 0!)
            'BNE', 'rtc_chain',     // Never disturb pack counter while Forth or PK$SEEK ($FAxx) is active
            0xE6, 0x06,             // LDAB 6,X (Load PCL of interrupted code)
            0xC1, 0x61,             // CMPB #$61
            'BCS', 'probe_slot',    // < $F061 -> normal OS idle loop
            0xC1, 0x6E,             // CMPB #$6E
            'BCC', 'probe_slot',    // >= $F06E -> normal OS idle loop
            0x3B,                   // RTI (Already in $F061..$F06D power-off: prevent NMI->F061 stack leak!)
            'probe_slot:',
            0xD6, 0xFA,             // LDAB $FA (Load slot provenance: $10 or $20)
            0xD7, 0x72,             // STAB $72 (Select slot)
            0xBD, 0xFA, 0xAC,       // JSR $FAAC (ROM SYS_PROBE_SLOT_PACK_HEADER -> byte 0 in B; preserves A = 0)
            0xC1, 0x03,             // CMPB #$03 (Is bootable $03 pack still present?)
            'BEQ', 'rtc_chain',     // Pack present and valid -> chain to OS!
            0x7E, 0x00, 0x00,       // JMP rtcCleanupAddr (patched once primPtr is known)
            'rtc_chain:',
            0x7E, 0xF4, 0x59        // JMP $F459 (Chain to ROM RTC handler)
        ]);
        const rtcCleanupJmpOffset = rtcMonitorBytes.length - 5;
        writeRAMBytes(rtcHandlerAddr, rtcMonitorBytes);

        // Tokenize source early so we can selectively link only referenced primitives
        const tokens = this.tokenizeForth(cleanSource);
        compilationLog.push(`Parsed ${tokens.length} Forth tokens.`);

        const baseUsedWords = new Set(["CLS", "LCD-CLEAR", "(.\")", "(,\")", "(LIT)", "(BRANCH)", "(0BRANCH)", "EXIT"]);
        for (const exp of exportedDictSet) baseUsedWords.add(exp);
        for (const blk of userAsmBlocks) baseUsedWords.add(blk.name);
        for (const blk of inlineAsmBlocks) baseUsedWords.add(blk.name);
        const userColonNames = new Set();
        for (let i = 0; i < tokens.length; i++) {
            const tok = tokens[i];
            if (tok.type === 'def' && tok.val === ':' && i + 1 < tokens.length) {
                const nt = tokens[i + 1];
                if (nt && (nt.type === 'word' || nt.type === 'string')) {
                    userColonNames.add((nt.name || nt.value).toUpperCase());
                }
            }
            if (tok.type === 'word') {
                baseUsedWords.add(tok.name);
                if (tok.name === 'DO') baseUsedWords.add("(DO)");
                if (tok.name === 'LOOP') baseUsedWords.add("(LOOP)");
                if (tok.name === '+LOOP') baseUsedWords.add("(+LOOP)");
            } else if (tok.type === 'push_string') {
                baseUsedWords.add('(,\")');
            }
        }

        // Colon-safe primitives that can be compiled into Datapak colon definitions to save static RAM.
        // Ordered to spill low-impact UI/helper words first and keep block-copy CMOVE in RAM unless last resort.
        const COLON_FALLBACKS = [
            { names: ["LCD-PRINT", "TYPE"], body: "DUP 0 > IF 0 DO DUP I + C@ EMIT LOOP ELSE DROP THEN DROP" },
            { names: ["FILL"], body: "SWAP DUP 0 > IF 0 DO OVER I + OVER SWAP C! LOOP ELSE DROP THEN DROP DROP" },
            { names: ["LCD-AT"], body: "DROP $0F AND DUP 8 < IF $80 + ELSE $B8 + THEN BEGIN $2000 C@ $80 AND 0= UNTIL $2000 C!" },
            { names: ["SPACES"], body: "DUP 0 > IF 0 DO 32 EMIT LOOP ELSE DROP THEN" },
            { names: ["ROT"], body: ">R SWAP R> SWAP" },
            { names: ["MAX"], body: "OVER OVER < IF SWAP THEN DROP" },
            { names: ["MIN"], body: "OVER OVER > IF SWAP THEN DROP" },
            { names: ["ABS"], body: "DUP 0 < IF 0 SWAP - THEN" },
            { names: ["<>"], body: "= 0=" },
            { names: ["2DUP"], body: "OVER OVER" },
            { names: ["0<>"], body: "0= 0=" },
            { names: ["NEGATE", "MINUS"], body: "0 SWAP -" },
            { names: ["2DROP"], body: "DROP DROP" },
            { names: ["SPACE"], body: "32 EMIT" },
            { names: ["BL"], body: "32" },
            { names: ["TRUE"], body: "-1" },
            { names: ["FALSE"], body: "0" },
            { names: ["CMOVE"], body: "DUP 0 > IF 0 DO OVER I + C@ OVER I + C! LOOP ELSE DROP THEN DROP DROP" }
        ];
        const fallbackTokenCache = new Map();
        const getFallbackTokens = (entry) => {
            if (!fallbackTokenCache.has(entry)) {
                fallbackTokenCache.set(entry, this.tokenizeForth(entry.body));
            }
            return fallbackTokenCache.get(entry);
        };

        // Emit primitives starting right after configured menu descriptors ($43B0 + menuCount*16)
        // and Forth menu runners, leaving $434A..$4361 for standby handler, $4362..$438F for
        // 1Hz RTC pack monitor, and $4390..$43AF for the 32-byte Datapak page cache buffer.
        const activeMenuCount = Math.min(menuList.length, 7);
        const descBaseAddr = 0x43B0;
        const runnerBaseAddr = descBaseAddr + (Math.max(1, activeMenuCount) * 16);
        const isDirectMenuTarget = (item) => {
            const tgt = item.target.trim().toUpperCase();
            return tgt.startsWith("$") || tgt.startsWith("0X") || !isNaN(parseInt(tgt));
        };
        const menuRunnerAddrs = new Array(activeMenuCount).fill(null);
        let forthRunnerCount = 0;
        for (let i = 0; i < activeMenuCount; i++) {
            if (!isDirectMenuTarget(menuList[i])) {
                menuRunnerAddrs[i] = runnerBaseAddr + (forthRunnerCount * 16);
                forthRunnerCount++;
            }
        }
        let primPtr = runnerBaseAddr + (forthRunnerCount * 16);

        if (isPaged) {
            // Native SEEK_PAGED routine (38 bytes) for Page-Counted Datapaks (Section 9.2.2.2).
            // Uses SPGM_B falling edges for page counter and SCLK for byte counter.
            const seekPagedBytes = asm([
                0x18,                   // XGDX (D = target cartridge address: A = Page, B = Offset)
                0x72, 0x80, 0x5C,       // OIM #$80, $5C (Prevent 2Hz NMI from powering down pack slot)
                0x72, 0x02, 0x17,       // OIM #$02, $17 (SMR = 1, reset both CD4024 counters to 0)
                0x71, 0xFC, 0x17,       // AIM #$FC, $17 (SMR = 0, SCLK = 0, release reset)
                0x4D,                   // TSTA
                'BEQ', 'skip_page',
                'page_lp:',
                0x71, 0xFB, 0x17,       // AIM #$FB, $17 (SPGM_B low: active falling edge clocks page counter)
                0x72, 0x04, 0x17,       // OIM #$04, $17 (release SPGM_B high)
                0x4A,                   // DECA
                'BNE', 'page_lp',
                'skip_page:',
                0x5D,                   // TSTB
                'BEQ', 'skip_byte',
                'byte_lp:',
                0x75, 0x01, 0x17,       // EIM #$01, $17 (toggle SCLK to advance byte counter)
                0x5A,                   // DECB
                'BNE', 'byte_lp',
                'skip_byte:',
                0xD6, 0xFA,             // LDAB $FA (Slot provenance saved at boot)
                0xCA, 0x08,             // ORAB #$08 (Include SOE_B bit 3)
                0x53,                   // COMB (Active-low mask)
                0xD4, 0x17,             // ANDB $17 (Assert slot CS and SOE_B)
                0xD7, 0x17,             // STAB $17
                0x39                    // RTS
            ]);

            const seekPagedAddr = primPtr;
            writeRAMBytes(seekPagedAddr, seekPagedBytes);
            primPtr += seekPagedBytes.length;
            if (primPtr & 1) primPtr++; // Maintain 16-bit word alignment

            // Wire SEEK_PACK at $4212 to jump to native SEEK_PAGED routine
            const jmpBytes = [
                0x7E, (seekPagedAddr >> 8) & 0xFF, seekPagedAddr & 0xFF // JMP seekPagedAddr
            ];
            while (jmpBytes.length < 19) jmpBytes.push(0x01); // NOP pad to $4224
            writeRAMBytes(0x4212, jmpBytes);
        } else {
            // SEEK_PACK at $4212 (19 bytes, $4212..$4224): Classic linear seek calling ROM $FA98
            writeRAMBytes(0x4212, [
                0xDF, 0x54,             // $4212: STX $54
                0x96, 0xFA,             // $4214: LDAA $FA (Slot provenance saved at boot)
                0x97, 0x72,             // $4216: STAA $72 (Set slot for PK$SEEK)
                0xBD, 0xFA, 0x98,       // $4218: JSR $FA98 (ROM PK$SEEK)
                0xD6, 0xFA,             // $421B: LDAB $FA (Reload slot)
                0xCA, 0x08,             // $421D: ORAB #$08 (Include SOE_B bit 3)
                0x53,                   // $421F: COMB (Active-low mask)
                0xD4, 0x17,             // $4220: ANDB $17 (Assert slot CS and SOE_B)
                0xD7, 0x17,             // $4222: STAB $17
                0x39                    // $4224: RTS
            ]);
        }

        const primInitPtr = primPtr;
        const primitiveMap = {};

        const computeUsedWords = (demotedSet) => {
            const u = new Set(baseUsedWords);
            let changed = true;
            while (changed) {
                changed = false;
                for (const entry of COLON_FALLBACKS) {
                    const active = entry.names.some(n => u.has(n) && demotedSet.has(n) && !userColonNames.has(n));
                    if (!active) continue;
                    for (const fTok of getFallbackTokens(entry)) {
                        if (fTok.type === 'word') {
                            if (!u.has(fTok.name)) { u.add(fTok.name); changed = true; }
                            if (fTok.name === 'DO' && !u.has("(DO)")) { u.add("(DO)"); changed = true; }
                            if (fTok.name === 'LOOP' && !u.has("(LOOP)")) { u.add("(LOOP)"); changed = true; }
                            if (fTok.name === '+LOOP' && !u.has("(+LOOP)")) { u.add("(+LOOP)"); changed = true; }
                        }
                    }
                }
            }
            return u;
        };

        const emitAllPrimitives = (demotedSet) => {
            const usedWords = computeUsedWords(demotedSet);
            const needPrim = (w) => usedWords.has(w) && !demotedSet.has(w);
            const passLogs = [];

            primPtr = primInitPtr;
            for (const k of Object.keys(primitiveMap)) delete primitiveMap[k];
            const clearStart = ramToCart(primInitPtr);
            const clearEnd = Math.min(image.length, ramToCart(0x4750));
            for (let idx = clearStart; idx < clearEnd; idx++) image[idx] = 0xFF;

            const standbyTailAddr = primPtr;
            writeRAMBytes(standbyTailAddr, standbyTailBytes);
            primPtr += standbyTailBytes.length;
            writeRAMBytes(standbyHandlerAddr + 16, [(standbyTailAddr >> 8) & 0xFF, standbyTailAddr & 0xFF]);

            const rtcCleanupAddr = primPtr;
            writeRAMBytes(rtcCleanupAddr, rtcCleanupBytes);
            primPtr += rtcCleanupBytes.length;
            writeRAMBytes(rtcHandlerAddr + rtcCleanupJmpOffset, [(rtcCleanupAddr >> 8) & 0xFF, rtcCleanupAddr & 0xFF]);

            function emitPrimitive(names, bytes, force = false) {
                const list = Array.isArray(names) ? names : [names];
                const activeNames = force ? list : list.filter(n => needPrim(n));
                if (!force && activeNames.length === 0) {
                    return null;
                }
                const addr = primPtr;
                writeRAMBytes(addr, bytes);
                primPtr += bytes.length;
                for (const n of activeNames) primitiveMap[n] = addr;
                return addr;
            }

            // CLS / LCD-CLEAR:
            emitPrimitive(["CLS", "LCD-CLEAR"], asm([
                0x86, 0x01,             // LDAA #$01
                'wait:',
                0x7D, 0x20, 0x00,       // TST $2000
                'BMI', 'wait',
                0xB7, 0x20, 0x00,       // STAA $2000
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]), true);

            // (LIT):
            emitPrimitive("(LIT)", [
                0xBD, 0x42, 0x48,       // JSR $4248 (FETCH_IP)
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ], true);

            // (BRANCH):
            const branchAddr = emitPrimitive("(BRANCH)", [
                0xBD, 0x42, 0x48,       // JSR $4248 (FETCH_IP)
                0xDD, 0xDD,             // STD $DD
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ], true);

            // (0BRANCH):
            emitPrimitive("(0BRANCH)", asm([
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0x83, 0x00, 0x00,       // SUBD #$0000
                'BEQ', 'take',
                0xDE, 0xDD,             // skip: LDX $DD
                0x08, 0x08,             // INX; INX
                0xDF, 0xDD,             // STX $DD
                0x7E, 0x42, 0x25,       // JMP $4225 (NEXT)
                'take:',
                0x7E, (branchAddr >> 8) & 0xFF, branchAddr & 0xFF // JMP (BRANCH)
            ]), true);

            // (DO):
            emitPrimitive("(DO)", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: start in $D9, limit in D)
                0xDE, 0xD5,             // LDX $D5 (RSP)
                0xED, 0x00,             // STD 0,X (limit)
                0xDC, 0xD9,             // LDD $D9 (start)
                0xED, 0x02,             // STD 2,X (idx)
                0x08, 0x08, 0x08, 0x08, // INX x 4
                0xDF, 0xD5,             // STX $D5
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // (LOOP):
            emitPrimitive("(LOOP)", asm([
                0xDE, 0xD5,             // LDX $D5
                0x09, 0x09, 0x09, 0x09, // DEX x 4
                0xEC, 0x02,             // LDD 2,X (idx)
                0xC3, 0x00, 0x01,       // ADDD #$0001
                0xED, 0x02,             // STD 2,X
                0xA3, 0x00,             // SUBD 0,X
                'BLT', 'loop_take',
                0xDF, 0xD5,             // STX $D5
                0xDE, 0xDD,             // LDX $DD
                0x08, 0x08,             // INX; INX
                0xDF, 0xDD,             // STX $DD
                0x7E, 0x42, 0x25,       // JMP $4225 (NEXT)
                'loop_take:',
                0x7E, (branchAddr >> 8) & 0xFF, branchAddr & 0xFF // JMP (BRANCH)
            ]));

            // (+LOOP):
            emitPrimitive("(+LOOP)", asm([
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> inc)
                0xDD, 0xD9,             // STD $D9
                0xDE, 0xD5,             // LDX $D5
                0x09, 0x09, 0x09, 0x09, // DEX x 4
                0xEC, 0x02,             // LDD 2,X (idx)
                0xD3, 0xD9,             // ADDD $D9
                0xED, 0x02,             // STD 2,X
                0xA3, 0x00,             // SUBD 0,X
                0x7D, 0x00, 0xD9,       // TST $00D9
                'BMI', 'neg_inc',
                'BLT', 'take_lp',
                'BRA', 'unloop',
                'neg_inc:',
                'BGE', 'take_lp',
                'unloop:',
                0xDF, 0xD5,             // STX $D5
                0xDE, 0xDD,             // LDX $DD
                0x08, 0x08,             // INX; INX
                0xDF, 0xDD,             // STX $DD
                0x7E, 0x42, 0x25,       // JMP $4225 (NEXT)
                'take_lp:',
                0x7E, (branchAddr >> 8) & 0xFF, branchAddr & 0xFF // JMP (BRANCH)
            ]));

            // I, R@:
            emitPrimitive(["I", "R@"], [
                0xDE, 0xD5,             // LDX $D5
                0x09, 0x09,             // DEX; DEX
                0xEC, 0x00,             // LDD 0,X
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // J:
            emitPrimitive("J", [
                0xDE, 0xD5,             // LDX $D5
                0x09, 0x09, 0x09, 0x09, // DEX x 4
                0x09, 0x09,             // DEX x 2 (RSP - 6)
                0xEC, 0x00,             // LDD 0,X
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // LEAVE:
            emitPrimitive("LEAVE", [
                0xDE, 0xD5,             // LDX $D5
                0x09, 0x09, 0x09, 0x09, // DEX x 4
                0xEC, 0x00,             // LDD 0,X (limit)
                0xED, 0x02,             // STD 2,X (idx = limit)
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // >R:
            emitPrimitive(">R", [
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0xDE, 0xD5,             // LDX $D5
                0xED, 0x00,             // STD 0,X
                0x08, 0x08,             // INX; INX
                0xDF, 0xD5,             // STX $D5
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // R>:
            emitPrimitive("R>", [
                0xDE, 0xD5,             // LDX $D5
                0x09, 0x09,             // DEX; DEX
                0xDF, 0xD5,             // STX $D5
                0xEC, 0x00,             // LDD 0,X
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // (."):
            emitPrimitive("(.\")", asm([
                0xBD, 0x42, 0x6E,       // JSR $426E (FETCH_BYTE -> len in A)
                0x4D,                   // TSTA
                'BEQ', 'done',
                0x97, 0xDA,             // STAA $DA
                'loop:',
                0xBD, 0x42, 0x6E,       // JSR $426E (FETCH_BYTE -> char in A)
                0xBD, 0x42, 0xF6,       // JSR $42F6 (LCD_PUTC)
                0x7A, 0x00, 0xDA,       // DEC $00DA
                'BNE', 'loop',
                'done:',
                0xDE, 0xDD,             // LDX $DD
                0xD6, 0xDE,             // LDAB $DE
                0xC4, 0x01,             // ANDB #$01
                'BEQ', 'is_even',
                0x08,                   // INX
                0xDF, 0xDD,             // STX $DD
                'is_even:',
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]), true);

            // (," ) / (STR):
            emitPrimitive(["(,\")", "(STR)"], asm([
                0xBD, 0x42, 0x6E,       // JSR $426E (FETCH_BYTE -> len in A, $DD++)
                0x16,                   // TAB (B = len)
                0x4F,                   // CLRA (D = 16-bit len)
                0xDD, 0xD9,             // STD $D9 (save 16-bit len in $D9)
                0xDC, 0xDD,             // LDD $DD (D = addr of first char)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D -> push addr)
                0xDC, 0xDD,             // LDD $DD
                0xD3, 0xD9,             // ADDD $D9 (D = current IP + len)
                0xDD, 0xDD,             // STD $DD (IP past string chars)
                0xDE, 0xDD,             // LDX $DD
                0xD6, 0xDE,             // LDAB $DE
                0xC4, 0x01,             // ANDB #$01
                'BEQ', 'is_even',
                0x08,                   // INX
                0xDF, 0xDD,             // STX $DD
                'is_even:',
                0xDC, 0xD9,             // LDD $D9 (D = 16-bit len)
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT -> push len and JMP NEXT)
            ]), true);

            // LCD-AT ( col row -- ):
            emitPrimitive("LCD-AT", asm([
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: row in $D9, col in B)
                0xC4, 0x0F,             // ANDB #$0F
                0xC1, 0x08,             // CMPB #$08
                'BCS', 'left',
                0xCB, 0x38,             // ADDB #$38
                'left:',
                0xCA, 0x80,             // ORAB #$80
                'wait:',
                0x7D, 0x20, 0x00,       // TST $2000
                'BMI', 'wait',
                0xF7, 0x20, 0x00,       // STAB $2000
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]));

            // Memory resolution helper shared by LCD-PRINT, @, C@, CMOVE, COUNT:
            let resolveDAddr = null;
            let resolveXAddr = null;
            if (needPrim("@") || needPrim("C@") || needPrim("LCD-PRINT") || needPrim("TYPE") || needPrim("CMOVE") || needPrim("COUNT")) {
                resolveDAddr = primPtr;
                const resBytes = asm([
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> addr in D)
                    0x18,                   // XGDX
                    'resolve_x:',
                    0x8C, 0x01, 0x00,       // CPX #$0100
                    'BCS', 'res_ram',
                    0x8C, 0x20, 0x00,       // CPX #$2000
                    'BCS', 'res_pack',
                    0x8C, 0x28, 0x00,       // CPX #$2800
                    'BCS', 'res_ram',
                    0x8C, 0x40, 0x00,       // CPX #$4000
                    'BCS', 'res_pack',
                    0x8C, 0x48, 0x00,       // CPX #$4800
                    'BCS', 'res_ram',
                    0x8C, 0xF0, 0x00,       // CPX #$F000
                    'BCC', 'res_ram',
                    'res_pack:',
                    0xBD, 0x42, 0xA7,       // JSR $42A7 (PAGE_CACHE for X)
                    0x18,                   // XGDX
                    0x93, 0xDF,             // SUBD $DF
                    0xD3, 0xE7,             // ADDD $E7
                    0x18,                   // XGDX
                    'res_ram:',
                    0x39                    // RTS
                ]);
                writeRAMBytes(resolveDAddr, resBytes);
                primPtr += resBytes.length;
                resolveXAddr = resolveDAddr + 4; // offset of resolve_x
            }

            // MS ( ms -- ):
            // Native synchronous hardware millisecond delay in machine code (~928 cycles/ms @ 0.9216 MHz).
            // Architectural Rationale:
            // Delay loops written in high-level Forth (e.g. 0 DO 5 0 DO LOOP LOOP) that reside in Datapak
            // memory risk straddling 32-byte rolling cache boundaries (e.g., crossing $05FF into $0600).
            // Each backward branch across a page boundary evicts the single 32-byte cache line ($DF..$E1),
            // forcing SEEK_PACK ($4212 / ROM $FA98) to reset the CD4024 ripple counter and clock it thousands
            // of times, turning nominal millisecond pauses into multi-second freezes. By emitting MS directly
            // into static RAM primitive space ($4480+), all instruction fetches bypass PAGE_CACHE entirely,
            // guaranteeing exact hardware cycle accuracy and zero Datapak ripple-counter seek overhead.
            if (usedWords.has("MS")) {
                emitPrimitive("MS", asm([
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D: ms in D)
                    'ms_loop:',
                    'BEQ', 'ms_done',
                    0xCE, 0x00, 0xE4,       // LDX #228 (228 * 4 - 1 = 911 cycles inner loop)
                    'ms_inner:',
                    0x09,                   // DEX
                    'BNE', 'ms_inner',
                    0x83, 0x00, 0x01,       // SUBD #$0001
                    'BRA', 'ms_loop',
                    'ms_done:',
                    0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
                ]));
            }

            // LCD-PRINT / TYPE ( addr len -- ):
            emitPrimitive(["LCD-PRINT", "TYPE"], asm([
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: len in $D9, addr in D)
                0xDD, 0xDB,             // STD $DB (current addr in $DB..$DC)
                'pr_lp:',
                0xDC, 0xD9,             // LDD $D9 (check len == 0)
                'BEQ', 'pr_done',
                0xDE, 0xDB,             // LDX $DB
                0xBD, (resolveXAddr >> 8) & 0xFF, resolveXAddr & 0xFF, // JSR resolveXAddr
                0xA6, 0x00,             // LDAA 0,X
                0xBD, 0x42, 0xF6,       // JSR $42F6 (LCD_PUTC)
                0xDE, 0xDB,             // LDX $DB
                0x08,                   // INX
                0xDF, 0xDB,             // STX $DB (addr++)
                0xDE, 0xD9,             // LDX $D9 (len)
                0x09,                   // DEX
                0xDF, 0xD9,             // STX $D9
                'BRA', 'pr_lp',
                'pr_done:',
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]));

            // CMOVE ( from to u -- ):
            // Forth-79 Standard Memory Block Move.
            // Moves u bytes from 'from' to 'to'. Handles 'from' in Datapak (cached) or RAM.
            if (needPrim("CMOVE")) {
                emitPrimitive("CMOVE", asm([
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> count in D)
                    0xDD, 0xD9,             // STD $D9 (count in $D9)
                    'BEQ', 'cmove_done',    // if u == 0, done
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> dest in D)
                    0xDD, 0xD3,             // STD $D3 (dest in $D3)
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> src in D)
                    0xDD, 0xD1,             // STD $D1 (src in $D1)
                    'cmove_lp:',
                    0xDE, 0xD1,             // LDX $D1 (X = src)
                    0xBD, (resolveXAddr >> 8) & 0xFF, resolveXAddr & 0xFF, // JSR resolveXAddr
                    0xA6, 0x00,             // LDAA 0,X (A = *src)
                    0xDE, 0xD3,             // LDX $D3 (X = dest)
                    0xA7, 0x00,             // STAA 0,X (*dest = A)
                    0x08,                   // INX
                    0xDF, 0xD3,             // STX $D3 (dest++)
                    0xDE, 0xD1,             // LDX $D1
                    0x08,                   // INX
                    0xDF, 0xD1,             // STX $D1 (src++)
                    0xDE, 0xD9,             // LDX $D9 (count)
                    0x09,                   // DEX
                    0xDF, 0xD9,             // STX $D9
                    'BNE', 'cmove_lp',
                    'cmove_done:',
                    0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
                ]));
            }

            // FILL ( addr u b -- ):
            // Forth-79 Standard Memory Fill. Stores byte b into u bytes starting at addr.
            if (needPrim("FILL")) {
                emitPrimitive("FILL", asm([
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> b in D)
                    0xD7, 0xD1,             // STAB $D1 (fill byte)
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> u in D)
                    0xDD, 0xD9,             // STD $D9 (count)
                    'BEQ', 'fill_done',
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> addr in D)
                    0xDD, 0xD3,             // STD $D3 (dest)
                    'fill_lp:',
                    0xD6, 0xD1,             // LDAB $D1
                    0xDE, 0xD3,             // LDX $D3
                    0xE7, 0x00,             // STAB 0,X
                    0x08,                   // INX
                    0xDF, 0xD3,             // STX $D3 (dest++)
                    0xDE, 0xD9,             // LDX $D9
                    0x09,                   // DEX
                    0xDF, 0xD9,             // STX $D9
                    'BNE', 'fill_lp',
                    'fill_done:',
                    0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
                ]));
            }

            // BL ( -- 32 ):
            // Forth-79 Standard blank / space character constant.
            if (needPrim("BL")) {
                emitPrimitive("BL", [
                    0xCC, 0x00, 0x20,       // LDD #$0020 (32)
                    0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
                ]);
            }

            // COUNT ( c-addr -- addr len ):
            // Forth-79 Standard Counted String Unpacker.
            if (usedWords.has("COUNT")) {
                emitPrimitive("COUNT", asm([
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> c-addr in D)
                    0xDD, 0xD9,             // STD $D9 (save c-addr)
                    0x18,                   // XGDX
                    0xBD, (resolveXAddr >> 8) & 0xFF, resolveXAddr & 0xFF, // JSR resolveXAddr
                    0x4F,                   // CLRA
                    0xE6, 0x00,             // LDAB 0,X (len in D)
                    0xDC, 0xD9,             // LDD $D9 (c-addr in D)
                    0xC3, 0x00, 0x01,       // ADDD #1 (addr = c-addr + 1)
                    0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D: push addr)
                    0x4F,                   // CLRA
                    0xE6, 0x00,             // LDAB 0,X (len)
                    0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT: push len)
                ]));
            }

            // BEEP ( cycles pitch_delay -- ):
            // Empirically verified Organiser I synchronous hardware audio driver:
            // Reads $2800 (A11=1, A10=0, A9=0) -> CD4013 latches ~Q1 = HIGH (+5V)
            // Reads $2C00 (A11=1, A10=1, A9=0) -> CD4013 latches ~Q1 = LOW  (0V)
            emitPrimitive("BEEP", asm([
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: cycles in $D9, pitch_delay in D)
                0x5D,                   // TSTB (Guard pitch_delay=0 -> 256 wrap)
                'BNE', 'beep_dly_ok',
                0xC6, 0x01,             // LDAB #$01
                'beep_dly_ok:',
                0xD7, 0xD1,             // STAB $D1 (Store half-period loop delay)
                0xDE, 0xD9,             // LDX $D9  (Total cycle count)
                'BEQ', 'beep_done',
                0x0F,                   // SEI (Mask IRQ/OCI during cycle-timed loop)
                'beep_lp:',
                0x7D, 0x2C, 0x00,       // TST $2C00 (A11=1, A10=1: Clock 4013 -> ~Q1 = LOW  [0V])
                0xD6, 0xD1,             // LDAB $D1
                'dly1:',
                0x5A,                   // DECB
                'BNE', 'dly1',
                0x7D, 0x28, 0x00,       // TST $2800 (A11=1, A10=0: Clock 4013 -> ~Q1 = HIGH [+5V, quiescent idle])
                0xD6, 0xD1,             // LDAB $D1
                'dly2:',
                0x5A,                   // DECB
                'BNE', 'dly2',
                0x09,                   // DEX
                'BNE', 'beep_lp',
                0x0E,                   // CLI
                'beep_done:',
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]));

            // DUP:
            emitPrimitive("DUP", [
                0xDE, 0xD7,             // LDX $D7
                0xEC, 0x00,             // LDD 0,X
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // ?DUP:
            emitPrimitive("?DUP", asm([
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D)
                0x83, 0x00, 0x00,       // SUBD #$0000
                'BEQ', 'skip',
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D)
                'skip:',
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]));

            // DROP:
            emitPrimitive("DROP", [
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // 2DUP:
            emitPrimitive("2DUP", [
                0xDE, 0xD7,             // LDX $D7
                0xEC, 0x02,             // LDD 2,X (NOS)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D)
                0xDE, 0xD7,             // LDX $D7
                0xEC, 0x02,             // LDD 2,X (TOS)
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // 2DROP:
            emitPrimitive("2DROP", [
                0xDE, 0xD7,             // LDX $D7
                0x08, 0x08, 0x08, 0x08, // INX x 4
                0xDF, 0xD7,             // STX $D7
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // SWAP:
            emitPrimitive("SWAP", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: x2 in $D9, x1 in D)
                0xDD, 0xDB,             // STD $DB (x1)
                0xDC, 0xD9,             // LDD $D9 (x2)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D x2)
                0xDC, 0xDB,             // LDD $DB (x1)
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT x1)
            ]);

            // OVER:
            emitPrimitive("OVER", [
                0xDE, 0xD7,             // LDX $D7
                0xEC, 0x02,             // LDD 2,X (NOS)
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // ROT:
            emitPrimitive("ROT", [
                0xDE, 0xD7,             // LDX $D7
                0xEC, 0x04,             // LDD 4,X (n1)
                0xDD, 0xD9,             // STD $D9
                0xEC, 0x02,             // LDD 2,X (n2)
                0xED, 0x04,             // STD 4,X
                0xEC, 0x00,             // LDD 0,X (n3)
                0xED, 0x02,             // STD 2,X
                0xDC, 0xD9,             // LDD $D9 (n1)
                0xED, 0x00,             // STD 0,X
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // +:
            emitPrimitive("+", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: n2 in $D9, n1 in D)
                0xD3, 0xD9,             // ADDD $D9
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // -:
            emitPrimitive("-", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: n2 in $D9, n1 in D)
                0x93, 0xD9,             // SUBD $D9
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // *:
            emitPrimitive("*", asm([
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: n2 in $D9, n1 in D)
                0xDD, 0xDB,             // STD $DB
                0xCE, 0x00, 0x00,       // LDX #$0000
                'mul_lp:',
                0x96, 0xDB,             // LDAA $DB
                0x9A, 0xDC,             // ORAA $DC
                'BEQ', 'mul_done',
                0x74, 0x00, 0xDB,       // LSR $00DB
                0x76, 0x00, 0xDC,       // ROR $00DC
                'BCC', 'no_add',
                0x18,                   // XGDX
                0xD3, 0xD9,             // ADDD $D9
                0x18,                   // XGDX
                'no_add:',
                0x78, 0x00, 0xDA,       // ASL $00DA
                0x79, 0x00, 0xD9,       // ROL $00D9
                'BRA', 'mul_lp',
                'mul_done:',
                0x18,                   // XGDX
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]));

            // /MOD:
            emitPrimitive("/MOD", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: u2 in $D9, u1 in D)
                0xBD, (divmod16Addr >> 8) & 0xFF, divmod16Addr & 0xFF, // JSR divmod16Addr (DIVMOD16 -> rem in D, quot in $DB)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D rem)
                0xDC, 0xDB,             // LDD $DB (quot)
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // /:
            emitPrimitive("/", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2)
                0xBD, (divmod16Addr >> 8) & 0xFF, divmod16Addr & 0xFF, // JSR divmod16Addr
                0xDC, 0xDB,             // LDD $DB (quot)
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // MOD:
            emitPrimitive("MOD", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2)
                0xBD, (divmod16Addr >> 8) & 0xFF, divmod16Addr & 0xFF, // JSR divmod16Addr
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // 1+:
            emitPrimitive("1+", [
                0xDE, 0xD7,             // LDX $D7
                0xEC, 0x00,             // LDD 0,X
                0xC3, 0x00, 0x01,       // ADDD #$0001
                0xED, 0x00,             // STD 0,X
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // 1-:
            emitPrimitive("1-", [
                0xDE, 0xD7,             // LDX $D7
                0xEC, 0x00,             // LDD 0,X
                0x83, 0x00, 0x01,       // SUBD #$0001
                0xED, 0x00,             // STD 0,X
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // 2+:
            emitPrimitive("2+", [
                0xDE, 0xD7,             // LDX $D7
                0xEC, 0x00,             // LDD 0,X
                0xC3, 0x00, 0x02,       // ADDD #$0002
                0xED, 0x00,             // STD 0,X
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // 2-:
            emitPrimitive("2-", [
                0xDE, 0xD7,             // LDX $D7
                0xEC, 0x00,             // LDD 0,X
                0x83, 0x00, 0x02,       // SUBD #$0002
                0xED, 0x00,             // STD 0,X
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // 2* ( n -- n2 ):
            // Forth-79 arithmetic left shift
            if (usedWords.has("2*")) {
                emitPrimitive("2*", [
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> D)
                    0x05,                   // ASLD
                    0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
                ]);
            }

            // 2/ ( n -- n2 ):
            // Forth-79 arithmetic right shift
            if (usedWords.has("2/")) {
                emitPrimitive("2/", [
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> D)
                    0x47,                   // ASRA
                    0x56,                   // RORB
                    0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
                ]);
            }

            // NEGATE / MINUS:
            emitPrimitive(["NEGATE", "MINUS"], [
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0xDD, 0xD9,             // STD $D9
                0x4F, 0x5F,             // CLRA; CLRB
                0x93, 0xD9,             // SUBD $D9
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // ABS:
            emitPrimitive("ABS", asm([
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0x4D,                   // TSTA
                'BPL', 'abs_done',
                0xDD, 0xD9,             // STD $D9
                0x4F, 0x5F,             // CLRA; CLRB
                0x93, 0xD9,             // SUBD $D9
                'abs_done:',
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]));

            // MIN:
            emitPrimitive("MIN", asm([
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: n2 in $D9, n1 in D)
                0xDD, 0xDB,             // STD $DB
                0x93, 0xD9,             // SUBD $D9
                'BLT', 'keep_n1',
                0xDC, 0xD9,             // LDD $D9
                'BRA', 'push_min',
                'keep_n1:',
                0xDC, 0xDB,             // LDD $DB
                'push_min:',
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]));

            // MAX:
            emitPrimitive("MAX", asm([
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: n2 in $D9, n1 in D)
                0xDD, 0xDB,             // STD $DB
                0x93, 0xD9,             // SUBD $D9
                'BGE', 'keep_n1',
                0xDC, 0xD9,             // LDD $D9
                'BRA', 'push_max',
                'keep_n1:',
                0xDC, 0xDB,             // LDD $DB
                'push_max:',
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]));

            // AND:
            emitPrimitive("AND", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2)
                0x94, 0xD9,             // ANDA $D9
                0xD4, 0xDA,             // ANDB $DA
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // OR:
            emitPrimitive("OR", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2)
                0x9A, 0xD9,             // ORAA $D9
                0xDA, 0xDA,             // ORAB $DA
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // XOR:
            emitPrimitive("XOR", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2)
                0x98, 0xD9,             // EORA $D9
                0xD8, 0xDA,             // EORB $DA
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // =:
            emitPrimitive("=", asm([
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2)
                0x93, 0xD9,             // SUBD $D9
                'BEQ', 'is_eq',
                0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                'is_eq:',
                0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
            ]));

            // <:
            emitPrimitive("<", asm([
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: n2 in $D9, n1 in D)
                0x93, 0xD9,             // SUBD $D9
                'BLT', 'is_lt',
                0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                'is_lt:',
                0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
            ]));

            // >:
            emitPrimitive(">", asm([
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2)
                0x93, 0xD9,             // SUBD $D9
                'BGT', 'is_gt',
                0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                'is_gt:',
                0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
            ]));

            // 0= / NOT:
            emitPrimitive(["0=", "NOT"], asm([
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0x83, 0x00, 0x00,       // SUBD #$0000
                'BEQ', 'is_zero',
                0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                'is_zero:',
                0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
            ]));

            // 0<:
            emitPrimitive("0<", asm([
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0x4D,                   // TSTA
                'BMI', 'is_neg',
                0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                'is_neg:',
                0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
            ]));

            // 0>:
            emitPrimitive("0>", asm([
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0x83, 0x00, 0x00,       // SUBD #$0000
                'BGT', 'is_pos',
                0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                'is_pos:',
                0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
            ]));

            // U< ( u1 u2 -- flag ):
            // Forth-79 Standard Unsigned Comparison.
            if (usedWords.has("U<")) {
                emitPrimitive("U<", asm([
                    0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: u2 in $D9, u1 in D)
                    0x93, 0xD9,             // SUBD $D9 (u1 - u2)
                    'BCS', 'u_less',        // Carry set indicates u1 < u2
                    0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                    'u_less:',
                    0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
                ]));
            }

            // U> ( u1 u2 -- flag ):
            // Unsigned Greater-Than Comparison.
            if (usedWords.has("U>")) {
                emitPrimitive("U>", asm([
                    0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: u2 in $D9, u1 in D)
                    0x93, 0xD9,             // SUBD $D9
                    'BEQ', 'u_not_gt',
                    'BCC', 'u_gt',          // No carry and non-zero indicates u1 > u2
                    'u_not_gt:',
                    0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                    'u_gt:',
                    0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
                ]));
            }

            // <> ( n1 n2 -- flag ):
            if (needPrim("<>")) {
                emitPrimitive("<>", asm([
                    0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: n2 in $D9, n1 in D)
                    0x93, 0xD9,             // SUBD $D9
                    'BNE', 'ne_true',
                    0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                    'ne_true:',
                    0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
                ]));
            }

            // 0<> ( n -- flag ):
            if (needPrim("0<>")) {
                emitPrimitive("0<>", asm([
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                    0x83, 0x00, 0x00,       // SUBD #0
                    'BNE', 'nz_true',
                    0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                    'nz_true:',
                    0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
                ]));
            }

            // TRUE ( -- -1 ):
            if (needPrim("TRUE")) {
                emitPrimitive("TRUE", [
                    0xCC, 0xFF, 0xFF,       // LDD #$FFFF (-1)
                    0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
                ]);
            }

            // FALSE ( -- 0 ):
            if (needPrim("FALSE")) {
                emitPrimitive("FALSE", [
                    0x7E, 0x42, 0xED        // JMP $42ED (PUSH_FALSE)
                ]);
            }

            // !:
            emitPrimitive("!", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: addr in $D9, val in D)
                0xDE, 0xD9,             // LDX $D9
                0xED, 0x00,             // STD 0,X
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // C!:
            emitPrimitive("C!", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: addr in $D9, char in B)
                0xDE, 0xD9,             // LDX $D9
                0xE7, 0x00,             // STAB 0,X
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // +!:
            emitPrimitive("+!", [
                0xBD, 0x42, 0xDF,       // JSR $42DF (POP_2: addr in $D9, n in D)
                0xDE, 0xD9,             // LDX $D9
                0xE3, 0x00,             // ADDD 0,X
                0xED, 0x00,             // STD 0,X
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // @:
            emitPrimitive("@", [
                0xBD, (resolveDAddr >> 8) & 0xFF, resolveDAddr & 0xFF, // JSR resolveD
                0xEC, 0x00,             // LDD 0,X
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // C@:
            emitPrimitive("C@", [
                0xBD, (resolveDAddr >> 8) & 0xFF, resolveDAddr & 0xFF, // JSR resolveD
                0x4F,                   // CLRA
                0xE6, 0x00,             // LDAB 0,X
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // DECIMAL / HEX:
            emitPrimitive("DECIMAL", [
                0xCC, 0x00, 0x0A,       // LDD #$000A
                0xFD, (baseAddr >> 8) & 0xFF, baseAddr & 0xFF, // STD baseAddr
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            emitPrimitive("HEX", [
                0xCC, 0x00, 0x10,       // LDD #$0010
                0xFD, (baseAddr >> 8) & 0xFF, baseAddr & 0xFF, // STD baseAddr
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // ., U., ?:
            if (usedWords.has(".") || usedWords.has("U.") || usedWords.has("?")) {
                const dotAddr = emitPrimitive(".", asm([
                    0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> n in D)
                    'dot_sign:',
                    0x4D,                   // TSTA
                    'BPL', 'prt_u',
                    0xDD, 0xD9,             // STD $D9
                    0x86, 0x2D,             // LDAA #$2D ('-')
                    0xBD, 0x42, 0xF6,       // JSR $42F6 (LCD_PUTC)
                    0x4F, 0x5F,             // CLRA; CLRB
                    0x93, 0xD9,             // SUBD $D9
                    'prt_u:',
                    0x18,                   // XGDX
                    0x4F,                   // CLRA
                    0x36,                   // PSHA (sentinel 0 on stack)
                    0x18,                   // XGDX
                    'dig_lp:',
                    0xFE, (baseAddr >> 8) & 0xFF, baseAddr & 0xFF, // LDX baseAddr
                    0xDF, 0xD9,             // STX $D9
                    0xBD, (divmod16Addr >> 8) & 0xFF, divmod16Addr & 0xFF, // JSR divmod16Addr (DIVMOD16)
                    0xCB, 0x30,             // ADDB #$30 ('0')
                    0xC1, 0x3A,             // CMPB #$3A
                    'BCS', 'push_dig',
                    0xCB, 0x07,             // ADDB #$07 ('A' - '0' - 10)
                    'push_dig:',
                    0x37,                   // PSHB
                    0xDC, 0xDB,             // LDD $DB
                    'BNE', 'dig_lp',
                    'out_lp:',
                    0x32,                   // PULA
                    0x4D,                   // TSTA
                    'BEQ', 'out_done',
                    0xBD, 0x42, 0xF6,       // JSR $42F6 (LCD_PUTC)
                    'BRA', 'out_lp',
                    'out_done:',
                    0x86, 0x20,             // LDAA #$20 (' ')
                    0xBD, 0x42, 0xF6,       // JSR $42F6 (LCD_PUTC)
                    0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
                ]), true);

                const dotSignAddr = dotAddr + 3;
                const prtUAddr = dotAddr + 17;

                if (usedWords.has("U.")) {
                    emitPrimitive("U.", [
                        0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                        0x7E, (prtUAddr >> 8) & 0xFF, prtUAddr & 0xFF
                    ]);
                }

                if (usedWords.has("?")) {
                    emitPrimitive("?", [
                        0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> addr)
                        0x18,                   // XGDX
                        0xEC, 0x00,             // LDD 0,X
                        0x7E, (dotSignAddr >> 8) & 0xFF, dotSignAddr & 0xFF
                    ]);
                }
            }

            // EMIT:
            emitPrimitive("EMIT", [
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0x17,                   // TBA
                0xBD, 0x42, 0xF6,       // JSR $42F6 (LCD_PUTC)
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // SPACE:
            emitPrimitive("SPACE", [
                0x86, 0x20,             // LDAA #$20
                0xBD, 0x42, 0xF6,       // JSR $42F6 (LCD_PUTC)
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // SPACES:
            emitPrimitive("SPACES", asm([
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D)
                0x4D,                   // TSTA
                'BMI', 'sp_done',
                0x5D,                   // TSTB
                'BEQ', 'sp_done',
                'sp_lp:',
                0x86, 0x20,             // LDAA #$20
                0xBD, 0x42, 0xF6,       // JSR $42F6 (LCD_PUTC)
                0x5A,                   // DECB
                'BNE', 'sp_lp',
                'sp_done:',
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]));

            // .S / CR:
            emitPrimitive([".S", "CR"], [
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]);

            // TIME@:
            emitPrimitive("TIME@", [
                0x4F,                   // CLRA
                0xD6, 0x42,             // LDAB $42 (tmb_hfsec)
                0x54,                   // LSRB (seconds 0..59)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D sec)
                0x4F,                   // CLRA
                0xD6, 0x43,             // LDAB $43 (tmb_mins)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D min)
                0x4F,                   // CLRA
                0xD6, 0x44,             // LDAB $44 (tmb_hours)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D hr)
                0x4F,                   // CLRA
                0xD6, 0x45,             // LDAB $45 (RTC day, ROM 0-based)
                0x5C,                   // INCB (convert to 1-based day 1..31)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D day)
                0x4F,                   // CLRA
                0xD6, 0x46,             // LDAB $46 (RTC month, ROM 0..11)
                0x5C,                   // INCB (convert to 1-based month 1..12)
                0xBD, 0x42, 0xC5,       // JSR $42C5 (PUSH_D mo)
                0xCC, 0x07, 0xC0,       // LDD #$07C0 (1984 constant: ROM keeps no year byte)
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT yr)
            ]);

            // KEY:
            emitPrimitive("KEY", asm([
                'wait_rel:',
                0xBD, 0xF3, 0x77,       // JSR $F377
                0x7B, 0x80, 0x15,       // TIM #$80, $15 (ON/CLEAR held?)
                'BNE', 'wait_rel',
                0x96, 0x83,             // LDAA $83
                'BMI', 'wait_rel',
                'wait_press:',
                0xBD, 0xF3, 0x77,       // JSR $F377
                0xD6, 0x81,             // LDAB $81
                'BEQ', 'wait_press',
                0x4F,                   // CLRA
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]));

            // KEY?:
            emitPrimitive("KEY?", asm([
                0xBD, 0xF3, 0x77,       // JSR $F377
                0xD6, 0x81,             // LDAB $81
                'BNE', 'has_key',
                0x7B, 0x80, 0x15,       // TIM #$80, $15
                'BNE', 'has_key',
                0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                'has_key:',
                0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
            ]));

            // WAIT-CLEAR: ( -- ) Wait for ON/CLEAR press & release, then continue via NEXT
            emitPrimitive("WAIT-CLEAR", asm([
                'wc_wait_press:',
                0xBD, 0xF3, 0x77,       // JSR $F377
                0x96, 0x81,             // LDAA $81
                0x81, 0x04,             // CMPA #$04 (ON/CLEAR?)
                'BNE', 'wc_wait_press',
                'wc_wait_rel:',
                0x7B, 0x80, 0x15,       // TIM #$80, $15 (Port 5 bit 7 physical release)
                'BNE', 'wc_wait_rel',
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]));

            // ON-CLEAR?:
            emitPrimitive("ON-CLEAR?", asm([
                0xBD, 0xF3, 0x77,       // JSR $F377
                0x7B, 0x80, 0x15,       // TIM #$80, $15
                'BNE', 'is_on',
                0x96, 0x81,             // LDAA $81
                0x81, 0x04,             // CMPA #$04
                'BEQ', 'is_on',
                0x7E, 0x42, 0xED,       // JMP $42ED (PUSH_FALSE)
                'is_on:',
                0x7E, 0x42, 0xF1        // JMP $42F1 (PUSH_TRUE)
            ]));

            // SAMPLE-1SEC-TICKS ( -- ticks_dev ):
            // Measures CPU E-clock cycles across 1 exact RTC watch crystal second (2 NMI ticks of $42).
            // Runs entirely in static RAM machine code to eliminate Datapak page cache seek overhead.
            if (usedWords.has("SAMPLE-1SEC-TICKS")) {
                emitPrimitive("SAMPLE-1SEC-TICKS", asm([
                    0x96, 0x42,             // LDAA $42
                    'sync1:',
                    0x91, 0x42,             // CMPA $42
                    'BEQ', 'sync1',
                    0xDC, 0x09,             // LDD $09 (Sample T0 at leading edge)
                    0xDD, 0xD9,             // STD $D9 (Save T0 in $D9)
                    0x96, 0x42,             // LDAA $42
                    'sync2:',
                    0x91, 0x42,             // CMPA $42
                    'BEQ', 'sync2',
                    0x96, 0x42,             // LDAA $42
                    'sync3:',
                    0x91, 0x42,             // CMPA $42
                    'BEQ', 'sync3',
                    0xDC, 0x09,             // LDD $09 (Sample T1 at leading edge of 2nd tick)
                    0x93, 0xD9,             // SUBD $D9 (D = T1 - T0)
                    0x83, 0x10, 0x00,       // SUBD #$1000 (D = (T1 - T0) - 4096)
                    0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
                ]));
            }

            // EXECUTE:
            emitPrimitive("EXECUTE", asm([
                0xBD, 0x42, 0xCE,       // JSR $42CE (POP_D -> target in D)
                0x80, 0x40,             // SUBA #$40
                0x81, 0x08,             // CMPA #$08
                'BCC', 'exec_colon',
                0x8B, 0x40,             // ADDA #$40
                0x18,                   // XGDX
                0x6E, 0x00,             // JMP 0,X (execute primitive in RAM)
                'exec_colon:',
                0x8B, 0x40,             // ADDA #$40 (callee token in D)
                0xDE, 0xD5,             // LDX $D5 (RSP)
                0xDD, 0xD9,             // STD $D9
                0xDC, 0xDD,             // LDD $DD (caller IP)
                0xED, 0x00,             // STD 0,X
                0x08, 0x08,             // INX; INX
                0xDF, 0xD5,             // STX $D5
                0xDC, 0xD9,             // LDD $D9
                0xDD, 0xDD,             // STD $DD (IP = callee token)
                0x7E, 0x42, 0x25        // JMP $4225 (NEXT)
            ]));

            // STANDBY / SLEEP:
            emitPrimitive(["STANDBY", "SLEEP"], [
                0x1A,                   // SLP (HD6301 low-power CPU sleep until interrupt)
                0x7E, 0x42, 0x25        // JMP $4225 (JMP NEXT - resume Forth thread upon wake)
            ]);

            // OFF / POWER-DOWN:
            emitPrimitive(["OFF", "POWER-DOWN"], asm([
                0xFE, (onSleepVectorAddr >> 8) & 0xFF, onSleepVectorAddr & 0xFF, // LDX $4348
                'BEQ', 'do_off',
                0xDF, 0xDD,             // STX $DD (run hook thread first)
                0xCC, 0x40, 0x60,       // LDD #$4060
                0xDD, 0xD5,             // STD $D5
                0xBD, 0x42, 0x25,       // JSR $4225 (NEXT)
                'do_off:',
                0x7E, 0xF0, 0x61        // JMP $F061 (ROM SYS_POWER_OFF_STANDBY)
            ]));

            // 'ON-SLEEP (pushes address $4348 to data stack):
            emitPrimitive(["'ON-SLEEP", "ON-SLEEP-HOOK", "'STANDBY"], [
                0xCC, (onSleepVectorAddr >> 8) & 0xFF, onSleepVectorAddr & 0xFF, // LDD #$4348
                0x7E, 0x42, 0xE7        // JMP $42E7 (PUSH_NEXT)
            ]);

            // MENU / BYE:
            emitPrimitive(["MENU", "BYE"], asm([
                'wait_clear:',
                0x7B, 0x80, 0x15,       // TIM #$80, $15
                'BNE', 'wait_clear',
                0x86, 0x03,             // LDAA #$03
                0x97, 0x81,             // STAA $81
                0x7F, 0x00, 0x82,       // CLR $0082
                0x7E, 0xF8, 0x51        // JMP $F851 (clean return to OS Menu preserving active menu index)
            ]));

            // 'LATEST / 'DICT-HEAD:
            if (usedWords.has("'LATEST") || usedWords.has("'DICT-HEAD")) {
                emitPrimitive(["'LATEST", "'DICT-HEAD"], [
                    0xCC, (dictHeadAddr >> 8) & 0xFF, dictHeadAddr & 0xFF, // LDD #dictHeadAddr ($4368)
                    0x7E, 0x42, 0xE7                                        // JMP $42E7 (PUSH_NEXT)
                ]);
            }

            // LATEST:
            if (usedWords.has("LATEST")) {
                emitPrimitive("LATEST", [
                    0xFE, (dictHeadAddr >> 8) & 0xFF, dictHeadAddr & 0xFF, // LDX dictHeadAddr ($4368)
                    0x18,                                                  // XGDX
                    0x7E, 0x42, 0xE7                                       // JMP $42E7 (PUSH_NEXT)
                ]);
            }

            // EXIT:
            const exitAddr = emitPrimitive("EXIT", asm([
                0xDE, 0xD5,             // LDX $D5 (RSP in low scratchpad)
                0x8C, 0x40, 0x62,       // CPX #$4062 (check if Return Stack is empty)
                'BCS', 'top_exit',
                0x09, 0x09,             // DEX; DEX
                0xDF, 0xD5,             // STX $D5
                0xEC, 0x00,             // LDD 0,X
                0xDD, 0xDD,             // STD $DD
                0x7E, 0x42, 0x25,       // JMP $4225 (NEXT)
                'top_exit:',
                0x39                    // RTS (returns to runner JMP $F851)
            ]), true);

            const asmEmitRecords = [];

            // Assemble and emit user-defined ASM routines into RAM
            for (const block of userAsmBlocks) {
                const rawBytes = assemble6301(block.code, sectionPlaceholderSymbols);
                const endsWithJump = (rawBytes.length >= 3 && rawBytes[rawBytes.length - 3] === 0x7E) ||
                    (rawBytes.length >= 1 && rawBytes[rawBytes.length - 1] === 0x39);
                const finalBytes = endsWithJump ? rawBytes : [...rawBytes, 0x7E, 0x42, 0x25];
                const addr = emitPrimitive(block.name, finalBytes, true);
                asmEmitRecords.push({ block, ramAddr: addr, len: finalBytes.length, endsWithJump });
                passLogs.push("Assembled user primitive " + block.name + " at RAM $" + addr.toString(16).toUpperCase() + " (" + finalBytes.length + " bytes).");
            }

            for (const block of inlineAsmBlocks) {
                const rawBytes = assemble6301(block.code, sectionPlaceholderSymbols);
                const endsWithJump = (rawBytes.length >= 3 && rawBytes[rawBytes.length - 3] === 0x7E) ||
                    (rawBytes.length >= 1 && rawBytes[rawBytes.length - 1] === 0x39);
                const finalBytes = endsWithJump ? rawBytes : [...rawBytes, 0x7E, 0x42, 0x25];
                const addr = emitPrimitive(block.name, finalBytes, true);
                asmEmitRecords.push({ block, ramAddr: addr, len: finalBytes.length, endsWithJump });
                passLogs.push("Assembled inline machine block " + block.name + " at RAM $" + addr.toString(16).toUpperCase() + " (" + finalBytes.length + " bytes).");
            }

            return { exitAddr, usedWords, passLogs, asmEmitRecords };
        };

        const userAsmNames = new Set(userAsmBlocks.map(b => b.name));
        const demotedSet = new Set();
        for (const w of explicitFallbacks) {
            if (!userColonNames.has(w) && !userAsmNames.has(w)) demotedSet.add(w);
        }
        if (optimizeMode === 'ram' || optimizeMode === 'size') {
            for (const entry of COLON_FALLBACKS) {
                for (const n of entry.names) {
                    if (!userColonNames.has(n) && !userAsmNames.has(n)) demotedSet.add(n);
                }
            }
        }

        let passRes = emitAllPrimitives(demotedSet);
        const initialPrimPtr = primPtr;

        if (optimizeMode === 'auto') {
            while (primPtr >= 0x4700) {
                const candidate = COLON_FALLBACKS.find(entry =>
                    entry.names.some(n => passRes.usedWords.has(n) && !demotedSet.has(n) && !userColonNames.has(n) && !userAsmNames.has(n))
                );
                if (!candidate) break;
                for (const n of candidate.names) {
                    if (!userColonNames.has(n) && !userAsmNames.has(n)) demotedSet.add(n);
                }
                passRes = emitAllPrimitives(demotedSet);
            }
        }

        const exitAddr = passRes.exitAddr;
        const usedWords = passRes.usedWords;
        compilationLog.push(...passRes.passLogs);

        const fallbackColonDefs = [];
        for (const entry of COLON_FALLBACKS) {
            const activeFallbacks = entry.names.filter(n => demotedSet.has(n) && usedWords.has(n) && !userColonNames.has(n));
            if (activeFallbacks.length === 0) continue;
            const bodyToks = getFallbackTokens(entry);
            for (const fname of activeFallbacks) {
                fallbackColonDefs.push({ name: fname, bodyTokens: bodyToks });
            }
        }
        if (fallbackColonDefs.length > 0) {
            const savedBytes = initialPrimPtr - primPtr;
            compilationLog.push(
                `RAM Optimizer (${optimizeMode}): Demoted [${fallbackColonDefs.map(d => d.name).join(', ')}] to Datapak colon words` +
                (savedBytes > 0 ? ` (saved ${savedBytes} B RAM; primEnd=$${primPtr.toString(16).toUpperCase()}).` : ` (primEnd=$${primPtr.toString(16).toUpperCase()}).`)
            );
        }

        if (primPtr >= 0x4700) {
            throw new Error("RAM Primitive Budget Exceeded: $" + primPtr.toString(16).toUpperCase() + " reached (Limit: $4700, max ~640 bytes for dynamic primitives).");
        }

        // ====================================================================
        // 3. USER WORDS & COLON DEFINITIONS (EMITTED ON CARTRIDGE)
        // ====================================================================
        const wordTokens = {};
        const wordThreadAddrs = {};
        const variables = {};
        const constants = {};
        const colonDefs = [];
        const mainTokens = [];

        let nextVarRamAddr = 0x4700;
        let activeDef = null;

        for (let i = 0; i < tokens.length; i++) {
            const tok = tokens[i];
            if (tok.type === 'def' && tok.val === ':') {
                const nextTok = tokens[++i];
                if (nextTok && (nextTok.type === 'word' || nextTok.type === 'string')) {
                    const wName = (nextTok.name || nextTok.value).toUpperCase();
                    activeDef = { name: wName, bodyTokens: [] };
                    colonDefs.push(activeDef);
                }
            } else if (tok.type === 'def' && tok.val === ';') {
                activeDef = null;
            } else if (activeDef) {
                activeDef.bodyTokens.push(tok);
            } else if (tok.type === 'word' && tok.name === 'VARIABLE') {
                const nextTok = tokens[++i];
                if (nextTok && nextTok.name) {
                    const varName = nextTok.name.toUpperCase();
                    if (variables[varName] !== undefined) {
                        compilationLog.push(`[WARN] Duplicate VARIABLE '${varName}' overwrites previous symbol (2B RAM leaked)`);
                    }
                    if (nextVarRamAddr >= 0x4780) {
                        throw new Error(`RAM Variable Budget Exceeded ($4700..$477F): '${varName}' overflows into Data Stack ($4780)`);
                    }
                    variables[varName] = nextVarRamAddr;
                    nextVarRamAddr += 2;
                }
            } else if (
                tok.type === 'lit' &&
                i + 2 < tokens.length &&
                tokens[i + 1].type === 'word' &&
                tokens[i + 1].name === 'CONSTANT' &&
                tokens[i + 2].name
            ) {
                constants[tokens[i + 2].name.toUpperCase()] = tok.value;
                i += 2;
            } else if (
                tok.type === 'lit' &&
                i + 2 < tokens.length &&
                tokens[i + 1].type === 'word' &&
                tokens[i + 1].name === '2CONSTANT' &&
                tokens[i + 2].name
            ) {
                const prevLit = mainTokens.length > 0 && mainTokens[mainTokens.length - 1].type === 'lit'
                    ? mainTokens.pop().value
                    : 0;
                doubleConstants[tokens[i + 2].name.toUpperCase()] = [prevLit, tok.value];
                i += 2;
            } else if (tok.type === 'word' && tok.name === 'CONSTANT') {
                const nextTok = tokens[++i];
                const prevLit = mainTokens.length > 0 && mainTokens[mainTokens.length - 1].type === 'lit'
                    ? mainTokens.pop().value
                    : 0;
                if (nextTok && nextTok.name) {
                    constants[nextTok.name.toUpperCase()] = prevLit;
                }
            } else {
                mainTokens.push(tok);
            }
        }

        if (mainTokens.length > 0) {
            colonDefs.push({ name: "__MAIN__", bodyTokens: mainTokens });
        }

        let currentPackPtr = Math.max(0x0500, (ramToCart(primPtr) + 15) & ~15);
        const sectionForthPatches = [];

        const emitWord16 = (val) => {
            if (currentPackPtr + 2 > capacity) {
                throw new Error(`Pack capacity exceeded (${capacity} bytes) during Forth thread emission.`);
            }
            image[currentPackPtr++] = (val >> 8) & 0xFF;
            image[currentPackPtr++] = val & 0xFF;
        };

        let prevNfa = 0x0000;
        const allColonDefs = [...fallbackColonDefs, ...colonDefs];
        for (const def of allColonDefs) {
            if (def.bodyTokens.some(t => t.type === 'word' && t.name === '<BUILDS')) {
                compilationLog.push(`[INFO] Defining-word template '${def.name}' (<BUILDS ... ;ASM) handled as compile-time directive`);
                continue;
            }
            if (wordTokens[def.name] !== undefined) {
                compilationLog.push(`[WARN] Duplicate colon definition ':${def.name}' overwrites previous word`);
            }
            const isExported = exportedDictSet.has(def.name);
            const estSize = (isExported ? def.name.length + 10 : 0) + def.bodyTokens.length * 6 + 64;
            if (currentPackPtr < 0x4800 && (currentPackPtr >= 0x4000 || currentPackPtr + estSize >= 0x4000)) {
                currentPackPtr = 0x4800;
            }
            let nfaAddr = 0;
            if (isExported) {
                if (currentPackPtr & 1) image[currentPackPtr++] = 0x00;
                nfaAddr = currentPackPtr;
                const nameStr = def.name;
                const len = Math.min(nameStr.length, 31);
                image[currentPackPtr++] = 0x80 | len;
                for (let c = 0; c < len; c++) {
                    let ch = nameStr.charCodeAt(c) & 0x7F;
                    if (c === len - 1) ch |= 0x80;
                    image[currentPackPtr++] = ch;
                }
                if (currentPackPtr & 1) image[currentPackPtr++] = 0x00;
                emitWord16(prevNfa);
                prevNfa = nfaAddr;
                emitWord16(docolAddr);
            }

            if (currentPackPtr & 1) {
                image[currentPackPtr++] = 0x00;
            }
            const threadAddr = currentPackPtr;
            wordTokens[def.name] = threadAddr;
            wordThreadAddrs[def.name] = threadAddr;

            const controlStack = [];
            for (const tok of def.bodyTokens) {
                if (tok.type === 'string') {
                    emitWord16(primitiveMap["(.\")"]);
                    const strBytes = tok.value;
                    const len = Math.min(strBytes.length, 255);
                    image[currentPackPtr++] = len;
                    for (let c = 0; c < len; c++) {
                        const ch = strBytes.charCodeAt(c);
                        image[currentPackPtr++] = (ch === 0xA3 ? 0x24 : (ch & 0x7F));
                    }
                    if (currentPackPtr & 1) {
                        image[currentPackPtr++] = 0x00;
                    }
                } else if (tok.type === 'push_string') {
                    emitWord16(primitiveMap["(,\")"]);
                    const strBytes = tok.value;
                    const len = Math.min(strBytes.length, 255);
                    image[currentPackPtr++] = len;
                    for (let c = 0; c < len; c++) {
                        const ch = strBytes.charCodeAt(c);
                        image[currentPackPtr++] = (ch === 0xA3 ? 0x24 : (ch & 0x7F));
                    }
                    if (currentPackPtr & 1) {
                        image[currentPackPtr++] = 0x00;
                    }
                } else if (tok.type === 'lit') {
                    emitWord16(primitiveMap["(LIT)"]);
                    emitWord16(tok.value & 0xFFFF);
                } else if (tok.type === 'word') {
                    const wName = tok.name;
                    if (wName === 'BEGIN') {
                        controlStack.push({ type: 'BEGIN', targetAddr: currentPackPtr });
                    } else if (wName === 'AGAIN') {
                        const beginItem = controlStack.pop();
                        if (!beginItem || beginItem.type !== 'BEGIN') {
                            throw new Error(`Unmatched 'AGAIN' without 'BEGIN' in : ${def.name}`);
                        }
                        emitWord16(primitiveMap["(BRANCH)"]);
                        emitWord16(beginItem.targetAddr);
                    } else if (wName === 'UNTIL') {
                        const beginItem = controlStack.pop();
                        if (!beginItem || beginItem.type !== 'BEGIN') {
                            throw new Error(`Unmatched 'UNTIL' without 'BEGIN' in : ${def.name}`);
                        }
                        emitWord16(primitiveMap["(0BRANCH)"]);
                        emitWord16(beginItem.targetAddr);
                    } else if (wName === 'IF') {
                        emitWord16(primitiveMap["(0BRANCH)"]);
                        const patchPackPtr = currentPackPtr;
                        emitWord16(0x0000);
                        controlStack.push({ type: 'IF', patchPackPtr });
                    } else if (wName === 'ELSE') {
                        const ifItem = controlStack.pop();
                        if (!ifItem || ifItem.type !== 'IF') {
                            throw new Error(`Unmatched 'ELSE' without 'IF' in : ${def.name}`);
                        }
                        emitWord16(primitiveMap["(BRANCH)"]);
                        const elsePatchPackPtr = currentPackPtr;
                        emitWord16(0x0000);
                        image[ifItem.patchPackPtr] = (currentPackPtr >> 8) & 0xFF;
                        image[ifItem.patchPackPtr + 1] = currentPackPtr & 0xFF;
                        controlStack.push({ type: 'ELSE', patchPackPtr: elsePatchPackPtr });
                    } else if (wName === 'THEN') {
                        const prevItem = controlStack.pop();
                        if (!prevItem || (prevItem.type !== 'IF' && prevItem.type !== 'ELSE')) {
                            throw new Error(`Unmatched 'THEN' without 'IF'/'ELSE' in : ${def.name}`);
                        }
                        image[prevItem.patchPackPtr] = (currentPackPtr >> 8) & 0xFF;
                        image[prevItem.patchPackPtr + 1] = currentPackPtr & 0xFF;
                    } else if (wName === 'WHILE') {
                        const topItem = controlStack[controlStack.length - 1];
                        if (!topItem || topItem.type !== 'BEGIN') {
                            throw new Error(`Unmatched 'WHILE' without 'BEGIN' in : ${def.name}`);
                        }
                        emitWord16(primitiveMap["(0BRANCH)"]);
                        const whilePatchPackPtr = currentPackPtr;
                        emitWord16(0x0000);
                        controlStack.push({ type: 'WHILE', patchPackPtr: whilePatchPackPtr });
                    } else if (wName === 'REPEAT') {
                        const whileItem = controlStack.pop();
                        const beginItem = controlStack.pop();
                        if (!whileItem || whileItem.type !== 'WHILE' || !beginItem || beginItem.type !== 'BEGIN') {
                            throw new Error(`Unmatched 'REPEAT' without 'BEGIN ... WHILE' in : ${def.name}`);
                        }
                        emitWord16(primitiveMap["(BRANCH)"]);
                        emitWord16(beginItem.targetAddr);
                        image[whileItem.patchPackPtr] = (currentPackPtr >> 8) & 0xFF;
                        image[whileItem.patchPackPtr + 1] = currentPackPtr & 0xFF;
                    } else if (wName === 'DO') {
                        emitWord16(primitiveMap["(DO)"]);
                        controlStack.push({ type: 'DO', targetAddr: currentPackPtr });
                    } else if (wName === 'LOOP') {
                        const doItem = controlStack.pop();
                        if (!doItem || doItem.type !== 'DO') {
                            throw new Error(`Unmatched 'LOOP' without 'DO' in : ${def.name}`);
                        }
                        emitWord16(primitiveMap["(LOOP)"]);
                        emitWord16(doItem.targetAddr);
                    } else if (wName === '+LOOP') {
                        const doItem = controlStack.pop();
                        if (!doItem || doItem.type !== 'DO') {
                            throw new Error(`Unmatched '+LOOP' without 'DO' in : ${def.name}`);
                        }
                        emitWord16(primitiveMap["(+LOOP)"]);
                        emitWord16(doItem.targetAddr);
                    } else if (variables[wName] !== undefined) {
                        emitWord16(primitiveMap["(LIT)"]);
                        emitWord16(variables[wName]);
                    } else if (doubleConstants[wName] !== undefined) {
                        emitWord16(primitiveMap["(LIT)"]);
                        emitWord16(doubleConstants[wName][0] & 0xFFFF);
                        emitWord16(primitiveMap["(LIT)"]);
                        emitWord16(doubleConstants[wName][1] & 0xFFFF);
                    } else if (constants[wName] !== undefined) {
                        emitWord16(primitiveMap["(LIT)"]);
                        emitWord16(constants[wName] & 0xFFFF);
                    } else if (sectionLookup[wName] !== undefined) {
                        emitWord16(primitiveMap["(LIT)"]);
                        sectionForthPatches.push({ packPtr: currentPackPtr, name: sectionLookup[wName].name, isPage: sectionLookup[wName].isPage });
                        emitWord16(0x0000);
                    } else {
                        if (wName === '."' || wName === ',"') {
                            throw new Error(`Syntax Error: Unterminated string literal '${wName}' — expected terminating '"' delimiter`);
                        }
                        let tokenAddr = primitiveMap[wName] || wordTokens[wName];
                        if (!tokenAddr) {
                            throw new Error(`Compile Error: Unknown or forward-referenced word '${wName}'`);
                        }
                        emitWord16(tokenAddr);
                    }
                }
            }
            if (controlStack.length > 0) {
                throw new Error(`Unclosed control structure (${controlStack[controlStack.length - 1].type}) at ';' in : ${def.name}`);
            }
            emitWord16(exitAddr);
        }

        if (colonDefs.length === 0) {
            wordThreadAddrs["RUN"] = 0x0500;
            wordThreadAddrs["APP-RUN"] = 0x0500;
            emitWord16(primitiveMap["CLS"]);
            if (controlStack.length > 0) {
                throw new Error(`Unclosed control structure (${controlStack[controlStack.length - 1].type}) at ';' in : ${def.name}`);
            }
            emitWord16(exitAddr);
        }

        for (const expName of exportedDictSet) {
            if (!colonDefs.some(d => d.name === expName) && primitiveMap[expName]) {
                if (currentPackPtr & 1) image[currentPackPtr++] = 0x00;
                const nfaAddr = currentPackPtr;
                const len = Math.min(expName.length, 31);
                image[currentPackPtr++] = 0x80 | len;
                for (let c = 0; c < len; c++) {
                    let ch = expName.charCodeAt(c) & 0x7F;
                    if (c === len - 1) ch |= 0x80;
                    image[currentPackPtr++] = ch;
                }
                if (currentPackPtr & 1) image[currentPackPtr++] = 0x00;
                emitWord16(prevNfa);
                prevNfa = nfaAddr;
                emitWord16(primitiveMap[expName]);
            }
        }
        writeRAMBytes(dictHeadAddr, [(prevNfa >> 8) & 0xFF, prevNfa & 0xFF]);
        if (prevNfa > 0) {
            compilationLog.push(`Dictionary header chain constructed. LATEST head at pack address $${prevNfa.toString(16).toUpperCase()} (stored at RAM $${dictHeadAddr.toString(16).toUpperCase()}).`);
        }

        // Allocate aligned SECTION: regions after the Forth dictionary and backpatch references
        const sections = {};
        const resolvedSectionSymbols = {};
        for (const sec of declaredSections) {
            currentPackPtr = (currentPackPtr + sec.align - 1) & ~(sec.align - 1);
            if (currentPackPtr < 0x4800 && (currentPackPtr >= 0x4000 || currentPackPtr + sec.size >= 0x4000)) {
                currentPackPtr = 0x4800;
            }
            const offset = currentPackPtr;
            if (offset + sec.size > capacity) {
                throw new Error(`Pack capacity exceeded: section ${sec.name} requires $${(offset + sec.size).toString(16).toUpperCase()}, capacity is ${capacity} bytes.`);
            }
            const page = (offset >> 8) & 0xFF;
            sections[sec.name] = { offset, page, size: sec.size, align: sec.align };
            resolvedSectionSymbols[sec.name] = offset;
            resolvedSectionSymbols[sec.name + '_PAGE'] = page;
            currentPackPtr += sec.size;
            compilationLog.push(`Allocated aligned section ${sec.name} at Pack $${offset.toString(16).toUpperCase().padStart(4, '0')}..$${(currentPackPtr - 1).toString(16).toUpperCase().padStart(4, '0')} (${sec.size}B, align ${sec.align}B).`);
        }
        for (const p of sectionForthPatches) {
            const sec = sections[p.name];
            const val = p.isPage ? sec.page : sec.offset;
            image[p.packPtr] = (val >> 8) & 0xFF;
            image[p.packPtr + 1] = val & 0xFF;
        }
        if (declaredSections.length > 0 && passRes.asmEmitRecords) {
            for (const rec of passRes.asmEmitRecords) {
                const rawBytes = assemble6301(rec.block.code, resolvedSectionSymbols);
                const finalBytes = rec.endsWithJump ? rawBytes : [...rawBytes, 0x7E, 0x42, 0x25];
                if (finalBytes.length !== rec.len) {
                    throw new Error(`Section backpatch length mismatch in ${rec.block.name}: ${finalBytes.length} != ${rec.len}`);
                }
                writeRAMBytes(rec.ramAddr, finalBytes);
            }
        }

        const fallbackThreadAddr = wordThreadAddrs["__MAIN__"] ||
            (colonDefs.length > 0 ? wordThreadAddrs[colonDefs[colonDefs.length - 1].name] : 0x0500);

        // Check for user-defined ON-SLEEP hook
        const sleepHookName = ["ON-SLEEP", "ON-STANDBY", "SLEEP-HOOK"].find(n => wordThreadAddrs[n]);
        if (sleepHookName) {
            const hookAddr = wordThreadAddrs[sleepHookName];
            writeRAMBytes(onSleepVectorAddr, [(hookAddr >> 8) & 0xFF, hookAddr & 0xFF]);
            compilationLog.push(`Auto-bound ${sleepHookName} hook vector ($4348) to Forth thread at $${hookAddr.toString(16).toUpperCase()}.`);
        } else {
            writeRAMBytes(onSleepVectorAddr, [0x00, 0x00]);
            compilationLog.push(`No custom ON-SLEEP hook defined; default safe resume handler active at $${standbyHandlerAddr.toString(16).toUpperCase()}.`);
        }

        const menuCount = Math.min(menuList.length, 7);
        const maxMenuIndex = 2 + menuCount;

        // Write Menu Item Runners in RAM for Forth word targets (supports up to 7 items):
        for (let i = 0; i < menuCount; i++) {
            const runnerAddr = menuRunnerAddrs[i];
            if (runnerAddr === null) continue;
            const targetName = menuList[i].target.toUpperCase();
            const threadAddr = wordThreadAddrs[targetName] || fallbackThreadAddr;
            writeRAMBytes(runnerAddr, [
                0x7F, 0x00, 0x40,                               // CLR $0040 (clear keyboard break)
                0xCE, (threadAddr >> 8) & 0xFF, threadAddr & 0xFF, // LDX #threadAddr
                0xDF, 0xDD,                                       // STX $DD
                0xBD, 0x41, 0xFD,                                 // JSR $41FD (INIT_RUN)
                0x7E, 0xF8, 0x51                                  // JMP $F851 (re-enter menu dispatcher preserving active item!)
            ]);
        }

        // ====================================================================
        // 4. ASSEMBLE 199-BYTE BOOTLOADER STUB AT CARTRIDGE $0001..$00C7
        // ====================================================================
        const bootloader = new Uint8Array(199);
        bootloader.fill(0x01); // Fill with NOPs

        const bootCode = [];
        if (bootPolicy === 'STRICT') {
            bootCode.push(
                0x86, 0x01,             // $4006: LDAA #$01
                0x91, 0x49,             // $4008: CMPA $49 (Has a bootable pack already booted?)
                0x26, 0x04,             // $400A: BNE +4 (If not resident, continue)
                0x71, 0xFE, 0x71,       // $400C: AIM #$FE, $71 (Suppress Slot 2 $03 boot probe on subsequent ON/CLEAR)
                0x39,                   // $400F: RTS (First-pack-wins idempotency guard)
                0x97, 0x49              // $4010: STAA $49 (Claim residency: INIT_FLAG = 1)
            );
        } else if (bootPolicy === 'COOPERATIVE') {
            bootCode.push(
                0x86, 0x01,             // $4006: LDAA #$01
                0x91, 0x49,             // $4008: CMPA $49 (Has a bootable pack already booted?)
                0x26, 0x01,             // $400A: BNE +1 (If not resident, continue)
                0x39,                   // $400C: RTS (Classic Tier 2 cooperative guard)
                0x97, 0x49              // $400D: STAA $49 (Claim residency: INIT_FLAG = 1)
            );
        } else { // FORCE
            bootCode.push(
                0x7F, 0x00, 0x70,       // $4006: CLR $0070 (Disarm any prior pack's RAM hooks before takeover)
                0x86, 0x01,             // $4009: LDAA #$01
                0x97, 0x49              // $400B: STAA $49 (Claim residency: INIT_FLAG = 1)
            );
        }
        bootCode.push(
            0x86, maxMenuIndex,     // LDAA #maxMenuIndex (supports up to 9 for 7 custom menu entries!)
            0x97, 0xB6              // STAA $B6 (Menu upper bound)
        );

        // Standby Hook: Hook $47FC with JMP standbyHandlerAddr ($434A) and enable in $0070 Bit 0
        bootCode.push(
            0xCE, 0x47, 0xFC,       // LDX #$47FC
            0x86, 0x7E,             // LDAA #$7E (JMP opcode)
            0xA7, 0x00,             // STAA 0,X ($47FC)
            0xCC, (standbyHandlerAddr >> 8) & 0xFF, standbyHandlerAddr & 0xFF, // LDD #standbyHandlerAddr ($434A)
            0xED, 0x01,             // STD 1,X ($47FD..$47FE)
            0x72, 0x01, 0x70        // OIM #$01, $70 (Enable standby hook bit 0)
        );

        // 1Hz RTC Hook: Hook $47F6 with JMP rtcHandlerAddr ($4370) and enable in $0070 Bit 2
        // Background cartridge presence probe monitors pack removal and restores default menu resources.
        bootCode.push(
            0xCE, 0x47, 0xF6,       // LDX #$47F6
            0x86, 0x7E,             // LDAA #$7E (JMP opcode)
            0xA7, 0x00,             // STAA 0,X ($47F6 = $7E opcode)
            0xCC, (rtcHandlerAddr >> 8) & 0xFF, rtcHandlerAddr & 0xFF, // LDD #rtcHandlerAddr ($4370)
            0xED, 0x01,             // STD 1,X ($47F7..$47F8)
            0x72, 0x04, 0x70        // OIM #$04, $70 (Enable 1Hz RTC hook bit 2)
        );

        const isRomCalcItem = (item) => {
            const lbl = item.label.trim().toUpperCase().replace(/:$/, "");
            const tgt = item.target.trim().toUpperCase();
            return (
                tgt === "$F977" ||
                tgt === "$FADF" ||
                (lbl === "CALC" && tgt === "CALC" && !wordThreadAddrs["CALC"])
            );
        };

        for (let i = 0; i < menuCount; i++) {
            const item = menuList[i];
            const useRomCalcDesc = isRomCalcItem(item) && (item.flags === null || item.flags === undefined);
            const descAddr = useRomCalcDesc ? 0xF977 : (descBaseAddr + (i * 16));
            const ptrAddr = 0xBD + (i * 2);
            bootCode.push(
                0xCC, (descAddr >> 8) & 0xFF, descAddr & 0xFF, // LDD #descAddr
                0xDD, ptrAddr                                  // STD $ptrAddr
            );
        }

        // Hardware streaming engine loader with 256-byte ripple counter rollover strobe (SPGM_B)
        const streamLen = (primPtr - 0x41FD + 1) & ~1;
        const streamCode = asm([
            0x96, 0x72,             // LDAA $72
            0xB7, 0x00, 0xFA,       // STAA $00FA
            0xCE, (stage2Offset >> 8) & 0xFF, stage2Offset & 0xFF, // LDX #$00C8
            0xDF, 0x54,             // STX $54
            0xBD, 0xFA, 0x98,       // JSR $FA98
            0xCE, (streamLen >> 8) & 0xFF, streamLen & 0xFF,
            0x71, 0xF7, 0x17,       // AIM #$F7, $17
            0xD6, 0x72,             // LDAB $72
            0x53,                   // COMB
            0xD4, 0x17,             // ANDB $17
            0xF7, 0x00, 0x17,       // STAB $17
            0x96, 0x55,             // LDAA $55 (Low byte of stage2Offset = $C8)
            0x97, 0x57,             // STAA $57 (Initialize 8-bit tracking offset)
            0xCC, 0x41, 0xFD,       // LDD #$41FD (RAM destination address)
            'st_loop:',
            0x3C,                   // PSHX
            0x18,                   // XGDX
            0x96, 0x03,             // LDAA $03 (read Datapak data byte)
            0x7C, 0x00, 0x57,       // INC $0057 (advance 8-bit tracking address)
            'BNE', 'st_skip',       // if no rollover past $FF, skip strobe!
            0x71, 0xFB, 0x17,       // AIM #$FB, $17 (strobe SPGM_B low - clock upper ripple counter stage)
            0x72, 0x04, 0x17,       // OIM #$04, $17 (release SPGM_B high)
            'st_skip:',
            0x75, 0x01, 0x17,       // EIM #$01, $17 (toggle SCLK)
            0xA7, 0x00,             // STAA 0,X
            0x08,                   // INX
            0x18,                   // XGDX
            0x38,                   // PULX
            0x09,                   // DEX
            'BNE', 'st_loop',
            0x72, 0x30, 0x17,       // OIM #$30, $17 (deselect Datapak)
            0xCC, (cacheBufferAddr >> 8) & 0xFF, cacheBufferAddr & 0xFF,
            0xDD, 0xE7,             // STD $E7 (Cache buffer pointer)
            0xCC, 0x47, 0x80,       // LDD #$4780
            0xDD, 0xD7,             // STD $D7 (Initialize DSP on cold boot)
            ...(bootPolicy === 'STRICT' ? [0x71, 0xFE, 0x71] : []), // AIM #$FE, $71 (Suppress Slot 2 $03 boot probe)
            0x39                    // RTS
        ]);
        bootCode.push(...streamCode);
        if (bootCode.length > 199) {
            throw new Error(`Bootloader stub overflow: ${bootCode.length} bytes exceeds 199-byte ($0001..$00C7) limit.`);
        }
        bootloader.set(bootCode, 0);

        for (let i = 0; i < menuCount; i++) {
            const item = menuList[i];
            const formattedLabel = this.formatMenuLabel(item.label, item.target);
            const runnerAddr = menuRunnerAddrs[i] !== null ? menuRunnerAddrs[i] : runnerBaseAddr;
            let targetAddr = runnerAddr;
            let flags = 0x0E00;
            let tailBytes = null;

            if (isRomCalcItem(item)) {
                targetAddr = 0xFADF;
                flags = 0xC700;
                tailBytes = [0x72, 0x0F, 0x5E, 0x7E, 0xF5, 0x4D];
            } else if (item.target.startsWith("$") || item.target.startsWith("0X") || !isNaN(parseInt(item.target))) {
                targetAddr = item.target.startsWith("$") ? parseInt(item.target.substring(1), 16) : parseInt(item.target);
                flags = 0x0001;
            }

            if (item.flags !== null && item.flags !== undefined && !isNaN(item.flags)) {
                flags = item.flags & 0xFFFF;
            }

            const desc = this.buildMenuDescriptor(flags, targetAddr, formattedLabel, tailBytes);
            writeRAMBytes(descBaseAddr + (i * 16), desc);
        }

        for (let i = 0; i < bootloader.length; i++) image[1 + i] = bootloader[i];

        const totalUsed = currentPackPtr;
        compilationLog.push(`Compilation successful. Total programmed bytes: ${totalUsed}/${capacity}. Free: ${capacity - totalUsed} bytes.`);

        this.lastWordThreadAddrs = wordThreadAddrs;
        this.lastPrimitiveMap = primitiveMap;

        return {
            binary: image,
            log: compilationLog,
            variables: Object.assign({}, variables),
            sections,
            stats: {
                capacity,
                used: totalUsed,
                free: capacity - totalUsed,
                percentUsed: ((totalUsed / capacity) * 100).toFixed(1),
                pagingMode,
                counterType: isPaged ? 'paged' : 'linear'
            }
        };
    }

    tokenizeForth(source) {
        const tokens = [];
        let base = 10;
        const wordsReservedInHex = new Set([
            'DO', 'IF', 'ELSE', 'THEN', 'BEGIN', 'AGAIN', 'UNTIL', 'WHILE', 'REPEAT',
            'LOOP', '+LOOP', 'LEAVE', 'I', 'J', 'DROP', 'DUP', 'OVER', 'SWAP', 'ROT',
            '2DUP', '2DROP', 'AND', 'OR', 'XOR', 'NOT', 'MOD', '/MOD', 'ABS', 'NEGATE',
            'MINUS', 'MIN', 'MAX', 'KEY', 'KEY?', 'ON-CLEAR?', 'WAIT-CLEAR', 'CLS',
            'LCD-CLEAR', 'LCD-PRINT', 'LCD-AT', 'BEEP', 'TIME@', 'MENU', 'BYE', 'EXIT',
            'EXECUTE', 'VARIABLE', 'CONSTANT', 'DECIMAL', 'HEX', 'CR', 'EMIT', 'SPACE', 'SPACES',
            'CMOVE', 'FILL', 'ERASE', 'BLANKS', 'COUNT', 'TYPE', 'BL', 'TRUE', 'FALSE',
            'U<', 'U>', '2*', '2/', '<>', '0<>'
        ]);
        // Strip FORTH-79 / FIG-FORTH parenthetical comments ( ... ) while preserving ." ... " and ," ... " strings
        const cleaned = source.replace(/([.,]"\s+[^"\r\n]*")|\([\s\S]*?\)/g, (m, str) => str ? str : "");
        const regex = /(MENU:[ \t]+[^\s]+[ \t]+[^\s]+(?:[ \t]+(?:\$[0-9a-fA-F]+|0x[0-9a-fA-F]+|[0-9]+))?|(?:DICT:|EXPORT:|BOOT-POLICY:)[ \t]+[^\n\r]+)|([.,]")\s([^"\r\n]*)"|([^\s]+)/gi;
        let match;
        while ((match = regex.exec(cleaned)) !== null) {
            if (match[1]) {
                continue;
            } else if (match[2] !== undefined) {
                if (match[2] === ',"') {
                    tokens.push({ type: 'push_string', value: match[3] });
                } else {
                    tokens.push({ type: 'string', value: match[3] });
                }
            } else if (match[4]) {
                const val = match[4];
                const upper = val.toUpperCase();
                if (upper === '."' || upper === ',"') {
                    const snippetIdx = match.index;
                    const snippet = cleaned.substring(snippetIdx, Math.min(snippetIdx + 30, cleaned.length)).split(/[\r\n]/)[0].trim();
                    throw new Error(`Syntax Error: Unterminated string literal in '${snippet}' — expected terminating '"' delimiter`);
                }
                if ((upper.startsWith('."') || upper.startsWith(',"')) && upper.length > 2) {
                    throw new Error(`Syntax Error in '${val}': In Forth, '${val.substring(0, 2)}' is a distinct dictionary word that must be followed by a space delimiter. Write '${val.substring(0, 2)} ${val.substring(2)}' instead of '${val}'.`);
                }
                if (val === ':' || val === ';') {
                    tokens.push({ type: 'def', val });
                } else if (upper === 'HEX') {
                    base = 16;
                    tokens.push({ type: 'word', name: 'HEX' });
                } else if (upper === 'DECIMAL') {
                    base = 10;
                    tokens.push({ type: 'word', name: 'DECIMAL' });
                } else if (/^\$[0-9a-fA-F]+$/.test(val)) {
                    tokens.push({ type: 'lit', value: parseInt(val.substring(1), 16) });
                } else if (/^%[01]+$/.test(val)) {
                    tokens.push({ type: 'lit', value: parseInt(val.substring(1), 2) });
                } else if (base === 10 && /^-?\d+$/.test(val)) {
                    tokens.push({ type: 'lit', value: parseInt(val, 10) });
                } else if (base === 16 && !wordsReservedInHex.has(upper) && /^-?[0-9a-fA-F]+$/.test(val)) {
                    tokens.push({ type: 'lit', value: parseInt(val, 16) });
                } else {
                    tokens.push({ type: 'word', name: upper });
                }
            }
        }
        return tokens;
    }

    parseForthWords(src) {
        const tokens = this.tokenizeForth(src);
        const words = [];
        for (const tok of tokens) {
            if (tok.type === 'word') words.push(tok.name);
            else if (tok.type === 'string' || tok.type === 'push_string') words.push(tok.value);
            else if (tok.type === 'lit') words.push(String(tok.value));
        }
        return words;
    }

    parseOptimizeDirectives(source) {
        let mode = null;
        const fallbacks = new Set();
        const commentRegex = /\(([\s\S]*?)\)/g;
        let match;
        while ((match = commentRegex.exec(source)) !== null) {
            const body = match[1];
            const optMatch = body.match(/#OPTIMIZE:\s*(AUTO|RAM|SIZE|NONE)/i);
            if (optMatch) {
                mode = optMatch[1].toUpperCase();
            }
            const fbMatch = body.match(/#COLON-FALLBACK:\s*([^\r\n]+)/i);
            if (fbMatch) {
                const words = fbMatch[1].trim().split(/[\s,]+/);
                for (const w of words) {
                    if (w.length > 0 && !w.startsWith('#')) {
                        fallbacks.add(w.toUpperCase());
                    }
                }
            }
        }
        return { mode, fallbacks: Array.from(fallbacks) };
    }

    parseDictDeclarations(source) {
        const dictWords = [];
        const cleaned = source.replace(/([.,]"\s+[^"\r\n]*")|\([\s\S]*?\)/g, (m, str) => str ? str : "");
        const lines = cleaned.split("\n");
        for (let line of lines) {
            line = line.trim();
            const m = line.match(/^(?:DICT:|EXPORT:)\s+(.+)/i);
            if (m) {
                const words = m[1].trim().split(/\s+/);
                for (const w of words) {
                    if (w.length > 0 && !w.startsWith('(')) {
                        dictWords.push(w.toUpperCase());
                    }
                }
            }
        }
        return dictWords;
    }

    parseMenuDeclarations(source) {
        const menus = [];
        const cleaned = source.replace(/([.,]"\s+[^"\r\n]*")|\([\s\S]*?\)/g, (m, str) => str ? str : "");
        const lines = cleaned.split("\n");
        for (let line of lines) {
            line = line.trim();
            const m = line.match(/^MENU:\s+([^\s]+)\s+([^\s]+)(?:\s+(\$[0-9a-fA-F]+|0x[0-9a-fA-F]+|\d+))?/i);
            if (m) {
                let flags = null;
                if (m[3]) {
                    const fStr = m[3].trim();
                    flags = fStr.startsWith("$")
                        ? parseInt(fStr.substring(1), 16)
                        : fStr.toLowerCase().startsWith("0x")
                            ? parseInt(fStr.substring(2), 16)
                            : parseInt(fStr, 10);
                }
                menus.push({ label: m[1], target: m[2], flags });
            }
        }
        return menus;
    }

    formatMenuLabel(rawLabel, target) {
        let label = rawLabel.trim().toUpperCase();
        const tgt = (target || "").trim().toUpperCase();
        const isRomVector = tgt.startsWith("$") || !isNaN(parseInt(tgt));
        const isRomCalc = tgt === "$F977" || tgt === "$FADF";

        if (isRomCalc) {
            return " CALC:";
        }
        if (!isRomVector && !label.endsWith(":")) {
            label += ":";
        }
        if (label.length > 6) {
            label = label.endsWith(":") ? label.substring(0, 5) + ":" : label.substring(0, 6);
        }
        if (label.length === 6) return label;
        if (label === "OFF") return "   OFF";
        if (label.endsWith(":")) {
            return " ".repeat(6 - label.length) + label;
        }

        const padTotal = 6 - label.length;
        const padLeft = Math.floor(padTotal / 2);
        const padRight = padTotal - padLeft;
        return " ".repeat(padLeft) + label + " ".repeat(padRight);
    }

    extractWordStrings(source) {
        const wordStrings = {};
        const regex = /:\s+([^\s]+)[^;]*?[.,]"\s+([^"]+)"[^;]*?;/g;
        let match;
        while ((match = regex.exec(source)) !== null) {
            wordStrings[match[1].toUpperCase()] = match[2];
        }
        return wordStrings;
    }

    extractForthStrings(src) {
        const strings = [];
        const regex = /[.,]"\s+([^"]+)"/g;
        let match;
        while ((match = regex.exec(src)) !== null) {
            strings.push(match[1]);
        }
        return strings;
    }

    buildMenuDescriptor(flags, exeTarget, label, tailBytes = null) {
        const desc = new Uint8Array(16);
        desc[0] = (flags >> 8) & 0xFF;
        desc[1] = flags & 0xFF;
        desc[2] = (exeTarget >> 8) & 0xFF;
        desc[3] = exeTarget & 0xFF;
        const paddedLabel = label.padEnd(6, " ").substring(0, 6);
        for (let i = 0; i < 6; i++) {
            desc[4 + i] = paddedLabel.charCodeAt(i);
        }
        if (Array.isArray(tailBytes) && tailBytes.length > 0) {
            for (let i = 0; i < tailBytes.length && (10 + i) < 16; i++) {
                desc[10 + i] = tailBytes[i] & 0xFF;
            }
        } else {
            desc[10] = 0x39; // RTS (clean return on menu cycling)
        }
        return desc;
    }

    /**
     * Maps a logical Datapak byte array (8KB, 16KB, 32KB, or 64KB) to the physical EPROM address layout
     * based on the official Psion hardware ripple counter wiring and non-sequential data bus line wiring.
     * Supports:
     * - 8KB Datapaks: Single CD4040 12-stage ripple counter to 2764 EPROM (A0..A12), sequential data lines (D0..D7 -> Q0..Q7)
     * - 16KB Datapaks: Dual CD4024 7-stage ripple counters to 27128 EPROM (A0..A13), sequential data lines (D0..D7 -> Q0..Q7)
     * - 32KB Datapaks (Paged or Linear): Dual CD4024 7-stage ripple counters to 27256 EPROM (A0..A14), non-sequential data lines (D0..D7 -> Q0..Q7 permuted)
     * - 64KB Paged Datapaks: CD4024 (A0..A7) + CD4040 (A8..A15) to 27512 EPROM, non-sequential data lines
     * - 64KB Linear Datapaks: Cascaded ripple counter extended mapping to 27512 EPROM, non-sequential data lines
     */
    mapLogicalToDatapak(logicalBytes, capacity = 16384, pagingMode = 'paged') {
        const cap = capacity || logicalBytes.length;
        if (cap === 65536 || logicalBytes.length === 65536) {
            const mapped = new Uint8Array(65536);
            mapped.fill(0xFF);
            const isPaged = pagingMode !== 'linear';
            for (let L = 0; L < logicalBytes.length && L < 65536; L++) {
                const P = isPaged ? this.mapLogicalToPhysical64kPaged(L) : this.mapLogicalToPhysical64kLinear(L);
                mapped[P] = this.mapDataBitsLogicalToPhysical32k(logicalBytes[L]);
            }
            return mapped;
        }
        if (cap === 32768 || logicalBytes.length === 32768) {
            const mapped = new Uint8Array(32768);
            mapped.fill(0xFF);
            for (let L = 0; L < logicalBytes.length && L < 32768; L++) {
                const P = this.mapLogicalToPhysical32k(L);
                mapped[P] = this.mapDataBitsLogicalToPhysical32k(logicalBytes[L]);
            }
            return mapped;
        }
        if (cap === 8192 || logicalBytes.length === 8192) {
            const mapped = new Uint8Array(8192);
            mapped.fill(0xFF);
            for (let L = 0; L < logicalBytes.length && L < 8192; L++) {
                const P = this.mapLogicalToPhysical8k(L);
                mapped[P] = logicalBytes[L];
            }
            return mapped;
        }
        if (cap !== 16384 && logicalBytes.length !== 16384) {
            return new Uint8Array(logicalBytes);
        }
        const mapped = new Uint8Array(16384);
        mapped.fill(0xFF);
        for (let L = 0; L < logicalBytes.length && L < 16384; L++) {
            const P = this.mapLogicalToPhysical16k(L);
            mapped[P] = logicalBytes[L];
        }
        return mapped;
    }

    /**
     * Inverse mapping: converts an EPROM physical dump (8KB, 16KB, 32KB, or 64KB) back to logical Datapak byte order.
     */
    mapDatapakToLogical(physicalBytes, capacity = 16384, pagingMode = 'paged') {
        const cap = capacity || physicalBytes.length;
        if (cap === 65536 || physicalBytes.length === 65536) {
            const logical = new Uint8Array(65536);
            logical.fill(0xFF);
            const isPaged = pagingMode !== 'linear';
            for (let P = 0; P < physicalBytes.length && P < 65536; P++) {
                const L = isPaged ? this.mapPhysicalToLogical64kPaged(P) : this.mapPhysicalToLogical64kLinear(P);
                logical[L] = this.mapDataBitsPhysicalToLogical32k(physicalBytes[P]);
            }
            return logical;
        }
        if (cap === 32768 || physicalBytes.length === 32768) {
            const logical = new Uint8Array(32768);
            logical.fill(0xFF);
            for (let P = 0; P < physicalBytes.length && P < 32768; P++) {
                const L = this.mapPhysicalToLogical32k(P);
                logical[L] = this.mapDataBitsPhysicalToLogical32k(physicalBytes[P]);
            }
            return logical;
        }
        if (cap === 8192 || physicalBytes.length === 8192) {
            const logical = new Uint8Array(8192);
            logical.fill(0xFF);
            for (let P = 0; P < physicalBytes.length && P < 8192; P++) {
                const L = this.mapPhysicalToLogical8k(P);
                logical[L] = physicalBytes[P];
            }
            return logical;
        }
        if (cap !== 16384 && physicalBytes.length !== 16384) {
            return new Uint8Array(physicalBytes);
        }
        const logical = new Uint8Array(16384);
        logical.fill(0xFF);
        for (let P = 0; P < physicalBytes.length && P < 16384; P++) {
            const L = this.mapPhysicalToLogical16k(P);
            logical[L] = physicalBytes[P];
        }
        return logical;
    }

    /**
     * 8KB Organiser I Datapak (single 4040 12-stage ripple counter to 2764 EPROM):
     * Permutes logical address bits L0..L12 to physical address pins A0..A12.
     * Wiring:
     * A0  <- SCLK (L0)
     * A1  <- Q12  (L12)
     * A2  <- Q6   (L6)
     * A3  <- Q5   (L5)
     * A4  <- Q7   (L7)
     * A5  <- Q4   (L4)
     * A6  <- Q3   (L3)
     * A7  <- Q2   (L2)
     * A8  <- Q9   (L9)
     * A9  <- Q8   (L8)
     * A10 <- Q11  (L11)
     * A11 <- Q10  (L10)
     * A12 <- Q1   (L1)
     */
    mapLogicalToPhysical8k(L) {
        const l0 = (L >> 0) & 1;
        const l1 = (L >> 1) & 1;
        const l2 = (L >> 2) & 1;
        const l3 = (L >> 3) & 1;
        const l4 = (L >> 4) & 1;
        const l5 = (L >> 5) & 1;
        const l6 = (L >> 6) & 1;
        const l7 = (L >> 7) & 1;
        const l8 = (L >> 8) & 1;
        const l9 = (L >> 9) & 1;
        const l10 = (L >> 10) & 1;
        const l11 = (L >> 11) & 1;
        const l12 = (L >> 12) & 1;

        return (l0 << 0) |  // A0  <- SCLK
            (l12 << 1) |  // A1  <- Q12
            (l6 << 2) |  // A2  <- Q6
            (l5 << 3) |  // A3  <- Q5
            (l7 << 4) |  // A4  <- Q7
            (l4 << 5) |  // A5  <- Q4
            (l3 << 6) |  // A6  <- Q3
            (l2 << 7) |  // A7  <- Q2
            (l9 << 8) |  // A8  <- Q9
            (l8 << 9) |  // A9  <- Q8
            (l11 << 10) |  // A10 <- Q11
            (l10 << 11) |  // A11 <- Q10
            (l1 << 12);   // A12 <- Q1
    }

    /**
     * Inverse mapping for 8KB Datapaks:
     * Restores logical address L0..L12 from physical EPROM address pins A0..A12.
     */
    mapPhysicalToLogical8k(P) {
        const a0 = (P >> 0) & 1;
        const a1 = (P >> 1) & 1;
        const a2 = (P >> 2) & 1;
        const a3 = (P >> 3) & 1;
        const a4 = (P >> 4) & 1;
        const a5 = (P >> 5) & 1;
        const a6 = (P >> 6) & 1;
        const a7 = (P >> 7) & 1;
        const a8 = (P >> 8) & 1;
        const a9 = (P >> 9) & 1;
        const a10 = (P >> 10) & 1;
        const a11 = (P >> 11) & 1;
        const a12 = (P >> 12) & 1;

        const l0 = a0;
        const l1 = a12;
        const l2 = a7;
        const l3 = a6;
        const l4 = a5;
        const l5 = a3;
        const l6 = a2;
        const l7 = a4;
        const l8 = a9;
        const l9 = a8;
        const l10 = a11;
        const l11 = a10;
        const l12 = a1;

        return (l0 << 0) |
            (l1 << 1) |
            (l2 << 2) |
            (l3 << 3) |
            (l4 << 4) |
            (l5 << 5) |
            (l6 << 6) |
            (l7 << 7) |
            (l8 << 8) |
            (l9 << 9) |
            (l10 << 10) |
            (l11 << 11) |
            (l12 << 12);
    }

    /**
     * 16KB Organiser I Datapak (dual 4024 ripple counters to 27128 EPROM):
     * Permutes logical address bits L0..L13 to physical address pins A0..A13.
     */
    mapLogicalToPhysical16k(L) {
        const l0 = (L >> 0) & 1;
        const l1 = (L >> 1) & 1;
        const l2 = (L >> 2) & 1;
        const l3 = (L >> 3) & 1;
        const l4 = (L >> 4) & 1;
        const l5 = (L >> 5) & 1;
        const l6 = (L >> 6) & 1;
        const l7 = (L >> 7) & 1;
        const l8 = (L >> 8) & 1;
        const l9 = (L >> 9) & 1;
        const l10 = (L >> 10) & 1;
        const l11 = (L >> 11) & 1;
        const l12 = (L >> 12) & 1;
        const l13 = (L >> 13) & 1;

        return (l0 << 0) |  // A0  <- SCLK
            (l6 << 1) |  // A1  <- Low Q6
            (l5 << 2) |  // A2  <- Low Q5
            (l4 << 3) |  // A3  <- Low Q4
            (l1 << 4) |  // A4  <- Low Q1
            (l2 << 5) |  // A5  <- Low Q2
            (l3 << 6) |  // A6  <- Low Q3
            (l7 << 7) |  // A7  <- Low Q7
            (l10 << 8) |  // A8  <- High Q3
            (l9 << 9) |  // A9  <- High Q2
            (l12 << 10) |  // A10 <- High Q5
            (l8 << 11) |  // A11 <- High Q1
            (l11 << 12) |  // A12 <- High Q4
            (l13 << 13);   // A13 <- High Q6
    }

    /**
     * Inverse mapping for 16KB Datapaks:
     * Restores logical address L0..L13 from physical EPROM address pins A0..A13.
     */
    mapPhysicalToLogical16k(P) {
        const a0 = (P >> 0) & 1;
        const a1 = (P >> 1) & 1;
        const a2 = (P >> 2) & 1;
        const a3 = (P >> 3) & 1;
        const a4 = (P >> 4) & 1;
        const a5 = (P >> 5) & 1;
        const a6 = (P >> 6) & 1;
        const a7 = (P >> 7) & 1;
        const a8 = (P >> 8) & 1;
        const a9 = (P >> 9) & 1;
        const a10 = (P >> 10) & 1;
        const a11 = (P >> 11) & 1;
        const a12 = (P >> 12) & 1;
        const a13 = (P >> 13) & 1;

        const l0 = a0;
        const l1 = a4;
        const l2 = a5;
        const l3 = a6;
        const l4 = a3;
        const l5 = a2;
        const l6 = a1;
        const l7 = a7;
        const l8 = a11;
        const l9 = a9;
        const l10 = a8;
        const l11 = a12;
        const l12 = a10;
        const l13 = a13;

        return (l0 << 0) |
            (l1 << 1) |
            (l2 << 2) |
            (l3 << 3) |
            (l4 << 4) |
            (l5 << 5) |
            (l6 << 6) |
            (l7 << 7) |
            (l8 << 8) |
            (l9 << 9) |
            (l10 << 10) |
            (l11 << 11) |
            (l12 << 12) |
            (l13 << 13);
    }

    /**
     * 32KB Organiser I Datapak (dual 4024 ripple counters to 27256 EPROM):
     * Permutes logical address bits L0..L14 to physical address pins A0..A14.
     * Wiring:
     * Lower 4024:
     * A0  <- SCLK (L0)
     * A1  <- Low Q3 (L3)
     * A2  <- Low Q2 (L2)
     * A3  <- Low Q1 (L1)
     * A4  <- Low Q4 (L4)
     * A5  <- Low Q5 (L5)
     * A6  <- Low Q6 (L6)
     * A7  <- Low Q7 (L7)
     * Upper 4024:
     * A8  <- High Q4 (L11)
     * A9  <- High Q2 (L9)
     * A10 <- High Q5 (L12)
     * A11 <- High Q3 (L10)
     * A12 <- High Q1 (L8)
     * A13 <- High Q6 (L13)
     * A14 <- High Q7 (L14)
     */
    mapLogicalToPhysical32k(L) {
        const l0 = (L >> 0) & 1;
        const l1 = (L >> 1) & 1;
        const l2 = (L >> 2) & 1;
        const l3 = (L >> 3) & 1;
        const l4 = (L >> 4) & 1;
        const l5 = (L >> 5) & 1;
        const l6 = (L >> 6) & 1;
        const l7 = (L >> 7) & 1;
        const l8 = (L >> 8) & 1;
        const l9 = (L >> 9) & 1;
        const l10 = (L >> 10) & 1;
        const l11 = (L >> 11) & 1;
        const l12 = (L >> 12) & 1;
        const l13 = (L >> 13) & 1;
        const l14 = (L >> 14) & 1;

        return (l0 << 0) |  // A0  <- SCLK
            (l3 << 1) |  // A1  <- Low Q3
            (l2 << 2) |  // A2  <- Low Q2
            (l1 << 3) |  // A3  <- Low Q1
            (l4 << 4) |  // A4  <- Low Q4
            (l5 << 5) |  // A5  <- Low Q5
            (l6 << 6) |  // A6  <- Low Q6
            (l7 << 7) |  // A7  <- Low Q7
            (l11 << 8) |  // A8  <- High Q4
            (l9 << 9) |  // A9  <- High Q2
            (l12 << 10) |  // A10 <- High Q5
            (l10 << 11) |  // A11 <- High Q3
            (l8 << 12) |  // A12 <- High Q1
            (l13 << 13) |  // A13 <- High Q6
            (l14 << 14);   // A14 <- High Q7
    }

    /**
     * Inverse mapping for 32KB Datapaks:
     * Restores logical address L0..L14 from physical EPROM address pins A0..A14.
     */
    mapPhysicalToLogical32k(P) {
        const a0 = (P >> 0) & 1;
        const a1 = (P >> 1) & 1;
        const a2 = (P >> 2) & 1;
        const a3 = (P >> 3) & 1;
        const a4 = (P >> 4) & 1;
        const a5 = (P >> 5) & 1;
        const a6 = (P >> 6) & 1;
        const a7 = (P >> 7) & 1;
        const a8 = (P >> 8) & 1;
        const a9 = (P >> 9) & 1;
        const a10 = (P >> 10) & 1;
        const a11 = (P >> 11) & 1;
        const a12 = (P >> 12) & 1;
        const a13 = (P >> 13) & 1;
        const a14 = (P >> 14) & 1;

        const l0 = a0;
        const l1 = a3;
        const l2 = a2;
        const l3 = a1;
        const l4 = a4;
        const l5 = a5;
        const l6 = a6;
        const l7 = a7;
        const l8 = a12;
        const l9 = a9;
        const l10 = a11;
        const l11 = a8;
        const l12 = a10;
        const l13 = a13;
        const l14 = a14;

        return (l0 << 0) |
            (l1 << 1) |
            (l2 << 2) |
            (l3 << 3) |
            (l4 << 4) |
            (l5 << 5) |
            (l6 << 6) |
            (l7 << 7) |
            (l8 << 8) |
            (l9 << 9) |
            (l10 << 10) |
            (l11 << 11) |
            (l12 << 12) |
            (l13 << 13) |
            (l14 << 14);
    }

    /**
     * 64KB Official Psion Page-Counted Datapak (CD4024 + CD4040 to 27512 EPROM):
     * Lower Counter (CD4024, clocked by SCLK):
     * A0  <- SCLK & 4024 CLK (L0)
     * A1  <- 4024 Q3 (L3)
     * A2  <- 4024 Q2 (L2)
     * A3  <- 4024 Q1 (L1)
     * A4  <- 4024 Q4 (L4)
     * A5  <- 4024 Q6 (L6)
     * A6  <- 4024 Q7 (L7)
     * A7  <- 4024 Q5 (L5)
     *
     * Upper Counter (CD4040, clocked by SPGM_B falling edge):
     * A8  <- 4040 Q4 (L11)
     * A9  <- 4040 Q6 (L13)
     * A10 <- 4040 Q3 (L10)
     * A11 <- 4040 Q2 (L9)
     * A12 <- 4040 Q1 (L8)
     * A13 <- 4040 Q7 (L14)
     * A14 <- 4040 Q5 (L12)
     * A15 <- 4040 Q8 (L15)
     * Q9..Q12 not connected.
     *
     * Permutes logical address bits L0..L15 to physical address pins A0..A15.
     * @param {number} L - Logical sequential Datapak address (0..65535)
     * @returns {number} Physical 27512 EPROM address (0..65535)
     */
    mapLogicalToPhysical64kPaged(L) {
        const l0 = (L >> 0) & 1;
        const l1 = (L >> 1) & 1;
        const l2 = (L >> 2) & 1;
        const l3 = (L >> 3) & 1;
        const l4 = (L >> 4) & 1;
        const l5 = (L >> 5) & 1;
        const l6 = (L >> 6) & 1;
        const l7 = (L >> 7) & 1;
        const l8 = (L >> 8) & 1;
        const l9 = (L >> 9) & 1;
        const l10 = (L >> 10) & 1;
        const l11 = (L >> 11) & 1;
        const l12 = (L >> 12) & 1;
        const l13 = (L >> 13) & 1;
        const l14 = (L >> 14) & 1;
        const l15 = (L >> 15) & 1;

        return (l0 << 0) | // A0  <- SCLK (L0)
            (l3 << 1) | // A1  <- 4024 Q3 (L3)
            (l2 << 2) | // A2  <- 4024 Q2 (L2)
            (l1 << 3) | // A3  <- 4024 Q1 (L1)
            (l4 << 4) | // A4  <- 4024 Q4 (L4)
            (l6 << 5) | // A5  <- 4024 Q6 (L6)
            (l7 << 6) | // A6  <- 4024 Q7 (L7)
            (l5 << 7) | // A7  <- 4024 Q5 (L5)
            (l11 << 8) | // A8  <- 4040 Q4 (L11)
            (l13 << 9) | // A9  <- 4040 Q6 (L13)
            (l10 << 10) | // A10 <- 4040 Q3 (L10)
            (l9 << 11) | // A11 <- 4040 Q2 (L9)
            (l8 << 12) | // A12 <- 4040 Q1 (L8)
            (l14 << 13) | // A13 <- 4040 Q7 (L14)
            (l12 << 14) | // A14 <- 4040 Q5 (L12)
            (l15 << 15);  // A15 <- 4040 Q8 (L15)
    }

    /**
     * Inverse mapping for 64KB Official Psion Page-Counted Datapaks:
     * Restores logical address L0..L15 from physical 27512 EPROM address pins A0..A15.
     * @param {number} P - Physical 27512 EPROM address (0..65535)
     * @returns {number} Logical sequential Datapak address (0..65535)
     */
    mapPhysicalToLogical64kPaged(P) {
        const a0 = (P >> 0) & 1;
        const a1 = (P >> 1) & 1;
        const a2 = (P >> 2) & 1;
        const a3 = (P >> 3) & 1;
        const a4 = (P >> 4) & 1;
        const a5 = (P >> 5) & 1;
        const a6 = (P >> 6) & 1;
        const a7 = (P >> 7) & 1;
        const a8 = (P >> 8) & 1;
        const a9 = (P >> 9) & 1;
        const a10 = (P >> 10) & 1;
        const a11 = (P >> 11) & 1;
        const a12 = (P >> 12) & 1;
        const a13 = (P >> 13) & 1;
        const a14 = (P >> 14) & 1;
        const a15 = (P >> 15) & 1;

        return (a0 << 0) | // L0  <- A0
            (a3 << 1) | // L1  <- A3
            (a2 << 2) | // L2  <- A2
            (a1 << 3) | // L3  <- A1
            (a4 << 4) | // L4  <- A4
            (a7 << 5) | // L5  <- A7
            (a5 << 6) | // L6  <- A5
            (a6 << 7) | // L7  <- A6
            (a12 << 8) | // L8  <- A12
            (a11 << 9) | // L9  <- A11
            (a10 << 10) | // L10 <- A10
            (a8 << 11) | // L11 <- A8
            (a14 << 12) | // L12 <- A14
            (a9 << 13) | // L13 <- A9
            (a13 << 14) | // L14 <- A13
            (a15 << 15);  // L15 <- A15
    }

    /**
     * 64KB Official Psion Linear Datapak (assumed 32KB mapping extended with A15):
     * Permutes logical address bits L0..L15 to physical address pins A0..A15.
     * @param {number} L - Logical sequential Datapak address (0..65535)
     * @returns {number} Physical 27512 EPROM address (0..65535)
     */
    mapLogicalToPhysical64kLinear(L) {
        const p32 = this.mapLogicalToPhysical32k(L & 0x7FFF);
        const l15 = (L >> 15) & 1;
        return p32 | (l15 << 15);
    }

    /**
     * Inverse mapping for 64KB Official Psion Linear Datapaks:
     * Restores logical address L0..L15 from physical 27512 EPROM address pins A0..A15.
     * @param {number} P - Physical 27512 EPROM address (0..65535)
     * @returns {number} Logical sequential Datapak address (0..65535)
     */
    mapPhysicalToLogical64kLinear(P) {
        const l32 = this.mapPhysicalToLogical32k(P & 0x7FFF);
        const a15 = (P >> 15) & 1;
        return l32 | (a15 << 15);
    }

    /**
     * Permutes a logical Datapak data byte to physical 27256 EPROM data lines Q0..Q7 for 32KB Datapaks.
     * Unlike 8KB and 16KB Datapaks whose data lines are wired in sequential 1:1 order,
     * 32KB Datapaks wire Datapak Connector data lines Dn to 27256 EPROM lines Qn as follows:
     * D0 -> Q0 (bit 0 -> bit 0)
     * D1 -> Q1 (bit 1 -> bit 1)
     * D2 -> Q7 (bit 2 -> bit 7)
     * D3 -> Q2 (bit 3 -> bit 2)
     * D4 -> Q4 (bit 4 -> bit 4)
     * D5 -> Q3 (bit 5 -> bit 3)
     * D6 -> Q6 (bit 6 -> bit 6)
     * D7 -> Q5 (bit 7 -> bit 5)
     *
     * @param {number} b - Logical byte (0..255) presented to Organiser I connector
     * @returns {number} Physical byte (0..255) programmed into 27256 EPROM
     */
    mapDataBitsLogicalToPhysical32k(b) {
        const d0 = (b >> 0) & 1;
        const d1 = (b >> 1) & 1;
        const d2 = (b >> 2) & 1;
        const d3 = (b >> 3) & 1;
        const d4 = (b >> 4) & 1;
        const d5 = (b >> 5) & 1;
        const d6 = (b >> 6) & 1;
        const d7 = (b >> 7) & 1;

        const q0 = d0;
        const q1 = d1;
        const q2 = d3;
        const q3 = d5;
        const q4 = d4;
        const q5 = d7;
        const q6 = d6;
        const q7 = d2;

        return (q0 << 0) |
            (q1 << 1) |
            (q2 << 2) |
            (q3 << 3) |
            (q4 << 4) |
            (q5 << 5) |
            (q6 << 6) |
            (q7 << 7);
    }

    /**
     * Inverse data line mapping for 32KB Datapaks:
     * Restores logical byte D0..D7 from physical 27256 EPROM data pins Q0..Q7.
     * Wiring:
     * Q0 -> D0 (bit 0 -> bit 0)
     * Q1 -> D1 (bit 1 -> bit 1)
     * Q2 -> D3 (bit 2 -> bit 3)
     * Q3 -> D5 (bit 3 -> bit 5)
     * Q4 -> D4 (bit 4 -> bit 4)
     * Q5 -> D7 (bit 5 -> bit 7)
     * Q6 -> D6 (bit 6 -> bit 6)
     * Q7 -> D2 (bit 7 -> bit 2)
     *
     * @param {number} e - Physical byte (0..255) read from 27256 EPROM pins
     * @returns {number} Logical byte (0..255) read by Organiser I
     */
    mapDataBitsPhysicalToLogical32k(e) {
        const q0 = (e >> 0) & 1;
        const q1 = (e >> 1) & 1;
        const q2 = (e >> 2) & 1;
        const q3 = (e >> 3) & 1;
        const q4 = (e >> 4) & 1;
        const q5 = (e >> 5) & 1;
        const q6 = (e >> 6) & 1;
        const q7 = (e >> 7) & 1;

        const d0 = q0;
        const d1 = q1;
        const d2 = q7;
        const d3 = q2;
        const d4 = q4;
        const d5 = q3;
        const d6 = q6;
        const d7 = q5;

        return (d0 << 0) |
            (d1 << 1) |
            (d2 << 2) |
            (d3 << 3) |
            (d4 << 4) |
            (d5 << 5) |
            (d6 << 6) |
            (d7 << 7);
    }

    /**
     * Converts raw Datapak bytes into Intel HEX (.hex) format.
     * @param {Uint8Array} bytes - Logical or raw Datapak bytes
     * @param {boolean} mapped - If true, scrambles address order and 32KB/64KB data lines to match physical Organiser I EPROM pins
     * @param {number} [capacity] - Optional Datapak capacity in bytes (8192, 16384, 32768, 65536)
     * @param {string} [pagingMode] - 'paged' (default for 32K/64K) or 'linear'
     */
    toIntelHex(bytes, mapped = false, capacity = null, pagingMode = 'paged') {
        if (typeof OrgForthExporters !== 'undefined' && OrgForthExporters.toIntelHex) {
            return OrgForthExporters.toIntelHex(
                bytes,
                mapped,
                capacity,
                pagingMode,
                (b, cap, mode) => this.mapLogicalToDatapak(b, cap, mode)
            );
        }
        const cap = capacity || bytes.length;
        const dataToExport = mapped ? this.mapLogicalToDatapak(bytes, cap, pagingMode) : bytes;
        let hex = "";
        const bytesPerLine = 16;
        for (let i = 0; i < dataToExport.length; i += bytesPerLine) {
            const chunk = dataToExport.subarray(i, Math.min(i + bytesPerLine, dataToExport.length));
            const count = chunk.length;
            const addr = i & 0xFFFF;
            let sum = count + ((addr >> 8) & 0xFF) + (addr & 0xFF) + 0x00; // Type 00 (Data)
            let line = `:${count.toString(16).padStart(2, "0").toUpperCase()}${addr.toString(16).padStart(4, "0").toUpperCase()}00`;
            for (let b of chunk) {
                line += b.toString(16).padStart(2, "0").toUpperCase();
                sum += b;
            }
            const checksum = ((~sum + 1) & 0xFF).toString(16).padStart(2, "0").toUpperCase();
            line += checksum;
            hex += line + "\n";
        }
        hex += ":00000001FF\n"; // End of File Record
        return hex;
    }

    /**
     * Parses an Intel HEX (.hex) format string into a binary Uint8Array memory image.
     * @param {string} text - Intel HEX text
     * @returns {Uint8Array} Binary memory image
     */
    parseIntelHex(text) {
        const lines = text.split(/\r?\n/);
        let upperLinear = 0;
        let upperSegment = 0;
        let maxAddr = 0;
        const records = [];

        for (let i = 0; i < lines.length; i++) {
            let line = lines[i].trim();
            if (!line || line[0] !== ':') continue;

            line = line.slice(1);
            if (line.length < 10) continue;

            const count = parseInt(line.slice(0, 2), 16);
            const addr = parseInt(line.slice(2, 6), 16);
            const type = parseInt(line.slice(6, 8), 16);

            if (type === 0x00) {
                const dataHex = line.slice(8, 8 + count * 2);
                const data = new Uint8Array(count);
                for (let b = 0; b < count; b++) {
                    data[b] = parseInt(dataHex.slice(b * 2, b * 2 + 2), 16);
                }
                const fullAddr = (upperLinear << 16) + (upperSegment << 4) + addr;
                records.push({ addr: fullAddr, data });
                if (fullAddr + count > maxAddr) maxAddr = fullAddr + count;
            } else if (type === 0x01) {
                break;
            } else if (type === 0x02) {
                const hexVal = line.slice(8, 12);
                upperSegment = parseInt(hexVal, 16);
            } else if (type === 0x04) {
                const hexVal = line.slice(8, 12);
                upperLinear = parseInt(hexVal, 16);
            }
        }

        let cap = 8192;
        if (maxAddr > 32768) cap = 65536;
        else if (maxAddr > 16384) cap = 32768;
        else if (maxAddr > 8192) cap = 16384;
        else cap = Math.max(8192, maxAddr);

        const mem = new Uint8Array(cap);
        mem.fill(0xFF);
        for (let r of records) {
            mem.set(r.data, r.addr);
        }
        return mem;
    }

    /**
     * Wraps raw bytes in standard OP1/OPK 6-byte header:
     * 'O', 'P', 'K', (len >> 16), (len >> 8), (len & 0xFF)
     */
    toOP1Format(bytes) {
        if (typeof OrgForthExporters !== 'undefined' && OrgForthExporters.toOP1Format) {
            return OrgForthExporters.toOP1Format(bytes);
        }
        const len = bytes.length;
        const op1 = new Uint8Array(len + 6);
        op1[0] = 0x4F; // 'O'
        op1[1] = 0x50; // 'P'
        op1[2] = 0x4B; // 'K'
        op1[3] = (len >> 16) & 0xFF;
        op1[4] = (len >> 8) & 0xFF;
        op1[5] = len & 0xFF;
        op1.set(bytes, 6);
        return op1;
    }
}

if (typeof module !== 'undefined') module.exports = { ForthCompiler6301 };
