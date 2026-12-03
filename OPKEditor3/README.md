# OPK Editor 3 (Redesigned)

A modern, web-based editor for Psion Organiser II Data Packs (OPK files). This tool allows you to create, view, and edit OPK files, including OPL procedures, data files, and LZ notepad entries etc.

This repository is intended to be accessed at https://nofitnessforpurpose.github.io/WebTools/OPKEditor3/


[![Organiser](https://img.shields.io/badge/gadget-Organiser_II-blueviolet.svg?%3D&style=flat-square)](https://en.wikipedia.org/wiki/Psion_Organiser)
[![Static Badge](https://img.shields.io/badge/license-CC_BY_NC_SA_4.0-brightgreen/nofitnessforpurpose/WebTools/OPKEDITOR3?style=flat-square)](https://github.com/vitorsr/cc/blob/master/CC-BY-NC-4.0.md)
[![Maintenance](https://img.shields.io/badge/maintained%3F-yes-green.svg?style=flat-square)](https://github.com/nofitnessforpurpose/WebTools/OPKEDITOR3/graphs/commit-activity)
[![Static Badge](https://img.shields.io/badge/format-CODE-blue?style=flat-square)](https://en.wikipedia.org/)

## Features

*   **Modern UI**: A completely redesigned interface with a dark/light theme system.
*   **Custom Code Editor**: A built-in code editor for OPL procedures with:
    *   Syntax Highlighting (OPL keywords, strings, comments)
    *   Code Folding (collapse IF, DO, WHILE blocks)
    *   Line Numbers for referencing
*   **Bootable Pack Wizard**: Guided bootable pack creation and management. 
*   **Data Pack Map**: Visual pack layout tool.
*   **Visualiser**: Procedure & Globals Visualisation.
*   **Theme Support**: Switch between themes via the Options menu, also with custom themes support.
*   **Pack Management**: Create new packs, open existing ones (.opk, .hex, .bin), and save changes.
*   *   **Drag and drop**: Supports dropping of pack files directly into the Pack Contents view.
*   *   **Item Management**: Add, delete, and import items (procedures, data files, notepad entries).
*   *   **Multiple Pack Support**: View multiple packs simultaneously.
*   *   **Intel HEX Export**: Export packs to Intel HEX format for burning to EPROMs.
*   *   **Extensive Help**: OPL command and tool use help.
*   **Chrome, Firefox & IE**: Supports multiple browsers.
    
## Usage

1.  **Open a Pack**: Click "Open" to load an existing .opk or .hex file.
2.  **Create a Pack**: Click "New" to start with a fresh pack.
3.  **Edit Items**: Select an item from the sidebar to edit it.
    *   **Procedures**: View OPL source code in the code editor.
    *   **Notepad**: Edit LZ text notes (supports encryption and decryption).
    *   **Data Files**: Edit database records.
4.  **Add Items**: Click "Add Item" to create a new procedure, notepad, or data file.
5.  **Import Items**: Click "Import Item" to load .opl, .odb, or binary files.
6.  **Save**: Click "Save" to download the modified .opk file.
7.  **Options**: Click "Options" to configure the editor (Theme, Line Numbers, Code Folding).
8.  **Bootable Pack Wizard**: Click to create custom "Bootable" data packs.

## Technical Details

*   **Architecture**: Client-side JavaScript application (no server required).
*   **Editor**: Custom-built `CodeEditor` component for lightweight, specific OPL support.
*   **Theming**: CSS Variable-based theming system managed by `ThemeManager`.
*   **Storage**: `OptionsManager` persists user preferences to `localStorage`.

## Credits

*   Original OPK Editor by **Jaap Scherphuis**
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
Registered trademarks are owned by their respective registrants.













