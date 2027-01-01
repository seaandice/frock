// Derive the colour from the path so the same folder keeps its colour across windows.
const tones = ['#349bf3', '#27b5a2', '#9681ea', '#efaa40', '#5087ed', '#e47d85']
export function FolderMark({ root }) {
  let hash = 0
  for (const char of root) hash = (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0
  return <span className="folder-mark" style={{ '--folder-tone': tones[hash % tones.length] }} aria-hidden="true" />
}

// File types use a shared paper silhouette. The interior marks remain distinct in monochrome.
export default function FileIcon({kind,name='',open=false,size=18}){
  const type=name==='每周日历.md'?'calendar':/\.(csv|tsv)$/i.test(name)?'sheet':kind
  return <svg className={'file-glyph glyph-'+type} width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {type==='folder'?<>
      <path fill="currentColor" stroke="none" d="M1.7 5.9A2.4 2.4 0 0 1 4.1 3.5h5q1 0 1.8.87l1.5 1.5h7.5a2.4 2.4 0 0 1 2.4 2.4v9.6a2.4 2.4 0 0 1-2.4 2.4H4.1a2.4 2.4 0 0 1-2.4-2.4Z"/>
      <path d="M4 8h16.5" stroke="white" opacity=".75"/>
      <path fill="var(--folder-front)" stroke="var(--folder-front)" strokeWidth=".8"
        d={open?'M2.4 19 5 10.9q.3-1.2 1.8-1.2h14.8q1.6 0 1.25 1.45l-2 7.25q-.4 1.45-2 1.45H4q-1 0-1.6-.85Z':'M2.1 9h19.8v8.6q0 2.3-2.3 2.3H4.4q-2.3 0-2.3-2.3Z'}/>
    </>:type==='canvas'?<>
      <rect x="2.7" y="3.2" width="18.6" height="17.6" rx="4.2" fill="currentColor" opacity=".12"/>
      <rect x="3" y="4" width="7" height="9.5" rx="1.6"/><rect x="14" y="10" width="7" height="10" rx="1.6"/>
      <path d="M7 14v1.8a2 2 0 0 0 2 2h5m3-8V8a2 2 0 0 0-2-2h-5"/>
    </>:type==='calendar'?<>
      <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4m-8 7h.1m4 0h.1m4 0h.1M8 17.5h.1m4 0h.1"/>
    </>:type==='code'?<>
      <rect x="1.8" y="3.7" width="20.4" height="16.6" rx="4" fill="currentColor" opacity=".11" stroke="none"/>
      <path d="m7.5 8-4.3 4 4.3 4m9-8 4.3 4-4.3 4M14 6 10 18" strokeWidth="2"/>
    </>:<>
      <path d="M4.4 4a2 2 0 0 1 2-2H14l5.6 5.6V20a2 2 0 0 1-2 2H6.4a2 2 0 0 1-2-2Z" fill="var(--surface)"/>
      <path d="M13.7 2.35v4.1q0 1.45 1.45 1.45h4.1" fill="currentColor" fillOpacity=".16"/>
      {type==='markdown'?<path d="M8 17.2v-6l4 4.2 4-4.2v6" strokeWidth="1.9"/>:
        type==='pdf'?<path d="M8 15h8M8 18h5M8 12h5" strokeWidth="1.9"/>:
        type==='sheet'?<path d="M8 11h8v7H8zm0 3.5h8m-4-3.5v7"/>:
        <path d="M8 11.5h8m-8 3H16m-8 3h5"/>}
    </>}
  </svg>
}
