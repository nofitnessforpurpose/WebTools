'use strict';(function(global){var SKINS=[{id:'classic',label:'Classic',basePath:'images/skins/classic/'},{id:'black',label:'Black',basePath:'images/skins/black/'},{id:'transparent',label:'Transparent',basePath:'images/skins/transparent/'},{id:'custom1',label:'Custom 1',basePath:'images/skins/custom1/'},{id:'custom2',label:'Custom 2',basePath:'images/skins/custom2/'}];var DEFAULT_SKIN='classic';var STORAGE_KEY='psion_skin';var swapSeq=0;function getSkin(id){for(var i=0;i<SKINS.length;i++){if(SKINS[i].id===id)return SKINS[i];}
return SKINS[0];}
function normalizeSkin(id){for(var i=0;i<SKINS.length;i++){if(SKINS[i].id===id)return id;}
return DEFAULT_SKIN;}
function getPreference(){try{return normalizeSkin(global.localStorage.getItem(STORAGE_KEY));}catch(_){return DEFAULT_SKIN;}}
function savePreference(id){try{global.localStorage.setItem(STORAGE_KEY,normalizeSkin(id));}catch(err){if(typeof console!=='undefined'&&console.warn){console.warn('Could not persist skin preference:',err);}}}
function getBasePath(id){return getSkin(normalizeSkin(id)).basePath;}
function resolveAsset(relPath,id){var clean=String(relPath||'').replace(/^\/+/,'');return getBasePath(id)+clean;}
function getEmbeddedHeadsScript(id){return 'js/embedded_heads_'+normalizeSkin(id)+'.js';}
function applySkinAttribute(id){var normalized=normalizeSkin(id);if(global.document&&global.document.documentElement){global.document.documentElement.setAttribute('data-skin',normalized);}
return normalized;}
function preloadImage(src){return new Promise(function(resolve){var img=new global.Image();img.onload=function(){if(typeof img.decode==='function'){img.decode().then(function(){resolve({ok:true,src:src});},function(){resolve({ok:true,src:src});});}else{resolve({ok:true,src:src});}};img.onerror=function(){resolve({ok:false,src:src});};img.src=src;});}
function applyImages(entries,skinId,onComplete){var seq=++swapSeq;var targetSkin=normalizeSkin(skinId);var list=(entries||[]).filter(function(item){return item&&item.el&&item.relPath;});if(list.length===0){applySkinAttribute(targetSkin);if(typeof onComplete==='function')onComplete({skin:targetSkin,fallbacks:[]});return Promise.resolve({skin:targetSkin,fallbacks:[]});}
var jobs=list.map(function(item){var primarySrc=resolveAsset(item.relPath,targetSkin);return preloadImage(primarySrc).then(function(res){if(res.ok||targetSkin===DEFAULT_SKIN){return {item:item,src:primarySrc,fallback:false};}
var fallbackSrc=resolveAsset(item.relPath,DEFAULT_SKIN);return preloadImage(fallbackSrc).then(function(){return {item:item,src:fallbackSrc,fallback:true};});});});return Promise.all(jobs).then(function(results){if(seq!==swapSeq){return null;}
applySkinAttribute(targetSkin);var fallbacks=[];for(var i=0;i<results.length;i++){var r=results[i];if(r.item.el.getAttribute('src')!==r.src){r.item.el.src=r.src;}
r.item.el.setAttribute('data-asset-key',r.src);if(r.fallback){fallbacks.push(r.item.relPath);}}
var info={skin:targetSkin,fallbacks:fallbacks};if(typeof onComplete==='function')onComplete(info);return info;});}
applySkinAttribute(getPreference());global.SimorgSkin={SKINS:SKINS,DEFAULT_SKIN:DEFAULT_SKIN,STORAGE_KEY:STORAGE_KEY,getSkin:getSkin,normalizeSkin:normalizeSkin,getPreference:getPreference,savePreference:savePreference,getBasePath:getBasePath,resolveAsset:resolveAsset,getEmbeddedHeadsScript:getEmbeddedHeadsScript,applySkinAttribute:applySkinAttribute,applyImages:applyImages};})(typeof window!=='undefined'?window:globalThis);