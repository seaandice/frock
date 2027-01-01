import {t,useLanguage} from './i18n.js'
import Icon from './Icons'
import {chooseDiagram,diagramModes,sourceKind} from './diagramChoices'
import './LogicModePicker.css'

export default function LogicModePicker({mode,onChange,disabled}) {
  useLanguage()
  return <div className="logic-mode-picker" role="group" aria-label={t('逻辑图模式','Diagram mode')}>
    {Object.entries(diagramModes).map(([key,{name,hint}])=>
      <button type="button" key={key} data-mode={key} aria-label={name} title={hint}
        aria-pressed={mode===key} disabled={disabled} onClick={()=>{if(mode!==key)onChange(key)}}>
        <Icon name={key==='circuit'?'logicGate':'board'} size={16}/>{name}
      </button>)}
  </div>
}

export function LogicChoices({picker,change,busy}) {
  useLanguage()
  const {mode,template,source,paths}=picker
  const circuit=mode==='circuit'
  const embedded=Array.isArray(paths)
  const setMode=next=>change(chooseDiagram(next,picker))
  const options=(paths||[]).filter(path=>sourceKind(picker,path)===mode)
  const legacy=circuit?[]:(paths||[]).filter(path=>sourceKind(picker,path)==='free')
  const files=(label,list)=>list.length>0&&<optgroup label={label}>
    {list.map(path=><option key={path} value={path}>{path}</option>)}
  </optgroup>
  function choose(event) {
    const next=event.target.value
    if(next==='blank'||next==='halfAdder')change(chooseDiagram(mode,picker,next))
    else change({...picker,source:next,reference:false})
  }
  return <>
    {embedded?<label className="canvas-mode-field">{t('画布方式','Canvas type')}
      <select aria-label={t('画布方式','Canvas type')} value={mode} autoFocus disabled={busy}
        onChange={event=>setMode(event.target.value)}>
        <option value="board">{t('无限画布','Infinite canvas')}</option>
        <option value="circuit">{t('电路逻辑图','Circuit diagram')}</option>
      </select>
    </label>:<LogicModePicker mode={mode} disabled={busy} onChange={setMode}/>}
    {(circuit||options.length>0||legacy.length>0)&&<label>{embedded?t('来源','Source'):t('模板','Template')}
      <select aria-label={embedded?t('逻辑图来源','Diagram source'):t('逻辑图模板','Diagram template')} value={source||template}
        disabled={busy} onChange={choose}>
        <option value="blank">{embedded?t('新建空白','New blank'):t('新建空白电路图','New blank circuit')}</option>
        {circuit&&<option value="halfAdder">{t('半加器 · XOR / AND','Half adder · XOR / AND')}</option>}
        {files(circuit?t('已有电路逻辑图','Existing circuit'):t('已有无限画布','Existing infinite canvas'),options)}
        {files(t('旧版自由画布 · 保留原格式','Legacy freeform canvas · Keep original format'),legacy)}
      </select>
    </label>}
    {source&&sourceKind(picker,source)==='free'&&<span>{t('保留旧版自由画布','Keep legacy freeform canvas')}</span>}
  </>
}
