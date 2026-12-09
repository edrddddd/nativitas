'use strict';
const crypto=require('node:crypto');
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function encode(bytes){let bits=0,value=0,out='';for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){out+=alphabet[(value>>>(bits-5))&31];bits-=5;}}if(bits)out+=alphabet[(value<<(5-bits))&31];return out;}
function decode(text){let bits=0,value=0,out=[];for(const char of text){const index=alphabet.indexOf(char);if(index<0)throw Error('Invalid base32');value=(value<<5)|index;bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8;}}return Buffer.from(out);}
function code(secret,step){const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));const mac=crypto.createHmac('sha1',decode(secret)).update(counter).digest();const offset=mac[19]&15;return String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');}
function verify(secret,input,lastStep=-1,timestamp=Date.now()){if(typeof input!=='string'||!/^\d{6}$/.test(input))return null;const center=Math.floor(timestamp/30000);for(const step of [center,center-1,center+1])if(step>lastStep&&crypto.timingSafeEqual(Buffer.from(code(secret,step)),Buffer.from(input)))return step;return null;}
module.exports={newSecret:()=>encode(crypto.randomBytes(20)),code,verify};
