type GeohashLodLevelType = 'coarse' | 'fine';

type GeohashLodRoleType = 'fill' | 'label';

export class GeohashLodLayerOrder {

  static resolve(
    coarseCount: number,
    fineCount: number
  ): { readonly 'level': GeohashLodLevelType; readonly 'role': GeohashLodRoleType }[] {
    const fills: { readonly 'level': GeohashLodLevelType; readonly 'role': GeohashLodRoleType }[] = [];
    const labels: { readonly 'level': GeohashLodLevelType; readonly 'role': GeohashLodRoleType }[] = [];
    if (coarseCount > 0) {
      fills.push({ 'level': 'coarse', 'role': 'fill' });
      labels.push({ 'level': 'coarse', 'role': 'label' });
    }
    if (fineCount > 0) {
      fills.push({ 'level': 'fine', 'role': 'fill' });
      labels.push({ 'level': 'fine', 'role': 'label' });
    }
    return [...fills, ...labels];
  }

  static layerId(entry: { readonly 'level': GeohashLodLevelType; readonly 'role': GeohashLodRoleType }): string {
    return entry.role === 'fill'
      ? `geohash-lod-${entry.level}`
      : `geohash-lod-${entry.level}-label`;
  }

}
