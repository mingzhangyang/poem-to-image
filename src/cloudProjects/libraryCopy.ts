import type { Language } from '../translations';

interface PrivateLibraryCopy {
  private: string; shared: string; edit: string; delete: string; confirmDelete: string;
  deleteFailed: string; deleteConflict: string; deleted: string; reload: string; loadFailed: string;
  storage: string; projects: string; used: string; reserved: string; cleanup: string; overLimit: string;
  usageFailed: string; manage: string; privateHint: string; create: string;
}
export const privateLibraryCopy: Record<Language, PrivateLibraryCopy> = {
  en: {
    private: 'Private projects', shared: 'Shared artworks', edit: 'Continue editing', delete: 'Delete cloud project',
    confirmDelete: 'Permanently remove this editable cloud project? Your current browser draft and any published images are not deleted.',
    deleteFailed: 'Deletion was not confirmed. Refresh the list or retry the same deletion.', deleteConflict: 'This project changed or is busy. Refresh the list before deleting.',
    deleted: 'Cloud project deleted.', reload: 'Refresh', loadFailed: 'Could not load private projects.',
    storage: 'Private cloud storage', projects: 'Cloud projects', used: 'Saved storage', reserved: 'Pending upload', cleanup: 'Awaiting cleanup',
    overLimit: 'Existing projects remain available. Delete projects or reduce their size to get below the limit before adding more.',
    usageFailed: 'Could not load storage usage.', manage: 'Manage private projects',
    privateHint: 'Editable works saved to your account. Only you can access these through the app.', create: 'Create artwork',
  },
  'zh-CN': {
    private: '私人作品', shared: '分享作品', edit: '继续编辑', delete: '删除云端作品',
    confirmDelete: '永久删除这个可编辑的云端作品？当前浏览器的草稿及已发布图片不会被删除。',
    deleteFailed: '删除结果尚未确认。请刷新列表或重试同一次删除。', deleteConflict: '作品已修改或正在保存，请刷新列表后再删除。',
    deleted: '云端作品已删除。', reload: '刷新', loadFailed: '暂时无法加载私人作品。',
    storage: '私人云端存储', projects: '云端作品数量', used: '已保存用量', reserved: '正在上传', cleanup: '待清理',
    overLimit: '已有作品仍可使用。请删除作品或缩小作品以回到配额以内，再新增作品。',
    usageFailed: '暂时无法读取存储用量。', manage: '管理私人作品',
    privateHint: '保存在账户中的可编辑作品，仅你可通过应用访问。', create: '创作作品',
  },
  'zh-TW': {
    private: '私人作品', shared: '分享作品', edit: '繼續編輯', delete: '刪除雲端作品',
    confirmDelete: '永久刪除此可編輯的雲端作品？目前瀏覽器的草稿及已發佈圖片不會被刪除。',
    deleteFailed: '刪除結果尚未確認。請重新整理清單或重試同一次刪除。', deleteConflict: '作品已修改或正在儲存，請重新整理清單後再刪除。',
    deleted: '雲端作品已刪除。', reload: '重新整理', loadFailed: '暫時無法載入私人作品。',
    storage: '私人雲端儲存空間', projects: '雲端作品數量', used: '已儲存用量', reserved: '正在上傳', cleanup: '待清理',
    overLimit: '既有作品仍可使用。請刪除或縮小作品以回到配額內，再新增作品。',
    usageFailed: '暫時無法讀取儲存用量。', manage: '管理私人作品',
    privateHint: '儲存在帳戶中的可編輯作品，僅你可透過應用程式存取。', create: '創作作品',
  },
  ja: {
    private: '非公開作品', shared: '共有作品', edit: '編集を続ける', delete: 'クラウド作品を削除',
    confirmDelete: '編集可能なクラウド作品を完全に削除しますか？ブラウザーの下書きと公開画像は削除されません。',
    deleteFailed: '削除を確認できませんでした。一覧を更新するか同じ削除を再試行してください。', deleteConflict: '作品が変更されたか保存中です。一覧を更新してください。',
    deleted: 'クラウド作品を削除しました。', reload: '更新', loadFailed: '非公開作品を読み込めませんでした。',
    storage: '非公開クラウドストレージ', projects: 'クラウド作品数', used: '保存済み容量', reserved: 'アップロード中', cleanup: '削除処理待ち',
    overLimit: '既存作品は保持されます。新規保存の前に作品を削除するか容量を減らしてください。',
    usageFailed: 'ストレージ使用量を読み込めませんでした。', manage: '非公開作品を管理',
    privateHint: 'アカウントに保存した編集可能な作品です。アプリからアクセスできるのは本人のみです。', create: '作品を作成',
  },
  ko: {
    private: '비공개 작품', shared: '공유 작품', edit: '계속 편집', delete: '클라우드 작품 삭제',
    confirmDelete: '편집 가능한 클라우드 작품을 영구 삭제할까요? 브라우저 초안과 게시된 이미지는 삭제되지 않습니다.',
    deleteFailed: '삭제가 확인되지 않았습니다. 목록을 새로 고치거나 동일한 삭제를 다시 시도하세요.', deleteConflict: '작품이 변경되었거나 저장 중입니다. 목록을 새로 고치세요.',
    deleted: '클라우드 작품이 삭제되었습니다.', reload: '새로 고침', loadFailed: '비공개 작품을 불러올 수 없습니다.',
    storage: '비공개 클라우드 저장공간', projects: '클라우드 작품 수', used: '저장된 용량', reserved: '업로드 중', cleanup: '정리 대기',
    overLimit: '기존 작품은 유지됩니다. 새 작품을 저장하기 전에 작품을 삭제하거나 크기를 줄이세요.',
    usageFailed: '저장공간 사용량을 불러올 수 없습니다.', manage: '비공개 작품 관리',
    privateHint: '계정에 저장한 편집 가능한 작품으로 앱에서 본인만 접근할 수 있습니다.', create: '작품 만들기',
  },
  es: {
    private: 'Proyectos privados', shared: 'Obras compartidas', edit: 'Seguir editando', delete: 'Eliminar proyecto',
    confirmDelete: '¿Eliminar permanentemente este proyecto editable? El borrador del navegador y las imágenes publicadas no se eliminarán.',
    deleteFailed: 'No se confirmó la eliminación. Actualiza la lista o reintenta la misma eliminación.', deleteConflict: 'El proyecto cambió o está ocupado. Actualiza la lista antes de eliminarlo.',
    deleted: 'Proyecto eliminado.', reload: 'Actualizar', loadFailed: 'No se pudieron cargar los proyectos privados.',
    storage: 'Almacenamiento privado', projects: 'Proyectos en la nube', used: 'Espacio guardado', reserved: 'Carga pendiente', cleanup: 'Limpieza pendiente',
    overLimit: 'Tus proyectos siguen disponibles. Elimina proyectos o reduce su tamaño antes de añadir más.',
    usageFailed: 'No se pudo cargar el uso de almacenamiento.', manage: 'Gestionar proyectos privados',
    privateHint: 'Obras editables guardadas en tu cuenta. Solo tú puedes acceder a ellas desde la aplicación.', create: 'Crear obra',
  },
  fr: {
    private: 'Projets privés', shared: 'Œuvres partagées', edit: 'Continuer la modification', delete: 'Supprimer le projet',
    confirmDelete: 'Supprimer définitivement ce projet modifiable ? Le brouillon du navigateur et les images publiées ne seront pas supprimés.',
    deleteFailed: 'Suppression non confirmée. Actualisez la liste ou réessayez la même suppression.', deleteConflict: 'Le projet a changé ou est occupé. Actualisez la liste avant de le supprimer.',
    deleted: 'Projet supprimé.', reload: 'Actualiser', loadFailed: 'Impossible de charger les projets privés.',
    storage: 'Stockage cloud privé', projects: 'Projets dans le cloud', used: 'Espace enregistré', reserved: 'Envoi en attente', cleanup: 'Nettoyage en attente',
    overLimit: 'Les projets existants restent disponibles. Supprimez des projets ou réduisez leur taille avant d’en ajouter.',
    usageFailed: 'Impossible de charger l’utilisation du stockage.', manage: 'Gérer les projets privés',
    privateHint: 'Œuvres modifiables enregistrées dans votre compte. Vous seul pouvez y accéder depuis l’application.', create: 'Créer une œuvre',
  },
  de: {
    private: 'Private Projekte', shared: 'Geteilte Werke', edit: 'Weiter bearbeiten', delete: 'Cloud-Projekt löschen',
    confirmDelete: 'Dieses bearbeitbare Cloud-Projekt dauerhaft löschen? Browserentwurf und veröffentlichte Bilder bleiben erhalten.',
    deleteFailed: 'Löschen nicht bestätigt. Aktualisieren Sie die Liste oder wiederholen Sie denselben Vorgang.', deleteConflict: 'Das Projekt wurde geändert oder wird gerade gespeichert. Aktualisieren Sie die Liste.',
    deleted: 'Cloud-Projekt gelöscht.', reload: 'Aktualisieren', loadFailed: 'Private Projekte konnten nicht geladen werden.',
    storage: 'Privater Cloud-Speicher', projects: 'Cloud-Projekte', used: 'Belegter Speicher', reserved: 'Ausstehender Upload', cleanup: 'Ausstehende Bereinigung',
    overLimit: 'Bestehende Projekte bleiben erhalten. Löschen oder verkleinern Sie Projekte, bevor Sie weitere hinzufügen.',
    usageFailed: 'Speicherbelegung konnte nicht geladen werden.', manage: 'Private Projekte verwalten',
    privateHint: 'Bearbeitbare Werke in Ihrem Konto. Nur Sie können über die App darauf zugreifen.', create: 'Werk erstellen',
  },
};
