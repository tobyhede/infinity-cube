import type { ReactNode } from 'react';
import type { Story } from '@ladle/react';
import { StartPage } from '#components/StartPage';
import { storyStartShell } from '../support/start-shell-fixture';

/**
 * The production Start window page (Storage ST-131, UI-111) with Recent
 * filled in, as the shell hands it from Recent (issue #641).
 * It is still staged here rather than in the stable catalogue, which would
 * add a parity claim to `components/start-window.stories.tsx`.
 */
export default { title: 'Review/Start Window Recent' };

const Window = ({ children }: { children: ReactNode }) => (
  <div className="h-[520px] w-[720px] overflow-hidden border border-border">{children}</div>
);

/**
 * Recent as the shell hands it: each Space's Title over its folder, SQLite
 * file or database URL, one open in a window, one that did not open at
 * launch with its reason, Try again and Remove, and one that is gone.
 */
export const WithRecentSpaces: Story = () => (
  <Window>
    <StartPage
      shell={storyStartShell([
        {
          dataSource: { folder: '/Users/ada/Documents/quarterly-review' },
          title: 'Quarterly review',
          open: true,
        },
        { dataSource: { sqliteFile: '/Users/ada/Documents/cube.db' }, title: 'Untitled Space' },
        {
          dataSource: { postgresDatabase: 'postgres://ada@db.example.com/team' },
          title: 'Team notes',
        },
        {
          dataSource: { folder: '/Users/ada/Desktop/old-keynote' },
          title: 'Old keynote',
          problem: { kind: 'gone', reason: 'This folder is no longer there.' },
        },
        {
          dataSource: { folder: '/Users/ada/Projects/design-system-tour' },
          title: 'Design system tour',
          problem: {
            kind: 'failed',
            reason: 'This Space didn’t open because one of its files couldn’t be read.',
          },
        },
      ])}
    />
  </Window>
);
WithRecentSpaces.meta = { iframed: true };
