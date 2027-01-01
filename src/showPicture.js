import {t as loc} from './i18n.js'
// Both the reading view and the live CodeMirror widget use the same loader.
// Only the preview element receives the decoded file. Markdown stays portable.
export function showPicture(img,images,src,alt,title,measure){
  let live=true
  img.alt=alt||loc('图片','Image')
  img.title=title||alt||src||loc('图片','Image')
  img.removeAttribute('src')
  img.dataset.state='loading'
  function failed(error){
    if(!live)return
    img.dataset.state='error'
    img.title=error?.message||loc('图片无法显示，请检查文件路径。','Cannot display this image. Check the file path.')
    measure?.()
  }
  img.onload=()=>{if(live){img.dataset.state='ready';measure?.()}}
  img.onerror=failed
  images.load(src).then(data=>{if(live)img.src=data},failed)
  return ()=>{live=false;img.onload=null;img.onerror=null}
}
