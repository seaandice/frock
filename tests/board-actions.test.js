import test from 'node:test'
import assert from 'node:assert/strict'
import {boardActions} from '../src/boardActions.js'

function menu(type,values={}){
  const done=[]
  const entries=boardActions({type,...values,act:action=>done.push(action)}).filter(Boolean)
  assert.equal(new Set(entries.map(item=>item.label)).size,entries.length)
  assert.equal(done.length,0)
  return {done,find:label=>entries.find(item=>item.label===label)}
}

test('空白处的全选和撤销随白板状态变化',()=>{
  const empty=menu('blank')
  for(const label of ['全选画布','适应画布','撤销','重做'])assert.equal(empty.find(label).disabled,true)
  const full=menu('blank',{available:true,canUndo:true})
  assert.equal(full.find('全选画布').disabled,false)
  assert.equal(full.find('撤销').disabled,false)
  full.find('在此新建卡片').run()
  assert.deepEqual(full.done,['create'])
})

test('多选菜单保留批量操作，已有分组不再嵌套分组',()=>{
  const many=menu('many',{canGroup:true})
  many.find('将所选放入分组').run()
  many.find('按网格整理').run()
  assert.deepEqual(many.done,['group','grid'])
  assert.equal(many.find('删除所选').danger,true)
  const mixed=menu('many',{canGroup:false})
  assert.equal(mixed.find('将所选放入分组'),undefined)
  assert.ok(mixed.find('创建副本'))
})

test('卡片、分组和方块操作指向各自对象',()=>{
  const text=menu('node',{node:{type:'text'}})
  text.find('卡片设置…').run()
  text.find('延伸卡片').run()
  assert.deepEqual(text.done,['settings','extend'])
  const group=menu('node',{node:{type:'group'}})
  assert.ok(group.find('编辑分组文字'))
  assert.equal(group.find('删除分组框').danger,true)
  assert.equal(group.find('删除卡片'),undefined)
  assert.ok(menu('block').find('编辑方块文字'))
})

test('仅单箭头连线可反向，虚实切换和自动走线状态正确',()=>{
  const single=menu('edge',{edge:{moyuDashed:true,moyuBend:{x:2,y:3}}})
  single.find('反转箭头').run()
  single.find('设为实线').run()
  assert.deepEqual(single.done,['flip','dash'])
  assert.equal(single.find('恢复自动走线').disabled,false)
  for(const edge of [{fromEnd:'arrow',toEnd:'arrow'},{fromEnd:'none',toEnd:'none'}]){
    assert.equal(menu('edge',{edge}).find('反转箭头'),undefined)
  }
})
