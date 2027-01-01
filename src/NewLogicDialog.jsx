import {t,useLanguage} from './i18n.js'
import {useLayoutEffect,useRef,useState} from 'react'
import Icon from './Icons'
import LogicModePicker from './LogicModePicker'

export default function NewLogicDialog({cancel,create}){
  useLanguage()
  const dialog=useRef(null)
  const [mode,setMode]=useState('circuit')
  const board=mode==='board'
  useLayoutEffect(()=>{
    const el=dialog.current
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog className="logic-dialog logic-create" ref={dialog} aria-label={t('新建独立逻辑图','New standalone diagram')}
    onCancel={e=>{e.preventDefault();cancel()}} onKeyDown={e=>e.stopPropagation()}>
    <form onSubmit={e=>{e.preventDefault();create({logicMode:mode,template:'blank'})}}>
      <header><Icon name="routeAuto" size={18}/>{t('新建独立逻辑图','New standalone diagram')}</header>
      <LogicModePicker mode={mode} onChange={setMode}/>
      <p>{board?t('在无限白板上自由摆放卡片、编写 Markdown 和连接想法。','Place cards on an infinite canvas, write Markdown, and connect ideas.'):t('放置输入、逻辑门和输出，用直角连线标注信号。','Place inputs, gates, and outputs. Label signals on right-angle wires.')}</p>
      <footer>
        <button type="button" onClick={cancel}>{t('取消','Cancel')}</button>
        {!board&&<button type="button" className="logic-start-example"
          onClick={()=>create({logicMode:mode,template:'halfAdder'})}>{t('半加器示例','Half adder example')}</button>}
        <button type="submit">{board?t('新建白板','New whiteboard'):t('新建电路图','New circuit')}</button>
      </footer>
    </form>
  </dialog>
}
