import test from 'node:test'
import assert from 'node:assert/strict'
import {tablesIn,tableFiles} from '../src/tableFiles.js'

test('preserve markup and ignore fenced tables',()=>{
  const source='| 公式 | 说明 |\n|:--|--:|\n| $x_i$ | **a**\\|b |'
  const tables=tablesIn('~~~\n'+source+'\n~~~\n\n'+source+'\n\n'+source)
  assert.equal(tables.length,2)
  assert.equal(tableFiles(tables,0,'all')[1].text,source+'\n')
  assert.equal(tableFiles(tables,0,'cell',1,1)[0].text,'**a**|b\n')
  assert.equal(tableFiles(tables,0,'cells')[0].text,'$x_i$\n')
  assert.match(tableFiles(tables,0,'rows')[0].text,/## 公式/)
})
