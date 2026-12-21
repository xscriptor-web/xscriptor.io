import type { Metadata } from "next";
import { getSortedArticles } from "@/app/lib/articles";
import { getMsg } from "@/app/lib/i18n-utils";
import BlogListClient from "@/app/components/blog/BlogListClient";
import enMessages from "../../../../messages/en.json";
import esMessages from "../../../../messages/es.json";
import deMessages from "../../../../messages/de.json";
import itMessages from "../../../../messages/it.json";
import frMessages from "../../../../messages/fr.json";

const allMessages: Record<string, Record<string, unknown>> = {
  en: enMessages,
  es: esMessages,
  de: deMessages,
  it: itMessages,
  fr: frMessages,
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const msgs = allMessages[locale] ?? allMessages.es;
  return {
    title: { absolute: getMsg(msgs, "BlogPage.metadataTitle") },
    description: getMsg(msgs, "BlogPage.metadataDescription"),
    openGraph: {
      title: getMsg(msgs, "BlogPage.metadataTitle"),
      description: getMsg(msgs, "BlogPage.metadataDescription"),
      locale:
        locale === "es"
          ? "es_ES"
          : locale === "en"
            ? "en_US"
            : locale === "de"
              ? "de_DE"
              : locale === "it"
                ? "it_IT"
                : "fr_FR",
    },
  };
}

export default async function BlogPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const articles = getSortedArticles(locale);

  return <BlogListClient articles={articles} />;
}
