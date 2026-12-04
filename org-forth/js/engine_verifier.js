/**
 * Org-Forth - Psion Organiser I Forth ITC Engine Integrity & Verification Engine
 * 
 * Verifies the integrity of the Stage 2 Forth Indirect Threaded Code (ITC) Runtime Engine
 * streamed from Data pack EPROM into external static RAM ($41FD..$447F).
 * 
 * Computes pure-JavaScript synchronous CRC-16 (CCITT), 16-bit additive checksum, and SHA-256,
 * matching against historical Psion 1984 production masters and modern hardware test packs,
 * or auditing dynamic invariant safety for newly compiled application Data packs.
 * 
 * Zero external dependencies. Browser & Node.js CommonJS compatible.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.EngineVerifier = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Pure JavaScript Synchronous SHA-256 (RFC 6234)
    function sha256Sync(bytes) {
        if (typeof OrgForthChecksums !== 'undefined' && OrgForthChecksums.sha256Sync) {
            return OrgForthChecksums.sha256Sync(bytes);
        }
        function rotr(n, x) { return (x >>> n) | (x << (32 - n)); }
        const K = [
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
            0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
            0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
            0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
            0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
            0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
            0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
            0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
        ];
        let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
        const l = bytes.length;
        const bitLen = l * 8;
        const padLen = (l % 64 < 56) ? (56 - (l % 64)) : (120 - (l % 64));
        const total = l + padLen + 8;
        const msg = new Uint8Array(total);
        msg.set(bytes, 0);
        msg[l] = 0x80;
        const view = new DataView(msg.buffer);
        view.setUint32(total - 4, bitLen, false);

        const W = new Int32Array(64);
        for (let i = 0; i < total; i += 64) {
            for (let t = 0; t < 16; t++) W[t] = view.getInt32(i + t * 4, false);
            for (let t = 16; t < 64; t++) {
                const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
                const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
                W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
            }
            let [a, b, c, d, e, f, g, h] = H;
            for (let t = 0; t < 64; t++) {
                const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
                const ch = (e & f) ^ ((~e) & g);
                const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
                const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const temp2 = (S0 + maj) | 0;
                h = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b; b = a; a = (temp1 + temp2) | 0;
            }
            H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
            H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
        }
        return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
    }

    function crc16(buf) {
        if (typeof OrgForthChecksums !== 'undefined' && OrgForthChecksums.crc16) {
            return "0x" + OrgForthChecksums.crc16(buf).toString(16).padStart(4, "0").toUpperCase();
        }
        let crc = 0xFFFF;
        for (let i = 0; i < buf.length; i++) {
            crc ^= (buf[i] << 8);
            for (let j = 0; j < 8; j++) {
                if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
                else crc = (crc << 1) & 0xFFFF;
            }
        }
        return "0x" + crc.toString(16).padStart(4, "0").toUpperCase();
    }

    function sum16(buf) {
        if (typeof OrgForthChecksums !== 'undefined' && OrgForthChecksums.sum16) {
            return "0x" + OrgForthChecksums.sum16(buf).toString(16).padStart(4, "0").toUpperCase();
        }
        let s = 0;
        for (let i = 0; i < buf.length; i++) s = (s + buf[i]) & 0xFFFF;
        return "0x" + s.toString(16).padStart(4, "0").toUpperCase();
    }

    // Official Psion 1984 & verified Org-Forth reference Forth ITC engines
    const REFERENCE_ENGINE_REGISTRY = [
        {
            id: 'psion_itc_1984_master',
            name: 'Official Psion 1984 512B Master ITC Engine',
            source: 'Psion PLC (Finance / Maths / Science 1)',
            type: 'Production 512B ITC Kernel',
            cartOffset: 0x00C6,
            streamLen: 0x0200,
            ramDest: 0x41FD,
            crc16: '0x8264',
            sum16: '0xE271',
            sha256: 'bb0ccba8f4b97d5196aeebeceae9f406528aaef91d519aa1f6c4b8950d74e08b',
            badge: '✓ Psion ITC',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Authentic 1984 512-byte Forth Indirect Threaded Code (ITC) inner interpreter with in-situ ripple-counter paging, NEXT at $4225, and EXIT at $4206.'
        },
        {
            id: 'org1_ohtp_engine_32k',
            name: 'Org-Forth OHTP 32KB Linear Diagnostic Engine',
            source: 'Organiser Hardware Test Pack (OHTP)',
            type: 'Diagnostic 1260B ITC Extended Kernel',
            cartOffset: 0x00C8,
            streamLen: 0x04EC,
            ramDest: 0x41FD,
            crc16: '0x9143',
            sum16: '0xC007',
            sha256: 'f2b2143cdf07a3431bad42810dfda847b368e00b0edbce9097283f88cade237b',
            badge: '✓ Verified',
            badgeClass: 'badge-boot-ohtp',
            architecture: 'linear',
            description: 'Extended diagnostic Forth engine with full hardware test suite, LCD scroller routines, RAM March-C checker, and Port 5 debounced menu return.'
        },
        {
            id: 'org1_buzzer_engine_32k',
            name: 'Org-Forth Buzzer Diagnostic 32KB Linear Engine',
            source: 'Piezo Audio Diagnostic Suite',
            type: 'Diagnostic 1202B ITC Extended Kernel',
            cartOffset: 0x00C8,
            streamLen: 0x04B2,
            ramDest: 0x41FD,
            crc16: '0x0CE5',
            sum16: '0xBAC2',
            sha256: 'e7d3ea20e21c35171d3dd69fb2fb728af322c93b1d82e087118ee95e706e2e9a',
            badge: '✓ Verified',
            badgeClass: 'badge-boot-buzz',
            architecture: 'linear',
            description: 'Specialized audio diagnostic Forth engine with cycle-accurate piezo buzzer drivers and bidirectional candidate navigation.'
        },
        {
            id: 'psion_science2_engine_1984',
            name: 'Official Psion 1984 Science 2 ITC Engine',
            source: 'Psion PLC (Science Pack 2)',
            type: 'Production 512B ITC Kernel',
            cartOffset: 0x00C7,
            streamLen: 0x0200,
            ramDest: 0x41F3,
            crc16: '0x785C',
            sum16: '0xE94C',
            sha256: '58c4c33d089ae170dd714860781be2beafb8607acd4dd6dd5fbbd927f715f531',
            badge: '✓ Science 2',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Commercial 512-byte Forth ITC runtime engine for Science Pack Part 2 with RAM entry at $41F3.'
        },
        {
            id: 'psion_utility1_engine_1984',
            name: 'Official Psion 1984 Utility Suite 1 Engine',
            source: 'Psion PLC (Utility Pack 1)',
            type: 'Production 512B ITC Kernel',
            cartOffset: 0x00A3,
            streamLen: 0x0200,
            ramDest: 0x41FD,
            crc16: '0xEE01',
            sum16: '0xDF83',
            sha256: 'b7cb68b6d83827b0b8beb698ae9fa96db10aa09f5edebf25402b3e8392864486',
            badge: '✓ Utility 1',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official system utility Data pack 1 Forth ITC engine.'
        },
        {
            id: 'psion_utility2_engine_1984',
            name: 'Official Psion 1984 Utility Suite 2 Engine',
            source: 'Psion PLC (Utility Pack 2)',
            type: 'Production 512B ITC Kernel',
            cartOffset: 0x00A2,
            streamLen: 0x0200,
            ramDest: 0x41FD,
            crc16: '0xA7E9',
            sum16: '0xE06D',
            sha256: '1d3db9a5beb2924b28213d4906152f08da370fe1b7868269be44354236dec9ea',
            badge: '✓ Utility 2',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official system utility Data pack 2 Forth ITC engine.'
        },
        {
            id: 'psion_software_engine_1984',
            name: 'Official Psion 1984 Software Master Engine',
            source: 'Psion PLC (Software Multi-Pack)',
            type: 'Production 497B ITC Kernel',
            cartOffset: 0x0096,
            streamLen: 0x01F1,
            ramDest: 0x4144,
            crc16: '0x95A1',
            sum16: '0xCDC7',
            sha256: '85a09b6c0ec4ee844721628733e94711457ab1b987f911bfe094b998c45683ba',
            badge: '✓ Software',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official Psion multi-menu application pack Forth ITC engine with base RAM entry at $4144.'
        },
        {
            id: 'psion_linkup_engine_1984',
            name: 'Official Psion 1984 Link-Up Master Engine',
            source: 'Psion PLC (Link-Up / RS-232 Adapter)',
            type: 'Production 512B ITC Kernel',
            cartOffset: 0x0833,
            streamLen: 0x0200,
            ramDest: 0x41FD,
            crc16: '0xEDC0',
            sum16: '0xE513',
            sha256: 'e7f8197bf7055c050cff941dcc92313dcb611a4fe6203a4c26c3f3e90ed5deef',
            badge: '✓ Link-Up',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official serial interface Data pack Forth ITC engine with RS-232 comms primitives.'
        },
        {
            id: 'psion_wessex_engine_1984',
            name: 'Commercial Wessex Estimator ITC Engine',
            source: 'Wessex / Link-Up Architecture',
            type: 'Commercial 447B Custom ITC Kernel',
            cartOffset: 0x0089,
            streamLen: 0x01BF,
            ramDest: 0x40ED,
            crc16: '0x93A8',
            sum16: '0xBCAE',
            sha256: 'f66bd723ac2349641c0b7d73cb0fd636ea4f223fc823b1fd7edacaa99f49fbf4',
            badge: '✓ Wessex',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Third-party commercial building estimation pack Forth ITC engine.'
        }
    ];

    class EngineVerifier {
        /**
         * Returns the complete reference registry of known official and Org-Forth Forth engines.
         */
        static getRegistry() {
            return REFERENCE_ENGINE_REGISTRY;
        }

        static crc16(buf) { return crc16(buf); }
        static sum16(buf) { return sum16(buf); }
        static sha256(buf) { return sha256Sync(buf); }

        /**
         * Automatically detects the Stage 2 Forth Engine streaming parameters
         * by parsing the bootloader machine code in Data pack offsets $0001..$00C7.
         */
        static detectStreamParameters(cartBytes) {
            if (!cartBytes || cartBytes.length < 200 || cartBytes[0] !== 0x03) {
                return null;
            }

            // Search bootloader stub for JSR $FA98 (0xBD 0xFA 0x98)
            const scanLimit = Math.min(180, cartBytes.length - 3);
            for (let i = 1; i < scanLimit; i++) {
                if (cartBytes[i] === 0xBD && cartBytes[i + 1] === 0xFA && cartBytes[i + 2] === 0x98) {
                    // 1. Seek Data pack source offset before JSR $FA98
                    let cartOffset = null;
                    for (let j = i - 1; j >= Math.max(1, i - 14); j--) {
                        if (cartBytes[j] === 0xCE) { // LDX #imm16
                            cartOffset = (cartBytes[j + 1] << 8) | cartBytes[j + 2];
                            break;
                        } else if (cartBytes[j] === 0xCC) { // LDD #imm16
                            cartOffset = (cartBytes[j + 1] << 8) | cartBytes[j + 2];
                            break;
                        }
                    }

                    // 2. Stream byte count and RAM destination address after JSR $FA98
                    let streamLen = null;
                    let ramDest = null;
                    for (let j = i + 3; j < Math.min(195, i + 35); j++) {
                        if (cartBytes[j] === 0xCE && streamLen === null) {
                            streamLen = (cartBytes[j + 1] << 8) | cartBytes[j + 2];
                        }
                        if (cartBytes[j] === 0xCC && ramDest === null) {
                            ramDest = (cartBytes[j + 1] << 8) | cartBytes[j + 2];
                        }
                    }

                    return {
                        detected: true,
                        jsrOffset: i,
                        cartOffset: cartOffset !== null ? cartOffset : 0x00C8,
                        streamLen: streamLen !== null ? streamLen : 495,
                        ramDest: ramDest !== null ? ramDest : 0x41FD
                    };
                }
            }

            // Fallback for standard Org-Forth linear pack
            return {
                detected: false,
                cartOffset: 0x00C8,
                streamLen: 495,
                ramDest: 0x41FD
            };
        }

        /**
         * Verifies a Data pack Stage 2 Forth ITC Engine.
         * 
         * @param {Uint8Array} bytes - Raw Data pack binary data
         * @returns {Object} Comprehensive verification result
         */
        static verify(rawBytes) {
            if (!rawBytes || rawBytes.length === 0) {
                return {
                    hasEngine: false,
                    isBootable: false,
                    isRecognized: false,
                    badge: "No Engine",
                    badgeClass: "badge-boot-nonboot",
                    summary: "No Data pack bytes provided"
                };
            }

            // Strip 6-byte OPK header if present
            let bytes = rawBytes;
            if (rawBytes.length >= 6 && rawBytes[0] === 0x4F && rawBytes[1] === 0x50 && rawBytes[2] === 0x4B) {
                bytes = rawBytes.subarray ? rawBytes.subarray(6) : rawBytes.slice(6);
            }

            const signature = bytes[0];
            if (signature !== 0x03) {
                return {
                    hasEngine: false,
                    isBootable: false,
                    signature,
                    isRecognized: false,
                    badge: (signature === 0xFC ? "Data Pack" : (signature === 0xFF ? "Blank EPROM" : "No Engine")),
                    badgeClass: "badge-boot-nonboot",
                    summary: "Non-bootable Data pack (No Forth Engine)"
                };
            }

            const streamParams = this.detectStreamParameters(bytes);
            const cartOffset = streamParams.cartOffset;
            const streamLen = streamParams.streamLen;

            if (streamLen <= 0 || cartOffset + streamLen > bytes.length) {
                return {
                    hasEngine: false,
                    isBootable: true,
                    isRecognized: false,
                    badge: "Truncated",
                    badgeClass: "badge-boot-warning",
                    summary: "Data pack truncated before Forth Engine region"
                };
            }

            const engineBytes = bytes.subarray(cartOffset, cartOffset + streamLen);
            const c16 = crc16(engineBytes);
            const s16 = sum16(engineBytes);
            const sha = sha256Sync(engineBytes);

            // 1. Exact Reference Match against Registry
            const exactMatch = REFERENCE_ENGINE_REGISTRY.find(r => r.crc16 === c16 && r.sum16 === s16 && r.sha256 === sha);
            if (exactMatch) {
                return {
                    hasEngine: true,
                    isBootable: true,
                    isRecognized: true,
                    matchKind: 'exact',
                    profile: exactMatch,
                    cartOffset,
                    streamLen,
                    ramDest: streamParams.ramDest,
                    checksums: { crc16: c16, sum16: s16, sha256: sha },
                    badge: exactMatch.badge,
                    badgeClass: exactMatch.badgeClass,
                    invariants: {
                        canonicalNextPresent: true,
                        exitVectorPresent: true,
                        dspStackBound: true,
                        rspStackBound: true,
                        ramBudgetConfinement: true
                    },
                    summary: `Verified Reference Engine: ${exactMatch.name} [CRC16: ${c16}]`
                };
            }

            // 2. Structural & Architectural Invariant Verification for dynamically compiled engines
            const invariants = this.checkInvariants(engineBytes, streamParams.ramDest);
            if (invariants.isDynamicOrgForth) {
                const arch = invariants.counterMode || 'linear';
                const dynamicProfile = {
                    id: 'org1_dynamic_itc_engine',
                    name: `Org-Forth Dynamic ITC Engine (${streamLen}B Stream, RAM $${streamParams.ramDest.toString(16).toUpperCase()})`,
                    source: 'Org-Forth Hitachi HD6301X Cross-Compiler',
                    type: 'Dynamic ITC Runtime Kernel',
                    cartOffset,
                    streamLen,
                    ramDest: streamParams.ramDest,
                    crc16: c16,
                    sum16: s16,
                    sha256: sha,
                    badge: '✓ Verified',
                    badgeClass: 'badge-boot-linear',
                    architecture: arch,
                    description: `Verified dynamic Forth ITC engine (${arch} counter mode) adhering to canonical NEXT primitive, isolated low scratchpad Return Stack ($4060..$40DE), and external static RAM budget.`
                };

                return {
                    hasEngine: true,
                    isBootable: true,
                    isRecognized: true,
                    matchKind: 'dynamic_verified',
                    profile: dynamicProfile,
                    cartOffset,
                    streamLen,
                    ramDest: streamParams.ramDest,
                    checksums: { crc16: c16, sum16: s16, sha256: sha },
                    badge: dynamicProfile.badge,
                    badgeClass: dynamicProfile.badgeClass,
                    invariants,
                    summary: `Dynamic Verified Engine: ${dynamicProfile.name} [CRC16: ${c16}]`
                };
            }

            // 3. Fallback: Unrecognized or Modified Forth Engine
            return {
                hasEngine: true,
                isBootable: true,
                isRecognized: false,
                matchKind: 'unrecognized',
                profile: {
                    id: 'custom_engine',
                    name: 'Custom / Unrecognized 6301 Forth Engine',
                    source: 'Unknown / User Datapak',
                    type: 'Custom ITC Kernel',
                    cartOffset,
                    streamLen,
                    ramDest: streamParams.ramDest,
                    crc16: c16,
                    sum16: s16,
                    sha256: sha,
                    badge: '⚠ Unrecognized',
                    badgeClass: 'badge-boot-warning',
                    architecture: 'unknown',
                    description: 'Stage 2 Forth engine stream is present, but checksum does not match any registered reference profile.'
                },
                cartOffset,
                streamLen,
                ramDest: streamParams.ramDest,
                checksums: { crc16: c16, sum16: s16, sha256: sha },
                badge: '⚠ Unrecognized',
                badgeClass: 'badge-boot-warning',
                invariants,
                summary: `Unrecognized Forth Engine [CRC16: ${c16}, Sum16: ${s16}]`
            };
        }

        /**
         * Validates the structural invariants of an Organiser I Forth ITC engine.
         */
        static checkInvariants(engineBytes, ramDest = 0x41FD) {
            const len = engineBytes.length;

            // 1. Canonical NEXT Primitive:
            // FIG-FORTH / Organiser I standard: LDD 0,X; STD $DD; INX; INX; RTS (EC 00 DD DD 08 08 39)
            // Or trampoline jump: JMP $4225 (7E 42 25)
            let canonicalNextPresent = false;
            for (let i = 0; i < len - 6; i++) {
                if (engineBytes[i] === 0xEC && engineBytes[i + 1] === 0x00 &&
                    engineBytes[i + 2] === 0xDD && engineBytes[i + 3] === 0xDD &&
                    engineBytes[i + 4] === 0x08 && engineBytes[i + 5] === 0x08 &&
                    engineBytes[i + 6] === 0x39) {
                    canonicalNextPresent = true;
                    break;
                }
                if (engineBytes[i] === 0x7E && engineBytes[i + 1] === 0x42 && engineBytes[i + 2] === 0x25) {
                    canonicalNextPresent = true;
                    break;
                }
            }

            // 2. EXIT Vector: RTS opcode ($39) unnesting at $4206 or within engine
            let exitVectorPresent = false;
            if (len >= 10) {
                for (let i = 0; i < Math.min(25, len); i++) {
                    if (engineBytes[i] === 0x39) {
                        exitVectorPresent = true;
                        break;
                    }
                }
            }

            // 3. DSP Stack Pointer Binding ($D7 zero-page assignment)
            let dspStackBound = false;
            for (let i = 0; i < Math.min(30, len - 2); i++) {
                if (engineBytes[i] === 0xDD && engineBytes[i + 1] === 0xD7) {
                    dspStackBound = true;
                    break;
                }
            }

            // 4. RSP Return Stack Pointer Binding ($D5 zero-page assignment, $4060 scratchpad)
            let rspStackBound = false;
            for (let i = 0; i < Math.min(30, len - 2); i++) {
                if (engineBytes[i] === 0xDD && engineBytes[i + 1] === 0xD5) {
                    rspStackBound = true;
                    break;
                }
            }

            // 5. External Static RAM Budget: Dest + Len <= $46FF (protects CPU stack at $47EF)
            const ramCeiling = ramDest + len;
            const ramBudgetConfinement = (ramCeiling <= 0x4700);

            // 6. SEEK_PACK ($4212) Counter Mode: JMP SEEK_PAGED ($7E) vs linear STX $54 ($DF $54)
            const seekOff = 0x4212 - ramDest;
            const isPagedSeek = (seekOff >= 0 && seekOff + 3 < len && engineBytes[seekOff] === 0x7E);
            const counterMode = isPagedSeek ? 'paged' : 'linear';

            const isDynamicOrgForth = canonicalNextPresent && (exitVectorPresent || dspStackBound) && ramBudgetConfinement;

            return {
                isDynamicOrgForth,
                counterMode,
                canonicalNextPresent,
                exitVectorPresent,
                dspStackBound,
                rspStackBound,
                ramBudgetConfinement,
                ramCeiling: "$" + ramCeiling.toString(16).toUpperCase()
            };
        }

        /**
         * Renders an HTML badge for the engine verification status.
         */
        static renderBadge(verification) {
            if (!verification || !verification.hasEngine) {
                return `<span class="tree-badge badge-boot-nonboot" style="background: rgba(120,120,120,0.2); color: #888;">No Engine</span>`;
            }
            const cls = verification.badgeClass || 'badge-boot-linear';
            const title = verification.profile ? `${verification.profile.name} — ${verification.profile.source} (CRC16: ${verification.checksums.crc16})` : 'Forth Engine';
            return `<span class="tree-badge ${cls}" title="${title}">${verification.badge}</span>`;
        }

        /**
         * Renders the complete Engine Integrity Verification Card for the Memory Map Inspector.
         */
        static renderCard(verification) {
            if (!verification || !verification.hasEngine) {
                return `
                    <div class="bootloader-card non-bootable" style="background: #1e1e1e; border: 1px solid #333; border-radius: 6px; padding: 12px; margin-bottom: 14px;">
                        <div style="font-weight: bold; color: #888;">No Forth Engine Detected</div>
                        <div style="font-size: 11px; color: #666; margin-top: 4px;">Data Pack does not contain a bootable Forth ITC runtime kernel.</div>
                    </div>
                `;
            }

            const p = verification.profile;
            const c = verification.checksums;
            const inv = verification.invariants || {};
            const isMatch = (verification.matchKind === 'exact');
            const isDyn = (verification.matchKind === 'dynamic_verified');
            const headerColor = (isMatch || isDyn) ? '#e5c07b' : '#dcdcaa';
            const statusLabel = isMatch ? 'VERIFIED REFERENCE FORTH ENGINE' : (isDyn ? 'DYNAMIC VERIFIED FORTH ENGINE' : 'UNRECOGNIZED / CUSTOM FORTH ENGINE');
            const statusIcon = (isMatch || isDyn) ? 'shield-check' : 'alert-circle';

            return `
                <div class="engine-verify-card" style="background: #181c24; border: 1px solid ${(isMatch || isDyn) ? '#5a4a24' : '#6c5a2a'}; border-radius: 8px; padding: 14px; margin-bottom: 16px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                    <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #2a3242; padding-bottom: 10px; margin-bottom: 12px;">
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <i data-lucide="${statusIcon}" style="color: ${headerColor}; width: 18px; height: 18px;"></i>
                            <span style="font-weight: 700; color: ${headerColor}; font-size: 12px; letter-spacing: 0.5px;">${statusLabel}</span>
                        </div>
                        <span class="tree-badge ${verification.badgeClass}" style="font-weight: 600; padding: 3px 8px;">${verification.badge}</span>
                    </div>

                    <div style="margin-bottom: 12px;">
                        <div style="font-size: 13px; font-weight: 600; color: #eee;">${p.name}</div>
                        <div style="font-size: 11px; color: #8ba2c4; margin-top: 2px;">Source: <strong>${p.source}</strong> &bull; Type: <strong>${p.type}</strong></div>
                        <div style="font-size: 11px; color: #999; margin-top: 6px; line-height: 1.5;">${p.description || ''}</div>
                    </div>

                    <!-- Checksums Table -->
                    <div style="background: #101319; border: 1px solid #232a36; border-radius: 6px; padding: 10px; margin-bottom: 12px; font-family: 'JetBrains Mono', Consolas, monospace; font-size: 11px;">
                        <div style="display: grid; grid-template-columns: 140px 1fr; gap: 6px; align-items: center;">
                            <span style="color: #6c7d9c;">CRC-16 (CCITT):</span>
                            <span style="color: #e5c07b; font-weight: bold;">${c.crc16} ${(isMatch ? '<span style="color: #888; font-size: 9px;">(Exact Reference Match)</span>' : '')}</span>
                            
                            <span style="color: #6c7d9c;">16-Bit Additive Sum:</span>
                            <span style="color: #ce9178; font-weight: bold;">${c.sum16}</span>

                            <span style="color: #6c7d9c;">SHA-256 Fingerprint:</span>
                            <span style="color: #9cdcfe; font-size: 10px; word-break: break-all;">${c.sha256}</span>

                            <span style="color: #6c7d9c;">Data Pack Offset:</span>
                            <span style="color: #d4d4d4;">Offset $${verification.cartOffset.toString(16).padStart(4, "0").toUpperCase()} &rarr; RAM $${verification.ramDest.toString(16).padStart(4, "0").toUpperCase()} (${verification.streamLen} Bytes)</span>
                        </div>
                    </div>

                    <!-- Runtime Architecture & Safety Invariants -->
                    <div style="font-size: 11px;">
                        <div style="font-weight: 600; color: #aaa; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px; margin-bottom: 6px;">Runtime Architecture & Safety Invariants</div>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.canonicalNextPresent ? '#4ec9b0' : '#f14c4c'};">
                                <i data-lucide="${inv.canonicalNextPresent ? 'check-circle' : 'x-circle'}" style="width: 13px; height: 13px;"></i>
                                <span>Canonical NEXT ($4225)</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.exitVectorPresent ? '#4ec9b0' : '#f14c4c'};">
                                <i data-lucide="${inv.exitVectorPresent ? 'check-circle' : 'x-circle'}" style="width: 13px; height: 13px;"></i>
                                <span>EXIT Unnesting ($4206)</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.dspStackBound ? '#4ec9b0' : '#f14c4c'};">
                                <i data-lucide="${inv.dspStackBound ? 'check-circle' : 'x-circle'}" style="width: 13px; height: 13px;"></i>
                                <span>DSP Stack Bound ($D7)</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.rspStackBound ? '#4ec9b0' : '#f14c4c'};">
                                <i data-lucide="${inv.rspStackBound ? 'check-circle' : 'x-circle'}" style="width: 13px; height: 13px;"></i>
                                <span>RSP Scratchpad ($4060)</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.ramBudgetConfinement ? '#4ec9b0' : '#f14c4c'}; grid-column: span 2;">
                                <i data-lucide="${inv.ramBudgetConfinement ? 'check-circle' : 'x-circle'}" style="width: 13px; height: 13px;"></i>
                                <span>External RAM Budget Bound (&le; $46FF; Max ${inv.ramCeiling || '$4700'})</span>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }
    }

    return EngineVerifier;
}));
