( ==================================================================== )
( Organiser I Forth Standard Library: System Utilities & Diagnostics   )
( File: org-forth/lib/utility.fth                                      )
( Architecture: Hitachi HD6301X / Psion Organiser I                    )
( Standard: FORTH-79 / FIG-FORTH {1979}                                )
(                                                                      )
( Note: In FORTH-79 comments, nested parentheses are prohibited.       )
( Curly braces { } are used for all inner parenthetical notations.     )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: HEX-DUMP MEM-EXAMINE MEM-MODIFY OPCODE-LEN PACK-BLANK? WORDS

( --- 1. Memory Examination & Modification --- )

( MEM-EXAMINE : { addr -- } )
( Reads single byte from memory or Data pack and prints in hexadecimal )
: MEM-EXAMINE
    CLS
    DUP HEX .
    ." : "
    C@ HEX .
    DECIMAL ;

( MEM-MODIFY : { val addr -- ok_flag } )
( Writes single byte to RAM {$4000..$47FF} with immediate read-back verification )
: MEM-MODIFY
    OVER OVER C!
    C@ = IF 1 ELSE 0 THEN ;

( --- 2. 16-Byte Hexadecimal Memory Dump --- )

( HEX-DUMP : { addr -- } )
( Displays 16 consecutive memory bytes in formatted hexadecimal on LCD )
: HEX-DUMP
    CLS
    HEX
    DUP . ." : "
    16 0 DO
        DUP I + C@
        DUP 16 < IF ." 0" THEN
        .
    LOOP
    DROP
    DECIMAL ;

( --- 3. EPROM Data pack Blank Check --- )

( PACK-BLANK? : { addr count -- is_blank_flag } )
( Verifies that EPROM region contains exclusively unprogrammed $FF bytes )
: PACK-BLANK?
    1 SWAP
    0 DO
        OVER I + C@
        $FF = 0= IF
            DROP 0
            LEAVE
        THEN
    LOOP
    SWAP DROP ;

( --- 4. HD6301X Disassembler Instruction Length --- )

( OPCODE-LEN : { opcode -- len } )
( Decodes Hitachi HD6301X opcode byte and returns instruction byte length )
: OPCODE-LEN
    $FF AND
    ( Inherent instructions: 1 byte )
    DUP $01 = IF DROP 1 EXIT THEN
    DUP $06 = IF DROP 1 EXIT THEN
    DUP $07 = IF DROP 1 EXIT THEN
    DUP $18 = IF DROP 1 EXIT THEN
    DUP $32 >= OVER $3F <= AND IF DROP 1 EXIT THEN
    ( Immediate 16-bit or Extended: 3 bytes )
    DUP $CE = IF DROP 3 EXIT THEN
    DUP $BD = IF DROP 3 EXIT THEN
    DUP $7E = IF DROP 3 EXIT THEN
    DUP $8C = IF DROP 3 EXIT THEN
    ( Default standard instruction: 2 bytes )
    DROP 2 ;

( --- 5. Dictionary Introspection & Word Listing --- )

( WORDS : { -- } )
( Traverses the Data pack dictionary starting from LATEST pointer )
( Reads each Name Field Address {NFA}, extracts the name, and prints )
: WORDS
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

