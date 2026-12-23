import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');

function readRepoFile(relativePath: string) {
  return readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

test('route metadata is not rendered as JSX head tags', () => {
  const files = [
    'src/App.tsx',
    'src/editor/EditorDraftGate.tsx',
    'src/pages/AboutPage.tsx',
    'src/pages/PrivacyPage.tsx',
    'src/pages/AccountPage.tsx',
  ];

  for (const file of files) {
    const content = readRepoFile(file);
    assert.equal(content.includes('<title>'), false, `${file} should not render <title> in component JSX`);
    assert.equal(content.includes('<meta '), false, `${file} should not render <meta> in component JSX`);
    assert.equal(content.includes('<link rel="canonical"'), false, `${file} should not render canonical link in component JSX`);
  }
});

test('major dialogs expose semantic dialog attributes', () => {
  const files = [
    'src/components/OnboardingModal.tsx',
    'src/components/PoemEditorModal.tsx',
    'src/components/sidebar/TemplatesPanel.tsx',
    'src/components/preview/PreviewExportDialog.tsx',
    'src/components/Sidebar.tsx',
  ];

  for (const file of files) {
    const content = readRepoFile(file);
    if (file.endsWith('OnboardingModal.tsx')) {
      assert.match(content, /<dialog\b/, `${file} should use a native dialog`);
      assert.match(content, /\.showModal\(\)/, `${file} should open the dialog modally`);
    } else {
      assert.match(content, /role="dialog"/, `${file} should include role="dialog"`);
      assert.match(content, /aria-modal="true"/, `${file} should include aria-modal="true"`);
    }
    assert.match(content, /aria-labelledby=/, `${file} should include aria-labelledby`);
  }
});

test('tablet layout keeps permanent sidebar behind the large breakpoint', () => {
  const sidebar = readRepoFile('src/components/Sidebar.tsx');
  const app = readRepoFile('src/App.tsx');

  assert.match(sidebar, /min-width: 1024px/);
  assert.match(sidebar, /hidden lg:flex/);
  assert.match(app, /lg:flex-row/);
});

test('onboarding does not reuse the generic More label as its heading', () => {
  const content = readRepoFile('src/components/OnboardingModal.tsx');
  assert.equal(content.includes("t('quickMore')"), false);
  assert.match(content, /t\('onboardingWorkflowTitle'\)/);
});

test('critical files do not include hardcoded CJK labels', () => {
  const files = [
    'src/canvasPresets.ts',
    'src/components/sidebar/CanvasSizePanel.tsx',
    'src/components/sidebar/SidebarFooter.tsx',
    'src/components/sidebar/DecorationsPanel.tsx',
    'src/components/sidebar/AddElementActions.tsx',
    'src/components/sidebar/BorderControls.tsx',
    'src/components/sidebar/CustomTextList.tsx',
    'src/components/sidebar/LogoList.tsx',
    'src/components/sidebar/SealControls.tsx',
    'src/components/sidebar/SealCompositionControls.tsx',
    'src/components/sidebar/SealFontControls.tsx',
    'src/components/sidebar/SealInkControls.tsx',
    'src/components/sidebar/SignatureList.tsx',
    'src/components/sidebar/OrnamentLibrary.tsx',
    'src/components/Sidebar.tsx',
    'src/components/sidebar/SidebarRail.tsx',
    'src/components/sidebar/SidebarHeader.tsx',
    'src/components/sidebar/panelGroups.ts',
    'src/hooks/useSidebarNavigation.ts',
    'src/App.tsx',
    'src/editor/EditorDraftGate.tsx',
    'src/hooks/useEditorController.ts',
    'src/hooks/useEditorSession.ts',
  ];
  const hanRegex = /\p{Script=Han}/u;

  for (const file of files) {
    const content = readRepoFile(file);
    assert.equal(hanRegex.test(content), false, `${file} should not contain hardcoded Han characters`);
  }
});

test('editor purchase flow surfaces checkout errors via toast', () => {
  // Billing logic lives in useBillingState after the App.tsx refactor.
  const content = readRepoFile('src/hooks/useBillingState.ts');
  assert.match(content, /showToast\(data\.error \?\? t\('checkoutFailed'\), 'error'\)/);
  assert.match(content, /showToast\(t\('networkError'\), 'error'\)/);
});

test('desktop and mobile paper selectors both receive the editor language', () => {
  // Sidebar.tsx defines each panel once; the desktop rail and the mobile
  // drawer both show the groups declared in panelGroups.ts.
  const sidebar = readRepoFile('src/components/Sidebar.tsx');
  const style = readRepoFile('src/components/sidebar/StylePanel.tsx');
  const instances = [...style.matchAll(/<BackgroundPanel\b([\s\S]*?)\/>/g)];
  assert.equal(instances.length, 1, 'the paper selector should be defined once for desktop and mobile');
  assert.match(instances[0][1], /\blanguage=\{language\}/, 'paper swatch labels need the current language');

  const groups = readRepoFile('src/components/sidebar/panelGroups.ts');
  assert.match(groups, /\n\s*style:\s*\{[^}]*icon:/, 'the paper selector must have its own panel group');
  const groupOrder = groups.match(/const PANEL_GROUP_ORDER\b[^=]*=\s*\[([^\]]*)\]/);
  assert.ok(groupOrder, 'panel order should be declared');
  assert.match(groupOrder[1], /'style'/, 'the paper selector must be reachable from the rail and the mobile menus');
  // Both layouts render panels from the shared definition.
  assert.match(sidebar, /<SidebarRail\b/, 'desktop sidebar must render the navigation rail');
  assert.match(sidebar, /renderGroup\(desktopView\)/, 'desktop panel area must show the active panel');
  assert.match(sidebar, /\[\.\.\.PANEL_GROUP_ORDER, 'work', 'settings'\]/, 'mobile dock and More menu must list every panel');
});

test('mobile dock pins four destinations and lists the rest under More', () => {
  const sidebar = readRepoFile('src/components/Sidebar.tsx');
  const dock = sidebar.match(/const MOBILE_DOCK\b[^=]*=\s*\[([^\]]*)\]/);
  assert.ok(dock, 'mobile dock should be declared as data');
  assert.equal(dock[1].split(',').filter((item) => item.trim()).length, 4, 'the dock pins four destinations next to More');
  assert.match(sidebar, /MOBILE_DESTINATIONS\.filter\(\(destination\) => !MOBILE_DOCK\.includes\(destination\)\)/);
  assert.match(sidebar, /t\('quickMore'\)/);
});

test('mobile More menu exposes both application routes from the shared definition', () => {
  const sidebar = readRepoFile('src/components/Sidebar.tsx');
  const groups = readRepoFile('src/components/sidebar/panelGroups.ts');
  const routeLink = readRepoFile('src/components/sidebar/EditorRouteLink.tsx');
  const settings = readRepoFile('src/components/sidebar/SettingsPanel.tsx');
  const dock = sidebar.slice(sidebar.indexOf('{/* Mobile dock */}'), sidebar.indexOf('{/* Mobile drawer */}'));
  assert.match(dock, /grid-cols-5/);
  assert.doesNotMatch(dock, /APPLICATION_LINKS/);
  const more = sidebar.slice(sidebar.indexOf('const moreMenu ='), sidebar.indexOf('const settingsPanel ='));
  assert.ok(more.includes('APPLICATION_LINKS.map'));
  assert.ok(more.includes('<EditorRouteLink'));
  assert.ok(more.includes('canLeaveEditor={canLeaveEditor}'));
  assert.ok(groups.includes("to: '/library'"));
  assert.ok(groups.includes("to: '/gallery'"));
  assert.ok(routeLink.includes("if (!canLeaveEditor()) event.preventDefault()"));
  assert.doesNotMatch(settings, /to="\/gallery"/);
});

test('desktop navigation rail is an accessible vertical tab list', () => {
  const rail = readRepoFile('src/components/sidebar/SidebarRail.tsx');
  const sidebar = readRepoFile('src/components/Sidebar.tsx');
  assert.match(rail, /role="tablist"/);
  assert.match(rail, /aria-orientation="vertical"/);
  assert.match(rail, /aria-label=\{t\('controlsNavigation'\)\}/);
  assert.match(rail, /role="tab"/);
  assert.match(rail, /aria-selected=/);
  assert.match(rail, /aria-controls=/);
  assert.match(rail, /tabIndex=\{selected \|\|/);
  for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) assert.match(rail, new RegExp(key));
  assert.match(sidebar, /'tabpanel'/);
  assert.match(sidebar, /aria-labelledby=\{getRailTabId\(desktopView\)\}/);
});

test('the selected LXGW WenKai family is defined by its local CSS', () => {
  const loader = readRepoFile('src/fontLoader.ts');
  const options = readRepoFile('src/fontOptions.ts');
  const fontCss = readRepoFile('node_modules/lxgw-wenkai-screen-webfont/lxgwwenkaiscreen.css');
  assert.match(options, /"LXGW WenKai Screen"/);
  assert.match(loader, /'LXGW WenKai Screen': \(\) => import\('lxgw-wenkai-screen-webfont\/lxgwwenkaiscreen\.css'\)/);
  assert.match(fontCss, /font-family:\s*["']?LXGW WenKai Screen["']?\s*;/i);
});

test('desktop rail carries the app mark and the panel column drops the brand header', () => {
  const sidebar = readRepoFile('src/components/Sidebar.tsx');
  const rail = readRepoFile('src/components/sidebar/SidebarRail.tsx');
  assert.match(sidebar, /<RailBrand t=\{t\} \/>\s*<SidebarRail\b/, 'the app mark sits above the rail tabs');
  const desktop = sidebar.slice(sidebar.indexOf('{/* Desktop sidebar'));
  assert.equal(desktop.includes('<SidebarHeader'), false, 'the desktop panel column must not repeat the brand header');
  // The mark is the page heading, outside role="tablist" so arrow keys skip it.
  const brand = rail.slice(rail.indexOf('export function RailBrand'));
  assert.match(brand, /<h1\b/);
  assert.match(brand, /className="sr-only">\{t\('appTitle'\)\}/);
  assert.equal(brand.includes('role="tab"'), false);
});

test('desktop rail tabs have visible labels and application links sit outside the tab list', () => {
  const sidebar = readRepoFile('src/components/Sidebar.tsx');
  const rail = readRepoFile('src/components/sidebar/SidebarRail.tsx');
  // The label stays as the tab's accessible name (and names the tab panel) but is not shown.
  assert.match(rail, /<span id=\{getRailLabelId\(view\)\} className="[^"]*text-center[^"]*">\{t\(labelKey\)\}<\/span>/);
  assert.match(rail, /<RailTooltip>\{t\(titleKey\)\}<\/RailTooltip>/);
  const tooltip = rail.slice(rail.indexOf('function RailTooltip'));
  assert.match(tooltip, /aria-hidden="true"/, 'the tooltip repeats the accessible name');
  assert.match(tooltip, /anchor\.matches\(':focus-visible'\)/, 'keyboard users must see the tooltip too');
  assert.match(tooltip, /createPortal\([\s\S]*?document\.body/, 'the tooltip escapes the scrolling rail');
  const link = rail.slice(rail.indexOf('export function RailApplicationLinks'), rail.indexOf('export function RailBrand'));
  assert.ok(link.includes('APPLICATION_LINKS.map'));
  assert.ok(link.includes('<EditorRouteLink'));
  assert.ok(link.includes('aria-label={t(titleKey)}'));
  assert.equal(link.includes('role="tab"'), false, 'application links leave the editor, so they are not tabs');
  assert.match(sidebar, /<SidebarRail\b[\s\S]*?\/>\s*<RailApplicationLinks\b/, 'application links follow the tab list');
});

test('control panels float as cards only in the mobile drawer', () => {
  const section = readRepoFile('src/components/ControlSection.tsx');
  const surfaces = readRepoFile('src/styles/surfaces.css');
  assert.match(readRepoFile('src/index.css'), /@import "\.\/styles\/surfaces\.css";/);
  assert.match(section, /className="[^"]*\bapp-control-section\b/);
  assert.match(section, /\blg:sticky\b/, 'desktop panel headings must stay sticky');
  assert.match(section, /\blg:overflow-visible\b/);

  // V3 moves material styling out of JSX and into shared responsive CSS.
  const mobileRule = surfaces.match(/\.app-control-section\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(mobileRule, /background:\s*var\(--app-surface-strong\);/);
  assert.match(mobileRule, /border:\s*1px solid var\(--app-line\);/);
  assert.match(mobileRule, /border-radius:\s*var\(--app-radius-card\);/);
  const desktopRule = surfaces.match(/@media\s*\(min-width:\s*64rem\)\s*\{\s*\.app-control-section\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(desktopRule, /background:\s*transparent;/);
  assert.match(desktopRule, /border:\s*0;/);
  assert.match(desktopRule, /border-radius:\s*0;/);
  assert.doesNotMatch(mobileRule + desktopRule, /(?:box-shadow|backdrop-filter)\s*:/);
  assert.doesNotMatch(section, /(?:shadow-\[|backdrop-blur)/);

  const sidebar = readRepoFile('src/components/Sidebar.tsx');
  const desktop = sidebar.slice(sidebar.indexOf('{/* Desktop sidebar'));
  assert.match(desktop, /<aside className="[^"]*\bapp-sidebar-surface\b/, 'the desktop sidebar must use the shared surface');
  const sidebarRule = surfaces.match(/\.app-sidebar-surface\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(sidebarRule, /background:\s*var\(--app-surface-strong\);/, 'the desktop sidebar must be an opaque column');
  assert.doesNotMatch(sidebarRule, /backdrop-filter\s*:/);
  assert.doesNotMatch(desktop, /<aside className="[^"]*backdrop-blur/, 'the desktop sidebar must not be translucent');
});

test('mobile preview toolbars sit on matching safe-area margins', () => {
  const preview = readRepoFile('src/components/preview/PreviewToolbar.tsx');
  // The floating mobile settings button was removed, so undo/redo no longer reserves room for it.
  assert.equal(preview.includes('4.25rem'), false, 'undo/redo must not keep the old settings-button offset');
  // Controls share the same safe-area row; work actions only appear on desktop.
  const toolbar = preview.match(/className="([^"]*\bpreview-toolbar\b[^"]*)"/)?.[1];
  assert.ok(toolbar, 'the preview tools must share a toolbar row');
  const classes = new Set(toolbar.split(/\s+/));
  for (const token of [
    'absolute', 'flex', 'justify-between',
    'left-[calc(1rem+env(safe-area-inset-left))]',
    'right-[calc(1rem+env(safe-area-inset-right))]',
    'top-[calc(1rem+env(safe-area-inset-top))]',
    'lg:left-6', 'lg:right-6', 'lg:top-6',
  ]) {
    assert.ok(classes.has(token), `preview toolbar must include ${token}`);
  }
  assert.ok(!classes.has('flex-wrap'), 'the controls must not create a second toolbar row');
});

test('Tailwind arbitrary rgba classes do not contain spaces that prevent compilation', () => {
  const files = [
    'src/components/preview/PoemBox.tsx',
    'src/components/preview/CustomTextItems.tsx',
    'src/components/preview/LogoOverlay.tsx',
    'src/components/preview/SignatureOverlay.tsx',
    'src/components/preview/StampOverlay.tsx',
    'src/components/sidebar/SealInkControls.tsx',
    'src/components/sidebar/SignatureList.tsx',
  ];
  for (const file of files) {
    const content = readRepoFile(file);
    assert.doesNotMatch(content, /\[rgba\([^)]*\s[^)]*\)\]/, `${file} must not put spaces inside Tailwind rgba(...) arbitrary values`);
  }
});

test('export modal allows backdrop clicks and signature input is controlled', () => {
  const exportDialog = readRepoFile('src/components/preview/PreviewExportDialog.tsx');
  assert.match(exportDialog, /pointer-events-none[^"]*z-40/);
  assert.match(exportDialog, /app-dialog pointer-events-auto/);

  const signatureList = readRepoFile('src/components/sidebar/SignatureList.tsx');
  assert.match(signatureList, /value=\{sig\.text\}/);
  assert.match(signatureList, /onChange=\{\(e\) => decorations\.onSignatureChange\(sig\.id, \{ text: e\.target\.value \}\)\}/);
  assert.equal(signatureList.includes('defaultValue={sig.text}'), false);
});

test('toast provider uses motion/react, shared high-contrast surfaces, persistent live-region fallback, and all locales', () => {
  const toast = readRepoFile('src/components/ToastProvider.tsx');
  assert.match(toast, /from 'motion\/react'/);
  assert.equal(toast.includes('framer-motion'), false);
  assert.doesNotMatch(toast, /\bbg-(?:red|green)-500\b/);
  assert.match(toast, /app-toast-region/);
  assert.match(toast, /app-toast-success/);
  assert.match(toast, /app-toast-error/);
  // Browsers without document.ariaNotify get an always-mounted live region outside [popover].
  assert.match(toast, /data-toast-live-region=""/);
  assert.match(toast, /aria-live="polite"/);
  assert.match(toast, /aria-live="assertive"/);
  assert.match(toast, /aria-live="off"/);

  const tokens = readRepoFile('src/styles/tokens.css');
  const surfaces = readRepoFile('src/styles/surfaces.css');
  assert.match(tokens, /--app-toast-error:\s*#8f281e;/);
  assert.match(surfaces, /\.app-toast-error\s*\{\s*background:\s*var\(--app-toast-error\);/);

  const copy = readRepoFile('src/components/toastCopy.ts');
  for (const locale of ['en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'es', 'fr', 'de']) {
    assert.match(copy, new RegExp(`['"]?${locale}['"]?:\\s*\\{`), `toastCopy must cover ${locale}`);
  }
});

test('seal style gallery toggle keeps a 44px touch target and ContentPanel has no dead mobile branch', () => {
  const gallery = readRepoFile('src/components/sidebar/SealStyleGallery.tsx');
  assert.match(gallery, /aria-expanded=\{expanded\}[\s\S]*?\bmin-h-11\b/);

  const contentPanel = readRepoFile('src/components/sidebar/ContentPanel.tsx');
  assert.equal(contentPanel.includes('useMediaQuery'), false);
});
