export function normalize(value) {
  return String(value).normalize('NFKC').replace(/\s/g,'').toLowerCase()
}

export function guess(raw) {
  // OCR sometimes adds word breaks inside Japanese words. Keep Latin word boundaries.
  raw=raw.replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])[ \t]+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー。、])/gu,'$1')
  const lines=raw.normalize('NFKC').split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
  const title=(lines.find(s=>!/^領\s*収\s*書$/.test(s))||'').slice(0,120)
  const text=lines.map(normalize)
  const day=text.join('\n').match(/(20\d{2})[年./-](\d\d?)[月./-](\d\d?)/)
  const date=day?day[1]+'-'+day[2].padStart(2,'0')+'-'+day[3].padStart(2,'0'):''
  const total=text.find(s=>/^(?:税込)?合計/.test(s))||''
  const amount=total.replace(/,/g,'').match(/\d+/)?.[0]||''
  return {title,date,amount,body:raw.slice(0,50000)}
}

export function matches(doc,query) {
  const q=normalize(query)
  if(!q)return true
  const digits=q.replace(/[¥,円]/g,'')
  if(/^\d+$/.test(digits))return Number(digits)===doc.amount
  return [doc.title,doc.date,doc.date.replaceAll('-','/'),doc.group].some(v=>normalize(v).includes(q))
}

export function yenValue(input) {
  const text=input.normalize('NFKC').trim()
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text))return null
  const amount=Number(text.replaceAll(',',''))
  return Number.isSafeInteger(amount)?amount:null
}

export function receipt(row){
  return {ratio:100,status:'要確認',memo:'',history:[],received:row.date,kind:'紙',...row}
}

export function inRange(row,q){
  return (q.deleted||!row.deleted) && matches(row,q.query||'') &&
    (!q.start || row.date>=q.start) && (!q.end || row.date<=q.end) &&
    (!q.min || row.amount>=Number(q.min)) && (!q.max || row.amount<=Number(q.max))
}

export function allocated(row){
  return Math.round(row.amount*row.ratio/100)
}

export function totals(rows){
  const months=new Map()
  for(const row of rows){
    if(row.deleted)continue
    const key=row.date.slice(0,7)
    const m=months.get(key)||{month:key,count:0,amount:0,share:0}
    m.count++
    m.amount+=row.amount
    m.share+=allocated(row)
    months.set(key,m)
  }
  return Array.from(months.values()).sort((a,b)=>a.month.localeCompare(b.month))
}

export function csv(rows,journal){
  const lines=[journal?['取引年月日','借方勘定科目','借方金額','貸方勘定科目','貸方金額','摘要','証憑ID']:
    ['取引年月日','取引先','金額','勘定科目','事業按分%','メモ','状態','削除','証憑ID']]
  for(const r of rows){
    if(journal && r.deleted)continue
    lines.push(journal?
      [r.date,r.group||'（科目未設定）',allocated(r),'事業主借',allocated(r),[r.title,r.memo].filter(Boolean).join(' '),r.id]:
      [r.date,r.title,r.amount,r.group,r.ratio,r.memo,r.status,r.deleted?'削除済':'',r.id])
  }
  function quote(value){
    const s=String(value??'')
    const guard=/^[\s\u0000-\u001f]*[=+@-]/.test(s.normalize('NFKC'))?"'":''
    return '"'+guard+s.replaceAll('"','""')+'"'
  }
  return '\ufeff'+lines.map(line=>line.map(quote).join(',')).join('\r\n')
}

// Fictional examples shared by the guided tour and its printable receipts.
export function tourEntries(now){
  const samples=[
    ['北町書店','2026-12-21','新聞図書費','未記帳','業界年鑑',2640,100,'展示の参考資料'],
    ['こはる交通','2026-11-22','旅費交通費','要確認','乗車代',2180,100,'会場の下見'],
    ['みどり文具店','2026-12-18','消耗品費','記帳済','ノート',1320,50,'打ち合わせ用のノートとペン']
  ]
  return samples.map(([title,date,group,status,item,amount,ratio,memo],i)=>{
    const lines=[title,'領収書',date.replaceAll('-','/'),'',
      ...(i===2?['ノート      880円','ペン        440円']:[item+'    '+amount.toLocaleString('ja-JP')+'円','']),
      '','合計       '+amount.toLocaleString('ja-JP')+'円']
    return receipt({id:'DEMO-00'+(i+1),changed:now-60000*i,title,date,group,status,amount,ratio,memo,body:lines.join('\n')})
  })
}
