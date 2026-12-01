import type { Language } from '../translations';

interface CreatorCopy {
  heading: string;
  free: string;
  templates: string;
  expires: string;
  expired: string;
  upgrade: string;
  overLimit: string;
  loadFailed: string;
  retry: string;
}

export const creatorCopy: Record<Language, CreatorCopy> = {
  en: {
    heading: 'Creator benefits', free: 'Free account', templates: 'Cloud templates',
    expires: 'Valid until', expired: 'Expired on',
    upgrade: 'Any one-time credit purchase unlocks or renews 12 months of Creator, with up to 200 cloud templates. No subscription or automatic renewal.',
    overLimit: 'Your existing templates are kept. Delete templates to get below your limit before saving more.',
    loadFailed: 'Could not load your Creator benefits.', retry: 'Retry benefits',
  },
  'zh-CN': {
    heading: '创作者权益', free: '免费账户', templates: '云端模板',
    expires: '有效期至', expired: '已到期',
    upgrade: '任意一次性积分充值均可解锁或续期 12 个月 Creator 权益，最多保存 200 个云端模板。无需订阅，不自动续费。',
    overLimit: '已有模板均保留。请删除部分模板，使数量低于配额后再保存新模板。',
    loadFailed: '暂时无法读取创作者权益。', retry: '重新加载权益',
  },
  'zh-TW': {
    heading: '創作者權益', free: '免費帳戶', templates: '雲端範本',
    expires: '有效期限至', expired: '已到期',
    upgrade: '任何一次性點數儲值均可解鎖或續期 12 個月 Creator 權益，最多儲存 200 個雲端範本。無需訂閱，不自動續約。',
    overLimit: '既有範本均保留。請刪除部分範本，使數量低於配額後再儲存新範本。',
    loadFailed: '暫時無法讀取創作者權益。', retry: '重新載入權益',
  },
  ja: {
    heading: 'Creator 特典', free: '無料アカウント', templates: 'クラウドテンプレート',
    expires: '有効期限', expired: '期限切れ',
    upgrade: 'クレジットの都度購入で Creator 特典が12か月有効になり、最大200件のクラウドテンプレートを保存できます。定期購入・自動更新はありません。',
    overLimit: '既存のテンプレートは保持されます。新規保存の前に件数を上限未満に減らしてください。',
    loadFailed: 'Creator 特典を読み込めませんでした。', retry: '再読み込み',
  },
  ko: {
    heading: 'Creator 혜택', free: '무료 계정', templates: '클라우드 템플릿',
    expires: '유효 기간', expired: '만료일',
    upgrade: '일회성 크레딧 구매로 12개월 Creator 혜택을 시작하거나 갱신하고 클라우드 템플릿을 최대 200개 저장할 수 있습니다. 구독이나 자동 갱신은 없습니다.',
    overLimit: '기존 템플릿은 유지됩니다. 새 템플릿을 저장하려면 개수를 한도 미만으로 줄이세요.',
    loadFailed: 'Creator 혜택을 불러오지 못했습니다.', retry: '다시 불러오기',
  },
  es: {
    heading: 'Ventajas de Creator', free: 'Cuenta gratuita', templates: 'Plantillas en la nube',
    expires: 'Válido hasta', expired: 'Caducó el',
    upgrade: 'Cualquier compra puntual de créditos activa o renueva Creator durante 12 meses, con hasta 200 plantillas en la nube. Sin suscripción ni renovación automática.',
    overLimit: 'Conservas tus plantillas existentes. Elimina algunas hasta quedar por debajo del límite antes de guardar más.',
    loadFailed: 'No se pudieron cargar tus ventajas de Creator.', retry: 'Volver a cargar',
  },
  fr: {
    heading: 'Avantages Creator', free: 'Compte gratuit', templates: 'Modèles dans le cloud',
    expires: 'Valable jusqu’au', expired: 'Expiré le',
    upgrade: 'Tout achat ponctuel de crédits active ou renouvelle Creator pour 12 mois, avec jusqu’à 200 modèles dans le cloud. Sans abonnement ni renouvellement automatique.',
    overLimit: 'Vos modèles existants sont conservés. Supprimez-en pour repasser sous la limite avant un nouvel enregistrement.',
    loadFailed: 'Impossible de charger vos avantages Creator.', retry: 'Réessayer',
  },
  de: {
    heading: 'Creator-Vorteile', free: 'Kostenloses Konto', templates: 'Cloud-Vorlagen',
    expires: 'Gültig bis', expired: 'Abgelaufen am',
    upgrade: 'Jeder einmalige Guthabenkauf aktiviert oder verlängert Creator um 12 Monate mit bis zu 200 Cloud-Vorlagen. Kein Abonnement, keine automatische Verlängerung.',
    overLimit: 'Vorhandene Vorlagen bleiben erhalten. Löschen Sie Vorlagen, bis die Anzahl unter dem Limit liegt, bevor Sie weitere speichern.',
    loadFailed: 'Creator-Vorteile konnten nicht geladen werden.', retry: 'Erneut laden',
  },
};
