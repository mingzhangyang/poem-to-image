# InkPoem 编辑器导航与功能面板重构方案

> 状态：P1–P3 已合并；P4 验收与修复进行中
>
> 日期：2026-11-29
>
> 基线：main @ [faf3bd83](https://github.com/mingzhangyang/poem-to-image/tree/faf3bd83fea887ff8e47e49aca50217e4bfe87cc)
>
> 范围：编辑器信息架构、桌面导航轨、移动端导航、功能面板及作品库入口。独立作品库自身的布局由 [PR #60](https://github.com/mingzhangyang/poem-to-image/pull/60) 处理，本提案不重复修改该页面。

## 1. 背景与设计目标

现有编辑器的六个一级面板为模板主题、画布尺寸、内容、排版、背景、装饰与元素。模板和背景在用户意图上重叠：尤其是插画、水墨、纸笺模板，其主要视觉识别来自背景。内容面板内的诗文编辑器又包含独立区块样式，导致排版入口分散。装饰面板同时承担边框、印章及独立对象管理。已有独立的作品库路由，但从编辑器进入作品管理仍不够直接。

目标：

- 以用户创作意图，而非状态模块，划分一级导航；由六个创作分类减至五个。
- 风格以背景为核心；内置背景与自定义背景并列，完整个人模板仅作为次级功能。
- 统一桌面和移动端的分类与组件，缩短常用操作路径。
- 让独立作品库和公开图库成为清晰的应用级入口。
- 保持现有清雅的品牌视觉、编辑器预览与导出一致性、数据兼容和异步安全。不重写渲染器、存储或后端。

## 2. 最终信息架构：5 + 3

| 层级 | 中文 / English | Lucide 图标 | 职责 |
| --- | --- | --- | --- |
| 创作 | 内容 / Content | FileText | 标题、作者、正文、附注（可填写出处或注释） |
| 创作 | 风格 / Style | Palette | 内置背景、自定义背景、共享背景调整；个人模板为次级入口 |
| 创作 | 排版 / Typography | Type | 全局与独立诗文区块样式 |
| 创作 | 画布 / Canvas | Frame | 尺寸、比例、边框 |
| 创作 | 元素 / Elements | Shapes | 印章、落款、独立文本、图片及装饰素材 |
| 应用 | 我的作品 / My Works | FolderOpen | 进入 /library，管理个人已发布及本机分享作品 |
| 应用 | 公开图库 / Gallery | Images | 进入 /gallery，浏览公开作品 |
| 应用 | 设置 / Settings | Settings | 语言、账户、积分、隐私及关于 |

导出 / Export（Download）是作品操作，而不是桌面创作面板：保留画布区域的现有导出入口。移动端仍固定显示导出。

中文统一使用“模板”，而非混用“模版”“模板主题”。桌面短标签为“内容 / 风格 / 排版 / 画布 / 元素 / 作品 / 图库 / 设置”，完整标题及无障碍名称使用完整语义。其他七种语言按当地术语翻译，不硬编码中文或英文宽度。

## 3. 桌面端

保留导航轨 + 属性面板 + 画布预览的三栏结构。

```text
┌──────────┬──────────────────────────┬──────────────────────────┐
│ InkPoem  │ 风格                      │ 撤销 / 重做       导出  │
│          │ [内置背景] [自定义背景]         │                          │
│ 内容     │                          │                          │
│ 风格 ●   │ 搜索 / 分类               │      ┌────────────┐      │
│ 排版     │ ┌──────┐ ┌──────┐         │      │            │      │
│ 画布     │ │ 背景 │ │ 背景 │         │      │  作品预览  │      │
│ 元素     │ └──────┘ └──────┘         │      │            │      │
│          │ 浏览全部背景              │      └────────────┘      │
│          │ 我的模板 / 保存为模板     │                          │
│ ──────── │                          │         缩放 / 适配       │
│ 作品     │                          │                          │
│ 图库     │                          │                          │
│ 设置     │                          │                          │
└──────────┴──────────────────────────┴──────────────────────────┘
```

- 导航轨建议宽约 72px，图标 20px 左右，下方短标签约 11–12px；沿用现有主题色、圆角和选中态，未选中时保持低对比度装饰、足够的文字对比度。
- 上部品牌标识；中部五个创作工具；底部以留白和细分隔线分隔作品、图库、设置。短屏可滚动，确保所有入口可达。
- 属性面板沿用目前 320–360px 的响应式宽度及内部滚动。标题固定在适当位置；风格的两个标签页可随标题保持可见。
- 首次进入默认“内容”；以后恢复上次的创作面板和风格子标签。设置不作为持久化创作面板。
- 作品与图库是路由链接，不是编辑器 tab；沿用或增强现有键盘导航、可见焦点、tooltip、aria-controls / aria-labelledby。离开编辑器前确保已有草稿保存机制完成必要的保护，不能因为新增入口丢失编辑内容。
- 图示仅描述结构，不要求更换已有模板插画或重做画布顶栏。

## 4. 五个面板的具体设计

### 4.1 内容 / Content

只负责“写什么”。

```text
内容
  标题    [________________]
  作者    [________________]
  正文    [多行输入 / 自动填充]
  附注    [________________]
  [全屏诗文编辑]
```

保留现有标题、作者、正文、附注、自动填充及全屏编辑能力。排版面板提供独立区块样式及重置全部区块样式的入口；全屏诗文编辑器只编辑内容。不要改变输入法合成、换行或诗文内容语义。

### 4.2 风格 / Style

P2 修订原则：背景是素材，模板是样式集合。普通用户选择背景只需一次点击，不应改变其他创作面板的属性。

```text
风格   [内置背景 | 自定义背景]
  搜索 / 分类
  背景素材缩略图（点击即应用）
  浏览全部背景
  背景调整（共享）
  我的模板 / 保存当前样式为模板（次级入口）
```

- 内置背景（Presets）：复用现有内置模板定义、分类、搜索和缩略图基础设施，展示真实背景而非带示例诗文的预览；图库卡片不再为名称留出独立区域，保留可访问名称和选中状态。按资源身份去重，不复制全尺寸 WebP；非图片背景按实际配置评估并保留可复用能力。保留历史模板 ID 和资源路径兼容。
- 点击或键盘激活素材立即只应用背景，一次撤销即可恢复。不需要模板详情页、双应用按钮或第二个重复素材图库。浔阳秋月不再自动切换为 16:9；背景中的月、荻花、枫叶、渔舟仍是像素内容。
- 自定义背景（Custom）：保留纸张、纯色、渐变、透明、上传图片、AI 生成、供应商、余额和反馈。内置、上传、AI 图片共享填充、位置、亮度、模糊等现有调整控件（建议 BackgroundAdjustments）。
- 切换子标签只改变浏览入口，不改变作品；保留合理的搜索、过滤及表单状态。异步任务由现有 hook 持有，不因卸载丢失所有权。
- 我的模板（My Templates）及保存为模板（Save as Template）作为两个子标签之外的次级入口，不新增一级子标签。保留个人完整模板的保存、应用、重命名、删除、同步反馈及既有可复用配置限制；明确完整应用会改变多项样式，不暗示上传背景或 Logo 已云端保存。
- P2-A 即须保留个人模板的可达性，P2-C 再完成收纳和清理；不得在中间版本移除已有功能。
- 八语言同步短标签、完整标题和无障碍名称；桌面和移动共用组件。

### 4.3 排版 / Typography

统一“怎么呈现文字”。建议范围切换：

```text
排版
  [全局 | 标题 | 作者 | 正文 | 附注]
  字体 / 字重 / 字号
  文字颜色
  方向与对齐
  字距 / 行距 / 分栏
  位置与间距
  阴影 / 透明度
```

- 全局：基础字体、字号（px）、字重、颜色、对齐、横竖排、内边距、行距、字距、分栏、栏间距、全局文字阴影。
- 独立区块：使用现有 PoemLayerStyle 支持的相对字号（%）、继承或覆盖字重、行距、字距、对齐、透明度、区块间距及相对位置等；依照各区块现有能力条件显示。不要假设每个区块已有独立字体、颜色、阴影等字段。
- 保留已有竖排正文字符间距与列间距语义、标题/作者/附注的位置选项、全局字号与相对字号的继承规则。可显示有效字号作为辅助说明，但不得把相对比例偷偷转为全局绝对字号。
- 区块样式控件统一放在排版面板，编辑器不再展示重复的样式入口。移动端窄屏下范围切换可横向滚动或换行，不隐藏任何区块。

### 4.4 画布 / Canvas

负责作品形制。

```text
画布
  常用比例    [1:1] [3:4] [9:16] [16:9]
  更多预设
  自定义宽高  [1080] × [1440] px
  ───────────────────────
  边框       [开关]
  边框样式 / 颜色 / 宽度
```

复用 CanvasSizePanel 与 BorderControls。将原装饰面板的外框整体迁入画布，保留所有现有尺寸预设（包括历史 preset ID）、自定义尺寸边界、全部边框类型及参数。边框在底层仍属于已有 decorations 配置，不因为导航分类变化而迁移存储字段。内边距仍属于文字排版；画布尺寸与导出分辨率倍率是不同概念。

### 4.5 元素 / Elements

负责独立对象，不再承载画布边框。

```text
元素
  添加元素
  [文本框] [印章] [落款]
  [图片 / Logo] [装饰素材]
  素材库：现有分类 / 缩略图
  ───────────────────────
  已添加元素
    印章       >
    月亮       >
    自定义文本 >
    落款       >
  选中元素的属性
```

- 复用 AddElementActions、SealControls、OrnamentLibrary、CustomTextList、SignatureList、LogoList 等组件；“印章”对应现有单印章启用/编辑，不在此阶段引入多印章数据模型。
- 将添加、查找、已添加对象编辑分成清楚的区域。素材分类来自实际素材目录；不承诺未存在的素材。
- 选择画布对象时，桌面打开元素面板并定位已有对应控件；移动端避免自动弹出抽屉打断拖拽，提供明确的编辑对象入口。
- 保持专业印章编辑（构图、字体、字形微调、纹理与印泥、款式等）完整可达，保留现有元素位置、缩放、旋转和透明度等实际支持的编辑操作。
- 第一阶段可保留各类型列表，统一的跨类型图层顺序、显隐与拖拽排序仅作为后续增强，不能假装已有或改变现有渲染顺序。

## 5. 背景与个人模板的操作语义

| 操作 | 背景 | 排版 | 装饰 / 元素 | 诗文 | 画布尺寸 |
| --- | --- | --- | --- | --- | --- |
| 选择内置背景 | 应用 | 保留 | 保留 | 保留 | 保留 |
| 自定义 / 上传 / AI 背景 | 更新 | 保留 | 保留 | 保留 | 保留 |
| 手工调整背景 | 更新 | 保留 | 保留 | 保留 | 保留 |
| 主动应用个人完整模板 | 应用 | 按既有规则 | 按既有规则 | 保留 | 按既有规则 |

复用 editorCommands.ts 的选择性应用能力，显式排除 typography、decorations、poemStyle 及完整模板专属尺寸逻辑。禁止先完整应用再恢复其他属性。背景变更必须原子化，保留边框、印章、落款、上传 Logo、独立对象及画布比例，支持撤销、重做和草稿恢复。

内置背景选中态直接从实际背景资源或非图片配置派生；图片亮度等调整不改变素材身份。无法可靠识别来源时不标记选中。不新增背景来源持久化字段，不实现复杂完整模板匹配算法。个人模板不以历史 ID 宣称当前作品完整匹配。

切换语言不得重新应用旧内置模板或覆盖用户编辑；检查旧模板 ID、草稿恢复和语言同步路径，保留既有个人模板语义及用户对象保护。个人完整模板沿用现有元素保留策略，并明确其跨面板影响。

## 6. 移动端

固定五个底栏按钮，以下为待验证的布局。

```text
┌───────────────────────────────────────┐
│               画布预览                 │
│                                       │
├───────────────────────────────────────┤
│ 内容    风格    排版    导出    更多  │
└───────────────────────────────────────┘

更多（抽屉）
  创作工具    [画布]  [元素]
  作品与账户  [我的作品] [公开图库] [设置]
```

- 内容、风格、排版、导出为一级入口，画布和元素收纳于“更多”；不增加底部按钮数量。
- 风格及排版使用与桌面相同的面板组件、子标签和字段语义。保留适当的抽屉高度、独立滚动、安全区、焦点管理与关闭行为；按钮触控区域至少保持现有可用水平（建议 44px）。
- 进入更多菜单中的创作面板时保持正确选中态；作品和图库跳转路由，不模拟面板选择。
- 移动端排版优先于元素是本次产品设计判断，而非用户行为统计结论。P1 先以图示顺序制作可操作原型，与仅互换“排版”和“元素”的版本对照，其他入口、名称及任务保持一致。让手机用户独立完成“输入诗文、换背景、调正文字号、加印章、导出”，记录能否独立找到入口、首次点在哪里、是否需要提示。若用户反复在“加印章”时找不到元素，而能从“更多”找到排版，则优先将元素放回底栏。P1 记录观察结果和最终顺序；在验证前，图示为候选布局。

## 7. 工程实施计划

四个阶段顺序实施；P1 拆为 A/B，P2 拆为 A/B/C，各批独立 PR，顺序合并，避免堆叠依赖。P1–P3 已合并至 main，P4 验收和修复进行中。

| 阶段 | 内容 | 完成标准 |
| --- | --- | --- |
| P1 导航重构 | 更新 panelGroups、SidebarRail、Sidebar、导航类型与持久化；引入五个创作入口，风格使用最小组合面板；桌面短标签和应用入口；移动 dock / 更多 | 桌面和移动使用相同导航定义，旧入口功能可达，/library 与 /gallery 可直接进入 |
| P2-A 内置背景图库 | 原模板图库改为背景图库，真实素材、搜索分类、去重、直接应用 | 一次点击仅改变背景；个人模板仍可达 |
| P2-B 自定义背景 | 自定义背景标签及共享调整控件 | 内置、上传、AI 图片调整一致；切换标签不改变作品 |
| P2-C 个人模板与兼容 | 次级入口、历史兼容、语言保护、冗余清理 | 完整个人模板能力保留；全量回归通过 |
| P3 面板重组 | 共享诗文区块样式控件；边框迁入画布；元素面板分区；画布对象选中定位 | 所有现有控件仍可达，编辑范围清楚，印章专业功能无回退 |
| P4 一致性与验收 | 八种语言、键盘和触控、短屏及断点、草稿和撤销、导出一致性与测试；文档更新 | 完成回归矩阵、构建预算与 CI 验收；没有新增后端/存储协议 |

每个实施 PR 在合并前验收本阶段的用户操作：

- P1 用键盘和触屏走通新旧偏好、打开和关闭抽屉、路由往返。分别在编辑文字后立即离开、上传图片写入中离开、写入失败和跨标签页冲突时检查草稿与反馈，并记录移动端入口验证结果。
- P2-A 用含文字、印章、落款及上传 Logo 的作品直接选择背景，逐项比对非背景属性，检查撤销重做及连续编辑。P2-B 验证共享调整、标签切换、AI/上传异步安全及透明 PNG/WebP alpha。P2-C 验证个人模板完整应用、历史草稿、语言切换和全部回归。
- P3 在桌面与手机上分别完成区块排版、改边框、添加和编辑印章，检查焦点、控件可达性以及撤销后预览与导出是否一致。P4 汇总跨阶段流程、全部语言和真机结果。

### 7.1 代码入口与兼容策略

| 代码位置 | 计划 |
| --- | --- |
| [panelGroups.ts](../src/components/sidebar/panelGroups.ts)、[Sidebar.tsx](../src/components/Sidebar.tsx)、[SidebarRail.tsx](../src/components/sidebar/SidebarRail.tsx) | 单一导航定义、图标和标签，统一桌面/移动；路由链接与 tab 区分 |
| [useSidebarNavigation.ts](../src/hooks/useSidebarNavigation.ts)、src/types.ts | 新一级面板与独立 style 子标签；迁移历史导航偏好 |
| [TemplatesPanel.tsx](../src/components/sidebar/TemplatesPanel.tsx)、[BackgroundPanel.tsx](../src/components/sidebar/BackgroundPanel.tsx) | 复用并改造为内置背景、自定义背景及共享调整；个人模板次级入口 |
| [useTemplateManager.ts](../src/hooks/useTemplateManager.ts)、[editorCommands.ts](../src/editorCommands.ts)、src/templates/ | 实现安全的背景应用、单一素材目录、实际背景选中态及历史兼容 |
| [ContentPanel.tsx](../src/components/sidebar/ContentPanel.tsx)、[TypographyPanel.tsx](../src/components/sidebar/TypographyPanel.tsx)、[PoemEditorModal.tsx](../src/components/PoemEditorModal.tsx) | 内容负责编辑诗文，排版提供区块样式及重置入口 |
| [CanvasSizePanel.tsx](../src/components/sidebar/CanvasSizePanel.tsx)、[BorderControls.tsx](../src/components/sidebar/BorderControls.tsx)、[DecorationsPanel.tsx](../src/components/sidebar/DecorationsPanel.tsx) | 移动边框控件、重组元素，不迁移底层配置 |
| [App.tsx](../src/App.tsx)、src/hooks/useEditorViewModels.ts、[CanvasPreview.tsx](../src/components/CanvasPreview.tsx) | 更新所有自动导航调用、选择对象联动、面板 props |
| src/i18n/locales/ | 同步八种语言（en、zh-CN、zh-TW、ja、ko、es、fr、de） |
| [LibraryPage.tsx](../src/pages/LibraryPage.tsx)、[PublishDialog.tsx](../src/sharing/PublishDialog.tsx) | 接入直接作品库链接，保留发布、未登录本机分享与归属恢复流程；不另建作品管理系统 |

**从编辑器进入作品库或图库**

两个入口使用站内路由。草稿已保存时直接跳转；在保存防抖窗口或写入中跳转时，复用现有离页交接，保留最新场景及上传图片的引用，直至写入结束。若离页后写入失败，同一标签页返回编辑器应先接回内存中的作品并提供重试。已显示保存失败或版本冲突时，点击入口先说明尚有未保存更改，默认留在编辑器，用户也可明确选择继续离开。版本冲突沿用现有恢复提示，避免覆盖其他标签页的版本。

内存交接仅覆盖同一标签页的站内往返。刷新或关闭页面沿用现有元数据检查点与未保存图片的离页提醒。验收应分别检查站内返回和重新加载；只有写入成功后才能提示“已保存”。

导航偏好迁移（不是作品数据迁移）：

| 旧值 | 新值 |
| --- | --- |
| templates | style，子标签 templates |
| background | style，子标签 background |
| canvasSize | canvas |
| decorations | elements |
| content / typography | 保持相应面板 |
| 未知值 / 存储不可用 | content |

P2 保留 P1 的 templates/background 子标签内部 ID 或提供兼容迁移，显示名称改为内置背景/自定义背景。迁移应一次性、容错，旧存储值不导致空面板。子标签可用独立 UI 偏好字段，设置仍为临时视图。同步更新所有 showPanel 调用及测试选择器，不让旧面板 ID 成为无法访问的状态。

### 7.2 非目标与安全边界

- 不改变 EditorDocument、IndexedDB 草稿及 asset lease 的既有持久化协议、模板云端 API、支付/积分、登录及发布服务。
- 不改变预览与导出的共享几何规则；现有 PNG/JPEG/WebP 和 1×/2×/3× 导出行为必须保留。
- 不自动公开用户背景或模板，不改变用户授权与分享可见性，不增加重复 AI 请求。
- 不重新打包模板大图或引入大尺寸第三方 UI 资源；遵守仓库当前构建预算及 verify:build。
- 不将作品库现有“已发布作品 / 本机分享”误表述为已经支持任意草稿集合；独立作品库的进一步能力另行规划。
- 本提案不实现图层重排、多印章、每区块独立字体/颜色等尚未支持的数据模型扩展，也不要求将示意稿转换为新的模板图片。

## 8. 验收与回归矩阵

以下是实施 PR 的验收清单，不代表本次文档提交已经执行测试。

- [ ] 桌面五个创作入口与三个应用入口顺序正确；所有短标签、完整标题、焦点、上下键/Home/End、tooltip 和 tab 语义正确；短屏可以访问底部入口。
- [ ] 移动 dock 与 P1 验证后记录的五个入口及顺序一致；抽屉焦点陷阱、Escape/关闭按钮、背景点击、断点切换、安全区与滚动正常；路由跳转可返回编辑器。
- [ ] 旧 templates/background/canvasSize/decorations 导航偏好正确迁移，未知值和 localStorage 异常时回退；首次默认内容。
- [ ] 内置背景可搜索、分类、直接应用；个人模板可保存、应用、重命名、删除和同步，切换面板不重复提交或丢失待保存名称。
- [ ] 自定义透明背景导出含 alpha 的 PNG/WebP；纸张、纯色、渐变、图片背景应用只改变背景。浔阳秋月不改变画布比例、文字、边框、印章、落款及其他对象；个人完整模板仍遵守既有规则。
- [ ] 背景选中态从实际配置派生；撤销、重做、草稿恢复及语言切换不触发整套模板重置；AI 生成、上传、退出登录满足现有异步所有权和积分安全约束。
- [ ] 图库展示真实背景而非带诗文的模板预览，资源引用可解析、无重复全分辨率资产、旧 PNG 路径兼容；预览和导出使用一致背景。
- [ ] 全局字号与各诗文区块相对字号彼此独立；横排/竖排、字重继承、竖排正文字符间距、作者位置、长文本及输入法合成无回退。
- [ ] 画布保留全部尺寸预设与合法自定义尺寸；边框功能迁移不丢参数；所有已有印章编辑、元素添加、选中、移动及删除行为正常。
- [ ] 登录和匿名用户均可通过直接入口进入作品库；原发布/分享、本机作品归属流程保持可达；离开编辑器、返回、刷新时不丢草稿。
- [ ] 验证八语言及长标签在桌面、手机、窄窗口均不截断关键操作；真实移动端确认触控与图片保存。
- [ ] 确认 PNG/JPEG/WebP、1×/2×/3× 导出和预览一致，构建大小通过 verify:build。

按仓库现有脚本运行本地验证（实施阶段）：

```sh
npm ci
npm run verify
npm run test:e2e
```

为导航迁移、背景原子应用、背景资源去重、独立区块排版和桌面/移动可达性添加针对性测试，并保留既有回归用例。正常使用公开仓库的 PR CI，不使用 skip-ci 绕过检查；不额外手动 dispatch 工作流。

## 9. 相关设计文档

- [Template gallery navigation](template-gallery-navigation.md)
- [Template background image sources](template-background-image-sources.md)
- [Poem typography: one base size, four independent layer sizes](poem-typography-size-scopes.md)
- [Shared editor document and commands](shared-editor-document-and-commands.md)
- [Template async safety](template-async-safety.md)
- [Draft persistence safety](draft-persistence-safety.md)

## 10. 设计结论

内容决定作品写什么，风格决定作品的气质，排版决定文字如何表达，画布决定作品的形制，元素决定作品的细节。风格以背景为核心，内置与自定义背景只改变背景；完整个人模板作为次级功能，背景是素材，模板是样式集合。作品、图库、设置作为应用级导航独立于创作工具。

本方案中的线框与交互属于设计目标；待实施项必须通过上述验收，不应被视为已存在的功能。


以下实施记录保留各阶段当时的历史状态；当前以文首状态和 P4 记录为准。

## P1-B implementation status (2026-11-29)

Merged in #64: five creation destinations, shared Style tabs, mobile typography-first dock and grouped More, navigation preference migration, eight locales. Automated verification is pending CI; real-user validation of the mobile layout remains outstanding. P2 background semantics, P3 element/typography restructuring and P4 are not included.


## P2-A implementation status (2026-11-29)

- Built-in gallery now exposes background materials only; existing reduced artwork previews are reused, while paper/gradient/solid previews are generated from their background configuration.
- Selection uses background identity (including historical PNG migration), not a remembered template ID. A built-in selection excludes typography, decorations, poem style and canvas sizing; each changed selection has an independent undo boundary. Legacy drafts and personal template actions remain supported. Locale changes no longer reapply legacy built-in style sections.
- The personal template list and save action remain below the background recommendations. Custom background adjustments and final personal-template navigation/compatibility cleanup remain P2-B/P2-C. Internal style tab IDs are unchanged.
- Verification: source and regression tests updated; local execution is unavailable in the connected editing environment. Normal PR CI and real-device review remain required.


## P2-B implementation status

Shared image adjustments are rendered in both Style tabs using one component and the existing editor background state. Fill, keyword position, brightness and blur are available for active built-in, uploaded and AI images. Switching tabs does not select a background or cancel pending work. Existing upload/AI ownership and export paths are unchanged. P2-C remains separate. CI and real-device acceptance pending.


## P2-C implementation

Personal templates are secondary actions outside the two background tabs. Existing personal template data and sync are retained. Historical built-in selection restoration and unfeatured material promotion are removed per updated scope. CI acceptance pending.


## P3-A implementation

Typography now provides Global, Title, Author, Body and Source scopes. The full-screen poem editor and scoped panel share the same layer controls and callbacks. Existing global layout, vertical splitting and relative size semantics are retained. The full-editor reset remains an all-layer action. P3-B/C/D are separate. CI and real-device acceptance pending.


## P3-B implementation

Moved the existing BorderControls into CanvasSizePanel on desktop and mobile. The canvas summary includes the active border style; Elements no longer contains or summarizes the border. All 16 styles, colors, widths, presets, history and persisted decorations fields remain unchanged. Updated border, history and background-only regression tests. CI and real-device acceptance pending; P3-C/D excluded.


## P3-C implementation

Elements now presents add actions (including the existing single-seal toggle), the ornament asset library, and added objects with their existing type-specific property editors. Placed ornament controls remain accessible when the gallery is collapsed. Eight locales updated; no changes to stored objects, rendering order or seal capabilities. P3-D adds canvas selection and control navigation. CI and device acceptance pending.


## P3-D implementation

Canvas selection of a seal, custom text, signature, uploaded image or ornament reveals and scrolls to its existing editor on desktop without moving keyboard focus. On mobile, selection leaves the drawer closed and exposes an explicit edit action. Canvas, resize handles and the ornament picker share one transient selection; choosing the poem or blank canvas, or removing a selected object, clears the element editing action. Rendering, object data, history and export are unchanged. The selected object is checked against the current document before offering the mobile action. Automated desktop and mobile browser coverage exercises selection and drawer behavior; physical-device acceptance remains outstanding.


## P4 acceptance adjustments

The background gallery shows artwork without a separate caption area; each card retains its localized accessible name, selected state and tooltip. The full poem editor is for text, while all section typography controls and the all-section reset are in Typography. `npm run verify` builds before Worker tests so it works after a clean checkout. Physical-device, user-observation and CI acceptance remain outstanding.
