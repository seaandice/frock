import test from 'node:test'
import assert from 'node:assert/strict'
import {markStyle,applyMarkStyle} from '../src/markStyle.js'
import {parseCanvas} from '../src/canvas.js'
import {canvasMarks,stretchMark,updateMark} from '../src/canvasMarks.js'

const line={id:'line',kind:'question',x1:-10,y1:24,x2:130,y2:77}
const frame={id:'frame',kind:'textFrame',stroke:'#3574c5',fitText:true}
const defaults={stroke:'#3574c5',dashed:false,direction:'forward'}

test('旧画布使用默认蓝色实线，无效样式和重复操作不生成新对象',()=>{
  assert.deepEqual(markStyle(line),defaults)
  assert.equal(applyMarkStyle(line,defaults),line)
  for(const stroke of ['#fff','#22334400','123456','#12345z','url(#a)',null,['#aabbcc']]){
    const patch={stroke,dashed:1,direction:['both']}
    assert.deepEqual(markStyle({...line,...patch}),defaults)
    assert.equal(applyMarkStyle(line,patch),line)
  }
  assert.equal(applyMarkStyle(frame,{direction:'reverse'}),frame)
  assert.equal(applyMarkStyle(frame,{stroke:'#3574C5'}),frame)
})

test('只接受样式变更，保留原有字段，恢复实线和正向后省略默认值',()=>{
  const styled=applyMarkStyle(frame,{kind:'question',direction:'both',stroke:'#Cc7722',
    dashed:true,id:'changed',start:null,fitText:false})
  assert.deepEqual(styled,{...frame,stroke:'#cc7722',dashed:true})
  assert.deepEqual(applyMarkStyle(styled,defaults),frame)
  const arrow=applyMarkStyle(line,{direction:'both',dashed:true})
  assert.deepEqual(arrow,{...line,direction:'both',dashed:true})
  assert.equal(applyMarkStyle(arrow,{direction:'bad',dashed:'false'}),arrow)
  assert.deepEqual(applyMarkStyle(arrow,defaults),line)
})

test('画布拖动端点、存盘、重开均保持方向、颜色和虚线',()=>{
  const board={nodes:[],edges:[],frockMarks:[line]}
  const style={stroke:'#8139dd',direction:'reverse',dashed:true}
  const moved=stretchMark(applyMarkStyle(line,style),{x:12,y:36},'start')
  const next=updateMark(board,line,moved)
  const [saved]=canvasMarks(parseCanvas(JSON.stringify(next)))
  assert.deepEqual(markStyle(saved),style)
  assert.deepEqual(saved,{...line,...style,x1:12,y1:36})
  assert.deepEqual(markStyle(board.frockMarks[0]),defaults)
})
