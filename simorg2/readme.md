# SIMORG2

A modern, web-based simulator for the Psion Organiser II devices  
This web application simulates the device. It is a stand-alone, CDN less (no dependencies) and requires no internet connection to operate where hosted locally. With Drag and Drop support for .OPK format data packs and serial port support (using the browser's Web Serial API).


This repository is intended to be accessed at https://nofitnessforpurpose.github.io/WebTools/simorg2/

<BR>
<div align="center">
  <div style="display: flex; align-items: flex-start;">
  <a href="https://nofitnessforpurpose.github.io/WebTools/simorg2/"><img src="https://github.com/nofitnessforpurpose/WebTools/blob/main/simorg2/images/XP.png" width="200px" alt="PSION Organiser II. Image copyright (c) 03 December 2026 nofitnessforpurpose All Rights Reserved"></a>
  </div>
</div>
<BR>


[![Organiser](https://img.shields.io/badge/gadget-Organiser_II-blueviolet.svg?%3D&style=flat-square)](https://en.wikipedia.org/wiki/Psion_Organiser)
[![Static Badge](https://img.shields.io/badge/license-CC_BY_NC_SA_4.0-brightgreen/nofitnessforpurpose/WebTools/OPKEDITOR3?style=flat-square)](https://github.com/vitorsr/cc/blob/master/CC-BY-NC-4.0.md)
[![Maintenance](https://img.shields.io/badge/maintained%3F-yes-green.svg?style=flat-square)](https://github.com/nofitnessforpurpose/WebTools/OPKEDITOR3/graphs/commit-activity)
[![Static Badge](https://img.shields.io/badge/format-CODE-blue?style=flat-square)](https://en.wikipedia.org/)

<BR>

## Features  
- **Cycle-Accurate Hitachi HD6303 Emulation**: Mode 6 multiplexed bus clocked at 0.9216 MHz.  
- **Dot-Matrix STN LCD**: Authentic character generator fonts.  
- **Multi Slot Support**: Supports B:, C: linear & paged packs and Top Slot linear read only packs.  
- **Drag-and-drop or upload**:  `.opk` Data pack images, and download modified packs back to disk.  
- **RS-232 Comms Link (Web Serial)**: Connect a physical serial port via the browser Web Serial API.  
- **Machine State Snapshots**: Save and restore full state.  
- **Piezo Buzzer & Tactile Audio**: Web Audio API synthesiser for authentic Organiser II buzzer tones and key-click feedback.  
- **Photorealistic Interactive Chassis**: Multi-layer responsive device frame with a draggable sliding protective cover and floating bottom-right controls drawer.  
- **Customs Skins Support**: Local installations support for custom skins.  
- **Export Capabilities**: Download data packs.  
- **Desktop Mode Widgets**: Powerful monitoring widgets to support accelerated development and testing.  

<BR>

### PC Keyboard Shortcuts

| PC Key | Organiser 1 Key | Function |
| :--- | :--- | :--- |
| `Escape` | **ON/CLEAR** | Power on, clear line, recover clock |
| `F1` or `M` | **MODE** | Cycle menu items (`ENTER:`, `OFF:`, `CALC:`) |
| `F2` | **SAVE** | Select SAVE activity |
| `F3` | **FIND** | Select FIND activity |
| `Enter` | **EXE** | Execute activity / compute |
| `Backspace` | **DEL** | Delete character |
| `Space` | **SPACE** | Insert space |
| `←` / `→` | **<< / >>** | Scroll cursor / move window |
| `Shift` | **SHIFT** | Toggle numeric / symbol mode (NUM) |
| `A` – `Z` | **A – Z** | Type letters |
| `0` – `9` | **Shift + Key** | Type numbers |
| `+`, `-`, `*`, `/` | **Shift + Key** | Math operators |


# Data pack Loading & Software Packs

To load software or data packs:
- **Upload / Drag-and-Drop**: Open the **Data packs** tab in the controls drawer (bottom-right menu button or double-tap the sliding cover) to upload `.opk` files, or drag files directly onto Slot 1 / Slot 2 on the device.
- **Format Blank Packs**: Create blank packs directly in Slot A: or Slot B: and download them as `.opk` files.
- **Optional Self-Hosting**: If you host your own pack images under `packs/` matching the drop down filenames, selecting them from the Slot A: / Slot B: drop downs will fetch them automatically at runtime.

### Hints 
  - Create new packs using the menu feature
  - If using serial port features ensure your web browser supports WEB Serial (Firefox 151 does now!!!!)
    
  <BR>

## Background  

As the project uses Web Serial, you can connect a huge range of devices such as RP2040, RP2350's, Raspbery PI's, Arduino, PC, ESP32 etc. as these all have serial support. Where your hardware does not, it's trivial to implement bit banged support.  

Will access Bluetooth adaptors on the P.C. host that expose serial comms ports
<BR>

## Technical Details

*   **Architecture**: Built in 100% pure vanilla JavaScript with zero external dependencies, libraries, or CDNs.

Note - does not include pre-packaged data packs. 

<BR>

## NOTE - BETA Software 

*   Original classic by **Jaap Scherphuis** https://www.jaapsch.net/psion/jape/jape.htm
*   Icons by **Lucide**
*   Implemented by **Antigravity**
*   Re-imagined by NFfP


<BR>

## Questions / Discussion
See <a target="_blank" rel="noopener noreferrer" href="https://www.organiser2.com/"> Organiser 2 </a> forum, though see note below first.

<BR>

## Please note:  
All information is For Indication only. For informational, educational, and non-commercial use only. 
All registered trademarks, product names and brand names belong to their respective registrants.
No association, affiliation, recommendation, suitability, fitness for purpose should be assumed or is implied.





