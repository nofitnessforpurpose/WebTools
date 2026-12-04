/**
 * Shared Pack Binary & Intel HEX Exporters for Org-Forth
 */
(function (globalScope) {
    "use strict";

    function toIntelHex(bytes, mapped = false, capacity = null, pagingMode = "linear", mapperFn = null) {
        let targetBytes = bytes;
        if (mapped && typeof mapperFn === "function") {
            const cap = capacity || bytes.length;
            targetBytes = mapperFn(bytes, cap, pagingMode);
        }
        let hex = "";
        let currentUpper = -1;
        for (let addr = 0; addr < targetBytes.length; addr += 16) {
            const upper = (addr >>> 16) & 0xFFFF;
            if (upper !== currentUpper && (targetBytes.length > 0x10000 || currentUpper !== -1)) {
                currentUpper = upper;
                const uh = (upper >> 8) & 0xFF;
                const ul = upper & 0xFF;
                const extSum = 0x02 + 0x00 + 0x00 + 0x04 + uh + ul;
                const extCksum = ((-extSum) & 0xFF).toString(16).padStart(2, "0");
                hex += (`:02000004${upper.toString(16).padStart(4, "0")}${extCksum}`).toUpperCase() + "\n";
            }
            const slice = targetBytes.subarray ? targetBytes.subarray(addr, Math.min(addr + 16, targetBytes.length)) : targetBytes.slice(addr, Math.min(addr + 16, targetBytes.length));
            const len = slice.length;
            const addr16 = addr & 0xFFFF;
            const ah = (addr16 >> 8) & 0xFF;
            const al = addr16 & 0xFF;
            let sum = len + ah + al + 0x00;
            let line = `:${len.toString(16).padStart(2, "0")}${addr16.toString(16).padStart(4, "0")}00`;
            for (let i = 0; i < len; i++) {
                const b = slice[i];
                sum += b;
                line += b.toString(16).padStart(2, "0");
            }
            const cksum = ((-sum) & 0xFF).toString(16).padStart(2, "0");
            hex += (line + cksum).toUpperCase() + "\n";
        }
        hex += ":00000001FF\n";
        return hex;
    }

    function toOP1Format(bytes) {
        const len = bytes.length;
        const op1 = new Uint8Array(6 + len);
        op1[0] = 0x4F; op1[1] = 0x50; op1[2] = 0x4B; // "OPK"
        op1[3] = (len >> 16) & 0xFF;
        op1[4] = (len >> 8) & 0xFF;
        op1[5] = len & 0xFF;
        op1.set(bytes, 6);
        return op1;
    }

    function toOPKFormat(image, eopOffset) {
        let trimLen = image.length;
        if (typeof eopOffset === "number" && eopOffset > 0 && eopOffset + 2 <= image.length) {
            trimLen = eopOffset + 2;
        } else {
            let lastUsed = 15;
            for (let i = image.length - 1; i >= 16; i--) {
                if (image[i] !== 0xFF) {
                    lastUsed = i;
                    break;
                }
            }
            trimLen = Math.min(image.length, ((lastUsed + 3) & ~1));
        }
        const trimmed = image.subarray(0, trimLen);
        return toOP1Format(trimmed);
    }

    const api = { toIntelHex, toOP1Format, toOPKFormat };
    globalScope.OrgForthExporters = api;
    if (typeof window !== "undefined") window.OrgForthExporters = api;
    if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
