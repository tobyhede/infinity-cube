import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Story } from '@ladle/react';
import { newResourceDocument, resolvedMapContent } from '@project/core';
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
import { resourceSizeVars } from '#src/resource';
import { CanvasResourceSpecimen } from '../support/CanvasResourceSpecimen';
import { CatalogueSection, Specimen } from '../support/Catalogue';
import '../support/inventory.css';

/**
 * The Resource border control, staged for review: no Resource stores a border
 * yet, so `PluginResource` draws only today's. Each story draws a real
 * Resource with its own border taken away, and the chosen border around it
 * through `resourceBorderCss`, the CSS a Resource would take. The menu sits on
 * the Resource's own rail, where the host's commands go (UI-13).
 */
export default { title: 'Review/Resource Border' };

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
  return (
    <Specimen label={describe(border)}>
      <div className="flex h-[320px] w-[360px] items-start justify-center pt-12">
        <Bordered border={border}>
          <PluginResource
            resourceId="story-resource-border"
            kind="markdown"
            title={{ title: NAME, readOnly: true, onReturnFocus: () => undefined }}
            content={newResourceDocument('markdown', NAME)?.content ?? {}}
            mapContent={resolvedMapContent('markdown', undefined)}
            outline="rectangle"
            state="rest"
            graphColor="#ffc53d"
            readOnly={false}
            operations={{
              kind: 'markdown',
              mapRail: (
                <ResourceBorderMenu
                  name={NAME}
                  value={border}
                  onValueChange={setBorder}
                  defaultOpen={defaultOpen}
                />
              ),
            }}
          />
        </Bordered>
      </div>
    </Specimen>
  );
}

/** The rail at rest, with today's border: medium, solid, fully opaque. */
export const Default: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Resource border"
      note="The rail's border command shows the Resource's current border as its glyph. It opens one menu: a Border checkbox, then Width, Style and Opacity, each a captioned group of radio rows with a line sample as the icon. Choosing a row draws it on the Resource and leaves the menu open until Escape or a press outside."
    >
      <BorderedResource initial={DEFAULT_RESOURCE_BORDER} />
    </CatalogueSection>
  </div>
);

/** The menu open on today's border, for reading the layout without a press. */
export const Open: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Resource border — open"
      note="Border: on or off. Width: three steps, medium being today's border. Style: solid, dashed, dotted. Opacity: 0, 25, 50, 75 and 100%, each drawn in the current width and style."
    >
      <BorderedResource initial={DEFAULT_RESOURCE_BORDER} defaultOpen />
    </CatalogueSection>
  </div>
);

/** Border off: the Width, Style and Opacity groups are unavailable but keep their values. */
export const NoBorder: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Resource border — off"
      note="With the Border checkbox off there is nothing to draw, so the Width, Style and Opacity groups are unavailable. They keep their values: turning Border on brings it back thick, dashed at 50%."
    >
      <BorderedResource
        initial={{ shown: false, width: 'thick', style: 'dashed', opacity: 50 }}
        defaultOpen
      />
    </CatalogueSection>
  </div>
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
