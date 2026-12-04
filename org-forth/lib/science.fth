( ==================================================================== )
( Organiser I Forth Standard Library: Scientific Formulas & Constants  )
( File: org-forth/lib/science.fth                                      )
( Architecture: Hitachi HD6301X / Psion Organiser I                    )
( Standard: FORTH-79 / FIG-FORTH {1979}                                )
(                                                                      )
( Note: In FORTH-79 comments, nested parentheses are prohibited.       )
( Curly braces { } are used for all inner parenthetical notations.     )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: CONST-C CONST-E CONST-K CONST-H CONST-G
DICT: THIN-LENS LENS-FOCAL LC-SURGE BOHR-ENERGY RYDBERG-WAVE JULIAN-DAY

( --- 1. Universal Physical Constants {Scaled Integer Form} --- )

( CONST-C : { -- c_km_s } )
( Speed of light in vacuum in kilometers per second: 299,792 km/s )
: CONST-C
    29979 ;

( CONST-E : { -- e_x10_19 } )
( Elementary electrostatic charge in Coulombs scaled by 10^21: 160 )
: CONST-E
    160 ;

( CONST-K : { -- k_x10_23 } )
( Boltzmann thermodynamic constant in J/K scaled by 10^25: 138 )
: CONST-K
    138 ;

( CONST-H : { -- h_x10_34 } )
( Planck quantum constant in J*s scaled by 10^36: 663 )
: CONST-H
    663 ;

( CONST-G : { -- g_x10_11 } )
( Newton universal gravitational constant in N*m^2/kg^2 scaled by 10^13: 667 )
: CONST-G
    667 ;

( --- 2. Optics & Wave Formulas --- )

( THIN-LENS : { u_mm v_mm -- f_mm } )
( Evaluates thin lens focal length from object and image distances )
( Formula: f = {u * v} / {u + v} )
: THIN-LENS
    OVER OVER *
    ROT ROT + / ;

( LENS-FOCAL : { f1_mm f2_mm d_mm -- f_eq_mm } )
( Equivalent focal length of two coaxial thin lenses separated by distance d )
( Formula: 1/f = 1/f1 + 1/f2 - d/{f1*f2} => f_eq = {f1*f2} / {f1 + f2 - d} )
: LENS-FOCAL
    >R OVER OVER *
    ROT ROT + R> - / ;

( --- 3. Electronics & Resonance --- )

( LC-SURGE : { l_uH c_pF -- z0_ohms } )
( Evaluates characteristic surge impedance of LC tank circuit: Z0 = sqrt{L/C} )
( Scaling: multiplies by 1,000,000 before division for microHenry / picoFarad )
: LC-SURGE
    10000 >R * R> /
    DUP 1 < IF DROP 0 EXIT THEN
    ( SQRT helper: computes integer square root )
    DUP 2 /
    8 0 DO
        DUP >R
        OVER SWAP /
        R> + 2 /
    LOOP
    SWAP DROP 10 * ;

( --- 4. Atomic Physics --- )

( BOHR-ENERGY : { z n -- ceV } )
( Hydrogenic atom Bohr orbit energy level in centi-electronVolts {0.01 eV} )
( Formula: En = -1360 * Z^2 / n^2 )
: BOHR-ENERGY
    DUP * >R
    DUP * 1360 *
    R> / NEGATE ;

( RYDBERG-WAVE : { n1 n2 -- angstrom } )
( Evaluates emission spectral wavelength in Angstroms for transition n2 -> n1 )
( Formula: 1/lambda = R_inf * {1/n1^2 - 1/n2^2} where R_inf = 109737 cm^-1 )
: RYDBERG-WAVE
    DUP * >R
    DUP * >R
    R> R@ -
    912 *
    R> / ;

( --- 5. Astronomy & Calendar Conversion --- )

( JULIAN-DAY : { year month day -- jd_low } )
( Converts calendar date to astronomical Julian Day continuous number )
( Valid for Gregorian calendar dates from 1901 to 2099 )
: JULIAN-DAY
    ROT 1900 - 365 *
    SWAP 30 * +
    + 1721060 + ;

