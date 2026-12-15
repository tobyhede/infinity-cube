import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { Story, StoryDecorator } from '@ladle/react';
import { resolvedMapContent, titleName } from '@project/core';
import {
  DEFAULT_RESOURCE_BORDER,
  PluginResource,
  EntityActionsTrigger,
  ResourceRailAction,
  ResourceRailActions,
  ResourceRailKindActions,
  RESOURCE_BORDER_OPACITIES,
  RESOURCE_BORDER_STYLES,
  RESOURCE_BORDER_WIDTHS,
  ResourceBorderMenu,
  resourceBorderCss,
  type ResourceBorder,
} from '@project/ui';
import { productDestinationPath } from '@project/http';
import { spaceEntityActions } from '#src/entity-actions';
import { authoredSpace } from '../support/spaces';
import { resourceSizeVars } from '#src/resource';
import { CanvasResourceSpecimen } from '../support/CanvasResourceSpecimen';
import { CatalogueSection, Specimen } from '../support/Catalogue';
import { previewLightTheme } from '../support/catalogue-color-scheme';
import '../support/inventory.css';

const LightReference = (StoryComponent: Parameters<StoryDecorator>[0]) => {
  useLayoutEffect(previewLightTheme, []);
  return <StoryComponent />;
};

export default { title: 'Review/Resource Border', decorators: [LightReference] };

const NAME = 'Quarterly plan';

const describe = (border: ResourceBorder): string =>
  !border.shown ? 'off' : `${border.width} · ${border.style} · ${border.opacity}%`;

/** Takes the Resource's own border away, so only the reviewed one is drawn. */
const WITHOUT_OWN_BORDER: CSSProperties & { readonly '--canvas-resource-border-width': string } = {
  '--canvas-resource-border-width': '0px',
};

/** A Resource drawn inside the border under review. */
function Bordered({
  border,
  children,
}: {
  readonly border: ResourceBorder;
  readonly children: ReactNode;
}) {
  return (
    <div className="w-fit" style={resourceBorderCss(border)}>
      <div style={WITHOUT_OWN_BORDER}>{children}</div>
    </div>
  );
}

/** A Markdown command group above the Resource whose border it changes. */
function BorderedResource({
  initial,
  defaultOpen = false,
}: {
  readonly initial: ResourceBorder;
  readonly defaultOpen?: boolean;
}) {
  const [border, setBorder] = useState(initial);
  const [copied, setCopied] = useState<string | null>(null);
  const resource = authoredSpace.resources[0];
  const firstMap = authoredSpace.maps[0];
  if (!resource || !firstMap)
    throw new Error('Resource border story requires a Resource and a Map');
  const actions = spaceEntityActions({
    spaceId: authoredSpace.id,
    spaceTitle: authoredSpace.title,
    onCopy: (destination) => {
      setCopied(productDestinationPath(destination));
      return true;
    },
    onOpenIndependently: null,
    onRename: null,
  });
  return (
    <div className="min-h-screen bg-background p-8" style={resourceSizeVars}>
      <Bordered border={border}>
        <PluginResource
          resourceId={resource.id}
          kind={resource.kind}
          title={{ title: resource.title, readOnly: true, onReturnFocus: () => undefined }}
          content={resource.content}
          mapContent={resolvedMapContent(resource.kind, undefined)}
          outline="rectangle"
          state="rest"
          graphColor="#ffc53d"
          readOnly={false}
          entityActions={actions({ kind: 'resource', resource, map: firstMap })}
          operations={{
            kind: resource.kind,
            mapRail: (
              <ResourceBorderMenu
                name={titleName(resource.title)}
                value={border}
                onValueChange={setBorder}
                defaultOpen={defaultOpen}
              />
            ),
          }}
        />
        <ResourceRailKindActions kind={resource.kind}>
          <ResourceBorderMenu
            name={resource.title}
            value={border}
            onValueChange={setBorder}
            defaultOpen={defaultOpen}
          />
        </ResourceRailKindActions>
      </ResourceRailActions>
      <div className="mt-3 flex flex-wrap items-start gap-6">
        <Bordered border={border}>
          <PluginResource
            resourceId={resource.id}
            kind={resource.kind}
            title={{ title: resource.title, readOnly: true, onReturnFocus: () => undefined }}
            content={resource.content}
            mapContent={resolvedMapContent(resource.kind, undefined)}
            outline="rectangle"
            state="rest"
            graphColor="#ffc53d"
            readOnly={false}
            operations={{ kind: resource.kind }}
          />
        </Bordered>
        {authoredSpace.resources.slice(1, 2).map((selected) => (
          <PluginResource
            key={selected.id}
            resourceId={selected.id}
            kind={selected.kind}
            title={{ title: selected.title, readOnly: true, onReturnFocus: () => undefined }}
            content={selected.content}
            mapContent={resolvedMapContent(selected.kind, undefined)}
            outline="rectangle"
            state="selected"
            graphColor="#ffc53d"
            readOnly={false}
            operations={{ kind: selected.kind }}
            entityActions={actions({ kind: 'resource', resource: selected, map: firstMap })}
          />
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {copied === null ? 'Nothing copied.' : `Copied ${copied}`}
      </p>
    </div>
  );
}

export const Default: Story = () => <BorderedResource initial={DEFAULT_RESOURCE_BORDER} />;

export const Open: Story = () => <BorderedResource initial={DEFAULT_RESOURCE_BORDER} defaultOpen />;

export const NoBorder: Story = () => (
  <BorderedResource
    initial={{ shown: false, width: 'thick', style: 'dashed', opacity: 50 }}
    defaultOpen
  />
);

Default.meta = { iframed: true };
Open.meta = { iframed: true };
NoBorder.meta = { iframed: true };

export const Matrix: Story = () => {
  return (
    <div className="inv inv-sheet" style={resourceSizeVars}>
      <CatalogueSection
        title="Resource border — every width and style"
        note="The preview draws widths outside the Resource rect. A Resource normally draws its border inside the rect."
      >
        <div className="grid grid-cols-3 justify-items-start gap-6">
          {RESOURCE_BORDER_WIDTHS.flatMap((width) =>
            RESOURCE_BORDER_STYLES.map((style) => {
              const border: ResourceBorder = {
                shown: true,
                width: width.value,
                style: style.value,
                opacity: 100,
              };
              return (
                <Specimen key={`${width.value}-${style.value}`} label={describe(border)}>
                  <Bordered border={border}>
                    <CanvasResourceSpecimen title={NAME} />
                  </Bordered>
                </Specimen>
              );
            }),
          )}
        </div>
      </CatalogueSection>
      <CatalogueSection title="Resource border — every opacity">
        <div className="inv-row">
          {RESOURCE_BORDER_OPACITIES.map((opacity) => {
            const border: ResourceBorder = { ...DEFAULT_RESOURCE_BORDER, opacity };
            return (
              <Specimen key={opacity} label={`${opacity}%`}>
                <Bordered border={border}>
                  <CanvasResourceSpecimen title={NAME} />
                </Bordered>
              </Specimen>
            );
          })}
        </div>
      </CatalogueSection>
    </div>
  );
};
