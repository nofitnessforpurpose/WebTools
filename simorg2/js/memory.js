'use strict';function Ram(sizeInKb){var _lowAddress,_highAddress;var _currentBankIndex=0x4000;var _bankAddress=0x4000;var _processorRamLow=0x40;var _processorRamHigh=0x100;var _size;if(sizeInKb==8){_lowAddress=0x2000;_highAddress=0x4000;_size=16;}else if(sizeInKb==16){_lowAddress=0x2000;_highAddress=0x6000;_size=24;}else{_lowAddress=0x0000;_highAddress=0x8000;_size=sizeInKb;}
var _data=new Uint8Array(new ArrayBuffer(_size*1024));this.read=function(address){if(address<_processorRamHigh&&address>=_processorRamLow){return _data[address];}else if(address>=_highAddress||address<_lowAddress){return 0xff;}else if(address<_bankAddress){return _data[address];}else{return _data[address-_bankAddress+_currentBankIndex];}}
this.write=function(address,b){if(address<_processorRamHigh&&address>=_processorRamLow){_data[address]=b;}else if(address>=_highAddress||address<_lowAddress){}else if(address<_bankAddress){_data[address]=b;}else{_data[address-_bankAddress+_currentBankIndex]=b;}}
this.nextBank=function(){_currentBankIndex+=0x4000;if(_currentBankIndex>=_data.length){_currentBankIndex=0x4000;}}
this.resetBank=function(){_currentBankIndex=0x4000;}
this.getSizeKb=function(){return _size;}
this.getExtraBankStats=function(){if(_size<=32)return null;var extraTotal=_data.length-0x8000;var used=0;var activeBytes=0;var deletedBytes=0;var overheadBytes=0;var hasData=false;for(var i=0x8000;i<_data.length;i++){if(_data[i]!==0x00&&_data[i]!==0xff){hasData=true;break;}}
if(!hasData){return {total:extraTotal,used:0,free:extraTotal,activeBytes:0,deletedBytes:0,overheadBytes:0,formatted:false};}
overheadBytes=10;var pos=0x8000+10;while(pos<_data.length){var len=_data[pos];if(len===0xff){overheadBytes+=1;used=pos-0x8000+1;break;}
if(len===0x02&&pos+3<_data.length){var longType=_data[pos+1];var longLen=(_data[pos+2]<<8)|_data[pos+3];var longTotal=4+longLen;if((longType&0x80)!==0)activeBytes+=longTotal;else deletedBytes+=longTotal;pos+=longTotal;}else if(len===0x00){overheadBytes+=1;pos+=1;}else{var recType=(pos+1<_data.length)?_data[pos+1]:0xff;var recTotal=2+len;if((recType&0x80)!==0)activeBytes+=recTotal;else deletedBytes+=recTotal;pos+=recTotal;}}
if(used===0&&pos>=_data.length)used=extraTotal;if(used>extraTotal)used=extraTotal;return {total:extraTotal,used:used,free:extraTotal-used,activeBytes:activeBytes,deletedBytes:deletedBytes,overheadBytes:overheadBytes,formatted:true};}
this.getSnapshotData=function(arr){var ln=arr.length;arr[ln++]=_data.length/1024;arr[ln++]=_currentBankIndex>>8;arr[ln++]=_currentBankIndex&0xff;arr[ln++]=_lowAddress>>8;arr[ln++]=_lowAddress&0xff;arr[ln++]=_highAddress>>8;arr[ln++]=_highAddress&0xff;for(var i=_processorRamLow;i<_processorRamHigh;i++)arr[ln++]=_data[i];for(var i=_lowAddress;i<_data.length;i++)arr[ln++]=_data[i];}
this.applySnapshotData=function(snapshot){var s=snapshot.readByte();if(!s||s<8||s>256){console.warn("Invalid RAM size in snapshot:",s);return;}
_data=new Uint8Array(new ArrayBuffer(s*1024));_currentBankIndex=snapshot.readWord();_lowAddress=snapshot.readWord();_highAddress=snapshot.readWord();for(var i=_processorRamLow;i<_processorRamHigh;i++)_data[i]=snapshot.readByte();for(var i=_lowAddress;i<_data.length;i++)_data[i]=snapshot.readByte();}}
function Rom(data){var _data=data;var _currentBankIndex=0;var _size=_data.length;var _lowAddress=0x8000;var _highAddress=0x10000;this.read=function(address){if(address>=_lowAddress&&address<_highAddress){var index=address-_lowAddress;return index>=0x4000||_currentBankIndex==0?_data[index]:_data[index+_currentBankIndex];}
return -1;}
this.nextBank=function(){_currentBankIndex+=(_currentBankIndex==0)?0x8000:0x4000;if(_currentBankIndex>=data.length){_currentBankIndex=0;}}
this.resetBank=function(){_currentBankIndex=0;}
this.getSnapshotData=function(arr){var ln=arr.length;arr[ln++]=_currentBankIndex>>8;arr[ln++]=_currentBankIndex&0xff;}
this.applySnapshotData=function(snapshot){_currentBankIndex=snapshot.readWord();}}
function Memory(ramSize,romFile)
{var _romFile=romFile;var _rom;var _ram=new Ram(ramSize);this.isReady=function(){if(_rom)return true;if(!_romFile||!_romFile.isReady())return false;_rom=new Rom(_romFile.getData());_romFile=undefined;return true;}
this.read=function(address){if(address>=0x8000){if(!_rom){if(_romFile&&_romFile.isReady()){_rom=new Rom(_romFile.getData());_romFile=undefined;}else{return 0xff;}}
return _rom.read(address);}
return _ram.read(address);}
this.write=function(address,b){_ram.write(address,b);}
this.nextrom=function(){if(_rom)_rom.nextBank();}
this.nextram=function(){_ram.nextBank();}
this.resetBank=function(){if(_rom)_rom.resetBank();_ram.resetBank();}
this.getRamSizeKb=function(){return ramSize;}
this.getExtraBankStats=function(){return _ram.getExtraBankStats();}
this.getSnapshotData=function(arr){if(_rom)_rom.getSnapshotData(arr);_ram.getSnapshotData(arr);}
this.applySnapshotData=function(snapshot){if(_rom)_rom.applySnapshotData(snapshot);_ram.applySnapshotData(snapshot);}}