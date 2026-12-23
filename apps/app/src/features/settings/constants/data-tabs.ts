export const DATA_TABS = ["exports", "retention", "discovery"] as const;

export type DataTab = (typeof DATA_TABS)[number];
