'use strict';var FlashDriver=new BinaryFile('other/fdrive19.bin',false);var _debug=false;var PackPin={SCLK:0x01,SMR:0x02,SPGM_B:0x04,SOE_B:0x08,SVPP:0x10,V21V:0x20,P2DDR:0x40,CS:0x80,}
function PackCounterLinear(ln){var _address=0;var _length=ln;this.length=function(){return _length;}
this.reset=function(){_address=0;}
this.address=function(){return _address;}
this.controlPort=function(pins,databus){if((pins&PackPin.SMR)!=0){_address=0;}
if((pins&PackPin.SCLK)!=(_address&1)){++_address;if(_length>0)_address%=_length;}}}
function PackCounterPaged(ln){var _address=0;var _length=ln;var _prevPins=0;this.length=function(){return _length;}
this.reset=function(){_address=0;_prevPins=0;}
this.address=function(){return _address;}
this.controlPort=function(pins,databus){if((pins&PackPin.SMR)!=0){_address=0;}
if((pins&PackPin.SCLK)!=(_address&1)){_address=(_address&0xffff00)|(((_address&0xff)+1)&0xff);}
if((pins&(PackPin.SPGM_B|PackPin.SMR))==0&&(pins&(PackPin.CS|PackPin.SVPP))!==(PackPin.CS|PackPin.SVPP)&&(_prevPins&PackPin.SPGM_B)!=0){_address+=0x100;_address%=_length;}
_prevPins=pins;}}
function PackCounterSegmented(ln){var _address=0;var _length=ln;var _prevPins=0;this.length=function(){return _length;}
this.reset=function(){_address=0;_prevPins=0;}
this.address=function(){return _address;}
this.controlPort=function(pins,databus){if((pins&PackPin.SMR)!=0){_address-=_address&0x3FFF;}
if((pins&PackPin.SCLK)!=(_address&1)){_address=(_address&0xffff00)|(((_address&0xff)+1)&0xff);}
if((pins&(PackPin.SPGM_B|PackPin.SMR))==0&&(pins&(PackPin.CS|PackPin.SVPP))!==(PackPin.CS|PackPin.SVPP)&&(_prevPins&PackPin.SPGM_B)!=0){var counterM=_address&0x3F00;var counterHL=_address-counterM;_address=counterHL|((counterM+0x100)&0x3f00);}
if((pins&(PackPin.SVPP|PackPin.SOE_B|PackPin.SMR))==(PackPin.SOE_B|PackPin.SMR)){_address=(_address&0x3FFF)+(databus<<14);if(_address>=_length)_address&=_length-1;}
_prevPins=pins;}}
var CommandType={Read:0,Write:1,IDByte1:2,IDByte2:3,Other:4}
function logpins(pins){var s="Pins: "+pins+"  ";s+="CS "+((pins&PackPin.CS)!=0?1:0);s+=", P2DDR "+((pins&PackPin.P2DDR)!=0?1:0);s+=", V21V "+((pins&PackPin.V21V)!=0?1:0);s+=", SVPP "+((pins&PackPin.SVPP)!=0?1:0);s+=", SOE_B "+((pins&PackPin.SOE_B)!=0?1:0);s+=", SPGM_B "+((pins&PackPin.SPGM_B)!=0?1:0);s+=", SMR "+((pins&PackPin.SMR)!=0?1:0);s+=", SCLK "+((pins&PackPin.SCLK)!=0?1:0);return s;}
function PackControllerEprom()
{this.getHardwareID=function(){return -1;}
this.controlPort=function(pins,databus){if((pins&PackPin.SOE_B)==0){return CommandType.Read;}else if((pins&(PackPin.SVPP|PackPin.SOE_B|PackPin.SPGM_B))==(PackPin.SVPP|PackPin.SOE_B)){return CommandType.Write;}
return CommandType.Other;}}
function PackControllerDummy()
{this.getHardwareID=function(){return -1;}
this.controlPort=function(pins,databus){return CommandType.Other;}}
function PackControllerRom()
{this.getHardwareID=function(){return -1;}
this.controlPort=function(pins,databus){if((pins&PackPin.SOE_B)==0){return CommandType.Read;}
return CommandType.Other;}}
function PackControllerRam()
{this.getHardwareID=function(){return 0x0101;}
this.controlPort=function(pins,databus){if((pins&(PackPin.SOE_B|PackPin.SMR|PackPin.SCLK))==PackPin.SMR){return CommandType.IDByte1;}else if((pins&(PackPin.SOE_B|PackPin.SMR|PackPin.SCLK))==(PackPin.SMR|PackPin.SCLK)){return CommandType.IDByte2;}else if((pins&PackPin.SOE_B)==0){return CommandType.Read;}else if((pins&(PackPin.SOE_B|PackPin.SMR))==PackPin.SOE_B){return CommandType.Write;}
return CommandType.Other;}}
function PackControllerFlash(sz1)
{var _hardwareID=(sz1>=262144)?0xBD89:0xB489;this.getHardwareID=function(){return _hardwareID;}
var Mode={Read:0,Verify:1,Write:2,Erase:3,}
var _mode=Mode.Read;this.controlPort=function(pins,databus){if((pins&PackPin.SVPP)!=0){if(_mode==Mode.Write){_mode=Mode.Read;if(_debug)console.log("write command")
return CommandType.Write;}else if((databus&0xff)==0x40){_mode=Mode.Write;if(_debug)console.log("switch to write mode")}else if((databus&0xff)==0x00){_mode=Mode.Read;if(_debug)console.log("read command, high voltage")
return CommandType.Read;}else if((databus&0xff)==0xC0){_mode=Mode.Read;if(_debug)console.log("read/verify command")
return CommandType.Read;}else if((databus&0xff)==0xFF){_mode=Mode.Read;if(_debug)console.log("switch to reset mode")}else{if(_debug)console.log("FlashPack unknown: ctrl="+pins+"  data="+databus);}}else{_mode=Mode.Read;if((pins&(PackPin.SOE_B|PackPin.SMR))==PackPin.SMR){if(_debug)console.log("read idbyte2")
return CommandType.IDByte2;}else if((pins&(PackPin.SOE_B|PackPin.SMR))==(PackPin.SOE_B|PackPin.SMR)){if(_debug)console.log("read idbyte1")
return CommandType.IDByte1;}else if((pins&PackPin.SOE_B)==0){if(_debug)console.log("read command normal")
return CommandType.Read;}else{if(_debug)console.log("FlashPack unknown: ctrl="+pins+"  data="+databus);}}
return CommandType.Other;}}
var PackTypes={EPROM:0,RAM:1,FLASH:2,ROM:3,TOPSLOT:4,DUMMY:5};var PackAddressingTypes={LINEAR:0,PAGED:1,SEGMENTED:2};function Pack(inputData,callback)
{var _self=this;var _name="Empty";var _outputDataBus=0;var _data;var _changed=false;var _autoSaveDirty=false;var _controller=new PackControllerDummy();var _counter=new PackCounterLinear(0);var _inputData=inputData;var _isReady=false;var _hasError=false;var _packType=PackTypes.DUMMY;var _addressingType=PackAddressingTypes.LINEAR;var _url;var _blob;this.hasError=function(){return _hasError;};this.isReady=function(){if(!_isReady){if(_inputData&&_inputData.bytes){_name=_inputData.name||"Custom Pack";loadOPKData(_inputData.bytes,_name);if(callback)setTimeout(function(){callback(_self);},0);}else if(_inputData&&_inputData.name&&(_inputData.filename||_inputData.file)){_name=_inputData.name;if(!_inputData.file){_inputData.file=new BinaryFile(_inputData.filename,false,function(err){var d=_inputData.file?_inputData.file.getData():null;if(d){loadOPKData(d,_inputData.name);}else{console.warn("Failed to obtain pack data for "+_inputData.name);_hasError=true;_controller=new PackControllerDummy();_counter=new PackCounterLinear(0);_isReady=true;}
if(callback)setTimeout(function(){callback(_self);},0);});}else{if(_inputData.file.isReady()){var d=_inputData.file.getData();if(d){loadOPKData(d,_inputData.name);}else{_hasError=true;_isReady=true;}
if(callback)setTimeout(function(){callback(_self);},0);}else if(typeof FileStatus!=="undefined"&&_inputData.file.status&&_inputData.file.status()===FileStatus.error){_hasError=true;_controller=new PackControllerDummy();_counter=new PackCounterLinear(0);_isReady=true;if(callback)setTimeout(function(){callback(_self);},0);}}}else if(_inputData&&_inputData.name&&_inputData.type!=undefined&&_inputData.size){preparePack(_inputData.name,_inputData.type,_inputData.size,_inputData.addressing);if(callback)setTimeout(function(){callback(_self);},0);}else{_isReady=true;if(callback)setTimeout(function(){callback(_self);},0);}}
return _isReady;}
this.getURL=function(){if(!_data)return;var g=typeof window!=='undefined'?window:globalThis;var wu=g.webkitURL||g.URL;if(!wu||typeof wu.createObjectURL!=='function')return;if(_url){if(!_changed)return _url;wu.revokeObjectURL(_url);_url=null;}
var savedata=this.getOPKBytes();if(!savedata)return;_blob=new Blob([savedata],{type:'application/octet-stream'});_url=wu.createObjectURL(_blob);_changed=false;return _url;}
this.revokeURL=function(){if(_url){var g=typeof window!=='undefined'?window:globalThis;var wu=g.webkitURL||g.URL;if(wu&&typeof wu.revokeObjectURL==='function')wu.revokeObjectURL(_url);_url=null;}}
this.getOPKBytes=function(){if(!_data)return null;var ln=_data.length;while(ln>10&&_data[ln-3]==0xff)ln--;if(ln<10)ln=10;var savedata=new Uint8Array(new ArrayBuffer(ln+6));savedata[0]=79;savedata[1]=80;savedata[2]=75;savedata[3]=(ln-2)>>16;savedata[4]=((ln-2)>>8)&0xff;savedata[5]=(ln-2)&0xff;for(var i=0;i<ln;i++)savedata[i+6]=_data[i];return savedata;}
this.isFormatted=function(){return _data&&_data.length>0&&_data[0]!==255;}
this.getRawData=function(){return _data;}
this.name=function(){return _name;}
this.getMetadata=function(){var sizeKb=_data?Math.round(_data.length/1024):(_inputData&&_inputData.size?_inputData.size:0);var media=_packType===PackTypes.RAM?'RAM':(_packType===PackTypes.FLASH?'FLASH':(_packType===PackTypes.ROM||_packType===PackTypes.TOPSLOT?'ROM':(_packType===PackTypes.EPROM?'EPROM':'')));var addressing=_addressingType===PackAddressingTypes.SEGMENTED?'Segmented':(_addressingType===PackAddressingTypes.PAGED?'Paged':'Linear');var formatted=_data&&_data.length>0&&_data[0]!==0xff;var writeProtected=(_packType===PackTypes.ROM||_packType===PackTypes.TOPSLOT)
||(formatted&&_data[0]!==251&&(_data[0]&0x08)===0);return {ready:_isReady,sizeKb:sizeKb,media:media,addressing:addressing,writeProtected:writeProtected};};this.getUsageStats=function(){if(!_data||_data.length===0){return {usedBytes:0,totalBytes:0,usedPct:0,formatted:false};}
var total=_data.length;if(_data[0]===0xff){return {usedBytes:0,totalBytes:total,usedPct:0,formatted:false};}
var used=0;var pos=10;while(pos<total){var len=_data[pos];if(len===0xff){used=pos+1;break;}
if(len===0x02&&pos+3<total){var longLen=(_data[pos+2]<<8)|_data[pos+3];pos+=4+longLen;}else if(len===0x00){pos+=1;}else{pos+=2+len;}}
if(used===0&&pos>=total)used=total;if(used>total)used=total;var usedPct=total>0?Math.min(100,Math.max(0,Math.round((used/total)*100))):0;return {usedBytes:used,totalBytes:total,usedPct:usedPct,formatted:true};};this.readByte=function(address){if(!_data)return -1;var b=address<_data.length?_data[address]:-1;if(_debug)console.log("read "+_name+"["+address+"] -> "+b);return b;}
this.writeByte=function(address,value){if(!_data||address>=_data.length){console.warn("Pack Write error");}else{if(_debug)console.log("write "+_name+"["+address+"] <- "+value);if(_data[address]!=value){_changed=true;_autoSaveDirty=true;}
_data[address]=value;}}
this.hasAutoSaveDirty=function(){return _autoSaveDirty;};this.markAutoSaveSaved=function(){_autoSaveDirty=false;};this.reset=function(){_counter.reset();}
this.masterReset=function(){_counter.controlPort(PackPin.SMR|PackPin.SVPP,0);}
this.writeControlPort=function(control,databus){if(!_data)return false;var tmp=_counter.address();_counter.controlPort(control,databus);if((control&PackPin.CS)===0){if(_debug)console.log("Pack control (deselected) "+control+" "+logpins(control)+" addr:"+tmp+"->"+_counter.address());return false;}
var t=_controller.controlPort(control,databus);if(_debug)console.log("Pack control "+control+" "+logpins(control)+" addr:"+tmp+"->"+_counter.address());if(t==CommandType.IDByte1||t==CommandType.IDByte2){var hardwareIDbytes=_controller.getHardwareID();if(hardwareIDbytes>=0){_outputDataBus=(t==CommandType.IDByte1?hardwareIDbytes:(hardwareIDbytes>>8))&0xff;}else{t=CommandType.Read;}}
if(t==CommandType.Read){_outputDataBus=this.readByte(_counter.address());}else if(t==CommandType.Write){this.writeByte(_counter.address(),databus);return true;}
return false;}
this.readDataBus=function(){return _outputDataBus;}
function preparePack(nm,tp,sz,addrMode){_name=nm;if(tp===PackTypes.EPROM&&sz>128){sz=128;}else if(tp===PackTypes.FLASH&&sz<128){sz=128;}
var sz1=sz*1024;_data=new Uint8Array(new ArrayBuffer(sz1));for(var i=0;i<sz1;i++)_data[i]=255;_changed=false;_autoSaveDirty=true;var paged=(sz>=32);var segmented=(sz>=128);if(addrMode==='linear'&&sz<=64){paged=false;segmented=false;}else if(addrMode==='paged'&&sz>=32&&sz<=128){paged=true;segmented=false;}else if(addrMode==='segmented'&&sz>=128){paged=true;segmented=true;}
prepareHardware(tp,segmented,paged,sz1,true);}
function loadOPKData(dataOrig,nm){if(!dataOrig){_inputData=null;_hasError=true;_controller=new PackControllerDummy();_counter=new PackCounterLinear(0);_isReady=true;console.warn("Pack data unavailable for "+nm);return;}
_name=nm;var sz1=dataOrig.length;if(sz1<16){_inputData=null;_hasError=true;_controller=new PackControllerDummy();_counter=new PackCounterLinear(0);_isReady=true;console.warn("Pack image too small: "+nm);return;}
if(dataOrig[0]!=79||dataOrig[1]!=80||dataOrig[2]!=75){_inputData=null;_hasError=true;_controller=new PackControllerDummy();_counter=new PackCounterLinear(0);_isReady=true;console.warn("File is not a pack image: "+nm);return;}
var sz2=(dataOrig[3]*256+dataOrig[4])*256+dataOrig[5];if(sz2+6!=sz1&&sz2+8!=sz1){_inputData=null;_hasError=true;_controller=new PackControllerDummy();_counter=new PackCounterLinear(0);_isReady=true;console.warn("Inconsistent length bytes in Pack image file: "+nm);return;}
var t=8*dataOrig[7];sz1=t*1024;var isExplicitPaged=!!(_inputData&&(_inputData.addrMode==='paged'||/paged|d27011/i.test(nm||_inputData.filename||'')));var isDualBankPaged128=(dataOrig[7]===8&&sz2>65536&&sz2<=131072&&(dataOrig[6]&0x46)===0x46);if(sz1<sz2){if((isExplicitPaged&&sz2<=131072)||isDualBankPaged128){sz1=131072;}else{_inputData=null;_hasError=true;_controller=new PackControllerDummy();_counter=new PackCounterLinear(0);_isReady=true;console.warn("Inconsistent pack size byte in Pack image file: "+nm);return;}}
_data=new Uint8Array(new ArrayBuffer(sz1));for(var i=6;i<dataOrig.length;i++)_data[i-6]=dataOrig[i];for(var i=dataOrig.length-6;i<sz1;i++)_data[i]=255;_changed=false;_autoSaveDirty=true;var type=PackTypes.EPROM;var paged=t>=32;var segmented=t>=128;if(_data[0]!=251){var r=_data[0];paged=(r&0x04)!=0;if((r&0x02)==0)type=PackTypes.RAM;if((r&0x40)==0)type=PackTypes.FLASH;segmented=(_data[1]>=16)&&!isExplicitPaged&&!isDualBankPaged128;}
prepareHardware(type,segmented,paged,sz1,false);}
function prepareHardware(type,segmented,paged,sz1,blank){var counter=null;if(segmented){if(!paged)console.warn("Segmented packs should be paged!");counter=new PackCounterSegmented(sz1);}else if(paged){counter=new PackCounterPaged(sz1);}else{counter=new PackCounterLinear(sz1);}
var controller=null;if(type==PackTypes.RAM){controller=new PackControllerRam();}else if(type==PackTypes.EPROM){controller=new PackControllerEprom();}else if(type==PackTypes.FLASH){controller=new PackControllerFlash(sz1);if(blank)loadFlashDriver();}else if(type==PackTypes.TOPSLOT||type==PackTypes.ROM){controller=new PackControllerRom();}
if(controller==null||counter==null){_inputData=null;_hasError=true;_isReady=true;console.warn("Pack type not yet supported");return;}
_controller=controller;_counter=counter;_packType=type;_addressingType=segmented?PackAddressingTypes.SEGMENTED:(paged?PackAddressingTypes.PAGED:PackAddressingTypes.LINEAR);_isReady=true;}
function loadFlashDriver(){if(typeof FlashDriver==="undefined"||!FlashDriver.isReady()){console.warn("Flashdriver file is not ready yet");return;}
var filedata=FlashDriver.getData();if(!filedata||filedata.length<6||filedata[0]!=79||filedata[1]!=82||filedata[2]!=71){console.log("Invalid flashdriver file: "+FlashDriver.getName());return;}
var len=filedata[3]*0x100+filedata[4];if(len+6>filedata.length){console.log("Invalid flashdriver file "+FlashDriver.getName()+" - incorrect length:"+len+">"+filedata.length);return;}
for(var i=0;i<len;i++)_data[i]=filedata[i+6];_data[1]=_data.length/8192;}
this.isReady();}