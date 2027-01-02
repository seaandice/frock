import test from 'node:test'
import assert from 'node:assert/strict'
import {verticalTableMove} from '../src/tableNavigation.js'

const up={key:'ArrowUp'},down={key:'ArrowDown'}

test('表格首尾行可以离开，中间逐行移动，单行表头也可向两侧离开',()=>{
  for(const field of [null,{selectionStart:0,selectionEnd:0,value:''}]){
    assert.deepEqual(verticalTableMove(up,0,3,field),{exit:-1})
    assert.deepEqual(verticalTableMove(down,0,3,field),{row:1})
    assert.deepEqual(verticalTableMove(down,1,3,field),{row:2})
    assert.deepEqual(verticalTableMove(up,2,3,field),{row:1})
    assert.deepEqual(verticalTableMove(down,2,3,field),{exit:1})
    assert.deepEqual(verticalTableMove(up,0,1,field),{exit:-1})
    assert.deepEqual(verticalTableMove(down,0,1,field),{exit:1})
  }
})

test('普通 Enter 和 Tab 继续由单元格处理，⌘Enter 与 Ctrl+Enter 可从任意一行回到正文',()=>{
  assert.equal(verticalTableMove({key:'Enter'},1,3),undefined)
  assert.equal(verticalTableMove({key:'Tab'},2,3),undefined)
  for(const modifier of ['metaKey','ctrlKey']){
    assert.deepEqual(verticalTableMove({key:'Enter',[modifier]:true},1,3),{exit:1})
  }
})

test('不打断输入法、组合键、选区和单元格里的原生多行导航',()=>{
  for(const modifier of ['isComposing','defaultPrevented','shiftKey','altKey','metaKey','ctrlKey']){
    assert.equal(verticalTableMove({...down,[modifier]:true},1,2),undefined)
  }
  assert.equal(verticalTableMove({key:'Enter',metaKey:true,keyCode:229},0,2),undefined)
  assert.equal(verticalTableMove(up,0,2,{value:'内容',selectionStart:0,selectionEnd:1}),undefined)
  const field={value:'上\n下',selectionStart:0,selectionEnd:0}
  assert.equal(verticalTableMove(down,1,2,field),undefined)
  assert.deepEqual(verticalTableMove(up,0,2,field),{exit:-1})
  field.selectionStart=field.selectionEnd=3
  assert.equal(verticalTableMove(up,0,2,field),undefined)
  assert.deepEqual(verticalTableMove(down,1,2,field),{exit:1})
})
