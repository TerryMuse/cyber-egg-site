'use strict';

/**
 * 初始蛋库数据：在首次启动时写入本地数据文件。
 * 字段含义参考 schema.sql：vendor/title/description/category/grade/score/
 * claim_url/claim_method/source/claim_deadline/validity_after_claim/status
 */
const EGGS = [
  {
    vendor: 'Altare', title: '新加坡永久免费容器 · 1.25核/4G/15G',
    description: '永久免费容器，不休眠；每日签到攒 bolts 可兑换更高配置，适合跑监控与定时任务。注册后需完成设备验证。',
    category: '服务器', grade: '金蛋', score: 92,
    claim_url: 'https://altare.global',
    claim_method: '入口 altare.global 注册账号 → 创建 Always Free 容器（新加坡）→ 面板拿 SSH 连接。门槛：需移动设备验证；每日签到攒 bolts 换配置，禁自动化刷奖励。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '长期', status: 'active'
  },
  {
    vendor: 'InstaBox', title: '旧金山 4核/8G 云实例',
    description: 'Google 账号登录即可领取 4核/8G 实例，支持 SSH 与 Docker，适合转码、编译与爬虫；闲置 30 分钟自动暂停。',
    category: '服务器', grade: '金蛋', score: 90,
    claim_url: 'https://instabox.io',
    claim_method: '入口 instabox.io 用 Google 登录 → 创建实例 → 控制台拿 SSH 连接。门槛：2026-12-23 起新免费账号须绑卡验证（不扣费），此前注册的老账号免绑；闲置30分钟暂停，重新唤醒即可。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '长期(闲置暂停)', status: 'active'
  },
  {
    vendor: '阿里云百炼', title: '129个模型各100万 Token',
    description: '129 个模型各赠 100 万 Token，合计约 1.29 亿；开通后建议开启「免费额度用完即停」避免超额计费。',
    category: 'API额度', grade: '金蛋', score: 95,
    claim_url: 'https://bailian.console.aliyun.com/cn-beijing/costing-balance/free-quota',
    claim_method: '入口 bailian.console.aliyun.com 登录阿里云账号 → 免费额度页查看129个模型额度 → API Key 管理建 Key 调用（OpenAI兼容）。门槛：阿里云账号实名；建议开「免费额度用完即停」。',
    source: '站长精选', claim_deadline: '2027-03-20', validity_after_claim: '至2027-03-20', status: 'active'
  },
  {
    vendor: '魔搭 ModelScope', title: 'AMD Notebook 100小时 + 150分',
    description: 'AMD 开发者计划：Notebook 100 小时 + 150 积分，1 分兑 1 小时 48G 显存算力；推理 API 每日登录领 200 魔粒。',
    category: 'GPU', grade: '金蛋', score: 88,
    claim_url: 'https://modelscope.cn',
    claim_method: '入口 modelscope.cn 注册 → AMD开发者计划活动页领 Notebook 100小时 → 完善资料+订阅领150分，积分兑换算力。门槛：绑定邮箱；投稿积分需原创实践。',
    source: '站长精选', claim_deadline: '2026-12-31', validity_after_claim: '积分不过期·兑券30天·魔粒1天', status: 'active'
  },
  {
    vendor: 'GitHub', title: 'Codespaces 120核小时/月 + Pages',
    description: '免费账号含 Codespaces 每月 120 核小时 + 15GB 存储，GitHub Pages 静态托管可用，无需绑卡。',
    category: '代码', grade: '金蛋', score: 86,
    claim_url: 'https://github.com',
    claim_method: '入口 github.com 注册免费账号 → Codespaces 每月120核小时自动到账，Pages 在仓库 Settings 开启。门槛：无绑卡；新号注意别触发风控。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '每月重置', status: 'active'
  },
  {
    vendor: 'OpenRouter', title: '免费模型每天50次',
    description: '13 个 :free 免费模型共用每天 50 次调用额度，OpenAI 兼容接口，无需绑卡。',
    category: 'API额度', grade: '银蛋', score: 78,
    claim_url: 'https://openrouter.ai',
    claim_method: '入口 openrouter.ai 用 Google 登录 → Keys 页创建 API Key → 调用带 :free 后缀的模型。门槛：无绑卡，免费模型共用每天50次。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '每日50次', status: 'active'
  },
  {
    vendor: 'AMD Token工场', title: '16个模型免费 API',
    description: '16 个模型免费调用，额度每日零点重置；2026-12-21 起基础档限速 4 次/分钟，OpenAI 兼容接口。',
    category: 'API额度', grade: '银蛋', score: 74,
    claim_url: 'https://developer.amd.com.cn/radeon/tokenfactory',
    claim_method: '入口 developer.amd.com.cn/radeon/tokenfactory 登录（手机号/邮箱或 ModelScope 等第三方）→ 顶部 API 密钥直接复制 → 接口 developer.amd.com.cn/radeon/api/v1。门槛：无绑卡；每日额度零点重置。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '每日零点重置', status: 'active'
  },
  {
    vendor: 'Netlify', title: '静态站托管 Free',
    description: 'Free 套餐静态站点托管，直接上传即可部署，自定义域名可用，无需绑卡。',
    category: '托管', grade: '银蛋', score: 76,
    claim_url: 'https://app.netlify.com',
    claim_method: '入口 app.netlify.com 用 Google 注册 Free → 拖拽上传静态站文件夹部署。门槛：无绑卡。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '长期', status: 'active'
  },
  {
    vendor: 'Free-Hosting', title: 'PHP 8.2 + MySQL · 5G',
    description: '免费虚拟主机：5GB 空间、无限带宽、PHP 8.2 + MySQL，适合放展示站与小应用；长期不活跃可能暂停。',
    category: '托管', grade: '银蛋', score: 72,
    claim_url: 'https://dashboard.free-hosting.org',
    claim_method: '入口 dashboard.free-hosting.org 注册 → 创建托管账号选免费子域名 → 文件管理器上传网站文件，MySQL 在面板创建。门槛：无绑卡；长期不活跃可能暂停。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '长期(需保持活跃)', status: 'active'
  },
  {
    vendor: 'GitLab', title: '免费代码仓库',
    description: '免费代码仓库托管；启用 GitLab Pages 需完成手机号验证。',
    category: '代码', grade: '银蛋', score: 62,
    claim_url: 'https://gitlab.com',
    claim_method: '入口 gitlab.com 用 Google 注册 → 建仓库即可用。门槛：无绑卡；Pages/CI 需账号验证（手机验证可能不支持+86）。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '长期', status: 'active'
  },
  {
    vendor: 'TeleAgent', title: '国内 Windows 云电脑 4核/8G/130G',
    description: '天翼 AI 云电脑：4核/8G/约130G Windows 桌面，手机号登录领取，按每日积分运行。',
    category: '服务器', grade: '铜蛋', score: 45,
    claim_url: 'https://agent.teleai.com.cn/teleagent',
    claim_method: '入口 agent.teleai.com.cn/teleagent 手机号登录 → 领取云电脑 → 每日领积分续用。门槛：手机号；注意别用反代 API 等违规用法，有封号风险。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '未知待核', status: 'active'
  },
  {
    vendor: 'Render', title: '托管额度 750小时/月',
    description: 'Free 套餐每月 750 实例小时；注意部署前需绑卡验证，不想绑卡的慎领。',
    category: '托管', grade: '铜蛋', score: 50,
    claim_url: 'https://render.com',
    claim_method: '入口 render.com 用 Google 注册 Free/Hobby → 新建 Web Service 部署。门槛：部署需绑卡验证，不想绑卡慎领。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '每月750小时', status: 'active'
  },
  {
    vendor: '华为云成长中心', title: '做任务攒积分兑代金券',
    description: '开发者成长中心：签到、浏览、体验等任务攒积分，10 分兑 1 元代金券；需实名认证，任务 2026-12-25 下线、积分 2026-12-31 过期。',
    category: 'API额度', grade: '铜蛋', score: 48,
    claim_url: 'https://grow.developer.huaweicloud.com',
    claim_method: '入口 grow.developer.huaweicloud.com 手机号登录 → 先实名认证+同意开发者协议 → 做签到/浏览/体验任务攒积分 → 积分兑代金券。门槛：必须实名；任务2026-12-25下线、积分12-31过期。',
    source: '站长精选', claim_deadline: '2026-12-31', validity_after_claim: '积分至2026-12-31·兑换券30天', status: 'active'
  },
  {
    vendor: '英伟达 NIM', title: '百款模型免费 API',
    description: 'build.nvidia.com 提供上百款模型免费 API，OpenAI 兼容接口；创建 API Key 需手机号 OTP 验证。',
    category: 'API额度', grade: '铜蛋', score: 58,
    claim_url: 'https://build.nvidia.com',
    claim_method: '入口 build.nvidia.com 注册/登录 → Settings→API Keys 建 Key，接口 integrate.api.nvidia.com/v1。门槛：建 Key 需手机号 OTP 验证（+86可能收不到码）；无绑卡。',
    source: '站长精选', claim_deadline: null, validity_after_claim: '长期', status: 'active'
  },
  {
    vendor: 'AgentPhone', title: '注册送5美元 · 美国号码',
    description: '新账号注册送 5 美元额度免绑卡，可开通美国号码收短信、打电话，支持 REST API / MCP 接入；号码 3 美元/月，额度用完需续费保号。',
    category: '工具', grade: '金蛋', score: 93,
    claim_url: 'https://agentphone.ai',
    claim_method: '入口 agentphone.ai 按 Agent 注册流程提交邮箱 → 邮箱验证码验证 → 开通美国号码并保存只显示一次的 API Key。门槛：无绑卡送5美元；号码3美元/月，额度用完需续费保号。',
    source: 'jidan.si', claim_deadline: null, validity_after_claim: '号码3美元/月', status: 'active'
  },
  {
    vendor: 'Agnes AI', title: '文本/生图/生视频免费 API',
    description: '全模态免费 API：文本、生图、生视频均可调用，OpenAI 兼容接口；创建 Key 前需完成实名认证。',
    category: 'API额度', grade: '银蛋', score: 80,
    claim_url: 'https://platform.agnes-ai.cn',
    claim_method: '入口 platform.agnes-ai.cn 邮箱注册 → 完成实名认证 → Settings→API Keys 建 Key，接口 api.agnes-ai.cn/v1。门槛：建 Key 需实名；无绑卡。',
    source: 'freeegg.top', claim_deadline: null, validity_after_claim: '长期', status: 'active'
  },
  {
    vendor: '蚂蚁数科DTMaaS', title: '5000 Credits通调多模型',
    description: '注册送3000Credits，支付宝冬促再加2000；通调GLM/Kimi/MiniMax，含生图视频。',
    category: 'API额度', grade: '金蛋', score: 92,
    claim_url: 'https://maas.antdigital.com',
    claim_method: '入口 maas.antdigital.com 注册领3000 Credits，支付宝冬促活动再领2000。门槛：未知待核（以官方页为准）。',
    source: 'saibodan,jidan.si,freeegg.top', claim_deadline: null, validity_after_claim: '开通后1个月', status: 'active'
  },
  {
    vendor: '智谱ZCode', title: '第二批1亿GLM-5.4 Token',
    description: '第二批1亿GLM-5.4 Token，2026-12-20 00:00 应用内开抢，2026-12-21 09:00 前用完。',
    category: 'API额度', grade: '金蛋', score: 86,
    claim_url: 'https://open.bigmodel.cn',
    claim_method: '入口：智谱 ZCode 应用内活动页，2026-12-20 00:00 第二批开抢1亿 GLM Token，12-21 09:00前用完。门槛：需智谱账号，实名要求未知待核。',
    source: 'jidan.si', claim_deadline: '2026-12-20', validity_after_claim: '至2026-12-21 09:00', status: 'active'
  },
  {
    vendor: '超算互联网SCNet', title: '1亿+每日3000万Token',
    description: '新客送1亿Token，每日再领3000万，7天有效可叠加，2026-12-31截止。',
    category: 'API额度', grade: '金蛋', score: 90,
    claim_url: 'https://www.scnet.cn/ui/mall/client/download',
    claim_method: '入口 scnet.cn 手机号短信登录 → 每日领取3000万 Token（7天有效可叠加），接口 api.scnet.cn/api/llm/v1。门槛：手机号；活动至2026-12-31。',
    source: 'freeegg.top,jidan.si', claim_deadline: '2026-12-31', validity_after_claim: '7天可叠加', status: 'active'
  },
  {
    vendor: '七牛Conatus', title: '实名每日1亿Token',
    description: '实名认证后每日赠1亿Token，活动2026-12-31截止。',
    category: 'API额度', grade: '金蛋', score: 89,
    claim_url: 'https://www.qiniu.com/ai/free-models/conatus-2026',
    claim_method: '入口 qiniu.com/ai/free-models/conatus-2026 注册并实名 → 每日自动发放1亿 Token。门槛：必须实名；活动至2026-12-31。',
    source: '三站巡检', claim_deadline: '2026-12-31', validity_after_claim: '每日发放', status: 'active'
  },
  {
    vendor: '讯飞星辰MaaS', title: '新用户10亿Token',
    description: '新用户送10亿Token，自开通起31天有效。',
    category: 'API额度', grade: '金蛋', score: 91,
    claim_url: 'https://maas.xfyun.cn',
    claim_method: '入口 maas.xfyun.cn 注册讯飞账号 → 控制台领取新用户10亿 Token（31天有效）。门槛：实名要求未知待核。',
    source: 'freeegg.top', claim_deadline: null, validity_after_claim: '开通后31天', status: 'active'
  },
  {
    vendor: '玻尔Bohrium', title: '14000光子+46模型',
    description: '注册送4000光子，客户端首登再加10000；46款模型OpenAI兼容，90天有效。',
    category: 'API额度', grade: '银蛋', score: 78,
    claim_url: 'https://bohrium.com',
    claim_method: '入口 bohrium.com 注册领4000光子 → 下载客户端首登再领10000光子，90天有效。门槛：无绑卡。',
    source: 'jidan.si', claim_deadline: null, validity_after_claim: '开通后90天', status: 'active'
  },
  {
    vendor: '硅基流动', title: '16元代金券+免费模型',
    description: '实名领16元代金券，另有免费模型可用，2026-12-31截止。',
    category: 'API额度', grade: '银蛋', score: 72,
    claim_url: 'https://cloud.siliconflow.cn',
    claim_method: '入口 cloud.siliconflow.cn 注册并实名 → 领16元代金券，另有0元免费模型直接调用。门槛：代金券需实名，活动至2026-12-31。',
    source: 'freeegg.top', claim_deadline: '2026-12-31', validity_after_claim: '未知待核', status: 'active'
  },
  {
    vendor: '腾讯云TokenHub', title: '每模型100万Token',
    description: '每个模型各送100万Token，有效期1年，须2026-12-31前领取。',
    category: 'API额度', grade: '金蛋', score: 85,
    claim_url: 'https://cloud.tencent.com',
    claim_method: '入口 cloud.tencent.com 登录腾讯云 → TokenHub 活动页领取每模型100万 Token（1年有效）。门槛：需实名；须2026-12-31前领取。',
    source: 'freeegg.top', claim_deadline: '2026-12-31', validity_after_claim: '1年', status: 'active'
  },
  {
    vendor: 'Cloudflare Workers AI', title: '每天1万Neurons',
    description: '每天10000 Neurons免费额度，免绑卡，长期可用。',
    category: 'API额度', grade: '银蛋', score: 80,
    claim_url: 'https://dash.cloudflare.com/sign-up',
    claim_method: '入口 dash.cloudflare.com 注册 → AI→Workers AI→Use REST API 创建 Token 并记下 Account ID。门槛：无绑卡；每天10000 Neurons。',
    source: 'freeegg.top', claim_deadline: null, validity_after_claim: '每日重置', status: 'active'
  },
  {
    vendor: 'Deepgram', title: '200美元语音额度',
    description: '注册送200美元额度，可用于语音转录与 TTS，免绑卡。',
    category: 'API额度', grade: '银蛋', score: 82,
    claim_url: 'https://console.deepgram.com',
    claim_method: '入口 console.deepgram.com 用 Google/GitHub/邮箱注册 → $200额度自动到账 → Settings→API Keys 建 Key。门槛：无绑卡。',
    source: '三站巡检', claim_deadline: null, validity_after_claim: '未知待核', status: 'active'
  },
  {
    vendor: '白鹿AI', title: '8000 Credits+3.1亿Token',
    description: '注册送8000Credits及3.1亿Token，支持生图/视频/音乐。',
    category: 'API额度', grade: '金蛋', score: 87,
    claim_url: 'https://bailucode.com',
    claim_method: '入口 bailucode.com 注册领8000 Credits+3.1亿 Token。门槛：未知待核（以官方页为准）。',
    source: 'freeegg.top', claim_deadline: null, validity_after_claim: '未知待核', status: 'active'
  },
  {
    vendor: '腾讯云OpenClaw', title: '2核4G免费30天',
    description: '2核4G服务器免费30天+1000积分，需实名，每日限100台。',
    category: '服务器', grade: '银蛋', score: 76,
    claim_url: 'https://cloud.tencent.com/act/pro/datamigration',
    claim_method: '入口 cloud.tencent.com/act/pro/datamigration 登录腾讯云 → 活动页领取2核4G服务器免费30天（每日限100台）。门槛：需实名；2026-12-24截止。',
    source: '三站巡检', claim_deadline: '2026-12-24', validity_after_claim: '30天', status: 'active'
  },
  {
    vendor: '腾讯云轻量', title: '2核2G 0元1个月',
    description: '2核2G轻量0元用1个月，需实名，每日0点刷库存，2026-12-31截止。',
    category: '服务器', grade: '银蛋', score: 70,
    claim_url: 'https://cloud.tencent.com/act/pro/lighthouseagent',
    claim_method: '入口 cloud.tencent.com/act/pro/lighthouseagent 登录腾讯云 → 每日0点刷库存抢2核2G轻量0元1个月。门槛：需实名；2026-12-31截止。',
    source: '三站巡检', claim_deadline: '2026-12-31', validity_after_claim: '1个月', status: 'active'
  },
  {
    vendor: '移动云MoMA/MobileClaw', title: '2500万起最高1亿Token',
    description: '实名领2500万起、最高1亿Token，2026-12-31截止。',
    category: 'API额度', grade: '金蛋', score: 84,
    claim_url: 'https://ecloud.10086.cn',
    claim_method: '入口 ecloud.10086.cn 注册移动云并实名 → 活动页领2500万起最高1亿 Token。门槛：需实名；2026-12-31截止。',
    source: 'freeegg.top', claim_deadline: '2026-12-31', validity_after_claim: '未知待核', status: 'active'
  },
  {
    vendor: 'Google Vids', title: '25条免费AI视频',
    description: '免费生成25条AI视频，额度有效期至2027-01-31。',
    category: '工具', grade: '铜蛋', score: 58,
    claim_url: 'https://workspace.google.com/products/vids/',
    claim_method: '入口 workspace.google.com/products/vids 用 Google 账号登录 → 免费生成AI视频（25条，至2027-01-31）。门槛：Google账号。',
    source: 'jidan.si', claim_deadline: '2027-01-31', validity_after_claim: '至2027-01-31', status: 'active'
  },
  {
    vendor: 'TinyFish Search', title: '搜索500次/时 + 抓取1000/天',
    description: 'Search 每小时500次、Fetch 每天1000个URL，注册免绑卡，长期免费。',
    category: '工具', grade: '银蛋', score: 74,
    claim_url: null,
    claim_method: '入口未知待核：注册后在控制台创建 API Key 调用搜索/抓取接口。门槛：未知待核。',
    source: 'saibodan', claim_deadline: null, validity_after_claim: '每日/每小时重置', status: 'active'
  },
  {
    vendor: 'DeepAI Code', title: '10款模型不限量',
    description: '10款代码模型不限量，每日另送250 Theos，免绑卡。',
    category: '代码', grade: '银蛋', score: 79,
    claim_url: null,
    claim_method: '入口未知待核：注册后使用代码模型接口。门槛：未知待核。',
    source: 'saibodan', claim_deadline: null, validity_after_claim: '每日250', status: 'active'
  },
  {
    vendor: 'Runcomputer', title: 'DeepSeek V4.1 Flash 免费API',
    description: '邮箱注册即可建 Key，DeepSeek V4.1 Flash 免费调用。',
    category: 'API额度', grade: '银蛋', score: 75,
    claim_url: null,
    claim_method: '入口未知待核：邮箱注册后建 Key 调用 DeepSeek V4.1 Flash 免费API。门槛：未知待核。',
    source: 'jidan.si', claim_deadline: null, validity_after_claim: '长期', status: 'active'
  },
  {
    vendor: 'LG K-EXAONE', title: '2.5 API免费 1M上下文',
    description: 'K-EXAONE 2.5 API 免费，1M 上下文，仅限非商用。',
    category: 'API额度', grade: '银蛋', score: 71,
    claim_url: null,
    claim_method: '入口未知待核：K-EXAONE 2.5 API 免费开放（1M上下文，仅限非商用），具体申请页待核。门槛：非商用。',
    source: 'freeegg.top', claim_deadline: null, validity_after_claim: '长期', status: 'active'
  },
  {
    vendor: '千问办公', title: '98元月会员+2000积分',
    description: '免费领98元月会员含2000积分，需下载客户端登录，2026-12-31截止。',
    category: '工具', grade: '铜蛋', score: 60,
    claim_url: null,
    claim_method: '入口：下载千问办公客户端登录 → 领98元月会员+2000积分。门槛：手机号登录；2026-12-31截止。',
    source: 'saibodan', claim_deadline: '2026-12-31', validity_after_claim: '1个月会员', status: 'active'
  },
  {
    vendor: 'Inception Mercury', title: '新号1亿Token',
    description: '新注册已关闭，已有账号可登录，API 2026-12-28 停服。',
    category: 'API额度', grade: '银蛋', score: 70,
    claim_url: 'https://platform.inceptionlabs.ai',
    claim_method: '已失效：新注册已关闭，仅已有账号可登录，API 2026-12-28 停服。',
    source: '实测核实', claim_deadline: null, validity_after_claim: '至2026-12-28', status: 'expired'
  },
  {
    vendor: '书生·端砚', title: '免费额度',
    description: '2026-12-19 已下架，疑似活动结束。',
    category: 'API额度', grade: '铜蛋', score: 40,
    claim_url: null,
    claim_method: '已失效：2026-12-19已下架，疑似活动结束。',
    source: '三站巡检', claim_deadline: '2026-12-19', validity_after_claim: '已失效', status: 'expired'
  }
];

module.exports = { EGGS };
