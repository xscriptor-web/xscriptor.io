import type { ReactNode } from "react";
import ColorsIcon from "@/app/components/xcomponents/icons/ColorsIcon";
import XfetchIcon from "@/app/components/xcomponents/icons/XfetchIcon";
import WebLabIcon from "@/app/components/xcomponents/icons/WebLabIcon";
import AiIcon from "@/app/components/xcomponents/icons/AiIcon";
import XGitHubIcon from "@/app/components/xcomponents/icons/XGitHubIcon";
import XIcon from "@/app/components/xcomponents/icons/XIcon";
import TerminalFiltersIcon from "@/app/components/xcomponents/icons/TerminalFiltersIcon";
import TerminalIcon from "@/app/components/xcomponents/icons/TerminalIcon";
import VscodeIcon from "@/app/components/xcomponents/icons/VscodeIcon";
import JetBrainsIcon from "@/app/components/xcomponents/icons/JetBrainsIcon";
import ObsidianIcon from "@/app/components/xcomponents/icons/ObsidianIcon";
import OpenCodeIcon from "@/app/components/xcomponents/icons/OpenCodeIcon";
import FreshIcon from "@/app/components/xcomponents/icons/FreshIcon";
import HelixIcon from "@/app/components/xcomponents/icons/HelixIcon";
import HyprlandIcon from "@/app/components/xcomponents/icons/HyprlandIcon";
import XtopIcon from "@/app/components/xcomponents/icons/XtopIcon";
import ShieldIcon from "@/app/components/xcomponents/icons/ShieldIcon";
import ArticleIcon from "@/app/components/xcomponents/icons/ArticleIcon";
import { resourceRepos } from "@/data/resources/resources.data";

export type OrgRepoLink = {
  name: string;
  href: string;
  icon?: ReactNode;
};

export type OrgLink = {
  key: string;
  path: string;
  label: string;
  href: string;
  icon?: ReactNode;
  repos: OrgRepoLink[];
};

const orgIcons: Record<string, ReactNode> = {
  colors: <ColorsIcon size={14} />,
  "xfetch-cli": <XfetchIcon size={14} />,
  "xfetch-layers": <XfetchIcon size={14} />,
  web: <WebLabIcon size={14} />,
  ai: <AiIcon size={14} />,
  gitnapse: <XGitHubIcon size={14} />,
  kavrion: <TerminalIcon size={14} />,
  rscluster: <TerminalFiltersIcon size={14} />,
  xlinux: <XIcon size={14} />,
  equisdots: <HyprlandIcon size={14} />,
  xwa: <TerminalFiltersIcon size={14} />,
  xtop: <XtopIcon size={14} />,
  legacy: <XGitHubIcon size={14} />,
};

function iconFor(orgKey: string, repoName: string): ReactNode {
  const s = 12;
  switch (orgKey) {
    case "colors":
      switch (repoName) {
        case "hyprland":
          return <HyprlandIcon size={s} />;
        case "web":
        case "xww":
          return <WebLabIcon size={s} />;
        case "terminal":
        case "nvim":
          return <TerminalIcon size={s} />;
        case "fresh":
          return <FreshIcon size={s} />;
        case "windows":
        case "macos":
          return <XIcon size={s} />;
        case "vscode":
          return <VscodeIcon size={s} />;
        case "ide":
          return <OpenCodeIcon size={s} />;
        case "jetbrains":
          return <JetBrainsIcon size={s} />;
        case "obsidian":
          return <ObsidianIcon size={s} />;
        default:
          return <ColorsIcon size={s} />;
      }
    case "xfetch-cli":
      switch (repoName) {
        case "web":
        case "api":
          return <WebLabIcon size={s} />;
        case "plugins":
        case "extensions":
          return <TerminalFiltersIcon size={s} />;
        case "themes":
          return <ColorsIcon size={s} />;
        case "homebrew-tap":
        case "configs":
          return <TerminalIcon size={s} />;
        default:
          return <XfetchIcon size={s} />;
      }
    case "web":
      return <WebLabIcon size={s} />;
    case "ai":
      switch (repoName) {
        case "web":
          return <WebLabIcon size={s} />;
        case "scripts":
          return <TerminalIcon size={s} />;
        case "skills":
          return <OpenCodeIcon size={s} />;
        default:
          return <AiIcon size={s} />;
      }
    case "gitnapse":
      return <XGitHubIcon size={s} />;
    case "kavrion":
      switch (repoName) {
        case "kernel":
        case "vendor":
          return <XIcon size={s} />;
        case "libs":
        case "kernel-libs":
          return <HelixIcon size={s} />;
        case "workspace":
        case "mkxiso":
        case "xpm":
        case "xpm-aur":
        case "xpkg":
          return <TerminalFiltersIcon size={s} />;
        default:
          return <TerminalIcon size={s} />;
      }
    case "rscluster":
      switch (repoName) {
        case "reviewers":
          return <OpenCodeIcon size={s} />;
        case "dirrs":
        case "netsrs":
          return <TerminalFiltersIcon size={s} />;
        case "oclunex":
          return <ShieldIcon size={s} />;
        default:
          return <TerminalIcon size={s} />;
      }
    case "xlinux":
      switch (repoName) {
        case "x-repo":
          return <WebLabIcon size={s} />;
        case "xpkg":
        case "xpm":
          return <TerminalFiltersIcon size={s} />;
        case "x":
          return <TerminalIcon size={s} />;
        default:
          return <XIcon size={s} />;
      }
    case "equisdots":
      switch (repoName) {
        case "shell":
          return <TerminalIcon size={s} />;
        case "palettes":
        case "theme-sync":
          return <ColorsIcon size={s} />;
        case "plugins":
          return <TerminalFiltersIcon size={s} />;
        case "nyx":
          return <XIcon size={s} />;
        default:
          return <HyprlandIcon size={s} />;
      }
    case "xwa":
      switch (repoName) {
        case "xwa-sdk":
          return <OpenCodeIcon size={s} />;
        case "samurai":
        case "yari":
          return <ShieldIcon size={s} />;
        case "kabuki":
          return <TerminalFiltersIcon size={s} />;
        case "meta":
        case "kensei":
        case "musha":
        case "azuma":
        case "tengu":
        case "shinobi":
          return <WebLabIcon size={s} />;
        default:
          return <TerminalFiltersIcon size={s} />;
      }
    case "xtop":
      return repoName === "web" ? <WebLabIcon size={s} /> : <XtopIcon size={s} />;
    case "legacy":
      if (repoName === "xwa") return <WebLabIcon size={s} />;
      return <ShieldIcon size={s} />;
    case "xfetch-layers":
      switch (repoName) {
        case "catalog":
        case "net":
          return <TerminalFiltersIcon size={s} />;
        case "dev":
          return <TerminalIcon size={s} />;
        case "docs":
          return <ArticleIcon size={s} />;
        case "git":
          return <XGitHubIcon size={s} />;
        case "security":
          return <ShieldIcon size={s} />;
        default:
          return <XfetchIcon size={s} />;
      }
    default:
      return orgIcons[orgKey] ?? <TerminalIcon size={s} />;
  }
}

export const orgLinks: OrgLink[] = resourceRepos.map((repo) => {
  const orgHref = repo.href.replace(/\/$/, "");
  return {
    key: repo.name,
    path: `/resources/${repo.name}`,
    label: repo.displayName ?? repo.name,
    href: repo.href,
    icon: orgIcons[repo.name],
    repos: repo.repos.map((r) => ({
      name: r,
      href: `${orgHref}/${r}`,
      icon: iconFor(repo.name, r),
    })),
  };
});
