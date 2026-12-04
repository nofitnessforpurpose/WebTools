( ==================================================================== )
( Organiser I Forth Standard Library: HD6301 Assembly & Machine Code   )
( File: org-forth/lib/assembly.fth                                     )
( Architecture: Hitachi HD6301X / Psion Organiser I                    )
( Standard: FORTH-79 / FIG-FORTH {1979}                                )
(                                                                      )
( Note: In FORTH-79 comments, nested parentheses are prohibited.       )
( Curly braces { } are used for all inner parenthetical notations.     )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: FAST-AND FAST-OR FAST-XOR FAST-CMOVE PULSE-BUZZER SET-CURSOR-LINE2 2CONSTANT DEMO-ASM

( --- 1. 16-Bit Fast Logical & Math Primitives {Standard Motorola Style} --- )

( FAST-AND : { n1 n2 -- n3 } )
( Bitwise logical AND of two 16-bit integers at native CPU speed )
ASM: FAST-AND ( n1 n2 -- n3 )
    JSR  $42DF         ( POP_2 : { pops n2 into $D9, n1 into reg D } )
    ANDB $DA           ( Low byte AND with $D9+1 )
    ANDA $D9           ( High byte AND with $D9 )
    JMP  $42E7         ( PUSH_NEXT : { push result in D and resume NEXT } )
END-ASM

( FAST-OR : { n1 n2 -- n3 } )
( Bitwise logical OR of two 16-bit integers at native CPU speed )
ASM: FAST-OR ( n1 n2 -- n3 )
    JSR  $42DF         ( POP_2 : { pops n2 into $D9, n1 into reg D } )
    ORAB $DA           ( Low byte OR with $D9+1 )
    ORAA $D9           ( High byte OR with $D9 )
    JMP  $42E7         ( PUSH_NEXT : { push result in D and resume NEXT } )
END-ASM

( FAST-XOR : { n1 n2 -- n3 } )
( Bitwise logical exclusive-OR of two 16-bit integers at native CPU speed )
ASM: FAST-XOR ( n1 n2 -- n3 )
    JSR  $42DF         ( POP_2 : { pops n2 into $D9, n1 into reg D } )
    EORB $DA           ( Low byte XOR with $D9+1 )
    EORA $D9           ( High byte XOR with $D9 )
    JMP  $42E7         ( PUSH_NEXT : { push result in D and resume NEXT } )
END-ASM

( --- 2. High-Speed Memory Block Copy --- )

( FAST-CMOVE : { src dst count -- } )
( Fast indexed memory block transfer in RAM using HD6301 index register )
ASM: FAST-CMOVE ( src dst count -- )
    JSR  $42DF         ( POP_2 : { count in $D9, dst in reg D } )
    STD  $DB           ( Save dst in zero-page $DB )
    JSR  $42CE         ( POP_D : { src in reg D } )
    XGDX               ( X = src pointer )
copy_loop:
    LDD  $D9           ( Check remaining count )
    BEQ  copy_done
    SUBD #$0001
    STD  $D9           ( Decrement count )
    LDAA 0,X           ( Load byte from src )
    INX
    STX  $D9+2         ( Temporarily hold src pointer )
    LDX  $DB           ( Load dst pointer )
    STAA 0,X           ( Store byte to dst )
    INX
    STX  $DB           ( Update dst pointer )
    LDX  $D9+2         ( Restore src pointer )
    BRA  copy_loop
copy_done:
    JMP  $4225         ( Return to Forth inner interpreter NEXT )
END-ASM

( --- 3. Direct Hardware I/O & Bit-Manipulation --- )

( PULSE-BUZZER : { cycles -- } )
( Strobes $2C00 then $2800 to drive the Organiser I CD4013 piezo buzzer, )
( ending on $2800 so Port 5 Bit 1 returns to quiescent idle state. )
ASM: PULSE-BUZZER ( cycles -- )
    JSR  $42CE         ( POP_D : { cycle count in reg D } )
    STD  $D9           ( Store loop counter in zero-page $D9 )
    BEQ  buzz_done
buzz_loop:
    LDAA $2C00         ( Set CD4013 ~Q1 LOW )
    LDAB #$20
dly1:
    DECB
    BNE  dly1
    LDAA $2800         ( Reset CD4013 ~Q1 HIGH quiescent idle )
    LDAB #$20
dly2:
    DECB
    BNE  dly2
    LDD  $D9
    SUBD #$0001
    STD  $D9
    BNE  buzz_loop
buzz_done:
    JMP  $4225         ( Return to Forth inner interpreter NEXT )
END-ASM

( --- 4. Inline Machine Code Escapes inside High-Level Forth Words --- )

( SET-CURSOR-LINE2 : { -- } )
( Polls Hitachi HD44780 LCD busy flag and sets cursor to line 2 )
: SET-CURSOR-LINE2
    [ASM
        LDAB #$C0          ( HD44780 command : { set DDRAM address to line 2 } )
    wait_lcd:
        LDAB $2000         ( Read LCD status register )
        BMI  wait_lcd      ( Loop while busy flag bit 7 is set )
        LDAB #$C0
        STAB $2000         ( Output command to LCD instruction register )
    ASM] ;

( --- 5. Defining Words with Machine Code Actions {;ASM} --- )

( 2CONSTANT : { d -- } )
( Defining word creating double-cell constant with native machine runtime )
: 2CONSTANT ( d -- )
    <BUILDS
        SWAP , ,       ( Compile 32-bit double integer into child PFA )
    ;ASM
        LDX  $D7       ( Access child PFA from DSP )
        LDD  2,X       ( Load high word )
        JSR  $42C5     ( PUSH_D : { push high word to data stack } )
        LDD  0,X       ( Load low word )
        JMP  $42E7     ( PUSH_NEXT : { push low word and resume NEXT } )
    END-ASM ;

( --- 6. Interactive Demonstration & Menu Integration --- )

( Instantiate sample 32-bit constant using 2CONSTANT )
12345 6789 2CONSTANT BIG-NUM

: DEMO-ASM ( -- )
    ( --- 1. Test FAST-AND: $FF0F AND $0FFF => $0F0F --- )
    CLS
    ." 1.AND: "
    $FF0F $0FFF FAST-AND HEX . DECIMAL
    150 PULSE-BUZZER
    KEY DROP

    ( --- 2. Test 2CONSTANT: should display 6789 12345 --- )
    CLS
    ." 2.D: "
    BIG-NUM . .
    KEY DROP

    ( --- 3. Completion confirmation --- )
    CLS
    ." ASM SUITE OK!"
    KEY DROP
;

( Top-level menu bindings )
MENU: ASM:  DEMO-ASM
MENU: OFF:  $F061

