// IndexedDB outbox survives reloads without the small localStorage quota.
function cloudDurableStore(){let opening;function db(){if(!globalThis.indexedDB)return Promise.reject(Error('Armazenamento persistente indisponível.'));return opening??=new Promise((resolve,reject)=>{const r=indexedDB.open('study-cloud-outbox',1);r.onupgradeneeded=()=>r.result.createObjectStore('accounts');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}return{async read(key){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('accounts','readonly'),r=t.objectStore('accounts').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});},async write(key,value){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('accounts','readwrite');t.objectStore('accounts').put(value,key);t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Não foi possível preservar as alterações.'));});}};}
// Persist authentication independently of the much larger study snapshots.
function cloudAuthStorage(options={}){
 const disk=options.durable||cloudDurableStore(),local=()=>options.local||localStorage;
 function readLocal(key){try{return {readable:true,value:local().getItem(key)}}catch{return {readable:false,value:null}}}
 async function write(key,value){let localSaved=false;try{if(value===null)local().removeItem(key);else local().setItem(key,value);localSaved=true}catch{}
  const snapshot=readLocal(key);let durableSaved=false;try{await disk.write('auth:'+key,{value,localValue:snapshot.value});durableSaved=true}catch{}
  if(!localSaved&&!durableSaved)throw Error('O navegador não conseguiu manter sua sessão. O armazenamento está indisponível. Seus estudos não foram apagados.');
 }
 const storage={async getItem(key){const snapshot=readLocal(key);let stored;try{stored=await disk.read('auth:'+key)}catch{}if(stored&&Object.prototype.hasOwnProperty.call(stored,'value')){if(snapshot.readable&&snapshot.value!==stored.localValue)return snapshot.value;return stored.value;}return snapshot.value;},setItem:(key,value)=>write(key,value),async removeItem(key){await write(key,null);if(await storage.getItem(key)!==null)throw Error('Não foi possível encerrar a sessão no armazenamento do navegador. Tente novamente.');}};return storage;
}
function cloudStateJSON(state){const full=JSON.stringify(state);if(full.length<1800000)return full;const active=state.exams?.find(e=>e.id===state.activeExamId),planData=new Set();for(const workspace of [state,...(state.exams||[]).filter(e=>e!==active).map(e=>e.data)]){const data=workspace?.plannings?.find(p=>p.id===workspace.activePlanningId)?.data;if(data)planData.add(data)}return JSON.stringify(state,function(key,value){if(key==='data'&&this===active)return {_activeExamRoot:true};if(key==='stages'&&planData.has(this))return {_activePlanStages:true};return value})}
function cloudHydrateState(data){if(!data||typeof data!=='object')return data;function hydratePlan(workspace){const plan=workspace.plannings?.find(p=>p.id===workspace.activePlanningId);if(plan?.data?.stages?._activePlanStages)plan.data.stages=structuredClone(workspace.stages||[])}hydratePlan(data);for(const exam of data.exams||[]){if(exam.data?._activeExamRoot){const root={};for(const [key,value]of Object.entries(data))if(!['exams','activeExamId','ui','syncRecovery'].includes(key))root[key]=structuredClone(value);root.examUi={setupStarted:data.ui?.setupStarted,setupGoalsComplete:data.ui?.setupGoalsComplete};exam.data=root}hydratePlan(exam.data)}return data}

function cloudErrorText(error){
 const code=error?.code||'', message=error?.message||'';
 const messages={invalid_credentials:'E-mail ou senha incorretos. Confira os dados e tente novamente.',email_not_confirmed:'Confirme seu e-mail antes de entrar. Confira também a pasta de spam.',user_already_exists:'Esta conta já existe. Entre ou use “Esqueci a senha”.',weak_password:'Use uma senha com pelo menos 8 caracteres.',over_email_send_rate_limit:'O limite de envio de e-mails foi atingido. Aguarde alguns minutos e tente novamente.',email_address_not_authorized:'O envio de confirmação para este e-mail ainda não está liberado. É necessário configurar o serviço de e-mails do aplicativo.',signup_disabled:'O cadastro de novas contas está desativado.'};
 if(messages[code])return messages[code];
 if(/invalid login credentials/i.test(message))return messages.invalid_credentials;
 if(/email.*not confirmed/i.test(message))return messages.email_not_confirmed;
 if(/sending confirmation email|email address not authorized/i.test(message))return 'Não foi possível enviar o e-mail de confirmação. O serviço de envio de e-mails do aplicativo precisa ser configurado.';
 if(/fetch|network|timeout/i.test(message))return 'Não foi possível conectar. Confira sua internet e tente novamente.';
 return /[À-ÿ]/.test(message)?message:'Não foi possível concluir a operação. Tente novamente.';
}
window.CicloCloud={
 async prepare(account){
  const recoveryRequested=location.hash.includes('type=recovery'),authStorage=cloudAuthStorage(),authStorageKey='ciclo-cloud-auth:'+account.id;
  const client=CicloSupabase.createClient('https://hksxuvnevztwnyfbuftx.supabase.co','sb_publishable_MhGqEKd7AWRC2ICCUViylw_VKh8fzjk',{
   auth:{storageKey:authStorageKey,storage:authStorage,persistSession:true,detectSessionInUrl:true},global:{fetch:(url,options={})=>fetch(url,{...options,signal:options.signal||AbortSignal.timeout(45000)})}
  });
  const {data,error}=await client.auth.getSession();
  const session=data?.session;
  const cloud={client,user:session?.user||null,account,mode:'local',error:null,recovery:recoveryRequested,authStorage,authStorageKey};
  client.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY'){cloud.recovery=true;setTimeout(()=>document.getElementById('cloudButton')?.click(),100);}if(event==='SIGNED_OUT'&&cloud.user){location.reload();}});
  if(error){cloud.error=error;return cloud;}
  if(!cloud.user)return cloud;
  if(window.PlatformCycleAccess){try{const access=await PlatformCycleAccess.check(client,cloud.user);cloud.platformRole=access.role;if(!access.allowed){window.StudyAccessHistory?.record(client,'cycle','denied',cloud.user.id);cloud.deniedUser=cloud.user;cloud.user=null;cloud.notice=access.message;return cloud}}catch(error){cloud.error=error;cloud.fatal=true;return cloud}}
  window.StudyAccessHistory?.record(client,'cycle','open',cloud.user.id);
  cloud.mode='cloud';cloud.key='ciclo-estudos-v1:cloud:'+cloud.user.id;
  const metaKey=cloud.key+':sync',durable=cloudDurableStore();let meta=null;cloud.durable=durable;
  try{meta=JSON.parse(localStorage.getItem(metaKey));}catch{}try{const stored=await durable.read(metaKey);if(stored&&(!meta||stored.cachedAt>=(meta.cachedAt||0)))meta=stored;}catch(error){cloud.durableUnavailable=error}try{if(meta?.confirmed)meta.confirmed=cloudHydrateState(meta.confirmed);if(meta?.base)meta.base=cloudHydrateState(meta.base);if(meta?.pending?.payload){meta.pending.payload=cloudHydrateState(meta.pending.payload);meta.pending.text=JSON.stringify(meta.pending.payload);if(meta.baselinePatch)meta.base=CicloSupabase.SnapshotSync.applyPatch(meta.pending.payload,meta.baselinePatch);}if(!meta?.base&&meta?.confirmed)meta.base=meta.confirmed;}catch{}
  const shape=p=>{if(!p||!Array.isArray(p.subjects)||!Array.isArray(p.stages)||!Array.isArray(p.history))throw new Error('Dados da nuvem incompatíveis. Exporte uma cópia antes de substituir.');};
  const load=async()=>{if(window.PlatformCycleAccess){const access=await PlatformCycleAccess.check(client,cloud.user);if(!access.allowed){window.StudyAccessHistory?.record(client,'cycle','denied',cloud.user.id);PlatformCycleAccess.block(client,access.message);throw Error(access.message)}}if(cloud.sync?.baseKnown&&cloud.sync.base&&!cloud.needsRestore){const head=await client.from('ciclo_study_state').select('version').eq('user_id',cloud.user.id).maybeSingle();if(head.error)throw head.error;if(head.data?.version===cloud.sync.version)return {version:head.data.version,payload:cloud.sync.base};}const {data,error}=await client.from('ciclo_study_state').select('payload,version').eq('user_id',cloud.user.id).maybeSingle();if(error)throw error;if(data?.payload)data.payload=cloudHydrateState(data.payload);return data;};
  cloud.sync=new CicloSupabase.SnapshotSync({load,validate:shape,write:async(payload,version)=>{
   payload=JSON.parse(cloudStateJSON(payload));let q=client.from('ciclo_study_state');
   q=version===null?q.insert({user_id:cloud.user.id,payload}):q.update({payload}).eq('user_id',cloud.user.id).eq('version',version);
   const {data,error}=await q.select('version').maybeSingle();if(error)throw error;return data;
  },cache:pending=>{const snapshot={cachedAt:Date.now(),version:cloud.needsRestore?(meta?.version??null):cloud.sync.version,baselinePatch:pending&&cloud.sync.base?CicloSupabase.SnapshotSync.createPatch(pending.payload,cloud.sync.base):null,pending:pending?{payload:JSON.parse(cloudStateJSON(pending.payload))}:null,confirmed:!pending&&cloud.sync.base?JSON.parse(cloudStateJSON(cloud.sync.base)):undefined};let localOK=false;try{localStorage.setItem(metaKey,JSON.stringify(snapshot));localOK=true}catch(error){cloud.localCacheError=error}const save=()=>durable.write(metaKey,snapshot).then(()=>{cloud.durableUnavailable=null;cloud.localProtected=true}).catch(error=>{cloud.durableUnavailable=error;cloud.localProtected=localOK;if(!localOK)throw error});cloud.cacheWrite=(cloud.cacheWrite||Promise.resolve()).catch(()=>{}).then(save);cloud.cacheWrite.catch(()=>{});return cloud.cacheWrite;},onStatus:(status,error)=>{cloud.status=status;cloud.error=error||null;if(status==='saved')cloud.savedAt=new Date();cloud.renderStatus?.();}});
  try{
   let payload=await cloud.sync.restore();
   if(meta?.pending){
    shape(meta.pending.payload);payload=meta.pending.payload;cloud.sync.pending=meta.pending;
    if(meta.version!==cloud.sync.version){const remote={payload:cloud.sync.base,version:cloud.sync.version};cloud.sync.base=meta.base||null;cloud.sync.baseKnown=!!meta.base;cloud.sync.version=meta.version;if(cloud.sync.rebase(remote)){payload=cloud.sync.pending?.payload||cloud.sync.base;cloud.status=cloud.sync.pending?'pending':'saved';}}
    else cloud.status='pending';
   }else cloud.status='saved';
   if(payload){cloud.initialPayload=payload;cloud.sync.cachePending();try{localStorage.setItem(cloud.key,cloudStateJSON(payload))}catch(error){cloud.localCacheError=error}}
   else {try{localStorage.removeItem(cloud.key)}catch{}}
  }catch(e){
   cloud.error=e;cloud.status='error';cloud.sync.blocked=true;cloud.needsRestore=true;cloud.sync.base=meta?.base||null;cloud.sync.baseKnown=!!meta?.base;cloud.sync.version=meta?.version??null;if(meta?.pending)cloud.sync.pending=meta.pending;
   if(meta?.pending?.payload){cloud.initialPayload=meta.pending.payload;}else if(meta?.confirmed){cloud.initialPayload=meta.confirmed;}else if(!localStorage.getItem(cloud.key)){cloud.fatal=true;}
  }
  let reconnecting=null;
  cloud.retrySync=async()=>{
   if(!cloud.needsRestore)return cloud.sync.flush();if(reconnecting)return reconnecting;
   reconnecting=(async()=>{try{const row=await load();if(row)shape(row.payload);const remoteVersion=row?.version??null,baseline=meta?.version??null;
    if(remoteVersion!==baseline){cloud.needsRestore=false;cloud.sync.rebase(row);await cloud.sync.flush();return;}
    cloud.sync.version=remoteVersion;cloud.sync.base=row?.payload??null;cloud.sync.saved=row?JSON.stringify(row.payload):'';cloud.sync.blocked=false;cloud.needsRestore=false;await cloud.sync.flush();
   }catch(error){cloud.status='error';cloud.error=error;cloud.renderStatus?.()}})();try{await reconnecting}finally{reconnecting=null}
  };
  return cloud;
 },
 attach(cloud,hooks){
  const $=id=>document.getElementById(id);const label={local:'Somente neste navegador',pending:'Alterações aguardando envio',saving:'Salvando na nuvem…',saved:'Salvo na nuvem',conflict:'Conflito entre dispositivos',error:'Reconectando à nuvem…'};
  cloud.renderStatus=()=>{const differences=(cloud.sync?.pending?.payload||cloud.sync?.base)?.syncRecovery?.length||0;if(differences&&!cloud.notice)cloud.notice=differences+' diferenças simultâneas estão preservadas para recuperação.';$('cloudStatus').setAttribute('aria-live','polite');$('cloudStatus').title=cloud.status==='saved'?'Dados confirmados no Supabase'+(cloud.savedAt?' às '+cloud.savedAt.toLocaleTimeString('pt-BR'):''):cloud.sync?.pending?'Há alterações que ainda não foram confirmadas pelo Supabase. Mantenha esta página aberta até sincronizar.':'';const offline=typeof navigator!=='undefined'&&navigator.onLine===false;$('cloudStatus').textContent=offline?(cloud.sync?.pending?'Sem conexão — alterações aguardando envio':'Sem conexão'):(label[cloud.status||cloud.mode]||label.local);$('cloudStatus').dataset.status=offline?'offline':cloud.status||cloud.mode;$('cloudIdentity').textContent=cloud.user?cloud.user.email:'Entre para acessar os mesmos estudos em outro dispositivo.';$('cloudConnected').hidden=!cloud.user;$('cloudLoginForm').hidden=!!cloud.user;$('cloudMessage').textContent=cloud.error?cloudErrorText(cloud.error):(cloud.notice||'');$('cloudRecovery').hidden=!cloud.recovery;};
  window.addEventListener('online',()=>cloud.renderStatus());window.addEventListener('offline',()=>cloud.renderStatus());
  cloud.renderStatus();
  if(cloud.user&&window.PlatformAdmin)PlatformAdmin.attach(cloud.client,document.querySelector('.side-menu .tabs')).catch(()=>{});
  if(cloud.account.standalone)$('cloudMigrate').hidden=true;
  $('cloudButton').onclick=()=>{$('cloudError').hidden=true;cloud.renderStatus();$('cloudDialog').showModal();};
  const err=e=>{$('cloudError').textContent=cloudErrorText(e);$('cloudError').hidden=false;};
  const run=async fn=>{const buttons=[...$('cloudDialog').querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);$('cloudError').hidden=true;cloud.notice='';$('cloudMessage').textContent='Aguarde…';try{await fn();}catch(e){$('cloudMessage').textContent='';err(e);}finally{buttons.forEach(b=>b.disabled=false);$('cloudPassword').value='';}};
  const finishLogin=async data=>{if(!data?.session?.user)throw Error('O servidor não retornou uma sessão de acesso. Tente entrar novamente.');if(cloud.authStorage){let saved;try{saved=JSON.parse(await cloud.authStorage.getItem(cloud.authStorageKey));}catch{}if(saved?.user?.id!==data.session.user.id)throw Error('O navegador não manteve a sessão de acesso. Seus estudos continuam preservados.');}if(window.PlatformCycleAccess){const access=await PlatformCycleAccess.check(cloud.client,data.session.user);if(!access.allowed)throw Error(access.message||'Esta conta não tem acesso ao Planejamento.');}location.reload();};
  $('cloudLoginForm').onsubmit=e=>{e.preventDefault();run(async()=>{const {data,error}=await cloud.client.auth.signInWithPassword({email:$('cloudEmail').value.trim(),password:$('cloudPassword').value});if(error)throw error;await finishLogin(data);});};
  $('cloudSignUp').onclick=()=>{if(!$('cloudLoginForm').reportValidity())return;run(async()=>{const {data,error}=await cloud.client.auth.signUp({email:$('cloudEmail').value.trim(),password:$('cloudPassword').value,options:{emailRedirectTo:new URL('./',location.href).href}});if(error)throw error;if(data.session){location.reload();return;}cloud.notice='Confira seu e-mail para confirmar o cadastro. Verifique também a pasta de spam. Depois de confirmar, volte aqui e clique em Entrar na nuvem.';$('cloudMessage').textContent=cloud.notice;$('cloudMessage').scrollIntoView?.({block:'nearest'});});};
  $('cloudReset').onclick=()=>run(async()=>{const email=$('cloudEmail').value.trim();if(!email)throw new Error('Informe seu e-mail primeiro.');const {error}=await cloud.client.auth.resetPasswordForEmail(email,{redirectTo:new URL('./',location.href).href});if(error)throw error;$('cloudMessage').textContent='Se houver uma conta, você receberá as instruções por e-mail.';});
  if(window.StudyAuth&&!cloud.user)StudyAuth.mount($('cloudLoginForm'),{product:'Planejamento',client:cloud.client,feedback:(message,error)=>{cloud.notice=error?'':message;$('cloudMessage').textContent=error?'':message;$('cloudError').hidden=!error;$('cloudError').textContent=error?message:''},success:finishLogin});
  cloud.renderStatus();
  $('cloudNewPasswordForm').onsubmit=e=>{e.preventDefault();run(async()=>{const {error}=await cloud.client.auth.updateUser({password:$('cloudNewPassword').value});if(error)throw error;$('cloudNewPassword').value='';cloud.recovery=false;history.replaceState(null,'',location.pathname);cloud.renderStatus();$('cloudMessage').textContent='Senha atualizada.';});};
  $('cloudSaveNow').onclick=()=>run(async()=>{await (cloud.retrySync?.()||cloud.sync?.flush());if(cloud.sync?.blocked)throw new Error('Não foi possível sincronizar agora. O aplicativo tentará novamente automaticamente.');if(cloud.sync?.pending)throw new Error(cloud.error?cloudErrorText(cloud.error):'Alterações preservadas neste dispositivo. O envio será retomado automaticamente.');});
  $('cloudExport').onclick=()=>hooks.export();
  $('cloudUseRemote').onclick=()=>run(async()=>{
   if(!confirm('Recarregar os dados da nuvem substitui o rascunho local desta conta. Baixe um backup antes se quiser preservá-lo.'))return;
   const {data,error}=await cloud.client.from('ciclo_study_state').select('payload,version').eq('user_id',cloud.user.id).maybeSingle();if(error)throw error;
   if(!data)throw new Error('Esta conta ainda não tem dados na nuvem.');data.payload=cloudHydrateState(data.payload);hooks.validate(data.payload);
   localStorage.setItem(cloud.key,cloudStateJSON(data.payload));localStorage.removeItem(cloud.key+':sync');location.reload();
  });
  $('cloudMigrate').onclick=()=>run(async()=>{
   if(cloud.sync.blocked)throw new Error('Resolva a conexão ou o conflito antes de transferir os dados.');
   const legacy='ciclo-estudos-v1';const raw=localStorage.getItem(legacy+':'+cloud.account.id)||(cloud.account.isOwner?localStorage.getItem(legacy):null);
   if(!raw)throw new Error('Não há estudos locais dessa conta neste navegador. Use Dados e backup para importar seu arquivo.');
   const next=hooks.validate(JSON.parse(raw));
   if(!confirm('Transferir os estudos locais para '+cloud.user.email+'? Os dados desta conta na nuvem serão substituídos. A cópia local original será preservada.'))return;
   hooks.replace(next);await cloud.sync.flush();if(cloud.sync.pending||cloud.sync.blocked)throw new Error('Transferência pendente. Baixe um backup e confira o status antes de sair.');$('cloudMessage').textContent='Estudos transferidos e salvos na nuvem.';
  });
  $('cloudSignOut').onclick=()=>run(async()=>{
   await cloud.sync?.flush();if(cloud.sync?.pending||cloud.sync?.blocked)throw new Error('Há alterações aguardando envio. Aguarde a confirmação de sincronização antes de sair.');
   const {error}=await cloud.client.auth.signOut({scope:'local'});if(error)throw error;location.reload();
  });
  if(cloud.sync){
   cloud.sync.validate=payload=>hooks.validate(payload);
   cloud.sync.onRemote=payload=>{const current=hooks.receive?.(payload)||payload;try{localStorage.setItem(cloud.key,cloudStateJSON(current))}catch(error){cloud.localCacheError=error}const count=payload.syncRecovery?.length||0;if(count)cloud.notice='Alterações sincronizadas. '+count+' diferenças simultâneas foram preservadas em uma cópia de segurança.';cloud.renderStatus();};
   if(!$('cloudExportDifferences')){$('cloudExport').insertAdjacentHTML('afterend','<button type="button" id="cloudExportDifferences">Baixar diferenças preservadas</button>');$('cloudExportDifferences').onclick=()=>{const data=cloud.sync.pending?.payload||cloud.sync.base;if(!data?.syncRecovery?.length){cloud.notice='Não há diferenças simultâneas preservadas.';cloud.renderStatus();return}const url=URL.createObjectURL(new Blob([JSON.stringify({format:'ciclo-diferencas-sincronizacao',exportedAt:new Date().toISOString(),differences:data.syncRecovery},null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='diferencas-sincronizacao.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};}
   let saveTimer=null,firstPendingAt=0;cloud.mark=state=>{
    const payload=structuredClone(state);if(payload.session){payload.session.running=false;payload.session.last=0;}
    cloud.sync.mark(payload);
    clearTimeout(saveTimer);firstPendingAt||=Date.now();saveTimer=setTimeout(()=>{firstPendingAt=0;(cloud.retrySync?.()||cloud.sync.flush());},Date.now()-firstPendingAt>2000?0:500);
   };
   setInterval(()=>{if(navigator.onLine){if(cloud.needsRestore)cloud.retrySync();else cloud.sync.refresh();}},10000);
   window.addEventListener('online',()=>cloud.retrySync?.()||cloud.sync.flush());
   window.addEventListener('pagehide',()=>queueMicrotask(()=>cloud.sync.flush()));
   window.addEventListener('beforeunload',event=>{if(cloud.sync.pending||cloud.cacheWrite&&!cloud.localProtected){cloud.sync.flush();event.preventDefault();event.returnValue='';}});
   if(cloud.sync.pending)(cloud.retrySync?.()||cloud.sync.flush());
   document.addEventListener('visibilitychange',()=>{if(document.hidden)cloud.sync.flush();else if(navigator.onLine&&!document.querySelector('dialog[open]'))cloud.needsRestore?cloud.retrySync():cloud.sync.refresh();});
   window.addEventListener('storage',e=>{if(e.key===cloud.key||e.key===cloud.key+':sync'){if(!cloud.needsRestore&&!cloud.sync.blocked)cloud.sync.refresh();}});
  }
  if(cloud.status==='conflict'||cloud.recovery)setTimeout(()=>{$('cloudButton').click();},300);
 }
};
