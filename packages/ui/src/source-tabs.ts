import { isStoredAsset, lineFeedText, type Answer } from '@project/resource-api/domain';
import type { SaveTabSource, SourceTabRequest } from '@project/resource-api/view/host';
import type { NamedResource, SourceEditorDrawerStore } from './source-editor-drawer';

export function createSourceTabs(drawer: Pick<SourceEditorDrawerStore, 'publish' | 'withdraw'>) {
  const tabs = new Map<symbol, () => void>();
  let selected: symbol | undefined;
  const select = (id: symbol) => {
    const previous = selected;
    selected = id;
    if (previous !== undefined && previous !== id) tabs.get(previous)?.();
    tabs.get(id)?.();
  };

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
    let saving = false;
    let refusal: string | null = null;
    const close = () => {
      if (saving) return;
      const order = [...tabs.keys()];
      const index = order.indexOf(id);
      tabs.delete(id);
      drawer.withdraw(id);
      if (id === selected) {
        selected = undefined;
        const beside = order[index + 1] ?? order[index - 1];
        if (beside !== undefined) select(beside);
      }
    };
    const save = async () => {
      if (saving || selected !== id) return;
      const next = lineFeedText(value);
      saving = true;
      refusal = null;
      publish();
      try {
        const bytes = next === base ? undefined : new Blob([next], { type: request.mediaType });
        const result = await commit(url, bytes);
        if (isStoredAsset(result)) {
          url = result;
          base = next;
          if (open !== undefined && request.opensOnSave && lineFeedText(value) === next) {
            const opened = await open();
            if (opened !== 'completed' && opened !== 'unchanged') refusal = opened.refused;
          }
        } else refusal = result.refused;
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
    const activate = () => select(id);
    const publish = () =>
      drawer.publish(id, {
        ...resource,
        selected: selected === id,
        select: activate,
        editor: {
          value,
          onValueChange: type,
          ariaLabel: request.ariaLabel,
          name: resource.name,
          autoFocus: selected === id,
          changed: lineFeedText(value) !== base,
          saving,
          refusal,
          onSave: () => {
            void save();
          },
          onCancel: close,
        },
      });
    tabs.set(id, publish);
    select(id);
  };
}
