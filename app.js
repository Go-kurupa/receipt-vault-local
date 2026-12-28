'use strict'
const $=id=>document.getElementById(id)
const message=text=>{$('state').textContent=text}
let db, draft=null, viewing=null, busy=false
const fields=['title','body','group','date','amount','ratio','memo','received']
// A tour is a separate page load. No persistent store is opened in this mode.
const tour=new URLSearchParams(location.search).has('demo')?new Map():null
function switchMode(open){
  const url=new URL(location.href)
  url.search=open?'?demo':''
  url.hash=''
  location.replace(url)
}
for(const b of document.querySelectorAll('[data-tour]')){
  b.hidden=!!tour
  b.onclick=()=>switchMode(true)
}
$('tourBar').hidden=!tour
$('finishTour').onclick=()=>switchMode(false)
if(tour){
  document.body.classList.add('tour')
  $('pick').hidden=true
  $('file').disabled=true
  $('register').textContent='見本を読み取る'
  $('save').textContent='見本に保存'
  queueMicrotask(async()=>{
    try{
      for(const doc of tourEntries(Date.now())){
        doc.image=await imageOf(example(doc.body.split('\n')))
        tour.set(doc.id,doc)
      }
      await refresh()
    }catch{message('見本を開けませんでした。いったん終了して開き直してください。')}
  })
}else{
  const database=indexedDB.open('receipt-vault-local',1)
  database.onupgradeneeded=()=>database.result.createObjectStore('entries',{keyPath:'id'})
  database.onsuccess=()=>{db=database.result;refresh()}
  database.onerror=()=>message('このブラウザでは保存領域が使えません。通常のウィンドウで開いてください。')
}
function imageOf(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(image=>image?resolve(image):reject(Error('image')),'image/jpeg',.93))
}

function access(mode,action) {
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction('entries',mode)
    const request=action(transaction.objectStore('entries'))
    transaction.oncomplete=()=>resolve(request.result)
    transaction.onabort=()=>reject(transaction.error)
  })
}
function element(tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  return el
}

const states=['未記帳','要確認','記帳済']
const yen=n=>'¥'+n.toLocaleString('ja-JP')
const day=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
let all=[],shown=[],limit=100,dirty=false,download=null
function lock(flag){
  busy=flag
  for(const id of ['archive','dialog'])$(id).inert=flag
}
async function refresh(){
  if(!db&&!tour)return
  try{
    all=(tour?structuredClone([...tour.values()]):await access('readonly',s=>s.getAll())).map(receipt)
    all.sort((a,b)=>b.changed-a.changed)
    draw()
  }catch{message('読み込めませんでした。再読み込みしてください。')}
}
function row(host,cells){
  const tr=element('tr','')
  for(const value of cells)tr.append(element('td',value))
  host.append(tr)
  return tr
}
function draw(){
  const q={}
  for(const key of ['start','end','min','max'])q[key]=$(key).value
  q.deleted=$('deleted').checked
  q.query=$('find').value
  const period=$('period').value
  $('dates').hidden=period!=='日付指定'
  if($('dates').hidden){
    q.start=q.end=''
    if(period!=='すべて'){
      const now=new Date()
      const month=now.getMonth()-(period==='先月'?1:0)
      q.start=day(new Date(now.getFullYear(),month,1))
      q.end=day(new Date(now.getFullYear(),month+1,0))
    }
  }
  const conditions=[q.min&&q.min+'円以上',q.max&&q.max+'円以下',q.deleted&&'削除済みも表示'].filter(Boolean)
  $('applied').textContent=conditions.length?'（'+conditions.join('・')+'）':''
  const invalid=q.start&&q.end&&q.start>q.end?'開始日を終了日以前にしてください。':
    [q.min,q.max].some(v=>v&&!/^\d+$/.test(v))?'金額には0以上の整数を入力してください。':
    q.min&&q.max&&+q.min>+q.max?'下限を上限以下にしてください。':''
  $('issue').textContent=invalid
  $('empty').hidden=!!all.length||!!tour
  if(tour&&!all.length)message('見本が空になりました。ページを開き直すと元に戻ります。')
  $('records').hidden=!all.length
  const base=invalid?[]:all.filter(r=>inRange(r,q))
  const state=$('status').value
  $('status').replaceChildren()
  for(const k of ['',...states]){
    const count=k?base.filter(r=>!r.deleted&&r.status===k).length:base.length
    $('status').add(new Option((k||'すべて')+'（'+count+'）',k))
  }
  $('status').value=state
  shown=state?base.filter(r=>!r.deleted&&r.status===state):base
  $('count').textContent=shown.length+' 件／全 '+all.length+' 件'
  $('noMatch').hidden=!!shown.length||!!invalid
  $('results').hidden=!shown.length
  $('list').replaceChildren()
  for(const r of shown.slice(0,limit)){
    const tr=row($('list'),[r.date,'',yen(r.amount),r.group||'—',r.deleted?'削除済':r.status,r.history.length?'履歴あり':'—'])
    tr.cells[1].append(element('button',r.title))
    tr.cells[1].className='vendor'
    tr.cells[2].className='num'
    if(r.deleted)tr.className='dim'
    else if(r.status==='要確認')tr.cells[4].className='review'
    tr.onclick=()=>openReceipt(r)
  }
  $('more').hidden=shown.length<=limit
  const groups=totals(shown)
  $('month').replaceChildren();$('total').replaceChildren()
  $('summary').hidden=!groups.length
  for(const m of groups)row($('month'),[m.month,m.count,yen(m.amount),yen(m.share)])
  const sum=key=>groups.reduce((n,m)=>n+m[key],0)
  row($('total'),['合計',sum('count'),yen(sum('amount')),yen(sum('share'))])
  const review=shown.filter(r=>!r.deleted&&r.status==='要確認').length
  $('review').textContent=review?'要確認 '+review+' 件を含みます':''
  $('review').hidden=!review
  $('csv').textContent='台帳 CSV（'+shown.length+' 件）'
  $('journal').textContent='仕訳 CSV（'+sum('count')+' 件）'
  $('journal').disabled=!groups.length
}
function reset(){
  for(const id of ['start','end','min','max','find','status'])$(id).value=''
  $('period').selectedIndex=0
  $('deleted').checked=$('extras').open=false
  limit=100
}
$('more').onclick=()=>{limit+=100;draw()}
$('clear').onclick=()=>{reset();draw()}
document.querySelector('.filters').oninput=()=>{limit=100;draw()}
$('refresh').onclick=()=>{message('');refresh()}
for(const id of ['showList','help'])$(id).onclick=()=>{
  $('archive').hidden=id==='help'
  $('manual').hidden=id!=='help'
  $(id==='help'?'showList':'help').removeAttribute('aria-current')
  $(id).setAttribute('aria-current','page')
}
$('register').onclick=()=>{if(tour)return read(null);$('intake').hidden=false;$('pick').focus()}
$('begin').onclick=()=>$('pick').click()
$('hide').onclick=()=>{$('intake').hidden=true;message('')}
for(const id of ['csv','journal'])$(id).onclick=()=>{
  if(!shown.length)return
  const a=element('a','')
  const blob=new Blob([csv(shown,id==='journal')],{type:'text/csv;charset=utf-8'})
  a.href=URL.createObjectURL(blob)
  a.download=(tour?'DEMO-':'')+(id==='csv'?'receipts':'journal')+'-'+day()+'.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

function facts(id,values){
  $(id).replaceChildren()
  for(const [key,value] of Object.entries(values)){
    $(id).append(element('dt',key),element('dd',value||'—'))
  }
}
function editMode(on){
  $('fields').hidden=!on
  $('detail').hidden=on
  for(const id of fields)$(id).value=draft[id]??''
  $('stage').value=draft.status
  $('similar').hidden=true
  $('confirmDuplicate').checked=false
  $('remove').hidden=on||!!draft.deleted
  $('restore').hidden=$('purge').hidden=on||!draft.deleted
  if(on)$('amount').focus()
}
function openReceipt(r){
  draft=r;dirty=false;message('')
  $('error').textContent=''
  $('intake').hidden=true
  $('heading').textContent=(tour?'見本 ｜ ':'')+(r.id?'領収書の詳細':'領収書を登録')
  $('preview').hidden=!r.image
  $('pdf').hidden=r.kind!=='電子'
  if(r.image){
    viewing=URL.createObjectURL(r.image)
    $('preview').src=viewing
  }
  const file=r.file||r.image
  $('download').hidden=!file
  if(file){
    download=URL.createObjectURL(file)
    $('download').href=download
    $('download').textContent=r.file?'原本を保存':'保存画像を取得'
    $('download').download=(tour?'DEMO-':'')+'receipt.'+({'application/pdf':'pdf','image/webp':'webp','image/png':'png'}[file.type]||'jpg')
  }
  facts('facts',{'金額':yen(r.amount||0),'取引年月日':r.date,'取引先':r.title})
  facts('extra',{'勘定科目':r.group,'事業按分':r.ratio+'%','用途メモ':r.memo,'受領日':r.received,'区分':r.kind,'証憑ID':r.id})
  $('edit').hidden=!!r.deleted
  $('statuses').replaceChildren()
  if(r.deleted)$('statuses').textContent='削除済'
  else for(const status of states){
    const b=element('button',status)
    b.setAttribute('aria-pressed',r.status===status)
    b.disabled=r.status===status
    b.onclick=()=>commit({...draft,status})
    $('statuses').append(b)
  }
  $('revisions').replaceChildren()
  $('history').hidden=!r.history.length
  for(const prev of [...r.history].reverse()){
    $('revisions').append(element('p',[new Date(prev.changed).toLocaleString('ja-JP'),prev.date,prev.title,yen(prev.amount),prev.group,prev.ratio+'%',prev.deleted?'削除済':prev.status,prev.memo].join('　')))
  }
  $('original').textContent=r.original??r.body
  $('raw').hidden=!$('original').textContent
  $('history').open=$('raw').open=false
  $('dialog').showModal()
  editMode(!r.id)
  $('dialog').scrollTop=0
}
function closeReceipt(){
  $('dialog').close()
  if(viewing)URL.revokeObjectURL(viewing)
  if(download)URL.revokeObjectURL(download)
  $('preview').removeAttribute('src');$('download').removeAttribute('href')
  draft=viewing=download=null;dirty=false
}
function cancel(){
  if(!busy&&(!dirty||confirm('保存前の変更を破棄しますか？')))closeReceipt()
}
$('cancel').onclick=cancel
$('dialog').oncancel=e=>{e.preventDefault();cancel()}
$('abort').onclick=()=>{
  if(!draft.id)return cancel()
  if(dirty&&!confirm('保存前の変更を破棄しますか？'))return
  dirty=false;editMode(false)
}
$('edit').onclick=()=>editMode(true)
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}})

async function commit(next){
  if(busy)return
  lock(true)
  const isNew=!draft.id
  if(next){
    next.id=draft.id||crypto.randomUUID()
    next.changed=Math.max(Date.now(),(draft.changed||0)+1)
    if(!isNew){
      const {history,image,file,body,original,...prev}=draft
      next.history=[...history,prev]
    }
  }
  try{
    if(tour){
      if(next)tour.set(next.id,structuredClone(next))
      else tour.delete(draft.id)
    }else await new Promise((resolve,reject)=>{
      const tx=db.transaction('entries','readwrite')
      const store=tx.objectStore('entries')
      tx.oncomplete=resolve
      tx.onabort=()=>reject(tx.error||Error('conflict'))
      if(isNew){store.add(next);return}
      const check=store.get(draft.id)
      check.onsuccess=()=>{
        if(check.result?.changed!==draft.changed){tx.abort();return}
        if(next)store.put(next)
        else store.delete(draft.id)
      }
    })
    closeReceipt()
    if(isNew)reset()
    await refresh()
    if(!tour||all.length)message(tour?'見本を更新しました。終了すると変更は消えます。':next?'このブラウザに保存しました。':'完全に削除しました。')
  }catch(err){
    $('error').textContent=err?.message==='conflict'?'ほかの画面で変更されました。内容を控え、一覧を再読み込みしてください。':'保存できませんでした。ブラウザの保存設定や空き容量を確認してください。'
  }finally{lock(false)}
}
$('remove').onclick=()=>{if(confirm('削除済みにしますか？ 集計と仕訳から外れます。'))commit({...draft,deleted:true})}
$('restore').onclick=()=>commit({...draft,deleted:false})
$('purge').onclick=()=>{if(confirm('保存した原本と変更履歴も完全に削除します。元には戻せません。'))commit(null)}
$('fields').oninput=e=>{
  dirty=true
  if(['amount','title','date'].includes(e.target.id)){
    $('confirmDuplicate').checked=false
    $('similar').hidden=true
  }
}
$('fields').onsubmit=e=>{
  e.preventDefault()
  const entry={...draft,status:$('stage').value}
  for(const id of fields)entry[id]=$(id).value.trim()
  entry.ratio=Number(entry.ratio)
  entry.amount=yenValue(entry.amount)
  if(!entry.title||entry.amount===null||entry.amount>99999999999){
    $('error').textContent='取引先と11桁以内の整数金額を確認してください。'
    $('dialog').scrollTop=0
    return
  }
  const same=all.some(r=>!r.deleted&&r.id!==entry.id&&r.amount===entry.amount&&r.date===entry.date&&normalize(r.title)===normalize(entry.title))
  if(same&&!$('confirmDuplicate').checked){
    $('similar').hidden=false;$('confirmDuplicate').focus();return
  }
  commit(entry)
}
function example(contents){
  const canvas=document.createElement('canvas')
  canvas.width=980;canvas.height=1100
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='#111'
  const lines=contents||['みどり文具店','領収書','2026/12/18','','ノート      880円','ペン        440円','','合計       1,320円']
  lines.forEach((line,n)=>{
    ctx.font=(n===0?'bold 72px':'60px')+' sans-serif'
    ctx.fillText(line,84,124+n*120)
  })
  return canvas
}
async function decode(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>16*1024*1024)throw Error()
  const bitmap=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  const ratio=Math.min(1,2100/Math.max(bitmap.width,bitmap.height))
  canvas.width=Math.max(1,Math.round(bitmap.width*ratio))
  canvas.height=Math.max(1,Math.round(bitmap.height*ratio))
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  bitmap.close()
  return canvas
}
const bytes=encoded=>Uint8Array.from(atob(encoded),v=>v.charCodeAt(0))
async function recognize(canvas){
  // v6 expects data objects when loading dictionaries but language codes on init.
  const setup=`self.addEventListener('message',({data})=>{
    if(data.action==='initialize')data.payload.langs='jpn+eng'
  });\n`
  const workerPath=URL.createObjectURL(new Blob([setup,bytes(resources.worker)],{type:'text/javascript'}))
  let worker,timeout,fail
  const failure=new Promise((_,reject)=>{
    fail=reject
    timeout=setTimeout(()=>reject(Error('OCR timeout')),90000)
  })
  async function scan(){
    const langs=['jpn','eng'].map(code=>({code,data:bytes(resources[code])}))
    worker=await Tesseract.createWorker(langs,1,{workerPath,workerBlobURL:false,cacheMethod:'none',errorHandler:fail})
    await worker.setParameters({tessedit_pageseg_mode:'6'})
    return (await worker.recognize(canvas)).data.text
  }
  try {return await Promise.race([scan(),failure])}
  finally{
    clearTimeout(timeout)
    if(worker)await worker.terminate()
    URL.revokeObjectURL(workerPath)
  }
}
async function read(file){
  if(tour&&file)return
  if(busy)return
  lock(true)
  message('画像を開いています…')
  try{
    if(file?.type==='application/pdf'){
      if(file.size>16*1024*1024||await file.slice(0,5).text()!=='%PDF-')throw Error()
      openReceipt(receipt({file,kind:'電子',received:day(),date:'',title:'',body:''}))
      return
    }
    const canvas=file?await decode(file):example()
    const image=await imageOf(canvas)
    if(!image)throw Error()
    message('端末内で文字を読み取っています…')
    let raw=''
    try{raw=await recognize(canvas)}catch{}
    openReceipt(receipt({...guess(raw),original:raw.slice(0,50000),image,file:file||image,received:day(),group:''}))
    if(!raw.trim())$('error').textContent=('文字を読み取れませんでした。画像を見ながら入力できます。')
  }catch{message('画像を開けませんでした。16MB以下のJPEG、PNG、WebP、PDFを選んでください。')}
  finally{lock(false)}
}
$('pick').onclick=()=>$('file').click()
$('file').onchange=()=>{
  const file=$('file').files[0]
  $('file').value=''
  if(file)read(file)
}
$('sample').onclick=()=>read(null)
