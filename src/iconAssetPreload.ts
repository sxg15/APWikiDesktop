export interface TemplateIconAsset {
  templateId: string;
  path: string;
}

export interface EntryIconAsset {
  entryId: string;
  frameIndex: number;
  path: string;
}

export interface IconAssetPreloadPlan {
  revision: string;
  templateIcons: TemplateIconAsset[];
  entryIcons: EntryIconAsset[];
}

export function buildIconAssetPreloadPlan({
  entryIcons,
  templateIcons,
}: {
  entryIcons: EntryIconAsset[];
  templateIcons: TemplateIconAsset[];
}): IconAssetPreloadPlan {
  const sortedTemplateIcons = templateIcons
    .slice()
    .sort((left, right) => left.templateId.localeCompare(right.templateId));
  const sortedEntryIcons = entryIcons
    .slice()
    .sort(
      (left, right) =>
        left.entryId.localeCompare(right.entryId) ||
        left.frameIndex - right.frameIndex,
    );
  return {
    templateIcons: sortedTemplateIcons,
    entryIcons: sortedEntryIcons,
    revision: JSON.stringify([sortedTemplateIcons, sortedEntryIcons]),
  };
}
