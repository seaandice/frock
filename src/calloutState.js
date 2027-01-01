import {StateEffect,StateField} from '@codemirror/state'
import {invertedEffects,isolateHistory} from '@codemirror/commands'
import {mapCallouts} from './calloutData.js'

// Callouts travel with the edit that moved, added or removed them. A
// formatting-only change belongs in the same undo stack as normal typing.
export const replaceCallouts=StateEffect.define()
export const calloutItems=StateField.define({
  create:()=>[],
  update(items,tr){
    // On grouped undo, the last snapshot is the earliest pre-edit state.
    const change=tr.effects.findLast(effect=>effect.is(replaceCallouts))
    if(change)return change.value
    if(!tr.docChanged||!items.length)return items
    return mapCallouts(items,tr.changes,tr.newDoc,tr.startState.doc)
  }
})
export function calloutHistory(items){
  return [
    calloutItems.init(()=>items),
    invertedEffects.of(tr=>{
      const before=tr.startState.field(calloutItems)
      return (tr.docChanged&&before.length)||tr.effects.some(e=>e.is(replaceCallouts))
        ?[replaceCallouts.of(before)]:[]
    })
  ]
}

export function updateCallouts(view,items){
  if(!view?.dom.isConnected||view.composing||view.state.readOnly)return false
  const {to}=view.state.selection.main
  view.dispatch({effects:replaceCallouts.of(items),selection:{anchor:to},
    annotations:isolateHistory.of('full'),userEvent:'input.callout'})
  return true
}

