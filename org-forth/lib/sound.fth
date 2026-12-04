( ==================================================================== )
( Organiser I Forth Standard Library: Sound, Music & Alarms            )
( File: org-forth/lib/sound.fth                                        )
( Architecture: Hitachi HD6301X / Psion Organiser I                    )
( Standard: FORTH-79 / FIG-FORTH {1979}                                )
( Hardware: CD4013 dual D-flip-flop via alternating $2800 <-> $2C00    )
(                                                                      )
( Note: In FORTH-79 comments, nested parentheses are prohibited.       )
( Curly braces { } are used for all inner parenthetical notations.     )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: PLAY NOTE TONE-C5 TONE-D5 TONE-E5 TONE-F5 TONE-G5 TONE-A5 TONE-B5 TONE-C6
DICT: ORG2-KEYCLICK ORG2-BELL ORG2-ALARM1 ORG2-SIREN ORG2-CHIME
DICT: TUNE-ODE-TO-JOY TUNE-WESTMINSTER TUNE-ARPEGGIO

( --- 1. Audio Primitives & Equal-Temperament Pitch Constants --- )

( PLAY : { cycles pitch_delay -- } )
( Drives piezo sounder with total cycles and half-period delay count )
: PLAY
    BEEP ;

( Equal-temperament pitch delay constants for 921.6 kHz 6303 bus: )
( Evaluated as: delay = {921600 / {2 * freq_Hz} - 18} / 6 )
$3A CONSTANT TONE-C5    ( 523.25 Hz - Middle C )
$34 CONSTANT TONE-D5    ( 587.33 Hz )
$2E CONSTANT TONE-E5    ( 659.25 Hz )
$2B CONSTANT TONE-F5    ( 698.46 Hz )
$26 CONSTANT TONE-G5    ( 783.99 Hz )
$22 CONSTANT TONE-A5    ( 880.00 Hz - Concert A )
$1E CONSTANT TONE-B5    ( 987.77 Hz )
$1D CONSTANT TONE-C6    ( 1046.50 Hz - High C )

( NOTE : { delay ms -- } )
( Plays musical pitch delay for specified duration in milliseconds )
( Formula: period_cycles = 18 + 6*delay. total_cycles = {ms * 922} / period )
: NOTE
    SWAP DUP 6 * 18 + ROT ROT
    922 * SWAP /
    SWAP PLAY ;

( --- 2. Organiser II Classic Audible Alerts & Chimes --- )

( ORG2-KEYCLICK : { -- } )
( Ultra-short high frequency click for keypress audio feedback )
: ORG2-KEYCLICK
    80 $18 PLAY ;

( ORG2-BELL : { -- } )
( Standard Organiser II alert bell at ~2.8 kHz resonant cavity peak )
: ORG2-BELL
    420 $24 PLAY ;

( ORG2-ALARM1 : { -- } )
( Rapid alternating two-tone warble alarm )
: ORG2-ALARM1
    8 0 DO
        120 $1F PLAY
        120 $28 PLAY
    LOOP ;

( ORG2-SIREN : { -- } )
( Rising swept-frequency emergency siren alarm )
: ORG2-SIREN
    4 0 DO
        $48 BEGIN
            DUP 40 SWAP PLAY
            1-
            DUP $1C <
        UNTIL
        DROP
    LOOP ;

( ORG2-CHIME : { -- } )
( High-low two-tone hourly clock chime )
: ORG2-CHIME
    250 $1E PLAY
    80 0 DO LOOP
    400 $28 PLAY ;

( --- 3. Musical Themes --- )

( TUNE-ODE-TO-JOY : { -- } )
( Beethoven 9th Symphony 'Ode to Joy' melody )
: TUNE-ODE-TO-JOY
    TONE-E5 250 NOTE  TONE-E5 250 NOTE  TONE-F5 250 NOTE  TONE-G5 250 NOTE
    TONE-G5 250 NOTE  TONE-F5 250 NOTE  TONE-E5 250 NOTE  TONE-D5 250 NOTE
    TONE-C5 250 NOTE  TONE-C5 250 NOTE  TONE-D5 250 NOTE  TONE-E5 250 NOTE
    TONE-E5 350 NOTE  TONE-D5 150 NOTE  TONE-D5 400 NOTE ;

( TUNE-WESTMINSTER : { -- } )
( Traditional 4-note Westminster clock tower chime )
: TUNE-WESTMINSTER
    TONE-E5 300 NOTE 50 0 DO LOOP
    TONE-F5 300 NOTE 50 0 DO LOOP
    TONE-D5 300 NOTE 50 0 DO LOOP
    TONE-C5 600 NOTE 200 0 DO LOOP ;

( TUNE-ARPEGGIO : { -- } )
( Rising and falling C-major triad arpeggio )
: TUNE-ARPEGGIO
    TONE-C5 150 NOTE
    TONE-E5 150 NOTE
    TONE-G5 150 NOTE
    TONE-C6 300 NOTE
    TONE-G5 150 NOTE
    TONE-E5 150 NOTE
    TONE-C5 300 NOTE ;

