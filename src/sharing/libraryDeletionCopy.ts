import type { Language } from '../translations';

const english = {
  actions: 'Artwork actions',
  delete: 'Delete artwork',
  confirmDelete: 'Permanently delete this artwork? It will disappear from your library and the public gallery, and its share link will stop working. This cannot be undone.',
  deleteAction: 'Confirm deletion',
  forget: 'Remove from this device',
  confirmForget: 'Remove the artwork record and private removal key from this browser? This does not delete the online artwork or disable its share link. Without a backup of the key or an owning account, you may lose the ability to delete it online.',
  forgetAction: 'Confirm local removal',
  deleted: 'Artwork deleted.',
  forgotten: 'Artwork removed from this device.',
  forgetFailed: 'Could not remove the local record. Check browser storage and try again.',
};

type Copy = typeof english;

export const libraryDeletionCopy: Record<Language, Copy> = {
  en: english,
  'zh-CN': {
    actions: '作品操作', delete: '删除作品',
    confirmDelete: '永久删除这件作品？它将从作品库和公开图库中移除，分享链接也将失效。此操作无法恢复。',
    deleteAction: '确认删除', forget: '仅从本机移除',
    confirmForget: '删除此浏览器中的作品记录和私人撤销密钥？这不会删除云端作品或使分享链接失效。若未备份密钥且作品不属于任何账户，你可能无法再删除云端作品。',
    forgetAction: '确认本机移除', deleted: '作品已删除。', forgotten: '作品已从本机移除。',
    forgetFailed: '无法移除本地记录。请检查浏览器存储权限后重试。',
  },
  'zh-TW': {
    actions: '作品操作', delete: '刪除作品',
    confirmDelete: '永久刪除這件作品？它將從作品庫與公開圖庫中移除，分享連結也將失效。此操作無法復原。',
    deleteAction: '確認刪除', forget: '僅從本機移除',
    confirmForget: '刪除此瀏覽器中的作品紀錄與私人撤銷金鑰？這不會刪除雲端作品或使分享連結失效。若未備份金鑰且作品不屬於任何帳戶，你可能無法再刪除雲端作品。',
    forgetAction: '確認本機移除', deleted: '作品已刪除。', forgotten: '作品已從本機移除。',
    forgetFailed: '無法移除本機紀錄。請檢查瀏覽器儲存權限後重試。',
  },
  ja: {
    actions: '作品の操作', delete: '作品を削除',
    confirmDelete: '作品を完全に削除しますか？作品庫と公開ギャラリーから削除され、共有リンクも無効になります。元に戻せません。',
    deleteAction: '削除を確定', forget: 'この端末からのみ削除',
    confirmForget: 'このブラウザーの作品記録と削除キーを消去しますか？オンラインの作品や共有リンクは残ります。キーの控えや所有アカウントがなければ、オンライン作品を削除できなくなる可能性があります。',
    forgetAction: '端末からの削除を確定', deleted: '作品を削除しました。', forgotten: 'この端末から作品を削除しました。',
    forgetFailed: 'ローカル記録を削除できません。ブラウザーの保存設定を確認して再試行してください。',
  },
  ko: {
    actions: '작품 관리', delete: '작품 삭제',
    confirmDelete: '이 작품을 영구 삭제할까요? 작품 보관함과 공개 갤러리에서 제거되고 공유 링크도 만료됩니다. 되돌릴 수 없습니다.',
    deleteAction: '삭제 확인', forget: '이 기기에서만 제거',
    confirmForget: '이 브라우저의 작품 기록과 비공개 삭제 키를 지울까요? 온라인 작품과 공유 링크는 그대로 유지됩니다. 키 백업이나 소유 계정이 없으면 온라인 작품을 삭제하지 못할 수 있습니다.',
    forgetAction: '기기에서 제거 확인', deleted: '작품을 삭제했습니다.', forgotten: '이 기기에서 작품을 제거했습니다.',
    forgetFailed: '로컬 기록을 제거하지 못했습니다. 브라우저 저장 설정을 확인하고 다시 시도하세요.',
  },
  es: {
    actions: 'Acciones de la obra', delete: 'Eliminar obra',
    confirmDelete: '¿Eliminar esta obra de forma permanente? Desaparecerá de la biblioteca y de la galería pública, y su enlace dejará de funcionar. No se puede deshacer.',
    deleteAction: 'Confirmar eliminación', forget: 'Quitar solo de este dispositivo',
    confirmForget: '¿Borrar el registro de la obra y su clave privada de este navegador? La obra en línea y su enlace seguirán disponibles. Sin una copia de la clave o una cuenta propietaria, podrías perder la posibilidad de eliminarla en línea.',
    forgetAction: 'Confirmar eliminación local', deleted: 'Obra eliminada.', forgotten: 'Obra quitada de este dispositivo.',
    forgetFailed: 'No se pudo quitar el registro local. Comprueba el almacenamiento del navegador y vuelve a intentarlo.',
  },
  fr: {
    actions: 'Actions de l’œuvre', delete: 'Supprimer l’œuvre',
    confirmDelete: 'Supprimer définitivement cette œuvre ? Elle disparaîtra de la bibliothèque et de la galerie publique, et son lien ne fonctionnera plus. Cette action est irréversible.',
    deleteAction: 'Confirmer la suppression', forget: 'Retirer uniquement de cet appareil',
    confirmForget: 'Effacer la fiche de l’œuvre et sa clé privée de ce navigateur ? L’œuvre en ligne et son lien resteront accessibles. Sans sauvegarde de la clé ni compte propriétaire, vous pourriez ne plus pouvoir supprimer l’œuvre en ligne.',
    forgetAction: 'Confirmer le retrait local', deleted: 'Œuvre supprimée.', forgotten: 'Œuvre retirée de cet appareil.',
    forgetFailed: 'Impossible de retirer la fiche locale. Vérifiez le stockage du navigateur et réessayez.',
  },
  de: {
    actions: 'Werkaktionen', delete: 'Werk löschen',
    confirmDelete: 'Dieses Werk dauerhaft löschen? Es verschwindet aus der Bibliothek und der öffentlichen Galerie; der Freigabelink wird ungültig. Dies kann nicht rückgängig gemacht werden.',
    deleteAction: 'Löschen bestätigen', forget: 'Nur von diesem Gerät entfernen',
    confirmForget: 'Den lokalen Eintrag und privaten Löschschlüssel aus diesem Browser entfernen? Das Online-Werk und der Link bleiben verfügbar. Ohne gesicherten Schlüssel oder Eigentümerkonto kannst du das Online-Werk möglicherweise nicht mehr löschen.',
    forgetAction: 'Lokales Entfernen bestätigen', deleted: 'Werk gelöscht.', forgotten: 'Werk von diesem Gerät entfernt.',
    forgetFailed: 'Der lokale Eintrag konnte nicht entfernt werden. Prüfe den Browserspeicher und versuche es erneut.',
  },
};
