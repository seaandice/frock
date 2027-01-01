import {t as loc,language} from './i18n.js'
import {createRoot} from 'react-dom/client'
import {Decoration} from '@milkdown/kit/prose/view'
import {TextSelection} from '@milkdown/kit/prose/state'
import {addColumnBefore,addColumnAfter,deleteRow,deleteColumn} from '@milkdown/kit/prose/tables'
import {addRowBeforeCommand,addRowAfterCommand} from '@milkdown/kit/preset/gfm'
import {commandsCtx,serializerCtx} from '@milkdown/kit/core'
import DocumentEmbed from './DocumentEmbed'

function reference(mark,owner){
  if(mark.type.name!=='link') return
  try{
    const parts=decodeURIComponent(mark.attrs.href).replace(/^\.\//,'').split('/')
    if(parts.length!==3 || !parts[0].endsWith('.cells') || !/^table-[a-f0-9]{32}$/.test(parts[1]) ||
      !/^[^/\\]+\.md$/i.test(parts[2])) return
    return {path:[...owner.split('/').slice(0,-1),...parts].join('/'),table:parts[1]}
  }catch{return}
}

export function bindCellMenu(view){
  let active
  const hide=()=>{
    if(!active)return
    active.remove()
    active=null
    document.removeEventListener('pointerdown',outside,true)
    document.removeEventListener('keydown',hide,true)
    document.removeEventListener('scroll',hide,true)
    window.removeEventListener('blur',hide)
  }
  const outside=e=>{if(!active?.contains(e.target))hide()}
  const handle=e=>{
    const context=e.type==='contextmenu'
    if((!context&&e.button!==1)||!view.editable||e.defaultPrevented)return
    if(context&&e.target.closest('textarea,input,select,.ic-board'))return
    const target=e.target.closest('.cell-preview')||e.target
    const button=target.closest(context?'td,th':'td')?.querySelector(':scope > button.cell-more')
    if(!button)return
    e.preventDefault()
    e.stopPropagation()
    if(context){hide();button.openCellMenu(e);return}
    if(e.type!=='mousedown')return
    hide()
    active=button.cloneNode(true)
    active.className='cell-floating-action'
    active.hidden=false
    active.onmousedown=event=>event.preventDefault()
    active.onclick=()=>{
      hide()
      if(button.isConnected)button.click()
    }
    document.body.append(active)
    active.style.left=Math.max(4,Math.min(e.clientX+6,window.innerWidth-active.offsetWidth-6))+'px'
    active.style.top=Math.max(4,Math.min(e.clientY+6,window.innerHeight-active.offsetHeight-6))+'px'
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('keydown',hide,true)
    document.addEventListener('scroll',hide,true)
    window.addEventListener('blur',hide)
  }
  const events=['mousedown','auxclick','contextmenu']
  events.forEach(type=>view.dom.addEventListener(type,handle,true))
  return ()=>{
    hide()
    events.forEach(type=>view.dom.removeEventListener(type,handle,true))
  }
}

export function cellWidgets(state,items,owner,ctx,options,show){
  const {desktop}=options.current
  if(!desktop || !owner) return
  state.doc.descendants((node,pos)=>{
    const header=node.type.name==='table_header'
    if(!header&&node.type.name!=='table_cell') return
    const p=node.firstChild
    if(!p?.isTextblock) return false
    let linked
    if(!header&&p.childCount===1) linked=p.firstChild.marks.map(m=>reference(m,owner)).find(Boolean)
    const common={stopEvent:()=>true,ignoreSelection:true,side:-1}
    items.push(Decoration.widget(pos+1,(view,getPos)=>{
      const button=document.createElement('button')
      button.type='button'
      button.className='cell-more'
      button.hidden=true
      button.dataset.linked=String(!!linked)
      button.textContent=linked?loc('管理 MD','Manage MD'):loc('转为 MD','To MD')
      button.title=linked?loc('管理单元格文档或解除关联','Manage or unlink this cell document'):loc('将此单元格转为 Markdown 文档，也可添加子表格或导入文件','Convert to Markdown, add a subtable or import a file')
      button.setAttribute('aria-label',button.title)
      button.contentEditable='false'
      button.onmousedown=e=>e.preventDefault()
      function open(event){
        if(view.isDestroyed||!view.editable||options.current.readOnly)return
        const doc=view.state.doc, at=getPos()
        if(!Number.isInteger(at))return
        const cell=doc.nodeAt(at-1)
        const $at=doc.resolve(at)
        const table=$at.node(-2)
        const valid=()=>!view.isDestroyed&&view.state.doc===doc&&view.editable&&!options.current.readOnly
        function check(){
          if(!valid())throw Error(loc('表格已变化，请重新选择单元格。','The table changed. Select the cell again.'))
        }
        function manage(kind,title){
          let id
          table.descendants(n=>{
            for(const m of n.marks) id ||= reference(m,owner)?.table
          })
          const content=ctx.get(serializerCtx)(view.state.schema.topNodeType.create(null,cell.content)).trim()
          show({owner,desktop,table:id,linked,content,kind,title,check,apply(result){
            check()
            const {schema,tr}=view.state
            const text=result?schema.text(result.name,[schema.marks.link.create({href:result.href})]):null
            view.dispatch(tr.replaceWith(at,at+cell.content.size,schema.nodes.paragraph.create(null,text)))
          }})
        }
        if(!event)return manage()
        const menu={x:event.clientX,y:event.clientY,r:$at.index(-2),child:linked}
        // A context click can leave the selection in a different cell or table.
        function command(kind){
          check()
          const pos=kind==='edit'?at+cell.content.size-1:at+1
          view.dispatch(view.state.tr.setSelection(TextSelection.create(doc,pos)))
          if(kind==='row-before'||kind==='row-after'){
            const add=kind==='row-before'?addRowBeforeCommand:addRowAfterCommand
            ctx.get(commandsCtx).call(add.key)
          }else if(kind!=='edit'){
            const run={'column-before':addColumnBefore,'column-after':addColumnAfter,
              'remove-row':deleteRow,'remove-column':deleteColumn}[kind]
            run(view.state,view.dispatch)
          }
          view.focus()
        }
        show({menu,rows:table.childCount,columns:$at.node(-1).childCount,choose(kind,title){
          show(null)
          if(!valid())return
          if(kind==='open')return options.current.openDocument?.(linked.path)
          if(['create','import','detach'].includes(kind))return manage(kind,title)
          if(kind.startsWith('remove-'))return show({title,confirm:()=>command(kind)})
          command(kind)
        }})
      }
      button.openCellMenu=open
      button.onclick=()=>open()
      return button
    },{...common,key:'menu-'+language()+'-'+node.type.name+'-'+(linked?.path||'')}))
    if(linked){
      items.push(Decoration.node(pos+1,pos+1+p.nodeSize,{class:'cell-reference'}))
      let root
      items.push(Decoration.widget(pos+1+p.nodeSize,()=>{
        const el=document.createElement('div')
        el.className='cell-preview'
        el.contentEditable='false'
        root=createRoot(el)
        root.render(<DocumentEmbed cell images={options.current.images} path={linked.path} desktop={desktop}
          openDocument={path=>options.current.openDocument?.(path)}/>)
        el.disposeCell=()=>queueMicrotask(()=>root.unmount())
        return el
      },{...common,key:'preview-'+linked.path,destroy:el=>el.disposeCell?.()}))
    }
    return false
  })
}

