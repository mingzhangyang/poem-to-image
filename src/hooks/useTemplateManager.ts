import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { DEFAULT_POEM_STYLE } from '../poemStyle';
import { createAsyncIntentGate } from '../asyncIntentGate';
import { createCustomTemplateSaveForm } from '../customTemplateSaveForm';
import { createReusableTemplateParts, type EditorDocument } from '../editorDocument';
import type { EditorTemplateParts, EditorTemplateSections } from '../editorCommands';
import { getTemplateDefinition } from '../templates';
import type { ShowPanel } from './useSidebarNavigation';
import type { EditorTemplateId, PoemLayerStyle, TemplateBackgroundConfig, TemplateDecorationsConfig, TemplateTypographyConfig, UserCustomTemplate } from '../types';



interface CustomTemplatesState {
  customTemplates: UserCustomTemplate[];
  canSaveCustomTemplate: boolean;
  saveCustomTemplate: (
    name: string,
    background: TemplateBackgroundConfig,
    typography: TemplateTypographyConfig,
    decorations: TemplateDecorationsConfig,
    poemStyle: PoemLayerStyle,
    shouldActivate: () => boolean,
  ) => Promise<UserCustomTemplate | null>;
  applyCustomTemplate: (id: string) => void;
  clearActiveCustomTemplate: () => void;
}

interface UseTemplateManagerParams {
  editorDocument: EditorDocument;
  applyEditorTemplate: (template: EditorTemplateParts, sections?: EditorTemplateSections) => void;
  /** Shows a sidebar panel on the user's behalf. */
  showPanel: ShowPanel;
  customTemplates: CustomTemplatesState;
}

export function useTemplateManager({
  editorDocument,
  applyEditorTemplate,
  showPanel,
  customTemplates,
}: UseTemplateManagerParams) {
  const [backgroundSelectionRevision, setBackgroundSelectionRevision] = useState(0);
  // Selection intent outlives individual cloud writes. Saving data does not
  // grant a pending request permission to replace a newer user selection.
  const selectionIntentRef = useRef(createAsyncIntentGate());
  const saveInFlightRef = useRef(false);
  // The save form lives here, not in the Templates panel, which unmounts when
  // another panel is shown while its save keeps running.
  const [saveForm] = useState(createCustomTemplateSaveForm);
  const saveFormState = useSyncExternalStore(saveForm.subscribe, saveForm.getState);

  // A built-in is now a background material, not a complete document style.
  const handleApplyTemplate = useCallback((templateId: EditorTemplateId) => {
    const template = getTemplateDefinition(templateId);
    if (!template) return;
    selectionIntentRef.current.invalidate();
    customTemplates.clearActiveCustomTemplate();
    applyEditorTemplate({
      background: template.background.backgroundSize === 'stretch'
        ? { ...template.background, backgroundSize: 'cover' }
        : template.background,
      typography: template.typography,
      decorations: template.decorations,
      poemStyle: template.poemStyle ?? { ...DEFAULT_POEM_STYLE },
    }, { background: true, typography: false, decorations: false, poemStyle: false });
    setBackgroundSelectionRevision(revision => revision + 1);
    showPanel('style', 'templates');
  }, [applyEditorTemplate, customTemplates, showPanel]);

  const handleApplyCustomTemplate = useCallback(
    (id: string) => {
      const template = customTemplates.customTemplates.find((t) => t.id === id);
      if (!template) return;
      selectionIntentRef.current.invalidate();
      applyEditorTemplate({
        background: template.background,
        typography: template.typography,
        decorations: template.decorations,
        poemStyle: template.poemStyle,
      });
      customTemplates.applyCustomTemplate(id);
      showPanel('style', 'templates');
    },
    [applyEditorTemplate, customTemplates, showPanel],
  );

  const handleSaveCustomTemplate = useCallback(
    async (name: string): Promise<boolean> => {
      // The identity may be unresolved while Clerk loads or changes account.
      // Do not treat a silent null result as a completed user save.
      if (!customTemplates.canSaveCustomTemplate) return false;
      // Refuse an overlapping save before it can claim the selection intent
      // of the one already in flight.
      if (saveInFlightRef.current) return false;
      saveInFlightRef.current = true;
      try {
        const saveEpoch = selectionIntentRef.current.begin();
        const shouldActivate = () => selectionIntentRef.current.isCurrent(saveEpoch);
        const { background: bgConfig, typography: typConfig, decorations: decConfig, poemStyle } =
          createReusableTemplateParts(editorDocument);
        const created = await customTemplates.saveCustomTemplate(
          name, bgConfig, typConfig, decConfig, poemStyle, shouldActivate,
        );
        if (!created) return false;
        // Never reset a template selected while this save was in flight.
        return true;
      } finally {
        saveInFlightRef.current = false;
      }
    },
    [editorDocument, customTemplates],
  );

  const handleSubmitCustomTemplateSave = useCallback(
    () => saveForm.submit(handleSaveCustomTemplate),
    [saveForm, handleSaveCustomTemplate],
  );

  const clearTemplateSelection = useCallback(() => {
    selectionIntentRef.current.invalidate();
    customTemplates.clearActiveCustomTemplate();
  }, [customTemplates.clearActiveCustomTemplate]);

  return {
    backgroundSelectionRevision,
    clearTemplateSelection,
    handleApplyTemplate,
    handleApplyCustomTemplate,
    customTemplateSaveForm: {
      ...saveFormState,
      onOpen: saveForm.open,
      onClose: saveForm.close,
      onNameChange: saveForm.setName,
      onSubmit: handleSubmitCustomTemplateSave,
    },
  };
}
