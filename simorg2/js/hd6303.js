'use strict';function HD6303(bus){var _bus=bus;var _sleep=true;var _telemetryActiveTicks=0;var _telemetryTotalTicks=0;var F_C=0x01;var F_V=0x02;var F_Z=0x04;var F_N=0x08;var F_I=0x10;var F_H=0x20;var _A=0;var _B=0;var _X=0;var fH=false,fI=false,fN=false;var fZ=false,fC=false,fV=false;var _SP=0,_PC=0;function A(){return _A;}
function setA(bite){_A=bite&0xff;}
function B(){return _B;}
function setB(bite){_B=bite&0xff;}
function D(){return (_A<<8)+_B;}
function setD(word){setA(word>>8);setB(word);}
function X(){return _X;}
function setX(word){_X=word&0xffff;}
function PC(){return _PC;}
function setPC(word){_PC=word&0xffff;}
function SP(){return _SP;}
function setSP(word){_SP=word&0xffff;}
function setH(f){fH=f;}
function setI(f){fI=f;}
function setN(f){fN=f;}
function setZ(f){fZ=f;}
function setV(f){fV=f;}
function setC(f){fC=f;}
function Hset(){return fH;}
function Iset(){return fI;}
function Nset(){return fN;}
function Zset(){return fZ;}
function Vset(){return fV;}
function Cset(){return fC;}
function P(){return ((Hset()?F_H:0)|
(Iset()?F_I:0)|
(Nset()?F_N:0)|
(Zset()?F_Z:0)|
(Cset()?F_C:0)|
(Vset()?F_V:0)|
0xc0);}
function setP(bite){setH((bite&F_H)!=0);setI((bite&F_I)!=0);setN((bite&F_N)!=0);setZ((bite&F_Z)!=0);setC((bite&F_C)!=0);setV((bite&F_V)!=0);}
function peekb(addr){return _bus.read(addr&0xffff)&0xff;}
function pokeb(addr,newByte){_bus.write(addr&0xffff,newByte&0xff);}
function pokew(addr,word){pokeb(addr,word>>8);pokeb(addr+1,word);}
function peekw(addr){var t=peekb(addr)<<8;t+=peekb(addr+1);return t;}
function pushw(word){setSP(SP()-2);pokew(SP(),word);}
function popw(){var t=peekw(SP());setSP(SP()+2);return t;}
function pushb(b){setSP(SP()-1);pokeb(SP(),b);}
function popb(){var t=peekb(SP());setSP(SP()+1);return t;}
function nxtpcb(){var t=peekb(PC());setPC(PC()+1);return t;}
function nxtpcw(){var t=peekw(PC());setPC(PC()+2);return t;}
function resetForBoot(){setPC(peekw(0xfffe));setSP(0);setD(0);setX(0);setP(255);_sleep=false;console.log("resetting hd6303");}
this.onSwitchOnOff=function(){if(_bus.isSwitchedOff()){_sleep=true;}else{resetForBoot();}}
this.isSleeping=function(){return _sleep;}
this.consumeCpuStats=function(){var active=_telemetryActiveTicks;var total=_telemetryTotalTicks;_telemetryActiveTicks=0;_telemetryTotalTicks=0;return {activeTicks:active,totalTicks:total};};var _onAlarm=null;this.setOnAlarm=function(callback){_onAlarm=callback;}
this.prepareStandby=function(){if(!this.hasValidStack()||SP()===0)return;if(peekw(0x2056)<0x8000)return;pushw(PC());pokew(0x2067,SP());pokew(0x005c,0x0800);}
this.wake=function(){_sleep=false;}
function dointerrupt(m){pushw(PC());pushw(X());pushb(A());pushb(B());pushb(P());setI(true);setPC(peekw(m));return 11;}
this.execute=function(ticksToExecute){var executedTicks=0;while(ticksToExecute>0){var ticks=0;if(_bus.isSwitchedOff()&&!_bus.isOnPressed()){var ticksToNMI=Math.max(1,(921600-35)-_bus.getTicksSinceNMI());var fastTicks=Math.min(ticksToExecute,ticksToNMI);if(fastTicks>0){_bus.incStandbyTicks(fastTicks);_telemetryTotalTicks+=fastTicks;ticksToExecute-=fastTicks;executedTicks+=fastTicks;if(_bus.isNMIdue()){if(!_bus.isSwitchedOff()){ticks+=dointerrupt(0xfffc);executedTicks+=ticks;_sleep=false;if(ticksToExecute>46000)ticksToExecute=46000;}}
continue;}}
if(_bus.isNMIdue()){ticks+=dointerrupt(0xfffc);_sleep=false;}
if(!Iset()&&_bus.isOCIdue()){ticks+=dointerrupt(0xfff4);_sleep=false;}
else if(!Iset()&&_bus.isSCIdue()){ticks+=dointerrupt(0xfff0);_sleep=false;}
if((SP()>0&&SP()<0x00e0)||(SP()>=0x100&&SP()<0x400)||SP()>0x8000){console.log("Stack error!  SP="+SP());_bus.switchOff();break;}
var wasIdle=_sleep||_bus.isSwitchedOff();var inst=wasIdle?1:nxtpcb();ticks++;switch(inst){case 0:{ticks+=dointerrupt(0xffee);break;}
case 1:{break;}
case 4:{setD(lsr(D()));break;}
case 5:{setD(asl16(D()));break;}
case 6:{setP(A());break;}
case 7:{setA(P());break;}
case 8:{setX(X()+1);setZ(X()==0);break;}
case 9:{setX(X()-1);setZ(X()==0);break;}
case 10:{setV(false);break;}
case 11:{setV(true);break;}
case 12:{setC(false);break;}
case 13:{setC(true);break;}
case 14:{setI(false);break;}
case 15:{setI(true);break;}
case 16:{setA(sub8(A(),B()));break;}
case 17:{sub8(A(),B());break;}
case 22:{setB(ld8(A()));break;}
case 23:{setA(ld8(B()));break;}
case 24:{var x=X();setX(D());setD(x);ticks++;break;}
case 25:{daa();ticks++;break;}
case 26:{ticks+=3;_sleep=true;break;}
case 27:{setA(add8(A(),B()));break;}
case 32:{var d=nxtpcb();if(d>=0x80)d-=0x100;setPC(PC()+d);ticks+=2;break;}
case 33:{nxtpcb();ticks+=2;break;}
case 34:{var d=nxtpcb();if(!Cset()&&!Zset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 35:{var d=nxtpcb();if(Cset()||Zset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 36:{var d=nxtpcb();if(!Cset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 37:{var d=nxtpcb();if(Cset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 38:{var d=nxtpcb();if(!Zset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 39:{var d=nxtpcb();if(Zset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 40:{var d=nxtpcb();if(!Vset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 41:{var d=nxtpcb();if(Vset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 42:{var d=nxtpcb();if(!Nset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 43:{var d=nxtpcb();if(Nset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 44:{var d=nxtpcb();if(Nset()==Vset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 45:{var d=nxtpcb();if(Nset()!=Vset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 46:{var d=nxtpcb();if(Nset()==Vset()&&!Zset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 47:{var d=nxtpcb();if(Nset()!=Vset()||Zset()){if(d>=0x80)d-=0x100;setPC(PC()+d);}
ticks+=2;break;}
case 48:{setX(SP());break;}
case 49:{setSP(SP()+1);break;}
case 50:{setA(popb());ticks+=2;break;}
case 51:{setB(popb());ticks+=2;break;}
case 52:{setSP(SP()-1);break;}
case 53:{setSP(X());break;}
case 54:{pushb(A());ticks+=3;break;}
case 55:{pushb(B());ticks+=3;break;}
case 56:{setX(popw());ticks+=3;break;}
case 57:{setPC(popw());ticks+=4;break;}
case 58:{setX(X()+B());break;}
case 59:{setP(popb());setB(popb());setA(popb());setX(popw());setPC(popw());ticks+=9;break;}
case 60:{pushw(X());ticks+=4;break;}
case 61:{setD(A()*B());setC((B()&0x80)!=0);ticks+=6;break;}
case 62:{ticks+=8;break;}
case 63:{if(peekb(PC())===13){if(_bus&&typeof _bus.wakeFromNmiToActive==="function"){_bus.wakeFromNmiToActive();}
if(_onAlarm){try{_onAlarm();}catch(e){console.error("Error in onAlarm handler:",e);}}}
ticks+=dointerrupt(0xfffa);break;}
case 64:{setA(neg8(A()));break;}
case 67:{setA(com8(A()));break;}
case 68:{setA(lsr(A()));break;}
case 70:{setA(ror8(A()));break;}
case 71:{setA(asr8(A()));break;}
case 72:{setA(asl8(A()));break;}
case 73:{setA(rol8(A()));break;}
case 74:{setA(dec8(A()));break;}
case 76:{setA(inc8(A()));break;}
case 77:{tst8(A());break;}
case 79:{setA(clr8());break;}
case 80:{setB(neg8(B()));break;}
case 83:{setB(com8(B()));break;}
case 84:{setB(lsr(B()));break;}
case 86:{setB(ror8(B()));break;}
case 87:{setB(asr8(B()));break;}
case 88:{setB(asl8(B()));break;}
case 89:{setB(rol8(B()));break;}
case 90:{setB(dec8(B()));break;}
case 92:{setB(inc8(B()));break;}
case 93:{tst8(B());break;}
case 95:{setB(clr8());break;}
case 96:{var m=X()+nxtpcb();pokeb(m,neg8(peekb(m)));ticks+=5;break;}
case 97:{var b=nxtpcb();var m=X()+nxtpcb();pokeb(m,and8(b,peekb(m)));ticks+=6;break;}
case 98:{var b=nxtpcb();var m=X()+nxtpcb();pokeb(m,or8(b,peekb(m)));ticks+=6;break;}
case 99:{var m=X()+nxtpcb();pokeb(m,com8(peekb(m)));ticks+=5;break;}
case 100:{var m=X()+nxtpcb();pokeb(m,lsr(peekb(m)));ticks+=5;break;}
case 101:{var b=nxtpcb();var m=X()+nxtpcb();pokeb(m,eor8(b,peekb(m)));ticks+=6;break;}
case 102:{var m=X()+nxtpcb();pokeb(m,ror8(peekb(m)));ticks+=5;break;}
case 103:{var m=X()+nxtpcb();pokeb(m,asr8(peekb(m)));ticks+=5;break;}
case 104:{var m=X()+nxtpcb();pokeb(m,asl8(peekb(m)));ticks+=5;break;}
case 105:{var m=X()+nxtpcb();pokeb(m,rol8(peekb(m)));ticks+=5;break;}
case 106:{var m=X()+nxtpcb();pokeb(m,dec8(peekb(m)));ticks+=5;break;}
case 107:{var b=nxtpcb();var m=X()+nxtpcb();and8(b,peekb(m));ticks+=4;break;}
case 108:{var m=X()+nxtpcb();pokeb(m,inc8(peekb(m)));ticks+=5;break;}
case 109:{var m=X()+nxtpcb();tst8(peekb(m));ticks+=3;break;}
case 110:{var m=X()+nxtpcb();setPC(m);ticks+=2;break;}
case 111:{var m=X()+nxtpcb();pokeb(m,clr8());ticks+=4;break;}
case 112:{var m=nxtpcw();pokeb(m,neg8(peekb(m)));ticks+=5;break;}
case 113:{var b=nxtpcb();var m=nxtpcb();pokeb(m,and8(b,peekb(m)));ticks+=5;break;}
case 114:{var b=nxtpcb();var m=nxtpcb();pokeb(m,or8(b,peekb(m)));ticks+=5;break;}
case 115:{var m=nxtpcw();pokeb(m,com8(peekb(m)));ticks+=5;break;}
case 116:{var m=nxtpcw();pokeb(m,lsr(peekb(m)));ticks+=5;break;}
case 117:{var b=nxtpcb();var m=nxtpcb();pokeb(m,eor8(b,peekb(m)));ticks+=5;break;}
case 118:{var m=nxtpcw();pokeb(m,ror8(peekb(m)));ticks+=5;break;}
case 119:{var m=nxtpcw();pokeb(m,asr8(peekb(m)));ticks+=5;break;}
case 120:{var m=nxtpcw();pokeb(m,asl8(peekb(m)));ticks+=5;break;}
case 121:{var m=nxtpcw();pokeb(m,rol8(peekb(m)));ticks+=5;break;}
case 122:{var m=nxtpcw();pokeb(m,dec8(peekb(m)));ticks+=5;break;}
case 123:{var b=nxtpcb();var m=nxtpcb();and8(b,peekb(m));ticks+=3;break;}
case 124:{var m=nxtpcw();pokeb(m,inc8(peekb(m)));ticks+=5;break;}
case 125:{var m=nxtpcw();tst8(peekb(m));ticks+=3;break;}
case 126:{var m=nxtpcw();setPC(m);ticks+=2;break;}
case 127:{var m=nxtpcw();pokeb(m,clr8());ticks+=4;break;}
case 128:{var m=nxtpcb();setA(sub8(A(),m));ticks++;break;}
case 129:{var m=nxtpcb();sub8(A(),m);ticks++;break;}
case 130:{var m=nxtpcb();setA(sbc8(A(),m));ticks++;break;}
case 131:{var m=nxtpcw();setD(sub16(D(),m));ticks+=2;break;}
case 132:{var m=nxtpcb();setA(and8(A(),m));ticks++;break;}
case 133:{var m=nxtpcb();and8(A(),m);ticks++;break;}
case 134:{var m=nxtpcb();setA(ld8(m));ticks++;break;}
case 136:{var m=nxtpcb();setA(eor8(A(),m));ticks++;break;}
case 137:{var m=nxtpcb();setA(adc8(A(),m));ticks++;break;}
case 138:{var m=nxtpcb();setA(or8(A(),m));ticks++;break;}
case 139:{var m=nxtpcb();setA(add8(A(),m));ticks++;break;}
case 140:{var m=nxtpcw();sub16(X(),m);ticks+=2;break;}
case 141:{var d=nxtpcb();pushw(PC());if(d>=0x80)d-=0x100;setPC(PC()+d);ticks+=4;break;}
case 142:{var m=nxtpcw();setSP(ld16(m));ticks+=2;break;}
case 144:{var m=peekb(nxtpcb());setA(sub8(A(),m));ticks+=2;break;}
case 145:{var m=peekb(nxtpcb());sub8(A(),m);ticks+=2;break;}
case 146:{var m=peekb(nxtpcb());setA(sbc8(A(),m));ticks+=2;break;}
case 147:{var m=peekw(nxtpcb());setD(sub16(D(),m));ticks+=3;break;}
case 148:{var m=peekb(nxtpcb());setA(and8(A(),m));ticks+=2;break;}
case 149:{var m=peekb(nxtpcb());and8(A(),m);ticks+=2;break;}
case 150:{var m=peekb(nxtpcb());setA(ld8(m));ticks+=2;break;}
case 151:{var m=nxtpcb();pokeb(m,ld8(A()));ticks+=2;break;}
case 152:{var m=peekb(nxtpcb());setA(eor8(A(),m));ticks+=2;break;}
case 153:{var m=peekb(nxtpcb());setA(adc8(A(),m));ticks+=2;break;}
case 154:{var m=peekb(nxtpcb());setA(or8(A(),m));ticks+=2;break;}
case 155:{var m=peekb(nxtpcb());setA(add8(A(),m));ticks+=2;break;}
case 156:{var m=peekw(nxtpcb());sub16(X(),m);ticks+=3;break;}
case 157:{var m=nxtpcb();pushw(PC());setPC(m);ticks+=4;break;}
case 158:{var m=peekw(nxtpcb());setSP(ld16(m));ticks+=3;break;}
case 159:{var m=nxtpcb();pokew(m,ld16(SP()));ticks+=3;break;}
case 160:{var m=peekb(X()+nxtpcb());setA(sub8(A(),m));ticks+=3;break;}
case 161:{var m=peekb(X()+nxtpcb());sub8(A(),m);ticks+=3;break;}
case 162:{var m=peekb(X()+nxtpcb());setA(sbc8(A(),m));ticks+=3;break;}
case 163:{var m=peekw(X()+nxtpcb());setD(sub16(D(),m));ticks+=4;break;}
case 164:{var m=peekb(X()+nxtpcb());setA(and8(A(),m));ticks+=3;break;}
case 165:{var m=peekb(X()+nxtpcb());and8(A(),m);ticks+=3;break;}
case 166:{var m=peekb(X()+nxtpcb());setA(ld8(m));ticks+=3;break;}
case 167:{var m=X()+nxtpcb();pokeb(m,ld8(A()));ticks+=3;break;}
case 168:{var m=peekb(X()+nxtpcb());setA(eor8(A(),m));ticks+=3;break;}
case 169:{var m=peekb(X()+nxtpcb());setA(adc8(A(),m));ticks+=3;break;}
case 170:{var m=peekb(X()+nxtpcb());setA(or8(A(),m));ticks+=3;break;}
case 171:{var m=peekb(X()+nxtpcb());setA(add8(A(),m));ticks+=3;break;}
case 172:{var m=peekw(X()+nxtpcb());sub16(X(),m);ticks+=4;break;}
case 173:{var m=X()+nxtpcb();pushw(PC());setPC(m);ticks+=4;break;}
case 174:{var m=peekw(X()+nxtpcb());setSP(ld16(m));ticks+=4;break;}
case 175:{var m=X()+nxtpcb();pokew(m,ld16(SP()));ticks+=4;break;}
case 176:{var m=peekb(nxtpcw());setA(sub8(A(),m));ticks+=3;break;}
case 177:{var m=peekb(nxtpcw());sub8(A(),m);ticks+=3;break;}
case 178:{var m=peekb(nxtpcw());setA(sbc8(A(),m));ticks+=3;break;}
case 179:{var m=peekw(nxtpcw());setD(sub16(D(),m));ticks+=4;break;}
case 180:{var m=peekb(nxtpcw());setA(and8(A(),m));ticks+=3;break;}
case 181:{var m=peekb(nxtpcw());and8(A(),m);ticks+=3;break;}
case 182:{var m=peekb(nxtpcw());setA(ld8(m));ticks+=3;break;}
case 183:{var m=nxtpcw();pokeb(m,ld8(A()));ticks+=3;break;}
case 184:{var m=peekb(nxtpcw());setA(eor8(A(),m));ticks+=3;break;}
case 185:{var m=peekb(nxtpcw());setA(adc8(A(),m));ticks+=3;break;}
case 186:{var m=peekb(nxtpcw());setA(or8(A(),m));ticks+=3;break;}
case 187:{var m=peekb(nxtpcw());setA(add8(A(),m));ticks+=3;break;}
case 188:{var m=peekw(nxtpcw());sub16(X(),m);ticks+=4;break;}
case 189:{var m=nxtpcw();pushw(PC());setPC(m);ticks+=5;break;}
case 190:{var m=peekw(nxtpcw());setSP(ld16(m));ticks+=4;break;}
case 191:{var m=nxtpcw();pokew(m,ld16(SP()));ticks+=4;break;}
case 192:{var m=nxtpcb();setB(sub8(B(),m));ticks++;break;}
case 193:{var m=nxtpcb();sub8(B(),m);ticks++;break;}
case 194:{var m=nxtpcb();setB(sbc8(B(),m));ticks++;break;}
case 195:{var m=nxtpcw();setD(add16(D(),m));ticks+=2;break;}
case 196:{var m=nxtpcb();setB(and8(B(),m));ticks++;break;}
case 197:{var m=nxtpcb();and8(B(),m);ticks++;break;}
case 198:{var m=nxtpcb();setB(ld8(m));ticks++;break;}
case 200:{var m=nxtpcb();setB(eor8(B(),m));ticks++;break;}
case 201:{var m=nxtpcb();setB(adc8(B(),m));ticks++;break;}
case 202:{var m=nxtpcb();setB(or8(B(),m));ticks++;break;}
case 203:{var m=nxtpcb();setB(add8(B(),m));ticks++;break;}
case 204:{var m=nxtpcw();setD(ld16(m));ticks+=2;break;}
case 206:{var m=nxtpcw();setX(ld16(m));ticks+=2;break;}
case 208:{var m=peekb(nxtpcb());setB(sub8(B(),m));ticks+=2;break;}
case 209:{var m=peekb(nxtpcb());sub8(B(),m);ticks+=2;break;}
case 210:{var m=peekb(nxtpcb());setB(sbc8(B(),m));ticks+=2;break;}
case 211:{var m=peekw(nxtpcb());setD(add16(D(),m));ticks+=3;break;}
case 212:{var m=peekb(nxtpcb());setB(and8(B(),m));ticks+=2;break;}
case 213:{var m=peekb(nxtpcb());and8(B(),m);ticks+=2;break;}
case 214:{var m=peekb(nxtpcb());setB(ld8(m));ticks+=2;break;}
case 215:{var m=nxtpcb();pokeb(m,ld8(B()));ticks+=2;break;}
case 216:{var m=peekb(nxtpcb());setB(eor8(B(),m));ticks+=2;break;}
case 217:{var m=peekb(nxtpcb());setB(adc8(B(),m));ticks+=2;break;}
case 218:{var m=peekb(nxtpcb());setB(or8(B(),m));ticks+=2;break;}
case 219:{var m=peekb(nxtpcb());setB(add8(B(),m));ticks+=2;break;}
case 220:{var m=peekw(nxtpcb());setD(ld16(m));ticks+=3;break;}
case 221:{var m=nxtpcb();pokew(m,ld16(D()));ticks+=3;break;}
case 222:{var m=peekw(nxtpcb());setX(ld16(m));ticks+=3;break;}
case 223:{var m=nxtpcb();pokew(m,ld16(X()));ticks+=3;break;}
case 224:{var m=peekb(X()+nxtpcb());setB(sub8(B(),m));ticks+=3;break;}
case 225:{var m=peekb(X()+nxtpcb());sub8(B(),m);ticks+=3;break;}
case 226:{var m=peekb(X()+nxtpcb());setB(sbc8(B(),m));ticks+=3;break;}
case 227:{var m=peekw(X()+nxtpcb());setD(add16(D(),m));ticks+=4;break;}
case 228:{var m=peekb(X()+nxtpcb());setB(and8(B(),m));ticks+=3;break;}
case 229:{var m=peekb(X()+nxtpcb());and8(B(),m);ticks+=3;break;}
case 230:{var m=peekb(X()+nxtpcb());setB(ld8(m));ticks+=3;break;}
case 231:{var m=X()+nxtpcb();pokeb(m,ld8(B()));ticks+=3;break;}
case 232:{var m=peekb(X()+nxtpcb());setB(eor8(B(),m));ticks+=3;break;}
case 233:{var m=peekb(X()+nxtpcb());setB(adc8(B(),m));ticks+=3;break;}
case 234:{var m=peekb(X()+nxtpcb());setB(or8(B(),m));ticks+=3;break;}
case 235:{var m=peekb(X()+nxtpcb());setB(add8(B(),m));ticks+=3;break;}
case 236:{var m=peekw(X()+nxtpcb());setD(ld16(m));ticks+=4;break;}
case 237:{var m=X()+nxtpcb();pokew(m,ld16(D()));ticks+=4;break;}
case 238:{var m=peekw(X()+nxtpcb());setX(ld16(m));ticks+=4;break;}
case 239:{var m=X()+nxtpcb();pokew(m,ld16(X()));ticks+=4;break;}
case 240:{var m=peekb(nxtpcw());setB(sub8(B(),m));ticks+=3;break;}
case 241:{var m=peekb(nxtpcw());sub8(B(),m);ticks+=3;break;}
case 242:{var m=peekb(nxtpcw());setB(sbc8(B(),m));ticks+=3;break;}
case 243:{var m=peekw(nxtpcw());setD(add16(D(),m));ticks+=4;break;}
case 244:{var m=peekb(nxtpcw());setB(and8(B(),m));ticks+=3;break;}
case 245:{var m=peekb(nxtpcw());and8(B(),m);ticks+=3;break;}
case 246:{var m=peekb(nxtpcw());setB(ld8(m));ticks+=3;break;}
case 247:{var m=nxtpcw();pokeb(m,ld8(B()));ticks+=3;break;}
case 248:{var m=peekb(nxtpcw());setB(eor8(B(),m));ticks+=3;break;}
case 249:{var m=peekb(nxtpcw());setB(adc8(B(),m));ticks+=3;break;}
case 250:{var m=peekb(nxtpcw());setB(or8(B(),m));ticks+=3;break;}
case 251:{var m=peekb(nxtpcw());setB(add8(B(),m));ticks+=3;break;}
case 252:{var m=peekw(nxtpcw());setD(ld16(m));ticks+=4;break;}
case 253:{var m=nxtpcw();pokew(m,ld16(D()));ticks+=4;break;}
case 254:{var m=peekw(nxtpcw());setX(ld16(m));ticks+=4;break;}
case 255:{var m=nxtpcw();pokew(m,ld16(X()));ticks+=4;break;}
default:{console.log("error!  instr="+inst+"  PC="+PC());_bus.switchOff();break;}}
_bus.incFrame(ticks);_telemetryTotalTicks+=ticks;if(!wasIdle)_telemetryActiveTicks+=ticks;ticksToExecute-=ticks;executedTicks+=ticks;}
return executedTicks;}
function ld8(a)
{setN((a&0x80)!=0);setZ(a==0);setV(false);return a;}
function ld16(a)
{setN((a&0x8000)!=0);setZ(a==0);setV(false);return a;}
function daa()
{var ans=A();if(Hset())ans+=0x06;if(((ans&0x0f)>0x09))ans+=0x06;if(Cset())ans+=0x60;if(ans>0x9f)ans+=0x60;if(ans>0x99)setC(true);setN((ans&0x80)!=0);setZ((ans&0xff)==0);setV(((A()^ans)&0x80)!=0);setA(ans&0xff);}
function neg8(ans)
{var ans2=(-ans)&0xff;setN((ans2&0x80)!=0);setZ(ans2==0);setC(ans2!=0);setV(ans2==0x80);return ans2;}
function com8(ans)
{var ans2=ans^0xff;setN((ans2&0x80)!=0);setZ(ans2==0);setV(false);setC(true);return ans2;}
function lsr(ans)
{var c=(ans&1)!=0;setC(c);setV(c);var ans2=ans>>1;setN(false);setZ(ans2==0);return ans2;}
function ror8(ans)
{var c=(ans&1)!=0;var n=Cset();var ans2=ans>>1;if(n){ans2|=0x80;}
setC(c);setN(n);setZ(ans2==0);setV(n!=c);return ans2;}
function asr8(ans)
{var c=(ans&1)!=0;var msb=ans&0x80;var n=msb!=0;setC(c);var ans2=(ans>>1)+msb;setN(n);setZ(ans2==0);setV(n!=c);return ans2;}
function asl8(ans)
{var c=(ans&0x80)!=0;var ans2=(ans<<1)&0xff;var n=(ans2&0x80)!=0;setN(n);setZ(ans2==0);setC(c);setV(n!=c);return ans2;}
function rol8(ans)
{var c=(ans&0x80)!=0;var ans2=(ans<<1)&0xff;var n=(ans2&0x80)!=0;if(Cset())ans2++;setC(c);setN(n);setZ(ans2==0);setV(n!=c);return ans2;}
function dec8(ans)
{setV(ans==0x80);var ans2=(ans-1)&0xff;setN((ans2&0x80)!=0);setZ(ans2==0);return ans2;}
function inc8(ans)
{var ans2=(ans+1)&0xff;setV(ans2==0x80);setN((ans2&0x80)!=0);setZ(ans2==0);return ans2;}
function tst8(ans)
{setV(false);setC(false);setN((ans&0x80)!=0);setZ(ans==0);}
function clr8()
{setV(false);setC(false);setN(false);setZ(true);return (0);}
function and8(a,b)
{var ans=a&b;setV(false);setN((ans&0x80)!=0);setZ(ans==0);return (ans);}
function or8(a,b)
{var ans=a|b;setV(false);setN((ans&0x80)!=0);setZ(ans==0);return (ans);}
function eor8(a,b)
{var ans=a^b;setV(false);setN((ans&0x80)!=0);setZ(ans==0);return (ans);}
function add8(a,b)
{var ans=a+b;setH(((a&0x0f)+(b&0x0f))>=0x10);setN((ans&0x80)!=0);setZ((ans&0xff)==0);setC((ans&0x100)!=0);setV(((a^~b)&(a^ans)&0x80)!=0);return (ans&0xff);}
function adc8(a,b)
{var c=Cset()?1:0;var ans=a+b+c;setH(((a&0x0f)+(b&0x0f)+c)>=0x10);setN((ans&0x80)!=0);setZ((ans&0xff)==0);setC((ans&0x100)!=0);setV(((a^~b)&(a^ans)&0x80)!=0);return ans&0xff;}
function sub8(a,b)
{var ans=a-b;setN((ans&0x80)!=0);setZ((ans&0xff)==0);setC((ans&0x100)!=0);setV(((a^b)&(a^ans)&0x80)!=0);return (ans&0xff);}
function sbc8(a,b)
{var c=Cset()?1:0;var ans=a-b-c;setN((ans&0x80)!=0);setZ((ans&0xff)==0);setC((ans&0x100)!=0);setV(((a^b)&(a^ans)&0x80)!=0);return ans&0xff;}
function sub16(a,b)
{var ans=a-b;setN((ans&0x8000)!=0);setZ((ans&0xffff)==0);setC((ans&0x10000)!=0);setV(((a^b)&(a^ans)&0x8000)!=0);return ans&0xffff;}
function add16(a,b)
{var ans=a+b;setN((ans&0x8000)!=0);setZ((ans&0xffff)==0);setC((ans&0x10000)!=0);setV(((a^~b)&(a^ans)&0x8000)!=0);return ans&0xffff;}
function asl16(ans)
{var c=(ans&0x8000)!=0;var ans2=(ans<<1)&0xffff;var n=(ans2&0x8000)!=0;setN(n);setZ(ans2==0);setC(c);setV(n!=c);return ans2;}
this.getSnapshotData=function(arr){var arr2=[A(),B(),P(),X()>>8,X()&0xff,PC()>>8,PC()&0xff,SP()>>8,SP()&0xff,_sleep?1:0];var ln=arr.length;for(var i=0;i<arr2.length;i++)arr[ln++]=arr2[i];}
this.hasValidStack=function(){var sp=SP();return !((sp>0&&sp<0x00e0)||(sp>=0x100&&sp<0x400)||sp>0x8000);};this.applySnapshotData=function(snapshot){setA(snapshot.readByte());setB(snapshot.readByte());setP(snapshot.readByte());setX(snapshot.readWord());setPC(snapshot.readWord());setSP(snapshot.readWord());_sleep=snapshot.readByte()!=0;}}