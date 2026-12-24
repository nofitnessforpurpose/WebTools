'use strict';function Bus(mem,dsp,kb){var _memory=mem;var _display=dsp;var _keyboard=kb;var _switched_off=true;var _isNmiCounterWakeup=false;var _packs=[new Pack(),new Pack(),new Pack()];var _OCIdue=false;var _NMItoCtr=true;var _ticksSinceNMI=0;var _port2proc=0;var _port2actual=0;var _port2ddr=0;var _port6proc=0;var _port6actual=0;var _port6ddr=0;var _timer1_ocr=0xffff;var _timer1_frc=0;var _port5rcr=0;var _timer1_csr=0;var _sca_alarmhigh=false;var _vpp21_charged=false;var _totalBusTicks=0;var _buzzerLatchState=0;var _buzzerFrameStartTick=0;var _buzzerFrameInitialState=0;var _buzzerEvents=[];var _buzzerEmptyEvents=[];var _buzzerFrameOut={startState:0,totalTicks:0,events:_buzzerEmptyEvents};this.audioStreamEnabled=false;var _this=this;var _sci_rmcr=0x00;var _sci_trcsr=0x20;var _sci_rdr=0x00;var _sci_tdr=0x00;var _timer2_csr=0x00;var _timer2_tconr=0xff;var _sci_rdrf_read=false;var _sci_rx_cooldown=0;var _sci_rx_queue=[];var _sci_cts=true;var _sci_dsr=true;var _sci_tx_count=0;var _sci_rx_count=0;var _slotActivityMask=0;var _lastPinPort2=0;var _lastPinPort6=0;var _pinChangedPort2=[0,0,0];var _pinChangedPort6=[0,0,0];var _lastPacksPowered=false;var _pinChangedSvcc=[false,false,false];var _lastSvppState=false;var _pinChangedSvpp=[false,false,false];var _lastSlotSelMask=0;var _pinChangedSlotSelMask=0;this.serialTxCallback=null;this.serialConfigCallback=null;function getSciBaudRate(){if((_timer2_tconr&0xff)===0xff){if(_memory.read(0x2174)===0x7e){var baudIdx=_memory.read(0x2150)&0xff;var commsBauds=[50,75,110,150,300,600,1200,2400,4800,9600];if(baudIdx<commsBauds.length)return commsBauds[baudIdx];}
return 9600;}
var prescaler=(_timer2_csr&0x01)?128:16;var div=(_timer2_tconr&0xff)+1;var rawBaud=921600/(2*prescaler*div);var stdBauds=[50,75,110,134,150,300,600,1200,1800,2400,3600,4800,7200,9600,19200];var best=9600;var bestDiff=Infinity;for(var i=0;i<stdBauds.length;i++){var d=Math.abs(rawBaud-stdBauds[i]);if(d<bestDiff){bestDiff=d;best=stdBauds[i];}}
return best;}
function getSciByteTicks(){var prescaler=(_timer2_csr&0x01)?128:16;var div=(_timer2_tconr&0xff)+1;var ticksPerByte=2*prescaler*div*10;if(ticksPerByte<200)return 200;if(ticksPerByte>184320)return 184320;return ticksPerByte;}
function computeExpectedParityBit7(b){if(_memory.read(0x2174)!==0x7e)return 0x80;var parity=_memory.read(0x2151)&0xff;if(parity===0||parity===3)return 0x80;if(parity===4)return 0x00;var bits=_memory.read(0x2152)&0xff;var val=(bits===0)?(b&0x7f):(b&0xff);var a=0;while(val!==0){a=(a+val)&0xff;val>>>=1;}
a^=parity;return (a&1)?0x80:0x00;}
function isPsionRtsReady(){if((_port2ddr&0x01)!==0&&(_port2actual&0x01)!==0){return false;}
return true;}
function tryFeedNextRxByte(){if(_sci_rx_queue.length===0)return;if((_sci_trcsr&0x08)===0)return;if((_sci_trcsr&0x80)!==0)return;if(_sci_rx_cooldown>0)return;if(!isPsionRtsReady())return;var b=_sci_rx_queue.shift()&0xff;var parityBit7=computeExpectedParityBit7(b);var is7Bit=(_memory.read(0x2174)===0x7e)&&((_memory.read(0x2152)&0xff)===0);if(is7Bit){_sci_rdr=(b&0x7f)|parityBit7;}else{_sci_rdr=b&0xff;_sci_rmcr=(_sci_rmcr&0x7f)|parityBit7;}
_sci_trcsr|=0x80;_sci_rdrf_read=false;_sci_rx_count++;}
function notifySerialConfig(){if(typeof _this.serialConfigCallback==="function"){_this.serialConfigCallback(_this.getSerialState());}}
this.onSwitchOnOff=function(){}
this.isReady=function(){return _memory.isReady()&&_packs[0].isReady()&&_packs[1].isReady()&&_packs[2].isReady();}
this.getPacks=function(){return _packs;}
this.read=function(address){if(address<0x40){return this.processorRead(address);}else if(address<0x100){return _memory.read(address);}else if(address<0x400){return (this.semicustom(address,0,false));}else{return _memory.read(address);}}
this.write=function(address,b){if(address<0x40){processorWrite(address,b);}else if(address<0x100){_memory.write(address,b);}else if(address<0x400){this.semicustom(address,b,true);}else{_memory.write(address,b);}}
this.semicustom=function(address,data,write){if(address<0x180){}else if(address<0x1bf){address&=0x181;if(_isNmiCounterWakeup&&write){this.wakeFromNmiToActive();}
if(address==0x180){if(write)_display.command(data);return 0;}
if(write){_display.setData(data);return 0;}
return _display.getData();}else{address&=0xffe0;switch(address){case 0x01c0:{this.switchOff();break;}
case 0x0200:{_vpp21_charged=true;break;}
case 0x0240:{break;}
case 0x0280:{if(!_sca_alarmhigh){_sca_alarmhigh=true;writePort2or6();}
if(_buzzerLatchState!==1){if(_this.audioStreamEnabled){_buzzerEvents.push(_totalBusTicks-_buzzerFrameStartTick,1);}
_buzzerLatchState=1;}
break;}
case 0x02c0:{if(_sca_alarmhigh){_sca_alarmhigh=false;writePort2or6();}
if(_buzzerLatchState!==0){if(_this.audioStreamEnabled){_buzzerEvents.push(_totalBusTicks-_buzzerFrameStartTick,0);}
_buzzerLatchState=0;}
break;}
case 0x0300:{_keyboard.resetCounter();break;}
case 0x0340:{_keyboard.incrementCounter();break;}
case 0x0380:{_NMItoCtr=false;break;}
case 0x03c0:{_NMItoCtr=true;break;}
case 0x0360:{_memory.resetBank();break;}
case 0x03a0:{_memory.nextram();break;}
case 0x03e0:{_memory.nextrom();break;}}}
return 0;}
this.processorRead=function(address){if(address==0x15){var b=_keyboard.readPort5();if(_vpp21_charged)b|=2;return b;}else if(address==0x17){return _port6actual;}else if(address==0x16){return _port6ddr;}else if(address==0x1){return _port2ddr;}else if(address==0x02){return (_packs[2]&&typeof _packs[2].isFormatted==="function"&&_packs[2].isFormatted())?0x02:0xff;}else if(address==0x3){readPort2();return _port2actual;}else if(address==0x14){return _port5rcr;}else if(address==0x08){return _timer1_csr;}else if(address==0x09){return (_timer1_frc>>8)&0xff;}else if(address==0x0A){return _timer1_frc&0xff;}else if(address==0x0B){return (_timer1_ocr>>8)&0xff;}else if(address==0x0C){return _timer1_ocr&0xff;}else if(address==0x10){return _sci_rmcr;}else if(address==0x11){if((_sci_trcsr&0x80)!==0){_sci_rdrf_read=true;}
return _sci_trcsr;}else if(address==0x12){if(_sci_rdrf_read){_sci_trcsr&=~0xc0;_sci_rdrf_read=false;_sci_rx_cooldown=getSciByteTicks();}
return _sci_rdr;}else if(address==0x13){return _sci_tdr;}else if(address==0x1B){return _timer2_csr;}else if(address==0x1C){return _timer2_tconr;}
return 0;}
function processorWrite(address,data){if(address==0x17){_port6proc=data;var newp6=((_port6proc&_port6ddr)+(_port6actual&(_port6ddr^0xff)))&0xff;if(newp6!=_port6actual){_port6actual=newp6;writePort2or6();}}else if(address==0x16){if(data!=_port6ddr){_port6ddr=data;_port6actual=((_port6proc&_port6ddr)+(_port6actual&(_port6ddr^0xff)))&0xff;writePort2or6();}}else if(address==0x1){if(data!=_port2ddr){_port2ddr=data;var newp2=((_port2proc&_port2ddr)+(_port2actual&(_port2ddr^0xff)))&0xff;if(_port2actual!=newp2){_port2actual=newp2;}
writePort2or6();tryFeedNextRxByte();}}else if(address==0x3){_port2proc=data;var newp2=((_port2proc&_port2ddr)+(_port2actual&(_port2ddr^0xff)))&0xff;if(_port2actual!=newp2){_port2actual=newp2;writePort2or6();tryFeedNextRxByte();}}else if(address==0x14){_port5rcr=data;}else if(address==0x08){_timer1_csr=data;}else if(address==0x09){_timer1_frc=(_timer1_frc&0xff)+((data&0xff)<<8);}else if(address==0x0A){_timer1_frc=(_timer1_frc&0xff00)+(data&0xff);}else if(address==0x0B){_timer1_ocr=(_timer1_ocr&0xff)+((data&0xff)<<8);}else if(address==0x0C){_timer1_ocr=(_timer1_ocr&0xff00)+(data&0xff);}else if(address==0x10){_sci_rmcr=(_sci_rmcr&0x80)|(data&0x7f);notifySerialConfig();}else if(address==0x11){var prevRe=_sci_trcsr&0x08;_sci_trcsr=(_sci_trcsr&0xc0)|0x20|(data&0x1f);if((data&0x08)===0){_sci_trcsr&=~0xc0;_sci_rdrf_read=false;}else if(prevRe===0){tryFeedNextRxByte();}
notifySerialConfig();}else if(address==0x13){_sci_tdr=data&0xff;if((_sci_trcsr&0x02)!==0){var is7Bit=(_memory.read(0x2174)===0x7e)&&((_memory.read(0x2152)&0xff)===0);var txByte=is7Bit?(data&0x7f):(data&0xff);_sci_tx_count++;if(typeof _this.serialTxCallback==="function"){_this.serialTxCallback(txByte);}}}else if(address==0x1B){_timer2_csr=data&0xff;notifySerialConfig();}else if(address==0x1C){_timer2_tconr=data&0xff;notifySerialConfig();}}
this.setPack=function(pack,slot)
{if(slot>=0&&slot<=2&&_packs[slot]!==pack){_packs[slot]=pack;if(pack&&typeof pack.reset==="function"){pack.reset();}}}
this.isSwitchedOff=function(){return _switched_off;}
this.getTicksSinceNMI=function(){return _ticksSinceNMI;}
this.switchOff=function(){var wasNmiWakeup=_isNmiCounterWakeup;_isNmiCounterWakeup=false;_switched_off=true;_NMItoCtr=true;_sca_alarmhigh=false;_buzzerLatchState=0;_buzzerEvents.length=0;_display.switchOff();this.onSwitchOnOff(false,wasNmiWakeup);}
this.switchOn=function(isNmiWakeup){_isNmiCounterWakeup=!!isNmiWakeup;_switched_off=false;_NMItoCtr=true;_memory.resetBank();if(!_isNmiCounterWakeup){_display.switchOn();}else if(_display&&typeof _display.triggerNmiFlash==="function"){_display.triggerNmiFlash(50);}
this.onSwitchOnOff(true,_isNmiCounterWakeup);}
this.wakeFromNmiToActive=function(){var wasNmi=_isNmiCounterWakeup;_isNmiCounterWakeup=false;if(_display&&!_display.isOn()){_display.turnOn(true);}
if(wasNmi){this.onSwitchOnOff(true,false);}}
function writePort2or6(){var control=_port6actual&0x0f;if((_port2ddr&0xff)!=0xff)control|=PackPin.P2DDR;if(_sca_alarmhigh)control|=PackPin.SVPP;if(_vpp21_charged)control|=PackPin.V21V;var write=false;if((_port6actual&0x80)!=0||(_port6ddr&0x80)==0){_packs[0].reset();_packs[1].reset();_packs[2].reset();}else{var selB=(_port6actual&0x10)==0&&(_port6ddr&0x10)!=0;var selC=(_port6actual&0x20)==0&&(_port6ddr&0x20)!=0;var selD=(_port6actual&0x40)==0&&(_port6ddr&0x40)!=0;var w0=_packs[0].writeControlPort(selB?(control|PackPin.CS):control,_port2actual);if(selB){write|=w0;_slotActivityMask|=w0?0x10:0x01;}
var w1=_packs[1].writeControlPort(selC?(control|PackPin.CS):control,_port2actual);if(selC){write|=w1;_slotActivityMask|=w1?0x20:0x02;}
var topControl=(control&~PackPin.SVPP)|PackPin.SPGM_B;var w2=_packs[2].writeControlPort(selD?(topControl|PackPin.CS):topControl,_port2actual);if(selD){write|=w2;_slotActivityMask|=w2?0x40:0x04;}}
var diff2=_port2actual^_lastPinPort2;if(diff2!==0){_pinChangedPort2[0]|=diff2;_pinChangedPort2[1]|=diff2;_pinChangedPort2[2]|=diff2;_lastPinPort2=_port2actual;}
var diff6=_port6actual^_lastPinPort6;if(diff6!==0){_pinChangedPort6[0]|=diff6;_pinChangedPort6[1]|=diff6;_pinChangedPort6[2]|=diff6;_lastPinPort6=_port6actual;}
var packsPoweredNow=(_port6actual&0x80)===0&&(_port6ddr&0x80)!==0;if(packsPoweredNow!==_lastPacksPowered){_pinChangedSvcc[0]=_pinChangedSvcc[1]=_pinChangedSvcc[2]=true;_lastPacksPowered=packsPoweredNow;}
var selMaskNow=packsPoweredNow?((((_port6actual&0x10)===0&&(_port6ddr&0x10)!==0)?1:0)|
(((_port6actual&0x20)===0&&(_port6ddr&0x20)!==0)?2:0)|
(((_port6actual&0x40)===0&&(_port6ddr&0x40)!==0)?4:0)):0;_pinChangedSlotSelMask|=(selMaskNow^_lastSlotSelMask);_lastSlotSelMask=selMaskNow;var svppNow=_sca_alarmhigh||_vpp21_charged;if(svppNow||svppNow!==_lastSvppState){_pinChangedSvpp[0]=_pinChangedSvpp[1]=_pinChangedSvpp[2]=true;_lastSvppState=svppNow;}
if(_vpp21_charged&&write){_vpp21_charged=false;}}
function readPort2(){if((_port6actual&0x80)==0&&(_port6ddr&0x80)!=0&&(_port2ddr&0xff)!=0xff){var r=0;if((_port6actual&0x10)==0&&(_port6ddr&0x10)!=0){r|=_packs[0].readDataBus();_slotActivityMask|=0x01;}
if((_port6actual&0x20)==0&&(_port6ddr&0x20)!=0){r|=_packs[1].readDataBus();_slotActivityMask|=0x02;}
if((_port6actual&0x40)==0&&(_port6ddr&0x40)!=0){var dBus;if((_port6actual&0x08)!=0){dBus=0xff;if(_sci_dsr)dBus&=~0x02;if(_sci_cts)dBus&=~0x04;}else{dBus=_packs[2].readDataBus();}
r|=dBus;_slotActivityMask|=0x04;}
_port2actual=((_port2proc&_port2ddr)+(r&(_port2ddr^0xff)))&0xff;var diff2=_port2actual^_lastPinPort2;if(diff2!==0){_pinChangedPort2[0]|=diff2;_pinChangedPort2[1]|=diff2;_pinChangedPort2[2]|=diff2;_lastPinPort2=_port2actual;}}}
this.consumeSlotActivity=function(){var mask=_slotActivityMask;_slotActivityMask=0;return mask;};this.consumeSlotPinState=function(slotIndex){var idx=(slotIndex>=0&&slotIndex<=2)?slotIndex:0;var slotBit=idx===0?0x10:(idx===1?0x20:0x40);var packsPowered=(_port6actual&0x80)===0&&(_port6ddr&0x80)!==0;var slotSelected=packsPowered&&(_port6actual&slotBit)===0&&(_port6ddr&slotBit)!==0;var p2=_port2actual;var p6=_port6actual;var ch2=_pinChangedPort2[idx];var ch6=_pinChangedPort6[idx];var svccChanged=_pinChangedSvcc[idx];var svppChanged=_pinChangedSvpp[idx];var slotMaskBit=1<<idx;var slotSelChanged=(_pinChangedSlotSelMask&slotMaskBit)!==0;_pinChangedPort2[idx]=0;_pinChangedPort6[idx]=0;_pinChangedSvcc[idx]=false;_pinChangedSvpp[idx]=false;_pinChangedSlotSelMask&=~slotMaskBit;var svpp=idx!==2&&(_sca_alarmhigh||_vpp21_charged);var spgmB=idx===2?true:(p6&0x04)!==0;return {powered:packsPowered,svccChanged:svccChanged,svppChanged:slotIndex!==2&&svppChanged,slotSelectedChanged:slotSelChanged,selected:slotSelected,p2:p2,p6:p6,ch2:ch2,ch6:ch6,slotBit:slotBit,spgmB:spgmB,svpp:svpp,onPressed:typeof _this.isOnPressed==='function'?_this.isOnPressed():false};};this.incStandbyTicks=function(n){_ticksSinceNMI+=n;}
this.beginAudioFrame=function(){_buzzerFrameStartTick=_totalBusTicks;_buzzerFrameInitialState=_buzzerLatchState;_buzzerEvents.length=0;};this.consumeAudioFrame=function(){_buzzerFrameOut.startState=_buzzerFrameInitialState;_buzzerFrameOut.totalTicks=_totalBusTicks-_buzzerFrameStartTick;_buzzerFrameOut.events=_buzzerEvents.length>0?_buzzerEvents:_buzzerEmptyEvents;return _buzzerFrameOut;};this.incFrame=function(n){_totalBusTicks+=n;_timer1_frc=(_timer1_frc+n)&0xffff;if(_timer1_frc>=_timer1_ocr){_OCIdue=true;_timer1_frc=0;}
_ticksSinceNMI+=n;if(_sci_rx_cooldown>0){_sci_rx_cooldown-=n;if(_sci_rx_cooldown<=0){_sci_rx_cooldown=0;tryFeedNextRxByte();}}else if(_sci_rx_queue.length>0&&(_sci_trcsr&0x88)===0x08){tryFeedNextRxByte();}}
this.isSCIdue=function(){if(((_sci_trcsr&0xc0)!==0&&(_sci_trcsr&0x10)!==0)||
((_sci_trcsr&0x20)!==0&&(_sci_trcsr&0x04)!==0)){return true;}
return false;}
this.receiveSerialBytes=function(bytes){if(!bytes)return;var maxQueue=4096;for(var i=0;i<bytes.length;i++){if(_sci_rx_queue.length>=maxQueue)break;_sci_rx_queue.push(bytes[i]&0xff);}
tryFeedNextRxByte();}
this.receiveSerialByte=function(b){if(_sci_rx_queue.length<4096){_sci_rx_queue.push(b&0xff);}
tryFeedNextRxByte();}
this.clearSerialRxQueue=function(){_sci_rx_queue.length=0;_sci_rx_cooldown=0;}
this.setSerialLines=function(cts,dsr){if(typeof cts==="boolean")_sci_cts=cts;if(typeof dsr==="boolean")_sci_dsr=dsr;}
this.getSerialState=function(){var hasCommsDriver=(_memory.read(0x2174)===0x7e);var parityCode=hasCommsDriver?(_memory.read(0x2151)&0xff):0;var bitsCode=hasCommsDriver?(_memory.read(0x2152)&0xff):1;var stopCode=hasCommsDriver?(_memory.read(0x2153)&0xff):0;var handCode=hasCommsDriver?(_memory.read(0x2154)&0xff):2;var parityNames=["None","Odd","Even","Mark","Space"];return {baudRate:getSciBaudRate(),dataBits:bitsCode===0?7:8,stopBits:stopCode===0?1:2,parity:parityNames[parityCode]||"None",parityCode:parityCode,handshaking:handCode,rmcr:_sci_rmcr,trcsr:_sci_trcsr,tcsr3:_timer2_csr,tconr:_timer2_tconr,rxEnabled:(_sci_trcsr&0x08)!==0,txEnabled:(_sci_trcsr&0x02)!==0,rtsReady:isPsionRtsReady(),ctsReady:_sci_cts,dsrReady:_sci_dsr,rxQueueLength:_sci_rx_queue.length,txCount:_sci_tx_count,rxCount:_sci_rx_count,commsDriverInstalled:hasCommsDriver};}
this.resetSerialCounters=function(){_sci_tx_count=0;_sci_rx_count=0;_sci_rx_queue.length=0;}
this.isOnPressed=function(){return _keyboard?_keyboard.isOnPressed():false;}
this.isOCIdue=function(){if(!_OCIdue)return false;_OCIdue=false;if(_switched_off&&_keyboard.isOnPressed()){this.switchOn();}
return (_timer1_csr&8)!=0;}
this.setClockAtNMI=false;this.clockCallback=function(){};this.nmiWakeupCallback=null;this.isNMIdue=function(){if(_ticksSinceNMI<921600-35)return false;_ticksSinceNMI=0;if(_NMItoCtr){_keyboard.incrementCounter();if(_keyboard.counterHasOverflowed()){this.switchOn(true);if(typeof this.nmiWakeupCallback==="function"){this.nmiWakeupCallback();}}
return false;}
if(this.setClockAtNMI){this.setClockAtNMI=false;setClockToCurrent();this.clockCallback();}
return true;}
function setClockToCurrent(){if(_nonDST===undefined)prepareDaylightSaving();var cmxp=(_memory.read(0xffe8)&0xf)<8;var currentdate=new Date();if(!cmxp&&currentdate.getTimezoneOffset()!=_nonDST){currentdate=new Date(Date.now()-3600000);_memory.write(0x20A6,_memory.read(0x20A6)|0x80);}
var data=[currentdate.getFullYear()-1900,currentdate.getMonth(),currentdate.getDate()-1,currentdate.getHours(),currentdate.getMinutes(),currentdate.getSeconds()];if(cmxp)data[0]%=28;for(var i=0;i<data.length;i++){_memory.write(0x20c5+i,data[i]);}}
var _nonDST;function prepareDaylightSaving(){var arr=[];var d=new Date();for(var i=0;i<365;i+=4){d.setDate(i);arr.push(d.getTimezoneOffset());}
_nonDST=Math.max.apply(null,arr);}
function getKeyStat(){return _memory.read(0x7B)&0xFF;}
function setKeyStat(val){_memory.write(0x7B,val&0xFF);}
function injectChar(charCode){if(_switched_off)return false;var nbuf=_memory.read(0x74)&0xFF;if(nbuf>=16)return false;var head=_memory.read(0x73)&0xFF;var idx=(head+nbuf)&0x0F;_memory.write(0x20B0+idx,charCode&0xFF);_memory.write(0x74,nbuf+1);return true;}
this.getSnapshotData=function(arr){var arr2=[_switched_off?1:0,0,_OCIdue?1:0,_NMItoCtr?1:0,_sca_alarmhigh?1:0,_vpp21_charged?1:0,_port2proc,_port2actual,_port2ddr,_port6proc,_port6actual,_port6ddr,_port5rcr,_timer1_ocr>>8,_timer1_ocr&0xff,_timer1_frc>>8,_timer1_frc&0xff,_timer1_csr,_ticksSinceNMI>>16,(_ticksSinceNMI>>8)&0xff,_ticksSinceNMI&0xff,_sci_rmcr,_sci_trcsr,_timer2_csr,_timer2_tconr];var ln=arr.length;for(var i=0;i<arr2.length;i++)arr[ln++]=arr2[i];}
this.applySnapshotData=function(snapshot,version){_switched_off=snapshot.readByte()!=0;snapshot.readByte();_OCIdue=snapshot.readByte()!=0;_NMItoCtr=snapshot.readByte()!=0;_sca_alarmhigh=snapshot.readByte()!=0;_buzzerLatchState=_sca_alarmhigh?1:0;_buzzerEvents.length=0;_vpp21_charged=snapshot.readByte()!=0;_port2proc=snapshot.readByte();_port2actual=snapshot.readByte();_port2ddr=snapshot.readByte();_port6proc=snapshot.readByte();_port6actual=snapshot.readByte();_port6ddr=snapshot.readByte();_port5rcr=snapshot.readByte();_timer1_ocr=snapshot.readWord();_timer1_frc=snapshot.readWord();_timer1_csr=snapshot.readByte();_ticksSinceNMI=snapshot.readByte();_ticksSinceNMI=(_ticksSinceNMI<<8)+snapshot.readByte();_ticksSinceNMI=(_ticksSinceNMI<<8)+snapshot.readByte();if(version>=2){_sci_rmcr=snapshot.readByte();_sci_trcsr=snapshot.readByte();_timer2_csr=snapshot.readByte();_timer2_tconr=snapshot.readByte();_sci_rdrf_read=false;_sci_rx_cooldown=0;_sci_rx_queue.length=0;}}
_display.switchOff();_memory.resetBank();_keyboard.getKeyStat=getKeyStat;_keyboard.setKeyStat=setKeyStat;_keyboard.injectChar=injectChar;}