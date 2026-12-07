import type { Language } from '../translations';

interface CreatorCopy {
  heading: string;
  free: string;
  templates: string;
  expires: string;
  expired: string;
  upgrade: string;
  /** Heading above the plan purchase buttons. */
  plans: string;
  overLimit: string;
  loadFailed: string;
  retry: string;
}

export const creatorCopy: Record<Language, CreatorCopy> = {
  en: {
    heading: 'Creator benefits', free: 'Free account', templates: 'Cloud templates',
    expires: 'Valid until', expired: 'Expired on',
    upgrade: "Buy any plan once to unlock or renew 12 months of Creator: more private cloud storage, editable projects, public sharing and up to 200 cloud templates. AI background credits are included. No subscription or automatic renewal.",
    plans: "Get or renew Creator",
    overLimit: 'Your existing templates are kept. Delete templates to get below your limit before saving more.',
    loadFailed: 'Could not load your Creator benefits.', retry: 'Retry benefits',
  },
  'zh-CN': {
    heading: '创作者权益', free: '免费账户', templates: '云端模板',
    expires: '有效期至', expired: '已到期',
    upgrade: "一次性购买任一套餐，即可解锁或续期 12 个月 Creator：更大的私人云端存储、可编辑云端作品、公开分享，以及最多 200 个云端模板；另附赠 AI 背景积分。无需订阅，不自动续费。",
    plans: "开通或续期 Creator",
    overLimit: '已有模板均保留。请删除部分模板，使数量低于配额后再保存新模板。',
    loadFailed: '暂时无法读取创作者权益。', retry: '重新加载权益',
  },
  'zh-TW': {
    heading: '創作者權益', free: '免費帳戶', templates: '雲端範本',
    expires: '有效期限至', expired: '已到期',
    upgrade: "一次性購買任一方案，即可解鎖或續期 12 個月 Creator：更大的私人雲端儲存、可編輯雲端作品、公開分享，以及最多 200 個雲端範本；另附贈 AI 背景點數。無需訂閱，不會自動續訂。",
    plans: "開通或續期 Creator",
    overLimit: '既有範本均保留。請刪除部分範本，使數量低於配額後再儲存新範本。',
    loadFailed: '暫時無法讀取創作者權益。', retry: '重新載入權益',
  },
  ja: {
    heading: 'Creator 特典', free: '無料アカウント', templates: 'クラウドテンプレート',
    expires: '有効期限', expired: '期限切れ',
    upgrade: "いずれかのプランを一度購入すると、Creator を12か月利用・延長できます：より大きな非公開クラウドストレージ、編集可能なクラウド作品、公開共有、最大200個のクラウドテンプレート。AI 背景クレジットも付いています。サブスクリプションや自動更新はありません。",
    plans: "Creator を購入・延長",
    overLimit: '既存のテンプレートは保持されます。新規保存の前に件数を上限未満に減らしてください。',
    loadFailed: 'Creator 特典を読み込めませんでした。', retry: '再読み込み',
  },
  ko: {
    heading: 'Creator 혜택', free: '무료 계정', templates: '클라우드 템플릿',
    expires: '유효 기간', expired: '만료일',
    upgrade: "아무 플랜이나 한 번 구매하면 Creator를 12개월 이용하거나 연장할 수 있습니다: 더 큰 비공개 클라우드 저장공간, 편집 가능한 클라우드 작품, 공개 공유, 최대 200개의 클라우드 템플릿. AI 배경 크레딧도 포함됩니다. 구독이나 자동 갱신은 없습니다.",
    plans: "Creator 시작 또는 연장",
    overLimit: '기존 템플릿은 유지됩니다. 새 템플릿을 저장하려면 개수를 한도 미만으로 줄이세요.',
    loadFailed: 'Creator 혜택을 불러오지 못했습니다.', retry: '다시 불러오기',
  },
  es: {
    heading: 'Ventajas de Creator', free: 'Cuenta gratuita', templates: 'Plantillas en la nube',
    expires: 'Válido hasta', expired: 'Caducó el',
    upgrade: "Compra cualquier plan una vez para activar o renovar 12 meses de Creator: más almacenamiento privado en la nube, proyectos editables, enlaces públicos y hasta 200 plantillas en la nube. Incluye créditos para fondos con IA. Sin suscripción ni renovación automática.",
    plans: "Obtén o renueva Creator",
    overLimit: 'Conservas tus plantillas existentes. Elimina algunas hasta quedar por debajo del límite antes de guardar más.',
    loadFailed: 'No se pudieron cargar tus ventajas de Creator.', retry: 'Volver a cargar',
  },
  fr: {
    heading: 'Avantages Creator', free: 'Compte gratuit', templates: 'Modèles dans le cloud',
    expires: 'Valable jusqu’au', expired: 'Expiré le',
    upgrade: "Achetez une offre une seule fois pour débloquer ou renouveler 12 mois de Creator : plus de stockage cloud privé, des projets modifiables, le partage public et jusqu’à 200 modèles cloud. Des crédits de fonds IA sont inclus. Sans abonnement ni renouvellement automatique.",
    plans: "Obtenir ou renouveler Creator",
    overLimit: 'Vos modèles existants sont conservés. Supprimez-en pour repasser sous la limite avant un nouvel enregistrement.',
    loadFailed: 'Impossible de charger vos avantages Creator.', retry: 'Réessayer',
  },
  de: {
    heading: 'Creator-Vorteile', free: 'Kostenloses Konto', templates: 'Cloud-Vorlagen',
    expires: 'Gültig bis', expired: 'Abgelaufen am',
    upgrade: "Kaufe einmalig einen beliebigen Plan, um 12 Monate Creator freizuschalten oder zu verlängern: mehr privater Cloud-Speicher, bearbeitbare Cloud-Projekte, öffentliches Teilen und bis zu 200 Cloud-Vorlagen. KI-Hintergrund-Credits sind inklusive. Kein Abonnement und keine automatische Verlängerung.",
    plans: "Creator erhalten oder verlängern",
    overLimit: 'Vorhandene Vorlagen bleiben erhalten. Löschen Sie Vorlagen, bis die Anzahl unter dem Limit liegt, bevor Sie weitere speichern.',
    loadFailed: 'Creator-Vorteile konnten nicht geladen werden.', retry: 'Erneut laden',
  },
};
