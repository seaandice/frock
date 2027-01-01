import test from 'node:test'
import assert from 'node:assert/strict'
import {blocks} from '../src/mogeText.js'
import {outlineTree,currentSection} from '../src/navigator.js'

function entries(md){
  return blocks(md).filter(n=>n.level).map((h,i)=>({key:'h'+i,label:h.title,level:h.level}))
}
test('Markdown 大纲保留完整标题层级，隐藏行内标记，排除围栏与引用中的标题',()=>{
  const md=['# **开头** 与 [链接](a.md)','## ==重点== 来自 `示例` 和 $x_i$',
    '~~~py\n# 注释\n~~~','> ### 引用','章节\n------','### 3','#### 4','##### 5','###### 6'].join('\r\n\r\n')
  const headings=entries(md)
  assert.deepEqual(headings.map(n=>n.label),['开头 与 链接','重点 来自 示例 和 x_i','章节','3','4','5','6'])
  assert.deepEqual(headings.map(n=>n.level),[1,2,2,3,4,5,6])
})

test('缺级标题挂在最近上级，重名标题可独立定位',()=>{
  const heads=entries('## 介绍\n\n#### 材料\n\n###### 小节\n\n### 方法\n\n# 总结\n\n### 小节')
  const {all,roots,parents}=outlineTree(heads)
  assert.deepEqual(all.map(n=>n.depth),[0,1,2,1,0,1])
  assert.deepEqual(roots.map(n=>n.label),['介绍','总结'])
  assert.deepEqual(parents,['h0','h1','h4'])
  assert.deepEqual(all.filter(n=>n.label==='小节').map(n=>n.parentKey),['h1','h4'])
  assert.equal(heads[0].children,undefined)
})

test('搜索忽略大小写和两端空白，只列出匹配项和上级，清空恢复完整树',()=>{
  const heads=entries('# 开头\n\n## 子标题\n\n### CNN 实验\n\n### 另一节\n\n# 末尾')
  const result=outlineTree(heads,' cnn ')
  assert.equal(result.roots.length,1)
  assert.equal(result.roots[0].children[0].children.length,1)
  assert.equal(result.roots[0].children[0].children[0].label,'CNN 实验')
  assert.equal(outlineTree(heads,'空结果').roots.length,0)
  assert.equal(outlineTree(heads).roots[0].children[0].children.length,2)
})

test('滚动跟踪支持空文档、开头、精确分界和最后标题',()=>{
  assert.equal(currentSection([],0),-1)
  const coords=[30,160.25,227,300]
  assert.deepEqual([0,30,160,160.25,260,300,555].map(top=>currentSection(coords,top)),[0,0,0,1,2,3,3])
})
