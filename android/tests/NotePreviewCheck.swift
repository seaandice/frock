// macOS offline rendering checks for the exact APK assets, with synthetic data.
// Run in android/ using swift tests/NotePreviewCheck.swift [existing screenshot directory].
import Cocoa
import WebKit

let base = URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("assets")
func asset(_ name:String) throws -> String {
    try String(contentsOf:base.appendingPathComponent(name),encoding:.utf8)
}
let shell=try asset("NotePreview.html")
    .replacingOccurrences(of:"@NONCE@",with:Data(UUID().uuidString.utf8).base64EncodedString())
    .replacingOccurrences(of:"@MARKDOWN@",with:asset("markdown-it.min.js"))
    .replacingOccurrences(of:"@RENDERER@",with:asset("NotePreview.js"))

let article="""
# 线性回归
根据一组已知数据，寻找一条尽可能贴近这些点的直线。

## 训练步骤
1. 确定输入和输出。
2. 定义损失函数，更新参数。

> 用**预测误差**判断直线的拟合效果。

| 符号 | 含义 |
|:---|:---|
| w | 斜率 |
| b | 截距 |

```python
def predict(x, w, b):
    return w * x + b
```
"""
let markup="""
</div><script>window.unexpected = true</script>
<img src="https://example.invalid/image.jpg">
[外部](https://example.invalid/) ![图片](https://example.invalid/a)
[文件](file:///local) ![附件](content://notes/1)
<iframe src="https://example.invalid/frame"></iframe>
"""
func graph(_ malicious:Bool=false)throws -> String {
    let nodes:[[String:Any]]=[
        ["id":"a","x":-352,"y":-120,"width":352,"height":248,"type":"text","moyuTitle":"线性回归","text":"寻找最佳拟合直线","color":"5"],
        ["id":"b","x":150,"y":-334,"width":352,"height":246,"type":"text","moyuTitle":"确定假设","text":"用 **y = wx + b** 描述变量关系。","color":"4"],
        ["id":"c","x":150,"y":86,"width":352,"height":246,"type":"text","moyuTitle":"损失函数","text":"计算预测与真实值的偏差。","color":"2"],
        ["id":"d","x":150,"y":504,"width":352,"height":246,"type":"text","moyuTitle":malicious ? markup : "梯度下降","text":malicious ? markup : "逐步更新模型参数。","color":malicious ? "url(https://example.invalid/x)" : "6"]
    ]
    let edges:[[String:Any]]=["b","c","d"].map { ["fromNode":"a","toNode":$0,"fromSide":"right","toSide":"left","label":malicious ? markup : "步骤"] }
    return String(data:try JSONSerialization.data(withJSONObject:["nodes":nodes,"edges":edges]), encoding:.utf8)!
}

let clean="""
if(document.querySelector('a,iframe,img,video,audio,object,embed,form,link,[src],[href],[onerror],[onload]') ||
  window.unexpected || document.scripts.length!==2 ||
  performance.getEntriesByType('resource').length) return 'unexpected active content';
"""
let cases:[(String,String,String,String,String)] = try [
    ("md","md","light",article,"""
    if (!$('reader').querySelector('h1') || $('reader').hidden || count('li')!==2 ||
        count('tbody td')!==4 || count('blockquote strong')!==1 || count('pre code')!==1 ||
        document.documentElement.scrollWidth>innerWidth) return 'Markdown layout';
    """),
    ("board","canvas","light",graph(),"""
    if (count('#cards button')!==4 || count('svg path')!==6 || $('board').hidden) return 'graph';
    if ([...document.querySelectorAll('#cards button')].some(el=>{
      const r=el.getBoundingClientRect()
      return r.width<1 || r.x<0 || r.right>innerWidth+1 || r.bottom>$('view').clientHeight+1
    })) return 'graph outside viewport';
    """),
    ("detail","canvas","dark",graph(),"""
    document.querySelectorAll('#cards button')[1].click()
    if ($('shade').hidden || !document.querySelector('#details strong') || !count('#details button')) return 'detail';
    """),
    ("focus","canvas","light",graph(),"""
    const percent=$('percent').textContent
    $('index').click()
    if(count('#details button')!==4) return 'list'
    document.querySelectorAll('#details button')[2].click()
    $('locate').click()
    if (!$('shade').hidden) return 'locate';
    window.first=percent
    """),
    ("hostilemd","md","light",markup,"""
    if (!$('reader').textContent.includes('<script>') || $('reader').hidden) return 'escaped Markdown';
    """),
    ("hostileboard","canvas","dark",graph(true),"""
    document.querySelectorAll('#cards button')[3].click()
    if (!$('name').textContent.includes('<script>') ||
        !$('details').textContent.includes('<iframe') ||
        document.querySelectorAll('#cards button')[3].style.cssText.includes('url(')) return 'escaped graph';
    """),
    ("bad","canvas","light","{\"nodes\":[{\"id\":\"a\",\"x\":1e400}]}","""
    if (!$('board').hidden || !$('status').textContent.includes('无法')) return 'malformed graph';
    """),
    ("empty","canvas","light","{\"nodes\":[],\"edges\":[]}","""
    if (!$('board').hidden || !$('status').textContent.includes('没有卡片')) return 'empty graph';
    """),
    ("long","md","light",String(repeating:"测试",count:87381),"if ($('reader').textContent.length<170000) return 'large file';")
]
let app=NSApplication.shared
app.setActivationPolicy(.accessory)
final class Test:NSObject,WKNavigationDelegate {
    var window:NSWindow!
    var web:WKWebView!
    var index=0
    func start(){
        let c=WKWebViewConfiguration()
        c.websiteDataStore = .nonPersistent()
        let rect=NSRect(x:0,y:0,width:360,height:650)
        window=NSWindow(contentRect:rect,styleMask:[.titled],backing:.buffered,defer:false)
        web=WKWebView(frame:rect,configuration:c)
        web.navigationDelegate=self
        window.contentView=web
        window.orderBack(nil)
        run()
    }
    func run(){
        if index==cases.count {print("PASS · Markdown, Canvas, navigation, sizing, local-only content");exit(0)}
        let (_,format,theme,data,_)=cases[index]
        let page=shell.replacingOccurrences(of:"@FORMAT@",with:format)
            .replacingOccurrences(of:"@THEME@",with:theme)
            .replacingOccurrences(of:"@PAYLOAD@",with:Data(data.utf8).base64EncodedString())
        web.loadHTMLString(page,baseURL:nil)
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        if let url=action.request.url, url.absoluteString != "about:blank" {decisionHandler(.cancel);print("unexpected navigation");exit(1)}
        decisionHandler(.allow)
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){
        let (name,_,_,_,check)=cases[index]
        DispatchQueue.main.asyncAfter(deadline:.now()+0.18){
            self.web.evaluateJavaScript("""
              (function(){
                const $=id=>document.getElementById(id), count=q=>document.querySelectorAll(q).length
                \(check)
                \(clean)
                return 'OK'
              })()
              """){v,error in
                if v as? String != "OK" {print("FAIL",name,v ?? "-",error ?? "-");exit(1)}
                print("PASS",name)
                DispatchQueue.main.asyncAfter(deadline:.now()+0.15) {
                    self.web.evaluateJavaScript("!window.first || document.getElementById('percent').textContent!==window.first") { ok,_ in
                        if ok as? Bool != true {print("zoom failed");exit(1)}
                        self.capture(name)
                    }
                }
            }
        }
    }
    func capture(_ name:String) {
        guard CommandLine.arguments.count>1 else {index+=1;run();return}
        web.takeSnapshot(with:nil){image,error in
            if let t=image?.tiffRepresentation,let png=NSBitmapImageRep(data:t)?.representation(using:.png,properties:[:]) {
                let dir=URL(fileURLWithPath:CommandLine.arguments[1])
                try! png.write(to:dir.appendingPathComponent("note-"+name+".png"))
            }
            self.index+=1; self.run()
        }
    }
}
let test=Test()
test.start()
DispatchQueue.main.asyncAfter(deadline:.now()+30){print("TIMEOUT");exit(2)}
app.run()

