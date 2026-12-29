import { normalizeTagArray } from "@/utils/shareTags";

interface SearchableListItem {
  name?: unknown;
  displayName?: unknown;
  "display-name"?: unknown;
  remark?: unknown;
  tag?: unknown;
}

interface ListSearchOptions {
  includeRemark?: boolean;
}

interface ListSearchAppearanceSetting {
  isSimpleMode?: boolean;
  isSimpleShowRemark?: boolean;
}

const normalizeSearchText = (value: unknown) => {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value).trim().toLowerCase();
};

export const getListSearchDisplayName = (item: SearchableListItem) => {
  return (
    normalizeSearchText(item.displayName)
    || normalizeSearchText(item["display-name"])
    || normalizeSearchText(item.name)
  );
};

export const shouldSearchListRemark = (appearanceSetting: ListSearchAppearanceSetting) => {
  return !appearanceSetting.isSimpleMode || Boolean(appearanceSetting.isSimpleShowRemark);
};

export const listItemMatchesSearch = (
  item: SearchableListItem,
  query: string,
  options: ListSearchOptions = {},
) => {
  const normalizedQuery = normalizeSearchText(query);

  if (!normalizedQuery) {
    return true;
  }

  if (getListSearchDisplayName(item).includes(normalizedQuery)) return true;
  if (options.includeRemark !== false && normalizeSearchText(item.remark).includes(normalizedQuery)) return true;

  // Array tags are already separate terms. Avoid allocating a Set and two
  // arrays on every keystroke, while still handling legacy comma-separated tags.
  const tags = Array.isArray(item.tag) ? item.tag : normalizeTagArray(item.tag);
  return tags.some((tag) => typeof tag === "string" && normalizeSearchText(tag).includes(normalizedQuery));
};
