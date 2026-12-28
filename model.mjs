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
