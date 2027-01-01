import {t as loc,useLanguage} from './i18n.js'
import {useLayoutEffect,useRef} from 'react'
import {showPicture} from './showPicture'

export default function NoteImage({images,src,alt,title,node}){
  useLanguage()
  const ref=useRef(null)
  useLayoutEffect(()=>showPicture(ref.current,images,src,alt,title),[images,src,alt,title])
  return <img ref={ref} className="note-picture" draggable={false} alt={alt||loc('图片','Image')}
    data-image-start={node?.position?.start.offset} data-image-end={node?.position?.end.offset}/>
}
