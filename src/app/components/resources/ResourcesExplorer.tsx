"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import dynamic from "next/dynamic";
import { motion, useReducedMotion } from "framer-motion";
import { useT } from "@/app/i18n-provider";
import {
  orderedResourceRepos,
  resourceContributors,
} from "@/data/resources/resources.data";
import { xPalettes, xAccentColors } from "@/data/resources/palettes.data";
import type {
  ContributorRole,
  ResourceCategory,
  ResourceContributor,
  ResourceRepo,
} from "@/types/resources/resources.types";
import { XTextDecrypt } from "@/app/components/Xtexts";
import Footer from "@/app/components/footer/footer";
import styles from "./ResourcesExplorer.module.css";

const ResourcesScene = dynamic(() => import("./ResourcesScene"), {
  ssr: false,
});

type Translate = ReturnType<typeof useT>;
type ViewMode = "orbit" | "archive";
type FilterValue = "all" | ResourceCategory;
type ExtendedOrg = { name: string; desc: string };

type RepoCredit = {
  contributor: ResourceContributor;
  role: ContributorRole;
};

type RepoView = {
  name: string;
  href: string;
  desc: string;
  order: number;
  credits: RepoCredit[];
};

type OrgView = {
  org: ResourceRepo;
  description: string;
  repos: RepoView[];
  total: number;
  contributors: ResourceContributor[];
};

type PaletteItem =
  | {
      kind: "org";
      orgName: string;
      label: string;
      sub: string;
      order: number;
      credit?: string;
    }
  | {
      kind: "repo";
      orgName: string;
      repoName: string;
      repoIndex: number;
      label: string;
      sub: string;
      credit?: string;
    };

const ORGS = orderedResourceRepos;
const ORG_COUNT = ORGS.length;
const TOTAL_REPOS = ORGS.reduce((sum, org) => sum + org.repos.length, 0);

const FILTERS: FilterValue[] = [
  "all",
  "themes",
  "tools",
  "systems",
  "web",
  "ai",
  "legacy",
];

const FILTER_LABEL_KEY: Record<FilterValue, string> = {
  all: "filterAll",
  themes: "filterThemes",
  tools: "filterTools",
  systems: "filterSystems",
  web: "filterWeb",
  ai: "filterAi",
  legacy: "filterLegacy",
};

const CATEGORY_LABEL_KEY: Record<ResourceCategory, string> = {
  themes: "filterThemes",
  tools: "filterTools",
  systems: "filterSystems",
  web: "filterWeb",
  ai: "filterAi",
  legacy: "filterLegacy",
};

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function accentVar(index: number) {
  return `var(--cc${(index % 6) + 1})`;
}

function accentHex(index: number) {
  return xAccentColors[index % xAccentColors.length];
}

function accentAltHex(index: number) {
  return xAccentColors[(index + 4) % xAccentColors.length];
}

function prettyHref(href: string) {
  return href.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

function resolveContributors(keys?: string[]) {
  return (keys ?? [])
    .map((key) => resourceContributors[key])
    .filter((item): item is ResourceContributor => Boolean(item));
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function LogoImages({ org }: { org: ResourceRepo }) {
  const lightClass = [
    org.logoDark ? styles.logoThemeLight : "",
    org.darkInvert ? styles.logoInvertDark : "",
    org.logoCover ? styles.logoCover : "",
  ]
    .filter(Boolean)
    .join(" ");

  const darkClass = [styles.logoThemeDark, org.logoCover ? styles.logoCover : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <img
        src={org.logo}
        alt=""
        className={lightClass || undefined}
        loading="eager"
        decoding="async"
        draggable={false}
      />
      {org.logoDark && (
        <img
          src={org.logoDark}
          alt=""
          className={darkClass}
          loading="eager"
          decoding="async"
          draggable={false}
        />
      )}
    </>
  );
}

export default function ResourcesExplorer() {
  const t = useT("ResourcesPage");
  const tRes = useT("Resources");
  const tTimeline = useT("PortfolioTimeline");
  const reduceMotion = useReducedMotion() ?? false;

  const [view, setView] = useState<ViewMode>("orbit");
  const [activeOrgName, setActiveOrgName] = useState(ORGS[0]?.name ?? "");
  const [activeRepoIndex, setActiveRepoIndex] = useState(0);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteCursor, setPaletteCursor] = useState(0);

  const [archiveQuery, setArchiveQuery] = useState("");
  const [archiveCategory, setArchiveCategory] = useState<FilterValue>("all");

  const [canRender3D, setCanRender3D] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [deckWidth, setDeckWidth] = useState(420);

  const rootRef = useRef<HTMLDivElement>(null);
  const dossierRef = useRef<HTMLDivElement>(null);
  const topbarRef = useRef<HTMLElement>(null);
  const carouselViewportRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const paletteInputRef = useRef<HTMLInputElement>(null);
  const paletteListRef = useRef<HTMLDivElement>(null);
  const paletteReturnFocusRef = useRef<HTMLElement | null>(null);
  const archiveSearchRef = useRef<HTMLInputElement>(null);

  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    pointerId: -1,
  });
  const suppressClickRef = useRef(false);

  const orgDesc = (key: string) => {
    const value = tRes(`org.${key}`);
    return value === `org.${key}` ? "" : value;
  };
  const repoDescMap = (key: string) =>
    tRes.raw<Record<string, string> | undefined>(`repo.${key}`) ?? {};

  const allViews: OrgView[] = ORGS.map((org) => {
    const description = orgDesc(org.name);
    const descriptions = repoDescMap(org.name);
    const repos: RepoView[] = org.repos.map((name, i) => {
      const repoCredit = org.repoCredits?.[name];
      const contributor = repoCredit
        ? resourceContributors[repoCredit.contributor]
        : undefined;
      const credits: RepoCredit[] =
        repoCredit && contributor
          ? [{ contributor, role: repoCredit.role }]
          : [];
      return {
        name,
        href: `${org.href.replace(/\/$/, "")}/${name}`,
        desc: descriptions[name] ?? "",
        order: i + 1,
        credits,
      };
    });
    return {
      org,
      description,
      repos,
      total: repos.length,
      contributors: resolveContributors(org.contributors),
    };
  });

  const activeOrgView =
    allViews.find((item) => item.org.name === activeOrgName) ?? allViews[0];
  const activeOrgIndex = Math.max(
    0,
    allViews.findIndex((item) => item.org.name === activeOrgView.org.name)
  );
  const activeRepoTotal = activeOrgView.repos.length;
  const safeRepoIndex = activeRepoTotal
    ? Math.min(Math.max(activeRepoIndex, 0), activeRepoTotal - 1)
    : 0;
  const activeRepo = activeOrgView.repos[safeRepoIndex];

  const activeOrgDisplay =
    activeOrgView.org.displayName ?? activeOrgView.org.name;

  const normalizedArchiveQuery = normalize(archiveQuery.trim());

  const archiveViews: OrgView[] = allViews
    .filter(
      (item) =>
        archiveCategory === "all" || item.org.category === archiveCategory
    )
    .map((item) => {
      if (!normalizedArchiveQuery) return item;
      const orgCreditText = item.contributors
        .map((contributor) => `${contributor.name} ${contributor.login}`)
        .join(" ");
      const orgMatches = normalize(
        `${item.org.displayName ?? item.org.name} ${item.org.name} ${item.description} ${orgCreditText}`
      ).includes(normalizedArchiveQuery);
      const repos = orgMatches
        ? item.repos
        : item.repos.filter((repo) => {
            const repoCreditText = repo.credits
              .map(
                (credit) =>
                  `${credit.contributor.name} ${credit.contributor.login}`
              )
              .join(" ");
            return normalize(`${repo.name} ${repo.desc} ${repoCreditText}`).includes(
              normalizedArchiveQuery
            );
          });
      return { ...item, repos };
    })
    .filter((item) => !normalizedArchiveQuery || item.repos.length > 0);

  const archiveOrgCount = archiveViews.length;
  const archiveRepoCount = archiveViews.reduce(
    (sum, item) => sum + item.repos.length,
    0
  );

  const paletteItems: PaletteItem[] = (() => {
    const query = normalize(paletteQuery.trim());
    if (!query) {
      return allViews.map((item, i) => ({
        kind: "org" as const,
        orgName: item.org.name,
        label: item.org.displayName ?? item.org.name,
        sub: item.description,
        order: i + 1,
        credit: item.contributors.length
          ? item.contributors.map((contributor) => contributor.name).join(", ")
          : undefined,
      }));
    }

    const items: PaletteItem[] = [];
    allViews.forEach((item, i) => {
      const display = item.org.displayName ?? item.org.name;
      const orgCreditText = item.contributors
        .map((contributor) => `${contributor.name} ${contributor.login}`)
        .join(" ");
      if (
        normalize(
          `${display} ${item.org.name} ${item.description} ${orgCreditText}`
        ).includes(query)
      ) {
        items.push({
          kind: "org",
          orgName: item.org.name,
          label: display,
          sub: item.description,
          order: i + 1,
          credit: item.contributors.length
            ? item.contributors.map((contributor) => contributor.name).join(", ")
            : undefined,
        });
      }
      item.repos.forEach((repo, repoIndex) => {
        const repoCreditText = repo.credits
          .map(
            (credit) => `${credit.contributor.name} ${credit.contributor.login}`
          )
          .join(" ");
        if (
          normalize(`${repo.name} ${repo.desc} ${repoCreditText}`).includes(query)
        ) {
          items.push({
            kind: "repo",
            orgName: item.org.name,
            repoName: repo.name,
            repoIndex,
            label: `${display} / ${repo.name}`,
            sub: repo.desc,
            credit: repo.credits.length
              ? repo.credits
                  .map((credit) => credit.contributor.name)
                  .join(", ")
              : undefined,
          });
        }
      });
    });
    return items;
  })();

  const safePaletteCursor = paletteItems.length
    ? Math.min(paletteCursor, paletteItems.length - 1)
    : 0;

  const ecosystemOrgs =
    tTimeline.raw<ExtendedOrg[]>("present_ecosystem_orgs") ?? [];
  const knownOrgNames = new Set(
    ORGS.map((org) => normalize(org.displayName ?? org.name))
  );
  const extendedOrgs = ecosystemOrgs.filter(
    (org) => !knownOrgNames.has(normalize(org.name))
  );

  useEffect(() => {
    const hash = window.location.hash.match(/^#org-(.+)$/);
    if (hash) {
      const name = decodeURIComponent(hash[1]);
      if (ORGS.some((org) => org.name === name)) {
        setActiveOrgName(name);
        setActiveRepoIndex(0);
      }
    }

    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    let webgl = false;
    try {
      const probe = document.createElement("canvas");
      webgl = Boolean(
        probe.getContext("webgl2") || probe.getContext("webgl")
      );
    } catch {
      webgl = false;
    }
    setCanRender3D(!mql.matches && webgl);
  }, []);

  useEffect(() => {
    if (view !== "orbit") return;
    const el = carouselViewportRef.current;
    if (!el) return;
    const update = () => setDeckWidth(el.clientWidth || 420);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [view]);

  const selectOrg = useCallback(
    (name: string, repoIndex = 0, scrollOnMobile = true) => {
      setActiveOrgName(name);
      setActiveRepoIndex(repoIndex);
      setDragging(false);
      try {
        window.history.replaceState(null, "", `#org-${name}`);
      } catch {}
      if (scrollOnMobile && window.innerWidth < 1024) {
        requestAnimationFrame(() => {
          dossierRef.current?.scrollIntoView({
            behavior: reduceMotion ? "auto" : "smooth",
            block: "start",
          });
        });
      }
    },
    [reduceMotion]
  );

  const stepRepo = useCallback((delta: number) => {
    setActiveRepoIndex((prev) => {
      const len = activeOrgView.repos.length;
      if (!len) return 0;
      const clamped = Math.min(Math.max(prev, 0), len - 1);
      return (((clamped + delta) % len) + len) % len;
    });
  }, [activeOrgView.repos.length]);

  const openPalette = useCallback(() => {
    paletteReturnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setPaletteQuery("");
    setPaletteCursor(0);
    setPaletteOpen(true);
  }, []);

  const closePalette = useCallback(() => {
    setPaletteOpen(false);
    requestAnimationFrame(() => {
      paletteReturnFocusRef.current?.focus?.();
    });
  }, []);

  const choosePaletteItem = useCallback(
    (item: PaletteItem) => {
      const wasArchive = view === "archive";
      setView("orbit");
      selectOrg(
        item.orgName,
        item.kind === "repo" ? item.repoIndex : 0,
        false
      );
      closePalette();
      if (wasArchive) {
        window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
      }
    },
    [closePalette, reduceMotion, selectOrg, view]
  );

  const switchView = (next: ViewMode) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };

  const focusOrgInOrbit = (name: string) => {
    setView("orbit");
    selectOrg(name, 0, false);
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };

  const resetArchiveFilters = () => {
    setArchiveQuery("");
    setArchiveCategory("all");
  };

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const isTyping =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (paletteOpen) return;

      if (
        event.key === "/" &&
        !isTyping &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault();
        if (view === "archive") archiveSearchRef.current?.focus();
        else openPalette();
        return;
      }

      if (isTyping || view !== "orbit") return;

      const len = activeOrgView.repos.length;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (!len) return;
        event.preventDefault();
        stepRepo(event.key === "ArrowRight" ? 1 : -1);
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const dir = event.key === "ArrowDown" ? 1 : -1;
        const current = ORGS.findIndex((org) => org.name === activeOrgName);
        const next = ORGS[(current + dir + ORGS.length) % ORGS.length];
        if (next) selectOrg(next.name, 0, false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeOrgName,
    activeOrgView.repos.length,
    openPalette,
    paletteOpen,
    selectOrg,
    stepRepo,
    view,
  ]);

  useEffect(() => {
    if (!paletteOpen) return;
    const input = paletteInputRef.current;
    input?.focus();
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = previousOverflow;
    };
  }, [paletteOpen]);

  useEffect(() => {
    if (!paletteOpen) return;
    const container = paletteListRef.current;
    if (!container) return;
    const active = container.querySelector<HTMLElement>(
      '[data-active="true"]'
    );
    active?.scrollIntoView({ block: "nearest" });
  }, [paletteOpen, safePaletteCursor]);

  useEffect(() => {
    if (view !== "orbit" || paletteOpen) return;
    const el = carouselViewportRef.current;
    if (!el) return;
    let accumulated = 0;
    let lastStep = 0;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      const raw =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY;
      if (!raw) return;
      event.preventDefault();
      accumulated += raw;
      const now = performance.now();
      if (Math.abs(accumulated) >= 42 && now - lastStep > 220) {
        const dir = accumulated > 0 ? 1 : -1;
        accumulated = 0;
        lastStep = now;
        const len = activeOrgView.repos.length;
        setActiveRepoIndex((prev) =>
          len ? (((prev + dir) % len) + len) % len : 0
        );
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [activeOrgName, activeOrgView.repos.length, paletteOpen, view]);

  useEffect(() => {
    const dock = dockRef.current;
    if (!dock || view !== "orbit") return;
    const active = dock.querySelector<HTMLElement>('[data-active="true"]');
    if (!active) return;
    if (dock.scrollWidth > dock.clientWidth + 4) {
      const target =
        active.offsetLeft - dock.clientWidth / 2 + active.offsetWidth / 2;
      dock.scrollTo({
        left: target,
        behavior: reduceMotion ? "auto" : "smooth",
      });
    }
  }, [activeOrgName, reduceMotion, view]);

  const cardWidth = Math.min(
    340,
    Math.max(230, Math.round(deckWidth * 0.74))
  );
  const repoCountForRing = activeOrgView.repos.length;
  const stepAngle =
    repoCountForRing > 1
      ? Math.min((Math.PI * 2) / repoCountForRing, 0.42)
      : 0;
  const stepDeg = (stepAngle * 180) / Math.PI;
  const radial =
    repoCountForRing > 1
      ? (cardWidth + 22) / (2 * Math.sin(stepAngle / 2))
      : 0;
  const ringAngleDeg = -(safeRepoIndex * stepDeg);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (repoCountForRing <= 1) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      pointerId: event.pointerId,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state.active) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.moved) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      state.moved = true;
      suppressClickRef.current = true;
      setDragging(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {}
    }
    const node = ringRef.current;
    if (node) {
      const angle = ringAngleDeg + (dx / Math.max(cardWidth, 1)) * stepDeg;
      node.style.transform = `translateZ(${-radial}px) rotateY(${angle}deg)`;
    }
  };

  const finishDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    cancelled = false
  ) => {
    const state = dragRef.current;
    if (!state.active) return;
    state.active = false;
    if (!state.moved) return;
    const dx = event.clientX - state.startX;
    setDragging(false);
    let nextIndex = safeRepoIndex;
    if (!cancelled && repoCountForRing > 1) {
      const steps = Math.round(-dx / Math.max(cardWidth * 0.55, 1));
      if (steps !== 0) {
        nextIndex =
          (((safeRepoIndex + steps) % repoCountForRing) +
            repoCountForRing) %
          repoCountForRing;
        setActiveRepoIndex(nextIndex);
      }
    }
    const node = ringRef.current;
    if (node) {
      node.style.transform = `translateZ(${-radial}px) rotateY(${-(nextIndex * stepDeg)}deg)`;
    }
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 70);
  };

  const handleClickCapture = (event: React.MouseEvent) => {
    if (suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const orgAccent = accentVar(activeOrgIndex);
  const activeHex = accentHex(activeOrgIndex);
  const activeAltHex = accentAltHex(activeOrgIndex);

  const orgIndexLabel = String(activeOrgIndex + 1).padStart(2, "0");
  const orgCountLabel = String(ORG_COUNT).padStart(2, "0");
  const categoryLabel = t(CATEGORY_LABEL_KEY[activeOrgView.org.category]);

  return (
    <div
      ref={rootRef}
      className={styles.root}
      data-view={view}
    >
      <div className={styles.backdrop} aria-hidden="true">
        <div className={styles.aurora} />
        <div className={styles.backdropGrid} />
        <div className={styles.backdropVeil} />
      </div>

      {view === "orbit" && canRender3D && (
        <ResourcesScene activeIndex={activeOrgIndex} />
      )}

      {view === "orbit" && !canRender3D && (
        <div className={styles.fallback} aria-hidden="true">
          <div className={styles.fallbackSystem}>
            <span className={styles.fallbackRingA} />
            <span className={styles.fallbackRingB} />
            <span className={styles.fallbackRingC} />
            <span className={styles.fallbackCore}>X</span>
          </div>
        </div>
      )}

      {view === "orbit" && (
        <div className={styles.orbitView}>
          <header ref={topbarRef} className={styles.topbar}>
            <div className={styles.brand}>
              <span className={styles.brandX} aria-hidden="true">
                <i />
                <i />
              </span>
              <span className={styles.brandText}>
                <XTextDecrypt
                  text="XSCRIPTOR/DEV"
                  animateOn="view"
                  sequential
                  revealDirection="start"
                  speed={18}
                  maxIterations={6}
                  encryptedClassName={styles.encrypted}
                  parentClassName={styles.brandTextInner}
                />
              </span>
              <span className={styles.brandDivider} aria-hidden="true" />
              <span className={styles.brandSub}>
                {t("title1")} {t("title1Em")}
              </span>
            </div>

            <div className={styles.topKpis} aria-hidden="true">
              <span className={styles.kpi}>
                <strong>{String(ORG_COUNT).padStart(2, "0")}</strong>
                <span>{t("statOrgs")}</span>
              </span>
              <span className={styles.kpi}>
                <strong>{String(TOTAL_REPOS).padStart(3, "0")}</strong>
                <span>{t("statRepos")}</span>
              </span>
              <span className={styles.kpi}>
                <strong>{String(FILTERS.length - 1).padStart(2, "0")}</strong>
                <span>{t("statAreas")}</span>
              </span>
            </div>

            <div className={styles.topActions}>
              <button
                type="button"
                className={styles.hudButton}
                onClick={openPalette}
                aria-label={t("paletteTitle")}
              >
                <svg
                  className={styles.hudButtonIcon}
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <circle cx="8.5" cy="8.5" r="5" />
                  <path d="M12.4 12.4 L16.5 16.5" />
                </svg>
                <span>{t("searchCta")}</span>
                <kbd className={styles.hudKbd}>/</kbd>
              </button>

              <div
                className={styles.viewToggle}
                role="group"
                aria-label={t("viewGroup")}
              >
                <button
                  type="button"
                  className={`${styles.viewToggleBtn} ${styles.viewToggleActive}`}
                  aria-pressed="true"
                  onClick={() => switchView("orbit")}
                >
                  {t("orbitView")}
                </button>
                <button
                  type="button"
                  className={styles.viewToggleBtn}
                  aria-pressed="false"
                  onClick={() => switchView("archive")}
                >
                  {t("archiveView")}
                </button>
              </div>

              <a
                className={styles.hudLink}
                href="https://github.com/xscriptor"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("footerLink")} <span aria-hidden="true">↗</span>
              </a>
            </div>
          </header>

          <div className={styles.orbitGrid}>
            <div className={styles.leftCol} ref={dossierRef}>
              <div className={styles.titleBlock}>
                <div className={styles.titleMeta}>
                  <span className={styles.titleEyebrow}>
                    {t("kicker")}
                  </span>
                  <span className={styles.titlePath}>~/resources</span>
                </div>
                <h1 className={styles.title}>
                  {t("title1")}{" "}
                  <span className={styles.titleEm}>{t("title1Em")}</span>
                </h1>
                <p className={styles.subtitle}>
                  <span>
                    {t("subtitle1")}{" "}
                    <span className={styles.subtitleEm}>
                      {t("subtitle1Em")}
                    </span>
                  </span>
                  <span>
                    {t("subtitle2")}{" "}
                    <span className={styles.subtitleEm}>
                      {t("subtitle2Em")}
                    </span>
                  </span>
                </p>
              </div>

              <div
                className={`${styles.hudPanel} ${styles.dossierPanel}`}
                style={
                  {
                    "--org-accent": orgAccent,
                    "--org-accent-hex": activeHex,
                    "--org-accent-alt": activeAltHex,
                  } as CSSProperties
                }
              >
                <div className={styles.hudPanelInner}>
                  <motion.div
                    key={activeOrgView.org.name}
                    className={styles.dossier}
                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.32, ease: "easeOut" }}
                  >
                    <span className={styles.dossierWatermark} aria-hidden="true">
                      {orgIndexLabel}
                    </span>

                    <div className={styles.dossierHead}>
                      <div className={styles.emblem}>
                        <span
                          className={styles.emblemOrbit}
                          aria-hidden="true"
                        />
                        <span className={styles.emblemGlow} aria-hidden="true" />
                        <div className={styles.logoBox}>
                          <LogoImages org={activeOrgView.org} />
                        </div>
                      </div>

                      <div className={styles.dossierIdentity}>
                        <div className={styles.dossierMetaRow}>
                          <span className={styles.dossierIndex}>
                            {orgIndexLabel} / {orgCountLabel}
                          </span>
                          <span className={styles.categoryChip}>
                            {categoryLabel}
                          </span>
                        </div>
                        <h2 className={styles.orgName}>{activeOrgDisplay}</h2>
                      </div>
                    </div>

                    <p className={styles.orgDesc}>
                      {activeOrgView.description}
                    </p>

                    {activeOrgView.contributors.length > 0 && (
                      <div className={styles.orgCredits}>
                        {activeOrgView.contributors.map((contributor) => (
                          <span
                            key={contributor.login}
                            className={styles.orgCredit}
                          >
                            {contributor.avatar && (
                              <img
                                src={contributor.avatar}
                                alt=""
                                className={styles.creditAvatar}
                                width={22}
                                height={22}
                                loading="eager"
                                decoding="async"
                              />
                            )}
                            <span className={styles.creditText}>
                              {t("contributorCollaborator", {
                                name: contributor.name,
                              })}
                            </span>
                            <a
                              className={styles.creditLink}
                              href={contributor.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={t("contributorProfile", {
                                name: contributor.name,
                              })}
                            >
                              @{contributor.login}{" "}
                              <span aria-hidden="true">↗</span>
                            </a>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className={styles.dossierFooter}>
                      <div className={styles.dossierStats}>
                        <span className={styles.dossierStat}>
                          <strong>
                            {activeOrgView.total === 1
                              ? t("repoCountOne", {
                                  count: activeOrgView.total,
                                })
                              : t("repoCount", {
                                  count: activeOrgView.total,
                                })}
                          </strong>
                        </span>
                        <span className={styles.dossierStatMuted}>
                          {activeRepoTotal > 1
                            ? `${String(safeRepoIndex + 1).padStart(2, "0")} / ${String(activeRepoTotal).padStart(2, "0")}`
                            : ""}
                        </span>
                      </div>
                      <div className={styles.dossierActions}>
                        <a
                          className={styles.exploreBtn}
                          href={activeOrgView.org.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t("openOrg", { name: activeOrgDisplay })}
                        >
                          <span>{t("explore")}</span>
                          <span aria-hidden="true">↗</span>
                        </a>
                      </div>
                    </div>

                    <div className={styles.dossierLinks}>
                      {activeOrgView.org.website && (
                        <a
                          className={styles.websiteBtn}
                          href={activeOrgView.org.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t("openWebsite", {
                            name: activeOrgDisplay,
                          })}
                        >
                          <svg
                            className={styles.websiteIcon}
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.2"
                            aria-hidden="true"
                          >
                            <circle cx="8" cy="8" r="6.2" />
                            <ellipse cx="8" cy="8" rx="2.8" ry="6.2" />
                            <path d="M1.8 8h12.4" />
                          </svg>
                          <span>{prettyHref(activeOrgView.org.website)}</span>
                          <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      <span className={styles.orgUrl}>
                        {prettyHref(activeOrgView.org.href)}
                      </span>
                    </div>
                  </motion.div>
                </div>
              </div>
            </div>

            <div className={styles.stageCol} aria-hidden="true">
              <div className={styles.stageFrame}>
                <span className={styles.stageCornerTL} />
                <span className={styles.stageCornerTR} />
                <span className={styles.stageCornerBL} />
                <span className={styles.stageCornerBR} />
                <span className={styles.stageAxis} />
                <span className={styles.stageLabelTop}>
                  ORBITAL CORE · {orgIndexLabel}
                </span>
                <span className={styles.stageLabelBottom}>
                  {activeOrgDisplay.toUpperCase()}
                </span>
              </div>
            </div>

            <div className={styles.deckCol}>
              <div
                className={`${styles.hudPanel} ${styles.deckPanel}`}
                style={
                  {
                    "--org-accent": orgAccent,
                    "--org-accent-hex": activeHex,
                    "--org-accent-alt": activeAltHex,
                  } as CSSProperties
                }
              >
                <div className={styles.hudPanelInner}>
                  <div className={styles.deckHead}>
                    <span className={styles.deckTitle}>
                      <span
                        className={styles.deckDot}
                        aria-hidden="true"
                      />
                      {t("reposLabel")}
                    </span>
                    <span className={styles.deckCounter}>
                      {String(safeRepoIndex + 1).padStart(2, "0")}
                      <span> / </span>
                      {String(activeRepoTotal).padStart(2, "0")}
                    </span>
                  </div>

                  <div
                    ref={carouselViewportRef}
                    className={`${styles.carouselViewport} ${
                      dragging ? styles.carouselDragging : ""
                    }`}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={(event) => finishDrag(event)}
                    onPointerCancel={(event) => finishDrag(event, true)}
                    onClickCapture={handleClickCapture}
                    role="group"
                    aria-label={t("carouselLabel", {
                      name: activeOrgDisplay,
                    })}
                  >
                    {activeRepoTotal > 0 && (
                      <div
                        key={activeOrgView.org.name}
                        ref={ringRef}
                        className={styles.ring}
                        style={{
                          transform: `translateZ(${-radial}px) rotateY(${ringAngleDeg}deg)`,
                        }}
                      >
                        {activeOrgView.repos.map((repo, index) => {
                          const n = activeOrgView.repos.length;
                          let delta = index - safeRepoIndex;
                          const half = n / 2;
                          delta = (((delta + half + n) % n) + n) % n - half;
                          const distance = Math.abs(delta);
                          const isActive = index === safeRepoIndex;
                          const isNear = distance <= 1.5 && !isActive;
                          const isFar = distance > 1.5;
                          return (
                            <article
                              key={repo.name}
                              className={`${styles.repoCard} ${
                                isActive ? styles.repoCardActive : ""
                              } ${isNear ? styles.repoCardNear : ""} ${
                                isFar ? styles.repoCardFar : ""
                              }`}
                              style={{
                                width: `${cardWidth}px`,
                                marginLeft: -cardWidth / 2,
                                transform: `rotateY(${index * stepDeg}deg) translateZ(${radial}px)`,
                              }}
                              onClick={() => {
                                if (!isActive && isNear) {
                                  setActiveRepoIndex(index);
                                }
                              }}
                              aria-hidden={isFar ? true : undefined}
                              draggable={false}
                            >
                              <div className={styles.repoCardTop}>
                                <span className={styles.repoNumber}>
                                  {String(repo.order).padStart(2, "0")}
                                  <span> / {String(activeRepoTotal).padStart(2, "0")}</span>
                                </span>
                                <span className={styles.repoGlyph} aria-hidden="true">
                                  ◇
                                </span>
                              </div>

                              <h3 className={styles.repoName}>{repo.name}</h3>
                              <span className={styles.repoDesc}>{repo.desc}</span>

                              {repo.credits.length > 0 && (
                                <div className={styles.repoCredits}>
                                  {repo.credits.map(({ contributor, role }) => (
                                    <span
                                      key={contributor.login}
                                      className={styles.repoCredit}
                                    >
                                      {contributor.avatar && (
                                        <img
                                          src={contributor.avatar}
                                          alt=""
                                          className={styles.creditAvatar}
                                          width={20}
                                          height={20}
                                          loading="eager"
                                          decoding="async"
                                        />
                                      )}
                                      <span className={styles.creditRole}>
                                        {t(
                                          role === "maintainer"
                                            ? "contributorMaintainer"
                                            : "contributorCollaborator",
                                          { name: contributor.name }
                                        )}
                                      </span>
                                      <a
                                        className={styles.creditLink}
                                        href={contributor.href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        tabIndex={isActive ? 0 : -1}
                                        aria-label={t("contributorProfile", {
                                          name: contributor.name,
                                        })}
                                        onClick={(event) =>
                                          event.stopPropagation()
                                        }
                                      >
                                        @{contributor.login}{" "}
                                        <span aria-hidden="true">↗</span>
                                      </a>
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className={styles.repoCardBottom}>
                                <a
                                  className={styles.repoLink}
                                  href={repo.href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={t("ariaLabel", {
                                    name: repo.name,
                                  })}
                                  tabIndex={isActive ? 0 : -1}
                                  draggable={false}
                                  onClick={(event) => {
                                    if (!isActive) event.preventDefault();
                                  }}
                                >
                                  <span>{t("explore")}</span>
                                  <span aria-hidden="true">↗</span>
                                </a>
                                <span className={styles.repoUrl}>
                                  {prettyHref(repo.href)}
                                </span>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className={styles.deckControls}>
                    <button
                      type="button"
                      className={styles.navBtn}
                      onClick={() => stepRepo(-1)}
                      disabled={activeRepoTotal <= 1}
                      aria-label={t("prevRepo")}
                    >
                      <span aria-hidden="true">←</span>
                    </button>

                    <div className={styles.deckProgress}>
                      <div className={styles.progressTrack} aria-hidden="true">
                        <span
                          className={styles.progressFill}
                          style={{
                            width: `${
                              activeRepoTotal
                                ? ((safeRepoIndex + 1) / activeRepoTotal) * 100
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                      <span className={styles.deckHint}>
                        {t("carouselHint")}
                      </span>
                    </div>

                    <button
                      type="button"
                      className={styles.navBtn}
                      onClick={() => stepRepo(1)}
                      disabled={activeRepoTotal <= 1}
                      aria-label={t("nextRepo")}
                    >
                      <span aria-hidden="true">→</span>
                    </button>
                  </div>
                </div>
              </div>

              {activeRepo && (
                <span className={styles.srOnly} aria-live="polite">
                  {activeOrgDisplay}: {activeRepo.name}
                </span>
              )}
            </div>
          </div>

          <div className={styles.dockWrap}>
            <div
              ref={dockRef}
              className={styles.orgDock}
              role="group"
              aria-label={t("orgSelectorLabel")}
            >
              {allViews.map((item, index) => {
                const name = item.org.displayName ?? item.org.name;
                const active = item.org.name === activeOrgView.org.name;
                return (
                  <button
                    key={item.org.name}
                    type="button"
                    data-active={active ? "true" : undefined}
                    className={`${styles.dockItem} ${
                      active ? styles.dockItemActive : ""
                    }`}
                    style={
                      {
                        "--org-accent": accentVar(index),
                        "--org-accent-hex": accentHex(index),
                      } as CSSProperties
                    }
                    aria-label={`${name} — ${
                      item.total === 1
                        ? t("repoCountOne", { count: item.total })
                        : t("repoCount", { count: item.total })
                    }`}
                    aria-current={active ? "true" : undefined}
                    onClick={() => selectOrg(item.org.name, 0)}
                  >
                    <span className={styles.dockNumber} aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className={styles.dockLogo} aria-hidden="true">
                      <LogoImages org={item.org} />
                    </span>
                    <span className={styles.dockLabel} aria-hidden="true">
                      {name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div
        className={`${styles.archiveView} ${
          view !== "archive" ? styles.viewHidden : ""
        }`}
        aria-hidden={view !== "archive" ? true : undefined}
      >
          <header className={styles.archiveHeader}>
            <div className={styles.archiveTitleWrap}>
              <span className={styles.archiveKicker}>{t("kicker")}</span>
              <h1 className={styles.archiveTitle}>
                {t("title1")}{" "}
                <span className={styles.titleEm}>{t("title1Em")}</span>
              </h1>
              <p className={styles.archiveDesc}>{t("indexHint")}</p>
            </div>

            <div className={styles.archiveActions}>
              <button
                type="button"
                className={styles.hudButton}
                onClick={openPalette}
              >
                <span>{t("paletteTitle")}</span>
                <kbd className={styles.hudKbd}>/</kbd>
              </button>
              <div
                className={styles.viewToggle}
                role="group"
                aria-label={t("viewGroup")}
              >
                <button
                  type="button"
                  className={styles.viewToggleBtn}
                  aria-pressed="false"
                  onClick={() => switchView("orbit")}
                >
                  {t("orbitView")}
                </button>
                <button
                  type="button"
                  className={`${styles.viewToggleBtn} ${styles.viewToggleActive}`}
                  aria-pressed="true"
                  onClick={() => switchView("archive")}
                >
                  {t("archiveView")}
                </button>
              </div>
            </div>
          </header>

          <div className={styles.archiveToolbar}>
            <div className={styles.archiveSearch}>
              <svg
                className={styles.hudButtonIcon}
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="8.5" cy="8.5" r="5" />
                <path d="M12.4 12.4 L16.5 16.5" />
              </svg>
              <input
                ref={archiveSearchRef}
                type="search"
                className={styles.archiveInput}
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchLabel")}
                autoComplete="off"
                spellCheck={false}
                value={archiveQuery}
                onChange={(event) => setArchiveQuery(event.target.value)}
              />
              {archiveQuery ? (
                <button
                  type="button"
                  className={styles.clearBtn}
                  aria-label={t("clearSearch")}
                  onClick={() => {
                    setArchiveQuery("");
                    archiveSearchRef.current?.focus();
                  }}
                >
                  ×
                </button>
              ) : (
                <kbd className={styles.hudKbd}>/</kbd>
              )}
            </div>

            <div
              className={styles.archiveFilters}
              role="group"
              aria-label={t("filterGroup")}
            >
              {FILTERS.map((filter) => {
                const active = archiveCategory === filter;
                return (
                  <button
                    key={filter}
                    type="button"
                    className={`${styles.filterPill} ${
                      active ? styles.filterPillActive : ""
                    }`}
                    aria-pressed={active}
                    onClick={() => setArchiveCategory(filter)}
                  >
                    {t(FILTER_LABEL_KEY[filter])}
                  </button>
                );
              })}
            </div>

            <span className={styles.archiveSummary} role="status" aria-live="polite">
              {t(archiveOrgCount === 1 ? "orgCountOne" : "orgCount", {
                count: archiveOrgCount,
              })}{" "}
              ·{" "}
              {t(archiveRepoCount === 1 ? "repoCountOne" : "repoCount", {
                count: archiveRepoCount,
              })}
            </span>
          </div>

          {archiveViews.length === 0 ? (
            <div className={styles.archiveEmpty}>
              <span className={styles.archiveEmptyGlyph} aria-hidden="true">
                ⌀
              </span>
              <h2 className={styles.archiveEmptyTitle}>{t("noResults")}</h2>
              <p className={styles.archiveEmptyText}>{t("emptyHint")}</p>
              <button
                type="button"
                className={styles.emptyBtn}
                onClick={resetArchiveFilters}
              >
                {t("resetFilters")}
              </button>
            </div>
          ) : (
            <div className={styles.ledger}>
              {archiveViews.map((item) => {
                const originalIndex = ORGS.findIndex(
                  (org) => org.name === item.org.name
                );
                const name = item.org.displayName ?? item.org.name;
                const indexLabel = String(originalIndex + 1).padStart(2, "0");
                return (
                  <section
                    key={item.org.name}
                    className={styles.ledgerOrg}
                    style={
                      { "--org-accent": accentVar(originalIndex) } as CSSProperties
                    }
                    aria-labelledby={`ledger-${item.org.name}`}
                  >
                    <div className={styles.ledgerOrgHead}>
                      <span className={styles.ledgerIndex} aria-hidden="true">
                        {indexLabel}
                      </span>
                      <div className={styles.logoBox}>
                        <LogoImages org={item.org} />
                      </div>
                      <div className={styles.ledgerInfo}>
                        <div className={styles.ledgerMeta}>
                          <span>{t(CATEGORY_LABEL_KEY[item.org.category])}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.total === 1
                              ? t("repoCountOne", { count: item.total })
                              : t("repoCount", { count: item.total })}
                          </span>
                        </div>
                        <h2
                          id={`ledger-${item.org.name}`}
                          className={styles.ledgerOrgName}
                        >
                          {name}
                        </h2>
                        <p className={styles.ledgerOrgDesc}>
                          {item.description}
                        </p>
                        {item.contributors.map((contributor) => (
                          <div
                            key={contributor.login}
                            className={styles.ledgerOrgCredit}
                          >
                            {contributor.avatar && (
                              <img
                                src={contributor.avatar}
                                alt=""
                                className={styles.creditAvatar}
                                width={20}
                                height={20}
                                loading="eager"
                                decoding="async"
                              />
                            )}
                            <span>
                              {t("contributorCollaborator", {
                                name: contributor.name,
                              })}
                            </span>
                            <a
                              className={styles.creditLink}
                              href={contributor.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={t("contributorProfile", {
                                name: contributor.name,
                              })}
                            >
                              @{contributor.login}{" "}
                              <span aria-hidden="true">↗</span>
                            </a>
                          </div>
                        ))}
                      </div>
                      <div className={styles.ledgerActions}>
                        <button
                          type="button"
                          className={styles.ledgerFocus}
                          onClick={() => focusOrgInOrbit(item.org.name)}
                        >
                          <span>{t("orbitView")}</span>
                          <span aria-hidden="true">↗</span>
                        </button>
                        {item.org.website && (
                          <a
                            className={styles.ledgerWebsite}
                            href={item.org.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t("openWebsite", { name })}
                          >
                            {prettyHref(item.org.website)}
                            <span aria-hidden="true">↗</span>
                          </a>
                        )}
                        <a
                          className={styles.ledgerOrgLink}
                          href={item.org.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t("openOrg", { name })}
                        >
                          {prettyHref(item.org.href)}
                          <span aria-hidden="true">↗</span>
                        </a>
                      </div>
                    </div>

                    <ul className={styles.ledgerRepos}>
                      {item.repos.map((repo) => (
                        <li key={repo.name} className={styles.ledgerRepoItem}>
                          <a
                            className={styles.ledgerRepoRow}
                            href={repo.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t("ariaLabel", { name: repo.name })}
                          >
                            <span className={styles.ledgerRepoNum}>
                              {String(repo.order).padStart(2, "0")}
                            </span>
                            <span className={styles.ledgerRepoName}>
                              {repo.name}
                            </span>
                            <span className={styles.ledgerRepoDesc}>
                              {repo.desc}
                            </span>
                            <span
                              className={styles.ledgerRepoArrow}
                              aria-hidden="true"
                            >
                              ↗
                            </span>
                          </a>
                          {repo.credits.map(({ contributor, role }) => (
                            <div
                              key={contributor.login}
                              className={styles.ledgerRepoCredit}
                            >
                              {contributor.avatar && (
                                <img
                                  src={contributor.avatar}
                                  alt=""
                                  className={styles.creditAvatar}
                                  width={18}
                                  height={18}
                                  loading="eager"
                                  decoding="async"
                                />
                              )}
                              <span>
                                {t(
                                  role === "maintainer"
                                    ? "contributorMaintainer"
                                    : "contributorCollaborator",
                                  { name: contributor.name }
                                )}
                              </span>
                              <a
                                className={styles.creditLink}
                                href={contributor.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={t("contributorProfile", {
                                  name: contributor.name,
                                })}
                              >
                                @{contributor.login}{" "}
                                <span aria-hidden="true">↗</span>
                              </a>
                            </div>
                          ))}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}

          {!normalizedArchiveQuery && archiveCategory === "all" && extendedOrgs.length > 0 && (
            <section className={styles.extendedSection} aria-labelledby="extended-title">
              <div className={styles.extendedHead}>
                <h2 id="extended-title" className={styles.extendedTitle}>
                  {t("extendedTitle")}
                </h2>
                <p className={styles.extendedDesc}>{t("extendedDesc")}</p>
              </div>
              <div className={styles.extendedGrid}>
                {extendedOrgs.map((org, index) => (
                  <article
                    key={org.name}
                    className={styles.extendedCard}
                    style={
                      { "--org-accent": accentVar(index + 2) } as CSSProperties
                    }
                  >
                    <span className={styles.extendedMonogram} aria-hidden="true">
                      {initials(org.name)}
                    </span>
                    <div>
                      <span className={styles.extendedTag}>
                        {t("ecosystemTag")}
                      </span>
                      <h3 className={styles.extendedName}>{org.name}</h3>
                      <p className={styles.extendedDesc}>{org.desc}</p>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section className={styles.colophon} aria-labelledby="colophon-title">
            <div className={styles.colophonTop}>
              <div>
                <span id="colophon-title" className={styles.colophonKicker}>
                  {t("colophonLabel")}
                </span>
                <p className={styles.colophonText}>
                  {t("footer")}{" "}
                  <a
                    className={styles.colophonLink}
                    href="https://github.com/xscriptor"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("footerLink")} <span aria-hidden="true">↗</span>
                  </a>
                </p>
              </div>
              <button
                type="button"
                className={styles.backToTop}
                onClick={() =>
                  window.scrollTo({
                    top: 0,
                    behavior: reduceMotion ? "auto" : "smooth",
                  })
                }
              >
                <span aria-hidden="true">↑</span>
                {t("backToTop")}
              </button>
            </div>

            <div className={styles.paletteBlock}>
              <span className={styles.paletteLabel}>{t("paletteLabel")}</span>
              <div className={styles.paletteGrid}>
                {xPalettes.map((palette) => (
                  <div key={palette.name} className={styles.paletteItem}>
                    <span className={styles.paletteSwatch} aria-hidden="true">
                      {palette.colors.map((color, colorIndex) => (
                        <span
                          key={colorIndex}
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </span>
                    <span className={styles.paletteName}>{palette.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <Footer />
      </div>

      {paletteOpen && (
        <div
          className={styles.paletteOverlay}
          onClick={(event) => {
            if (event.target === event.currentTarget) closePalette();
          }}
        >
          <div
            className={styles.palettePanel}
            role="dialog"
            aria-modal="true"
            aria-label={t("paletteTitle")}
          >
            <div className={styles.paletteHead}>
              <span className={styles.palettePrompt} aria-hidden="true">
                /
              </span>
              <input
                ref={paletteInputRef}
                type="text"
                className={styles.paletteInput}
                placeholder={t("searchPlaceholder")}
                aria-label={t("paletteTitle")}
                aria-controls="resources-palette-list"
                aria-activedescendant={
                  paletteItems.length
                    ? `resources-palette-${safePaletteCursor}`
                    : undefined
                }
                role="combobox"
                aria-expanded="true"
                aria-autocomplete="list"
                autoComplete="off"
                spellCheck={false}
                value={paletteQuery}
                onChange={(event) => {
                  setPaletteQuery(event.target.value);
                  setPaletteCursor(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    closePalette();
                  } else if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setPaletteCursor((cursor) =>
                      paletteItems.length
                        ? (Math.min(cursor, paletteItems.length - 1) + 1) %
                          paletteItems.length
                        : 0
                    );
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setPaletteCursor((cursor) =>
                      paletteItems.length
                        ? (Math.min(cursor, paletteItems.length - 1) -
                            1 +
                            paletteItems.length) %
                          paletteItems.length
                        : 0
                    );
                  } else if (event.key === "Enter") {
                    event.preventDefault();
                    const item = paletteItems[safePaletteCursor];
                    if (item) choosePaletteItem(item);
                  }
                }}
              />
              <button
                type="button"
                className={styles.paletteClose}
                onClick={closePalette}
                aria-label={t("clearSearch")}
              >
                esc
              </button>
            </div>

            <div
              ref={paletteListRef}
              id="resources-palette-list"
              className={styles.paletteResults}
              role="listbox"
            >
              {paletteItems.length === 0 ? (
                <div className={styles.paletteEmpty}>
                  <span aria-hidden="true">⌀</span>
                  <span>{t("paletteEmpty")}</span>
                </div>
              ) : (
                paletteItems.map((item, index) => {
                  const active = index === safePaletteCursor;
                  return (
                    <button
                      key={
                        item.kind === "org"
                          ? `org-${item.orgName}`
                          : `repo-${item.orgName}-${item.repoName}`
                      }
                      id={`resources-palette-${index}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      data-active={active ? "true" : undefined}
                      className={`${styles.paletteResult} ${
                        active ? styles.paletteResultActive : ""
                      }`}
                      onMouseEnter={() => setPaletteCursor(index)}
                      onClick={() => choosePaletteItem(item)}
                    >
                      <span className={styles.paletteKind}>
                        {item.kind === "org" ? "ORG" : "REPO"}
                      </span>
                      <span className={styles.paletteItemBody}>
                        <span className={styles.paletteItemLabel}>
                          {item.label}
                          {item.credit && (
                            <span className={styles.paletteCredit}>
                              {item.credit}
                            </span>
                          )}
                        </span>
                        {item.sub && (
                          <span className={styles.paletteItemSub}>
                            {item.sub}
                          </span>
                        )}
                      </span>
                      <span className={styles.paletteItemArrow} aria-hidden="true">
                        {active ? "↵" : "↗"}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className={styles.paletteFoot}>
              <span>{t("paletteHint")}</span>
              <span aria-hidden="true">
                {paletteItems.length} / {TOTAL_REPOS + ORG_COUNT}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
