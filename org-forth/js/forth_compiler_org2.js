/**
 * Org-Forth - Forth Cross-Compiler for Hitachi HD6303 & Psion Organiser II (CM, XP, LZ, LZ64)
 * Compiles Forth source into an Organiser II Bootable Data pack image (.opk / .bin / .hex)
 * using the standard DV$BOOT / ACMENU.BIN [02 80] relocatable native code format.
 *
 * Supports two execution architectures:
 *  - Mode B ('streaming', Default): In-Situ Data pack Streaming via OS PK$SETP (#98),
 *    PK$SADD (#96), and PK$READ (#94) into a 32-byte rolling RAM cache. Only the ACMENU.BIN
 *    vectors and compact Forth ITC runtime engine + primitives are loaded into RAM.
 *  - Mode A ('ram'): RAM-Resident execution where both primitives and Forth colon word
 *    threads are embedded inside the [02 80] boot block loaded by DV$BOOT.
 */

const ORG2_OPCODES_INHERENT = {
    ABA: 0x1B, ABX: 0x3A, ASLA: 0x48, ASLB: 0x58, ASLD: 0x05,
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

const ORG2_OPCODES_MEM = {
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

const ORG2_OPCODES_SINGLE = {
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

const ORG2_OPCODES_BIT = {
    AIM: { dir: 0x71, ind: 0x61 },
    OIM: { dir: 0x72, ind: 0x62 },
    EIM: { dir: 0x75, ind: 0x65 },
    TIM: { dir: 0x7B, ind: 0x6B }
};

const ORG2_BRANCH_OPS = {
    BRA: 0x20, BRN: 0x21, BHI: 0x22, BLS: 0x23,
    BCC: 0x24, BHS: 0x24, BCS: 0x25, BLO: 0x25,
    BNE: 0x26, BEQ: 0x27, BVC: 0x28, BVS: 0x29,
    BPL: 0x2A, BMI: 0x2B, BGE: 0x2C, BLT: 0x2D,
    BGT: 0x2E, BLE: 0x2F, BSR: 0x8D
};

/**
 * Official Psion Organiser II Operating System SWI Services (0..140)
 * Usable both in Forth source (as numeric constants passed to SWI)
 * and in ASM: ... END-ASM / [ASM ... ASM] blocks (e.g. SWI DP$EMIT or SWI #16).
 */
const ORG2_SWI_NAMES = {
    'AL$FREE': 0, 'AL$GRAB': 1, 'AL$GROW': 2, 'AL$REPL': 3, 'AL$SHNK': 4, 'AL$SIZE': 5, 'AL$ZERO': 6,
    'BT$NMDN': 7, 'BT$NMEN': 8, 'BT$NOF': 9, 'BT$NON': 10, 'BT$PPRG': 11, 'BT$SWOF': 12,
    'BZ$ALRM': 13, 'BZ$BELL': 14, 'BZ$TONE': 15,
    'DP$EMIT': 16, 'DP$PRNT': 17, 'DP$REST': 18, 'DP$SAVE': 19, 'DP$STAT': 20, 'DP$VIEW': 21, 'DP$WRDY': 22,
    'DV$BOOT': 23, 'DV$CLER': 24, 'DV$LKUP': 25, 'DV$LOAD': 26, 'DV$VECT': 27,
    'ED$EDIT': 28, 'ED$EPOS': 29, 'ED$VIEW': 30,
    'ER$LKUP': 31, 'ER$MESS': 32,
    'FL$BACK': 33, 'FL$BCAT': 34, 'FL$BDEL': 35, 'FL$BOPN': 36, 'FL$BSAV': 37, 'FL$CATL': 38, 'FL$COPY': 39, 'FL$CRET': 40,
    'FL$DELN': 41, 'FL$ERAS': 42, 'FL$FFND': 43, 'FL$FIND': 44, 'FL$FREC': 45, 'FL$NEXT': 46, 'FL$OPEN': 47, 'FL$PARS': 48,
    'FL$READ': 49, 'FL$RECT': 50, 'FL$RENM': 51, 'FL$RSET': 52, 'FL$SETP': 53, 'FL$SIZE': 54, 'FL$WRIT': 55,
    'FN$ATAN': 56, 'FN$COS': 57, 'FN$EXP': 58, 'FN$LN': 59, 'FN$LOG': 60, 'FN$POWR': 61, 'FN$RND': 62, 'FN$SIN': 63,
    'FN$SQRT': 64, 'FN$TAN': 65,
    'IT$GVAL': 66, 'IT$RADD': 67, 'IT$STRT': 68, 'IT$TADD': 69,
    'KB$BREK': 70, 'KB$FLSH': 71, 'KB$GETK': 72, 'KB$INIT': 73, 'KB$STAT': 74, 'KB$TEST': 75, 'KB$UGET': 76,
    'LG$NEWP': 77, 'LG$RLED': 78,
    'LN$STRT': 79,
    'MN$DISP': 80,
    'MT$BTOF': 81, 'MT$FADD': 82, 'MT$FBDC': 83, 'MT$FBEX': 84, 'MT$FBGN': 85, 'MT$FBIN': 86, 'MT$FDIV': 87, 'MT$FMUL': 88, 'MT$FNGT': 89, 'MT$FSUB': 90,
    'PK$PKOF': 91, 'PK$QADD': 92, 'PK$RBYT': 93, 'PK$READ': 94, 'PK$RWRD': 95, 'PK$SADD': 96, 'PK$SAVE': 97, 'PK$SETP': 98, 'PK$SKIP': 99,
    'RM$RUNP': 100,
    'TL$ADDI': 101, 'TL$CPYX': 102, 'TL$DELI': 103, 'TL$XXMD': 104,
    'TM$DAYV': 105, 'TM$TGET': 106, 'TM$UPDT': 107, 'TM$WAIT': 108,
    'UT$CPYB': 109, 'UT$DDSP': 110, 'UT$DISP': 111, 'UT$ENTR': 112, 'UT$FILL': 113, 'UT$ICPB': 114, 'UT$ISBF': 115, 'UT$LEAV': 116,
    'UT$SDIV': 117, 'UT$SMUL': 118, 'UT$SPLT': 119, 'UT$UDIV': 120, 'UT$UMUL': 121, 'UT$UTOB': 122, 'UT$XCAT': 123, 'UT$XTOB': 124,
    'UT$YSNO': 125, 'UT$CDSP': 126,
    'TL$RSTR': 127,
    'BT$TOFF': 129,
    'DP$MSET': 130,
    'MN$1DSP': 134, 'MN$XDSP': 135,
    'AM$ENTR': 158
};

/**
 * Organiser II Zero-Page Transient App Registers ($00E2..$00F5)
 * Verified against 24-cm, 26-xp, 31-xp, 33-cm, 36-la, 42-lz, 46-lz, and 46a-lz64 ROMs.
 */
const ORG2_ZP = {
    DSP: 0xE2,          // 2B: Data Stack Pointer (grows upward in dstack_buf)
    RSP: 0xE4,          // 2B: Return Stack Pointer (grows upward in rstack_buf)
    IP: 0xE6,           // 2B: Forth Instruction Pointer (pack offset in Mode B, relative offset in Mode A)
    TOS: 0xE8,          // 2B: Top-of-Stack / Scratch 0
    NOS: 0xEA,          // 2B: Next-on-Stack / Scratch 1
    CACHE_START: 0xEC,  // 2B: Active 32-byte pack cache start offset ($FFFF = invalid)
    SCRATCH2: 0xEE,     // 2B: Secondary scratch word (used by CMOVE / FILL / DIVMOD16)
    CACHE_PTR: 0xF0,    // 2B: Relocated RAM address of 32-byte cache_buf
    BOOT_SLOT: 0xF2,    // 1B: Booted pack slot number (1=B:, 2=C:, 3=D:)
    STR_TOGGLE: 0xF3,   // 1B: Rotating string buffer toggle (0 or 64)
    RAM_BASE: 0xF4,     // 2B: Relocated RAM base address of execBlock
    SCRATCH: 0xF6       // 2B: Jump target / temporary 16-bit scratch
};

const ORG2_DEFAULT_SYMBOLS = {
    ...ORG2_SWI_NAMES,
    DSP: ORG2_ZP.DSP,
    RSP: ORG2_ZP.RSP,
    IP: ORG2_ZP.IP,
    TOS: ORG2_ZP.TOS,
    NOS: ORG2_ZP.NOS,
    CACHE_START: ORG2_ZP.CACHE_START,
    CACHE_PTR: ORG2_ZP.CACHE_PTR,
    BOOT_SLOT: ORG2_ZP.BOOT_SLOT,
    RAM_BASE: ORG2_ZP.RAM_BASE,
    SCRATCH: ORG2_ZP.SCRATCH,
    PORT2: 0x03,
    PORT5: 0x15,
    PORT6: 0x17,
    LCD_CTRL: 0x0180,
    LCD_DATA: 0x0181,
    PERMCELL: 0x2000,
    MENUCELL: 0x2002,
    DPB_CPOS: 0x0062,
    DPB_CUST: 0x0063,
    DPB_NLIN: 0x2092,
    DPB_WIDE: 0x2093,
    DPB_MODE: 0x2184,
    TMB_YEAR: 0x20C5,
    TMB_MONS: 0x20C6,
    TMB_DAYS: 0x20C7,
    TMB_HOUR: 0x20C8,
    TMB_MINS: 0x20C9,
    TMB_SECS: 0x20CA,
    ROM_MODEL: 0xFFE8
};

/**
 * Organiser II Model Profiles
 */
const ORG2_MODEL_PROFILES = {
    cm: {
        id: 'cm',
        name: 'Organiser II CM (8KB RAM, 16x2 LCD)',
        ramKb: 8,
        ramLow: 0x2000,
        ramHigh: 0x3FFF,
        varRamBase: 0x3600,
        varRamLimit: 0x3E00,
        lcdCols: 16,
        lcdRows: 2,
        defaultCapacity: 8192,
        simModel: 'CM'
    },
    xp: {
        id: 'xp',
        name: 'Organiser II XP (16KB RAM, 16x2 LCD)',
        ramKb: 16,
        ramLow: 0x2000,
        ramHigh: 0x5FFF,
        varRamBase: 0x3800,
        varRamLimit: 0x5E00,
        lcdCols: 16,
        lcdRows: 2,
        defaultCapacity: 16384,
        simModel: 'XP'
    },
    xp32: {
        id: 'xp32',
        name: 'Organiser II XP / LA (32KB RAM, 16x2 LCD)',
        ramKb: 32,
        ramLow: 0x0400,
        ramHigh: 0x7FFF,
        varRamBase: 0x3800,
        varRamLimit: 0x7E00,
        lcdCols: 16,
        lcdRows: 2,
        defaultCapacity: 32768,
        simModel: 'XP'
    },
    lz: {
        id: 'lz',
        name: 'Organiser II LZ (32KB RAM, 20x4 LCD)',
        ramKb: 32,
        ramLow: 0x0400,
        ramHigh: 0x7FFF,
        varRamBase: 0x3800,
        varRamLimit: 0x7E00,
        lcdCols: 20,
        lcdRows: 4,
        defaultCapacity: 32768,
        simModel: 'LZ'
    },
    lz64: {
        id: 'lz64',
        name: 'Organiser II LZ64 (64KB RAM, 20x4 LCD)',
        ramKb: 64,
        ramLow: 0x0400,
        ramHigh: 0x7FFF,
        varRamBase: 0x3800,
        varRamLimit: 0x7E00,
        lcdCols: 20,
        lcdRows: 4,
        defaultCapacity: 65536,
        simModel: 'LZ64'
    },
    pos: {
        id: 'pos',
        name: 'Organiser II POS (200/350, 32KB+ RAM, 16x2 LCD)',
        ramKb: 32,
        ramLow: 0x0400,
        ramHigh: 0x7FFF,
        varRamBase: 0x3800,
        varRamLimit: 0x7E00,
        lcdCols: 16,
        lcdRows: 2,
        defaultCapacity: 32768,
        simModel: 'POS'
    },
    pos432: {
        id: 'pos432',
        name: 'Organiser II POS 432 (32KB RAM, 20x4 LCD)',
        ramKb: 32,
        ramLow: 0x0400,
        ramHigh: 0x7FFF,
        varRamBase: 0x3800,
        varRamLimit: 0x7E00,
        lcdCols: 20,
        lcdRows: 4,
        defaultCapacity: 32768,
        simModel: 'P432'
    },
    pos464: {
        id: 'pos464',
        name: 'Organiser II POS 464 (64KB RAM, 20x4 LCD)',
        ramKb: 64,
        ramLow: 0x0400,
        ramHigh: 0x7FFF,
        varRamBase: 0x3800,
        varRamLimit: 0x7E00,
        lcdCols: 20,
        lcdRows: 4,
        defaultCapacity: 65536,
        simModel: 'P464'
    }
};

function parseOrg2Val(str, symbols = {}) {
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
            else if (ORG2_DEFAULT_SYMBOLS[u] !== undefined) v = ORG2_DEFAULT_SYMBOLS[u];
            else if (/^\$[0-9A-F]+$/i.test(s)) v = parseInt(s.substring(1), 16);
            else if (/^0X[0-9A-F]+$/i.test(u)) v = parseInt(s.substring(2), 16);
            else if (/^%[01]+$/.test(s)) v = parseInt(s.substring(1), 2);
            else if (/^'.'$/.test(s)) v = s.charCodeAt(1);
            else if (/^\d+$/.test(s)) v = parseInt(s, 10);
            else throw new Error('Unknown symbol or numeric operand: ' + s);
            if (op === '+') total += v;
            else total -= v;
        }
    }
    return total;
}

/**
 * Resolves a block of mixed bytes, label declarations ('lbl:'), relative branch mnemonics,
 * and relocatable 16-bit word references ({ reloc: 'lbl' } or { abs: 'lbl' }).
 *
 * Every { reloc: 'lbl' } emits the 16-bit offset of 'lbl' (relative to block start 0)
 * and records the 2-byte word's offset (baseOffset + pos) in relocList so DV$LOAD
 * adds ramBase to it at boot time!
 */
function linkOrg2Block(items, baseOffset = 0, externalLabels = {}, relocList = []) {
    const labels = { ...externalLabels };
    let pc = 0;
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (typeof item === 'string' && item.endsWith(':')) {
            labels[item.slice(0, -1).toUpperCase()] = baseOffset + pc;
        } else if (typeof item === 'string' && ORG2_BRANCH_OPS[item] !== undefined) {
            pc += 2;
            i++;
        } else if (item && typeof item === 'object' && (item.reloc !== undefined || item.abs !== undefined)) {
            pc += 2;
        } else {
            pc += 1;
        }
    }

    const out = [];
    pc = 0;
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (typeof item === 'string' && item.endsWith(':')) {
            continue;
        } else if (typeof item === 'string' && ORG2_BRANCH_OPS[item] !== undefined) {
            const opcode = ORG2_BRANCH_OPS[item];
            const targetSpec = items[++i];
            let target;
            if (typeof targetSpec === 'number') {
                target = targetSpec;
            } else {
                const u = String(targetSpec).toUpperCase();
                if (labels[u] !== undefined) target = labels[u];
                else target = parseOrg2Val(String(targetSpec), labels);
            }
            const offset = target - (baseOffset + pc + 2);
            if (offset < -128 || offset > 127) {
                throw new Error(`Branch out of range for ${item} ${targetSpec}: ${offset}`);
            }
            out.push(opcode, offset & 0xFF);
            pc += 2;
        } else if (item && typeof item === 'object' && item.reloc !== undefined) {
            let val = 0;
            const addend = item.addend || 0;
            if (typeof item.reloc === 'number') {
                val = item.reloc + addend;
            } else {
                const u = String(item.reloc).toUpperCase();
                if (labels[u] === undefined) {
                    throw new Error(`Undefined relocatable label: ${item.reloc}`);
                }
                val = labels[u] + addend;
            }
            relocList.push(baseOffset + pc);
            out.push((val >> 8) & 0xFF, val & 0xFF);
            pc += 2;
        } else if (item && typeof item === 'object' && item.abs !== undefined) {
            let val = 0;
            const addend = item.addend || 0;
            if (typeof item.abs === 'number') {
                val = item.abs + addend;
            } else {
                const u = String(item.abs).toUpperCase();
                if (labels[u] !== undefined) val = labels[u] + addend;
                else val = parseOrg2Val(String(item.abs), labels) + addend;
            }
            out.push((val >> 8) & 0xFF, val & 0xFF);
            pc += 2;
        } else {
            out.push(item & 0xFF);
            pc += 1;
        }
    }
    return { bytes: out, labels };
}

/**
 * Assembles user HD6303 assembly text (from ASM: ... END-ASM or [ASM ... ASM])
 * into an item array suitable for linkOrg2Block, supporting:
 * - Standard HD6303 mnemonics & addressing modes
 * - Psion II SWI syntax: `SWI DP$EMIT`, `SWI #16`, `SWI #$10`, `SWI 16`
 * - Data directives: `FCB`/`DB`, `FDB`/`DW`, `FCC`/`ASC`
 * - Relocatable internal label references (`LDX #my_label`, `JSR my_sub`, `JMP my_lbl`)
 */
function assembleOrg2Items(asmText, extraSymbols = {}, relocLabelSet = new Set()) {
    const symbols = { ...ORG2_DEFAULT_SYMBOLS, ...extraSymbols };
    const items = [];
    const cleanedAsm = asmText.replace(/(FCC\s+["'][^"'\r\n]*["'])|\([\s\S]*?\)/gi, (m, fcc) => fcc || '');
    const lines = cleanedAsm.split('\n');

    // First pass: collect local label names defined inside this assembly block
    const localLabels = new Set(relocLabelSet);
    for (let rawLine of lines) {
        let line = rawLine.replace(/;.*$/, '').replace(/\/\/.*$/, '').replace(/\([\s\S]*?\)/g, '').trim();
        if (!line) continue;
        const mLabel = line.match(/^([a-zA-Z0-9_$]+):\s*(.*)$/);
        if (mLabel) {
            localLabels.add(mLabel[1].toUpperCase());
        }
    }

    const resolve16Operand = (exprStr) => {
        const s = exprStr.trim();
        const mLbl = s.match(/^([a-zA-Z_][a-zA-Z0-9_$]*)(?:\s*([+-])\s*(\$[0-9a-fA-F]+|0x[0-9a-fA-F]+|\d+))?$/);
        if (mLbl) {
            const symName = mLbl[1].toUpperCase();
            const addend = mLbl[2] ? (mLbl[2] === '-' ? -parseOrg2Val(mLbl[3], symbols) : parseOrg2Val(mLbl[3], symbols)) : 0;
            if (localLabels.has(symName)) {
                return { reloc: symName, addend };
            }
        }
        const val = parseOrg2Val(s, symbols);
        return { abs: val & 0xFFFF };
    };

    for (let rawLine of lines) {
        let line = rawLine.replace(/;.*$/, '').replace(/\/\/.*$/, '').replace(/\([\s\S]*?\)/g, '').trim();
        if (!line) continue;

        const mLabel = line.match(/^([a-zA-Z0-9_$]+):\s*(.*)$/);
        if (mLabel) {
            items.push(mLabel[1].toUpperCase() + ':');
            line = mLabel[2].trim();
            if (!line) continue;
        }

        const match = line.match(/^([a-zA-Z]+)(?:\s+(.*))?$/);
        if (!match) continue;
        const mnemonic = match[1].toUpperCase();
        const operand = match[2] ? match[2].trim() : '';

        // Data directives: FCB / DB
        if (mnemonic === 'FCB' || mnemonic === 'DB' || mnemonic === 'BYTE') {
            const parts = operand.match(/"[^"]*"|'[^']*'|[^,]+/g) || [];
            for (let part of parts) {
                part = part.trim();
                if (!part) continue;
                if ((part.startsWith('"') && part.endsWith('"') && part.length >= 2) || (part.startsWith("'") && part.endsWith("'") && part.length > 3)) {
                    const str = part.slice(1, -1);
                    for (let c = 0; c < str.length; c++) items.push(str.charCodeAt(c) & 0xFF);
                } else {
                    items.push(parseOrg2Val(part, symbols) & 0xFF);
                }
            }
            continue;
        }

        // Data directives: FCC / ASC
        if (mnemonic === 'FCC' || mnemonic === 'ASC') {
            const str = operand.replace(/^["']|["']$/g, '');
            for (let c = 0; c < str.length; c++) items.push(str.charCodeAt(c) & 0xFF);
            continue;
        }

        // Data directives: FDB / DW / WORD
        if (mnemonic === 'FDB' || mnemonic === 'DW' || mnemonic === 'WORD') {
            const parts = operand.split(',');
            for (let part of parts) {
                part = part.trim();
                if (!part) continue;
                items.push(resolve16Operand(part));
            }
            continue;
        }

        // Psion II SWI instruction: SWI #<vec> or SWI <SYM>
        if (mnemonic === 'SWI') {
            if (!operand) {
                items.push(0x3F);
            } else {
                const cleanOp = operand.startsWith('#') ? operand.substring(1).trim() : operand;
                const swiNum = parseOrg2Val(cleanOp, symbols) & 0xFF;
                items.push(0x3F, swiNum);
            }
            continue;
        }

        if (ORG2_BRANCH_OPS[mnemonic] !== undefined) {
            if (!operand) throw new Error('Branch mnemonic ' + mnemonic + ' requires target label');
            items.push(mnemonic, operand);
            continue;
        }

        if (ORG2_OPCODES_INHERENT[mnemonic] !== undefined) {
            items.push(ORG2_OPCODES_INHERENT[mnemonic]);
            continue;
        }

        if (ORG2_OPCODES_BIT[mnemonic] !== undefined) {
            const mBit = operand.match(/^#([^,]+),\s*(.+)$/);
            if (!mBit) throw new Error('Invalid operand format for ' + mnemonic + ': expected #mask, dest');
            const immVal = parseOrg2Val(mBit[1], symbols) & 0xFF;
            const destStr = mBit[2].trim();
            if (/,X$/i.test(destStr)) {
                const offStr = destStr.replace(/,X$/i, '').trim();
                const offVal = offStr ? (parseOrg2Val(offStr, symbols) & 0xFF) : 0;
                items.push(ORG2_OPCODES_BIT[mnemonic].ind, immVal, offVal);
            } else {
                const dirVal = parseOrg2Val(destStr, symbols) & 0xFF;
                items.push(ORG2_OPCODES_BIT[mnemonic].dir, immVal, dirVal);
            }
            continue;
        }

        if (ORG2_OPCODES_SINGLE[mnemonic] !== undefined) {
            if (/,X$/i.test(operand)) {
                const offStr = operand.replace(/,X$/i, '').trim();
                const offVal = offStr ? (parseOrg2Val(offStr, symbols) & 0xFF) : 0;
                items.push(ORG2_OPCODES_SINGLE[mnemonic].ind, offVal);
            } else {
                items.push(ORG2_OPCODES_SINGLE[mnemonic].ext, resolve16Operand(operand));
            }
            continue;
        }

        if (ORG2_OPCODES_MEM[mnemonic] !== undefined) {
            const spec = ORG2_OPCODES_MEM[mnemonic];
            if (operand.startsWith('#')) {
                if (spec.imm === undefined) throw new Error('Immediate mode not supported for ' + mnemonic);
                const expr = operand.substring(1).trim();
                if (spec.bits16) {
                    items.push(spec.imm, resolve16Operand(expr));
                } else {
                    const val = parseOrg2Val(expr, symbols);
                    items.push(spec.imm, val & 0xFF);
                }
            } else if (/,X$/i.test(operand)) {
                if (spec.ind === undefined) throw new Error('Indexed mode not supported for ' + mnemonic);
                const offStr = operand.replace(/,X$/i, '').trim();
                const offVal = offStr ? (parseOrg2Val(offStr, symbols) & 0xFF) : 0;
                items.push(spec.ind, offVal);
            } else {
                const uOp = operand.trim().toUpperCase();
                if (localLabels.has(uOp)) {
                    items.push(spec.ext, { reloc: uOp });
                } else {
                    const val = parseOrg2Val(operand, symbols);
                    if (val >= 0 && val <= 0xFF && spec.dir !== undefined && mnemonic !== 'JMP') {
                        items.push(spec.dir, val & 0xFF);
                    } else if (spec.ext !== undefined) {
                        items.push(spec.ext, (val >> 8) & 0xFF, val & 0xFF);
                    } else {
                        throw new Error('Invalid addressing mode for ' + mnemonic + ' with operand ' + operand);
                    }
                }
            }
            continue;
        }

        throw new Error('Unsupported HD6303 assembly instruction: ' + line);
    }

    return items;
}

class ForthCompilerOrg2 {
    constructor(options = {}) {
        this.targetModel = (options.targetModel || 'xp').toLowerCase();
        this.execMode = options.execMode || 'streaming'; // 'streaming' (Mode B) or 'ram' (Mode A)
        this.menuName = (options.menuName || 'FORTH').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'FORTH';
        this.menuPos = options.menuPos !== undefined ? Number(options.menuPos) : 1; // 1 = after FIND
        this.devNum = options.devNum !== undefined ? Number(options.devNum) : 0x90;
        this.verNum = options.verNum !== undefined ? Number(options.verNum) : 0x10;
        this.priority = options.priority !== undefined ? Number(options.priority) : 0x01;
        this.lastWordThreadAddrs = {};
        this.lastPrimitiveMap = {};
        this.lastRegions = [];
    }

    getModelProfile(modelOverride) {
        const key = (modelOverride || this.targetModel || 'xp').toLowerCase();
        return ORG2_MODEL_PROFILES[key] || ORG2_MODEL_PROFILES.xp;
    }

    static getSwiNames() {
        return { ...ORG2_SWI_NAMES };
    }

    static getModelProfiles() {
        return { ...ORG2_MODEL_PROFILES };
    }

    /**
     * Generates an annotated HD6303 assembly template for ACMENU.BIN / TL$ADDI menu installation
     * that can be imported directly into an Organiser II Forth program.
     */
    static getAcmenuAsmTemplate(menuName = 'FORTH', menuPos = 1) {
        const cleanName = (menuName || 'FORTH').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'FORTH';
        return `( Organiser II ACMENU.BIN Top-Level Menu Installer )
( Copies descriptor to RTB_BL {$2187} via UT$CPYB {#109} then calls TL$ADDI {#101} )
ASM: ACMENU-INSTALL
  LDX  #acmenu_item
  LDAB 0,X
  ADDB #3
  CLRA
  STD  $41
  LDD  #$2187
  SWI  UT$CPYB
  LDAB #${menuPos & 0xFF}
  SWI  TL$ADDI
  CLC
  BRA  acmenu_done
acmenu_item:
  FCB  ${cleanName.length}
  FCC  "${cleanName}"
  FDB  $0000
acmenu_done:
END-ASM`;
    }

    /**
     * Computes the official Psion Organiser II 10-byte Pack Header checksum at bytes 8..9.
     */
    computePackHeaderChecksum(header10) {
        let sum1 = header10[0] + header10[2] + header10[4] + header10[6];
        let sum2 = header10[1] + header10[3] + header10[5] + header10[7];
        sum1 += (sum2 >> 8);
        header10[9] = sum2 & 0xFF;
        header10[8] = ((header10[0] & 0x40) === 0)
            ? ((header10[8] & 0x80) + (sum1 & 0x7F))
            : (sum1 & 0xFF);
        return header10;
    }

    /**
     * Compiles Forth source into an Organiser II Bootable Data pack binary image.
     */
    compile(sourceCode, options = {}) {
        const profile = this.getModelProfile(options.targetModel || this.targetModel);
        const execMode = options.execMode || this.execMode || 'streaming';
        const isStreaming = execMode !== 'ram';
        const capacity = options.capacity || profile.defaultCapacity || 16384;
        const menuPosDefault = options.menuPos !== undefined ? Number(options.menuPos) : this.menuPos;
        const devNum = options.devNum !== undefined ? Number(options.devNum) : this.devNum;
        const verNum = options.verNum !== undefined ? Number(options.verNum) : this.verNum;
        const priority = options.priority !== undefined ? Number(options.priority) : this.priority;

        const compilationLog = [];
        compilationLog.push(`Initializing Organiser II HD6303 Forth Cross-Compiler...`);
        compilationLog.push(`Target Model: ${profile.name} | Mode: ${isStreaming ? 'In-Situ Pack Streaming (Mode B)' : 'RAM-Resident (Mode A)'}`);

        // Pass 0: Model-based conditional compilation preprocessing ( #IF: / #ELIF: / #ELSE / #ENDIF )
        const preproc = typeof OrgForthPreprocessor !== 'undefined'
            ? OrgForthPreprocessor
            : (typeof require !== 'undefined' ? require('./forth_preprocessor.js') : null);
        if (preproc && typeof preproc.preprocessForthSource === 'function' && !options._preprocessed) {
            const ppResult = preproc.preprocessForthSource(sourceCode, {
                targetModel: profile.id,
                execMode
            });
            sourceCode = ppResult.source;
            for (const w of ppResult.warnings) {
                compilationLog.push(`[WARN] ${w}`);
            }
        }

        // 1. Extract ASM: <NAME> ... END-ASM and inline [ASM ... ASM] blocks BEFORE stripping (...) comments
        const userAsmBlocks = [];
        const inlineAsmBlocks = [];
        let inlineAsmCounter = 0;

        let cleanedSource = sourceCode.replace(
            /(?:^|\s)((?:ASM:|CODE)\s+([^\s]+)\s+([\s\S]*?)(?:END-ASM|END-CODE))|(\[ASM\s+([\s\S]*?)\s*ASM\])|([.,C]"\s+[^"\r\n]*")|\([\s\S]*?\)/gi,
            (m, asmBlock, asmName, asmCode, inlineBlock, inlineCode, strLit) => {
                if (asmBlock) {
                    userAsmBlocks.push({ name: asmName.toUpperCase(), code: asmCode.trim() });
                    return "";
                }
                if (inlineBlock) {
                    const synthName = `__INLINE_ASM_${inlineAsmCounter++}__`;
                    inlineAsmBlocks.push({ name: synthName, code: inlineCode.trim() });
                    return ` ${synthName} `;
                }
                if (strLit) return strLit;
                return "";
            }
        );

        // Strip Organiser I-only BOOT-POLICY: directive if present
        cleanedSource = cleanedSource.replace(/^[ \t]*BOOT-POLICY:[ \t]+([A-Za-z0-9_-]+)[ \t]*$/gim, (m, mode) => {
            compilationLog.push(`Note: Ignoring Organiser I BOOT-POLICY: ${mode.toUpperCase()} directive on Organiser II.`);
            return "";
        });

        // 2. Parse MENU: declarations & tokenize Forth source
        const parsedMenus = this.parseMenuDeclarations(cleanedSource);
        const tokens = this.tokenizeForth(cleanedSource);

        // Collect colon definitions, VARIABLEs, CONSTANTs, 2CONSTANTs, CREATE/ALLOT
        const variables = {};
        const constants = { ...ORG2_SWI_NAMES };
        const doubleConstants = {};
        const colonDefs = [];
        const mainTokens = [];
        let nextVarRamAddr = options.varRamBase || profile.varRamBase || 0x3800;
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
            } else if (tok.type === 'word' && (tok.name === 'VARIABLE' || tok.name === 'CREATE')) {
                const isVar = tok.name === 'VARIABLE';
                const nextTok = tokens[++i];
                if (nextTok && nextTok.name) {
                    variables[nextTok.name.toUpperCase()] = nextVarRamAddr;
                    if (isVar) {
                        nextVarRamAddr += 2;
                    }
                }
            } else if (tok.type === 'word' && tok.name === 'ALLOT') {
                const prevLit = mainTokens.length > 0 && mainTokens[mainTokens.length - 1].type === 'lit'
                    ? mainTokens.pop().value
                    : 2;
                nextVarRamAddr += Math.max(0, prevLit);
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
            colonDefs.push({ name: '__MAIN__', bodyTokens: mainTokens });
            if (parsedMenus.length > 0) {
                compilationLog.push('Warning: Top-level code outside : ... ; compiled into __MAIN__ is not auto-executed at boot on Organiser II (DV$BOOT / ACMENU.BIN) when ACMENU:/MENU: bindings are present.');
            }
        }

        if (nextVarRamAddr > profile.varRamLimit) {
            throw new Error(`Variable RAM budget exceeded on ${profile.name}: $${nextVarRamAddr.toString(16).toUpperCase()} > $${profile.varRamLimit.toString(16).toUpperCase()}`);
        }

        // Determine active top-level menu items to register via SWI TL$ADDI (#101)
        const defaultTarget = colonDefs.some(d => d.name === '__MAIN__')
            ? '__MAIN__'
            : (colonDefs.length > 0 ? colonDefs[colonDefs.length - 1].name : 'MAIN');

        const resolvedMenus = [];
        for (let idx = 0; idx < parsedMenus.length; idx++) {
            const m = parsedMenus[idx];
            if (/^(?:\$[0-9a-fA-F]+|0x[0-9a-fA-F]+|\d+)$/i.test(m.target)) {
                compilationLog.push(`Warning: Ignoring ${m.directive} '${m.label}' -> '${m.target}'; Organiser II ACMENU.BIN binds Forth words, not raw ROM addresses.`);
                continue;
            }
            let pos = menuPosDefault + resolvedMenus.length;
            if (m.param !== null && m.param !== undefined) {
                if (m.directive === 'MENU:' && (m.isHexParam || m.param > 255)) {
                    compilationLog.push(`Warning: Ignoring Organiser I $FLAGS (${m.rawParam}) on fallback MENU: '${m.label}'; using default Organiser II position ${pos}.`);
                } else {
                    pos = m.param & 0xFF;
                }
            }
            resolvedMenus.push({
                label: m.label.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'FORTH',
                target: (m.target || defaultTarget).toUpperCase(),
                pos
            });
        }

        const menuList = resolvedMenus.length > 0
            ? resolvedMenus
            : [{
                label: (options.menuName || this.menuName || 'FORTH').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'FORTH',
                target: defaultTarget,
                pos: menuPosDefault
            }];

        // Determine which primitives are actually used for dead-code elimination
        const usedWords = new Set(['CLS', 'LCD-CLEAR', 'EXIT', '(LIT)', '(BRANCH)', '(0BRANCH)']);
        for (const def of colonDefs) {
            for (const tok of def.bodyTokens) {
                if (tok.type === 'word') {
                    usedWords.add(tok.name);
                    if (tok.name === 'DO') usedWords.add('(DO)');
                    if (tok.name === 'LOOP') usedWords.add('(LOOP)');
                    if (tok.name === '+LOOP') usedWords.add('(+LOOP)');
                } else if (tok.type === 'string') {
                    usedWords.add('(.")');
                } else if (tok.type === 'push_string') {
                    usedWords.add('(,")');
                } else if (tok.type === 'cstring') {
                    usedWords.add('(C")');
                }
            }
        }

        // ====================================================================
        // 3. BUILD [02 80] NATIVE RELOCATABLE CODE BLOCK (execBlock)
        // ====================================================================
        const execItems = [];
        const relocLabelSet = new Set([
            'VEC_INSTALL', 'VEC_REMOVE', 'RAM_BASE_VAR', 'SAVED_SP_VAR',
            'VM_DSP_VAR', 'VM_RSP_VAR', 'VM_IP_VAR', 'VM_CACHE_START_VAR',
            'VM_CACHE_PTR_VAR', 'VM_BOOT_SLOT_VAR', 'VM_STR_TOGGLE_VAR',
            'BASE_VAR', 'HERE_VAR', 'DSTACK_BUF', 'RSTACK_BUF', 'CACHE_BUF', 'STR_POOL',
            'FORTH_VM_START', 'NEXT', 'DISPATCH_TOK', 'FETCH_IP_WORD',
            'POP_D', 'POP_2', 'PUSH_D', 'PUSH_NEXT', 'PUSH_TRUE', 'PUSH_FALSE',
            'READ_INLINE_STR', 'DIVMOD16', 'SWI_DYN_OP', 'EXIT_TO_OS'
        ]);
        for (let i = 0; i < menuList.length; i++) {
            relocLabelSet.add(`MENU_DESC_${i}`);
            relocLabelSet.add(`MENU_RUNNER_${i}`);
            relocLabelSet.add(`RUNNER_IP_PATCH_${i}`);
        }

        const isPosModel = profile.id === 'pos' || profile.id === 'pos432' || profile.id === 'pos464';

        // --- A. 10-Byte DV$BOOT / ACMENU.BIN Device Header (Offsets 0x0000..0x0009) ---
        // +00: DW ExecLen (patched after linking)
        // +02: DB bdevice ($01 default, overwritten by OS DV$BOOT with slot 1..3)
        // +03: DB devnum ($90)
        // +04: DB vernum ($10)
        // +05: DB maxvec ($03 on POS: Vector 0 = install, Vector 1 = remove, Vector 2 = MENU_RUNNER_0; $02 otherwise)
        // +06: DW VEC_INSTALL (relocated by JT[0])
        // +08: DW VEC_REMOVE  (relocated by JT[1])
        // +0A: DW MENU_RUNNER_0 (relocated by JT[2], when maxvec === 3)
        execItems.push(
            0x00, 0x00,
            0x01,
            devNum & 0xFF,
            verNum & 0xFF,
            isPosModel ? 0x03 : 0x02,
            { reloc: 'VEC_INSTALL' },
            { reloc: 'VEC_REMOVE' }
        );
        if (isPosModel) {
            execItems.push({ reloc: 'MENU_RUNNER_0' });
        }

        // --- B. Menu Descriptors (Offset 0x000A+: Pattern A [NameLen][Name][DW MENU_RUNNER_i]) ---
        // Placing MENU_DESC_0 right at offset 0x000A matches ACMENU.BIN & NativeDecoder Pattern A!
        for (let i = 0; i < menuList.length; i++) {
            const nameStr = menuList[i].label;
            execItems.push(`MENU_DESC_${i}:`);
            execItems.push(nameStr.length & 0xFF);
            for (let c = 0; c < nameStr.length; c++) {
                execItems.push(nameStr.charCodeAt(c) & 0x7F);
            }
            execItems.push({ reloc: `MENU_RUNNER_${i}` });
        }

        // --- C. Vector 0 (VEC_INSTALL) & Vector 1 (VEC_REMOVE) ---
        execItems.push('VEC_INSTALL:');
        // Register each menu item using the official ACMENU.BIN sequence:
        // Copy <len><name><ActionWord> (len+3 bytes) to RTB_BL ($2187) via SWI UT$CPYB (#109),
        // then call SWI TL$ADDI (#101) with B = menu position!
        for (let i = menuList.length - 1; i >= 0; i--) {
            const descByteLen = (menuList[i].label.length + 3) & 0xFF;
            execItems.push(
                0xCE, { reloc: `MENU_DESC_${i}` },     // LDX  #MENU_DESC_i (relocated by JT)
                0xCC, 0x00, descByteLen,               // LDD  #(len + 3)
                0xDD, 0x41,                            // STD  $41 (UTW_S0 = byte count)
                0xCC, 0x21, 0x87,                      // LDD  #$2187 (RTB_BL destination)
                0x3F, ORG2_SWI_NAMES['UT$CPYB'],       // SWI  UT$CPYB (#109)
                0xC6, menuList[i].pos & 0xFF,          // LDAB #pos
                0x3F, ORG2_SWI_NAMES['TL$ADDI']        // SWI  TL$ADDI (#101)
            );
        }
        execItems.push(
            0x0C,                                      // CLC (Keep device block resident in RAM!)
            0x39                                       // RTS
        );

        execItems.push('VEC_REMOVE:');
        for (let i = 0; i < menuList.length; i++) {
            execItems.push(
                0xCE, { reloc: `MENU_DESC_${i}` },     // LDX  #MENU_DESC_i (relocated by JT)
                0x3F, ORG2_SWI_NAMES['TL$DELI']        // SWI  TL$DELI (#103)
            );
        }
        execItems.push(
            0x0C,                                      // CLC
            0x39                                       // RTS
        );

        // --- D. Relocated Runtime State Variables inside execBlock ---
        execItems.push(
            'RAM_BASE_VAR:', { reloc: 0x0000 },        // Relocated by JT to 0x0000 + ramBase = ramBase!
            'SAVED_SP_VAR:', 0x00, 0x00,               // Saves OS hardware stack pointer SP on entry
            'VM_DSP_VAR:', 0x00, 0x00,                 // Data Stack Pointer (immune to OS TAA/SWI clobbering)
            'VM_RSP_VAR:', 0x00, 0x00,                 // Return Stack Pointer
            'VM_IP_VAR:', 0x00, 0x00,                  // Forth Instruction Pointer
            'VM_CACHE_START_VAR:', 0xFF, 0xFF,         // Active 32-byte pack cache start offset ($FFFF = invalid)
            'VM_CACHE_PTR_VAR:', 0x00, 0x00,           // Relocated RAM address of 32-byte CACHE_BUF
            'VM_BOOT_SLOT_VAR:', 0x01,                 // Booted pack slot number (1=B:, 2=C:, 3=D:)
            'VM_STR_TOGGLE_VAR:', 0x00,                // Rotating string buffer toggle (0 or 64)
            'BASE_VAR:', 0x00, 0x0A,                   // Numeric BASE (10 = decimal)
            'HERE_VAR:', (nextVarRamAddr >> 8) & 0xFF, nextVarRamAddr & 0xFF
        );

        // --- E. Menu Entry Runners (MENU_RUNNER_0 .. MENU_RUNNER_{N-1}) ---
        // When user presses EXE on a menu item, OS MN$DISP jumps to MENU_RUNNER_i!
        for (let i = 0; i < menuList.length; i++) {
            execItems.push(
                `MENU_RUNNER_${i}:`,
                0xCC, `RUNNER_IP_PATCH_${i}:`, 0x00, 0x00 // LDD #initial_ip_i (patched after threads emitted)
            );
            if (i < menuList.length - 1) {
                execItems.push(0x7E, { reloc: 'FORTH_VM_START' });
            }
        }

        // --- F. Forth Virtual Machine Startup & Inner Interpreter (FORTH_VM_START, NEXT) ---
        execItems.push(
            'FORTH_VM_START:',
            0xBF, { reloc: 'SAVED_SP_VAR' },           // STS SAVED_SP_VAR (save OS hardware stack pointer!)
            0xFD, { reloc: 'VM_IP_VAR' },              // STD VM_IP_VAR (initial Forth instruction pointer)
            0xFE, { reloc: 'RAM_BASE_VAR' },           // LDX RAM_BASE_VAR (X = ramBase)
            0xE6, 0x02,                                // LDAB 2,X (DV$BOOT stored active pack slot 1..3 at ramBase+2!)
            0xF7, { reloc: 'VM_BOOT_SLOT_VAR' },       // STAB VM_BOOT_SLOT_VAR
            0xCE, { reloc: 'DSTACK_BUF' },             // LDX #DSTACK_BUF
            0xFF, { reloc: 'VM_DSP_VAR' },             // STX VM_DSP_VAR
            0xCE, { reloc: 'RSTACK_BUF' },             // LDX #RSTACK_BUF
            0xFF, { reloc: 'VM_RSP_VAR' },             // STX VM_RSP_VAR
            0xCE, { reloc: 'CACHE_BUF' },              // LDX #CACHE_BUF
            0xFF, { reloc: 'VM_CACHE_PTR_VAR' },       // STX VM_CACHE_PTR_VAR
            0xCE, 0xFF, 0xFF,                          // LDX #$FFFF (invalidate pack cache)
            0xFF, { reloc: 'VM_CACHE_START_VAR' },     // STX VM_CACHE_START_VAR
            0x7F, { reloc: 'VM_STR_TOGGLE_VAR' },      // CLR VM_STR_TOGGLE_VAR
            0xCC, 0x00, 0x0A,                          // LDD #10
            0xFD, { reloc: 'BASE_VAR' }                // STD BASE_VAR
        );

        // If target is LZ / LZ64, ensure 4-line (20x4) mode via SWI DP$MSET (#130) when running on LZ hardware ($FFE8 bit 3)
        if (profile.lcdRows === 4) {
            execItems.push(
                0xB6, 0xFF, 0xE8,                      // LDAA $FFE8 (ROM machine type byte)
                0x85, 0x08,                            // BITA #$08 (LZ/LZ64 has bit 3 set)
                'BEQ', 'SKIP_LZ_MSET',
                0x86, 0x01,                            // LDAA #$01 (4-line 20x4 mode)
                0x3F, ORG2_SWI_NAMES['DP$MSET'],       // SWI DP$MSET (#130)
                'SKIP_LZ_MSET:'
            );
        }

        // Clear screen and home cursor at startup via SWI DP$EMIT (#16) with A = 12 (Form Feed)
        execItems.push(
            0x86, 0x0C,                                // LDAA #$0C (CLS)
            0x3F, ORG2_SWI_NAMES['DP$EMIT']            // SWI DP$EMIT (#16)
        );

        // Inner Interpreter NEXT:
        // Fetches next 16-bit token from Z_IP:
        //  - Bit 15 == 0 (0x0000..0x7FFF): Native primitive offset inside execBlock -> JMP (Z_RAM_BASE + tok)
        //  - Bit 15 == 1 (0x8000 | off):   Colon word thread at offset `off` -> push Z_IP to RSP, Z_IP = off, loop NEXT
        execItems.push(
            'NEXT:',
            'BSR', 'FETCH_IP_WORD',                    // D = 16-bit token at VM_IP_VAR (and VM_IP_VAR += 2)
            'DISPATCH_TOK:',
            0x4D,                                      // TSTA (check bit 15)
            'BMI', 'DOCOL_INLINE',                     // If bit 15 == 1, inline DOCOL!
            0xF3, { reloc: 'RAM_BASE_VAR' },           // ADDD RAM_BASE_VAR (relocate native primitive offset)
            0xDD, ORG2_ZP.SCRATCH,                     // STD Z_SCRATCH
            0xDE, ORG2_ZP.SCRATCH,                     // LDX Z_SCRATCH
            0x6E, 0x00,                                // JMP 0,X
            'DOCOL_INLINE:',
            0x84, 0x7F,                                // ANDA #$7F (strip bit 15 -> D = callee thread offset)
            0xDD, ORG2_ZP.SCRATCH,                     // STD Z_SCRATCH
            0xFE, { reloc: 'VM_RSP_VAR' },             // LDX VM_RSP_VAR
            0xFC, { reloc: 'VM_IP_VAR' },              // LDD VM_IP_VAR (caller return IP)
            0xED, 0x00,                                // STD 0,X
            0x08, 0x08,                                // INX; INX
            0xFF, { reloc: 'VM_RSP_VAR' },             // STX VM_RSP_VAR
            0xDC, ORG2_ZP.SCRATCH,                     // LDD Z_SCRATCH (callee thread offset)
            0xFD, { reloc: 'VM_IP_VAR' },              // STD VM_IP_VAR
            'BRA', 'NEXT'
        );

        // --- G. FETCH_IP_WORD (Mode B Streaming vs Mode A RAM-Resident) ---
        if (isStreaming) {
            execItems.push(
                'FETCH_IP_WORD:',
                0xFC, { reloc: 'VM_IP_VAR' },          // LDD VM_IP_VAR
                0xDD, ORG2_ZP.SCRATCH,                 // STD Z_SCRATCH (target pack offset)
                0xC3, 0x00, 0x02,                      // ADDD #2
                0xFD, { reloc: 'VM_IP_VAR' },          // STD VM_IP_VAR (VM_IP_VAR += 2)
                0xDC, ORG2_ZP.SCRATCH,                 // LDD Z_SCRATCH
                0xB3, { reloc: 'VM_CACHE_START_VAR' }, // SUBD VM_CACHE_START_VAR
                'BCS', 'CACHE_MISS',                   // target < VM_CACHE_START_VAR -> miss
                0x4D,                                  // TSTA
                'BNE', 'CACHE_MISS',                   // offset >= 256 -> miss
                0xC1, 30,                              // CMPB #30 (2-byte word at 0..30 fits inside 32-byte cache!)
                'BHI', 'CACHE_MISS',                   // offset > 30 -> miss
                0xFE, { reloc: 'VM_CACHE_PTR_VAR' },   // LDX VM_CACHE_PTR_VAR
                0x3A,                                  // ABX (X = cache_buf + offset)
                0xEC, 0x00,                            // LDD 0,X
                0x39,                                  // RTS
                'CACHE_MISS:',
                0xDC, ORG2_ZP.SCRATCH,                 // LDD Z_SCRATCH
                0xFD, { reloc: 'VM_CACHE_START_VAR' }, // STD VM_CACHE_START_VAR
                0xF6, { reloc: 'VM_BOOT_SLOT_VAR' },   // LDAB VM_BOOT_SLOT_VAR
                0x4F,                                  // CLRA
                0x3F, ORG2_SWI_NAMES['PK$SETP'],       // SWI PK$SETP (#98)
                0xFE, { reloc: 'VM_CACHE_START_VAR' }, // LDX VM_CACHE_START_VAR
                0x5F,                                  // CLRB (high byte of 24-bit pack offset = 0)
                0x3F, ORG2_SWI_NAMES['PK$SADD'],       // SWI PK$SADD (#96)
                0xFE, { reloc: 'VM_CACHE_PTR_VAR' },   // LDX VM_CACHE_PTR_VAR
                0xCC, 0x00, 0x20,                      // LDD #$0020 (32 bytes)
                0x3F, ORG2_SWI_NAMES['PK$READ'],       // SWI PK$READ (#94)
                0xFE, { reloc: 'VM_CACHE_PTR_VAR' },   // LDX VM_CACHE_PTR_VAR
                0xEC, 0x00,                            // LDD 0,X
                0x39                                   // RTS
            );
        } else {
            // Mode A (RAM-Resident): VM_IP_VAR is relative offset inside execBlock
            execItems.push(
                'FETCH_IP_WORD:',
                0xFC, { reloc: 'VM_IP_VAR' },          // LDD VM_IP_VAR
                0xC3, 0x00, 0x02,                      // ADDD #2
                0xFD, { reloc: 'VM_IP_VAR' },          // STD VM_IP_VAR
                0x83, 0x00, 0x02,                      // SUBD #2
                0xF3, { reloc: 'RAM_BASE_VAR' },       // ADDD RAM_BASE_VAR
                0xDD, ORG2_ZP.SCRATCH,                 // STD Z_SCRATCH
                0xDE, ORG2_ZP.SCRATCH,                 // LDX Z_SCRATCH
                0xEC, 0x00,                            // LDD 0,X
                0x39                                   // RTS
            );
        }

        // --- H. Core Data Stack Helpers (POP_D, POP_2, PUSH_D, PUSH_NEXT, PUSH_TRUE, PUSH_FALSE) ---
        execItems.push(
            'POP_2:',
            'BSR', 'POP_D',                            // Top of stack -> D
            0xDD, ORG2_ZP.TOS,                         // Save top of stack in Z_TOS
            // Fall through into POP_D to pop second item into D!
            'POP_D:',
            0xFE, { reloc: 'VM_DSP_VAR' },             // LDX VM_DSP_VAR
            0x09, 0x09,                                // DEX; DEX
            0xFF, { reloc: 'VM_DSP_VAR' },             // STX VM_DSP_VAR
            0xEC, 0x00,                                // LDD 0,X
            0x39,                                      // RTS

            'PUSH_D:',
            0xFE, { reloc: 'VM_DSP_VAR' },             // LDX VM_DSP_VAR
            0xED, 0x00,                                // STD 0,X
            0x08, 0x08,                                // INX; INX
            0xFF, { reloc: 'VM_DSP_VAR' },             // STX VM_DSP_VAR
            0x39,                                      // RTS

            'PUSH_TRUE:',
            0xCC, 0xFF, 0xFF,                          // LDD #$FFFF (-1)
            'BRA', 'PUSH_NEXT',

            'PUSH_FALSE:',
            0x4F, 0x5F,                                // CLRA; CLRB (0)
            // Fall through to PUSH_NEXT!
            'PUSH_NEXT:',
            'BSR', 'PUSH_D',
            0x7E, { reloc: 'NEXT' }                    // JMP NEXT
        );

        // --- I. Shared Helpers (READ_INLINE_STR, DIVMOD16) ---
        if (usedWords.has('(.")') || usedWords.has('(,")') || usedWords.has('(C")')) {
            execItems.push(
                'READ_INLINE_STR:',
                // Select alternating 64-byte buffer inside STR_POOL (0 or 64)
                0xCE, { reloc: 'STR_POOL' },           // LDX #STR_POOL
                0xF6, { reloc: 'VM_STR_TOGGLE_VAR' },  // LDAB VM_STR_TOGGLE_VAR
                0x3A,                                  // ABX (X = STR_POOL + toggle)
                0xC8, 0x40,                            // EORB #$40 (flip 0 <-> 64 for next string)
                0xF7, { reloc: 'VM_STR_TOGGLE_VAR' },  // STAB VM_STR_TOGGLE_VAR
                0xDF, ORG2_ZP.NOS,                     // STX Z_NOS (base of counted string buffer)
                0xBD, { reloc: 'FETCH_IP_WORD' },      // JSR FETCH_IP_WORD -> B = string length
                0xDE, ORG2_ZP.NOS,                     // LDX Z_NOS
                0xE7, 0x00,                            // STAB 0,X (store length byte at c-addr[0])
                0x08,                                  // INX (X = c-addr + 1)
                0xDF, ORG2_ZP.TOS,                     // STX Z_TOS (write cursor)
                0x5D,                                  // TSTB
                'BEQ', 'STR_RD_DONE',
                0x5C,                                  // INCB
                0x54,                                  // LSRB (word count = (len + 1) >> 1)
                0xD7, ORG2_ZP.SCRATCH2,                // STAB Z_SCRATCH2 (word counter)
                'STR_RD_LP:',
                0xBD, { reloc: 'FETCH_IP_WORD' },      // JSR FETCH_IP_WORD -> A = ch0, B = ch1
                0xDE, ORG2_ZP.TOS,                     // LDX Z_TOS
                0xED, 0x00,                            // STD 0,X
                0x08, 0x08,                            // INX; INX
                0xDF, ORG2_ZP.TOS,                     // STX Z_TOS
                0x7A, 0x00, ORG2_ZP.SCRATCH2,          // DEC Z_SCRATCH2
                'BNE', 'STR_RD_LP',
                'STR_RD_DONE:',
                0xDE, ORG2_ZP.NOS,                     // LDX Z_NOS (returns X = c-addr)
                0xE6, 0x00,                            // LDAB 0,X (B = len)
                0x3A,                                  // ABX
                0x6F, 0x01,                            // CLR 1,X (null-terminate after last char)
                0xDE, ORG2_ZP.NOS,                     // LDX Z_NOS (X = c-addr)
                0x39                                   // RTS
            );
        }

        const needsDivMod = ['/', 'MOD', '/MOD', '.', 'U.', '?'].some(w => usedWords.has(w));
        if (needsDivMod) {
            // Unsigned 16-bit division: Dividend in D, Divisor in Z_TOS ($E8..$E9)
            // Returns: Quotient in Z_NOS ($EA..$EB), Remainder in D
            execItems.push(
                'DIVMOD16:',
                0xDD, ORG2_ZP.NOS,                     // STD Z_NOS (dividend / shifting quotient)
                0x4F, 0x5F,                            // CLRA; CLRB (remainder = 0)
                0xCE, 0x00, 16,                        // LDX #16 (16 bits)
                'DIV16_LP:',
                0x78, 0x00, ORG2_ZP.NOS + 1,           // ASL Z_NOS+1
                0x79, 0x00, ORG2_ZP.NOS,               // ROL Z_NOS
                0x59,                                  // ROLB
                0x49,                                  // ROLA
                0x93, ORG2_ZP.TOS,                     // SUBD Z_TOS
                'BCC', 'DIV16_FIT',
                0xD3, ORG2_ZP.TOS,                     // ADDD Z_TOS (restore remainder)
                'BRA', 'DIV16_NXT',
                'DIV16_FIT:',
                0x7C, 0x00, ORG2_ZP.NOS + 1,           // INC Z_NOS+1 (set quotient bit 0)
                'DIV16_NXT:',
                0x09,                                  // DEX
                'BNE', 'DIV16_LP',
                0x39                                   // RTS
            );
        }

        // --- J. Emit Native Primitives into execBlock ---
        const primitiveSymMap = {}; // wordName -> labelName in execItems
        let primCounter = 0;

        const addPrimitive = (names, bodyItems, force = false) => {
            const list = Array.isArray(names) ? names : [names];
            if (!force && !list.some(n => usedWords.has(n))) return null;
            const lbl = `PRIM_${primCounter++}`;
            relocLabelSet.add(lbl);
            execItems.push(`${lbl}:`);
            for (const it of bodyItems) execItems.push(it);
            for (const n of list) primitiveSymMap[n] = lbl;
            return lbl;
        };

        // 1. Control & Thread Primitives: EXIT, (LIT), (BRANCH), (0BRANCH), EXECUTE
        addPrimitive('EXIT', [
            0xFE, { reloc: 'VM_RSP_VAR' },             // LDX VM_RSP_VAR
            0x8C, { reloc: 'RSTACK_BUF' },             // CPX #RSTACK_BUF (is Return Stack empty?)
            'BLS', 'EXIT_TO_OS',
            0x09, 0x09,                                // DEX; DEX
            0xFF, { reloc: 'VM_RSP_VAR' },             // STX VM_RSP_VAR
            0xEC, 0x00,                                // LDD 0,X
            0xFD, { reloc: 'VM_IP_VAR' },              // STD VM_IP_VAR
            0x7E, { reloc: 'NEXT' },                   // JMP NEXT
            'EXIT_TO_OS:',
            0xBE, { reloc: 'SAVED_SP_VAR' },           // LDS SAVED_SP_VAR (restore OS stack pointer!)
            0x3F, ORG2_SWI_NAMES['KB$FLSH'],           // SWI KB$FLSH (#71: flush pending keystrokes)
            0x4F, 0x5F,                                // CLRA; CLRB (D = 0, clean status)
            0x0C,                                      // CLC (no error)
            0x39                                       // RTS (return to Organiser II Top-Level Menu!)
        ], true);

        addPrimitive('(LIT)', [
            0xBD, { reloc: 'FETCH_IP_WORD' },          // JSR FETCH_IP_WORD
            0x7E, { reloc: 'PUSH_NEXT' }               // JMP PUSH_NEXT
        ], true);

        addPrimitive('(BRANCH)', [
            0xBD, { reloc: 'FETCH_IP_WORD' },          // JSR FETCH_IP_WORD (branch target offset)
            0xFD, { reloc: 'VM_IP_VAR' },              // STD VM_IP_VAR
            0x7E, { reloc: 'NEXT' }                    // JMP NEXT
        ], true);

        addPrimitive('(0BRANCH)', [
            0xBD, { reloc: 'POP_D' },                  // JSR POP_D (pop flag)
            0x83, 0x00, 0x00,                          // SUBD #0
            'BEQ', 'ZBR_TAKE',
            0xBD, { reloc: 'FETCH_IP_WORD' },          // Discard branch target word
            0x7E, { reloc: 'NEXT' },
            'ZBR_TAKE:',
            0xBD, { reloc: 'FETCH_IP_WORD' },
            0xFD, { reloc: 'VM_IP_VAR' },
            0x7E, { reloc: 'NEXT' }
        ], true);

        addPrimitive('EXECUTE', [
            0xBD, { reloc: 'POP_D' },                  // JSR POP_D (pop execution token into D)
            0x7E, { reloc: 'DISPATCH_TOK' }            // JMP DISPATCH_TOK (handles both primitive & colon tokens!)
        ]);

        // 2. Definite Loops & Return Stack: (DO), (LOOP), (+LOOP), I, R@, J, LEAVE, >R, R>
        addPrimitive('(DO)', [
            0xBD, { reloc: 'POP_2' },                  // start in Z_TOS, limit in D
            0xFE, { reloc: 'VM_RSP_VAR' },
            0xED, 0x00,                                // 0,X = limit
            0xDC, ORG2_ZP.TOS,
            0xED, 0x02,                                // 2,X = index
            0x08, 0x08, 0x08, 0x08,                    // RSP += 4
            0xFF, { reloc: 'VM_RSP_VAR' },
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('(LOOP)', [
            0xFE, { reloc: 'VM_RSP_VAR' },
            0x09, 0x09, 0x09, 0x09,                    // X = RSP - 4
            0xEC, 0x02,                                // D = index
            0xC3, 0x00, 0x01,                          // D = index + 1
            0xED, 0x02,                                // store new index
            0xA3, 0x00,                                // SUBD 0,X (index - limit)
            'BLT', 'LP_AGAIN',
            0xFF, { reloc: 'VM_RSP_VAR' },             // unloop: RSP = RSP - 4
            0xBD, { reloc: 'FETCH_IP_WORD' },          // skip branch target
            0x7E, { reloc: 'NEXT' },
            'LP_AGAIN:',
            0xBD, { reloc: 'FETCH_IP_WORD' },
            0xFD, { reloc: 'VM_IP_VAR' },
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('(+LOOP)', [
            0xBD, { reloc: 'POP_D' },                  // D = increment
            0xDD, ORG2_ZP.TOS,
            0xFE, { reloc: 'VM_RSP_VAR' },
            0x09, 0x09, 0x09, 0x09,
            0xEC, 0x02,                                // D = index
            0xD3, ORG2_ZP.TOS,                         // D = index + inc
            0xED, 0x02,
            0xA3, 0x00,                                // SUBD limit
            0x7D, 0x00, ORG2_ZP.TOS,                   // TST inc high byte
            'BMI', 'PLP_NEG',
            'BLT', 'PLP_AGAIN',
            'BRA', 'PLP_DONE',
            'PLP_NEG:',
            'BGE', 'PLP_AGAIN',
            'PLP_DONE:',
            0xFF, { reloc: 'VM_RSP_VAR' },
            0xBD, { reloc: 'FETCH_IP_WORD' },
            0x7E, { reloc: 'NEXT' },
            'PLP_AGAIN:',
            0xBD, { reloc: 'FETCH_IP_WORD' },
            0xFD, { reloc: 'VM_IP_VAR' },
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive(['I', 'R@'], [
            0xFE, { reloc: 'VM_RSP_VAR' },
            0x09, 0x09,
            0xEC, 0x00,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('J', [
            0xFE, { reloc: 'VM_RSP_VAR' },
            0x09, 0x09, 0x09, 0x09, 0x09, 0x09,
            0xEC, 0x00,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('LEAVE', [
            0xFE, { reloc: 'VM_RSP_VAR' },
            0x09, 0x09, 0x09, 0x09,
            0xEC, 0x00,                                // limit
            0xED, 0x02,                                // index = limit
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('>R', [
            0xBD, { reloc: 'POP_D' },
            0xFE, { reloc: 'VM_RSP_VAR' },
            0xED, 0x00,
            0x08, 0x08,
            0xFF, { reloc: 'VM_RSP_VAR' },
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('R>', [
            0xFE, { reloc: 'VM_RSP_VAR' },
            0x09, 0x09,
            0xFF, { reloc: 'VM_RSP_VAR' },
            0xEC, 0x00,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        // 3. Fundamental Organiser II OS Service Call: SWI ( d x swi# -- d_out x_out c_flag )
        addPrimitive('SWI', [
            0xBD, { reloc: 'POP_D' },                  // D = swi# (B = 0..255)
            0xF7, { reloc: 'SWI_DYN_OP', addend: 1 },  // STAB SWI_DYN_OP+1 (patch SWI vector byte in RAM!)
            0xBD, { reloc: 'POP_D' },                  // D = x_in
            0xDD, ORG2_ZP.TOS,                         // Z_TOS = x_in
            0xBD, { reloc: 'POP_D' },                  // D = d_in
            0xDE, ORG2_ZP.TOS,                         // LDX Z_TOS (X = x_in, D = d_in)
            'SWI_DYN_OP:',
            0x3F, 0x00,                                // SWI <patched_vec>
            // Capture D_out, X_out, and Carry flag C immediately
            0xDF, ORG2_ZP.TOS,                         // Z_TOS = x_out
            0xDD, ORG2_ZP.NOS,                         // Z_NOS = d_out
            0x07,                                      // TPA (A = CCR)
            0x84, 0x01,                                // ANDA #$01 (isolate Carry flag C)
            0x16,                                      // TAB (B = c_flag)
            0x4F,                                      // CLRA (D = 0 or 1)
            0xDD, ORG2_ZP.SCRATCH,                     // Z_SCRATCH = c_flag
            // Invalidate pack streaming cache in case SWI modified pack state
            0xCE, 0xFF, 0xFF,
            0xFF, { reloc: 'VM_CACHE_START_VAR' },
            // Push d_out, x_out, c_flag onto Data Stack
            0xDC, ORG2_ZP.NOS,                         // D = d_out
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.TOS,                         // D = x_out
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.SCRATCH,                     // D = c_flag
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        // 4. Stack Manipulation Primitives
        addPrimitive('DROP', [
            0xBD, { reloc: 'POP_D' },
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('DUP', [
            0xFE, { reloc: 'VM_DSP_VAR' },
            0x09, 0x09,
            0xEC, 0x00,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('?DUP', [
            0xFE, { reloc: 'VM_DSP_VAR' },
            0x09, 0x09,
            0xEC, 0x00,
            'BEQ', 'QDUP_SKIP',
            0x7E, { reloc: 'PUSH_NEXT' },
            'QDUP_SKIP:',
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('SWAP', [
            0xBD, { reloc: 'POP_2' },                  // top in Z_TOS, 2nd in D
            0xDD, ORG2_ZP.NOS,
            0xDC, ORG2_ZP.TOS,
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.NOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('OVER', [
            0xFE, { reloc: 'VM_DSP_VAR' },
            0x09, 0x09, 0x09, 0x09,
            0xEC, 0x00,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('ROT', [
            0xBD, { reloc: 'POP_2' },                  // n3 in Z_TOS, n2 in D
            0xDD, ORG2_ZP.NOS,                         // n2 in Z_NOS
            0xBD, { reloc: 'POP_D' },                  // n1 in D
            0xDD, ORG2_ZP.SCRATCH,                     // n1 in Z_SCRATCH
            0xDC, ORG2_ZP.NOS,
            0xBD, { reloc: 'PUSH_D' },                 // push n2
            0xDC, ORG2_ZP.TOS,
            0xBD, { reloc: 'PUSH_D' },                 // push n3
            0xDC, ORG2_ZP.SCRATCH,                     // push n1
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('-ROT', [
            0xBD, { reloc: 'POP_2' },                  // n3 in Z_TOS, n2 in D
            0xDD, ORG2_ZP.NOS,
            0xBD, { reloc: 'POP_D' },                  // n1 in D
            0xDD, ORG2_ZP.SCRATCH,
            0xDC, ORG2_ZP.TOS,
            0xBD, { reloc: 'PUSH_D' },                 // push n3
            0xDC, ORG2_ZP.SCRATCH,
            0xBD, { reloc: 'PUSH_D' },                 // push n1
            0xDC, ORG2_ZP.NOS,                         // push n2
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('NIP', [
            0xBD, { reloc: 'POP_2' },                  // top in Z_TOS, 2nd in D
            0xDC, ORG2_ZP.TOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('TUCK', [
            0xBD, { reloc: 'POP_2' },                  // top in Z_TOS, 2nd in D
            0xDD, ORG2_ZP.NOS,
            0xDC, ORG2_ZP.TOS,
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.NOS,
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.TOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('2DUP', [
            0xFE, { reloc: 'VM_DSP_VAR' },
            0x09, 0x09, 0x09, 0x09,
            0xEC, 0x00,
            0xDD, ORG2_ZP.TOS,
            0xEC, 0x02,
            0xDD, ORG2_ZP.NOS,
            0xDC, ORG2_ZP.TOS,
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.NOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('2DROP', [
            0xBD, { reloc: 'POP_2' },
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('2SWAP', [
            0xBD, { reloc: 'POP_2' },                  // d2_hi in Z_TOS, d2_lo in D
            0xDD, ORG2_ZP.NOS,                         // save d2_lo in Z_NOS
            0xDC, ORG2_ZP.TOS,                         // load d2_hi before next POP_2 overwrites Z_TOS
            0xDD, ORG2_ZP.SCRATCH,                     // save d2_hi in Z_SCRATCH
            0xBD, { reloc: 'POP_2' },                  // d1_hi in Z_TOS, d1_lo in D
            0xDD, ORG2_ZP.SCRATCH2,                    // save d1_lo in Z_SCRATCH2
            0xDC, ORG2_ZP.NOS,                         // d2_lo
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.SCRATCH,                     // d2_hi
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.SCRATCH2,                    // d1_lo
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.TOS,                         // d1_hi
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('2OVER', [
            0xFE, { reloc: 'VM_DSP_VAR' },
            0x09, 0x09, 0x09, 0x09, 0x09, 0x09, 0x09, 0x09,
            0xEC, 0x00,
            0xDD, ORG2_ZP.TOS,
            0xEC, 0x02,
            0xDD, ORG2_ZP.NOS,
            0xDC, ORG2_ZP.TOS,
            0xBD, { reloc: 'PUSH_D' },
            0xDC, ORG2_ZP.NOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('DEPTH', [
            0xFC, { reloc: 'VM_DSP_VAR' },
            0x83, { reloc: 'DSTACK_BUF' },             // SUBD #DSTACK_BUF
            0x04,                                      // LSRD (divide bytes by 2)
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('PICK', [
            0xBD, { reloc: 'POP_D' },                  // n in D
            0x5C,                                      // INCB (n + 1)
            0x58,                                      // ASLB ((n + 1) * 2)
            0xDD, ORG2_ZP.TOS,
            0x4F,                                      // CLRA
            0xD7, ORG2_ZP.TOS + 1,
            0x97, ORG2_ZP.TOS,
            0xFC, { reloc: 'VM_DSP_VAR' },
            0x93, ORG2_ZP.TOS,
            0xDD, ORG2_ZP.SCRATCH,
            0xDE, ORG2_ZP.SCRATCH,
            0xEC, 0x00,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        // 5. Arithmetic & Bitwise Primitives
        addPrimitive('+', [
            0xBD, { reloc: 'POP_2' },
            0xD3, ORG2_ZP.TOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('-', [
            0xBD, { reloc: 'POP_2' },
            0x93, ORG2_ZP.TOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('1+', [
            0xBD, { reloc: 'POP_D' },
            0xC3, 0x00, 0x01,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('1-', [
            0xBD, { reloc: 'POP_D' },
            0x83, 0x00, 0x01,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('2+', [
            0xBD, { reloc: 'POP_D' },
            0xC3, 0x00, 0x02,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('2-', [
            0xBD, { reloc: 'POP_D' },
            0x83, 0x00, 0x02,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('2*', [
            0xBD, { reloc: 'POP_D' },
            0x05,                                      // ASLD
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('2/', [
            0xBD, { reloc: 'POP_D' },
            0x47,                                      // ASRA
            0x56,                                      // RORB
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive(['NEGATE', 'MINUS'], [
            0xBD, { reloc: 'POP_D' },
            0xDD, ORG2_ZP.TOS,
            0x4F, 0x5F,
            0x93, ORG2_ZP.TOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('ABS', [
            0xBD, { reloc: 'POP_D' },
            0x4D,
            'BPL', 'ABS_POS',
            0xDD, ORG2_ZP.TOS,
            0x4F, 0x5F,
            0x93, ORG2_ZP.TOS,
            'ABS_POS:',
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('MIN', [
            0xBD, { reloc: 'POP_2' },
            0x93, ORG2_ZP.TOS,
            'BLT', 'MIN_D',
            0xDC, ORG2_ZP.TOS,
            0x7E, { reloc: 'PUSH_NEXT' },
            'MIN_D:',
            0xD3, ORG2_ZP.TOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('MAX', [
            0xBD, { reloc: 'POP_2' },
            0x93, ORG2_ZP.TOS,
            'BGT', 'MAX_D',
            0xDC, ORG2_ZP.TOS,
            0x7E, { reloc: 'PUSH_NEXT' },
            'MAX_D:',
            0xD3, ORG2_ZP.TOS,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('*', [
            // 16x16 -> 16-bit multiplication using HD6303 hardware MUL (A * B -> D)
            0xBD, { reloc: 'POP_2' },                  // multiplier in Z_TOS, multiplicand in D
            0xDD, ORG2_ZP.NOS,
            0x96, ORG2_ZP.NOS + 1,                     // A = n1_lo
            0xD6, ORG2_ZP.TOS + 1,                     // B = n2_lo
            0x3D,                                      // MUL (D = n1_lo * n2_lo)
            0xDD, ORG2_ZP.SCRATCH,
            0x96, ORG2_ZP.NOS,                         // A = n1_hi
            0xD6, ORG2_ZP.TOS + 1,                     // B = n2_lo
            0x3D,                                      // MUL
            0xDB, ORG2_ZP.SCRATCH,
            0xD7, ORG2_ZP.SCRATCH,
            0x96, ORG2_ZP.NOS + 1,                     // A = n1_lo
            0xD6, ORG2_ZP.TOS,                         // B = n2_hi
            0x3D,                                      // MUL
            0xDB, ORG2_ZP.SCRATCH,
            0x17,                                      // TBA (A = high byte)
            0xD6, ORG2_ZP.SCRATCH + 1,                 // B = low byte
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('/', [
            0xBD, { reloc: 'POP_2' },                  // divisor in Z_TOS, dividend in D
            0xBD, { reloc: 'DIVMOD16' },
            0xDC, ORG2_ZP.NOS,                         // quotient in Z_NOS
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('MOD', [
            0xBD, { reloc: 'POP_2' },                  // divisor in Z_TOS, dividend in D
            0xBD, { reloc: 'DIVMOD16' },               // remainder in D
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('/MOD', [
            0xBD, { reloc: 'POP_2' },
            0xBD, { reloc: 'DIVMOD16' },
            0xBD, { reloc: 'PUSH_D' },                 // push remainder
            0xDC, ORG2_ZP.NOS,                         // push quotient
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('AND', [
            0xBD, { reloc: 'POP_2' },
            0x94, ORG2_ZP.TOS,
            0xD4, ORG2_ZP.TOS + 1,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('OR', [
            0xBD, { reloc: 'POP_2' },
            0x9A, ORG2_ZP.TOS,
            0xDA, ORG2_ZP.TOS + 1,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('XOR', [
            0xBD, { reloc: 'POP_2' },
            0x98, ORG2_ZP.TOS,
            0xD8, ORG2_ZP.TOS + 1,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('INVERT', [
            0xBD, { reloc: 'POP_D' },
            0x43,                                      // COMA
            0x53,                                      // COMB
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        // 6. Comparison Primitives
        addPrimitive('=', [
            0xBD, { reloc: 'POP_2' },
            0x93, ORG2_ZP.TOS,
            'BEQ', 'CMP_EQ_T',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_EQ_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('<>', [
            0xBD, { reloc: 'POP_2' },
            0x93, ORG2_ZP.TOS,
            'BNE', 'CMP_NE_T',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_NE_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('<', [
            0xBD, { reloc: 'POP_2' },
            0x93, ORG2_ZP.TOS,
            'BLT', 'CMP_LT_T',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_LT_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('>', [
            0xBD, { reloc: 'POP_2' },
            0x93, ORG2_ZP.TOS,
            'BGT', 'CMP_GT_T',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_GT_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('U<', [
            0xBD, { reloc: 'POP_2' },
            0x93, ORG2_ZP.TOS,
            'BCS', 'CMP_ULT_T',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_ULT_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('U>', [
            0xBD, { reloc: 'POP_2' },
            0x93, ORG2_ZP.TOS,
            'BEQ', 'CMP_UGT_F',
            'BCC', 'CMP_UGT_T',
            'CMP_UGT_F:',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_UGT_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive(['0=', 'NOT'], [
            0xBD, { reloc: 'POP_D' },
            0x83, 0x00, 0x00,
            'BEQ', 'CMP_Z_T',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_Z_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('0<>', [
            0xBD, { reloc: 'POP_D' },
            0x83, 0x00, 0x00,
            'BNE', 'CMP_NZ_T',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_NZ_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('0<', [
            0xBD, { reloc: 'POP_D' },
            0x4D,
            'BMI', 'CMP_NEG_T',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_NEG_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('0>', [
            0xBD, { reloc: 'POP_D' },
            0x83, 0x00, 0x00,
            'BGT', 'CMP_POS_T',
            0x7E, { reloc: 'PUSH_FALSE' },
            'CMP_POS_T:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('TRUE', [
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('FALSE', [
            0x7E, { reloc: 'PUSH_FALSE' }
        ]);

        // 7. Memory Access Primitives (@, !, +!, C@, C!, CMOVE, FILL, ERASE, BLANKS, COUNT, BL, HERE, PAD, BASE)
        addPrimitive('!', [
            0xBD, { reloc: 'POP_2' },                  // addr in Z_TOS, val in D
            0xDE, ORG2_ZP.TOS,
            0xED, 0x00,
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('C!', [
            0xBD, { reloc: 'POP_2' },                  // addr in Z_TOS, char in B
            0xDE, ORG2_ZP.TOS,
            0xE7, 0x00,
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('+!', [
            0xBD, { reloc: 'POP_2' },                  // addr in Z_TOS, n in D
            0xDE, ORG2_ZP.TOS,
            0xE3, 0x00,
            0xED, 0x00,
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('@', [
            0xBD, { reloc: 'POP_D' },
            0xDD, ORG2_ZP.TOS,
            0xDE, ORG2_ZP.TOS,
            0xEC, 0x00,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('C@', [
            0xBD, { reloc: 'POP_D' },
            0xDD, ORG2_ZP.TOS,
            0xDE, ORG2_ZP.TOS,
            0x4F,
            0xE6, 0x00,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('CMOVE', [
            0xBD, { reloc: 'POP_D' },                  // u in D (B = count)
            0xDD, ORG2_ZP.SCRATCH2,                    // count in Z_SCRATCH2
            0xBD, { reloc: 'POP_2' },                  // to in Z_TOS, from in D
            0xDD, ORG2_ZP.NOS,                         // from in Z_NOS
            0xDC, ORG2_ZP.SCRATCH2,
            'BEQ', 'CMV_DONE',
            'CMV_LP:',
            0xDE, ORG2_ZP.NOS,
            0xA6, 0x00,
            0x08,
            0xDF, ORG2_ZP.NOS,
            0xDE, ORG2_ZP.TOS,
            0xA7, 0x00,
            0x08,
            0xDF, ORG2_ZP.TOS,
            0xDE, ORG2_ZP.SCRATCH2,
            0x09,
            0xDF, ORG2_ZP.SCRATCH2,
            'BNE', 'CMV_LP',
            'CMV_DONE:',
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('FILL', [
            0xBD, { reloc: 'POP_D' },                  // fill byte in B
            0xD7, ORG2_ZP.SCRATCH2,
            0xBD, { reloc: 'POP_2' },                  // u in Z_TOS, addr in D
            0xDD, ORG2_ZP.NOS,                         // addr in Z_NOS
            0xDC, ORG2_ZP.TOS,
            'BEQ', 'FILL_DONE',
            'FILL_LP:',
            0xD6, ORG2_ZP.SCRATCH2,
            0xDE, ORG2_ZP.NOS,
            0xE7, 0x00,
            0x08,
            0xDF, ORG2_ZP.NOS,
            0xDE, ORG2_ZP.TOS,
            0x09,
            0xDF, ORG2_ZP.TOS,
            'BNE', 'FILL_LP',
            'FILL_DONE:',
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('ERASE', [
            0xBD, { reloc: 'POP_2' },                  // u in Z_TOS, addr in D
            0xDE, ORG2_ZP.TOS,
            'BEQ', 'ERS_DONE',
            0xDD, ORG2_ZP.NOS,
            'ERS_LP:',
            0xDE, ORG2_ZP.NOS,
            0x6F, 0x00,
            0x08,
            0xDF, ORG2_ZP.NOS,
            0xDE, ORG2_ZP.TOS,
            0x09,
            0xDF, ORG2_ZP.TOS,
            'BNE', 'ERS_LP',
            'ERS_DONE:',
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('BLANKS', [
            0xBD, { reloc: 'POP_2' },                  // u in Z_TOS, addr in D
            0xDE, ORG2_ZP.TOS,
            'BEQ', 'BLK_DONE',
            0xDD, ORG2_ZP.NOS,
            0x86, 0x20,
            'BLK_LP:',
            0xDE, ORG2_ZP.NOS,
            0xA7, 0x00,
            0x08,
            0xDF, ORG2_ZP.NOS,
            0xDE, ORG2_ZP.TOS,
            0x09,
            0xDF, ORG2_ZP.TOS,
            'BNE', 'BLK_LP',
            'BLK_DONE:',
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('COUNT', [
            0xBD, { reloc: 'POP_D' },                  // c-addr in D
            0xDD, ORG2_ZP.TOS,
            0xC3, 0x00, 0x01,                          // c-addr + 1
            0xBD, { reloc: 'PUSH_D' },
            0xDE, ORG2_ZP.TOS,
            0x4F,
            0xE6, 0x00,                                // len = c-addr[0]
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('>CSTR', [
            // Converts ( addr len ) from ," ..." into counted string pointer c-addr (addr - 1)
            0xBD, { reloc: 'POP_2' },                  // len in Z_TOS, addr in D
            0x83, 0x00, 0x01,                          // D = addr - 1 (where length byte is stored!)
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('BL', [
            0xCC, 0x00, 0x20,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('HERE', [
            0xFC, { reloc: 'HERE_VAR' },
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('PAD', [
            0xCE, { reloc: 'STR_POOL', addend: 96 },
            0x18,
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('BASE', [
            0xCC, { reloc: 'BASE_VAR' },
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('DECIMAL', [
            0xCC, 0x00, 0x0A,
            0xFD, { reloc: 'BASE_VAR' },
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('HEX', [
            0xCC, 0x00, 0x10,
            0xFD, { reloc: 'BASE_VAR' },
            0x7E, { reloc: 'NEXT' }
        ]);

        // 8. Display & String Primitives (using Organiser II OS SWIs DP$EMIT #16, DP$PRNT #17, DP$STAT #20)
        addPrimitive(['CLS', 'LCD-CLEAR'], [
            0x86, 0x0C,                                // LDAA #$0C (Form Feed = Clear Screen & Home Cursor)
            0x3F, ORG2_SWI_NAMES['DP$EMIT'],           // SWI DP$EMIT (#16)
            0x7E, { reloc: 'NEXT' }
        ], true);

        addPrimitive('EMIT', [
            0xBD, { reloc: 'POP_D' },                  // char in B
            0x17,                                      // TBA (DP$EMIT takes char in A!)
            0x3F, ORG2_SWI_NAMES['DP$EMIT'],           // SWI DP$EMIT (#16)
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('CR', [
            0x86, 0x0D,                                // LDAA #$0D (CR)
            0x3F, ORG2_SWI_NAMES['DP$EMIT'],
            0x86, 0x0A,                                // LDAA #$0A (LF)
            0x3F, ORG2_SWI_NAMES['DP$EMIT'],
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('SPACE', [
            0x86, 0x20,
            0x3F, ORG2_SWI_NAMES['DP$EMIT'],
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('SPACES', [
            0xBD, { reloc: 'POP_D' },
            0x4D,
            'BMI', 'SPC_DONE',
            0x5D,
            'BEQ', 'SPC_DONE',
            'SPC_LP:',
            0x86, 0x20,
            0x37,                                      // PSHB
            0x3F, ORG2_SWI_NAMES['DP$EMIT'],
            0x33,                                      // PULB
            0x5A,
            'BNE', 'SPC_LP',
            'SPC_DONE:',
            0x7E, { reloc: 'NEXT' }
        ]);

        // LCD-AT ( col row -- ):
        // Computes linear cursor index A = (row * width) + col, B = 0 (cursor off)
        // and calls SWI DP$STAT (#20). Uses $2093 (DPB_WIDE) on LZ/LZ64 ($FFE8 >= 6) or 16 on CM/XP.
        addPrimitive('LCD-AT', [
            0xBD, { reloc: 'POP_2' },                  // row in Z_TOS+1, col in B
            0xD7, ORG2_ZP.SCRATCH,                     // save col in Z_SCRATCH
            0xB6, 0xFF, 0xE8,                          // LDAA $FFE8 (ROM machine type)
            0x81, 0x06,                                // CMPA #$06
            'BCS', 'LCDAT_2LINE',
            0xF6, 0x20, 0x93,                          // LDAB $2093 (DPB_WIDE on LZ/LZ64)
            'BRA', 'LCDAT_MUL',
            'LCDAT_2LINE:',
            0xC6, 16,                                  // LDAB #16 (CM/XP/LA)
            'LCDAT_MUL:',
            0x96, ORG2_ZP.TOS + 1,                     // A = row
            0x3D,                                      // MUL -> B = row * width
            0xDB, ORG2_ZP.SCRATCH,                     // ADDB col -> B = linear cursor position
            0x17,                                      // TBA (A = DPB_CPOS)
            0x5F,                                      // CLRB (B = 0 = cursor off)
            0x3F, ORG2_SWI_NAMES['DP$STAT'],           // SWI DP$STAT (#20)
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive(['LCD-PRINT', 'TYPE'], [
            0xBD, { reloc: 'POP_2' },                  // len in Z_TOS+1, addr in D
            0xDD, ORG2_ZP.SCRATCH,
            0xDE, ORG2_ZP.SCRATCH,                     // X = addr
            0xD6, ORG2_ZP.TOS + 1,                     // B = len
            0x3F, ORG2_SWI_NAMES['DP$PRNT'],           // SWI DP$PRNT (#17)
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('(.")', [
            0xBD, { reloc: 'READ_INLINE_STR' },        // X = c-addr in RAM
            0xE6, 0x00,                                // LDAB 0,X (B = len)
            0x08,                                      // INX (X = c-addr + 1)
            0x3F, ORG2_SWI_NAMES['DP$PRNT'],           // SWI DP$PRNT (#17)
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive(['(,")', '(STR)'], [
            0xBD, { reloc: 'READ_INLINE_STR' },        // X = c-addr in RAM (Z_NOS = c-addr)
            0xDC, ORG2_ZP.NOS,
            0xC3, 0x00, 0x01,                          // D = c-addr + 1 (char address)
            0xBD, { reloc: 'PUSH_D' },                 // push addr
            0xDE, ORG2_ZP.NOS,
            0x4F,
            0xE6, 0x00,                                // D = len
            0x7E, { reloc: 'PUSH_NEXT' }               // push len
        ]);

        addPrimitive('(C")', [
            0xBD, { reloc: 'READ_INLINE_STR' },        // X = c-addr in RAM (Z_NOS = c-addr)
            0xDC, ORG2_ZP.NOS,                         // D = c-addr (length-prefixed string for SWIs!)
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        // Number output: ., U., ?, .S
        if (usedWords.has('.') || usedWords.has('U.') || usedWords.has('?')) {
            addPrimitive('.', [
                0xBD, { reloc: 'POP_D' },
                'DOT_SIGN:',
                0x4D,
                'BPL', 'PRT_U',
                0xDD, ORG2_ZP.TOS,
                0x86, 0x2D,                            // '-'
                0x3F, ORG2_SWI_NAMES['DP$EMIT'],
                0x4F, 0x5F,
                0x93, ORG2_ZP.TOS,
                'PRT_U:',
                0x4F,
                0x36,                                  // PSHA (0 sentinel on CPU stack)
                'DIG_LP:',
                0xFE, { reloc: 'BASE_VAR' },
                0xDF, ORG2_ZP.TOS,                     // divisor = BASE
                0xBD, { reloc: 'DIVMOD16' },           // quotient in Z_NOS, remainder in B
                0xCB, 0x30,                            // ADDB #'0'
                0xC1, 0x3A,
                'BCS', 'PUSH_DIG',
                0xCB, 0x07,                            // 'A' - '0' - 10
                'PUSH_DIG:',
                0x37,                                  // PSHB
                0xDC, ORG2_ZP.NOS,                     // quotient
                'BNE', 'DIG_LP',
                'OUT_LP:',
                0x32,                                  // PULA
                0x4D,
                'BEQ', 'OUT_DONE',
                0x3F, ORG2_SWI_NAMES['DP$EMIT'],
                'BRA', 'OUT_LP',
                'OUT_DONE:',
                0x86, 0x20,                            // trailing space
                0x3F, ORG2_SWI_NAMES['DP$EMIT'],
                0x7E, { reloc: 'NEXT' }
            ], true);

            if (usedWords.has('U.')) {
                addPrimitive('U.', [
                    0xBD, { reloc: 'POP_D' },
                    0x7E, { reloc: 'PRT_U' }
                ], true);
            }

            if (usedWords.has('?')) {
                addPrimitive('?', [
                    0xBD, { reloc: 'POP_D' },
                    0xDD, ORG2_ZP.TOS,
                    0xDE, ORG2_ZP.TOS,
                    0xEC, 0x00,
                    0x7E, { reloc: 'DOT_SIGN' }
                ], true);
            }
        }

        addPrimitive('.S', [
            0x7E, { reloc: 'NEXT' }
        ]);

        // 9. Keyboard, Sound, Timing, RTC & Power Primitives
        addPrimitive('KEY', [
            0x3F, ORG2_SWI_NAMES['KB$GETK'],           // SWI KB$GETK (#72) -> key in B
            0x4F,                                      // CLRA
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive('KEY?', [
            0x3F, ORG2_SWI_NAMES['KB$TEST'],           // SWI KB$TEST (#75) -> B = key or 0
            0x5D,                                      // TSTB
            'BEQ', 'KEYQ_NONE',
            0x7E, { reloc: 'PUSH_TRUE' },
            'KEYQ_NONE:',
            0x7E, { reloc: 'PUSH_FALSE' }
        ]);

        addPrimitive('ON-CLEAR?', [
            0x7B, 0x80, 0x15,                          // TIM #$80, $15 (is ON/CLEAR key held on Port 5 bit 7?)
            'BNE', 'ONCLR_YES',
            0x3F, ORG2_SWI_NAMES['KB$TEST'],           // SWI KB$TEST (#75)
            0xC1, 0x01,                                // CMPB #$01 (ON/CLEAR key code is $01 on Organiser II)
            'BEQ', 'ONCLR_CONSUME',
            0x7E, { reloc: 'PUSH_FALSE' },
            'ONCLR_CONSUME:',
            0x7F, 0x00, 0x76,                          // CLR $0076 (consume KBB_WAIT)
            'ONCLR_YES:',
            0x7E, { reloc: 'PUSH_TRUE' }
        ]);

        addPrimitive('WAIT-CLEAR', [
            'WCLR_LP:',
            0x3F, ORG2_SWI_NAMES['KB$GETK'],           // SWI KB$GETK (#72)
            0xC1, 0x01,                                // ON/CLEAR ($01)?
            'BEQ', 'WCLR_DONE',
            0xC1, 0x0D,                                // EXE ($0D)?
            'BNE', 'WCLR_LP',
            'WCLR_DONE:',
            0x7E, { reloc: 'NEXT' }
        ]);

        // BEEP ( cycles pitch_delay -- ): maps to SWI BZ$TONE (#15)
        addPrimitive('BEEP', [
            0xBD, { reloc: 'POP_2' },                  // pitch_delay in Z_TOS, cycles/ms in D
            0xDD, ORG2_ZP.NOS,
            0xDC, ORG2_ZP.TOS,                         // D = pitch period
            0xDE, ORG2_ZP.NOS,                         // X = duration
            0x3F, ORG2_SWI_NAMES['BZ$TONE'],           // SWI BZ$TONE (#15)
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('BELL', [
            0x3F, ORG2_SWI_NAMES['BZ$BELL'],           // SWI BZ$BELL (#14)
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('ALARM', [
            0x3F, ORG2_SWI_NAMES['BZ$ALRM'],           // SWI BZ$ALRM (#13)
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive('MS', [
            0xBD, { reloc: 'POP_D' },                  // ms in D
            'MS_LP:',
            'BEQ', 'MS_DONE',
            0xCE, 0x00, 0xE4,                          // LDX #228 (~1ms @ 0.9216 MHz)
            'MS_IN:',
            0x09,                                      // DEX
            'BNE', 'MS_IN',
            0x83, 0x00, 0x01,                          // SUBD #1
            'BRA', 'MS_LP',
            'MS_DONE:',
            0x7E, { reloc: 'NEXT' }
        ]);

        // TIME@ ( -- sec min hr day month year ): reads Organiser II RTC variables $20C5..$20CA
        addPrimitive('TIME@', [
            0x4F,
            0xF6, 0x20, 0xCA,                          // LDAB $20CA (TMB_SECS)
            0xBD, { reloc: 'PUSH_D' },
            0x4F,
            0xF6, 0x20, 0xC9,                          // LDAB $20C9 (TMB_MINS)
            0xBD, { reloc: 'PUSH_D' },
            0x4F,
            0xF6, 0x20, 0xC8,                          // LDAB $20C8 (TMB_HOUR)
            0xBD, { reloc: 'PUSH_D' },
            0x4F,
            0xF6, 0x20, 0xC7,                          // LDAB $20C7 (TMB_DAYS 0..30)
            0x5C,                                      // INCB (1..31)
            0xBD, { reloc: 'PUSH_D' },
            0x4F,
            0xF6, 0x20, 0xC6,                          // LDAB $20C6 (TMB_MONS 0..11)
            0x5C,                                      // INCB (1..12)
            0xBD, { reloc: 'PUSH_D' },
            0x4F,
            0xF6, 0x20, 0xC5,                          // LDAB $20C5 (TMB_YEAR since 1900)
            0xC3, 0x07, 0x6C,                          // ADDD #1900
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        // MODEL@ ( -- model_byte ): reads $FFE8 (0=CM, 1=XP, 2=LA, 13=LZ64, 14=LZ)
        addPrimitive('MODEL@', [
            0x4F,
            0xF6, 0xFF, 0xE8,                          // LDAB $FFE8
            0x7E, { reloc: 'PUSH_NEXT' }
        ]);

        addPrimitive(['STANDBY', 'SLEEP'], [
            0x1A,                                      // SLP (HD6303 low-power sleep until interrupt)
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive(['OFF', 'POWER-DOWN'], [
            0x3F, ORG2_SWI_NAMES['BT$SWOF'],           // SWI BT$SWOF (#12: OS power off)
            0x7E, { reloc: 'NEXT' }
        ]);

        addPrimitive(['MENU', 'BYE'], [
            0x7E, { reloc: 'EXIT_TO_OS' }              // JMP EXIT_TO_OS (clean return to OS Top-Level Menu!)
        ]);

        // 10. Assemble and Emit User-Defined ASM: ... END-ASM and [ASM ... ASM] Blocks
        for (const block of [...userAsmBlocks, ...inlineAsmBlocks]) {
            const lbl = `USER_ASM_${primCounter++}`;
            relocLabelSet.add(lbl);
            execItems.push(`${lbl}:`);
            const asmItems = assembleOrg2Items(block.code, {}, relocLabelSet);
            for (const it of asmItems) execItems.push(it);
            // Append JMP NEXT unless the block already ends with RTS (0x39) or JMP (0x7E / 0x6E)
            const lastItem = asmItems.length > 0 ? asmItems[asmItems.length - 1] : null;
            const prev2Item = asmItems.length >= 2 ? asmItems[asmItems.length - 2] : null;
            const endsWithExit = lastItem === 0x39 || prev2Item === 0x7E || prev2Item === 0x6E;
            if (!endsWithExit) {
                execItems.push(0x7E, { reloc: 'NEXT' });
            }
            primitiveSymMap[block.name] = lbl;
            compilationLog.push(`Assembled HD6303 assembly word ${block.name}.`);
        }

        // --- K. Allocate Runtime Buffers inside execBlock (Stacks, 32B Cache, String Pool) ---
        // Embedding these buffers inside execBlock means DV$BOOT officially allocates their RAM!
        execItems.push('DSTACK_BUF:');
        for (let i = 0; i < 64; i++) execItems.push(0x00); // 32 cells (64 bytes) Data Stack
        execItems.push('RSTACK_BUF:');
        for (let i = 0; i < 64; i++) execItems.push(0x00); // 32 cells (64 bytes) Return Stack
        execItems.push('CACHE_BUF:');
        for (let i = 0; i < 32; i++) execItems.push(0x00); // 32-byte In-Situ Pack Streaming Cache
        execItems.push('STR_POOL:');
        for (let i = 0; i < 128; i++) execItems.push(0x00); // Dual 64-byte String Scratch Buffers + PAD

        // First link pass of execItems to resolve all primitive offsets (`0x0000 .. codeEnd-1`)
        const firstPassRelocs = [];
        const linkedExec1 = linkOrg2Block(execItems, 0, {}, firstPassRelocs);
        const primitiveMap = {};
        for (const [wName, symLbl] of Object.entries(primitiveSymMap)) {
            primitiveMap[wName] = linkedExec1.labels[symLbl];
        }

        // ====================================================================
        // 4. COMPILE FORTH COLON WORD THREADS
        // ====================================================================
        // In Mode B (isStreaming === true):
        //   Threads are emitted into the [02 8F] Forth Thread Long Record right after the [02 80] record.
        //   Let's compute the exact pack offset where the [02 8F] thread payload starts!
        //   Pack layout before [02 8F] payload:
        //     0x0000..0x0009 (10B): Pack Header
        //     0x000A..0x0014 (11B): MAIN Data File Directory Record
        //     0x0015..0x0018 (4B):  [02 80 <longRec80LenHi> <longRec80LenLo>]
        //     0x0019..0x001A (2B):  ExecLen
        //     0x001B..0x001B+ExecLen-1: execBlock
        //     +2B ExecCS, +2B JTCount, +(JTCount*2)B JT, +2B JTSum
        //     +4B [02 8F <threadLenHi> <threadLenLo>]
        // In Mode A (isStreaming === false):
        //   Threads are appended directly to execBlock, so threadBaseOffset = linkedExec1.bytes.length!

        // If targeting Organiser II POS models, build a compact OPL BOOT ($83) procedure
        // placed immediately after MAIN ($0015). POS ROMs do not auto-run DV$BOOT on [02 80]
        // packs; they search for an OPL BOOT procedure instead. This stub invokes DV$BOOT
        // (SWI $17) and then launches Vector 2 (MENU_RUNNER_0) via DV$VECT (SWI $1B).
        const posBootRec = isPosModel ? this.buildPosOplBootRecord(devNum) : new Uint8Array(0);
        const rec80Start = 0x0015 + posBootRec.length;
        const rec80BootAddr = rec80Start + 4; // ExecLen offset referenced by Pack Header +06..+07

        const jtCount = firstPassRelocs.length;
        const execCodeLen = linkedExec1.bytes.length;
        const longRec80PayloadLen = 2 + execCodeLen + 2 + 2 + (jtCount * 2) + 2;
        const packAfterRec80 = rec80BootAddr + longRec80PayloadLen;
        const threadBaseOffset = isStreaming
            ? (packAfterRec80 + 4) // +4 for [02 8F <lenHi> <lenLo>] header
            : execCodeLen;

        const threadBytes = [];
        let curThreadOff = threadBaseOffset;

        const emitThreadByte = (b) => {
            threadBytes.push(b & 0xFF);
            curThreadOff++;
        };
        const emitThreadWord = (w) => {
            threadBytes.push((w >> 8) & 0xFF, w & 0xFF);
            curThreadOff += 2;
        };
        const patchThreadWord = (absOff, w) => {
            const idx = absOff - threadBaseOffset;
            threadBytes[idx] = (w >> 8) & 0xFF;
            threadBytes[idx + 1] = w & 0xFF;
        };

        const wordTokens = {};      // wordName -> (0x8000 | threadOffset)
        const wordThreadAddrs = {}; // wordName -> threadOffset

        for (const def of colonDefs) {
            if (curThreadOff & 1) emitThreadByte(0x00);
            const startOff = curThreadOff;
            if (isStreaming && startOff >= 0x8000) {
                throw new Error(`Streaming Forth thread offset ($${startOff.toString(16).toUpperCase()}) exceeds 15-bit limit ($7FFF) at : ${def.name}`);
            }
            wordThreadAddrs[def.name] = startOff;
            wordTokens[def.name] = 0x8000 | (startOff & 0x7FFF);

            const controlStack = [];
            const body = def.bodyTokens;
            for (let tIdx = 0; tIdx < body.length; tIdx++) {
                const tok = body[tIdx];
                if (tok.type === 'string' || tok.type === 'push_string' || tok.type === 'cstring') {
                    const primName = tok.type === 'string' ? '(.")' : (tok.type === 'cstring' ? '(C")' : '(,")');
                    emitThreadWord(primitiveMap[primName]);
                    const str = tok.value || '';
                    const len = Math.min(str.length, 62);
                    emitThreadWord(len);
                    for (let c = 0; c < len; c += 2) {
                        const ch0 = str.charCodeAt(c) & 0x7F;
                        const ch1 = (c + 1 < len) ? (str.charCodeAt(c + 1) & 0x7F) : 0x00;
                        emitThreadWord((ch0 << 8) | ch1);
                    }
                } else if (tok.type === 'lit') {
                    emitThreadWord(primitiveMap['(LIT)']);
                    emitThreadWord(tok.value & 0xFFFF);
                } else if (tok.type === 'word') {
                    const wName = tok.name;
                    if (wName === "'" || wName === "[']") {
                        const nextTok = body[++tIdx];
                        if (!nextTok || !nextTok.name) {
                            throw new Error(`Expected word name after '${wName}' in : ${def.name}`);
                        }
                        const targetName = nextTok.name.toUpperCase();
                        const xt = wordTokens[targetName] !== undefined
                            ? wordTokens[targetName]
                            : primitiveMap[targetName];
                        if (xt === undefined) {
                            throw new Error(`Unknown or forward-referenced word '${targetName}' in '${wName}' inside : ${def.name}`);
                        }
                        emitThreadWord(primitiveMap['(LIT)']);
                        emitThreadWord(xt & 0xFFFF);
                    } else if (wName === 'BEGIN') {
                        controlStack.push({ type: 'BEGIN', targetAddr: curThreadOff });
                    } else if (wName === 'AGAIN') {
                        const beginItem = controlStack.pop();
                        if (!beginItem || beginItem.type !== 'BEGIN') {
                            throw new Error(`Unmatched 'AGAIN' without 'BEGIN' in : ${def.name}`);
                        }
                        emitThreadWord(primitiveMap['(BRANCH)']);
                        emitThreadWord(beginItem.targetAddr);
                    } else if (wName === 'UNTIL') {
                        const beginItem = controlStack.pop();
                        if (!beginItem || beginItem.type !== 'BEGIN') {
                            throw new Error(`Unmatched 'UNTIL' without 'BEGIN' in : ${def.name}`);
                        }
                        emitThreadWord(primitiveMap['(0BRANCH)']);
                        emitThreadWord(beginItem.targetAddr);
                    } else if (wName === 'IF') {
                        emitThreadWord(primitiveMap['(0BRANCH)']);
                        const patchAddr = curThreadOff;
                        emitThreadWord(0x0000);
                        controlStack.push({ type: 'IF', patchAddr });
                    } else if (wName === 'ELSE') {
                        const ifItem = controlStack.pop();
                        if (!ifItem || ifItem.type !== 'IF') {
                            throw new Error(`Unmatched 'ELSE' without 'IF' in : ${def.name}`);
                        }
                        emitThreadWord(primitiveMap['(BRANCH)']);
                        const elsePatchAddr = curThreadOff;
                        emitThreadWord(0x0000);
                        patchThreadWord(ifItem.patchAddr, curThreadOff);
                        controlStack.push({ type: 'ELSE', patchAddr: elsePatchAddr });
                    } else if (wName === 'THEN') {
                        const prevItem = controlStack.pop();
                        if (!prevItem || (prevItem.type !== 'IF' && prevItem.type !== 'ELSE')) {
                            throw new Error(`Unmatched 'THEN' without 'IF'/'ELSE' in : ${def.name}`);
                        }
                        patchThreadWord(prevItem.patchAddr, curThreadOff);
                    } else if (wName === 'WHILE') {
                        const topItem = controlStack[controlStack.length - 1];
                        if (!topItem || topItem.type !== 'BEGIN') {
                            throw new Error(`Unmatched 'WHILE' without 'BEGIN' in : ${def.name}`);
                        }
                        emitThreadWord(primitiveMap['(0BRANCH)']);
                        const whilePatchAddr = curThreadOff;
                        emitThreadWord(0x0000);
                        controlStack.push({ type: 'WHILE', patchAddr: whilePatchAddr });
                    } else if (wName === 'REPEAT') {
                        const whileItem = controlStack.pop();
                        const beginItem = controlStack.pop();
                        if (!whileItem || whileItem.type !== 'WHILE' || !beginItem || beginItem.type !== 'BEGIN') {
                            throw new Error(`Unmatched 'REPEAT' without 'BEGIN ... WHILE' in : ${def.name}`);
                        }
                        emitThreadWord(primitiveMap['(BRANCH)']);
                        emitThreadWord(beginItem.targetAddr);
                        patchThreadWord(whileItem.patchAddr, curThreadOff);
                    } else if (wName === 'DO') {
                        emitThreadWord(primitiveMap['(DO)']);
                        controlStack.push({ type: 'DO', targetAddr: curThreadOff });
                    } else if (wName === 'LOOP') {
                        const doItem = controlStack.pop();
                        if (!doItem || doItem.type !== 'DO') {
                            throw new Error(`Unmatched 'LOOP' without 'DO' in : ${def.name}`);
                        }
                        emitThreadWord(primitiveMap['(LOOP)']);
                        emitThreadWord(doItem.targetAddr);
                    } else if (wName === '+LOOP') {
                        const doItem = controlStack.pop();
                        if (!doItem || doItem.type !== 'DO') {
                            throw new Error(`Unmatched '+LOOP' without 'DO' in : ${def.name}`);
                        }
                        emitThreadWord(primitiveMap['(+LOOP)']);
                        emitThreadWord(doItem.targetAddr);
                    } else if (variables[wName] !== undefined) {
                        emitThreadWord(primitiveMap['(LIT)']);
                        emitThreadWord(variables[wName] & 0xFFFF);
                    } else if (doubleConstants[wName] !== undefined) {
                        emitThreadWord(primitiveMap['(LIT)']);
                        emitThreadWord(doubleConstants[wName][0] & 0xFFFF);
                        emitThreadWord(primitiveMap['(LIT)']);
                        emitThreadWord(doubleConstants[wName][1] & 0xFFFF);
                    } else if (constants[wName] !== undefined) {
                        emitThreadWord(primitiveMap['(LIT)']);
                        emitThreadWord(constants[wName] & 0xFFFF);
                    } else if (primitiveMap[wName] !== undefined) {
                        emitThreadWord(primitiveMap[wName]);
                    } else if (wordTokens[wName] !== undefined) {
                        emitThreadWord(wordTokens[wName]);
                    } else {
                        throw new Error(`Undefined Forth word '${wName}' in colon definition '${def.name}'`);
                    }
                }
            }
            if (controlStack.length > 0) {
                throw new Error(`Unclosed control structure (${controlStack[controlStack.length - 1].type}) at ';' in : ${def.name}`);
            }
            emitThreadWord(primitiveMap['EXIT']);
        }

        if (colonDefs.length === 0) {
            const startOff = curThreadOff;
            wordThreadAddrs['__MAIN__'] = startOff;
            wordTokens['__MAIN__'] = 0x8000 | (startOff & 0x7FFF);
            emitThreadWord(primitiveMap['CLS']);
            if (controlStack.length > 0) {
                throw new Error(`Unclosed control structure (${controlStack[controlStack.length - 1].type}) at ';' in : ${def.name}`);
            }
            emitThreadWord(primitiveMap['EXIT']);
        }

        // Resolve menu entry runner initial IP addresses and patch them in linkedExec1.bytes!
        const fallbackThreadOff = wordThreadAddrs['__MAIN__'] !== undefined
            ? wordThreadAddrs['__MAIN__']
            : wordThreadAddrs[colonDefs[colonDefs.length - 1].name];

        const finalExecBytes = [...linkedExec1.bytes];
        for (let i = 0; i < menuList.length; i++) {
            const tName = menuList[i].target;
            const targetIp = wordThreadAddrs[tName] !== undefined ? wordThreadAddrs[tName] : fallbackThreadOff;
            const patchPos = linkedExec1.labels[`RUNNER_IP_PATCH_${i}`];
            finalExecBytes[patchPos] = (targetIp >> 8) & 0xFF;
            finalExecBytes[patchPos + 1] = targetIp & 0xFF;
            compilationLog.push(`Bound Top-Level Menu '${menuList[i].label}' (pos ${menuList[i].pos}) -> ${tName} at $${targetIp.toString(16).toUpperCase().padStart(4, '0')}.`);
        }

        // In Mode A (RAM-Resident), append threadBytes directly into finalExecBytes!
        if (!isStreaming) {
            for (const b of threadBytes) finalExecBytes.push(b);
        }

        // Patch ExecLen at finalExecBytes[0..1]
        const finalExecLen = finalExecBytes.length;
        finalExecBytes[0] = (finalExecLen >> 8) & 0xFF;
        finalExecBytes[1] = finalExecLen & 0xFF;

        // Compute 16-bit additive ExecCS over all finalExecBytes
        let execCS = 0;
        for (let i = 0; i < finalExecLen; i++) {
            execCS = (execCS + finalExecBytes[i]) & 0xFFFF;
        }

        // Compute 16-bit additive JTSum over all relocation offsets in firstPassRelocs
        let jtSum = 0;
        for (const off of firstPassRelocs) {
            jtSum = (jtSum + off) & 0xFFFF;
        }

        // ====================================================================
        // 5. ASSEMBLE COMPLETE ORGANISER II PACK IMAGE
        // ====================================================================
        const image = new Uint8Array(capacity);
        image.fill(0xFF);
        let ptr = 0;
        const writeImageByte = (b) => {
            if (ptr >= capacity) {
                throw new Error(`Pack capacity exceeded (${capacity} bytes). Reduce code size or select a larger Datapak.`);
            }
            image[ptr++] = b & 0xFF;
        };
        const writeImageBytes = (bytes) => {
            if (ptr + bytes.length > capacity) {
                throw new Error(`Pack capacity exceeded: need ${ptr + bytes.length} bytes, capacity is ${capacity} bytes.`);
            }
            image.set(bytes, ptr);
            ptr += bytes.length;
        };

        // 1) 10-Byte Pack Header (0x0000..0x0009)
        const now = new Date();
        const packFlags = (capacity >= 32768) ? 0x4E : 0x4A; // Bit 2 ($04) = Paged addressing for 32KB/64KB Datapaks
        const header10 = new Uint8Array([
            packFlags,                      // +00: Flags (Read/Write, Bootable bit 4=0, EPROM, Linear/Paged)
            Math.max(1, capacity >> 13),    // +01: Size in 8KB blocks (1=8K, 2=16K, 4=32K, 8=64K)
            (now.getFullYear() - 1900) & 0xFF, // +02: Year
            now.getMonth() & 0xFF,          // +03: Month (0..11)
            (now.getDate() - 1) & 0xFF,     // +04: Day (0..30)
            priority & 0xFF,                // +05: Boot priority ($01)
            (rec80BootAddr >> 8) & 0xFF,    // +06: Boot Address Hi
            rec80BootAddr & 0xFF,           // +07: Boot Address Lo
            0x00, 0x00                      // +08..09: Header Checksum
        ]);
        this.computePackHeaderChecksum(header10);
        image.set(header10, 0);
        ptr = 0x000A;

        // 2) 11-Byte MAIN Data File Directory Record (0x000A..0x0014)
        const mainRec = [0x09, 0x81, 0x4D, 0x41, 0x49, 0x4E, 0x20, 0x20, 0x20, 0x20, 0x90];
        writeImageBytes(mainRec);

        // 2b) Optional POS OPL BOOT ($83) Record (0x0015..rec80Start-1)
        if (posBootRec.length > 0) {
            writeImageBytes(posBootRec);
            compilationLog.push(`Emitted POS OPL BOOT ($83) stub (${posBootRec.length}B) at $0015..$${(ptr - 1).toString(16).toUpperCase().padStart(4, '0')}.`);
        }

        // 3) [02 80] Bootable Code Long Record Header (rec80Start..rec80BootAddr-1)
        const finalLongRec80Len = 2 + finalExecLen + 2 + 2 + (jtCount * 2) + 2;
        writeImageByte(0x02);
        writeImageByte(0x80);
        writeImageByte((finalLongRec80Len >> 8) & 0xFF);
        writeImageByte(finalLongRec80Len & 0xFF);

        // 4) Boot Address (rec80BootAddr): ExecLen (2B) + finalExecBytes (ExecLen B)
        const bootRecStart = ptr;
        writeImageByte((finalExecLen >> 8) & 0xFF);
        writeImageByte(finalExecLen & 0xFF);
        const execBlockStart = ptr; // 0x001B
        writeImageBytes(finalExecBytes);

        // 5) ExecCS (2B) + JTCount (2B) + JT (JTCount * 2B) + JTSum (2B)
        const fixupStart = ptr;
        writeImageByte((execCS >> 8) & 0xFF);
        writeImageByte(execCS & 0xFF);
        writeImageByte((jtCount >> 8) & 0xFF);
        writeImageByte(jtCount & 0xFF);
        for (const off of firstPassRelocs) {
            writeImageByte((off >> 8) & 0xFF);
            writeImageByte(off & 0xFF);
        }
        writeImageByte((jtSum >> 8) & 0xFF);
        writeImageByte(jtSum & 0xFF);
        const fixupEnd = ptr - 1;

        // 6) In Mode B (Streaming), emit [02 8F] Forth Token Thread Long Record immediately after JTSum
        let threadRecStart = null;
        let threadRecEnd = null;
        if (isStreaming && threadBytes.length > 0) {
            threadRecStart = ptr;
            const tLen = threadBytes.length;
            writeImageByte(0x02);
            writeImageByte(0x8F);
            writeImageByte((tLen >> 8) & 0xFF);
            writeImageByte(tLen & 0xFF);
            writeImageBytes(threadBytes);
            threadRecEnd = ptr - 1;
        }

        // 7) End-of-Pack marker FF FF (already filled with 0xFF, advance ptr by 2 for totalUsed)
        if (ptr + 2 > capacity) {
            throw new Error(`Pack capacity exceeded: need ${ptr + 2} bytes (with EOP marker), capacity is ${capacity} bytes.`);
        }
        const eopOffset = ptr;
        const totalUsed = ptr + 2;

        compilationLog.push(
            `[02 80] Boot Block: ExecLen=$${finalExecLen.toString(16).toUpperCase()} (${finalExecLen}B), ` +
            `ExecCS=$${execCS.toString(16).toUpperCase().padStart(4, '0')}, ` +
            `JTCount=${jtCount}, JTSum=$${jtSum.toString(16).toUpperCase().padStart(4, '0')}.`
        );
        if (isStreaming) {
            compilationLog.push(
                `[02 8F] In-Situ Forth Threads: ${threadBytes.length} bytes at Pack $${threadBaseOffset.toString(16).toUpperCase().padStart(4, '0')}..$${(curThreadOff - 1).toString(16).toUpperCase().padStart(4, '0')}.`
            );
        }
        compilationLog.push(
            `Compilation successful. Total programmed bytes: ${totalUsed}/${capacity}. Free: ${capacity - totalUsed} bytes.`
        );

        this.lastWordThreadAddrs = wordThreadAddrs;
        this.lastPrimitiveMap = primitiveMap;
        this.lastRegions = [
            {
                name: 'Organiser II Pack Header',
                start: 0x0000,
                end: 0x0009,
                used: 10,
                type: 'header',
                description: `Flags: $${header10[0].toString(16).toUpperCase()}, Size: ${capacity / 1024}KB, Priority: $${header10[5].toString(16).toUpperCase()}, Boot: $${rec80BootAddr.toString(16).toUpperCase().padStart(4, '0')}, Checksum: $${header10[8].toString(16).toUpperCase().padStart(2, '0')}${header10[9].toString(16).toUpperCase().padStart(2, '0')}`
            },
            ...(posBootRec.length > 0 ? [{
                name: 'POS OPL BOOT Stub ($83 Record)',
                start: 0x0015,
                end: rec80Start - 1,
                used: posBootRec.length,
                type: 'header',
                description: `OPL BOOT ($83) procedure for POS 200/250/350/P432/P464: invokes DV$BOOT (SWI $17) and launches Vector 2 via DV$VECT (SWI $1B)`
            }] : []),
            {
                name: 'MAIN File Record & [02 80] Header',
                start: 0x000A,
                end: execBlockStart - 1,
                used: (execBlockStart - 0x000A) - posBootRec.length,
                type: 'header',
                description: `11-byte MAIN directory record ($000A..$0014) + [02 80] Long Record Header ($${rec80Start.toString(16).toUpperCase().padStart(4, '0')}..$${(execBlockStart - 1).toString(16).toUpperCase().padStart(4, '0')}, ExecLen=${finalExecLen}B)`
            },
            {
                name: 'ACMENU.BIN Vectors & HD6303 Forth Runtime Engine',
                start: execBlockStart,
                end: execBlockStart + finalExecLen - 1,
                used: finalExecLen,
                type: 'code',
                description: `Relocatable HD6303 native block loaded by DV$BOOT: ACMENU.BIN install/remove vectors (TL$ADDI/TL$DELI), Forth ITC inner interpreter, SWI dispatcher, and ${Object.keys(primitiveMap).length} native primitives`
            },
            {
                name: 'Relocation Jump Table (JT) & Checksums',
                start: fixupStart,
                end: fixupEnd,
                used: fixupEnd - fixupStart + 1,
                type: 'dict',
                description: `ExecCS ($${execCS.toString(16).toUpperCase().padStart(4, '0')}) + ${jtCount} relocation offsets + JTSum ($${jtSum.toString(16).toUpperCase().padStart(4, '0')}) verified by OS DV$LOAD`
            }
        ];

        if (isStreaming && threadRecStart !== null) {
            this.lastRegions.push({
                name: 'In-Situ Forth Token Threads ([02 8F] Record)',
                start: threadRecStart,
                end: threadRecEnd,
                used: threadRecEnd - threadRecStart + 1,
                type: 'forth',
                description: `${colonDefs.length} Forth colon definition(s) streamed in-situ from Data pack via OS PK$SADD (#96) & PK$READ (#94)`
            });
        }

        if (eopOffset < capacity) {
            this.lastRegions.push({
                name: 'Unprogrammed EPROM Space ($FF)',
                start: eopOffset,
                end: capacity - 1,
                used: 0,
                type: 'free',
                description: `End-of-Pack marker ($FFFF at $${eopOffset.toString(16).toUpperCase().padStart(4, '0')}) + ${capacity - totalUsed} bytes free`
            });
        }

        return {
            binary: image,
            opk: this.toOPKFormat(image, eopOffset),
            log: compilationLog,
            variables: Object.assign({}, variables),
            targetDevice: 'organiser2',
            targetModel: profile.id,
            execMode: isStreaming ? 'streaming' : 'ram',
            regions: this.lastRegions,
            stats: {
                capacity,
                used: totalUsed,
                free: capacity - totalUsed,
                percentUsed: ((totalUsed / capacity) * 100).toFixed(1),
                execLen: finalExecLen,
                execCS,
                jtCount,
                jtSum,
                eopOffset
            }
        };
    }

    /**
     * Builds an 11-byte OPL procedure directory entry ($83 "BOOT") followed by
     * a [02 80] OPL object record that executes:
     *   SWI $17        ; DV$BOOT (loads & relocates [02 80] Forth block)
     *   LDD #$02<dev>  ; A = Vector 2 (MENU_RUNNER_0), B = devNum ($90)
     *   SWI $1B        ; DV$VECT (launches Forth entry point directly)
     *   RTS
     */
    buildPosOplBootRecord(devNum = 0x90) {
        const mcWords = [
            0x3F17,
            0xCC02,
            ((devNum & 0xFF) << 8) | 0x3F,
            0x1B39
        ];
        const varSpace = mcWords.length * 2;
        const baseOff = 0x10000 - varSpace;
        const qcode = [];
        for (let i = 0; i < mcWords.length; i++) {
            const off = (baseOff + i * 2) & 0xFFFF;
            qcode.push(0x0D, (off >> 8) & 0xFF, off & 0xFF);
            qcode.push(0x22, (mcWords[i] >> 8) & 0xFF, mcWords[i] & 0xFF);
            qcode.push(0x7F);
        }
        qcode.push(0x0D, (baseOff >> 8) & 0xFF, baseOff & 0xFF);
        qcode.push(0x8A);
        qcode.push(0x22, 0x00, 0x00);
        qcode.push(0x9F);
        qcode.push(0x83);
        qcode.push(0x7B);

        const header = [
            0x00, 0x00,
            (varSpace >> 8) & 0xFF, varSpace & 0xFF,
            (qcode.length >> 8) & 0xFF, qcode.length & 0xFF,
            0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
        ];
        const objLen = (header.length - 2) + qcode.length;
        header[0] = (objLen >> 8) & 0xFF;
        header[1] = objLen & 0xFF;

        const src = [0x42, 0x4F, 0x4F, 0x54, 0x3A, 0x00]; // "BOOT:\0"
        const rec80Body = [
            ...header,
            ...qcode,
            (src.length >> 8) & 0xFF, src.length & 0xFF,
            ...src
        ];
        const dir = [0x09, 0x83, 0x42, 0x4F, 0x4F, 0x54, 0x20, 0x20, 0x20, 0x20, 0x00];
        const rec80Hdr = [0x02, 0x80, (rec80Body.length >> 8) & 0xFF, rec80Body.length & 0xFF];
        return new Uint8Array([...dir, ...rec80Hdr, ...rec80Body]);
    }

    /**
     * Wraps an Organiser II Data pack image in the standard 6-byte "OPK" header:
     * 'O', 'P', 'K', (payloadLen >> 16), (payloadLen >> 8), (payloadLen & 0xFF)
     * Followed by image[0 .. payloadLen-1] (including the FF FF End-of-Pack marker).
     */
    toOPKFormat(image, eopOffset) {
        if (typeof OrgForthExporters !== 'undefined' && OrgForthExporters.toOPKFormat) {
            return OrgForthExporters.toOPKFormat(image, eopOffset);
        }
        let len;
        if (eopOffset !== undefined && eopOffset !== null) {
            len = Math.min(image.length, eopOffset + 2);
        } else {
            // Find FF FF End-of-Pack marker by trimming trailing 0xFFs, then keep 2 bytes for FF FF
            len = image.length;
            while (len > 10 && image[len - 1] === 0xFF) {
                len--;
            }
            if (len & 1) len++;
            len = Math.min(image.length, len + 2);
        }
        const opk = new Uint8Array(6 + len);
        opk[0] = 0x4F; // 'O'
        opk[1] = 0x50; // 'P'
        opk[2] = 0x4B; // 'K'
        opk[3] = (len >> 16) & 0xFF;
        opk[4] = (len >> 8) & 0xFF;
        opk[5] = len & 0xFF;
        opk.set(image.subarray(0, len), 6);
        return opk;
    }

    toOP1Format(bytes) {
        return this.toOPKFormat(bytes);
    }

    toIntelHex(bytes) {
        if (typeof OrgForthExporters !== 'undefined' && OrgForthExporters.toIntelHex) {
            return OrgForthExporters.toIntelHex(bytes, false);
        }
        let hex = "";
        const recordSize = 16;
        for (let addr = 0; addr < bytes.length; addr += recordSize) {
            const slice = bytes.subarray(addr, Math.min(addr + recordSize, bytes.length));
            const len = slice.length;
            let sum = len + ((addr >> 8) & 0xFF) + (addr & 0xFF) + 0x00;
            let line = `:${len.toString(16).toUpperCase().padStart(2, '0')}${addr.toString(16).toUpperCase().padStart(4, '0')}00`;
            for (let i = 0; i < len; i++) {
                const b = slice[i];
                sum += b;
                line += b.toString(16).toUpperCase().padStart(2, '0');
            }
            const checksum = ((~sum + 1) & 0xFF).toString(16).toUpperCase().padStart(2, '0');
            line += checksum;
            hex += line + "\n";
        }
        hex += ":00000001FF\n";
        return hex;
    }

    tokenizeForth(source) {
        const tokens = [];
        let base = 10;
        const wordsReservedInHex = new Set([
            'DO', 'IF', 'ELSE', 'THEN', 'BEGIN', 'AGAIN', 'UNTIL', 'WHILE', 'REPEAT',
            'LOOP', '+LOOP', 'LEAVE', 'I', 'J', 'DROP', 'DUP', '?DUP', 'OVER', 'SWAP', 'ROT', '-ROT',
            'NIP', 'TUCK', '2DUP', '2DROP', '2SWAP', '2OVER', 'DEPTH', 'PICK',
            'AND', 'OR', 'XOR', 'INVERT', 'NOT', 'MOD', '/MOD', 'ABS', 'NEGATE',
            'MINUS', 'MIN', 'MAX', 'KEY', 'KEY?', 'ON-CLEAR?', 'WAIT-CLEAR', 'CLS',
            'LCD-CLEAR', 'LCD-PRINT', 'LCD-AT', 'BEEP', 'BELL', 'ALARM', 'TIME@', 'MODEL@',
            'MENU', 'BYE', 'EXIT', 'EXECUTE', 'VARIABLE', 'CONSTANT', '2CONSTANT', 'CREATE', 'ALLOT',
            'DECIMAL', 'HEX', 'CR', 'EMIT', 'SPACE', 'SPACES',
            'CMOVE', 'FILL', 'ERASE', 'BLANKS', 'COUNT', '>CSTR', 'TYPE', 'BL', 'HERE', 'PAD', 'BASE',
            'TRUE', 'FALSE', 'U<', 'U>', '2*', '2/', '<>', '0<>', 'SWI', 'OFF', 'STANDBY', 'SLEEP'
        ]);
        const cleaned = source.replace(/([.,C]"\s+[^"\r\n]*")|\([\s\S]*?\)/gi, (m, str) => str ? str : "");
        const regex = /((?:ACMENU:|MENU:)[ \t]+[^\s]+[ \t]+[^\s]+(?:[ \t]+(?:\$[0-9a-fA-F]+|0x[0-9a-fA-F]+|[0-9]+))?|(?:DICT:|EXPORT:)[ \t]+[^\n\r]+)|([.,C]")\s+([^"\r\n]*)"|([^\s]+)/gi;
        let match;
        while ((match = regex.exec(cleaned)) !== null) {
            if (match[1]) {
                continue;
            } else if (match[2] !== undefined) {
                const prefix = match[2].toUpperCase();
                if (prefix === ',"') {
                    tokens.push({ type: 'push_string', value: match[3] });
                } else if (prefix === 'C"') {
                    tokens.push({ type: 'cstring', value: match[3] });
                } else {
                    tokens.push({ type: 'string', value: match[3] });
                }
            } else if (match[4]) {
                const val = match[4];
                const upper = val.toUpperCase();
                if (upper === '."' || upper === ',"' || upper === 'C"') {
                    throw new Error(`Syntax Error: Unterminated string literal '${val}' — expected terminating '"' delimiter`);
                }
                if ((upper.startsWith('."') || upper.startsWith(',"') || upper.startsWith('C"')) && upper.length > 2) {
                    throw new Error(`Syntax Error in '${val}': Write '${val.substring(0, 2)} ${val.substring(2)}' with a space delimiter.`);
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
                } else if (/^0x[0-9a-fA-F]+$/i.test(val)) {
                    tokens.push({ type: 'lit', value: parseInt(val.substring(2), 16) });
                } else if (/^%[01]+$/.test(val)) {
                    tokens.push({ type: 'lit', value: parseInt(val.substring(1), 2) });
                } else if (base === 10 && /^-?\d+$/.test(val)) {
                    tokens.push({ type: 'lit', value: parseInt(val, 10) });
                } else if (base === 16 && !wordsReservedInHex.has(upper) && ORG2_SWI_NAMES[upper] === undefined && /^-?[0-9a-fA-F]+$/.test(val)) {
                    tokens.push({ type: 'lit', value: parseInt(val, 16) });
                } else {
                    tokens.push({ type: 'word', name: upper });
                }
            }
        }
        return tokens;
    }

    parseMenuDeclarations(source) {
        const menus = [];
        const cleaned = source.replace(/([.,C]"\s+[^"\r\n]*")|\([\s\S]*?\)/gi, (m, str) => str ? str : "");
        const lines = cleaned.split('\n');
        for (let line of lines) {
            line = line.trim();
            const m = line.match(/^(ACMENU:|MENU:)\s+([^\s]+)\s+([^\s]+)(?:\s+(\$[0-9a-fA-F]+|0x[0-9a-fA-F]+|\d+))?/i);
            if (m) {
                let param = null;
                let isHexParam = false;
                let rawParam = null;
                if (m[4]) {
                    rawParam = m[4].trim();
                    if (rawParam.startsWith('$')) {
                        isHexParam = true;
                        param = parseInt(rawParam.substring(1), 16);
                    } else if (rawParam.toLowerCase().startsWith('0x')) {
                        isHexParam = true;
                        param = parseInt(rawParam.substring(2), 16);
                    } else {
                        param = parseInt(rawParam, 10);
                    }
                }
                menus.push({ directive: m[1].toUpperCase(), label: m[2], target: m[3], param, isHexParam, rawParam });
            }
        }
        return menus;
    }
}

if (typeof window !== 'undefined') {
    window.ForthCompilerOrg2 = ForthCompilerOrg2;
    window.ORG2_SWI_NAMES = ORG2_SWI_NAMES;
    window.ORG2_MODEL_PROFILES = ORG2_MODEL_PROFILES;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        ForthCompilerOrg2,
        ORG2_SWI_NAMES,
        ORG2_MODEL_PROFILES,
        assembleOrg2Items,
        linkOrg2Block
    };
}
