'use strict';function Snapshot(source){var _data;var _file;var _url;var _blob;var _pointer=0;if(source.data){_data=new Uint8Array(new ArrayBuffer(source.data.length));for(var i=0;i<source.data.length;i++)_data[i]=source.data[i];}else if(source.file){_file=source.file;}
this.isReady=function(){if(!_data&&_file&&_file.isReady()){var loaddata=_file.getData();var ln=loaddata?loaddata.length:0;if(ln<5||loaddata[0]!=83||loaddata[1]!=78||
loaddata[2]!=65||loaddata[3]!=1){console.warn("Snapshot file has an incorrect format.");_file=null;return false;}
_data=new Uint8Array(new ArrayBuffer(ln-4));for(var i=4;i<ln;i++)_data[i-4]=loaddata[i];}
return _data?true:false;}
this.getVersion=function(){return (this.isReady()&&_data.length>0)?_data[0]:1;}
this.reset=function(){_pointer=0;}
this.readByte=function(){if(!_data||_pointer>=_data.length)return 0;return _data[_pointer++];}
this.readWord=function(){var b1=this.readByte();var b2=this.readByte();return (b1<<8)+b2;}
this.atEnd=function(){return !_data||_pointer>=_data.length;}
this.getRawData=function(){return _data;}
this.getFileBytes=function(){if(!_data)return null;var ln=_data.length;var savedata=new Uint8Array(new ArrayBuffer(ln+4));savedata[0]=83;savedata[1]=78;savedata[2]=65;savedata[3]=1;for(var i=0;i<ln;i++)savedata[i+4]=_data[i];return savedata;}
this.getURL=function(){var savedata=this.getFileBytes();if(!savedata)return null;var g=typeof window!=='undefined'?window:globalThis;var wu=g.webkitURL||g.URL;if(!wu||typeof wu.createObjectURL!=='function')return null;if(_url)return _url;_blob=new Blob([savedata],{type:'application/octet-stream'});_url=wu.createObjectURL(_blob);return _url;}
this.revokeURL=function(){if(_url){var g=typeof window!=='undefined'?window:globalThis;var wu=g.webkitURL||g.URL;if(wu&&typeof wu.revokeObjectURL==='function')wu.revokeObjectURL(_url);_url=null;}}}