import test from 'node:test'
import assert from 'node:assert/strict'
import {guideGroups,guideTopics,findTopics} from '../src/guideTopics.js'
import {byId,defaults,keyLabel,withShortcut} from '../src/shortcutKeys.js'

const match=(text,group='全部',keys=defaults)=>findTopics(text,group,keys).map(topic=>topic.id)

test('全部主题和分组覆盖相同的指南，引用现有快捷命令',()=>{
  const all=match('  ')
  assert.equal(new Set(all).size,guideTopics.length)
  const groups=guideGroups.slice(1).map(group=>match('',group))
  assert.ok(groups.every(group=>group.length))
  assert.deepEqual(groups.flat().sort(),all.sort())
  for(const topic of guideTopics){
    assert.ok(topic.title&&topic.summary&&topic.steps.length,topic.id)
    for(const id of topic.keys||[])assert.ok(byId.has(id),id)
  }
})

test('搜索标题、正文、别名和示例时尊重主题，支持空格分词和英文大小写',()=>{
  assert.deepEqual(match('  api   KEY 引用 ', 'AI 助手'),['ai'])
  assert.deepEqual(match('旧版 .frock.html Finder'),['project'])
  assert.deepEqual(match('新建 手机收件箱 扫码 归档'),['phone'])
  assert.deepEqual(match('print(42)','写作'),['markdown'])
  assert.deepEqual(match('重试保存'),['save'])
  assert.deepEqual(match('重试保存','画布'),[])
  assert.deepEqual(match('[不存在的内容]'),[])
})

test('搜命令名和当前绑定，修改或清除按键后结果随之更新',()=>{
  const changed=withShortcut(defaults,'codeBlock','Mod-Ctrl-Shift-p')
  const key=keyLabel(changed.codeBlock)
  assert.deepEqual(match('插入代码块','写作'),['markdown'])
  assert.deepEqual(match(key,'写作',changed),['markdown'])
  assert.deepEqual(match(keyLabel(defaults.codeBlock),'写作',changed),[])
  assert.deepEqual(match(key,'写作',withShortcut(changed,'codeBlock','')),[])
})

test('每篇图解都有可搜索的中文描述，精简界面的入口可按操作查找',()=>{
  const descriptions=new Set()
  for(const topic of guideTopics){
    assert.match(topic.figure,/\p{Script=Han}/u,topic.id)
    assert.deepEqual(match(topic.figure),[topic.id])
    descriptions.add(topic.figure)
  }
  assert.equal(descriptions.size,guideTopics.length)
  assert.deepEqual(match('精简工具栏','入门'),['tools'])
  assert.deepEqual(match('更多画布工具 分组','画布'),['cards'])
  assert.deepEqual(match('插入 图片 assets','写作'),['images'])
  assert.deepEqual(match('适应视图 导航图','画布'),['navigate'])
  assert.deepEqual(match('USB 时序','入门'),['phone'])
  assert.deepEqual(match('在手机上打开 frock 拍照'),['phone'])
})

test('指南不再展示已移除的编辑工具，普通 AI 和图文笔记仍可查找',()=>{
  for(const term of ['手写笔记','原稿','纸上笔记','本机识别文字','分章整理'])assert.deepEqual(match(term),[])
  assert.deepEqual(match('Markdown PDF 无限画布','画布'),['embed'])
  assert.deepEqual(match('绘制画布','AI 助手'),['ai-draw'])
})
