import {useLayoutEffect,useState} from 'react'
import {visibleCards} from './boardStudio.js'

export function useVisibleCards(nodes,stage,view,pinned,expanded=false){
  const large=nodes.length>=100
  const [size,resize]=useState(()=>({width:window.innerWidth,height:window.innerHeight}))
  useLayoutEffect(()=>{
    const el=stage.current
    if(!large||!el)return
    const observer=new ResizeObserver(()=>{
      const width=el.clientWidth,height=el.clientHeight
      if(width&&height)resize(old=>width===old.width&&height===old.height?old:{width,height})
    })
    observer.observe(el)
    return ()=>observer.disconnect()
  },[stage,large,expanded])
  return large?visibleCards(nodes,view,size,new Set(pinned)):nodes
}
