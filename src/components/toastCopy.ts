import type { Language } from '../translations';

export interface ToastCopy {
  region: string;
  dismiss: string;
}

export const toastCopy: Record<Language, ToastCopy> = {
  en: { region: 'Notifications', dismiss: 'Dismiss notification' },
  'zh-CN': { region: '通知', dismiss: '关闭通知' },
  'zh-TW': { region: '通知', dismiss: '關閉通知' },
  ja: { region: '通知', dismiss: '通知を閉じる' },
  ko: { region: '알림', dismiss: '알림 닫기' },
  es: { region: 'Notificaciones', dismiss: 'Cerrar notificación' },
  fr: { region: 'Notifications', dismiss: 'Fermer la notification' },
  de: { region: 'Benachrichtigungen', dismiss: 'Benachrichtigung schließen' },
};
