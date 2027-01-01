// A label may contain a formula. Its last operand is never the gate or pin name.
const names={'异或非门':'XNOR','同或门':'XNOR','异或门':'XOR','与非门':'NAND','或非门':'NOR','与门':'AND','或门':'OR','非门':'NOT','反相器':'NOT'}

export function circuitCaption(text,role){
  if(!['input','output','gate'].includes(role))return null
  const head=text.split(/[=＝←:：\n]/u)[0].trim()
  if(role==='gate'){
    const op=head.match(/\b(XNOR|XOR|NAND|NOR|AND|OR|NOT)(?:\s*([①-⑳]|\d{1,2}))?(?![A-Za-z])/i)
    const cn=head.match(/异或非门|同或门|异或门|与非门|或非门|与门|或门|非门|反相器/u)
    if(op||cn){
      const symbol=op?op[1].toUpperCase()+(op[2]||''):names[cn[0]]
      return {symbol,description:(op?head.slice(0,op.index).trim():cn[0])}
    }
    // Retain named modules, e.g. 半加器 HA1. Don't infer gates from an expression.
    if(/[⊕∧∨+·*¬&|]/u.test(head))return null
  }
  const pin=head.split(/[（(｜|]/u)[0].trim().replace(/^(输入|输出)(?=[A-Za-z])/u,'$1 ')
  const match=pin.match(/^(?:(.*?)\s+)?([A-Za-z][A-Za-z0-9_]{0,7})$/u)
  if(!match||/[⊕∧∨+·*¬&]/u.test(pin))return null
  return {symbol:match[2],description:match[1]||''}
}
