// swiftc mac/PasteImages.swift mac/NotePaste.swift tests/mac-note-paste.swift -o /tmp/check-paste
// /tmp/check-paste /path/to/frock.app
// Exercise the production WebKit page and native handoff without the general
// pasteboard, user preferences, or the user's workspace.
import Cocoa
import WebKit

@main
@MainActor final class CheckNotePaste: NSObject, WKNavigationDelegate, WKURLSchemeHandler, WKScriptMessageHandler {
    let base = URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent("Contents/Resources/dist")
    let clipboard = NSPasteboard.withUniqueName()
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        let test = CheckNotePaste()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.setURLSchemeHandler(test,forURLScheme:"frock")
        config.userContentController.add(test,name:"checkPaste")
        config.userContentController.addUserScript(WKUserScript(source:#"""
          const folder={root:'/virtual/test',name:'Test',path:'.',entries:[{kind:'markdown',name:'demo.md',path:'demo.md'}]}
          window.canvasInitial={workspaceFolder:folder,tree:{},doc:{nodes:[],edges:[]}}
          window.files=[]
          window.testText='# A\n\nstart\n\nend\n\n## B\n\nkeep these paragraphs'
          window.frockDesktop={onResult(cb){this.result=cb},postMessage(s){
            const {action,requestId,path,data}=JSON.parse(s)
            if(requestId==null)return
            const r={requestId,action,folder,path,revision:'1',kind:'markdown'}
            if(action==='workspaceRead')r.text=testText
            if(action==='workspaceSaveImage'){
              if(path!=='demo.md'||!data.startsWith('data:image/png;base64,'))r.error='bad picture'
              else {files.push(data);r.src='assets/saved.png'}
            }
            if(action==='workspaceReadImage')r.data=files[0]
            queueMicrotask(()=>this.result(r))
          }}
          if(document.hidden){
            window.requestAnimationFrame=cb=>setTimeout(()=>cb(performance.now()),16)
            window.cancelAnimationFrame=clearTimeout
          }
          """#,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        let view=WKWebView(frame:NSRect(x:0,y:0,width:1120,height:800),configuration:config)
        let window=NSWindow(contentRect:view.frame,styleMask:[],backing:.buffered,defer:false)
        window.contentView=view
        view.navigationDelegate=test
        view.load(URLRequest(url:URL(string:"frock://local/index.html")!))
        DispatchQueue.main.asyncAfter(deadline:.now()+45){test.finish("Timed out")}
        app.run()
    }

    func finish(_ failure:String?=nil) -> Never {
        clipboard.releaseGlobally()
        print(failure ?? "PASS native TIFF paste, one local image, undo, closed code block, language and trailing text")
        exit(failure == nil ? 0:1)
    }
    func userContentController(_ controller:WKUserContentController,didReceive m:WKScriptMessage) {
        guard m.frameInfo.isMainFrame, let web=m.webView,
              let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:20,pixelsHigh:12,bitsPerSample:8,
                                      samplesPerPixel:3,hasAlpha:false,isPlanar:false,colorSpaceName:.deviceRGB,
                                      bytesPerRow:0,bitsPerPixel:0) else {finish("Cannot prepare image")}
        rep.bitmapData?.initialize(repeating:128,count:rep.bytesPerRow*rep.pixelsHigh)
        clipboard.clearContents()
        clipboard.setData(rep.tiffRepresentation!,forType:.tiff)
        guard NotePaste.route(clipboard,in:web,active:{true},fallback:{self.finish("Unexpected fallback")})
        else {finish("Not claimed")}
    }
    func webView(_ w:WKWebView,start task:WKURLSchemeTask){
        let url=task.request.url!,f=base.appendingPathComponent(url.path)
        guard f.standardizedFileURL.path.hasPrefix(base.standardizedFileURL.path+"/"),let data=try? Data(contentsOf:f)
        else {task.didFailWithError(URLError(.fileDoesNotExist));return}
        let mime=["html":"text/html","js":"text/javascript","css":"text/css","svg":"image/svg+xml","woff2":"font/woff2"][f.pathExtension] ?? "application/octet-stream"
        task.didReceive(URLResponse(url:url,mimeType:mime,expectedContentLength:data.count,textEncodingName:nil))
        task.didReceive(data);task.didFinish()
    }
    func webView(_ w:WKWebView,stop task:WKURLSchemeTask){}
    func webView(_ v:WKWebView,didFinish navigation:WKNavigation!){
        v.callAsyncJavaScript(#"""
          const wait=()=>new Promise(r=>setTimeout(r,110))
          const find=s=>document.querySelector(s)
          const until=async(fn,label)=>{for(let n=0;n<30;n++){if(fn())return;await wait()}throw Error(label)}
          await until(()=>find('[data-entry="demo.md"]'),'note')
          find('[data-entry="demo.md"]').click()
          await until(()=>find('.studio-live .cm-content')?.cmTile,'editor')
          const view=find('.studio-live .cm-content').cmTile.root.view
          const raw=()=>view.state.doc.toString()
          const at=testText.indexOf('end')-1
          const focus=()=>{view.dispatch({selection:{anchor:at}});view.focus()}
          focus()
          window.webkit.messageHandlers.checkPaste.postMessage('paste')
          await until(()=>find('.note-picture[data-state=ready]'),'native paste did not render')
          if(files.length!==1||raw()!==testText.slice(0,at)+'![图片](assets/saved.png)'+testText.slice(at))throw Error('wrong insertion '+raw())
          const key=async(key,keyCode)=>{
            const e=new KeyboardEvent('keydown',{key,code:key,bubbles:true,cancelable:true})
            Object.defineProperty(e,'keyCode',{value:keyCode})
            view.contentDOM.dispatchEvent(e)
            await wait()
          }
          await key('ArrowLeft',37)
          if(view.state.selection.main.head!==at)throw Error('left arrow entered the hidden path')
          await key('ArrowRight',39)
          await key('Backspace',8)
          if(raw()!==testText)throw Error('image deletion left a broken link')
          const undo=()=>window.dispatchEvent(new CustomEvent('studio-history-key',{detail:'undo',cancelable:true}))
          undo()
          await until(()=>find('.note-picture[data-state=ready]'),'undo deletion')
          undo()
          await until(()=>raw()===testText,'image undo')
          focus()
          for(const part of ['`','`','`','python']){
            document.execCommand('insertText',false,part)
            await wait()
          }
          const check=code=>raw()===testText.slice(0,at)+code+testText.slice(at)
          if(!check('```python\n```')||document.querySelectorAll('.ink-code').length!==2)throw Error('opener '+raw())
          await key('Enter',13)
          document.execCommand('insertText',false,'print(1)')
          await wait()
          if(!check('```python\nprint(1)\n```')||document.querySelectorAll('.ink-code').length!==3)throw Error('body '+raw())
          return true
          """#,arguments:[:],in:nil,in:.page){result in
            switch result {
            case .success: self.finish()
            case .failure(let error): self.finish(String(describing:error as NSError))
            }
        }
    }
}
