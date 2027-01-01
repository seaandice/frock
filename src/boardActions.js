import {t} from './i18n.js'
// The caller resolves the clicked object and the world coordinate once. Keep the
// full inspector accessible alongside the most common one-step actions.
export function boardActions({type,node,edge,canGroup,canUndo,canRedo,available,act,shortcut=()=>''}){
  const item=(id,label,icon,hint,disabled=false)=>({label,icon,hint,disabled,run:()=>act(id)})
  const copy=item('duplicate',t("创建副本", "Duplicate"),'copy',shortcut('duplicate'))
  const focus=item('focus',t("聚焦所选", "Focus selection"),'locate',shortcut('focusCard'))
  const remove=label=>({...item('remove',label,'trash',shortcut('remove')||shortcut('removeAlt')),danger:true})
  if(type==='blank')return [
    item('create',t("在此新建卡片", "New card here"),'cardPlus',shortcut('newCard')),
    item('frame',t("在此新建分组", "New group here"),'group',shortcut('newGroup')),
    null,item('select',t("全选画布", "Select all on canvas"),'marquee',shortcut('selectAll'),!available),
    item('fit',t("适应画布", "Fit canvas"),'fit',shortcut('fit'),!available),
    null,item('undo',t("撤销", "Undo"),'undo',shortcut('undo'),!canUndo),
    item('redo',t("重做", "Redo"),'redo',shortcut('redo'),!canRedo)
  ]
  if(type==='many')return [
    copy,focus,...(canGroup?[null,
      item('group',t("将所选放入分组", "Group selection"),'group',shortcut('group')),item('grid',t("按网格整理", "Arrange in grid"),'grid',shortcut('grid')),item('flow',t("按连线分层排列", "Arrange by connections"),'chapterTree',shortcut('flow')),
      item('left',t("左对齐", "Align left"),'alignLeft'),item('top',t("顶部对齐", "Align top"),'alignTop')]:[]),
    null,remove(t("删除所选", "Delete selection"))
  ]
  if(type==='edge'&&edge)return [
    item('label',t("编辑连线标签", "Edit connection label"),'pen',shortcut('editLabel')),
    item('dash',edge.moyuDashed?t("设为实线", "Make solid"):t("设为虚线", "Make dashed"),edge.moyuDashed?'strokeSolid':'strokeDashed'),
    ...((edge.fromEnd==='arrow')!==(edge.toEnd!=='none')?[item('flip',t("反转箭头", "Reverse arrow"),'flip')]:[]),
    item('reset',t("恢复自动走线", "Restore auto routing"),'routeAuto',null,!edge.moyuBend&&!edge.moyuRoute),
    item('settings',t("连线设置…", "Connection settings…"),'sliders'),null,remove(t("删除连线", "Delete connection"))
  ]
  if(type==='block')return [
    item('write',t("编辑方块文字", "Edit box text"),'pen'),item('link',t("从此方块连线", "Connect from box"),'link'),null,remove(t("删除方块", "Delete box"))
  ]
  if(!node)return []
  const group=node.type==='group'
  return [
    ...((group||node.type==='text')?[item('write',group?t("编辑分组文字", "Edit group text"):t("编辑卡片", "Edit card"),'pen')]:[]),
    item('rename',group?t("重命名分组", "Rename group"):t("重命名卡片", "Rename card"),'text'),
    copy,focus,null,
    ...(!group?[item('extend',t("延伸卡片", "Extend card"),'cardPlus',node.type==='text'?shortcut('extend'):null)]:[]),
    item('link',group?t("从此分组连线", "Connect from group"):t("从此卡片连线", "Connect from card"),'link'),
    ...(!group?[item('block',t("添加方块", "Add box"),'plain')]:[]),
    ...(['link','text'].includes(node.type)?[item('settings',t("卡片设置…", "Card settings…"),'sliders')]:[]),
    null,remove(group?t("删除分组框", "Delete group"):t("删除卡片", "Delete card"))
  ]
}
