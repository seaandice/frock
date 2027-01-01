import {t,useLanguage,language} from './i18n.js'
import {useEffect,useRef,useState} from 'react'
import {requestWorkspace} from './workspaceBridge'
import Icon from './Icons'
import './PhotoInbox.css'

const time=value=>new Date(value).toLocaleString(language(),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
const clock=value=>new Date(value).toLocaleTimeString(language(),{hour:'2-digit',minute:'2-digit',hour12:false})
const glyph=<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
  <rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4M12 7v7m-3-3 3 3 3-3"/>
</svg>

function OpenOnPhone({desktop}) {
  const [result,show]=useState({})
  async function launch(event){
    if(!event.isTrusted||result.busy)return
    show({busy:true})
    try{
      const {message}=await requestWorkspace(desktop,'androidCapture')
      show({message})
    }catch(error){show({error:error.message})}
  }
  return <div className="inbox-launch">
    <button type="button" onClick={launch} disabled={result.busy}>
      {result.busy?t('正在连接手机…','Connecting to phone…'):t('在手机上打开 frock 拍照','Open frock Camera on phone')}
    </button>
    {result.error?<p role="alert">{result.error}</p>:<p role="status">{result.message||t('可选 · 需已授权的安卓调试连接。','Optional. Requires an authorized Android debugging connection.')}</p>}
  </div>
}

export default function PhotoInbox({desktop,root,notice,close}){
  useLanguage()
  const [state,set]=useState({}),[selected,choose]=useState([]),[archived,tab]=useState(false)
  const [mode,access]=useState('photos')
  const [address,pick]=useState(''),[loading,wait]=useState(false),[error,say]=useState('')
  const [confirm,ask]=useState(''),[showLink,reveal]=useState(false),[masked,mask]=useState(false)
  const ref=useRef(null), version=useRef(''), pending=useRef(false)
  const pair=state.until?state.pair:null
  const list=(state.photos||[]).filter(x=>x.archived===archived)
  const host=state.addresses?.includes(address)?address:state.addresses?.[0]
  const ids=selected.filter(id=>list.some(x=>x.id===id))
  const dialog=useRef(null),sequence=useRef(0)
  const [image,preview]=useState(null),[message,report]=useState('')
  const current=image && ids.includes(image.id)?image:null
  useEffect(()=>{
    const el=dialog.current
    el.showModal()
    return ()=>el.close()
  },[])
  useEffect(()=>{
    let cancelled=false, timer
    const run=async(op,more={})=>{
      if(pending.current)return
      const watch=op==='watch'
      const token=++sequence.current
      if(!watch){pending.current=true;wait(true);say('');ask('');report('')}
      try{
        const res=await requestWorkspace(desktop,'workspacePhotoInbox',{root,op,...more})
        if(cancelled||token!==sequence.current)return
        if(op==='load'){
          if(!res.pages?.[0]?.image)throw Error(t('无法读取照片，请刷新重试。','Cannot read the photo. Refresh and try again.'))
          preview({id:more.ids[0],src:res.pages[0].image})
          return
        }
        if(op==='export'){
          if(res.saved)report(t('照片已保存','Photo saved'))
          return
        }
        version.current=res.version
        set(prev=>({...prev,...res,...(!res.until?{pair:null}:{})}))
        notice(res.until)
        if(['archive','restore','delete'].includes(op)){choose([]);preview(null)}
        if(['start','stop','revoke'].includes(op)){reveal(false);mask(false)}
      }catch(e){if(!cancelled&&sequence.current===token)say(e.message)}
      finally{if(!watch){pending.current=false;if(!cancelled)wait(false)}}
    }
    ref.current=run
    run('list')
    timer=setInterval(()=>{if(!cancelled&&!document.hidden)run('watch',{version:version.current})},2800)
    return ()=>{cancelled=true;clearInterval(timer)}
  },[desktop,root,notice])
  function toggle(id){
    choose(ids.includes(id)?ids.filter(i=>i!==id):[...ids,id])
    ask('');report('');preview(null)
  }
  const act=op=>ref.current(op,{ids,address:host,mode})
  const verb=archived?t('恢复到收件箱','Move to inbox'):t('归档','Archive')
  const reason=ids.length>1?t('已选 ','Selected ')+ids.length+t(' 张，可批量归档或删除。',' photos. Archive or delete them together.'):t('选择一张照片查看大图或另存为 JPEG。','Select one photo to preview it or save it as JPEG.')
  return <dialog className="photo-inbox" aria-label={t('手机收件箱','Phone inbox')} ref={dialog}
    onCancel={event=>{event.preventDefault();if(current)preview(null);else if(confirm)ask('');else if(!loading)close()}}>
    <header className="inbox-top"><strong>{t('手机收件箱','Phone inbox')}</strong>
      <button type="button" aria-label={t('关闭收件箱','Close inbox')} disabled={loading} onClick={close}><Icon name="close" size={16}/></button>
    </header>
    <div className="inbox-layout">
    <aside className="inbox-pair">
      <div className="inbox-row">{glyph}<h3>{t('连接手机','Connect phone')}</h3></div>
      <p>{t('手机与 Mac 连接同一 Wi-Fi，在安卓「frock 拍照」中扫码配对。','Connect both devices to the same Wi-Fi. Scan the code in frock Camera on Android.')}</p>
      {window.frockAndroidControl&&<OpenOnPhone desktop={desktop}/>}
      {pair?<><strong className="inbox-on">{t('正在接收 ·','Receiving ·')} {clock(state.until)} {t('自动停止','Auto-stop')}</strong>
        {pair.mode&&<p className="inbox-project">{t('已共享「','Shared “')}{pair.project}{t('」','”')} · {pair.mode==='browse'?t('可浏览和新建笔记','Browse and create notes'):t('仅可选目录并新建','Choose a folder and create notes only')}{t('。每次开启都需重新扫码。','. Scan again each time you start sharing.')}</p>}
        {!masked?<><img src={pair.qr} alt={t('手机配对二维码','Pairing QR code')} className="inbox-qr"/>
          <p>{t('仅向自己的设备展示。扫码后可隐藏配对码。','Show only to your devices. You can hide the code once paired.')}</p>
          {showLink?<textarea aria-label={t('配对链接','Pairing link')} readOnly value={pair.link} onFocus={e=>e.target.select()}/>:
            <button className="inbox-link" onClick={()=>reveal(true)}>{t('无法扫码？显示配对链接','Can’t scan? Show pairing link')}</button>}</>:<p>{t('本次配对仍有效。','Pairing is still active.')}</p>}
        <button onClick={()=>mask(!masked)}>{masked?t('显示配对码','Show pairing code'):t('隐藏配对码','Hide pairing code')}</button>
        <button disabled={loading} onClick={()=>act('stop')}>{t('停止接收','Stop receiving')}</button>
      </>:<>
        <label>{t('本机局域网地址','Local network address')}
          <select value={host||''} onChange={e=>pick(e.target.value)} disabled={!host}>
            {host?state.addresses.map(a=><option key={a}>{a}</option>):<option>{t('未连接到局域网','No local network')}</option>}
          </select>
        </label>
        <label>{t('允许手机','Phone access')}
          <select value={mode} aria-label={t('手机项目权限','Phone project permissions')} onChange={e=>access(e.target.value)} disabled={loading}>
            <option value="photos">{t('仅发送照片到收件箱','Send photos to inbox only')}</option>
            <option value="write">{t('选择文件夹并新建笔记','Choose folder and create notes')}</option>
            <option value="browse">{t('浏览和新建笔记','Browse and create notes')}</option>
          </select>
        </label>
        {mode!=='photos'&&<p className="inbox-project">{t('本次共享「','Sharing folders in “')}{root.split('/').at(-1)}{t('」内的文件夹','”')}{mode==='browse'?t('和已保存的 .md、.canvas 内容',' and saved .md and .canvas files'):''}{t('。手机可新建笔记和原图，不可改写已有文件。每次开启请重新扫码。','. The phone can create notes and save originals. Existing files are protected. Scan again each time.')}</p>}
        <button disabled={loading||!host} className="inbox-go" onClick={()=>act('start')}>{t('开启接收 · 30 分钟','Start receiving · 30 min')}</button>
        <p>{t('允许本地网络访问。若连接失败，请检查两端的 Wi-Fi、Mac 防火墙或点刷新。','Allow local network access. If pairing fails, check Wi-Fi on both devices and your Mac firewall, or refresh.')}</p>
      </>}
      <p>{t('「只发照片」进入共用队列，手机新建的笔记直接出现在所选目录。收起面板仍可接收，切换项目或关窗即停止。','Photos go to the inbox. New notes appear in the selected folder. Receiving continues with the panel collapsed and stops when you change projects or close the window.')}</p>
      <button className="inbox-link" disabled={loading} onClick={()=>ask('revoke')}>{t('解除所有配对','Unpair all devices')}</button>
    </aside>
    <div className="inbox-work">
      <header className="inbox-row">
        <div className="inbox-mode">{[false,true].map(a=><button key={String(a)} aria-pressed={archived===a} onClick={()=>{tab(a);choose([]);ask('');preview(null);report('')}}>
          {a?t('已归档','Archived'):t('已接收','Received')} · {(a?state.archived:state.pending)||0}</button>)}</div>
        <button onClick={()=>act('list')} disabled={loading}>{t('刷新','Refresh')}</button>
      </header>
      {error&&<p role="alert">{error}</p>}
      {current?<div className="inbox-preview">
        <button onClick={()=>preview(null)}>{t('返回照片','Back to photos')}</button>
        <img src={current.src} alt={t('已接收的照片','Received photos')}/>
      </div>:list.length?<div className="inbox-photos">{list.map(p=>{
        const order=ids.indexOf(p.id)
        return <button key={p.id} className="inbox-card" aria-pressed={order>=0}
          disabled={loading||(order<0&&ids.length>=12)} onClick={()=>toggle(p.id)}>
          <img alt={t('手机照片','Phone photos')} src={p.thumb} loading="lazy"/><span>{time(p.received)}</span>
          <b>{order>=0?order+1:''}</b></button>
      })}</div>:<div className="inbox-center">
        <div className="inbox-art"><Icon name="picture" size={38}/></div>
        <h2>{loading?t('正在读取…','Loading…'):archived?t('还没有归档照片','No archived photos'):t('等待手机发来照片','Waiting for photos')}</h2>
        <p>{t('收到的照片会保存在这台 Mac 上。可以查看、另存或归档。','Photos are saved on this Mac. View, save a copy, or archive them here.')}</p>
      </div>}
      {confirm?<footer className="inbox-row">
        <span>{confirm==='delete'?t('从电脑收件箱永久删除选中的 ','Permanently delete ')+ids.length+t(' 张照片？',' selected photos from this Mac’s inbox?'):t('断开所有已配对手机，停止接收？','Disconnect all paired phones and stop receiving?')}</span>
        <button onClick={()=>ask('')}>{t('取消','Cancel')}</button><button className="inbox-remove" onClick={()=>act(confirm)}>{t('确认','Confirm')}</button>
      </footer>:<footer><p role="status">{message||reason}</p><div className="inbox-row">
        <button className="inbox-remove" disabled={!ids.length||loading} onClick={()=>ask('delete')}>{t('删除','Delete')}</button>
        <button disabled={!ids.length||loading} onClick={()=>act(archived?'restore':'archive')}>{verb}</button>
        {!current&&<button disabled={ids.length!==1||loading} onClick={()=>act('load')}>{t('查看照片','View photo')}</button>}
        <button disabled={ids.length!==1||loading} className="inbox-go" onClick={()=>act('export')}>{t('另存照片…','Save photo as…')}</button>
      </div></footer>}
    </div>
  </div>
  </dialog>
}
