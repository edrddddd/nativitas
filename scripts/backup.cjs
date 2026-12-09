'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync,backup}=require('node:sqlite');
async function createBackup(dataDir,destination){
  await fs.mkdir(destination,{recursive:true,mode:0o700});
  const database=new DatabaseSync(path.join(dataDir,'nativitas.sqlite'),{readOnly:true});
  try{await backup(database,path.join(destination,'nativitas.sqlite'));}finally{database.close();}
  try{await fs.cp(path.join(dataDir,'invoices'),path.join(destination,'invoices'),{recursive:true,errorOnExist:true});}catch(e){if(e.code!=='ENOENT')throw e;}
  const hash=crypto.createHash('sha256').update(await fs.readFile(path.join(destination,'nativitas.sqlite'))).digest('hex');
  await fs.writeFile(path.join(destination,'manifest.json'),JSON.stringify({createdAt:new Date().toISOString(),databaseSha256:hash,note:'Contiene datos fiscales, sesiones y secretos MFA. Guardar de forma privada y cifrada.'},null,2),{mode:0o600});
  return destination;
}
if(require.main===module){const root=path.resolve(__dirname,'..');const dotenv=path.join(root,'.env');if(require('node:fs').existsSync(dotenv))process.loadEnvFile(dotenv);const data=path.resolve(process.env.NATIVITAS_DATA_DIR||path.join(root,'var'));const dest=path.join(root,'backups',new Date().toISOString().replace(/[:.]/g,'-'));createBackup(data,dest).then(p=>console.log('Respaldo guardado en '+p)).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={createBackup};
