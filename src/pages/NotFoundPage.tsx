import { readPreferredLanguage } from '../hooks/useLang';
import { shareCopy } from '../sharing/copy';
import { PageHeader } from './PageHeader';

const titles = {
  en: 'Page not found', 'zh-CN': '找不到这个页面', 'zh-TW': '找不到這個頁面',
  ja: 'ページが見つかりません', ko: '페이지를 찾을 수 없습니다',
  es: 'Página no encontrada', fr: 'Page introuvable', de: 'Seite nicht gefunden',
};

export default function NotFoundPage() {
  const language = readPreferredLanguage();
  return (
    <div className="app-page app-page-medium">
      <title>{titles[language]} · InkPoem</title>
      <PageHeader documentNavigation><span className="text-(--app-muted)">404</span></PageHeader>
      <main className="app-page-container app-page-main flex min-h-96 flex-col items-center justify-center gap-4 text-center">
        <h1 className="app-page-title">{titles[language]}</h1>
        <a href="/" className="app-button-primary app-page-create-link">{shareCopy[language].create}</a>
      </main>
    </div>
  );
}
