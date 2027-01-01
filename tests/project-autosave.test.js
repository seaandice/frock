import {test} from 'node:test'
import assert from 'node:assert/strict'
import {projectPath,projectRequest,projectWriter} from '../src/projectAutosave.js'

const root='/课件'
const file={path:root+'/电路/加法器.logic.canvas',revision:'r1'}
const example=title=>({title,doc:{moyuDiagram:'logic',nodes:[],edges:[]}})
const board=example('加法器')

test('以项目为界保存原文件，保留子目录；不会误把外部或无版本的文件另存到根目录',()=>{
  assert.equal(projectPath(root,file.path),'电路/加法器.logic.canvas')
  assert.equal(projectPath('D:\\课件','D:\\课件\\a\\b.canvas'),'a/b.canvas')
  assert.equal(projectPath('/','/test.canvas'),'test.canvas')
  for(const path of ['/课件副本/test.canvas','/课件/../other.canvas','/elsewhere/test.canvas','/课件/note.md']){
    assert.equal(projectRequest({root,file:{...file,path},board}),null)
  }
  assert.equal(projectRequest({root,file:{path:file.path},board}),null)
  assert.equal(projectRequest({root:null,board}),null)
  assert.equal(projectRequest({root,board}).name,'加法器.logic.canvas')
  assert.equal(projectRequest({root,board:{title:'..路径/草稿',doc:{nodes:[],edges:[]}}}).name,'路径_草稿.canvas')
})

function editor(overrides={}){
  const requests=[],pending=[],progress=[]
  const state={root,file,board,enabled:true,dirty:true,session:{},invalid:'invalid',
    saved(result){state.file=result.file;state.dirty=state.board!==this.board;state.error='';state.recovered=false},
    failed(message){state.error=message},
    saving(value){progress.push(value)},...overrides}
  const flush=projectWriter(()=>({...state}),request=>{
    requests.push(request)
    return new Promise((resolve,reject)=>pending.push({resolve,reject}))
  })
  function finish(revision,path=file.path){
    pending.shift().resolve({filename:path.split('/').pop(),file:{path,revision}})
  }
  return {state,flush,finish,pending,requests,progress}
}

test('首次创建时继续编辑，收到分配的文件名后仅更新该文件。切换和关闭共享同一次等待',async()=>{
  const e=editor({file:null})
  const job=e.flush()
  assert.equal(job,e.flush(true))
  assert.equal(e.requests[0].name,'加法器.logic.canvas')
  e.state.board=example('新编辑')
  e.state.board.doc.nodes=[{id:'new'}]
  const path=root+'/加法器 (2).logic.canvas'
  e.finish('r2',path)
  await Promise.resolve()
  assert.equal(e.requests.length,2)
  assert.equal(e.requests[1].absolute,path)
  assert.equal(e.requests[1].revision,'r2')
  assert.deepEqual(JSON.parse(e.requests[1].raw),e.state.board.doc)
  e.finish('r3',path)
  assert.equal(await job,true)
  assert.equal(e.flush(),null)
  assert.deepEqual(e.progress,[true,false])
})

test('写入未完成时撤销回之前的已保存内容，收到新版本后仍会把撤销结果写回',async()=>{
  const e=editor(),job=e.flush()
  e.state.board={title:'旧内容',doc:{nodes:[],edges:[]}}
  e.state.dirty=false
  e.finish('r2')
  await Promise.resolve()
  assert.deepEqual(JSON.parse(e.requests[1].raw),e.state.board.doc)
  e.finish('r3')
  assert.equal(await job,true)
  assert.equal(e.state.dirty,false)
})

test('冲突时不覆盖原件，不循环重试；用户确认重试后才再次发送',async()=>{
  const e=editor(),job=e.flush()
  e.pending.shift().reject(new Error('磁盘已修改'))
  assert.equal(await job,false)
  assert.equal(e.state.error,'磁盘已修改')
  assert.equal(await e.flush(),false)
  assert.equal(e.requests.length,1)
  const retry=e.flush(true)
  e.finish('r2')
  assert.equal(await retry,true)
  assert.equal(e.state.error,'')
})

test('启动时保留旧草稿，迟到的响应不得覆盖另一项目或已切换的画布',async()=>{
  const old=editor({recovered:true})
  assert.equal(old.flush(),null)
  const manual=old.flush(true)
  old.finish('r2')
  assert.equal(await manual,true)
  const e=editor(),job=e.flush()
  e.state.session={}
  e.finish('r2')
  assert.equal(await job,false)
  assert.equal(e.state.file,file)
  assert.equal(e.state.dirty,true)
  const v=editor(),bad=v.flush()
  v.finish('r2',root+'/other.canvas')
  assert.equal(await bad,false)
  assert.equal(v.state.file,file)
})
