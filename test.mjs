import test from 'node:test'
import assert from 'node:assert/strict'
import {tourEntries,guess,matches,yenValue} from './model.mjs'
const doc={title:'みどり文具店',amount:1320,date:'2026-12-18',group:'消耗品費'}
for(const [q,ok] of [['1,320円',true],['１３２０',true],['132',false],['文具',true],['2026/12/18',true],['消耗品',true],['',true]])test('検索 '+q,()=>assert.equal(matches(doc,q),ok))
test('空白の画像',()=>assert.equal(guess('  ').title,''))
test('領収書',()=>{
 const item=guess('文具店\n2026年2月3日\n小計 1,200\n合計 ￥1,320')
 assert.equal(item.amount,'1320')
 assert.equal(item.date,'2026-02-03')
 assert.equal(item.title,'文具店')
})
test('不明な金額は空欄',()=>assert.equal(guess('小計 1200').amount,''))
test('金額の検証',()=>{
 for(const bad of ['-1','0.1','', '1,1','9e3'])assert.equal(yenValue(bad),null)
 assert.equal(yenValue('０'),0)
 assert.equal(yenValue('１，３２０'),1320)
})

import {receipt,totals,csv,inRange,allocated} from './model.mjs'
const a=receipt({...doc,id:'1',amount:1001,ratio:50})
const b=receipt({...doc,id:'2',amount:0,date:'2026-11-02'})
const c={...a,deleted:true}
test('旧版は要確認、事業按分100%',()=>assert.equal(b.ratio===100&&b.status==='要確認',true))
test('削除済を除外し、1件ごとに円に丸める',()=>{
  assert.equal(allocated(a),501)
  assert.deepEqual(totals([a,c,a,b]).map(m=>[m.count,m.amount,m.share]),[[1,0,0],[2,2002,1002]])
})
test('範囲の両端と削除済の扱い',()=>{
  assert.ok(inRange(a,{min:'1001',max:'1001',start:a.date,end:a.date}))
  assert.ok(!inRange(b,{min:'1'}))
  assert.ok(!inRange(a,{end:b.date}))
  assert.ok(!inRange(c,{}))
  assert.ok(inRange(c,{deleted:true}))
})
test('CSVの数式、引用符、仕訳の除外',()=>{
  assert.ok(csv([{...a,title:'=1+1',memo:'A"B'}],false).includes("'=1+1"))
  assert.ok(csv([{...a,memo:'A"B'}],false).includes('A""B'))
  assert.equal(csv([a,c],true).split('\r\n').length,2)
  assert.ok(csv([a,c],true).includes('501'))
})

test('見本は明細、画像用の文字、月次集計の金額が揃う',()=>{
  const docs=tourEntries(1000000)
  for(const d of docs){
    const parsed=guess(d.body)
    assert.equal(+parsed.amount,d.amount)
    assert.equal(parsed.title,d.title)
    assert.equal(parsed.date,d.date)
  }
  assert.deepEqual(totals(docs).map(m=>[m.month,m.amount,m.share]),[['2026-11',2180,2180],['2026-12',3960,3300]])
  assert.equal(allocated(docs.find(d=>matches(d,'文具'))),660)
})
