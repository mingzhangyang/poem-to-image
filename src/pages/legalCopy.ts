import type { Language } from '../translations';

// Revision date is NOT the formal effective date. Owner sign-off is required.
export const LEGAL_UPDATED_DATE = '2026-12-02';
export const LEGAL_EFFECTIVE_DATE: Record<'privacy' | 'terms', string | null> = { privacy: null, terms: null };

export interface PolicySection { id: string; title: string; paragraphs: string[] }
export interface PolicyCopy {
  locale: Language; title: string; description: string; sections: PolicySection[];
  updatedLabel: string; effectiveLabel: string; pending: string; draft: string;
  contactTitle: string; contactBefore: string; contactAfter: string;
}
type Labels = [string,string,string,string,string,string,string,string,string,string,string];
const labels: Record<Language, Labels> = {
  "en": [
    "Privacy Policy",
    "Terms of Service",
    "How InkPoem handles account data, private projects, public shares, payments and AI.",
    "Proposed terms for free creation, Creator benefits, credits and sharing.",
    "Updated",
    "Formal effective date",
    "Pending owner approval",
    "Proposed revision — not yet formally effective. It describes implemented features and does not establish new legal or commercial commitments.",
    "Contact",
    "For questions, access, correction or deletion requests, contact ",
    "."
  ],
  "zh-CN": [
    "隐私政策",
    "服务条款",
    "了解 InkPoem 如何处理账户、私人作品、公开分享、支付及 AI 数据。",
    "InkPoem 免费创作、Creator 权益、积分与分享的拟议条款。",
    "更新日期",
    "正式生效日期",
    "待所有者审核确认",
    "拟议修订版，尚未正式生效。本页说明已实现的功能，不构成新增法律或商业承诺。",
    "联系我们",
    "如有疑问或需申请访问、更正、删除数据，请联系 ",
    "。"
  ],
  "zh-TW": [
    "隱私政策",
    "服務條款",
    "了解 InkPoem 如何處理帳戶、私人作品、公開分享、付款及 AI 資料。",
    "InkPoem 免費創作、Creator 權益、點數與分享的擬議條款。",
    "更新日期",
    "正式生效日期",
    "待所有者審核確認",
    "擬議修訂版，尚未正式生效。本頁說明已實作的功能，不構成新增法律或商業承諾。",
    "聯絡我們",
    "如有疑問或需申請存取、更正、刪除資料，請聯絡 ",
    "。"
  ],
  "ja": [
    "プライバシーポリシー",
    "利用規約",
    "InkPoem のアカウント、非公開作品、公開共有、決済、AI の取り扱い。",
    "無料制作、Creator 特典、クレジット、共有に関する規約案。",
    "更新日",
    "正式発効日",
    "所有者の承認待ち",
    "改訂案であり、正式には未発効です。実装済みの機能を説明するもので、新たな法的・商業的約束を定めません。",
    "お問い合わせ",
    "ご質問、アクセス・訂正・削除のご依頼は ",
    " までご連絡ください。"
  ],
  "ko": [
    "개인정보 처리방침",
    "서비스 이용약관",
    "InkPoem의 계정, 비공개 작품, 공개 공유, 결제 및 AI 데이터 처리 안내.",
    "무료 창작, Creator 혜택, 크레딧 및 공유에 관한 이용약관 초안.",
    "업데이트 날짜",
    "공식 시행일",
    "소유자 승인 대기 중",
    "개정 초안이며 아직 공식 시행되지 않았습니다. 구현된 기능을 설명하며 새로운 법적 또는 상업적 약속을 정하지 않습니다.",
    "문의",
    "질문, 열람·정정·삭제 요청은 ",
    "으로 문의하세요."
  ],
  "es": [
    "Política de privacidad",
    "Términos del servicio",
    "Cómo InkPoem trata cuentas, proyectos privados, publicaciones, pagos e IA.",
    "Propuesta de términos para creación gratuita, ventajas Creator, créditos y publicación.",
    "Actualización",
    "Fecha de entrada en vigor",
    "Pendiente de aprobación del titular",
    "Propuesta de revisión, aún no vigente formalmente. Describe funciones implementadas sin crear nuevos compromisos jurídicos o comerciales.",
    "Contacto",
    "Para consultas o solicitudes de acceso, rectificación o eliminación, escribe a ",
    "."
  ],
  "fr": [
    "Politique de confidentialité",
    "Conditions d’utilisation",
    "Traitement des comptes, projets privés, partages publics, paiements et IA par InkPoem.",
    "Projet de conditions pour création gratuite, Creator, crédits et partages.",
    "Mise à jour",
    "Date d’entrée en vigueur",
    "En attente de validation du propriétaire",
    "Projet de révision non encore entré en vigueur. Il décrit les fonctions mises en œuvre sans créer de nouveaux engagements juridiques ou commerciaux.",
    "Contact",
    "Pour une question ou demande d’accès, de rectification ou de suppression, écrivez à ",
    "."
  ],
  "de": [
    "Datenschutzerklärung",
    "Nutzungsbedingungen",
    "Wie InkPoem Konten, private Projekte, öffentliche Freigaben, Zahlungen und KI verarbeitet.",
    "Entwurf für kostenlose Gestaltung, Creator-Vorteile, Guthaben und Freigaben.",
    "Aktualisiert",
    "Datum des Inkrafttretens",
    "Freigabe durch den Betreiber ausstehend",
    "Überarbeitungsentwurf, noch nicht offiziell in Kraft. Er beschreibt umgesetzte Funktionen und begründet keine neuen rechtlichen oder kommerziellen Zusagen.",
    "Kontakt",
    "Bei Fragen oder Anträgen auf Auskunft, Berichtigung oder Löschung wenden Sie sich an ",
    "."
  ]
};
export const LEGAL_LANGUAGE_NAMES: Record<Language,string> = {
  en: 'English', 'zh-CN': '简体中文', 'zh-TW': '繁體中文', ja: '日本語',
  ko: '한국어', es: 'Español', fr: 'Français', de: 'Deutsch',
};
export const PRIVACY_SECTION_IDS = ['overview','collection','use','providers','retention','local','rights'] as const;
export const TERMS_SECTION_IDS = ['scope','purchase','credits','rights','content','limits','refunds'] as const;
export function policyCopy(locale: Language, kind: 'privacy' | 'terms', sections: [string,...string[]][]): PolicyCopy {
  const [privacy,terms,privacyDescription,termsDescription,updatedLabel,effectiveLabel,pending,draft,contactTitle,contactBefore,contactAfter] = labels[locale];
  const ids = kind === 'privacy' ? PRIVACY_SECTION_IDS : TERMS_SECTION_IDS;
  return {
    locale, title: kind === 'privacy' ? privacy : terms,
    description: kind === 'privacy' ? privacyDescription : termsDescription,
    updatedLabel,effectiveLabel,pending,draft,contactTitle,contactBefore,contactAfter,
    sections: sections.map(([title,...paragraphs],index) => ({ id: ids[index],title,paragraphs })),
  };
}
