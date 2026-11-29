import type { ComponentProps } from 'react';
import { Link } from 'react-router-dom';

type EditorRouteLinkProps = Omit<ComponentProps<typeof Link>, 'onClick'> & {
  /** Consult the current draft warning before leaving the editor in this tab. */
  canLeaveEditor: () => boolean;
};

export function EditorRouteLink({ canLeaveEditor, ...props }: EditorRouteLinkProps) {
  return (
    <Link
      {...props}
      onClick={(event) => {
        // Match React Router's ordinary same-tab link activation. Opening a
        // second tab or window does not unmount this editor.
        if (
          event.defaultPrevented || event.button !== 0 ||
          event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
          (props.target && props.target !== '_self')
        ) return;
        if (!canLeaveEditor()) event.preventDefault();
      }}
    />
  );
}
