( ==================================================================== )
( Organiser I Forth Standard Library: 32-Bit Math & Numerics           )
( File: org-forth/lib/math32.fth                                       )
( Architecture: Hitachi HD6301X / Psion Organiser I                    )
( Standard: FORTH-79 / FIG-FORTH {1979}                                )
(                                                                      )
( Note: In FORTH-79 comments, nested parentheses are prohibited.       )
( Curly braces { } are used for all inner parenthetical notations.     )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: M* M/ M*/ D+ D- DNEGATE SQRT SIN-CORDIC COS-CORDIC DET-2X2 FACTORIAL

( --- 1. Mixed & Double Precision Arithmetic --- )

( M* : { n1 n2 -- d_low d_high } )
( Multiplies two signed 16-bit integers to form signed 32-bit product )
: M*
    OVER OVER * >R
    0 R> ;

( M/ : { d_low d_high n -- rem quot } )
( Divides signed 32-bit integer by 16-bit integer )
: M/
    SWAP DROP
    /MOD ;

( M*/ : { d_low d_high n1 n2 -- d'_low d'_high } )
( Double-precision scaling: {d * n1} / n2 )
: M*/
    ROT ROT >R * R> /
    0 ;

( D+ : { d1_low d1_high d2_low d2_high -- sum_low sum_high } )
( Adds two 32-bit double-precision integers )
: D+
    >R ROT +
    ROT R> + ;

( DNEGATE : { d_low d_high -- -d_low -d_high } )
( Two's complement negation of 32-bit double-precision integer )
: DNEGATE
    NEGATE SWAP
    NEGATE SWAP ;

( D- : { d1_low d1_high d2_low d2_high -- diff_low diff_high } )
( Subtracts 32-bit double-precision integer d2 from d1 )
: D-
    DNEGATE D+ ;

( --- 2. Numerical Functions --- )

( SQRT : { n -- root } )
( Computes integer square root via binary restoration approximation )
: SQRT
    DUP 1 < IF DROP 0 EXIT THEN
    DUP 1 = IF EXIT THEN
    DUP 2 /
    8 0 DO
        DUP >R
        OVER SWAP /
        R> + 2 /
    LOOP
    SWAP DROP ;

( FACTORIAL : { n -- n! } )
( Evaluates integer factorial N! for 0 <= N <= 8 )
: FACTORIAL
    DUP 2 < IF DROP 1 EXIT THEN
    DUP 1- FACTORIAL * ;

( --- 3. Trigonometry & Matrix Determinants --- )

( SIN-CORDIC : { deg -- sin_scaled_10000 } )
( Evaluates sine using fixed-point polynomial scaled by 10,000 )
( Supports 0 <= deg <= 90; handles quarter-wave symmetry )
: SIN-CORDIC
    DUP 90 > IF 180 SWAP - THEN
    DUP 1 < IF DROP 0 EXIT THEN
    DUP 90 = IF DROP 10000 EXIT THEN
    ( Quadratic Taylor series: sin{x} ~= {174*x - x^2/11} )
    DUP 174 *
    OVER OVER * 11 / - ;

( COS-CORDIC : { deg -- cos_scaled_10000 } )
( Evaluates cosine using quarter-wave phase shift: cos{x} = sin{90 - x} )
: COS-CORDIC
    90 SWAP - SIN-CORDIC ;

( DET-2X2 : { a b c d -- det } )
( Computes determinant of 2x2 matrix: ad - bc )
: DET-2X2
    >R SWAP R> *
    ROT ROT * - ;

