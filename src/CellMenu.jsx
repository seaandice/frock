import {t as loc,useLanguage} from './i18n.js'
import ActionMenu from './ActionMenu'

export function CellMenu({menu,rows,columns,choose,close}){
  useLanguage()
  const items=[]
  function add(kind,label,icon){
    items.push({label,icon,danger:kind.startsWith('remove-'),run:()=>choose(kind,label)})
  }
  if(menu.child){
    add('open',loc('在另一栏打开','Open in other pane'),'panel')
    add('detach',loc('解除文档关联','Unlink document'),'link')
  }else{
    add('edit',loc('编辑单元格','Edit cell'),'pen')
    if(menu.r>0){
      add('create',loc('转换为 Markdown 文档','Convert to Markdown document'),'note')
      add('import',loc('导入 Markdown 文件','Import Markdown file'),'open')
    }
  }
  items.push(null)
  if(menu.r>0)add('row-before',loc('在上方插入行','Insert row above'),'plus')
  add('row-after',loc('在下方插入行','Insert row below'),'plus')
  add('column-before',loc('在左侧插入列','Insert column left'),'plus')
  add('column-after',loc('在右侧插入列','Insert column right'),'plus')
  if((menu.r>0&&rows>2)||columns>1)items.push(null)
  if(menu.r>0&&rows>2)add('remove-row',loc('删除此行','Delete row'),'trash')
  if(columns>1)add('remove-column',loc('删除此列','Delete column'),'trash')
  return <ActionMenu point={menu} label={loc("单元格操作",'Cell actions')} items={items} close={close}/>
}
