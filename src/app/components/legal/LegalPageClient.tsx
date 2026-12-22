"use client";

import { useT } from "@/app/i18n-provider";
import Footer from "@/app/components/footer/footer";
import styles from "./LegalPage.module.css";

type LegalSection = {
  id: string;
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  compact?: boolean;
};

export default function LegalPageClient() {
  const t = useT("LegalPage");
  const sections = t.raw<LegalSection[]>("sections") ?? [];
  const contactEmail = t("contactEmail");

  return (
    <div className={styles.page}>
      <article className={styles.document}>
        <header className={styles.header}>
          <span className={styles.kicker}>{t("kicker")}</span>
          <h1 className={styles.title}>
            {t("title")}{" "}
            <span className={styles.titleEm}>{t("titleEm")}</span>
          </h1>
          <p className={styles.intro}>{t("intro")}</p>
          <div className={styles.meta}>
            <span className={styles.updated}>
              {t("updatedLabel")}: {t("updated")}
            </span>
            <a className={styles.metaMail} href={`mailto:${contactEmail}`}>
              {contactEmail}
            </a>
          </div>
        </header>

        <nav className={styles.toc} aria-label={t("tocLabel")}>
          <span className={styles.tocLabel}>{t("tocLabel")}</span>
          <ol className={styles.tocList}>
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className={styles.tocLink}>
                  <span className={styles.tocNum}>{section.number}</span>
                  <span>{section.title}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className={styles.sections}>
          {sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className={`${styles.section} ${section.compact ? styles.compact : ""}`}
              aria-labelledby={`legal-${section.id}`}
            >
              <div className={styles.sectionHead}>
                <span className={styles.sectionNum} aria-hidden="true">
                  {section.number}
                </span>
                <h2 id={`legal-${section.id}`} className={styles.sectionTitle}>
                  {section.title}
                </h2>
              </div>
              <div className={styles.sectionBody}>
                {section.paragraphs.map((paragraph, index) => (
                  <p key={index} className={styles.para}>
                    {paragraph}
                  </p>
                ))}
                {section.bullets && section.bullets.length > 0 && (
                  <ul className={styles.list}>
                    {section.bullets.map((bullet, index) => (
                      <li key={index}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ))}
        </div>

        <aside
          className={styles.contact}
          aria-labelledby="legal-contact-title"
        >
          <h2 id="legal-contact-title" className={styles.contactTitle}>
            {t("contactTitle")}
          </h2>
          <p className={styles.contactText}>{t("contactText")}</p>
          <a className={styles.contactMail} href={`mailto:${contactEmail}`}>
            {contactEmail} <span aria-hidden="true">↗</span>
          </a>
        </aside>

        <Footer />
      </article>
    </div>
  );
}
