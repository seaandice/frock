import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCanvas} from '../src/canvas.js'
import {frameView} from '../src/boardGeometry.js'
import {cardOverview, overviewLayout, overviewWire, readingView, smallTitle} from '../src/boardOverview.js'

const card={id:'a',type:'text',x:180,y:-400,width:304,height:172,text:''}

test('概览清理 Markdown，保留列表、链接文字和代码，每张卡的标题只显示一次',()=>{
  const {nodes:[node]}=parseCanvas({nodes:[{...card,text:
    '# **研究问题**\n\n- [ ] 读[论文](https://example.test/)\n- [x] 记录 `结果`\n\n```py\nprint(1)\n```'}]})
  const before=JSON.stringify(node)
  assert.deepEqual(cardOverview(node),{title:'研究问题',text:'读论文 · 记录 结果 · print(1)',kind:'笔记'})
  assert.equal(cardOverview(node),cardOverview(node))
  assert.equal(cardOverview({...node,moyuTitle:'实验'}).title,'实验')
  assert.equal(JSON.stringify(node),before)
})

test('支持任务、定位文字、内部方块、关联文件和链接，空卡片也有名称',()=>{
  const task={...card,moyuTask:{title:'验证结果',completedAt:'2026-01-05T15:21'},moyuPositionedText:[
    {id:'p',x:0,y:0,width:20,height:20,text:'**备注**'}]}
  assert.deepEqual(cardOverview(task),{title:'验证结果',text:'备注',kind:'已完成'})
  assert.equal(cardOverview({...task,moyuTask:{title:'计划'}}).kind,'待完成')
  assert.deepEqual(cardOverview({...card,moyuBlocks:[{id:'b',x:20,y:12,text:'## 结论\n结果'}]}),
    {title:'结论',text:'结果',kind:'结构卡片'})
  assert.equal(cardOverview({...card,moyuPdfLinks:[{path:'目录/资料.pdf'}]}).title,'资料.pdf')
  assert.equal(cardOverview({...card,moyuMarkdown:'参考/笔记.md'}).title,'笔记.md')
  assert.deepEqual(cardOverview({type:'file',file:'参考/图表.png'}),{title:'图表.png',text:'参考',kind:'文件'})
  assert.equal(cardOverview({type:'link',url:'https://www.example.test/notes'}).title,'example.test')
  assert.equal(cardOverview(card).title,'空白卡片')
})

test('按实际显示尺寸决定层级，卡片变宽或变长时不截半行',()=>{
  const tier=k=>overviewLayout(card.width,card.height,k).tier
  assert.deepEqual([.05,.1,.25,.4].map(tier),['mark','small','title','detail'])
  assert.equal(overviewLayout(600,360,.25).tier,'detail')
  assert.equal(overviewLayout(600,45,.25).tier,'mark')
  assert.equal(overviewLayout(304,172,.4,'输入').bodyLines,2)
  for(let height=1;height<400;height++){
    const {tier,titleLines,bodyLines}=overviewLayout(150,height,1)
    if(tier==='detail')assert.ok(titleLines*16+bodyLines*14+6<=height)
    else assert.equal(bodyLines,0)
  }
})

test('极小卡片保留有意义的短标题与组合字符，低倍连线保持可见',()=>{
  assert.equal(smallTitle('缩放点积注意力',30),'缩放')
  assert.equal(smallTitle('CPU',27),'CPU')
  assert.equal(smallTitle('👩‍💻研究记录',30),'👩‍💻研')
  for(const k of [.03,.1,.15,.25,.5]){
    const wire=overviewWire(k)
    assert.ok(wire.wireWidth*k>=.75)
    assert.ok(wire.arrowSize*k>=.8)
  }
  assert.deepEqual(overviewWire(1),{arrowSize:9.5,wireWidth:1.6})
})

test('打开巨卡时从卡片开头阅读，适合视口的普通卡片和分组维持原有取景',()=>{
  const large={...card,width:4200,height:7000}
  const fit=frameView(800,600,[large])
  const {k,x,y}=readingView(fit,large,800,600,60,86)
  assert.ok(k>.85 && x+k*large.x>60 && y+k*large.y>86)
  assert.equal(readingView(fit,{...large,type:'group'},800,600),fit)
  const normal=frameView(800,600,[card])
  assert.equal(readingView(normal,card,800,600),normal)
})
