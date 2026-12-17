'use strict';(function(global){var STORAGE_KEY='psion_text_paste_dock_state';var BUFFER_KEY='psion_text_paste_buffer';function formatScreenText(raw){if(!raw||typeof raw!=='string')return '';var cols=raw.length>=64?20:16;var lines=[];for(var i=0;i<raw.length;i+=cols){lines.push(raw.slice(i,i+cols).replace(/\s+$/,''));}
while(lines.length>0&&lines[lines.length-1]===''){lines.pop();}
return lines.join('\n');}
function createTextPasteDock(options){var opts=options||{};var isMobile=Boolean(opts.isMobile);var storage=opts.storage||global.SimorgStorage;var getPsion=typeof opts.getPsion==='function'?opts.getPsion:function(){return null;};var dockApi=global.SimorgDockWidget;var typer=global.SimorgKeyTyper;var doc=global.document;if(!dockApi){return {updateVisibility:function(){},destroy:function(){}};}
var dockWidget=dockApi.createDockWidget({id:'text-paste-dock',label:'Text Copy / Paste',windowId:'text-paste-dock-window',headerId:'text-paste-dock-header',toggleBtnId:'btn-text-paste-dock-toggle',switchId:'switch-text-paste-dock',switchRowId:'row-text-paste-dock-switch',storageKey:STORAGE_KEY,defaultEnabled:false,defaultMini:false,defaultX:245,defaultY:410,expandTitle:'Expand Text Copy / Paste Window',miniTitle:'Switch to Mini Mode',isMobile:isMobile,storage:storage});var bufferEl=doc.getElementById('text-paste-buffer');var btnCopyScreen=doc.getElementById('btn-text-copy-screen');var btnPasteClip=doc.getElementById('btn-text-paste-clip');var btnTypeOrg=doc.getElementById('btn-text-type-organiser');var btnClear=doc.getElementById('btn-text-clear');var btnMiniCopyScreen=doc.getElementById('btn-text-mini-copy-screen');var btnMiniType=doc.getElementById('btn-text-mini-type');var statusEl=doc.getElementById('text-paste-status');var statusTimer=null;var activeTimers=[];var runToken=0;var isTyping=false;var caseState={assumedLower:false};if(bufferEl&&storage&&typeof storage.getSavedString==='function'){bufferEl.value=storage.getSavedString(BUFFER_KEY,'');bufferEl.addEventListener('input',function(){if(typeof storage.saveSetting==='function'){storage.saveSetting(BUFFER_KEY,bufferEl.value);}});}
function scheduleTimer(fn,ms){var id=setTimeout(function(){var idx=activeTimers.indexOf(id);if(idx>=0)activeTimers.splice(idx,1);fn();},ms);activeTimers.push(id);return id;}
function clearTimers(){for(var i=0;i<activeTimers.length;i++){clearTimeout(activeTimers[i]);}
activeTimers=[];}
function setStatus(msg,isError){if(!statusEl)return;statusEl.textContent=msg||'';statusEl.classList.toggle('is-error',Boolean(isError));if(statusTimer)clearTimeout(statusTimer);if(msg&&!isTyping){statusTimer=setTimeout(function(){statusEl.textContent='';statusEl.classList.remove('is-error');},2200);}}
function saveBuffer(){if(bufferEl&&storage&&typeof storage.saveSetting==='function'){storage.saveSetting(BUFFER_KEY,bufferEl.value);}}
function syncTypingButtons(){if(btnTypeOrg){btnTypeOrg.textContent=isTyping?'Stop':'Type';btnTypeOrg.classList.toggle('is-typing',isTyping);}
if(btnMiniType){btnMiniType.classList.toggle('is-typing',isTyping);btnMiniType.title=isTyping?'Stop typing into Organiser':'Paste / Type buffer into Organiser';}}
function stopTyping(statusMsg,restoreFocus){runToken++;clearTimers();isTyping=false;syncTypingButtons();if(statusMsg)setStatus(statusMsg,false);if(restoreFocus&&typer){typer.focusSimulatedDevice(doc);}}
function startTypingText(rawText){var text=String(rawText||'');if(!text){setStatus('Buffer empty',true);return;}
if(!typer){setStatus('Typer unavailable',true);return;}
stopTyping();runToken++;var token=runToken;caseState.assumedLower=false;isTyping=true;syncTypingButtons();typer.typeString({getPsion:getPsion,text:text,caseState:caseState,schedule:scheduleTimer,isActive:function(){return isTyping&&token===runToken;},onProgress:function(idx,total){setStatus('Typing '+idx+'/'+total+'…');},onDone:function(err,count){if(token!==runToken)return;if(err){stopTyping();setStatus(err.message||'Organiser unavailable',true);return;}
typer.restoreCase(getPsion,caseState,scheduleTimer,function(){return isTyping&&token===runToken;},function(){if(token!==runToken)return;stopTyping(count>0?('Typed '+count+' chars'):'',true);});}});}
function handleCopyFromScreen(){var psion=getPsion();var disp=psion&&typeof psion.getDisplay==='function'?psion.getDisplay():null;if(!disp||typeof disp.getScreenText!=='function'){setStatus('Display unavailable',true);return;}
var text=formatScreenText(disp.getScreenText());if(bufferEl){bufferEl.value=text;saveBuffer();}
if(global.navigator&&global.navigator.clipboard&&typeof global.navigator.clipboard.writeText==='function'){global.navigator.clipboard.writeText(text).then(function(){setStatus('Copied screen');}).catch(function(){setStatus('Captured to buffer');});}else{setStatus('Captured to buffer');}}
function handlePasteFromClipboard(){if(!global.navigator||!global.navigator.clipboard||typeof global.navigator.clipboard.readText!=='function'){setStatus('Clipboard read unavailable',true);return Promise.resolve('');}
return global.navigator.clipboard.readText().then(function(txt){if(bufferEl){bufferEl.value=txt||'';saveBuffer();}
setStatus(txt?'Loaded clipboard':'Clipboard empty');return txt||'';}).catch(function(){setStatus('Clipboard blocked',true);return '';});}
function handleTypeIntoOrganiser(){if(isTyping){stopTyping('Stopped');return;}
var currentText=bufferEl?bufferEl.value:'';if(!currentText){setStatus('Buffer empty',true);return;}
startTypingText(currentText);}
if(btnCopyScreen){btnCopyScreen.addEventListener('click',function(e){e.stopPropagation();handleCopyFromScreen();});}
if(btnMiniCopyScreen){btnMiniCopyScreen.addEventListener('click',function(e){e.stopPropagation();handleCopyFromScreen();});}
if(btnPasteClip){btnPasteClip.addEventListener('click',function(e){e.stopPropagation();handlePasteFromClipboard();});}
if(btnTypeOrg){btnTypeOrg.addEventListener('click',function(e){e.stopPropagation();handleTypeIntoOrganiser();});}
if(btnMiniType){btnMiniType.addEventListener('click',function(e){e.stopPropagation();handleTypeIntoOrganiser();});}
if(btnClear){btnClear.addEventListener('click',function(e){e.stopPropagation();stopTyping();if(bufferEl){bufferEl.value='';saveBuffer();}
setStatus('Cleared');});}
return {formatScreenText:formatScreenText,copyFromScreen:handleCopyFromScreen,typeBuffer:handleTypeIntoOrganiser,stopTyping:stopTyping,updateVisibility:function(){dockWidget.updateVisibility();},destroy:function(){stopTyping();if(statusTimer)clearTimeout(statusTimer);if(typeof dockWidget.destroy==='function')dockWidget.destroy();}};}
global.SimorgTextPasteDock={formatScreenText:formatScreenText,createTextPasteDock:createTextPasteDock};})(typeof window!=='undefined'?window:globalThis);