# ORG-FORTH

A modern, web-based FORTH compiler for Organiser I & II targets  
This web application allows creation of FORTH ITC streamed code to execute on the target devices. It is a stand-alone, CDN less (no dependencies) and requires no internet connection to operate where hosted locally. With Drag and Drop support for Forth builds, compiler directives and multi model boot support.


This repository is intended to be accessed at https://nofitnessforpurpose.github.io/WebTools/org-forth/

<BR>
<div align="center">
  <div style="display: flex; align-items: flex-start;">
  <a href="https://nofitnessforpurpose.github.io/WebTools/org-forth/"><img src="https://github.com/nofitnessforpurpose/WebTools/blob/main/simorg1/images/org1_device.png" width="200px" alt="PSION Organiser I and II. Image copyright (c) 26 November 2026 nofitnessforpurpose All Rights Reserved"> <img src="https://github.com/nofitnessforpurpose/WebTools/raw/main/simorg2/images/XP.png" width="200px" alt="PSION Organiser II. Image copyright (c) 26 November 2026 nofitnessforpurpose All Rights Reserved"></a>
 
  </div>
</div>
<BR>


[![Organiser](https://img.shields.io/badge/gadget-Organiser_I-blueviolet.svg?%3D&style=flat-square)](https://en.wikipedia.org/wiki/Psion_Organiser)
[![Organiser](https://img.shields.io/badge/gadget-Organiser_II-blueviolet.svg?%3D&style=flat-square)](https://en.wikipedia.org/wiki/Psion_Organiser)
[![Static Badge](https://img.shields.io/badge/license-CC_BY_NC_SA_4.0-brightgreen/nofitnessforpurpose/WebTools/OPKEDITOR3?style=flat-square)](https://github.com/vitorsr/cc/blob/master/CC-BY-NC-4.0.md)
[![Maintenance](https://img.shields.io/badge/maintained%3F-yes-green.svg?style=flat-square)](https://github.com/nofitnessforpurpose/WebTools/OPKEDITOR3/graphs/commit-activity)
[![Static Badge](https://img.shields.io/badge/format-CODE-blue?style=flat-square)](https://en.wikipedia.org/)

<BR>

# Features  
- **Forth Code Editor**:
  - Live syntax highlighting for Forth definitions (`: ... ;`), control flow (`IF ... ELSE ... THEN`, `DO ... LOOP`, `BEGIN ... UNTIL`), strings (`." ... "` and `," ... "`), and numbers.
  - Line numbers gutter, tab indentation, and caret tracking.  
  - Single stepping and animated code view.  
  - Custom Breakpoints.  
  - Full FORTH stack inspection and editing.
    
- **Cross-Compiler for Hitachi HD6301**:
  - Compiles Forth source into Organiser I & II Bootable Data packs.  
  - Compiles bootable POS packs.  
  - Emits 199-byte relocatable bootloader stub.  
  - Registers application menu entries for all models.  
  - Emits the Stage 2 Forth ITC Inner Interpreter with in-situ data pack ripple-counter management (Linear & Paged).  
  
- **Interactive Forth VM & REPL**:
  - In-browser Forth virtual machine with live Data Stack and Return Stack.
  - Real-time command-line prompt (`ok`).
  - Dictionary inspection (`WORDS`), memory inspection (`@`, `!`, `C@`, `C!`), and debugging (`.S`).
- **Data pack Memory Map & Hex Inspector**:
  - Visual color-coded memory allocation bar showing Header, Bootloader, Forth Engine, Compiled Threads, Data Records, and Free Space.
  - Interactive 16-byte Hex & ASCII inspector with page jumping and per-record byte highlighting.
  - **Organiser I Data Pack Decoding & POPL Viewer**: Walks the linear record chain , decoding 6-bit compressed ASCII text records, ASCII POPL procedure name records, and line-length-prefixed tokenised POPL procedure bodies with an inline de-tokenised source viewer.
  - CRC-16, 16-bit additive checksum, and EPROM bit burn telemetry.
- **Bootloader Integrity Verification & Reference Telemetry**:
  - Automatically verifies the 199-byte relocatable bootloader machine code stub whenever an `.op1` Data pack image is loaded or newly compiled.
  - Computes synchronous CRC-16 (CCITT), 16-bit additive checksum, and SHA-256 fingerprint with zero external dependencies.
  - Recognizes classic bootloaders, and validates dynamic compiler output against 4 core hardware safety invariants.
  - Displays concise recognized status badges (`✓ Verified`, `✓ Psion Master`, `✓ Link-Up`, `✓ Other`, etc.) or amber warning badges (`⚠ Un-recognized`) across the Data pack Architecture Tree, Memory Map Inspector, and Data pack Properties dialog.

- **Forth Engine Integrity Verification & Runtime Telemetry**:
  - Verifies the Stage 2 Forth Indirect Threaded Code (ITC) Runtime Engine streamed from Data pack EPROM into external static RAM.
  - Automatically identifies historical master engines.  
    - Displays concise verified badges (`✓ Verified`, `✓ Psion ITC`, `✓ Link-Up`, `✓ Other`) or amber warning badges (`⚠ Un-recognized`) in the sidebar tree and Memory Map inspector.  
- **Virtual Organiser I & II LCD Preview**:  
  - LCD matrix dot-matrix simulation.  
  - Web Audio piezoelectric buzzer sound simulation.  
  - 6x6 physical keypad input matrix.
    
- **Data pack Management**:
  - Supports 8 KB (2764), 16 KB (27128), 32 KB (27256 Linear & Paged), 64 KB (27512 Linear & Paged) and 128 KB (Paged) packs on all models.
  - Supports custom RAM pack's on Organiser I and both custom and classic on all Organiser II models
  - Models authentic UV EPROM bit physics: bits only transition $1 \rightarrow 0$.
  - Export to `.op1` (standard Psion OPK container), raw `.bin`, Classic Intel `.hex`, and Organiser Data pack Mapped Intel `.hex` (hardware-scrambled physical EPROM addressing for 8K, 16K, 32K Linear & Paged, 64K Linear & Paged, and 128K Data packs.  
  - Native 256-byte Page-Counted Loader & Fast Seeker: Stage 1 operates entirely within 'safe range' for cold-boot compatibility with the Organisers, streaming Stage 2 across pages with rollover strobing, and linking routine for ~280x faster seeking (~2.5 ms vs ~700 ms).
  - Import existing Organiser FORTH style packs for inspection.

- **Selective Dictionary Export (`DICT:` / `EXPORT:`)**:
  - FIG-FORTH (1979) style  NFA, LFA, CFA dictionary headers linked to `LATEST`.  
  - Selective exposure allows public API words to be managed via `WORDS` while keeping un-exported helper routines in compact ITC, saving $10\text{--}15$ bytes per private word.  
  - Transparent paged Data pack reads via `@` and `C@` routing through the 32-byte rolling cache window.  
    
- **Production Standard Pack Libraries**:
  - Bundles verified library routine suites Financial & Actuarial (`finance.fth`), 32-Bit Math & Numerics (`math32.fth`), Scientific Formulas & Constants (`science.fth`), System Utilities & Diagnostics (`utility.fth`), and HD6301 Assembly & Machine Code (`assembly.fth`).
  
- **Example & Library Gallery**:
  - Rich interactive gallery modal with live search across titles, descriptions, and feature tags.
  - Category tabs for standard libraries, application packs, tutorials, and system tools, with syntax previews and one-click loading.

<BR>
**Note**  
<BR>
- Organiser I physical pack creation requires a custom <b>Pack Utility</b> with download support (available soon) and Link-UP or <b>Custom Developer Pack</b> (available soon) if exported Intel Hex pack images can not be managed. The compiler outputs both classic and data pack mapped Intel hex format files for use with third party programming systems.  
<BR><BR>
Custom RAM Packs (available soon) require custom formatting prior to use.
<BR>
Classic RAM Packs can only be used for data storage on Organiser I devices.  
<BR><BR>
Exported .OP1's for Organiser 1 follow the classic format.  
<BR><BR>
- Organiser II physical pack creation uses classic COMMS Link and your preferred pack transfer tool.  
<BR>
- CM Devices may not support all data pack types (128K EPROM validated using hybrid custom approach).  
<BR>
<BR>

## Technical Details  

*   **Architecture**: Built in 100% pure vanilla JavaScript with zero external dependencies, libraries, or CDNs.

<BR>

## NOTE - BETA Software 

*   Implemented by **Antigravity**
*   Imagined by NFfP

<BR>

## Questions / Discussion
See <a target="_blank" rel="noopener noreferrer" href="https://www.organiser2.com/"> Organiser 2 </a> forum, though see note below first.

<BR>

## Please note:  
All information is For Indication only.
No association, affiliation, recommendation, suitability, fitness for purpose should be assumed or is implied.
Registered trademarks are owned by their respective registrants.



