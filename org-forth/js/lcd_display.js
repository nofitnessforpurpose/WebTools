/**
 * Org-Forth - Realistic HD44780 Dot-Matrix STN LCD Display Driver
 *
 * Emulates the Hitachi HD44780-compatible LCD controller used across:
 *   - Psion Organiser I (16x1: two 8-char halves at DDRAM $00..$07 and $40..$47, as in simorg1)
 *   - Psion Organiser II CM / XP / XP32 (16x2: DDRAM $00..$0F and $40..$4F, as in simulator3)
 *   - Psion Organiser II LZ / LZ64 (20x4: 4-line interleaved DDRAM mapping, as in simulator3)
 *
 * Features:
 *   - Full 256-character 5x8 HD44780 / Psion ROM fonts (2-line & 4-line variants)
 *   - 64-byte CGRAM for 8 User-Defined Graphics (UDG) characters (codes 0..7)
 *   - 128-byte DDRAM with authentic address mapping & auto-increment/decrement
 *   - Hardware cursor modes: underline (_cursorOn), blinking block (_cursorBlink), display on/off
 *   - Transflective STN grey-green LCD paper, crisp lit pixels, and subtle unlit ghost matrix
 *   - Contrast control (0..10)
 */

(function (root) {
    'use strict';

    // 256-character 5x8 font for 16x1 (Organiser I) & 16x2 (Organiser II CM/XP)
    // First 96 characters (32..127) match simorg1 charFont5x8; full 256-char table matches simulator3 char2.
    const CHAR_FONT_2 = new Uint8Array([
        0,0,0,0,0,0,0,0,4,4,4,4,0,0,4,0,10,10,10,0,0,0,0,0,10,10,31,10,31,10,10,0,4,15,20,14,5,30,4,0,24,25,2,4,8,19,3,0,12,18,20,8,21,18,13,0,12,4,8,0,0,0,0,0,
        2,4,8,8,8,4,2,0,8,4,2,2,2,4,8,0,0,4,21,14,21,4,0,0,0,4,4,31,4,4,0,0,0,0,0,0,12,4,8,0,0,0,0,31,0,0,0,0,0,0,0,0,0,12,12,0,0,1,2,4,8,16,0,0,
        14,17,19,21,25,17,14,0,4,12,4,4,4,4,14,0,14,17,1,2,4,8,31,0,31,2,4,2,1,17,14,0,2,6,10,18,31,2,2,0,31,16,30,1,1,17,14,0,6,8,16,30,17,17,14,0,31,1,2,4,8,8,8,0,
        14,17,17,14,17,17,14,0,14,17,17,15,1,2,12,0,0,12,12,0,12,12,0,0,0,12,12,0,12,4,8,0,2,4,8,16,8,4,2,0,0,0,31,0,31,0,0,0,8,4,2,1,2,4,8,0,14,17,1,2,4,0,4,0,
        14,17,1,13,21,21,14,0,14,17,17,17,31,17,17,0,30,17,17,30,17,17,30,0,14,17,16,16,16,17,14,0,28,18,17,17,17,18,28,0,31,16,16,30,16,16,31,0,31,16,16,30,16,16,16,0,14,17,16,23,17,17,15,0,
        17,17,17,31,17,17,17,0,14,4,4,4,4,4,14,0,7,2,2,2,2,18,12,0,17,18,20,24,20,18,17,0,16,16,16,16,16,16,31,0,17,27,21,21,17,17,17,0,17,17,25,21,19,17,17,0,14,17,17,17,17,17,14,0,
        30,17,17,30,16,16,16,0,14,17,17,17,21,18,13,0,30,17,17,30,20,18,17,0,15,16,16,14,1,1,30,0,31,4,4,4,4,4,4,0,17,17,17,17,17,17,14,0,17,17,17,17,17,10,4,0,17,17,17,21,21,21,10,0,
        17,17,10,4,10,17,17,0,17,17,17,10,4,4,4,0,31,1,2,4,8,16,31,0,14,8,8,8,8,8,14,0,17,10,31,4,31,4,4,0,14,2,2,2,2,2,14,0,4,10,17,0,0,0,0,0,0,0,0,0,0,0,31,0,
        8,4,2,0,0,0,0,0,0,0,14,1,15,17,15,0,16,16,22,25,17,17,30,0,0,0,14,16,16,17,14,0,1,1,13,19,17,17,15,0,0,0,14,17,31,16,14,0,6,9,8,28,8,8,8,0,0,15,17,17,15,1,14,0,
        16,16,22,25,17,17,17,0,4,0,12,4,4,4,14,0,2,0,6,2,2,18,12,0,16,16,18,20,24,20,18,0,12,4,4,4,4,4,14,0,0,0,26,21,21,17,17,0,0,0,22,25,17,17,17,0,0,0,14,17,17,17,14,0,
        0,0,30,17,30,16,16,0,0,0,13,19,15,1,1,0,0,0,22,25,16,16,16,0,0,0,14,16,14,1,30,0,8,8,28,8,8,9,6,0,0,0,17,17,17,19,13,0,0,0,17,17,17,10,4,0,0,0,17,17,21,21,10,0,
        0,0,17,10,4,10,17,0,0,0,17,17,15,1,14,0,0,0,31,2,4,8,31,0,2,4,4,8,4,4,2,0,4,4,4,4,4,4,4,0,8,4,4,2,4,4,8,0,0,4,2,31,2,4,0,0,0,4,8,31,8,4,0,0,
        0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
        0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
        0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
        0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
        0,0,0,0,0,0,0,0,0,0,0,0,28,20,28,0,7,4,4,4,0,0,0,0,0,0,0,4,4,4,28,0,0,0,0,0,16,8,4,0,0,0,0,12,12,0,0,0,0,31,1,31,1,2,4,0,0,0,31,1,6,4,8,0,
        0,0,2,4,12,20,4,0,0,0,4,31,17,1,6,0,0,0,0,31,4,4,31,0,0,0,2,31,6,10,18,0,0,0,8,31,9,10,8,0,0,0,0,14,2,2,31,0,0,0,30,2,30,2,30,0,0,0,0,21,21,1,6,0,
        0,0,0,31,0,0,0,0,31,1,5,6,4,4,8,0,1,2,4,12,20,4,4,0,4,31,17,17,1,2,4,0,0,31,4,4,4,4,31,0,2,31,2,6,10,18,2,0,8,31,9,9,9,9,18,0,4,31,4,31,4,4,4,0,
        0,15,9,17,1,2,12,0,8,15,18,2,2,2,4,0,0,31,1,1,1,1,31,0,10,31,10,10,2,4,8,0,0,24,1,25,1,2,28,0,0,31,1,2,4,10,17,0,8,31,9,10,8,8,7,0,0,17,17,9,1,2,12,0,
        0,15,9,21,3,2,12,0,2,28,4,31,4,4,8,0,0,21,21,21,1,2,4,0,14,0,31,4,4,4,8,0,8,8,8,12,10,8,8,0,4,4,31,4,4,8,16,0,0,14,0,0,0,0,31,0,0,31,1,10,4,10,16,0,
        4,31,2,4,14,21,4,0,2,2,2,2,2,4,8,0,0,4,2,17,17,17,17,0,16,16,31,16,16,16,15,0,0,31,1,1,1,2,12,0,0,8,20,2,1,1,0,0,4,31,4,4,21,21,4,0,0,31,1,1,10,4,2,0,
        0,14,0,14,0,14,1,0,0,4,8,16,17,31,1,0,0,1,1,10,4,10,16,0,0,31,8,31,8,8,7,0,8,8,31,9,10,8,8,0,0,14,2,2,2,2,31,0,0,31,1,31,1,1,31,0,14,0,31,1,1,2,4,0,
        18,18,18,18,2,4,8,0,0,4,20,20,21,21,22,0,0,16,16,17,18,20,24,0,0,31,17,17,17,17,31,0,0,31,17,17,1,2,4,0,0,24,0,1,1,2,28,0,4,18,8,0,0,0,0,0,28,20,28,0,0,0,0,0,
        0,0,9,21,18,18,13,0,10,0,14,1,15,17,15,0,0,0,14,17,30,17,30,16,0,0,14,16,12,17,14,0,0,0,17,17,17,19,29,16,0,0,15,20,18,17,14,0,0,0,6,9,17,17,30,16,0,0,15,17,17,17,15,1,
        0,0,7,4,4,20,8,0,0,2,26,2,0,0,0,0,2,0,6,2,2,2,2,2,0,20,8,20,0,0,0,0,0,4,14,20,21,14,4,0,8,8,28,8,28,8,15,0,14,0,22,25,17,17,17,0,10,0,14,17,17,17,14,0,
        0,0,22,25,17,17,30,16,0,0,13,19,17,17,15,1,0,14,17,31,17,17,14,0,0,0,0,11,21,26,0,0,0,0,14,17,17,10,27,0,10,0,17,17,17,19,13,0,31,16,8,4,8,16,31,0,0,0,31,10,10,10,19,0,
        31,0,17,10,4,10,17,0,0,0,17,17,17,17,15,1,0,1,30,4,31,4,4,0,0,0,31,8,15,9,17,0,0,0,31,21,31,17,17,0,0,0,4,0,31,0,4,0,0,0,0,0,0,0,0,0,31,31,31,31,31,31,31,31
    ]);

    // 256-character 5x8 font for 20x4 (Organiser II LZ / LZ64)
    const CHAR_FONT_4 = new Uint8Array([
        0,0,0,0,0,0,0,0,4,4,4,4,0,0,4,0,10,10,10,0,0,0,0,0,10,10,31,10,31,10,10,0,4,15,20,14,5,30,4,0,24,25,2,4,8,19,3,0,12,18,20,8,21,18,13,0,12,4,8,0,0,0,0,0,
        2,4,8,8,8,4,2,0,8,4,2,2,2,4,8,0,0,4,21,14,21,4,0,0,0,4,4,31,4,4,0,0,0,0,0,0,12,4,8,0,0,0,0,31,0,0,0,0,0,0,0,0,0,12,12,0,0,1,2,4,8,16,0,0,
        14,17,19,21,25,17,14,0,4,12,4,4,4,4,14,0,14,17,1,2,4,8,31,0,31,2,4,2,1,17,14,0,2,6,10,18,31,2,2,0,31,16,30,1,1,17,14,0,6,8,16,30,17,17,14,0,31,1,2,4,8,8,8,0,
        14,17,17,14,17,17,14,0,14,17,17,15,1,2,12,0,0,12,12,0,12,12,0,0,0,12,12,0,12,4,8,0,2,4,8,16,8,4,2,0,0,0,31,0,31,0,0,0,8,4,2,1,2,4,8,0,14,17,1,2,4,0,4,0,
        14,17,1,13,21,21,14,0,14,17,17,17,31,17,17,0,30,17,17,30,17,17,30,0,14,17,16,16,16,17,14,0,28,18,17,17,17,18,28,0,31,16,16,30,16,16,31,0,31,16,16,30,16,16,16,0,14,17,16,23,17,17,15,0,
        17,17,17,31,17,17,17,0,14,4,4,4,4,4,14,0,7,2,2,2,2,18,12,0,17,18,20,24,20,18,17,0,16,16,16,16,16,16,31,0,17,27,21,21,17,17,17,0,17,17,25,21,19,17,17,0,14,17,17,17,17,17,14,0,
        30,17,17,30,16,16,16,0,14,17,17,17,21,18,13,0,30,17,17,30,20,18,17,0,15,16,16,14,1,1,30,0,31,4,4,4,4,4,4,0,17,17,17,17,17,17,14,0,17,17,17,17,17,10,4,0,17,17,17,21,21,21,10,0,
        17,17,10,4,10,17,17,0,17,17,17,10,4,4,4,0,31,1,2,4,8,16,31,0,14,8,8,8,8,8,14,0,0,16,8,4,2,1,0,0,14,2,2,2,2,2,14,0,4,10,17,0,0,0,0,0,0,0,0,0,0,0,31,0,
        8,4,2,0,0,0,0,0,0,0,14,1,15,17,15,0,16,16,22,25,17,17,30,0,0,0,14,16,16,17,14,0,1,1,13,19,17,17,15,0,0,0,14,17,31,16,14,0,6,9,8,28,8,8,8,0,0,15,17,17,15,1,14,0,
        16,16,22,25,17,17,17,0,4,0,12,4,4,4,14,0,2,0,6,2,2,18,12,0,16,16,18,20,24,20,18,0,12,4,4,4,4,4,14,0,0,0,26,21,21,17,17,0,0,0,22,25,17,17,17,0,0,0,14,17,17,17,14,0,
        0,0,30,17,30,16,16,0,0,0,13,19,15,1,1,0,0,0,22,25,16,16,16,0,0,0,14,16,14,1,30,0,8,8,28,8,8,9,6,0,0,0,17,17,17,19,13,0,0,0,17,17,17,10,4,0,0,0,17,17,21,21,10,0,
        0,0,17,10,4,10,17,0,0,0,17,17,15,1,14,0,0,0,31,2,4,8,31,0,2,4,4,8,4,4,2,0,4,4,4,4,4,4,4,0,8,4,4,2,4,4,8,0,0,4,2,31,2,4,0,0,0,4,8,31,8,4,0,0,
        14,17,16,16,17,14,4,0,10,0,17,17,17,19,13,0,2,4,14,17,31,16,14,0,4,10,14,1,15,17,15,0,10,0,14,1,15,17,15,0,8,4,14,1,15,17,15,0,4,0,14,1,15,17,15,0,0,0,14,16,17,14,4,0,
        4,10,14,17,31,16,14,0,10,0,14,17,31,16,14,0,8,4,14,17,31,16,14,0,10,0,12,4,4,4,14,0,4,10,12,4,4,4,14,0,4,2,12,4,4,4,14,0,10,0,14,17,17,31,17,0,4,0,14,17,17,31,17,0,
        4,8,31,16,30,16,31,0,0,0,26,5,30,20,11,0,15,20,20,22,28,20,23,0,4,10,0,14,17,17,14,0,10,0,0,14,17,17,14,0,4,2,0,14,17,17,14,0,4,10,17,17,17,19,13,0,8,4,17,17,17,19,13,0,
        10,0,17,17,15,1,14,0,10,0,14,17,17,17,14,0,10,0,17,17,17,17,14,0,0,0,14,19,21,25,14,0,6,9,8,28,8,30,25,0,14,19,19,21,25,25,14,0,0,0,10,4,10,0,0,0,2,5,4,14,4,8,16,0,
        2,4,14,1,15,17,15,0,4,8,12,4,4,4,14,0,4,8,0,14,17,17,14,0,2,4,17,17,17,19,13,0,5,10,22,25,17,17,17,0,5,10,17,25,21,19,17,0,14,1,15,17,15,0,14,0,14,17,17,17,14,0,14,0,
        4,0,4,8,16,17,14,0,4,14,21,4,4,4,0,0,0,4,4,4,21,14,4,0,18,20,8,22,9,2,7,0,18,20,10,22,10,15,2,0,4,0,0,4,4,4,4,0,0,5,10,20,10,5,0,0,0,20,10,5,10,20,0,0,
        14,16,14,1,17,14,4,0,0,14,16,14,1,14,4,0,14,0,14,16,23,17,14,0,14,0,15,17,15,1,14,0,4,0,14,4,4,4,14,0,2,4,14,17,17,31,17,0,4,10,14,17,17,31,17,0,8,4,14,17,17,31,17,0,
        14,17,23,21,23,17,14,0,0,0,0,12,4,4,14,0,31,9,8,8,8,8,28,0,0,0,4,10,17,17,31,0,0,0,4,10,17,17,17,0,0,31,0,14,0,31,0,0,17,10,31,4,31,4,4,0,0,31,10,10,10,10,10,0,
        14,4,14,21,14,4,14,0,4,21,21,21,21,14,4,0,0,0,0,13,18,18,13,0,0,0,10,10,4,10,4,0,0,14,8,4,10,18,12,0,0,0,14,16,28,16,14,0,5,10,14,1,15,17,15,0,5,10,14,17,17,31,17,0,
        4,6,8,8,4,2,4,0,0,0,22,9,9,9,1,0,0,0,6,9,31,18,12,0,0,0,18,20,24,20,18,0,0,0,16,8,4,10,17,0,8,12,16,12,16,12,2,0,0,0,7,12,18,12,0,0,0,0,14,16,12,2,6,0,
        0,0,14,4,4,4,2,0,0,0,18,9,9,5,6,0,4,10,31,16,30,16,31,0,10,0,31,16,30,16,31,0,4,2,31,16,30,16,31,0,0,0,4,21,21,14,4,0,2,4,14,4,4,4,14,0,4,10,14,4,4,4,14,0,
        10,0,14,4,4,4,14,0,0,0,27,17,17,21,10,0,4,8,0,13,18,18,13,0,2,4,14,16,28,16,14,0,2,4,22,9,9,9,1,0,2,4,27,17,17,21,10,0,8,4,14,4,4,4,14,0,28,20,28,0,0,0,0,0,
        2,4,14,17,17,17,14,0,0,0,14,17,30,17,30,16,4,10,14,17,17,17,14,0,8,4,14,17,17,17,14,0,5,10,0,14,17,17,14,0,5,10,14,17,17,17,14,0,0,0,17,17,19,29,16,16,0,12,18,18,28,16,16,16,
        0,0,7,4,4,20,8,0,0,2,26,2,0,0,0,0,4,10,17,17,17,17,14,0,8,4,17,17,17,17,14,0,0,4,14,20,21,14,4,0,2,4,17,17,10,4,4,0,2,4,17,17,15,1,14,0,2,4,17,17,17,17,14,0,
        28,8,14,9,14,8,28,0,4,4,31,4,4,0,31,0,0,14,17,31,17,17,14,0,0,0,0,11,21,26,0,0,0,0,14,17,17,10,27,0,21,10,21,10,21,10,21,10,31,16,8,4,8,16,31,0,0,0,31,10,10,10,19,0,
        16,8,24,10,22,15,2,0,0,10,27,31,14,14,4,0,0,4,14,31,14,4,0,0,4,14,14,27,27,4,14,0,4,14,31,31,21,4,14,0,0,0,4,0,31,0,4,0,0,0,0,0,0,0,0,0,31,31,31,31,31,31,31,31
    ]);

    const SCREEN_TO_MEM_1 = [
        0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, // Left half (Positions 0..7)
        0x40, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47  // Right half (Positions 8..15)
    ];

    const SCREEN_TO_MEM_2 = [
        0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
        64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79
    ];

    const SCREEN_TO_MEM_4 = [
        0, 1, 2, 3, 8, 9, 10, 11, 12, 13, 14, 15, 24, 25, 26, 27, 28, 29, 30, 31,
        64, 65, 66, 67, 72, 73, 74, 75, 76, 77, 78, 79, 88, 89, 90, 91, 92, 93, 94, 95,
        4, 5, 6, 7, 16, 17, 18, 19, 20, 21, 22, 23, 32, 33, 34, 35, 36, 37, 38, 39,
        68, 69, 70, 71, 80, 81, 82, 83, 84, 85, 86, 87, 96, 97, 98, 99, 100, 101, 102, 103
    ];

    class LcdDisplay {
        constructor(canvasOrCtx = null, cols = 16, rows = 1) {
            this._canvas = null;
            this._context = null;
            this._cols = cols;
            this._rows = rows;
            this._contrast = this._loadContrast();
            this._isOn = true;
            this._displayOn = true;
            this._needsRefresh = true;
            this._showGhosts = true;

            // 128 bytes DDRAM (Display Data RAM) & 64 bytes CGRAM (8 UDG x 8 bytes)
            this._ddram = new Uint8Array(128);
            this._ddram.fill(32);
            this._cgram = new Uint8Array(64);

            // HD44780 controller registers
            this._cursorPos = 0;
            this._scrptr = 0;
            this._udgptr = 0;
            this._ptrToScreen = true;
            this._addrIncr = true;
            this._entryShift = false;
            this._displayShift = 0;
            this._cursorOn = false;
            this._cursorBlink = false;
            this._blinkState = false;
            this._blinkSpeedMs = 550;
            this._nextBlinkTime = Date.now() + this._blinkSpeedMs;

            this._font = CHAR_FONT_2;
            this._screenToMem = SCREEN_TO_MEM_1;

            this.setGeometry(cols, rows);
            if (canvasOrCtx) {
                this.setCanvas(canvasOrCtx);
            }
        }

        setCanvas(canvasOrCtx) {
            if (!canvasOrCtx) {
                this._canvas = null;
                this._context = null;
                return;
            }
            if (typeof canvasOrCtx.getContext === 'function') {
                this._canvas = canvasOrCtx;
                this._context = canvasOrCtx.getContext('2d');
            } else {
                this._context = canvasOrCtx;
                this._canvas = canvasOrCtx.canvas || null;
            }
            this._updateCanvasDimensions();
            this._needsRefresh = true;
            this.refresh(true);
        }

        setGeometry(cols = 16, rows = 1) {
            this._cols = Number(cols) || 16;
            this._rows = Number(rows) || 1;
            if (this._rows === 4) {
                this._cols = 20;
                this._font = CHAR_FONT_4;
                this._screenToMem = SCREEN_TO_MEM_4;
            } else if (this._rows === 2) {
                this._cols = 16;
                this._font = CHAR_FONT_2;
                this._screenToMem = SCREEN_TO_MEM_2;
            } else {
                this._rows = 1;
                this._cols = 16;
                this._font = CHAR_FONT_2;
                this._screenToMem = SCREEN_TO_MEM_1;
            }
            this._updateCanvasDimensions();
            this._needsRefresh = true;
        }

        _updateCanvasDimensions() {
            if (!this._canvas) return;
            if (this._rows === 4) {
                this._canvas.width = 1020;
                this._canvas.height = 256;
            } else if (this._rows === 2) {
                this._canvas.width = 1000;
                this._canvas.height = 240;
            } else {
                this._canvas.width = 980;
                this._canvas.height = 84;
            }
        }

        getCharBytes(code) {
            const c = code & 0xFF;
            if (c < 8) {
                return this._cgram.subarray(c * 8, c * 8 + 8);
            }
            if (c >= 16 && c < 32) {
                // HD44780 mirrors CGRAM 0..7 at $00..$07 and $08..$0F; $10..$1F blank
                return this._font.subarray(0, 8);
            }
            if (c < 16) {
                const idx = c & 0x07;
                return this._cgram.subarray(idx * 8, idx * 8 + 8);
            }
            const offset = (c - 32) * 8;
            if (offset >= 0 && offset + 8 <= this._font.length) {
                return this._font.subarray(offset, offset + 8);
            }
            return this._font.subarray(0, 8);
        }

        getPaperColor(contrast) {
            const r = Math.round(168 - (contrast - 5) * 5.0);
            const g = Math.round(185 - (contrast - 5) * 5.0);
            const b = Math.round(162 - (contrast - 5) * 5.0);
            return `rgb(${r},${g},${b})`;
        }

        getOffPaperColor() {
            return '#96a690';
        }

        getLitColor(contrast) {
            const norm = Math.max(0, Math.min(10, contrast)) / 10;
            const op = Math.max(0.05, norm);
            const d = Math.max(4, Math.round(24 - norm * 20));
            return `rgba(${d},${d + 10},${d + 6},${op.toFixed(2)})`;
        }

        getGhostColor(contrast) {
            const norm = Math.max(0, Math.min(10, contrast)) / 10;
            const alpha = (0.04 + norm * 0.14).toFixed(3);
            return `rgba(45,60,40,${alpha})`;
        }

        getVisibleDdramAddr(col, row) {
            const c = Math.max(0, Math.min(this._cols - 1, col | 0));
            const r = Math.max(0, Math.min(this._rows - 1, row | 0));
            const baseAddr = this._screenToMem[r * this._cols + c];
            if (!this._displayShift) return baseAddr;

            const bank = (baseAddr >= 64) ? 64 : 0;
            const offset = baseAddr - bank;
            const shifted = ((offset + this._displayShift) % 40 + 40) % 40;
            return bank + shifted;
        }

        coordToDdramAddr(col, row) {
            return this.getVisibleDdramAddr(col, row);
        }

        setCursorAt(col, row) {
            const addr = this.coordToDdramAddr(col, row);
            this._scrptr = addr;
            this._cursorPos = addr;
            this._ptrToScreen = true;
            this._needsRefresh = true;
        }

        writeCharAt(col, row, charCode) {
            const addr = this.coordToDdramAddr(col, row);
            this._ddram[addr] = charCode & 0xFF;
            this._isOn = true;
            this._displayOn = true;
            this._needsRefresh = true;
        }

        setText(text) {
            this._ddram.fill(32);
            this._displayShift = 0;
            const lines = String(text || '').split('\n');
            for (let r = 0; r < this._rows; r++) {
                const line = lines[r] || '';
                for (let c = 0; c < Math.min(this._cols, line.length); c++) {
                    const addr = this._screenToMem[r * this._cols + c];
                    this._ddram[addr] = line.charCodeAt(c) & 0xFF;
                }
            }
            this._isOn = true;
            this._displayOn = true;
            this._needsRefresh = true;
            this.refresh(true);
        }

        getScreenText() {
            const lines = [];
            for (let r = 0; r < this._rows; r++) {
                let s = '';
                for (let c = 0; c < this._cols; c++) {
                    const addr = this.getVisibleDdramAddr(c, r);
                    const code = this._ddram[addr];
                    s += (code >= 32 && code < 127) ? String.fromCharCode(code) : ' ';
                }
                lines.push(s);
            }
            return lines.join('\n');
        }

        // --- HD44780 Controller I/O Interface ---

        command(b) {
            b &= 0xff;
            if ((b & 0x80) !== 0) {
                // 1AAAAAAA : Set DDRAM Address
                this._scrptr = b & 0x7f;
                this._cursorPos = this._scrptr;
                this._ptrToScreen = true;
                this._needsRefresh = true;
            } else if ((b & 0x40) !== 0) {
                // 01AAAAAA : Set CGRAM Address
                this._udgptr = b & 0x3f;
                this._ptrToScreen = false;
                this._needsRefresh = true;
            } else if ((b & 0x20) !== 0) {
                // 001xxxxx : Function Set
            } else if ((b & 0x10) !== 0) {
                // 0001SRxx : Cursor / Display Shift
                const isRight = (b & 0x04) !== 0;
                const isDisplay = (b & 0x08) !== 0;
                if (isDisplay) {
                    // Display shift: R=0 shifts display left (+1), R=1 shifts display right (-1)
                    this._displayShift = isRight
                        ? (this._displayShift + 39) % 40
                        : (this._displayShift + 1) % 40;
                    this._needsRefresh = true;
                } else {
                    this._cursorPos = isRight ? (this._cursorPos + 1) & 0x7f : (this._cursorPos - 1) & 0x7f;
                    this._scrptr = this._cursorPos;
                    this._needsRefresh = true;
                }
            } else if ((b & 0x08) !== 0) {
                // 00001DCB : Display Control (D=Display ON, C=Cursor Underline, B=Blink Box)
                this._displayOn = (b & 0x04) !== 0;
                this._cursorOn = (b & 0x02) !== 0;
                this._cursorBlink = (b & 0x01) !== 0;
                if (this._displayOn) this._isOn = true;
                this._needsRefresh = true;
            } else if ((b & 0x04) !== 0) {
                // 000001IS : Entry Mode Set
                this._addrIncr = (b & 0x02) !== 0;
                this._entryShift = (b & 0x01) !== 0;
            } else if ((b & 0x02) !== 0) {
                // 0000001x : Return Home
                this._scrptr = 0;
                this._cursorPos = 0;
                this._displayShift = 0;
                this._ptrToScreen = true;
                this._needsRefresh = true;
            } else if ((b & 0x01) !== 0) {
                // 00000001 : Clear Display
                this._ddram.fill(32);
                this._scrptr = 0;
                this._cursorPos = 0;
                this._displayShift = 0;
                this._ptrToScreen = true;
                this._needsRefresh = true;
            }
        }

        setData(b) {
            b &= 0xff;
            this._isOn = true;
            this._displayOn = true;

            if (this._ptrToScreen) {
                this._ddram[this._scrptr] = b;
                this._needsRefresh = true;
                if (this._addrIncr) {
                    this._scrptr++;
                    if (this._rows === 4 && this._scrptr === 40) this._scrptr = 64;
                    this._scrptr &= 0x7f;
                } else {
                    this._scrptr = (this._scrptr - 1) & 0x7f;
                }
                if (this._entryShift) {
                    this._displayShift = this._addrIncr
                        ? (this._displayShift + 1) % 40
                        : (this._displayShift + 39) % 40;
                }
                this._cursorPos = this._scrptr;
            } else {
                this._cgram[this._udgptr] = b;
                this._needsRefresh = true;
                if (this._addrIncr) {
                    this._udgptr = (this._udgptr + 1) & 0x3f;
                } else {
                    this._udgptr = (this._udgptr - 1) & 0x3f;
                }
            }
        }

        getData() {
            let t;
            if (this._ptrToScreen) {
                t = this._ddram[this._scrptr];
                if (this._addrIncr) {
                    this._scrptr++;
                    if (this._rows === 4 && this._scrptr === 40) this._scrptr = 64;
                    this._scrptr &= 0x7f;
                } else {
                    this._scrptr = (this._scrptr - 1) & 0x7f;
                }
                this._cursorPos = this._scrptr;
            } else {
                t = this._cgram[this._udgptr];
                if (this._addrIncr) {
                    this._udgptr = (this._udgptr + 1) & 0x3f;
                } else {
                    this._udgptr = (this._udgptr - 1) & 0x3f;
                }
            }
            return t;
        }

        getStatus() {
            // Bit 7 = busy flag (0 = ready), Bits 0-6 = current address
            return (this._ptrToScreen ? this._scrptr : this._udgptr) & 0x7f;
        }

        isOn() {
            return this._isOn && this._displayOn;
        }

        switchOff() {
            this._isOn = false;
            this._displayOn = false;
            this._needsRefresh = true;
            this.refresh(true);
        }

        switchOn(preserveContent = true) {
            this._isOn = true;
            this._displayOn = true;
            if (!preserveContent) {
                this._ddram.fill(32);
                this._cgram.fill(0);
                this._scrptr = 0;
                this._cursorPos = 0;
                this._udgptr = 0;
                this._ptrToScreen = true;
                this._addrIncr = true;
                this._entryShift = false;
                this._displayShift = 0;
                this._cursorOn = false;
                this._cursorBlink = false;
            }
            this._needsRefresh = true;
            this.refresh(true);
        }

        reset() {
            this.switchOn(false);
        }

        _loadContrast() {
            try {
                if (typeof localStorage !== "undefined") {
                    const raw = localStorage.getItem("Org-Forth-lcd-contrast");
                    if (raw !== null) {
                        const parsed = parseInt(raw, 10);
                        if (Number.isFinite(parsed)) {
                            return Math.max(0, Math.min(10, parsed));
                        }
                    }
                }
            } catch (_) {
                // Ignore storage errors
            }
            return 5;
        }

        _saveContrast() {
            try {
                if (typeof localStorage !== "undefined") {
                    localStorage.setItem("Org-Forth-lcd-contrast", String(this._contrast));
                }
            } catch (_) {
                // Ignore storage errors
            }
        }

        setContrastLevel(lvl) {
            this._contrast = Math.max(0, Math.min(10, Math.round(lvl)));
            this._saveContrast();
            this._needsRefresh = true;
            this.refresh(true);
        }

        getContrastLevel() {
            return this._contrast;
        }

        increaseContrast() {
            if (this._contrast < 10) {
                this._contrast++;
                this._saveContrast();
                this._needsRefresh = true;
                this.refresh(true);
            }
        }

        decreaseContrast() {
            if (this._contrast > 0) {
                this._contrast--;
                this._saveContrast();
                this._needsRefresh = true;
                this.refresh(true);
            }
        }

        setShowGhosts(show) {
            this._showGhosts = Boolean(show);
            this._needsRefresh = true;
            this.refresh(true);
        }

        refresh(force = false) {
            const now = Date.now();
            if (now >= this._nextBlinkTime) {
                this._nextBlinkTime = now + this._blinkSpeedMs;
                this._blinkState = !this._blinkState;
                if (this._cursorBlink && this._isOn && this._displayOn) {
                    this._needsRefresh = true;
                }
            }

            if (!this._needsRefresh && !force) return;
            if (!this._context || !this._canvas) {
                this._needsRefresh = false;
                return;
            }

            const ctx = this._context;
            const w = this._canvas.width;
            const h = this._canvas.height;

            // Fill transflective STN LCD paper background
            ctx.fillStyle = this._isOn ? this.getPaperColor(this._contrast) : this.getOffPaperColor();
            ctx.fillRect(0, 0, w, h);

            if (!this._isOn || !this._displayOn) {
                this._needsRefresh = false;
                return;
            }

            const litColor = this.getLitColor(this._contrast);
            const ghostColor = this.getGhostColor(this._contrast);

            let dotW, dotH, charGapX, charGapY, offsetX, offsetY;
            if (this._rows === 4) {
                dotW = 8;
                dotH = 6;
                charGapX = 8;
                charGapY = 8;
                const colPitch = 5 * dotW + charGapX; // 48
                const rowPitch = 8 * dotH + charGapY; // 56
                const totalW = 20 * colPitch - charGapX; // 952
                const totalH = 4 * rowPitch - charGapY; // 216
                offsetX = Math.floor((w - totalW) / 2);
                offsetY = Math.floor((h - totalH) / 2);
            } else if (this._rows === 2) {
                dotW = 10;
                dotH = 10;
                charGapX = 10;
                charGapY = 30;
                const colPitch = 5 * dotW + charGapX; // 60
                const rowPitch = 8 * dotH + charGapY; // 110
                const totalW = 16 * colPitch - charGapX; // 950
                const totalH = 2 * rowPitch - charGapY; // 190
                offsetX = Math.floor((w - totalW) / 2);
                offsetY = Math.floor((h - totalH) / 2);
            } else {
                dotW = 10;
                dotH = 7;
                charGapX = 9;
                charGapY = 0;
                const colPitch = 5 * dotW + charGapX; // 59
                const totalW = 16 * colPitch - charGapX; // 935
                const charH = 8 * dotH; // 56
                offsetX = Math.floor((w - totalW) / 2);
                offsetY = Math.floor((h - charH) / 2);
            }

            const colPitch = 5 * dotW + charGapX;
            const rowPitch = 8 * dotH + charGapY;

            for (let line = 0; line < this._rows; line++) {
                for (let col = 0; col < this._cols; col++) {
                    const memAddr = this.getVisibleDdramAddr(col, line);
                    const charCode = this._ddram[memAddr];
                    const charX = offsetX + col * colPitch;
                    const charY = offsetY + line * rowPitch;

                    const isCursorHere = (this._cursorPos === memAddr);
                    const isUnderline = isCursorHere && this._cursorOn;
                    const isBlinkBlock = isCursorHere && this._cursorBlink && this._blinkState;

                    const charBytes = this.getCharBytes(charCode);

                    for (let row = 0; row < 8; row++) {
                        const byte = charBytes[row];
                        const isUnderlineRow = isUnderline && (row === 7);

                        for (let bit = 0; bit < 5; bit++) {
                            const isLit = isBlinkBlock || isUnderlineRow || ((byte & (1 << (4 - bit))) !== 0);
                            const dx = charX + bit * dotW;
                            const dy = charY + row * dotH;

                            if (isLit) {
                                ctx.fillStyle = litColor;
                                ctx.fillRect(dx, dy, dotW, dotH);
                            } else if (this._showGhosts) {
                                ctx.fillStyle = ghostColor;
                                ctx.fillRect(dx, dy, dotW, dotH);
                            }
                        }
                    }
                }
            }

            this._needsRefresh = false;
        }
    }

    if (typeof root !== 'undefined') {
        root.LcdDisplay = LcdDisplay;
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { LcdDisplay };
    }
})(typeof window !== 'undefined' ? window : globalThis);
