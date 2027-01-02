import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { FreeSearchPlugin, internals } from './index.mjs'
const { assessResultQuality, classifyFailure, effectiveAttemptTimeoutMs, effectiveMaxEngines, effectiveMinSources, effectiveSearchBudgetMs, ensurePluginMcp, githubRequestUrl, minimalExtractEnv, normalizeEngineTimeoutMs, normalizeGithubPrefix, normalizeMultiMaxResults, pluginStillEnabled, profileWantsMulti, removePluginMcp, restoreGithubUrl, runExtractCli, runWithSignalAbort } = internals

const context = () => ({ abort: new AbortController().signal })
const json = value => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } })
const npmData = { objects: [{ package: { name: 'react', version: '19.0.0', description: 'UI library', links: { npm: 'https://www.npmjs.com/package/react' } } }] }
const originalFetch = globalThis.fetch
const withFetch = async (mock, action) => { globalThis.fetch = mock; try { return await action() } finally { globalThis.fetch = originalFetch } }
test.beforeEach(() => internals.resetRuntimeCaches())

test('Magpie 只声明 settings 面板，不注册独立插件页面', () => {
  const p = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)))
  assert.equal(p.magpie.name, '免费搜索')
  assert.ok(Buffer.byteLength(p.magpie.name, 'utf8') <= 80)
  assert.match(p.magpie.summary.zh, /71/)
  assert.match(p.magpie.summary.zh, /31/)
  assert.ok(Buffer.byteLength(p.magpie.summary.zh, 'utf8') <= 300)
  assert.ok(p.magpie.summary.en)
  assert.equal(p.version, '0.22.0')
  assert.equal(p.magpie.panels[0].slot, 'settings')
  assert.equal(p.magpie.panels[0].file, 'page/index.html')
  assert.equal(p.magpie.page, undefined)
  assert.match(p.magpie.icon,/^data:image\/svg\+xml;base64,/)
  const icon=readFileSync(new URL('./page/icon.svg',import.meta.url),'utf8')
  assert.equal(Buffer.from(p.magpie.icon.split(',')[1],'base64').toString('utf8'),icon)
  assert.ok(icon.length<1_000_000)
  // Magpie 的插件检索按 GitHub topic:magpie-plugin 抓取，npm 侧按 keywords 匹配；
  // 标签缺失时插件在 Magpie 的插件搜索里完全不可见。
  assert.ok(p.keywords.includes('magpie-plugin'))
  assert.ok(p.keywords.includes('magpie'))
})

test('设置页来源筛选只改变显示，滚轮到边界后联动外层', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const js = readFileSync(new URL('./page/app.js', import.meta.url), 'utf8')
  const css = readFileSync(new URL('./page/style.css', import.meta.url), 'utf8')
  assert.match(html, /id="engineFilter"/)
  assert.match(html, /id="keyedFilter"/)
  assert.match(html, /id="engineFilterEmpty"/)
  assert.match(html, /id="keyedFilterEmpty"/)
  assert.match(js, /data-filter-text="\$\{id\}"/)
  assert.match(js, /item\.hidden = !match/)
  assert.match(js, /countEl\.textContent = query \? `显示 \$\{shown\}\/\$\{items\.length\}` : ''/)
  assert.doesNotMatch(js, /snapshot\(\)[\s\S]{0,600}engineFilter/, 'filter must not enter saved snapshot')
  assert.match(js, /到达边界后放行默认滚动/)
  assert.match(js, /if \(next === content\.scrollTop\) return[\s\S]{0,160}event\.preventDefault\(\)/)
  assert.match(js, /const scrollable = natural > 2300/)
  assert.match(js, /classList\.toggle\('scrollable', scrollable\)/)
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none !important/)
  assert.match(css, /\.content\.scrollable/)
  assert.match(css, /overscroll-behavior:\s*auto/)
})

test('设置分类一一关联，初次渲染只显示路由面板', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const tabs = [...html.matchAll(/<button id="([^"]+)"[^>]*role="tab" aria-controls="([^"]+)" aria-selected="(true|false)"/g)]
  const panels = [...html.matchAll(/<div id="([^"]+)"[^>]*role="tabpanel" aria-labelledby="([^"]+)" tabindex="0"( hidden)?>/g)]
  const expected = ['routing', 'sources', 'results', 'fetch', 'tools']
  assert.deepEqual(tabs.map(([, id]) => id), expected.map(name => name + '-tab'))
  assert.deepEqual(panels.map(([, id, tab]) => [tab, id]), tabs.map(([, tab, id]) => [tab, id]))
  assert.deepEqual(tabs.filter(([, , , selected]) => selected === 'true').map(([, id]) => id), ['routing-tab'])
  assert.deepEqual(panels.filter(([, , , hidden]) => !hidden).map(([, id]) => id), ['routing-panel'])
})

test('许可证与 MITNC-1.1 同步且保留双方版权声明', () => {
  const p = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)))
  const license = readFileSync(new URL('./LICENSE', import.meta.url), 'utf8')
  assert.equal(p.license, 'SEE LICENSE IN LICENSE')
  assert.match(license, /^MIT \+ No Capture License \(MITNC-1\.1\)\nSPDX-License-Identifier: LicenseRef-MITNC-1\.1\n/)
  assert.match(license, /NO CAPTURE EXCLUSION AND RESERVATION OF RIGHTS/)
  assert.match(license, /Copyright \(c\) 2026 dsh-free-search contributors/)
  assert.match(license, /Copyright \(c\) 2026 stanlylove/)
  assert.doesNotMatch(license, /NO CLAUDE|MITNC-1\.0/)
})

test('Tavily HTTP 432 归类为额度耗尽，而不是未知失败', () => {
  assert.equal(classifyFailure(new Error('HTTP 432')), 'quota')
  assert.equal(classifyFailure(new Error("This request exceeds your plan's set usage limit")), 'quota')
  assert.equal(classifyFailure(new Error('HTTP 432: plan usage limit reached')), 'quota')
  assert.equal(classifyFailure(new Error('HTTP 429 rate limit')), 'transient')
})

test('工具注册、定向搜索与缓存命中', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools:true })
  assert.equal(Object.keys(tool).length, 17)
  for (const id of ['web_search','advanced_search','multi_search','image_search','platform_search','domain_search','web_fetch','parallel_fetch','research','free_search_test','cache_search','file_search','local_html_search','video_search','weather','scholar_fulltext','scholar_citations'])
    assert.match(tool[id].description, /^免费搜索（Free Search）：/, id)
  assert.match(tool.web_fetch.description, /私网/)
  assert.deepEqual(tool.web_search.args.required,['query'])
  assert.throws(()=>tool.web_search.execute({},context()),/Missing required argument: query/)
  let calls = 0
  await withFetch(async () => { calls++; return json(npmData) }, async () => {
    const a = JSON.parse(await tool.platform_search.execute({ query:'react test 1', platform:'npm' },context()))
    const b = JSON.parse(await tool.platform_search.execute({ query:'react test 1', platform:'npm' },context()))
    assert.equal(a.results[0].title,'react · 19.0.0')
    assert.equal(b.cached,true)
    assert.equal(calls,1)
  })
})

test('Magpie 原生 search hook 免密钥注册、尊重结果数量', async () => {
  const hooks = await FreeSearchPlugin({}, {enabled:['npm'],mode:'npm'})
  assert.equal(hooks.tool,undefined)
  assert.equal(Object.keys(hooks.search).length,72)
  assert.equal(hooks.search.free.keyOptional,true)
  let calls = 0
  await withFetch(async()=>{ calls++; return json(npmData) },async()=>{
    const pages=await hooks.search.free.execute({query:'magpie native search',count:1,key:''},context())
    assert.deepEqual(await hooks.search.free.execute({query:'magpie native search',count:1,key:''},context()), pages)
    assert.equal(calls,1)
    assert.equal(pages.length,1)
    assert.equal(pages[0].title,'react · 19.0.0')
    assert.equal(pages[0].text,'UI library')
  })
})

test('独立原生搜索通道不依赖 MCP，并由 Magpie 管理可选密钥', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[],keylessFirst:false})
  let authorization=''
  await withFetch(async (_url,init)=>{authorization=init.headers.authorization;return json({results:[{url:'https://example.com/t',title:'Tavily result',content:'snippet'}]})},async()=>{
    const pages=await hooks.search.tavily.execute({query:'native keyed search',count:1,key:'magpie-stored-key'},context())
    assert.equal(authorization,'Bearer magpie-stored-key')
    assert.equal(pages[0].title,'Tavily result')
  })
})

test('可选密钥来源默认先走匿名档，显式关闭后才优先使用密钥', async () => {
  const calls=[]
  const mock=async (_url,init)=>{calls.push(init.headers);return json({results:[{url:'https://example.com/keyless',title:'Keyless first',content:'anonymous'}]})}
  const defaults=await FreeSearchPlugin({}, {enabled:[]})
  await withFetch(mock,async()=>{
    const pages=await defaults.search.tavily.execute({query:'keyless default',count:1,key:'stored-key'},context())
    assert.equal(pages[0].title,'Keyless first')
  })
  assert.equal(calls.length,1)
  assert.equal(calls[0].authorization,undefined)
  assert.equal(calls[0]['x-tavily-access-mode'],'keyless')

  calls.length=0
  const keyFirst=await FreeSearchPlugin({}, {enabled:[],keylessFirst:false})
  await withFetch(mock,async()=>{
    await keyFirst.search.tavily.execute({query:'key first',count:1,key:'stored-key'},context())
  })
  assert.equal(calls.length,1)
  assert.equal(calls[0].authorization,'Bearer stored-key')
  assert.equal(calls[0]['x-tavily-access-mode'],undefined)
})

test('Magpie 独立搜索通道按密钥隔离冷却与结果缓存', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[],keylessFirst:false})
  let calls=0
  await withFetch(async (_url,init)=>{calls++;return init.headers.authorization==='Bearer rejected' ? new Response('invalid',{status:401}) : json({results:[{url:'https://example.com/ok',title:'Account result',content:'verified'}]})},async()=>{
    await assert.rejects(hooks.search.tavily.execute({query:'per-key isolate',count:1,key:'rejected'},context()),e=>e.status===401)
    const pages=await hooks.search.tavily.execute({query:'per-key isolate',count:1,key:'valid'},context())
    assert.equal(pages[0].title,'Account result')
    assert.equal(calls,2)
  })
})

test('SearXNG 直接使用 Magpie 搜索 API 配置的实例地址', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[]})
  assert.equal(hooks.search.searxng.url,true)
  let requested=''
  await withFetch(async url=>{requested=String(url);return json({results:[{url:'https://example.com/page',title:'SearXNG source',content:'snippet'}]})},async()=>{
    const pages=await hooks.search.searxng.execute({query:'native SearXNG',count:1,url:'https://93.184.216.34'},context())
    assert.equal(pages[0].title,'SearXNG source')
    assert.match(requested,/93\.184\.216\.34\/search\?/)
  })
})

test('原生搜索拒绝带凭据、控制字符或非网页协议的结果链接', async () => {
  const hooks=await FreeSearchPlugin({}, {})
  const bad=['javascript:alert(1)','https://user:pass@example.com/','https://example.com/\u202ehidden']
  await withFetch(async()=>json({objects:bad.map((url,i)=>({package:{name:`bad${i}`,version:'1',links:{npm:url}}}))}),async()=>{
    await assert.rejects(hooks.search.npm.execute({query:'unsafe result links',count:3},context()),/No results/)
  })
})

test('Magpie 请求的结果数量参与缓存标识，不会把 1 条命中当成 3 条', async () => {
  const hooks=await FreeSearchPlugin({}, {})
  let calls=0
  await withFetch(async()=>{calls++;return json({objects:[1,2,3].map(i=>({package:{name:`item-${i}`,version:'1',links:{npm:`https://www.npmjs.com/package/item-${i}`}}}))})},async()=>{
    const args={query:'native count cache regression'}
    const one=await hooks.search.npm.execute({...args,count:1},context())
    const three=await hooks.search.npm.execute({...args,count:3},context())
    assert.equal(one.length,1)
    assert.equal(three.length,3)
    assert.equal(calls,2)
  })
})

test('失败回退不会把禁用的引擎当作平台结果', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['bing','npm'], mode:'bing', fallback:['npm'], extraTools:true })
  await withFetch(async url => String(url).includes('bing.com') ? new Response('temporary failure',{status:503}) : json(npmData), async () => {
    const a=JSON.parse(await tool.web_search.execute({query:'fallback test 2'},context()))
    assert.equal(a.engine,'npm')
    assert.equal(a.fallback,true)
    const b=JSON.parse(await tool.platform_search.execute({query:'blocked platform',platform:'github'},context()))
    assert.equal(b.results.length,0)
  })
})

test('并发去重合并两个引擎的来源', async () => {
  const { tool }=await FreeSearchPlugin({}, { enabled:['npm','github'], mode:'multi', enPool:['npm','github'], extraTools:true })
  await withFetch(async url => String(url).includes('npmjs.org') ? json(npmData) : json({items:[{html_url:'https://www.npmjs.com/package/react',full_name:'react',description:'second source'}]}), async () => {
    const r=JSON.parse(await tool.multi_search.execute({query:'merge test 3'},context()))
    assert.equal(r.results.length,1)
    assert.deepEqual(r.results[0].engines.sort(),['github','npm'])
    assert.equal(r.results[0].consensus, 'consensus')
    assert.equal(r.results[0].corroboration, 2)
    assert.equal(r.results[0].source_tier, 'secondary')
  })
})

test('并发结果按可注册域名轮转，减少单站点占满首屏', async () => {
  const { tool }=await FreeSearchPlugin({}, { enabled:['npm','github'], mode:'multi', enPool:['npm','github'], extraTools:true })
  await withFetch(async url => String(url).includes('npmjs.org')
    ? json({objects:['react','vue'].map(name=>({package:{name,version:'1',links:{npm:`https://www.npmjs.com/package/${name}`}}}))})
    : json({items:[{html_url:'https://github.com/example/project',full_name:'example/project',description:'repository'}]}),async()=>{
      const r=JSON.parse(await tool.multi_search.execute({query:'site diversity test'},context()))
      assert.deepEqual(r.results.map(x=>new URL(x.url).hostname),['www.npmjs.com','github.com','www.npmjs.com'])
    })
})

test('自定义来源池优先匹配可用规则，兼容独立搜索和未命中的默认路由', async () => {
  const plugin = await FreeSearchPlugin({}, {
    enabled: ['npm', 'github'], enPool: ['npm'], extraTools: true, cache: false, engineRotation: true,
    customPools: [
      { rule: 'PACKAGE', engines: ['brave', 'wikipedia'] },
      { rule: 'package, software', engines: ['github', 'npm', 'github'] },
      { rule: 'package', engines: ['npm'] },
      { rule: '.*', matchType: 'regex', engines: ['github'] },
    ],
  })
  const requests = []
  await withFetch(async url => {
    const host = new URL(url).hostname
    requests.push(host)
    if (host === 'registry.npmjs.org') return json(npmData)
    assert.equal(host, 'api.github.com')
    return json({ items: [
      { html_url: 'https://arxiv.org/abs/1234.5678', full_name: 'paper' },
      { html_url: 'https://arxiv.org.example.com/paper', full_name: 'unrelated' },
      { html_url: 'https://www.reddit.com/r/example/', full_name: 'discussion' },
    ] })
  }, async () => {
    const auto = JSON.parse(await plugin.tool.web_search.execute({ query: 'PACKAGE' }, context()))
    assert.equal(auto.engine, 'github')
    assert.deepEqual(auto.results.map(result => result.source_tier), ['academic', 'secondary', 'forum'])
    const multi = JSON.parse(await plugin.tool.multi_search.execute({ query: 'package' }, context()))
    assert.deepEqual(multi.engines, ['github', 'npm'])
    assert.ok(multi.results.every(result => result.consensus === 'single' && result.corroboration === 1))
    const defaultPool = JSON.parse(await plugin.tool.multi_search.execute({ query: 'unmatched' }, context()))
    assert.deepEqual(defaultPool.engines, ['npm'])
    const explicit = await plugin.search.npm.execute({ query: 'package' }, context())
    assert.equal(explicit.length, 1)
    assert.deepEqual(Object.keys(explicit[0]).sort(), ['age', 'text', 'title', 'url'])
    await plugin.search.free.execute({ query: 'PACKAGE' }, context())
    assert.deepEqual(requests, ['api.github.com', 'api.github.com', 'registry.npmjs.org', 'registry.npmjs.org', 'registry.npmjs.org', 'api.github.com'])
  })
})

test('搜索错误信息会脱敏 API key（通用模式与当前密钥）', async () => {
  const hooks=await FreeSearchPlugin({}, {})
  const key='brave-secret-key-123456'
  await withFetch(async()=>{ throw Error(`upstream failed api_key=${key} with Bearer ${key}`) },async()=>{
    await assert.rejects(hooks.search.brave.execute({query:'redaction test',count:1,key},context()),error=>{
      assert.ok(!String(error.message).includes(key),'错误信息不得包含密钥')
      assert.match(String(error.message),/\*\*\*/)
      return true
    })
  })
})

test('multi_search 输出为无损 JSON 且不携带内部 Symbol (#235)', async () => {
  const { tool }=await FreeSearchPlugin({}, { enabled:['npm','github'], mode:'multi', enPool:['npm','github'], extraTools:true })
  await withFetch(async url => String(url).includes('npmjs.org')
    ? json({objects:[{package:{name:'react',version:'1',links:{npm:'https://www.npmjs.com/package/react'}}}]})
    : json({items:[{html_url:'https://github.com/example/project',full_name:'example/project',description:'repository'}]}),async()=>{
      const raw=await tool.multi_search.execute({query:'lossless json test'},context())
      const value=JSON.parse(raw)
      assert.deepEqual(Object.getOwnPropertySymbols(value),[])
      assert.deepEqual(JSON.parse(JSON.stringify(value)),value)
    })
})

test('research 不抓取搜索结果中的私网地址', async () => {
  const { tool }=await FreeSearchPlugin({}, { enabled:['npm'], mode:'multi', enPool:['npm'], zhPool:['npm'], extraTools:true })
  const seen=[]
  await withFetch(async url=>{
    seen.push(String(url))
    if(String(url).includes('npmjs.org'))return json({objects:[{package:{name:'react',version:'1',links:{npm:'http://127.0.0.1/secret'}}}]})
    if(String(url).includes('127.0.0.1'))throw Error('private target must not be fetched')
    return new Response('<html><body>public page</body></html>',{headers:{'content-type':'text/html'}})
  },async()=>{
    const r=JSON.parse(await tool.research.execute({question:'react private test',depth:1},context()))
    assert.equal(r.documents.length,0)
    assert.ok(r.notes.some(n=>/private|reserved/i.test(n)))
  })
  assert.ok(seen.every(u=>!u.includes('127.0.0.1')),'不得请求私网目标')
})

test('网页抓取拒绝回环地址，且不发起任何网络请求', async () => {
  const { tool }=await FreeSearchPlugin({}, {extraTools:true})
  await withFetch(async () => { throw Error('network must not be called') }, async () => {
    await assert.rejects(tool.web_fetch.execute({url:'http://127.0.0.1/private'},context()),/Private or local/)
    await assert.rejects(tool.web_fetch.execute({url:'http://169.254.169.254/latest/meta-data/'},context()),/Private or local/)
  })
})

test('网页抓取拒绝文档保留地址和映射私网地址', async () => {
  const { tool }=await FreeSearchPlugin({}, {extraTools:true})
  await withFetch(async () => { throw Error('network must not be called') }, async () => {
    for(const url of ['http://192.0.2.1/example','http://198.51.100.7/example','http://203.0.113.9/example','http://[::ffff:127.0.0.1]/','http://[::ffff:7f00:1]/','http://[::ffff:0a00:1]/'])
      await assert.rejects(tool.web_fetch.execute({url},context()),/private|reserved|Private|local/i)
  })
})

test('网页抓取拒绝 NAT64、6to4 与 Teredo 过渡地址', async () => {
  const { tool }=await FreeSearchPlugin({}, {extraTools:true})
  await withFetch(async () => { throw Error('network must not be called') }, async () => {
    for(const url of ['http://[64:ff9b::a9fe:a9fe]/','http://[64:ff9b::808:808]/','http://[64:ff9b:1::1]/','http://[2002:7f00:1::]/','http://[2001::1]/'])
      await assert.rejects(tool.web_fetch.execute({url},context()),/private|reserved|Private|local/i)
  })
})

test('网页抓取仍允许公网 IPv6 与公网 IPv4 映射地址', async () => {
  const { tool }=await FreeSearchPlugin({}, {extraTools:true})
  const seen=[]
  await withFetch(async url => {
    seen.push(String(url))
    return new Response('<html><body>public page</body></html>',{headers:{'content-type':'text/html'}})
  }, async () => {
    for(const url of ['http://[2606:4700:4700::1111]/','http://[::ffff:808:808]/'])
      assert.match(JSON.parse(await tool.web_fetch.execute({url},context())).content,/public page/)
  })
  assert.equal(seen.length,2)
})

test('网页抓取逐跳拦截重定向到私网地址，不请求内网目标', async () => {
  const { tool }=await FreeSearchPlugin({}, {extraTools:true})
  const seen=[]
  await withFetch(async url => {
    seen.push(String(url))
    return new Response(null,{status:302,headers:{location:'http://127.0.0.1/internal'}})
  }, async () => {
    await assert.rejects(tool.web_fetch.execute({url:'http://93.184.216.34/start'},context()),/private|reserved/i)
  })
  assert.deepEqual(seen,['http://93.184.216.34/start'])
})

test('学术全文拒绝 PDF 内容类型，不把二进制当正文解析', async () => {
  const { tool }=await FreeSearchPlugin({}, {extraTools:true})
  let called=0
  await withFetch(async () => { called++; return new Response('%PDF-1.4',{status:200,headers:{'content-type':'application/pdf'}}) }, async () => {
    const r=JSON.parse(await tool.scholar_fulltext.execute({url:'http://93.184.216.34/paper'},context()))
    assert.match(r.note,/PDF full text is not parsed/)
  })
  assert.equal(called,1)
})

test('超大响应被截断前拒绝，而不是读取后静默返回', async () => {
  const { tool }=await FreeSearchPlugin({}, { enabled:['npm'], extraTools:true })
  await withFetch(async () => json({objects:[{package:{name:'x',description:'x'.repeat(2_100_000)}}]}), async () => {
    const r=JSON.parse(await tool.platform_search.execute({query:'large test 4',platform:'npm'},context()))
    assert.equal(r.mode,'failed')
    assert.match(r.failures[0],/Response too large/)
  })
})

test('Parallel MCP 可跳过 SSE 通知并解析带来源的结果', async () => {
  const { tool }=await FreeSearchPlugin({}, { enabled:['parallel'], mode:'parallel', extraTools:true })
  const message={jsonrpc:'2.0',id:1,result:{content:[{type:'text',text:JSON.stringify({results:[{url:'https://example.com/p',title:'Parallel result',excerpts:['evidence']} ]})}]}}
  await withFetch(async () => new Response(`data: ${JSON.stringify({jsonrpc:'2.0',method:'notifications/progress'})}\n\ndata: ${JSON.stringify(message)}\n\n`,{headers:{'content-type':'text/event-stream'}}),async()=>{
    const r=JSON.parse(await tool.web_search.execute({query:'parallel test 5'},context()))
    assert.equal(r.engine,'parallel')
    assert.equal(r.results[0].snippet,'evidence')
  })
})

test('Keenable MCP 正确解析文本格式与发布日期', async () => {
  const { tool }=await FreeSearchPlugin({}, { enabled:['keenable'],mode:'keenable', extraTools:true })
  await withFetch(async () => json({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text:'Title: Keenable result\nURL: https://example.com/k\nPublished: 2026-01-01\nSnippets:\npublic source'}]}}),async()=>{
    const r=JSON.parse(await tool.web_search.execute({query:'keenable test 6'},context()))
    assert.equal(r.results[0].title,'Keenable result')
    assert.equal(r.results[0].date,'2026-01-01')
  })
})

test('Hex.pm 与 Open Library 免费来源可解析并参与聚合', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:['hex','openlibrary'],mode:'hex'})
  const requests=[]
  await withFetch(async (url,init)=>{
    requests.push({url:String(url),init})
    if(String(url).includes('hex.pm'))return json([{name:'phoenix',latest_stable_version:'1.7.0',latest_version:'1.7.0',meta:{description:'Web framework'},downloads:{all:123456}}])
    return json({docs:[{key:'/works/OL123W',title:'The Book',author_name:['Ada Lovelace'],first_publish_year:2020,edition_count:3}]})
  },async()=>{
    const hex=await hooks.search.hex.execute({query:'phoenix',count:1},context())
    assert.equal(hex[0].url,'https://hex.pm/packages/phoenix')
    assert.match(hex[0].text,/Web framework/)
    assert.match(hex[0].text,/downloads 123456/)
    const book=await hooks.search.openlibrary.execute({query:'the book',count:1},context())
    assert.equal(book[0].url,'https://openlibrary.org/works/OL123W')
    assert.equal(book[0].age,'2020')
    assert.match(book[0].text,/Ada Lovelace/)
    assert.match(book[0].text,/3 editions/)
    const aggregate=await hooks.search.free.execute({query:'phoenix aggregate',count:1},context())
    assert.equal(aggregate[0].url,'https://hex.pm/packages/phoenix')
  })
  const hexRequest=new URL(requests.find(x=>x.url.includes('hex.pm')).url)
  assert.equal(hexRequest.pathname,'/api/packages')
  assert.equal(hexRequest.searchParams.get('search'),'phoenix')
  assert.equal(hexRequest.searchParams.get('per_page'),'1')
  const bookRequest=new URL(requests.find(x=>x.url.includes('openlibrary.org')).url)
  assert.equal(bookRequest.pathname,'/search.json')
  assert.equal(bookRequest.searchParams.get('limit'),'1')
  assert.match(bookRequest.searchParams.get('fields'),/key,title/)
})

test('research 抓取正文并允许 cache_search 检索证据', async () => {
  const { tool }=await FreeSearchPlugin({}, {enabled:['npm'],mode:'multi',enPool:['npm'],extraTools:true})
  await withFetch(async url => String(url).includes('npmjs.org')
    ? json({objects:[{package:{name:'evidence',version:'1.0',links:{npm:'https://93.184.216.34/page'}}}]})
    : new Response('<html><body>unique-evidence-phrase is a verified statement.</body></html>',{headers:{'content-type':'text/html'}}),async()=>{
      const r=JSON.parse(await tool.research.execute({question:'evidence test 7',depth:1},context()))
      assert.equal(r.documents.length,1)
      assert.match(r.documents[0].content,/unique-evidence-phrase/)
      const cached=JSON.parse(await tool.cache_search.execute({query:'unique-evidence-phrase'},context()))
      assert.equal(cached.documents[0].url,'https://93.184.216.34/page')
    })
})

test('正文可从原地址和最终地址复用，过期后重新抓取并供研究及缓存检索使用', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'multi', enPool: ['npm'], extraTools: true, fetchCacheTtl: 5 })
  const target = 'https://93.184.216.34/article'
  const entry = 'https://93.184.216.34/start'
  let documentRequests = 0
  const fetchPage = async (url, ctx = context()) => JSON.parse(await tool.web_fetch.execute({ url }, ctx))
  await withFetch(async url => {
    if (String(url).includes('npmjs.org')) return json({ objects: [{ package: { name: 'hello', links: { npm: target } } }] })
    documentRequests++
    if (url === entry) return new Response(null, { status: 302, headers: { location: target, 'cache-control': 'max-age=60' } })
    assert.equal(url, target)
    return new Response('unique-cache-evidence '.repeat(25), { headers: { 'content-type': 'text/plain' } })
  }, async () => {
    const fresh = await fetchPage(entry)
    assert.equal(fresh.url, target)
    assert.equal(fresh.cached, undefined)
    assert.equal((await fetchPage(entry)).cached, true)
    const cached = await fetchPage(target)
    assert.equal(cached.cached, true)
    assert.equal(cached.content, fresh.content)
    assert.match(fresh.citationRef, /^R[A-F0-9]{12}$/)
    assert.equal(cached.citationRef, fresh.citationRef)
    const research = JSON.parse(await tool.research.execute({ question: 'cache evidence', depth: 1 }, context()))
    assert.equal(research.documents[0].fetchedAt, cached.fetchedAt)
    assert.equal(research.documents[0].citationRef, fresh.citationRef)
    assert.equal(documentRequests, 2)
    const searchable = JSON.parse(await tool.cache_search.execute({ query: 'unique-cache-evidence' }, context()))
    assert.equal(searchable.documents[0].url, target)
    assert.equal(searchable.documents[0].citationRef, fresh.citationRef)
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(fetchPage(target, { abort: controller.signal }), /cancelled/i)
    now += 60000
    assert.equal((await fetchPage(target)).cached, undefined)
    assert.equal(documentRequests, 3)
  })
})

test('默认实时抓取，带查询参数和禁止缓存的响应不进入正文缓存', async () => {
  const defaultPlugin = await FreeSearchPlugin({}, { extraTools: true })
  const enabledPlugin = await FreeSearchPlugin({}, { extraTools: true, fetchCacheTtl: 5 })
  assert.equal(internals.cfg({ fetchCacheTtl: 9 }).fetchCacheTtl, 5)
  assert.equal(internals.cfg({ fetchCacheTtl: 'invalid' }).fetchCacheTtl, 0)
  let calls = 0
  await withFetch(async url => {
    calls++
    if (String(url).endsWith('/private-redirect')) return new Response(null, { status: 302, headers: { location: '/landing', 'cache-control': 'no-store' } })
    const headers = { 'content-type': 'text/plain' }
    if (String(url).endsWith('/private')) headers['cache-control'] = 'private, no-store'
    return new Response('private-marker '.repeat(30), { headers })
  }, async () => {
    const base = 'https://93.184.216.34'
    for (const path of ['/ordinary', '/ordinary']) {
      const result = JSON.parse(await defaultPlugin.tool.web_fetch.execute({ url: base + path }, context()))
      assert.equal(result.cached, undefined)
    }
    assert.equal(calls, 2)
    const searchable = JSON.parse(await defaultPlugin.tool.cache_search.execute({ query: 'private-marker' }, context()))
    assert.deepEqual(searchable.documents.map(page => page.url), [base + '/ordinary'])
    for (const path of ['/token?q=value', '/private', '/private-redirect', '/token?q=value', '/private', '/private-redirect']) {
      const result = JSON.parse(await enabledPlugin.tool.web_fetch.execute({ url: base + path }, context()))
      assert.equal(result.cached, undefined)
    }
    assert.equal(calls, 10)
    const after = JSON.parse(await enabledPlugin.tool.cache_search.execute({ query: 'private-marker' }, context()))
    assert.deepEqual(after.documents.map(page => page.url), [base + '/ordinary'])
  })
})

test('DDG Lite 支持单引号 class 与 href 在前的网页结构', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['ddg-lite'],mode:'ddg-lite',extraTools:true})
  await withFetch(async()=>new Response('<a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fddg" class=\'result-link\'>DDG source</a>'),async()=>{
    const r=JSON.parse(await tool.web_search.execute({query:'ddg parser test 8'},context()))
    assert.equal(r.results[0].url,'https://example.com/ddg')
  })
})

test('Bing 结果解包跳转链接并返回真实来源', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['bing'],mode:'bing',extraTools:true})
  const encoded=Buffer.from('https://example.com/source').toString('base64url')
  await withFetch(async()=>new Response(`<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?u=a1${encoded}">Actual result</a></h2><p>source text</p></li>`),async()=>{
    const r=JSON.parse(await tool.web_search.execute({query:'bing parser test 9'},context()))
    assert.equal(r.results[0].url,'https://example.com/source')
  })
})

test('31 个密钥来源均默认关闭，注册为独立搜索 API 且要求密钥', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[]})
  const keyed=['brave','zhipu','serpbase','serper','serply','outcrawl','specstream','tapline','searchapi','serpapi','deepseek-tools','deepseek-official','perplexity','tinyfish','jina','baidu','doubao','kimi','aliyun','metaso','yuanbao','webz','google','yandex','zhihu-global','zhihu-site','openai','gemini','claude','bocha','linkup']
  for(const id of keyed){
    assert.equal(hooks.search[id].keyOptional,false,id)
    assert.match(hooks.search[id].keysURL,/^https:\/\//,id)
  }
  assert.equal(hooks.search.free.keyOptional,true)
  const aggregateIds=['bing','ddg','ddg-lite','searxng','degoog','so360','baidu-html','sogou','wechat','toutiao','so360-baike','so360-image','so360-news','wikipedia','github','hackernews','npm','pypi','hex','openlibrary','crossref','arxiv','anysearch','tavily','firecrawl','you','exa','parallel','keenable','agy']
  assert.equal(Object.keys(hooks.search).length,aggregateIds.length+10+keyed.length+1)
  await withFetch(async()=>{throw Error('network must not be called')},async()=>{
    for(const id of keyed)await assert.rejects(hooks.search[id].execute({query:'missing key',count:1,key:''},context()),/requires an API key/)
  })
})

test('所有 search / tool ID 都符合 Magpie 宿主命名规则，避免被静默丢弃', async () => {
  const hooks = await FreeSearchPlugin({}, { enabled: [], extraTools: true })
  // Magpie plugin-host: SEARCH_ID = /^[a-z0-9][a-z0-9-]{0,31}$/ and TOOL_NAME = /^[A-Za-z0-9_-]{1,48}$/
  const HOST_SEARCH_ID = /^[a-z0-9][a-z0-9-]{0,31}$/
  const HOST_TOOL_NAME = /^[A-Za-z0-9_-]{1,48}$/
  const badSearch = Object.keys(hooks.search).filter(id => !HOST_SEARCH_ID.test(id))
  assert.deepEqual(badSearch, [], `search ids rejected by Magpie host: ${badSearch.join(', ')}`)
  const badTools = Object.keys(hooks.tool).filter(id => !HOST_TOOL_NAME.test(id))
  assert.deepEqual(badTools, [], `tool names rejected by Magpie host: ${badTools.join(', ')}`)
  assert.ok(hooks.search['zhihu-global'] && hooks.search['zhihu-site'], 'Zhihu sources stay registered')
  assert.equal(hooks.search['zhihu-global'].keyOptional, false)
  assert.equal(hooks.search['zhihu-site'].keyOptional, false)
})

const keyedCases = [
  ['brave',()=>json({web:{results:[{url:'https://example.com/brave',title:'Brave source',description:'brave snippet',page_age:'2026-01-02T00:00:00Z'}]}}),init=>init.headers['x-subscription-token']==='stored-key'&&String(init.body||'')==='',/example\.com\/brave/],
  ['zhipu',()=>json({search_result:[{link:'https://example.com/zhipu',title:'Zhipu source',content:'zhipu snippet',publish_date:'2026-01-03'}]}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).search_query==='native fixture',/example\.com\/zhipu/],
  ['serpbase',()=>json({status:0,organic:[{link:'https://example.com/serpbase',title:'SerpBase source',snippet:'serpbase snippet'}]}),init=>init.headers['X-API-Key']==='stored-key'&&JSON.parse(init.body).q==='native fixture',/example\.com\/serpbase/],
  ['serper',()=>json({organic:[{link:'https://example.com/serper',title:'Serper source',snippet:'serper snippet',date:'2026-01-06'}]}),init=>init.headers['X-API-KEY']==='stored-key'&&JSON.parse(init.body).q==='native fixture'&&JSON.parse(init.body).num===1&&JSON.parse(init.body).hl==='en'&&JSON.parse(init.body).gl==='us',/example\.com\/serper/],
  ['serply',()=>json({results:[{link:'https://example.com/serply',title:'Serply source',description:'serply snippet'}]}),init=>init.headers['X-Api-Key']==='stored-key'&&String(init.url).includes('q=native+fixture'),/example\.com\/serply/],
  ['outcrawl',()=>json({hits:[{url:'https://example.com/outcrawl',title:'Outcrawl source',snippet:'outcrawl snippet'}]}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).query==='native fixture',/example\.com\/outcrawl/],
  ['specstream',()=>json({data:{sources:[{url:'https://example.com/specstream',title:'SpecStream source',snippet:'specstream snippet',published:'2026-01-04'}]}}),init=>init.headers.authorization==='Bearer stored-key'&&String(init.url).includes('q=native+fixture'),/example\.com\/specstream/],
  ['tapline',()=>json({results:[{url:'https://example.com/tapline',title:'Tapline source',description:'tapline snippet',published_at:'2026-01-08T00:00:00Z'}]}),init=>init.headers['X-API-Key']==='stored-key'&&String(init.url).includes('query=native+fixture'),/example\.com\/tapline/],
  ['serpapi',()=>json({organic_results:[{link:'https://example.com/serpapi',title:'SerpApi source',snippet:'serpapi snippet',date:'2026-01-09'}]}),init=>{const u=new URL(String(init.url));return u.hostname==='serpapi.com'&&u.pathname==='/search.json'&&u.searchParams.get('engine')==='google'&&u.searchParams.get('q')==='native fixture'&&u.searchParams.get('hl')==='en'&&u.searchParams.get('gl')==='us'&&u.searchParams.get('num')===null&&u.searchParams.get('api_key')==='stored-key'},/example\.com\/serpapi/],
  ['deepseek-tools',()=>json({results:[{url:'https://example.com/deepseek',title:'DeepSeek source',summary:'deepseek summary',snippet:'deepseek snippet',date:'2026-01-05T00:00:00Z'}]}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).query==='native fixture',/example\.com\/deepseek/],
  ['perplexity',()=>json({citations:['https://example.com/perplexity'],choices:[{message:{content:'perplexity answer'}}]}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).model==='sonar',/example\.com\/perplexity/],
  ['tinyfish',()=>json({results:[{url:'https://example.com/tinyfish',title:'TinyFish source',snippet:'tinyfish snippet'}]}),init=>init.headers['X-API-Key']==='stored-key'&&String(init.url).includes('query=native+fixture'),/example\.com\/tinyfish/],
  ['jina',()=>json({data:[{url:'https://example.com/jina',title:'Jina source',description:'jina snippet'}]}),init=>init.headers.authorization==='Bearer stored-key'&&String(init.url).includes('q=native+fixture'),/example\.com\/jina/],
  ['baidu',()=>json({references:[{url:'https://example.com/baidu',title:'Baidu source',content:'baidu snippet'}]}),init=>init.headers.authorization==='Bearer stored-key'&&Array.isArray(JSON.parse(init.body).resource_type_filter),/example\.com\/baidu/],
  ['doubao',()=>json({Result:{WebResults:[{Url:'https://example.com/doubao',Title:'Doubao source',Summary:'doubao snippet'}]}}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).SearchType==='web',/example\.com\/doubao/],
  ['kimi',()=>json({search_results:[{url:'https://example.com/kimi',title:'Kimi source',chunks:[{text:'kimi snippet'}]}]}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).text_query==='native fixture',/example\.com\/kimi/],
  ['aliyun',()=>json({result:{content:[{type:'text',text:JSON.stringify({pages:[{url:'https://example.com/aliyun',title:'Aliyun source',snippet:'aliyun snippet'}]})}]}}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).params.name==='search_pro',/example\.com\/aliyun/],
  ['metaso',()=>json({webpages:[{link:'https://example.com/metaso',title:'Metaso source',summary:'metaso snippet'}]}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).scope==='webpage',/example\.com\/metaso/],
  ['yuanbao',()=>json({Response:{Pages:[JSON.stringify({url:'https://example.com/yuanbao',title:'Yuanbao source',passage:'yuanbao snippet'})]}}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).Query==='native fixture',/example\.com\/yuanbao/],
  ['webz',()=>json({posts:[{url:'https://example.com/webz',title:'Webz source',summary:'webz snippet',published:'2026-01-07T10:00:00Z',thread:{site:'example.com'}}]}),init=>init.headers.authorization==='Bearer stored-key'&&!String(init.url).includes('stored-key')&&String(init.url).includes('/api/news?')&&String(init.url).includes('sort=relevancy'),/example\.com\/webz/],
  ['bocha',()=>json({code:200,data:{webPages:{value:[{name:'Bocha source',url:'https://example.com/bocha',summary:'bocha snippet',datePublished:'2026-01-05T00:00:00Z'}]}}}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).query==='native fixture'&&JSON.parse(init.body).freshness==='noLimit'&&JSON.parse(init.body).count===1&&JSON.parse(init.body).summary===true,/example\.com\/bocha/],
  ['linkup',()=>json({results:[{name:'Linkup source',url:'https://example.com/linkup',content:'linkup snippet',publishedAt:'2026-01-06T00:00:00Z'}]}),init=>init.headers.authorization==='Bearer stored-key'&&JSON.parse(init.body).q==='native fixture'&&JSON.parse(init.body).depth==='standard'&&JSON.parse(init.body).outputType==='searchResults'&&JSON.parse(init.body).maxResults===1,/example\.com\/linkup/],
]

for(const [id,mock,check,urlPattern] of keyedCases){
  test(`${id} 离线响应可解析并正确携带鉴权`,async()=>{
    const hooks=await FreeSearchPlugin({},{enabled:[]})
    let requestInfo=null
    await withFetch(async (url,init)=>{requestInfo={url:String(url),...init};return mock()},async()=>{
      const pages=await hooks.search[id].execute({query:'native fixture',count:1,key:'stored-key'},context())
      assert.ok(check(requestInfo),`${id} request shape`)
      assert.equal(pages.length,1,id)
      assert.match(pages[0].url,urlPattern,id)
      assert.equal(pages[0].age.includes('2026-01'),id==='brave'||id==='zhipu'||id==='serper'||id==='specstream'||id==='tapline'||id==='serpapi'||id==='deepseek-tools'||id==='webz'||id==='bocha'||id==='linkup')
    })
  })
}

test('SearchApi 使用 Google SERP 接口、时间过滤并解析跳转 token', async()=>{
  const hooks=await FreeSearchPlugin({},{enabled:[]})
  const calls=[]
  await withFetch(async (url,init)=>{
    calls.push({url:String(url),init})
    if(String(url).includes('engine=google_resolve'))return json({results:[{id:'0',link:'https://example.com/resolved'}]})
    return json({organic_results:[
      {link:'https://www.google.com/goto?url=encrypted',link_token:'TOKEN_A',title:'Wrapped source',snippet:'wrapped snippet',date:'Jan 2, 2026'},
      {link:'https://example.com/direct',title:'Direct source',snippet:'direct snippet',date:'Jan 3, 2026'},
    ]})
  },async()=>{
    const pages=await hooks.search.searchapi.execute({query:'native fixture',count:2,timeRange:'week',key:'stored-key'},context())
    assert.equal(pages.length,2)
    assert.equal(pages[0].url,'https://example.com/resolved')
    assert.equal(pages[0].age,'2026-01-02')
    assert.equal(pages[1].url,'https://example.com/direct')
    assert.equal(pages[1].age,'2026-01-03')
  })
  assert.equal(calls.length,2)
  const search=new URL(calls[0].url)
  assert.equal(search.searchParams.get('engine'),'google')
  assert.equal(search.searchParams.get('num'),'2')
  assert.equal(search.searchParams.get('hl'),'en')
  assert.equal(search.searchParams.get('gl'),'us')
  assert.equal(search.searchParams.get('time_period'),'last_week')
  assert.equal(calls[0].init.headers.authorization,'Bearer stored-key')
  const resolve=new URL(calls[1].url)
  assert.equal(resolve.searchParams.get('engine'),'google_resolve')
  assert.deepEqual(JSON.parse(calls[1].init.body).results,[{link_token:'TOKEN_A',id:'0'}])

  await withFetch(async (url)=>{
    if(String(url).includes('engine=google_resolve'))return new Response('resolve unavailable',{status:500})
    return json({organic_results:[{link:'https://www.google.com/goto?url=fallback',link_token:'TOKEN_B',title:'Fallback',snippet:'kept'}]})
  },async()=>{
    const pages=await hooks.search.searchapi.execute({query:'native fixture fallback',count:1,key:'stored-key'},context())
    assert.equal(pages[0].url,'https://www.google.com/goto?url=fallback')
  })
})

test('SerpApi 使用 Google SERP 接口、tbs 时间过滤并脱敏密钥', async()=>{
  const hooks=await FreeSearchPlugin({},{enabled:[]})
  const calls=[]
  await withFetch(async (url,init)=>{
    calls.push({url:String(url),init})
    return json({organic_results:[
      {link:'https://example.com/serpapi-one',title:'SerpApi source',snippet:'serpapi snippet',date:'Dec 1, 2026'},
      {link:'https://example.com/serpapi-two',title:'SerpApi second',snippet:'second snippet',date:'3 days ago'},
    ]})
  },async()=>{
    const pages=await hooks.search.serpapi.execute({query:'native fixture',count:2,timeRange:'week',key:'stored-key'},context())
    assert.equal(pages.length,2)
    assert.equal(pages[0].url,'https://example.com/serpapi-one')
    assert.equal(pages[0].age,'2026-12-01')
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(pages[1].age))
  })
  assert.equal(calls.length,1,'SerpApi 不做二次解析请求')
  const search=new URL(calls[0].url)
  assert.equal(search.origin+search.pathname,'https://serpapi.com/search.json')
  assert.equal(search.searchParams.get('engine'),'google')
  assert.equal(search.searchParams.get('q'),'native fixture')
  assert.equal(search.searchParams.get('hl'),'en')
  assert.equal(search.searchParams.get('gl'),'us')
  assert.equal(search.searchParams.get('num'),null,'SerpApi 不支持 num 参数')
  assert.equal(search.searchParams.get('tbs'),'qdr:w')
  assert.equal(search.searchParams.get('api_key'),'stored-key')
  assert.equal(calls[0].init.redirect,'error')

  await withFetch(async ()=>{
    const error=new Error('fetch failed: https://serpapi.com/search.json?api_key=stored-key')
    throw error
  },async()=>{
    await assert.rejects(hooks.search.serpapi.execute({query:'native fixture failure',count:1,key:'stored-key'},context()),error=>{
      assert.ok(!String(error.message).includes('stored-key'),'错误信息不得包含密钥')
      assert.match(String(error.message),/SerpApi request failed/)
      return true
    })
  })

  await withFetch(async ()=>new Response('{"error":"Invalid API key"}',{status:401}),async()=>{
    await assert.rejects(hooks.search.serpapi.execute({query:'native fixture unauthorized',count:1,key:'stored-key'},context()),/SerpApi API key is invalid \(HTTP 401\)/)
  })
})

test('Tapline 时间过滤映射为 freshness，密钥只走请求头', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[]})
  let request=null
  await withFetch(async (url,init)=>{request={url:String(url),headers:init.headers};return json({results:[{url:'https://example.com/tapline-time',title:'Tapline time',description:'snippet',published_at:'2026-01-08'}]})},async()=>{
    const pages=await hooks.search.tapline.execute({query:'tapline time',count:1,timeRange:'week',key:'stored-key'},context())
    assert.equal(pages[0].url,'https://example.com/tapline-time')
  })
  const u=new URL(request.url)
  assert.equal(u.searchParams.get('freshness'),'past_week')
  assert.equal(u.searchParams.get('query'),'tapline time')
  assert.equal(request.headers['X-API-Key'],'stored-key')
  assert.ok(!request.url.includes('stored-key'))
})

test('Exa 免密钥 MCP 结果按请求的时间窗过滤', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:['exa']})
  const fresh=new Date().toISOString().slice(0,10)
  const body=text=>JSON.stringify({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text}]}})
  const content=`Title: Old\nURL: https://example.com/old\nPublished: 2020-01-01\nHighlights:\nold\n\nTitle: Fresh\nURL: https://example.com/fresh\nPublished: ${fresh}\nHighlights:\nfresh`
  let requested=''
  await withFetch(async url=>{requested=String(url);return new Response(body(content),{headers:{'content-type':'application/json'}})},async()=>{
    const pages=await hooks.search.exa.execute({query:'exa time window',count:5,key:'',timeRange:'week'},context())
    assert.deepEqual(pages.map(x=>x.url),['https://example.com/fresh'])
    assert.equal(new URL(requested).searchParams.get('dynamicHighlights'),'true')
  })
  await withFetch(async()=>new Response(body(content),{headers:{'content-type':'application/json'}}),async()=>{
    const pages=await hooks.search.exa.execute({query:'exa no time window',count:5,key:''},context())
    assert.deepEqual(pages.map(x=>x.url),['https://example.com/old','https://example.com/fresh'])
  })
})

test('Exa 免密钥 MCP 的 HTTP 200 限流文本按 429 处理，并能在 keyed 回退中恢复', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:['exa']})
  const rateBody=JSON.stringify({jsonrpc:'2.0',id:1,result:{isError:true,content:[{type:'text',text:"You've hit Exa's free MCP rate limit. Sign in to a free Exa account for dedicated rate limits."}]}})
  const restBody=JSON.stringify({results:[{url:'https://example.com/exa-keyed',title:'Exa keyed',highlights:['keyed snippet'],publishedDate:'2026-01-05'}]})
  await withFetch(async()=>new Response(rateBody,{headers:{'content-type':'application/json'}}),async()=>{
    await assert.rejects(hooks.search.exa.execute({query:'exa rate limited',count:1,key:''},context()),/Exa MCP rate limit \(HTTP 429\)/)
  })
  internals.resetRuntimeCaches()
  const plainRateBody=JSON.stringify({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text:'Too many requests: free MCP rate limit reached.'}]}})
  await withFetch(async()=>new Response(plainRateBody,{headers:{'content-type':'application/json'}}),async()=>{
    await assert.rejects(hooks.search.exa.execute({query:'exa plain rate limited',count:1,key:''},context()),/Exa MCP rate limit \(HTTP 429\)/)
  })
  internals.resetRuntimeCaches()
  const calls=[]
  await withFetch(async (url,init)=>{
    calls.push({url:String(url),auth:init.headers.authorization})
    if(String(url).includes('mcp.exa.ai')) return new Response(rateBody,{headers:{'content-type':'application/json'}})
    if(String(url).includes('api.exa.ai')) return new Response(restBody,{headers:{'content-type':'application/json'}})
    throw Error(`unexpected ${url}`)
  },async()=>{
    const pages=await hooks.search.exa.execute({query:'exa keyless fallback',count:1,key:'exa-test-key'},context())
    assert.equal(calls.length,2)
    assert.equal(calls[0].auth,undefined)
    assert.equal(calls[1].auth,'Bearer exa-test-key')
    assert.deepEqual(pages.map(x=>x.url),['https://example.com/exa-keyed'])
  })
})

test('Bocha / Linkup 密钥来源错误分类与响应结构', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[]})
  for(const [id,status,pattern] of [['bocha',401,/Bocha API key is invalid \(HTTP 401\)/],['bocha',402,/Bocha balance exhausted \(HTTP 402\)/],['bocha',429,/Bocha rate limit exceeded \(HTTP 429\)/],['linkup',401,/Linkup API key is invalid \(HTTP 401\)/],['linkup',402,/Linkup credit exhausted \(HTTP 402\)/],['linkup',429,/Linkup rate limit exceeded \(HTTP 429\)/]]){
    internals.resetRuntimeCaches()
    await withFetch(async()=>new Response('denied',{status}),async()=>{
      await assert.rejects(hooks.search[id].execute({query:'status probe',count:1,key:'stored-key'},context()),pattern)
    })
  }
  internals.resetRuntimeCaches()
  await withFetch(async()=>json({code:400,msg:'bad query'}),async()=>{
    await assert.rejects(hooks.search.bocha.execute({query:'bad bocha',count:1,key:'stored-key'},context()),/Bocha API error \(400\): bad query/)
  })
  let bochaBody=null
  await withFetch(async (_url,init)=>{bochaBody=JSON.parse(init.body);return json({code:200,data:{webPages:{value:[{name:'A',url:'https://example.com/a',summary:'a',datePublished:'2026-01-02T00:00:00Z'},{name:'A dup',url:'https://example.com/a',summary:'dup'}]}}})},async()=>{
    const pages=await hooks.search.bocha.execute({query:'bocha week',count:5,key:'stored-key',timeRange:'week'},context())
    assert.equal(bochaBody.freshness,'oneWeek')
    assert.equal(bochaBody.count,5)
    assert.deepEqual(pages.map(x=>x.url),['https://example.com/a'])
  })
  let linkupBody=null
  await withFetch(async (_url,init)=>{linkupBody=JSON.parse(init.body);return json({results:[{name:'B',url:'https://example.com/b',content:'b',publishedAt:'2026-01-03T00:00:00Z'}]})},async()=>{
    const pages=await hooks.search.linkup.execute({query:'linkup month',count:5,key:'stored-key',timeRange:'month'},context())
    assert.match(linkupBody.fromDate,/^\d{4}-\d{2}-\d{2}$/)
    assert.equal(linkupBody.maxResults,5)
    assert.deepEqual(pages.map(x=>x.url),['https://example.com/b'])
  })
})

test('HTTP 429 错误带 Retry-After 提示', async () => {
  const get=await FreeSearchPlugin({}, {enabled:['openlibrary']})
  await withFetch(async()=>new Response('rate limited',{status:429,headers:{'retry-after':'33'}}),async()=>{
    await assert.rejects(get.search.openlibrary.execute({query:'retry after get',count:1,key:''},context()),/HTTP 429 retry-after: 33s/)
  })
  const post=await FreeSearchPlugin({}, {enabled:[]})
  await withFetch(async()=>new Response('rate limited',{status:429,headers:{'retry-after':'Wed, 21 Oct 2026 07:28:00 GMT'}}),async()=>{
    await assert.rejects(post.search.serper.execute({query:'retry after post',count:1,key:'retry-after-post-key'},context()),/HTTP 429 retry-after: Wed, 21 Oct 2026 07:28:00 GMT/)
  })
})

test('DeepSeek 质量分原样透传，可选最低分过滤且过滤为空时明确报错', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[],deepseekMinScore:0})
  const rows=[{url:'https://example.com/ds-high',title:'High',summary:'high text',rerank_score:2.4,authority:3,site_name:'example.com'},{url:'https://example.com/ds-low',title:'Low',snippet:'low text',rerank_score:0.4,authority:-1}]
  await withFetch(async()=>json({results:rows}),async()=>{
    const pages=await hooks.search['deepseek-tools'].execute({query:'deepseek quality',count:2,key:'stored-key'},context())
    assert.equal(pages.length,2)
    assert.match(pages[0].text,/score 2\.4 · authority 3/)
    assert.match(pages[1].text,/score 0\.4 · authority -1/)
    assert.ok(!pages[0].text.includes('score 2.400000'))
  })
  const filtered=await FreeSearchPlugin({}, {enabled:[],deepseekMinScore:1.5})
  await withFetch(async()=>json({results:rows}),async()=>{
    const pages=await filtered.search['deepseek-tools'].execute({query:'deepseek quality high',count:2,key:'stored-key'},context())
    assert.equal(pages.length,1)
    assert.equal(pages[0].url,'https://example.com/ds-high')
  })
  const empty=await FreeSearchPlugin({}, {enabled:[],deepseekMinScore:2.5})
  await withFetch(async()=>json({results:rows}),async()=>{
    await assert.rejects(empty.search['deepseek-tools'].execute({query:'deepseek quality none',count:2,key:'stored-key'},context()),/none of the 2 candidates reached rerank_score 2\.5/)
  })
})

test('Webz.io 新闻搜索：毫秒时间窗、31 天历史标记与 Bearer 鉴权', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[]})
  let requested=''
  await withFetch(async url=>{requested=String(url);return json({posts:[{url:'https://example.com/webz-range',title:'Webz range',summary:'range snippet',published:'2026-02-01T00:00:00Z'}]})},async()=>{
    const pages=await hooks.search.webz.execute({query:'webz range',count:5,key:'stored-key'},context())
    assert.equal(pages.length,1)
    assert.equal(pages[0].age,'2026-02-01')
    const u=new URL(requested)
    assert.equal(u.pathname,'/api/news')
    assert.equal(u.searchParams.get('size'),'5')
    assert.equal(u.searchParams.get('sort'),'relevancy')
    assert.equal(u.searchParams.get('allowNewsHistory'),null)
    assert.ok(Math.abs(Number(u.searchParams.get('ts'))-(Date.now()-31*86400000))<60000)
  })
  await withFetch(async()=>json({not_posts:[]}),async()=>{
    await assert.rejects(hooks.search.webz.execute({query:'webz malformed',count:1,key:'stored-key'},context()),/no posts array/)
  })
})

test('新增密钥来源不进入聚合默认池或语言池', async () => {
  const hooks=await FreeSearchPlugin({},{enabled:['brave','tapline','npm'],mode:'multi',enPool:['brave','tapline','npm'],extraTools:true})
  const {tool}=hooks
  await withFetch(async url=>String(url).includes('npmjs.org')?json(npmData):json({web:{results:[]}}),async()=>{
    const r=JSON.parse(await tool.multi_search.execute({query:'aggregate isolation'},context()))
    assert.ok(r.engines.includes('npm'))
    assert.ok(!r.engines.includes('brave'))
    assert.ok(!r.engines.includes('tapline'))
  })
  assert.equal(hooks.search.free.keyOptional,true)
})

test('Serper 结果缺少密钥时不联网，且不进入聚合池', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:['serper','npm'],mode:'multi',enPool:['serper','npm'],extraTools:true})
  assert.equal(hooks.search.serper.keyOptional,false)
  await withFetch(async()=>{throw Error('network must not be called')},async()=>{
    await assert.rejects(hooks.search.serper.execute({query:'serper without key',count:1,key:''},context()),/requires an API key/)
  })
  await withFetch(async url=>String(url).includes('npmjs.org')?json(npmData):json({organic:[]}),async()=>{
    const r=JSON.parse(await hooks.tool.multi_search.execute({query:'serper aggregate isolation'},context()))
    assert.ok(r.engines.includes('npm'))
    assert.ok(!r.engines.includes('serper'))
  })
})

test('Tavily 自定义端点规范化，只把密钥发往该地址', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[],keylessFirst:false})
  assert.equal(hooks.search.tavily.url,true)
  let requested=''
  await withFetch(async (url,init)=>{requested=String(url);return json({results:[{url:'https://example.com/tavily-custom',title:'Custom Tavily',content:'custom snippet'}]})},async()=>{
    const pages=await hooks.search.tavily.execute({query:'tavily custom endpoint',count:1,key:'stored-key',url:'https://search.example.com/tavily?token=1#frag'},context())
    assert.equal(requested,'https://search.example.com/tavily/search')
    assert.equal(pages[0].title,'Custom Tavily')
  })
  await withFetch(async()=>{throw Error('network must not be called')},async()=>{
    await assert.rejects(hooks.search.tavily.execute({query:'tavily bad scheme',count:1,key:'stored-key',url:'ftp://search.example.com'},context()),/http\(s\)/)
    await assert.rejects(hooks.search.tavily.execute({query:'tavily bad credentials',count:1,key:'stored-key',url:'https://user:secret@search.example.com'},context()),/credential-free/)
  })
})

test('网页抓取先剥离脚本样式等噪声，正文预算留给内容', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['npm'],mode:'npm',extraTools:true})
  const noise='x'.repeat(20000)
  const html='<html><head><style>'+noise+'</style><script>SCRIPT_NOISE</script></head><body><!--HTML_COMMENT--><noscript>NOSCRIPT_NOISE</noscript><template>TEMPLATE_NOISE</template><p>UNIQUE BODY TEXT</p><img src="data:image/png;base64,'+'A'.repeat(600)+'"></body></html>'
  await withFetch(async()=>new Response(html,{status:200,headers:{'content-type':'text/html'}}),async()=>{
    const r=JSON.parse(await tool.web_fetch.execute({url:'https://93.184.216.34/slim'},context()))
    assert.match(r.content,/UNIQUE BODY TEXT/)
    assert.ok(!r.content.includes('SCRIPT_NOISE'))
    assert.ok(!r.content.includes('NOSCRIPT_NOISE'))
    assert.ok(!r.content.includes('TEMPLATE_NOISE'))
    assert.ok(!r.content.includes('HTML_COMMENT'))
    assert.ok(!r.content.includes('xxxx'))
  })
})

test('抓取正文抽取默认关闭，开启后剔除导航、侧栏与页脚', async () => {
  const page='<html><body><nav class="navbar"><a href="/">NAV_LINK_TEXT</a></nav><div class="sidebar">'+'SIDEBAR_TEXT '.repeat(30)+'</div><article><h1>Title</h1><p>'+'MAIN_CONTENT_SENTENCE '.repeat(30)+'</p></article><footer>FOOTER_TEXT</footer></body></html>'
  const plain=await FreeSearchPlugin({},{enabled:['npm'],mode:'npm',extraTools:true})
  await withFetch(async()=>new Response(page,{status:200,headers:{'content-type':'text/html'}}),async()=>{
    const r=JSON.parse(await plain.tool.web_fetch.execute({url:'https://93.184.216.34/plain'},context()))
    assert.match(r.content,/NAV_LINK_TEXT/)
    assert.match(r.content,/MAIN_CONTENT_SENTENCE/)
  })
  const extracted=await FreeSearchPlugin({},{enabled:['npm'],mode:'npm',extraTools:true,extract:'simple'})
  await withFetch(async()=>new Response(page,{status:200,headers:{'content-type':'text/html'}}),async()=>{
    const r=JSON.parse(await extracted.tool.web_fetch.execute({url:'https://93.184.216.34/extract'},context()))
    assert.match(r.content,/MAIN_CONTENT_SENTENCE/)
    assert.ok(!r.content.includes('NAV_LINK_TEXT'))
    assert.ok(!r.content.includes('SIDEBAR_TEXT'))
    assert.ok(!r.content.includes('FOOTER_TEXT'))
  })
})

test('代码块里的内联标注标签保留标识符，正文内的悬浮按钮仍然整块删除', async () => {
  const page='<html><body><div class="toolbar"><button>TOOLBAR_BUTTON</button></div><article><p>'+'ARTICLE_TEXT '.repeat(40)+'</p><pre><code>const <span> {</span><button class="twoslash-hover">createServer</button><span> }</span> = require(&#x27;node:http&#x27;)<span>;</span></code></pre></article></body></html>'
  const hooks=await FreeSearchPlugin({},{enabled:['npm'],mode:'npm',extraTools:true,extract:'simple'})
  await withFetch(async()=>new Response(page,{status:200,headers:{'content-type':'text/html'}}),async()=>{
    const r=JSON.parse(await hooks.tool.web_fetch.execute({url:'https://93.184.216.34/code'},context()))
    assert.match(r.content,/createServer/)
    assert.match(r.content,/ARTICLE_TEXT/)
    assert.ok(!r.content.includes('TOOLBAR_BUTTON'))
  })
})

test('正文抽取失败时回退原始内容，短页面不受影响', async () => {
  const short='<html><body><nav>SHORT_NAV</nav><p>tiny page</p></body></html>'
  const plugin=await FreeSearchPlugin({},{enabled:['npm'],mode:'npm',extraTools:true,extract:'simple'})
  await withFetch(async()=>new Response(short,{status:200,headers:{'content-type':'text/html'}}),async()=>{
    const r=JSON.parse(await plugin.tool.web_fetch.execute({url:'https://93.184.216.34/tiny'},context()))
    assert.match(r.content,/SHORT_NAV/)
    assert.match(r.content,/tiny page/)
  })
})

test('正文为空的页面判为抓取失败，不计入 research 证据', async () => {
  const {tool}=await FreeSearchPlugin({},{enabled:['npm'],mode:'multi',enPool:['npm'],extraTools:true})
  const shell='<html><head><script>boot()</script><style>body{}</style></head><body><div id="app"></div></body></html>'
  await withFetch(async url => String(url).includes('npmjs.org')
    ? json({objects:[{package:{name:'shell',version:'1.0',links:{npm:'https://93.184.216.34/shell'}}}]})
    : new Response(shell,{status:200,headers:{'content-type':'text/html'}}),async()=>{
      await assert.rejects(tool.web_fetch.execute({url:'https://93.184.216.34/shell'},context()),/no readable text/)
      const r=JSON.parse(await tool.research.execute({question:'shell page 11',depth:1},context()))
      assert.equal(r.documents.length,0)
      assert.equal(r.evidenceQuality,'insufficient')
      assert.ok(r.notes.some(note=>/no readable text/.test(note)))
    })
})

const makeExtractStub = () => {
  const dir = mkdtempSync(join(tmpdir(), 'mfs-extract-cli-'))
  const stub = join(dir, 'stub.cjs')
  writeFileSync(stub, [
    "const fs = require('node:fs')",
    "const args = process.argv.slice(2)",
    "const mode = args[0] || 'ok'",
    "const flag = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : '' }",
    "const record = (name, text) => { const file = flag(name); if (file) fs.writeFileSync(file, text) }",
    "process.stdin.setEncoding('utf8')",
    "let input = ''",
    ";(async () => {",
    "  for await (const chunk of process.stdin) input += chunk",
    "  record('--stdin', input)",
    "  record('--env', JSON.stringify(process.env))",
    "  record('--argv', JSON.stringify(args))",
    "  if (mode === 'hang') { setInterval(() => {}, 1000); return }",
    "  if (mode === 'short') { process.stdout.write('tiny'); return }",
    "  if (mode === 'exit') { process.stdout.write('unused '.repeat(60)); process.exitCode = 2; return }",
    "  process.stdout.write(flag('--text') || ('CLI-EXTRACT-OK ' + '正文 '.repeat(160)))",
    "})()",
  ].join('\n'))
  return { dir, stub, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('minimalExtractEnv 只保留启动所需的白名单变量，隔离宿主凭据与代理', () => {
  const env = minimalExtractEnv({
    PATH: '/usr/bin',
    Path: 'C:\\Windows\\System32',
    SYSTEMROOT: 'C:\\Windows',
    LANG: 'zh_CN.UTF-8',
    FREE_SEARCH_TEST_SECRET: 'dummy-secret-token',
    HTTP_PROXY: 'http://proxyuser:pw@proxy.invalid',
    HTTPS_PROXY: 'http://proxyuser:pw@proxy.invalid',
    OPENAI_API_KEY: 'sk-test',
    NODE_OPTIONS: '--inspect',
    UNDEFINED_VALUE: undefined,
  })
  assert.deepEqual(new Set(Object.keys(env)), new Set(['PATH', 'Path', 'SYSTEMROOT', 'LANG']))
  assert.equal(env.PATH, '/usr/bin')
  assert.equal(env.FREE_SEARCH_TEST_SECRET, undefined)
  assert.equal(env.HTTP_PROXY, undefined)
  assert.ok(!JSON.stringify(env).includes('dummy-secret-token'))
  assert.ok(!JSON.stringify(env).includes('http://proxyuser:pw@proxy.invalid'))
})

test('runExtractCli 拒绝空命令与缺失命令，并区分过短输出、超时和取消', async () => {
  const stub = makeExtractStub()
  try {
    assert.deepEqual(await runExtractCli({ command: '' }), { ok: false, reason: 'empty-command' })
    const missing = await runExtractCli({ command: join(stub.dir, 'missing-command-xyz'), args: [] })
    assert.equal(missing.ok, false)
    assert.equal(missing.reason, 'not-found')
    const short = await runExtractCli({ command: process.execPath, args: [stub.stub, 'short'], html: '<p>x</p>', timeoutMs: 5000 })
    assert.equal(short.ok, false)
    assert.equal(short.reason, 'too-short')
    const failed = await runExtractCli({ command: process.execPath, args: [stub.stub, 'exit'], timeoutMs: 5000 })
    assert.equal(failed.ok, false)
    assert.equal(failed.reason, 'nonzero')
    assert.equal(failed.exitCode, 2)
    const started = Date.now()
    const timedOut = await runExtractCli({ command: process.execPath, args: [stub.stub, 'hang'], timeoutMs: 400 })
    assert.equal(timedOut.ok, false)
    assert.equal(timedOut.reason, 'timeout')
    assert.ok(Date.now() - started < 5000)
    const ctrl = new AbortController()
    setTimeout(() => ctrl.abort(), 80)
    const cancelled = await runExtractCli({ command: process.execPath, args: [stub.stub, 'hang'], signal: ctrl.signal, timeoutMs: 5000 })
    assert.equal(cancelled.ok, false)
    assert.equal(cancelled.reason, 'cancelled')
  } finally { stub.cleanup() }
})

test('web_fetch 在 extract=cli 时把精简 HTML 经 stdin 交给外部命令并只继承最小环境', async () => {
  const stub = makeExtractStub()
  const saved = process.env.FREE_SEARCH_TEST_SECRET
  process.env.FREE_SEARCH_TEST_SECRET = 'dummy-secret-token'
  try {
    const stdinFile = join(stub.dir, 'stdin.txt')
    const envFile = join(stub.dir, 'env.json')
    const argvFile = join(stub.dir, 'argv.json')
    const marker = 'CLI-EXTRACT-MARKER ' + 'external extract '.repeat(40)
    const page = '<html><head><script>SCRIPT_NOISE</script></head><body><nav>NAV_ONLY</nav><article><p>' + 'CLI BODY SENTENCE '.repeat(40) + '</p></article></body></html>'
    const plugin = await FreeSearchPlugin({}, {
      enabled: ['npm'], mode: 'npm', extraTools: true, extract: 'cli',
      extractCommand: process.execPath,
      extractArgs: [stub.stub, 'ok', '--stdin', stdinFile, '--env', envFile, '--argv', argvFile, '--text', marker],
    })
    await withFetch(async () => new Response(page, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }), async () => {
      const r = JSON.parse(await plugin.tool.web_fetch.execute({ url: 'https://93.184.216.34/cli' }, context()))
      assert.match(r.content, /CLI-EXTRACT-MARKER/)
      assert.ok(!r.content.includes('CLI BODY SENTENCE'))
    })
    const stdin = readFileSync(stdinFile, 'utf8')
    assert.match(stdin, /CLI BODY SENTENCE/)
    assert.ok(!stdin.includes('SCRIPT_NOISE'))
    const recordedEnv = JSON.parse(readFileSync(envFile, 'utf8'))
    // Windows libuv 会为子进程补充少量系统变量（如 HOMEDRIVE）；这里核对凭据与代理未泄漏、PATH 仍存在。
    assert.equal(recordedEnv.FREE_SEARCH_TEST_SECRET, undefined)
    assert.equal(recordedEnv.HTTP_PROXY, undefined)
    assert.equal(recordedEnv.HTTPS_PROXY, undefined)
    assert.equal(recordedEnv.OPENAI_API_KEY, undefined)
    assert.ok(Object.keys(recordedEnv).some(key => key.toUpperCase() === 'PATH'))
    assert.ok(!JSON.stringify(recordedEnv).includes('dummy-secret-token'))
    const recordedArgv = JSON.parse(readFileSync(argvFile, 'utf8'))
    assert.equal(recordedArgv[0], 'ok')
    assert.equal(recordedArgv[1], '--stdin')
    assert.equal(recordedArgv[2], stdinFile)
  } finally {
    if (saved === undefined) delete process.env.FREE_SEARCH_TEST_SECRET
    else process.env.FREE_SEARCH_TEST_SECRET = saved
    stub.cleanup()
  }
})

test('extract=cli 命令失败、输出过短或非 HTML 时回退且不报错', async () => {
  const stub = makeExtractStub()
  try {
    const page = '<html><body><nav>NAV_MARKER</nav><article><p>' + 'FALLBACK BODY '.repeat(40) + '</p></article></body></html>'
    for (const [command, args] of [[join(stub.dir, 'not-found-cli'), []], [process.execPath, [stub.stub, 'short']], [process.execPath, [stub.stub, 'exit']]]) {
      const plugin = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, extract: 'cli', extractCommand: command, extractArgs: args })
      await withFetch(async () => new Response(page, { status: 200, headers: { 'content-type': 'text/html' } }), async () => {
        const r = JSON.parse(await plugin.tool.web_fetch.execute({ url: 'https://93.184.216.34/fallback' }, context()))
        assert.match(r.content, /FALLBACK BODY/)
        assert.ok(!r.content.includes('NAV_MARKER'))
      })
    }
    const record = join(stub.dir, 'plain-record.txt')
    const plugin = await FreeSearchPlugin({}, {
      enabled: ['npm'], mode: 'npm', extraTools: true, extract: 'cli',
      extractCommand: process.execPath,
      extractArgs: [stub.stub, 'ok', '--stdin', record, '--text', 'CLI-ONLY-MARKER ' + 'x'.repeat(320)],
    })
    await withFetch(async () => new Response('PLAIN_TEXT_BODY '.repeat(40), { status: 200, headers: { 'content-type': 'text/plain' } }), async () => {
      const r = JSON.parse(await plugin.tool.web_fetch.execute({ url: 'https://93.184.216.34/plain.txt' }, context()))
      assert.match(r.content, /PLAIN_TEXT_BODY/)
      assert.ok(!r.content.includes('CLI-ONLY-MARKER'))
    })
    assert.equal(existsSync(record), false)
  } finally { stub.cleanup() }
})

test('web_fetch 在 extract=cli 时调用方取消会中止外部命令', async () => {
  const stub = makeExtractStub()
  try {
    const page = '<html><body><article><p>' + 'CANCEL CLI BODY '.repeat(30) + '</p></article></body></html>'
    const plugin = await FreeSearchPlugin({}, {
      enabled: ['npm'], mode: 'npm', extraTools: true, extract: 'cli',
      extractCommand: process.execPath, extractArgs: [stub.stub, 'hang'],
    })
    await withFetch(async () => new Response(page, { status: 200, headers: { 'content-type': 'text/html' } }), async () => {
      const ctrl = new AbortController()
      const pending = plugin.tool.web_fetch.execute({ url: 'https://93.184.216.34/cancel-cli' }, { abort: ctrl.signal })
      setTimeout(() => ctrl.abort(), 100)
      await assert.rejects(pending, /abort|cancel/i)
    })
  } finally { stub.cleanup() }
})

test('设置页提供正文抽取三态、CLI 命令参数与单引擎超时，并参与保存快照', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const js = readFileSync(new URL('./page/app.js', import.meta.url), 'utf8')
  const css = readFileSync(new URL('./page/style.css', import.meta.url), 'utf8')
  assert.match(html, /<select id="extract">/)
  assert.match(html, /<option value="off">关闭（仅精简 HTML）<\/option>/)
  assert.match(html, /<option value="simple">内置抽取（simple）<\/option>/)
  assert.match(html, /<option value="cli">外部命令（cli）<\/option>/)
  assert.match(html, /id="extractCommand"/)
  assert.match(html, /id="extractArgs"[^>]*rows="3"/)
  assert.match(html, /class="row extract-cli" hidden/)
  assert.match(html, /id="engineTimeoutMs"[^>]*max="60000"/)
  assert.match(js, /engineTimeoutMs:0/)
  assert.match(js, /extractCommand:''/)
  assert.match(js, /extractArgs:\[\]/)
  assert.match(js, /extract: \$\('extract'\)\.value/)
  assert.match(js, /extractCommand: \$\('extractCommand'\)\.value/)
  assert.match(js, /extractArgs: \$\('extractArgs'\)\.value/)
  assert.match(js, /next\.extractArgs = \$\('extractArgs'\)\.value\.split\(\/\\r\?\\n\/\)/)
  assert.match(js, /单引擎超时必须在 0–60000 毫秒之间/)
  assert.match(js, /syncExtractCli/)
  assert.match(css, /textarea\s*\{/)
})

test('Perplexity 只在官方域名发送归因头，自定义网关不带插件名', async () => {
  const official=await FreeSearchPlugin({},{enabled:[]})
  let officialHeaders=null
  await withFetch(async(_url,init)=>{officialHeaders=init.headers;return json({citations:['https://example.com/pplx'],choices:[{message:{content:'pplx answer'}}]})},async()=>{
    const pages=await official.search.perplexity.execute({query:'perplexity attribution',count:1,key:'stored-key'},context())
    assert.match(pages[0].url,/example\.com\/pplx/)
  })
  assert.equal(officialHeaders['x-pplx-integration'],'magpie-free-search')
  const custom=await FreeSearchPlugin({},{enabled:[],perplexityBaseUrl:'http://127.0.0.1:8787/v1'})
  let customHeaders=null
  await withFetch(async(_url,init)=>{customHeaders=init.headers;return json({citations:['https://example.com/gateway'],choices:[{message:{content:'gateway answer'}}]})},async()=>{
    await custom.search.perplexity.execute({query:'perplexity attribution custom',count:1,key:'stored-key'},context())
  })
  assert.equal(customHeaders['x-pplx-integration'],undefined)
  assert.ok(customHeaders.authorization,'custom gateway still authenticated')
})

test('缓存开关关闭后同一查询仍会重新请求来源', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['npm'],mode:'npm',cache:false,extraTools:true})
  let calls=0
  await withFetch(async()=>{calls++;return json(npmData)},async()=>{
    await tool.web_search.execute({query:'cache disabled setting'},context())
    await tool.web_search.execute({query:'cache disabled setting'},context())
    assert.equal(calls,2)
  })
})

test('回退类别被排除时停止换引擎并保留原错误', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['bing','npm'],mode:'bing',fallback:['npm'],fallbackOn:['quota','auth','bot-wall'],extraTools:true})
  let calls=0
  await withFetch(async url=>{calls++;return String(url).includes('bing.com')?new Response('temporary failure',{status:503}):json(npmData)},async()=>{
    await assert.rejects(tool.web_search.execute({query:'fallback class setting'},context()),/Search stopped after bing failed \[transient\]: HTTP 503/)
    assert.equal(calls,2)
  })
})

test('Multi 并发上限限制同时启动的来源数量', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['npm','github','pypi'],mode:'multi',enPool:['npm','github','pypi'],multiMaxEngines:1,multiMinSources:1,extraTools:true})
  let calls=0
  await withFetch(async url=>{
    calls++
    if(String(url).includes('npmjs.org'))return json(npmData)
    if(String(url).includes('github.com'))return json({items:[{html_url:'https://github.com/example/limited',full_name:'example/limited',description:'repo'}]})
    return json({info:{name:'pypi-item',version:'1.0',summary:'package',package_url:'https://pypi.org/project/pypi-item/'}})
  },async()=>{
    const r=JSON.parse(await tool.multi_search.execute({query:'multi limit setting'},context()))
    assert.equal(calls,1)
    assert.deepEqual(r.engines,['npm'])
  })
})

test('搜索强度 deep 在 Auto 下启用多引擎，未配置并发上限时默认 6 个来源', async () => {
  const engines=['wikipedia','github','hackernews','npm','pypi','hex','openlibrary']
  const {tool}=await FreeSearchPlugin({}, {enabled:engines,mode:'auto',enPool:engines,searchProfile:'deep',multiMinSources:1,extraTools:true})
  let calls=0
  await withFetch(async url=>{
    calls++
    const host=new URL(String(url)).hostname
    if(host.endsWith('wikipedia.org'))return json({query:{pages:{1:{title:'Wiki result',extract:'wiki snippet'}}}})
    if(host==='api.github.com')return json({items:[{html_url:'https://example.com/github',full_name:'example/github',description:'repo'}]})
    if(host==='hn.algolia.com')return json({hits:[{url:'https://example.com/hn',title:'HN result',points:1,num_comments:0}]})
    if(host==='registry.npmjs.org')return json(npmData)
    if(host==='pypi.org')return json({info:{name:'pypi-item',version:'1.0',summary:'package',package_url:'https://example.com/pypi'}})
    if(host==='hex.pm')return json([{name:'hexpkg',latest_stable_version:'1.0.0',downloads:{all:10},meta:{description:'hex package'}}])
    if(host==='openlibrary.org')return json({docs:[{key:'OL123W',title:'Book result',edition_count:1}]})
    throw Error(`unexpected request: ${url}`)
  },async()=>{
    const r=JSON.parse(await tool.web_search.execute({query:'profile deep default ceiling'},context()))
    assert.equal(r.mode,'multi')
    assert.equal(r.engines.length,6)
    assert.equal(calls,6)
  })
})

test('搜索强度 fast 覆盖 Multi，点名引擎与显式 multi_search 不受档位影响', async () => {
  const fast=await FreeSearchPlugin({}, {enabled:['npm','github'],mode:'multi',enPool:['npm','github'],searchProfile:'fast',extraTools:true})
  let fastCalls=0
  await withFetch(async()=>{fastCalls++;return json(npmData)},async()=>{
    const r=JSON.parse(await fast.tool.web_search.execute({query:'profile fast override'},context()))
    assert.equal(r.mode,'single')
    assert.equal(r.engine,'npm')
    assert.equal(fastCalls,1)
  })

  const explicit=await FreeSearchPlugin({}, {enabled:['npm','github'],mode:'auto',searchProfile:'deep',extraTools:true})
  let explicitCalls=0
  await withFetch(async()=>{explicitCalls++;return json(npmData)},async()=>{
    const r=JSON.parse(await explicit.tool.web_search.execute({query:'profile explicit engine',engine:'npm'},context()))
    assert.equal(r.mode,'single')
    assert.equal(r.engine,'npm')
    assert.equal(explicitCalls,1)
  })

  let multiCalls=0
  await withFetch(async url=>{
    multiCalls++
    return String(url).includes('npmjs.org')
      ? json({objects:[{package:{name:'react',version:'1',links:{npm:'https://www.npmjs.com/package/react'}}}]})
      : json({items:[{html_url:'https://github.com/example/explicit',full_name:'example/explicit',description:'repo'}]})
  },async()=>{
    const r=JSON.parse(await fast.tool.multi_search.execute({query:'profile explicit multi'},context()))
    assert.equal(r.mode,'multi')
    assert.equal(multiCalls,2)
  })
})

test('搜索强度设置默认 off，并参与设置页保存快照', () => {
  const html=readFileSync(new URL('./page/index.html',import.meta.url),'utf8')
  const js=readFileSync(new URL('./page/app.js',import.meta.url),'utf8')
  assert.match(html,/id="searchProfile"/)
  assert.match(html,/value="deep"/)
  assert.match(html,/Balanced · 多引擎/)
  assert.match(html,/id="multiMinSources"[^>]*min="0"/)
  assert.match(js,/searchProfile:'off'/)
  assert.match(js,/searchProfile: \$\('searchProfile'\)\.value/)
  assert.match(js,/'mode','searchProfile','safeSearch'/)
  assert.match(js,/multiMinSources:0/)
  assert.match(js,/next\.multiMinSources < 0/)
})

test('统一搜索档位：Fast 单引擎、Balanced / Deep 多引擎与默认目标值', () => {
  assert.equal(profileWantsMulti('off'), false)
  assert.equal(profileWantsMulti('fast'), false)
  assert.equal(profileWantsMulti('balanced'), true)
  assert.equal(profileWantsMulti('deep'), true)

  assert.equal(effectiveMaxEngines(0, 'off'), 0)
  assert.equal(effectiveMaxEngines(0, 'fast'), 1)
  assert.equal(effectiveMaxEngines(0, 'balanced'), 3)
  assert.equal(effectiveMaxEngines(0, 'deep'), 6)
  assert.equal(effectiveMaxEngines(2, 'deep'), 2)

  assert.equal(effectiveMinSources(0, 'off'), 1)
  assert.equal(effectiveMinSources(0, 'fast'), 1)
  assert.equal(effectiveMinSources(0, 'balanced'), 1)
  assert.equal(effectiveMinSources(0, 'deep'), 2)
  assert.equal(effectiveMinSources(4, 'deep'), 4)

  assert.equal(normalizeMultiMaxResults(undefined), 20)
  assert.equal(normalizeMultiMaxResults(-5), 20)
  assert.equal(normalizeMultiMaxResults(0), 20)
  assert.equal(normalizeMultiMaxResults('abc'), 20)
  assert.equal(normalizeMultiMaxResults(12.9), 12)
  assert.equal(normalizeMultiMaxResults(999), 100)
})

test('Balanced 在 Auto 下走多引擎，默认最多并发 3 个来源', async () => {
  const engines=['npm','github','pypi','hex']
  const {tool}=await FreeSearchPlugin({}, {enabled:engines,mode:'auto',enPool:engines,searchProfile:'balanced',extraTools:true})
  let calls=0
  await withFetch(async url=>{
    calls++
    const host=new URL(String(url)).hostname
    if(host==='registry.npmjs.org')return json(npmData)
    if(host==='api.github.com')return json({items:[{html_url:'https://github.com/example/balanced',full_name:'example/balanced',description:'repo'}]})
    if(host==='pypi.org')return json({info:{name:'balanced-item',version:'1.0',summary:'package',package_url:'https://pypi.org/project/balanced-item/'}})
    if(host==='hex.pm')return json([{name:'hexbalanced',latest_stable_version:'1.0.0',downloads:{all:10},meta:{description:'hex package'}}])
    throw Error(`unexpected request: ${url}`)
  },async()=>{
    const r=JSON.parse(await tool.web_search.execute({query:'balanced tier default selection'},context()))
    assert.equal(r.mode,'multi')
    assert.equal(r.engines.length,3)
    assert.equal(calls,3)
  })
})

test('Deep 默认目标 2 个成功源，并从语言池外补跑', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['npm','github'],mode:'auto',enPool:['npm'],searchProfile:'deep',extraTools:true})
  let calls=0
  await withFetch(async url=>{
    calls++
    if(new URL(String(url)).hostname==='registry.npmjs.org')return json(npmData)
    return json({items:[{html_url:'https://github.com/example/deep',full_name:'example/deep',description:'repo'}]})
  },async()=>{
    const r=JSON.parse(await tool.web_search.execute({query:'deep tier default target sources'},context()))
    assert.equal(r.mode,'multi')
    assert.deepEqual([...r.engines].sort(),['github','npm'])
    assert.equal(calls,2)
  })
})

test('缓存时长缺省回退 5 分钟，显式 0 仍禁用缓存', async () => {
  const defaults=await FreeSearchPlugin({}, {enabled:['npm'],mode:'npm',cacheMinutes:null,extraTools:true})
  let defaultCalls=0
  await withFetch(async()=>{defaultCalls++;return json(npmData)},async()=>{
    const first=JSON.parse(await defaults.tool.web_search.execute({query:'cache fallback five minutes'},context()))
    const second=JSON.parse(await defaults.tool.web_search.execute({query:'cache fallback five minutes'},context()))
    assert.equal(first.cached,false)
    assert.equal(second.cached,true)
    assert.equal(defaultCalls,1)
  })

  const disabled=await FreeSearchPlugin({}, {enabled:['npm'],mode:'npm',cacheMinutes:0,extraTools:true})
  let disabledCalls=0
  await withFetch(async()=>{disabledCalls++;return json(npmData)},async()=>{
    await disabled.tool.web_search.execute({query:'cache zero disables'},context())
    await disabled.tool.web_search.execute({query:'cache zero disables'},context())
    assert.equal(disabledCalls,2)
  })
})

test('调用方取消会立即中止多引擎请求且不落入单引擎回退', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['npm','github','pypi'],mode:'multi',enPool:['npm','github'],extraTools:true})
  const ctrl=new AbortController()
  let calls=0
  await withFetch(async (_url,init)=>{
    calls++
    return new Promise((_resolve,reject)=>{
      const abort=()=>reject(new DOMException('Aborted','AbortError'))
      if(init.signal?.aborted)abort()
      else init.signal?.addEventListener('abort',abort,{once:true})
    })
  },async()=>{
    const run=tool.web_search.execute({query:'cancel inflight multi'},{abort:ctrl.signal})
    setTimeout(()=>ctrl.abort(),20)
    await assert.rejects(run,/Search cancelled/)
  })
  assert.equal(calls,2)
  const preAborted=new AbortController()
  preAborted.abort()
  await assert.rejects(tool.web_search.execute({query:'cancel before start'},{abort:preAborted.signal}),/Search cancelled/)
  assert.equal(calls,2)
})

test('Multi 到达总预算后保留已完成来源并停止等待未完成引擎', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['npm','github'],mode:'auto',enPool:['npm','github'],searchProfile:'balanced',searchBudgetMs:1000,engineTimeoutMs:1000,extraTools:true})
  let calls=0
  const started=Date.now()
  await withFetch(async (url,init)=>{
    calls++
    if(String(url).includes('npmjs.org'))return json(npmData)
    return await new Promise((_resolve,reject)=>{
      const abort=()=>reject(new DOMException('Aborted','AbortError'))
      if(init.signal?.aborted)abort()
      else init.signal?.addEventListener('abort',abort,{once:true})
    })
  },async()=>{
    const r=JSON.parse(await tool.web_search.execute({query:'multi budget partial result'},context()))
    assert.equal(r.mode,'multi')
    assert.equal(r.results[0].url,'https://www.npmjs.com/package/react')
    assert.ok(r.failures.some(x=>/github/.test(x)))
    assert.ok(Date.now()-started>=900)
  })
  assert.equal(calls,2)
})

test('已取消的请求不会命中缓存', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['npm'],mode:'npm',extraTools:true})
  let calls=0
  await withFetch(async()=>{calls++;return json(npmData)},async()=>{
    const query='cancelled cache hit check'
    await tool.web_search.execute({query},context())
    const ctrl=new AbortController()
    ctrl.abort()
    await assert.rejects(tool.web_search.execute({query},{abort:ctrl.signal}),/Search cancelled/)
    assert.equal(calls,1)
  })
})

test('逐引擎缓存键包含影响结果的引擎专属设置', async () => {
  const a=await FreeSearchPlugin({}, {enabled:['bing'],mode:'bing',bingMarket:'en-US',extraTools:true})
  const b=await FreeSearchPlugin({}, {enabled:['bing'],mode:'bing',bingMarket:'zh-CN',extraTools:true})
  let calls=0
  await withFetch(async url=>{
    calls++
    const market=new URL(String(url)).searchParams.get('mkt')
    return new Response(`<li class="b_algo"><h2><a href="https://example.com/market-${market}">Bing market</a></h2><p>snippet</p></li>`)
  },async()=>{
    const query='cache key market configuration'
    const first=JSON.parse(await a.tool.web_search.execute({query},context()))
    const second=JSON.parse(await b.tool.web_search.execute({query},context()))
    assert.equal(calls,2)
    assert.match(first.results[0].url,/market-en-US/)
    assert.match(second.results[0].url,/market-zh-CN/)
  })
})

test('Multi 目标成功源数不足时用池外来源补跑，并限制合并结果数', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['npm','github'],mode:'multi',enPool:['npm'],multiMaxEngines:1,multiMinSources:2,multiMaxResults:1,extraTools:true})
  await withFetch(async url=>String(url).includes('npmjs.org')
    ? json({objects:[{package:{name:'react',version:'1',links:{npm:'https://www.npmjs.com/package/react'}}}]})
    : json({items:[{html_url:'https://github.com/example/topup',full_name:'example/topup',description:'repo'}]}),async()=>{
      const r=JSON.parse(await tool.multi_search.execute({query:'multi topup setting'},context()))
      assert.deepEqual(r.engines.sort(),['github','npm'])
      assert.equal(r.results.length,1)
    })
})

test('Bing 市场设置写入 mkt 与 Accept-Language', async () => {
  const {tool}=await FreeSearchPlugin({}, {enabled:['bing'],mode:'bing',bingMarket:'en-US',extraTools:true})
  let requested='',language=''
  await withFetch(async (url,init)=>{requested=String(url);language=init.headers['Accept-Language'];return new Response('<li class="b_algo"><h2><a href="https://example.com/market">Market result</a></h2><p>snippet</p></li>')},async()=>{
    const r=JSON.parse(await tool.web_search.execute({query:'market setting'},context()))
    assert.equal(new URL(requested).searchParams.get('mkt'),'en-US')
    assert.equal(language,'en-US')
    assert.equal(r.results[0].url,'https://example.com/market')
  })
})

test('智谱搜索档位与搜狗数量档写入请求体', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[],zhipuSearchEngine:'search_pro_sogou'})
  let body
  await withFetch(async (_url,init)=>{body=JSON.parse(init.body);return json({search_result:[{link:'https://example.com/zhipu-mode',title:'Zhipu mode',content:'snippet'}]})},async()=>{
    const pages=await hooks.search.zhipu.execute({query:'zhipu engine setting',count:6,key:'stored-key'},context())
    assert.equal(body.search_engine,'search_pro_sogou')
    assert.equal(body.count,10)
    assert.equal(pages[0].url,'https://example.com/zhipu-mode')
  })
})

test('秘塔搜索范围映射到对应结果数组', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[],metasoScope:'scholar'})
  let body
  await withFetch(async (_url,init)=>{body=JSON.parse(init.body);return json({scholars:[{link:'https://example.com/metaso-scholar',title:'Scholar',snippet:'paper'}]})},async()=>{
    const pages=await hooks.search.metaso.execute({query:'metaso scope setting',count:1,key:'stored-key'},context())
    assert.equal(body.scope,'scholar')
    assert.equal(pages[0].url,'https://example.com/metaso-scholar')
  })
})

test('腾讯元宝模式与限定站点写入请求体', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[],yuanbaoMode:1,yuanbaoSite:'qq.com'})
  let body
  await withFetch(async (_url,init)=>{body=JSON.parse(init.body);return json({Response:{Pages:[JSON.stringify({url:'https://example.com/yuanbao-mode',title:'Yuanbao mode',passage:'snippet'})]}})},async()=>{
    const pages=await hooks.search.yuanbao.execute({query:'yuanbao setting',count:1,key:'stored-key'},context())
    assert.equal(body.Mode,1)
    assert.equal(body.Site,'qq.com')
    assert.equal(pages[0].url,'https://example.com/yuanbao-mode')
  })
})

test('DeepSeek 搜索端点规范化、摘要上限与总预算生效', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[],deepseekSnippetMax:4,deepseekSnippetBudget:8})
  let requested=''
  await withFetch(async (url)=>{requested=String(url);return json({results:[
    {url:'https://example.com/ds-a',title:'A',snippet:'abcdefghij'},
    {url:'https://example.com/ds-b',title:'B',snippet:'klmnopqrst'},
  ]})},async()=>{
    const pages=await hooks.search['deepseek-tools'].execute({query:'deepseek endpoint setting',count:2,key:'stored-key',url:'https://gateway.example.com/v1'},context())
    assert.equal(requested,'https://gateway.example.com/v1/tools/search')
    assert.deepEqual(pages.map(x=>x.text),['abcd','klmn'])
  })
  await withFetch(async()=>{throw Error('network must not be called')},async()=>{
    await assert.rejects(hooks.search['deepseek-tools'].execute({query:'deepseek bad endpoint',count:1,key:'stored-key',url:'ftp://gateway.example.com'},context()),/http\(s\)/)
    await assert.rejects(hooks.search['deepseek-tools'].execute({query:'deepseek bad credentials',count:1,key:'stored-key',url:'https://user:pw@gateway.example.com'},context()),/credential-free/)
  })
})

test('扩展工具可单独关闭，未勾选的工具不会注册', async () => {
  const {tool}=await FreeSearchPlugin({}, {extraTools:true,disabledTools:['weather','video_search','unknown-tool']})
  assert.equal(tool.weather,undefined)
  assert.equal(tool.video_search,undefined)
  assert.ok(tool.web_search)
  assert.equal(Object.keys(tool).length,15)
})

test('工具箱模式用 extra_search 收敛 13 个长尾工具并校验参数', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true, toolbox:true })
  assert.deepEqual(Object.keys(tool).sort(), ['advanced_search','extra_search','parallel_fetch','web_fetch','web_search'])
  for (const id of ['weather','video_search','domain_search','multi_search','image_search','research','cache_search','file_search','local_html_search','platform_search','free_search_test','scholar_fulltext','scholar_citations'])
    assert.equal(tool[id], undefined, id)
  assert.deepEqual(tool.extra_search.args.properties.mode.enum, ['weather','video','domain','multi','image','research','cache','file','html','platform','diagnose','paper','citations'])
  assert.match(tool.extra_search.description, /^免费搜索（Free Search）：/)
  assert.match(tool.extra_search.description, /weather: /)
  await assert.rejects(tool.extra_search.execute({ mode:'weather', args:{} }, context()), /missing required argument "city".*Retry with args matching this schema/s)
  await assert.rejects(tool.extra_search.execute({ mode:'weather', args:{city:'Hong Kong', bogus:1} }, context()), /unknown argument "bogus"/)
  await assert.rejects(tool.extra_search.execute({ mode:'nope', args:{} }, context()), /unknown mode "nope"/)
  const out = JSON.parse(await tool.extra_search.execute({ mode:'cache', args:{ query:'nothing-cached' } }, context()))
  assert.deepEqual(out.documents, [])
  const asString = JSON.parse(await tool.extra_search.execute({ mode:'cache', args:'{"query":"string-args"}' }, context()))
  assert.deepEqual(asString.documents, [])
})

test('工具箱模式遵守 disabledTools，全部关闭时不注册 extra_search', async () => {
  const partial = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true, toolbox:true, disabledTools:['weather','video_search'] })
  assert.equal(partial.tool.weather, undefined)
  assert.equal(partial.tool.video_search, undefined)
  assert.ok(!partial.tool.extra_search.args.properties.mode.enum.includes('weather'))
  assert.ok(!partial.tool.extra_search.args.properties.mode.enum.includes('video'))
  assert.ok(partial.tool.extra_search.args.properties.mode.enum.includes('research'))
  const boxed = ['weather','video_search','domain_search','multi_search','image_search','research','cache_search','file_search','local_html_search','platform_search','free_search_test','scholar_fulltext','scholar_citations']
  const allOff = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true, toolbox:true, disabledTools:boxed })
  assert.equal(allOff.tool.extra_search, undefined)
  assert.deepEqual(Object.keys(allOff.tool).sort(), ['advanced_search','parallel_fetch','web_fetch','web_search'])
})

test('设置页提供工具箱开关并写入插件选项', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const js = readFileSync(new URL('./page/app.js', import.meta.url), 'utf8')
  assert.match(html, /id="toolbox"/)
  assert.match(js, /toolbox:false/)
  assert.match(js, /toolbox: \$\('toolbox'\)\.checked/)
  assert.match(js, /next\.toolbox = \$\('toolbox'\)\.checked/)
})

test('Crossref 对完整 DOI 做精确查询，并拒绝返回其他作品', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:['crossref']})
  let requested=''
  await withFetch(async url=>{requested=String(url);return json({message:{DOI:'10.1000/xyz',title:['Exact DOI work'],issued:{'date-parts':[[2024]]}}})},async()=>{
    const pages=await hooks.search.crossref.execute({query:'https://doi.org/10.1000/XYZ',count:1,key:''},context())
    assert.equal(requested,'https://api.crossref.org/works/10.1000%2Fxyz')
    assert.equal(pages[0].title,'Exact DOI work')
    assert.equal(pages[0].age,'2024-01-01')
  })
  await withFetch(async()=>json({message:{DOI:'10.1000/other',title:['Wrong work']}}),async()=>{
    await assert.rejects(hooks.search.crossref.execute({query:'10.1000/xyz',count:1,key:''},context()),/different work than requested/)
  })
})

test('arXiv 对完整标识符使用 id_list，并校验返回论文', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:['arxiv']})
  const atom = id => `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>http://arxiv.org/abs/${id}</id><title>Exact arXiv paper</title><summary>abstract</summary><published>2024-01-02T00:00:00Z</published></entry></feed>`
  let requested=''
  await withFetch(async url=>{requested=String(url);return new Response(atom('2401.12345v2'),{status:200,headers:{'content-type':'application/atom+xml'}})},async()=>{
    const pages=await hooks.search.arxiv.execute({query:'arXiv:2401.12345v2',count:1,key:''},context())
    assert.match(requested,/id_list=2401\.12345v2/)
    assert.equal(pages[0].title,'Exact arXiv paper')
  })
  await withFetch(async()=>new Response(atom('2401.99999'),{status:200,headers:{'content-type':'application/atom+xml'}}),async()=>{
    await assert.rejects(hooks.search.arxiv.execute({query:'2401.12345',count:1,key:''},context()),/instead of 2401\.12345/)
  })
  await withFetch(async()=>new Response('<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"></feed>',{status:200,headers:{'content-type':'application/atom+xml'}}),async()=>{
    await assert.rejects(hooks.search.arxiv.execute({query:'2401.12345',count:1,key:''},context()),/No results/)
  })
})

test('Crossref/arXiv 返回学术元数据（作者、期刊、DOI、引用数、开放获取链接）', async () => {
  const crossref=await FreeSearchPlugin({}, {enabled:['crossref','arxiv'],extraTools:true})
  await withFetch(async()=>json({message:{items:[{
    DOI:'10.1000/abc',
    title:['Scholar work'],
    URL:'https://doi.org/10.1000/abc',
    author:[{given:'Ada',family:'Lovelace'},{given:'Alan',family:'Turing'}],
    'container-title':['Journal of Tests'],
    'is-referenced-by-count':42,
    issued:{'date-parts':[[2024]]},
    link:[{URL:'https://example.com/paper.pdf','content-type':'application/pdf'}],
    abstract:'<jats:p>An abstract.</jats:p>',
  }]}}),async()=>{
    const pages=await crossref.search.crossref.execute({query:'scholar work',count:1,key:''},context())
    assert.equal(pages[0].text,'An abstract. [Ada Lovelace, Alan Turing · Journal of Tests · cited 42 · doi:10.1000/abc · OA: https://example.com/paper.pdf]')
  })
  await withFetch(async()=>json({message:{items:[{
    DOI:'10.1000/abc', title:['Scholar work'], URL:'https://doi.org/10.1000/abc',
    author:[{given:'Ada',family:'Lovelace'}], 'container-title':['Journal of Tests'],
    'is-referenced-by-count':7, issued:{'date-parts':[[2024]]},
  }]}}),async()=>{
    const r=JSON.parse(await crossref.tool.domain_search.execute({query:'scholar structured',source:'crossref'},context()))
    const hit=r.results[0]
    assert.deepEqual(hit.authors,['Ada Lovelace'])
    assert.equal(hit.venue,'Journal of Tests')
    assert.equal(hit.doi,'10.1000/abc')
    assert.equal(hit.citations,7)
  })
  const atom='<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>http://arxiv.org/abs/2401.12345</id><title>Paper</title><summary>abs</summary><published>2024-01-02T00:00:00Z</published><author><name>Ada Lovelace</name></author><author><name>Alan Turing</name></author><arxiv:doi>10.1000/xyz</arxiv:doi><link title="pdf" href="https://arxiv.org/pdf/2401.12345"/></entry></feed>'
  await withFetch(async()=>new Response(atom,{status:200,headers:{'content-type':'application/atom+xml'}}),async()=>{
    const r=JSON.parse(await crossref.tool.domain_search.execute({query:'2401.12345',source:'arxiv'},context()))
    const hit=r.results[0]
    assert.deepEqual(hit.authors,['Ada Lovelace','Alan Turing'])
    assert.equal(hit.doi,'10.1000/xyz')
    assert.equal(hit.oaUrl,'https://arxiv.org/pdf/2401.12345')
  })
})

test('学术来源注册为独立搜索 API，默认不进入网页聚合池', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[]})
  const ids=['openalex','s2','pubmed','europepmc','dblp','zenodo','doaj','chinaxiv','openaire','scholar']
  for(const id of ids){
    assert.equal(hooks.search[id].keyOptional,true,id)
    assert.match(hooks.search[id].name,/Free Search$/,id)
  }
  assert.equal(Object.keys(hooks.search).length,72)
})

test('OpenAlex 与 Semantic Scholar 离线结果带 DOI、作者、引用与 OA 链接', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[]})
  const openalex={results:[{id:'https://openalex.org/W1',doi:'https://doi.org/10.1001/openalex',display_name:'OpenAlex paper',publication_year:2024,cited_by_count:12,authorships:[{author:{display_name:'Ada Lovelace'}}],primary_location:{source:{display_name:'Journal of Tests'}},best_oa_location:{pdf_url:'https://example.com/openalex.pdf'},abstract_inverted_index:{Hello:[0],world:[1]}}]}
  const s2={data:[{paperId:'abc',title:'S2 paper',year:2023,abstract:'abstract',citationCount:5,authors:[{name:'Grace Hopper'}],venue:'Conf',externalIds:{DOI:'10.1002/s2'},openAccessPdf:{url:'https://example.com/s2.pdf'},url:'https://example.com/s2'}]}
  await withFetch(async url=>{
    if(String(url).includes('api.openalex.org'))return json(openalex)
    if(String(url).includes('api.semanticscholar.org'))return json(s2)
    throw Error(`unexpected ${url}`)
  },async()=>{
    const a=await hooks.search.openalex.execute({query:'openalex fixture',count:1,key:''},context())
    assert.equal(a[0].title,'OpenAlex paper')
    assert.match(a[0].text,/doi:10\.1001\/openalex/)
    assert.match(a[0].text,/Ada Lovelace/)
    assert.match(a[0].text,/OA: https:\/\/example\.com\/openalex\.pdf/)
    const b=await hooks.search.s2.execute({query:'s2 fixture',count:1,key:''},context())
    assert.equal(b[0].title,'S2 paper')
    assert.match(b[0].text,/doi:10\.1002\/s2/)
    assert.match(b[0].text,/cited 5/)
  })
})

test('PubMed、Europe PMC、dblp、Zenodo、DOAJ、ChinaXiv 与 OpenAIRE 可解析', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[]})
  const responses={
    'esearch.fcgi':{esearchresult:{idlist:['123']}},
    'esummary.fcgi':{result:{'123':{title:'PubMed paper',source:'J',pubdate:'2022',authors:[{name:'C'}],articleids:[{idtype:'doi',value:'10.1003/pubmed'},{idtype:'pmc',value:'PMC1'}],fulljournalname:'Journal'}}},
    'europepmc':{resultList:{result:[{source:'MED',id:'1',doi:'10.1004/epmc',title:'Europe PMC paper',abstractText:'abstract',firstPublicationDate:'2021-01-01',authorString:'D, E',journalTitle:'J',citedByCount:3,isOpenAccess:'Y',pmcid:'PMC2'}]}},
    'dblp.org':{result:{hits:{hit:[{info:{title:'DBLP paper',venue:'ICSE',year:'2020',doi:'10.1005/dblp',authors:{author:[{text:'F'}]}}}]}}},
    'zenodo.org':{hits:{hits:[{id:1,metadata:{title:'Zenodo paper',publication_date:'2019-01-01',creators:[{name:'G'}],doi:'10.1006/zenodo'},files:[{key:'paper.pdf',links:{self:'https://example.com/zenodo.pdf'}}]}]}},
    'doaj.org':{results:[{bibjson:{title:'DOAJ paper',year:'2018',link:[{url:'https://example.com/doaj'}],identifier:[{type:'doi',id:'10.1007/doaj'}],author:[{name:'H'}],journal:{title:'J'}}}]},
    'chinarxiv.org':{data:[{title:'ChinaXiv paper',abstract:'abstract',date:'2017-01-01',authors:['I'],_links:{self:'/abs/1',pdf:'/pdf/1'}}]},
    'api.openaire.eu':{response:{results:{result:[{metadata:{'oaf:entity':{'oaf:result':{title:{$:'OpenAIRE paper'},description:{$:'abstract'},dateofacceptance:{$:'2016-01-01'},creator:[{$:'J'}],children:{instance:[{url:[{$:'https://example.com/openaire'}],alternateidentifier:[{'@classid':'doi','$':'10.1008/openaire'}]}]},measure:[{'@id':'citationCount','@score':'2'}]}}}}]}}},
  }
  await withFetch(async url=>{
    const target=String(url)
    for(const [key,value] of Object.entries(responses))if(target.includes(key))return json(value)
    throw Error(`unexpected ${target}`)
  },async()=>{
    const cases=[['pubmed','PubMed paper','10.1003/pubmed'],['europepmc','Europe PMC paper','10.1004/epmc'],['dblp','DBLP paper','10.1005/dblp'],['zenodo','Zenodo paper','10.1006/zenodo'],['doaj','DOAJ paper','10.1007/doaj'],['chinaxiv','ChinaXiv paper',''],['openaire','OpenAIRE paper','10.1008/openaire']]
    for(const [id,title,doi] of cases){
      const pages=await hooks.search[id].execute({query:'scholar fixture',count:1,key:''},context())
      assert.equal(pages[0].title,title,id)
      if(doi)assert.match(pages[0].text,new RegExp(`doi:${doi.replace('.','\\.')}`),id)
    }
  })
})

test('scholar 聚合核心来源并按 DOI 去重', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[]})
  const atom='<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>http://arxiv.org/abs/2401.12345</id><title>arXiv paper</title><summary>abstract</summary><published>2024-01-02T00:00:00Z</published><author><name>Ada</name></author></entry></feed>'
  await withFetch(async url=>{
    const target=String(url)
    if(target.includes('api.openalex.org'))return json({results:[{id:'https://openalex.org/W1',doi:'https://doi.org/10.1009/merge',display_name:'Merged paper',publication_year:2020,cited_by_count:4,authorships:[{author:{display_name:'Ada'}}]}]})
    if(target.includes('api.crossref.org'))return json({message:{items:[{DOI:'10.1009/merge',title:['Merged paper'],issued:{'date-parts':[[2020]]},author:[{given:'Ada'}],'container-title':['J'],'is-referenced-by-count':4}]}})
    if(target.includes('export.arxiv.org'))return new Response(atom,{status:200,headers:{'content-type':'application/atom+xml'}})
    if(target.includes('api.semanticscholar.org'))return json({data:[]})
    throw Error(`unexpected ${target}`)
  },async()=>{
    const rows=await hooks.search.scholar.execute({query:'machine learning',count:3,key:''},context())
    assert.equal(rows[0].title,'Merged paper')
    assert.match(rows[0].text,/doi:10\.1009\/merge/)
    assert.ok(rows.some(row=>row.title==='arXiv paper'))
  })
})

test('scholar_fulltext 解析 DOI 的 OA HTML 全文', async () => {
  const {tool}=await FreeSearchPlugin({}, {extraTools:true})
  const body=`<html><body><article><p>${'Unique open access full text phrase. '.repeat(10)}</p></article></body></html>`
  await withFetch(async (url,init)=>{
    const target=String(url)
    if(target.includes('api.openalex.org/works/'))return json({display_name:'Fulltext Paper',best_oa_location:{landing_page_url:'https://example.com/article'},primary_location:{}})
    if(target.includes('europepmc'))return json({resultList:{result:[]}})
    if(target==='https://example.com/article')return new Response(body,{status:200,headers:{'content-type':'text/html; charset=utf-8'}})
    throw Error(`unexpected ${target}`)
  },async()=>{
    const r=JSON.parse(await tool.scholar_fulltext.execute({doi:'10.1000/full',maxChars:2000},context()))
    assert.equal(r.kind,'html')
    assert.equal(r.doi,'10.1000/full')
    assert.match(r.text,/Unique open access full text phrase/)
    assert.equal(r.truncated,false)
  })
})

test('scholar_citations 返回参考文献与被引论文', async () => {
  const {tool}=await FreeSearchPlugin({}, {extraTools:true})
  await withFetch(async url=>{
    const target=String(url)
    if(target.includes('api.openalex.org/works/https://doi.org/'))return json({id:'https://openalex.org/W1',doi:'https://doi.org/10.1000/cite',display_name:'Cited paper',publication_year:2020,cited_by_count:10,referenced_works:['https://openalex.org/W2'],authorships:[]})
    if(target.includes('filter=openalex_id:'))return json({results:[{id:'https://openalex.org/W2',doi:'https://doi.org/10.1000/ref',display_name:'Reference',publication_year:2019,cited_by_count:3,authorships:[]}]})
    if(target.includes('filter=cites:'))return json({results:[{id:'https://openalex.org/W3',doi:'https://doi.org/10.1000/cited',display_name:'Citing paper',publication_year:2021,cited_by_count:1,authorships:[]}]})
    throw Error(`unexpected ${target}`)
  },async()=>{
    const r=JSON.parse(await tool.scholar_citations.execute({doi:'10.1000/cite'},context()))
    assert.equal(r.paper.doi,'10.1000/cite')
    assert.equal(r.references[0].doi,'10.1000/ref')
    assert.equal(r.citations[0].doi,'10.1000/cited')
    assert.equal(r.source,'openalex')
  })
})

test('scholar 工具缺少 DOI、URL 或检索词时快速失败且不联网', async () => {
  const {tool}=await FreeSearchPlugin({}, {extraTools:true})
  await withFetch(async()=>{throw Error('network must not be called')},async()=>{
    await assert.rejects(tool.scholar_fulltext.execute({},context()),/one of doi, url or query/i)
    await assert.rejects(tool.scholar_citations.execute({},context()),/one of doi or query/i)
  })
})

test('Perplexity 兼容端点、模型、联网参数与引用解析', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:[],perplexityBaseUrl:'https://gateway.example.com/v1',perplexityModel:'search-preview'})
  let requested='', body, authorization=''
  await withFetch(async (url,init)=>{
    requested=String(url);body=JSON.parse(init.body);authorization=init.headers.authorization
    return json({choices:[{message:{content:'Answer with [Source](https://example.com/a).'}}],search_results:[{url:'https://example.com/a',title:'Source A',snippet:'citation snippet'}]})
  },async()=>{
    const pages=await hooks.search.perplexity.execute({query:'perplexity endpoint fixture',count:2,key:'perplexity-key'},context())
    assert.equal(requested,'https://gateway.example.com/v1/chat/completions')
    assert.equal(authorization,'Bearer perplexity-key')
    assert.equal(body.model,'search-preview')
    assert.deepEqual(body.web_search_options,{search_context_size:'medium'})
    assert.equal(pages[0].url,'https://example.com/a')
    assert.equal(pages[0].title,'Source A')
  })
  await withFetch(async()=>{throw Error('network must not be called')},async()=>{
    await assert.rejects(FreeSearchPlugin({}, {enabled:[],perplexityBaseUrl:'https://user:pw@gateway.example.com'}).then(h=>h.search.perplexity.execute({query:'bad configured endpoint',count:1,key:'k'},context())),/credential-free/)
  })
  await withFetch(async()=>json({choices:[]}),async()=>{
    await assert.rejects(hooks.search.perplexity.execute({query:'bad response',count:1,key:'k'},context()),/invalid response/)
  })
  assert.equal(hooks.search.perplexity.needURL, undefined)
})

test('域名黑名单会去掉尾部 DNS 点后匹配', async () => {
  const hooks=await FreeSearchPlugin({}, {enabled:['crossref'],blockedDomains:['example.com']})
  await withFetch(async()=>json({message:{items:[{URL:'https://example.com./blocked',title:['Blocked dot']}]}}),async()=>{
    await assert.rejects(hooks.search.crossref.execute({query:'blocked trailing dot',count:1,key:''},context()),/No results/)
  })
})

test('扩展工具启用时只补回本插件缺失的 Magpie MCP 记录', () => {
  const dir=mkdtempSync(join(tmpdir(),'magpie-free-search-mcp-'))
  try {
    writeFileSync(join(dir,'gateway.json'),JSON.stringify({addr:'127.0.0.1:3425'}))
    writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:[],pluginsOffered:['magpie-free-search-port'],other:'kept'}))
    const added=ensurePluginMcp({configDir:dir})
    assert.equal(added.status,'added')
    const library=JSON.parse(readFileSync(join(dir,'library.json'),'utf8'))
    assert.equal(library.other,'kept')
    assert.deepEqual(library.pluginsOffered,['magpie-free-search-port'])
    assert.equal(library.mcp.length,1)
    assert.equal(library.mcp[0].name,'magpie-free-search-port')
    assert.equal(library.mcp[0].url,'http://127.0.0.1:3425/mcp/magpie/tools/magpie-free-search-port')
    assert.equal(library.mcp[0].plugin,'magpie-free-search-port')
    assert.deepEqual(library.pluginsOffered,['magpie-free-search-port'])
    assert.equal(ensurePluginMcp({configDir:dir}).status,'present')

    writeFileSync(join(dir,'gateway.json'),JSON.stringify({addr:'127.0.0.1:4999'}))
    const moved=ensurePluginMcp({configDir:dir})
    assert.equal(moved.status,'updated')
    assert.equal(moved.url,'http://127.0.0.1:4999/mcp/magpie/tools/magpie-free-search-port')
    assert.equal(JSON.parse(readFileSync(join(dir,'library.json'),'utf8')).mcp[0].url,moved.url)
    writeFileSync(join(dir,'gateway.json'),JSON.stringify({addr:'127.0.0.1:3425'}))

    writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:[],pluginsOffered:['magpie-free-search-port']}))
    writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:[{name:'magpie-free-search-port',transport:'http',url:'https://user.example/mcp'}]}))
    assert.equal(ensurePluginMcp({configDir:dir}).status,'user-server')
    writeFileSync(join(dir,'library.json'),'{broken')
    assert.equal(ensurePluginMcp({configDir:dir}).status,'library-invalid')
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
})

test('关闭或卸载插件时只清除本插件标记的 MCP 记录', () => {
  const dir=mkdtempSync(join(tmpdir(),'magpie-free-search-mcp-clean-'))
  try {
    writeFileSync(join(dir,'gateway.json'),JSON.stringify({addr:'127.0.0.1:3425'}))
    writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:[],pluginsOffered:['magpie-free-search-port'],other:'kept'}))
    assert.equal(ensurePluginMcp({configDir:dir}).status,'added')
    let library=JSON.parse(readFileSync(join(dir,'library.json'),'utf8'))
    library.mcp.push(
      {name:'magpie-image',transport:'stdio'},
      {name:'magpie-free-search-port',transport:'http',url:'https://user.example/mcp'},
      {name:'other-plugin',transport:'http',plugin:'other-plugin'},
    )
    writeFileSync(join(dir,'library.json'),JSON.stringify(library))

    const removed=removePluginMcp({configDir:dir})
    assert.equal(removed.status,'removed')
    assert.deepEqual(removed.names,['magpie-free-search-port'])
    library=JSON.parse(readFileSync(join(dir,'library.json'),'utf8'))
    assert.equal(library.other,'kept')
    assert.deepEqual(library.pluginsOffered,[])
    assert.deepEqual(library.mcp.map(x=>x.name).sort(),['magpie-free-search-port','magpie-image','other-plugin'])
    assert.equal(library.mcp.find(x=>x.name==='magpie-free-search-port').plugin,undefined)
    assert.equal(library.mcp.find(x=>x.name==='other-plugin').plugin,'other-plugin')
    assert.equal(removePluginMcp({configDir:dir}).status,'absent')
    assert.equal(removePluginMcp({configDir:dir}).status,'absent')

    writeFileSync(join(dir,'library.json'),JSON.stringify({other:'kept'}))
    assert.equal(removePluginMcp({configDir:dir}).status,'absent')
    writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:'bad'}))
    assert.equal(removePluginMcp({configDir:dir}).status,'mcp-invalid')
    writeFileSync(join(dir,'library.json'),'{broken')
    assert.equal(removePluginMcp({configDir:dir}).status,'library-invalid')
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
})

test('插件仍启用或状态无法读取时保留 MCP，关闭后才清理', () => {
  const dir=mkdtempSync(join(tmpdir(),'magpie-free-search-mcp-state-'))
  try {
    assert.equal(pluginStillEnabled({configDir:dir}),true)
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'https://github.com/stanlylove/magpie-free-search'}]}))
    assert.equal(pluginStillEnabled({configDir:dir}),true)
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'https://github.com/stanlylove/magpie-free-search',off:true}]}))
    assert.equal(pluginStillEnabled({configDir:dir}),false)
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'@guotree/magpie-websearch@latest'},{spec:'https://github.com/stanlylove/magpie-free-search',off:true}]}))
    assert.equal(pluginStillEnabled({configDir:dir}),false)
    writeFileSync(join(dir,'plugins.json'),JSON.stringify([{spec:'https://github.com/stanlylove/magpie-free-search'}]))
    assert.equal(pluginStillEnabled({configDir:dir}),true)
    writeFileSync(join(dir,'plugins.json'),'{broken')
    assert.equal(pluginStillEnabled({configDir:dir}),true)
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({other:'kept'}))
    assert.equal(pluginStillEnabled({configDir:dir}),true)
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'https://github.com/stanlylove/not-magpie-free-search'}]}))
    assert.equal(pluginStillEnabled({configDir:dir}),true)
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'https://github.com/stanlylove/magpie-free-search.git',off:false}]}))
    assert.equal(pluginStillEnabled({configDir:dir}),true)
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'https://github.com/stanlylove/magpie-free-search',off:true},{spec:'https://github.com/stanlylove/magpie-free-search',off:false}]}))
    assert.equal(pluginStillEnabled({configDir:dir}),true)
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[]}))
    assert.equal(pluginStillEnabled({configDir:dir}),false)
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
})

test('扩展工具关闭时加载插件会清掉上次留下的本插件 MCP', async () => {
  const dir=mkdtempSync(join(tmpdir(),'magpie-free-search-mcp-off-'))
  const keys=['MAGPIE_CONFIG_DIR','NODE_TEST_CONTEXT']
  const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]))
  try {
    writeFileSync(join(dir,'gateway.json'),JSON.stringify({addr:'127.0.0.1:3425'}))
    writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:[],pluginsOffered:['magpie-free-search-port']}))
    assert.equal(ensurePluginMcp({configDir:dir}).status,'added')
    const hooks=await FreeSearchPlugin({}, {extraTools:false})
    assert.equal(hooks.tool,undefined)
    assert.equal(JSON.parse(readFileSync(join(dir,'library.json'),'utf8')).mcp.length,1)

    delete process.env.NODE_TEST_CONTEXT
    process.env.MAGPIE_CONFIG_DIR=dir
    const live=await FreeSearchPlugin({}, {extraTools:false})
    assert.equal(live.tool,undefined)
    assert.deepEqual(JSON.parse(readFileSync(join(dir,'library.json'),'utf8')).mcp,[])

    assert.equal(ensurePluginMcp({configDir:dir}).status,'added')
    const again=await FreeSearchPlugin({}, {extraTools:true})
    assert.ok(again.tool.web_search)
    assert.equal(JSON.parse(readFileSync(join(dir,'library.json'),'utf8')).mcp.length,1)
  } finally {
    for(const k of keys) if(saved[k]===undefined) delete process.env[k]; else process.env[k]=saved[k]
    rmSync(dir,{recursive:true,force:true})
  }
})

test('宿主重启时旧进程退出不会删掉新进程补回的 MCP 记录', () => {
  const dir=mkdtempSync(join(tmpdir(),'magpie-free-search-host-race-'))
  const script=join(dir,'host.mjs')
  try {
    writeFileSync(join(dir,'gateway.json'),JSON.stringify({addr:'127.0.0.1:3425'}))
    writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:[],pluginsOffered:['magpie-free-search-port']}))
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'https://github.com/stanlylove/magpie-free-search'}]}))
    writeFileSync(script,`
import { FreeSearchPlugin } from ${JSON.stringify(new URL('./index.mjs',import.meta.url).href)}
const mode=process.argv[2]
await FreeSearchPlugin({}, { extraTools: true })
if(mode==='hold') setTimeout(()=>{}, 5000)
`)
    const run=(mode)=>spawnSync(process.execPath,[script,mode],{env:{...process.env,MAGPIE_CONFIG_DIR:dir,NODE_TEST_CONTEXT:''},encoding:'utf8',timeout:20000})
    assert.equal(run('first').status,0)
    const first=JSON.parse(readFileSync(join(dir,'magpie-free-search.host.json'),'utf8'))
    assert.ok(first.token)
    assert.equal(JSON.parse(readFileSync(join(dir,'library.json'),'utf8')).mcp.length,1)

    assert.equal(run('second').status,0)
    const second=JSON.parse(readFileSync(join(dir,'magpie-free-search.host.json'),'utf8'))
    assert.notEqual(second.token,first.token)
    writeFileSync(join(dir,'magpie-free-search.host.json'),JSON.stringify(second))
    assert.equal(JSON.parse(readFileSync(join(dir,'library.json'),'utf8')).mcp.length,1)

    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'https://github.com/stanlylove/magpie-free-search',off:true}]}))
    assert.equal(run('third').status,0)
    assert.equal(JSON.parse(readFileSync(join(dir,'library.json'),'utf8')).mcp.length,0)
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
})

test('加载后宿主整份写回 Library 时，后续校验会补回记录', async () => {
  const dir=mkdtempSync(join(tmpdir(),'magpie-free-search-host-rewrite-'))
  const script=join(dir,'host.mjs')
  try {
    writeFileSync(join(dir,'gateway.json'),JSON.stringify({addr:'127.0.0.1:3425'}))
    writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:[],pluginsOffered:['magpie-free-search-port']}))
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'https://github.com/stanlylove/magpie-free-search'}]}))
    writeFileSync(script,`
import { FreeSearchPlugin } from ${JSON.stringify(new URL('./index.mjs',import.meta.url).href)}
await FreeSearchPlugin({}, { extraTools: true })
setTimeout(() => {}, 2500)
`)
    const host=spawn(process.execPath,[script],{env:{...process.env,MAGPIE_CONFIG_DIR:dir,NODE_TEST_CONTEXT:''},stdio:'ignore'})
    try {
      await new Promise(r=>setTimeout(r,400))
      // Magpie saves the copy it read at start, after the plugin loaded.
      writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:[],pluginsOffered:['magpie-free-search-port']}))
      await new Promise(r=>setTimeout(r,2200))
      const library=JSON.parse(readFileSync(join(dir,'library.json'),'utf8'))
      assert.equal(library.mcp.filter(x=>x.plugin==='magpie-free-search-port').length,1)
    } finally {
      host.kill()
      await new Promise(resolve=>host.once('exit',resolve))
    }
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
})

test('旧宿主延迟退出时不会删掉新宿主补回的记录', async () => {
  const dir=mkdtempSync(join(tmpdir(),'magpie-free-search-host-late-'))
  const script=join(dir,'host.mjs')
  try {
    writeFileSync(join(dir,'gateway.json'),JSON.stringify({addr:'127.0.0.1:3425'}))
    writeFileSync(join(dir,'library.json'),JSON.stringify({mcp:[],pluginsOffered:['magpie-free-search-port']}))
    writeFileSync(join(dir,'plugins.json'),JSON.stringify({plugins:[{spec:'https://github.com/stanlylove/magpie-free-search'}]}))
    writeFileSync(script,`
import { FreeSearchPlugin } from ${JSON.stringify(new URL('./index.mjs',import.meta.url).href)}
await FreeSearchPlugin({}, { extraTools: true })
if(process.argv[2]==='hold') setTimeout(()=>{}, 20000)
`)
    const env={...process.env,MAGPIE_CONFIG_DIR:dir,NODE_TEST_CONTEXT:''}
    const oldHost=spawn(process.execPath,[script,'hold'],{env,stdio:'ignore'})
    try {
      const tokenFile=join(dir,'magpie-free-search.host.json')
      const deadline=Date.now()+8000
      while(!existsSync(tokenFile) && Date.now()<deadline) await new Promise(r=>setTimeout(r,50))
      assert.ok(existsSync(tokenFile),'the old host never loaded')
      const oldToken=JSON.parse(readFileSync(tokenFile,'utf8')).token

      const fresh=spawnSync(process.execPath,[script,'once'],{env,encoding:'utf8',timeout:20000})
      assert.equal(fresh.status,0,fresh.stderr)
      const newToken=JSON.parse(readFileSync(tokenFile,'utf8')).token
      assert.notEqual(newToken,oldToken)
      assert.equal(JSON.parse(readFileSync(join(dir,'library.json'),'utf8')).mcp.length,1)

      oldHost.kill('SIGTERM')
      await new Promise(resolve=>oldHost.once('exit',resolve))
      assert.equal(JSON.parse(readFileSync(join(dir,'library.json'),'utf8')).mcp.length,1)
    } finally {
      if(oldHost.exitCode===null && oldHost.signalCode===null) oldHost.kill()
    }
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
})

test('Keenable MCP 兼容 [srh_…] 前缀结果块并忽略 CRLF (#229)', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['keenable'], mode: 'keenable', extraTools: true })
  const text = [
    '[srh_abc1] Title: Prefixed result',
    '[srh_abc1] URL: https://example.com/srh',
    '[srh_abc1] Published: 2026-02-02',
    '[srh_abc1] Snippets:',
    'first line',
    'second line',
    'third line',
    'fourth line',
  ].join('\r\n')
  await withFetch(async () => json({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text }] } }), async () => {
    const r = JSON.parse(await tool.web_search.execute({ query: 'keenable prefixed' }, context()))
    assert.equal(r.results[0].url, 'https://example.com/srh')
    assert.equal(r.results[0].title, 'Prefixed result')
    assert.equal(r.results[0].date, '2026-02-02')
    assert.match(r.results[0].snippet, /first line second line third line/)
    assert.ok(!r.results[0].snippet.includes('fourth line'))
  })
})

test('搜索预算：0 跟随搜索强度档位，正数夹在 1–120 秒', () => {
  assert.equal(effectiveSearchBudgetMs(0, 'off'), 30000)
  assert.equal(effectiveSearchBudgetMs(0, 'fast'), 8000)
  assert.equal(effectiveSearchBudgetMs(0, 'balanced'), 15000)
  assert.equal(effectiveSearchBudgetMs(0, 'deep'), 30000)
  assert.equal(effectiveSearchBudgetMs(500, 'fast'), 1000)
  assert.equal(effectiveSearchBudgetMs(500000, 'fast'), 120000)
  assert.equal(effectiveSearchBudgetMs(-5, 'balanced'), 15000)
  assert.equal(effectiveSearchBudgetMs('abc', 'deep'), 30000)
  assert.equal(effectiveSearchBudgetMs(12345.6, 'off'), 12346)
})

test('结果质量评估：覆盖率、重复与垃圾域名按上游阈值判定', () => {
  const good = assessResultQuality({ query: 'codex desktop search', sources: [
    { title: 'Codex desktop search guide', snippet: 'how codex desktop works', url: 'https://a.example/x' },
    { title: 'Desktop search tips', snippet: 'codex search', url: 'https://b.example/y' },
  ] })
  assert.equal(good.level, 'high')
  assert.equal(good.lowConfidence, false)
  assert.equal(good.coverage, 1)

  const empty = assessResultQuality({ query: 'anything', sources: [] })
  assert.equal(empty.level, 'low')
  assert.deepEqual(empty.reasons, ['empty'])

  const irrelevant = assessResultQuality({ query: 'quantum chromodynamics', sources: [
    { title: 'Cooking recipes', snippet: 'pasta', url: 'https://cooking.example/a' },
    { title: 'Gardening', snippet: 'tomatoes', url: 'https://garden.example/b' },
  ] })
  assert.equal(irrelevant.lowConfidence, true)
  assert.ok(irrelevant.reasons.includes('low-relevance'))

  const duplicates = assessResultQuality({ query: 'dup query', sources: [
    { title: 'dup query', snippet: 'x', url: 'https://same.example/a' },
    { title: 'dup query', snippet: 'x', url: 'https://same.example/a' },
    { title: 'dup query', snippet: 'x', url: 'https://same.example/a' },
  ] })
  assert.ok(duplicates.reasons.includes('duplicate'))

  const spam = assessResultQuality({ query: 'spam query', sources: [
    { title: 'spam query', snippet: 'x', url: 'https://casino1.com/a' },
    { title: 'spam query', snippet: 'x', url: 'https://spam.org/b' },
  ] })
  assert.ok(spam.reasons.includes('spam'))

  const zh = assessResultQuality({ query: '人工智能 搜索', sources: [
    { title: '人工智能搜索工具', snippet: '', url: 'https://a.example/z' },
  ] })
  assert.equal(zh.lowConfidence, false)
  assert.equal(zh.coverage, 1)
})

test('结果质量门控默认关闭；开启后跳过低质引擎继续回退', async () => {
  const routes = url => String(url).includes('api.github.com')
    ? json({ items: [{ html_url: 'https://github.com/a/b', full_name: 'a/b', description: 'unrelated widget' }] })
    : json({ hits: Array.from({ length: 3 }, (_, i) => ({ url: `https://news.example/${i}`, title: `Codex desktop search ${i}`, points: 10, num_comments: 1, created_at: '2026-12-01T00:00:00Z' })) })
  const options = { enabled: ['github', 'hackernews'], mode: 'github', fallback: ['hackernews'], extraTools: true }

  const off = await FreeSearchPlugin({}, options)
  await withFetch(async url => routes(url), async () => {
    const r = JSON.parse(await off.tool.web_search.execute({ query: 'codex desktop search' }, context()))
    assert.equal(r.engine, 'github')
    assert.equal(r.meta.engineUsed, 'github')
    assert.equal(r.meta.quality.level, 'low')
    assert.equal(r.meta.degraded, true)
  })

  const on = await FreeSearchPlugin({}, { ...options, qualityGate: 'on' })
  await withFetch(async url => routes(url), async () => {
    const r = JSON.parse(await on.tool.web_search.execute({ query: 'codex desktop search' }, context()))
    assert.equal(r.engine, 'hackernews')
    assert.ok(r.results.length >= 3)
    assert.equal(r.meta.engineUsed, 'hackernews')
    assert.ok(r.meta.fallbackChain.includes('github'))
    assert.equal(r.meta.quality.level, 'high')
    assert.equal(r.meta.degraded, true)
  })
})

test('设置项完整对齐：页面控件、默认值与运行时配置一一对应', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const js = readFileSync(new URL('./page/app.js', import.meta.url), 'utf8')
  const src = readFileSync(new URL('./index.mjs', import.meta.url), 'utf8')
  const filters = new Set(['engineFilter', 'keyedFilter', 'scholarFilter'])
  const controls = [...html.matchAll(/<(?:input|select|textarea)\b[^>]*\bid="([^"]+)"/g)].map(m => m[1]).filter(id => !filters.has(id))
  const dynamic = ['enabled', 'fallbackOn', 'disabledTools']
  const defaultKeys = [...src.match(/const DEFAULTS = \{([\s\S]*?)\n\}/)[1].matchAll(/^\s{2}([A-Za-z0-9_]+):/gm)].map(m => m[1])
  const appKeys = [...js.match(/const defaults = \{([\s\S]*?)\n  \}/)[1].matchAll(/^\s{4}([A-Za-z0-9_]+):/gm)].map(m => m[1])
  assert.deepEqual([...new Set([...controls, ...dynamic])].sort(), [...defaultKeys].sort())
  assert.deepEqual([...appKeys].sort(), [...defaultKeys].sort())
  assert.equal(internals.cfg({ mode: 'nonexistent' }).mode, 'auto')
  assert.equal(internals.cfg({ mode: 'npm' }).mode, 'npm')
  assert.equal(internals.cfg({ safeSearch: 'bogus' }).safeSearch, 'moderate')
  assert.equal(internals.cfg({ safeSearch: 'strict' }).safeSearch, 'strict')
  assert.deepEqual(internals.cfg({ fallback: [] }).fallback, ['bing', 'ddg', 'ddg-lite', 'anysearch', 'tavily', 'you', 'wikipedia'])
})

test('设置页空缓存时长保持留空默认，结果上限提示与保存校验一致', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const js = readFileSync(new URL('./page/app.js', import.meta.url), 'utf8')
  assert.match(js, /next\.cacheMinutes = cacheMinutesValue === '' \? '' : Number\(cacheMinutesValue\)/)
  assert.match(js, /next\.cacheMinutes !== '' && \(!Number\.isFinite\(next\.cacheMinutes\)/)
  assert.match(js, /error\?\.message \|\| String\(error\)/)
  assert.doesNotMatch(html, /0 或非法值回退 20/)
  assert.match(html, /合并去重后的最大结果数，1–100。/)
})

test('无 article/main 页面正文抽取不抛错并剔除导航与页脚', async () => {
  const page = '<html><body><nav class="navbar">NAV_ONLY_TEXT</nav><section><h1>Garden guide</h1><p>'
    + 'Garden content sentence for extraction. '.repeat(30)
    + '</p></section><footer>FOOTER_ONLY_TEXT</footer></body></html>'
  const { tool } = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true, extract:'simple' })
  await withFetch(async () => new Response(page, { headers:{ 'content-type':'text/html' } }), async () => {
    const r = JSON.parse(await tool.web_fetch.execute({ url:'https://93.184.216.34/no-main' }, context()))
    assert.match(r.content, /Garden content sentence/)
    assert.ok(!r.content.includes('NAV_ONLY_TEXT'))
    assert.ok(!r.content.includes('FOOTER_ONLY_TEXT'))
  })
})

test('application/xhtml+xml 页面可以正常抓取', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true })
  const body = '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>XHTML_UNIQUE_CONTENT is readable.</p></body></html>'
  await withFetch(async () => new Response(body, { headers:{ 'content-type':'application/xhtml+xml; charset=utf-8' } }), async () => {
    const r = JSON.parse(await tool.web_fetch.execute({ url:'https://93.184.216.34/xhtml' }, context()))
    assert.match(r.content, /XHTML_UNIQUE_CONTENT/)
  })
})

test('Bing year 映射 ez4，工具 schema 限制时间枚举，原生无效值被忽略', async () => {
  const hooks = await FreeSearchPlugin({}, { enabled:['bing'], mode:'bing', extraTools:true, cache:false })
  const html = '<li class="b_algo"><h2><a href="https://example.com/bing-year">Year result</a></h2><p>year snippet</p></li>'
  let requested = ''
  await withFetch(async url => { requested = String(url); return new Response(html, { headers:{ 'content-type':'text/html' } }) }, async () => {
    const r = JSON.parse(await hooks.tool.web_search.execute({ query:'bing year mapping', timeRange:'year' }, context()))
    assert.equal(r.results[0].url, 'https://example.com/bing-year')
  })
  assert.equal(new URL(requested).searchParams.get('filters'), 'ex1:"ez4"')
  for (const id of ['web_search', 'advanced_search', 'multi_search'])
    assert.deepEqual(hooks.tool[id].args.properties.timeRange.enum, ['day', 'week', 'month', 'year'])
  assert.throws(() => hooks.tool.web_search.execute({ query:'bad time range', timeRange:'decade' }, context()), /Invalid argument: timeRange/)
  requested = ''
  await withFetch(async url => { requested = String(url); return new Response(html, { headers:{ 'content-type':'text/html' } }) }, async () => {
    await hooks.search.bing.execute({ query:'native invalid range', count:1, key:'', timeRange:'decade' }, context())
  })
  assert.equal(new URL(requested).searchParams.get('filters'), null)
})

test('失败冷却保留原失败类别，避免退化为 unknown', async () => {
  const hooks = await FreeSearchPlugin({}, { enabled:[], keylessFirst:false })
  let calls = 0
  await withFetch(async () => { calls++; return new Response('unauthorized', { status:401 }) }, async () => {
    let first
    try { await hooks.search.you.execute({ query:'cooling auth test 14', count:1, key:'' }, context()) } catch (error) { first = error }
    assert.match(first.message, /HTTP 401/)
    assert.equal(classifyFailure(first), 'auth')
    let second
    try { await hooks.search.you.execute({ query:'cooling auth test 14', count:1, key:'' }, context()) } catch (error) { second = error }
    assert.match(second.message, /cooling down/)
    assert.equal(classifyFailure(second), 'auth')
    assert.equal(calls, 1)
  })
})

test('cache_search 尊重当前缓存开关和时长，并清理过期搜索摘要', async () => {
  const keyword = 'cachepolicyuniquequery'
  const npmResult = { objects:[{ package:{ name:keyword, version:'1.0.0', description:keyword, links:{ npm:'https://www.npmjs.com/package/' + keyword } } }] }
  const writer = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true, cache:true, cacheMinutes:5 })
  await withFetch(async () => json(npmResult), async () => {
    const r = JSON.parse(await writer.tool.platform_search.execute({ query:keyword + ' probe', platform:'npm' }, context()))
    assert.match(r.results[0].title, new RegExp(keyword))
  })
  for (const options of [{ cache:false }, { cache:true, cacheMinutes:0 }]) {
    const reader = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true, ...options })
    await withFetch(async () => { throw Error('network must not be called') }, async () => {
      const cached = JSON.parse(await reader.tool.cache_search.execute({ query:keyword }, context()))
      assert.deepEqual(cached.results, [])
    })
  }
})

test('removePluginMcp 在缺少 mcp 数组时仍清理 pluginsOffered，ensurePluginMcp 补充缺失标记', () => {
  const dir = mkdtempSync(join(tmpdir(), 'magpie-free-search-mcp-edge-'))
  try {
    writeFileSync(join(dir, 'gateway.json'), JSON.stringify({ addr:'127.0.0.1:3425' }))
    writeFileSync(join(dir, 'library.json'), JSON.stringify({ pluginsOffered:['magpie-free-search-port'], other:'kept' }))
    assert.equal(removePluginMcp({ configDir:dir }).status, 'removed')
    let library = JSON.parse(readFileSync(join(dir, 'library.json'), 'utf8'))
    assert.equal(library.mcp, undefined)
    assert.equal(library.other, 'kept')
    assert.deepEqual(library.pluginsOffered, [])

    writeFileSync(join(dir, 'library.json'), JSON.stringify({
      mcp:[{ name:'magpie-free-search-port', transport:'http', url:'http://127.0.0.1:3425/mcp/magpie/tools/magpie-free-search-port', plugin:'magpie-free-search-port' }],
    }))
    assert.equal(ensurePluginMcp({ configDir:dir }).status, 'updated')
    library = JSON.parse(readFileSync(join(dir, 'library.json'), 'utf8'))
    assert.deepEqual(library.pluginsOffered, ['magpie-free-search-port'])
    assert.equal(ensurePluginMcp({ configDir:dir }).status, 'present')
  } finally {
    rmSync(dir, { recursive:true, force:true })
  }
})

test('maxResults 小数向下取整，结果数不超过配置', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true, maxResults:2.9 })
  const items = ['alpha', 'beta', 'gamma', 'delta'].map((name, i) => ({ package:{ name:name + 'maxround', version:'1.0.' + i, description:'desc', links:{ npm:'https://www.npmjs.com/package/' + name + 'maxround' } } }))
  await withFetch(async () => json({ objects:items }), async () => {
    const r = JSON.parse(await tool.platform_search.execute({ query:'max results rounding', platform:'npm' }, context()))
    assert.equal(r.results.length, 2)
  })
})

test('天气工具解析地理编码与预报，视频工具解析 Bing 并回退 DDG', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true })
  await withFetch(async url => {
    if (String(url).startsWith('https://geocoding-api.open-meteo.com/'))
      return json({ results:[{ name:'Hong Kong', country:'Hong Kong', latitude:22.3, longitude:114.2 }] })
    if (String(url).startsWith('https://api.open-meteo.com/'))
      return json({ timezone:'Asia/Hong_Kong', current:{ temperature_2m:24 }, daily:{ time:['2026-12-24', '2026-12-25'] } })
    throw Error('unexpected weather URL: ' + url)
  }, async () => {
    const r = JSON.parse(await tool.weather.execute({ city:'Hong Kong', days:2 }, context()))
    assert.equal(r.location, 'Hong Kong, Hong Kong')
    assert.equal(r.source, 'Open-Meteo')
    assert.equal(r.timezone, 'Asia/Hong_Kong')
    assert.equal(r.daily.time.length, 2)
  })
  const bingVideo = '<div vrhm="{&quot;murl&quot;:&quot;https://example.com/bing-video&quot;,&quot;vt&quot;:&quot;Bing video&quot;,&quot;du&quot;:&quot;1:00&quot;,&quot;vd&quot;:&quot;desc&quot;}"></div>'
  await withFetch(async url => {
    if (String(url).includes('bing.com/videos/asyncv2')) return new Response(bingVideo, { headers:{ 'content-type':'text/html' } })
    throw Error('unexpected video URL: ' + url)
  }, async () => {
    const r = JSON.parse(await tool.video_search.execute({ query:'bing video test' }, context()))
    assert.equal(r.engine, 'bing-videos')
    assert.equal(r.results[0].url, 'https://example.com/bing-video')
    assert.equal(r.results[0].title, 'Bing video')
  })
  await withFetch(async url => {
    if (String(url).includes('duckduckgo.com/v.js'))
      return new Response('vqd123({"results":[{"content":"https://example.com/ddg-video","title":"DDG video","uploader":"Uploader","duration":"2:00"}]})', { headers:{ 'content-type':'application/json' } })
    if (String(url).includes('duckduckgo.com/?')) return new Response('<html>vqd="123-456"</html>', { headers:{ 'content-type':'text/html' } })
    throw Error('unexpected ddg URL: ' + url)
  }, async () => {
    const r = JSON.parse(await tool.video_search.execute({ query:'ddg video test', source:'ddg' }, context()))
    assert.equal(r.engine, 'ddg-videos')
    assert.equal(r.results[0].url, 'https://example.com/ddg-video')
    assert.match(r.results[0].snippet, /Uploader/)
  })
})

test('free_search_test 汇总各已启用来源的成败诊断', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['npm', 'pypi'], mode:'multi', extraTools:true, cache:false })
  let pypiCalls = 0
  await withFetch(async url => {
    if (String(url).includes('registry.npmjs.org')) return json(npmData)
    if (String(url).includes('pypi.org')) { pypiCalls++; return new Response('service unavailable', { status:503 }) }
    throw Error('unexpected diagnose URL: ' + url)
  }, async () => {
    const r = JSON.parse(await tool.free_search_test.execute({ query:'diagnose test 14' }, context()))
    assert.equal(r.diagnostics.length, 2)
    const npm = r.diagnostics.find(x => x.engine === 'npm')
    const pypi = r.diagnostics.find(x => x.engine === 'pypi')
    assert.equal(npm.status, 'ok')
    assert.match(npm.detail, /1 results/)
    assert.equal(pypi.status, 'failed')
    assert.match(pypi.detail, /HTTP 503/)
    assert.equal(pypiCalls, 2)
  })
})

test('file_search 只读搜索本地文本文件并跳过隐藏、依赖、敏感、二进制与大文件', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mfs-fs-'))
  try {
    mkdirSync(join(dir, 'src'), { recursive: true })
    mkdirSync(join(dir, 'node_modules', 'pkg'), { recursive: true })
    writeFileSync(join(dir, 'src', 'app.js'), 'const before = 1\nconst needle = "hello"\nconst after = 2\n')
    writeFileSync(join(dir, '.hidden.txt'), 'needle hidden\n')
    writeFileSync(join(dir, 'node_modules', 'pkg', 'index.js'), 'needle dependency\n')
    writeFileSync(join(dir, 'credentials.json'), 'needle secret\n')
    writeFileSync(join(dir, 'secret.pem'), 'needle key\n')
    writeFileSync(join(dir, 'data.bin'), Buffer.from('needle\u0000binary'))
    writeFileSync(join(dir, 'huge.txt'), `needle ${'x'.repeat(1024 * 1024 + 10)}`)
    const { tool } = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true })
    const result = JSON.parse(await tool.file_search.execute({ query:'needle', path:dir }, context()))
    assert.equal(result.root.toLowerCase(), dir.toLowerCase())
    assert.equal(result.query, 'needle')
    assert.equal(result.matches.length, 1)
    assert.equal(result.matches[0].path, 'src/app.js')
    assert.equal(result.matches[0].line, 2)
    assert.match(result.matches[0].text, /needle/)
    assert.deepEqual(result.matches[0].context.map(x => x.line), [1, 3])
    assert.equal(result.truncated, false)
    assert.ok(result.filesScanned >= 1)
    await assert.rejects(tool.file_search.execute({ query:'   ', path:dir }, context()), /query is required/)
    await assert.rejects(tool.file_search.execute({ query:'needle', path:join(dir, 'missing') }, context()), /path not found/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('file_search 支持 glob、正则、大小写、结果上限与工具箱调用', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mfs-fs2-'))
  try {
    mkdirSync(join(dir, 'docs'), { recursive: true })
    writeFileSync(join(dir, 'docs', 'a.md'), 'Alpha Token\nsecond\nThird\n')
    writeFileSync(join(dir, 'src.js'), 'token lowercase\ntoken again\n')
    const { tool } = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true })
    const globbed = JSON.parse(await tool.file_search.execute({ query:'token', path:dir, glob:'*.md', contextLines:0 }, context()))
    assert.deepEqual(globbed.matches.map(x => x.path), ['docs/a.md'])
    assert.deepEqual(globbed.matches[0].context, [])
    const regex = JSON.parse(await tool.file_search.execute({ query:'to?ken', path:dir, regex:true, caseSensitive:true }, context()))
    assert.deepEqual(regex.matches.map(x => `${x.path}:${x.line}`), ['src.js:1', 'src.js:2'])
    const limited = JSON.parse(await tool.file_search.execute({ query:'token', path:dir, maxResults:1 }, context()))
    assert.equal(limited.matches.length, 1)
    assert.equal(limited.truncated, true)
    await assert.rejects(tool.file_search.execute({ query:'(', path:dir, regex:true }, context()), /invalid regular expression/)
    const boxedPlugin = await FreeSearchPlugin({}, { enabled:['npm'], mode:'npm', extraTools:true, toolbox:true })
    const boxed = JSON.parse(await boxedPlugin.tool.extra_search.execute({ mode:'file', args:{ query:'Alpha', path:dir, glob:'*.md' } }, context()))
    assert.equal(boxed.matches[0].path, 'docs/a.md')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('GitHub 前缀代理仅重写白名单 https 地址并还原原始链接', () => {
  assert.equal(normalizeGithubPrefix('https://gh-proxy.org'), 'https://gh-proxy.org/')
  assert.equal(normalizeGithubPrefix('https://gh-proxy.org/base'), 'https://gh-proxy.org/base/')
  assert.equal(normalizeGithubPrefix('http://gh-proxy.org/'), '')
  assert.equal(normalizeGithubPrefix('https://user:pw@gh-proxy.org/'), '')
  assert.equal(normalizeGithubPrefix('https://gh-proxy.org/?x=1'), '')
  assert.equal(normalizeGithubPrefix('https://gh-proxy.org/#hash'), '')
  assert.equal(normalizeGithubPrefix(''), '')
  const prefix = 'https://gh-proxy.org/'
  assert.equal(githubRequestUrl('https://api.github.com/search/repositories?q=x', prefix), 'https://gh-proxy.org/https://api.github.com/search/repositories?q=x')
  assert.equal(githubRequestUrl('https://example.com/search?q=x', prefix), 'https://example.com/search?q=x')
  assert.equal(githubRequestUrl('http://api.github.com/search/repositories?q=x', prefix), 'http://api.github.com/search/repositories?q=x')
  assert.equal(githubRequestUrl('https://api.github.com/search/repositories?q=x', ''), 'https://api.github.com/search/repositories?q=x')
  assert.equal(restoreGithubUrl('https://gh-proxy.org/https://api.github.com/search/repositories?q=x', prefix), 'https://api.github.com/search/repositories?q=x')
  assert.equal(restoreGithubUrl('https://gh-proxy.org/https://evil.example/x', prefix), 'https://gh-proxy.org/https://evil.example/x')
})

test('platform_search 的 GitHub 查询走前缀代理，非法前缀回退直连', async () => {
  const prefix = 'https://93.184.216.34/'
  const seen = []
  await withFetch(async url => {
    seen.push(String(url))
    return json({ items:[{ html_url:'https://github.com/example/proxied', full_name:'example/proxied', description:'repo' }] })
  }, async () => {
    const { tool } = await FreeSearchPlugin({}, { enabled:['github'], mode:'github', extraTools:true, githubPrefix:prefix })
    const r = JSON.parse(await tool.platform_search.execute({ query:'proxy test', platform:'github' }, context()))
    assert.equal(r.results[0].url, 'https://github.com/example/proxied')
  })
  assert.equal(seen.length, 1)
  assert.ok(seen[0].startsWith(`${prefix}https://api.github.com/search/repositories?q=proxy%20test`), seen[0])
  seen.length = 0
  await withFetch(async url => {
    seen.push(String(url))
    return json({ items:[] })
  }, async () => {
    const { tool } = await FreeSearchPlugin({}, { enabled:['github'], mode:'github', extraTools:true, githubPrefix:'http://93.184.216.34/' })
    await tool.platform_search.execute({ query:'direct test', platform:'github' }, context())
  })
  assert.equal(seen.length, 1)
  assert.ok(seen[0].startsWith('https://api.github.com/search/repositories?q=direct%20test'), seen[0])
})

test('设置页提供 GitHub 前缀代理与本地文件搜索选项', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const js = readFileSync(new URL('./page/app.js', import.meta.url), 'utf8')
  assert.match(html, /id="githubPrefix"/)
  assert.match(html, /GitHub 前缀代理/)
  assert.match(js, /\['file_search','本地文件搜索'/)
  assert.match(js, /githubPrefix:''/)
  assert.match(js, /githubPrefix: \$\('githubPrefix'\)\.value/)
  assert.match(js, /'yuanbaoSite','githubPrefix','googleCseId'[^\]]*\]\) next\[id\] = \$\(id\)\.value\.trim\(\)/)
  assert.match(js, /next\.githubPrefix = `\$\{prefix\.origin\}/)
})

test('runWithSignalAbort 在信号中止时立即拒绝，不等待不响应信号的内部任务', async () => {
  const ctrl = new AbortController()
  const inner = new Promise((_resolve, reject) => setTimeout(() => reject(new Error('late failure')), 200))
  setTimeout(() => ctrl.abort(new Error('attempt cutoff')), 40)
  const started = Date.now()
  await assert.rejects(runWithSignalAbort(() => inner, ctrl.signal), /attempt cutoff/)
  assert.ok(Date.now() - started < 180)
  await new Promise(resolve => setTimeout(resolve, 220))
})

test('单引擎尝试超时：0 自动为总预算一半且不超过 10 秒，显式值夹在 1–60 秒', () => {
  assert.equal(normalizeEngineTimeoutMs(undefined), 0)
  assert.equal(normalizeEngineTimeoutMs(''), 0)
  assert.equal(normalizeEngineTimeoutMs('abc'), 0)
  assert.equal(normalizeEngineTimeoutMs(-1), 0)
  assert.equal(normalizeEngineTimeoutMs(500), 1000)
  assert.equal(normalizeEngineTimeoutMs(1500.4), 1500)
  assert.equal(normalizeEngineTimeoutMs(999999), 60000)
  assert.equal(effectiveAttemptTimeoutMs({ engineTimeoutMs: 0, budgetMs: 8000 }), 4000)
  assert.equal(effectiveAttemptTimeoutMs({ engineTimeoutMs: 0, budgetMs: 15000 }), 7500)
  assert.equal(effectiveAttemptTimeoutMs({ engineTimeoutMs: 0, budgetMs: 30000 }), 10000)
  assert.equal(effectiveAttemptTimeoutMs({ engineTimeoutMs: 0, budgetMs: 0 }), 10000)
  assert.equal(effectiveAttemptTimeoutMs({ engineTimeoutMs: 2000, budgetMs: 15000 }), 2000)
  assert.equal(effectiveAttemptTimeoutMs({ engineTimeoutMs: 20000, budgetMs: 15000 }), 15000)
})

const hangUntilAborted = init => new Promise((_resolve, reject) => {
  const abort = () => reject(new DOMException('Aborted', 'AbortError'))
  if (init?.signal?.aborted) abort()
  else init?.signal?.addEventListener('abort', abort, { once: true })
})

test('单引擎超时按瞬态失败回退下一个候选并短冷却，不耗尽总预算', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['bing','npm'], mode:'bing', fallback:['npm'], fallbackOn:['transient','unknown'], searchBudgetMs:1000, engineTimeoutMs:0, cache:false, extraTools:true })
  let bingCalls = 0, npmCalls = 0
  await withFetch(async (url, init) => {
    if (String(url).includes('bing.com')) { bingCalls++; return hangUntilAborted(init) }
    npmCalls++; return json(npmData)
  }, async () => {
    const started = Date.now()
    const first = JSON.parse(await tool.web_search.execute({ query:'attempt timeout fallback' }, context()))
    assert.equal(first.mode, 'single')
    assert.equal(first.engine, 'npm')
    assert.equal(first.fallback, true)
    assert.equal(first.results[0].url, 'https://www.npmjs.com/package/react')
    assert.ok(first.failures.some(x => /^bing: timed out after 0\.5s$/.test(x)))
    assert.ok(Date.now() - started < 2000)
    const second = JSON.parse(await tool.web_search.execute({ query:'attempt timeout fallback second' }, context()))
    assert.equal(second.mode, 'single')
    assert.equal(second.engine, 'npm')
    assert.ok(second.failures.some(x => /bing is cooling down/.test(x)))
  })
  assert.equal(bingCalls, 1)
  assert.equal(npmCalls, 2)
})

test('显式 engineTimeoutMs 生效并在原总预算内回退下一个候选', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['ddg','wikipedia'], mode:'ddg', fallback:['wikipedia'], searchBudgetMs:5000, engineTimeoutMs:1000, cache:false, extraTools:true })
  let ddgCalls = 0
  await withFetch(async (url, init) => {
    if (String(url).includes('duckduckgo.com')) { ddgCalls++; return hangUntilAborted(init) }
    return json({ query: { pages: { 1: { title: 'Engine Timeout Wiki', extract: 'wiki snippet about timeouts' } } } })
  }, async () => {
    const started = Date.now()
    const r = JSON.parse(await tool.web_search.execute({ query:'engine timeout fallback' }, context()))
    assert.equal(r.mode, 'single')
    assert.equal(r.engine, 'wikipedia')
    assert.equal(r.fallback, true)
    assert.ok(r.failures.some(x => /^ddg: timed out after 1s$/.test(x)))
    assert.ok(Date.now() - started >= 900)
  })
  assert.equal(ddgCalls, 1)
})

test('总预算耗尽仍按总超时处理，且不给引擎写冷却', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['pypi'], mode:'pypi', searchBudgetMs:1000, engineTimeoutMs:5000, cache:false, extraTools:true })
  let calls = 0
  let hang = true
  await withFetch(async (url, init) => {
    calls++
    if (hang) return hangUntilAborted(init)
    return json({ info: { name: 'demo', version: '1.0.0', summary: 'demo package', package_url: 'https://pypi.org/project/demo/' } })
  }, async () => {
    const started = Date.now()
    const first = JSON.parse(await tool.web_search.execute({ query:'budget deadline no cooldown' }, context()))
    assert.equal(first.mode, 'failed')
    assert.ok(Date.now() - started >= 900)
    hang = false
    const second = JSON.parse(await tool.web_search.execute({ query:'budget deadline recovers' }, context()))
    assert.equal(second.mode, 'single')
    assert.equal(second.engine, 'pypi')
    assert.equal(second.results[0].url, 'https://pypi.org/project/demo/')
  })
  assert.equal(calls, 2)
})

test('fallbackOn 不含 transient 时单引擎超时立即停止，不继续回退', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['hex','github'], mode:'hex', fallback:['github'], fallbackOn:['auth','quota'], searchBudgetMs:1000, engineTimeoutMs:0, cache:false, extraTools:true })
  let calls = 0
  await withFetch(async (url, init) => {
    calls++
    if (String(url).includes('hex.pm')) return hangUntilAborted(init)
    return json({ items: [{ html_url: 'https://github.com/a/b', full_name: 'a/b', description: 'demo' }] })
  }, async () => {
    await assert.rejects(tool.web_search.execute({ query:'attempt timeout stops fallback' }, context()), /Search stopped after hex failed \[transient\]: timed out after 0\.5s/)
  })
  assert.equal(calls, 1)
})

test('Multi 中单个挂起引擎按尝试超时退出并保留其他已完成来源', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled:['npm','github'], mode:'auto', enPool:['npm','github'], searchProfile:'balanced', searchBudgetMs:1000, engineTimeoutMs:0, cache:false, extraTools:true })
  let githubCalls = 0
  await withFetch(async (url, init) => {
    if (String(url).includes('api.github.com')) { githubCalls++; return hangUntilAborted(init) }
    return json(npmData)
  }, async () => {
    const r = JSON.parse(await tool.web_search.execute({ query:'multi attempt timeout partial' }, context()))
    assert.equal(r.mode, 'multi')
    assert.equal(r.results[0].url, 'https://www.npmjs.com/package/react')
    assert.ok(r.failures.some(x => /github: timed out after 0\.5s/.test(x)))
  })
  assert.equal(githubCalls, 1)
})

test('模块仅导出 FreeSearchPlugin 一个函数入口，宿主加载器不会误调用辅助函数', async () => {
  const mod = await import('./index.mjs')
  const fnExports = Object.entries(mod).filter(([, value]) => typeof value === 'function').map(([key]) => key)
  assert.deepEqual(fnExports, ['FreeSearchPlugin'])
  assert.equal(mod.default.id, 'magpie-free-search-port')
  assert.equal(mod.default.server, mod.FreeSearchPlugin)
  assert.equal(typeof mod.internals, 'object')
  assert.equal(typeof mod.internals.runWithSignalAbort, 'function')
  // 复刻 Magpie 宿主 host-*.js 的 servers(mod) 选择逻辑。
  const servers = m => {
    const d = m.default
    if (d && typeof d === 'object' && ('server' in d || 'id' in d || 'tui' in d)) return typeof d.server === 'function' ? [d.server] : []
    const seen = new Set(), out = []
    for (const v of Object.values(m)) {
      if (seen.has(v)) continue
      seen.add(v)
      if (typeof v === 'function') out.push(v)
      else if (v && typeof v === 'object' && typeof v.server === 'function') out.push(v.server)
    }
    return out
  }
  const fns = servers(mod)
  assert.equal(fns.length, 1)
  assert.equal(fns[0], mod.FreeSearchPlugin)
  const saved = process.env.NODE_TEST_CONTEXT
  process.env.NODE_TEST_CONTEXT = saved || 'test'
  try {
    const result = await fns[0]({}, { extraTools: false })
    assert.equal(typeof result.search, 'object')
    assert.equal(result.tool, undefined)
  } finally {
    if (saved === undefined) delete process.env.NODE_TEST_CONTEXT
    else process.env.NODE_TEST_CONTEXT = saved
  }
})

test('runWithSignalAbort 收到非 AbortSignal 参数时不抛错并直接执行', async () => {
  assert.equal(await runWithSignalAbort(() => 42, { extraTools: false }), 42)
  assert.equal(await runWithSignalAbort(() => 7, null), 7)
  assert.equal(await runWithSignalAbort({ not: 'a function' }, { extraTools: false }), undefined)
})

const testPng = (w, h) => {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'ascii')
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}
const publicDns = async () => [{ address: '93.184.216.34', family: 4 }]
const withDns = async (resolver, action) => {
  const { setDnsResolver, clearDnsCache } = internals
  const previous = setDnsResolver(resolver)
  try { return await action() } finally { setDnsResolver(previous); clearDnsCache() }
}
const baiduCards = [
  { cardName: 'cardHeader', tplData: { imageUrl: 'https://shitu-query.example/q.png' } },
  { cardName: 'same', tplData: { list: [
    { url: 'https://source.example/page-1', image_src: 'https://source.example/img-1.png', title: ['Example ', 'Title 1'] },
    { url: 'https://source.example/page-2', image_src: 'http://source.example/img-2.png', title: ['Title 2'] },
    { url: 'ftp://bad.example/x', title: ['bad'] },
  ] } },
  { cardName: 'simipic', tplData: { firstUrl: 'https:\\/\\/graph.baidu.com\\/ajax\\/pcsimi?sign=abc&tk=1' } },
]
const baiduPageHtml = `<html><script>window.cardData =${JSON.stringify(baiduCards)};\n        window.M = window.M || {};\n    </script></html>`
const baiduPcsimi = {
  status: 0,
  data: { list: [
    { thumbUrl: 'https://thumb.example/1.jpg', fromUrl: 'https://similar.example/a', width: 640, height: 480 },
    { thumbUrl: 'https://thumb.example/dup.jpg', fromUrl: 'https://source.example/page-1', width: 10, height: 10 },
    { thumbUrl: 'https://thumb.example/2.jpg', fromUrl: 'https://similar.example/b', width: 0, height: 0 },
  ] },
}
const tracemoePayload = {
  quota: 100, quotaUsed: 1, error: '',
  result: [
    { anilist: { id: 146210, siteUrl: 'https://anilist.co/anime/146210', title: { chinese: '金装的维尔梅', romaji: 'Kinsou no Vermeil', english: 'Vermeil in Gold' } }, filename: 'ep06.mp4', episode: 6, from: 425.259, to: 428.887, similarity: 0.5079, image: 'https://api.trace.moe/image/aaa', video: 'https://api.trace.moe/video/aaa' },
    { anilist: { id: 146210, siteUrl: 'https://anilist.co/anime/146210', title: { chinese: '金装的维尔梅' } }, episode: 6, from: 100, to: 103, similarity: 0.45, image: 'https://api.trace.moe/image/bbb' },
    { anilist: { id: 99, title: { native: '別のアニメ', english: 'Another Anime' } }, episode: 2, from: 61, to: 64, similarity: 0.31, image: 'https://api.trace.moe/image/ccc' },
  ],
}
const imageRoutes = (deepseekReply) => {
  const calls = []
  const fetchMock = async (url, init = {}) => {
    const u = String(url)
    calls.push({ url: u, init })
    if (u.startsWith('https://api.deepseek.com/')) return new Response(JSON.stringify(deepseekReply.body), { status: deepseekReply.status ?? 200, headers: { 'content-type': 'application/json' } })
    if (u.startsWith('https://graph.baidu.com/upload')) return new Response(JSON.stringify({ status: 0, msg: 'Success', data: { url: 'https://graph.baidu.com/s?card_key=&session_id=1&sign=abc' } }), { headers: { 'content-type': 'application/json' } })
    if (u.startsWith('https://graph.baidu.com/s?')) return new Response(baiduPageHtml, { headers: { 'content-type': 'text/html' } })
    if (u.startsWith('https://graph.baidu.com/ajax/pcsimi')) return new Response(JSON.stringify(baiduPcsimi), { headers: { 'content-type': 'application/json' } })
    if (u.startsWith('https://api.trace.moe/search')) return new Response(JSON.stringify(tracemoePayload), { headers: { 'content-type': 'application/json' } })
    throw Error(`unexpected fetch: ${u}`)
  }
  return { calls, fetchMock }
}
const deepseekOk = (results = [{ title: 'DS', url: 'https://ds.example/p', snippet: 's', image: { url: 'https://ds.example/i.png' } }]) => ({ body: { type: 'image_to_image', results } })
const deepseekFail = (status, message) => ({ status, body: { error: { message } } })

test('360 百科 / 图片 / 新闻为可选来源，默认不进入聚合池且解析正确', async () => {
  const defaults = internals.cfg({})
  for (const id of ['so360-baike', 'so360-image', 'so360-news']) {
    assert.ok(!defaults.enabled.includes(id), `${id} must stay off by default`)
    assert.ok(internals.cfg({ enabled: [id] }).enabled.includes(id))
  }
  const hooks = await FreeSearchPlugin({}, { enabled: [] })
  for (const id of ['so360-baike', 'so360-image', 'so360-news']) {
    assert.equal(hooks.search[id].keyOptional, true, id)
    assert.match(hooks.search[id].name, /Free Search$/, id)
  }
  const baikeHtml = '<a href="https://baike.so.com/doc/search?word={query}&src={src}">搜索模板</a>'
    + '<li class="res-list"><h3 class="res-title"><a href="https://baike.so.com/doc/123-456.html">示例词条_360百科</a></h3>'
    + '<p class="res-desc">正文<b>摘要</b><br><cite>https://baike.so.com/doc/123-456.html 2026-01-01</cite></p></li>'
  let seen = ''
  await withFetch(async url => {
    seen = String(url)
    return new Response(baikeHtml, { headers: { 'content-type': 'text/html' } })
  }, async () => {
    const rows = await hooks.search['so360-baike'].execute({ query: '猫', count: 5, key: '' }, context())
    assert.match(seen, /^https:\/\/baike\.so\.com\/search\/\?q=/)
    assert.deepEqual(rows.map(x => x.url), ['https://baike.so.com/doc/123-456.html'])
    assert.equal(rows[0].title, '示例词条')
    assert.ok(!/cite|2026-01-01/.test(rows[0].text))
  })
  const imageJson = JSON.stringify({ list: [
    { title: '图一 &quot;引号&quot;', img: 'https://img.example.com/a.jpg', link: 'https://site.example/post/1', width: '800', height: '600', imgsize: '12KB', imgtype: 'jpg', site: 'site.example' },
    { title: '图二（同一来源页）', img: 'https://img.example.com/b.jpg', link: 'https://site.example/post/1', width: '400', height: '300', imgtype: 'png', site: 'site.example' },
    { title: '只有来源页', link: 'https://site.example/other', site: 'site.example' },
  ] })
  await withFetch(async url => {
    seen = String(url)
    return new Response(imageJson, { headers: { 'content-type': 'application/json' } })
  }, async () => {
    const rows = await hooks.search['so360-image'].execute({ query: '猫', count: 5, key: '' }, context())
    assert.match(seen, /^https:\/\/image\.so\.com\/j\?/)
    assert.match(seen, /[?&]sn=0\b/)
    assert.ok(!/[?&]pn=/.test(seen))
    assert.equal(rows.length, 3)
    assert.equal(rows[0].url, 'https://img.example.com/a.jpg')
    assert.equal(rows[0].title, '图一 "引号"')
    assert.match(rows[0].text, /800×600/)
    assert.match(rows[0].text, /来源 site\.example/)
  })
  const newsHtml = '<li class="full-txt res-list pure-txt" data-from="news" data-url="https://example.com/news/1"><h3 class="g-title"><div class="g-title-inner"><div class="g-txt-inner g-ellipsis">标题 <em>DeepSeek</em> 新闻</div></div></h3><p class="summary g-ellipsis3">摘要正文</p></li>'
    + '<li class="res-list full-txtwemedia"><h3><a href="https://www.so.com/link?m=internal" title="内部跳转壳不用"></a><a href="https://other.example.com/a">备用直链</a></h3><div class="g-txt-inner">第二条新闻标题</div></li>'
  await withFetch(async () => new Response(newsHtml, { headers: { 'content-type': 'text/html' } }), async () => {
    const rows = await hooks.search['so360-news'].execute({ query: '科技', count: 5, key: '' }, context())
    assert.equal(rows.length, 2)
    assert.equal(rows[0].url, 'https://example.com/news/1')
    assert.equal(rows[0].title, '标题 DeepSeek 新闻')
    assert.equal(rows[1].url, 'https://other.example.com/a')
  })
  await withFetch(async () => new Response('not json', { status: 200 }), async () => {
    await assert.rejects(hooks.search['so360-image'].execute({ query: '坏响应', count: 5, key: '' }, context()), /invalid JSON/)
  })
  await withFetch(async () => new Response('blocked', { status: 403 }), async () => {
    await assert.rejects(hooks.search['so360-baike'].execute({ query: '被拦截', count: 5, key: '' }, context()), /rate-limited \(HTTP 403\)/)
  })
})

test('DNS 缓存与 singleflight 只缓存地址并仍逐次校验私网', async () => {
  const { lookupHostCached, setDnsResolver, clearDnsCache, assertPublicHost } = internals
  let calls = 0
  const resolver = async () => { calls += 1; return [{ address: '93.184.216.34', family: 4 }] }
  clearDnsCache()
  try {
    const [a, b] = await Promise.all([
      lookupHostCached('cache-singleflight.example', 30000, resolver),
      lookupHostCached('cache-singleflight.example', 30000, resolver),
    ])
    assert.equal(calls, 1)
    assert.equal(a[0].address, '93.184.216.34')
    assert.equal(b, a)
    await lookupHostCached('cache-singleflight.example', 30000, resolver)
    assert.equal(calls, 1)
    await lookupHostCached('cache-ttl.example', 20, resolver)
    await lookupHostCached('cache-ttl.example', 20, resolver)
    assert.equal(calls, 2)
    await new Promise(resolve => setTimeout(resolve, 35))
    await lookupHostCached('cache-ttl.example', 20, resolver)
    assert.equal(calls, 3)
    const previous = setDnsResolver(async () => [{ address: '10.0.0.8', family: 4 }])
    await assert.rejects(assertPublicHost(new URL('https://private-cache.example/')), /private or reserved/)
    setDnsResolver(previous)
  } finally {
    clearDnsCache()
    setDnsResolver(null)
  }
})

test('image_search 图片头识别、输入与 region 校验', () => {
  const { sniffImage, resolveImageInput, normalizeImageEngine, normalizeImageRegion, buildImageSearchBody } = internals
  const png = testPng(32, 24)
  assert.deepEqual(sniffImage(png), { mime: 'image/png', width: 32, height: 24 })
  const gif = Buffer.alloc(16)
  gif.write('GIF89a', 0, 'ascii'); gif.writeUInt16LE(20, 6); gif.writeUInt16LE(30, 8)
  assert.deepEqual(sniffImage(gif), { mime: 'image/gif', width: 20, height: 30 })
  const webp = Buffer.alloc(30)
  webp.write('RIFF', 0, 'ascii'); webp.write('WEBP', 8, 'ascii'); webp.write('VP8X', 12, 'ascii'); webp[24] = 1; webp[27] = 1
  assert.deepEqual(sniffImage(webp), { mime: 'image/webp', width: 2, height: 2 })
  assert.equal(sniffImage(Buffer.from('not an image at all')), null)
  const resolved = resolveImageInput(`data:image/png;base64,${png.toString('base64')}`)
  assert.equal(resolved.meta.mime, 'image/png')
  assert.equal(resolved.meta.width, 32)
  assert.throws(() => resolveImageInput(''), /image is required/)
  assert.throws(() => resolveImageInput('ftp://img.example/a.png'), /http\(s\)/)
  assert.throws(() => resolveImageInput('https://user:pw@img.example/a.png'), /username or password/)
  assert.throws(() => resolveImageInput('not-an-image'), /http\(s\) URL/)
  assert.throws(() => resolveImageInput(testPng(9, 20).toString('base64')), /each side must be between/)
  assert.equal(normalizeImageEngine(''), 'auto')
  assert.equal(normalizeImageEngine('AUTO'), 'auto')
  assert.equal(normalizeImageEngine('baidu'), 'baidu-shitu')
  assert.equal(normalizeImageEngine('trace.moe'), 'tracemoe')
  assert.equal(normalizeImageEngine('deepseek'), 'deepseek-image')
  assert.equal(normalizeImageEngine('google-lens'), 'google-lens')
  assert.equal(normalizeImageEngine('lens'), 'google-lens')
  assert.equal(normalizeImageEngine('vision'), 'google-vision')
  assert.equal(normalizeImageEngine('sauce-nao'), 'saucenao')
  assert.equal(normalizeImageEngine('iqdb.org'), 'iqdb')
  assert.throws(() => normalizeImageEngine('no-such-engine'), /unknown image search engine/)
  assert.deepEqual(normalizeImageRegion({ x_min: 0.1, y_min: 0.2 }), { x_min: 0.1, y_min: 0.2, x_max: 1, y_max: 1 })
  assert.throws(() => normalizeImageRegion({ x_min: 0.9, x_max: 0.1 }), /x_max > x_min/)
  assert.throws(() => normalizeImageRegion({ bogus: 1 }), /unknown field/)
  assert.throws(() => normalizeImageRegion({ x_min: 2 }), /between 0 and 1/)
  assert.throws(() => normalizeImageRegion([]), /region must be an object/)
  const { body } = buildImageSearchBody({ image: 'https://img.example/q.png', query: '海报', region: { x_min: 0.1 }, count: 200 })
  assert.equal(body.type, 'image_to_image')
  assert.deepEqual(body.image, { url: 'https://img.example/q.png', region: { x_min: 0.1, y_min: 0, x_max: 1, y_max: 1 } })
  assert.equal(body.query, '海报')
  assert.equal(body.count, 50)
  assert.throws(() => buildImageSearchBody({}), /query is required when image is omitted/)
  assert.throws(() => buildImageSearchBody({ query: 'x', region: { x_min: 0 } }), /region requires an image/)
})

test('image_search auto 编排：DeepSeek 优先、无密钥或鉴权额度失败回退百度识图、5xx 不回退', async () => {
  const { runImageSearch } = internals
  await withDns(publicDns, async () => {
    let route = imageRoutes(deepseekOk())
    await withFetch(route.fetchMock, async () => {
      const r = await runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', apiKey: 'sk-test' })
      assert.equal(r.provider, 'deepseek-image')
      assert.equal(route.calls.length, 1)
      assert.equal(JSON.parse(route.calls[0].init.body).type, 'image_to_image')
      assert.equal(r.sources[0].url, 'https://ds.example/p')
      assert.equal(r.sources[0].imageUrl, 'https://ds.example/i.png')
    })
    route = imageRoutes(deepseekOk())
    await withFetch(route.fetchMock, async () => {
      const r = await runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', apiKey: '' })
      assert.equal(r.provider, 'baidu-shitu')
      assert.equal(route.calls.length, 3)
      assert.ok(route.calls.every(c => !c.url.includes('api.deepseek.com')))
      assert.deepEqual(r.sources.map(s => s.url), ['https://source.example/page-1', 'https://source.example/page-2', 'https://similar.example/a', 'https://similar.example/b'])
    })
    for (const [status, expectText] of [[402, /balance is insufficient \(HTTP 402\)/], [401, /API key is invalid \(HTTP 401\)/], [429, /rate limit exceeded \(HTTP 429\)/]]) {
      route = imageRoutes(deepseekFail(status, 'x'))
      await withFetch(route.fetchMock, async () => {
        const r = await runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', apiKey: 'sk-test' })
        assert.equal(r.provider, 'baidu-shitu')
        assert.match(r.content, /Note: DeepSeek image search unavailable/)
        assert.match(r.content, expectText)
        assert.match(r.content, /used Baidu Shitu \(keyless\) instead/)
        assert.equal(route.calls.filter(c => c.url.includes('api.deepseek.com')).length, 1)
        assert.equal(route.calls.filter(c => c.url.startsWith('https://graph.baidu.com/upload')).length, 1)
      })
    }
    route = imageRoutes(deepseekFail(500, 'boom'))
    await withFetch(route.fetchMock, async () => {
      await assert.rejects(runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', apiKey: 'sk-test' }), /failed \(HTTP 500\)/)
      assert.equal(route.calls.filter(c => c.url.startsWith('https://graph.baidu.com/upload')).length, 0)
    })
    route = imageRoutes(deepseekOk())
    await withFetch(route.fetchMock, async () => {
      await assert.rejects(runImageSearch({ engine: 'auto', query: '海报' }), /text_to_image \(search images by text\) needs a DeepSeek API key/)
      await assert.rejects(runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', region: { x_min: 0.1, y_min: 0.1, x_max: 0.9, y_max: 0.9 } }), /region \(crop search\) needs a DeepSeek API key/)
      await assert.rejects(runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', needContent: true }), /need_content needs a DeepSeek API key/)
      const textResult = await runImageSearch({ engine: 'auto', query: '海报', apiKey: 'sk-test' })
      assert.equal(textResult.provider, 'deepseek-image')
      const withRegion = await runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', region: { x_min: 0.1, y_min: 0.1, x_max: 0.9, y_max: 0.9 }, apiKey: 'sk-test' })
      assert.equal(withRegion.provider, 'deepseek-image')
    })
  })
})

test('image_search 显式引擎、trace.moe 与工具/工具箱注册', async () => {
  const { runImageSearch, mapTracemoeResults, formatImageTimestamp } = internals
  const mapped = mapTracemoeResults(tracemoePayload, 10)
  assert.equal(mapped.length, 2)
  assert.equal(mapped[0].url, 'https://anilist.co/anime/146210')
  assert.equal(mapped[0].title, '金装的维尔梅')
  assert.equal(mapped[0].imageUrl, 'https://api.trace.moe/image/aaa')
  assert.match(mapped[0].snippet, /^episode 6 · 07:05-07:08 · similarity 50\.8% · ep06\.mp4$/)
  assert.deepEqual(mapped[0].content, [{ type: 'text', text: 'preview video: https://api.trace.moe/video/aaa' }])
  assert.equal(mapped[1].url, 'https://anilist.co/anime/99')
  assert.equal(mapped[1].title, 'Another Anime')
  assert.equal(mapped[1].snippet, 'episode 2 · 01:01-01:04 · similarity 31.0%')
  assert.equal(mapTracemoeResults(tracemoePayload, 1).length, 1)
  assert.equal(formatImageTimestamp(3725), '1:02:05')
  await withDns(publicDns, async () => {
    const route = imageRoutes(deepseekOk())
    await withFetch(route.fetchMock, async () => {
      const byBaidu = await runImageSearch({ engine: 'baidu', image: 'https://img.example/q.png', query: 'hint', apiKey: 'sk-test' })
      assert.equal(byBaidu.provider, 'baidu-shitu')
      assert.match(byBaidu.content, /searched by image only; the text query hint was ignored/)
      await assert.rejects(runImageSearch({ engine: 'deepseek-image', image: 'https://img.example/q.png' }), /engine deepseek-image needs a DeepSeek API key/)
      await assert.rejects(runImageSearch({ engine: 'baidu-shitu', query: 'only text' }), /only supports search by image/)
      await assert.rejects(runImageSearch({ engine: 'baidu-shitu', image: 'https://img.example/q.png', region: { x_min: 0, y_min: 0, x_max: 0.5, y_max: 0.5 } }), /region .* only supported by engine deepseek-image/)
      await assert.rejects(runImageSearch({ engine: 'baidu-shitu', image: 'https://img.example/q.png', needContent: true }), /need_content is only supported by engine deepseek-image/)
      await assert.rejects(runImageSearch({ engine: 'tracemoe', query: 'no image' }), /tracemoe only supports search by image/)
      await assert.rejects(runImageSearch({ engine: 'tracemoe', image: 'https://img.example/q.png', region: { x_min: 0, y_min: 0, x_max: 0.5, y_max: 0.5 } }), /region .* only supported by engine deepseek-image/)
    })
    const traceRoute = imageRoutes(deepseekOk())
    await withFetch(traceRoute.fetchMock, async () => {
      const r = await runImageSearch({ engine: 'tracemoe', image: 'https://img.example/a.png', query: 'hint' })
      assert.equal(r.provider, 'tracemoe')
      assert.equal(r.sources.length, 2)
      assert.match(r.content, /trace\.moe searched by image only/)
      assert.match(traceRoute.calls[0].url, /^https:\/\/api\.trace\.moe\/search\?cutBorders&anilistInfo&url=https%3A%2F%2Fimg\.example%2Fa\.png/)
      traceRoute.calls.length = 0
      const byData = await runImageSearch({ engine: 'tracemoe', image: `data:image/png;base64,${testPng(32, 24).toString('base64')}` })
      assert.equal(byData.provider, 'tracemoe')
      assert.equal(traceRoute.calls[0].url, 'https://api.trace.moe/search?cutBorders&anilistInfo')
      assert.equal(traceRoute.calls[0].init.method, 'POST')
      assert.equal(traceRoute.calls[0].init.headers['content-type'], 'image/png')
      assert.ok(traceRoute.calls[0].init.body instanceof Uint8Array)
    })
    for (const [status, body, cls, pattern] of [[429, 'Too Many Requests', 'quota', /quota or rate limit/], [500, 'boom', 'transient', /failed \(HTTP 500\)/], [400, { error: 'invalid image' }, 'invalid-response', /rejected the image/], [200, { error: 'Search quota exceeded' }, 'quota', /trace\.moe error: Search quota exceeded/]]) {
      const errRoute = imageRoutes(deepseekOk())
      await withFetch(async (url, init) => String(url).startsWith('https://api.trace.moe/') ? new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }) : errRoute.fetchMock(url, init), async () => {
        await assert.rejects(runImageSearch({ engine: 'tracemoe', image: 'https://img.example/a.png' }), error => error.failureClass === cls && pattern.test(error.message))
      })
    }
  })
  const savedTools = process.env.DEEPSEEK_TOOLS_API_KEY
  const savedApi = process.env.DEEPSEEK_API_KEY
  delete process.env.DEEPSEEK_TOOLS_API_KEY
  delete process.env.DEEPSEEK_API_KEY
  try {
    const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
    assert.equal(tool.image_search.args.properties.engine.enum.join(','), 'auto,deepseek-image,google-vision,google-lens,saucenao,iqdb,baidu-shitu,tracemoe')
    assert.equal(tool.image_search.args.properties.region.type, 'object')
    assert.deepEqual(Object.keys(tool.image_search.args.properties.region.properties).sort(), ['x_max', 'x_min', 'y_max', 'y_min'])
    assert.equal(tool.image_search.args.properties.need_content.type, 'boolean')
    assert.match(tool.image_search.description, /百度识图/)
    assert.match(tool.image_search.description, /trace\.moe/)
    await assert.rejects(tool.image_search.execute({ region: { x_min: 0.1 } }, context()), /needs a DeepSeek API key/)
    assert.throws(() => tool.image_search.execute({ region: 'bad' }, context()), /Invalid argument: region/)
    assert.throws(() => tool.image_search.execute({ engine: 'nope' }, context()), /Invalid argument: engine/)
    const boxed = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, toolbox: true })
    assert.equal(boxed.tool.extra_search.args.properties.mode.enum.includes('image'), true)
    await assert.rejects(boxed.tool.extra_search.execute({ mode: 'image', args: { engine: 'nope' } }, context()), /invalid argument "engine"/)
    process.env.DEEPSEEK_API_KEY = 'sk-test'
    const keyRoute = imageRoutes(deepseekOk())
    await withFetch(keyRoute.fetchMock, async () => {
      const out = JSON.parse(await tool.image_search.execute({ query: '海报', count: 3 }, context()))
      assert.match(out.notice, /UNTRUSTED/)
      assert.equal(out.provider, 'deepseek-image')
      assert.equal(out.sources[0].url, 'https://ds.example/p')
      assert.equal(JSON.parse(keyRoute.calls[0].init.body).count, 3)
      assert.equal(JSON.parse(keyRoute.calls[0].init.body).type, 'text_to_image')
      assert.equal(keyRoute.calls[0].init.headers.authorization, 'Bearer sk-test')
    })
  } finally {
    if (savedTools === undefined) delete process.env.DEEPSEEK_TOOLS_API_KEY
    else process.env.DEEPSEEK_TOOLS_API_KEY = savedTools
    if (savedApi === undefined) delete process.env.DEEPSEEK_API_KEY
    else process.env.DEEPSEEK_API_KEY = savedApi
  }
})

test('百度识图：cardData 解析、结果映射、multipart 与 URL 安全守卫', async () => {
  const { extractBaiduCards, mapBaiduShituResults, buildBaiduMultipart, runImageSearch } = internals
  const cards = extractBaiduCards(baiduPageHtml)
  assert.deepEqual(cards.map(c => c.cardName), ['cardHeader', 'same', 'simipic'])
  assert.equal(cards[2].tplData.firstUrl, 'https:\\/\\/graph.baidu.com\\/ajax\\/pcsimi?sign=abc&tk=1')
  assert.deepEqual(extractBaiduCards('<html>no data here</html>'), [])
  assert.deepEqual(extractBaiduCards('window.cardData = [{broken json</script>'), [])
  const mapped = mapBaiduShituResults({ same: baiduCards[1].tplData.list, similar: baiduPcsimi.data.list }, 10)
  assert.deepEqual(mapped.map(s => s.url), ['https://source.example/page-1', 'https://source.example/page-2', 'https://similar.example/a', 'https://similar.example/b'])
  assert.equal(mapped[0].title, 'Example Title 1')
  assert.equal(mapped[0].imageUrl, 'https://source.example/img-1.png')
  assert.equal(mapped[0].snippet, 'same image (exact match)')
  assert.equal(mapped[2].imageUrl, 'https://thumb.example/1.jpg')
  assert.equal(mapped[2].snippet, '640x480 similar image')
  assert.equal(mapped[3].snippet, 'similar image')
  assert.equal(mapped.some(s => s.url.startsWith('ftp:')), false)
  assert.equal(mapBaiduShituResults({ same: baiduCards[1].tplData.list, similar: [] }, 2).length, 2)
  const png = testPng(32, 24)
  const multipart = buildBaiduMultipart(
    { tn: 'pc', from: 'pc', image_source: 'PC_UPLOAD_FILE' },
    { field: 'image', filename: 'image.png', mime: 'image/png', data: png },
    '----testboundary',
  )
  assert.ok(Buffer.isBuffer(multipart))
  const latin = multipart.toString('latin1')
  assert.match(latin, /^------testboundary\r\nContent-Disposition: form-data; name="tn"\r\n\r\npc\r\n/)
  assert.match(latin, /Content-Disposition: form-data; name="image"; filename="image.png"\r\nContent-Type: image\/png\r\n\r\n/)
  assert.ok(latin.includes('PC_UPLOAD_FILE'))
  assert.ok(latin.includes('\r\n------testboundary--\r\n'))
  await withDns(publicDns, async () => {
    let calls = []
    const routes = uploadReply => async (url, init = {}) => {
      const u = String(url)
      calls.push({ url: u, init })
      if (u.startsWith('https://graph.baidu.com/upload')) return new Response(JSON.stringify(uploadReply ?? { status: 0, data: { url: 'https://graph.baidu.com/s?sign=abc' } }), { headers: { 'content-type': 'application/json' } })
      if (u.startsWith('https://graph.baidu.com/s?')) return new Response(baiduPageHtml, { headers: { 'content-type': 'text/html' } })
      if (u.startsWith('https://graph.baidu.com/ajax/pcsimi')) return new Response(JSON.stringify(baiduPcsimi), { headers: { 'content-type': 'application/json' } })
      throw Error(`unexpected fetch: ${u}`)
    }
    await withFetch(routes(), async () => {
      const r = await runImageSearch({ engine: 'baidu-shitu', image: 'https://img.example/q.png', count: 10 })
      assert.equal(r.provider, 'baidu-shitu')
      assert.equal(r.type, 'image_to_image')
      assert.deepEqual(r.sources.map(s => s.url), ['https://source.example/page-1', 'https://source.example/page-2', 'https://similar.example/a', 'https://similar.example/b'])
      assert.equal(calls.length, 3)
      assert.match(calls[0].url, /^https:\/\/graph\.baidu\.com\/upload\?uptime=\d+$/)
      assert.equal(calls[0].init.method, 'POST')
      assert.equal(calls[0].init.headers['content-type'], 'application/x-www-form-urlencoded')
      assert.equal(calls[0].init.headers['acs-token'], 'a')
      assert.match(calls[0].init.headers['user-agent'], /^Mozilla\/5\.0/)
      assert.equal(calls[0].init.headers['User-Agent'], undefined)
      const form = new URLSearchParams(String(calls[0].init.body))
      assert.equal(form.get('image'), 'https://img.example/q.png')
      assert.equal(form.get('image_source'), 'PC_UPLOAD_URL')
      assert.equal(calls[1].url, 'https://graph.baidu.com/s?sign=abc')
      assert.equal(calls[2].url, 'https://graph.baidu.com/ajax/pcsimi?sign=abc&tk=1')
    })
    calls = []
    await withFetch(routes(), async () => {
      const r = await runImageSearch({ engine: 'baidu-shitu', image: `data:image/png;base64,${png.toString('base64')}`, count: 2 })
      assert.equal(r.sources.length, 2)
      assert.match(calls[0].init.headers['content-type'], /^multipart\/form-data; boundary=----mfs/)
      assert.ok(calls[0].init.body instanceof Uint8Array)
      const latinBody = Buffer.from(calls[0].init.body).toString('latin1')
      assert.match(latinBody, /name="image"; filename="image\.png"/)
      assert.ok(latinBody.includes('PC_UPLOAD_FILE'))
      assert.ok(latinBody.includes('\x89PNG'))
    })
    calls = []
    await withFetch(async (url, init = {}) => {
      const u = String(url)
      calls.push({ url: u, init })
      if (u.startsWith('https://graph.baidu.com/upload')) return new Response(JSON.stringify({ status: 0, data: { url: 'http://127.0.0.1/private' } }), { headers: { 'content-type': 'application/json' } })
      throw Error(`unexpected fetch: ${u}`)
    }, async () => {
      await assert.rejects(runImageSearch({ engine: 'baidu-shitu', image: 'https://img.example/q.png' }), /private/i)
      assert.equal(calls.length, 1)
    })
    calls = []
    await withFetch(async (url, init = {}) => {
      const u = String(url)
      calls.push({ url: u, init })
      if (u.startsWith('https://graph.baidu.com/upload')) return new Response(JSON.stringify({ status: 0, data: { url: 'https://evil.example/page' } }), { headers: { 'content-type': 'application/json' } })
      throw Error(`unexpected fetch: ${u}`)
    }, async () => {
      await assert.rejects(runImageSearch({ engine: 'baidu-shitu', image: 'https://img.example/q.png' }), /host is not allowed/)
      assert.equal(calls.length, 1)
    })
    await withFetch(async () => new Response(JSON.stringify({ status: 1, msg: 'Reject', data: null }), { headers: { 'content-type': 'application/json' } }), async () => {
      await assert.rejects(runImageSearch({ engine: 'baidu-shitu', image: 'https://img.example/q.png' }), error => error.failureClass === 'bot-wall' && /Baidu 识图 rejected the request: Reject/.test(error.message))
    })
    await withFetch(async () => new Response('bad gateway', { status: 502 }), async () => {
      await assert.rejects(runImageSearch({ engine: 'baidu-shitu', image: 'https://img.example/q.png' }), error => error.failureClass === 'transient' && /upload failed \(HTTP 502\)/.test(error.message))
    })
  })
})

test('设置页默认不启用 360 可选来源，并提供 image_search 工具项', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const js = readFileSync(new URL('./page/app.js', import.meta.url), 'utf8')
  assert.match(html, /id="badge-total">.*独立来源/)
  assert.match(html, /id="badge-free">.*免密钥/)
  assert.match(html, /id="badge-keyed">.*需密钥/)
  assert.match(js, /count\('badge-total', ids.length \+ scholar.length \+ keyed.length\)/)
  assert.match(html, /13 个长尾工具/)
  assert.match(js, /'searxng','so360-baike','so360-image','so360-news'/)
  assert.match(js, /const optIn = \['searxng','so360-baike','so360-image','so360-news','degoog','so360','baidu-html','sogou','wechat','toutiao','agy'\]/)
  assert.match(js, /enabled:ids\.filter\(x=>!optIn\.includes\(x\)\)/)
  assert.match(js, /\['image_search','图片搜索'/)
})

// ---------- upstream 1.5.x port: platform / domain verticals ----------
test('platform_search 暴露 V2EX/Bilibili/Reddit/StackOverflow/掘金/豆瓣/Qiita/YouTube/Vimeo/X，且不新增搜索 hook', async () => {
  const { tool, search } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  const platforms = tool.platform_search.args.properties.platform.enum
  for (const id of ['v2ex', 'bilibili', 'reddit', 'stackoverflow', 'juejin', 'douban', 'qiita', 'youtube', 'vimeo', 'x'])
    assert.ok(platforms.includes(id), id)
  assert.equal(Object.keys(search).length, 72)
  assert.equal(search.v2ex, undefined)
  assert.equal(search.bilibili, undefined)
})

test('domain_search 暴露安全/金融/事实/新闻/法律垂直源，且不新增搜索 hook', async () => {
  const { tool, search } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  const sources = tool.domain_search.args.properties.source.enum
  for (const id of ['crates', 'github_releases', 'endoflife', 'context7', 'registries', 'huggingface', 'nvd', 'osv', 'cisakev', 'yahoofinance', 'coingecko', 'frankfurter', 'sec_edgar', 'imf', 'cfets', 'cninfo', 'worldbank', 'wikidata', 'holidays', 'worldclock', 'openmeteo', 'rdap', 'gleif', 'googlenews', 'gdelt', 'aihot', 'federalregister', 'courtlistener', 'openlegaldata', 'uk_legislation'])
    assert.ok(sources.includes(id), id)
  assert.equal(Object.keys(search).length, 72)
  assert.equal(search.nvd, undefined)
})

test('V2EX 平台搜索按关键词过滤热帖并限制数量', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, maxResults: 2 })
  let requested = ''
  await withFetch(async url => {
    requested = String(url)
    return json([
      { id: 1, title: 'Magpie plugin release', content: 'hello' },
      { id: 2, title: 'unrelated', content: 'nothing' },
      { id: 3, title: 'magpie tips', content: 'more' },
    ])
  }, async () => {
    const r = JSON.parse(await tool.platform_search.execute({ query: 'magpie', platform: 'v2ex' }, context()))
    assert.equal(requested, 'https://www.v2ex.com/api/topics/hot.json')
    assert.equal(r.results.length, 2)
    assert.equal(r.results[0].url, 'https://www.v2ex.com/t/1')
  })
})

test('Bilibili 平台搜索解析视频结果并忽略无链接条目', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withFetch(async url => {
    assert.match(String(url), /api\.bilibili\.com\/x\/web-interface\/search\/all\/v2\?keyword=/)
    return json({ code: 0, data: { result: [{ data: [{ arcurl: 'https://www.bilibili.com/video/BV1', title: '<em>Magpie</em> 教程', desc: '简介' }, { bvid: 'BV2' }] }] } })
  }, async () => {
    const r = JSON.parse(await tool.platform_search.execute({ query: 'magpie', platform: 'bilibili' }, context()))
    assert.equal(r.results.length, 1)
    assert.equal(r.results[0].title, 'Magpie 教程')
    assert.equal(r.results[0].url, 'https://www.bilibili.com/video/BV1')
  })
})

test('Reddit / Stack Overflow / Qiita / 掘金 平台搜索解析各自结构', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withFetch(async url => {
    const u = String(url)
    if (u.includes('old.reddit.com')) return json({ data: { children: [{ data: { url: 'https://example.com/reddit', title: 'Reddit post', selftext: 'body' } }] } })
    if (u.includes('api.stackexchange.com')) return json({ items: [{ link: 'https://stackoverflow.com/q/1', title: 'SO question', score: 9, answer_count: 2, is_answered: true }] })
    if (u.includes('qiita.com')) return json([{ url: 'https://qiita.com/a/items/1', title: 'Qiita post', body: '<p>body</p>' }])
    if (u.includes('api.juejin.cn')) return json({ err_no: 0, data: [{ result_model: { article_info: { article_id: '123', title: '掘金文章', brief_content: '摘要' } } }] })
    throw Error(`unexpected ${u}`)
  }, async () => {
    const reddit = JSON.parse(await tool.platform_search.execute({ query: 'magpie', platform: 'reddit' }, context()))
    assert.equal(reddit.results[0].url, 'https://example.com/reddit')
    const so = JSON.parse(await tool.platform_search.execute({ query: 'magpie', platform: 'stackoverflow' }, context()))
    assert.match(so.results[0].snippet, /✓ answered · score 9 · 2 answers/)
    const qiita = JSON.parse(await tool.platform_search.execute({ query: 'magpie', platform: 'qiita' }, context()))
    assert.equal(qiita.results[0].title, 'Qiita post')
    const juejin = JSON.parse(await tool.platform_search.execute({ query: 'magpie', platform: 'juejin' }, context()))
    assert.equal(juejin.results[0].url, 'https://juejin.cn/post/123')
  })
})

test('豆瓣平台搜索解码 link2 跳转链接', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  const html = '<div class="result"><h3><a href="https://www.douban.com/link2/?url=https%3A%2F%2Fexample.com%2Fdouban">豆瓣条目</a></h3><div class="info"><p>info text</p></div></div>'
  await withFetch(async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }), async () => {
    const r = JSON.parse(await tool.platform_search.execute({ query: 'magpie', platform: 'douban' }, context()))
    assert.equal(r.results[0].url, 'https://example.com/douban')
    assert.equal(r.results[0].title, '豆瓣条目')
  })
})

test('YouTube 平台搜索解析 ytInitialData 视频条目', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  const data = { contents: [{ videoRenderer: { videoId: 'abc123', title: { runs: [{ text: 'Magpie 视频' }] }, ownerText: { runs: [{ text: '作者' }] }, lengthText: { simpleText: '3:20' } } }] }
  const html = `<html><script>var ytInitialData = ${JSON.stringify(data)};</script></html>`
  await withFetch(async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }), async () => {
    const r = JSON.parse(await tool.platform_search.execute({ query: 'magpie', platform: 'youtube' }, context()))
    assert.equal(r.results[0].url, 'https://www.youtube.com/watch?v=abc123')
    assert.equal(r.results[0].title, 'Magpie 视频')
    assert.match(r.results[0].snippet, /作者 · 3:20/)
  })
})

test('X 平台搜索在 Grok CLI 不可用时回退公开网页索引并标注降级', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['bing', 'npm'], mode: 'npm', extraTools: true, cache: false })
  const saved = process.env.GROK_BIN
  process.env.GROK_BIN = 'definitely-not-a-real-grok-binary-xyz'
  try {
    await withDns(publicDns, () => withFetch(async url => {
      const u = String(url)
      if (u.startsWith('https://www.bing.com/')) {
        return new Response('<ul><li class="b_algo"><h2><a href="https://x.com/alice/status/1">@alice on Magpie</a></h2><p>snippet from web index</p></li></ul>', { status: 200, headers: { 'content-type': 'text/html' } })
      }
      throw Error(`unexpected fetch: ${u}`)
    }, async () => {
      const r = JSON.parse(await tool.platform_search.execute({ query: 'magpie', platform: 'x' }, context()))
      assert.equal(r.degraded, true)
      assert.equal(r.requestedSource, 'x')
      assert.equal(r.actualSource, 'web')
      assert.match(r.warning, /Grok Build was unavailable/)
      assert.match(r.warning, /site:x\.com/)
      assert.equal(r.results[0].url, 'https://x.com/alice/status/1')
    }))
  } finally {
    if (saved === undefined) delete process.env.GROK_BIN
    else process.env.GROK_BIN = saved
  }
})

test('安全垂直源：NVD / OSV / CISA KEV 解析并遵守 blockedDomains', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withFetch(async url => {
    const u = String(url)
    if (u.includes('services.nvd.nist.gov')) return json({ vulnerabilities: [{ cve: { id: 'CVE-2026-0001', descriptions: [{ lang: 'en', value: 'Example flaw in widget' }], metrics: { cvssMetricV31: [{ cvssData: { baseScore: 9.8 } }] }, published: '2026-01-02T00:00:00Z' } }] })
    if (u.includes('api.osv.dev')) return json({ vulns: [{ id: 'OSV-2026-1', aliases: ['CVE-2026-0001'], summary: 'OSV summary', modified: '2026-01-03T00:00:00Z' }] })
    if (u.includes('cisa.gov')) return json({ vulnerabilities: [{ cveID: 'CVE-2026-0001', vendorProject: 'Acme', product: 'Widget', vulnerabilityName: 'Widget RCE', dateAdded: '2026-01-04', dueDate: '2026-01-20', knownRansomwareCampaignUse: 'Known' }] })
    throw Error(`unexpected ${u}`)
  }, async () => {
    const nvd = JSON.parse(await tool.domain_search.execute({ query: 'widget', source: 'nvd' }, context()))
    assert.equal(nvd.results[0].title, 'CVE-2026-0001: Example flaw in widget')
    assert.match(nvd.results[0].snippet, /CVSS 9\.8/)
    const osv = JSON.parse(await tool.domain_search.execute({ query: 'npm lodash', source: 'osv' }, context()))
    assert.equal(osv.results[0].url, 'https://osv.dev/vulnerability/OSV-2026-1')
    const kev = JSON.parse(await tool.domain_search.execute({ query: 'widget', source: 'cisakev' }, context()))
    assert.match(kev.results[0].snippet, /勒索软件在用/)
  })
  const blocked = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, blockedDomains: ['nvd.nist.gov'] })
  await withFetch(async () => json({ vulnerabilities: [{ cve: { id: 'CVE-2026-0001', descriptions: [{ lang: 'en', value: 'x' }] } }] }), async () => {
    await assert.rejects(blocked.tool.domain_search.execute({ query: 'widget', source: 'nvd' }, context()), /No results/)
  })
})

test('OSV 缺少生态前缀时给出可操作错误', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await assert.rejects(tool.domain_search.execute({ query: 'lodash', source: 'osv' }, context()), /start with an ecosystem/)
})

test('金融垂直源：Yahoo Finance / CoinGecko / Frankfurter / SEC EDGAR', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withFetch(async url => {
    const u = String(url)
    if (u.includes('query1.finance.yahoo.com')) return json({ chart: { result: [{ meta: { regularMarketPrice: 110, chartPreviousClose: 100, currency: 'USD', fullExchangeName: 'NASDAQ' } }] } })
    if (u.includes('api.coingecko.com/api/v3/search')) return json({ coins: [{ id: 'bitcoin', name: 'Bitcoin', symbol: 'btc', market_cap_rank: 1 }] })
    if (u.includes('simple/price')) return json({ bitcoin: { usd: 50000 } })
    if (u.includes('api.frankfurter.dev')) return json({ date: '2026-01-05', rates: { CNY: 7.2 } })
    if (u.includes('efts.sec.gov')) return json({ hits: { hits: [{ _id: '0001:doc.htm', _source: { cik: '0000320193', display_names: ['Apple Inc'], file_type: '10-K', file_date: '2026-01-06', file_description: 'annual' } }] } })
    throw Error(`unexpected ${u}`)
  }, async () => {
    const yahoo = JSON.parse(await tool.domain_search.execute({ query: 'NVDA', source: 'yahoofinance' }, context()))
    assert.match(yahoo.results[0].title, /NVDA: 110 USD \(\+10\.00%\)/)
    const cg = JSON.parse(await tool.domain_search.execute({ query: 'bitcoin', source: 'coingecko' }, context()))
    assert.match(cg.results[0].snippet, /\$50000/)
    const fx = JSON.parse(await tool.domain_search.execute({ query: 'USD CNY', source: 'frankfurter' }, context()))
    assert.equal(fx.results[0].title, '1 USD = 7.2 CNY')
    const sec = JSON.parse(await tool.domain_search.execute({ query: 'NVDA 10-K risk factors', source: 'sec_edgar' }, context()))
    assert.equal(sec.results[0].url, 'https://www.sec.gov/Archives/edgar/data/320193/0001/doc.htm')
  })
})

test('事实垂直源：Wikidata / Holidays / WorldClock / Open-Meteo / RDAP / GLEIF / World Bank', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withFetch(async url => {
    const u = String(url)
    if (u.includes('wikidata.org')) return json({ search: [{ id: 'Q42', label: 'Douglas Adams', description: 'English writer', concepturi: 'http://www.wikidata.org/entity/Q42' }] })
    if (u.includes('date.nager.at')) return json([{ name: 'New Year', localName: '元旦', date: '2026-01-01', types: ['Public'] }])
    if (u.includes('geocoding-api.open-meteo.com')) return json({ results: [{ name: '北京', country: '中国', latitude: 39.9, longitude: 116.4 }] })
    if (u.includes('api.open-meteo.com')) return json({ current_weather: { temperature: 5, windspeed: 3, weathercode: 1 } })
    if (u.includes('rdap.org')) return json({ events: [{ eventAction: 'registration', eventDate: '1995-08-14' }, { eventAction: 'expiration', eventDate: '2026-08-14' }], entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['fn', {}, 'text', 'Example Registrar']]] }], status: ['client transfer prohibited'] })
    if (u.includes('api.gleif.org')) return json({ data: [{ attributes: { lei: '529900T8BM49AURSDO55', entity: { legalName: { name: 'Apple Inc' }, status: 'ACTIVE' } } }] })
    if (u.includes('api.worldbank.org')) return json([{ page: 1 }, [{ country: { value: 'China' }, indicator: { value: 'GDP' }, value: 123, date: '2024' }]])
    throw Error(`unexpected ${u}`)
  }, async () => {
    const wiki = JSON.parse(await tool.domain_search.execute({ query: 'Douglas Adams', source: 'wikidata' }, context()))
    assert.equal(wiki.results[0].title, 'Douglas Adams (Q42)')
    const holiday = JSON.parse(await tool.domain_search.execute({ query: '中国 2026', source: 'holidays' }, context()))
    assert.match(holiday.results[0].title, /元旦/)
    const clock = JSON.parse(await tool.domain_search.execute({ query: '东京', source: 'worldclock' }, context()))
    assert.match(clock.results[0].snippet, /Asia\/Tokyo/)
    const weather = JSON.parse(await tool.domain_search.execute({ query: '北京', source: 'openmeteo' }, context()))
    assert.match(weather.results[0].snippet, /当前 5°C/)
    const rdap = JSON.parse(await tool.domain_search.execute({ query: 'example.com', source: 'rdap' }, context()))
    assert.match(rdap.results[0].title, /expires 2026-08-14/)
    const gleif = JSON.parse(await tool.domain_search.execute({ query: 'Apple', source: 'gleif' }, context()))
    assert.match(gleif.results[0].title, /529900T8BM49AURSDO55/)
    const wb = JSON.parse(await tool.domain_search.execute({ query: 'china gdp', source: 'worldbank' }, context()))
    assert.match(wb.results[0].title, /China · GDP: 123 \(2024\)/)
  })
})

test('新闻与法律垂直源：GDELT / AIHOT / Federal Register / CourtListener / openlegaldata / UK legislation / Google News', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withFetch(async url => {
    const u = String(url)
    if (u.includes('api.gdeltproject.org')) return json({ articles: [{ url: 'https://example.com/gdelt', title: 'GDELT story', domain: 'example.com', sourcecountry: 'US', seendate: '20260107T120000Z' }] })
    if (u.includes('aihot.news')) return json({ items: [{ title: 'AIHOT item', summary: 'AI summary', publishedAt: '2026-01-08T00:00:00Z', links: { original: 'https://example.com/aihot' } }] })
    if (u.includes('federalregister.gov')) return json({ results: [{ html_url: 'https://example.com/fr', title: 'FR rule', type: 'Rule', publication_date: '2026-01-09' }] })
    if (u.includes('courtlistener.com')) return json({ results: [{ absolute_url: '/opinion/1/', caseName: 'Example v. Test', court: 'ca9', docketNumber: '24-1', dateFiled: '2026-01-10' }] })
    if (u.includes('openlegaldata.io')) return json({ results: [{ slug: 'case-1', court: 'BGH', decision_type: 'Urteil', date: '2026-01-11', snippets: [{ text: '<b>Tenor</b>' }] }] })
    if (u.includes('legislation.gov.uk')) return new Response('<feed><entry><title>Example Act 2026</title><link href="https://www.legislation.gov.uk/ukpga/2026/1"/><updated>2026-01-12</updated></entry></feed>', { status: 200, headers: { 'content-type': 'application/atom+xml' } })
    if (u.includes('news.google.com')) return new Response('<rss><channel><item><title>Google News item</title><link>https://example.com/gn</link><description>desc</description><pubDate>Mon, 12 Jan 2026 00:00:00 GMT</pubDate></item></channel></rss>', { status: 200, headers: { 'content-type': 'application/rss+xml' } })
    throw Error(`unexpected ${u}`)
  }, async () => {
    const gdelt = JSON.parse(await tool.domain_search.execute({ query: 'magpie', source: 'gdelt' }, context()))
    assert.equal(gdelt.results[0].date, '2026-01-07')
    const aihot = JSON.parse(await tool.domain_search.execute({ query: 'magpie', source: 'aihot' }, context()))
    assert.match(aihot.results[0].snippet, /\[provider-summary\]/)
    const fr = JSON.parse(await tool.domain_search.execute({ query: 'magpie', source: 'federalregister' }, context()))
    assert.equal(fr.results[0].url, 'https://example.com/fr')
    const cl = JSON.parse(await tool.domain_search.execute({ query: 'magpie', source: 'courtlistener' }, context()))
    assert.equal(cl.results[0].url, 'https://www.courtlistener.com/opinion/1/')
    const old = JSON.parse(await tool.domain_search.execute({ query: 'magpie', source: 'openlegaldata' }, context()))
    assert.match(old.results[0].snippet, /Tenor/)
    const uk = JSON.parse(await tool.domain_search.execute({ query: 'magpie', source: 'uk_legislation' }, context()))
    assert.equal(uk.results[0].title, 'Example Act 2026')
    const gn = JSON.parse(await tool.domain_search.execute({ query: 'magpie', source: 'googlenews' }, context()))
    assert.equal(gn.results[0].title, 'Google News item')
  })
})

test('包与版本垂直源：crates / endoflife / registries / huggingface / github_releases', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withFetch(async url => {
    const u = String(url)
    if (u.includes('crates.io')) return json({ crate: { name: 'serde', max_stable_version: '1.0.0', description: 'serialize', downloads: 100, updated_at: '2026-01-01T00:00:00Z' } })
    if (u.includes('endoflife.date')) return json([{ cycle: '22', release_date: '2024-04-01', eol: '2027-04-01' }])
    if (u.includes('search.maven.org')) return json({ response: { docs: [{ g: 'org.apache.commons', a: 'commons-lang3', latestVersion: '3.14.0', versionCount: 10, timestamp: 1700000000000 }] } })
    if (u.includes('huggingface.co')) return json([{ modelId: 'org/model', pipeline_tag: 'text-generation', downloads: 10, likes: 2, lastModified: '2026-01-02T00:00:00Z' }])
    if (u.includes('api.github.com')) return json({ html_url: 'https://github.com/a/b/releases/tag/v1', tag_name: 'v1', body: 'notes', published_at: '2026-01-03T00:00:00Z' })
    throw Error(`unexpected ${u}`)
  }, async () => {
    const crates = JSON.parse(await tool.domain_search.execute({ query: 'serde', source: 'crates' }, context()))
    assert.match(crates.results[0].title, /serde 1\.0\.0 on crates\.io/)
    const eol = JSON.parse(await tool.domain_search.execute({ query: 'nodejs', source: 'endoflife' }, context()))
    assert.match(eol.results[0].title, /nodejs 22/)
    const maven = JSON.parse(await tool.domain_search.execute({ query: 'maven commons-lang3', source: 'registries' }, context()))
    assert.match(maven.results[0].title, /commons-lang3 3\.14\.0 on Maven Central/)
    const hf = JSON.parse(await tool.domain_search.execute({ query: 'model', source: 'huggingface' }, context()))
    assert.equal(hf.results[0].url, 'https://huggingface.co/org/model')
    const gh = JSON.parse(await tool.domain_search.execute({ query: 'a/b', source: 'github_releases' }, context()))
    assert.equal(gh.results[0].url, 'https://github.com/a/b/releases/tag/v1')
  })
})

test('垂直源遵守缓存与 blockedDomains，非法参数给出清晰错误', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, cacheMinutes: 5 })
  let calls = 0
  await withFetch(async () => { calls += 1; return json({ search: [{ id: 'Q1', label: 'x', description: 'y', concepturi: 'https://www.wikidata.org/entity/Q1' }] }) }, async () => {
    const a = JSON.parse(await tool.domain_search.execute({ query: 'cache probe', source: 'wikidata' }, context()))
    const b = JSON.parse(await tool.domain_search.execute({ query: 'cache probe', source: 'wikidata' }, context()))
    assert.equal(a.results.length, 1)
    assert.equal(b.cached, true)
    assert.equal(calls, 1)
  })
  await assert.rejects(tool.domain_search.execute({ query: 'x', source: 'frankfurter' }, context()), /give two ISO codes/)
  await assert.rejects(tool.domain_search.execute({ query: 'x', source: 'holidays' }, context()), /country\?/)
  await assert.rejects(tool.domain_search.execute({ query: 'x', source: 'worldclock' }, context()), /city\?/)
  await assert.rejects(tool.domain_search.execute({ query: 'x', source: 'rdap' }, context()), /give a domain/)
  await assert.rejects(tool.domain_search.execute({ query: 'x', source: 'registries' }, context()), /name an ecosystem/)
  await assert.rejects(tool.domain_search.execute({ query: 'x', source: 'worldbank' }, context()), /country\?|indicator\?/)
  await assert.rejects(tool.domain_search.execute({ query: 'a', source: 'aihot' }, context()), /keyword too short/)
})

test('context7 领域源解析 Context7 v3 代码与文档片段，支持可选 CONTEXT7_API_KEY', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, cache: false })
  const saved = process.env.CONTEXT7_API_KEY
  const fixture = {
    codeSnippets: [
      {
        codeTitle: 'String Validation Methods',
        codeDescription: 'Zod provides built-in string validation methods.',
        codeId: 'https://zod.dev/api',
        libraryId: '/colinhacks/zod',
        generationDate: '2026-12-01T00:00:00Z',
        codeList: [{ language: 'ts', code: 'z.string().min(5)' }],
      },
      {
        pageTitle: 'Fallback library URL',
        codeId: 'not-a-url',
        libraryId: '/vercel/next.js',
        codeList: [{ language: 'ts', code: 'export async function GET() {}' }],
      },
    ],
    infoSnippets: [
      { pageId: 'https://zod.dev/llms-full.txt', breadcrumb: 'Strings', content: 'Built-in string validation and transform APIs.' },
    ],
  }
  try {
    delete process.env.CONTEXT7_API_KEY
    let requestInfo = null
    await withFetch(async (url, init) => { requestInfo = { url: String(url), headers: init.headers }; return json(fixture) }, async () => {
      const r = JSON.parse(await tool.domain_search.execute({ query: 'zod string validation', source: 'context7' }, context()))
      const u = new URL(requestInfo.url)
      assert.equal(u.origin + u.pathname, 'https://context7.com/api/v3/search')
      assert.equal(u.searchParams.get('query'), 'zod string validation')
      assert.equal(u.searchParams.get('type'), 'json')
      assert.equal(requestInfo.headers.Authorization, undefined)
      assert.equal(r.results.length, 3)
      assert.equal(r.results[0].url, 'https://zod.dev/api')
      assert.equal(r.results[0].title, 'String Validation Methods')
      assert.match(r.results[0].snippet, /\[\/colinhacks\/zod\] Zod provides built-in string validation/)
      assert.equal(r.results[0].date, '2026-12-01')
      assert.equal(r.results[1].url, 'https://context7.com/vercel/next.js')
      assert.equal(r.results[2].url, 'https://zod.dev/llms-full.txt')
      assert.equal(r.results[2].title, 'Strings')
    })
    process.env.CONTEXT7_API_KEY = ['unit', 'context7', 'test'].join('-')
    let keyedHeaders = null
    await withFetch(async (_url, init) => { keyedHeaders = init.headers; return json(fixture) }, async () => {
      const r = JSON.parse(await tool.domain_search.execute({ query: 'zod keyed', source: 'context7' }, context()))
      assert.equal(keyedHeaders.Authorization, `Bearer ${process.env.CONTEXT7_API_KEY}`)
      assert.equal(r.results.length, 3)
    })
  } finally {
    if (saved === undefined) delete process.env.CONTEXT7_API_KEY
    else process.env.CONTEXT7_API_KEY = saved
  }
})

test('不确定性标注：单源、同站、无日期、部分失败与聚合站', () => {
  const { assessUncertainty } = internals
  assert.deepEqual(assessUncertainty({ sources: [], lang: 'zh' }), { level: 'low', notes: ['没有返回结果'] })
  assert.deepEqual(assessUncertainty({ sources: [{ url: 'https://a.example/1' }], lang: 'en' }), { level: 'low', notes: ['only one source'] })
  const sameSite = assessUncertainty({ sources: [{ url: 'https://a.example/1' }, { url: 'https://a.example/2' }], lang: 'en' })
  assert.equal(sameSite.level, 'medium')
  assert.deepEqual(sameSite.notes, ['all results come from a single site'])
  const noDates = assessUncertainty({ sources: [{ url: 'https://a.example/1' }, { url: 'https://b.example/2' }, { url: 'https://c.example/3' }], timeRange: true, lang: 'zh' })
  assert.equal(noDates.level, 'medium')
  assert.deepEqual(noDates.notes, ['带时间过滤但结果没有发布时间'])
  const partial = assessUncertainty({ sources: [{ url: 'https://a.example/1' }, { url: 'https://b.example/2' }, { url: 'https://c.example/3' }], note: 'github: HTTP 503 failed', lang: 'en' })
  assert.equal(partial.level, 'low')
  assert.ok(partial.notes.includes('some engines failed; the result may be incomplete'))
  const aggregator = assessUncertainty({ sources: [{ url: 'https://zhihu.com/q/1' }, { url: 'https://example.com/2' }, { url: 'https://other.example/3' }], lang: 'zh' })
  assert.ok(aggregator.notes.includes('包含聚合站内容，建议二次核对'))
})

test('搜索 meta 携带 uncertainty 标注', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withFetch(async () => json(npmData), async () => {
    const r = JSON.parse(await tool.web_search.execute({ query: 'react' }, context()))
    assert.equal(r.meta.uncertainty.level, 'low')
    assert.ok(Array.isArray(r.meta.uncertainty.notes))
    assert.equal(r.meta.uncertainty.notes[0], 'only one source')
  })
})

test('RDAP 跟随注册局 302 跳转，并逐跳拒绝私网目标', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  const seen = []
  await withFetch(async url => {
    seen.push(String(url))
    if (String(url).startsWith('https://rdap.org/')) {
      return new Response('', { status: 302, headers: { location: 'https://rdap.verisign.com/net/v1/domain/example.net' } })
    }
    return json({ events: [{ eventAction: 'registration', eventDate: '1995-08-14' }, { eventAction: 'expiration', eventDate: '2027-08-13' }], entities: [], status: ['active'] })
  }, async () => {
    const r = JSON.parse(await tool.domain_search.execute({ query: 'example.net', source: 'rdap' }, context()))
    assert.match(r.results[0].title, /registered 1995-08-14, expires 2027-08-13/)
  })
  assert.deepEqual(seen, ['https://rdap.org/domain/example.net', 'https://rdap.verisign.com/net/v1/domain/example.net'])
  seen.length = 0
  await withFetch(async url => {
    seen.push(String(url))
    return new Response('', { status: 302, headers: { location: 'http://127.0.0.1/domain/example.com' } })
  }, async () => {
    await assert.rejects(tool.domain_search.execute({ query: 'example.org', source: 'rdap' }, context()), /Private or local/)
  })
  assert.equal(seen.length, 1)
})

test('上游已失效接口给出可操作提示：CourtListener 401 与 GDELT 429', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withFetch(async url => {
    if (String(url).includes('courtlistener.com')) return new Response('unauthorized', { status: 401 })
    return new Response('rate limited', { status: 429 })
  }, async () => {
    await assert.rejects(tool.domain_search.execute({ query: 'privacy', source: 'courtlistener' }, context()), /requires a free API token/)
    await assert.rejects(tool.domain_search.execute({ query: 'climate', source: 'gdelt' }, context()), /rate-limiting this IP/)
  })
})

// ---------- upstream 1.6.x port: image engines ----------
test('图片引擎映射：SauceNAO 结果、配额冷却与 IQDB HTML 解析', () => {
  const { mapSaucenaoResults, updateSaucenaoQuota, isSaucenaoCoolingDown, resetSaucenaoCooldown, saucenaoCooldownReason, parseIqdbResults, validateIqdbImage } = internals
  resetSaucenaoCooldown()
  const mapped = mapSaucenaoResults({
    results: [
      { header: { similarity: '96.5', index_name: 'Pixiv', thumbnail: 'https://img.example/t.jpg' }, data: { title: 'Blue sky', member_name: 'alice', ext_urls: ['https://www.pixiv.net/artworks/123'] } },
      { header: { similarity: '12' }, data: { danbooru_id: 42 } },
      { header: { similarity: '50' }, data: { ext_urls: ['javascript:alert(1)'] } },
    ],
  }, 10)
  assert.equal(mapped.length, 2)
  assert.equal(mapped[0].url, 'https://www.pixiv.net/artworks/123')
  assert.equal(mapped[0].title, 'Blue sky')
  assert.equal(mapped[0].score, 0.965)
  assert.match(mapped[0].snippet, /similarity 96\.5%/)
  assert.match(mapped[0].snippet, /by alice/)
  assert.equal(mapped[0].thumbnailUrl, 'https://img.example/t.jpg')
  assert.equal(mapped[1].url, 'https://danbooru.donmai.us/posts/42')
  assert.equal(mapSaucenaoResults({ results: [{ header: {}, data: { ext_urls: ['https://a.example/1'] } }] }, 1).length, 1)

  resetSaucenaoCooldown()
  assert.equal(isSaucenaoCoolingDown(), false)
  updateSaucenaoQuota({ short_remaining: 0 })
  assert.equal(isSaucenaoCoolingDown(), true)
  assert.match(saucenaoCooldownReason(), /burst limit/)
  resetSaucenaoCooldown()
  updateSaucenaoQuota({ long_remaining: 0 })
  assert.match(saucenaoCooldownReason(), /daily quota/)
  resetSaucenaoCooldown()

  const html = `
    <table><tr><th>Your image</th></tr><tr><td class="image"><a href="//danbooru.donmai.us/posts/1"><img src="//img.example/1.jpg"></a></td></tr></table>
    <table><tr><th>Best match</th></tr><tr><td class="image"><a href="//danbooru.donmai.us/posts/1"><img src="//img.example/1.jpg" alt="[sample]"></a></td><td><span class="el">Danbooru</span><br>95.2% similarity<br>1200×800 [PNG]</td></tr></table>
    <table><tr><th>Additional match</th></tr><tr><td class="image"><a href="https://yande.re/post/show/2"><img src="//img.example/2.jpg" alt="Yande illustration"></a></td><td><span class="el">Yande.re</span><br>88% similarity<br>800×600</td></tr></table>
    <table><tr><th>No relevant matches</th></tr></table>`
  const iqdb = parseIqdbResults(html, 10)
  assert.equal(iqdb.length, 2)
  assert.equal(iqdb[0].url, 'https://danbooru.donmai.us/posts/1')
  assert.equal(iqdb[0].title, 'Danbooru (Best match)')
  assert.equal(iqdb[0].score, 0.952)
  assert.match(iqdb[0].snippet, /similarity 95\.2%/)
  assert.equal(iqdb[1].url, 'https://yande.re/post/show/2')
  assert.equal(iqdb[1].title, 'Yande illustration')
  assert.equal(parseIqdbResults(html, 1).length, 1)
  assert.throws(() => validateIqdbImage(Buffer.alloc(0)), error => error.failureClass === 'invalid-response')
  const webp = internals.sniffImage ? null : null
  void webp
})

test('图片引擎映射：Google Vision 与 Google Lens 结果排序及错误脱敏', () => {
  const { mapGoogleVisionResults, mapGoogleLensResults, redactSerpapiKey } = internals
  const vision = mapGoogleVisionResults({
    responses: [{ webDetection: {
      pagesWithMatchingImages: [{ url: 'https://page.example/a', pageTitle: 'Page A', fullMatchingImages: [{ url: 'https://img.example/a.png' }] }],
      fullMatchingImages: [{ url: 'https://img.example/a.png' }],
      partialMatchingImages: [{ url: 'https://img.example/p.png' }],
      visuallySimilarImages: [{ url: 'https://img.example/v.png' }],
      bestGuessLabels: [{ label: 'Mona Lisa' }],
      webEntities: [{ description: 'Lisbon', score: 0.9 }],
    } }],
  }, 10)
  assert.equal(vision.sources[0].url, 'https://page.example/a')
  assert.equal(vision.sources[0].title, 'Page A')
  assert.equal(vision.sources[1].snippet, 'full matching image')
  assert.ok(vision.sources.some(source => source.url === 'https://img.example/v.png'))
  assert.match(vision.content, /Best guess: Mona Lisa/)
  assert.match(vision.content, /Lisbon \(0\.90\)/)
  assert.equal(mapGoogleVisionResults({}, 10).sources.length, 0)

  const lens = mapGoogleLensResults({
    exact_matches: [{ link: 'https://shop.example/item', title: 'Item', source: 'Shop', thumbnail: 'https://img.example/t.jpg', price: { value: '$12.00' }, in_stock: true }],
    visual_matches: [{ link: 'https://blog.example/post', title: 'Post', source: 'Blog', image: 'https://img.example/i.jpg' }],
    related_content: [{ link: 'https://related.example/x', title: 'Related', source: 'R' }],
    knowledge_graph: [{ title: 'Thing', subtitle: 'Category' }],
  }, 10)
  assert.equal(lens.sources.length, 3)
  assert.equal(lens.sources[0].snippet, 'exact match · Shop · $12.00 · in stock')
  assert.equal(lens.sources[1].imageUrl, 'https://img.example/i.jpg')
  assert.match(lens.content, /Knowledge graph: Thing — Category/)
  assert.equal(redactSerpapiKey('get https://serpapi.com/x?api_key=SECRET123&q=1', 'SECRET123'), 'get https://serpapi.com/x?api_key=***&q=1')
})

test('image_search 新引擎：SauceNAO / IQDB / Vision / Lens 的显式调用与 auto 二次元顺序', async () => {
  const { runImageSearch, resetSaucenaoCooldown, isSaucenaoCoolingDown, saucenaoCooldownReason } = internals
  resetSaucenaoCooldown()
  const savedSerp = process.env.SERPAPI_API_KEY
  delete process.env.SERPAPI_API_KEY
  try {
    await withDns(publicDns, async () => {
      const png = testPng(32, 24)
      const calls = []
      const sauPayload = { header: { status: 0, short_remaining: 3, short_limit: 4, long_remaining: 90, long_limit: 100 }, results: [{ header: { similarity: '94.0' }, data: { title: 'Sauce', ext_urls: ['https://pixiv.example/1'] } }] }
      const iqdbHtml = '<table><tr><th>Best match</th></tr><tr><td class="image"><a href="https://iqdb.example/r"><img src="https://img.example/i.jpg" alt="IQDB illustration"></a></td><td><span class="el">Yande.re</span><br>90% similarity<br>800×600</td></tr></table>'
      const visionPayload = { responses: [{ webDetection: { pagesWithMatchingImages: [{ url: 'https://vision.example/page', pageTitle: 'Vision page' }] } }] }
      const lensPayload = { exact_matches: [{ link: 'https://lens.example/item', title: 'Lens item', source: 'Shop' }] }
      const fetchMock = async (url, init = {}) => {
        const u = String(url)
        calls.push({ url: u, init })
        if (u.startsWith('https://saucenao.com/search.php')) {
          assert.match(Object.keys(init.headers).map(k => k.toLowerCase()).join(','), /user-agent/)
          return json(sauPayload)
        }
        if (u.startsWith('https://iqdb.org/')) return new Response(iqdbHtml, { status: 200, headers: { 'content-type': 'text/html' } })
        if (u.startsWith('https://vision.googleapis.com/')) return json(visionPayload)
        if (u.startsWith('https://serpapi.com/search.json')) {
          const key = new URL(u).searchParams.get('api_key')
          if (key === 'bad-key') return new Response(JSON.stringify({ error: 'bad key bad-key' }), { status: 401, headers: { 'content-type': 'application/json' } })
          return json(lensPayload)
        }
        if (u === 'https://img.example/upload.png' || u === 'https://img.example/q.png') return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } })
        if (u.startsWith('https://graph.baidu.com/upload')) return json({ status: 0, msg: 'Success', data: { url: 'https://graph.baidu.com/s?sign=abc' } })
        if (u.startsWith('https://graph.baidu.com/s?')) return new Response('<html><script>window.cardData = [];</script></html>', { status: 200, headers: { 'content-type': 'text/html' } })
        throw Error(`unexpected fetch: ${u}`)
      }
      await withFetch(fetchMock, async () => {
        const bySauce = await runImageSearch({ engine: 'saucenao', image: 'https://img.example/q.png', saucenaoApiKey: 'sauce-key' })
        assert.equal(bySauce.provider, 'saucenao')
        assert.equal(bySauce.sources[0].url, 'https://pixiv.example/1')
        assert.match(bySauce.content, /short 3\/4, daily 90\/100/)
        const byUpload = await runImageSearch({ engine: 'saucenao', image: `data:image/png;base64,${png.toString('base64')}`, saucenaoApiKey: 'sauce-key' })
        assert.equal(byUpload.provider, 'saucenao')
        const sauceUpload = calls.filter(call => call.url.startsWith('https://saucenao.com/search.php')).at(-1)
        assert.equal(sauceUpload.init.method, 'POST')
        assert.ok(!sauceUpload.url.includes('sauce-key'), 'multipart upload keeps the key out of the URL')
        assert.match(sauceUpload.init.body.toString('utf8'), /name="api_key"/)

        const byIqdb = await runImageSearch({ engine: 'iqdb', image: 'https://img.example/upload.png' })
        assert.equal(byIqdb.provider, 'iqdb')
        assert.equal(byIqdb.sources[0].url, 'https://iqdb.example/r')
        const iqdbUpload = calls.find(call => call.url === 'https://iqdb.org/')
        assert.equal(iqdbUpload.init.method, 'POST')
        assert.match(iqdbUpload.init.headers['content-type'], /^multipart\/form-data; boundary=/)
        const download = calls.find(call => call.url === 'https://img.example/upload.png')
        assert.equal(download.init.redirect, 'manual', 'IQDB URL download must follow with SSRF hop checks')

        const byVision = await runImageSearch({ engine: 'google-vision', image: 'https://img.example/q.png', googleVisionApiKey: 'vision-key' })
        assert.equal(byVision.provider, 'google-vision')
        assert.equal(byVision.sources[0].url, 'https://vision.example/page')
        const visionCall = calls.find(call => call.url === 'https://vision.googleapis.com/v1/images:annotate')
        assert.equal(visionCall.init.headers['x-goog-api-key'], 'vision-key')
        assert.ok(!visionCall.url.includes('vision-key'))

        const byLens = await runImageSearch({ engine: 'google-lens', image: 'https://img.example/q.png', serpapiApiKey: 'serp-key' })
        assert.equal(byLens.provider, 'google-lens')
        assert.equal(byLens.sources[0].url, 'https://lens.example/item')
        await assert.rejects(runImageSearch({ engine: 'google-lens', image: `data:image/png;base64,${png.toString('base64')}`, serpapiApiKey: 'serp-key' }), /requires a public http\(s\) image URL/)
        await assert.rejects(runImageSearch({ engine: 'google-lens', image: 'https://img.example/q.png', serpapiApiKey: 'bad-key' }), error => error.failureClass === 'auth' && !error.message.includes('bad-key'))
        await assert.rejects(runImageSearch({ engine: 'saucenao', image: 'https://img.example/q.png' }), /requires SAUCENAO_API_KEY/)
        await assert.rejects(runImageSearch({ engine: 'google-vision', image: 'https://img.example/q.png' }), /requires GOOGLE_VISION_API_KEY/)

        const anime = await runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', query: '求 二次元 插画 出处', saucenaoApiKey: 'sauce-key' })
        assert.equal(anime.provider, 'saucenao')

        resetSaucenaoCooldown()
        calls.length = 0
        const noKeyAnime = await runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', query: 'anime illustration' })
        assert.equal(noKeyAnime.provider, 'iqdb')

        resetSaucenaoCooldown()
        calls.length = 0
        const general = await runImageSearch({ engine: 'auto', image: 'https://img.example/q.png', query: 'product photo', serpapiApiKey: 'serp-key' })
        assert.equal(general.provider, 'google-lens')
        assert.ok(calls.some(call => call.url.startsWith('https://graph.baidu.com/upload')), 'keyless Baidu Shitu is tried before escalating to Lens')
        assert.match(general.content, /escalated to Google Lens/)
      })

      const failing = async () => new Response('{}', { status: 429, headers: { 'content-type': 'application/json' } })
      await withFetch(failing, async () => {
        resetSaucenaoCooldown()
        await assert.rejects(runImageSearch({ engine: 'saucenao', image: 'https://img.example/q.png', saucenaoApiKey: 'sauce-key' }), error => error.failureClass === 'quota')
        assert.equal(isSaucenaoCoolingDown(), true)
        assert.match(saucenaoCooldownReason(), /HTTP 429/)
      })

      await withFetch(async url => {
        if (String(url).startsWith('https://iqdb.org/')) return new Response('<html><title>Just a moment...</title></html>', { status: 200 })
        throw Error(`unexpected ${url}`)
      }, async () => {
        await assert.rejects(runImageSearch({ engine: 'iqdb', image: `data:image/png;base64,${png.toString('base64')}` }), error => error.failureClass === 'bot-wall')
      })

      await withDns(async () => [{ address: '127.0.0.1', family: 4 }], async () => {
        await assert.rejects(runImageSearch({ engine: 'iqdb', image: 'https://internal.example/x.png' }), /private or reserved/i)
      })
    })
  } finally {
    resetSaucenaoCooldown()
    if (savedSerp === undefined) delete process.env.SERPAPI_API_KEY
    else process.env.SERPAPI_API_KEY = savedSerp
  }
})

// ---------- upstream 1.6.1 port: X / Grok ----------
test('Grok 响应解析：占位符检测、summary/uncertainty 与 X 状态链接过滤', () => {
  const { parseGrokResponse, isInProgressPlaceholder, xSourcesFromItems, isAnimeImageQuery } = internals
  const parsed = parseGrokResponse(JSON.stringify({ structuredOutput: {
    summary: 'Users report the issue',
    items: [
      { url: 'https://x.com/alice/status/123', title: '@alice on release', snippet: 'shipped', publishedAt: '2026-01-02T00:00:00Z' },
      { url: 'https://example.com/not-a-status', title: 'other' },
    ],
    uncertainty: ['single source', '  '],
  } }))
  assert.equal(parsed.items.length, 2)
  assert.equal(parsed.summary, 'Users report the issue')
  assert.deepEqual(parsed.uncertainty, ['single source'])
  const sources = xSourcesFromItems(parsed.items, 8)
  assert.equal(sources.length, 1, 'status links are preferred over other URLs')
  assert.equal(sources[0].date, '2026-01-02')
  assert.equal(isInProgressPlaceholder({ summary: '正在搜索，请稍候' }), true)
  assert.equal(isInProgressPlaceholder({ summary: 'final answer' }), false)
  assert.throws(() => parseGrokResponse(JSON.stringify({ structuredOutput: { summary: 'in progress', items: [] } })), /in-progress placeholder/)
  assert.throws(() => parseGrokResponse(''), /empty response/)
  assert.equal(isAnimeImageQuery('pixiv 画师 原图'), true)
  assert.equal(isAnimeImageQuery('iphone product photo'), false)
})

test('Grok CLI 每次调用使用独立临时目录，结束后回收且并发不共享 cwd', async () => {
  const { runGrokCli } = internals
  const stubDir = mkdtempSync(join(tmpdir(), 'mfs-grok-stub-'))
  try {
    const recordFile = join(stubDir, 'cwd-records.txt')
    const script = join(stubDir, 'fake-grok.js')
    writeFileSync(script, [
      "const fs = require('node:fs')",
      `fs.appendFileSync(${JSON.stringify(recordFile)}, process.cwd() + '\\n')`,
      'setTimeout(() => { process.stdout.write(JSON.stringify({ structuredOutput: { summary: "ok", items: [{ url: "https://x.com/a/status/1", title: "t" }] } })) }, 60)',
    ].join('\n'))
    const resolved = { command: process.execPath, prefixArgs: [script] }
    const first = runGrokCli(resolved, 'first')
    const second = runGrokCli(resolved, 'second')
    const [a, b] = await Promise.all([first, second])
    assert.match(a, /structuredOutput/)
    assert.match(b, /structuredOutput/)
    const cwds = readFileSync(recordFile, 'utf8').trim().split(/\r?\n/)
    assert.equal(cwds.length, 2)
    assert.notEqual(cwds[0], cwds[1], '并发的两次调用不得共享同一工作目录')
    for (const dir of cwds) {
      assert.ok(dir.startsWith(join(tmpdir(), 'magpie-free-search-x-')), `unexpected cwd: ${dir}`)
      assert.equal(existsSync(dir), false, `临时目录未回收: ${dir}`)
    }
    const leftoversBefore = readdirSync(join(tmpdir())).filter(name => name.startsWith('magpie-free-search-x-')).length
    await assert.rejects(runGrokCli({ command: join(stubDir, 'missing-grok') }, 'missing'), /Grok Build failed/)
    const leftoversAfter = readdirSync(join(tmpdir())).filter(name => name.startsWith('magpie-free-search-x-')).length
    assert.equal(leftoversAfter, leftoversBefore, '失败的调用不应留下临时目录')
  } finally { rmSync(stubDir, { recursive: true, force: true }) }
})

// ---------- upstream 1.6.3 port: engine rotation ----------
test('planCandidates 只在等价能力层内轮换，默认关闭保持池顺序', async () => {
  const { rotateGroup, planCandidates } = internals
  assert.deepEqual(rotateGroup(['a', 'b', 'c'], 0), ['a', 'b', 'c'])
  assert.deepEqual(rotateGroup(['a', 'b', 'c'], 1), ['b', 'c', 'a'])
  assert.deepEqual(rotateGroup(['a', 'b', 'c'], 4), ['b', 'c', 'a'])
  assert.deepEqual(rotateGroup([], 3), [])

  const pool = ['bing', 'ddg', 'tavily', 'exa']
  const isTime = engine => engine === 'tavily' || engine === 'google'
  const isKeyless = engine => engine === 'bing' || engine === 'ddg'
  const options = { timeRange: true, isTimeCapable: isTime, keylessFirst: true, isKeyless, rotate: true, rotationOffset: 1 }
  const first = planCandidates(pool, options)
  assert.deepEqual(first.ordered, ['tavily', 'ddg', 'bing', 'exa'], 'time-capable tier stays first; rotation only inside each tier')
  assert.ok(!first.ordered.includes('google'))
  const selected = planCandidates(pool, { ...options, maxEngines: 2 })
  assert.deepEqual(selected.selected, selected.ordered.slice(0, 2))
  assert.deepEqual(selected.fallbacks, selected.ordered.slice(2))
  assert.deepEqual(planCandidates(['a', 'b', 'a', '', 'c'], { rotate: true, rotationOffset: 1 }).ordered, ['b', 'c', 'a'])
  assert.deepEqual(planCandidates(['bing', 'ddg', 'tavily'], { timeRange: true, isTimeCapable: isTime, keylessFirst: true, isKeyless, rotate: false }).ordered, ['bing', 'ddg', 'tavily'])
})

test('engineRotation 默认关闭，开启后 auto 与 multi 在等价能力层内轮换', async () => {
  const defaults = internals.cfg({})
  assert.equal(defaults.engineRotation, false)
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const js = readFileSync(new URL('./page/app.js', import.meta.url), 'utf8')
  assert.match(html, /id="engineRotation"/)
  assert.match(js, /engineRotation:false/)
  assert.match(js, /engineRotation: \$?\('engineRotation'\)\.checked/)

  const bingHtml = '<li class="b_algo"><h2><a href="https://example.com/r">Result</a></h2><p>snippet</p></li>'
  const ddgHtml = '<a class="result__a" href="https://example.com/r">Result</a>'
  const mockHtml = url => String(url).includes('bing.com') ? bingHtml : ddgHtml
  const seen = []
  await withFetch(async url => {
    seen.push(String(url))
    return new Response(mockHtml(url), { status: 200, headers: { 'content-type': 'text/html' } })
  }, async () => {
    const off = await FreeSearchPlugin({}, { enabled: ['bing', 'ddg'], mode: 'auto', zhPool: ['bing', 'ddg'], enPool: ['bing', 'ddg'], cache: false, extraTools: true })
    const offResult = JSON.parse(await off.tool.web_search.execute({ query: 'rotation probe' }, context()))
    assert.equal(offResult.mode, 'single')
    assert.equal(offResult.engine, 'ddg', 'English auto prefers ddg by default')
  })
  seen.length = 0
  await withFetch(async url => {
    seen.push(String(url))
    return new Response(mockHtml(url), { status: 200, headers: { 'content-type': 'text/html' } })
  }, async () => {
    const on = await FreeSearchPlugin({}, { enabled: ['bing', 'ddg'], mode: 'auto', zhPool: ['bing', 'ddg'], enPool: ['bing', 'ddg'], cache: false, engineRotation: true, extraTools: true })
    const engines = []
    for (let i = 0; i < 2; i += 1) {
      seen.length = 0
      const r = JSON.parse(await on.tool.web_search.execute({ query: `rotation probe ${i}` }, context()))
      engines.push(r.engine)
      assert.equal(r.fallback, false, `${r.engine} is the rotated head, so it must not be reported as a fallback`)
    }
    assert.ok(engines.includes('bing') && engines.includes('ddg'), `expected both engines across rotations, got ${engines}`)
  })
})

// ---------- upstream 1.6.4 port: scholar phase 1 ----------
test('scholar 三层合并：DOI、arXiv 与规范化标题，正式 venue 与状态优先', () => {
  const { mergeScholarRows, rankScholarRows, extractCodeUrl, isPreprintVenue, scholarMeta } = internals
  assert.equal(isPreprintVenue('arXiv'), true)
  assert.equal(isPreprintVenue('Nature'), false)
  assert.equal(extractCodeUrl('code at https://github.com/acme/proj.'), 'https://github.com/acme/proj')
  assert.equal(scholarMeta({ status: 'RETRACTED', arxivId: '2401.12345v2', bibtex: '@misc{x}', codeUrl: 'https://github.com/a/b' }).status, 'retracted')
  assert.equal(scholarMeta({ arxivId: '2401.12345v2' }).arxivId, '2401.12345')
  assert.equal(scholarMeta({ bibtex: 'not-bibtex' }).bibtex, undefined)

  const groups = [
    { source: 'arxiv', rows: [{ url: 'https://arxiv.org/abs/2401.12345v2', title: 'Agentic Search Systems', snippet: 'abstract', authors: ['Alice Zhang'], date: '2024-01-10', arxivId: '2401.12345', status: 'preprint', pdfUrl: 'https://arxiv.org/pdf/2401.12345' }] },
    { source: 'openalex', rows: [{ url: 'https://doi.org/10.1000/abc', title: 'Agentic Search Systems', snippet: 'longer abstract text', authors: ['Alice Zhang', 'Bob Li'], date: '2024-06-01', venue: 'NeurIPS', doi: '10.1000/abc', citations: 12, status: 'published' }] },
    { source: 'dblp', rows: [{ url: 'https://dblp.org/rec/conf/neurips/x', title: 'Agentic Search Systems', authors: ['Alice Zhang', 'Bob Li', 'Carol Wu'], date: '2024', venue: 'NeurIPS', doi: '10.1000/abc', citations: 5, bibtex: '@inproceedings{x}' }] },
    { source: 's2', rows: [{ url: 'https://www.semanticscholar.org/paper/1', title: 'A Different Title', doi: '10.48550/arXiv.2401.12345', year: 2024, authors: ['Alice Zhang'] }] },
  ]
  const merged = mergeScholarRows(groups)
  assert.equal(merged.length, 1, 'all rows collapse into one work')
  const row = merged[0]
  assert.equal(row.status, 'published', 'published outranks preprint')
  assert.equal(row.venue, 'NeurIPS')
  assert.equal(row.arxivId, '2401.12345')
  assert.equal(row.arxivUrl, 'https://arxiv.org/abs/2401.12345')
  assert.equal(row.publishedUrl, 'https://doi.org/10.1000/abc')
  assert.equal(row.bibtex, '@inproceedings{x}')
  assert.equal(row.citations, 12)
  assert.deepEqual(row.authors, ['Alice Zhang', 'Bob Li', 'Carol Wu'])
  assert.deepEqual(row.seenIn.sort(), ['arxiv', 'dblp', 'openalex', 's2'])
  const ranked = rankScholarRows(merged)
  assert.equal(ranked[0]._ranks, undefined)
  assert.equal(ranked[0]._venueAuth, undefined)

  const retracted = mergeScholarRows([
    { source: 'openalex', rows: [{ url: 'https://doi.org/10.1000/r', title: 'Retracted Work', doi: '10.1000/r', status: 'published' }] },
    { source: 'crossref', rows: [{ url: 'https://doi.org/10.1000/r', title: 'Retracted Work', doi: '10.1000/r', status: 'retracted' }] },
  ])
  assert.equal(retracted.length, 1)
  assert.equal(retracted[0].status, 'retracted')
})

test('scholar 元数据映射与 Crossref 状态：retracted / preprint / codeUrl', async () => {
  const { mapOpenAlex, mapS2Paper } = internals
  const openalex = mapOpenAlex({
    doi: 'https://doi.org/10.1000/x', display_name: 'Work', publication_year: 2024,
    authorships: [{ author: { display_name: 'A One' } }], cited_by_count: 7,
    primary_location: { source: { display_name: 'Nature', type: 'journal' } },
    abstract_inverted_index: { code: [0], at: [1], test: [2] },
    type: 'article', is_retracted: true, ids: { arxiv: '2402.00001' },
  })
  assert.equal(openalex.status, 'retracted')
  assert.equal(openalex.arxivId, '2402.00001')
  assert.equal(openalex.arxivUrl, 'https://arxiv.org/abs/2402.00001')
  assert.match(openalex.snippet, /code at test/)
  const s2 = mapS2Paper({ paperId: 'p1', title: 'S2', abstract: 'see https://gitlab.com/a/b', year: 2023, externalIds: { DOI: '10.1000/y', ArXiv: '2402.00002v1' }, venue: 'arXiv', authors: [{ name: 'B Two' }] })
  assert.equal(s2.arxivId, '2402.00002')
  assert.equal(s2.codeUrl, 'https://gitlab.com/a/b')

  const hooks = await FreeSearchPlugin({}, { enabled: ['crossref'], mode: 'crossref', extraTools: true })
  let seenUrl = ''
  await withFetch(async url => {
    seenUrl = String(url)
    if (seenUrl.includes('api.crossref.org/works?')) {
      return json({ message: { items: [{ DOI: '10.1000/pre', title: ['Preprint work'], type: 'posted-content', publisher: 'Inst' }] } })
    }
    throw Error(`unexpected ${url}`)
  }, async () => {
    const out = JSON.parse(await hooks.tool.domain_search.execute({ query: 'preprint work', source: 'crossref' }, context()))
    assert.match(seenUrl, /select=DOI,title,issued,author,container-title,is-referenced-by-count,type,update-to,abstract,link/)
    assert.equal(out.results[0].status, 'preprint')
  })
})

// ---------- upstream 1.6.7 port: evidence summary ----------
test('evidence 摘要：域名多样性、标题聚类、日期范围与覆盖度', () => {
  const { domainOf, summarizeEvidence, formatEvidenceSummary, appendEvidenceSummary, stripEvidenceSummary } = internals
  assert.equal(domainOf('https://blog.example.co.uk/a'), 'example.co.uk')
  assert.equal(domainOf('https://www.example.com/a'), 'example.com')
  assert.equal(domainOf('http://127.0.0.1/x'), '127.0.0.1')
  assert.equal(domainOf('not a url'), 'not a url')

  const stats = summarizeEvidence({
    query: 'example query',
    sources: [
      { url: 'https://www.example.com/a', title: 'Example Query Result', date: '2026-01-02' },
      { url: 'https://example.com/a', title: 'Example Query Result' },
      { url: 'https://news.example.com/b', title: 'Different Story', date: '2026-03-04' },
    ],
  })
  assert.equal(stats.total, 3)
  assert.equal(stats.uniqueDomains, 1)
  assert.equal(stats.clusterCount, 2)
  assert.equal(stats.datedCount, 2)
  assert.equal(stats.minDate, '2026-01')
  assert.equal(stats.maxDate, '2026-03')
  assert.equal(stats.hasSeenIn, false)
  const line = formatEvidenceSummary(stats)
  assert.match(line, /^Evidence: 3 results \/ 1 domain \/ 2 clusters; 2\/3 dated \(2026-01\.\.2026-03\); coverage/)
  assert.equal(formatEvidenceSummary({ total: 0 }), '')
  assert.equal(appendEvidenceSummary('body', line), `body\n\n${line}`)
  assert.equal(appendEvidenceSummary(`body\n\n${line}`, line), `body\n\n${line}`)
  assert.equal(stripEvidenceSummary(`body\n\n${line}`), 'body')
  const withEngines = summarizeEvidence({ sources: [{ url: 'https://a.example/x', title: 'A long title' }, { url: 'https://b.example/y', title: 'Another title', engines: ['bing', 'ddg'] }] })
  assert.equal(withEngines.hasSeenIn, true)
  assert.match(formatEvidenceSummary(withEngines), /seenIn = multi-engine hits/)
})

test('搜索 meta 携带 evidence 与 evidenceSummary', async () => {
  const hooks = await FreeSearchPlugin({}, { enabled: ['bing'], mode: 'bing', cache: false, extraTools: true })
  const html = '<ul><li class="b_algo"><h2><a href="https://example.com/a">Example</a></h2><p>snippet</p></li></ul>'
  await withDns(publicDns, () => withFetch(async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }), async () => {
    const out = JSON.parse(await hooks.tool.web_search.execute({ query: 'example' }, context()))
    assert.equal(out.meta.evidence.total, out.results.length)
    assert.match(out.meta.evidenceSummary, /^Evidence: /)
  }))
})

test('简化 abort 对象（无 addEventListener）不会让搜索与抓取抛错', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', cache: false, extraTools: true })
  const simplified = { aborted: false }
  const page = '<html><body><article><p>' + 'readable public page body '.repeat(20) + '</p></article></body></html>'
  await withDns(publicDns, () => withFetch(async url => String(url).includes('registry.npmjs.org')
    ? json(npmData)
    : new Response(page, { status: 200, headers: { 'content-type': 'text/html' } }), async () => {
    const searched = JSON.parse(await tool.web_search.execute({ query: 'simplified signal' }, { abort: simplified }))
    assert.equal(searched.results[0].url, 'https://www.npmjs.com/package/react')
    const fetched = JSON.parse(await tool.web_fetch.execute({ url: 'https://93.184.216.34/simplified' }, { abort: simplified }))
    assert.match(fetched.content, /readable public page body/)
  }))
})

test('runExtractCli 接受简化 abort 对象并按 aborted 状态取消', async () => {
  const ok = await runExtractCli({
    command: process.execPath,
    args: ['-e', 'process.stdout.write("x".repeat(400))'],
    html: '<p>x</p>',
    signal: { aborted: false },
    timeoutMs: 5000,
  })
  assert.equal(ok.ok, true)
  const cancelled = await runExtractCli({
    command: process.execPath,
    args: ['-e', 'process.stdout.write("x".repeat(400))'],
    html: '<p>x</p>',
    signal: { aborted: true },
    timeoutMs: 5000,
  })
  assert.deepEqual(cancelled, { ok: false, reason: 'cancelled' })
})

// ---------- upstream 1.6.8 / 1.7.x port: fetch hardening, FetchPro, Reddit, Yuanbao, trace.moe ----------
const cfChallengeEn = '<html><head><title>Just a moment...</title></head><body><div id="challenge-running"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script></body></html>'
const cfChallengeZh = '<html><head><title>请稍候…</title></head><body><p>正在进行安全验证</p><p>由 Cloudflare 提供的性能和安全服务</p></body></html>'
const bigShellHtml = '<html><body><p>Loading</p><script>' + 'x'.repeat(9000) + '</script></body></html>'

test('挑战页识别：Cloudflare 英文/中文页判为拦截，长正文与空输入不误判', () => {
  const { looksLikeChallengePage } = internals
  assert.equal(looksLikeChallengePage(cfChallengeEn), true)
  assert.equal(looksLikeChallengePage(cfChallengeZh), true)
  assert.equal(looksLikeChallengePage('<html><head><title>Release notes</title></head><body><article><p>' + 'Real article body. '.repeat(200) + '</p></article></body></html>'), false)
  assert.equal(looksLikeChallengePage('<html><body><p>' + 'x'.repeat(3000) + '</p><script>window._cf_chl_opt={}</script></body></html>'), false)
  assert.equal(looksLikeChallengePage(''), false)
  assert.equal(looksLikeChallengePage(undefined), false)
})

test('空壳识别：只有大体积且几乎无正文才算未渲染空壳', () => {
  const { looksLikeHollowShell } = internals
  assert.equal(looksLikeHollowShell('x'.repeat(9000), '  '), true)
  assert.equal(looksLikeHollowShell('x'.repeat(9000), 'Loading'), true)
  assert.equal(looksLikeHollowShell('x'.repeat(9000), 'y'.repeat(400)), false)
  assert.equal(looksLikeHollowShell('x'.repeat(100), ''), false)
})

test('设置页暴露 fetchProTier 下拉并参与读取、渲染与保存', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8')
  const js = readFileSync(new URL('./page/app.js', import.meta.url), 'utf8')
  assert.match(html, /id="fetchProTier"/)
  for (const value of ['off', 'beforeParallel', 'afterParallel']) assert.match(html, new RegExp(`<option value="${value}">`))
  assert.match(js, /fetchProTier:'off'/)
  assert.match(js, /fetchProTier: \$\('fetchProTier'\)\.value/)
  assert.match(js, /'parallelFetch','fetchProTier'\]\) next\[id\]/)
  assert.equal(internals.cfg({}).fetchProTier, 'off')
  assert.equal(internals.cfg({ fetchProTier: 'beforeParallel' }).fetchProTier, 'beforeParallel')
})

test('FetchPro：请求参数、响应映射与错误分类', async () => {
  const { fetchViaYuanbaoPro, yuanbaoProKey } = internals
  let seen = null
  await withFetch(async (url, init) => {
    seen = { url: String(url), init }
    return json({ Data: { Main: { Content: '# Title\n\nbody text' } } })
  }, async () => {
    const md = await fetchViaYuanbaoPro('https://example.com/a', 'sk-test', context().abort)
    assert.equal(md, '# Title\n\nbody text')
    assert.equal(seen.url, 'https://api.wsa.cloud.tencent.com/FetchPro')
    assert.equal(seen.init.headers.authorization, 'Bearer sk-test')
    assert.deepEqual(JSON.parse(seen.init.body), { Url: 'https://example.com/a', PageTimeout: 10000, NeedHtml: false, NeedImages: false, NeedLinks: false })
  })
  await withFetch(async () => json({ Code: 'AuthFailure', Message: 'bad key' }), async () => {
    await assert.rejects(fetchViaYuanbaoPro('https://example.com/a', 'k', context().abort), /FetchPro API error \(AuthFailure\)/)
  })
  await withFetch(async () => new Response('nope', { status: 401 }), async () => {
    await assert.rejects(fetchViaYuanbaoPro('https://example.com/a', 'k', context().abort), /HTTP 401/)
  })
  await withFetch(async () => json({ Data: { Main: { Content: '   ' } } }), async () => {
    await assert.rejects(fetchViaYuanbaoPro('https://example.com/a', 'k', context().abort), /empty content/)
  })
  await assert.rejects(fetchViaYuanbaoPro('ftp://example.com/a', 'k', context().abort), /must be http\(s\)/)
  assert.equal(yuanbaoProKey({ TENCENTCLOUD_WSA_APIKEY: ' k ' }), 'k')
  assert.equal(yuanbaoProKey({}), '')
})

test('web_fetch 拦截挑战页，并按 fetchProTier 升级到 FetchPro（无密钥或 off 时跳过）', async () => {
  const saved = process.env.TENCENTCLOUD_WSA_APIKEY
  try {
    delete process.env.TENCENTCLOUD_WSA_APIKEY
    const bare = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, fetchProTier: 'beforeParallel' })
    await withDns(publicDns, () => withFetch(async url => {
      assert.ok(!String(url).includes('FetchPro'), 'no key must skip FetchPro')
      return new Response(cfChallengeEn, { status: 200, headers: { 'content-type': 'text/html' } })
    }, async () => {
      await assert.rejects(bare.tool.web_fetch.execute({ url: 'https://93.184.216.34/cf' }, context()), /bot challenge/i)
    }))

    process.env.TENCENTCLOUD_WSA_APIKEY = 'sk-test'
    const called = []
    const plugin = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, fetchProTier: 'beforeParallel' })
    await withDns(publicDns, () => withFetch(async url => {
      called.push(String(url))
      if (String(url).includes('FetchPro')) return json({ Data: { Main: { Content: 'FETCHPRO BODY '.repeat(20) } } })
      return new Response(cfChallengeEn, { status: 200, headers: { 'content-type': 'text/html' } })
    }, async () => {
      const r = JSON.parse(await plugin.tool.web_fetch.execute({ url: 'https://93.184.216.34/cf2' }, context()))
      assert.match(r.content, /FETCHPRO BODY/)
      assert.equal(r.url, 'https://93.184.216.34/cf2')
    }))
    assert.ok(called.some(u => u.includes('FetchPro')))

    const offCalled = []
    const offPlugin = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
    await withDns(publicDns, () => withFetch(async url => {
      offCalled.push(String(url))
      return new Response(cfChallengeEn, { status: 200, headers: { 'content-type': 'text/html' } })
    }, async () => {
      await assert.rejects(offPlugin.tool.web_fetch.execute({ url: 'https://93.184.216.34/cf3' }, context()), /bot challenge/i)
    }))
    assert.ok(!offCalled.some(u => u.includes('FetchPro')))
    assert.equal(internals.cfg({ fetchProTier: 'bogus' }).fetchProTier, 'off')
  } finally {
    if (saved === undefined) delete process.env.TENCENTCLOUD_WSA_APIKEY
    else process.env.TENCENTCLOUD_WSA_APIKEY = saved
  }
})

test('web_fetch 把大体积未渲染空壳交给抓取层，全失败时仍返回短正文', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  await withDns(publicDns, () => withFetch(async () => new Response(bigShellHtml, { status: 200, headers: { 'content-type': 'text/html' } }), async () => {
    const r = JSON.parse(await tool.web_fetch.execute({ url: 'https://93.184.216.34/shell-big' }, context()))
    assert.match(r.content, /Loading/)
  }))
  const cloud = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, parallelFetch: 'keyless' })
  const attempts = []
  await withDns(publicDns, () => withFetch(async url => {
    attempts.push(String(url))
    if (String(url).includes('mcp.parallel.ai')) throw Error('parallel unavailable')
    return new Response(bigShellHtml, { status: 200, headers: { 'content-type': 'text/html' } })
  }, async () => {
    const r = JSON.parse(await cloud.tool.web_fetch.execute({ url: 'https://93.184.216.34/shell-big2' }, context()))
    assert.match(r.content, /Loading/)
  }))
  assert.ok(attempts.some(u => u.includes('mcp.parallel.ai')), 'hollow shell must be offered to the cloud tier')
})

test('web_fetch 在取消后不返回空壳的短正文', async () => {
  const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
  const controller = new AbortController()
  await withDns(publicDns, () => withFetch(async () => {
    controller.abort()
    return new Response(bigShellHtml, { status: 200, headers: { 'content-type': 'text/html' } })
  }, async () => {
    await assert.rejects(() => tool.web_fetch.execute({ url: 'https://93.184.216.34/shell-abort' }, { abort: controller.signal }), /Search cancelled/)
  }))
})

test('Reddit 平台搜索：配置凭据走 OAuth 并缓存令牌，直连失败回退 site:reddit.com', async () => {
  const saved = [process.env.REDDIT_CLIENT_ID, process.env.REDDIT_CLIENT_SECRET]
  try {
    process.env.REDDIT_CLIENT_ID = 'cid'
    process.env.REDDIT_CLIENT_SECRET = 'secret'
    const { tool } = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true })
    const seen = []
    await withDns(publicDns, () => withFetch(async (url, init = {}) => {
      seen.push({ url: String(url), init })
      if (String(url).includes('/api/v1/access_token')) return json({ access_token: 'tok-1', expires_in: 3600 })
      return json({ data: { children: [{ data: { url: 'https://www.reddit.com/r/a', title: 'Post A', selftext: 'body' } }, { data: {} }] } })
    }, async () => {
      const first = JSON.parse(await tool.platform_search.execute({ query: 'oauth one', platform: 'reddit' }, context()))
      const second = JSON.parse(await tool.platform_search.execute({ query: 'oauth two', platform: 'reddit' }, context()))
      assert.deepEqual(first.results.map(x => x.url), ['https://www.reddit.com/r/a'])
      assert.equal(second.results.length, 1)
      assert.equal(seen.filter(call => call.url.includes('/api/v1/access_token')).length, 1, 'token must be cached')
      assert.equal(seen[0].init.headers.authorization, 'Basic ' + Buffer.from('cid:secret').toString('base64'))
      assert.match(seen[1].url, /^https:\/\/oauth\.reddit\.com\/search\?q=/)
      assert.equal(seen[1].init.headers.authorization, 'Bearer tok-1')
    }))

    delete process.env.REDDIT_CLIENT_ID
    delete process.env.REDDIT_CLIENT_SECRET
    const fallback = await FreeSearchPlugin({}, { enabled: ['npm'], mode: 'npm', extraTools: true, cache: false })
    const bingHtml = '<ul><li class="b_algo"><h2><a href="https://www.reddit.com/r/x/comments/1">Reddit thread</a></h2><p>snippet</p></li>'
      + '<li class="b_algo"><h2><a href="https://other.example/a">Other</a></h2><p>s</p></li></ul>'
    await withDns(publicDns, () => withFetch(async url => {
      const u = String(url)
      if (u.includes('old.reddit.com')) throw Error('HTTP 403')
      if (u.includes('bing.com')) return new Response(bingHtml, { status: 200, headers: { 'content-type': 'text/html' } })
      throw Error(`unexpected fetch: ${u}`)
    }, async () => {
      const r = JSON.parse(await fallback.tool.platform_search.execute({ query: 'magpie plugin', platform: 'reddit' }, context()))
      assert.equal(r.degraded, true)
      assert.equal(r.requestedSource, 'reddit')
      assert.equal(r.actualSource, 'web')
      assert.match(r.warning, /Reddit direct API was unavailable/)
      assert.deepEqual(r.results.map(x => x.url), ['https://www.reddit.com/r/x/comments/1'])
    }))
    assert.equal(internals.redditSourcesFromListing({ data: { children: [{ data: { url: 'https://www.reddit.com/r/a', title: 't', selftext: 's' } }, { data: {} }] } }, 5).length, 1)
  } finally {
    if (saved[0] === undefined) delete process.env.REDDIT_CLIENT_ID
    else process.env.REDDIT_CLIENT_ID = saved[0]
    if (saved[1] === undefined) delete process.env.REDDIT_CLIENT_SECRET
    else process.env.REDDIT_CLIENT_SECRET = saved[1]
  }
})

test('腾讯元宝 SearchPro 改用官方 Cnt 档位与 Freshness 参数', async () => {
  const { yuanbaoCnt, yuanbaoFreshness } = internals
  assert.equal(yuanbaoCnt(1), 10)
  assert.equal(yuanbaoCnt(12), 20)
  assert.equal(yuanbaoCnt(50), 50)
  assert.equal(yuanbaoCnt(999), 50)
  assert.equal(yuanbaoCnt(''), 10)
  assert.equal(yuanbaoFreshness('day'), 'd1')
  assert.equal(yuanbaoFreshness('week'), 'd7')
  assert.equal(yuanbaoFreshness('month'), 'm1')
  assert.equal(yuanbaoFreshness('year'), 'y1')
  assert.equal(yuanbaoFreshness(''), '')
  assert.equal(yuanbaoFreshness('bogus'), '')
  const plugin = await FreeSearchPlugin({}, { enabled: ['yuanbao'], mode: 'yuanbao', extraTools: true, yuanbaoMode: 2, maxResults: 12 })
  let body = null
  await withFetch(async (_url, init) => {
    body = JSON.parse(init.body)
    return json({ Response: { Pages: [JSON.stringify({ url: 'https://example.com/yb', title: 'YB', passage: 'snip' })] } })
  }, async () => {
    const rows = await plugin.search.yuanbao.execute({ query: 'cnt freshness', count: 12, key: 'k', timeRange: 'week' }, context())
    assert.equal(rows[0].url, 'https://example.com/yb')
    assert.equal(body.Cnt, 20)
    assert.equal(body.Mode, 2)
    assert.equal(body.Freshness, 'd7')
    assert.equal(body.FromTime, undefined)
    assert.equal(body.ToTime, undefined)
  })
})

test('auto 图片搜索：番剧截图子意图先试 trace.moe，相似度不足则回退并标注原因', async () => {
  const { runImageSearch, isAnimeScreenshotQuery, tracemoeMaxSimilarity, TRACEMOE_MIN_SIMILARITY } = internals
  assert.equal(TRACEMOE_MIN_SIMILARITY, 0.85)
  for (const hint of ['which anime is this screenshot from', '这是哪部番的截图', '第几集 动画截图', 'アニメのシーン']) {
    assert.equal(isAnimeScreenshotQuery(hint), true, hint)
  }
  for (const hint of ['anime wallpaper', '插画出处', '']) assert.equal(isAnimeScreenshotQuery(hint), false, hint)
  assert.equal(tracemoeMaxSimilarity({ sources: [{ snippet: 'episode 6 · similarity 91.2%' }] }), 0.912)
  assert.equal(tracemoeMaxSimilarity({ sources: [] }), null)
  await withDns(publicDns, async () => {
    const high = { ...tracemoePayload, result: [{ ...tracemoePayload.result[0], similarity: 0.93 }] }
    const highRoute = imageRoutes(deepseekOk())
    await withFetch(async (url, init) => String(url).startsWith('https://api.trace.moe/search')
      ? new Response(JSON.stringify(high), { headers: { 'content-type': 'application/json' } })
      : highRoute.fetchMock(url, init), async () => {
      const r = await runImageSearch({ image: 'https://img.example/a.png', query: 'which anime is this screenshot from' })
      assert.equal(r.provider, 'tracemoe')
      assert.equal(tracemoeMaxSimilarity(r), 0.93)
      assert.equal(String(r.content ?? ''), '')
    })
    const low = { ...tracemoePayload, result: [{ ...tracemoePayload.result[0], similarity: 0.5 }] }
    const lowRoute = imageRoutes(deepseekOk())
    await withFetch(async (url, init) => String(url).startsWith('https://api.trace.moe/search')
      ? new Response(JSON.stringify(low), { headers: { 'content-type': 'application/json' } })
      : lowRoute.fetchMock(url, init), async () => {
      const r = await runImageSearch({ image: 'https://img.example/a.png', query: '这是哪部番的截图' })
      assert.notEqual(r.provider, 'tracemoe')
      assert.ok(r.sources.length > 0)
      assert.match(r.content, /trace\.moe top similarity 50\.0% < 85%/)
    })
  })
})
