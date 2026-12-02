import type { Language } from '../translations';

interface WorkCopy {
  newWork: string; save: string; saving: string; saved: string; retry: string;
  confirmNew: string; unsaved: string; saveAndNew: string; discard: string; cancel: string;
  signInSave: string; localFailed: string;
}

export const workCopy: Record<Language, WorkCopy> = {
  en: { newWork: 'New', save: 'Save work', saving: 'Saving…', saved: 'Saved', retry: 'Retry save',
    confirmNew: 'Start a new work?', unsaved: 'Your current work has unsaved changes. Save it before starting a new one?',
    saveAndNew: 'Save and start new', discard: 'Start new without saving', cancel: 'Cancel',
    signInSave: 'Sign in to save', localFailed: 'The local draft could not be saved. Check your browser storage and retry.' },
  'zh-CN': { newWork: '新建', save: '保存作品', saving: '保存中…', saved: '已保存', retry: '重试保存',
    confirmNew: '开始新作品？', unsaved: '当前作品尚未保存，是否保存后再开始新的创作？',
    saveAndNew: '保存并新建', discard: '不保存，直接新建', cancel: '取消',
    signInSave: '登录后保存', localFailed: '本地草稿未能保存，请检查浏览器存储并重试。' },
  'zh-TW': { newWork: '新增', save: '儲存作品', saving: '儲存中…', saved: '已儲存', retry: '重試儲存',
    confirmNew: '開始新作品？', unsaved: '目前作品尚未儲存，是否儲存後再開始新的創作？',
    saveAndNew: '儲存並新增', discard: '不儲存，直接新增', cancel: '取消',
    signInSave: '登入後儲存', localFailed: '本機草稿未能儲存，請檢查瀏覽器儲存空間後重試。' },
  ja: { newWork: '新規', save: '作品を保存', saving: '保存中…', saved: '保存済み', retry: '再試行',
    confirmNew: '新しい作品を作成？', unsaved: '現在の作品に未保存の変更があります。保存してから新規作成しますか？',
    saveAndNew: '保存して新規作成', discard: '保存せず新規作成', cancel: 'キャンセル',
    signInSave: 'ログインして保存', localFailed: '下書きを保存できませんでした。ブラウザーの保存領域を確認してください。' },
  ko: { newWork: '새로 만들기', save: '작품 저장', saving: '저장 중…', saved: '저장됨', retry: '다시 저장',
    confirmNew: '새 작품을 만들까요?', unsaved: '저장하지 않은 변경 사항이 있습니다. 저장한 뒤 새 작품을 시작할까요?',
    saveAndNew: '저장 후 새로 만들기', discard: '저장하지 않고 시작', cancel: '취소',
    signInSave: '로그인하여 저장', localFailed: '로컬 초안을 저장하지 못했습니다. 브라우저 저장 공간을 확인하고 다시 시도하세요.' },
  es: { newWork: 'Nuevo', save: 'Guardar obra', saving: 'Guardando…', saved: 'Guardada', retry: 'Reintentar',
    confirmNew: '¿Crear una obra nueva?', unsaved: 'Hay cambios sin guardar. ¿Quieres guardar la obra antes de empezar otra?',
    saveAndNew: 'Guardar y crear', discard: 'Crear sin guardar', cancel: 'Cancelar',
    signInSave: 'Iniciar sesión para guardar', localFailed: 'No se pudo guardar el borrador local. Comprueba el almacenamiento del navegador e inténtalo de nuevo.' },
  fr: { newWork: 'Nouveau', save: 'Enregistrer', saving: 'Enregistrement…', saved: 'Enregistré', retry: 'Réessayer',
    confirmNew: 'Créer une nouvelle œuvre ?', unsaved: 'Des modifications ne sont pas enregistrées. Enregistrer avant de commencer ?',
    saveAndNew: 'Enregistrer et créer', discard: 'Créer sans enregistrer', cancel: 'Annuler',
    signInSave: 'Se connecter pour enregistrer', localFailed: 'Le brouillon local n’a pas été enregistré. Vérifiez le stockage du navigateur et réessayez.' },
  de: { newWork: 'Neu', save: 'Werk speichern', saving: 'Speichern…', saved: 'Gespeichert', retry: 'Erneut speichern',
    confirmNew: 'Neues Werk beginnen?', unsaved: 'Es gibt ungespeicherte Änderungen. Vor dem Neustart speichern?',
    saveAndNew: 'Speichern und neu', discard: 'Neu ohne Speichern', cancel: 'Abbrechen',
    signInSave: 'Zum Speichern anmelden', localFailed: 'Der lokale Entwurf konnte nicht gespeichert werden. Prüfe den Browserspeicher und versuche es erneut.' },
};
