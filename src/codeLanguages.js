import hljs from 'highlight.js/lib/common'
import cmake from 'highlight.js/lib/languages/cmake'
import dart from 'highlight.js/lib/languages/dart'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import dos from 'highlight.js/lib/languages/dos'
import groovy from 'highlight.js/lib/languages/groovy'
import julia from 'highlight.js/lib/languages/julia'
import powershell from 'highlight.js/lib/languages/powershell'
import scala from 'highlight.js/lib/languages/scala'
import 'highlight.js/styles/github.css'
import fortran from 'highlight.js/lib/languages/fortran'
import glsl from 'highlight.js/lib/languages/glsl'
import haskell from 'highlight.js/lib/languages/haskell'
import latex from 'highlight.js/lib/languages/latex'
import llvm from 'highlight.js/lib/languages/llvm'
import matlab from 'highlight.js/lib/languages/matlab'
import protobuf from 'highlight.js/lib/languages/protobuf'
import verilog from 'highlight.js/lib/languages/verilog'
import vhdl from 'highlight.js/lib/languages/vhdl'
import x86asm from 'highlight.js/lib/languages/x86asm'
import armasm from 'highlight.js/lib/languages/armasm'
import elixir from 'highlight.js/lib/languages/elixir'
import erlang from 'highlight.js/lib/languages/erlang'
import clojure from 'highlight.js/lib/languages/clojure'
import ocaml from 'highlight.js/lib/languages/ocaml'
import nginx from 'highlight.js/lib/languages/nginx'
import cpp from 'highlight.js/lib/languages/cpp'


hljs.registerLanguage('fortran', fortran)
hljs.registerLanguage('glsl', glsl)
hljs.registerLanguage('haskell', haskell)
hljs.registerLanguage('latex', latex)
hljs.registerLanguage('llvm', llvm)
hljs.registerLanguage('matlab', matlab)
hljs.registerLanguage('protobuf', protobuf)
hljs.registerLanguage('verilog', verilog)
hljs.registerLanguage('vhdl', vhdl)
hljs.registerLanguage('x86asm', x86asm)
hljs.registerLanguage('armasm', armasm)
hljs.registerLanguage('elixir', elixir)
hljs.registerLanguage('erlang', erlang)
hljs.registerLanguage('clojure', clojure)
hljs.registerLanguage('ocaml', ocaml)
hljs.registerLanguage('nginx', nginx)

hljs.registerLanguage('cuda', lib => {
  const base=cpp(lib)
  return {...base, name:'CUDA C++', aliases:[], contains:[
    {scope:'keyword',match:/\b__(?:global|device|host|shared|constant|managed|restrict)__\b/},
    {scope:'built_in',match:/\b(?:threadIdx|blockIdx|blockDim|gridDim|warpSize|__syncthreads)\b/},
    ...base.contains
  ]}
})


hljs.registerLanguage('cmake', cmake)
hljs.registerLanguage('dart', dart)
hljs.registerLanguage('dockerfile', dockerfile)
hljs.registerLanguage('dos', dos)
hljs.registerLanguage('groovy', groovy)
hljs.registerLanguage('julia', julia)
hljs.registerLanguage('powershell', powershell)
hljs.registerLanguage('scala', scala)

const EXTENSION_LANGUAGES = {
  pyi: 'python', pyx: 'python', pxd: 'python', mts: 'typescript',
  cts: 'typescript', cu: 'cuda', cuh: 'cuda', inl: 'cpp',
  ipp: 'cpp', metal: 'cpp', cl: 'c', cxxm: 'cpp',
  vert: 'glsl', frag: 'glsl', glsl: 'glsl', comp: 'glsl',
  geom: 'glsl', f: 'fortran', f90: 'fortran', f95: 'fortran',
  f03: 'fortran', f08: 'fortran', hs: 'haskell', tex: 'latex',
  sty: 'latex', ll: 'llvm', proto: 'protobuf', v: 'verilog',
  sv: 'verilog', svh: 'verilog', vhd: 'vhdl', vhdl: 'vhdl',
  asm: 'x86asm', s: 'armasm', ex: 'elixir', exs: 'elixir',
  erl: 'erlang', hrl: 'erlang', clj: 'clojure', ml: 'ocaml',
  mli: 'ocaml', graphql: 'graphql', gql: 'graphql', diff: 'diff',
  patch: 'diff', wat: 'wasm', svg: 'xml', xhtml: 'xml',
  dockerfile: 'dockerfile', bashrc: 'bash', jsonl: 'json', ndjson: 'json',
  ipynb: 'json', properties: 'ini', vb: 'vbnet',

  py: 'python', pyw: 'python',
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript',
  c: 'c', h: 'c',
  cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', hxx: 'cpp',
  java: 'java', go: 'go', rs: 'rust', rb: 'ruby', php: 'php',
  sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'bash',
  ps1: 'powershell', bat: 'dos', cmd: 'dos',
  html: 'xml', htm: 'xml', vue: 'xml', svelte: 'xml', xml: 'xml',
  css: 'css', scss: 'scss', sass: 'scss', less: 'less',
  json: 'json', jsonc: 'json',
  yaml: 'yaml', yml: 'yaml',
  toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini',
  sql: 'sql', lua: 'lua', pl: 'perl', pm: 'perl',
  swift: 'swift', kt: 'kotlin', kts: 'kotlin', cs: 'csharp',
  m: 'objectivec', mm: 'objectivec',
  r: 'r', jl: 'julia', dart: 'dart', scala: 'scala',
  groovy: 'groovy', gradle: 'groovy',
  cmake: 'cmake', mk: 'makefile',
  txt: 'plaintext', log: 'plaintext', csv: 'plaintext', tsv: 'plaintext',
}
const NAME_LANGUAGES = { 'nginx.conf':'nginx', containerfile:'dockerfile', gemfile:'ruby', rakefile:'ruby', makefile: 'makefile', gnumakefile: 'makefile', dockerfile: 'dockerfile', 'cmakelists.txt': 'cmake' }

export function languageOf(name) {
  const lower = name.toLowerCase()
  if (NAME_LANGUAGES[lower]) return NAME_LANGUAGES[lower]
  const dot = lower.lastIndexOf('.')
  return dot > 0 ? EXTENSION_LANGUAGES[lower.slice(dot + 1)] : undefined
}

export default hljs
