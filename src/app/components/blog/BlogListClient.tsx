'use client';

import { useRef, useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { useT, useLocale } from '@/app/i18n-provider';
import type { ArticleMetadata } from '@/app/lib/articles';
import styles from './BlogListPage.module.css';

interface BlogListClientProps {
  articles: ArticleMetadata[];
}

export default function BlogListClient({ articles }: BlogListClientProps) {
  const t = useT('BlogPage');
  const locale = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const allCategories = useMemo(() => {
    const cats = new Set<string>();
    articles.forEach((a) => a.categories?.forEach((c) => cats.add(c)));
    return Array.from(cats).sort();
  }, [articles]);

  const filteredArticles = useMemo(() => {
    return articles.filter((a) => {
      if (search) {
        const q = search.toLowerCase();
        const match =
          a.title.toLowerCase().includes(q) ||
          a.excerpt?.toLowerCase().includes(q) ||
          a.categories?.some((c) => c.toLowerCase().includes(q));
        if (!match) return false;
      }
      if (selectedCategory) {
        if (!a.categories?.some((c) => c.toLowerCase() === selectedCategory.toLowerCase())) return false;
      }
      return true;
    });
  }, [articles, search, selectedCategory]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const sectionEls = container.querySelectorAll<HTMLElement>('[data-section]');

    const handleScroll = () => {
      const mid = window.innerHeight / 2;
      let bestIdx = 0;
      let bestDist = Infinity;
      sectionEls.forEach((el) => {
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.top + rect.height / 2 - mid);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = Number(el.getAttribute('data-section'));
        }
      });
      setActiveIndex(bestIdx);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [filteredArticles]);

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString(
      locale === 'de' ? 'de-DE' : locale === 'it' ? 'it-IT' : locale === 'fr' ? 'fr-FR' : locale === 'en' ? 'en-US' : 'es-ES',
      { year: 'numeric', month: 'long', day: 'numeric' },
    );
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.filterBar}>
        <input
          type="text"
          className={styles.filterInput}
          placeholder={t('search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t('search')}
        />
        <span className={styles.filterDivider} />
        {allCategories.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`${styles.filterPill} ${selectedCategory === cat ? styles.filterPillActive : ''}`}
            onClick={() => setSelectedCategory(selectedCategory === cat ? null : cat)}
            aria-pressed={selectedCategory === cat}
          >
            {cat}
          </button>
        ))}
      </div>

      {filteredArticles.length === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyText}>{t('empty')}</p>
        </div>
      ) : (
        <div ref={containerRef} className={styles.sectionsContainer}>
          {filteredArticles.map((article, i) => {
            const alignLeft = i % 2 === 0;
            return (
              <div key={article.slug} data-section={i} className={i === 0 ? styles.firstSection : ''}>
                <section
                  className={`${styles.articleSection} ${
                    i === activeIndex ? styles.articleActive : styles.articleBlurred
                  }`}
                >
                  {article.image ? (
                    <img
                      src={encodeURI(article.image)}
                      alt=""
                      className={styles.articleBg}
                      loading={i === 0 ? 'eager' : 'lazy'}
                    />
                  ) : (
                    <div className={styles.articleBgGradient} />
                  )}
                  {article.image && <div className={styles.articleOverlay} />}

                  <div className={styles.articleContent}>
                    <div className={`${styles.articleTextBlock} ${alignLeft ? styles.textLeft : styles.textRight}`}>
                      <Link href={`/${locale}/blog/${article.slug}/`} className={styles.articleTitle}>
                        <span className={styles.wordBg}>{article.title}</span>
                      </Link>

                      {article.excerpt && (
                        <p className={styles.articleExcerpt}>
                          <span className={styles.wordBg}>{article.excerpt}</span>
                        </p>
                      )}

                      <div className={`${styles.articleMeta} ${!alignLeft ? styles.justifyEnd : ''}`}>
                        {article.categories?.slice(0, 2).map((cat) => (
                          <span key={cat} className={styles.categoryPill}>
                            {cat}
                          </span>
                        ))}
                        <span className={styles.metaDot} />
                        <span className={styles.metaItem}>{formatDate(article.date)}</span>
                        <span className={styles.metaDot} />
                        <span className={styles.metaItem}>
                          {t('readingTime', { minutes: String(article.readingTime) })}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
