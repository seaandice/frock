// Percentages are relative to the normal preview, which fits the column but
// never stretches a small SVG. Both limits must scale, including on resize.
export const diagramLevels=[25,50,75,90,100,110,125,150,175,200,250,300,400,500,600,800]

export function savedDiagramZoom(settings,index){
  const value=settings?.[index]
  return diagramLevels.includes(value)?value:100
}

export function diagramWidth(width,percent){
  return width?`min(${percent}%, ${width*percent/100}px)`:`${percent}%`
}

// Use layout coordinates so the document's own zoom does not get applied twice.
export function diagramCenter(body,image){
  if(!image?.offsetWidth||!image.offsetHeight)return null
  return {
    x:(body.scrollLeft+body.clientWidth/2-image.offsetLeft)/image.offsetWidth,
    y:(body.scrollTop+body.clientHeight/2-image.offsetTop)/image.offsetHeight
  }
}

export function restoreDiagramCenter(body,image,center){
  if(!image||!center)return
  body.scrollLeft=image.offsetLeft+image.offsetWidth*center.x-body.clientWidth/2
  body.scrollTop=image.offsetTop+image.offsetHeight*center.y-body.clientHeight/2
}

// Preserve native trackpad and touch scrolling. For a mouse, let the reader
// grab the image only where there is actually more of it to see.
export function bindDiagramPan(body,image){
  const canPan=()=>body.scrollWidth>body.clientWidth||body.scrollHeight>body.clientHeight
  const observer=new ResizeObserver(()=>image.toggleAttribute('data-pan',canPan()))
  observer.observe(body)
  observer.observe(image)
  let drag
  function start(e){
    if(e.pointerType!=='mouse'||e.button!==0||e.ctrlKey||!canPan())return
    e.preventDefault()
    e.stopPropagation()
    image.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,left:body.scrollLeft,top:body.scrollTop,
      scale:image.offsetWidth/image.getBoundingClientRect().width}
  }
  function move(e){
    if(!drag||!image.hasPointerCapture(e.pointerId))return
    body.scrollLeft=drag.left+(drag.x-e.clientX)*drag.scale
    body.scrollTop=drag.top+(drag.y-e.clientY)*drag.scale
  }
  function stop(){drag=null}
  image.addEventListener('pointerdown',start)
  image.addEventListener('pointermove',move)
  image.addEventListener('lostpointercapture',stop)
  return ()=>{
    observer.disconnect()
    image.removeEventListener('pointerdown',start)
    image.removeEventListener('pointermove',move)
    image.removeEventListener('lostpointercapture',stop)
  }
}
