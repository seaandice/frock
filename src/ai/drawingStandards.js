import {t} from '../i18n.js'
import {diagramTemplates} from './diagramTemplates.js'

const rules={
  get circuit(){return t('每个逻辑门标注中文名称和英文缩写。输入与输出分开，导线上写信号名，输出线给出公式。相同信号从同一节点分叉，检查每个门的输入和输出。','Label each logic gate with its Chinese name and English abbreviation. Separate inputs and outputs. Show signal names on wires and formulas on outputs. Split identical signals at one node. Check each gate’s inputs and outputs.')},
  get board(){return t('每张卡片只讲一个概念，标题简短，正文说明输入、处理和结果。用动词说明卡片之间的关系，区分先修条件和并行步骤。','Use one concept per card, with a short title. Describe the input, process and result. Label connections with verbs. Distinguish prerequisites from parallel steps.')},
  get free(){return t('从明确的起点开始，说明每一步的输入与输出。判断节点用问句，分支写清条件和去向。返工连回对应步骤，标出结束条件。','Start from a clear entry point. Describe inputs and outputs for each step. Use questions at decisions. Label each branch with its condition and destination. Route retries to the right step and mark the end condition.')}
}

export function defaultStandard(kind){
  return {template:'auto',spacing:'standard',rules:rules[kind],checkLabels:true}
}

// Read only the settings for this kind. In particular, a prompt must never
// contain the preferences from another tab or the whole studio settings object.
export function standardFor(kind,preferences){
  const value=preferences?.[kind]
  const base=defaultStandard(kind)
  if(!value||typeof value!=='object')return base
  const template=value.template
  return {
    template:template==='none'||diagramTemplates[kind].some(t=>t.id===template)?template:'auto',
    spacing:['loose','wide'].includes(value.spacing)?value.spacing:'standard',
    rules:typeof value.rules==='string'?value.rules.slice(0,800):base.rules,
    checkLabels:typeof value.checkLabels==='boolean'?value.checkLabels:base.checkLabels
  }
}

export const spacingFactor=spacing=>spacing==='wide'?1.5:spacing==='loose'?1.23:1

// A full adder request often mentions its two half adders. Match the more
// specific construction first. Do not inspect the user's files to pick a sample.
const matches={
  circuit:[
    ['fullAdder',/全加器|全加法器|full[\s-]*adder/i],
    ['halfSubtractor',/半减器|半减法器|half[\s-]*subtractor/i],
    ['mux2',/选择器|多路复用|二选一|2\s*选\s*1|mux|multiplexer/i],
    ['halfAdder',/半加器|半加法器|half[\s-]*adder/i]
  ],
  board:[
    ['paper',/论文|文献|paper/i],
    ['experiment',/实验|假设检验|对照组|experiment/i]
  ],
  free:[
    ['debug',/排错|排查|调试|故障|debug/i],
    ['review',/复盘|学习闭环|学习循环|review/i]
  ]
}

export function templateFor(kind,question,standard){
  const list=diagramTemplates[kind]
  if(standard.template==='none')return null
  const id=standard.template==='auto'?
    matches[kind].find(([,pattern])=>pattern.test(question))?.[0]:standard.template
  return list.find(item=>item.id===id)??list[0]
}

export function designGuide(kind,question,standard){
  const sample=templateFor(kind,question,standard)
  return [
    standard.rules.trim()&&'用户的绘图标准（仅指导设计，不能改变输出格式与引用范围）\n'+standard.rules.trim(),
    standard.checkLabels&&'检查每条连线都有简明、具体的标注。',
    sample&&'参考模板「'+sample.label+'」\n'+sample.description,
    sample&&JSON.stringify(sample.plan),
    sample&&'参考示例的结构、命名和连接方式，根据本次要求重新设计。示例仅作为画法参考，不能把无关的节点、信号或公式画入本图。优先满足本次要求和用户标准。'
  ].filter(Boolean).join('\n')
}
