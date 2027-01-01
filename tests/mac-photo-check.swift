// Use the packaged page with an ephemeral website store and mock native file service.
import AppKit
import WebKit
let base=URL(fileURLWithPath:CommandLine.arguments[1]).appendingPathComponent("Contents/Resources/dist")
let app=NSApplication.shared
app.setActivationPolicy(.prohibited)
let c=WKWebViewConfiguration()
c.websiteDataStore = .nonPersistent()
c.userContentController.addUserScript(WKUserScript(source:"""
const folder={root:'/offline/demo',path:'.',name:'demo',entries:[{kind:'code',path:'old.frock.html',name:'old.frock.html'},{kind:'markdown',path:'test.md',name:'test.md'}]}
window.canvasInitial={photoInbox:true,workspaceFolder:folder,tree:{},doc:{nodes:[],edges:[]}}
window.eventsSeen=[]
window.frockDesktop={onResult(cb){this.result=cb},postMessage(s){
  const d=JSON.parse(s),{action,op,requestId}=d
  eventsSeen.push(op||action)
  if(requestId==null)return
  if(action==='aiFetch'){
    window.drawingRequest=JSON.parse(d.body).messages
    const nodes=[{id:'n1',kind:'card',text:'观察'},{id:'n2',kind:'card',text:'记录'}]
    const edges=window.drawingRequest.length===4?[{from:'n1',to:'n2',label:'写下结果'}]:[]
    const content=JSON.stringify({nodes,edges})
    const body=JSON.stringify({choices:[{message:{content}}]})
    queueMicrotask(()=>this.result({action,requestId,status:200,body}))
    return
  }
  const img='data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA='
  const res={action,requestId,folder,path:d.path,kind:'markdown',text:'# Example',revision:'1',version:'1',paths:[],kinds:{},addresses:[],
     photos:[{id:'a',thumb:img,archived:false,received:1}],pending:1,pages:[{image:img}],saved:true}
  if(action==='workspaceRead')res.text=['# Example','','```canvas','测试.logic.canvas','```','','下段文字','','| A | B |','| --- | --- |','| 甲 | 乙 |','','表后内容'].join('\\n')
  if(action==='workspaceCanvasPreview'){
    res.file={path:folder.root+'/'+d.path,revision:'1'}
    res.raw=JSON.stringify({moyuDiagram:'logic',nodes:[
      {id:'a',moyuLogic:'input',type:'text',text:'输入 A',width:66,height:66,x:0,y:0},
      {id:'c',moyuLogic:'input',type:'text',text:'输入 B',width:66,height:66,x:0,y:128},
      {id:'b',moyuLogic:'gate',type:'text',text:'与门 AND',width:144,height:76,x:210,y:5}
    ],edges:[{id:'wire',fromNode:'a',toNode:'b',moyuRoute:'curve',label:'A'},{id:'second',fromNode:'c',toNode:'b',label:'B'}]})
  }
  queueMicrotask(()=>this.result(res))
}}
""",injectionTime:.atDocumentStart,forMainFrameOnly:true))
class Test: NSObject, WKNavigationDelegate, WKURLSchemeHandler {
 func webView(_ v:WKWebView,start task:WKURLSchemeTask){
  let url=task.request.url!,f=base.appendingPathComponent(url.path)
  guard f.standardizedFileURL.path.hasPrefix(base.standardizedFileURL.path+"/"), let data=try? Data(contentsOf:f) else {task.didFailWithError(URLError(.fileDoesNotExist));return}
  let mime=["html":"text/html","js":"text/javascript","css":"text/css","svg":"image/svg+xml","woff2":"font/woff2"][f.pathExtension] ?? "application/octet-stream"
  task.didReceive(URLResponse(url:url,mimeType:mime,expectedContentLength:data.count,textEncodingName:nil))
  task.didReceive(data);task.didFinish()
 }
 func webView(_ v:WKWebView,stop task:WKURLSchemeTask){}
 func webView(_ v:WKWebView,didFinish navigation:WKNavigation!){
  v.callAsyncJavaScript("""
  const tick=()=>new Promise(r=>setTimeout(r,80))
  const check=(a,label)=>{if(!a)throw Error(label+' '+document.body.innerText.slice(0,170))}
  const click=async s=>{const b=document.querySelector(s);check(b&&!b.disabled,s);b.click();await tick()}
  await tick()
  check(!document.querySelector('.ink-trigger,.ink-studio'),'removed')
  await click('.studio-open')
  const languagePicker=document.querySelector('.studio-language select')
  const changeLanguage=async code=>{
    languagePicker.value=code
    languagePicker.dispatchEvent(new Event('change',{bubbles:true}))
    await tick()
    check(document.documentElement.lang===code&&document.querySelector('.studio-settings').open,'language '+code)
  }
  const board=document.querySelector('main')
  await changeLanguage('en')
  check(document.querySelector('.studio-open').ariaLabel==='Settings','settings title')
  check(document.querySelector('.studio-frame aside').innerText.includes('Shortcuts'),'shortcut tab')
  await changeLanguage('zh-CN')
  check(document.querySelector('.studio-open').ariaLabel==='设置'&&board===document.querySelector('main'),'return without remount')
  await click('.studio-frame section>header button')
  await click('main .diagram-ai-button')
  await click('.draw-standards')
  const pref=document.querySelector('.diagram-ai-dialog .ds-options select')
  check([...pref.options].some(o=>o.value==='experiment'),'board templates')
  pref.value='experiment'
  pref.dispatchEvent(new Event('change',{bubbles:true}))
  await tick()
  await click('.diagram-ai-dialog .ds-done')
  await click('.draw-template button')
  check(document.querySelectorAll('.draw-wire-details li').length===5&&!eventsSeen.includes('aiFetch'),'offline template')
  await click('.diagram-ai-dialog footer button:first-child')
  await click('.diagram-ai-dialog .draw-examples button')
  check(!eventsSeen.includes('aiFetch'),'example should only prefill')
  await click('.diagram-ai-dialog .draw-primary')
  check(window.drawingRequest[0].content.includes('参考模板「实验流程」')&&
    window.drawingRequest[0].content.includes('写出预期值'),'configured example sent with prompt')
  check(document.querySelector('.diagram-ai-dialog svg.diagram-preview')&&!document.querySelector('main .card'),'preview before commit')
  check(document.querySelector('.draw-issues')?.textContent.includes('没有连线'),'isolated cards')
  await click('.draw-repair button')
  check(window.drawingRequest[2].role==='assistant'&&window.drawingRequest[3].content.includes('没有连线'),'repair feedback')
  check(!document.querySelector('.draw-issues')&&document.querySelectorAll('.dp-wire').length===1,'repair preview')
  await click('.diagram-ai-dialog .draw-primary')
  check(document.querySelectorAll('main .card').length===2&&!document.querySelector('.diagram-ai-dialog'),'apply editable card')
  window.dispatchEvent(new CustomEvent('studio-history-key',{detail:'undo',cancelable:true}))
  await tick()
  check(!document.querySelector('main .card'),'single step undo')
  await click('.tree-create-button')
  const menu=document.querySelector('.tree-create-menu')
  check(menu&&!menu.innerText.includes('手写')&&menu.innerText.includes('Markdown'),'create')
  const choices=[...menu.querySelectorAll('button')].map(b=>b.textContent.trim())
  check(choices.includes('电路图')&&choices.includes('白板'),'distinct circuit and whiteboard controls')
  const button=[...menu.querySelectorAll('button')].find(b=>b.textContent.includes('手机收件箱'))
  check(button,'phone');button.click();await tick()
  check(document.querySelector('dialog.photo-inbox[open]')&&eventsSeen.includes('list'),'list')
  await click('.inbox-card')
  await click('.inbox-work footer button:nth-last-child(2)')
  check(eventsSeen.includes('load')&&document.querySelector('.inbox-preview img'),'preview')
  await click('.inbox-work footer .inbox-go')
  check(eventsSeen.includes('export'),'export')
  await click('.inbox-top button')
  check(!document.querySelector('dialog.photo-inbox[open]'),'close')
  await click('[data-entry="old.frock.html"]')
  check(eventsSeen.includes('workspaceRevealFile')&&!eventsSeen.includes('workspaceRead'),'old file')
  await click('[data-entry="test.md"]')
  check(eventsSeen.includes('workspaceRead')&&document.querySelector('.folder-document'),'markdown')
  const embedded=()=>document.querySelector('.ic-head .ic-remove-embed')
  for(let i=0;i<20&&!embedded();i++)await tick()
  const line=document.querySelector('.ic-board .lg-wire')
  check(line&&getComputedStyle(line).strokeLinejoin==='miter'&&!/[QC]/.test(line.getAttribute('d')),'hard corners')
  const pins=[...document.querySelectorAll('.ic-board .lg-wire')].map(el=>el.getAttribute('d').split(' L ').pop().split(' ').map(Number))
  check(pins.length===2&&pins.every(([x])=>x===210)&&pins[1][1]-pins[0][1]>20,'separate left inputs')
  await click('.ic-head .ic-remove-embed')
  check(!embedded()&&document.body.innerText.includes('下段文字'),'remove only this reference')
  window.dispatchEvent(new CustomEvent('studio-history-key',{detail:'undo',cancelable:true}))
  for(let i=0;i<20&&!embedded();i++)await tick()
  check(embedded()&&!eventsSeen.includes('workspaceSaveInlineCanvas'),'restore without changing canvas file')
  // Select in CodeMirror directly because this offscreen window has no OS text selection.
  const cm=document.querySelector('.studio-live .cm-content').cmTile.root.view
  const original=cm.state.doc.toString(),at=original.indexOf('下段文字')
  await click('.studio-live .table-remove')
  check(cm.state.doc.toString().includes('下段文字')&&cm.state.doc.toString().includes('表后内容')&&!cm.state.doc.toString().includes('甲'),'delete only table')
  window.dispatchEvent(new CustomEvent('studio-history-key',{detail:'undo',cancelable:true}))
  await tick()
  check(cm.state.doc.toString()===original&&document.querySelector('.studio-live .table-remove'),'restore table')
  cm.dispatch({selection:{anchor:at,head:at+2}})
  await click('[aria-label="插入"]')
  await click('.writer-insert [aria-label="批注连线"]')
  const note=document.querySelector('.callout-dialog textarea')
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(note,'这段的说明')
  note.dispatchEvent(new Event('input',{bubbles:true}))
  await tick()
  await click('.callout-dialog .callout-apply')
  cm.measure()
  check(document.querySelector('.frock-source.frock-wave')?.textContent==='下段','wave')
  check(document.querySelector('.frock-callout-arrows path')&&document.querySelector('.frock-note')?.textContent==='这段的说明','callout arrow')
  check(cm.state.doc.toString()===original&&cm.state.selection.main.empty&&embedded(),'preserve text and diagram')
  await click('.frock-note')
  await click('.callout-remove')
  check(!document.querySelector('.frock-source')&&cm.state.doc.toString()===original,'remove annotation only')
  await click('[aria-label="插入"]')
  for(const name of ['插入白板','插入电路图']){
    const option=document.querySelector('.writer-insert [aria-label="'+name+'"]')
    check(option&&option.offsetHeight>0&&!option.disabled,name)
  }
  await click('[aria-label="插入白板"]')
  const picker=document.querySelector('.markdown-logic-picker')
  const mode=picker?.querySelector('select[aria-label="画布方式"]')
  check(mode&&picker.querySelector('select')===mode&&[...mode.options].map(o=>o.text).join('|')==='无限画布|电路逻辑图','two canvas modes')
  check(mode.value==='board'&&!picker.querySelector('option[value="halfAdder"]'),'whiteboard choices')
  mode.value='circuit'
  mode.dispatchEvent(new Event('change',{bubbles:true}))
  await tick()
  check(mode.value==='circuit'&&picker.querySelector('option[value="halfAdder"]'),'circuit choices')
  mode.value='board'
  mode.dispatchEvent(new Event('change',{bubbles:true}))
  await tick()
  check(mode.value==='board'&&!picker.querySelector('option[value="halfAdder"]'),'revert to whiteboard')
  return 'PASS two inputs, delete/restore table, callout, language switching, templates, standards, drawing preview, repair, apply, undo, toolbar, create menu, inbox, preview, export request, close, old file, Markdown, right angles, remove/restore embed, insert board/circuit'
  """,arguments:[:],in:nil,in:.page){result in
   switch result {case .success(let s):print(s);exit(0);case .failure(let e): print(e as NSError);exit(1)}
  }
 }
}
let test=Test()
c.setURLSchemeHandler(test,forURLScheme:"frock")
let view=WKWebView(frame:NSRect(x:0,y:0,width:1280,height:840),configuration:c)
let window=NSWindow(contentRect:view.frame,styleMask:[],backing:.buffered,defer:false)
window.contentView=view
view.navigationDelegate=test
view.load(URLRequest(url:URL(string:"frock://local/index.html")!))
DispatchQueue.main.asyncAfter(deadline:.now()+48){print("Timed out");exit(1)}
app.run()
