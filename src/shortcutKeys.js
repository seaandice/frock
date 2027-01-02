import {t} from './i18n.js'
import {commandNames,shortcutCategories} from './shortcutEnglish.js'

export const categoryName=key=>t(key,shortcutCategories[key]||key)

// Physical keys are stored independently of the current input method and display text.
const scopes={
  '全局':['*'],'文档':['live','classic','rich','source','table','calendar','reader'],
  '写作':['live','classic','rich','source','table'],'Markdown':['live','classic','rich','card'],
  '笔记正文':['live','classic','rich'],'实时与经典':['live','classic'],'连续编辑':['live'],'增强编辑':['rich'],
  '增强与卡片':['rich','card'],'表格':['table'],'文件树':['tree'],
  '画布':['board','inline'],'主画布':['board'],'内嵌画布':['inline'],
  'Markdown 正文':['live','classic','rich','source'],
  '笔记批注与画布':['live','classic','rich','source','board','inline','card','inlineText'],
  '卡片文字':['card','inlineText'],'AI 对话':['chat'],'正文与画布':['live','classic','rich','source','table','calendar','reader','board','inline'],
  '编辑器':['live','classic','rich','card'],'查找栏与正文':['live','search'],
}
export const commands=[]
// Only the Mac host can detect a complete modifier-only gesture.
export const settingsChord='Mod-Shift'
const macHost=typeof window==='undefined'||!!window.webkit?.messageHandlers?.canvas
const settingsDefault=macHost?settingsChord:window.frockDesktop?'Mod-2':'Mod-,'
function add(group,scope,rows,native=false){
  for(const [id,label,defaultKey='',description] of rows)
    commands.push({id,get label(){return t(label,commandNames[id]||label)},group,scope,defaultKey,
      get description(){return description&&t(...description)},native,contexts:scopes[scope]})
}
add('批注与连线','Markdown 正文',[
  ['textFrame','文字框','Mod-t',['选中文字一键加框，也可拖动绘制','Frame selected text or drag to draw a box']]
])
add('批注与连线','笔记批注与画布',[
  ['question','问题连线','Mod-q',['依次点击起点和终点，绘制曲线箭头','Click the start and end points to draw a curved arrow']],
  ['underline','批注下划线','Mod-l',['在文字下方划线','Underline a passage']]
])
add('批注与连线','连续编辑',[['callout','批注连线','Mod-Shift-m',['为选中文字添加批注或关联另一段文字','Add a note or link two passages']]])
add('应用与文件','全局',[
  ['settings','打开设置',settingsDefault],['newProject','新建项目','Mod-n'],['openProject','打开项目','Mod-o'],
  ['newWindow','新建窗口','Mod-Shift-n'],['save','保存','Mod-s'],['saveAs','画布另存为','Mod-Shift-s'],
  ['toggleSidebar','切换侧边栏','Mod-1'],['connectServer','连接服务器'],['openCloud','打开云端项目'],
  ['copyCloud','复制项目到云端'],['openMany','在多个窗口中打开'],['minimize','最小化窗口','Mod-m'],
  ['closeWindow','关闭窗口','Mod-w'],['quit','退出 frock','Mod-Alt-q']
],true)
add('应用与文件','全局',[['projectBar','切换项目栏','Mod-Alt-t'],['assistant','打开或关闭 AI 助手','Mod-j']])
add('应用与文件','文件树',[['rename','重命名文件','f2'],['treeMenu','文件操作菜单','Shift-f10']])
add('编辑','全局',[
  ['undo','撤销','Mod-z'],['redo','重做','Mod-Shift-z'],['cut','剪切','Mod-x'],['copy','复制','Mod-c'],
  ['paste','粘贴','Mod-v'],['selectAll','全选','Mod-a']
],true)
add('编辑','正文与画布',[
  ['zoomIn','放大','Mod-='],['zoomOut','缩小','Mod-minus'],['zoomReset','恢复 100%','Mod-0']
])
add('文档','文档',[['source','切换 Markdown 源码','Mod-/']])
add('文档','写作',[
  ['outline','切换文档大纲','Mod-Shift-1'],['zen','沉浸写作','Mod-Shift-f'],['focus','专注模式','f8'],
  ['typewriter','打字机模式','f9'],['image','插入图片','Mod-Shift-i'],['canvas','插入白板','Mod-Shift-b'],
  ['table','插入 3 × 3 表格'],['versions','本机版本与副本'],['liveMode','切换到实时编辑'],['richMode','切换到增强编辑']
])
add('文档','增强编辑',[['web','插入网页','Mod-Alt-w'],['video','插入视频','Mod-Alt-v']])
add('文字格式','Markdown',[
  ['bold','加粗','Mod-b'],['italic','斜体','Mod-i'],['code','行内代码','Mod-e'],['link','插入链接','Mod-k'],
  ...Array.from({length:7},(_,i)=>['h'+i,i?i+' 级标题':'正文样式','Mod-Alt-'+i])
])
add('文字格式','实时与经典',[
  ['strike','删除线','Mod-Shift-x'],['highlight','高亮','Mod-Shift-h'],
  ['list','无序列表'],['number','有序列表'],['task','任务列表'],['quote','引用']
])
add('文字格式','增强与卡片',[
  ['richStrike','删除线','Mod-Alt-x'],['richNumber','有序列表','Mod-Alt-7'],['richList','无序列表','Mod-Alt-8']
])
add('文字格式','卡片文字',[['cardQuote','引用段落','Mod-Shift-b']])
add('查找与选择','查找栏与正文',[
  ['find','查找与替换','Mod-f'],['findNext','下一处匹配','Mod-g'],['findPrevious','上一处匹配','Mod-Shift-g'],
  ['findNextFn','下一处匹配 · 备用','f3'],['findPreviousFn','上一处匹配 · 备用','Shift-f3']
])
add('查找与选择','连续编辑',[
  ['gotoLine','跳转到行','Mod-Alt-g'],['selectNext','加选下一个匹配项','Mod-d'],['selectMatches','选中全部匹配项','Mod-Shift-l']
])
add('代码与行编辑','Markdown',[['codeBlock','插入代码块','Mod-Alt-c']])
add('代码与行编辑','连续编辑',[['codeBlockAlt','插入代码块 · 备用','Mod-Shift-k']])
add('代码与行编辑','编辑器',[
  ['hardBreak','插入 Markdown 硬换行','Shift-enter'],
  ['indentTab','Tab 缩进或下一格','tab'],['outdentTab','减少缩进或上一格','Shift-tab']
])
add('代码与行编辑','笔记正文',[['exitCode','离开代码块或切换任务','Mod-enter']])
add('代码与行编辑','实时与经典',[
  ['lineUp','上移行','Alt-arrowup'],['lineDown','下移行','Alt-arrowdown'],
  ['copyUp','向上复制行','Alt-Shift-arrowup'],['copyDown','向下复制行','Alt-Shift-arrowdown'],
  ['cursorUp','在上方添加光标','Mod-Alt-arrowup'],['cursorDown','在下方添加光标','Mod-Alt-arrowdown'],
  ['selectLine','选择整行','Ctrl-l'],['indentSelection','自动缩进选区','Mod-Alt-backslash'],
  ['matchBracket','跳转到配对括号','Mod-Shift-backslash'],['undoSelection','撤销选区','Mod-u'],['redoSelection','重做选区','Mod-Shift-u'],
  ['deleteLine','删除整行'],['comment','切换行注释']
])
add('代码与行编辑','编辑器',[['indent','增加缩进','Mod-]'],['outdent','减少缩进','Mod-[']])
add('表格','表格',[
  ['nextCell','下一格','tab'],['prevCell','上一格','Shift-tab'],['cellBelow','下方单元格','enter'],['cellAbove','上方单元格','Shift-enter']
])
add('画布','画布',[
  ['findBoard','查找卡片与连线','Mod-f'],['pointer','选择工具','v'],['pan','平移工具','h'],
  ['holdPan','临时平移（按住）','space'],['focusCard','聚焦所选','f'],['editLabel','编辑所选连线或内嵌卡片','enter'],
  ['remove','删除所选','backspace'],['removeAlt','删除所选 · 备用','delete'],
])
add('画布','主画布',[
  ['newCard','新建文字卡片','n'],['newGroup','新建分组','g'],['newBoard','新建空白画布','t'],
  ['connect','连线工具','c'],['group','将所选放入分组','Mod-g'],['extend','延伸卡片','Mod-enter'],
  ['duplicate','复制所选卡片','Mod-d'],['fit','适应全部','0'],['minimap','画布缩略图','m'],
  ['flow','按连线分层排列'],['grid','按网格整理'],['marquee','框选工具'],['frame','绘制分组框']
])
add('画布','卡片文字',[['finishCard','结束编辑卡片','Mod-enter']])
add('画布移动','画布',['left','right','up','down'].flatMap((dir,i)=>{
  const label='向'+'左右上下'[i]+'移动所选'
  return [[dir,label,'arrow'+dir],[dir+'Fast',label+' 10 格','Shift-arrow'+dir]]
}))
add('AI 助手','AI 对话',[['send','发送消息','enter'],['chatBreak','输入换行','Shift-enter']])

export const byId=new Map(commands.map(c=>[c.id,c]))
export const defaults=Object.fromEntries(commands.map(c=>[c.id,c.defaultKey]))
export const menuIds=commands.filter(c=>c.native).map(c=>c.id)
const symbols={Comma:',',Period:'.',Slash:'/',Semicolon:';',Quote:"'",BracketLeft:'[',BracketRight:']',Backslash:'backslash',Backquote:'grave',Equal:'=',Minus:'minus'}
const literals={minus:'-',backslash:'\\',grave:'`',space:' '}
const names={enter:'Enter',tab:'Tab',backspace:'Backspace',delete:'Delete',arrowleft:'ArrowLeft',arrowright:'ArrowRight',
  arrowup:'ArrowUp',arrowdown:'ArrowDown',home:'Home',end:'End',pageup:'PageUp',pagedown:'PageDown'}
const nameLabel={enter:'↵',tab:'⇥',backspace:'⌫',delete:'⌦',arrowleft:'←',arrowright:'→',arrowup:'↑',arrowdown:'↓',get space(){return t('空格','Space')},pageup:'Page Up',pagedown:'Page Down',minus:'−'}
const reverse=Object.fromEntries(Object.entries(symbols).map(([key,value])=>[value,key]))
const fromLiteral=Object.fromEntries(Object.entries(literals).map(([key,value])=>[value,key]))
const isMac=typeof window==='undefined'||typeof navigator==='undefined'||!/Win|Linux|Android/i.test(navigator.platform||'')
const canonical=(key,meta,ctrl,alt,shift)=>[meta&&'Mod',ctrl&&'Ctrl',alt&&'Alt',shift&&'Shift',key].filter(Boolean).join('-')
function allowed(key){
  return !!key&&(/^(?:[a-z0-9]|f(?:[1-9]|1\d|20))$/.test(key)||Object.hasOwn(names,key)||Object.hasOwn(reverse,key)||key==='space')
}
export function fromEvent(e){
  if(e.isComposing||e.keyCode===229)return ''
  const code=e.code||''
  let key=/^(?:Key[A-Z]|Digit[0-9])$/.test(code)?code.slice(-1).toLowerCase():symbols[code]
  if(!key){
    const raw=e.key?.toLowerCase()
    key=fromLiteral[raw]||raw
    if(key==='+')key='='
  }
  if(!allowed(key))return ''
  return canonical(key,isMac?e.metaKey:e.ctrlKey,isMac?e.ctrlKey:e.metaKey,e.altKey,e.shiftKey)
}
export function parts(combo){
  if(combo===settingsChord)return {key:'',meta:true,ctrl:false,alt:false,shift:true}
  const flags=combo.split('-'),key=flags.pop()
  return {key,meta:flags.includes('Mod'),ctrl:flags.includes('Ctrl'),alt:flags.includes('Alt'),shift:flags.includes('Shift')}
}
export function nativeKey(combo){
  if(!combo)return null
  const flags=parts(combo)
  return {...flags,key:literals[flags.key]&&flags.key!=='space'?literals[flags.key]:flags.key}
}
export function keyLabel(combo){
  if(!combo)return ''
  if(combo===settingsChord)return '⌘⇧'
  const {key,meta,ctrl,alt,shift}=parts(combo)
  const label=nameLabel[key]||literals[key]||key.toUpperCase()
  return isMac?(ctrl?'⌃':'')+(alt?'⌥':'')+(shift?'⇧':'')+(meta?'⌘':'')+label:
    [meta&&'Ctrl',ctrl&&'Meta',alt&&'Alt',shift&&'Shift',label].filter(Boolean).join('+')
}
export function keyEventOptions(combo){
  if(combo===settingsChord)return null // No individual keydown represents both releases.
  const {key,meta,ctrl,alt,shift}=parts(combo)
  const code=reverse[key]||names[key]||(key==='space'?'Space':/^\d$/.test(key)?'Digit'+key:key.length===1?'Key'+key.toUpperCase():key.toUpperCase())
  const value=names[key]||literals[key]||(/^f\d+$/.test(key)||shift?key.toUpperCase():key)
  return {key:value,code,metaKey:isMac?meta:ctrl,ctrlKey:isMac?ctrl:meta,altKey:alt,shiftKey:shift,bubbles:true,cancelable:true}
}
export function validateShortcut(id,combo){
  const command=byId.get(id)
  if(!command)return t('未找到这项操作','Command not found')
  if(combo==='')return ''
  if(macHost&&id==='settings'&&combo===settingsChord)return ''
  if(typeof combo!=='string')return t('无法识别此快捷键','Unrecognized shortcut')
  const {key,meta,ctrl,alt,shift}=parts(combo)
  if(!allowed(key)||canonical(key,meta,ctrl,alt,shift)!==combo)return t('请按下完整的快捷键','Press the full key combination.')
  const plain=!meta&&!ctrl&&!alt
  const functionKey=/^f\d+$/.test(key)
  const board=['画布','主画布'].includes(command.scope)
  const navigation=['表格','AI 对话'].includes(command.scope)&&['tab','enter'].includes(key)
  const editing=key==='tab'&&['indentTab','outdentTab'].includes(id)||id==='hardBreak'&&key==='enter'&&shift
  if(plain&&!functionKey&&!board&&!navigation&&!editing)return t('请搭配 ⌘、⌃ 或 ⌥，以免影响正常输入','Add ⌘, ⌃ or ⌥ so you can still type normally.')
  if(['Mod-space','Mod-tab','Mod-Shift-tab','Mod-Alt-escape','Ctrl-arrowup','Ctrl-arrowdown','Mod-Alt-d'].includes(combo))
    return t('这个组合通常由 macOS 使用，请换一组键','macOS usually uses this shortcut. Try another combination.')
  return ''
}
export function conflictsFor(bindings,id,combo){
  if(!combo||!byId.has(id))return []
  const own=byId.get(id).contexts
  return commands.filter(c=>c.id!==id&&bindings[c.id]===combo&&
    (own.includes('*')||c.contexts.includes('*')||c.contexts.some(x=>own.includes(x))))
}
export function withShortcut(bindings,id,combo){
  if(validateShortcut(id,combo))return bindings
  const next={...bindings,[id]:combo}
  for(const c of conflictsFor(bindings,id,combo))next[c.id]=''
  return next
}
export function restoreOverrides(saved){
  const out={...defaults}
  if(!saved||typeof saved!=='object')return out
  // A profile can swap two keys. Apply all valid overrides before checking duplicates.
  for(const {id} of commands)if(Object.hasOwn(saved,id)&&!validateShortcut(id,saved[id]))out[id]=saved[id]
  for(const {id} of commands)if(out[id]&&conflictsFor(out,id,out[id]).length){
    const others=conflictsFor(out,id,out[id])
    for(const c of others){
      if(Object.hasOwn(saved,c.id)&&!Object.hasOwn(saved,id))out[id]=''
      else out[c.id]=''
    }
  }
  return out
}
