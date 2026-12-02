import type { Language } from '../translations';

interface ClosureCopy { heading: string; backup: string; contact: string; frozen: string }
export const accountClosureCopy: Record<Language, ClosureCopy> = {
  en: {
    heading: 'Account closure and data deletion',
    backup: 'Before requesting closure, open My Works and export the current and any historical versions you want to keep, download public artwork, and preserve anonymous share removal keys and local drafts.',
    contact: 'Contact support to request verified account closure. Do not delete your Clerk profile first. Identity deletion alone does not delete cloud data. Account features may become unavailable once closure is registered; local creation remains available. There is no automatic deletion deadline.',
    frozen: 'Account closure is pending. Contact support; local creation remains available.',
  },
  'zh-CN': {
    heading: '账户注销与数据删除',
    backup: '申请注销前，请在我的作品中打开并导出希望保留的当前作品和历史版本，下载公开作品，并备份匿名分享撤销凭证及本地草稿。',
    contact: '请联系支持申请经核验的账户注销，不要先删除 Clerk 身份资料。仅删除认证身份不会删除云端数据。注销登记后账户功能可能不可用，本地创作不受影响。目前不设自动删除时限。',
    frozen: '账户注销处理中，请联系支持；仍可本地创作。',
  },
  'zh-TW': {
    heading: '帳戶註銷與資料刪除',
    backup: '申請註銷前，請在我的作品中開啟並匯出希望保留的目前作品和歷史版本，下載公開作品，並備份匿名分享撤銷憑證與本機草稿。',
    contact: '請聯絡支援申請經核驗的帳戶註銷，不要先刪除 Clerk 身分資料。僅刪除驗證身分不會刪除雲端資料。註銷登記後帳戶功能可能無法使用，本機創作不受影響。目前不設自動刪除時限。',
    frozen: '帳戶註銷處理中，請聯絡支援；仍可在本機創作。',
  },
  ja: {
    heading: 'アカウント閉鎖とデータ削除',
    backup: '閉鎖を申請する前に、マイ作品で残したい現在版と履歴版を開いて書き出し、公開作品をダウンロードし、匿名共有の削除キーとローカル下書きをバックアップしてください。',
    contact: '本人確認を伴う閉鎖はサポートへご依頼ください。先に Clerk のプロフィールを削除しないでください。認証情報の削除だけではクラウドデータは削除されません。閉鎖登録後はアカウント機能が利用できなくなる場合がありますが、ローカル制作は可能です。自動削除期限は定めていません。',
    frozen: 'アカウント閉鎖の処理中です。サポートへご連絡ください。ローカル制作は可能です。',
  },
  ko: {
    heading: '계정 해지 및 데이터 삭제',
    backup: '해지 요청 전에 내 작품에서 보관할 현재 버전과 이전 버전을 열어 내보내고 공개 작품을 다운로드하며 익명 공유 삭제 키와 로컬 초안을 백업하세요.',
    contact: '본인 확인을 거친 해지는 지원팀에 요청하세요. Clerk 프로필을 먼저 삭제하지 마세요. 인증 정보 삭제만으로 클라우드 데이터가 삭제되지는 않습니다. 해지 등록 후 계정 기능을 이용하지 못할 수 있지만 로컬 창작은 가능합니다. 자동 삭제 기한은 정하지 않습니다.',
    frozen: '계정 해지 처리 중입니다. 지원에 문의하세요. 로컬 창작은 가능합니다.',
  },
  es: {
    heading: 'Cierre de cuenta y eliminación de datos',
    backup: 'Antes de solicitar el cierre, abre y exporta en Mis obras las versiones actuales e históricas que quieras conservar, descarga las obras públicas y respalda las claves de eliminación anónimas y borradores locales.',
    contact: 'Solicita a soporte el cierre verificado. No elimines primero el perfil de Clerk: borrar solo la identidad no elimina los datos cloud. Tras registrar el cierre, las funciones de cuenta pueden quedar inaccesibles; la creación local sigue disponible. No se fija un plazo automático de eliminación.',
    frozen: 'Cierre de cuenta pendiente. Contacta con soporte; puedes seguir creando localmente.',
  },
  fr: {
    heading: 'Fermeture du compte et suppression des données',
    backup: 'Avant de demander la fermeture, ouvrez et exportez dans Mes œuvres les versions actuelles et anciennes à conserver, téléchargez les œuvres publiques et sauvegardez les clés de suppression anonymes et brouillons locaux.',
    contact: 'Demandez une fermeture vérifiée à l’assistance. Ne supprimez pas d’abord le profil Clerk : supprimer uniquement l’identité ne supprime pas les données cloud. Après enregistrement de la fermeture, les fonctions du compte peuvent devenir indisponibles ; la création locale reste possible. Aucun délai automatique de suppression n’est fixé.',
    frozen: 'Fermeture du compte en cours. Contactez l’assistance ; la création locale reste possible.',
  },
  de: {
    heading: 'Kontoschließung und Datenlöschung',
    backup: 'Vor dem Antrag unter Meine Werke die gewünschten aktuellen und historischen Versionen öffnen und exportieren, öffentliche Werke herunterladen und anonyme Löschschlüssel sowie lokale Entwürfe sichern.',
    contact: 'Beantragen Sie beim Support eine verifizierte Kontoschließung. Löschen Sie nicht zuerst das Clerk-Profil: Die Identitätslöschung allein löscht keine Cloud-Daten. Nach Registrierung können Kontofunktionen gesperrt sein; lokale Gestaltung bleibt verfügbar. Keine automatische Löschfrist festgelegt.',
    frozen: 'Kontoschließung läuft. Kontaktieren Sie den Support; lokale Gestaltung bleibt möglich.',
  },
};
