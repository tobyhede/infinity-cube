interface PlacementOffer {
  readonly kind: string;
}

export function placementOffer<T extends PlacementOffer>(
  offers: readonly T[],
  kind: string,
): T | undefined {
  return offers.find((offer) => offer.kind === kind);
}
