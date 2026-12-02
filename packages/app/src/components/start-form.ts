import { spaceFolderName } from '../space-folder-name';
import type { NewSpaceDefaults, NotCreated } from '../start-shell';

/** The Start window's New Space form (UI-111), as the person has it. */

export type NewSpaceForm = Readonly<NewSpaceDefaults> & {
  /**
   * Why the last Create Space wrote or opened nothing, shown where it can be
   * fixed (`describeNotCreated`), until the name changes or Browse… chooses
   * a Location.
   */
  readonly notCreated: NotCreated | null;
};

/** The folder Create Space makes: `<location>/<folder name>`. */
export const newSpaceFolder = (form: NewSpaceDefaults): string => {
  const folder = spaceFolderName(form.name);
  return form.location.endsWith(form.separator)
    ? `${form.location}${folder}`
    : `${form.location}${form.separator}${folder}`;
};
