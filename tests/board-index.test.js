import assert from 'node:assert/strict'
import test from 'node:test'
import {relatedCards,searchCards} from '../src/boardIndex.js'

const cards=[
  {node:{id:'a',type:'text',text:'正文\n'+'前'.repeat(40)+'React 组件'+'后'.repeat(80),
    moyuBlocks:[{id:'b1',x:20,y:30,text:'代码 C++ [1]'}],
    moyuPositionedText:[{id:'p',x:0,y:0,width:10,height:20,text:'位置笔记'}],
    moyuMarkdown:'文档/旧版.md',moyuPdfLinks:[{path:'资料/索引.pdf'}]},title:'文献综述'},
  {node:{id:'b',type:'group',moyuNote:{text:'框内\n  介绍'}},title:'React 示例'},
  {node:{id:'c',type:'link',url:'https://example.org/resource'},title:'项目首页'},
  {node:{id:'d',type:'file',file:'论文章节.md'},title:'附件'},
  {node:{id:'e',type:'text',text:'![图片](data:image/png;base64,FAKEPAYLOAD) 原文',
    moyuMarkdownLinks:[{path:'资料/新版.md'}],moyuTask:{title:'阅读任务'}},title:'图表'}
]

test('空搜索按文档顺序，标题优先，正文保留命中词原文和短片段',()=>{
  assert.equal(searchCards(cards,'  '),cards)
  const results=searchCards(cards,' rEAct ')
  assert.deepEqual(results.map(r=>r.node.id),['b','a'])
  assert.deepEqual(results[0].heading,['','React',' 示例'])
  const [before,match,after]=results[1].snippet
  assert.equal(match,'React')
  assert.ok(before.startsWith('…')&&after.endsWith('…')&&after.startsWith(' 组件'))
  assert.ok(before.length+after.length<48)
  assert.equal(cards[0].snippet,undefined)
})

test('匹配正文之外的方块、分组、定位文字、任务、文件及链接，跳过图片编码',()=>{
  for(const [id,terms] of Object.entries({
    a:['C++ [1]','位置笔记','旧版.md','索引.PDF'],b:['框内 介绍'],
    c:['example.org'],d:['论文章节'],e:['新版.md','原文','阅读任务']
  })){
    for(const term of terms)assert.deepEqual(searchCards(cards,term).map(r=>r.node.id),[id])
  }
  assert.deepEqual(searchCards(cards,'FAKEPAYLOAD'),[])
  const updated={...cards[0],node:{...cards[0].node,text:'最新正文'}}
  assert.equal(searchCards([updated],'最新正文')[0].node.id,'a')
  assert.deepEqual(searchCards([updated],'react'),[])
})

test('从当前卡片看箭头实际方向，区分反向、双向、无箭头和默认箭头',()=>{
  const byId=new Map(cards.map(c=>[c.node.id,c]))
  const edges=[
    {fromNode:'a',toNode:'b',label:'引用'},
    {fromNode:'a',toNode:'c',fromEnd:'arrow',toEnd:'none'},
    {fromNode:'d',toNode:'a',fromEnd:'arrow'},
    {fromNode:'e',toNode:'a',toEnd:'none'}
  ]
  const links=relatedCards(byId,edges,'a')
  assert.deepEqual(links.map(item=>item.direction),['out','in','both','none'])
  assert.equal(relatedCards(byId,edges,'b')[0].direction,'in')
  assert.equal(relatedCards(byId,edges,'c')[0].direction,'out')
  assert.deepEqual(relatedCards(byId,edges,undefined),[])
})

test('按目标卡片合并重复连线和双向关系，忽略自环及缺失的端点',()=>{
  const byId=new Map(cards.map(c=>[c.node.id,c]))
  const links=relatedCards(byId,[
    {fromNode:'a',toNode:'b',label:'引用'},
    {fromNode:'a',toNode:'b',label:'引用',moyuFromBlock:'b1'},
    {fromNode:'b',toNode:'a',label:'补充'},
    {fromNode:'a',toNode:'a'},{fromNode:'a',toNode:'missing'}
  ],'a')
  assert.deepEqual(links,[{...cards[1],direction:'both',caption:'引用 · 补充'}])
})
