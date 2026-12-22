import type { Metadata } from "next";
import enMessages from "../../../../messages/en.json";
import esMessages from "../../../../messages/es.json";
import deMessages from "../../../../messages/de.json";
import itMessages from "../../../../messages/it.json";
import frMessages from "../../../../messages/fr.json";

const allMessages = {
  en: enMessages,
  es: esMessages,
  de: deMessages,
  it: itMessages,
  fr: frMessages,
} as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const msgs =
    allMessages[locale as keyof typeof allMessages] ?? allMessages.es;
  return {
    title: { absolute: msgs.LegalPage.metadataTitle },
    description: msgs.LegalPage.metadataDescription,
  };
}

export default function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
