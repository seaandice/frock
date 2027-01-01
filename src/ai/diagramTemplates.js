import {t} from '../i18n.js'
// A model example and its local preview share exactly the same payload.
// Numbering is local to one example and never points at a user's existing nodes.
// The node order seeds the editor’s layout. Keep wire labels clear of other paths.
function plan(summary,nodes,links) {
  return {
    summary,
    nodes:nodes.map(([kind,text,title],i)=>({id:'n'+(i+1),kind,text,...(title?{title}:{})})),
    edges:links.map(([from,to,label])=>({from:'n'+from,to:'n'+to,label})),
  }
}

function examples(t){
  const circuit=[
    {
      id:'halfAdder',label:t('半加器','Half adder'),
      description:t('让两个输入同时接到两个门，分别得到和与进位。','Feed both inputs into both gates to get a sum and carry.'),
      prompt:t('画一个半加器，用异或门求和、与门求进位，标出输入 A、B 和输出公式。','Draw a half adder using XOR for the sum and AND for the carry. Label inputs A and B and the output formulas.'),
      plan:plan(t('异或门算出和 S，与门算出进位 C。','XOR gives sum S. AND gives carry C.'),[
        ['input',t('输入 A','Input A')],['input',t('输入 B','Input B')],['gate',t('异或门 XOR','XOR')],
        ['gate',t('与门 AND','AND')],['output',t('和 S','S')],['output',t('进位 C','C')],
      ],[
        [1,3,'A'],[2,3,'B'],[1,4,'A'],[2,4,'B'],
        [3,5,'S = A ⊕ B'],[4,6,'C = A ∧ B'],
      ]),
    },
    {
      id:'fullAdder',label:t('全加器','Full adder'),
      description:t('串联两个半加器，再合并两次相加的进位。','Connect two half adders, then combine their carries.'),
      prompt:t('用两个半加器和一个或门画一位全加器，标出输入 A、B、进位输入 CI、各中间信号及输出 S、CO。','Draw a one-bit full adder with two half adders and an OR gate. Label A, B, carry input CI, intermediate signals, and outputs S and CO.'),
      plan:plan(t('先把 A 和 B 相加，再加上低位进位 CI。任一次相加产生进位，CO 就为 1。','Add A and B, then add carry CI. CO is 1 if either addition has a carry.'),[
        ['gate',t('第一次求和 XOR','Sum 1 XOR')],
        ['input',t('输入 A','Input A')],
        ['output',t('和 S','S')],
        ['input',t('进位 CI','CI')],
        ['gate',t('第一次进位 AND','Carry 1 AND')],
        ['input',t('输入 B','Input B')],
        ['output',t('进位 CO','CO')],
        ['gate',t('合并进位 OR','Carry OR')],
        ['gate',t('第二次进位 AND','Carry 2 AND')],
        ['gate',t('第二次求和 XOR','Sum 2 XOR')],
      ],[
        [2,1,'A'],
        [6,1,'B'],
        [2,5,'A'],
        [6,5,'B'],
        [1,10,'P = A ⊕ B'],
        [1,9,'P'],
        [4,10,'CI'],
        [4,9,'CI'],
        [5,8,'G = A ∧ B'],
        [9,8,'H = P ∧ CI'],
        [10,3,'S = P ⊕ CI'],
        [8,7,'CO = G ∨ H'],
      ]),
    },
    {
      id:'mux2',label:t('二选一选择器','2:1 multiplexer'),
      description:t('用一根选择线控制两条数据通路。','Use one select line to control two data paths.'),
      prompt:t('用非门、与门和或门画二选一选择器。S 为 0 时选 D0，S 为 1 时选 D1，标出中间信号和输出 Y。','Draw a 2:1 multiplexer using NOT, AND and OR. Select D0 when S is 0 and D1 when S is 1. Label intermediate signals and output Y.'),
      plan:plan(t('S 和它的反相信号 N 让两条通路中恰好一条有效，输出 Y 取所选输入的值。','S and its inverse N enable exactly one path. Y takes the selected value.'),[
        ['input',t('数据 D1','D1')],
        ['input',t('选择 S','Select S')],
        ['input',t('数据 D0','D0')],
        ['gate',t('选择 D1 AND','D1 AND')],
        ['gate',t('非门 NOT','NOT')],
        ['gate',t('选择 D0 AND','D0 AND')],
        ['gate',t('合并 OR','OR')],
        ['output',t('输出 Y','Y')],
      ],[
        [2,5,'S'],
        [5,6,'N = ¬S'],
        [3,6,'D0'],
        [2,4,'S'],
        [1,4,'D1'],
        [6,7,'L = D0 ∧ N'],
        [4,7,'H = D1 ∧ S'],
        [7,8,'Y = L ∨ H'],
      ]),
    },
    {
      id:'halfSubtractor',label:t('半减器','Half subtractor'),
      description:t('对照半加器，观察差位和借位各自的条件。','Compare with a half adder. Check when difference and borrow are set.'),
      prompt:t('画一位半减器，计算 A 减 B。用异或门求差，用非门和与门求借位，标出 D 和 BO 的公式。','Draw a one-bit half subtractor for A minus B. Use XOR for difference, NOT and AND for borrow. Label formulas for D and BO.'),
      plan:plan(t('A 与 B 不同时差位 D 为 1。只有 A 为 0 且 B 为 1 时才需要借位。','D is 1 when A and B differ. Borrow occurs only for A = 0 and B = 1.'),[
        ['input',t('输入 B','Input B')],
        ['gate',t('异或门 XOR','XOR')],
        ['gate',t('与门 AND','AND')],
        ['input',t('输入 A','Input A')],
        ['gate',t('非门 NOT','NOT')],
        ['output',t('借位 BO','BO')],
        ['output',t('差 D','D')],
      ],[
        [4,2,'A'],
        [1,2,'B'],
        [4,5,'A'],
        [5,3,'N = ¬A'],
        [1,3,'B'],
        [2,7,'D = A ⊕ B'],
        [3,6,'BO = N ∧ B'],
      ]),
    },
  ]

  const board=[
    {
      id:'study',label:t('学习地图','Learning map'),
      description:t('把先修知识分成两条线，再汇合到同一项练习。','Split prerequisites into two paths that meet at a shared exercise.'),
      prompt:t('画一张从二进制加法到半加器的学习地图。每张卡写明要做的练习，用连线标出先修关系。','Draw a learning map from binary addition to a half adder. Include an exercise on each card and label dependencies.'),
      plan:plan(t('从四组加法结果中分别找出和与进位的规律，再用两个逻辑门验证。','Find the sum and carry patterns across four cases. Verify them with two gates.'),[
        ['card',t('列出 0 + 0、0 + 1、1 + 0、1 + 1，分别写出两位二进制结果。','Write the two-bit results of 0 + 0, 0 + 1, 1 + 0 and 1 + 1.'),t('一位二进制加法','One-bit addition')],
        ['card',t('圈出低位为 1 的行。两个输入不同时，异或门输出 1。','Circle rows where the low bit is 1. XOR returns 1 for different inputs.'),t('和位与异或门','Sum and XOR')],
        ['card',t('圈出高位为 1 的行。两个输入都为 1 时，与门输出 1。','Circle rows where the high bit is 1. AND returns 1 when both inputs are 1.'),t('进位与与门','Carry and AND')],
        ['card',t('把 A、B 分别接到两个门。把进位 C 写在和位 S 左边，检查得到的二进制数是否等于 A + B。','Feed A and B to both gates. Put carry C to the left of sum S. Check that the binary result equals A + B.'),t('搭建半加器','Build a half adder')],
      ],[
        [1,2,t('观察结果的低位','Check the low bit')],[1,3,t('观察结果的高位','Check the high bit')],
        [2,4,t('提供和 S','Supply sum S')],[3,4,t('提供进位 C','Supply carry C')],
      ]),
    },
    {
      id:'experiment',label:t('实验流程','Experiment'),
      description:t('把预期、测量和结论分开，保留失败时的回查路径。','Separate predictions, measurements and conclusions. Include a way to investigate failures.'),
      prompt:t('画验证半加器的实验流程，从独立计算预期值开始，区分全部通过和发现差异两种结果，标明复测步骤。','Draw an experiment to verify a half adder. Calculate expected values independently, separate passing and failing cases, and show how to retest.'),
      plan:plan(t('先写预期再测量。出现差异时定位错误，修正后重新验证全部输入。','Predict first, then measure. Fix any mismatch and retest all inputs.'),[
        ['card',t('枚举 A、B 的四种组合，用二进制加法算出每组预期的 C 和 S。','List all four combinations of A and B. Use binary addition to predict C and S.'),t('写出预期值','Predict outputs')],
        ['card',t('逐组设置 A、B，把实测 C 和 S 记在预期值旁边。','Set A and B for each case. Record measured C and S next to the predictions.'),t('测量输出','Measure outputs')],
        ['card',t('逐行比较预期与实测。四组结果是否完全一致？','Compare predictions with results row by row. Do all four match?'),t('核对四组结果','Check all four cases')],
        ['card',t('保存输入、预期、实测和电路图，记录本次验证范围。','Save inputs, predictions, measurements and the circuit. Note what was tested.'),t('整理实验记录','Keep a lab record')],
        ['card',t('记录失败输入。和位有误时检查异或门，进位有误时检查与门及接线。','Record the failing input. For a sum error check XOR. For a carry error check AND and the wiring.'),t('定位并修正','Find and fix errors')],
      ],[
        [1,2,t('用四组输入测量','Test four inputs')],[2,3,t('提交实测表','Submit results')],
        [3,4,t('全对 → 归档','All match → Save')],[3,5,t('有差异 → 排错','Mismatch → Debug')],[5,2,t('修正后 → 全部重测','Fixed → Retest all')],
      ]),
    },
    {
      id:'paper',label:t('论文精读','Paper review'),
      description:t('从研究问题出发，用方法和证据限定结论。','Start with the research question. Check the methods and evidence behind each claim.'),
      prompt:t('画一张论文精读白板，连接研究问题、方法、实验证据和结论，并保留一个可以复现的检查点。','Draw a paper review board connecting the research question, methods, evidence, and conclusions. Include a reproducible check.'),
      plan:plan(t('把论文的主张与实验条件对应起来，写下一个能独立验证的问题。','Match each claim to its experimental conditions. Write down a question you can test independently.'),[
        ['card',t('读摘要和引言，用一句话写出作者想解决的问题。','Read the abstract and introduction. State the problem in one sentence.'),t('研究问题','Research question')],
        ['card',t('画出输入经过哪些步骤变成输出，标明作者改动了哪一步。','Show how inputs become outputs. Mark the step the authors changed.'),t('方法','Method')],
        ['card',t('选一张关键表格，记录数据集、比较对象、指标和结果。','Pick a key table. Record dataset, baselines, metrics and results.'),t('实验证据','Evidence')],
        ['card',t('把主张与证据配对，写明结论成立的条件和仍然未知的部分。','Match claims to evidence. Note when each conclusion applies and what is still unknown.'),t('结论与边界','Conclusions and limits')],
        ['card',t('选一个结果，列出要准备的数据、操作步骤和通过标准。','Choose a result. List the data, steps, and success criteria.'),t('复现清单','Replication checklist')],
      ],[
        [1,2,t('如何解决','How to solve it')],[1,3,t('如何检验','How to test it')],[2,4,t('界定适用条件','Define conditions')],[3,4,t('支持哪些主张','Which claims?')],[4,5,t('选一项验证','Pick one to test')],
      ]),
    },
  ]

  const free=[
    {
      id:'decision',label:t('判断流程','Decision flow'),
      description:t('给每个判断分支写清条件和去向。','Show the condition and destination of every branch.'),
      prompt:t('画一个登录验证流程。输入账号和密码，验证通过时进入首页，失败时提示并允许重新输入。','Draw a login flow. Enter a username and password. On success open the home page. On failure show a message and allow retry.'),
      plan:plan(t('校验结果决定进入首页还是回到输入步骤。','Verification leads to the home page or back to the form.'),[
        ['topic',t('开始登录','Start login')],['step',t('输入账号和密码','Enter credentials')],['decision',t('验证通过吗？','Login valid?')],
        ['step',t('进入首页','Open home page')],['step',t('提示登录失败','Show login error')],
      ],[
        [1,2,t('显示登录页','Show login page')],[2,3,t('提交登录信息','Submit login')],[3,4,t('通过 → 首页','Pass → Home')],
        [3,5,t('失败 → 提示','Fail → Message')],[5,2,t('重试 → 重新输入','Retry → Form')],
      ]),
    },
    {
      id:'review',label:t('学习闭环','Study review'),
      description:t('把复述、自测和查漏补缺连成可重复的练习。','Connect recall, self-testing and review into a repeatable exercise.'),
      prompt:t('画一个学习闭环。用自己的话复述知识点，能讲清时整理要点，讲不清时回看笔记再试。','Draw a study review loop. Explain the topic from memory. If clear, summarize the key points. If unclear, review your notes and retry.'),
      plan:plan(t('用复述检查理解程度，遇到卡点时只回看对应段落，然后再试。','Test understanding by recalling the topic. Review only the part you missed, then retry.'),[
        ['topic',t('选择知识点','Pick a topic')],
        ['step',t('查漏补缺','Review gaps')],
        ['decision',t('能讲清吗？','Can you explain it?')],
        ['step',t('整理要点','Summarize')],
        ['step',t('合上笔记复述','Recall without notes')],
      ],[
        [1,5,t('带着问题复述','Recall with a question')],
        [5,3,t('核对解释和例子','Check explanation')],
        [3,4,t('能 → 记录要点','Yes → Summarize')],
        [3,2,t('不能 → 回看笔记','No → Review')],
        [2,5,t('补齐遗漏 → 再复述','Reviewed → Recall')],
      ]),
    },
    {
      id:'debug',label:t('排错流程','Debugging'),
      description:t('从失败输入回溯，区分接线错误和逻辑错误。','Trace a failing input back to a wiring or logic error.'),
      prompt:t('画一个半加器排错流程。用失败输入复现问题，先检查接线，再检查逻辑门，修正后重新测试。','Draw a half adder debugging flow. Reproduce the failure, check wires then gates, fix the error and retest.'),
      plan:plan(t('先核对信号接到了哪里，再核对门的功能。每次修正后重测四组输入。','Check signal destinations, then gate functions. Retest all four inputs after each fix.'),[
        ['topic',t('复现失败输入','Reproduce failure')],
        ['decision',t('接线正确吗？','Wiring correct?')],
        ['step',t('核对并修正门类型','Fix gate types')],
        ['decision',t('全部通过吗？','All tests pass?')],
        ['step',t('修正接线','Fix wiring')],
        ['step',t('重测四组输入','Retest all inputs')],
        ['topic',t('记录修正结果','Record the fix')],
      ],[
        [1,2,t('沿错误输出回查','Trace output')],
        [2,5,t('错误 → 改线','Wrong → Rewire')],
        [2,3,t('正确 → 查门','Right → Gates')],
        [5,6,t('接线修正 → 重测','Rewired → Retest')],
        [3,6,t('逻辑修正 → 重测','Fixed → Retest')],
        [6,4,t('比较预期与实测','Compare results')],
        [4,7,t('通过 → 记录','Pass → Record')],
        [4,1,t('失败 → 再复现','Fail → Reproduce')],
      ]),
    },
  ]
  return {circuit,board,free}
}

// Keep IDs and references stable when rerendering a preview.
const zh=examples(zh=>zh), en=examples((_,en)=>en)
export const diagramTemplates={
  get circuit(){return t(zh.circuit,en.circuit)},
  get board(){return t(zh.board,en.board)},
  get free(){return t(zh.free,en.free)}
}
