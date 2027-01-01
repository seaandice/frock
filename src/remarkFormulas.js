import {parseFormulaTree} from './mathSyntax.js'

export function remarkFormulas(){
  const parser=this.parser
  this.parser=(source,file)=>parseFormulaTree(s=>parser(s,file),source,
    ({value,display,from})=>({type:'equation',data:{hName:'frock-math',
      hProperties:{value,kind:display?'display':'inline',offset:from}}}))
}

// Use the same delimiter rules on open and paste in Crepe. Its standard
// mathFlow tokenizer otherwise treats an unfinished $$ as the rest of the file.
// Emit native Crepe nodes so its toolbar and LaTeX editor continue to work.
export function remarkRichFormulas(){
  const data=this.data()
  data.micromarkExtensions??=[]
  data.micromarkExtensions.push({disable:{null:['mathFlow','mathText']}})
  const parse=this.parser
  this.parser=(source,file)=>{
    const tree=parseFormulaTree(s=>parse(s,file),source,({value,display})=>({
      type:'inlineMath',value,display
    }))
    function split(node){
      if(!node.children)return [node]
      if(node.type!=='paragraph'){
        node.children=node.children.flatMap(split)
        return [node]
      }
      if(!node.children.some(child=>child.display))return [node]
      const blocks=[]
      let line=[]
      const flush=()=>{
        if(line.some(n=>n.type!=='text'||n.value.trim()))blocks.push({type:'paragraph',children:line})
        line=[]
      }
      for(const child of node.children){
        if(child.type==='inlineMath'&&child.display){
          const last=line.at(-1)
          if(last?.type==='text'){
            last.value=last.value.replace(/\n[ \t]*$/,'')
            if(!last.value)line.pop()
          }
          flush()
          blocks.push({type:'code',lang:'LaTeX',value:child.value})
        }else{
          if(!line.length&&blocks.length&&child.type==='text')child.value=child.value.replace(/^[ \t]*\n/,'')
          if(child.type!=='text'||child.value)line.push(child)
        }
      }
      flush()
      return blocks
    }
    split(tree)
    return tree
  }
}
