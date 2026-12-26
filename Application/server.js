'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

const APP_DIR = __dirname;
const ROOT = path.resolve(APP_DIR, '..');
const CONFIG_DIR = path.join(ROOT, 'Configuration');
const CONFIG_FILE = path.join(CONFIG_DIR, 'local-app.json');
const DB_DIR = path.join(ROOT, 'Database');
const DB_FILE = path.join(DB_DIR, 'AB_VIGOR_ERP.sqlite');
const BACKUPS = path.join(ROOT, 'Backups');
const REPORTS = path.join(ROOT, 'Reports');
const LOGS = path.join(ROOT, 'Logs');
const PUBLIC = path.join(APP_DIR, 'public');
const TABLES = ['jobwork','receiving','cutting','pipe','setup','finalqc','attendance','employees','masters','vendors','processes','instruments','calibrations','instrumentChanges','machines','processors','buyerPurchaseOrders','settings'];
const PARENT_FIRST = ['processors','masters','employees','instruments','machines','processes','vendors','jobwork','receiving','cutting','pipe','setup','finalqc','attendance','calibrations','instrumentChanges','buyerPurchaseOrders','settings'];
const TRIAL_TABLES = TABLES.map(t=>`trial_${t}`);
const ALL_TABLES = [...TABLES,...TRIAL_TABLES];
const ALL_PARENT_FIRST = [...PARENT_FIRST,...PARENT_FIRST.map(t=>`trial_${t}`)];
const ATTACHMENT_DIRS = { challan:path.join(ROOT,'Challan Attachments'), product:path.join(ROOT,'Product Images'), document:path.join(ROOT,'Documents') };
const TRIAL_ATTACHMENT_DIRS = { challan:path.join(ROOT,'Trial Challan Attachments'), product:path.join(ROOT,'Trial Product Images'), document:path.join(ROOT,'Trial Documents') };
const TRIAL_REPORTS = path.join(ROOT,'Trial Reports');
let config, db, server;

function log(level, message) {
  const line = `${new Date().toISOString()} [${level}] ${message}${os.EOL}`;
  try { fs.appendFileSync(path.join(LOGS, `erp-${new Date().toISOString().slice(0,10)}.log`), line); } catch {}
  if (level === 'ERROR') process.stderr.write(line);
}
function assertInstallDrive() {
  if (!fs.existsSync(ROOT) || !fs.statSync(ROOT).isDirectory()) throw new Error('AB VIGOR ERP requires E:\\AB VIGOR ERP. The E: drive is not available; no other drive will be used.');
  for (const dir of [APP_DIR, DB_DIR, BACKUPS, REPORTS, LOGS, CONFIG_DIR, ...Object.values(ATTACHMENT_DIRS), ...Object.values(TRIAL_ATTACHMENT_DIRS), TRIAL_REPORTS]) fs.mkdirSync(dir,{recursive:true});
}
function loadConfig() {
  if (!fs.existsSync(CONFIG_FILE)) fs.writeFileSync(CONFIG_FILE, JSON.stringify({ host:'127.0.0.1', port:4178, automaticBackupHours:6 },null,2));
  const c = JSON.parse(fs.readFileSync(CONFIG_FILE,'utf8'));
  if (c.host !== '127.0.0.1') throw new Error('Configuration must bind only to 127.0.0.1 for local-only operation.');
  if (!Number.isInteger(c.port) || c.port < 1024 || c.port > 65535) throw new Error('Invalid localhost port in Configuration\\local-app.json.');
  return c;
}
function logicalTable(name){return name.startsWith('trial_')?name.slice(6):name;}
function safeTable(name) { if (!ALL_TABLES.includes(name)) throw new Error('Unknown data table.'); return name; }
function sqlQ(s) { return `'${String(s).replaceAll("'","''")}'`; }
function schema() {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
  const definitions={processors:'processor_code TEXT, name TEXT, company_name TEXT',masters:'part_no TEXT',employees:'employee_name TEXT',instruments:'instrument_code TEXT',jobwork:'processor_fk INTEGER, master_fk INTEGER, rec_date TEXT, month TEXT, status TEXT',attendance:'employee_fk INTEGER, rec_date TEXT, month TEXT, status TEXT',calibrations:'instrument_fk INTEGER, rec_date TEXT, next_due TEXT',instrumentChanges:'master_fk INTEGER, rec_date TEXT',receiving:'rec_date TEXT, part_no TEXT, heat_no TEXT, status TEXT',cutting:'rec_date TEXT, part_no TEXT, machine TEXT, status TEXT',pipe:'rec_date TEXT, part_no TEXT, shift TEXT, status TEXT',setup:'rec_date TEXT, part_no TEXT, machine TEXT, status TEXT',finalqc:'rec_date TEXT, part_no TEXT, heat_no TEXT, status TEXT',machines:'machine_number TEXT, name TEXT, status TEXT',processes:'name TEXT, category TEXT, status TEXT',vendors:'name TEXT',settings:'setting_key TEXT'};
  for(const table of ALL_TABLES){const trial=table.startsWith('trial_'),logical=logicalTable(table),extra=definitions[logical]?`, ${definitions[logical]}`:'';let fks='';const ref=name=>trial?`trial_${name}`:name;if(logical==='jobwork')fks=` , FOREIGN KEY(processor_fk) REFERENCES "${ref('processors')}"(id) ON DELETE SET NULL, FOREIGN KEY(master_fk) REFERENCES "${ref('masters')}"(id) ON DELETE SET NULL`;else if(logical==='attendance')fks=` , FOREIGN KEY(employee_fk) REFERENCES "${ref('employees')}"(id) ON DELETE SET NULL`;else if(logical==='calibrations')fks=` , FOREIGN KEY(instrument_fk) REFERENCES "${ref('instruments')}"(id) ON DELETE SET NULL`;else if(logical==='instrumentChanges')fks=` , FOREIGN KEY(master_fk) REFERENCES "${ref('masters')}"(id) ON DELETE SET NULL`;db.exec(`CREATE TABLE IF NOT EXISTS "${table}" (id INTEGER PRIMARY KEY, data TEXT NOT NULL${extra}${fks});`);}
  for(const table of ALL_TABLES){const logical=logicalTable(table);if(logical==='jobwork')db.exec(`CREATE INDEX IF NOT EXISTS "idx_${table}_processor" ON "${table}"(processor_fk); CREATE INDEX IF NOT EXISTS "idx_${table}_month" ON "${table}"(month); CREATE INDEX IF NOT EXISTS "idx_${table}_status" ON "${table}"(status);`);if(logical==='attendance')db.exec(`CREATE INDEX IF NOT EXISTS "idx_${table}_month_date" ON "${table}"(month,rec_date);`);if(['receiving','cutting','pipe','setup','finalqc'].includes(logical))db.exec(`CREATE INDEX IF NOT EXISTS "idx_${table}_part_date" ON "${table}"(part_no,rec_date);`);}
}

function recordExtras(table,row) {
 const logical=logicalTable(table),ref=name=>table.startsWith('trial_')?`trial_${name}`:name,x=[];
 if(logical==='processors')x.push(row.processorId||null,row.name||null,row.companyName||null);
 else if(logical==='masters')x.push(row.partNo||null);
 else if(logical==='employees')x.push(row.name||null);
 else if(logical==='instruments')x.push(row.code||null);
 else if(logical==='jobwork'){let pid=Number(row.processorId)||null;if(!pid&&row.processor)pid=db.prepare(`SELECT id FROM "${ref('processors')}" WHERE lower(trim(name))=lower(trim(?)) LIMIT 1`).get(row.processor)?.id||null;let mid=db.prepare(`SELECT id FROM "${ref('masters')}" WHERE lower(trim(part_no))=lower(trim(?)) LIMIT 1`).get(row.partNo||'')?.id||null;x.push(pid,mid,row.outDate||null,row.month||null,row.status||null);}
 else if(logical==='attendance')x.push(Number(row.employeeId)||null,row.date||null,row.month||null,row.status||null);
 else if(logical==='calibrations')x.push(Number(row.instrumentId)||null,row.date||null,row.nextDue||null);
 else if(logical==='instrumentChanges')x.push(Number(row.productId)||null,row.date||null);
 else if(logical==='receiving'||logical==='finalqc')x.push(row.date||null,row.partNo||null,row.heatNo||null,row.status||null);
 else if(logical==='cutting'||logical==='setup')x.push(row.date||null,row.partNo||null,row.machine||null,row.status||null);
 else if(logical==='pipe')x.push(row.date||null,row.partNo||null,row.shift||null,row.status||null);
 else if(logical==='machines')x.push(row.number||null,row.name||null,row.status||null);
 else if(logical==='processes')x.push(row.name||null,row.category||null,row.status||null);
 else if(logical==='vendors')x.push(row.name||null);
 else if(logical==='settings')x.push(row.key||null);
 return x;
}
function columnsFor(table) {
 const logical=logicalTable(table);return logical==='processors'?['processor_code','name','company_name']:logical==='masters'?['part_no']:logical==='employees'?['employee_name']:logical==='instruments'?['instrument_code']:logical==='jobwork'?['processor_fk','master_fk','rec_date','month','status']:logical==='attendance'?['employee_fk','rec_date','month','status']:logical==='calibrations'?['instrument_fk','rec_date','next_due']:logical==='instrumentChanges'?['master_fk','rec_date']:logical==='receiving'||logical==='finalqc'?['rec_date','part_no','heat_no','status']:logical==='cutting'||logical==='setup'?['rec_date','part_no','machine','status']:logical==='pipe'?['rec_date','part_no','shift','status']:logical==='machines'?['machine_number','name','status']:logical==='processes'?['name','category','status']:logical==='vendors'?['name']:logical==='settings'?['setting_key']:[];
}

function putRow(table,row,mode='put') {
  safeTable(table);
  const value={...row};
  delete value._errors; delete value._required; delete value._partMasterIndex; delete value._setupMasterIndex; delete value._jobworkPartIndex;
  const extras=recordExtras(table,value), cols=columnsFor(table), fields=['data',...cols], payload=JSON.stringify(value);
  const vals=[payload,...extras];
  if(value.id!==undefined&&value.id!==null) {
    const set=fields.map(k=>`"${k}"=?`).join(',');
    db.prepare(`INSERT INTO "${table}" (id,${fields.map(k=>`"${k}"`).join(',')}) VALUES (?,${fields.map(()=>'?').join(',')}) ON CONFLICT(id) DO UPDATE SET ${set}`).run(Number(value.id),...vals,...vals);
    return Number(value.id);
  }
  const res=db.prepare(`INSERT INTO "${table}" (${fields.map(k=>`"${k}"`).join(',')}) VALUES (${fields.map(()=>'?').join(',')})`).run(...vals);
  const id=Number(res.lastInsertRowid);
  db.prepare(`UPDATE "${table}" SET data=? WHERE id=?`).run(JSON.stringify({...value,id}),id);
  return id;
}
function rows(table) { safeTable(table); return db.prepare(`SELECT data FROM "${table}" ORDER BY id`).all().map(r=>JSON.parse(r.data)); }
function getRow(table,id) { safeTable(table); const r=db.prepare(`SELECT data FROM "${table}" WHERE id=?`).get(Number(id)); return r?JSON.parse(r.data):null; }
function countRows(table) { safeTable(table); return db.prepare(`SELECT count(*) AS n FROM "${table}"`).get().n; }
function totalRows() { return ALL_TABLES.reduce((n,t)=>n+countRows(t),0); }
function clearTable(table) { safeTable(table); db.prepare(`DELETE FROM "${table}"`).run(); }
function dbSnapshot() { const data={createdAt:new Date().toISOString(),workspaceFormat:2}; for(const t of ALL_TABLES) if(!t.endsWith('settings'))data[t]=rows(t); return data; }
function importSnapshot(snapshot) {
  if(!snapshot||typeof snapshot!=='object') throw new Error('Backup file is not a valid AB VIGOR data snapshot.');
  const includeTrial=Number(snapshot.workspaceFormat||0)>=2||TRIAL_TABLES.some(t=>Array.isArray(snapshot[t]));const order=includeTrial?ALL_PARENT_FIRST:PARENT_FIRST;
  db.exec('BEGIN IMMEDIATE');
  try { for(const t of [...order].reverse()) clearTable(t); for(const t of order) if(Array.isArray(snapshot[t])) for(const row of snapshot[t]) putRow(t,row,'put'); db.exec('COMMIT'); }
  catch(e){db.exec('ROLLBACK');throw e;}
}
function requestWorkspace(req){const value=String(req.headers['x-erp-workspace']||'live').toLowerCase();if(value!=='live'&&value!=='trial')throw new Error('Unknown ERP workspace.');return value;}
function safeFilename(name,ext) { const base=path.basename(String(name||'report')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/\.+$/,'').slice(0,130)||'report'; return base.toLowerCase().endsWith(ext)?base:`${base}${ext}`; }
function stamp() { return new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z').replace('T','_'); }
function makeBackup(kind='manual') {
  db.exec('PRAGMA wal_checkpoint(FULL)');
  const base=`ABVIGOR_${kind}_${stamp()}`, sqlite=path.join(BACKUPS,`${base}.sqlite`), json=path.join(BACKUPS,`${base}.json`);
  db.exec(`VACUUM INTO ${sqlQ(sqlite)}`);
  fs.writeFileSync(json,JSON.stringify(dbSnapshot(),null,2),{flag:'wx'});
  const filesRoot=path.join(BACKUPS,`${base}_files`);
  for(const [label,source] of Object.entries({uploads:path.join(ROOT,'Uploads'),documents:path.join(ROOT,'Documents'),productImages:path.join(ROOT,'Product Images'),challanAttachments:path.join(ROOT,'Challan Attachments'),trialDocuments:path.join(ROOT,'Trial Documents'),trialProductImages:path.join(ROOT,'Trial Product Images'),trialChallanAttachments:path.join(ROOT,'Trial Challan Attachments'),trialReports:TRIAL_REPORTS})) {
    if(fs.existsSync(source)) fs.cpSync(source,path.join(filesRoot,label),{recursive:true,force:false,errorOnExist:true});
  }
  log('INFO',`${kind} backup created (${base}).`);
  return {filename:`${base}.sqlite`,jsonFilename:`${base}.json`,createdAt:new Date().toISOString(),records:totalRows()};
}
function restoreBackupFiles(filename) {
  const base=path.basename(filename).replace(/\.(sqlite|json)$/i,''), source=path.join(BACKUPS,`${base}_files`);
  if(!fs.existsSync(source)) return 0;
  const destinations={uploads:path.join(ROOT,'Uploads'),documents:path.join(ROOT,'Documents'),productImages:path.join(ROOT,'Product Images'),challanAttachments:path.join(ROOT,'Challan Attachments'),trialDocuments:path.join(ROOT,'Trial Documents'),trialProductImages:path.join(ROOT,'Trial Product Images'),trialChallanAttachments:path.join(ROOT,'Trial Challan Attachments'),trialReports:TRIAL_REPORTS};let copied=0;
  for(const [label,dest] of Object.entries(destinations)) { const from=path.join(source,label);if(!fs.existsSync(from))continue;fs.cpSync(from,dest,{recursive:true,force:false,errorOnExist:false});copied++; }
  return copied;
}
function maybeAutoBackup() {
  const files=fs.readdirSync(BACKUPS).filter(n=>/^ABVIGOR_(auto|startup)_.*\.sqlite$/i.test(n)).map(n=>({n,t:fs.statSync(path.join(BACKUPS,n)).mtimeMs})).sort((a,b)=>b.t-a.t);
  if(!files.length||Date.now()-files[0].t>=Number(config.automaticBackupHours||6)*3600000)makeBackup(files.length?'auto':'startup');
}
function send(res,status,body,type='application/json') { const data=Buffer.isBuffer(body)?body:Buffer.from(typeof body==='string'?body:JSON.stringify(body));res.writeHead(status,{'Content-Type':type,'Content-Length':data.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data); }
function readBody(req,limit=64*1024*1024) { return new Promise((resolve,reject)=>{const parts=[];let size=0;req.on('data',b=>{size+=b.length;if(size>limit){reject(new Error('Request is too large.'));req.destroy();return;}parts.push(b)});req.on('end',()=>resolve(Buffer.concat(parts)));req.on('error',reject)}); }
function mime(file) { const x=path.extname(file).toLowerCase();return ({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.pdf':'application/pdf','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2'})[x]||'application/octet-stream'; }
function saveDataUrl(kind,name,type,data,workspace='live') {
  const dir=(workspace==='trial'?TRIAL_ATTACHMENT_DIRS:ATTACHMENT_DIRS)[kind];if(!dir)throw new Error('Unknown upload folder.');
  const match=String(data||'').match(/^data:([^;,]+)?;base64,([\s\S]+)$/);if(!match)throw new Error('Upload did not contain a valid file.');
  const bytes=Buffer.from(match[2],'base64');if(bytes.length>16*1024*1024)throw new Error('Files must be 16 MB or smaller.');
  const original=path.basename(String(name||'attachment')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)||'attachment';
  const saved=`${Date.now()}_${require('node:crypto').randomBytes(5).toString('hex')}_${original}`;
  fs.writeFileSync(path.join(dir,saved),bytes,{flag:'wx'});
  return {name:original,type:type||match[1]||'application/octet-stream',size:bytes.length,url:workspace==='trial'?`/files/trial/${kind}/${encodeURIComponent(saved)}`:`/files/${kind}/${encodeURIComponent(saved)}`};
}
async function route(req,res) {
  const url=new URL(req.url,`http://${config.host}:${config.port}`),parts=url.pathname.split('/').filter(Boolean);
  if(url.pathname==='/api/health'&&req.method==='GET')return send(res,200,{ok:true,app:'AB VIGOR ERP',storage:'SQLite',database:DB_FILE,root:ROOT,host:config.host,port:config.port,version:'1.0.0-local'});
  if(url.pathname==='/api/workspaces/copy-live-masters'&&req.method==='POST'){if(requestWorkspace(req)!=='trial')throw new Error('Switch to Sample / Trial before copying master data.');const copied={},skipped=[];db.exec('BEGIN IMMEDIATE');try{for(const name of ['masters','processors','machines','instruments','vendors','employees','processes']){const target=`trial_${name}`;if(countRows(target)>0){skipped.push(name);continue;}const source=rows(name);for(const row of source)putRow(target,row,'put');copied[name]=source.length;}db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}return send(res,200,{ok:true,copied,skipped});}
  if(parts[0]==='api'&&parts[1]==='tables') {
    const table=safeTable(parts[2]);
    if(parts.length===3&&req.method==='GET')return send(res,200,rows(table));
    if(parts.length===3&&req.method==='DELETE'){clearTable(table);return send(res,204,'');}
    if(parts[3]==='count'&&req.method==='GET')return send(res,200,countRows(table));
    if(parts[3]==='bulk'&&req.method==='POST'){
      const body=JSON.parse((await readBody(req)).toString('utf8')),list=Array.isArray(body.rows)?body.rows:[];
      db.exec('BEGIN IMMEDIATE');try{const ids=list.map(r=>putRow(table,r,body.mode||'put'));db.exec('COMMIT');return send(res,200,ids)}catch(e){db.exec('ROLLBACK');throw e;}
    }
    if(parts.length===3&&req.method==='POST')return send(res,201,{id:putRow(table,JSON.parse((await readBody(req)).toString('utf8')),'add')});
    if(parts.length===4&&req.method==='GET')return send(res,200,getRow(table,parts[3]));
    if(parts.length===4&&req.method==='PUT')return send(res,200,{id:putRow(table,{...JSON.parse((await readBody(req)).toString('utf8')),id:Number(parts[3])})});
    if(parts.length===4&&req.method==='DELETE'){db.prepare(`DELETE FROM "${table}" WHERE id=?`).run(Number(parts[3]));return send(res,204,'');}
  }
  if(url.pathname==='/api/backup/export'&&req.method==='GET')return send(res,200,dbSnapshot());
  if(url.pathname==='/api/backups'&&req.method==='GET'){
    const files=fs.readdirSync(BACKUPS).filter(n=>/\.(sqlite|json)$/i.test(n)).map(n=>{const s=fs.statSync(path.join(BACKUPS,n));return{name:n,size:s.size,modified:s.mtime.toISOString()}}).sort((a,b)=>b.modified.localeCompare(a.modified));return send(res,200,files);
  }
  if(url.pathname==='/api/backups/create'&&req.method==='POST'){const kind=JSON.parse((await readBody(req)).toString('utf8')||'{}').kind==='auto'?'auto':'manual';return send(res,201,makeBackup(kind));}
  if(url.pathname==='/api/backups/restore'&&req.method==='POST'){if(requestWorkspace(req)!=='live')throw new Error('Switch to Live ERP before restoring a full database backup.');
    const {filename}=JSON.parse((await readBody(req)).toString('utf8'));const name=path.basename(String(filename||''));if(name!==filename||!/^ABVIGOR_[A-Za-z0-9_-]+_\d{8}_\d{6}Z\.(sqlite|json)$/i.test(name))throw new Error('Choose a backup file from E:\\AB VIGOR ERP\\Backups.');
    const source=path.join(BACKUPS,name);if(!fs.existsSync(source))throw new Error('Selected backup does not exist on E: drive.');
    makeBackup('pre_restore');
    if(name.toLowerCase().endsWith('.json')){const snapshot=JSON.parse(fs.readFileSync(source,'utf8'));importSnapshot(snapshot);const restoredFiles=restoreBackupFiles(name);return send(res,200,{ok:true,filename:name,records:totalRows(),restoredFiles});}
    const temp=path.join(DB_DIR,`restore_${stamp()}.sqlite`);fs.copyFileSync(source,temp);const probe=new DatabaseSync(temp);const check=probe.prepare('PRAGMA quick_check').get();probe.close();if(check.quick_check!=='ok'){fs.rmSync(temp,{force:true});throw new Error('Backup failed SQLite integrity check; current database was not changed.');}
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close();for(const suffix of ['-wal','-shm'])fs.rmSync(DB_FILE+suffix,{force:true});const hold=path.join(BACKUPS,`ABVIGOR_database_before_restore_${stamp()}.sqlite`);if(fs.existsSync(DB_FILE))fs.copyFileSync(DB_FILE,hold);try{fs.copyFileSync(temp,DB_FILE);fs.rmSync(temp,{force:true});db=new DatabaseSync(DB_FILE);schema();}catch(e){if(fs.existsSync(hold))fs.copyFileSync(hold,DB_FILE);db=new DatabaseSync(DB_FILE);schema();throw e;}const restoredFiles=restoreBackupFiles(name);return send(res,200,{ok:true,filename:name,records:totalRows(),restoredFiles});
  }
  if(url.pathname==='/api/restore/json'&&req.method==='POST'){if(requestWorkspace(req)!=='live')throw new Error('Switch to Live ERP before restoring a full database backup.');const payload=JSON.parse((await readBody(req)).toString('utf8'));makeBackup('pre_restore');importSnapshot(payload);return send(res,200,{ok:true,records:totalRows()});}
  if(parts[0]==='api'&&parts[1]==='files'&&req.method==='POST'){
    const kind=parts[2],workspace=requestWorkspace(req);const payload=JSON.parse((await readBody(req,24*1024*1024)).toString('utf8'));return send(res,201,saveDataUrl(kind,payload.name,payload.type,payload.data,workspace));
  }
  if(parts[0]==='files'&&req.method==='GET'){
    const trial=parts[1]==='trial',kind=trial?parts[2]:parts[1],encodedName=trial?parts[3]:parts[2],expected=trial?4:3;if(parts.length!==expected)throw new Error('Invalid local file path.');const map=trial?TRIAL_ATTACHMENT_DIRS:ATTACHMENT_DIRS,dir=map[kind],name=path.basename(decodeURIComponent(encodedName||''));if(!dir||name!==decodeURIComponent(encodedName||''))throw new Error('Invalid local file path.');const file=path.join(dir,name);if(!fs.existsSync(file))return send(res,404,'File not found on E: drive.','text/plain');return send(res,200,fs.readFileSync(file),mime(file));
  }
  if(parts[0]==='api'&&parts[1]==='reports'&&parts.length===3&&req.method==='POST'){
    const name=safeFilename(decodeURIComponent(parts[2]),path.extname(parts[2])||'.xlsx'),folder=requestWorkspace(req)==='trial'?TRIAL_REPORTS:REPORTS;fs.mkdirSync(folder,{recursive:true});const dest=path.join(folder,name);let final=dest,n=1;while(fs.existsSync(final)){const ext=path.extname(name),base=name.slice(0,-ext.length);final=path.join(folder,`${base}_${n++}${ext}`)}const data=await readBody(req,64*1024*1024);fs.writeFileSync(final,data,{flag:'wx'});return send(res,201,{saved:true,path:final,size:data.length});
  }
  if(parts[0]==='api')return send(res,404,'Unknown local ERP API route.','text/plain');
  const rel=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);const file=path.resolve(PUBLIC,'.'+rel);if(!file.startsWith(PUBLIC+path.sep)&&file!==PUBLIC)return send(res,403,'Forbidden','text/plain');if(!fs.existsSync(file)||!fs.statSync(file).isFile())return send(res,404,'File not found','text/plain');return send(res,200,fs.readFileSync(file),mime(file));
}
function initialize() {
  assertInstallDrive();config=loadConfig();db=new DatabaseSync(DB_FILE);schema();
  const imported=db.prepare("SELECT value FROM meta WHERE key='initial_import_complete'").get();
  if(!imported){if(totalRows()===0){const initial=path.join(ROOT,'Data','AB_Vigor_ERP_Backup.json');if(fs.existsSync(initial)){const snapshot=JSON.parse(fs.readFileSync(initial,'utf8'));importSnapshot(snapshot);log('INFO',`Imported initial local data snapshot (${totalRows()} rows); source JSON preserved.`);}}db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES('initial_import_complete',?)").run(new Date().toISOString());}
  maybeAutoBackup();
}
function start() {
  try{initialize();}catch(e){console.error(`AB VIGOR ERP could not start: ${e.message}`);process.exitCode=1;return;}
  server=http.createServer((req,res)=>{route(req,res).catch(e=>{log('ERROR',`${req.method} ${req.url} — ${e.stack||e.message}`);if(!res.headersSent)send(res,e.message==='Request is too large.'?413:400,e.message,'text/plain; charset=utf-8');else res.destroy();});});
  server.on('error',e=>{if(e.code==='EADDRINUSE')log('ERROR',`Port ${config.port} is busy. Stop the other service; ERP will not switch to another port.`);else log('ERROR',e.message);process.exitCode=1;});
  server.listen(config.port,config.host,()=>{log('INFO',`AB VIGOR ERP ready at http://${config.host}:${config.port}; database=${DB_FILE}`);});
  const interval=Math.max(1,Number(config.automaticBackupHours||6))*3600000;setInterval(()=>{try{makeBackup('auto')}catch(e){log('ERROR','Automatic backup failed: '+e.message)}},interval).unref();
  const shutdown=()=>{try{db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close();}catch{}try{server.close();}catch{}process.exit(0)};process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
}
start();
