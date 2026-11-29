// 普通脚本而非 module：Magpie 的沙盒 iframe 可能具有不透明 origin，module 加载会触发 CORS。
;(async () => {
  const ids = ['bing','ddg','ddg-lite','searxng','wikipedia','github','hackernews','npm','pypi','hex','openlibrary','crossref','arxiv','anysearch','tavily','firecrawl','you','exa','parallel','keenable']
  const keyed = ['brave','zhipu','serpbase','serper','serply','outcrawl','specstream','deepseek-tools','perplexity','tinyfish','jina','baidu','doubao','kimi','aliyun','metaso','yuanbao','webz']
  const failureClasses = [
    ['quota','额度/预算耗尽'],
    ['auth','鉴权失败'],
    ['bot-wall','反爬拦截'],
    ['transient','超时/网络/限流'],
    ['invalid-response','解析失败/0 结果'],
    ['unknown','其他未知'],
  ]
  const tools = [
    ['web_search','网页搜索','自动选择来源并在失败时回退'],
    ['advanced_search','高级搜索','按天、周、月或年筛选时间范围'],
    ['multi_search','并发搜索','并发多个来源并合并重复链接'],
    ['platform_search','平台搜索','GitHub、Hacker News、npm、PyPI、Wikipedia'],
    ['domain_search','领域搜索','软件包、图书、论文和代码仓库'],
    ['web_fetch','网页抓取','读取公开网页正文，拦截私网地址'],
    ['research','研究','搜索并抓取最多 3 个页面，生成证据包'],
    ['free_search_test','引擎诊断','对已启用引擎发起真实测试请求'],
    ['cache_search','缓存检索','搜索本进程缓存的结果和正文'],
    ['video_search','视频搜索','Bing Videos 与 DuckDuckGo Videos'],
    ['weather','天气','Open-Meteo 当前天气和最多 7 天预报'],
  ]
  const defaults = {
    mode:'auto',
    enabled:ids.filter(x=>x!=='searxng'),
    fallback:['bing','ddg','ddg-lite','anysearch','tavily','you','wikipedia'],
    fallbackOn:failureClasses.map(([id])=>id),
    zhPool:['bing','ddg','wikipedia'],
    enPool:['bing','ddg','ddg-lite'],
    safeSearch:'moderate',
    bingMarket:'',
    blockedDomains:[],
    cache:true,
    cacheMinutes:5,
    maxResults:8,
    multiMaxEngines:0,
    multiMinSources:1,
    multiMaxResults:20,
    keylessFirst:false,
    searxngUrl:'',
    tavilyBaseUrl:'',
    zhipuSearchEngine:'search_std',
    metasoScope:'webpage',
    yuanbaoMode:0,
    yuanbaoSite:'',
    deepseekBaseUrl:'',
    deepseekSnippetMax:600,
    deepseekSnippetBudget:0,
    deepseekMinScore:0,
    disabledTools:[],
    extraTools:false,
  }
  const $ = id => document.getElementById(id)
  const split = s => s.split(',').map(x=>x.trim()).filter(Boolean)
  try {
    await magpie.ready
    const o = { ...defaults, ...(await magpie.options.get() || {}) }
    for (const id of ids) if (![...$('mode').options].some(option => option.value === id)) $('mode').add(new Option(id, id))
    $('engines').innerHTML = ids.map(id=>`<label><input type="checkbox" value="${id}">${id}</label>`).join('')
    $('keyed').innerHTML = keyed.map(id=>`<code>magpie-free-search-port:${id}</code>`).join(' · ')
    $('fallbackOn').innerHTML = failureClasses.map(([id,label])=>`<label><input type="checkbox" value="${id}"><span>${label}</span></label>`).join('')
    $('tools').innerHTML = tools.map(([id,label,hint])=>`<label><input type="checkbox" value="${id}"><span><strong>${label}</strong><small class="hint">${hint}</small></span></label>`).join('')
    const render = value => {
      for (const id of ['mode','safeSearch','cacheMinutes','maxResults','bingMarket','multiMaxEngines','multiMinSources','multiMaxResults','deepseekSnippetMax','deepseekSnippetBudget','deepseekMinScore','searxngUrl','tavilyBaseUrl','deepseekBaseUrl','zhipuSearchEngine','metasoScope','yuanbaoMode','yuanbaoSite']) $(id).value = value[id] ?? ''
      for (const id of ['zhPool','enPool','fallback','blockedDomains']) $(id).value = (value[id] || []).join(', ')
      $('cache').checked = value.cache !== false
      $('keylessFirst').checked = value.keylessFirst === true
      $('extraTools').checked = value.extraTools === true
      $('engines').querySelectorAll('input').forEach(el => el.checked = (value.enabled || []).includes(el.value))
      $('fallbackOn').querySelectorAll('input').forEach(el => el.checked = (value.fallbackOn || defaults.fallbackOn).includes(el.value))
      const disabled = new Set(value.disabledTools || [])
      $('tools').querySelectorAll('input').forEach(el => el.checked = !disabled.has(el.value))
    }
    render(o)
    $('reset').onclick = () => { render(defaults); $('status').textContent = '已恢复表单默认值；点击「保存设置」后才会写入 Magpie。' }
    $('save').onclick = async () => {
      $('save').disabled = true
      try {
        const next = { ...o }
        for (const id of ['mode','safeSearch','bingMarket','searxngUrl','tavilyBaseUrl','deepseekBaseUrl','zhipuSearchEngine','metasoScope','yuanbaoSite']) next[id] = $(id).value.trim()
        for (const id of ['cacheMinutes','maxResults','multiMaxEngines','multiMinSources','multiMaxResults','deepseekSnippetMax','deepseekSnippetBudget','deepseekMinScore']) next[id] = Number($(id).value)
        next.yuanbaoMode = Number($('yuanbaoMode').value)
        for (const id of ['zhPool','enPool','fallback','blockedDomains']) next[id] = split($(id).value)
        next.cache = $('cache').checked
        next.keylessFirst = $('keylessFirst').checked
        next.extraTools = $('extraTools').checked
        next.enabled = [...$('engines').querySelectorAll('input:checked')].map(x=>x.value)
        next.fallbackOn = [...$('fallbackOn').querySelectorAll('input:checked')].map(x=>x.value)
        next.disabledTools = [...$('tools').querySelectorAll('input:not(:checked)')].map(x=>x.value)
        if (!next.enabled.length) throw new Error('请至少启用一个聚合来源')
        if (next.cacheMinutes < 0 || next.cacheMinutes > 60 || next.maxResults < 1 || next.maxResults > 20 || next.deepseekMinScore < 0 || next.deepseekMinScore > 3) throw new Error('缓存时间、结果数量或质量分超出允许范围')
        if (next.multiMaxEngines < 0 || next.multiMaxEngines > 20 || next.multiMinSources < 1 || next.multiMinSources > 10 || next.multiMaxResults < 1 || next.multiMaxResults > 100) throw new Error('Multi 并发参数超出允许范围')
        if (next.deepseekSnippetMax < 0 || next.deepseekSnippetMax > 10000 || next.deepseekSnippetBudget < 0 || next.deepseekSnippetBudget > 100000) throw new Error('DeepSeek 摘要上限或预算超出允许范围')
        if (next.bingMarket && !/^[a-z]{2}-[A-Z]{2}$/.test(next.bingMarket)) throw new Error('Bing 市场应留空或使用 zh-CN / en-US 这类格式')
        if (next.searxngUrl && !/^https?:\/\//i.test(next.searxngUrl)) throw new Error('SearXNG 地址必须以 http:// 或 https:// 开头')
        if (next.enabled.includes('searxng') && !next.searxngUrl) throw new Error('启用 SearXNG 时请填写实例地址')
        if (next.tavilyBaseUrl) {
          let endpoint
          try { endpoint = new URL(next.tavilyBaseUrl) } catch { throw new Error('Tavily 端点格式无效') }
          if (!['http:','https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error('Tavily 端点必须是无凭据的 http(s) 地址')
        }
        if (next.deepseekBaseUrl) {
          let endpoint
          try { endpoint = new URL(next.deepseekBaseUrl) } catch { throw new Error('DeepSeek 端点格式无效') }
          if (!['http:','https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error('DeepSeek 端点必须是无凭据的 http(s) 地址')
        }
        await magpie.options.set(next)
        $('status').textContent = '已保存。请在插件列表中关闭并重新开启此插件，使工具读取新配置。'
      } catch (error) { $('status').textContent = '保存失败：' + error.message }
      finally { $('save').disabled = false }
    }
  } catch (error) { $('status').textContent = '无法加载 Magpie 设置桥接：' + error.message }
})()
