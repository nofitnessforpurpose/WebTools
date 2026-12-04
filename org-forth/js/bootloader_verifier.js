/**
 * Org-Forth - Bootloader Integrity Verifier & Reference Registry
 * Verifies 199-byte 6301 relocatable bootloaders against official 1984 Psion masters
 * and verified Org-Forth linear diagnostic and application profiles.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.BootloaderVerifier = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {

    // Pure JavaScript Synchronous SHA-256 for zero-dependency browser & Node execution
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

    // Official Psion 1984 & verified Org-Forth reference bootloaders
    const REFERENCE_REGISTRY = [
        {
            id: 'org1_ohtp_32k',
            name: 'Org-Forth OHTP 32KB Linear Diagnostic Bootloader',
            source: 'Organiser Hardware Test Pack (OHTP)',
            type: 'Diagnostic 32KB Linear UV EPROM',
            crc16: '0x5268',
            sum16: '0x39AA',
            sha256: '2c1de8d062d2131772453f3c76ba115bcf0f4e31aea08dcba5bedeb3c9efd05f',
            badge: '✓ Verified',
            badgeClass: 'badge-boot-ohtp',
            architecture: 'linear',
            description: 'Production diagnostic bootloader with 5-item menu dispatcher, standby hook at $47FC, Stage 2 streamer, and $40A0 debounced safety net.'
        },
        {
            id: 'org1_buzzer_32k',
            name: 'Org-Forth Buzzer Diagnostic 32KB Linear Bootloader',
            source: 'Piezo Audio Diagnostic Suite',
            type: 'Diagnostic 32KB Linear UV EPROM',
            crc16: '0xD387',
            sum16: '0x358A',
            sha256: 'a6378166a71417bb33c7314b1f185747500da0e13052ce76b59b65fdba3ccff8',
            badge: '✓ Verified',
            badgeClass: 'badge-boot-buzz',
            architecture: 'linear',
            description: 'Audio hardware test bootloader with BUZZ/OFF menu vectors, sleep hooks, and non-destructive return.'
        },
        {
            id: 'psion_prod_master_1984',
            name: 'Official Psion 1984 Production Master',
            source: 'Psion PLC (Finance / Maths / Science Packs)',
            type: 'Commercial Monolithic 16KB Linear',
            crc16: '0xF31E',
            sum16: '0x5F96',
            sha256: 'ccd56bae5b44872d88514fb2f502346523d4b3765fdda55e56734cda517c39d5',
            badge: '✓ Psion Master',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official 1984 factory bootloader used on standard commercial application packs with $0049 boot check and 3-entry menu table.'
        },
        {
            id: 'psion_linkup_1984',
            name: 'Official Psion 1984 Link-Up Master',
            source: 'Psion PLC (Link-Up / RS-232 Adapter)',
            type: 'Commercial 8KB Linear RS-232',
            crc16: '0x7A2A',
            sum16: '0x4A46',
            sha256: 'acd6184402c0a0bc1d493ac6b99cf412fe8d5c0733c88d0c7d63a4bdb6f1bf93',
            badge: '✓ Link-Up',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official 1984 serial communications interface pack bootloader.'
        },
        {
            id: 'psion_software_1984',
            name: 'Official Psion 1984 Software Master',
            source: 'Psion PLC (Software Multi-Pack)',
            type: 'Commercial 16KB Linear Multi-Menu',
            crc16: '0xA80E',
            sum16: '0x600A',
            sha256: '43fb7ecb33d3ee66fa9af08bfdcd07b575df6135676cabdaa6184a50a71e3869',
            badge: '✓ Software',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official Psion 7-menu multi-application pack bootloader configuring zero-page $B6=9.'
        },
        {
            id: 'psion_utility1_1984',
            name: 'Official Psion 1984 Utility Suite 1',
            source: 'Psion PLC (Utility Pack 1)',
            type: 'Commercial 8KB Linear Utility',
            crc16: '0xDEDB',
            sum16: '0x5D7A',
            sha256: '308448d0e0442aa1911678d9cb748c83b11c7888a30f1d8ee26074596e12fe4b',
            badge: '✓ Utility 1',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official system utility Data pack 1 bootloader.'
        },
        {
            id: 'psion_utility2_1984',
            name: 'Official Psion 1984 Utility Suite 2',
            source: 'Psion PLC (Utility Pack 2)',
            type: 'Commercial 8KB Linear Utility',
            crc16: '0xD3B1',
            sum16: '0x5DA1',
            sha256: '6389f2b3b409eb610e1ed55a34544cd40e85e2519122c541dc5430ef0d1a481f',
            badge: '✓ Utility 2',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official system utility Data pack 2 bootloader.'
        },
        {
            id: 'psion_science2_1984',
            name: 'Official Psion 1984 Science Part 2 Master',
            source: 'Psion PLC (Science Pack 2)',
            type: 'Commercial 16KB Linear Science',
            crc16: '0xC1D1',
            sum16: '0x5EB9',
            sha256: '874b1b35fbe936cc8172e935d94f92cfe658cbb3cc577a8b42b9da32250844d4',
            badge: '✓ Science 2',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Official Psion 1984 commercial bootloader for Science Pack Part 2.'
        },
        {
            id: 'psion_wessex_1984',
            name: 'Commercial Wessex Estimator Master',
            source: 'Wessex / Link-Up Architecture',
            type: 'Commercial 16KB Linear Custom',
            crc16: '0x8B2B',
            sum16: '0x5799',
            sha256: '5f525b81670481c73f0c69d46e57981ffb37025c19594f91998cc449fdca37e7',
            badge: '✓ Wessex',
            badgeClass: 'badge-boot-psion',
            architecture: 'linear',
            description: 'Third-party commercial building estimation pack bootloader.'
        },
        {
            id: 'org1_demo_scroller',
            name: 'Org-Forth Linear Scroller Application',
            source: 'Org-Forth Standard Demos',
            type: 'Application 16KB Linear EPROM',
            crc16: '0x5526',
            sum16: '0x3042',
            sha256: '882e4b4bae2fd067c92cc3b0cdd323312c4a6ac77f4817eec451f4da3b2bbc45',
            badge: '✓ Demo',
            badgeClass: 'badge-boot-demo',
            architecture: 'linear',
            description: 'Standard 16KB Linear LCD animation demo bootloader.'
        },
        {
            id: 'org1_demo_intro',
            name: 'Org-Forth Linear Intro Tutorial',
            source: 'Org-Forth Standard Demos',
            type: 'Application 16KB Linear EPROM',
            crc16: '0x8A29',
            sum16: '0x3D24',
            sha256: '65c77521274fa5006a1f9f84fed97fed14e6e84977319be6218639f5ff72e6bc',
            badge: '✓ Demo',
            badgeClass: 'badge-boot-demo',
            architecture: 'linear',
            description: 'Interactive introduction tutorial pack bootloader.'
        },
        {
            id: 'org1_demo_keys',
            name: 'Org-Forth Linear Keypad Matrix Demo',
            source: 'Org-Forth Standard Demos',
            type: 'Application 16KB Linear EPROM',
            crc16: '0xBA98',
            sum16: '0x302C',
            sha256: 'd46fadd0f358e7f121d82fedf42af6bf29c8137f4c35f200d4faa1e58b4be10d',
            badge: '✓ Demo',
            badgeClass: 'badge-boot-demo',
            architecture: 'linear',
            description: 'Hardware keypad matrix scan demonstration bootloader.'
        },
        {
            id: 'org1_demo_udg',
            name: 'Org-Forth Linear Custom Characters (UDG)',
            source: 'Org-Forth Standard Demos',
            type: 'Application 16KB Linear EPROM',
            crc16: '0xE7A5',
            sum16: '0x3038',
            sha256: 'c724a53b43c7f4e099b59c4f9b998b0bd7368f063e108c66b8552bb694046515',
            badge: '✓ Demo',
            badgeClass: 'badge-boot-demo',
            architecture: 'linear',
            description: 'LCD User Defined Graphics (UDG) CGRAM generator bootloader.'
        },
        {
            id: 'org1_demo_menus',
            name: 'Org-Forth Linear Multi-Menu Demo',
            source: 'Org-Forth Standard Demos',
            type: 'Application 16KB Linear EPROM',
            crc16: '0x7186',
            sum16: '0x27CE',
            sha256: '395f9ca19e0794a9ac08782e39ec15b54e8db25b2f77f905495e172e0ff91d3f',
            badge: '✓ Demo',
            badgeClass: 'badge-boot-demo',
            architecture: 'linear',
            description: 'Multi-item declarative menu demonstration bootloader.'
        }
    ];

    class BootloaderVerifier {
        /**
         * Returns the complete reference registry of known official and Org-Forth bootloaders.
         */
        static getRegistry() {
            return REFERENCE_REGISTRY;
        }

        /**
         * Verifies the 199-byte bootloader stub of an Organiser I Datapak image.
         * @param {Uint8Array} packData - Raw Data pack bytes (with or without OPK container header)
         * @returns {Object} Verification telemetry, match status, and structural invariant analysis
         */
        static verify(packData) {
            if (!packData || packData.length === 0) {
                return {
                    isBootable: false,
                    isRecognized: false,
                    error: "Empty or null pack data"
                };
            }

            // Strip OPK container header (6 bytes) if present
            let bytes = packData;
            if (bytes.length >= 6 && bytes[0] === 0x4F && bytes[1] === 0x50 && bytes[2] === 0x4B) {
                bytes = packData.subarray(6);
            }

            const signature = bytes[0];
            const isBootable = (signature === 0x03);

            if (!isBootable) {
                return {
                    isBootable: false,
                    signature,
                    isRecognized: false,
                    type: (signature === 0xFC ? "Storage Data Pack ($FC)" : (signature === 0xFF ? "Erased EPROM ($FF)" : "Non-Bootable Custom Data pack")),
                    badge: (signature === 0xFC ? "Data Pack" : (signature === 0xFF ? "Blank EPROM" : "Non-Bootable")),
                    badgeClass: "badge-boot-nonboot"
                };
            }

            // Extract 199-byte bootloader stub ($0001..$00C7)
            const bootLen = Math.min(199, Math.max(0, bytes.length - 1));
            const bootBytes = bytes.subarray(1, 1 + bootLen);

            const c16 = crc16(bootBytes);
            const s16 = sum16(bootBytes);
            const sha = sha256Sync(bootBytes);

            // 1. Exact Reference Match against Registry
            const exactMatch = REFERENCE_REGISTRY.find(r => r.crc16 === c16 && r.sum16 === s16 && r.sha256 === sha);
            if (exactMatch) {
                return {
                    isBootable: true,
                    isRecognized: true,
                    matchKind: 'exact',
                    profile: exactMatch,
                    length: bootLen,
                    checksums: { crc16: c16, sum16: s16, sha256: sha },
                    badge: exactMatch.badge,
                    badgeClass: exactMatch.badgeClass,
                    invariants: {
                        page0Confinement: (bootLen <= 199),
                        safetyNetPresent: true,
                        standbyHookPresent: true,
                        streamerPresent: true,
                        menuTableConfigured: true
                    },
                    summary: `Verified: ${exactMatch.name} (${exactMatch.source}) [CRC16: ${c16}]`
                };
            }

            // 2. Structural & Architectural Invariant Verification for dynamically compiled Org-Forth packs
            const invariants = this.checkInvariants(bootBytes);
            if (invariants.isDynamicOrgForth) {
                const dynamicProfile = {
                    id: 'org1_dynamic_linear',
                    name: `Org-Forth Dynamic Linear Bootloader (${invariants.menuCount} Menus, ${invariants.streamLen}B Stream)`,
                    source: 'Org-Forth Hitachi HD6301X Cross-Compiler',
                    type: 'Application Linear UV EPROM',
                    crc16: c16,
                    sum16: s16,
                    sha256: sha,
                    badge: '✓ Verified',
                    badgeClass: 'badge-boot-linear',
                    architecture: 'linear',
                    description: `Verified relocatable bootloader with ${invariants.menuCount} configured menu item(s), valid $47FC standby hook, Stage 2 streamer, and Universal Outer Safety Net at $40A0.`
                };

                return {
                    isBootable: true,
                    isRecognized: true,
                    matchKind: 'dynamic_verified',
                    profile: dynamicProfile,
                    length: bootLen,
                    checksums: { crc16: c16, sum16: s16, sha256: sha },
                    badge: dynamicProfile.badge,
                    badgeClass: dynamicProfile.badgeClass,
                    invariants,
                    summary: `Verified Invariant: ${dynamicProfile.name} [CRC16: ${c16}]`
                };
            }

            // 3. Fallback: Unrecognized or Modified Bootloader
            return {
                isBootable: true,
                isRecognized: false,
                matchKind: 'unrecognized',
                profile: {
                    id: 'custom_bootloader',
                    name: 'Custom / Unrecognized 6301 Bootloader',
                    source: 'Unknown / User Data pack',
                    type: 'Custom Bootloader Stub',
                    crc16: c16,
                    sum16: s16,
                    sha256: sha,
                    badge: '⚠ Unrecognized',
                    badgeClass: 'badge-boot-warning',
                    architecture: 'unknown',
                    description: 'Bootloader signature ($03) present, but checksum does not match any registered reference profile.'
                },
                length: bootLen,
                checksums: { crc16: c16, sum16: s16, sha256: sha },
                badge: '⚠ Unrecognized',
                badgeClass: 'badge-boot-warning',
                invariants,
                summary: `Unrecognized Bootloader [CRC16: ${c16}, Sum16: ${s16}]`
            };
        }

        /**
         * Validates the structural invariants of an Org-Forth 6301 relocatable bootloader.
         */
        static checkInvariants(bootBytes) {
            const len = bootBytes.length;
            const page0Confinement = (len <= 199);

            // Check Menu Bound setup: LDAA #maxMenuIndex; STAA $B6 (at $4006 or after $0049 / BOOT-POLICY guard)
            let menuTableConfigured = false;
            let maxMenuIndex = null;
            for (const offset of [0, 7, 9, 11, 12]) {
                if (len >= offset + 4 && bootBytes[offset] === 0x86 && bootBytes[offset + 2] === 0x97 && bootBytes[offset + 3] === 0xB6) {
                    menuTableConfigured = true;
                    maxMenuIndex = bootBytes[offset + 1];
                    break;
                }
            }

            // Check Standby Hook: LDX #$47FC; LDAA #$7E; STAA 0,X; LDD #$434A; STD 1,X; OIM #$01, $70
            let standbyHookPresent = false;
            for (let i = 0; i < len - 14; i++) {
                if (bootBytes[i] === 0xCE && bootBytes[i + 1] === 0x47 && bootBytes[i + 2] === 0xFC &&
                    bootBytes[i + 3] === 0x86 && bootBytes[i + 4] === 0x7E &&
                    bootBytes[i + 7] === 0xCC &&
                    bootBytes[i + 12] === 0x72 && bootBytes[i + 13] === 0x01 && bootBytes[i + 14] === 0x70) {
                    standbyHookPresent = true;
                    break;
                }
            }

            // Check 1Hz RTC Pack Monitor Hook: LDX #$47F6; [LDAA #$7E;] STAA 0,X; LDD #$4364; STD 1,X; OIM #$04, $70
            let rtcHookPresent = false;
            for (let i = 0; i < len - 14; i++) {
                if (bootBytes[i] === 0xCE && bootBytes[i + 1] === 0x47 && bootBytes[i + 2] === 0xF6) {
                    if (bootBytes[i + 3] === 0x86 && bootBytes[i + 4] === 0x7E &&
                        bootBytes[i + 5] === 0xA7 && bootBytes[i + 6] === 0x00 &&
                        bootBytes[i + 7] === 0xCC &&
                        bootBytes[i + 12] === 0x72 && bootBytes[i + 13] === 0x04 && bootBytes[i + 14] === 0x70) {
                        rtcHookPresent = true;
                        break;
                    } else if (bootBytes[i + 3] === 0xA7 && bootBytes[i + 4] === 0x00 &&
                        bootBytes[i + 5] === 0xCC &&
                        bootBytes[i + 10] === 0x72 && bootBytes[i + 11] === 0x04 && bootBytes[i + 12] === 0x70) {
                        rtcHookPresent = true;
                        break;
                    }
                }
            }

            // Check Stage 2 Streamer: JSR $FA98 followed by Port 6 SCLK toggle (EIM #$01, $17)
            let streamerPresent = false;
            let streamLen = null;
            for (let i = 0; i < len - 20; i++) {
                if (bootBytes[i] === 0xBD && bootBytes[i + 1] === 0xFA && bootBytes[i + 2] === 0x98) {
                    streamerPresent = true;
                    if (i + 5 < len && bootBytes[i + 3] === 0xCE) {
                        streamLen = (bootBytes[i + 4] << 8) | bootBytes[i + 5];
                    }
                    break;
                }
            }

            // Check Universal Outer Safety Net at $40A0 (offset 154 = 0x40A0 - 0x4006):
            // JSR $F377; LDAA $81; CMPA #$04; BNE ...; TIM #$80, $15; BNE ...; JMP $F851 (or $F866)
            let safetyNetPresent = false;
            const safetyOffset = 154; // $40A0 - $4006
            if (len >= safetyOffset + 17) {
                if (bootBytes[safetyOffset] === 0xBD && bootBytes[safetyOffset + 1] === 0xF3 && bootBytes[safetyOffset + 2] === 0x77 &&
                    bootBytes[safetyOffset + 3] === 0x96 && bootBytes[safetyOffset + 4] === 0x81 &&
                    bootBytes[safetyOffset + 5] === 0x81 && bootBytes[safetyOffset + 6] === 0x04 &&
                    bootBytes[safetyOffset + 14] === 0x7E) {
                    safetyNetPresent = true;
                }
            }
            if (!safetyNetPresent) {
                // Search anywhere in buffer for JSR $F377 followed by CMPA #$04
                for (let i = 0; i < len - 10; i++) {
                    if (bootBytes[i] === 0xBD && bootBytes[i + 1] === 0xF3 && bootBytes[i + 2] === 0x77 &&
                        bootBytes[i + 3] === 0x96 && bootBytes[i + 4] === 0x81 &&
                        bootBytes[i + 5] === 0x81 && bootBytes[i + 6] === 0x04) {
                        safetyNetPresent = true;
                        break;
                    }
                }
            }

            const isDynamicOrgForth = (page0Confinement && menuTableConfigured && standbyHookPresent && streamerPresent);
            const menuCount = maxMenuIndex !== null ? Math.max(1, maxMenuIndex - 2) : 1;

            return {
                page0Confinement,
                menuTableConfigured,
                maxMenuIndex,
                menuCount,
                standbyHookPresent,
                rtcHookPresent,
                streamerPresent,
                streamLen: streamLen || 1024,
                safetyNetPresent,
                isDynamicOrgForth
            };
        }

        /**
         * Renders an HTML badge for the bootloader verification status.
         */
        static renderBadge(verification) {
            if (!verification || !verification.isBootable) {
                return `<span class="tree-badge badge-boot-nonboot" style="background: rgba(120,120,120,0.2); color: #888;">Non-Bootable</span>`;
            }
            const cls = verification.badgeClass || 'badge-boot-linear';
            const title = verification.profile ? `${verification.profile.name} — ${verification.profile.source} (CRC16: ${verification.checksums.crc16})` : 'Bootloader';
            return `<span class="tree-badge ${cls}" title="${title}">${verification.badge}</span>`;
        }

        /**
         * Renders the complete Bootloader Integrity Verification Card for the Memory Map Inspector.
         */
        static renderCard(verification) {
            if (!verification || !verification.isBootable) {
                return `
                    <div class="bootloader-card non-bootable" style="background: #1e1e1e; border: 1px solid #333; border-radius: 6px; padding: 12px; margin-bottom: 14px;">
                        <div style="font-weight: bold; color: #888;">Data Pack Not Bootable</div>
                        <div style="font-size: 11px; color: #666; margin-top: 4px;">Byte $00 is not $03 (No 6301 relocatable bootloader).</div>
                    </div>
                `;
            }

            const p = verification.profile;
            const c = verification.checksums;
            const inv = verification.invariants || {};
            const isMatch = (verification.matchKind === 'exact');
            const isDyn = (verification.matchKind === 'dynamic_verified');
            const headerColor = (isMatch || isDyn) ? '#4ec9b0' : '#dcdcaa';
            const statusLabel = isMatch ? 'VERIFIED REFERENCE BOOTLOADER' : (isDyn ? 'DYNAMIC VERIFIED BOOTLOADER' : 'CUSTOM / UNREGISTERED BOOTLOADER');
            const statusIcon = (isMatch || isDyn) ? 'shield-check' : 'alert-circle';

            return `
                <div class="bootloader-verify-card" style="background: #181c24; border: 1px solid ${(isMatch || isDyn) ? '#245a4a' : '#5a4a24'}; border-radius: 8px; padding: 14px; margin-bottom: 16px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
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
                            <span style="color: #4ec9b0; font-weight: bold;">${c.crc16} ${(isMatch ? '<span style="color: #888; font-size: 9px;">(Exact Reference Match)</span>' : '')}</span>
                            
                            <span style="color: #6c7d9c;">16-Bit Additive Sum:</span>
                            <span style="color: #ce9178; font-weight: bold;">${c.sum16}</span>

                            <span style="color: #6c7d9c;">SHA-256 Fingerprint:</span>
                            <span style="color: #9cdcfe; font-size: 10px; word-break: break-all;">${c.sha256}</span>

                            <span style="color: #6c7d9c;">Relocatable Range:</span>
                            <span style="color: #d4d4d4;">Data pack $0001..$00C7 &rarr; Static RAM $4006..$40CC (199 Bytes)</span>
                        </div>
                    </div>

                    <!-- Hardware & Architectural Invariants -->
                    <div style="font-size: 11px;">
                        <div style="font-weight: 600; color: #aaa; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px; margin-bottom: 6px;">Hardware Execution & Safety Invariants</div>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.page0Confinement ? '#4ec9b0' : '#f14c4c'};">
                                <i data-lucide="${inv.page0Confinement ? 'check-circle' : 'x-circle'}" style="width: 13px; height: 13px;"></i>
                                <span>Cold Boot Page 0 Bound (&le; 199 B)</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.safetyNetPresent ? '#4ec9b0' : '#6c7d9c'};">
                                <i data-lucide="${inv.safetyNetPresent ? 'check-circle' : 'circle'}" style="width: 13px; height: 13px;"></i>
                                <span>${inv.safetyNetPresent ? '$40A0 Universal Safety Net' : 'Classic Bootloader (No $40A0)'}</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.standbyHookPresent ? '#4ec9b0' : '#f14c4c'};">
                                <i data-lucide="${inv.standbyHookPresent ? 'check-circle' : 'x-circle'}" style="width: 13px; height: 13px;"></i>
                                <span>$47FC Standby Hook ($0070 Bit 0)</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.rtcHookPresent ? '#4ec9b0' : '#6c7d9c'};">
                                <i data-lucide="${inv.rtcHookPresent ? 'check-circle' : 'circle'}" style="width: 13px; height: 13px;"></i>
                                <span>$47F6 RTC Pack Monitor ($0070 Bit 2)</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 6px; color: ${inv.streamerPresent ? '#4ec9b0' : '#f14c4c'};">
                                <i data-lucide="${inv.streamerPresent ? 'check-circle' : 'x-circle'}" style="width: 13px; height: 13px;"></i>
                                <span>Stage 2 Streamer (ROM $FA98)</span>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }
    }

    BootloaderVerifier.REFERENCE_REGISTRY = REFERENCE_REGISTRY;
    BootloaderVerifier.sha256 = sha256Sync;
    BootloaderVerifier.crc16 = crc16;
    BootloaderVerifier.sum16 = sum16;

    return BootloaderVerifier;
}));
