import { Suspense, lazy, useState } from 'react';
import { ElementSelectionContext } from './elementSelection';
import { CanvasPreview } from './components/CanvasPreview';
import { CloudProjectAction, useCloudLibraryHandoff } from './cloudProjects/CloudProjectAction';
import { Sidebar } from './components/Sidebar';
import { EditorDraftGate } from './editor/EditorDraftGate';
import { useEditorController } from './hooks/useEditorController';
import type { EditorSessionInitialState } from './hooks/useEditorSession';
import { usePageMetadata } from './hooks/usePageMetadata';
import { PublishDialogLoading } from './sharing/PublishDialogLoading';
import { useLocalLibraryHandoff } from './localWorks/useLocalLibraryHandoff';
import { useToast } from './components/ToastProvider';
import { localWorksCopy } from './localWorks/copy';
import { UnkeptWorkDialog } from './localWorks/UnkeptWorkDialog';

const PublishDialog = lazy(async () => ({ default: (await import('./sharing/PublishDialog')).PublishDialog }));
const OnboardingModal = lazy(async () => ({ default: (await import('./components/OnboardingModal')).OnboardingModal }));

function EditorApp(initial: EditorSessionInitialState) {
  const cloudHandoff = useCloudLibraryHandoff();
  const [desktopWorkActions, setDesktopWorkActions] = useState<HTMLDivElement | null>(null);
  const [mobileWorkActions, setMobileWorkActions] = useState<HTMLDivElement | null>(null);
  usePageMetadata({
    title: 'InkPoem – Turn Poems into Beautiful Art with AI',
    description: 'Turn your poems into stunning visual art with AI. Customize typography, backgrounds, and styles. Export in high resolution. Free to start.',
    canonical: 'https://inkpoem.com/',
    ogTitle: 'InkPoem – Turn Poems into Beautiful Art with AI',
    ogDescription: 'Turn your poems into stunning visual art with AI. Customize typography, backgrounds, and styles. Export in high resolution.',
    ogUrl: 'https://inkpoem.com/',
    robots: 'index, follow',
  });
  const {
    language, t, draftMessages, elementSelection, sidebarProps, canvasPreviewProps,
    editorDocument, exportScene, openCloudDocument, newArtwork, prepareSwitch, unkeptWork, workBinding, bindCloudWork, reconcileCloudWork, isPristine,
    canLeaveEditor, saveError, retrySave, canUndo, canRedo, handleUndo, handleRedo,
    publishDialogVisited, publishDialogOpen, shareLibraryOpen, setPublishDialogOpen, publishArtwork,
    isOnboardingOpen, handleCloseOnboarding, handleStartFromOnboarding,
  } = useEditorController(initial);
  const { showToast } = useToast();
  const localHandoff = useLocalLibraryHandoff({
    prepare: prepareSwitch,
    open: (document, id, cloud) => openCloudDocument(document, cloud, { localWorkId: id, unsynced: !cloud?.clean }),
    startNew: newArtwork,
    onFailed: () => showToast(localWorksCopy[language].openFailed, 'error'),
  });

  return (
    <ElementSelectionContext.Provider value={elementSelection}>
    <div className="min-h-dvh bg-transparent flex flex-col lg:flex-row font-sans text-(--app-ink)">
      <Sidebar
        {...sidebarProps}
        workActionsRef={setMobileWorkActions}
        canLeaveEditor={canLeaveEditor}
        saveNotice={saveError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 shadow-lg">
            <span className="min-w-0 flex-1 break-words">{saveError === 'conflict' ? draftMessages.saveConflict : draftMessages.saveFailed}</span>
            {saveError === 'failure' ? (
              <button type="button" onClick={retrySave} className="shrink-0 rounded-md border border-red-400 px-3 py-2 font-medium hover:bg-red-100">
                {draftMessages.retrySaving}
              </button>
            ) : null}
          </div>
        ) : null}
      />

      <CanvasPreview {...canvasPreviewProps} canUndo={canUndo} canRedo={canRedo} onUndo={handleUndo} onRedo={handleRedo}
        workActionsRef={setDesktopWorkActions} />

      <CloudProjectAction language={language} editorDocument={editorDocument} exportScene={exportScene} onRestore={openCloudDocument}
        onNew={newArtwork} onPrepareSwitch={prepareSwitch} workBinding={workBinding} onBind={bindCloudWork} onVerifyClean={reconcileCloudWork} isPristine={isPristine}
        desktopTarget={desktopWorkActions} mobileTarget={mobileWorkActions}
        libraryProject={cloudHandoff.project} onHandoffClose={cloudHandoff.close} />

      {unkeptWork ? <UnkeptWorkDialog language={language} editorDocument={editorDocument} {...unkeptWork} /> : null}

      {publishDialogVisited ? (
        <Suspense fallback={publishDialogOpen ? (
          <PublishDialogLoading language={language} initialLibrary={shareLibraryOpen}
            onClose={() => setPublishDialogOpen(false)} />
        ) : null}>
          <PublishDialog
            language={language}
            isOpen={publishDialogOpen}
            onClose={() => setPublishDialogOpen(false)}
            initialLibrary={shareLibraryOpen}
            publish={publishArtwork}
          />
        </Suspense>
      ) : null}

      <Suspense fallback={null}>
        <OnboardingModal
          isOpen={isOnboardingOpen && !cloudHandoff.pending && !cloudHandoff.project && !localHandoff.pending}
          onClose={handleCloseOnboarding}
          onStartEditing={handleStartFromOnboarding}
          canLeaveEditor={canLeaveEditor}
          t={t}
        />
      </Suspense>
    </div>
    </ElementSelectionContext.Provider>
  );
}

export default function App() {
  return (
    <EditorDraftGate>
      {(loaded) => (
        <EditorApp initialState={loaded.state} initialRevision={loaded.revision}
          promoteInitial={loaded.state !== null && (loaded.revision === 0 || loaded.recoveredPending)} />
      )}
    </EditorDraftGate>
  );
}
