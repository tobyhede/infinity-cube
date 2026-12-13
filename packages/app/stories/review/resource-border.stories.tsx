import { useState } from 'react';
import type { Story } from '@ladle/react';
import {
  DEFAULT_RESOURCE_BORDER,
  RESOURCE_BORDER_OPACITIES,
  RESOURCE_BORDER_STYLES,
  RESOURCE_BORDER_WIDTHS,
  ResourceBorderMenu,
  ResourceRailActions,
  ResourceRailSharedActions,
  resourceBorderCss,
  type ResourceBorder,
} from '@project/ui';
import { CatalogueSection, Specimen } from '../support/Catalogue';
import '../support/inventory.css';

/**
 * The Resource border control, staged for review: no Resource stores a border
 * yet, so nothing in production draws it. Each story holds the border in
 * story state and draws it on a plain box through `resourceBorderCss`, the
 * same CSS a Resource would take.
 */
export default { title: 'Review/Resource Border' };

const NAME = 'Quarterly plan';

const describe = (border: ResourceBorder): string =>
  border.width === 'none' ? 'none' : `${border.width} · ${border.style} · ${border.opacity}%`;

/** A Resource-sized box with a rail carrying the control, as the canvas would draw it. */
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
      <div className="flex h-[320px] w-[360px] items-start justify-center pt-4">
        <div
          className="relative flex h-40 w-64 flex-col rounded-[var(--canvas-resource-radius,8px)] bg-card"
          style={resourceBorderCss(border)}
        >
          <div className="flex items-center justify-between gap-2 px-3 pt-2">
            <span className="truncate text-chrome-sm font-medium">{NAME}</span>
            <ResourceRailActions aria-label={`Commands for ${NAME}`}>
              <ResourceRailSharedActions>
                <ResourceBorderMenu
                  name={NAME}
                  value={border}
                  onValueChange={setBorder}
                  defaultOpen={defaultOpen}
                />
              </ResourceRailSharedActions>
            </ResourceRailActions>
          </div>
        </div>
      </div>
    </Specimen>
  );
}

/** The rail at rest, with today's border: medium, solid, fully opaque. */
export const Default: Story = () => (
  <div className="inv inv-sheet">
    <CatalogueSection
      title="Resource border"
      note="The rail's border command shows the Resource's current border as its glyph. It opens a panel of width, style and opacity; each change draws on the Resource at once and the panel stays open until Escape, a press outside or the trigger closes it."
    >
      <BorderedResource initial={DEFAULT_RESOURCE_BORDER} />
    </CatalogueSection>
  </div>
);
Default.meta = { iframed: true };

/** The panel open on today's border, for reading the layout without a press. */
export const Open: Story = () => (
  <div className="inv inv-sheet">
    <CatalogueSection
      title="Resource border — open"
      note="Width: none and three steps, medium being today's border. Style: solid, dashed, dotted. Opacity: a slider that only lands on 0, 25, 50, 75 and 100."
    >
      <BorderedResource initial={DEFAULT_RESOURCE_BORDER} defaultOpen />
    </CatalogueSection>
  </div>
);
Open.meta = { iframed: true };

/** No border: style and opacity are disabled but keep their values. */
export const NoBorder: Story = () => (
  <div className="inv inv-sheet">
    <CatalogueSection
      title="Resource border — none"
      note="With no border there is nothing to style, so style and opacity are disabled. They keep their values: choosing a width brings the border back dashed at 50%."
    >
      <BorderedResource initial={{ width: 'none', style: 'dashed', opacity: 50 }} defaultOpen />
    </CatalogueSection>
  </div>
);
NoBorder.meta = { iframed: true };

/** Every width against every style, then every opacity, as a Resource would draw them. */
export const Matrix: Story = () => {
  const widths = RESOURCE_BORDER_WIDTHS.filter((entry) => entry.value !== 'none');
  return (
    <div className="inv inv-sheet">
      <CatalogueSection
        title="Resource border — every width and style"
        note="Drawn through resourceBorderCss over the theme's border colour and width token."
      >
        <div className="grid grid-cols-3 gap-6">
          {widths.flatMap((width) =>
            RESOURCE_BORDER_STYLES.map((style) => {
              const border: ResourceBorder = {
                width: width.value,
                style: style.value,
                opacity: 100,
              };
              return (
                <Specimen key={`${width.value}-${style.value}`} label={describe(border)}>
                  <div className="h-20 w-32 rounded-lg bg-card" style={resourceBorderCss(border)} />
                </Specimen>
              );
            }),
          )}
        </div>
      </CatalogueSection>
      <CatalogueSection title="Resource border — every opacity">
        <div className="grid grid-cols-5 gap-6">
          {RESOURCE_BORDER_OPACITIES.map((opacity) => {
            const border: ResourceBorder = { ...DEFAULT_RESOURCE_BORDER, opacity };
            return (
              <Specimen key={opacity} label={`${opacity}%`}>
                <div className="h-20 w-28 rounded-lg bg-card" style={resourceBorderCss(border)} />
              </Specimen>
            );
          })}
        </div>
      </CatalogueSection>
    </div>
  );
};
Matrix.meta = { iframed: true };
