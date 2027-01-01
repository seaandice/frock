export function newTable(rows,cols){
  const line=value=>'| '+Array(cols).fill(value).join(' | ')+' |'
  return [line(''),line('---'),...Array(rows-1).fill(line(''))].join('\n')+'\n'
}
