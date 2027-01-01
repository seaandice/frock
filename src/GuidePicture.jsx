import {t,useLanguage} from './i18n.js'
import Icon from './Icons'
import {keyLabel} from './shortcutKeys.js'

// These labels are intentionally short to fit the diagrams at their native scale.
const labels={
  '批注连线':'Callout','异或门':'XOR','负责求和':'gives the sum','批注框':'Note box',
  '白板结构':'Whiteboard','实验':'Trial','假设':'Idea','验证':'Check',
  '插入':'Insert','代码块':'Code block','图片':'Image','白板':'Whiteboard','表格':'Table',
  '顶部 · 更多工具':'More tools','新建项目':'New project','打开项目':'Open project','左右分屏':'Split view',
  '设置 · 写作外观':'Writing & Appearance','精简工具栏':'Compact toolbar','开启后只显示常用工具。':'Show only common tools.',
  '文件树 · 新建':'Files · New','Markdown 文件':'Markdown file','白板文件':'Whiteboard file',
  '手机收件箱':'Phone inbox','允许手机':'Phone permissions','仅发送照片到收件箱':'Send photos only',
  '开启接收 · 30 分钟':'Start receiving · 30 min','文件夹':'Folder','项目文件':'Project files',
  '实验笔记':'Lab notes','第一次观察.md':'First trial.md','更多文档选项':'More document options',
  '实时编辑':'Live editing','源码':'Source','增强':'Enhanced','源码与排版':'Source and preview',
  '## 观察记录':'## Observations','- 第一组实验':'- First trial','观察记录':'Observations','•  第一组实验':'•  First trial',
  '画布浮动工具栏':'Canvas tools','卡片':'Card','连线':'Connect','更多画布工具':'More canvas tools',
  '连接后绘制分组框':'Connect, then group','设置':'Settings','AI 模型':'AI Models','使用指南':'Guide',
  '获取模型':'Fetch models','模型 ID':'Model ID','★ 常用模型':'★ Favorites','测试连接':'Connection','成功':'Success',
  '保存设置':'Save settings','电路逻辑图':'Circuit Diagram','AI 绘图':'Draw with AI',
  '画一个半加器，标注输出公式':'Draw and label a half adder','新增 6 个节点、6 条连线':'6 new nodes, 6 connections',
  '添加到本图':'Add to diagram','文件树':'Files','参考资料.pdf':'Reference.pdf','笔记.md':'Notes.md',
  '按住 Shift 点第二个文件':'Shift-click the second file',
  '•  读完第一节':'•  Read the first section','复现实验':'Repeat the trial','移动时一起保留':'Move together',
  '实验照片.jpg':'Trial.jpg','表格 · 正文单元格':'Table · Body cell','日期':'Date','内容':'Notes','周一':'Mon',
  '观察样本':'Sample','单元格菜单':'Cell menu','转换为 Markdown 文档':'Convert to Markdown',
  '导入 Markdown 文件':'Import Markdown file','查找与替换':'Find and replace','原始数据':'Raw data',
  '替换为':'Replace','实验数据':'Trial data','逐处核对':'Review each match',
  '需要再次验证':'needs a recheck','已收集完毕':'collected',
  '写作外观':'Writing & Appearance','纸张':'Paper','米白':'Ivory','正文字体':'Body font','宋体':'Songti',
  '正文字号':'Text size','效果示意':'Preview','画布 · 缩放工具':'Canvas · Zoom',
  '适应视图 · 找回全局':'Fit to view','插入 · 逻辑图':'Insert · Diagram','电路图':'Circuit Diagram',
  '电路图 · 半加器':'Circuit · Half adder','笔记里的白板':'Embedded whiteboard','本机版本与副本':'Local versions & copies',
  '预览历史内容':'Version preview','今天 10:35':'Today 10:35','实验记录 · 第一稿':'Trial notes · First draft',
  '另存为副本':'Save a copy','快捷键':'Shortcuts','打开设置':'Settings','未设置':'Unassigned',
  '按下新组合':'Press new keys','按键示例 · Esc 取消录入':'Example · Esc to cancel'
}

// A pair of small, self-contained views. Use the same icons as the editor
// and only invented notes. Never render data from the open workspace here.
function Mark({x,y,name,size=16}){
  return <g transform={`translate(${x} ${y})`}><Icon name={name} size={size}/></g>
}
function Text({x=13,y,children,muted=false,large=false,accent=false,center=false}){
  return <text x={x} y={y} fill={accent?'var(--accent-ink)':muted?'var(--muted)':'var(--body-ink)'}
    textAnchor={center?'middle':undefined} fontSize={large?14:12} fontWeight={large||accent?590:460}>
    {t(children,labels[children]||children)}</text>
}
function Point({x,y}){
  return <g transform={`translate(${x} ${y})`}>
    <circle r="8" fill="var(--accent-ink)" opacity=".18"/>
    <path d="M0 0 4 17 8 12 12 18 15 16 11 10 17 9Z" fill="var(--ink)" stroke="var(--surface)" strokeWidth="1.3" strokeLinejoin="round"/>
  </g>
}
function Select({x=10,y=86,w=200,children,icon}){
  return <>
    <rect x={x} y={y} width={w} height="24" rx="5" fill="var(--accent-soft)" stroke="var(--accent-outline)"/>
    {icon&&<g color="var(--accent-ink)"><Mark x={x+8} y={y+4} name={icon}/></g>}
    <Text x={x+(icon?30:8)} y={y+16} accent>{children}</Text>
    <Point x={x+w-16} y={y+15}/>
  </>
}
function Shot({title,icon,children}){
  return <svg className="guide-shot" viewBox="0 0 220 122" aria-hidden="true">
    <rect width="220" height="122" rx="9" fill="var(--surface)"/>
    <path d="M0 30h220" stroke="var(--border)"/>
    <g color="var(--accent-ink)"><Mark x={12} y={7} name={icon}/></g>
    <Text x={34} y={20} accent>{title}</Text>
    <Mark name="more" x={191} y={7}/>
    {children}
  </svg>
}
function Row({y=39,icon,children}){
  return <><Mark name={icon} x={18} y={y+4}/><Text x={41} y={y+16}>{children}</Text></>
}
function Menu({title,icon,rows,active=0}){
  return <Shot title={title} icon={icon}>{rows.map(([mark,name],i)=>{
    const Item=i===active?Select:Row
    return <Item key={name} y={36+i*26} icon={mark}>{name}</Item>
  })}</Shot>
}
function MapView({title='白板结构',group=false}){
  return <Shot title={title} icon="board">
    {group&&<rect x="8" y="37" width="203" height="78" rx="8" fill="var(--accent-soft)" stroke="var(--accent-outline)" strokeDasharray="4 3"/>}
    <path d="M92 76C118 76 104 58 130 58M92 76C118 76 104 94 130 94" stroke="var(--accent-ink)" fill="none" strokeWidth="1.6"/>
    {[['实验',21,63],['假设',130,45],['验证',130,81]].map(([text,x,y],i)=><g key={text}>
      <rect x={x} y={y} width="71" height="26" rx="6" fill={i?'var(--surface)':'var(--map-tint)'} stroke={i?'var(--border-strong)':'var(--map-line)'}/>
      <Text x={x+35.5} y={y+17} center>{text}</Text>
    </g>)}
  </Shot>
}
function Insert({name}){
  return <Menu title="插入" icon="plus" rows={[
    ['codeBlock','代码块'], ['picture','图片'], name==='白板'?['board',name]:['table','表格']
  ]} active={name==='代码块'?0:name==='图片'?1:2}/>
}
function Pages({id,bindings}){
  switch(id){
    case 'tools':return <>
      <Menu title="顶部 · 更多工具" icon="more" rows={[['plus','新建项目'],['open','打开项目'],['panel','左右分屏']]} active={2}/>
      <Shot title="设置 · 写作外观" icon="sliders">
        <Text y={55} large>精简工具栏</Text>
        <rect x="161" y="39" width="39" height="21" rx="11" fill="var(--accent)"/>
        <circle cx="189" cy="49.5" r="8" fill="var(--surface)"/><Point x={189} y={54}/>
        <Text y={84} muted>开启后只显示常用工具。</Text>
      </Shot>
    </>
    case 'phone':return <>
      <Menu title="文件树 · 新建" icon="plus" rows={[['note','Markdown 文件'],['board','白板文件'],['picture','手机收件箱']]} active={2}/>
      <Shot title="手机收件箱" icon="picture">
        <Text y={48} muted>允许手机</Text>
        <Row y={52} icon="picture">仅发送照片到收件箱</Row>
        <Select y={83} icon="clock">开启接收 · 30 分钟</Select>
      </Shot>
    </>
    case 'project':return <>
      <Menu title="文件树 · 新建" icon="plus" rows={[['folder','文件夹'],['note','Markdown 文件'],['board','白板文件']]} active={1}/>
      <Shot title="项目文件" icon="fileTree">
        <Row icon="folder">实验笔记</Row>
        <Select x={30} w={179} y={69} icon="note">第一次观察.md</Select>
      </Shot>
    </>
    case 'modes':return <>
      <Menu title="更多文档选项" icon="more" rows={[['note','实时编辑'],['code','源码'],['typewriter','增强']]} active={1}/>
      <Shot title="源码与排版" icon="code">
        <Text y={53} muted>## 观察记录</Text>
        <Text y={72} muted>- 第一组实验</Text>
        <path d="M10 79H210" stroke="var(--border)"/>
        <Text y={96} large>观察记录</Text>
        <Text y={113}>•  第一组实验</Text>
      </Shot>
    </>
    case 'cards':return <>
      <Menu title="画布浮动工具栏" icon="board" rows={[['cardPlus','卡片'],['link','连线'],['more','更多画布工具']]} active={1}/>
      <MapView title="连接后绘制分组框" group/>
    </>
    case 'ai':return <>
      <Shot title="设置" icon="sliders">
        <Select icon="chat" y={39}>AI 模型</Select>
        <Row y={76} icon="help">使用指南</Row>
      </Shot>
      <Shot title="获取模型" icon="chat">
        <Text y={52}>模型 ID</Text><Text x={80} y={52} muted>★ 常用模型</Text>
        <Text y={72}>测试连接</Text><Text x={96} y={72} muted>成功</Text>
        <Select y={83} icon="save">保存设置</Select>
      </Shot>
    </>
    case 'ai-draw':return <>
      <Shot title="电路逻辑图" icon="logicGate">
        <path d="M28 59H52V68H75M28 95H52V83H75M127 76H154" fill="none" stroke="var(--muted)" strokeWidth="1.5"/>
        <Text x={14} y={63}>A</Text><Text x={14} y={99}>B</Text>
        <rect x="75" y="61" width="52" height="30" rx="7" fill="var(--accent-soft)" stroke="var(--accent-outline)"/>
        <Text x={88} y={80} accent>XOR</Text><Text x={158} y={80}>S</Text>
        <circle cx="193" cy="52" r="15" fill="#5266cf"/>
        <text x="193" y="56" fontSize="12" fontWeight="700" textAnchor="middle" fill="white">AI</text>
        <Point x={193} y={62}/>
      </Shot>
      <Shot title="AI 绘图" icon="chat">
        <Text y={53}>画一个半加器，标注输出公式</Text>
        <Text y={74} muted>新增 6 个节点、6 条连线</Text>
        <Select y={83} icon="check">添加到本图</Select>
      </Shot>
    </>
    case 'split':return <>
      <Shot title="文件树" icon="fileTree">
        <Row icon="note">参考资料.pdf</Row>
        <Select icon="note" y={67}>笔记.md</Select>
        <Text y={108} muted>按住 Shift 点第二个文件</Text>
      </Shot>
      <Shot title="左右分屏" icon="panel">
        <rect x="25" y="43" width="58" height="66" rx="5" fill="var(--guide-paper)" stroke="var(--guide-rule)"/>
        <Text x={42} y={63} accent>PDF</Text>
        <path d="M35 74h38m-38 10h38m-38 10h26" stroke="var(--border-strong)" strokeWidth="3" strokeLinecap="round"/>
        <path d="M105 30V122" stroke="var(--border-strong)" strokeWidth="2"/>
        <Text x={119} y={56} accent>笔记.md</Text>
        <path d="M120 70h80m-80 13h72m-72 13h58" stroke="var(--border-strong)" strokeWidth="3" strokeLinecap="round"/>
        <circle cx="105" cy="76" r="8" fill="var(--accent-soft)"/><Point x={104} y={76}/>
      </Shot>
    </>
    case 'markdown':return <>
      <Insert name="代码块"/>
      <Shot title="实时编辑" icon="codeBlock">
        <Text y={51}>•  读完第一节</Text>
        <rect x="14" y="60" width="11" height="11" rx="2" fill="none" stroke="var(--accent-ink)"/>
        <Text x={31} y={70}>复现实验</Text>
        <rect x="10" y="80" width="200" height="29" rx="5" fill="var(--surface-soft)"/>
        <Text x={20} y={99} accent>print(42)</Text><Text x={158} y={99} muted>Python</Text>
      </Shot>
    </>
    case 'callouts':return <>
      <Menu title="插入" icon="plus" rows={[['callout','批注连线'],['codeBlock','代码块'],['picture','图片']]}/>
      <Shot title="批注框" icon="callout">
        <Text x={17} y={49} accent>异或门</Text><Text x={65} y={49}>负责求和</Text>
        <path d="M16 54q2-3 4 0t4 0t4 0t4 0t4 0t4 0t4 0t4 0t4 0t4 0 M36 59v5q0 5 5 5h88q5 0 5 5v6m-4-4 4 4 4-4" fill="none" stroke="var(--accent-ink)" strokeWidth="1.5"/>
        <rect x="75" y="83" width="126" height="29" rx="5" fill="var(--accent-soft)" stroke="var(--accent-ink)"/>
        <Text x={138} y={102} center accent>S = A ⊕ B</Text>
      </Shot>
    </>
    case 'images':return <>
      <Insert name="图片"/>
      <Shot title="移动时一起保留" icon="folder">
        <Row icon="note" y={35}>笔记.md</Row>
        <Row icon="folder" y={60}>assets</Row>
        <path d="M25 84v15h13" fill="none" stroke="var(--border-strong)"/>
        <Mark name="picture" x={43} y={91}/><Text x={66} y={104}>实验照片.jpg</Text>
      </Shot>
    </>
    case 'tables':return <>
      <Shot title="表格 · 正文单元格" icon="table">
        <rect x="12" y="44" width="193" height="27" rx="3" fill="var(--surface-soft)"/>
        <path d="M12 44H205V99H12ZM12 71H205M91 44V99" fill="none" stroke="var(--border-strong)"/>
        <Text x={26} y={62} muted>日期</Text><Text x={103} y={62} muted>内容</Text>
        <Text x={26} y={89}>周一</Text><Text x={103} y={89}>观察样本</Text>
        <rect x="176" y="76" width="23" height="18" rx="5" fill="var(--accent-soft)"/>
        <Mark name="more" x={180} y={77}/><Point x={190} y={88}/>
      </Shot>
      <Menu title="单元格菜单" icon="more" rows={[['note','转换为 Markdown 文档'],['open','导入 Markdown 文件']]}/>
    </>
    case 'selection':return <>
      <Shot title="查找与替换" icon="search">
        <rect x="12" y="41" width="195" height="24" rx="5" fill="var(--surface-soft)" stroke="var(--border)"/>
        <Text x={22} y={57}>原始数据</Text><Text x={171} y={57} muted>1/2</Text>
        <Text y={91} muted>替换为</Text>
        <Text x={73} y={91} accent>实验数据</Text>
      </Shot>
      <Shot title="逐处核对" icon="check">
        {[58,92].map((y,i)=><g key={y}>
          <rect x="13" y={y-16} width="58" height="22" rx="5" fill="var(--accent-soft)"/>
          <Text x={18} y={y} accent>原始数据</Text><Text x={76} y={y}>{i?'需要再次验证':'已收集完毕'}</Text>
        </g>)}
      </Shot>
    </>
    case 'appearance':return <>
      <Shot title="写作外观" icon="pen">
        <Text y={52}>纸张</Text><Select x={88} y={36} w={120}>米白</Select>
        <Text y={78}>正文字体</Text><Text x={97} y={78}>宋体</Text>
        <Text y={103}>正文字号</Text><path d="M96 98h95" stroke="var(--border-strong)" strokeWidth="3"/>
        <circle cx="138" cy="98" r="6" fill="var(--accent)"/>
      </Shot>
      <Shot title="效果示意" icon="note">
        <rect x="12" y="39" width="196" height="72" rx="5" fill="#faf6eb" stroke="#e8d9b8"/>
        <g fill="#423928" fontFamily="Songti SC,STSong,serif"><text x="27" y="68" fontSize="17">{t('观察记录','Observations')}</text>
          <text x="27" y="91" fontSize="14">{t('写下今天的新发现。','What did I find today?')}</text></g>
      </Shot>
    </>
    case 'navigate':return <>
      <Shot title="画布 · 缩放工具" icon="minimap">
        <path d="M25 50H98V67H145" stroke="var(--border-strong)" fill="none"/>
        <rect x="16" y="43" width="33" height="17" rx="3" fill="var(--map-tint)" stroke="var(--map-line)"/>
        <rect x="145" y="59" width="32" height="16" rx="3" fill="var(--accent-soft)" stroke="var(--accent-outline)"/>
        <Mark x={42} y={87} name="minus"/><Text x={70} y={99}>80%</Text><Mark x={111} y={87} name="plus"/>
        <rect x="167" y="80" width="32" height="27" rx="7" fill="var(--accent-soft)"/>
        <Mark x={175} y={85} name="fit"/><Point x={185} y={94}/>
      </Shot>
      <MapView title="适应视图 · 找回全局"/>
    </>
    case 'logic':return <>
      <Menu title="插入 · 逻辑图" icon="plus" rows={[['logicGate','电路图'],['board','白板']]} active={0}/>
      <Shot title="电路图 · 半加器" icon="routeElbow">
        <path d="M110 45H61V67M110 45H159V67M110 106H61V86M110 106H159V86M41 76H26M179 76H194"
          fill="none" stroke="var(--muted)" strokeWidth="1.6"/>
        {[['A',110,45],['B',110,106]].map(([letter,cx,cy])=><g key={letter}>
          <circle cx={cx} cy={cy} r="10" fill="var(--surface)" stroke="#5285c4"/>
          <Text x={cx-4} y={cy+4}>{letter}</Text>
        </g>)}
        {[['XOR',41],['AND',139]].map(([name,x])=><g key={name}>
          <rect x={x} y="66" width="40" height="20" rx="6" fill="var(--surface)" stroke="#9171c5"/>
          <Text x={x+7} y={80}>{name}</Text>
        </g>)}
        <Text x={13} y={80}>S</Text><Text x={199} y={80}>C</Text>
      </Shot>
    </>
    case 'embed':return <><Insert name="白板"/><MapView title="笔记里的白板"/></>
    case 'save':return <>
      <Shot title="更多文档选项" icon="more"><Select icon="clock" y={54}>本机版本与副本</Select></Shot>
      <Shot title="预览历史内容" icon="clock">
        <Text y={54} accent>今天 10:35</Text><Text y={73} muted>实验记录 · 第一稿</Text>
        <Select y={83} icon="copy">另存为副本</Select>
      </Shot>
    </>
    case 'shortcuts':return <>
      <Shot title="快捷键" icon="typewriter">
        <Row icon="search" y={35}>打开设置</Row>
        <Text y={87}>打开设置</Text>
        <Select x={89} y={71} w={119}>{keyLabel(bindings.settings)||'未设置'}</Select>
      </Shot>
      <Shot title="按下新组合" icon="typewriter">
        {['⌘','⇧','K'].map((k,i)=><g key={k} transform={`translate(${43+i*47} 46)`}>
          <rect width="36" height="30" rx="7" fill="var(--surface-soft)" stroke="var(--border-strong)"/>
          <text x="18" y="21" fontSize="16" textAnchor="middle" fill="var(--body-ink)">{k}</text>
        </g>)}
        <Text x={38} y={101} muted>按键示例 · Esc 取消录入</Text>
      </Shot>
    </>
  }
}

export default function GuidePicture({topic,bindings}){
  useLanguage()
  return <figure className="guide-picture" role="img" aria-label={topic.figure}>
    <Pages id={topic.id} bindings={bindings}/>
  </figure>
}
