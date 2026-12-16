import { isStoredAsset, lineFeedText, type Answer } from '@project/resource-api/domain';
import type { SaveTabSource, SourceTabRequest } from '@project/resource-api/view/host';
import type { NamedResource, SourceEditorDrawerStore } from './source-editor-drawer';

export function createSourceTabs(drawer: Pick<SourceEditorDrawerStore, 'publish' | 'withdraw'>) {
  return (
    resource: NamedResource,
    request: SourceTabRequest,
    commit: SaveTabSource,
    open?: () => Promise<Answer>,
  ) => {
    const id = Symbol('source tab');
    let value = request.text;
    let base = lineFeedText(value);
    let url = request.url;
    let savedUrl = url;
    let saving = false;
    let refusal: string | null = null;
    const close = () => {
      if (saving) return;
      drawer.withdraw(id);
    };
    const save = async () => {
      if (saving) return;
      const next = lineFeedText(value);
      saving = true;
      refusal = null;
      publish();
      try {
        const bytes = next === base ? undefined : new Blob([next], { type: request.mediaType });
        const result = await commit(url, bytes);
        if (isStoredAsset(result)) {
          url = result;
          savedUrl = result;
          base = next;
          if (open !== undefined && request.opensOnSave && lineFeedText(value) === next) {
            const opened = await open();
            if (opened !== 'completed' && opened !== 'unchanged') refusal = opened.refused;
          }
        } else {
          if (result.workingUrl !== undefined) {
            url = result.workingUrl;
            base = next;
          }
          refusal = result.refused;
        }
      } catch {
        refusal = 'Save failed. Your draft is still available.';
      }
      saving = false;
      if (refusal === null && next === lineFeedText(value)) close();
      else publish();
    };
    const type = (text: string) => {
      value = text;
      publish();
    };
    let name = resource.name;
    let shortTitle = resource.shortTitle;
    const rename = (nextName: string, nextTitle: string) => {
      if (nextName === name && nextTitle === shortTitle) return;
      name = nextName;
      shortTitle = nextTitle;
      publish();
    };
    const activate = () => undefined;
    const publish = () =>
      drawer.publish(id, {
        ...resource,
        rename,
        name,
        shortTitle,
        selected: true,
        select: activate,
        editor: {
          value,
          onValueChange: type,
          ariaLabel: request.labelForName?.(name) ?? request.ariaLabel,
          name,
          autoFocus: true,
          changed: url !== savedUrl || lineFeedText(value) !== base,
          saving,
          refusal,
          onSave: () => {
            void save();
          },
          onCancel: close,
        },
      });
    publish();
  };
}
