import {t,useLanguage} from './i18n.js'
import {useEffect,useRef,useState} from 'react'
import {loadSettings, nativeModels, normalizeSettings, providerPresets, saveSettings, updateModel, voiceChoices} from './ai/settings'
import './ModelSettings.css'

const unique=values=>[...new Set(values.filter(Boolean))]
const profileID=p=>p.provider+' '+p.baseUrl
const catalog=p=>unique([...p.favorites,...p.models])
function openSettings() { window.dispatchEvent(new Event('frock-model-settings')) }

export function ModelPicker({onManage=openSettings,disabled=false}) {
  useLanguage()
  const [active,setActive]=useState(loadSettings)
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{
    const refresh=()=>setActive(loadSettings())
    window.addEventListener('frock-ai-settings',refresh)
    return ()=>window.removeEventListener('frock-ai-settings',refresh)
  },[])
  async function switchTo(model){
    if(!model)return onManage()
    setPending(true)
    setError('')
    try {await saveSettings({...active,model})}
    catch(err){ setError(err.message) }
    finally { setPending(false) }
  }
  return <div className="model-picker">
    <select aria-label={t('切换 AI 模型','Switch AI model')} title={active.baseUrl+' · '+active.model} value={active.model} disabled={pending||disabled}
      onChange={e=>switchTo(e.target.value)}>
      {unique([...catalog(active),active.model]).map(id=><option key={id} value={id}>{active.favorites.includes(id)?'★ ':''}{id}</option>)}
      <option value="">{t('管理模型…','Manage models…')}</option>
    </select>
    {error&&<small role="alert">{error}</small>}
  </div>
}

export default function ModelSettings({inline=false,done,cancel}){
  useLanguage()
  const [draft,set]=useState(loadSettings)
  const [filter,query]=useState('')
  const [busy,wait]=useState('')
  const [status,say]=useState('')
  const [error,warn]=useState('')
  const request=useRef(null)
  useEffect(()=>()=>request.current?.abort(),[])
  const {provider,baseUrl,apiKey,model,favorites,services,clearKey,hasKey}=draft
  const service=services.find(p=>profileID(p)===profileID(draft))
  const list=catalog(draft).filter(id=>id.toLowerCase().includes(filter.trim().toLowerCase()))
  function update(patch){
    say('');warn('')
    set({...draft,...patch})
  }
  function changeService(profile){
    query('')
    update({...normalizeSettings(profile),services,apiKey:'',clearKey:false})
  }
  function changeURL(value){
    const match=services.find(p=>p.baseUrl===value&&p.provider===provider)
    if(match)changeService(match)
    else {
      query('')
      update({baseUrl:value,hasKey:false,apiKey:'',clearKey:false,models:[],favorites:[]})
    }
  }
  function toggle(id){
    update({favorites:favorites.includes(id)?favorites.filter(f=>f!==id):[...favorites,id]})
  }
  async function run(action){
    if(busy)return
    const controller=new AbortController()
    request.current=controller
    wait(action);warn('');say('')
    try{
      if(!baseUrl.trim()||(!model.trim()&&action!=='aiModels'))throw Error(t('请填写服务地址并选择模型。','Enter a service URL and select a model.'))
      if(action==='save'){
        const value=await saveSettings({...draft,models:unique([...draft.models,model.trim()])})
        set(value);query('')
        say(t('已保存 · ','Saved · ')+value.model)
        done?.(value)
      }else{
        const result=await updateModel(action,draft,controller.signal)
        if(action==='aiModels'){
          set({...draft,models:result.models})
          query('')
          say(t('已获取 ','Found ')+result.models.length+t(' 个模型，请选择后保存。',' models. Select one and save.'))
        }else say(t('连接成功 · ','Connected · ')+model)
      }
    }catch(err){if(!controller.signal.aborted)warn(err.message)}
    finally{request.current=null;wait('')}
  }
  const field=(key,label,placeholder)=><input aria-label={label} placeholder={placeholder} spellCheck={false} value={draft[key]} onChange={e=>update({[key]:e.target.value})}/>
  return <div className="model-editor" data-inline={inline} onKeyDown={e=>e.stopPropagation()}>
    <fieldset disabled={!!busy} className="model-body">
      {inline&&<h3>{t('AI 模型','AI Models')}</h3>}
      {nativeModels&&<label className="model-row"><b>{t('服务','Provider')}</b>
        <select aria-label={t('选择服务','Choose provider')} value={service?profileID(service):''} onChange={e=>changeService(services.find(p=>profileID(p)===e.target.value) || {provider:'openai',baseUrl:'',model:''})}>
          {services.map(p=><option key={profileID(p)} value={profileID(p)}>{p.baseUrl.replace(/^https?:\/\//,'')} · {p.provider==='openai'?t('OpenAI 兼容','OpenAI compatible'):p.provider}</option>)}
          <option value="">{t('＋ 自定义服务','＋ Custom provider')}</option>
        </select>
      </label>}
      <details open={!service} className="model-service">
        <summary>{service?t('接口与密钥','API & key'):t('配置服务','Configure provider')}{nativeModels&&hasKey&&!clearKey&&<span>{t('钥匙串已保存','Saved in Keychain')}</span>}</summary>
        <label className="model-row"><b>{t('接口类型','API type')}</b><select value={provider} onChange={e=>{
          const p=providerPresets.find(p=>p.id===e.target.value)
          changeService(services.find(saved=>saved.provider===p.id&&saved.baseUrl===p.baseUrl) || {...p,provider:p.id})
        }}>{providerPresets.map(p=><option key={p.id} value={p.id}>{p.id==='openai'?t('OpenAI 兼容','OpenAI compatible'):p.label}</option>)}</select></label>
        <label className="model-row"><b>{t('地址','Base URL')}</b><input type="url" spellCheck={false} value={baseUrl} placeholder="https://…/v1" onChange={e=>changeURL(e.target.value)}/></label>
        <label className="model-row"><b>{t('密钥','API key')}</b><input type="password" autoComplete="off" value={apiKey} placeholder={hasKey&&!clearKey?t('留空沿用已保存密钥','Leave blank to use the saved key'):t('输入 API 密钥，本地模型可留空','Enter API key (optional for local models)')} onChange={e=>update({apiKey:e.target.value,clearKey:false})}/></label>
        {nativeModels&&hasKey&&<label className="model-clear"><input type="checkbox" checked={clearKey} onChange={e=>update({clearKey:e.target.checked,apiKey:''})}/>{t('保存时移除此服务的密钥','Delete this provider’s key on save')}</label>}
        <small>{nativeModels?t('密钥仅存于 Mac 钥匙串，按接口类型和地址分别保存。更改地址会清空手填密钥。','Keys are stored only in Mac Keychain, by API type and URL. Changing the URL clears the key field.'):t('密钥将保存在本机配置中。更改地址后请重新输入。','The key will be saved locally. Reenter it after changing the URL.')}</small>
      </details>
      <div className="model-row">
        <b>{t('模型 ID','Model ID')}</b>{field('model',t('模型 ID','Model ID'),t('选择或手动输入模型 ID','Select or enter a model ID'))}
        {nativeModels&&<button type="button" disabled={!baseUrl.trim()} onClick={()=>run('aiModels')}>{busy==='aiModels'?t('获取中…','Fetching…'):t('获取模型','Get models')}</button>}
      </div>
      {nativeModels&&<>
        <div className="model-search">
          <input type="search" aria-label={t('搜索模型','Search models')} placeholder={t('搜索模型','Search models')} value={filter} onChange={e=>query(e.target.value)}/>
          <small>{list.length} {t('个模型 · 星标置顶',' models · Stars first')}</small>
        </div>
        <div className="model-list">
          {list.map(id=><div key={id} data-active={id===model}>
            <button type="button" aria-pressed={id===model} title={id} onClick={()=>update({model:id})}>{id}</button>
            <button type="button" aria-label={(favorites.includes(id)?t('取消收藏 ','Unstar '):t('收藏 ','Star '))+id} aria-pressed={favorites.includes(id)} onClick={()=>toggle(id)}>{favorites.includes(id)?'★':'☆'}</button>
          </div>)}
          {!list.length&&<small>{filter?t('没有匹配的模型。可在上方手填 ID。','No matches. Enter a model ID above.'):t('点击「获取模型」查看服务提供的模型。','Choose “Get models” to see available models.')}</small>}
        </div>
      </>}
      <details><summary>{t('语音输入与转写','Voice input & transcription')}</summary>
        <label className="model-row"><b>{t('输入方式','Input method')}</b><select value={draft.voice} onChange={e=>update({voice:e.target.value})}>{voiceChoices.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        <label className="model-row"><b>{t('转写地址','Transcription URL')}</b>{field('transcribeBaseUrl',t('转写地址','Transcription URL'),t('留空使用当前服务','Leave blank to use current provider'))}</label>
        <label className="model-row"><b>{t('转写模型','Transcription model')}</b>{field('transcribeModel',t('转写模型','Transcription model'),t('例如 whisper-1','e.g. whisper-1'))}</label>
        {nativeModels&&<small>{t('如使用其他转写地址，请先将其作为独立的 OpenAI 兼容服务保存。','To use a different transcription URL, save it first as a separate OpenAI-compatible provider.')}</small>}
      </details>
    </fieldset>
    <div className="model-bar">
      <small role={error?'alert':'status'}>{error||status}</small>
      <div>
        <button type="button" onClick={cancel}>{inline?t('返回','Back'):t('关闭','Close')}</button>
        {nativeModels&&<button type="button" disabled={!!busy} title={t('只发送一条简短的测试请求，不包含笔记','Sends a short test request without your notes')} onClick={()=>run('aiTest')}>{busy==='aiTest'?t('测试中…','Testing…'):t('测试连接','Test connection')}</button>}
        <button type="button" className="model-save" disabled={!!busy} onClick={()=>run('save')}>{busy==='save'?t('保存中…','Saving…'):t('保存设置','Save settings')}</button>
      </div>
    </div>
  </div>
}
