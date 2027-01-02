// Screen pixels, including when Markdown zoom scales an embedded board.
// Before placing a panel beside a frame, leave its attached lines clickable.
export function placeMarkToolbar(area,mark,w,h,others=[]){
  if(mark.right<area.left||mark.left>area.right||mark.top>area.bottom||mark.bottom<area.top)return null
  const edge=8,gap=18
  const left=area.left+edge,right=Math.max(left,area.right-edge-w)
  const top=area.top+edge,bottom=Math.max(top,area.bottom-edge-h)
  const cx=(mark.left+mark.right-w)/2,cy=(mark.top+mark.bottom-h)/2
  const x=Math.max(left,Math.min(right,cx)),y=Math.max(top,Math.min(bottom,cy))
  const valid=p=>p.x>=left&&p.x<=right&&p.y>=top&&p.y<=bottom
  const beside=[
    {x:mark.right+gap,y},{x:mark.left-gap-w,y},
    {x,y:mark.bottom+gap},{x,y:mark.top-gap-h}
  ]
  const overlaps=(p,b)=>p.x+w+8>b.left&&p.x-8<b.right&&p.y+h+8>b.top&&p.y-8<b.bottom
  const places=beside.filter(valid)
  for(const p of places)if(!others.some(b=>overlaps(p,b)))return p

  // For a cluster of adjacent annotations, also try its outer limits.
  const sides=beside.map(p=>({...p}))
  for(const b of others){
    if(y+h+8>b.top&&y-8<b.bottom){
      sides[0].x=Math.max(sides[0].x,b.right+gap)
      sides[1].x=Math.min(sides[1].x,b.left-gap-w)
    }
    if(x+w+8>b.left&&x-8<b.right){
      sides[2].y=Math.max(sides[2].y,b.bottom+gap)
      sides[3].y=Math.min(sides[3].y,b.top-gap-h)
    }
  }
  const outer=sides.filter(valid)
  if(outer.length)return outer.sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0]

  // A long diagonal or a narrow split can rule out every side. Prefer the
  // spot that covers the fewest other marks without leaving the pane.
  const corners=[{x:right,y:top},{x:left,y:top},{x:right,y:bottom},{x:left,y:bottom}]
  const options=places.length?[...places,...corners.filter(p=>!overlaps(p,mark))]:corners
  const score=p=>others.filter(b=>overlaps(p,b)).length
  return options.sort((a,b)=>score(a)-score(b))[0]
}
