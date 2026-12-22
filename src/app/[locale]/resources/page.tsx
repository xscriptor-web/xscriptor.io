"use client";

import { useT } from "@/app/i18n-provider";
import { usePageMeta } from "@/app/hooks/usePageMeta";
import ResourcesExplorer from "@/app/components/resources/ResourcesExplorer";

export default function ResourcesPage() {
  const t = useT("ResourcesPage");
  usePageMeta(`${t("title1")} ${t("title1Em")}`);

  return <ResourcesExplorer />;
}
