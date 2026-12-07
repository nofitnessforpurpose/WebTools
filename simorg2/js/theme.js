'use strict';(function(global){var THEME_MODES=['auto','light','dark'];var STORAGE_KEY='psion_theme';function normalizeMode(mode){return THEME_MODES.indexOf(mode)>=0?mode:'auto';}
function getPreference(){try{return normalizeMode(global.localStorage.getItem(STORAGE_KEY));}catch(_){return 'auto';}}
function savePreference(mode){try{global.localStorage.setItem(STORAGE_KEY,normalizeMode(mode));}catch(err){if(typeof console!=='undefined'&&console.warn){console.warn('Could not persist theme preference:',err);}}}
function resolveTheme(mode){var normalized=normalizeMode(mode);if(normalized==='light'||normalized==='dark')return normalized;try{if(typeof global.matchMedia==='function'){if(global.matchMedia('(prefers-color-scheme: light)').matches){return 'light';}}}catch(_){}
return 'dark';}
function formatLabel(mode,effective){var normalized=normalizeMode(mode);if(normalized==='auto'){return 'Theme: Auto ('+(effective==='light'?'Light':'Dark')+')';}
return normalized==='light'?'Theme: Light':'Theme: Dark';}
function applyTheme(mode,labelEl){var normalized=normalizeMode(mode);var effective=resolveTheme(normalized);if(global.document&&global.document.documentElement){global.document.documentElement.setAttribute('data-theme',effective);}
if(labelEl){labelEl.textContent=formatLabel(normalized,effective);}
return effective;}
function cycleTheme(labelEl){var current=getPreference();var next=THEME_MODES[(THEME_MODES.indexOf(current)+1)%THEME_MODES.length];savePreference(next);applyTheme(next,labelEl);return next;}
function watchSystemPreference(labelEl){if(typeof global.matchMedia!=='function')return;try{var query=global.matchMedia('(prefers-color-scheme: light)');var handler=function(){if(getPreference()==='auto'){applyTheme('auto',labelEl);}};if(typeof query.addEventListener==='function'){query.addEventListener('change',handler);}else if(typeof query.addListener==='function'){query.addListener(handler);}}catch(_){}}
applyTheme(getPreference(),null);global.SimorgTheme={THEME_MODES:THEME_MODES,STORAGE_KEY:STORAGE_KEY,getPreference:getPreference,savePreference:savePreference,resolveTheme:resolveTheme,applyTheme:applyTheme,cycleTheme:cycleTheme,watchSystemPreference:watchSystemPreference};})(typeof window!=='undefined'?window:globalThis);