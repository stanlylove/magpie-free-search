// 普通脚本而非 module：Magpie 的沙盒 iframe 可能具有不透明 origin，module 加载会触发 CORS。
;(async () => {
  const ids = ['bing','ddg','ddg-lite','searxng','degoog','so360','baidu-html','sogou','wechat','toutiao','so360-baike','so360-image','so360-news','wikipedia','github','hackernews','npm','pypi','hex','openlibrary','crossref','arxiv','anysearch','tavily','firecrawl','you','exa','parallel','keenable','agy']
  const optIn = ['searxng','so360-baike','so360-image','so360-news','degoog','so360','baidu-html','sogou','wechat','toutiao','agy']
  const scholar = ['openalex','s2','pubmed','europepmc','dblp','zenodo','doaj','chinaxiv','openaire','scholar']
  const keyed = ['brave','zhipu','serpbase','serper','serply','outcrawl','specstream','tapline','searchapi','serpapi','deepseek-tools','deepseek-official','perplexity','tinyfish','jina','baidu','doubao','kimi','aliyun','metaso','yuanbao','webz','google','yandex','zhihu-global','zhihu-site','openai','gemini','claude','bocha','linkup']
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
    ['image_search','图片搜索','7 个引擎：DeepSeek、Google Vision、Google Lens、SauceNAO、IQDB、百度识图、trace.moe'],
    ['platform_search','平台搜索','GitHub、HN、npm、PyPI、Wikipedia，以及 V2EX、Bilibili、Reddit、Stack Overflow、掘金、豆瓣、Qiita、YouTube、Vimeo、X'],
    ['domain_search','领域搜索','软件包、图书、论文、代码仓库，以及安全、金融、事实、新闻、法律等 30 个免密钥垂直源'],
    ['web_fetch','网页抓取','读取公开网页正文，拦截私网地址、挑战页与未渲染外壳'],
    ['parallel_fetch','Parallel 抓取','经 Parallel 抓取单个公开网页全文（默认关闭）'],
    ['research','研究','搜索并抓取最多 3 个页面，生成证据包'],
    ['free_search_test','引擎诊断','对已启用引擎发起真实测试请求'],
    ['cache_search','缓存检索','搜索本进程缓存的结果和正文'],
    ['file_search','本地文件搜索','只读搜索本地文本文件，支持关键词或正则'],
    ['local_html_search','本地 HTML 搜索','只读搜索本地 HTML 的标题、描述与正文；增量索引'],
    ['video_search','视频搜索','Bing Videos 与 DuckDuckGo Videos'],
    ['weather','天气','Open-Meteo 当前天气和最多 7 天预报'],
    ['scholar_fulltext','学术全文','按 DOI、URL 或检索词抓取开放获取全文'],
    ['scholar_citations','引用图谱','按 DOI 查询参考文献与被引论文'],
  ]
  const defaults = {
    mode:'auto',
    searchProfile:'off',
    searchBudgetMs:0,
    engineTimeoutMs:0,
    qualityGate:false,
    enabled:ids.filter(x=>!optIn.includes(x)),
    fallback:['bing','ddg','ddg-lite','anysearch','tavily','you','wikipedia'],
    fallbackOn:failureClasses.map(([id])=>id),
    zhPool:['bing','ddg','wikipedia'],
    enPool:['bing','ddg','ddg-lite'],
    customPools:[],
    safeSearch:'moderate',
    bingMarket:'',
    blockedDomains:[],
    cache:true,
    cacheMinutes:5,
    extract:'off',
    extractCommand:'',
    extractArgs:[],
    githubPrefix:'',
    maxResults:8,
    multiMaxEngines:0,
    multiMinSources:0,
    multiMaxResults:20,
    keylessFirst:true,
    engineRotation:false,
    searxngUrl:'',
    degoogInstances:[],
    tavilyBaseUrl:'',
    perplexityBaseUrl:'',
    perplexityModel:'',
    zhipuSearchEngine:'search_std',
    metasoScope:'webpage',
    yuanbaoMode:0,
    yuanbaoSite:'',
    deepseekBaseUrl:'',
    deepseekSnippetMax:600,
    deepseekSnippetBudget:0,
    deepseekMinScore:0,
    googleCseId:'',
    yandexFolderId:'',
    yandexSearchType:'auto',
    openaiModel:'',
    openaiBaseUrl:'',
    geminiModel:'',
    geminiBaseUrl:'',
    claudeModel:'',
    claudeBaseUrl:'',
    parallelFetch:'off',
    fetchProTier:'off',
    fetchCacheTtl:0,
    disabledTools:[],
    extraTools:false,
    toolbox:false,
  }
  const $ = id => document.getElementById(id)
  const split = s => s.split(',').map(x=>x.trim()).filter(Boolean)
  const count = (id, value) => { const el = $(id); if (el) el.textContent = String(value) }
  const preserveUnlisted = (selected, stored, visible) => {
    if (!Array.isArray(stored)) return selected
    const unlisted = stored.filter(id => typeof id === 'string' && id && !visible.includes(id))
    return unlisted.length ? [...new Set([...selected, ...unlisted])] : selected
  }
  count('badge-total', ids.length + scholar.length + keyed.length)
  count('badge-free', ids.length + scholar.length)
  count('badge-keyed', keyed.length)
  count('badge-tools', tools.length)
  const status = (id, message, state = 'info') => {
    const el = $(id)
    el.textContent = message
    el.dataset.state = message ? state : ''
  }
  const saveStatus = (message, state) => status('saveStatus', message, state)
  const content = $('content')
  const actions = document.querySelector('.actions')
  let scrollRaf = 0
  const syncScrollMode = () => {
    if (!content) return
    cancelAnimationFrame(scrollRaf)
    scrollRaf = requestAnimationFrame(() => {
      const natural = content.scrollHeight + (actions?.offsetHeight || 0)
      const scrollable = natural > 2300
      content.classList.toggle('scrollable', scrollable)
      if (!scrollable) content.scrollTop = 0
    })
  }
  if (content) content.addEventListener('wheel', event => {
    if (event.defaultPrevented || event.ctrlKey || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return
    if (event.target instanceof HTMLTextAreaElement) {
      const textarea = event.target
      const remaining = event.deltaY > 0 ? textarea.scrollHeight - textarea.clientHeight - textarea.scrollTop : textarea.scrollTop
      if (remaining > 1) return
    }
    const max = content.scrollHeight - content.clientHeight
    if (max <= 0) return
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * content.clientHeight : event.deltaY
    const next = Math.max(0, Math.min(max, content.scrollTop + delta))
    // 内层还能滚动时由内层处理；到达边界后放行默认滚动，让 Magpie 设置页继续滚动。
    if (next === content.scrollTop) return
    event.preventDefault()
    content.scrollTop = next
  }, { passive: false })
  const tablist = document.querySelector('.settings-tabs')
  const tabs = [...tablist.querySelectorAll('[role="tab"]')]
  const panels = tabs.map(tab => $(tab.getAttribute('aria-controls')))
  const selectTab = (index, focus = false) => {
    if (tabs[index].getAttribute('aria-selected') !== 'true') {
      tabs.forEach((tab, position) => {
        const selected = position === index
        tab.setAttribute('aria-selected', String(selected))
        tab.tabIndex = selected ? 0 : -1
        panels[position].hidden = !selected
      })
      content.scrollTop = 0
      syncScrollMode()
    }
    if (focus) tabs[index].focus()
  }
  tabs.forEach((tab, index) => tab.addEventListener('click', () => selectTab(index)))
  tablist.addEventListener('keydown', event => {
    const index = tabs.indexOf(event.target)
    if (index < 0 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
    let next
    switch (event.key) {
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break
      case 'ArrowRight': next = (index + 1) % tabs.length; break
      case 'Home': next = 0; break
      case 'End': next = tabs.length - 1; break
      default: return
    }
    event.preventDefault()
    selectTab(next, true)
  })
  tablist.hidden = false

  const syncExtractCli = () => {
    const cli = $('extract').value === 'cli'
    document.querySelectorAll('.extract-cli').forEach(row => { row.hidden = !cli })
    syncScrollMode()
  }
  let cleanSnapshot = ''
  const snapshot = () => JSON.stringify({
    mode: $('mode').value,
    searchProfile: $('searchProfile').value,
    searchBudgetMs: $('searchBudgetMs').value,
    engineTimeoutMs: $('engineTimeoutMs').value,
    qualityGate: $('qualityGate').checked,
    safeSearch: $('safeSearch').value,
    fallback: $('fallback').value,
    zhPool: $('zhPool').value,
    enPool: $('enPool').value,
    customPools: $('customPools').value,
    bingMarket: $('bingMarket').value,
    keylessFirst: $('keylessFirst').checked,
    engineRotation: $('engineRotation').checked,
    maxResults: $('maxResults').value,
    cacheMinutes: $('cacheMinutes').value,
    cache: $('cache').checked,
    extract: $('extract').value,
    extractCommand: $('extractCommand').value,
    extractArgs: $('extractArgs').value,
    githubPrefix: $('githubPrefix').value,
    deepseekMinScore: $('deepseekMinScore').value,
    blockedDomains: $('blockedDomains').value,
    multiMaxEngines: $('multiMaxEngines').value,
    multiMinSources: $('multiMinSources').value,
    multiMaxResults: $('multiMaxResults').value,
    fallbackOn: [...$('fallbackOn').querySelectorAll('input:checked')].map(x => x.value),
    engines: [...$('engines').querySelectorAll('input:checked')].map(x => x.value),
    searxngUrl: $('searxngUrl').value,
    degoogInstances: $('degoogInstances').value,
    tavilyBaseUrl: $('tavilyBaseUrl').value,
    perplexityBaseUrl: $('perplexityBaseUrl').value,
    perplexityModel: $('perplexityModel').value,
    deepseekBaseUrl: $('deepseekBaseUrl').value,
    zhipuSearchEngine: $('zhipuSearchEngine').value,
    metasoScope: $('metasoScope').value,
    yuanbaoMode: $('yuanbaoMode').value,
    yuanbaoSite: $('yuanbaoSite').value,
    deepseekSnippetMax: $('deepseekSnippetMax').value,
    deepseekSnippetBudget: $('deepseekSnippetBudget').value,
    googleCseId: $('googleCseId').value,
    yandexFolderId: $('yandexFolderId').value,
    yandexSearchType: $('yandexSearchType').value,
    openaiModel: $('openaiModel').value,
    openaiBaseUrl: $('openaiBaseUrl').value,
    geminiModel: $('geminiModel').value,
    geminiBaseUrl: $('geminiBaseUrl').value,
    claudeModel: $('claudeModel').value,
    claudeBaseUrl: $('claudeBaseUrl').value,
    parallelFetch: $('parallelFetch').value,
    fetchProTier: $('fetchProTier').value,
    fetchCacheTtl: $('fetchCacheTtl').value,
    extraTools: $('extraTools').checked,
    toolbox: $('toolbox').checked,
    disabledTools: [...$('tools').querySelectorAll('input:not(:checked)')].map(x => x.value),
  })
  const refreshDirty = () => {
    const dirty = Boolean(cleanSnapshot) && snapshot() !== cleanSnapshot
    $('dirty').hidden = !dirty
    $('discard').hidden = !dirty
    $('save').classList.toggle('has-changes', dirty)
  }
  const refreshEnabledCount = () => {
    const enabled = $('engines').querySelectorAll('input:checked').length
    count('enabledCount', '已启用 ' + enabled + '/' + ids.length)
  }
  const refreshFetchOrder = () => {
    const order = ['直连']
    const tier = $('fetchProTier').value
    if (tier === 'beforeParallel') order.push('腾讯元宝 FetchPro')
    if (['keyless', 'keyed'].includes($('parallelFetch').value)) order.push('Parallel')
    if (tier === 'afterParallel') order.push('腾讯元宝 FetchPro')
    $('fetchOrder').textContent = order.join(' → ')
  }
  try {
    await magpie.ready
    const o = { ...defaults, ...(await magpie.options.get() || {}) }
    for (const id of ids) if (![...$('mode').options].some(option => option.value === id)) $('mode').add(new Option(id, id))
    $('engines').innerHTML = ids.map(id=>`<label data-filter-text="${id}"><input type="checkbox" value="${id}">${id}</label>`).join('')
    if ($('scholar')) $('scholar').innerHTML = scholar.map(id=>`<code data-filter-text="${id}">magpie-free-search-port:${id}</code>`).join('')
    $('keyed').innerHTML = keyed.map(id=>`<code data-filter-text="${id}">magpie-free-search-port:${id}</code>`).join('')
    $('fallbackOn').innerHTML = failureClasses.map(([id,label])=>`<label><input type="checkbox" value="${id}"><span>${label}</span></label>`).join('')
    $('tools').innerHTML = tools.map(([id,label,hint])=>`<label><input type="checkbox" value="${id}"><span><strong>${label}</strong><small class="hint">${hint}</small></span></label>`).join('')
    const setupFilter = (inputId, clearId, countId, emptyId, boxId) => {
      const input = $(inputId), clear = $(clearId), countEl = $(countId), empty = $(emptyId), box = $(boxId)
      if (!input || !clear || !countEl || !empty || !box) return
      const items = [...box.querySelectorAll('[data-filter-text]')]
      const apply = () => {
        const query = input.value.trim().toLowerCase()
        let shown = 0
        for (const item of items) {
          const match = !query || String(item.dataset.filterText || '').toLowerCase().includes(query)
          item.hidden = !match
          if (match) shown++
        }
        clear.hidden = !query
        countEl.textContent = query ? `显示 ${shown}/${items.length}` : ''
        empty.hidden = !query || shown > 0
        syncScrollMode()
      }
      input.addEventListener('input', apply)
      input.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        input.value = ''
        apply()
        input.focus()
      })
      clear.addEventListener('click', () => {
        input.value = ''
        apply()
        input.focus()
      })
      apply()
    }
    setupFilter('engineFilter', 'engineFilterClear', 'engineFilterCount', 'engineFilterEmpty', 'engines')
    setupFilter('scholarFilter', 'scholarFilterClear', 'scholarFilterCount', 'scholarFilterEmpty', 'scholar')
    setupFilter('keyedFilter', 'keyedFilterClear', 'keyedFilterCount', 'keyedFilterEmpty', 'keyed')
    const render = value => {
      for (const id of ['mode','searchProfile','safeSearch','cacheMinutes','maxResults','searchBudgetMs','engineTimeoutMs','bingMarket','multiMaxEngines','multiMinSources','multiMaxResults','deepseekSnippetMax','deepseekSnippetBudget','deepseekMinScore','searxngUrl','tavilyBaseUrl','perplexityBaseUrl','perplexityModel','deepseekBaseUrl','zhipuSearchEngine','metasoScope','yuanbaoMode','yuanbaoSite','githubPrefix','googleCseId','yandexFolderId','yandexSearchType','openaiModel','openaiBaseUrl','geminiModel','geminiBaseUrl','claudeModel','claudeBaseUrl','parallelFetch','fetchProTier']) $(id).value = value[id] ?? ''
      if (!['off','fast','balanced','deep'].includes($('searchProfile').value)) $('searchProfile').value = 'off'
      $('fetchCacheTtl').value = value.fetchCacheTtl ?? defaults.fetchCacheTtl
      const list = id => Array.isArray(value[id]) ? value[id] : defaults[id]
      for (const id of ['zhPool','enPool','fallback','blockedDomains','degoogInstances']) $(id).value = list(id).join(', ')
      $('customPools').value = list('customPools')
        .filter(pool => typeof pool?.rule === 'string' && (!pool.matchType || pool.matchType === 'keyword') && Array.isArray(pool.engines))
        .map(pool => pool.rule.replace(/\r?\n/g, ', ') + ' => ' + pool.engines.join(', ')).join('\n')
      $('cache').checked = value.cache !== false
      $('extract').value = ['off','simple','cli'].includes(value.extract) ? value.extract : 'off'
      $('extractCommand').value = typeof value.extractCommand === 'string' ? value.extractCommand : ''
      $('extractArgs').value = Array.isArray(value.extractArgs) ? value.extractArgs.join('\n') : (typeof value.extractArgs === 'string' ? value.extractArgs : '')
      syncExtractCli()
      $('qualityGate').checked = value.qualityGate === 'on' || value.qualityGate === true
      $('keylessFirst').checked = value.keylessFirst !== false
      $('engineRotation').checked = value.engineRotation === true
      $('extraTools').checked = value.extraTools === true
      $('toolbox').checked = value.toolbox === true
      refreshFetchOrder()
      $('engines').querySelectorAll('input').forEach(el => el.checked = (Array.isArray(value.enabled) ? value.enabled : defaults.enabled).includes(el.value))
      refreshEnabledCount()
      $('fallbackOn').querySelectorAll('input').forEach(el => el.checked = (Array.isArray(value.fallbackOn) ? value.fallbackOn : defaults.fallbackOn).includes(el.value))
      const disabled = new Set(Array.isArray(value.disabledTools) ? value.disabledTools : defaults.disabledTools)
      $('tools').querySelectorAll('input').forEach(el => el.checked = !disabled.has(el.value))
    }
    render(o)
    syncScrollMode()
    document.querySelectorAll('details').forEach(item => item.addEventListener('toggle', syncScrollMode))
    window.addEventListener('resize', syncScrollMode, { passive: true })
    cleanSnapshot = snapshot()
    status('loadStatus', '')
    $('save').disabled = false
    $('reset').disabled = false
    content.addEventListener('input', event => {
      if (event.target.type === 'search') return
      if ($('engines').contains(event.target)) refreshEnabledCount()
      if (!$('save').disabled) saveStatus('')
      refreshDirty()
    })
    $('extract').addEventListener('change', syncExtractCli)
    $('fetchProTier').addEventListener('change', refreshFetchOrder)
    $('parallelFetch').addEventListener('change', refreshFetchOrder)
    $('discard').onclick = () => {
      render(o)
      cleanSnapshot = snapshot()
      $('save').focus()
      refreshDirty()
      saveStatus('已恢复上次保存的设置。')
    }
    $('reset').onclick = () => {
      if ($('save').disabled) return
      render(defaults)
      refreshDirty()
      saveStatus('已恢复表单默认值；点击「保存设置」后才会写入 Magpie。')
    }
    $('save').onclick = async () => {
      if ($('save').disabled) return
      $('save').disabled = true
      $('reset').disabled = true
      $('discard').disabled = true
      $('save').setAttribute('aria-busy', 'true')
      saveStatus('正在保存…')
      try {
        const next = { ...o }
        for (const id of ['mode','searchProfile','safeSearch','bingMarket','searxngUrl','tavilyBaseUrl','perplexityBaseUrl','perplexityModel','deepseekBaseUrl','zhipuSearchEngine','metasoScope','yuanbaoSite','githubPrefix','googleCseId','yandexFolderId','yandexSearchType','openaiModel','openaiBaseUrl','geminiModel','geminiBaseUrl','claudeModel','claudeBaseUrl','parallelFetch','fetchProTier']) next[id] = $(id).value.trim()
        const cacheMinutesValue = $('cacheMinutes').value.trim()
        next.cacheMinutes = cacheMinutesValue === '' ? '' : Number(cacheMinutesValue)
        next.fetchCacheTtl = Number($('fetchCacheTtl').value)
        if (!Number.isInteger(next.fetchCacheTtl) || next.fetchCacheTtl < 0 || next.fetchCacheTtl > 5) throw new Error('正文复用时长必须是 0–5 分钟的整数')
        for (const id of ['maxResults','searchBudgetMs','engineTimeoutMs','multiMaxEngines','multiMinSources','multiMaxResults','deepseekSnippetMax','deepseekSnippetBudget','deepseekMinScore']) next[id] = Number($(id).value)
        next.yuanbaoMode = Number($('yuanbaoMode').value)
        for (const id of ['zhPool','enPool','fallback','blockedDomains','degoogInstances']) next[id] = split($(id).value)
        const poolRows = $('customPools').value.split(/\r?\n/).map(row => row.trim()).filter(Boolean)
        if (poolRows.length > 20) throw new Error('最多可设置 20 条自定义来源规则')
        next.customPools = poolRows.map((row, index) => {
          const [rule, engineList, extra] = row.split('=>').map(part => part.trim())
          const engines = [...new Set(split(engineList ?? ''))]
          if (!rule || rule.length > 2000 || !/[^,，;；\s]/.test(rule) || extra !== undefined || !engines.length || engines.some(id => !ids.includes(id))) {
            throw new Error('自定义来源规则第 ' + (index + 1) + ' 行须填写「关键词 => 聚合来源 ID」，多个关键词和来源用逗号分隔')
          }
          return { matchType: 'keyword', rule, engines }
        })
        next.cache = $('cache').checked
        const extractValue = $('extract').value
        next.extract = ['off','simple','cli'].includes(extractValue) ? extractValue : 'off'
        next.extractCommand = $('extractCommand').value.trim()
        next.extractArgs = $('extractArgs').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean)
        next.qualityGate = $('qualityGate').checked ? 'on' : 'off'
        next.keylessFirst = $('keylessFirst').checked
        next.engineRotation = $('engineRotation').checked
        next.extraTools = $('extraTools').checked
        next.toolbox = $('toolbox').checked
        const selectedEngines = [...$('engines').querySelectorAll('input:checked')].map(x=>x.value)
        if (!selectedEngines.length) throw new Error('请至少启用一个聚合来源')
        next.enabled = preserveUnlisted(selectedEngines, o.enabled, ids)
        const selectedFailures = [...$('fallbackOn').querySelectorAll('input:checked')].map(x=>x.value)
        next.fallbackOn = preserveUnlisted(selectedFailures, o.fallbackOn, defaults.fallbackOn)
        const disabledTools = [...$('tools').querySelectorAll('input:not(:checked)')].map(x=>x.value)
        next.disabledTools = preserveUnlisted(disabledTools, o.disabledTools, tools.map(([id]) => id))
        if ((next.cacheMinutes !== '' && (!Number.isFinite(next.cacheMinutes) || next.cacheMinutes < 0 || next.cacheMinutes > 60)) || next.maxResults < 1 || next.maxResults > 20 || next.deepseekMinScore < 0 || next.deepseekMinScore > 3) throw new Error('缓存时间、结果数量或质量分超出允许范围')
        if (!Number.isFinite(next.searchBudgetMs) || next.searchBudgetMs < 0 || next.searchBudgetMs > 120000) throw new Error('搜索总预算必须在 0–120000 毫秒之间')
        if (!Number.isFinite(next.engineTimeoutMs) || next.engineTimeoutMs < 0 || next.engineTimeoutMs > 60000) throw new Error('单引擎超时必须在 0–60000 毫秒之间')
        if (/[\u0000-\u001f]/.test(next.extractCommand)) throw new Error('抽取命令不能包含控制字符')
        if (next.extractArgs.length > 50 || next.extractArgs.some(arg => arg.length > 1000 || /[\u0000-\u001f]/.test(arg))) throw new Error('抽取命令参数最多 50 个、单个不超过 1000 字符，且不能包含控制字符')
        if (next.multiMaxEngines < 0 || next.multiMaxEngines > 20 || next.multiMinSources < 0 || next.multiMinSources > 10 || next.multiMaxResults < 1 || next.multiMaxResults > 100) throw new Error('Multi 并发参数超出允许范围')
        if (next.deepseekSnippetMax < 0 || next.deepseekSnippetMax > 10000 || next.deepseekSnippetBudget < 0 || next.deepseekSnippetBudget > 100000) throw new Error('DeepSeek 摘要上限或预算超出允许范围')
        if (next.bingMarket && !/^[a-z]{2}-[A-Z]{2}$/.test(next.bingMarket)) throw new Error('Bing 市场应留空或使用 zh-CN / en-US 这类格式')
        if (next.searxngUrl && !/^https?:\/\//i.test(next.searxngUrl)) throw new Error('SearXNG 地址必须以 http:// 或 https:// 开头')
        if (next.enabled.includes('searxng') && !next.searxngUrl) throw new Error('启用 SearXNG 时请填写实例地址')
        if (next.degoogInstances.some(item => !/^https?:\/\//i.test(item))) throw new Error('Degoog 实例地址必须以 http:// 或 https:// 开头，多个用逗号分隔')
        if (next.enabled.includes('degoog') && !next.degoogInstances.length) throw new Error('启用 Degoog 时请至少填写一个自建实例地址')
        for (const [label, key] of [['OpenAI', 'openaiBaseUrl'], ['Gemini', 'geminiBaseUrl'], ['Claude', 'claudeBaseUrl']]) {
          if (!next[key]) continue
          let endpoint
          try { endpoint = new URL(next[key]) } catch { throw new Error(`${label} 端点格式无效`) }
          if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error(`${label} 端点必须是无凭据的 http(s) 地址`)
        }
        if (next.tavilyBaseUrl) {
          let endpoint
          try { endpoint = new URL(next.tavilyBaseUrl) } catch { throw new Error('Tavily 端点格式无效') }
          if (!['http:','https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error('Tavily 端点必须是无凭据的 http(s) 地址')
        }
        if (next.perplexityBaseUrl) {
          let endpoint
          try { endpoint = new URL(next.perplexityBaseUrl) } catch { throw new Error('Perplexity 端点格式无效') }
          if (!['http:','https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error('Perplexity 端点必须是无凭据的 http(s) 地址')
        }
        if (next.deepseekBaseUrl) {
          let endpoint
          try { endpoint = new URL(next.deepseekBaseUrl) } catch { throw new Error('DeepSeek 端点格式无效') }
          if (!['http:','https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error('DeepSeek 端点必须是无凭据的 http(s) 地址')
        }
        if (next.githubPrefix) {
          let prefix
          try { prefix = new URL(next.githubPrefix) } catch { throw new Error('GitHub 前缀代理格式无效') }
          if (prefix.protocol !== 'https:' || prefix.username || prefix.password || prefix.search || prefix.hash || !prefix.hostname) throw new Error('GitHub 前缀代理只支持无凭据、无查询参数的 https 地址，例如 https://gh-proxy.org/')
          if (prefix.hostname === 'localhost' || prefix.hostname.endsWith('.localhost') || prefix.hostname.endsWith('.local') || prefix.hostname.endsWith('.internal') || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(prefix.hostname) || prefix.hostname === '[::1]' || prefix.hostname === '[::]') throw new Error('GitHub 前缀代理必须使用公网 https 地址')
          next.githubPrefix = `${prefix.origin}${prefix.pathname.endsWith('/') ? prefix.pathname : `${prefix.pathname}/`}`
        }
        const savedSnapshot = snapshot()
        await magpie.options.set(next)
        Object.assign(o, next)
        cleanSnapshot = savedSnapshot
        refreshDirty()
        saveStatus('已保存。请在插件列表中关闭并重新开启「免费搜索」，使新设置生效。', 'success')
      } catch (error) { saveStatus('保存失败：' + (error?.message || String(error)), 'error') }
      finally {
        $('save').disabled = false
        $('reset').disabled = false
        $('discard').disabled = false
        $('save').removeAttribute('aria-busy')
        syncScrollMode()
      }
    }
  } catch (error) {
    status('loadStatus', '无法加载 Magpie 设置桥接：' + (error?.message || String(error)), 'error')
    for (const id of ['engines', 'fallbackOn', 'tools', 'keyed', 'scholar']) {
      const el = $(id)
      if (el && !el.childElementCount) el.innerHTML = '<span class="hint">设置桥接不可用，无法加载此区域。</span>'
    }
  }
})()
