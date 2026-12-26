/**
 * Keyboard Subsystem for Psion Organiser 1.
*/

'use strict';

function Keyboard() {
   var _counter = 0; // 12-bit ripple counter ($0000 - $0FFF)
   var _disabled = false;
   var _batteryLow = false;

   // 7 keyboard lines (lines 0..6), each byte holds active low bitmask for bits 2..6
   // 0xFF means no keys pressed on that line (bits 2..6 are 1)
   var _linesGrid = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
   var _linesKeyb = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];

   var _onPressedGrid = false;
   var _onPressedKeyb = false;
   var _directKeys = {}; // Active PC keys that require no shift-toggle macro
   var _gridHolds = {};  // Minimum-hold tracker for virtual keyboard taps
   var _getRomShiftState = null;

   // Macro queue for sequential SHIFT pulses and ordered keystrokes
   var _macroQueue = [];
   var _activeStep = null;
   var _pendingShiftClearTicks = 0;

   var KEY_HOLD_CYCLES = 50000;   // ~54ms @ 921.6 kHz (reliable ROM scan/debounce)
   var KEY_GAP_CYCLES = 50000;    // ~54ms @ 921.6 kHz

   // Key mapping lookup: key -> [row, col, isShifted]
   // isShifted: true = requires SHIFT mode, false = requires Alpha mode, null = shift-neutral
   var pcKeyMap = {
      "Escape": [0, 0, null],
      "Esc": [0, 0, null],
      "F1": [0, 1, null],  // MODE
      "F2": [0, 2, null],  // SAVE
      "F3": [0, 3, null],  // FIND
      "F4": [5, 0, null],  // Manual SHIFT toggle
      "ArrowLeft": [0, 4, null],  // <<
      "Left": [0, 4, null],
      "ArrowRight": [0, 5, null],  // >>
      "Right": [0, 5, null],
      "ArrowUp": [0, 2, true],  // HOME / Up
      "Up": [0, 2, true],
      "ArrowDown": [0, 3, true],  // Down
      "Down": [0, 3, true],

      "a": [1, 0, false], "A": [1, 0, false], "<": [1, 0, true],
      "b": [1, 1, false], "B": [1, 1, false], ">": [1, 1, true],
      "c": [1, 2, false], "C": [1, 2, false], "7": [1, 2, true],
      "d": [1, 3, false], "D": [1, 3, false], "8": [1, 3, true],
      "e": [1, 4, false], "E": [1, 4, false], "9": [1, 4, true],
      "f": [1, 5, false], "F": [1, 5, false], "/": [1, 5, true],

      "g": [2, 0, false], "G": [2, 0, false], "=": [2, 0, true],
      "h": [2, 1, false], "H": [2, 1, false], "\"": [2, 1, true],
      "i": [2, 2, false], "I": [2, 2, false], "4": [2, 2, true],
      "j": [2, 3, false], "J": [2, 3, false], "5": [2, 3, true],
      "k": [2, 4, false], "K": [2, 4, false], "6": [2, 4, true],
      "l": [2, 5, false], "L": [2, 5, false], "*": [2, 5, true],

      "m": [3, 0, false], "M": [3, 0, false], "%": [3, 0, true],
      "n": [3, 1, false], "N": [3, 1, false],
      "o": [3, 2, false], "O": [3, 2, false], "1": [3, 2, true],
      "p": [3, 3, false], "P": [3, 3, false], "2": [3, 3, true],
      "q": [3, 4, false], "Q": [3, 4, false], "3": [3, 4, true],
      "r": [3, 5, false], "R": [3, 5, false], "-": [3, 5, true],

      "s": [4, 0, false], "S": [4, 0, false], ",": [4, 0, true],
      "t": [4, 1, false], "T": [4, 1, false], ":": [4, 1, true],
      "u": [4, 2, false], "U": [4, 2, false], "0": [4, 2, true],
      "v": [4, 3, false], "V": [4, 3, false], ".": [4, 3, true],
      "w": [4, 4, false], "W": [4, 4, false],
      "x": [4, 5, false], "X": [4, 5, false], "+": [4, 5, true],

      "y": [5, 1, false], "Y": [5, 1, false], "(": [5, 1, true],
      "z": [5, 2, false], "Z": [5, 2, false], ")": [5, 2, true],
      " ": [5, 3, false], "Spacebar": [5, 3, false],
      "Backspace": [5, 4, null], "Delete": [5, 4, null], "Del": [5, 4, null],
      "Enter": [5, 5, null]
   };

   // Matrix table [row][col] -> { line, mask, isON }
   // Exact hardware matrix verified against psion1.rom table at $F672
   // Matrix table [row][col] -> { line, mask, isON }
   // Exact hardware matrix matching lines 0..6 (counter 0x3F, 0x5F, 0x6F, 0x77, 0x7B, 0x7D, 0x7E)
   // and table at $F672 in psion1.rom
   var matrixMap = [
      // Row 0: ON/CLEAR, MODE, SAVE, FIND, <<, >>
      [
         { isON: true },
         { line: 6, mask: 0x40 }, // MODE (Bit 6 -> key code 0x03)
         { line: 6, mask: 0x20 }, // SAVE (Bit 5 -> key code 0x02)
         { line: 6, mask: 0x10 }, // FIND (Bit 4 -> key code 0x01)
         { line: 6, mask: 0x08 }, // <<   (Bit 3 -> key code 0x06)
         { line: 6, mask: 0x04 }  // >>   (Bit 2 -> key code 0x07)
      ],
      // Row 1: A, B, C, D, E, F
      [
         { line: 5, mask: 0x04 }, // A (Bit 2)
         { line: 4, mask: 0x04 }, // B (Bit 2)
         { line: 3, mask: 0x04 }, // C (Bit 2)
         { line: 0, mask: 0x04 }, // D (Bit 2)
         { line: 2, mask: 0x04 }, // E (Bit 2)
         { line: 1, mask: 0x04 }  // F (Bit 2)
      ],
      // Row 2: G, H, I, J, K, L
      [
         { line: 5, mask: 0x08 }, // G (Bit 3)
         { line: 4, mask: 0x08 }, // H (Bit 3)
         { line: 3, mask: 0x08 }, // I (Bit 3)
         { line: 0, mask: 0x08 }, // J (Bit 3)
         { line: 2, mask: 0x08 }, // K (Bit 3)
         { line: 1, mask: 0x08 }  // L (Bit 3)
      ],
      // Row 3: M, N, O, P, Q, R
      [
         { line: 5, mask: 0x10 }, // M (Bit 4)
         { line: 4, mask: 0x10 }, // N (Bit 4)
         { line: 3, mask: 0x10 }, // O (Bit 4)
         { line: 0, mask: 0x10 }, // P (Bit 4)
         { line: 2, mask: 0x10 }, // Q (Bit 4)
         { line: 1, mask: 0x10 }  // R (Bit 4)
      ],
      // Row 4: S, T, U, V, W, X
      [
         { line: 5, mask: 0x20 }, // S (Bit 5)
         { line: 4, mask: 0x20 }, // T (Bit 5)
         { line: 3, mask: 0x20 }, // U (Bit 5)
         { line: 0, mask: 0x20 }, // V (Bit 5)
         { line: 2, mask: 0x20 }, // W (Bit 5)
         { line: 1, mask: 0x20 }  // X (Bit 5)
      ],
      // Row 5: SHIFT, Y, Z, SPACE, DEL, EXE
      [
         { line: 5, mask: 0x40 }, // SHIFT (Bit 6 -> key code 0x09)
         { line: 4, mask: 0x40 }, // Y     (Bit 6)
         { line: 3, mask: 0x40 }, // Z     (Bit 6)
         { line: 0, mask: 0x40 }, // SPACE (Bit 6)
         { line: 2, mask: 0x40 }, // DEL   (Bit 6 -> key code 0x08)
         { line: 1, mask: 0x40 }  // EXE   (Bit 6 -> key code 0x05 -> dispatches $FA0F)
      ]
   ];

   function getLineAndMask(row, col) {
      if (matrixMap[row] && matrixMap[row][col]) {
         return matrixMap[row][col];
      }
      return {};
   }

   this.resetCounter = function () {
      _counter = 0;
   };

   this.incrementCounter = function () {
      _counter = (_counter + 1) & 0x0fff;
   };

   this.getCounter = function () {
      return _counter;
   };

   this.counterHasOverflowed = function () {
      // Bit 11 or 12: 2048 half-seconds overflow test
      return (_counter & 0x0800) !== 0;
   };

   this.isOnPressed = function () {
      return !_disabled && (_onPressedGrid || _onPressedKeyb);
   };

   this.setBatteryLow = function (isLow) {
      _batteryLow = !!isLow;
   };

   this.isBatteryLow = function () {
      return _batteryLow;
   };

   /**
    * Reads Port 5 ($0015).
    * Bit 7: ON/CLEAR (0 = pressed, 1 = unpressed)
    * Bits 6..2: Keyboard matrix lines (0 = key pressed on active line, 1 = unpressed)
    * Bit 1: ACOUT (Clock counter bit 12 state / wake reason)
    * Bit 0: Battery state (0 = Good, 1 = LOW BATTERY; checked by ROM at $F07F on power-on)
    */
   this.readPort5 = function () {
      // Default: all high except check conditions
      var val = 0x7c; // Bits 2..6 high (no keys pressed)

      if (!_disabled) {
         // Counter bit 6..0 is active low for lines 0..6
         // Line 0 (0x3F): Bit 6 is 0
         // Line 1 (0x5F): Bit 5 is 0
         // Line 2 (0x6F): Bit 4 is 0
         // Line 3 (0x77): Bit 3 is 0
         // Line 4 (0x7B): Bit 2 is 0
         // Line 5 (0x7D): Bit 1 is 0
         // Line 6 (0x7E): Bit 0 is 0
         var lineMasks = [0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01];
         for (var l = 0; l < 7; l++) {
            if ((_counter & lineMasks[l]) === 0) {
               val &= (_linesGrid[l] & _linesKeyb[l]);
            }
         }
         // Bit 7: ON/CLEAR (1 = ON/CLEAR pressed -> loads key code 0x04 at $F37F, 0 = unpressed -> scans matrix at $F38A)
         if (this.isOnPressed()) {
            val |= 0x80;
         } else {
            val &= ~0x80;
         }
      } else {
         val &= ~0x80;
      }

      // Bit 1: ACOUT (overflow status / 2048s counter state)
      if (this.counterHasOverflowed()) {
         val |= 0x02;
      } else {
         val &= ~0x02;
      }

      // Bit 0: Battery (0 = Good, 1 = LOW BATTERY)
      if (_batteryLow) {
         val |= 0x01;
      } else {
         val &= ~0x01;
      }

      return val & 0xff;
   };

   function isShiftClearKey(row, col) {
      return (row === 0 && col === 0) || // ON/CLEAR
             (row === 5 && col === 3) || // SPACE
             (row === 5 && col === 5);   // EXECUTE
   }

   function scheduleShiftClearCheck() {
      _pendingShiftClearTicks = KEY_GAP_CYCLES;
   }

   // Direct UI / Touch click on key (row: 0..5, col: 0..5)
   this.doGrid = function (row, col, isDown) {
      var mapping = getLineAndMask(row, col);
      if (mapping.isON) {
         _onPressedGrid = isDown;
         if (isDown) {
            _counter = 0;
         } else {
            scheduleShiftClearCheck();
         }
         return;
      }
      if (mapping.line >= 0 && mapping.line < 7) {
         var gridKey = row + "," + col;
         if (isDown) {
            if (row === 5 && col === 0) {
               _pendingShiftClearTicks = 0;
            }
            _linesGrid[mapping.line] &= ~mapping.mask;
            _gridHolds[gridKey] = {
               row: row,
               col: col,
               line: mapping.line,
               mask: mapping.mask,
               elapsed: 0,
               released: false
            };
         } else {
            var hold = _gridHolds[gridKey];
            if (hold && hold.elapsed < KEY_HOLD_CYCLES) {
               hold.released = true;
            } else {
               _linesGrid[mapping.line] |= mapping.mask;
               delete _gridHolds[gridKey];
               if (isShiftClearKey(row, col)) {
                  scheduleShiftClearCheck();
               }
            }
         }
      }
   };

   function isRomShifted() {
      return _getRomShiftState ? !!_getRomShiftState() : false;
   }

   function getTailShiftState() {
      for (var i = _macroQueue.length - 1; i >= 0; i--) {
         if (_macroQueue[i].kind === "tap") {
            return _macroQueue[i].targetShift;
         }
      }
      if (_activeStep && _activeStep.kind === "tap") {
         return _activeStep.targetShift;
      }
      return isRomShifted();
   }

   function hasQueuedOrActiveCode(code) {
      if (_activeStep && _activeStep.code === code) return true;
      for (var i = 0; i < _macroQueue.length; i++) {
         if (_macroQueue[i].code === code) return true;
      }
      return false;
   }

   this.setRomShiftReader = function (fn) {
      _getRomShiftState = fn;
   };

   this.isShifted = function () {
      return isRomShifted();
   };

   // PC Keyboard event processing
   this.handleKeyDown = function (event) {
      var code = event.code || event.key;
      var mapping = pcKeyMap[event.key] || pcKeyMap[code];
      if (!mapping) return;

      if (!_disabled) {
         event.preventDefault();
      }

      if (_directKeys[code] || hasQueuedOrActiveCode(code)) {
         return; // Ignore OS auto-repeat keydown events
      }

      var row = mapping[0];
      var col = mapping[1];
      var isShifted = mapping[2];

      // ON/CLEAR is hardware-wired directly to Port 5 bit 7
      if (row === 0 && col === 0) {
         _directKeys[code] = { row: 0, col: 0 };
         updateKeyboardState();
         return;
      }

      if (row === 5 && col === 0) {
         _pendingShiftClearTicks = 0;
      }

      // Fast direct path when queue is idle, key is unshifted/neutral, and ROM matches
      if (!_activeStep && _macroQueue.length === 0 && isShifted !== true) {
         var romShifted = isRomShifted();
         if (isShifted === null || isShifted === romShifted) {
            _directKeys[code] = { row: row, col: col };
            updateKeyboardState();
            return;
         }
      }

      // Enqueue SHIFT toggle if the target key's required mode differs from tail state
      var tailShift = getTailShiftState();
      if (isShifted !== null && isShifted !== tailShift) {
         _macroQueue.push({
            kind: "tap",
            row: 5,
            col: 0,
            targetShift: isShifted,
            hold: KEY_HOLD_CYCLES,
            gap: KEY_GAP_CYCLES,
            phase: "hold",
            elapsed: 0
         });
      }

      _macroQueue.push({
         kind: "key",
         row: row,
         col: col,
         code: code,
         hold: KEY_HOLD_CYCLES,
         gap: KEY_GAP_CYCLES,
         phase: "hold",
         elapsed: 0,
         released: false
      });

      if (!_activeStep && _macroQueue.length > 0) {
         _activeStep = _macroQueue.shift();
         updateKeyboardState();
      }
   };

   this.handleKeyUp = function (event) {
      var code = event.code || event.key;
      var changed = false;

      if (_directKeys[code]) {
         var releasedDirect = _directKeys[code];
         delete _directKeys[code];
         changed = true;
         if (isShiftClearKey(releasedDirect.row, releasedDirect.col)) {
            scheduleShiftClearCheck();
         }
      }

      if (_activeStep && _activeStep.code === code) {
         _activeStep.released = true;
      }
      for (var i = 0; i < _macroQueue.length; i++) {
         if (_macroQueue[i].code === code) {
            _macroQueue[i].released = true;
         }
      }

      if (changed) {
         updateKeyboardState();
      }
      if (!_disabled && (pcKeyMap[event.key] || pcKeyMap[code])) {
         event.preventDefault();
      }
   };

   /**
    * Advances queued SHIFT pulses and keystrokes in CPU-cycle time.
    */
   this.tick = function (cycles) {
      if (cycles <= 0) return;

      var clearScheduledThisTick = false;
      for (var gk in _gridHolds) {
         var gh = _gridHolds[gk];
         gh.elapsed += cycles;
         if (gh.released && gh.elapsed >= KEY_HOLD_CYCLES) {
            _linesGrid[gh.line] |= gh.mask;
            delete _gridHolds[gk];
            if (isShiftClearKey(gh.row, gh.col)) {
               scheduleShiftClearCheck();
               clearScheduledThisTick = true;
            }
         }
      }

      if (!_activeStep && _macroQueue.length > 0) {
         _activeStep = _macroQueue.shift();
         updateKeyboardState();
      }

      if (_activeStep) {
         _activeStep.elapsed += cycles;

         if (_activeStep.phase === "hold") {
            var readyToRelease = (_activeStep.elapsed >= _activeStep.hold) &&
               (_activeStep.kind === "tap" || _activeStep.released);
            if (readyToRelease) {
               _activeStep.phase = "gap";
               _activeStep.elapsed = 0;
               updateKeyboardState();
            }
         } else if (_activeStep.phase === "gap") {
            if (_activeStep.elapsed >= _activeStep.gap) {
               var finishedStep = _activeStep;
               _activeStep = _macroQueue.length > 0 ? _macroQueue.shift() : null;
               if (!_activeStep && finishedStep.kind === "key" && isShiftClearKey(finishedStep.row, finishedStep.col)) {
                  scheduleShiftClearCheck();
               }
               updateKeyboardState();
            }
         }
         return;
      }

      // Clear shift lock if ON/CLEAR, SPACE, or EXECUTE left ROM in shifted state
      if (!clearScheduledThisTick && _pendingShiftClearTicks > 0) {
         _pendingShiftClearTicks -= cycles;
         if (_pendingShiftClearTicks <= 0) {
            _pendingShiftClearTicks = 0;
            if (isRomShifted()) {
               _activeStep = {
                  kind: "tap",
                  row: 5,
                  col: 0,
                  targetShift: false,
                  hold: KEY_HOLD_CYCLES,
                  gap: KEY_GAP_CYCLES,
                  phase: "hold",
                  elapsed: 0
               };
               updateKeyboardState();
            }
         }
      }
   };

   function updateKeyboardState() {
      for (var l = 0; l < 7; l++) _linesKeyb[l] = 0xff;
      _onPressedKeyb = false;

      for (var k in _directKeys) {
         var dk = _directKeys[k];
         if (dk.row === 0 && dk.col === 0) {
            _onPressedKeyb = true;
         } else {
            var dm = getLineAndMask(dk.row, dk.col);
            if (dm.line >= 0 && dm.line < 7) {
               _linesKeyb[dm.line] &= ~dm.mask;
            }
         }
      }

      if (_activeStep && _activeStep.phase === "hold") {
         var am = getLineAndMask(_activeStep.row, _activeStep.col);
         if (am.line >= 0 && am.line < 7) {
            _linesKeyb[am.line] &= ~am.mask;
         }
      }
   }

   this.clear = function () {
      _directKeys = {};
      _gridHolds = {};
      _macroQueue = [];
      _activeStep = null;
      _pendingShiftClearTicks = 0;
      for (var i = 0; i < 7; i++) {
         _linesGrid[i] = 0xff;
         _linesKeyb[i] = 0xff;
      }
      _onPressedGrid = false;
      _onPressedKeyb = false;
   };

   this.disable = function () { _disabled = true; };
   this.enable = function () { _disabled = false; };
}
