import {unified} from 'unified'
import parse from 'remark-parse'
import gfm from 'remark-gfm'

const parser=unified().use(parse).use(gfm)
export const number=n=>String(n).padStart(2,'0')

export function tablesIn(text) {
  const tables=[]
  function visit(node) {
    if(node.type!=='table') return node.children?.forEach(visit)
    const rows=node.children.map(row=>row.children.map(cell=>{
      if(!cell.children.length) return ''
      return text.slice(cell.children[0].position.start.offset,cell.children.at(-1).position.end.offset)
        .replace(/\\\|/g,'|').replace(/<br\s*\/?>/gi,'\n')
    }))
    const lines=text.slice(node.position.start.offset,node.position.end.offset).split(/\r?\n/)
    const raw=lines.map((line,i)=>i?line.replace(/^(?:\s*>\s*)*\s*/,''):line).join('\n')
    tables.push({rows,raw,index:tables.length+1})
  }
  visit(parser.parse(text))
  return tables
}

export function tableFiles(tables,index,mode,row,col) {
  const t=tables[index]
  const whole=x=>({table:x.index,name:'整表.md',text:x.raw+'\n'})
  if(mode==='all') return tables.map(whole)
  if(mode==='whole') return [whole(t)]
  const cell=(r,c)=>({table:t.index,name:'第'+number(r+1)+'行-第'+number(c+1)+'列.md',text:(t.rows[r][c]||'')+'\n'})
  if(mode==='cell') return [cell(row,col)]
  if(mode==='cells') return t.rows.slice(1).flatMap((values,i)=>values.flatMap((v,j)=>v?[cell(i+1,j)]:[]))
  return t.rows.slice(1).map((values,i)=>({table:t.index,name:'第'+number(i+2)+'行.md',
    text:values.map((v,j)=>'## '+(t.rows[0][j]||'第'+(j+1)+'列')+'\n\n'+v+'\n').join('\n')}))
}
