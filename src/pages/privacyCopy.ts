import type { Language } from '../translations';

// Keep the original English policy and its translations together. The policy
// is route-local (not part of the editor's general translation bundles).
export interface PolicyItem { label?: string; text: string }
interface PolicySection { title: string; paragraphs: PolicyItem[]; bullets?: PolicyItem[] }
interface PrivacyCopy {
  locale: 'en' | 'zh-CN' | 'zh-TW';
  title: string;
  description: string;
  effectiveDate: string;
  sections: PolicySection[];
  contactTitle: string;
  contactBefore: string;
  contactAfter: string;
}

const en: PrivacyCopy = {
  locale: "en",
  title: "Privacy Policy",
  description: "Learn how InkPoem collects, uses, and protects your personal data.",
  effectiveDate: "Effective date: October 28, 2026",
  sections: [
    {
      title: "Overview",
      paragraphs: [
        {
          text: "InkPoem (\"we\", \"us\", or \"our\") is committed to protecting your privacy. This policy explains what information we collect, how we use it, and your rights regarding your data when you use inkpoem.com."
        }
      ]
    },
    {
      title: "Information We Collect",
      paragraphs: [
        {
          label: "Account information",
          text: "When you sign in, we collect your email address and a unique user ID via Clerk, our authentication provider. We do not store passwords."
        },
        {
          label: "Payment information",
          text: "Purchases are processed by Stripe. We do not store your card number or payment details; Stripe handles all payment data under their own privacy policy."
        },
        {
          label: "Usage data",
          text: "We store records of AI generation requests and credit transactions in order to maintain your credit balance and provide transaction history."
        },
        {
          label: "Editor and AI content",
          text: "When you request AI image generation, a bounded excerpt of the poem, your optional visual prompt and text layout (position, direction, width and color) are sent to the chosen provider (Google Gemini or OpenAI). This applies even when you enter a custom visual prompt. Your ordinary editor drafts remain in this browser unless you explicitly save a private cloud project; we do not intentionally persist submitted poem text for AI generation."
        },
        {
          label: "Private cloud projects",
          text: "When you choose to save an editable cloud project, we store its text, layout, fonts, background images, uploaded images and optional preview in Cloudflare R2/D1 under your account ID. Only the authenticated owner can retrieve it through the app; saving does not publish a link. Signing in does not automatically upload drafts. We retain the current cloud snapshot until it is replaced or deleted; failed object deletion is retried during scheduled maintenance. A minimal non-content deletion record remains. Local drafts are separate and may remain in the browser after signing out. Contact us for access or deletion requests."
        },
        {
          label: "Artwork you choose to publish",
          text: "When you explicitly publish a shareable artwork link, we store a flattened image of your artwork, its social-preview image, the title and author you entered, and the creation time, selected expiry and measured storage size on Cloudflare R2/D1, including an optional thumbnail. This publication is publicly accessible to anyone with the link. Publishing does not upload your editable editor project."
        },
        {
          label: "Shares saved to your account",
          text: "If you are signed in when you publish, or later choose to add shares from this browser to your account, we link those shares to your account ID so you can list and remove them on any device. Shares published while signed out are not linked to any account."
        },
        {
          label: "Public gallery",
          text: "If you choose to submit a permanent share from your account to the public gallery, we record that request and our review decision. Reviewers can see which account submitted it. An approved artwork, with its title and author, is listed at inkpoem.com/gallery, where anyone can browse it without the link. You can withdraw it from the gallery at any time without revoking the share."
        },
        {
          label: "Reports",
          text: "When a visitor reports a shared artwork, we store the reason they chose and a pseudonymous identifier computed with a secret key from the artwork and their network address (for IPv6, the network prefix), so one visitor counts once. We do not store the address itself. Reports are deleted once we have reviewed them, when the share is revoked, or after 90 days at the latest."
        },
        {
          label: "Publishing abuse protection",
          text: "We use a secret-keyed, pseudonymous network identifier (IPv4 address or IPv6 /64 prefix) for temporary publishing and unknown-link cancellation rate limits; expired counters are periodically deleted. Aggregate daily upload counts, storage sizes and sampled publication outcomes are used for capacity control and weekly operational reporting and retained for up to 90 days. We do not store raw network addresses in these counters."
        }
      ]
    },
    {
      title: "How We Use Your Information",
      paragraphs: [],
      bullets: [
        {
          text: "To authenticate you and manage your account"
        },
        {
          text: "To process payments and maintain your credit balance"
        },
        {
          text: "To generate AI images based on your input"
        },
        {
          text: "To display your transaction history"
        },
        {
          text: "To improve the reliability and performance of the service"
        },
        {
          text: "To serve public artwork you deliberately publish and generate its share-preview metadata"
        },
        {
          text: "To enforce publication rate, expiration and account storage limits"
        },
        {
          text: "To review gallery submissions and reports about published artwork"
        }
      ]
    },
    {
      title: "Third-Party Services",
      paragraphs: [
        {
          text: "We rely on the following third-party services, each governed by their own privacy policies:"
        }
      ],
      bullets: [
        {
          label: "Clerk",
          text: "Authentication and user management"
        },
        {
          label: "Stripe",
          text: "Payment processing"
        },
        {
          label: "Cloudflare",
          text: "Hosting, edge computing, D1 database and private R2 storage for published artwork snapshots and explicitly saved editable projects"
        },
        {
          label: "Google Gemini",
          text: "AI image generation"
        },
        {
          label: "OpenAI",
          text: "AI image generation"
        }
      ]
    },
    {
      title: "Data Retention",
      paragraphs: [
        {
          text: "We retain account and transaction records for account and billing operations. You can request access or deletion by contacting us, subject to applicable recordkeeping requirements."
        },
        {
          text: "Published artworks remain available until the selected expiry or until you revoke their share, from your account if the share is linked to it, or otherwise using the private deletion capability saved in the publishing browser or independently backed up by you. Do not include that key in a publicly shared link. Expiration or revocation removes public access; the title and author are cleared during revocation or scheduled expiry cleanup. We delete the corresponding artwork images from storage, retrying failed deletions during scheduled maintenance; a non-content revocation tombstone remains in the database. Copies already downloaded by visitors or cached by third-party social platforms cannot be recalled."
        }
      ]
    },
    {
      title: "Cookies",
      paragraphs: [
        {
          text: "Authentication sessions use cookies and similar technologies required by Clerk. We use browser local storage for editor drafts and language preferences. Your anonymous share history, link identifiers and private deletion capabilities are saved in this browser's IndexedDB before uploading artwork, including pending publication attempts; existing localStorage share credentials are migrated when available. This local browser database is not encrypted or synchronized across devices, and clearing site data can remove it. You can independently back up a private deletion capability to revoke an artwork from another browser. We do not use these items for advertising or third-party tracking."
        }
      ]
    },
    {
      title: "Your Rights",
      paragraphs: [
        {
          text: "Depending on your location, you may have the right to access, correct, or delete your personal data. To exercise these rights, please contact us at the email below."
        }
      ]
    }
  ],
  contactTitle: "Contact",
  contactBefore: "If you have any questions about this Privacy Policy, please contact us at ",
  contactAfter: "."
};
const zhCN: PrivacyCopy = {
  locale: "zh-CN",
  title: "隐私政策",
  description: "了解 InkPoem 如何收集、使用和保护你的个人数据。",
  effectiveDate: "生效日期：2026 年 10 月 28 日",
  sections: [
    {
      title: "概述",
      paragraphs: [
        {
          text: "InkPoem（以下简称“我们”）致力于保护你的隐私。本政策说明你在使用 inkpoem.com 时，我们收集哪些信息、如何使用这些信息，以及你对个人数据享有的权利。"
        }
      ]
    },
    {
      title: "我们收集的信息",
      paragraphs: [
        {
          label: "账户信息",
          text: "登录时，我们通过身份验证服务提供商 Clerk 收集你的电子邮件地址和唯一用户 ID。我们不会存储密码。"
        },
        {
          label: "付款信息",
          text: "购买交易由 Stripe 处理。我们不会存储你的银行卡号或付款详情；Stripe 根据其自身的隐私政策处理所有付款数据。"
        },
        {
          label: "使用数据",
          text: "我们存储 AI 生成请求和积分交易记录，以维护你的积分余额并提供交易历史。"
        },
        {
          label: "编辑器与 AI 内容",
          text: "请求 AI 图片生成时，限长的诗词摘录、可选的画面提示词及文字布局（位置、方向、宽度和颜色）会发送给所选服务提供商（Google Gemini 或 OpenAI）。即使填写了自定义提示词，也会发送这些上下文。普通编辑器草稿保存在当前浏览器中，除非你主动保存私人云端作品；我们不会有意持久保存为 AI 生成提交的诗词文本。"
        },
        {
          label: "私人云端作品",
          text: "当你主动保存可编辑的云端作品时，我们会将文字、排版、字体、背景图片、上传图片及可选预览保存在 Cloudflare R2/D1，并关联你的账户 ID。只有经过身份验证的所有者可通过应用读取，保存不会发布分享链接。登录不会自动上传草稿。我们保留当前云端快照，直至其被替换或删除；定期维护会重试失败的对象删除操作。数据库保留不含作品内容的最小删除记录。本地草稿与云端作品分开，退出登录后仍可能保留在浏览器中。如需访问或删除数据，请联系我们。"
        },
        {
          label: "你选择发布的作品",
          text: "当你明确发布可分享的作品链接时，我们会在 Cloudflare R2/D1 中存储作品的合成图片、社交分享预览图、你输入的标题和作者，以及创建时间、选定的有效期和实际存储大小（含可选缩略图）。任何拥有链接的人都可以访问该作品。发布操作不会上传你的可编辑项目。"
        },
        {
          label: "保存至账户的分享",
          text: "如果你发布时已登录，或之后选择将此浏览器中的分享添加至账户，我们会将这些分享与你的账户 ID 关联，以便你在任何设备上查看列表并移除它们。未登录时发布的分享不会与任何账户关联。"
        },
        {
          label: "公开图库",
          text: "如果你选择将账户中的永久分享提交到公开图库，我们会记录该申请及审核决定。审核人员可以看到提交申请的账户。审核通过的作品及其标题和作者会显示在 inkpoem.com/gallery，任何人都可以无需链接直接浏览。你可以随时将作品从图库撤下，而不必撤销分享链接。"
        },
        {
          label: "举报",
          text: "当访客举报分享作品时，我们会存储其选择的举报原因，以及使用密钥根据作品和访客网络地址（IPv6 则为网络前缀）计算出的假名化标识符，使同一访客只计一次。我们不会存储网络地址本身。举报记录会在审核完成、分享被撤销或最迟 90 天后删除。"
        },
        {
          label: "防止发布滥用",
          text: "我们使用密钥计算的假名化网络标识符（IPv4 地址或 IPv6 /64 前缀），对发布和未知链接取消操作实施临时频率限制；过期计数定期删除。全站容量控制和每周运营汇总使用每日上传数量、存储大小及抽样发布结果的汇总统计，保留最多 90 天。计数中不存储原始网络地址。"
        }
      ]
    },
    {
      title: "我们如何使用你的信息",
      paragraphs: [],
      bullets: [
        {
          text: "验证你的身份并管理账户"
        },
        {
          text: "处理付款并维护积分余额"
        },
        {
          text: "根据你的输入生成 AI 图片"
        },
        {
          text: "显示交易历史"
        },
        {
          text: "提高服务的可靠性和性能"
        },
        {
          text: "提供你主动发布的公开作品并生成分享预览元数据"
        },
        {
          text: "执行发布频率、有效期和账户存储配额限制"
        },
        {
          text: "审核图库投稿和有关已发布作品的举报"
        }
      ]
    },
    {
      title: "第三方服务",
      paragraphs: [
        {
          text: "我们依赖以下第三方服务，各服务均适用其自身的隐私政策："
        }
      ],
      bullets: [
        {
          label: "Clerk",
          text: "身份验证与用户管理"
        },
        {
          label: "Stripe",
          text: "付款处理"
        },
        {
          label: "Cloudflare",
          text: "托管、边缘计算、D1 数据库以及用于公开作品快照和主动保存的可编辑项目的私有 R2 存储"
        },
        {
          label: "Google Gemini",
          text: "AI 图片生成"
        },
        {
          label: "OpenAI",
          text: "AI 图片生成"
        }
      ]
    },
    {
      title: "数据保留",
      paragraphs: [
        {
          text: "我们保留账户和交易记录，以支持账户及计费业务。在适用的记录保存要求允许的范围内，你可以联系我们，申请访问或删除相关数据。"
        },
        {
          text: "已发布作品在选定的有效期内保持可访问，直至到期或你撤销分享：如果分享已关联账户，可以从账户中撤销；否则，可使用发布时保存在浏览器中或由你自行备份的私有删除凭证。请勿将此密钥包含在公开分享的链接中。到期或撤销会移除公开访问权限，并在撤销或定期到期清理时清除已存储的标题和作者。我们会从存储中删除相应的作品图片，并在定期维护时重试失败的删除操作；数据库中会保留不含作品内容的撤销标记。访客已经下载的副本或第三方社交平台已经缓存的副本无法收回。"
        }
      ]
    },
    {
      title: "Cookie 与本地存储",
      paragraphs: [
        {
          text: "身份验证会话使用 Clerk 所需的 Cookie 和类似技术。我们使用浏览器的本地存储保存编辑器草稿和语言偏好。匿名分享历史、链接标识符和私有删除凭证（包括尚待完成的发布尝试）会在上传作品之前保存在当前浏览器的 IndexedDB 中；如果存在原有的 localStorage 分享凭证，也会进行迁移。此本地浏览器数据库未经加密，也不会在不同设备间同步，清除站点数据可能会将其删除。你可以自行备份私有删除凭证，以便在另一浏览器中撤销作品。我们不会将这些信息用于广告或第三方跟踪。"
        }
      ]
    },
    {
      title: "你的权利",
      paragraphs: [
        {
          text: "根据你所在地区的法律，你可能享有访问、更正或删除个人数据的权利。如需行使这些权利，请通过下方电子邮件联系我们。"
        }
      ]
    }
  ],
  contactTitle: "联系我们",
  contactBefore: "如对本隐私政策有任何疑问，请发送电子邮件至 ",
  contactAfter: "。"
};
const zhTW: PrivacyCopy = {
  locale: "zh-TW",
  title: "隱私政策",
  description: "了解 InkPoem 如何收集、使用及保護你的個人資料。",
  effectiveDate: "生效日期：2026 年 10 月 28 日",
  sections: [
    {
      title: "概述",
      paragraphs: [
        {
          text: "InkPoem（以下簡稱「我們」）致力於保護你的隱私。本政策說明你在使用 inkpoem.com 時，我們收集哪些資訊、如何使用這些資訊，以及你對個人資料享有的權利。"
        }
      ]
    },
    {
      title: "我們收集的資訊",
      paragraphs: [
        {
          label: "帳戶資訊",
          text: "登入時，我們透過身分驗證服務供應商 Clerk 收集你的電子郵件地址及唯一使用者 ID。我們不會儲存密碼。"
        },
        {
          label: "付款資訊",
          text: "購買交易由 Stripe 處理。我們不會儲存你的卡號或付款詳細資料；Stripe 依其自身的隱私政策處理所有付款資料。"
        },
        {
          label: "使用資料",
          text: "我們儲存 AI 生成請求及點數交易紀錄，以維護你的點數餘額並提供交易歷史。"
        },
        {
          label: "編輯器與 AI 內容",
          text: "要求 AI 圖片生成時，限長的詩詞摘錄、可選的畫面提示詞及文字布局（位置、方向、寬度和顏色）會傳送給所選服務供應商（Google Gemini 或 OpenAI）。即使填寫自訂提示詞，也會傳送這些上下文。一般編輯器草稿保留在目前的瀏覽器中，除非你主動儲存私人雲端作品；我們不會刻意持久儲存為 AI 生成而提交的詩詞文字。"
        },
        {
          label: "私人雲端作品",
          text: "當你主動儲存可編輯的雲端作品時，我們會將文字、排版、字型、背景圖片、上傳圖片及選用預覽儲存在 Cloudflare R2/D1，並關聯你的帳戶 ID。只有經過身分驗證的所有者可透過應用程式讀取，儲存不會發佈分享連結。登入不會自動上傳草稿。我們保留目前雲端快照，直至被取代或刪除；定期維護會重試失敗的物件刪除操作。資料庫保留不含作品內容的最小刪除紀錄。本機草稿與雲端作品分開，登出後仍可能保留在瀏覽器中。如需存取或刪除資料，請聯絡我們。"
        },
        {
          label: "你選擇發佈的作品",
          text: "當你明確發佈可分享的作品連結時，我們會在 Cloudflare R2/D1 中儲存作品的合成圖片、社群分享預覽圖、你輸入的標題和作者，以及建立時間、選定的有效期限和實際儲存大小（含選用縮圖）。任何擁有連結的人都可以存取該作品。發佈不會上傳你的可編輯專案。"
        },
        {
          label: "儲存至帳戶的分享",
          text: "如果你發佈時已登入，或之後選擇將此瀏覽器中的分享加入帳戶，我們會將這些分享與你的帳戶 ID 關聯，讓你可以在任何裝置上查看列表並移除它們。未登入時發佈的分享不會與任何帳戶關聯。"
        },
        {
          label: "公開圖庫",
          text: "如果你選擇將帳戶中的永久分享提交至公開圖庫，我們會記錄該申請及審核決定。審核人員可以看到提交申請的帳戶。審核通過的作品及其標題和作者會顯示在 inkpoem.com/gallery，任何人都可以不必持有連結直接瀏覽。你可以隨時將作品從圖庫撤下，而無須撤銷分享連結。"
        },
        {
          label: "檢舉",
          text: "當訪客檢舉分享作品時，我們會儲存其選擇的檢舉原因，以及使用密鑰依作品和訪客網路位址（IPv6 則為網路前綴）計算出的假名化識別碼，使同一訪客只計一次。我們不會儲存網路位址本身。檢舉紀錄會在審核完成、分享被撤銷或最遲 90 天後刪除。"
        },
        {
          label: "防止發佈濫用",
          text: "我們使用密鑰計算的假名化網路識別碼（IPv4 位址或 IPv6 /64 前綴），對發佈和未知連結取消操作實施暫時頻率限制；過期計數定期刪除。全站容量控制與每週營運摘要使用每日上傳數量、儲存大小及抽樣發布結果的彙總統計，保留最多 90 天。計數中不儲存原始網路位址。"
        }
      ]
    },
    {
      title: "我們如何使用你的資訊",
      paragraphs: [],
      bullets: [
        {
          text: "驗證你的身分並管理帳戶"
        },
        {
          text: "處理付款並維護點數餘額"
        },
        {
          text: "依你的輸入生成 AI 圖片"
        },
        {
          text: "顯示交易歷史"
        },
        {
          text: "提升服務的可靠性與效能"
        },
        {
          text: "提供你主動發佈的公開作品並生成分享預覽中繼資料"
        },
        {
          text: "執行發佈頻率、有效期限和帳戶儲存配額限制"
        },
        {
          text: "審核圖庫投稿與有關已發佈作品的檢舉"
        }
      ]
    },
    {
      title: "第三方服務",
      paragraphs: [
        {
          text: "我們依賴以下第三方服務，各服務均適用其自身的隱私政策："
        }
      ],
      bullets: [
        {
          label: "Clerk",
          text: "身分驗證與使用者管理"
        },
        {
          label: "Stripe",
          text: "付款處理"
        },
        {
          label: "Cloudflare",
          text: "主機代管、邊緣運算、D1 資料庫以及用於公開作品快照和主動儲存的可編輯專案的私有 R2 儲存空間"
        },
        {
          label: "Google Gemini",
          text: "AI 圖片生成"
        },
        {
          label: "OpenAI",
          text: "AI 圖片生成"
        }
      ]
    },
    {
      title: "資料保留",
      paragraphs: [
        {
          text: "我們保留帳戶和交易紀錄，以支援帳戶及計費業務。在適用的紀錄保存要求允許的範圍內，你可以聯絡我們，申請存取或刪除相關資料。"
        },
        {
          text: "已發佈作品在選定的有效期限內保持可存取，直至到期或你撤銷分享：如果分享已關聯帳戶，可以從帳戶中撤銷；否則，可使用發佈時儲存在瀏覽器中或由你自行備份的私有刪除憑證。請勿將此金鑰包含在公開分享的連結中。到期或撤銷會移除公開存取權限，並在撤銷或定期到期清理時清除已儲存的標題和作者。我們會從儲存空間刪除相應的作品圖片，並在定期維護時重試失敗的刪除操作；資料庫中會保留不含作品內容的撤銷標記。訪客已經下載的副本或第三方社群平台已快取的副本無法收回。"
        }
      ]
    },
    {
      title: "Cookie 與本機儲存",
      paragraphs: [
        {
          text: "身分驗證工作階段使用 Clerk 所需的 Cookie 和類似技術。我們使用瀏覽器的本機儲存保存編輯器草稿及語言偏好。匿名分享歷史、連結識別碼和私有刪除憑證（包括尚待完成的發佈嘗試）會在上傳作品之前儲存在目前瀏覽器的 IndexedDB 中；如果存在原有的 localStorage 分享憑證，也會進行移轉。此本機瀏覽器資料庫未加密，也不會在不同裝置間同步，清除網站資料可能會將其刪除。你可以自行備份私有刪除憑證，以便在另一個瀏覽器中撤銷作品。我們不會將這些資訊用於廣告或第三方追蹤。"
        }
      ]
    },
    {
      title: "你的權利",
      paragraphs: [
        {
          text: "依你所在區域的法律，你可能享有存取、更正或刪除個人資料的權利。如需行使這些權利，請透過下方電子郵件聯絡我們。"
        }
      ]
    }
  ],
  contactTitle: "聯絡我們",
  contactBefore: "如對本隱私政策有任何疑問，請寄送電子郵件至 ",
  contactAfter: "。"
};

// Other policy translations are not available yet. Keep the complete English
// policy instead of falling back section-by-section to a mixed-language text.
export function getPrivacyCopy(language: Language): PrivacyCopy {
  if (language === 'zh-CN') return zhCN;
  if (language === 'zh-TW') return zhTW;
  return en;
}
