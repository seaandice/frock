import {t,useLanguage} from './i18n.js'
import {useState} from 'react'
import {configure,useSettings} from './studioPreferences'
import {diagramTemplates} from './ai/diagramTemplates'
import {defaultStandard,standardFor} from './ai/drawingStandards'
import TemplateSample from './TemplateSample'
import './DrawingStandards.css'

const kinds={get circuit(){return t('电路逻辑图','Circuit diagram')},get board(){return t('无限画布','Infinite canvas')},get free(){return t('自由逻辑图','Freeform diagram')}}

export default function DrawingStandards({initialKind='circuit',done}){
  useLanguage()
  const [kind,choose]=useState(initialKind)
  const [previous,keep]=useState(null)
  const prefs=useSettings()
  const value=standardFor(kind,prefs.drawingStandards)
  const templates=diagramTemplates[kind]
  const auto=value.template==='auto'
  const sample=auto?templates[0]:templates.find(t=>t.id===value.template)

  function save(next){
    configure({drawingStandards:{...prefs.drawingStandards,[kind]:next}})
  }
  function change(patch){
    keep(null)
    save({...value,...patch})
  }
  function reset(){
    save(previous||defaultStandard(kind))
    keep(previous?null:value)
  }

  return <div className="drawing-standards">
    <div className="ds-fields">
      <div className="ds-kinds" role="group" aria-label={t('画布类型','Canvas type')}>
        {Object.entries(kinds).map(([id,name])=><button type="button" key={id} aria-pressed={kind===id}
          onClick={()=>{if(id!==kind){choose(id);keep(null)}}}>{name}</button>)}
      </div>
      <div className="ds-layout">
        <div className="ds-options">
          <label>{t('参考模板','Template')}
            <select aria-label={t('参考模板','Template')} value={value.template} onChange={e=>change({template:e.target.value})}>
              <option value="auto">{t('自动匹配','Auto')}</option>
              {templates.map(t=><option value={t.id} key={t.id}>{t.label}</option>)}
              <option value="none">{t('不使用模板','None')}</option>
            </select>
          </label>
          <label>{t('节点间距','Node spacing')}
            <select aria-label={t('节点间距','Node spacing')} value={value.spacing} onChange={e=>change({spacing:e.target.value})}>
              <option value="standard">{t('标准','Standard')}</option>
              <option value="loose">{t('宽松','Relaxed')}</option>
              <option value="wide">{t('开阔','Wide')}</option>
            </select>
          </label>
        </div>
        {sample&&<figure className="ds-sample" title={sample.description}>
          <TemplateSample kind={kind} template={sample} standard={value}/>
          <figcaption>{auto?t('示例 · ','Example · '):''}{sample.label}</figcaption>
        </figure>}
      </div>
      <label className="ds-rules">
        <span>{t('自定义绘图标准','Custom drawing standards')} <small>{value.rules.length} / 800</small></span>
        <textarea key={kind} aria-label={t('自定义绘图标准','Custom drawing standards')} rows={4} maxLength={800} spellCheck={false}
          placeholder={t('写下你对节点命名、标注和分支的要求…','Describe how to name nodes, label connections, and show branches…')} value={value.rules}
          onChange={e=>change({rules:e.target.value})}/>
      </label>
      <label className="ds-check">
        <input type="checkbox" aria-label={t('检查连线标注','Check connection labels')} checked={value.checkLabels}
          onChange={e=>change({checkLabels:e.target.checked})}/>
        <span>{t('检查连线标注','Check connection labels')}<small>{t('预览时提示缺少标注的连线，仍可添加到图中。','Flag missing labels in previews. You can still add the diagram.')}</small></span>
      </label>
      <p>{t('设置自动保存，仅对新绘制的内容生效。AI 绘图时会将本类标准和所选模板发给模型。','Changes are saved automatically and apply to new drawings. The AI receives the selected standards and template when drawing.')}</p>
    </div>
    <footer className="ds-footer">
      <button type="button" className="ds-reset" onClick={reset}>{previous?t('撤销还原','Undo reset'):t('还原本类默认值','Reset this type')}</button>
      <button type="button" className="ds-done" onClick={()=>done()}>{t('完成','Done')}</button>
    </footer>
  </div>
}
