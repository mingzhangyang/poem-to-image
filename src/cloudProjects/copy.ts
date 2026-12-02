import type { Language } from '../translations';

interface CloudCopy {
  heading: string; description: string; name: string; untitled: string; save: string; update: string;
  copy: string; retry: string; list: string; empty: string; open: string; close: string;
  active: string; working: string; saved: string; earlier: string; confirmOpen: string; confirmCopy: string;
  conflict: string; quota: string; large: string; unsupported: string; invalid: string;
  failed: string; rate: string; signIn: string; pending: string; changed: string;
  siteLimited: string; siteDaily: string;
}

// Route-local copy is loaded only by the signed-in cloud editor, not guests.
export const cloudProjectCopy: Record<Language, CloudCopy> = {
  en: {
    heading: 'Cloud projects', description: 'Explicitly save your editable artwork and images to your private account. Signing in does not upload drafts. Local copies remain in this browser. After leaving the editor, reopen a cloud project before updating it.',
    name: 'Project name', untitled: 'Untitled project', save: 'Save to cloud', update: 'Save changes', copy: 'Save as copy',
    retry: 'Retry exact save', list: 'Load cloud projects', empty: 'No cloud projects yet.', open: 'Open', close: 'Close',
    active: 'Editing cloud project', working: 'Working…', saved: 'Saved to cloud.', earlier: 'Earlier snapshot saved. Current edits have not been saved to cloud.',
    confirmOpen: 'Open this cloud project and replace the current local editor draft? Save your current work first if you want to keep it. Any unresolved save may already have reached the cloud.',
    confirmCopy: 'The previous save may have reached the cloud. Create a separate copy of the current editor anyway?',
    conflict: 'This project changed on another device or is busy. Check the cloud list, retry the exact save, or save a separate copy. Your editor was not replaced.',
    quota: 'Cloud project or storage quota reached. Existing projects are safe.',
    siteLimited: "Cloud saving is temporarily limited site-wide. Existing projects and your local draft are safe. Continue editing locally and retry later.",
    siteDaily: "The site-wide daily cloud write budget is reached or being initialized. Your draft is safe. Try again after 00:00 UTC.",
    large: 'This project or an image exceeds the cloud size limit. Reduce its size before saving.',
    unsupported: 'An image format is unsupported for cloud storage. Use PNG, JPEG or WebP.',
    invalid: 'The project data or an image could not be validated. The current editor is unchanged.',
    failed: 'The cloud service is unavailable or the result is uncertain. Check the list before creating another project.',
    rate: 'Too many cloud requests. Try again in a minute.', signIn: 'Sign in again to continue.',
    pending: 'A save has not been confirmed. Retry sends exactly the same snapshot; check the cloud list before starting another save.',
    changed: 'The editor changed while opening the project. Your current work was kept. Try opening again.',
  },
  'zh-CN': {
    heading: '云端作品', description: '主动将可编辑作品和图片保存到私人账户。登录不会自动上传草稿。本地副本仍保留在当前浏览器。离开编辑器后，请重新打开云端作品再更新。',
    name: '作品名称', untitled: '未命名作品', save: '保存到云端', update: '保存修改', copy: '另存为副本',
    retry: '重试同一次保存', list: '加载云端作品', empty: '还没有云端作品。', open: '打开', close: '关闭',
    active: '正在编辑云端作品', working: '处理中…', saved: '已保存到云端。', earlier: '较早的快照已保存，当前修改尚未保存到云端。',
    confirmOpen: '打开此云端作品并替换当前本地编辑草稿？如需保留当前作品，请先保存。尚未确认的保存可能已经到达云端。',
    confirmCopy: '上次保存可能已经到达云端。仍要将当前作品另存为独立副本吗？',
    conflict: '作品已在其他设备修改或正在保存。请查看云端列表、重试同一次保存或另存副本。当前编辑内容未被替换。',
    quota: '云端作品数量或存储空间已达上限，已有作品不受影响。', large: '作品或图片超过云端大小限制，请缩小后保存。',
    siteLimited: "全站云端写入暂时受限。已有作品和本地草稿不受影响，可继续本地创作，稍后重试。",
    siteDaily: "全站每日云端写入预算已达上限或正在初始化。本地草稿不受影响，请在 UTC 00:00 后重试。",
    unsupported: '图片格式不支持云端存储，请使用 PNG、JPEG 或 WebP。', invalid: '作品数据或图片校验失败，当前编辑内容未改变。',
    failed: '云端服务暂不可用或保存结果未确认，请先查看列表再创建作品。', rate: '请求过于频繁，请稍后重试。', signIn: '请重新登录后继续。',
    pending: '有一次保存尚未确认。重试会发送完全相同的快照；开始新保存前请先查看云端列表。',
    changed: '打开期间编辑内容发生变化，已保留当前作品，请重新打开。',
  },
  'zh-TW': {
    heading: '雲端作品', description: '主動將可編輯作品和圖片儲存到私人帳戶。登入不會自動上傳草稿。本機副本仍保留在目前瀏覽器。離開編輯器後，請重新開啟雲端作品再更新。',
    name: '作品名稱', untitled: '未命名作品', save: '儲存到雲端', update: '儲存修改', copy: '另存副本',
    retry: '重試同一次儲存', list: '載入雲端作品', empty: '尚無雲端作品。', open: '開啟', close: '關閉',
    active: '正在編輯雲端作品', working: '處理中…', saved: '已儲存到雲端。', earlier: '較早的快照已儲存，目前修改尚未儲存到雲端。',
    confirmOpen: '開啟此雲端作品並取代目前本機草稿？如需保留目前作品，請先儲存。尚未確認的儲存可能已到達雲端。',
    confirmCopy: '上次儲存可能已到達雲端。仍要將目前作品另存為獨立副本嗎？',
    conflict: '作品已在其他裝置修改或正在儲存。請查看雲端清單、重試同一次儲存或另存副本。目前編輯內容未被取代。',
    quota: '雲端作品數量或儲存空間已達上限，既有作品不受影響。', large: '作品或圖片超過雲端大小限制，請縮小後儲存。',
    siteLimited: "全站雲端寫入暫時受限。既有作品和本機草稿不受影響，可繼續本機創作，稍後重試。",
    siteDaily: "全站每日雲端寫入預算已達上限或正在初始化。本機草稿不受影響，請在 UTC 00:00 後重試。",
    unsupported: '圖片格式不支援雲端儲存，請使用 PNG、JPEG 或 WebP。', invalid: '作品資料或圖片驗證失敗，目前編輯內容未改變。',
    failed: '雲端服務暫時無法使用或儲存結果未確認，請先查看清單再建立作品。', rate: '要求過於頻繁，請稍後重試。', signIn: '請重新登入後繼續。',
    pending: '有一次儲存尚未確認。重試會傳送完全相同的快照；開始新儲存前請先查看雲端清單。',
    changed: '開啟期間編輯內容發生變化，已保留目前作品，請重新開啟。',
  },
  ja: {
    heading: 'クラウド作品', description: '編集可能な作品と画像を明示的に個人アカウントへ保存します。ログイン時の自動アップロードはありません。ローカルのコピーはこのブラウザーに残ります。編集画面を離れた後は、作品を開き直して更新してください。',
    name: '作品名', untitled: '無題の作品', save: 'クラウドに保存', update: '変更を保存', copy: 'コピーとして保存',
    retry: '同じ保存を再試行', list: 'クラウド作品を読み込む', empty: 'クラウド作品はまだありません。', open: '開く', close: '閉じる',
    active: 'クラウド作品を編集中', working: '処理中…', saved: 'クラウドに保存しました。', earlier: '以前のスナップショットを保存しました。現在の変更は未保存です。',
    confirmOpen: 'この作品を開いて現在のローカル下書きを置き換えますか？残したい作品は先に保存してください。未確認の保存は既に完了している場合があります。',
    confirmCopy: '前回の保存が完了している場合があります。別のコピーを作成しますか？',
    conflict: '別の端末で変更されたか保存中です。一覧を確認するか、同じ保存を再試行するか、コピーを保存してください。現在の作品はそのままです。',
    quota: 'クラウド作品数または容量の上限に達しました。既存の作品は保持されます。', large: '作品または画像がサイズ上限を超えています。縮小してください。',
    siteLimited: "サービス全体でクラウド保存を一時制限しています。既存作品とローカルの下書きは安全です。ローカルで編集を続け、後でもう一度お試しください。",
    siteDaily: "サービス全体の1日のクラウド書き込み上限に達したか、初期化中です。下書きは安全です。UTC 00:00 以降に再試行してください。",
    unsupported: '非対応の画像形式です。PNG、JPEG、WebP を使用してください。', invalid: '作品データまたは画像の検証に失敗しました。現在の作品は変更されていません。',
    failed: 'クラウドサービスを利用できないか、結果が未確認です。新規保存の前に一覧を確認してください。', rate: 'リクエストが多すぎます。しばらくしてから再試行してください。', signIn: '再ログインしてください。',
    pending: '未確認の保存があります。再試行は同じスナップショットを送ります。新規保存の前に一覧を確認してください。',
    changed: '読み込み中に編集内容が変わりました。現在の作品を保持しました。もう一度開いてください。',
  },
  ko: {
    heading: '클라우드 작품', description: '편집 가능한 작품과 이미지를 개인 계정에 직접 저장합니다. 로그인만으로 초안이 업로드되지는 않습니다. 로컬 사본은 이 브라우저에 남습니다. 편집기를 나간 뒤에는 클라우드 작품을 다시 열어 수정하세요.',
    name: '작품 이름', untitled: '제목 없는 작품', save: '클라우드에 저장', update: '변경 사항 저장', copy: '사본으로 저장',
    retry: '동일한 저장 다시 시도', list: '클라우드 작품 불러오기', empty: '클라우드 작품이 없습니다.', open: '열기', close: '닫기',
    active: '클라우드 작품 편집 중', working: '처리 중…', saved: '클라우드에 저장했습니다.', earlier: '이전 스냅샷을 저장했습니다. 현재 변경 사항은 저장되지 않았습니다.',
    confirmOpen: '이 작품을 열어 현재 로컬 초안을 바꾸시겠습니까? 보관할 작업은 먼저 저장하세요. 확인되지 않은 저장은 이미 완료되었을 수 있습니다.',
    confirmCopy: '이전 저장이 이미 완료되었을 수 있습니다. 별도의 사본을 만드시겠습니까?',
    conflict: '다른 기기에서 변경되었거나 저장 중입니다. 목록을 확인하거나 동일한 저장을 재시도하거나 사본을 저장하세요. 현재 작품은 유지됩니다.',
    quota: '클라우드 작품 수 또는 용량 한도에 도달했습니다. 기존 작품은 유지됩니다.', large: '작품이나 이미지가 크기 제한을 초과했습니다. 크기를 줄여 주세요.',
    siteLimited: "서비스 전체의 클라우드 저장이 일시적으로 제한됩니다. 기존 작품과 로컬 초안은 안전합니다. 로컬에서 계속 편집하고 나중에 다시 시도하세요.",
    siteDaily: "서비스 전체의 일일 클라우드 쓰기 한도에 도달했거나 초기화 중입니다. 초안은 안전합니다. UTC 00:00 이후 다시 시도하세요.",
    unsupported: '지원하지 않는 이미지 형식입니다. PNG, JPEG 또는 WebP를 사용하세요.', invalid: '작품 데이터 또는 이미지 검증에 실패했습니다. 현재 작품은 유지됩니다.',
    failed: '클라우드 서비스에 연결할 수 없거나 저장 결과가 확인되지 않았습니다. 새 작품을 만들기 전에 목록을 확인하세요.', rate: '요청이 너무 많습니다. 잠시 후 다시 시도하세요.', signIn: '다시 로그인해 주세요.',
    pending: '확인되지 않은 저장이 있습니다. 재시도는 동일한 스냅샷을 보냅니다. 새 저장 전에 목록을 확인하세요.',
    changed: '여는 동안 편집 내용이 바뀌었습니다. 현재 작품을 유지했습니다. 다시 열어 주세요.',
  },
  es: {
    heading: 'Proyectos en la nube', description: 'Guarda explícitamente tu obra editable y sus imágenes en tu cuenta privada. Iniciar sesión no sube borradores. Las copias locales permanecen en este navegador. Al volver al editor, abre un proyecto de la nube antes de actualizarlo.',
    name: 'Nombre del proyecto', untitled: 'Sin título', save: 'Guardar en la nube', update: 'Guardar cambios', copy: 'Guardar una copia',
    retry: 'Reintentar el mismo guardado', list: 'Cargar proyectos', empty: 'Todavía no hay proyectos en la nube.', open: 'Abrir', close: 'Cerrar',
    active: 'Editando proyecto en la nube', working: 'Procesando…', saved: 'Guardado en la nube.', earlier: 'Se guardó una versión anterior. Los cambios actuales no se han guardado.',
    confirmOpen: '¿Abrir este proyecto y reemplazar el borrador local? Guarda antes lo que quieras conservar. Un guardado no confirmado podría haber llegado a la nube.',
    confirmCopy: 'El guardado anterior podría haberse completado. ¿Crear una copia independiente?',
    conflict: 'El proyecto cambió en otro dispositivo o está ocupado. Revisa la lista, reintenta el mismo guardado o guarda una copia. Tu obra actual se conserva.',
    quota: 'Se alcanzó el límite de proyectos o almacenamiento. Las obras existentes se conservan.', large: 'El proyecto o una imagen supera el límite de tamaño. Reduce su tamaño.',
    siteLimited: "El guardado en la nube está limitado temporalmente en todo el servicio. Tus proyectos y borrador local están a salvo. Sigue editando localmente y vuelve a intentarlo más tarde.",
    siteDaily: "Se ha alcanzado el límite diario de escrituras en la nube del servicio o se está inicializando. Tu borrador está a salvo. Reintenta después de las 00:00 UTC.",
    unsupported: 'Formato de imagen no compatible. Usa PNG, JPEG o WebP.', invalid: 'No se pudo validar el proyecto o una imagen. La obra actual no cambió.',
    failed: 'Servicio no disponible o resultado sin confirmar. Revisa la lista antes de crear otro proyecto.', rate: 'Demasiadas solicitudes. Inténtalo más tarde.', signIn: 'Vuelve a iniciar sesión.',
    pending: 'Hay un guardado sin confirmar. Reintentar envía la misma versión; consulta la lista antes de guardar otro proyecto.',
    changed: 'La obra cambió durante la apertura. Se conservó la obra actual. Inténtalo de nuevo.',
  },
  fr: {
    heading: 'Projets dans le cloud', description: 'Enregistrez explicitement votre œuvre modifiable et ses images dans votre compte privé. La connexion ne téléverse pas les brouillons. Les copies locales restent dans ce navigateur. Rouvrez un projet du cloud avant de le modifier après avoir quitté l’éditeur.',
    name: 'Nom du projet', untitled: 'Sans titre', save: 'Enregistrer dans le cloud', update: 'Enregistrer les modifications', copy: 'Enregistrer une copie',
    retry: 'Réessayer le même enregistrement', list: 'Charger les projets', empty: 'Aucun projet dans le cloud.', open: 'Ouvrir', close: 'Fermer',
    active: 'Modification du projet cloud', working: 'Traitement…', saved: 'Enregistré dans le cloud.', earlier: 'Une version précédente a été enregistrée. Les modifications actuelles ne le sont pas.',
    confirmOpen: 'Ouvrir ce projet et remplacer le brouillon local ? Enregistrez d’abord le travail à conserver. Un enregistrement non confirmé peut avoir abouti.',
    confirmCopy: 'L’enregistrement précédent a peut-être abouti. Créer une copie indépendante ?',
    conflict: 'Le projet a changé sur un autre appareil ou est occupé. Consultez la liste, réessayez le même enregistrement ou créez une copie. Votre œuvre actuelle est conservée.',
    quota: 'Limite de projets ou de stockage atteinte. Les projets existants sont conservés.', large: 'Le projet ou une image dépasse la taille autorisée. Réduisez sa taille.',
    siteLimited: "Les enregistrements cloud sont temporairement limités pour tout le service. Vos projets et votre brouillon local sont préservés. Continuez localement et réessayez plus tard.",
    siteDaily: "Le budget quotidien des écritures cloud du service est atteint ou en cours d’initialisation. Votre brouillon est préservé. Réessayez après 00:00 UTC.",
    unsupported: 'Format d’image non pris en charge. Utilisez PNG, JPEG ou WebP.', invalid: 'Impossible de valider le projet ou une image. L’œuvre actuelle reste inchangée.',
    failed: 'Service indisponible ou résultat non confirmé. Consultez la liste avant de créer un autre projet.', rate: 'Trop de requêtes. Réessayez plus tard.', signIn: 'Reconnectez-vous.',
    pending: 'Un enregistrement reste non confirmé. Réessayer envoie exactement la même version ; consultez la liste avant un nouvel enregistrement.',
    changed: 'L’œuvre a changé pendant l’ouverture. Votre travail est conservé. Réessayez.',
  },
  de: {
    heading: 'Cloud-Projekte', description: 'Speichern Sie Ihr bearbeitbares Werk und seine Bilder ausdrücklich in Ihrem privaten Konto. Die Anmeldung lädt keine Entwürfe hoch. Lokale Kopien bleiben in diesem Browser. Öffnen Sie nach dem Verlassen des Editors ein Cloud-Projekt erneut, bevor Sie es aktualisieren.',
    name: 'Projektname', untitled: 'Unbenanntes Projekt', save: 'In Cloud speichern', update: 'Änderungen speichern', copy: 'Als Kopie speichern',
    retry: 'Gleichen Speichervorgang wiederholen', list: 'Cloud-Projekte laden', empty: 'Noch keine Cloud-Projekte.', open: 'Öffnen', close: 'Schließen',
    active: 'Cloud-Projekt wird bearbeitet', working: 'Wird verarbeitet…', saved: 'In der Cloud gespeichert.', earlier: 'Ein früherer Stand wurde gespeichert. Aktuelle Änderungen sind nicht in der Cloud gespeichert.',
    confirmOpen: 'Dieses Projekt öffnen und den lokalen Entwurf ersetzen? Speichern Sie vorher die Arbeit, die Sie behalten möchten. Ein unbestätigter Speichervorgang kann bereits erfolgt sein.',
    confirmCopy: 'Der letzte Speichervorgang kann bereits erfolgt sein. Eine separate Kopie erstellen?',
    conflict: 'Das Projekt wurde auf einem anderen Gerät geändert oder wird gerade gespeichert. Prüfen Sie die Liste, wiederholen Sie denselben Vorgang oder speichern Sie eine Kopie. Das aktuelle Werk bleibt erhalten.',
    quota: 'Projekt- oder Speicherlimit erreicht. Vorhandene Projekte bleiben erhalten.', large: 'Projekt oder Bild überschreitet die Größenbegrenzung. Bitte verkleinern.',
    siteLimited: "Cloud-Speichern ist dienstweit vorübergehend eingeschränkt. Bestehende Projekte und Ihr lokaler Entwurf sind sicher. Bearbeiten Sie lokal weiter und versuchen Sie es später erneut.",
    siteDaily: "Das tägliche Cloud-Schreibbudget des Dienstes ist erreicht oder wird initialisiert. Ihr Entwurf ist sicher. Versuchen Sie es nach 00:00 UTC erneut.",
    unsupported: 'Nicht unterstütztes Bildformat. Verwenden Sie PNG, JPEG oder WebP.', invalid: 'Projekt oder Bild konnte nicht geprüft werden. Das aktuelle Werk bleibt unverändert.',
    failed: 'Dienst nicht verfügbar oder Ergebnis unbestätigt. Prüfen Sie vor einem neuen Projekt die Liste.', rate: 'Zu viele Anfragen. Versuchen Sie es später erneut.', signIn: 'Bitte erneut anmelden.',
    pending: 'Ein Speichervorgang ist unbestätigt. Die Wiederholung sendet denselben Stand; prüfen Sie zuerst die Liste.',
    changed: 'Das Werk wurde beim Öffnen geändert. Die aktuelle Arbeit bleibt erhalten. Versuchen Sie es erneut.',
  },
};
export function cloudErrorText(copy: CloudCopy, error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  switch (code) {
    case 'PROJECT_CONFLICT': return copy.conflict;
    case 'PROJECT_QUOTA_EXCEEDED': return copy.quota;
    case 'PROJECT_SITE_DAILY_BUDGET': return copy.siteDaily;
    case 'PROJECT_SITE_WRITE_PAUSED':
    case 'PROJECT_SITE_STORAGE_BUDGET':
    case 'PROJECT_SITE_BUDGET_UNAVAILABLE': return copy.siteLimited;
    case 'PROJECT_TOO_LARGE': return copy.large;
    case 'PROJECT_UNSUPPORTED_ASSET': return copy.unsupported;
    case 'INVALID_PROJECT_BUNDLE':
    case 'INVALID_PROJECT_RESPONSE':
    case 'DRAFT_ASSET_UNREADABLE': return copy.invalid;
    case 'PROJECT_RATE_LIMITED': return copy.rate;
    case 'PROJECT_SIGN_IN_REQUIRED': return copy.signIn;
    case 'PROJECT_EDITOR_CHANGED': return copy.changed;
    default: return copy.failed;
  }
}
