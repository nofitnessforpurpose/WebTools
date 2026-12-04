/**
 * Org-Forth - Code Folding Scanner, Indentation Fallback & State Manager
 *
 * Strict dialect rules derived directly from org-forth/js/forth_compiler_6301.js:
 * - Block openers/closers:
 *     : ... ;
 *     IF ... (ELSE) ... THEN
 *     BEGIN ... AGAIN | UNTIL | (WHILE ... REPEAT)
 *     DO ... LOOP | +LOOP
 *     ASM: <name> ... END-ASM
 *     ;ASM ... END-ASM
 *     [ASM ... ASM]
 * - String-parsing words (require whitespace delimiter): ." and ,"
 * - Comments:
 *     ( ... )   parenthetical block comments (tracks nested { ... } depth)
 *     \ ...     line comments (supports \ #region <label> and \ #endregion)
 * - Case-insensitivity: All Forth keywords and ASM delimiters are case-insensitive.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        var api = factory();
        root.ORG_FORTH_FOLD_DIALECT = api.ORG_FORTH_FOLD_DIALECT;
        root.scanForthFoldRanges = api.scanForthFoldRanges;
        root.scanIndentationFoldRanges = api.scanIndentationFoldRanges;
        root.ForthFoldManager = api.ForthFoldManager;
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    /**
     * Strict Org-Forth dialect whitelist extracted from forth_compiler_6301.js.
     * Words not listed here (e.g. ANS Forth CASE/OF/?DO/:NONAME/S") are ignored.
     */
    var ORG_FORTH_FOLD_DIALECT = {
        caseSensitive: false,
        blockOpeners: {
            ':':     { closers: [';'], type: 'definition', takesName: true, isAsm: false },
            'IF':    { closers: ['THEN'], type: 'control', takesName: false, isAsm: false },
            'BEGIN': { closers: ['AGAIN', 'UNTIL', 'REPEAT'], type: 'control', takesName: false, isAsm: false },
            'DO':    { closers: ['LOOP', '+LOOP'], type: 'control', takesName: false, isAsm: false },
            'ASM:':  { closers: ['END-ASM'], type: 'asm', takesName: true, isAsm: true },
            ';ASM':  { closers: ['END-ASM'], type: 'asm', takesName: false, isAsm: true },
            '[ASM':  { closers: ['ASM]'], type: 'asm', takesName: false, isAsm: true }
        },
        middleWords: new Set(['ELSE', 'WHILE']),
        blockClosers: new Set([';', 'THEN', 'AGAIN', 'UNTIL', 'REPEAT', 'LOOP', '+LOOP', 'END-ASM', 'ASM]']),
        stringWords: new Set(['."', ',"']),
        lineCommentOpener: '\\',
        blockCommentOpener: '('
    };

    var DEFAULT_FOLD_OPTIONS = {
        foldByDefault: false,
        strategy: 'syntax',              // 'syntax' | 'indentation'
        persistFoldState: true,
        gutterVisibility: 'always',      // 'always' | 'hover'
        placeholderStyle: 'summary',     // 'ellipsis' | 'label' | 'summary'
        placeholderMaxChars: 40,
        unfoldOnClickOrSearch: true,
        hoverSpanMode: 'hover',          // 'always' | 'hover' | 'cursor' | 'off'
        dropLineLocation: 'both',        // 'both' | 'gutter' | 'code'
        dropLineStyle: 'solid',          // 'solid' | 'dashed' | 'dotted' | 'bracket'
        dropLineColorMode: 'block-type', // 'accent' | 'block-type' | 'subtle'
        highlightHoverSpan: true,
        clickDropLineToFold: true
    };

    var OPTIONS_STORAGE_KEY = 'Org-Forth-folding-options';
    var STATE_STORAGE_PREFIX = 'Org-Forth-fold-state:';

    function isWhitespace(ch) {
        return ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';
    }

    /**
     * Stack-Based Line Scanner for Org-Forth source text.
     * Operates directly on raw source lines to preserve exact 1-based line numbers.
     *
     * Lexer states:
     *   - NORMAL: whitespace-delimited tokens checked against ORG_FORTH_FOLD_DIALECT
     *   - STRING: entered on ." or ," (with trailing whitespace); exits on " or EOL
     *   - LINE_COMMENT: entered on \; checks for \ #region <label> / \ #endregion
     *   - BLOCK_COMMENT: entered on (; tracks { ... } brace depth before closing on )
     *   - ASM (when top of stack has isAsm === true): skips ; / // assembly comments,
     *     handles ( ... ) comments, and closes only on matching END-ASM or ASM]
     *
     * @param {string} source
     * @returns {Array<{startLine: number, endLine: number, type: string, opener: string, label: string, depth: number}>}
     */
    function scanForthFoldRanges(source) {
        if (typeof source !== 'string' || source.length === 0) {
            return [];
        }

        var lines = source.split(/\r?\n/);
        var stack = [];
        var ranges = [];

        var state = 'NORMAL';
        var commentStartLine = 0;
        var commentBraceDepth = 0;
        var commentDepth = 0;
        var commentPreview = '';
        var pendingNameItem = null;

        function currentAsmItem() {
            if (stack.length > 0 && stack[stack.length - 1].isAsm) {
                return stack[stack.length - 1];
            }
            return null;
        }

        function closeStackEntry(matchIdx, endLine) {
            var entry = stack[matchIdx];
            // Pop unmatched intermediate blocks gracefully for fault tolerance
            stack.length = matchIdx;
            if (pendingNameItem && stack.indexOf(pendingNameItem) === -1) {
                pendingNameItem = null;
            }
            if (endLine > entry.startLine) {
                ranges.push({
                    startLine: entry.startLine,
                    endLine: endLine,
                    type: entry.type,
                    opener: entry.opener,
                    label: entry.label || entry.opener,
                    depth: entry.depth
                });
            }
        }

        function findMatchingIndexFromTop(upperToken, typeFilter) {
            for (var s = stack.length - 1; s >= 0; s--) {
                if (typeFilter && stack[s].type !== typeFilter) continue;
                if (stack[s].closers.indexOf(upperToken) !== -1) {
                    return s;
                }
            }
            return -1;
        }

        for (var lineIdx = 0; lineIdx < lines.length; lineIdx++) {
            var lineNum = lineIdx + 1;
            var line = lines[lineIdx];
            var len = line.length;
            var i = 0;

            // Unterminated strings do not bleed across newlines
            if (state === 'STRING') {
                state = 'NORMAL';
            }
            // Line comments terminate at EOL
            if (state === 'LINE_COMMENT') {
                state = 'NORMAL';
            }
            // Separate multi-line block comment preview lines with a space if needed,
            // or stop appending once we have a non-empty first line preview.
            var commentLineDone = (state === 'BLOCK_COMMENT' && commentPreview.trim().length > 0);

            while (i < len) {
                if (state === 'BLOCK_COMMENT') {
                    var ch = line[i];
                    if (ch === '{') {
                        commentBraceDepth++;
                    } else if (ch === '}') {
                        if (commentBraceDepth > 0) commentBraceDepth--;
                    } else if (ch === ')' && commentBraceDepth === 0) {
                        if (lineNum > commentStartLine) {
                            var labelText = commentPreview.trim();
                            if (!labelText) labelText = '( ... )';
                            ranges.push({
                                startLine: commentStartLine,
                                endLine: lineNum,
                                type: 'comment',
                                opener: '(',
                                label: labelText,
                                depth: commentDepth
                            });
                        }
                        state = 'NORMAL';
                        commentPreview = '';
                        i++;
                        continue;
                    }
                    if (!commentLineDone && commentPreview.length < 48 && ch !== '\r' && ch !== '\n') {
                        commentPreview += ch;
                    }
                    i++;
                    continue;
                }

                if (state === 'STRING') {
                    if (line[i] === '"') {
                        state = 'NORMAL';
                    }
                    i++;
                    continue;
                }

                // Skip whitespace
                if (isWhitespace(line[i])) {
                    i++;
                    continue;
                }

                var asmItem = currentAsmItem();
                if (asmItem) {
                    // In HD6301 ASM blocks (;ASM, ASM:, [ASM), ; and // start line comments
                    if (line[i] === ';' || (line[i] === '/' && i + 1 < len && line[i + 1] === '/')) {
                        break;
                    }
                }

                // Read whitespace-delimited token
                var tokStart = i;
                while (i < len && !isWhitespace(line[i])) {
                    i++;
                }
                var token = line.substring(tokStart, i);
                var upper = token.toUpperCase();

                // Block comment opener '(' (whitespace-delimited)
                if (token === ORG_FORTH_FOLD_DIALECT.blockCommentOpener) {
                    if (pendingNameItem && !pendingNameItem.label) {
                        pendingNameItem = null;
                    }
                    state = 'BLOCK_COMMENT';
                    commentStartLine = lineNum;
                    commentBraceDepth = 0;
                    commentDepth = stack.length;
                    commentPreview = '';
                    continue;
                }

                // If inside an ASM block, only watch for its matching closer
                if (asmItem) {
                    if (pendingNameItem === asmItem && !asmItem.named) {
                        asmItem.label = token;
                        asmItem.named = true;
                        pendingNameItem = null;
                        continue;
                    }
                    if (asmItem.closers.indexOf(upper) !== -1) {
                        closeStackEntry(stack.length - 1, lineNum);
                    }
                    continue;
                }

                // Line comment opener '\' (whitespace-delimited)
                if (token === ORG_FORTH_FOLD_DIALECT.lineCommentOpener) {
                    var rest = line.substring(i).trim();
                    var regMatch = rest.match(/^#region(?:\s+(.*))?$/i);
                    if (regMatch) {
                        var regionLabel = (regMatch[1] && regMatch[1].trim()) ? regMatch[1].trim() : 'region';
                        stack.push({
                            opener: '\\ #region',
                            startLine: lineNum,
                            label: regionLabel,
                            type: 'region',
                            closers: ['\\ #ENDREGION'],
                            depth: stack.length,
                            isAsm: false
                        });
                    } else if (/^#endregion\b/i.test(rest)) {
                        var regIdx = findMatchingIndexFromTop('\\ #ENDREGION', 'region');
                        if (regIdx !== -1) {
                            closeStackEntry(regIdx, lineNum);
                        }
                    }
                    // Rest of line is ignored
                    break;
                }

                // Capture word name immediately after ':' or 'ASM:'
                if (pendingNameItem) {
                    if (upper === ';') {
                        // Malformed empty definition ': ;'
                        pendingNameItem = null;
                    } else {
                        pendingNameItem.label = token;
                        pendingNameItem.named = true;
                        pendingNameItem = null;
                        continue;
                    }
                }

                // String literals ." and ," (only enter STRING if followed by whitespace)
                if (ORG_FORTH_FOLD_DIALECT.stringWords.has(upper)) {
                    if (i < len && isWhitespace(line[i])) {
                        state = 'STRING';
                        i++; // Skip the separating whitespace delimiter
                    }
                    continue;
                }

                // Check block openers
                if (Object.prototype.hasOwnProperty.call(ORG_FORTH_FOLD_DIALECT.blockOpeners, upper)) {
                    var spec = ORG_FORTH_FOLD_DIALECT.blockOpeners[upper];
                    var item = {
                        opener: upper,
                        startLine: lineNum,
                        label: upper,
                        type: spec.type,
                        closers: spec.closers,
                        depth: stack.length,
                        isAsm: spec.isAsm,
                        named: false
                    };
                    stack.push(item);
                    if (spec.takesName) {
                        pendingNameItem = item;
                    }
                    continue;
                }

                // Check intermediate clause words (ELSE, WHILE)
                if (ORG_FORTH_FOLD_DIALECT.middleWords.has(upper)) {
                    continue;
                }

                // Check block closers
                if (ORG_FORTH_FOLD_DIALECT.blockClosers.has(upper)) {
                    var matchIdx = findMatchingIndexFromTop(upper, null);
                    if (matchIdx !== -1) {
                        closeStackEntry(matchIdx, lineNum);
                    }
                    continue;
                }
            }
        }

        // Sort outer-before-inner deterministically by startLine asc, endLine desc
        ranges.sort(function (a, b) {
            if (a.startLine !== b.startLine) return a.startLine - b.startLine;
            return b.endLine - a.endLine;
        });

        return ranges;
    }

    /**
     * Indentation-based folding strategy (fallback selectable in View -> Options).
     * Uses leading spaces/tabs (tabSize = 4) to derive nested fold ranges.
     *
     * @param {string} source
     * @param {number} [tabSize=4]
     * @returns {Array<{startLine: number, endLine: number, type: string, opener: string, label: string, depth: number}>}
     */
    function scanIndentationFoldRanges(source, tabSize) {
        if (typeof source !== 'string' || source.length === 0) {
            return [];
        }
        var width = tabSize || 4;
        var lines = source.split(/\r?\n/);
        var stack = [];
        var ranges = [];
        var lastNonBlankLine = 0;

        function measureIndent(line) {
            var col = 0;
            for (var i = 0; i < line.length; i++) {
                if (line[i] === ' ') {
                    col += 1;
                } else if (line[i] === '\t') {
                    col += width - (col % width);
                } else {
                    return col;
                }
            }
            return -1; // Blank line
        }

        var prevLine = 0;
        var prevIndent = 0;
        var prevText = '';

        for (var idx = 0; idx < lines.length; idx++) {
            var lineNum = idx + 1;
            var raw = lines[idx];
            var indent = measureIndent(raw);
            if (indent === -1) {
                continue;
            }

            if (lastNonBlankLine > 0) {
                if (indent > prevIndent) {
                    stack.push({
                        startLine: prevLine,
                        indent: prevIndent,
                        depth: stack.length,
                        label: prevText.trim() || ('Line ' + prevLine)
                    });
                } else if (indent < prevIndent) {
                    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
                        var popped = stack.pop();
                        if (lastNonBlankLine > popped.startLine) {
                            ranges.push({
                                startLine: popped.startLine,
                                endLine: lastNonBlankLine,
                                type: 'indent',
                                opener: 'indent',
                                label: popped.label,
                                depth: popped.depth
                            });
                        }
                    }
                }
            }

            prevLine = lineNum;
            prevIndent = indent;
            prevText = raw;
            lastNonBlankLine = lineNum;
        }

        while (stack.length > 0) {
            var rem = stack.pop();
            if (lastNonBlankLine > rem.startLine) {
                ranges.push({
                    startLine: rem.startLine,
                    endLine: lastNonBlankLine,
                    type: 'indent',
                    opener: 'indent',
                    label: rem.label,
                    depth: rem.depth
                });
            }
        }

        ranges.sort(function (a, b) {
            if (a.startLine !== b.startLine) return a.startLine - b.startLine;
            return b.endLine - a.endLine;
        });

        return ranges;
    }

    /**
     * Manages fold options, fold ranges, collapsed state, persistence,
     * placeholder summaries, and line projection for the editor UI.
     */
    class ForthFoldManager {
        constructor(storage) {
            this.storage = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
            this.options = this.loadOptions();
            this.currentFileKey = 'main.fth';
            this.ranges = [];
            this.rangeByStartLine = new Map();
            this.collapsedLines = new Set();
            this._innermostExpandedCache = null;
            this._innermostAllCache = null;
        }

        getDefaultOptions() {
            return Object.assign({}, DEFAULT_FOLD_OPTIONS);
        }

        loadOptions() {
            var defaults = this.getDefaultOptions();
            if (!this.storage) return defaults;
            try {
                var raw = this.storage.getItem(OPTIONS_STORAGE_KEY);
                if (!raw) return defaults;
                var parsed = JSON.parse(raw);
                return this.sanitizeOptions(parsed);
            } catch (e) {
                return defaults;
            }
        }

        sanitizeOptions(opts) {
            var defaults = this.getDefaultOptions();
            var src = opts || {};
            var limit = parseInt(src.placeholderMaxChars, 10);
            if (isNaN(limit) || limit < 8) limit = defaults.placeholderMaxChars;
            if (limit > 200) limit = 200;

            var validHoverModes = ['always', 'hover', 'cursor', 'off'];
            var validDropLocations = ['both', 'gutter', 'code'];
            var validDropStyles = ['solid', 'dashed', 'dotted', 'bracket'];
            var validColorModes = ['accent', 'block-type', 'subtle'];

            return {
                foldByDefault: Boolean(src.foldByDefault),
                strategy: src.strategy === 'indentation' ? 'indentation' : 'syntax',
                persistFoldState: src.persistFoldState !== undefined ? Boolean(src.persistFoldState) : defaults.persistFoldState,
                gutterVisibility: src.gutterVisibility === 'hover' ? 'hover' : 'always',
                placeholderStyle: (src.placeholderStyle === 'ellipsis' || src.placeholderStyle === 'label' || src.placeholderStyle === 'summary')
                    ? src.placeholderStyle
                    : defaults.placeholderStyle,
                placeholderMaxChars: limit,
                unfoldOnClickOrSearch: src.unfoldOnClickOrSearch !== undefined ? Boolean(src.unfoldOnClickOrSearch) : defaults.unfoldOnClickOrSearch,
                hoverSpanMode: validHoverModes.indexOf(src.hoverSpanMode) !== -1 ? src.hoverSpanMode : defaults.hoverSpanMode,
                dropLineLocation: validDropLocations.indexOf(src.dropLineLocation) !== -1 ? src.dropLineLocation : defaults.dropLineLocation,
                dropLineStyle: validDropStyles.indexOf(src.dropLineStyle) !== -1 ? src.dropLineStyle : defaults.dropLineStyle,
                dropLineColorMode: validColorModes.indexOf(src.dropLineColorMode) !== -1 ? src.dropLineColorMode : defaults.dropLineColorMode,
                highlightHoverSpan: src.highlightHoverSpan !== undefined ? Boolean(src.highlightHoverSpan) : defaults.highlightHoverSpan,
                clickDropLineToFold: src.clickDropLineToFold !== undefined ? Boolean(src.clickDropLineToFold) : defaults.clickDropLineToFold
            };
        }

        saveOptions(newOptions) {
            this.options = this.sanitizeOptions(newOptions);
            if (this.storage) {
                try {
                    this.storage.setItem(OPTIONS_STORAGE_KEY, JSON.stringify(this.options));
                } catch (e) {
                    // Ignore storage quota / privacy errors
                }
            }
            return this.options;
        }

        resetOptions() {
            return this.saveOptions(this.getDefaultOptions());
        }

        scan(source) {
            var rawRanges = this.options.strategy === 'indentation'
                ? scanIndentationFoldRanges(source)
                : scanForthFoldRanges(source);
            this.ranges = rawRanges;
            this.rangeByStartLine = new Map();
            for (var i = 0; i < rawRanges.length; i++) {
                var r = rawRanges[i];
                if (!this.rangeByStartLine.has(r.startLine)) {
                    this.rangeByStartLine.set(r.startLine, r);
                }
            }
            // Prune any collapsed start lines that no longer exist
            var pruned = new Set();
            this.collapsedLines.forEach(function (lineNum) {
                if (this.rangeByStartLine.has(lineNum)) {
                    pruned.add(lineNum);
                }
            }, this);
            this.collapsedLines = pruned;
            this._innermostExpandedCache = null;
            this._innermostAllCache = null;
            return this.ranges;
        }

        onFileLoaded(fileKey, source) {
            this.currentFileKey = fileKey || 'main.fth';
            this.collapsedLines.clear();
            this.scan(source);

            var restored = false;
            if (this.options.persistFoldState && this.storage) {
                try {
                    var raw = this.storage.getItem(STATE_STORAGE_PREFIX + this.currentFileKey);
                    if (raw) {
                        var parsed = JSON.parse(raw);
                        if (Array.isArray(parsed)) {
                            for (var i = 0; i < parsed.length; i++) {
                                var ln = parseInt(parsed[i], 10);
                                if (this.rangeByStartLine.has(ln)) {
                                    this.collapsedLines.add(ln);
                                }
                            }
                            restored = true;
                        }
                    }
                } catch (e) {
                    restored = false;
                }
            }

            if (!restored && this.options.foldByDefault) {
                this.foldAll(false);
            }

            return this.ranges;
        }

        persistFileState() {
            if (!this.options.persistFoldState || !this.storage || !this.currentFileKey) {
                return;
            }
            try {
                var arr = Array.from(this.collapsedLines).sort(function (a, b) { return a - b; });
                this.storage.setItem(STATE_STORAGE_PREFIX + this.currentFileKey, JSON.stringify(arr));
            } catch (e) {
                // Ignore storage quota errors
            }
        }

        toggleFold(startLine) {
            if (!this.rangeByStartLine.has(startLine)) return false;
            if (this.collapsedLines.has(startLine)) {
                this.collapsedLines.delete(startLine);
            } else {
                this.collapsedLines.add(startLine);
            }
            this._innermostExpandedCache = null;
            this.persistFileState();
            return true;
        }

        foldLine(startLine) {
            if (!this.rangeByStartLine.has(startLine)) return false;
            this.collapsedLines.add(startLine);
            this._innermostExpandedCache = null;
            this.persistFileState();
            return true;
        }

        unfoldLine(startLine) {
            var changed = this.collapsedLines.delete(startLine);
            if (changed) {
                this._innermostExpandedCache = null;
                this.persistFileState();
            }
            return changed;
        }

        foldAll(shouldPersist) {
            this.collapsedLines.clear();
            this.rangeByStartLine.forEach(function (_, startLine) {
                this.collapsedLines.add(startLine);
            }, this);
            this._innermostExpandedCache = null;
            if (shouldPersist !== false) this.persistFileState();
        }

        unfoldAll(shouldPersist) {
            this.collapsedLines.clear();
            this._innermostExpandedCache = null;
            if (shouldPersist !== false) this.persistFileState();
        }

        /**
         * Folds blocks at nesting depth === (level - 1) and unfolds shallower blocks.
         * Level 1 = top-level blocks (depth 0); Level 2 = 1-level nested blocks (depth 1).
         */
        foldToLevel(level) {
            var targetDepth = Math.max(0, (parseInt(level, 10) || 1) - 1);
            this.collapsedLines.clear();
            for (var i = 0; i < this.ranges.length; i++) {
                var r = this.ranges[i];
                if (r.depth === targetDepth) {
                    this.collapsedLines.add(r.startLine);
                }
            }
            this._innermostExpandedCache = null;
            this.persistFileState();
        }

        /**
         * Unfolds all collapsed ranges that hide or start at targetLine.
         * @returns {boolean} true if any collapsed range was expanded
         */
        unfoldContainingLine(targetLine, includeStartLine) {
            var changed = false;
            var toUnfold = [];
            this.collapsedLines.forEach(function (startLine) {
                var r = this.rangeByStartLine.get(startLine);
                if (!r) return;
                if ((includeStartLine && targetLine === r.startLine) ||
                    (targetLine > r.startLine && targetLine <= r.endLine)) {
                    toUnfold.push(startLine);
                }
            }, this);
            for (var i = 0; i < toUnfold.length; i++) {
                this.collapsedLines.delete(toUnfold[i]);
                changed = true;
            }
            if (changed) {
                this._innermostExpandedCache = null;
                this.persistFileState();
            }
            return changed;
        }

        getPlaceholderText(range, fullLines) {
            var maxChars = this.options.placeholderMaxChars || 40;
            var style = this.options.placeholderStyle || 'summary';
            var hiddenCount = Math.max(1, range.endLine - range.startLine);

            if (style === 'ellipsis') {
                return '...';
            }

            var rawText = '';
            if (style === 'label') {
                if (range.type === 'region') {
                    rawText = '#region ' + range.label;
                } else if (range.type === 'definition' || range.type === 'asm') {
                    rawText = range.label + ' (' + hiddenCount + ' ln)';
                } else {
                    rawText = range.label + ' (' + hiddenCount + ' ln)';
                }
            } else {
                // 'summary': trimmed single-line code summary of hidden lines
                var pieces = [];
                for (var ln = range.startLine + 1; ln <= range.endLine; ln++) {
                    var text = (fullLines[ln - 1] || '').trim();
                    if (text) {
                        pieces.push(text);
                        if (pieces.join(' ').length >= maxChars + 10) break;
                    }
                }
                var joined = pieces.join(' ').replace(/\s+/g, ' ').trim();
                if (range.type === 'region' && range.label) {
                    rawText = '[' + range.label + '] ' + (joined || (hiddenCount + ' lines'));
                } else {
                    rawText = joined || (range.label + ' (' + hiddenCount + ' lines)');
                }
            }

            if (rawText.length > maxChars) {
                return rawText.substring(0, Math.max(1, maxChars - 3)).trimRight() + '...';
            }
            return rawText;
        }

        buildProjection(source) {
            var fullLines = (typeof source === 'string' ? source : '').split(/\r?\n/);
            this.scan(source);

            var hiddenLines = new Set();
            this.collapsedLines.forEach(function (startLine) {
                var r = this.rangeByStartLine.get(startLine);
                if (!r) return;
                for (var ln = r.startLine + 1; ln <= r.endLine; ln++) {
                    if (ln <= fullLines.length) {
                        hiddenLines.add(ln);
                    }
                }
            }, this);

            var visibleLines = [];
            var displayLineToFullLine = [];
            var fullLineToDisplayLine = new Map();

            for (var i = 0; i < fullLines.length; i++) {
                var fullLineNum = i + 1;
                if (hiddenLines.has(fullLineNum)) continue;

                var range = this.rangeByStartLine.get(fullLineNum) || null;
                var isCollapsed = Boolean(range && this.collapsedLines.has(fullLineNum));
                var placeholderText = isCollapsed ? this.getPlaceholderText(range, fullLines) : '';

                var displayIdx = visibleLines.length;
                visibleLines.push({
                    fullLineNum: fullLineNum,
                    text: fullLines[i],
                    range: range,
                    isCollapsed: isCollapsed,
                    placeholderText: placeholderText
                });
                displayLineToFullLine.push(fullLineNum);
                fullLineToDisplayLine.set(fullLineNum, displayIdx + 1);
            }

            return {
                fullLines: fullLines,
                ranges: this.ranges.map(function (r) {
                    var lineText = fullLines[r.startLine - 1] || '';
                    var indentCols = 0;
                    for (var c = 0; c < lineText.length; c++) {
                        if (lineText[c] === ' ') indentCols += 1;
                        else if (lineText[c] === '\t') indentCols += 4 - (indentCols % 4);
                        else break;
                    }
                    return {
                        startLine: r.startLine,
                        endLine: r.endLine,
                        type: r.type,
                        opener: r.opener,
                        label: r.label,
                        depth: r.depth,
                        indentCols: indentCols
                    };
                }),
                rangeByStartLine: this.rangeByStartLine,
                collapsedLines: new Set(this.collapsedLines),
                hiddenLines: hiddenLines,
                visibleLines: visibleLines,
                displayLineToFullLine: displayLineToFullLine,
                fullLineToDisplayLine: fullLineToDisplayLine,
                displayText: visibleLines.map(function (v) { return v.text; }).join('\n')
            };
        }

        /**
         * Finds the innermost expanded (or any) fold range containing fullLineNum.
         * Uses a lazily built line-indexed cache for O(1) lookups.
         */
        findInnermostRangeAtLine(lineNum, includeCollapsed) {
            var cache = includeCollapsed ? this._innermostAllCache : this._innermostExpandedCache;
            if (!cache) {
                cache = new Map();
                for (var i = 0; i < this.ranges.length; i++) {
                    var r = this.ranges[i];
                    if (!includeCollapsed && this.collapsedLines.has(r.startLine)) continue;
                    for (var ln = r.startLine; ln <= r.endLine; ln++) {
                        var prev = cache.get(ln);
                        if (!prev || r.depth >= prev.depth) {
                            cache.set(ln, r);
                        }
                    }
                }
                if (includeCollapsed) {
                    this._innermostAllCache = cache;
                } else {
                    this._innermostExpandedCache = cache;
                }
            }
            return cache.get(lineNum) || null;
        }
    }

    return {
        ORG_FORTH_FOLD_DIALECT: ORG_FORTH_FOLD_DIALECT,
        DEFAULT_FOLD_OPTIONS: DEFAULT_FOLD_OPTIONS,
        scanForthFoldRanges: scanForthFoldRanges,
        scanIndentationFoldRanges: scanIndentationFoldRanges,
        ForthFoldManager: ForthFoldManager
    };
}));
