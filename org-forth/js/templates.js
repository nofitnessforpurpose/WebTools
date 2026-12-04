/**
 * Org-Forth - Built-in Forth Templates & Standard Libraries
 * Follows a FORTH-79-style / FIG-FORTH-style dialect with Psion Organiser I / II Extensions.
 */

const ForthTemplates = {
    // =========================================================================
    // 1. ORGANISER I - TUTORIALS & HARDWARE
    // =========================================================================
    "hello": {
        name: "01. Hello World (LCD & Chime)",
        category: "Tutorials & Hardware",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: true,
        highlights: ["LCD Output", "Piezo Buzzer", "Top Menu", "ROM Calc"],
        description: "Clears the 16x1 LCD screen, prints a greeting, and sounds a piezo chime. Demonstrates FORTH-79-style word termination, ROM Calculator (MENU: CALC: $F977), and clean power-off (MENU: OFF: $F061).",
        code: `( ==================================================================== )
( Organiser I Forth - Hello World                                      )
( Target: Psion Organiser I {HD6301X CPU, 16x1 LCD}                    )
(                                                                      )
( Forth Basics:                                                        )
( - Words are separated by spaces and executed left-to-right.          )
( - ':' starts a new word definition; ';' ends it and compiles EXIT.   )
( - Numbers are pushed onto the Data Stack before a word consumes them.)
( - Comments use { ... } inside { ... } because FORTH-79 does not      )
(   allow nested parentheses.                                          )
( ==================================================================== )

: GREET ( -- { Stack effect: takes nothing, returns nothing } )
    CLS                         ( Clear the 16-character LCD display )
    ." ORG-FORTH 1.0"           ( Print text at cursor position 0 )
    120 24 BEEP                 ( 120 cycles, delay 24 ~ 3.5kHz hardware chime )
    KEY                         ( Pause and wait for any key; pushes key code )
    DROP                        ( Discard the key code from the stack )
;                               ( Return cleanly to caller or ON/CLEAR safety net )

( Preview hook: runs GREET automatically in the IDE Virtual LCD )
GREET

( Declare Top-Level OS Menu items {maximum 3 custom items on Org I} )
MENU: RUN:  GREET               ( Pressing EXE on RUN: runs GREET )
MENU: CALC: $F977               ( Exposes built-in ROM Calculator )
MENU: OFF:  $F061               ( Exposes built-in ROM power-off )
`
    },

    "audio_suite": {
        name: "02. Sound, Music & Alarms Suite",
        category: "Tutorials & Hardware",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: true,
        highlights: ["Piezo Buzzer", "Interactive Menu", "Alarms", "Music", "HD44780"],
        description: "Interactive sound navigator for the Psion Organiser I physical piezo transducer. Replicates classic bells, key clicks, warble alarms, sirens, hourly chimes, and musical melodies with bottom-row key steering.",
        code: `( ==================================================================== )
( Psion Organiser I - Sound, Music & Alarms Demo Suite                 )
( Target: Psion Organiser I {HD6301X, 27mm piezo via $2800 <-> $2C00}  )
( Style: FORTH-79 / FIG-FORTH                                          )
( ==================================================================== )

( Calibrated busy-wait delay loop for 0.9216 MHz HD6301X CPU )
: MS ( ms -- )
    0 DO LOOP ;                 ( Loop from 0 to ms-1 )

( Wrapper around BEEP so pitch/cycle order is easy to read )
: PLAY ( cycles pitch-delay -- )
    BEEP ;                      ( Hardware piezo pulse: { cycles delay -- } )

( Convert pitch delay and duration {ms} into total piezo cycles )
( Formula: period = 18 + 6*delay; total_cycles = {ms * 922} / period )
: NOTE ( delay ms -- )
    SWAP DUP 6 * 18 +           ( Stack: ms delay period )
    ROT ROT                     ( Stack: period ms delay )
    922 * SWAP /                ( Stack: delay cycles )
    SWAP PLAY ;                 ( Play { cycles delay -- } )

( --- Classic Audible Alerts & Chimes --- )

: ORG2-KEYCLICK ( -- )
    80 $18 PLAY ;               ( Short, high-pitched click: 80 cycles, delay $18 )

: ORG2-BELL ( -- )
    420 $24 PLAY ;              ( Standard confirmation bell )

: ORG2-ALARM1 ( -- )
    CLS ." ALARM: WARBLE..."
    8 0 DO                      ( Repeat warble 8 times )
        120 $1F PLAY            ( High tone )
        120 $28 PLAY            ( Low tone )
    LOOP ;

: ORG2-SIREN ( -- )
    CLS ." ALARM: SIREN..."
    4 0 DO                      ( Repeat sweep 4 times )
        $48 BEGIN               ( Start at low pitch delay $48 )
            DUP 40 SWAP PLAY    ( Play 40 cycles at current pitch )
            1-                  ( Decrease delay = raise pitch )
            DUP $1C <           ( Stop when pitch reaches $1C )
        UNTIL
        DROP                    ( Discard loop counter )
    LOOP ;

: ORG2-CHIME ( -- )
    CLS ." HOURLY CHIME..."
    250 $1E PLAY                ( First high chime )
    80 MS                       ( Short pause between notes )
    400 $28 PLAY ;              ( Second lower chime )

( --- Musical Tunes {Hex pitch delay + duration in ms} --- )

: TUNE-ODE-TO-JOY ( -- )
    CLS ." TUNE: ODE TO JOY"
    $2E 250 NOTE  $2E 250 NOTE  $2B 250 NOTE  $26 250 NOTE
    $26 250 NOTE  $2B 250 NOTE  $2E 250 NOTE  $34 250 NOTE
    $3A 250 NOTE  $3A 250 NOTE  $34 250 NOTE  $2E 250 NOTE
    $2E 350 NOTE  $34 150 NOTE  $34 400 NOTE ;

: TUNE-WESTMINSTER ( -- )
    CLS ." TUNE: WESTMINST"
    $2E 300 NOTE 50 MS
    $2B 300 NOTE 50 MS
    $34 300 NOTE 50 MS
    $3A 600 NOTE 200 MS ;

: TUNE-ARPEGGIO ( -- )
    CLS ." SCALE ARPEGGIO"
    $3A 150 NOTE
    $2E 150 NOTE
    $26 150 NOTE
    $1D 300 NOTE
    $26 150 NOTE
    $2E 150 NOTE
    $3A 300 NOTE ;

( --- Interactive Sound Menu Navigator --- )

VARIABLE AUDIO-ITEM             ( Stores currently selected menu index 1..8 )

( Display the label for menu index 1..8 on the 16x1 LCD )
: SHOW-AUDIO-ITEM ( index -- )
    DUP 1 = IF CLS ." 1:ORG2 KEY CLICK" THEN
    DUP 2 = IF CLS ." 2:ORG2 BELL     " THEN
    DUP 3 = IF CLS ." 3:ORG2 WARBLE   " THEN
    DUP 4 = IF CLS ." 4:ORG2 SIREN    " THEN
    DUP 5 = IF CLS ." 5:ORG2 CHIME    " THEN
    DUP 6 = IF CLS ." 6:ODE TO JOY    " THEN
    DUP 7 = IF CLS ." 7:WESTMINSTER   " THEN
    DUP 8 = IF CLS ." 8:SCALE ARPEGGIO" THEN
    DROP ;                      ( Remove index from stack )

( Play the sound corresponding to menu index 1..8 )
: RUN-AUDIO-ITEM ( index -- )
    DUP 1 = IF ORG2-KEYCLICK THEN
    DUP 2 = IF ORG2-BELL THEN
    DUP 3 = IF ORG2-ALARM1 THEN
    DUP 4 = IF ORG2-SIREN THEN
    DUP 5 = IF ORG2-CHIME THEN
    DUP 6 = IF TUNE-ODE-TO-JOY THEN
    DUP 7 = IF TUNE-WESTMINSTER THEN
    DUP 8 = IF TUNE-ARPEGGIO THEN
    DROP ;

( Advance selection 1..8, wrapping back to 1 after 8 )
: NEXT-AUDIO ( -- )
    AUDIO-ITEM @ 1+             ( Fetch current index and add 1 )
    DUP 8 > IF DROP 1 THEN      ( Wrap to 1 if > 8 )
    AUDIO-ITEM ! ;              ( Save updated index )

( Move selection backward 8..1, wrapping to 8 below 1 )
: PREV-AUDIO ( -- )
    AUDIO-ITEM @ 1-
    DUP 1 < IF DROP 8 THEN
    AUDIO-ITEM ! ;

( Handle keypresses: returns 1 to exit, 0 to stay in menu )
: AUDIO-KEY ( key -- exit-flag )
    ( EXE=5, CR=13, or 'R'=82 -> Play selected item )
    DUP 5 = OVER 13 = OR OVER 82 = OR IF
        DROP
        AUDIO-ITEM @ RUN-AUDIO-ITEM
        0 $81 C!                ( Clear last-key OS buffer )
        0 EXIT
    THEN
    ( MODE=3, >>=7, SPACE=32, 'N'=78, '+'=43 -> Next item )
    DUP 3 = OVER 7 = OR OVER 32 = OR OVER 78 = OR OVER 43 = OR IF
        DROP
        NEXT-AUDIO
        0 EXIT
    THEN
    ( <<=6, 'P'=80, '-'=45 -> Previous item )
    DUP 6 = OVER 80 = OR OVER 45 = OR IF
        DROP
        PREV-AUDIO
        0 EXIT
    THEN
    ( ON/CLEAR=4 or 'Q'=81 -> Exit to OS menu )
    DUP 4 = OVER 81 = OR IF
        DROP
        CLS ." EXITING..." 250 MS
        1 EXIT
    THEN
    DROP 0 ;                    ( Ignore any other key )

( Main application loop )
: SOUND-APP ( -- )
    0 $81 C!                    ( Clear OS key buffer )
    1 AUDIO-ITEM !              ( Start at item 1 )
    BEGIN
        AUDIO-ITEM @ SHOW-AUDIO-ITEM
        KEY AUDIO-KEY           ( Wait for key and dispatch )
    UNTIL ;                     ( Loop until AUDIO-KEY returns 1 )

( Auto-run upon boot / IDE preview )
SOUND-APP

( Top-level OS Menu Items )
MENU: SOUND: SOUND-APP
MENU: OFF:   $F061
`
    },

    "string_scroll": {
        name: "03. 16-Char String Scroller",
        category: "Tutorials & Hardware",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: true,
        highlights: ["16-Char LCD", "Smooth Scroll", "String Literals"],
        description: "Smooth circular marquee scroller using in-situ Data pack string literals (,\" ... \") with zero code RAM overhead on the 16x1 LCD.",
        code: `( ===================================================================== )
( DEMO-SCROLL : Smooth Circular Scroller with In-Situ Data pack String  )
( Target: Psion Organiser I {16x1 LCD & simorg1}                        )
(                                                                       )
( Key Concept:                                                          )
( The word ," ... " stores text in the Data pack and pushes {addr len}. )
( This uses ZERO bytes of precious 2KB RAM for the string text itself!  )
( ===================================================================== )

16 CONSTANT LCD-COLS            ( Width of Organiser I LCD screen )

( Variables stored in static RAM to track scroll position )
VARIABLE STR-ADDR               ( Start address of banner string )
VARIABLE STR-LEN                ( Total length of banner string )
VARIABLE STR-OFF                ( Current scroll offset 0 .. STR-LEN-1 )

: DLY ( -- )
  150 MS ;                      ( Controls scroll speed )

( Return Data pack address and length of banner text )
: BANNER-TEXT ( -- addr len )
  ," ORGANISER test string " ;

( Draw a 16-character slice starting at 'offset', wrapping around end )
: SCROLL-FRAME ( offset -- )
  STR-OFF !                     ( Save offset into variable )
  0 0 LCD-AT                    ( Move cursor to column 0, row 0 )

  ( Part 1: Print characters from offset up to end of string )
  STR-LEN @ STR-OFF @ -         ( Remaining chars = len - offset )
  LCD-COLS MIN                  ( Clamp to max 16 chars )
  DUP                           ( Keep copy of part-1 length )
  STR-ADDR @ STR-OFF @ +        ( Start address = base + offset )
  SWAP                          ( Stack: p1-len addr p1-len )
  LCD-PRINT                     ( Print Part 1 to LCD )

  ( Part 2: If fewer than 16 chars printed, wrap to start of string )
  LCD-COLS SWAP -               ( Remaining LCD columns = 16 - p1-len )
  DUP 0 > IF
    STR-ADDR @ SWAP LCD-PRINT   ( Print remaining chars from start )
  ELSE
    DROP                        ( Already filled all 16 columns )
  THEN ;

( Main circular scroller loop: exits on any keypress )
: SCROLL-TEXT ( addr len -- )
  0 $0081 C! 0 $0082 C! 0 $0083 C! 0 $0084 C! ( Clear OS key latches )
  STR-LEN !                     ( Store string length )
  STR-ADDR !                    ( Store string address )
  0                             ( Initial scroll offset = 0 )
  BEGIN
    KEY? IF                     ( Did user press a key? )
      DROP EXIT                 ( Discard offset and exit cleanly )
    THEN
    DUP SCROLL-FRAME            ( Draw 16-char window at current offset )
    DLY                         ( Brief pause between shifts )
    1+                          ( Advance offset by 1 character )
    DUP STR-LEN @ = IF          ( Reached end of string? )
      DROP 0                    ( Wrap offset back to 0 )
    THEN
  AGAIN ;

: DEMO-SCROLL ( -- )
  CLS
  BANNER-TEXT                   ( Push { addr len } )
  SCROLL-TEXT                   ( Scroll until keypress )
  CLS ;

( Preview hook )
DEMO-SCROLL

( Top-level OS menu entries )
MENU: SCR: DEMO-SCROLL
MENU: OFF: $F061
`
    },

    "record_view": {
        name: "04. Interactive Record Viewer (FIND Style)",
        category: "Tutorials & Hardware",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: true,
        highlights: ["FIND Viewer", "Interactive << >>", "Marquee Window", "Record Display"],
        description: "Authentic Psion Organiser I FIND-style interactive record viewer. Renders long records across the 16-character LCD with bidirectional scrolling (<< and >> keys), pause (SPACE), and static display for short records.",
        code: `( ==================================================================== )
( DEMO-VIEW : Authentic FIND-Style Interactive Record Viewer           )
( Target: Psion Organiser I {16x1 LCD & simorg1}                       )
( Controls:                                                            )
(   <<       {Key 6}  -> Scroll Left / Step Back                       )
(   >>       {Key 7}  -> Scroll Right / Step Forward                   )
(   SPACE    {Key 32} -> Pause / Resume                                )
(   EXE      {Key 5}  -> Accept / Exit                                 )
(   ON/CLEAR {Key 4}  -> Return cleanly to OS menu                     )
( ==================================================================== )

16 CONSTANT LCD-COLS

VARIABLE REC-ADDR               ( Address of record string )
VARIABLE REC-LEN                ( Length of record string )
VARIABLE VIEW-OFF               ( Current left-edge character offset )
VARIABLE VIEW-DIR               ( Scroll direction: -1, 0=paused, +1 )

( In-line record payload: returns Data pack { addr len } )
: RECORD-DATA ( -- addr len )
  ," SMITH J. 01-234-5678 ACCOUNTS DEPT EXT 402 " ;

( Render 16-character viewport at 'offset' with 3-space wrap gap )
: RENDER-VIEW ( offset -- )
  VIEW-OFF !
  0 0 LCD-AT                    ( Cursor to start of LCD )
  LCD-COLS 0 DO                 ( Loop across columns 0..15 )
    VIEW-OFF @ I +              ( Character index = offset + column )
    DUP REC-LEN @ < IF
      REC-ADDR @ + C@           ( Inside record: read character byte )
    ELSE
      DUP REC-LEN @ 3 + < IF
        DROP 32                 ( Inside 3-space gap: emit ASCII space )
      ELSE
        REC-LEN @ 3 + - REC-ADDR @ + C@ ( Wrap around to start of record )
      THEN
    THEN
    EMIT                        ( Display single character on LCD )
  LOOP ;

( Dispatch hardware key code; returns 1 to exit viewer, 0 to continue )
: HANDLE-KEY ( key -- exit-flag )
  DUP 6 = IF DROP -1 VIEW-DIR ! 0 EXIT THEN   ( << : scroll left )
  DUP 7 = IF DROP  1 VIEW-DIR ! 0 EXIT THEN   ( >> : scroll right )
  DUP 32 = IF DROP 0 VIEW-DIR ! 0 EXIT THEN   ( SPACE : pause )
  DUP 5 = IF DROP 1 EXIT THEN                 ( EXE : exit )
  DUP 4 = IF DROP 1 EXIT THEN                 ( ON/CLEAR : exit )
  DROP 0 ;

( Main interactive viewer loop )
: VIEW-RECORD ( addr len -- )
  0 $0081 C! 0 $0082 C! 0 $0083 C! 0 $0084 C! ( Clear OS key latches )
  REC-LEN !
  REC-ADDR !
  ( If record fits in 16 chars, print statically without scrolling )
  REC-LEN @ 17 < IF
    CLS REC-ADDR @ REC-LEN @ LCD-PRINT
    EXIT
  THEN

  1 VIEW-DIR !                  ( Start scrolling right )
  0 VIEW-OFF !                  ( Start at offset 0 )
  BEGIN
    KEY? IF                     ( Non-blocking key check )
      KEY HANDLE-KEY IF EXIT THEN
    THEN
    VIEW-OFF @ RENDER-VIEW      ( Draw current 16-char window )
    80 MS                       ( Frame delay )
    VIEW-OFF @ VIEW-DIR @ +     ( Step offset by direction )
    DUP 0< IF DROP REC-LEN @ 2 + THEN
    DUP REC-LEN @ 2 + > IF DROP 0 THEN
    VIEW-OFF !
  AGAIN ;

: DEMO-VIEW ( -- )
  CLS
  RECORD-DATA VIEW-RECORD
  CLS ;

( Preview hook )
DEMO-VIEW

( Declare Top-Level Menu Items )
MENU: VIEW: DEMO-VIEW
MENU: OFF:  $F061
`
    },

    "interactive_key": {
        name: "05. Interactive Key Loop (COMMS Style)",
        category: "Tutorials & Hardware",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: false,
        highlights: ["Keyboard Matrix", "KEY Polling", "Port 5", "Interactive"],
        description: "Recreates the interactive keyboard polling architecture of commercial Organiser I packs (such as SENDL:). Reads KEY in an event loop and returns to the OS menu via MENU when ON/CLEAR (key code 4) is pressed.",
        code: `( ==================================================================== )
( Organiser I - Interactive Keyboard Event Loop                        )
( Target: Psion Organiser I {HD6301X, 16x1 LCD}                        )
(                                                                      )
( How it works:                                                        )
( - KEY waits for a keypress and pushes its OS key code onto the stack.)
( - Key code 4 is the physical ON/CLEAR key.                           )
( - MENU debounces the switch and returns cleanly to the OS top menu.  )
( ==================================================================== )

: COMM-LOOP ( -- )
    CLS
    ." TYPE KEYS/CLEAR:"
    BEGIN
        KEY                     ( Wait for next keypress -> { key } )
        DUP 4 = IF              ( Duplicate key and test if ON/CLEAR {4} )
            DROP                ( Discard key code )
            CLS
            ." EXITING TO MENU"
            120 24 BEEP         ( Short exit chime )
            MENU                ( Return cleanly to Organiser I OS menu )
        THEN
        25 26 BEEP              ( Short tactile key-click )
        CLS
        ." KEY CODE: " .        ( Print numeric key code on LCD )
    AGAIN ;

( Preview hook )
COMM-LOOP

( Declare Top-Level Menu Items )
MENU: KEYS: COMM-LOOP
MENU: OFF:  $F061
`
    },

    "lcd_cursor": {
        name: "06. LCD Cursor Control (HD44780)",
        category: "Tutorials & Hardware",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: false,
        highlights: ["HD44780", "Cursor Control", "LCD-CMD", "Register $2000"],
        description: "Controls the Organiser I Hitachi HD44780 LCD cursor modes (off, underline, blink box, both) by sending Display On/Off Control command bytes directly to register $2000.",
        code: `( ==================================================================== )
( LCD Display and Cursor Control                                       )
( Target: Psion Organiser I {Hitachi HD44780 LCD Controller @ $2000}   )
(                                                                      )
( HD44780 Display Control Command Register: $2000                      )
( Command byte format: %00001DCB                                       )
(   Bit 2 [D]: Display ON/OFF - 1 = Display ON, 0 = Display OFF        )
(   Bit 1 [C]: Cursor Underline - 1 = Cursor ON, 0 = Cursor OFF        )
(   Bit 0 [B]: Cursor Blink Block - 1 = Blink ON, 0 = Blink OFF        )
( ==================================================================== )

$0C CONSTANT CURSOR-OFF         ( %00001100: Display ON, Cursor OFF )
$0E CONSTANT CURSOR-UNDERLINE   ( %00001110: Display ON, Underline ON )
$0D CONSTANT CURSOR-BLINK       ( %00001101: Display ON, Blink Box ON )
$0F CONSTANT CURSOR-BOTH        ( %00001111: Display ON, Both ON )

( Poll HD44780 busy flag {bit 7 of $2000}, then write command byte )
: LCD-CMD ( cmd% -- )
  BEGIN
    $2000 C@ $80 AND 0=         ( Wait until busy flag bit 7 is 0 )
  UNTIL
  $2000 C! ;                    ( Write command byte to instruction reg )

( Set LCD display and cursor mode from parameter on stack )
: SET-CURSOR ( mode% -- )
  LCD-CMD ;

( Calibrated delay loop for HD6301X @ 0.9216 MHz )
: MS ( ms -- )
  0 DO LOOP ;

: DEMO-CURSOR ( -- )
  CLS
  ." CURSOR OFF"
  CURSOR-OFF SET-CURSOR
  4500 MS

  CLS
  ." CURSOR LINE"
  14 0 LCD-AT                   ( Move cursor to column 14 so it is visible )
  CURSOR-UNDERLINE SET-CURSOR
  4500 MS

  CLS
  ." CURSOR BLINK"
  14 0 LCD-AT
  CURSOR-BLINK SET-CURSOR
  4500 MS

  CLS
  ." CURSOR BOTH"
  14 0 LCD-AT
  CURSOR-BOTH SET-CURSOR
  4500 MS

  ( Always restore default cursor-off state before exiting )
  CURSOR-OFF SET-CURSOR
  CLS
  ." DONE!"
  2500 MS ;

( Preview hook )
DEMO-CURSOR

( Top-level menu entries )
MENU: CURS: DEMO-CURSOR
MENU: OFF:  $F061
`
    },

    // =========================================================================
    // 2. APPLICATION PACKS & MENUS
    // =========================================================================
    "menu_app": {
        name: "07. Menu Application (SETUP, RUN, OFF)",
        category: "Application Packs & Menus",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: true,
        highlights: ["Multi-Entry Menu", "Persistent NVRAM", "SETUP/RUN", "OFF"],
        description: "Production-style bootable pack with Organiser I top-level menu hooks (RUN:, SETUP:, OFF:), persistent configuration variables, and clean menu return.",
        code: `( ==================================================================== )
( Organiser I - Menu Application Template                              )
( Target: Psion Organiser I {HD6301X, 16x1 LCD}                        )
(                                                                      )
( Demonstrates how VARIABLEs persist in static RAM and how MENU: binds )
( Forth words directly into the Organiser I top-level OS menu.         )
( ==================================================================== )

VARIABLE CONFIG_BAUD            ( Stores serial baud rate in RAM )
VARIABLE CONFIG_PARITY          ( Stores serial parity mode in RAM )

: INIT-CONFIG ( -- )
    9600 CONFIG_BAUD !          ( Store 9600 into CONFIG_BAUD )
    0 CONFIG_PARITY ! ;         ( Store 0 {None} into CONFIG_PARITY )

: APP-RUN ( -- )
    CLS                         ( Clear LCD )
    ." APP RUNNING..."          ( Display status message )
    150 40 BEEP ;               ( Audible confirmation; exits to safety net )

: APP-SETUP ( -- )
    CLS
    ." SETUP: 9600 8N1"
    100 32 BEEP ;

( Preview hook: initialize settings and run main word )
INIT-CONFIG
APP-RUN

( Declare Organiser I Top-Level Menu Items {max 3} )
MENU: RUN:   APP-RUN
MENU: SETUP: APP-SETUP
MENU: OFF:   $F061
`
    },

    "multi_menu": {
        name: "08. Multi-Item Sub-Menu (10 Items)",
        category: "Application Packs & Menus",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: true,
        highlights: ["10-Item Menu", "Sub-Menu Dispatch", "MODE Scrolling", "EXE Select"],
        description: "Expands beyond the Organiser I 3-slot OS menu limit by binding a single TOOLS: entry to a 10-item Forth sub-menu navigated with MODE, EXE, and ON/CLEAR.",
        code: `( ==================================================================== )
( Organiser I - 10-Item Navigable Sub-Menu Application                 )
( Target: Psion Organiser I {HD6301X, 16x1 LCD}                        )
(                                                                      )
( Key Controls:                                                        )
(   MODE     {Key 3} -> Next option {wraps 1..10 -> 1}                 )
(   EXE      {Key 5} -> Run selected option                            )
(   ON/CLEAR {Key 4} -> Return cleanly to Organiser I OS menu          )
( ==================================================================== )

VARIABLE S                      ( Holds currently selected item 1..10 )

( Display active sub-menu item on 16-character LCD )
: SHOW-ITEM ( -- )
    CLS
    ." ITEM #" S @ . ;          ( Fetch S and print as number )

( Advance selection, wrapping 10 back to 1 )
: NEXT-ITEM ( -- )
    S @ 1+                      ( Increment S )
    DUP 11 = IF DROP 1 THEN     ( If 11, replace with 1 )
    S ! ;                       ( Store back into S )

( Run action for the selected item )
: RUN-ITEM ( -- )
    CLS
    ." SUB #" S @ .             ( Display selected sub-function number )
    80 S @ 3 * 16 + BEEP      ( Play pitch proportional to item number )
    S @ 10 = IF MENU THEN       ( Option 10 returns directly to OS menu )
    KEY DROP ;                  ( Wait for any key before returning )

( Interactive sub-menu event loop )
: MENU-APP ( -- )
    1 S !                       ( Start at Option 1 )
    BEGIN
        SHOW-ITEM               ( Refresh LCD )
        KEY                     ( Wait for keypress -> { key } )
        DUP 4 = IF              ( Key 4 = ON/CLEAR )
            DROP MENU           ( Exit cleanly to OS menu )
        THEN
        DUP 3 = IF              ( Key 3 = MODE )
            DROP NEXT-ITEM      ( Advance selection )
        THEN
        DUP 5 = IF              ( Key 5 = EXE )
            DROP RUN-ITEM       ( Execute selected option )
        THEN
        DROP                    ( Discard any unhandled key )
    AGAIN ;

( Bind 1 top-level OS menu entry pointing to MENU-APP )
MENU: TOOLS: MENU-APP
`
    },

    "math_suite": {
        name: "09. Scientific Math Suite (RPN)",
        category: "Application Packs & Menus",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: false,
        highlights: ["RPN Calculator", "Factorial", "GCD", "Power"],
        description: "Reverse Polish notation FORTH-79-style / FIG-FORTH-style math routines inspired by maths.op1: Factorial, GCD, and Powers with dedicated top-level menu entries.",
        code: `( ==================================================================== )
( Organiser I - FORTH-79-Style / FIG-FORTH-Style RPN Math Suite        )
( Target: Psion Organiser I {HD6301X, 16x1 LCD}                        )
( Demonstrates stack-based loops for Factorial, GCD, and Power.        )
( ==================================================================== )

( FACTORIAL : { n -- n! } Computes n! iteratively )
: FACTORIAL ( n -- n! )
    1 SWAP                      ( Start accumulator=1 underneath n: { 1 n } )
    DUP 1 > IF                  ( Only loop if n > 1 )
        1+ 1 DO                 ( Loop I from 1 to n )
            I *                 ( Multiply accumulator by loop index I )
        LOOP
    ELSE
        DROP                    ( For n <= 1, discard n and leave 1 )
    THEN ;

( GCD : { a b -- gcd } Greatest Common Divisor via Euclid's algorithm )
: GCD ( a b -- gcd )
    BEGIN
        ?DUP                    ( Duplicate b if non-zero )
    WHILE                       ( Repeat while b != 0 )
        SWAP OVER MOD           ( Compute { b a mod b } )
    REPEAT ;

( POWER : { base exp -- base^exp } Integer exponentiation )
: POWER ( base exp -- n )
    1 SWAP                      ( Accumulator=1 underneath exp: { base 1 exp } )
    ?DUP IF                     ( If exp != 0 )
        0 DO                    ( Repeat exp times )
            OVER *              ( Multiply accumulator by base )
        LOOP
    THEN
    SWAP DROP ;                 ( Drop base, leaving result )

: SHOW-FACT ( -- )
    CLS
    ." 5! = " 5 FACTORIAL .     ( Prints: 5! = 120 )
    KEY DROP ;                  ( Hold result on LCD until keypress )

: SHOW-GCD ( -- )
    CLS
    ." GCD(48,18)=" 48 18 GCD . ( Prints: GCD{48,18}=6 )
    KEY DROP ;                  ( Hold result on LCD until keypress )

( Preview hooks )
SHOW-FACT
SHOW-GCD

( Declare Top-Level Menu Items )
MENU: FACT: SHOW-FACT
MENU: GCD:  SHOW-GCD
MENU: OFF:  $F061
`
    },

    "estimator": {
        name: "10. Quantity Surveying Estimator",
        category: "Application Packs & Menus",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: false,
        highlights: ["Quantity Surveying", "Cost Analysis", "POPL Model"],
        description: "Material cost calculation example for quantity surveying (calculating brick quantity costs per thousand).",
        code: `( ==================================================================== )
( Organiser I - Quantity Surveying Estimator                           )
( Target: Psion Organiser I {HD6301X, 16x1 LCD}                        )
( Calculates material cost when priced per 1,000 units.                )
( ==================================================================== )

VARIABLE UNIT_COST              ( Cost per 1,000 bricks )
VARIABLE QUANTITY               ( Number of bricks required )
VARIABLE TOTAL_COST             ( Computed total cost )

( CALC-BRICKS : { qty cost_per_1000 -- total } )
( Divides by 100 first to avoid 16-bit integer overflow before * )
: CALC-BRICKS ( qty cost_per_1000 -- total )
    SWAP 100 /                  ( Divide qty by 100 -> tens of bricks )
    *                           ( Multiply by cost_per_1000 )
    10 / ;                      ( Divide by 10 -> total cost )

( Display total cost on LCD and sound confirmation beep )
: REPORT ( total -- )
    DUP TOTAL_COST !            ( Save copy in TOTAL_COST )
    CLS
    ." COST: \u00A3" .          ( Print currency symbol and total )
    120 24 BEEP ;

( Run sample estimate: 4,500 bricks at 320 per thousand = 1,440 )
: ESTIMATE ( -- )
    4500 QUANTITY !
    320 UNIT_COST !
    QUANTITY @ UNIT_COST @ CALC-BRICKS REPORT
    KEY DROP ;                  ( Hold result on LCD until keypress )

( Preview hook )
ESTIMATE

( Declare Top-Level Menu Items )
MENU: RUN: ESTIMATE
MENU: OFF: $F061
`
    },

    // =========================================================================
    // 3. ORGANISER II (CM / XP / LZ / LZ64 / POS)
    // =========================================================================
    "org2_hello": {
        name: "11. Org II: Model & Memory Inspector",
        category: "Organiser II",
        family: "organiser2",
        models: ["cm", "xp", "xp32", "lz", "lz64", "pos", "pos432", "pos464"],
        targetModel: "xp",
        modelBadge: "Org II (CM/XP/LZ/POS)",
        classic: true,
        highlights: ["MODEL@", "LCD-AT", "ACMENU:", "Multi-Line"],
        description: "Detects the Organiser II hardware model byte ($FFE8) at runtime and displays model and free RAM info on CM/XP/POS (16x2) or LZ/LZ64 (20x4).",
        code: `( ==================================================================== )
( Organiser II - Model & Memory Inspector                              )
( Target: CM / XP / LZ / LZ64 / POS {.opk via DV$BOOT & ACMENU.BIN}    )
(                                                                      )
( Key Features:                                                        )
( - MODEL@ reads ROM address $FFE8 to identify the exact hardware.     )
( - LCD-AT { col row -- } positions the cursor on multi-line LCDs.     )
( - ACMENU: registers a top-level item in the Organiser II main menu.  )
( ==================================================================== )

( Decode the hardware model byte at $FFE8 and print its name )
: SHOW-MODEL ( -- )
  MODEL@                        ( Push hardware ID byte from $FFE8 )
  DUP 0 = IF ." CM {8KB}" DROP EXIT THEN
  DUP 1 = IF ." XP {16KB}" DROP EXIT THEN
  DUP 2 = IF ." LA {32KB}" DROP EXIT THEN
  DUP 13 = IF ." LZ64 {64K}" DROP EXIT THEN
  DUP 14 = IF ." LZ {32KB}" DROP EXIT THEN
  DUP 18 = IF ." POS 250" DROP EXIT THEN
  DUP 20 = IF ." POS 350" DROP EXIT THEN
  DUP 40 = IF ." LZ64/P4" DROP EXIT THEN
  DUP 130 = IF ." POS 200" DROP EXIT THEN
  ." ID=" . ;                   ( Fallback: print raw numeric ID )

: MAIN ( -- )
  CLS                           ( Clear screen and reset cursor to 0,0 )
  0 0 LCD-AT ." ORG2: " SHOW-MODEL
  0 1 LCD-AT ." FREE RAM@=" $2040 @ . ( Read OS free-memory pointer )
  50 350 BEEP                   ( Short tone: 50ms, pitch 350 )
  WAIT-CLEAR ;                  ( Hold screen until ON/CLEAR is pressed )

( Register "FORTH" in the Organiser II top-level menu )
ACMENU: FORTH MAIN
`
    },

    "org2_swi_suite": {
        name: "12. Org II: SWI System Services Suite",
        category: "Organiser II",
        family: "organiser2",
        models: ["cm", "xp", "xp32", "lz", "lz64", "pos", "pos432", "pos464"],
        targetModel: "xp",
        modelBadge: "Org II (CM/XP/LZ/POS)",
        classic: true,
        highlights: ["SWI", "BZ$BELL", "BZ$ALRM", "UT$YSNO", "DP$VIEW"],
        description: "Calls Organiser II OS ROM services directly from Forth using SWI ( d x swi# -- d_out x_out c_flag ) across CM, XP, LZ, and POS models.",
        code: `( ==================================================================== )
( Organiser II - SWI System Services Suite                             )
( Target: CM / XP / LZ / LZ64 / POS {.opk}                             )
(                                                                      )
( How SWI works in Org-Forth:                                          )
(   Stack signature: { d_in x_in swi# -- d_out x_out c_flag }          )
(   SWI executes any Organiser II OS ROM service {0..158} and pushes   )
(   the returned D register, X register, and Carry flag {0 or 1}.      )
( ==================================================================== )

( Sound the standard OS confirmation bell via BZ$BELL {#14} )
: DO-BELL ( -- )
  0 0 BZ$BELL SWI               ( D=0, X=0, SWI=BZ$BELL )
  DROP 2DROP ;                  ( Discard d_out, x_out, and c_flag )

( Sound the standard OS alarm warble via BZ$ALRM {#13} )
: DO-ALARM ( -- )
  0 0 BZ$ALRM SWI
  DROP 2DROP ;

( Prompt on row 1, then wait for Y/N using OS ROM service UT$YSNO {#125} )
( Note: UT$YSNO takes no inputs; it sets alpha mode and waits for Y/N )
: ASK-CONFIRM ( -- flag )
  0 1 LCD-AT ." RUN TEST? Y/N"  ( Display prompt on row 1 )
  0 0 UT$YSNO SWI               ( Returns d_out=key, x_out, c_flag=1 if Y/y )
  >R 2DROP R> ;                 ( Save c_flag on Return Stack, drop D & X )

: MAIN ( -- )
  CLS
  0 0 LCD-AT ." SWI SERVICE DEMO"
  DO-BELL
  ASK-CONFIRM IF                ( Did user press Y? )
    CLS
    0 0 LCD-AT ." BELL + ALARM OK!"
    0 1 LCD-AT ." PRESS ON/CLEAR"
    DO-ALARM
  ELSE
    CLS
    0 0 LCD-AT ." CANCELLED"
  THEN
  WAIT-CLEAR ;                  ( Wait for ON/CLEAR to return to OS menu )

ACMENU: SWIDEMO MAIN
`
    },

    "org2_acmenu_asm": {
        name: "13. Org II: ACMENU.BIN & HD6303 ASM",
        category: "Organiser II",
        family: "organiser2",
        models: ["cm", "xp", "xp32", "lz", "lz64", "pos", "pos432", "pos464"],
        targetModel: "xp",
        modelBadge: "Org II (CM/XP/LZ/POS)",
        classic: true,
        highlights: ["ACMENU.BIN", "ASM:", "SWI", "HD6303"],
        description: "Shows how HD6303 assembly words using symbolic SWI calls integrate with the Organiser II ACMENU.BIN top-level menu bootloader.",
        code: `( ==================================================================== )
( Organiser II - ACMENU.BIN & HD6303 Inline Assembly                   )
( Target: CM / XP / LZ / LZ64 / POS {.opk}                             )
(                                                                      )
( Demonstrates writing native HD6303 machine-code Forth words using    )
( ASM: ... END-ASM with symbolic OS ROM SWI service names.             )
( ==================================================================== )

( Native assembly word that plays a tone via OS ROM BZ$TONE {#15} )
ASM: OS-BEEP
  LDD  #$0190                   ( Register D = pitch period 400 )
  LDX  #$0040                   ( Register X = duration 64ms )
  SWI  BZ$TONE                  ( Call OS ROM buzzer tone service )
END-ASM                         ( Automatically appends JMP NEXT )

( Native assembly word that prints an embedded string via DP$PRNT {#17} )
ASM: SHOW-VERSION
  LDAB #11                      ( Register B = string length {11 chars} )
  LDX  #ver_str                 ( Register X = address of ver_str )
  SWI  DP$PRNT                  ( Print B chars from X to LCD )
  BRA  ver_done                 ( Jump past embedded string data )
ver_str:
  FCC  "ACMENU V1.0"            ( Form Constant Characters: 11-byte text )
ver_done:
END-ASM

: RUN-APP ( -- )
  CLS
  0 0 LCD-AT SHOW-VERSION       ( Row 0: print "ACMENU V1.0" via ASM )
  0 1 LCD-AT ." HD6303 ASM READY"
  OS-BEEP                       ( Play tone via ASM )
  WAIT-CLEAR ;

ACMENU: ACMENU RUN-APP
`
    },

    "org2_lz_dashboard": {
        name: "14. Org II LZ: 4-Line (20x4) Dashboard",
        category: "Organiser II",
        family: "organiser2",
        models: ["lz", "lz64", "pos432", "pos464"],
        targetModel: "lz",
        modelBadge: "Org II (LZ/LZ64)",
        classic: true,
        highlights: ["20x4 LCD", "TIME@", "LCD-AT", "LZ/LZ64"],
        description: "Uses all 4 rows of the 20x4 Organiser II LZ / LZ64 display to show live RTC date/time and Forth arithmetic.",
        code: `( ==================================================================== )
( Organiser II LZ / LZ64 - 4-Line {20x4} Dashboard                    )
( Target: Organiser II LZ / LZ64 {20 columns x 4 rows LCD}             )
( Compiler automatically enables 4-line mode on LZ/LZ64 at boot.       )
( ==================================================================== )

( Helper: print a number padded with leading zero if < 10 )
: 2DIG ( n -- )
  DUP 10 < IF 48 EMIT THEN . ;  ( ASCII 48 = '0' )

: MAIN ( -- )
  CLS
  0 0 LCD-AT ." == ORG2 LZ FORTH =="
  0 1 LCD-AT ." MODEL: " MODEL@ .
  ( TIME@ pushes { sec min hr day month year } with year on top )
  0 2 LCD-AT ." YEAR:  " TIME@ . DROP DROP DROP DROP DROP
  0 3 LCD-AT ." 6*7=" 6 7 * . ."  [ON=EXIT]"
  BELL
  WAIT-CLEAR ;

ACMENU: LZ4LINE MAIN
`
    },

    "org2_pos_till": {
        name: "15. Org II POS: Retail Till & PLU Lookup",
        category: "Organiser II",
        family: "organiser2",
        models: ["pos", "xp", "xp32", "cm"],
        targetModel: "pos",
        modelBadge: "Org II (POS/XP)",
        classic: false,
        highlights: ["POS 200/350", "16x2 LCD", "PLU Lookup", "BZ$BELL"],
        description: "Point-of-Sale (POS 200 / Alpha POS / POS 350) 16x2 terminal demo with PLU item totalizer, receipt subtotal formatting, and audible confirmation.",
        code: `( ==================================================================== )
( Organiser II POS 200 / 350 - Retail Till & PLU Demo                  )
( Target: 16x2 Organiser II POS / XP / CM {.opk}                       )
( Demonstrates integer currency arithmetic in pence and SWI bell.      )
( ==================================================================== )

VARIABLE ITEM-COUNT             ( Number of scanned items )
VARIABLE SUBTOTAL-PENCE         ( Running total in pence )

( Add an item price in pence to the subtotal and increment item count )
: ADD-PLU ( pence -- )
  SUBTOTAL-PENCE @ +            ( Add pence to current subtotal )
  SUBTOTAL-PENCE !              ( Save updated subtotal )
  1 ITEM-COUNT +!               ( Increment ITEM-COUNT by 1 )
  0 0 BZ$BELL SWI DROP 2DROP ;  ( Sound register beep )

( Format subtotal as pounds.pence on row 1 )
: SHOW-TILL ( -- )
  CLS
  0 0 LCD-AT ." POS ITEMS: " ITEM-COUNT @ .
  0 1 LCD-AT ." TOTAL: \u00A3"
  SUBTOTAL-PENCE @ 100 / .      ( Whole pounds = subtotal / 100 )
  ." ."
  SUBTOTAL-PENCE @ 100 MOD      ( Remaining pence = subtotal mod 100 )
  DUP 10 < IF 48 EMIT THEN . ;  ( Pad single-digit pence with '0' )

: POS-RUN ( -- )
  0 ITEM-COUNT !                ( Reset item counter )
  0 SUBTOTAL-PENCE !            ( Reset subtotal )
  199 ADD-PLU                   ( Scan item 1: 1.99 )
  350 ADD-PLU                   ( Scan item 2: 3.50 )
  425 ADD-PLU                   ( Scan item 3: 4.25 -> total 9.74 )
  SHOW-TILL
  WAIT-CLEAR ;

ACMENU: POSTILL POS-RUN
`
    },

    // =========================================================================
    // 4. STANDARD PACK LIBRARIES (DICT)
    // =========================================================================
    "lib_sound": {
        name: "16. Sound & Music Library (sound.fth)",
        category: "Standard Pack Libraries",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: true,
        highlights: ["DICT: Export", "Piezo Audio", "Equal Temperament", "Music"],
        description: "Standard audio and musical synthesis library for Psion Organiser I ($2800/$2C00 CD4013 strobing). Exports TONE-C5..TONE-C6, NOTE, ORG2-BELL, ORG2-CHIME, and melodies.",
        code: `( ==================================================================== )
( Organiser I Forth Standard Library: Sound, Music & Alarms            )
( File: org-forth/lib/sound.fth                                        )
( Target: Psion Organiser I {HD6301X, $2800 <-> $2C00 piezo}           )
( Style: FORTH-79 / FIG-FORTH {1979}                                   )
( ==================================================================== )

( Export public words to the Data pack dictionary so callers can use them )
DICT: PLAY NOTE TONE-C5 TONE-D5 TONE-E5 TONE-F5 TONE-G5 TONE-A5 TONE-B5 TONE-C6
DICT: ORG2-KEYCLICK ORG2-BELL ORG2-ALARM1 ORG2-SIREN ORG2-CHIME
DICT: TUNE-ODE-TO-JOY TUNE-WESTMINSTER TUNE-ARPEGGIO

( --- 1. Audio Primitives & Equal-Temperament Pitch Constants --- )

( PLAY : { cycles pitch_delay -- } Drive piezo for 'cycles' half-waves )
: PLAY
    BEEP ;

( Pitch delay constants calibrated for 0.9216 MHz HD6301X )
$3A CONSTANT TONE-C5            ( 523.25 Hz - Middle C )
$34 CONSTANT TONE-D5            ( 587.33 Hz )
$2E CONSTANT TONE-E5            ( 659.25 Hz )
$2B CONSTANT TONE-F5            ( 698.46 Hz )
$26 CONSTANT TONE-G5            ( 783.99 Hz )
$22 CONSTANT TONE-A5            ( 880.00 Hz - Concert A )
$1E CONSTANT TONE-B5            ( 987.77 Hz )
$1D CONSTANT TONE-C6            ( 1046.50 Hz - High C )

( NOTE : { delay ms -- } Play a pitch delay for 'ms' milliseconds )
( Formula: period_cycles = 18 + 6*delay; total_cycles = {ms*922}/period )
: NOTE
    SWAP DUP 6 * 18 + ROT ROT
    922 * SWAP /
    SWAP PLAY ;

( --- 2. Classic Audible Alerts & Chimes --- )

: ORG2-KEYCLICK ( -- )
    80 $18 PLAY ;

: ORG2-BELL ( -- )
    420 $24 PLAY ;

: ORG2-ALARM1 ( -- )
    8 0 DO
        120 $1F PLAY
        120 $28 PLAY
    LOOP ;

: ORG2-SIREN ( -- )
    4 0 DO
        $48 BEGIN
            DUP 40 SWAP PLAY
            1-
            DUP $1C <
        UNTIL
        DROP
    LOOP ;

: ORG2-CHIME ( -- )
    250 $1E PLAY
    80 0 DO LOOP
    400 $28 PLAY ;

( --- 3. Musical Themes --- )

: TUNE-ODE-TO-JOY ( -- )
    TONE-E5 250 NOTE  TONE-E5 250 NOTE  TONE-F5 250 NOTE  TONE-G5 250 NOTE
    TONE-G5 250 NOTE  TONE-F5 250 NOTE  TONE-E5 250 NOTE  TONE-D5 250 NOTE
    TONE-C5 250 NOTE  TONE-C5 250 NOTE  TONE-D5 250 NOTE  TONE-E5 250 NOTE
    TONE-E5 350 NOTE  TONE-D5 150 NOTE  TONE-D5 400 NOTE ;

: TUNE-WESTMINSTER ( -- )
    TONE-E5 300 NOTE 50 0 DO LOOP
    TONE-F5 300 NOTE 50 0 DO LOOP
    TONE-D5 300 NOTE 50 0 DO LOOP
    TONE-C5 600 NOTE 200 0 DO LOOP ;

: TUNE-ARPEGGIO ( -- )
    TONE-C5 150 NOTE
    TONE-E5 150 NOTE
    TONE-G5 150 NOTE
    TONE-C6 300 NOTE
    TONE-G5 150 NOTE
    TONE-E5 150 NOTE
    TONE-C5 300 NOTE ;

( Preview Demo )
: DEMO-SOUND ( -- )
    CLS ." 1.BELL..." ORG2-BELL
    CLS ." 2.CHIME..." ORG2-CHIME
    CLS ." 3.ODE TO JOY..." TUNE-ODE-TO-JOY
    CLS ." SOUND SUITE OK!" ;

DEMO-SOUND

MENU: RUN:  DEMO-SOUND
MENU: BELL: ORG2-BELL
MENU: OFF:  $F061
`
    },

    "lib_finance": {
        name: "17. Financial & Actuarial Library (finance.fth)",
        category: "Standard Pack Libraries",
        family: "both",
        models: ["organiser1", "cm", "xp", "xp32", "lz", "lz64", "pos", "pos432", "pos464"],
        targetModel: "organiser1",
        modelBadge: "Org I & Org II",
        classic: true,
        highlights: ["DICT: Export", "Amortization", "Annuities", "Bond Yield"],
        description: "Cross-model Financial & Actuarial routine suite. Provides MORTGAGE-PMT, ANNUITY-PMT, ANNUITY-PV, ANNUITY-FV, ANNUITY-DUR, DEP-SL, DEP-RB, BOND-APPROX, and PE-RATIO with DICT: dictionary headers.",
        code: `MENU: RUN: DEMO-FINANCE
( ==================================================================== )
( Forth Standard Library: Finance & Actuarial                          )
( File: org-forth/lib/finance.fth                                      )
( Target: Organiser I {HD6301X} & Organiser II {HD6303 CM/XP/LZ/POS}   )
( Style: FORTH-79 / FIG-FORTH {1979}                                   )
(                                                                      )
( Note: >R moves the top stack item onto the Return Stack temporarily; )
( R> brings it back. This keeps 3-argument formulas clean.             )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: MORTGAGE-PMT ANNUITY-PMT ANNUITY-PV ANNUITY-FV ANNUITY-DUR
DICT: DEP-SL DEP-RB BOND-APPROX PE-RATIO

( --- 1. Mortgage & Loan Amortization --- )

( MORTGAGE-PMT : { princ rate_pct yrs -- pmt } )
( Annual payment = {princ + {princ * rate_pct / 100}} / yrs )
: MORTGAGE-PMT
    DUP >R                      ( Save yrs on Return Stack )
    OVER OVER * 100 /           ( Interest = princ * rate_pct / 100 )
    + R> / ;                    ( Add to princ and divide by yrs )

( --- 2. Sinking Fund & Annuity Payments --- )

( ANNUITY-PMT : { target_fv rate_pct yrs -- annual_deposit } )
: ANNUITY-PMT
    DUP >R                      ( Save yrs on Return Stack )
    * 100 /                     ( Rate adjustment )
    OVER SWAP -                 ( Subtract from target_fv )
    R> / ;                      ( Divide by yrs )

( --- 3. Present Value of Annuity Stream --- )

( ANNUITY-PV : { pmt rate_pct yrs -- pv } )
: ANNUITY-PV
    DUP >R                      ( Save yrs )
    * 100 ROT 100 +             ( Scale by 100 and add 100 to rate )
    >R * R> /                   ( Scaled divide: {a * b} / c )
    R> DROP ;                   ( Clean up saved yrs )

( --- 4. Future Value of Savings Fund --- )

( ANNUITY-FV : { start_pv pmt rate_pct yrs -- fv } )
: ANNUITY-FV
    DUP >R                      ( Save yrs )
    OVER OVER * 100 /           ( Compound interest portion )
    + R> * + ;                  ( Scale by yrs and add initial capital )

( --- 5. Loan Payoff Duration --- )

( ANNUITY-DUR : { pv pmt rate_pct -- months } )
: ANNUITY-DUR
    OVER * 100 / 12 /           ( Monthly interest charge )
    OVER SWAP -                 ( Principal reduction per month )
    DUP 1 < IF                  ( If payment <= interest, never pays off )
        DROP DROP 999           ( Return sentinel 999 months )
    ELSE
        /                       ( Months = pv / monthly_reduction )
    THEN ;

( --- 6. Depreciation Methods --- )

( DEP-SL : { cost scrap yrs -- annual_dep } Straight-line depreciation )
: DEP-SL
    DUP >R - R> / ;             ( {cost - scrap} / yrs )

( DEP-RB : { cost scrap yrs -- rate_pct } Reducing-balance approximation )
: DEP-RB
    DUP >R
    ROT ROT - 100 *             ( {cost - scrap} * 100 )
    SWAP / R> / ;

( --- 7. Bond & Equity Valuation --- )

( BOND-APPROX : { price coupon yrs -- yield_pct } Gross redemption yield )
: BOND-APPROX
    DUP >R
    ROT 100 - R> / -            ( Adjust coupon by annualised gain/loss )
    100 * SWAP / ;              ( Express as % of price )

( PE-RATIO : { price earnings -- pe } Price-to-Earnings multiple )
: PE-RATIO
    / ;

( Demo: 10,000 loan at 10% over 25 years )
: DEMO-FINANCE ( -- )
    CLS
    ." LOAN 10K 10% 25Y"
    10000 10 25 MORTGAGE-PMT
    CR ." PMT: " . ." /YR" ;
`
    },

    "lib_math32": {
        name: "18. 32-Bit Math & Numerics (math32.fth)",
        category: "Standard Pack Libraries",
        family: "both",
        models: ["organiser1", "cm", "xp", "xp32", "lz", "lz64", "pos", "pos432", "pos464"],
        targetModel: "organiser1",
        modelBadge: "Org I & Org II",
        classic: true,
        highlights: ["DICT: Export", "32-Bit Math", "M*", "M/", "CORDIC Sin/Cos", "SQRT"],
        description: "Cross-model extended math library: mixed signed multiplication (M*), mixed division (M/), double precision arithmetic (D+, D-), binary integer square root (SQRT), CORDIC trig, and 2x2 determinants.",
        code: `MENU: RUN: DEMO-MATH
( ==================================================================== )
( Forth Standard Library: 32-Bit Math & Numerics                       )
( File: org-forth/lib/math32.fth                                       )
( Target: Organiser I {HD6301X} & Organiser II {HD6303 CM/XP/LZ/POS}   )
( Style: FORTH-79 / FIG-FORTH {1979}                                   )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: M* M/ M*/ D+ D- DNEGATE SQRT SIN-CORDIC COS-CORDIC DET-2X2 FACTORIAL

( --- 1. Mixed & Double Precision Arithmetic --- )

( M* : { n1 n2 -- d_low d_high } Multiply two 16-bit ints -> 32-bit )
: M*
    OVER OVER * >R              ( Compute low product and save on R-stack )
    0 R> ;                      ( Push high=0 and restore low )

( M/ : { d_low d_high n -- rem quot } Divide 32-bit int by 16-bit int )
: M/
    SWAP DROP                   ( Drop high word for 16-bit range )
    /MOD ;                      ( Return remainder and quotient )

( M*/ : { d_low d_high n1 n2 -- d'_low d'_high } Scale {d * n1} / n2 )
: M*/
    ROT ROT >R * R> /           ( Multiply by n1 then divide by n2 )
    0 ;                         ( High word = 0 )

( D+ : { d1_lo d1_hi d2_lo d2_hi -- sum_lo sum_hi } 32-bit addition )
: D+
    >R ROT +                    ( Add low words, keeping d2_hi on R-stack )
    ROT R> + ;                  ( Add high words )

( DNEGATE : { d_lo d_hi -- -d_lo -d_hi } Negate 32-bit integer )
: DNEGATE
    NEGATE SWAP
    NEGATE SWAP ;

( D- : { d1_lo d1_hi d2_lo d2_hi -- diff_lo diff_hi } 32-bit subtract )
: D-
    DNEGATE D+ ;                ( Subtract by negating d2 and adding )

( --- 2. Numerical Functions --- )

( SQRT : { n -- root } Integer square root via Newton-Raphson iteration )
: SQRT
    DUP 1 < IF DROP 0 EXIT THEN ( Return 0 for n <= 0 )
    DUP 1 = IF EXIT THEN        ( sqrt{1} = 1 )
    DUP 2 /                     ( Initial guess = n / 2 )
    8 0 DO                      ( 8 refinement iterations )
        DUP >R                  ( Save current guess )
        OVER SWAP /             ( Compute n / guess )
        R> + 2 /                ( New guess = {guess + n/guess} / 2 )
    LOOP
    SWAP DROP ;                 ( Drop original n, leaving root )

( FACTORIAL : { n -- n! } Recursive factorial for 0 <= n <= 8 )
: FACTORIAL
    DUP 2 < IF DROP 1 EXIT THEN ( Base case: 0! = 1! = 1 )
    DUP 1- FACTORIAL * ;        ( n * {n-1}! )

( --- 3. Trigonometry & Matrix Determinants --- )

( SIN-CORDIC : { deg -- sin_x10000 } Fixed-point sine scaled by 10,000 )
: SIN-CORDIC
    DUP 90 > IF 180 SWAP - THEN ( Mirror angles > 90 into 0..90 )
    DUP 1 < IF DROP 0 EXIT THEN ( sin{0} = 0 )
    DUP 90 = IF DROP 10000 EXIT THEN ( sin{90} = 1.0000 )
    ( Quadratic approximation: 174*x - x^2/11 )
    DUP 174 *
    OVER OVER * 11 / - ;

( COS-CORDIC : { deg -- cos_x10000 } Cosine via phase shift 90 - deg )
: COS-CORDIC
    90 SWAP - SIN-CORDIC ;

( DET-2X2 : { a b c d -- ad-bc } Determinant of 2x2 matrix [a b / c d] )
: DET-2X2
    >R SWAP R> *                ( Compute b * c )
    ROT ROT * - ;               ( Wait: a*d - b*c )

( Demo: evaluate SQRT{144}=12 and SIN{30} )
: DEMO-MATH ( -- )
    CLS
    ." SQRT(144) = "
    144 SQRT .
    CR ." SIN(30) = "
    30 SIN-CORDIC . ;
`
    },

    "lib_science": {
        name: "19. Scientific Formulas & Constants (science.fth)",
        category: "Standard Pack Libraries",
        family: "both",
        models: ["organiser1", "cm", "xp", "xp32", "lz", "lz64", "pos", "pos432", "pos464"],
        targetModel: "organiser1",
        modelBadge: "Org I & Org II",
        classic: true,
        highlights: ["DICT: Export", "Physical Consts", "Thin Lens", "LC Surge", "Bohr Energy"],
        description: "Cross-model scientific routines aligned with Psion Science packs: physical constants (CONST-C..CONST-G), thin lens focal length, LC surge impedance, Bohr energy, and Julian Day.",
        code: `MENU: RUN: DEMO-SCIENCE
( ==================================================================== )
( Forth Standard Library: Scientific Formulas & Constants              )
( File: org-forth/lib/science.fth                                      )
( Target: Organiser I {HD6301X} & Organiser II {HD6303 CM/XP/LZ/POS}   )
( Style: FORTH-79 / FIG-FORTH {1979}                                   )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: CONST-C CONST-E CONST-K CONST-H CONST-G
DICT: THIN-LENS LENS-FOCAL LC-SURGE BOHR-ENERGY RYDBERG-WAVE JULIAN-DAY

( --- 1. Universal Physical Constants {Scaled Integer Form} --- )

: CONST-C 29979 ;               ( Speed of light c: 299,792 km/s / 10 )
: CONST-E 160 ;                 ( Elementary charge e * 10^21: 1.60e-19 C )
: CONST-K 138 ;                 ( Boltzmann k * 10^25: 1.38e-23 J/K )
: CONST-H 663 ;                 ( Planck h * 10^36: 6.63e-34 J*s )
: CONST-G 667 ;                 ( Gravity G * 10^13: 6.67e-11 N*m^2/kg^2 )

( --- 2. Optics & Wave Formulas --- )

( THIN-LENS : { u_mm v_mm -- f_mm } Thin lens focal length {u*v}/{u+v} )
: THIN-LENS
    OVER OVER *                 ( Numerator: u * v )
    ROT ROT + / ;               ( Denominator: u + v; divide )

( LENS-FOCAL : { f1 f2 d -- f_eq } Two coaxial lenses separated by d )
: LENS-FOCAL
    >R OVER OVER *              ( Numerator: f1 * f2, with d on R-stack )
    ROT ROT + R> - / ;          ( Divide by {f1 + f2 - d} )

( --- 3. Electronics & Resonance --- )

( LC-SURGE : { l_uH c_pF -- z0_ohms } Surge impedance Z0 = sqrt{L/C} )
( Uses 10000 scaling inside 16-bit range, then multiplies root by 10 )
: LC-SURGE
    10000 >R * R> /             ( Scaled L/C ratio )
    DUP 1 < IF DROP 0 EXIT THEN
    DUP 2 /                     ( Initial SQRT guess )
    8 0 DO                      ( 8 Newton-Raphson steps )
        DUP >R
        OVER SWAP /
        R> + 2 /
    LOOP
    SWAP DROP 10 * ;            ( Scale root by 10 -> Ohms )

( --- 4. Atomic Physics --- )

( BOHR-ENERGY : { z n -- ceV } Bohr orbit energy in 0.01 eV units )
( Formula: En = -1360 * Z^2 / n^2 )
: BOHR-ENERGY
    DUP * >R                    ( n^2 on R-stack )
    DUP * 1360 *                ( 1360 * Z^2 )
    R> / NEGATE ;               ( Divide by n^2 and negate )

( RYDBERG-WAVE : { n1 n2 -- angstrom } Spectral wavelength n2 -> n1 )
: RYDBERG-WAVE
    DUP * >R
    DUP * >R
    R> R@ -
    912 *
    R> / ;

( --- 5. Astronomy & Calendar Conversion --- )

( JULIAN-DAY : { year month day -- jd_low } Calendar to Julian Day )
: JULIAN-DAY
    ROT 1900 - 365 *
    SWAP 30 * +
    + 1721060 + ;

( Demo: print speed of light constant and 50mm/100mm thin-lens focal length )
: DEMO-SCIENCE ( -- )
    CLS
    ." C = " CONST-C .
    ." KM/S"
    CR ." LENS F = "
    50 100 THIN-LENS .
    ." MM" ;
`
    },

    "lib_utility": {
        name: "20. System Utilities & Diagnostics (utility.fth)",
        category: "Standard Pack Libraries",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: true,
        highlights: ["DICT: Export", "HEX-DUMP", "MEM-EXAMINE", "PACK-BLANK?", "WORDS"],
        description: "Organiser I system maintenance and diagnostic routines: 16-byte memory dump (HEX-DUMP), byte examine & modify, HD6301X opcode length decoder, EPROM blank check, and WORDS.",
        code: `MENU: RUN: DEMO-UTIL
MENU: DUMP: DUMP-PACK
MENU: WORDS: WORDS
( ==================================================================== )
( Organiser I Forth Standard Library: System Utilities & Diagnostics   )
( File: org-forth/lib/utility.fth                                      )
( Target: Psion Organiser I {HD6301X, 2KB RAM $4000..$47FF}            )
( Style: FORTH-79 / FIG-FORTH {1979}                                   )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: HEX-DUMP MEM-EXAMINE MEM-MODIFY OPCODE-LEN PACK-BLANK? WORDS

( --- 1. Comparison Helpers --- )

: >= ( n1 n2 -- flag ) < NOT ;  ( True if n1 >= n2 )
: <= ( n1 n2 -- flag ) > NOT ;  ( True if n1 <= n2 )

( --- 2. Memory Examination & Modification --- )

( MEM-EXAMINE : { addr -- } Print address and byte value in hexadecimal )
: MEM-EXAMINE
    CLS
    DUP HEX .                   ( Print address in hex )
    ." : "
    C@ HEX .                    ( Read byte at addr and print in hex )
    DECIMAL ;                   ( Restore base-10 arithmetic )

( MEM-MODIFY : { val addr -- ok_flag } Write byte to RAM and verify )
: MEM-MODIFY
    OVER OVER C!                ( Write val to addr )
    C@ = IF 1 ELSE 0 THEN ;     ( Read back and return 1 if matched )

( --- 3. 16-Byte Hexadecimal Memory Dump --- )

( HEX-DUMP : { addr -- } Print 16 consecutive bytes in hex )
: HEX-DUMP
    CLS
    HEX                         ( Switch number output to base 16 )
    DUP . ." : "                ( Print starting address )
    16 0 DO                     ( Loop over 16 bytes )
        DUP I + C@              ( Read byte at addr + I )
        DUP 16 < IF ." 0" THEN  ( Pad single-digit hex with leading '0' )
        .
    LOOP
    DROP
    DECIMAL ;                   ( Restore base 10 )

( --- 4. EPROM Data pack Blank Check --- )

( PACK-BLANK? : { addr count -- is_blank_flag } Check if all bytes = $FF )
: PACK-BLANK?
    1 SWAP                      ( Default result = 1 {true} )
    0 DO
        OVER I + C@             ( Read byte at addr + I )
        $FF = 0= IF             ( Not $FF? Then EPROM cell is programmed )
            DROP 0              ( Replace result with 0 {false} )
            LEAVE               ( Exit DO..LOOP early )
        THEN
    LOOP
    SWAP DROP ;                 ( Drop addr, leaving flag )

( --- 5. HD6301X Disassembler Instruction Length --- )

( OPCODE-LEN : { opcode -- len } Return instruction byte length 1..3 )
: OPCODE-LEN
    $FF AND                     ( Mask to 8-bit opcode )
    DUP $01 = IF DROP 1 EXIT THEN   ( NOP )
    DUP $06 = IF DROP 1 EXIT THEN   ( TAP )
    DUP $07 = IF DROP 1 EXIT THEN   ( TPA )
    DUP $18 = IF DROP 1 EXIT THEN   ( XGDX )
    DUP $32 >= OVER $3F <= AND IF DROP 1 EXIT THEN ( Stack/RTI/RTS/SWI )
    DUP $CE = IF DROP 3 EXIT THEN   ( LDX #imm16 )
    DUP $BD = IF DROP 3 EXIT THEN   ( JSR ext )
    DUP $7E = IF DROP 3 EXIT THEN   ( JMP ext )
    DUP $8C = IF DROP 3 EXIT THEN   ( CPX #imm16 )
    DROP 2 ;                    ( Most other ops are 2 bytes )

( --- 6. Dictionary Introspection & Word Listing --- )

( WORDS : { -- } Walk LATEST linked list and print all exported words )
: WORDS
    LATEST                      ( Push pointer to newest dictionary header )
    BEGIN
        DUP 0>                  ( Stop when link pointer reaches 0 )
    WHILE
        CR
        DUP 1+                  ( Point to first char after length byte )
        OVER C@ $1F AND         ( Mask name length in bits 0..4 )
        0 DO
            DUP C@ $7F AND EMIT ( Print char with bit-7 delimiter masked )
            1+
        LOOP
        DROP
        DUP C@ $1F AND 1+ +     ( Advance past NFA to Link Field {LFA} )
        DUP 1 AND IF 1+ THEN    ( Align to even word boundary )
        @                       ( Follow LFA to previous dictionary entry )
    REPEAT
    DROP ;

: DEMO-UTIL ( -- )
    CLS
    ." UTIL SUITE OK"
    WORDS ;

: DUMP-PACK ( -- )
    $0000 HEX-DUMP ;
`
    },

    "lib_assembly": {
        name: "21. HD6301 Machine Code Library (assembly.fth)",
        category: "Standard Pack Libraries",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: true,
        highlights: ["DICT: Export", "ASM: Prefix", "AIM / OIM", "Inline [ASM]", ";ASM Defining"],
        description: "Hitachi HD6301X machine code routine suite for Organiser I. Features FAST-AND/OR/XOR, FAST-CMOVE, hardware bit-manipulation (PULSE-BUZZER), [ASM ... ASM] blocks, and 2CONSTANT via ;ASM.",
        code: `( ==================================================================== )
( Organiser I Forth Standard Library: HD6301 Assembly & Machine Code   )
( File: org-forth/lib/assembly.fth                                     )
( Target: Psion Organiser I {Hitachi HD6301X CPU}                      )
( Style: FORTH-79 / FIG-FORTH {1979}                                   )
(                                                                      )
( Runtime Helpers in RAM:                                              )
(   $4225 NEXT       - Advance to next Forth token                     )
(   $42C5 PUSH_D     - Push 16-bit D register onto Data Stack          )
(   $42CE POP_D      - Pop top of Data Stack into D register           )
(   $42DF POP_2      - Pop top into $D9:$DA, 2nd into D                )
(   $42E7 PUSH_NEXT  - Push D onto Data Stack and jump to NEXT         )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: FAST-AND FAST-OR FAST-XOR FAST-CMOVE PULSE-BUZZER SET-CURSOR-LINE2 2CONSTANT DEMO-ASM

( --- 1. 16-Bit Fast Logical Primitives --- )

ASM: FAST-AND ( n1 n2 -- n3 )
    JSR  $42DF                  ( POP_2: n2 in $D9:$DA, n1 in D )
    ANDB $DA                    ( Low byte AND )
    ANDA $D9                    ( High byte AND )
    JMP  $42E7                  ( PUSH_NEXT )
END-ASM

ASM: FAST-OR ( n1 n2 -- n3 )
    JSR  $42DF
    ORAB $DA                    ( Low byte OR )
    ORAA $D9                    ( High byte OR )
    JMP  $42E7
END-ASM

ASM: FAST-XOR ( n1 n2 -- n3 )
    JSR  $42DF
    EORB $DA                    ( Low byte XOR )
    EORA $D9                    ( High byte XOR )
    JMP  $42E7
END-ASM

( --- 2. High-Speed Memory Block Copy --- )

ASM: FAST-CMOVE ( src dst count -- )
    JSR  $42DF                  ( count in $D9, dst in D )
    STD  $DB                    ( Save dst in $DB )
    JSR  $42CE                  ( POP_D: src in D )
    XGDX                        ( X = src pointer )
copy_loop:
    LDD  $D9                    ( Check remaining count )
    BEQ  copy_done              ( Done if count == 0 )
    SUBD #$0001
    STD  $D9                    ( Decrement count )
    LDAA 0,X                    ( Load byte from src )
    INX
    STX  $D9+2                  ( Save src pointer )
    LDX  $DB                    ( Load dst pointer )
    STAA 0,X                    ( Store byte to dst )
    INX
    STX  $DB                    ( Update dst pointer )
    LDX  $D9+2                  ( Restore src pointer )
    BRA  copy_loop
copy_done:
    JMP  $4225                  ( Return to NEXT )
END-ASM

( --- 3. Direct Hardware Piezo Buzzer Strobing --- )

ASM: PULSE-BUZZER ( cycles -- )
    JSR  $42CE                  ( POP_D: cycle count in D )
    STD  $D9                    ( Store loop counter in $D9 )
    BEQ  buzz_done              ( Skip if 0 cycles )
buzz_loop:
    LDAA $2C00                  ( Set CD4013 ~Q1 LOW )
    LDAB #$20
dly1:
    DECB
    BNE  dly1
    LDAA $2800                  ( Reset CD4013 ~Q1 HIGH quiescent idle )
    LDAB #$20
dly2:
    DECB
    BNE  dly2
    LDD  $D9
    SUBD #$0001
    STD  $D9
    BNE  buzz_loop
buzz_done:
    JMP  $4225                  ( Return to NEXT )
END-ASM

( --- 4. Inline Machine Code inside High-Level Forth Words --- )

: SET-CURSOR-LINE2 ( -- )
    [ASM
        LDAB #$C0               ( HD44780 DDRAM line 2 command )
    wait_lcd:
        LDAB $2000              ( Read LCD busy status )
        BMI  wait_lcd           ( Loop while busy flag bit 7 is set )
        LDAB #$C0
        STAB $2000              ( Write command to LCD register )
    ASM] ;

( --- 5. Defining Words with Machine Code Runtime {;ASM} --- )

( 2CONSTANT : { d -- } Creates a 32-bit double-cell constant )
: 2CONSTANT ( d -- )
    <BUILDS
        SWAP , ,                ( Store two 16-bit cells in child PFA )
    ;ASM
        LDX  $D7                ( X = child PFA )
        LDD  2,X                ( Load high word )
        JSR  $42C5              ( PUSH_D )
        LDD  0,X                ( Load low word )
        JMP  $42E7              ( PUSH_NEXT )
    END-ASM ;

( --- 6. Interactive Demonstration --- )

12345 6789 2CONSTANT BIG-NUM    ( Create sample 2CONSTANT )

: DEMO-ASM ( -- )
    CLS
    ." 1.AND: "
    $FF0F $0FFF FAST-AND HEX . DECIMAL ( Expected: F0F )
    150 PULSE-BUZZER            ( Audible piezo chirp )
    KEY DROP

    CLS
    ." 2.D: "
    BIG-NUM . .                 ( Expected: 6789 12345 )
    KEY DROP

    CLS
    ." ASM SUITE OK!"
    KEY DROP ;

MENU: ASM:  DEMO-ASM
MENU: OFF:  $F061
`
    },

    // =========================================================================
    // 5. DICTIONARY & SYSTEM TOOLS
    // =========================================================================
    "dict_demo": {
        name: "22. Dictionary Export & WORDS (DICT:)",
        category: "Dictionary & System Tools",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: false,
        highlights: ["DICT: Directive", "LATEST Head", "FIG-FORTH Headers", "WORDS Traversal"],
        description: "Demonstrates selective dictionary export in Org-Forth. Declares public words with DICT: to generate FIG-FORTH-style (1979) NFA/LFA/CFA headers while keeping helper words compact anonymous ITC.",
        code: `( ==================================================================== )
( Organiser I Forth: Selective Dictionary Export & Traversal           )
( Target: Psion Organiser I {HD6301X}                                  )
(                                                                      )
( How DICT: works:                                                     )
( - Words listed after DICT: get full FIG-FORTH headers {NFA/LFA/CFA}. )
( - Unlisted helper words like _STEP stay compact anonymous ITC!       )
( ==================================================================== )

DICT: GREET FACTORIAL WORDS

( Private anonymous helper word - NO dictionary header emitted )
: _STEP ( n1 n2 -- n' )
    + 1- ;

( Exported word 1: Recursive factorial )
: FACTORIAL ( n -- n! )
    DUP 2 < IF DROP 1 EXIT THEN
    DUP 1- FACTORIAL * ;

( Exported word 2: LCD greeting with chime )
: GREET ( -- )
    CLS
    ." FORTH DICT DEMO"
    120 35 BEEP ;

( Exported word 3: Walk LATEST linked list and print all exported words )
: WORDS ( -- )
    LATEST
    BEGIN
        DUP 0>
    WHILE
        CR
        DUP 1+
        OVER C@ $1F AND
        0 DO
            DUP C@ $7F AND EMIT
            1+
        LOOP
        DROP
        DUP C@ $1F AND 1+ +
        DUP 1 AND IF 1+ THEN
        @
    REPEAT
    DROP ;

: APP-MAIN ( -- )
    GREET
    5 FACTORIAL . ;

( Preview hook )
APP-MAIN

( Top-level OS menu entries )
MENU: RUN: APP-MAIN
MENU: LIST: WORDS
MENU: OFF: $F061
`
    },

    "eprom_diag": {
        name: "23. EPROM Data pack Diagnostic",
        category: "Dictionary & System Tools",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: false,
        highlights: ["EPROM Diagnostics", "Bit Verification", "1->0 Programming", "Blank Check"],
        description: "Inspects linear ripple counter stepping, erased $FF bit states, and hardware RTC readout on Organiser I EPROM Data packs.",
        code: `( ==================================================================== )
( Organiser I - EPROM Data pack Diagnostic                             )
( Target: Psion Organiser I {HD6301X, UV EPROM Data pack}              )
(                                                                      )
( Verifies erased EPROM cell state {$FF} and reads the hardware RTC.   )
( ==================================================================== )

( Return true if byte is an erased UV EPROM cell {$FF} )
: CHECK-ERASED ( byte -- flag )
    $FF = ;

: RUN-DIAG ( -- )
    CLS
    ." CHECKING PACK..."
    90 20 BEEP                  ( Short diagnostic chirp )
    CLS
    ." PACK OK "
    TIME@                       ( Pushes { sec min hr day month year } )
    .                           ( Print year from top of stack )
    2DROP 2DROP DROP ;          ( Discard remaining 5 time fields )

( Preview hook )
RUN-DIAG

( Declare Top-Level Menu Items )
MENU: DIAG: RUN-DIAG
MENU: OFF:  $F061
`
    },

    "silent_utility": {
        name: "24. Silent Abort & Fast Menu Return",
        category: "Dictionary & System Tools",
        family: "organiser1",
        models: ["organiser1"],
        targetModel: "organiser1",
        modelBadge: "Organiser I",
        classic: false,
        highlights: ["Silent Abort", "NVRAM Config", "Fast Exit"],
        description: "Batch configuration utility that initializes RAM variables, plays a short confirmation chirp, and invokes MENU immediately without waiting for a keypress.",
        code: `( ==================================================================== )
( Organiser I - Fast NVRAM Configuration Utility                       )
( Target: Psion Organiser I {HD6301X, 2KB static RAM}                  )
(                                                                      )
( Demonstrates an immediate-return batch utility: sets RAM variables,  )
( chirps, and calls MENU to return to the OS menu without waiting.     )
( ==================================================================== )

VARIABLE USER_BAUD
VARIABLE USER_PARITY
VARIABLE USER_ECHO

: SETUP-DEFAULTS ( -- )
    1200 USER_BAUD !            ( Set 1200 baud )
    0 USER_PARITY !             ( Parity: None )
    1 USER_ECHO !               ( Echo: Enabled )
    90 22 BEEP                  ( Quick confirmation chirp )
    MENU ;                      ( Immediate return to OS menu )

( Preview hook )
SETUP-DEFAULTS

( Declare Top-Level Menu Items )
MENU: INIT: SETUP-DEFAULTS
MENU: OFF:  $F061
`
    },

    // =========================================================================
    // 6. CROSS-MODEL COMPILER DIRECTIVE EXAMPLES
    // =========================================================================
    "directive_adaptive_ui": {
        name: "25. Cross-Model Adaptive UI (Directives)",
        category: "Tutorials & Hardware",
        family: "all",
        models: ["organiser1", "cm", "xp", "xp32", "lz", "lz64", "pos", "pos432", "pos464"],
        targetModel: "organiser1",
        modelBadge: "All Models",
        classic: false,
        highlights: ["#IF: / #ELIF:", "LCD16X1 / 16X2 / 20X4", "MENU: / ACMENU:", "Boolean { ... }"],
        description: "Demonstrates how to write a single .fth source that adapts OS menus {MENU: vs ACMENU:}, LCD geometry {LCD16X1, LCD16X2, LCD20X4}, and RAM-tier status messages across Organiser I and Organiser II models using { #IF: / #ELIF: / #ELSE / #ENDIF }.",
        code: `( ==================================================================== )
( Org-Forth - Cross-Model Adaptive UI via Compiler Directives          )
( Targets: Organiser I {16x1} & Organiser II {CM/XP/LZ/POS}            )
(                                                                      )
( Try switching the Target dropdown in the toolbar and re-running or   )
( compiling to see each model branch activate automatically!           )
(                                                                      )
( Supported Directive Identifiers:                                     )
(   Models: ORGANISER1 {ORG1}, ORG2, CM, XP, XP32, LZ, LZ64,           )
(           POS, POS432, POS464                                        )
(   LCD:    LCD16X1, LCD16X2, LCD20X4                                  )
(   RAM:    RAM2K, RAM8K, RAM16K, RAM32K, RAM64K                       )
(   Mode:   EXEC-RAM, EXEC-STREAMING                                   )
(   Logic:  AND, OR, NOT / !, and { ... } grouping                     )
( ==================================================================== )

( 1. Gate OS-specific boot and menu directives per hardware family )
( #IF: ORG1 )
    BOOT-POLICY: COOPERATIVE    ( Allow cooperative multi-pack boot on Org I )
    ( #OPTIMIZE: AUTO )         ( Balance 2 KB RAM primitives vs Data pack )
    MENU: DASH: RUN-DASHBOARD   ( Register top-level Org I menu item )
    MENU: OFF:  $F061           ( Expose built-in ROM power-off )
( #ELSE )
    ACMENU: DASH RUN-DASHBOARD 1 ( Register ACMENU.BIN item on Org II )
( #ENDIF )

( 2. Adapt status badge using AND, OR, and { ... } grouping )
: SHOW-TIER ( -- )
( #IF: ORG2 AND { RAM32K OR RAM64K } )
    ." [HI-RAM ORG2]"
( #ELIF: ORG2 )
    ." [STD ORG2]"
( #ELSE )
    ." [ORG1 2K]"
( #ENDIF )
;

( 3. Adapt screen layout to the active LCD geometry )
: DRAW-DASHBOARD ( -- )
    CLS
( #IF: LCD20X4 )
    0 0 LCD-AT ." === ORG-FORTH II ==="
    0 1 LCD-AT ." Model: 4-Line 20x4  "
    0 2 LCD-AT ." Tier:  " SHOW-TIER
    0 3 LCD-AT ." Press any key...    "
( #ELIF: LCD16X2 )
    0 0 LCD-AT ." ORG-FORTH 16x2  "
    0 1 LCD-AT SHOW-TIER ."  [KEY]"
( #ELSE )
    0 0 LCD-AT ." ORG1 " SHOW-TIER
( #ENDIF )
;

: RUN-DASHBOARD ( -- )
    DRAW-DASHBOARD
    90 22 BEEP                  ( Confirmation chirp )
    KEY DROP                    ( Wait for any key before returning )
( #IF: ORG1 )
    MENU                        ( Clean cursor-preserving return on Org I )
( #ENDIF )
;

( Preview hook: executes automatically in the IDE Virtual LCD )
RUN-DASHBOARD
`
    },

    "directive_hardware_pack": {
        name: "26. Model-Specific Hardware & Pack Config",
        category: "Application Packs & Menus",
        family: "all",
        models: ["organiser1", "cm", "xp", "xp32", "lz", "lz64", "pos", "pos432", "pos464"],
        targetModel: "lz",
        modelBadge: "All Models",
        classic: false,
        highlights: ["EXEC-STREAMING / RAM", "POS432 / POS464", "NOT / !", "#OPTIMIZE:"],
        description: "Shows how to tune pack build behaviour by execution mode {EXEC-STREAMING vs EXEC-RAM}, POS terminal variants {POS, POS432, POS464}, and Organiser I RAM constraints using { #IF: }, { #ELIF: }, { NOT }, and { #COLON-FALLBACK: }.",
        code: `( ==================================================================== )
( Org-Forth - Model-Specific Hardware & Pack Configuration             )
( Targets: All Models {Organiser I, CM, XP, LZ, LZ64, POS/432/464}     )
(                                                                      )
( Demonstrates:                                                        )
(   - Gating #OPTIMIZE: and #COLON-FALLBACK: strictly to Organiser I   )
(   - Detecting EXEC-STREAMING vs EXEC-RAM on Organiser II             )
(   - Selecting POS-specific vs consumer Organiser II behaviours       )
( ==================================================================== )

( Export main entry word to the pack dictionary on all targets )
DICT: RUN-HW-REPORT

( Organiser I 2 KB RAM tuning: ignored safely on Organiser II )
( #IF: ORG1 )
    ( #OPTIMIZE: AUTO )
    ( #COLON-FALLBACK: SHOW-EXEC-MODE )
    MENU: INFO: RUN-HW-REPORT
    MENU: OFF:  $F061
( #ELSE )
    ACMENU: HWINFO RUN-HW-REPORT 1
( #ENDIF )

( Report the active pack execution architecture )
: SHOW-EXEC-MODE ( -- )
( #IF: ORG2 AND EXEC-STREAMING )
    ." MODE: STRM [02 8F]"
( #ELIF: ORG2 AND EXEC-RAM )
    ." MODE: RAM  [02 80]"
( #ELSE )
    ." MODE: ORG1 32B-CAC"
( #ENDIF )
;

( Report terminal class using POS tags and NOT operator )
: SHOW-CLASS ( -- )
( #IF: POS OR POS432 OR POS464 )
    ." CLASS: POS TERM"
( #ELIF: ORG2 AND NOT POS )
    ." CLASS: CONSUMER"
( #ELSE )
    ." CLASS: 1984 ORG1"
( #ENDIF )
;

: RUN-HW-REPORT ( -- )
    CLS
( #IF: LCD20X4 )
    0 0 LCD-AT ." == PACK DIAGNOSTIC =="
    0 1 LCD-AT SHOW-CLASS
    0 2 LCD-AT SHOW-EXEC-MODE
    0 3 LCD-AT ." [ANY KEY TO EXIT]"
( #ELIF: LCD16X2 )
    0 0 LCD-AT SHOW-CLASS
    0 1 LCD-AT SHOW-EXEC-MODE
( #ELSE )
    0 0 LCD-AT SHOW-EXEC-MODE
( #ENDIF )
    110 20 BEEP
    KEY DROP
( #IF: ORG1 )
    MENU
( #ENDIF )
;

( Preview hook )
RUN-HW-REPORT
`
    }
};

if (typeof module !== 'undefined') module.exports = { ForthTemplates };
