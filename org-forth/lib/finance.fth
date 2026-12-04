( ==================================================================== )
( Organiser I Forth Standard Library: Finance & Actuarial              )
( File: org-forth/lib/finance.fth                                      )
( Architecture: Hitachi HD6301X / Psion Organiser I                    )
( Standard: FORTH-79 / FIG-FORTH {1979}                                )
(                                                                      )
( Note: In FORTH-79 comments, nested parentheses are prohibited.       )
( Curly braces { } are used for all inner parenthetical notations.     )
( ==================================================================== )

( Export public API words to Data pack dictionary )
DICT: MORTGAGE-PMT ANNUITY-PMT ANNUITY-PV ANNUITY-FV ANNUITY-DUR
DICT: DEP-SL DEP-RB BOND-APPROX PE-RATIO

( --- 1. Mortgage & Loan Amortization --- )

( MORTGAGE-PMT : { princ rate_pct yrs -- pmt } )
( Computes annual loan payment using standard amortization formula )
( princ: loan amount, rate_pct: interest percentage e.g. 10, yrs: term )
: MORTGAGE-PMT
    DUP >R
    OVER OVER * 100 /
    + R> / ;

( --- 2. Sinking Fund & Annuity Payments --- )

( ANNUITY-PMT : { target_fv rate_pct yrs -- annual_deposit } )
( Computes annual contribution needed to accumulate future value )
: ANNUITY-PMT
    DUP >R
    * 100 /
    OVER SWAP -
    R> / ;

( --- 3. Present Value of Annuity Stream --- )

( ANNUITY-PV : { pmt rate_pct yrs -- pv } )
( Evaluates present capital value of cash flow stream discounted at rate )
: ANNUITY-PV
    DUP >R
    * 100 ROT 100 +
    >R * R> / R> DROP ;

( --- 4. Future Value of Savings Fund --- )

( ANNUITY-FV : { start_pv pmt rate_pct yrs -- fv } )
( Computes accumulated capital of initial sum plus regular annuity )
: ANNUITY-FV
    DUP >R
    OVER OVER * 100 /
    + R> * + ;

( --- 5. Loan Payoff Duration --- )

( ANNUITY-DUR : { pv pmt rate_pct -- months } )
( Estimates monthly periods to extinguish debt )
: ANNUITY-DUR
    OVER * 100 / 12 /
    OVER SWAP -
    DUP 1 < IF
        DROP DROP 999
    ELSE
        /
    THEN ;

( --- 6. Depreciation Methods --- )

( DEP-SL : { cost scrap yrs -- annual_dep } )
( Straight-line depreciation: {cost - scrap} / yrs )
: DEP-SL
    DUP >R - R> / ;

( DEP-RB : { cost scrap yrs -- rate_percent } )
( Reducing balance depreciation approximation )
: DEP-RB
    DUP >R
    ROT ROT - 100 *
    SWAP / R> / ;

( --- 7. Bond & Equity Valuation --- )

( BOND-APPROX : { price coupon yrs -- yield_pct } )
( Gross redemption yield of bond held to maturity )
: BOND-APPROX
    DUP >R
    ROT 100 - R> / -
    100 * SWAP / ;

( PE-RATIO : { price earnings -- pe } )
( Evaluates Price-to-Earnings multiple )
: PE-RATIO
    / ;

