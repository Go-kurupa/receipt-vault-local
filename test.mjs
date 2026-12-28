import test from 'node:test'
import assert from 'node:assert/strict'
import {guess,matches,yenValue} from './model.mjs'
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
