import {t,useLanguage} from './i18n.js'
import { useEffect, useRef, useState } from 'react'
import App from './App.jsx'
import './AccountApp.css'

async function request(path, method = 'GET', body) {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Frock-Request': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status })
  return result
}

function Login({ onLogin }) {
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const account = await request(register ? 'register' : 'login', 'POST', Object.fromEntries(data))
      onLogin(account)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <main className="account-screen">
    <section className="account-panel">
      <h1>{t("frock 白板", "frock Board")}</h1>
      <h2>{register ? t("注册账号", "Create account") : t("登录", "Sign in")}</h2>
      <form onSubmit={submit}>
        <label>{t("账号", "Account")}<input name="username" autoComplete="username" minLength={3} maxLength={32} required /></label>
        <label>{t("密码", "Password")}<input key={register} type="password" name="password" maxLength={128}
          minLength={register ? 12 : undefined} autoComplete={register ? 'new-password' : 'current-password'} required />
        </label>
        {register && <small>{t("账号使用英文字母、数字或 ._-，密码至少 12 位。", "Use letters, numbers or ._- for the account name and at least 12 characters for the password.")}</small>}
        <button disabled={busy}>{busy ? t("提交中…", "Submitting…") : register ? t("注册并登录", "Create account and sign in") : t("登录", "Sign in")}</button>
      </form>
      <button className="account-secondary" disabled={busy} onClick={() => { setRegister(!register); setError('') }}>
        {register ? t("已有账号，去登录", "Already have an account? Sign in") : t("创建账号", "Create account")}
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  </main>
}

function AdminPanel({ onClose }) {
  const [page, setPage] = useState(null)
  const [after, setAfter] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function load(cursor) {
    setBusy(true)
    setError('')
    try {
      setPage(await request(`admin/users?after=${cursor}`))
      setAfter(cursor)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function toggle(user) {
    setBusy(true)
    setError('')
    try {
      await request(`admin/users/${user.id}`, 'PUT', { active: !user.active })
      await load(after)
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }

  useEffect(() => {
    let live = true
    request('admin/users').then(
      result => { if (live) setPage(result) },
      failure => { if (live) setError(failure.message) },
    )
    return () => { live = false }
  }, [])

  return <aside className="account-admin" aria-label={t("用户管理", "Manage users")}>
    <header><h2>{t("用户管理", "Manage users")}</h2><button onClick={onClose}>{t("关闭", "Close")}</button></header>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p>{t("正在读取账号…", "Loading accounts…")}</p>}
    {page && <>
      <table><thead><tr><th>{t("账号", "Account")}</th><th>{t("角色", "Role")}</th><th>{t("状态", "Status")}</th><th>{t("操作", "Actions")}</th></tr></thead>
        <tbody>{page.users.map(user => <tr key={user.id}>
          <td>{user.username}</td><td>{user.role === 'admin' ? t("管理员", "Admin") : t("用户", "User")}</td>
          <td>{user.active ? t("正常", "Active") : t("已停用", "Disabled")}</td>
          <td>{user.role === 'user' && <button disabled={busy} onClick={() => toggle(user)}>
            {user.active ? t("停用", "Disable") : t("启用", "Enable")}
          </button>}</td>
        </tr>)}</tbody></table>
      {after > 0 && <button disabled={busy} onClick={() => load(0)}>{t("返回首页", "Home")}</button>}
      {page.more && <button disabled={busy} onClick={() => load(page.users.at(-1).id)}>{t("下一页", "Next page")}</button>}
    </>}
  </aside>
}

function sameBoard(a, b) {
  return a?.doc === b?.doc && a?.title === b?.title
}

function CloudWorkspace({ account, onLogout }) {
  const snapshot = useRef(null)
  const [initial, setInitial] = useState(null)
  const [revision, setRevision] = useState(0)
  const [cloudSaved, setCloudSaved] = useState(null)
  const [admin, setAdmin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [retry, setRetry] = useState(0)
  const saved = useRef(null)
  const [capture] = useState(() => board => {
    if (!snapshot.current) saved.current = board
    snapshot.current = board
  })

  useEffect(() => {
    let live = true
    request('board').then(
      result => {
        if (!live) return
        setInitial(result)
        setRevision(result.revision)
      },
      failure => { if (live) setStatus(failure.message) },
    )
    return () => { live = false }
  }, [retry])

  useEffect(() => {
    function warn(event) {
      if (snapshot.current && !sameBoard(snapshot.current, saved.current)) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  async function save() {
    const board = snapshot.current
    if (!board) return
    setBusy(true)
    setStatus(t("正在保存…", "Saving…"))
    try {
      const result = await request('board', 'PUT', { revision, board: { title: board.title, doc: board.doc } })
      saved.current = board
      setCloudSaved(board)
      setRevision(result.revision)
      setStatus(sameBoard(snapshot.current, board) ? t("已保存到云端", "Saved to cloud") : t("已保存，仍有新修改", "Saved with pending changes"))
    } catch (failure) {
      setStatus(failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    if (snapshot.current && !sameBoard(snapshot.current, saved.current) &&
        !window.confirm(t("当前白板有未保存到云端的内容。确定退出？", "This board has changes that have not synced to the cloud. Sign out anyway?"))) return
    setBusy(true)
    try {
      await request('logout', 'POST')
      onLogout()
    } catch (failure) {
      setStatus(failure.message)
      setBusy(false)
    }
  }

  return <main className="account-workspace">
    <header className="account-bar">
      <strong>{account.username}</strong>
      <button disabled={busy || !initial} onClick={save}>{t("保存到云端", "Save to cloud")}</button>
      {account.role === 'admin' && <button onClick={() => setAdmin(!admin)}>{t("用户管理", "Manage users")}</button>}
      <button disabled={busy} onClick={logout}>{t("退出登录", "Sign out")}</button>
      <span role="status">{status}</span>
    </header>
    {initial ? <App cloudBoard={initial.board} cloudSaved={cloudSaved} onSnapshot={capture} /> : <div className="account-loading">
      {status ? <button onClick={() => { setStatus(''); setRetry(retry + 1) }}>{t("重试读取白板", "Try loading again")}</button> : t("正在读取白板…", "Loading board…")}
    </div>}
    {admin && <AdminPanel onClose={() => setAdmin(false)} />}
  </main>
}

export default function AccountApp() {
  useLanguage()
  const [account, setAccount] = useState(undefined)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let live = true
    request('account').then(
      result => { if (live) setAccount(result) },
      failure => {
        if (!live) return
        if (failure.status === 401) setAccount(null)
        else setError(t("服务器暂时无法访问", "Server unavailable"))
      },
    )
    return () => { live = false }
  }, [retry])

  if (account === undefined) return <main className="account-screen">
    {error ? <div role="alert">{error} <button onClick={() => { setError(''); setRetry(retry + 1) }}>{t("重试", "Retry")}</button></div> : t("正在检查登录状态…", "Checking sign-in status…")}
  </main>
  return account
    ? <CloudWorkspace account={account} onLogout={() => setAccount(null)} />
    : <Login onLogin={setAccount} />
}
