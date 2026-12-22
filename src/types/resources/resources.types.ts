export type ResourceCategory = "themes" | "tools" | "systems" | "web" | "ai" | "legacy";

export type ContributorRole = "maintainer" | "collaborator";

export type ResourceContributor = {
  name: string;
  login: string;
  href: string;
  avatar?: string;
};

export type ResourceRepoCredit = {
  contributor: string;
  role: ContributorRole;
};

export type ResourceRepo = {
  name: string;
  displayName?: string;
  href: string;
  logo: string;
  logoDark?: string;
  darkInvert?: boolean;
  logoCover?: boolean;
  website?: string;
  category: ResourceCategory;
  contributors?: string[];
  repoCredits?: Record<string, ResourceRepoCredit>;
  repos: string[];
};
