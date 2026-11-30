import type { SpaceSessionState } from '@project/persistence';

export function needsLeaveGuard(
  persistence: SpaceSessionState['persistence']['kind'],
  replacingImage: boolean,
): boolean {
  return persistence !== 'settled' || replacingImage;
}
