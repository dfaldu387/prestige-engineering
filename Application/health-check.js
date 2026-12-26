'use strict';
const fs=require('node:fs');
const http=require('node:http');
const root=require('node:path').resolve(__dirname,'..');
let port=4178;
try { port=JSON.parse(fs.readFileSync(root+'\\Configuration\\local-app.json','utf8')).port||port; } catch {}
const req=http.get({host:'127.0.0.1',port,path:'/api/health',timeout:1200},res=>{
  let body='';res.setEncoding('utf8');res.on('data',chunk=>body+=chunk);res.on('end',()=>{
    try { const value=JSON.parse(body);process.exitCode=res.statusCode===200&&value.storage==='SQLite'?0:1; }
    catch { process.exitCode=1; }
  });
});
req.on('timeout',()=>{req.destroy();process.exitCode=1;});
req.on('error',()=>{process.exitCode=1;});
