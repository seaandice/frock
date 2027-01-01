import {t} from './i18n.js'
import {makeLogicDoc} from './logicModel.js'

export const diagramModes={
  circuit:{get name(){return t('电路图','Circuit')},suffix:'.logic.canvas',get hint(){return t('用直角连线连接输入、逻辑门和输出','Connect inputs, gates, and outputs with right-angle wires')}},
  board:{get name(){return t('白板','Whiteboard')},suffix:'.canvas',get hint(){return t('自由摆放 Markdown 卡片，拖动卡片并连线','Arrange Markdown cards and connect them freely')}},
}

// Switching the tool must not carry over a template or a file reference.
// Preserve names typed by the user, but update automatic suggestions.
export function chooseDiagram(mode,previous={},template='blank'){
  const entry=diagramModes[mode]
  if(!Object.hasOwn(diagramModes,mode))throw new Error(t('请选择电路图或白板','Choose Circuit or Whiteboard'))
  if(mode==='board')template='blank'
  const name=previous.customName?previous.name:template==='halfAdder'?t('半加器','Half adder'):entry.name
  return {...previous,mode,name,template,suffix:entry.suffix,source:'',reference:false}
}

export function diagramTitle(name){
  return name.trim().replace(/(?:\.logic)?\.canvas$/i,'').trim()
}

export function newDiagram({mode,template}){
  if(mode==='board')return {nodes:[],edges:[]}
  if(mode==='circuit')return makeLogicDoc(template,'circuit')
  throw new Error(t('请选择电路图或白板','Choose Circuit or Whiteboard'))
}

// The desktop host classifies by document content, even after a rename.
// A previous host may return just the list of paths.
export function sourceKind(picker,path){
  return picker.kinds?.[path]??(/\.logic\.canvas$/i.test(path)?'circuit':'board')
}

export function diagramPayload(picker){
  const {mode,source,reference}=picker
  const diagramKind=source?sourceKind(picker,source):mode
  if(source&&(!picker.paths.includes(source)||(diagramKind==='circuit')!==(mode==='circuit'))){
    throw new Error(t('请重新选择与当前模式匹配的文件','Select a file that matches the current mode'))
  }
  return {diagramKind,logicOnly:diagramKind!=='board',reference:!!(source&&reference),
    ...(!source&&mode==='circuit'?{logicDoc:newDiagram(picker)}:{})}
}
