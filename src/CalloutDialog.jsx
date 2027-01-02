import {useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {t,useLanguage} from './i18n.js'
import {calloutInk} from './calloutMarks.js'
import Icon from './Icons'
import './CalloutDialog.css'

const palettes=[
  ['#3574c5','#eaf3ff','蓝色','Blue'],
  ['#27846b','#e4f7ef','青绿','Jade'],
  ['#bd7416','#fff2ce','琥珀','Amber'],
  ['#c85765','#ffe8ec','玫红','Rose'],
  ['#8560c2','#f1eaff','紫色','Violet']
]
const hex=value=>/^#?[a-f0-9]{6}$/i.test(value)?'#'+value.slice(-6).toLowerCase():null

function ColorField({name,label,value,change,fallback}){
  const color=hex(value)
  return <div className="callout-color" data-color={name}>
    <span>{label}</span>
    <div>
      <input type="color" aria-label={label} title={label} value={color||fallback} onChange={e=>change(e.target.value)}/>
      <input type="text" spellCheck={false} autoComplete="off" aria-label={label+' HEX'} maxLength={7}
        aria-invalid={!color} value={value} onFocus={e=>e.target.select()} onChange={e=>change(e.target.value)}
        onBlur={()=>{if(color)change(color)}}/>
    </div>
  </div>
}

function Alignment({value,change}){
  return <div className="callout-segment callout-align" role="group" aria-label={t('批注框位置','Note position')}>
    {[['left',t('批注框靠左','Place note on the left')],['center',t('批注框居中','Center note')],['right',t('批注框靠右','Place note on the right')]].map(([side,label])=>
      <button key={side} type="button" data-align={side} aria-label={label} title={label}
        aria-pressed={value===side} onClick={()=>change(side)}>
        <svg width="17" height="14" viewBox="0 0 17 14" aria-hidden="true" fill="currentColor">
          <rect x="1" y="1" width="15" height="1.5" rx=".7" opacity=".6"/>
          <rect x={{left:1,center:4,right:7}[side]} y="5" width="9" height="7" rx="1.5"/>
        </svg>
      </button>)}
  </div>
}

export default function CalloutDialog({item,editing,source,targetText,onApply,onPickTarget,onRemove,onCancel,error}){
  useLanguage()
  const dialog=useRef(null),note=useRef(null)
  const [draft,setDraft]=useState(()=>({...item,text:item.text??''}))
  const [mode,setMode]=useState(item.target?'text':'note')
  const patch=fields=>setDraft(prev=>({...prev,...fields}))
  const underline=item.kind==='underline'
  const isNote=!underline&&mode==='note',pick=!underline&&!isNote&&!item.target
  const stroke=hex(draft.stroke),fill=hex(draft.fill)
  const disabled=!stroke||!fill||(isNote&&!draft.text.trim())
  const title=underline?t('编辑下划线','Edit underline'):editing?t('编辑批注连线','Edit callout'):t('批注连线','Add callout')
  const action=pick?t('选择目标文字','Select target text'):editing?t('保存修改','Save changes'):t('添加批注','Add callout')
  useLayoutEffect(()=>{
    const el=dialog.current
    el.showModal()
    note.current?.focus({preventScroll:true})
    return ()=>el.close()
  },[])
  function submit(repick=false){
    if(disabled)return
    const next={...draft,stroke,fill,text:isNote?draft.text:''}
    if(underline||isNote||repick)delete next.target
    if(pick||repick)onPickTarget(next)
    else onApply(next)
  }
  function keydown(e){
    e.stopPropagation()
    if(e.nativeEvent.isComposing||e.keyCode===229)return
    if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){
      e.preventDefault()
      if(!e.repeat)submit()
    }
  }
  return createPortal(<dialog ref={dialog} className="callout-dialog" aria-label={title}
    onCancel={e=>{e.preventDefault();onCancel()}} onKeyDown={keydown} onKeyUp={e=>e.stopPropagation()}
    onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <form onSubmit={e=>{e.preventDefault();e.stopPropagation();submit()}}>
      <header><strong>{title}</strong>
        <button type="button" aria-label={t('关闭','Close')} onClick={onCancel}><Icon name="close" size={16}/></button>
      </header>
      <div className="callout-fields">
        <div className="callout-preview" aria-label={underline?t('下划线预览','Underline preview'):t('连线预览','Callout preview')}
          style={{'--co-stroke':stroke||item.stroke,'--co-fill':fill||item.fill,'--co-ink':calloutInk(fill||item.fill)}}>
          <span title={source} className={'co-preview-'+draft.kind}>{source}</span>
          {!underline&&<><svg width="52" height="18" viewBox="0 0 52 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="3" cy="9" r="1.7" fill="currentColor"/><path d="M5 9H49m-5-5 5 5-5 5"/>
          </svg>
          <span className="co-preview-box">{isNote?draft.text.trim()||t('批注内容','Your note'):targetText||t('目标文字','Target text')}</span></>}
        </div>
        <div className="callout-options">
          {underline?<ColorField name="stroke" label={t('线条颜色','Line color')} value={draft.stroke}
            fallback={item.stroke} change={value=>patch({stroke:value})}/>:
          <div className="callout-segment" role="group" aria-label={t('原文标记','Source style')}>
            <button type="button" data-kind="box" aria-pressed={draft.kind==='box'} onClick={()=>patch({kind:'box'})}>
              <Icon name="plain" size={16}/>{t('方框','Box')}</button>
            <button type="button" data-kind="wave" aria-pressed={draft.kind==='wave'} onClick={()=>patch({kind:'wave'})}>
              <svg width="16" height="14" aria-hidden="true" viewBox="0 0 16 14" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.4">
                <path d="M2 3h12M2 6h8M1 11q1.75-3 3.5 0t3.5 0t3.5 0t3.5 0"/>
              </svg>{t('波浪线','Wavy line')}</button>
          </div>}
          <div className="callout-swatches" role="group" aria-label={t('预设配色','Color presets')}>
            {palettes.map(([edge,bg,cn,en])=><button type="button" key={edge}
              title={t(cn,en)} aria-label={t(cn,en)} aria-pressed={edge===stroke&&(underline||bg===fill)}
              onClick={()=>patch({stroke:edge,fill:bg})}><i style={{borderColor:edge,backgroundColor:bg}}/></button>)}
          </div>
        </div>
        {!underline&&<><div className="callout-options callout-colors">
          <ColorField name="stroke" label={t('边框与箭头','Border & arrow')} value={draft.stroke} fallback={item.stroke} change={value=>patch({stroke:value})}/>
          <ColorField name="fill" label={t('框内填充','Fill')} value={draft.fill} fallback={item.fill} change={value=>patch({fill:value})}/>
        </div>
        <div className="callout-options">
          <div className="callout-segment" role="group" aria-label={t('箭头指向','Point to')}>
            <button type="button" data-target-mode="note" aria-pressed={isNote} onClick={()=>setMode('note')}>
              <Icon name="note" size={15}/>{t('批注框','Note box')}</button>
            <button type="button" data-target-mode="text" aria-pressed={!isNote} onClick={()=>setMode('text')}>
              <Icon name="text" size={15}/>{t('另一段文字','Existing text')}</button>
          </div>
          {isNote&&<Alignment value={draft.align} change={align=>patch({align})}/>}
        </div>
        {isNote?<div className="callout-note">
          <textarea ref={note} aria-label={t('批注内容','Note text')} value={draft.text} rows={3} maxLength={2000}
            placeholder={t('写下解释、公式或想法…','Add an explanation, formula or idea…')}
            onChange={e=>patch({text:e.target.value})}/>
          {draft.text.length>1800&&<small>{draft.text.length} / 2000</small>}
        </div>:pick?<p className="callout-hint">{t('点击下方按钮，然后在同一篇笔记中选中另一段文字。','Choose Select target text, then highlight another passage in this note.')}</p>:
        <div className="callout-target">
          <span>{targetText}</span>
          <button type="button" className="callout-pick" disabled={disabled} onClick={()=>submit(true)}>{t('重新选择','Reselect')}</button>
        </div>}</>}
      </div>
      {(error||!stroke||!fill)&&<p className="callout-error" role="alert">{error||t('请输入六位十六进制颜色，例如 #3574c5。','Enter a six-digit hex color such as #3574c5.')}</p>}
      <footer>
        {editing&&<button type="button" className="callout-remove" onClick={onRemove}
          title={underline?t('删除下划线，保留正文','Remove the underline and keep the original text'):t('删除批注，保留正文','Remove the callout and keep the original text')}>
          <Icon name="trash" size={15}/>{underline?t('删除下划线','Remove underline'):t('删除批注','Remove')}</button>}
        <button className="callout-cancel" type="button" onClick={onCancel}>{t('取消','Cancel')}</button>
        <button type="submit" disabled={disabled} className={'callout-apply'+(pick?' callout-pick':'')}>{action}</button>
      </footer>
    </form>
  </dialog>,document.body)
}
