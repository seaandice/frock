import katex from 'katex'

// A fresh macro scope for every expression. Only KaTeX-generated markup is
// inserted as HTML. Invalid source stays literal and editable.
export function formulaHTML(value,display=false){
  if(!value||value.length>32768)return null
  try{
    return katex.renderToString(value,{displayMode:display,trust:false,throwOnError:true,
      maxExpand:1000,maxSize:30,strict:'ignore',macros:{},output:'htmlAndMathml'})
  }catch{return null}
}

export function renderMath(element,value,display=false){
  const html=formulaHTML(value,display)
  element.classList.add('frock-math')
  element.classList.toggle('is-display',display)
  element.classList.toggle('is-invalid',!html)
  element.dataset.formula=value
  if(html)element.innerHTML=html
  else element.textContent=value
  return !!html
}
