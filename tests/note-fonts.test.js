import test from 'node:test'
import assert from 'node:assert/strict'
import {filterFonts,fontChoices,localFamily,noteFontStack,renderedFonts} from '../src/noteFonts.js'

test('原有三种字体设置保留原来的字体栈，未知配置回退到系统字体',()=>{
  assert.equal(noteFontStack('sans'),'-apple-system,"PingFang SC",sans-serif')
  assert.equal(noteFontStack('serif'),'"Songti SC","STSong",Georgia,serif')
  assert.equal(noteFontStack('mono'),'Menlo,monospace')
  for(const face of [null,32,{},'constructor','local:','local:.Hidden','local:a\nb','obsolete']){
    assert.equal(noteFontStack(face),noteFontStack('sans'))
  }
})

test('本机字体按名称保存，逗号和引号不会变成多个字体',()=>{
  const name='Notes, "Medium"'
  const value=JSON.parse(JSON.stringify({face:'local:'+name}))
  assert.equal(localFamily(value.face),name)
  assert.equal(noteFontStack(value.face),JSON.stringify(name)+','+noteFontStack('sans'))
})

test('字体按中文支持分组，切换语言后仍可用英文或中文名搜索',()=>{
  const data=[{family:'Menlo',chinese:false},{family:'PingFang SC',name:'苹方-简',chinese:true},
    {family:'PingFang SC'},null,{family:'.private'}]
  for(const english of [true,false]){
    const choices=fontChoices(data,english)
    assert.deepEqual(choices.map(x=>x.id),['sans','serif','mono','local:PingFang SC','local:Menlo'])
    assert.equal(choices[3].name,english?'PingFang SC':'苹方-简')
    for(const query of ['苹方简','Ping Fang','PINGFANG_SC','ｐｉｎｇ']){
      assert.deepEqual(filterFonts(choices,query),[choices[3]])
    }
    assert.equal(filterFonts(choices,'none').length,0)
  }
})

test('Mac 列出的字体若实际使用了替代字体则不进入列表',()=>{
  const families=[{family:'可用',chinese:true},{family:'Missing',chinese:true},{family:'Latin'},{family:'Missing English'}]
  const context={measureText(){
    const fallback=this.font.startsWith('43px "Missing')
    return {width:100,actualBoundingBoxAscent:fallback&&this.font.endsWith('serif')?2:1,
      actualBoundingBoxDescent:fallback&&this.font.endsWith('"Songti SC"')?2:1}
  }}
  assert.deepEqual(renderedFonts(families,context),[families[0],families[2]])
})
