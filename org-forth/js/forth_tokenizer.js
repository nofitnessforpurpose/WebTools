/**
 * Shared Forth-79 / FIG-FORTH Tokenizer & MENU: Directive Parser for Org-Forth
 */
(function (globalScope) {
    "use strict";

    function tokenizeForth(source, options = {}) {
        if (typeof source !== "string") return [];
        const supportCString = !!options.supportCString;
        const tokens = [];
        let i = 0;
        const len = source.length;
        const isWs = (ch) => ch === " " || ch === "\t" || ch === "\n" || ch === "\r";

        while (i < len) {
            if (isWs(source[i])) { i++; continue; }

            // Strip Forth parenthetical comments ( ... )
            if (source[i] === "(" && (i + 1 >= len || isWs(source[i + 1]))) {
                i++;
                while (i < len && source[i] !== ")") i++;
                if (i < len && source[i] === ")") i++;
                continue;
            }

            // Strip Forth backslash line comments \ ...
            if (source[i] === "\\" && (i + 1 >= len || isWs(source[i + 1]))) {
                while (i < len && source[i] !== "\n" && source[i] !== "\r") i++;
                continue;
            }

            // Strip standalone MENU: directive lines
            if (
                (i === 0 || source[i - 1] === "\n" || source[i - 1] === "\r") &&
                source.slice(i, i + 5).toUpperCase() === "MENU:" &&
                (i + 5 >= len || isWs(source[i + 5]))
            ) {
                while (i < len && source[i] !== "\n" && source[i] !== "\r") i++;
                continue;
            }

            // Strip standalone DICT: / EXPORT: directive lines
            if (
                (i === 0 || source[i - 1] === "\n" || source[i - 1] === "\r") &&
                (
                    (source.slice(i, i + 5).toUpperCase() === "DICT:" && (i + 5 >= len || isWs(source[i + 5]))) ||
                    (source.slice(i, i + 7).toUpperCase() === "EXPORT:" && (i + 7 >= len || isWs(source[i + 7])))
                )
            ) {
                while (i < len && source[i] !== "\n" && source[i] !== "\r") i++;
                continue;
            }

            // ." ... " immediate print string
            if (source[i] === "." && source[i + 1] === "\"" && (i + 2 < len && isWs(source[i + 2]))) {
                i += 2;
                if (i < len && isWs(source[i])) i++;
                let str = "";
                while (i < len && source[i] !== "\"") str += source[i++];
                if (source[i] === "\"") i++;
                tokens.push({ type: "string", value: str });
                continue;
            }

            // ," ... " inline counted string literal (addr len)
            if (source[i] === "," && source[i + 1] === "\"" && (i + 2 < len && isWs(source[i + 2]))) {
                i += 2;
                if (i < len && isWs(source[i])) i++;
                let str = "";
                while (i < len && source[i] !== "\"") str += source[i++];
                if (source[i] === "\"") i++;
                tokens.push({ type: "cstring", value: str });
                continue;
            }

            // Optional C" ... " counted string (Organiser II)
            if (supportCString && (source[i] === "C" || source[i] === "c") && source[i + 1] === "\"" && (i + 2 < len && isWs(source[i + 2]))) {
                i += 2;
                if (i < len && isWs(source[i])) i++;
                let str = "";
                while (i < len && source[i] !== "\"") str += source[i++];
                if (source[i] === "\"") i++;
                tokens.push({ type: "cstring", value: str });
                continue;
            }

            let word = "";
            while (i < len && !isWs(source[i])) word += source[i++];
            const upper = word.toUpperCase();

            if (upper === ":") {
                tokens.push({ type: "def", val: ":" });
            } else if (upper === ";") {
                tokens.push({ type: "def", val: ";" });
            } else if (/^[-+]?\d+$/.test(upper)) {
                tokens.push({ type: "lit", value: parseInt(upper, 10) & 0xFFFF });
            } else if (/^\$[0-9A-F]+$/.test(upper)) {
                tokens.push({ type: "lit", value: parseInt(upper.slice(1), 16) & 0xFFFF });
            } else if (/^0X[0-9A-F]+$/.test(upper)) {
                tokens.push({ type: "lit", value: parseInt(upper.slice(2), 16) & 0xFFFF });
            } else if (/^%[01]+$/.test(upper)) {
                tokens.push({ type: "lit", value: parseInt(upper.slice(1), 2) & 0xFFFF });
            } else {
                tokens.push({ type: "word", name: upper });
            }
        }
        return tokens;
    }

    function parseMenuDeclarations(source) {
        if (typeof source !== "string") return [];
        const menus = [];
        const lines = source.split(/\r?\n/);
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (/^MENU:\s+/i.test(line)) {
                const rest = line.replace(/^MENU:\s+/i, "").trim();
                const parts = rest.split(/\s+/);
                if (parts.length >= 2) {
                    const label = parts[0];
                    const target = parts[1].toUpperCase();
                    let flags = null;
                    if (parts.length >= 3) {
                        const fStr = parts[2].trim();
                        if (/^\$[0-9A-Fa-f]+$/.test(fStr)) {
                            flags = parseInt(fStr.slice(1), 16) & 0xFFFF;
                        } else if (/^0x[0-9A-Fa-f]+$/i.test(fStr)) {
                            flags = parseInt(fStr.slice(2), 16) & 0xFFFF;
                        } else if (/^\d+$/.test(fStr)) {
                            flags = parseInt(fStr, 10) & 0xFFFF;
                        }
                    }
                    menus.push({ label, target, flags });
                }
            }
        }
        return menus;
    }

    const api = { tokenizeForth, parseMenuDeclarations };
    globalScope.OrgForthTokenizer = api;
    if (typeof window !== "undefined") window.OrgForthTokenizer = api;
    if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
