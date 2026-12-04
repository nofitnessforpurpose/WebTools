/**
 * Shared Model-Based Conditional Compilation Preprocessor for Org-Forth
 *
 * Supports FORTH-79 comment-embedded directives:
 *   ( #IF: <expr> )
 *   ( #ELIF: <expr> )
 *   ( #ELSE )
 *   ( #ENDIF )
 *
 * Boolean expressions support:
 *   - Operators: AND, OR, NOT, !, and curly-brace grouping { ... }
 *     (curly braces are used instead of inner parentheses to respect FORTH-79 comment rules)
 *   - Implicit OR between adjacent identifiers, e.g. ( #IF: LZ LZ64 )
 *
 * Unknown identifiers emit a warning and evaluate to false (excluding the section).
 * Excluded lines are replaced with empty lines to preserve 1:1 editor line numbers.
 */
(function (globalScope) {
    "use strict";

    const MODEL_PROFILES = {
        ORGANISER1: {
            tags: ["ORGANISER1", "ORG1", "LCD16X1", "RAM2K"]
        },
        ORG1: {
            tags: ["ORGANISER1", "ORG1", "LCD16X1", "RAM2K"]
        },
        CM: {
            tags: ["CM", "ORG2", "ORGANISER2", "LCD16X2", "RAM8K"]
        },
        XP: {
            tags: ["XP", "ORG2", "ORGANISER2", "LCD16X2", "RAM16K"]
        },
        XP32: {
            tags: ["XP32", "ORG2", "ORGANISER2", "LCD16X2", "RAM32K"]
        },
        LZ: {
            tags: ["LZ", "ORG2", "ORGANISER2", "LCD20X4", "RAM32K"]
        },
        LZ64: {
            tags: ["LZ64", "ORG2", "ORGANISER2", "LCD20X4", "RAM64K"]
        },
        POS: {
            tags: ["POS", "ORG2", "ORGANISER2", "LCD16X2", "RAM32K"]
        },
        POS432: {
            tags: ["POS432", "ORG2", "ORGANISER2", "LCD20X4", "RAM32K"]
        },
        POS464: {
            tags: ["POS464", "ORG2", "ORGANISER2", "LCD20X4", "RAM64K"]
        }
    };

    const KNOWN_IDENTIFIERS = new Set([
        "ORGANISER1", "ORG1", "ORGANISER2", "ORG2",
        "CM", "XP", "XP32", "LZ", "LZ64", "POS", "POS432", "POS464",
        "LCD16X1", "LCD16X2", "LCD20X4",
        "RAM2K", "RAM8K", "RAM16K", "RAM32K", "RAM64K",
        "EXEC-RAM", "EXEC-STREAMING"
    ]);

    function resolveTargetTags(context = {}) {
        const opts = typeof context === "string" ? { targetModel: context } : (context || {});
        const rawModel = String(opts.targetModel || "organiser1").trim().toUpperCase();
        const profile = MODEL_PROFILES[rawModel] || MODEL_PROFILES.ORGANISER1;
        const tags = new Set(profile.tags);

        const execMode = String(opts.execMode || "streaming").trim().toLowerCase();
        if (execMode === "ram") {
            tags.add("EXEC-RAM");
        } else {
            tags.add("EXEC-STREAMING");
        }
        return tags;
    }

    function tokenizeExpr(exprStr, lineNum) {
        const tokens = [];
        let i = 0;
        const len = exprStr.length;
        while (i < len) {
            const ch = exprStr[i];
            if (ch === " " || ch === "\t") {
                i++;
                continue;
            }
            if (ch === "{" || ch === "}") {
                tokens.push({ type: ch, val: ch });
                i++;
                continue;
            }
            if (ch === "!") {
                tokens.push({ type: "NOT", val: "!" });
                i++;
                continue;
            }
            let word = "";
            while (i < len && !/[\s{}!]/.test(exprStr[i])) {
                word += exprStr[i++];
            }
            const upper = word.toUpperCase();
            if (upper === "AND" || upper === "&&") {
                tokens.push({ type: "AND", val: upper });
            } else if (upper === "OR" || upper === "||") {
                tokens.push({ type: "OR", val: upper });
            } else if (upper === "NOT") {
                tokens.push({ type: "NOT", val: upper });
            } else {
                tokens.push({ type: "IDENT", val: upper, raw: word });
            }
        }
        if (tokens.length === 0) {
            throw new Error(`Line ${lineNum}: Empty expression in conditional directive.`);
        }
        return tokens;
    }

    function evaluateConditionExpr(exprStr, activeTags, lineNum, warnings) {
        const tokens = tokenizeExpr(exprStr, lineNum);
        let pos = 0;

        const peek = () => tokens[pos] || null;
        const consume = () => tokens[pos++];

        function isPrimaryStart(tok) {
            return tok && (tok.type === "IDENT" || tok.type === "NOT" || tok.type === "{");
        }

        function parseOr() {
            let left = parseAnd();
            while (peek()) {
                const tok = peek();
                if (tok.type === "OR") {
                    consume();
                    const right = parseAnd();
                    left = left || right;
                } else if (isPrimaryStart(tok)) {
                    // Support space-separated implicit OR (e.g., LZ LZ64)
                    const right = parseAnd();
                    left = left || right;
                } else {
                    break;
                }
            }
            return left;
        }

        function parseAnd() {
            let left = parseNot();
            while (peek() && peek().type === "AND") {
                consume();
                const right = parseNot();
                left = left && right;
            }
            return left;
        }

        function parseNot() {
            if (peek() && peek().type === "NOT") {
                consume();
                return !parseNot();
            }
            return parsePrimary();
        }

        function parsePrimary() {
            const tok = peek();
            if (!tok) {
                throw new Error(`Line ${lineNum}: Unexpected end of conditional expression '${exprStr.trim()}'.`);
            }
            if (tok.type === "{") {
                consume();
                const val = parseOr();
                const close = peek();
                if (!close || close.type !== "}") {
                    throw new Error(`Line ${lineNum}: Missing closing '}' in conditional expression '${exprStr.trim()}'.`);
                }
                consume();
                return val;
            }
            if (tok.type === "IDENT") {
                consume();
                if (!KNOWN_IDENTIFIERS.has(tok.val)) {
                    warnings.push(`Line ${lineNum}: Unknown model/capability identifier '${tok.raw}' in conditional directive; evaluating to false (section excluded).`);
                    return false;
                }
                return activeTags.has(tok.val);
            }
            throw new Error(`Line ${lineNum}: Unexpected token '${tok.val}' in conditional expression '${exprStr.trim()}'.`);
        }

        const result = parseOr();
        if (pos < tokens.length) {
            throw new Error(`Line ${lineNum}: Unexpected trailing token '${tokens[pos].val}' in conditional expression '${exprStr.trim()}'.`);
        }
        return result;
    }

    function parseDirectiveLine(trimmedLine) {
        const ifMatch = trimmedLine.match(/^\(\s*#IF:\s*([\s\S]*?)\s*\)$/i);
        if (ifMatch) return { kind: "IF", expr: ifMatch[1] };

        const elifMatch = trimmedLine.match(/^\(\s*#ELIF:\s*([\s\S]*?)\s*\)$/i);
        if (elifMatch) return { kind: "ELIF", expr: elifMatch[1] };

        if (/^\(\s*#ELSE\s*\)$/i.test(trimmedLine)) return { kind: "ELSE" };
        if (/^\(\s*#ENDIF\s*\)$/i.test(trimmedLine)) return { kind: "ENDIF" };

        return null;
    }

    /**
     * Preprocesses Forth source code for the given target model & execution context.
     * Replaces directive lines and excluded lines with empty strings to preserve line numbers.
     */
    function preprocessForthSource(source, context = {}) {
        const text = typeof source === "string" ? source : "";
        const activeTags = resolveTargetTags(context);
        const warnings = [];
        const lines = text.split(/\r?\n/);
        const outLines = new Array(lines.length);
        const stack = [];
        let excludedLines = 0;
        let blocks = 0;

        const isParentActive = () => stack.length === 0 || stack[stack.length - 1].active;

        for (let i = 0; i < lines.length; i++) {
            const lineNum = i + 1;
            const rawLine = lines[i];
            const trimmed = rawLine.trim();
            const dir = trimmed.startsWith("(") ? parseDirectiveLine(trimmed) : null;

            if (dir) {
                outLines[i] = "";
                if (dir.kind === "IF") {
                    blocks++;
                    const parentActive = isParentActive();
                    // Always validate expression even if parent is inactive, or only evaluate if parentActive?
                    // Evaluating when parentActive avoids spurious unknown-identifier warnings in nested inactive blocks.
                    const cond = parentActive ? evaluateConditionExpr(dir.expr, activeTags, lineNum, warnings) : false;
                    stack.push({
                        parentActive,
                        active: parentActive && cond,
                        branchTaken: parentActive && cond,
                        seenElse: false,
                        line: lineNum
                    });
                } else if (dir.kind === "ELIF") {
                    if (stack.length === 0) {
                        throw new Error(`Line ${lineNum}: Stray ( #ELIF: ... ) without matching ( #IF: ... ).`);
                    }
                    const top = stack[stack.length - 1];
                    if (top.seenElse) {
                        throw new Error(`Line ${lineNum}: ( #ELIF: ... ) cannot appear after ( #ELSE ).`);
                    }
                    if (!top.parentActive || top.branchTaken) {
                        top.active = false;
                    } else {
                        const cond = evaluateConditionExpr(dir.expr, activeTags, lineNum, warnings);
                        top.active = cond;
                        if (cond) top.branchTaken = true;
                    }
                } else if (dir.kind === "ELSE") {
                    if (stack.length === 0) {
                        throw new Error(`Line ${lineNum}: Stray ( #ELSE ) without matching ( #IF: ... ).`);
                    }
                    const top = stack[stack.length - 1];
                    if (top.seenElse) {
                        throw new Error(`Line ${lineNum}: Duplicate ( #ELSE ) in conditional block started at line ${top.line}.`);
                    }
                    top.seenElse = true;
                    top.active = top.parentActive && !top.branchTaken;
                    if (top.active) top.branchTaken = true;
                } else if (dir.kind === "ENDIF") {
                    if (stack.length === 0) {
                        throw new Error(`Line ${lineNum}: Stray ( #ENDIF ) without matching ( #IF: ... ).`);
                    }
                    stack.pop();
                }
                continue;
            }

            if (isParentActive()) {
                outLines[i] = rawLine;
            } else {
                outLines[i] = "";
                excludedLines++;
            }
        }

        if (stack.length > 0) {
            const unclosed = stack[stack.length - 1];
            throw new Error(`Line ${unclosed.line}: Unclosed ( #IF: ... ) block — expected ( #ENDIF ).`);
        }

        return {
            source: outLines.join("\n"),
            warnings,
            activeTags: Array.from(activeTags),
            stats: {
                totalLines: lines.length,
                excludedLines,
                blocks
            }
        };
    }

    const api = {
        MODEL_PROFILES,
        KNOWN_IDENTIFIERS,
        resolveTargetTags,
        preprocessForthSource
    };

    globalScope.OrgForthPreprocessor = api;
    if (typeof window !== "undefined") window.OrgForthPreprocessor = api;
    if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
