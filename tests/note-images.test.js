import test from 'node:test'
import assert from 'node:assert/strict'
import {documentImages,altFor,markdownImages,transferFiles,clipboardImage,pasteFiles} from '../src/imageFiles.js'
import {proseSpans,blocks,serialize} from '../src/mogeText.js'

test('句中连续插入图片，保留中文与 emoji 的源位置和顺序',()=>{
  const items=[{src:'assets/a.png',alt:altFor({name:'[照片]|表格*.png'})},{src:'assets/b.jpg',alt:altFor({name:'image.jpg'})}]
  const md=markdownImages(items)
  const value='前🌊'+md+'后'
  const images=proseSpans(value).filter(x=>x.kind==='image')
  assert.equal(images.length,2)
  assert.equal(images[0].from,3)
  assert.equal(images[1].to,value.length-1)
  assert.equal(images[1].alt,'图片')
  assert.equal(md,'![照片 表格](assets/a.png)![图片](assets/b.jpg)')
  assert.deepEqual(blocks(serialize([["表头"],[value]],[null]))[0].rows[1],[value])
})

test('图片标记只在 Markdown 正文中生效，代码内保持原样',()=>{
  const image='![山水](assets/a.png)'
  const code=String.fromCharCode(96)
  const fence=code.repeat(3)
  const value=[code+image+code,fence+'md',image,fence,'## '+image].join('\n')
  const images=proseSpans(value).filter(x=>x.kind==='image')
  assert.equal(images.length,1)
  assert.equal(images[0].from,value.lastIndexOf(image))
})

test('剪贴板和文件拖放均识别图片，普通文本不接管',()=>{
  const a={type:'image/png',name:'截图.png'}
  const b={type:'text/plain',name:'段落.txt'}
  assert.deepEqual(transferFiles({files:[a,b]}),[a])
  assert.deepEqual(transferFiles({items:[{kind:'file',getAsFile:()=>a}]}),[a])
  assert.deepEqual(transferFiles({items:[{kind:'string'}]}),[])
})

test('本地预览合并并发读，跨文档独立，拒绝外部路径，大小检查先于保存',async t=>{
  globalThis.window=new EventTarget()
  t.after(()=>{delete globalThis.window})
  const log=[]
  const bridge={postMessage(s){
    const request=JSON.parse(s)
    log.push(request)
    queueMicrotask(()=>window.dispatchEvent(new CustomEvent('canvas-result',{detail:{...request,data:'image'}})))
  }}
  const note=documentImages(bridge,'/root','甲.md')
  assert.deepEqual(await Promise.all([note.load('a.png'),note.load('a.png')]),['image','image'])
  await note.load('a.png')
  await note.forPath('子目录/乙.md').load('a.png')
  for(const p of ['file:///tmp/a.png','/etc/a.png','https://site.test/a.png'])await assert.rejects(note.load(p))
  await assert.rejects(note.save([{type:'image/png',size:20*1024*1024+1}]),/20 MB/)
  assert.deepEqual(log.map(r=>r.path),['甲.md','子目录/乙.md'])
})

test('Mac 截图和文件列表占位项只插入一次，普通文本、路径与外部图片链接交给原编辑器',()=>{
  const screenshot={type:'image/png',name:'Screenshot.png',size:100}
  const item={kind:'file',getAsFile:()=>screenshot}
  for(const files of [[],[{...screenshot,size:0}],[{name:'x',type:'text/plain'}],[screenshot]]){
    assert.deepEqual(pasteFiles({files,items:[item]}),[screenshot])
  }
  assert.deepEqual(pasteFiles({getData:t=>t==='text/html'?'<img src="https://invalid.example/photo.png">':'/tmp/照片.png'}),[])
  assert.deepEqual(pasteFiles({getData:()=>''}),[])
})

test('原生剪贴板的图片按真实长度检查，限制超大文件和非图片内容',async()=>{
  const encoded='data:image/png;base64,AQIDBA=='
  const file=clipboardImage({data:encoded,name:'image.png'})
  assert.deepEqual(file,{type:'image/png',name:'image.png',size:4,encoded})
  assert.equal(altFor(file),'图片')
  for(const data of ['data:image/svg+xml;base64,AA==','data:text/html;base64,AA==','file:///tmp/a.png','https://invalid.example/image.jpg',null]){
    assert.throws(()=>clipboardImage({data}))
  }
  const note=documentImages(null,'/virtual','demo.md')
  await assert.rejects(note.save([{...file,size:20*1024*1024+1}]),/20 MB/)
})

