import type { Language } from '../translations';
import { policyCopy, type PolicyCopy } from './legalCopy';

// Complete parallel translations, loaded only by the respective legal route.
const sections: Record<Language, [string, ...string[]][]> = {
  "en": [
    [
      "Overview",
      "InkPoem provides poetry and visual-art creation. Local editing and exporting do not themselves upload or publish an editable work."
    ],
    [
      "Information we collect",
      "Clerk provides a user ID and, when available, email. D1 holds the application account, cloud templates and usage records; Clerk manages passwords. Explicit private saves store editable text, layout, font references, backgrounds, uploaded images, optional preview, version, size and timestamps under your account in Cloudflare R2/D1. Signing in does not upload drafts. Authenticated ownership is checked for current and historical access.",
      "Stripe processes card payments. We retain order/payment references, amount, currency, credits and fulfillment, not card numbers or security codes. Signed refund/dispute observations and review references are recorded separately. AI request records include provider, prompt length, cost, outcome and time. Generating a background sends a bounded poem excerpt, optional visual prompt and layout information to selected Gemini or OpenAI, including with a custom prompt; submitted poem text is not intentionally retained in AI request records.",
      "Public sharing uploads a flattened image, social preview, optional thumbnail, title, author, expiry, size and link metadata to R2/D1. Anyone with the link can view it; permanent links have no scheduled expiry. Signed-in publication or explicit claim associates a link with your account. Eligible account-owned permanent links may appear immediately in the public Gallery on opt-in; maintainers review after publication and may unlist or revoke them."
    ],
    [
      "How we use your information",
      "To authenticate, manage accounts/templates and private works, deliver requested AI/payment functions, maintain credits/Creator, show history, host public links, moderate reports and investigate reliability or payment risks. Abuse counters use a secret-keyed network identifier (IPv4 or IPv6 /64), not raw addresses in those counters; reports record a reason and artwork-scoped pseudonymous identifier. Aggregated publication, account, storage, billing and AI statistics support quotas, audits and weekly emails without user emails, artwork content or payment credentials. Worker logs may include request/status and diagnostic information; actual log retention depends on configuration."
    ],
    [
      "Third-party services",
      "Clerk (authentication), Stripe (payment and risk), Cloudflare (hosting, Workers, D1, R2, logs and email), Google Gemini and OpenAI (selected AI generation) process data under their applicable policies/configurations. We do not promise deletion in their systems on our timetable."
    ],
    [
      "Data retention",
      "Free accounts normally retain the current version; Creator normally retains up to five including current. New saves can replace current or retire older versions. Creator expiry and account/site quota overage do not themselves delete existing works or retained history. You may delete a historical version or whole project; access ends and failed physical cleanup is retried. Minimal content-free deletion records and unresolved cleanup/audit records may remain; no precise physical deletion deadline is promised.",
      "Selected expiry or revocation ends InkPoem link access and Gallery display; title/author are cleared and images scheduled for deletion with retry. A minimal revocation record may remain. Revoke through your account or the private removal key in your publishing browser or backup; never share the key. Gallery withdrawal alone does not revoke the link. Downloads and third-party caches cannot be recalled.",
      "Reports are removed in scheduled cleanup after review, revocation or the 90-day threshold. Routine daily operating aggregates and sent budget alerts are kept on a rolling 90-day basis; unresolved alerts, payment reviews and minimal debt-release audits are not automatically pruned by that rule. Account/transaction records support service, reconciliation and necessary financial/audit recordkeeping. Other retention, backups and logs require owner review."
    ],
    [
      "Cookies and local storage",
      "Clerk uses authentication cookies. Browser storage (including IndexedDB) holds drafts, preferences, anonymous share history and private removal keys, including pending attempts. These are browser-local, not encrypted or synchronized by the app; sign-out does not erase them. Back them up before clearing site data or changing devices. These application storage items are not used for advertising or third-party tracking."
    ],
    [
      "Your rights and account deletion",
      "Contact support to request access, correction, account closure or personal-data deletion. Export/download works and back up anonymous removal keys first. Ownership and required financial, audit and minimal deletion records must be checked. A complete coordinated deletion workflow is not yet available: deleting only an authentication profile or signing out does not prove D1/R2 data was removed. No automatic deletion timeline is established."
    ]
  ],
  "zh-CN": [
    [
      "概述",
      "InkPoem 提供诗词与视觉艺术创作服务。本地编辑及导出本身不会上传或公开可编辑作品。"
    ],
    [
      "我们收集的信息",
      "Clerk 提供用户标识及可用时的邮箱。D1 保存应用账户、云端模板及用量记录；密码由 Clerk 管理。仅当你主动保存私人作品时，才在账户名下的 Cloudflare R2/D1 保存可编辑文字、排版、字体引用、背景、上传图片、可选预览、版本、大小及时间。登录不会自动上传草稿，访问当前及历史版本须验证身份和归属。",
      "Stripe 处理银行卡支付。我们保留订单、支付引用、金额、币种、积分及履约记录，不保存卡号或安全码。独立记录已签名的退款、拒付观察及审核引用。AI 请求记录包括服务商、提示词长度、积分成本、结果及时间。生成背景时，有限长度的诗文片段、可选视觉提示词及排版信息会发送给所选 Gemini 或 OpenAI，即使使用自定义提示词也是如此；不会有意将提交的诗文作为 AI 请求记录保存。",
      "公开分享会将合成图片、社交预览、可选缩略图、标题、作者、期限、大小及链接元数据上传至 R2/D1。任何获得链接的人均可访问；永久链接没有预定到期日。登录发布或主动认领会关联账户。符合条件的账户所有永久链接经主动选择可立即进入公开图库，由维护者在发布后审核，并可取消展示或撤销。"
    ],
    [
      "我们如何使用你的信息",
      "用于身份验证、账户和模板管理、私人作品、请求的 AI 与支付服务、积分及 Creator 权益、交易记录、公开链接、举报处理及可靠性和支付风险排查。防止发布滥用的临时计数器使用密钥计算的网络标识（IPv4 或 IPv6 /64），不在计数器中保存原始地址；举报记录原因及按作品区分的假名标识。汇总发布、账户、存储、支付及 AI 统计用于配额、审计与每周邮件，邮件不含用户邮箱、作品内容或支付凭证。Worker 日志可能含请求、状态和诊断信息，实际保留取决于配置。"
    ],
    [
      "第三方服务",
      "Clerk 提供认证，Stripe 处理支付及风险事件，Cloudflare 提供托管、Workers、D1、R2、日志及邮件，Google Gemini 与 OpenAI 处理所选 AI 请求。这些服务按各自适用政策和配置处理数据，不承诺其系统按本应用时间表删除数据。"
    ],
    [
      "数据保留",
      "免费账户通常保留当前版本，Creator 通常保留含当前版本最多五个版本。新保存可能替换当前或滚动淘汰较旧版本。Creator 到期或账户/全站超额本身不会删除已有作品及保留历史。可删除历史版本或整个作品，访问随之结束，物理清理失败会重试。可能保留不含内容的最小删除记录及未解决清理/审计记录，不承诺确切物理删除期限。",
      "达到所选期限或撤销后，InkPoem 链接不可访问，图库不再展示；清除标题、作者并安排图片删除及重试，可能保留最小撤销记录。通过账户或发布浏览器的私人撤销凭证（或备份）撤销，不要公开凭证。仅撤下图库不撤销链接，他人下载或第三方缓存无法收回。",
      "举报记录在审核、撤销或达到 90 天阈值后的定期清理中删除。常规每日运营汇总及已发送预算告警滚动保留 90 天；未解决告警、支付审核和最小容量核销审计不按该规则自动删除。账户及交易记录用于服务、对账及必要财务/审计留存。其他保留期限、备份及日志待所有者确认。"
    ],
    [
      "Cookie 与本地存储",
      "Clerk 使用认证 Cookie。浏览器存储（含 IndexedDB）保存草稿、偏好、匿名分享记录及私人撤销凭证，包括未完成发布尝试。这些数据仅在当前浏览器，应用不加密或跨设备同步；退出登录不会清除。清除站点数据或更换设备前请备份。应用的这些存储项不用于广告或第三方追踪。"
    ],
    [
      "你的权利",
      "可联系支持申请访问、更正、注销账户或删除个人数据。请先导出/下载作品并备份匿名撤销凭证。需核验归属及必须保留的财务、审计和最小删除记录。完整协调注销流程尚未提供；仅删除认证资料或退出登录不能证明 D1/R2 数据已清除。本修订版不设自动删除时限。"
    ]
  ],
  "zh-TW": [
    [
      "概述",
      "InkPoem 提供詩詞與視覺藝術創作服務。本機編輯及匯出本身不會上傳或公開可編輯作品。"
    ],
    [
      "我們收集的資訊",
      "Clerk 提供使用者識別碼及可用時的電子郵件。D1 儲存應用程式帳戶、雲端範本及用量紀錄；密碼由 Clerk 管理。只有主動儲存私人作品時，才在帳戶名下的 Cloudflare R2/D1 儲存可編輯文字、排版、字型參照、背景、上傳圖片、選用預覽、版本、大小及時間。登入不會自動上傳草稿，存取目前及歷史版本須驗證身分與歸屬。",
      "Stripe 處理信用卡付款。我們保留訂單、付款參照、金額、幣別、點數及履約紀錄，不儲存卡號或安全碼。獨立記錄已簽章的退款、拒付觀察及審核參照。AI 請求紀錄包含供應商、提示詞長度、點數成本、結果及時間。產生背景時，有限長度的詩文片段、選用視覺提示詞及排版資訊會送至所選 Gemini 或 OpenAI，即使使用自訂提示詞亦然；不會刻意將提交的詩文作為 AI 請求紀錄保存。",
      "公開分享會將合成圖片、社群預覽、選用縮圖、標題、作者、期限、大小及連結中繼資料上傳至 R2/D1。任何取得連結的人皆可存取；永久連結沒有預定到期日。登入發布或主動認領會連結至帳戶。符合條件的帳戶所有永久連結經主動選擇可立即進入公開圖庫，由維護者發布後審核，並可取消展示或撤銷。"
    ],
    [
      "我們如何使用你的資訊",
      "用於驗證身分、帳戶與範本管理、私人作品、請求的 AI 與付款服務、點數及 Creator 權益、交易紀錄、公開連結、檢舉處理及可靠性與付款風險排查。防止發布濫用的暫時計數器使用金鑰計算的網路識別碼（IPv4 或 IPv6 /64），不在計數器中儲存原始位址；檢舉紀錄原因及依作品區分的假名識別碼。彙總發布、帳戶、儲存、付款及 AI 統計用於配額、稽核與每週郵件，郵件不含使用者電子郵件、作品內容或付款憑證。Worker 日誌可能含請求、狀態及診斷資訊，實際保留依設定而定。"
    ],
    [
      "第三方服務",
      "Clerk 提供驗證，Stripe 處理付款及風險事件，Cloudflare 提供託管、Workers、D1、R2、日誌及郵件，Google Gemini 與 OpenAI 處理所選 AI 請求。這些服務依各自適用政策及設定處理資料，不承諾其系統按本應用程式時間表刪除資料。"
    ],
    [
      "資料保留",
      "免費帳戶通常保留目前版本，Creator 通常保留包括目前版本最多五個版本。新儲存可能取代目前或滾動淘汰較舊版本。Creator 到期或帳戶/全站超額本身不會刪除既有作品及保留歷史。可刪除歷史版本或整個作品，存取隨之結束，實體清理失敗會重試。可能保留不含內容的最小刪除紀錄及未解決清理/稽核紀錄，不承諾確切實體刪除期限。",
      "達到所選期限或撤銷後，InkPoem 連結無法存取，圖庫不再展示；清除標題、作者並安排圖片刪除及重試，可能保留最小撤銷紀錄。透過帳戶或發布瀏覽器的私人撤銷憑證（或備份）撤銷，請勿公開憑證。僅撤下圖庫不撤銷連結，他人下載或第三方快取無法收回。",
      "檢舉紀錄在審核、撤銷或達到 90 天門檻後的定期清理中刪除。常規每日營運彙總及已寄送預算警示滾動保留 90 天；未解決警示、付款審核及最小容量核銷稽核不按該規則自動刪除。帳戶與交易紀錄用於服務、對帳及必要財務/稽核保存。其他保留期限、備份及日誌待所有者確認。"
    ],
    [
      "Cookie 與本機儲存",
      "Clerk 使用驗證 Cookie。瀏覽器儲存（含 IndexedDB）保存草稿、偏好、匿名分享紀錄及私人撤銷憑證，包括尚未完成的發布嘗試。資料僅在目前瀏覽器，應用程式不加密或跨裝置同步；登出不會清除。清除網站資料或更換裝置前請備份。這些儲存項目不作廣告或第三方追蹤用途。"
    ],
    [
      "你的權利",
      "可聯絡支援申請存取、更正、註銷帳戶或刪除個人資料。請先匯出/下載作品並備份匿名撤銷憑證。須核驗歸屬及必須保留的財務、稽核和最小刪除紀錄。完整協調註銷流程尚未提供；僅刪除驗證資料或登出不能證明 D1/R2 資料已清除。本修訂版不設自動刪除時限。"
    ]
  ],
  "ja": [
    [
      "概要",
      "InkPoem は詩と視覚芸術の制作サービスです。ローカル編集や書き出しだけでは編集可能な作品はアップロードも公開もされません。"
    ],
    [
      "収集する情報",
      "Clerk は利用者 ID と、利用可能な場合はメールアドレスを提供します。アカウント、クラウドテンプレート、利用記録を D1 に保存し、パスワードは Clerk が管理します。明示的な非公開保存時のみ編集可能な文章、レイアウト、フォント参照、背景、画像、任意プレビュー、版、サイズ、日時をアカウントに紐付け Cloudflare R2/D1 に保存します。ログインのみでは下書きを送信せず、現在版と履歴へのアクセスには認証と所有者確認が必要です。",
      "カード決済は Stripe が処理し、注文、決済参照、金額、通貨、クレジット、履行記録を保持しますが、カード番号・セキュリティコードは保存しません。署名済み返金・異議申立て観測と審査参照は別に記録します。AI 記録は提供元、プロンプト長、コスト、結果、日時です。背景生成時には独自プロンプト使用時も、長さを制限した詩の一部、任意の視覚指示、レイアウト情報を選択した Gemini または OpenAI に送ります。詩本文を AI リクエスト記録として意図的に保存しません。",
      "公開共有では合成画像、SNS プレビュー、任意のサムネイル、題名、作者、期限、サイズ、リンク情報を R2/D1 に保存します。リンクを知る人は誰でも閲覧でき、無期限リンクには予定失効日がありません。ログイン時の公開や明示的な登録でアカウントに紐付きます。対象となるアカウント所有の無期限リンクは選択するとすぐ一般公開 Gallery に掲載され得ます。運営者は掲載後に審査し、非掲載化や取消しを行えます。"
    ],
    [
      "情報の利用目的",
      "認証、アカウント・テンプレート管理、非公開作品、依頼された AI と決済、クレジット・Creator 特典、履歴、公開リンク、通報、信頼性・決済リスク調査に利用します。不正防止用の一時カウンターには生の IP アドレスではなく秘密鍵によるネットワーク識別子（IPv4 または IPv6 /64）を保存し、通報には理由と作品単位の仮名識別子を記録します。公開・アカウント・保存・決済・AI の集計は容量制限、監査、週次メールに使い、メールには利用者メール、作品内容、決済認証情報を含めません。Worker ログにはリクエスト、状態、診断情報が含まれる場合があり、保存期間は設定によります。"
    ],
    [
      "第三者サービス",
      "Clerk は認証、Stripe は決済とリスク、Cloudflare はホスティング、Workers、D1、R2、ログ、メール、Google Gemini と OpenAI は選択した AI 生成を提供します。各サービスの適用方針・設定に従い、当アプリと同じ時期の削除は約束しません。"
    ],
    [
      "データの保存と削除",
      "無料アカウントは通常最新版、Creator は最新版を含め最大五版を保持します。保存で最新版が置換され、古い版がローテーションで削除される場合があります。Creator の期限切れや容量超過だけでは既存作品・保持履歴は削除されません。履歴版や作品全体を削除でき、アクセス終了後に物理削除失敗を再試行します。内容を含まない最小削除記録や未解決のクリーンアップ・監査記録が残る場合があり、物理削除期限は約束しません。",
      "選択期限または取消しで InkPoem の公開リンクとギャラリー表示が終了し、題名と作者を消去、画像削除を再試行します。最小取消し記録が残る場合があります。アカウントか公開ブラウザーの非公開削除キー（バックアップ含む）を用い、キーを公開しないでください。ギャラリーから外すだけではリンクは失効せず、他者のダウンロードや第三者キャッシュは回収できません。",
      "通報記録は審査、取消し、90日の保持基準後の定期処理で削除します。通常の日次運用集計と送信済み予算警告は90日のローリング保持です。未解決警告、決済審査、最小容量解除監査は同じ自動削除対象ではありません。アカウント・取引記録はサービス、照合、必要な財務・監査のため保持されます。その他の期間、バックアップ、ログは所有者確認待ちです。"
    ],
    [
      "Cookie とローカルストレージ",
      "Clerk は認証 Cookie を使用します。ブラウザー（IndexedDB を含む）に下書き、設定、匿名共有履歴、公開途中の記録を含む非公開削除キーを保存します。アプリによる暗号化・端末間同期はなく、ログアウトのみでは消去されません。サイトデータ消去や端末変更前にバックアップしてください。これらは広告や第三者追跡に使用しません。"
    ],
    [
      "利用者の権利とアカウント削除",
      "窓口でアクセス、訂正、アカウント閉鎖、個人データ削除を申請できます。まず作品を書き出し匿名共有の削除キーを保管してください。所有者確認と必要な財務・監査・最小削除記録の確認が必要です。完全に連携した削除手順は未提供で、認証プロフィール削除やログアウトだけでは D1/R2 データの削除を証明できません。自動削除期限は定めません。"
    ]
  ],
  "ko": [
    [
      "개요",
      "InkPoem은 시와 시각 예술 창작 서비스입니다. 로컬 편집 및 내보내기만으로 편집 가능한 작품이 업로드되거나 공개되지 않습니다."
    ],
    [
      "수집하는 정보",
      "Clerk는 사용자 식별자와 제공 가능한 이메일을 전달합니다. D1에 앱 계정, 클라우드 템플릿 및 사용 기록을 저장하며 비밀번호는 Clerk가 관리합니다. 명시적으로 비공개 저장 시에만 편집 가능한 텍스트, 배치, 글꼴 참조, 배경, 이미지, 선택적 미리보기, 버전, 크기 및 시간을 계정에 연결해 Cloudflare R2/D1에 저장합니다. 로그인만으로 초안이 업로드되지 않으며 현재 및 이전 버전 접근에는 인증과 소유자 확인이 필요합니다.",
      "Stripe가 카드 결제를 처리합니다. 주문, 결제 참조, 금액, 통화, 크레딧 및 이행 기록을 보관하지만 카드 번호와 보안 코드는 저장하지 않습니다. 서명된 환불·분쟁 관측과 검토 참조는 별도로 기록합니다. AI 요청에는 제공업체, 프롬프트 길이, 비용, 결과 및 시간이 기록됩니다. 배경 생성 시 사용자 지정 프롬프트를 사용하더라도 길이가 제한된 시의 일부, 선택적 시각 프롬프트와 배치 정보가 Gemini 또는 OpenAI에 전송됩니다. 제출한 시 본문을 AI 요청 기록으로 의도적으로 보관하지 않습니다.",
      "공개 공유는 합성 이미지, 소셜 미리보기, 선택적 썸네일, 제목, 작성자, 만료, 크기 및 링크 정보를 R2/D1에 저장합니다. 누구나 링크로 볼 수 있으며 영구 링크에는 예정된 만료일이 없습니다. 로그인 후 게시하거나 명시적으로 추가하면 계정에 연결됩니다. 적격 계정 소유 영구 링크는 선택 시 공개 Gallery에 즉시 표시될 수 있으며 운영자는 게시 후 검토하고 숨기거나 취소할 수 있습니다."
    ],
    [
      "정보의 이용 목적",
      "인증, 계정·템플릿 관리, 비공개 작품, 요청한 AI·결제, 크레딧·Creator 혜택, 거래 내역, 공개 링크, 신고 및 신뢰성·결제 위험 조사에 사용합니다. 남용 방지 임시 카운터에는 원본 주소 대신 비밀 키 기반 네트워크 식별자(IPv4 또는 IPv6 /64)를 사용하며 신고에는 사유와 작품별 가명 식별자가 기록됩니다. 게시, 계정, 저장, 결제 및 AI 집계는 할당량, 감사 및 주간 이메일에 사용되며 이메일에는 사용자 이메일, 작품 내용, 결제 인증 정보가 없습니다. Worker 로그에는 요청, 상태 및 진단 정보가 포함될 수 있고 보존 기간은 설정에 따릅니다."
    ],
    [
      "제3자 서비스",
      "Clerk는 인증, Stripe는 결제 및 위험 이벤트, Cloudflare는 호스팅, Workers, D1, R2, 로그 및 이메일, Google Gemini와 OpenAI는 선택된 AI 생성을 제공합니다. 각 서비스의 정책 및 설정에 따르며 앱과 동일한 일정의 삭제를 보장하지 않습니다."
    ],
    [
      "데이터 보존 및 삭제",
      "무료 계정은 보통 현재 버전, Creator는 현재 버전을 포함해 최대 다섯 버전을 보존합니다. 새 저장은 현재 버전 교체나 순환 보존에 따른 이전 기록 제거를 수반할 수 있습니다. Creator 만료나 계정/사이트 한도 초과만으로 기존 작품과 이력을 삭제하지 않습니다. 이전 버전 또는 작품 전체 삭제 후 접근이 종료되고 물리적 정리 실패를 재시도합니다. 내용 없는 최소 삭제 기록과 미해결 정리/감사 기록이 남을 수 있으며 물리적 삭제 기한은 약속하지 않습니다.",
      "선택한 만료 또는 취소 후 InkPoem 링크 접근 및 갤러리 표시가 종료되고 제목과 작성자를 지우고 이미지 삭제를 재시도합니다. 최소 취소 기록은 남을 수 있습니다. 계정 또는 게시 브라우저의 비공개 삭제 키(백업 포함)를 이용하며 키를 공개하지 마세요. 갤러리에서만 내리는 것은 링크 취소가 아니고 타인의 다운로드나 제3자 캐시는 회수할 수 없습니다.",
      "신고는 검토, 취소 또는 90일 기준 도달 후 정기 정리에서 삭제됩니다. 일반 일일 운영 집계 및 전송된 예산 알림은 90일 순환 보존됩니다. 미해결 알림, 결제 검토와 최소 용량 해제 감사는 이 자동 정리 대상이 아닙니다. 계정 및 거래 기록은 서비스, 대사와 필요한 재무/감사를 위해 보존합니다. 기타 기간, 백업 및 로그는 소유자 확인이 필요합니다."
    ],
    [
      "쿠키 및 로컬 저장소",
      "Clerk는 인증 쿠키를 사용합니다. 브라우저(IndexedDB 포함)는 초안, 설정, 익명 공유 내역과 미완료 게시를 포함한 비공개 삭제 키를 저장합니다. 앱은 암호화하거나 기기 간 동기화하지 않으며 로그아웃만으로 지워지지 않습니다. 사이트 데이터 삭제 또는 기기 변경 전 백업하세요. 이러한 저장 항목을 광고나 제3자 추적에 사용하지 않습니다."
    ],
    [
      "이용자 권리와 계정 삭제",
      "지원 연락처로 열람, 정정, 계정 해지 및 개인정보 삭제를 요청할 수 있습니다. 먼저 작품을 내보내거나 다운로드하고 익명 삭제 키를 백업하세요. 소유권 및 필요한 재무·감사·최소 삭제 기록을 확인해야 합니다. 완전한 연계 삭제 절차는 아직 없으며 인증 프로필 삭제 또는 로그아웃만으로 D1/R2 제거가 입증되지 않습니다. 자동 삭제 기한을 정하지 않습니다."
    ]
  ],
  "es": [
    [
      "Descripción general",
      "InkPoem permite crear obras visuales y poéticas. Editar o exportar localmente no sube ni publica por sí solo un proyecto editable."
    ],
    [
      "Información que recopilamos",
      "Clerk proporciona un identificador y, si está disponible, el correo electrónico. D1 guarda cuenta, plantillas cloud y uso; Clerk gestiona contraseñas. Solo al guardar expresamente un proyecto privado se guardan texto editable, composición, fuentes, fondos, imágenes, vista previa opcional, versiones, tamaños y fechas en Cloudflare R2/D1 asociados a tu cuenta. Iniciar sesión no sube borradores; el acceso actual e histórico exige autenticación y titularidad.",
      "Stripe procesa tarjetas; conservamos pedidos, referencias, importe, moneda, créditos y cumplimiento, no números de tarjeta o códigos de seguridad. Las observaciones firmadas de reembolsos/disputas y referencias de revisión se guardan aparte. Los registros de IA incluyen proveedor, longitud del prompt, coste, resultado y fecha. Para generar fondos se envían un fragmento limitado del poema, prompt visual opcional y composición a Gemini u OpenAI, también con prompt personalizado; no guardamos intencionadamente el poema enviado en el registro IA.",
      "Publicar sube imagen compuesta, vista previa social, miniatura opcional, título, autor, caducidad, tamaño y metadatos del enlace a R2/D1. Cualquiera con el enlace puede verlo; los permanentes no tienen caducidad prevista. Publicar con sesión o reclamarlo lo vincula a la cuenta. Enlaces permanentes elegibles de la cuenta pueden aparecer inmediatamente en la Gallery pública al elegirlo; se revisan después y pueden retirarse o revocarse."
    ],
    [
      "Cómo utilizamos la información",
      "Para autenticar, gestionar cuentas/plantillas, proyectos privados, IA/pagos solicitados, créditos y Creator, historial, enlaces públicos, denuncias y riesgo operativo o de pago. Los contadores temporales usan un identificador de red con clave secreta (IPv4 o IPv6 /64), no la dirección original; las denuncias guardan motivo e identificador seudónimo por obra. Estadísticas agregadas de publicaciones, cuentas, almacenamiento, pagos e IA sirven para cuotas, auditoría y correos semanales sin correos de usuarios, obras ni credenciales de pago. Los registros de Workers pueden incluir solicitudes, estado y diagnóstico; la retención depende de configuración."
    ],
    [
      "Servicios de terceros",
      "Clerk (autenticación), Stripe (pagos y riesgo), Cloudflare (alojamiento, Workers, D1, R2, registros y correo), Google Gemini y OpenAI (IA elegida) aplican sus políticas y configuración. No prometemos que borren datos con nuestro calendario."
    ],
    [
      "Conservación y eliminación",
      "La cuenta gratuita conserva normalmente la versión actual; Creator hasta cinco incluida la actual. Guardar puede sustituir la actual o retirar antiguas según rotación. Caducar Creator o superar cuotas no elimina por sí solo obras e historial conservado. Puedes borrar una versión histórica o proyecto entero; finaliza el acceso y se reintenta la limpieza física fallida. Pueden quedar registros mínimos sin contenido y de limpieza/auditoría pendientes; no se promete plazo físico exacto.",
      "Caducar o revocar termina acceso y galería de InkPoem, elimina título/autor y programa borrado de imágenes con reintentos; puede quedar un registro mínimo. Revoca desde cuenta o clave privada del navegador de publicación o respaldo; no la divulgues. Retirar solo de la galería no revoca el enlace. No podemos recuperar descargas ni cachés ajenas.",
      "Las denuncias se eliminan en limpieza programada tras revisión, revocación o umbral de 90 días. Agregados diarios y avisos de presupuesto enviados se conservan 90 días de forma móvil; alertas pendientes, revisión de pagos y auditorías mínimas de liberación de capacidad no se purgan automáticamente así. Cuenta y transacciones se retienen para servicio, conciliación y registros financieros/auditoría necesarios. Otros plazos, respaldos y registros requieren aprobación."
    ],
    [
      "Cookies y almacenamiento local",
      "Clerk utiliza cookies de autenticación. El navegador, incluido IndexedDB, guarda borradores, preferencias, historial de enlaces anónimos y claves privadas de eliminación, incluidos intentos pendientes. La aplicación no cifra ni sincroniza estos datos entre dispositivos; cerrar sesión no los borra. Respalda antes de borrar datos del sitio o cambiar dispositivo. No se usan estos elementos para publicidad ni seguimiento de terceros."
    ],
    [
      "Tus derechos y eliminación de cuenta",
      "Solicita acceso, rectificación, cierre o eliminación de datos mediante soporte. Exporta/descarga obras y respalda claves de eliminación anónimas primero. Se debe verificar titularidad y registros financieros, de auditoría y mínimos de eliminación necesarios. Aún no existe un proceso coordinado completo; borrar el perfil de autenticación o cerrar sesión no prueba el borrado de D1/R2. No se fija un plazo automático."
    ]
  ],
  "fr": [
    [
      "Présentation",
      "InkPoem permet la création poétique et visuelle. Modifier ou exporter localement ne téléverse ni ne publie à lui seul un projet modifiable."
    ],
    [
      "Informations collectées",
      "Clerk fournit un identifiant et, si disponible, une adresse électronique. D1 conserve compte, modèles cloud et usage ; Clerk gère les mots de passe. Un enregistrement privé explicite conserve texte modifiable, mise en page, références de polices, fonds, images, aperçu facultatif, versions, tailles et dates dans Cloudflare R2/D1 sous le compte. La connexion ne téléverse pas les brouillons ; l’accès actuel et historique exige authentification et vérification de propriété.",
      "Stripe traite les cartes ; nous conservons commandes, références, montants, devises, crédits et exécution, pas les numéros de carte ni codes de sécurité. Observations signées de remboursements/litiges et références de revue sont distinctes. Les requêtes IA enregistrent fournisseur, longueur du prompt, coût, résultat et dates. Générer un fond transmet un extrait limité du poème, une consigne visuelle facultative et la mise en page à Gemini ou OpenAI, même avec consigne personnalisée ; le poème soumis n’est pas intentionnellement conservé dans les enregistrements IA.",
      "Publier envoie image composée, aperçu social, miniature facultative, titre, auteur, expiration, taille et métadonnées dans R2/D1. Toute personne ayant le lien peut consulter ; un lien permanent n’a pas d’expiration prévue. Publier connecté ou rattacher explicitement lie au compte. Les liens permanents éligibles détenus par un compte peuvent apparaître immédiatement dans la Gallery publique sur choix ; les responsables examinent ensuite et peuvent retirer ou révoquer."
    ],
    [
      "Utilisation des informations",
      "Pour authentification, comptes/modèles, projets privés, IA/paiements demandés, crédits et Creator, historique, liens publics, signalements et risques opérationnels/de paiement. Les compteurs temporaires utilisent un identifiant réseau à clé secrète (IPv4 ou IPv6 /64), pas l’adresse brute ; les signalements gardent motif et identifiant pseudonyme par œuvre. Agrégats de publication, comptes, stockage, paiements et IA servent aux quotas, audits et courriels hebdomadaires sans courriels utilisateurs, œuvres ni identifiants de paiement. Les journaux Workers peuvent contenir requêtes, états et diagnostics ; conservation selon configuration."
    ],
    [
      "Services tiers",
      "Clerk (authentification), Stripe (paiements et risques), Cloudflare (hébergement, Workers, D1, R2, journaux et courriels), Google Gemini et OpenAI (IA sélectionnée) appliquent leurs politiques et configurations. Nous ne promettons pas leur suppression de données selon notre calendrier."
    ],
    [
      "Conservation et suppression",
      "Compte gratuit : normalement version actuelle ; Creator : jusqu’à cinq dont l’actuelle. Une sauvegarde peut remplacer l’actuelle ou retirer les anciennes par rotation. L’expiration de Creator ou le dépassement de quota ne supprime pas à lui seul les œuvres et historiques conservés. Vous pouvez supprimer une version ou un projet ; l’accès prend fin et la suppression physique est réessayée en cas d’échec. Traces minimales sans contenu et nettoyage/audit non résolus peuvent rester ; aucun délai physique exact n’est promis.",
      "Expiration ou révocation met fin à l’accès InkPoem et à la galerie, efface titre/auteur et programme suppression des images avec nouvelles tentatives ; trace minimale possible. Utilisez le compte ou la clé privée du navigateur de publication ou sa sauvegarde, sans la divulguer. Retirer uniquement de la galerie ne révoque pas le lien. Copies téléchargées et caches tiers ne peuvent être rappelés.",
      "Les signalements sont effacés au nettoyage planifié après examen, révocation ou seuil de 90 jours. Agrégats quotidiens ordinaires et alertes budgétaires envoyées sont conservés 90 jours glissants ; alertes non résolues, examens de paiement et audits minimaux de libération de capacité ne sont pas purgés ainsi. Comptes et transactions sont conservés pour service, rapprochement et traces financières/d’audit nécessaires. Autres durées, sauvegardes et journaux attendent validation."
    ],
    [
      "Cookies et stockage local",
      "Clerk utilise des cookies d’authentification. Le navigateur (dont IndexedDB) conserve brouillons, préférences, historique anonyme et clés privées de suppression, y compris tentatives en attente. L’application ne chiffre ni ne synchronise ces données ; se déconnecter ne les efface pas. Sauvegardez avant d’effacer les données du site ou de changer d’appareil. Ces éléments ne servent ni à la publicité ni au suivi tiers."
    ],
    [
      "Vos droits et suppression de compte",
      "Demandez accès, rectification, fermeture ou suppression via l’assistance. Exportez/téléchargez vos œuvres et sauvegardez les clés anonymes auparavant. La propriété et les traces financières, d’audit ou minimales nécessaires doivent être vérifiées. Une procédure complète coordonnée n’est pas encore disponible ; supprimer le profil d’authentification ou se déconnecter ne prouve pas l’effacement D1/R2. Aucun délai automatique n’est fixé."
    ]
  ],
  "de": [
    [
      "Überblick",
      "InkPoem ist ein Dienst für poetische und visuelle Gestaltung. Lokales Bearbeiten oder Exportieren allein lädt kein bearbeitbares Projekt hoch und veröffentlicht es nicht."
    ],
    [
      "Erhobene Informationen",
      "Clerk liefert Nutzerkennung und gegebenenfalls E-Mail. D1 speichert Konto, Cloud-Vorlagen und Nutzung; Clerk verwaltet Passwörter. Nur bei ausdrücklichem privatem Speichern werden Text, Layout, Schriftreferenzen, Hintergründe, Bilder, optionale Vorschau, Versionen, Größen und Zeiten dem Konto zugeordnet in Cloudflare R2/D1 gespeichert. Anmeldung lädt Entwürfe nicht hoch; Zugriff auf aktuelle und historische Versionen erfordert Authentifizierung und Eigentümerprüfung.",
      "Stripe verarbeitet Kartenzahlungen. Bestellungen, Zahlungsreferenzen, Beträge, Währung, Guthaben und Erfüllungsdaten werden gespeichert, keine Kartennummern oder Sicherheitscodes. Signierte Erstattungs-/Anfechtungsbeobachtungen und Prüfverweise werden separat gespeichert. KI-Anfragen enthalten Anbieter, Promptlänge, Kosten, Ergebnis und Zeiten. Zur Hintergrundgenerierung werden begrenzter Gedichtauszug, optionale visuelle Anweisung und Layout an Gemini oder OpenAI gesendet, auch bei eigenem Prompt; der eingereichte Gedichttext wird nicht absichtlich im KI-Anfragedatensatz gespeichert.",
      "Veröffentlichung speichert fertiges Bild, soziale Vorschau, optionales Miniaturbild, Titel, Autor, Ablauf, Größe und Linkdaten in R2/D1. Jeder mit Link kann ihn ansehen; permanente Links haben keinen vorgesehenen Ablauf. Angemeldete Veröffentlichung oder ausdrückliche Zuordnung verknüpft das Konto. Berechtigte permanente Links eines Kontos können nach Auswahl sofort in der öffentlichen Gallery erscheinen; Betreiber prüfen danach und können ausblenden oder widerrufen."
    ],
    [
      "Verwendung der Informationen",
      "Für Authentifizierung, Konten/Vorlagen, private Projekte, angeforderte KI/Zahlungen, Guthaben und Creator, Historie, öffentliche Links, Meldungen und Betriebs-/Zahlungsrisiken. Temporäre Missbrauchszähler nutzen eine geheimschlüsselbasierte Netzwerkkennung (IPv4 oder IPv6 /64), keine rohe Adresse; Meldungen enthalten Grund und werkbezogene pseudonyme Kennung. Aggregierte Veröffentlichungs-, Konto-, Speicher-, Zahlungs- und KI-Daten dienen Quoten, Prüfungen und Wochen-E-Mails ohne Nutzer-E-Mails, Werkinhalte oder Zahlungszugangsdaten. Worker-Protokolle können Anfrage-, Status- und Diagnosedaten enthalten; Aufbewahrung hängt von Einstellungen ab."
    ],
    [
      "Drittanbieter",
      "Clerk (Authentifizierung), Stripe (Zahlung und Risiken), Cloudflare (Hosting, Workers, D1, R2, Protokolle und E-Mail), Google Gemini und OpenAI (gewählte KI) verarbeiten Daten nach ihren Richtlinien und Einstellungen. Löschung in deren Systemen nach unserem Zeitplan wird nicht versprochen."
    ],
    [
      "Aufbewahrung und Löschung",
      "Kostenlose Konten behalten normalerweise die aktuelle Version, Creator bis zu fünf einschließlich aktueller. Speichern kann die aktuelle ersetzen oder ältere rollierend entfernen. Creator-Ablauf oder Quotenüberschreitung allein löscht keine vorhandenen Werke oder behaltenen Versionen. Historische Versionen oder ganze Projekte lassen sich löschen; Zugriff endet, fehlgeschlagene physische Bereinigung wird erneut versucht. Minimale inhaltsfreie Lösch- und offene Bereinigungs-/Prüfdatensätze können bleiben; keine genaue physische Löschfrist wird versprochen.",
      "Ablauf oder Widerruf beendet InkPoem-Zugriff und Galerieanzeige, entfernt Titel/Autor und plant Bildlöschung mit Wiederholungen; minimaler Widerrufsdatensatz kann bleiben. Nutzen Sie Konto oder privaten Löschschlüssel des Veröffentlichungsbrowsers bzw. Sicherung; nicht veröffentlichen. Nur Galerieentfernung widerruft den Link nicht. Fremde Downloads und Caches können nicht zurückgeholt werden.",
      "Meldungen werden bei geplanter Bereinigung nach Prüfung, Widerruf oder 90-Tage-Schwelle gelöscht. Übliche tägliche Betriebsaggregate und gesendete Budgetwarnungen werden rollierend 90 Tage gespeichert. Offene Warnungen, Zahlungsprüfungen und minimale Kapazitätsfreigabeprüfungen werden nicht so automatisch gelöscht. Konto- und Transaktionsdaten bleiben für Dienst, Abgleich und notwendige Finanz-/Prüfnachweise. Weitere Fristen, Sicherungen und Protokolle bedürfen Betreiberfreigabe."
    ],
    [
      "Cookies und lokaler Speicher",
      "Clerk nutzt Authentifizierungs-Cookies. Browser (einschließlich IndexedDB) speichern Entwürfe, Einstellungen, anonyme Freigabehistorie und private Löschschlüssel einschließlich ausstehender Versuche. Die Anwendung verschlüsselt oder synchronisiert sie nicht geräteübergreifend; Abmelden löscht sie nicht. Vor Löschen der Websitedaten oder Gerätewechsel sichern. Diese Speicher dienen nicht Werbung oder Drittanbieter-Tracking."
    ],
    [
      "Ihre Rechte und Kontolöschung",
      "Auskunft, Berichtigung, Kontoschließung oder Löschung über Support beantragen. Vorher Werke exportieren/herunterladen und anonyme Löschschlüssel sichern. Berechtigung und notwendige Finanz-, Prüf- und minimale Löschdatensätze müssen geprüft werden. Vollständig koordinierte Löschung ist noch nicht verfügbar; Löschen des Authentifizierungsprofils oder Abmelden beweist keine D1/R2-Löschung. Keine automatische Löschfrist festgelegt."
    ]
  ]
};

export function getPrivacyCopy(language: Language): PolicyCopy {
  return policyCopy(language, 'privacy', sections[language]);
}
