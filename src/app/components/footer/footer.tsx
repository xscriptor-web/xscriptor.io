"use client";
import { useLocale, useT } from "@/app/i18n-provider";
import styles from "./footer.module.css";

export default function Footer() {
  const t = useT("Footer");
  const locale = useLocale();
  return (
    <footer className={styles.footer}>
      <span>{t("text")} &copy;</span>
      <span className={styles.separator} aria-hidden="true">
        ·
      </span>
      <a className={styles.link} href={`/${locale}/legal`}>
        {t("legal")}
      </a>
    </footer>
  );
}
