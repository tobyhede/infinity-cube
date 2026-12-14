import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { Story, StoryDecorator } from '@ladle/react';
import { resolvedMapContent } from '@project/core';
import {
  DEFAULT_RESOURCE_BORDER,
  PluginResource,
  RESOURCE_BORDER_OPACITIES,
  RESOURCE_BORDER_STYLES,
  RESOURCE_BORDER_WIDTHS,
  ResourceBorderMenu,
  resourceBorderCss,
  type ResourceBorder,
} from '@project/ui';
import { productDestinationPath } from '@project/http';
import { copyLink } from '#src/clipboard';
import { spaceEntityActions } from '#src/entity-actions';
import { authoredSpace } from '../support/spaces';
import { resourceSizeVars } from '#src/resource';
import { CanvasResourceSpecimen } from '../support/CanvasResourceSpecimen';
import { CatalogueSection, Specimen } from '../support/Catalogue';
import { previewLightTheme } from '../support/catalogue-color-scheme';
import '../support/inventory.css';

/**
 * The Resource border control, staged for review: no Resource stores a border
 * yet, so `PluginResource` draws only today's. Each story draws a real
 * Resource with its own border taken away, and the chosen border around it
 * through `resourceBorderCss`, the CSS a Resource would take. The menu sits on
 * the Resource's own rail, where the host's commands go (UI-13).
 */
const LightReference: StoryDecorator = (StoryComponent) => {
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

/** A Closed Markdown Resource whose rail carries the border control. */
function BorderedResource({
  initial,
  defaultOpen = false,
}: {
  readonly initial: ResourceBorder;
  readonly defaultOpen?: boolean;
}) {
  const [border, setBorder] = useState(initial);
  const resource = authoredSpace.resources[0];
  const firstMap = authoredSpace.maps[0];
  if (!resource || !firstMap)
    throw new Error('Resource border story requires a Resource and a Map');
  const actions = spaceEntityActions({
    spaceId: authoredSpace.id,
    spaceTitle: authoredSpace.title,
    onCopy: async (destination) =>
      (await copyLink(
        new URL(productDestinationPath(destination), window.location.origin).href,
      )) === null,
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
                name={resource.title}
                value={border}
                onValueChange={setBorder}
                defaultOpen={defaultOpen}
              />
            ),
          }}
        />
      </Bordered>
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

/** Every width against every style, then every opacity, as a Resource would draw them. */
export const Matrix: Story = () => {
  return (
    <div className="inv inv-sheet" style={resourceSizeVars}>
      <CatalogueSection
        title="Resource border — every width and style"
        note="Drawn through resourceBorderCss in the theme's ink, at multiples of its border width."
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
