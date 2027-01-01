import {t as loc,useLanguage} from './i18n.js'
import {hint,titleWithKey} from './shortcuts'

export default function MogeBar({editor,close}){
  useLanguage()
  const inline=[
    ['bold',loc('加粗','Bold'),'B'],['italic',loc('斜体','Italic'),'I'],['strike',loc('删除线','Strikethrough'),'S'],
    ['highlight',loc('高亮','Highlight'),loc('标','H')],['code',loc('行内代码','Inline code'),'</>'],['link',loc('链接','Link'),'↗'],
  ]
  const blocks=[
    ['list',loc('无序列表','Bulleted list'),'•'],['number',loc('有序列表','Numbered list'),'1.'],['task',loc('任务列表','Task list'),'☑'],['quote',loc('引用','Quote'),'❝'],
  ]
  function apply(name){
    editor.current?.format(name)
    close()
  }
  return <div className="moge-bar writer-menu" role="group" aria-label={loc("Markdown 格式",'Markdown formatting')}>
    <div className="heading-tools">
      {[loc('正文','Paragraph'),'H1','H2','H3','H4','H5','H6'].map((label,i)=>
        <button key={label} title={titleWithKey(i?loc(i+' 级标题','Heading '+i):loc('正文','Paragraph'),'h'+i)} onClick={()=>apply('h'+i)}>{label}</button>)}
    </div>
    <div className="inline-tools">
      {inline.map(([key,label,icon])=><button type="button" aria-label={label} key={key}
        title={titleWithKey(label,key)} data-format={key} onClick={()=>apply(key)}>{icon}</button>)}
    </div>
    <hr/>
    {blocks.map(([key,label,icon])=><button type="button" key={key} title={titleWithKey(label,key)} data-format={key}
      onClick={()=>apply(key)}><span className="marker">{icon}</span>{label}{hint(key)&&<kbd>{hint(key)}</kbd>}</button>)}
  </div>
}
