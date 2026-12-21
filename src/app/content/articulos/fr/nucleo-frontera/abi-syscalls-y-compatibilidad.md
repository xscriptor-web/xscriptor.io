---
title: "ABI, appels système et compatibilité — La frontière du noyau — III"
description: "Analyse de l'ABI de userspace face au KABI, du contrat Linux x86_64 — appels système, structures, errno, ioctls, vDSO et ELF —, des niveaux L0–L6, de la politique ENOSYS et de la vérification différentielle."
keywords: ["ABI de userspace", "KABI", "appels système Linux x86_64", "compatibilité Linux", "niveaux L0–L6", "ENOSYS", "vDSO", "ELF", "LTP", "tests différentiels", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 3
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "ABI et compatibilité"]
image: "/images/blog/nucleo-frontera-3.webp"
---

# ABI, appels système et compatibilité — La frontière du noyau — III

## Résumé

Cette partie sépare l'ABI de userspace du KABI interne et décompose le contrat Linux x86_64 en ses éléments observables : numérotation des appels système, convention d'appel, structures `#[repr(C)]`, `errno`, flags, `ioctl`, signaux, `futex`, pseudo-systèmes de fichiers, netlink et ELF. On y examine les niveaux de maturité L0–L6, la politique d'erreurs honnêtes et d'enregistrement des divergences, l'identité visible face à celle de compatibilité, la surface d'appels par domaines et les méthodes de vérification ; on compare les stratégies de Rux, Ferrite, Zinnia, justOS, Scarlet, Asterinas et Ferrix, et on circonscrit le cas de Kavrion. Données externes : instantané 2026-12-18 ; Kavrion : relevé 2026-12-20.

## 1. ABI de userspace et KABI : deux contrats distincts

Un noyau peut exécuter des binaires Linux sans partager de code avec Linux. Ce que le userspace observe — numéros d'appel, convention de registres, dispositions de structures, codes d'erreur, sémantique des flags et effets secondaires — constitue l'ABI de userspace. Le KABI est le contrat interne de Linux : organisation de ses structures, symboles exportés et format des modules `.ko`. La première est stable et observable ; la seconde change entre versions et oblige à émuler un modèle de noyau étranger, avec son modèle de mémoire, ses verrous et ses périphériques.

| Stratégie | Ce qu'elle fait | Exemples | Risque principal |
|---|---|---|---|
| Réimplémentation directe des appels système | Implémente l'interface Linux native sur des objets propres | Ferrite, Rux, Asterinas, Kavrion | Surface étendue et sémantique nuancée |
| Traduction vers des objets natifs | Chaque appel Linux est traduit vers des primitives propres | justOS, Scarlet | Double modèle mental ; flags et erreurs |
| Couche de personnalité | Module ABI séparé du noyau | Scarlet (`abi-*`) | Plus de tests et limites entre couches |
| ABI comme spécification générée | Tables dérivées de sources Linux et oracle différentiel | rukernel (conception) | Dépendance de la source et couverture incomplète |
| Libc propre et portages | Construit un userland propre | Ferrix (`ferrousli`), Redox (`relibc`) | N'exécute pas l'écosystème binaire existant sans travail supplémentaire |

La compatibilité se mesure en exécutant de vrais programmes comme glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa et des compositeurs ; le bureau exerce des combinaisons de flags, d'erreurs et d'états qui n'apparaissent qu'en charge réelle.

## 2. Éléments du contrat Linux x86_64

Le contrat se décompose en pièces vérifiables :

- **Numérotation et distribution.** Chaque appel système a un numéro fixe par architecture ; en x86_64, les tables de Rux s'appuient sur `asm-generic`. La table doit correspondre à celle du système qui a compilé le binaire, sans réutiliser de numéros pour des sémantiques différentes.
- **Convention d'appel.** Le numéro passe dans `rax` ; les arguments, dans `rdi`, `rsi`, `rdx`, `r10`, `r8` et `r9` ; le retour, dans `rax`. Les appels sont invoqués par `syscall` et retournent par `sysret`. Une erreur est communiquée comme valeur négative de la plage `-4095..-1`, non comme un drapeau séparé.
- **Structures.** Les structures partagées utilisent `#[repr(C)]` et sont comparées avec `size_of`/`offset_of` à la définition de Linux x86_64. Une UAPI typée et une conversion unique de l'`errno` interne en retour négatif (patron de Ferrite et Rux) évitent des divergences silencieuses avec glibc et systemd.
- **Erreurs et flags.** `EINTR`, `EAGAIN`, `EEXIST`, `ENOTTY` ou `EINVAL` font partie du contrat observable. Des flags comme `O_CLOEXEC`, `O_NONBLOCK`, `SA_RESTART`, `CLONE_*`, `SO_*`, `RESOLVE_*`, `EPOLLET` et `EPOLLONESHOT` changent le comportement et ne peuvent être ignorés.
- **`ioctl`.** Chaque requête est un numéro encodé ; un code inconnu doit renvoyer `ENOTTY` et non un succès ou une erreur générique. Un cas concret est `SIOCOUTQ`, dont l'`ENOTTY` est interprété comme fatal par dbus-broker.
- **Signaux et `futex`.** Livraison, blocage, suspension, `siginfo`, pile alternative et retour de gestionnaire font partie du contrat ; `futex` est la base de pthreads et des compositeurs.
- **Pseudo-systèmes de fichiers et netlink.** `/proc` et `/sys` sont du texte au format consommé par systemd, udev et NetworkManager ; netlink exige ACK, `nlmsg_pid` et la tolérance au padding. Le chargeur ELF complète le tableau.

## 3. Niveaux de compatibilité L0–L6

Pour ordonner les progrès, on utilise une échelle de maturité fondée sur le logiciel que le noyau est capable d'exécuter. Chaque niveau ajoute de l'interface et de la sémantique ; les sauts ne sont pas interchangeables.

| Niveau | Objectif | Ce qu'il démontre |
|---|---|---|
| L0 | `busybox` statique | Appels système de base, chargeur ELF, initramfs |
| L1 | `bash` et coreutils avec glibc | TLS, vDSO, signaux, `statx`, `/proc` |
| L2 | gestionnaire de paquets et réseau | Système de fichiers réel, xattrs, sockets, TLS, GPG |
| L3 | systemd comme PID 1 | cgroups, namespaces, netlink, nouvelle API de montage |
| L4 | bureau | DRM/KMS, entrée, Wayland/X11, Mesa logiciel |
| L5 | GPU accéléré | Pilote réel, firmware, render node |
| L6 | modules Linux/NVIDIA | KABI Linux, hors de portée de la plupart |

La preuve comparée correspond à l'échelle : KontsnorOS exécute Arch/Alpine avec 150+ appels système et un framebuffer, et FluOS couvre les binaires musl statiques avec ~100 appels ; Zinnia, Ferrite, Rux et Ferrix documentent des sessions Wayland ou X11 (L4) ; L5 exige des pilotes GPU avec firmware, comme le moteur Gen9 de Nyx ou la pile NVIDIA optionnelle de Ferrite ; L6 implique de charger des modules de Linux, ce que la plupart des noyaux Rust n'assument pas.

## 4. Politique d'erreurs, divergences et identité

La politique d'erreurs suit trois règles : renvoyer `-ENOSYS` pour ce qui n'est pas implémenté, jamais un faux succès ; distinguer un stub correct d'une approximation dangereuse ; et classer chaque `ENOSYS` observé dans les logs entre implémenter, remplacer par le stub adéquat ou documenter comme bénin. Chaque divergence délibérée par rapport à Linux est enregistrée avec sa raison, son impact, les tests affectés et sa date. Rux maintient 38 entrées de ce type comme mémoire institutionnelle de la compatibilité.

L'identité se sépare en deux couches. La couche de compatibilité est consommée par libc, systemd et les scripts : `uname(2)` avec `SYSNAME=Linux`, `/proc/version` et `/proc/sys/kernel/{ostype,osrelease,version}`. La couche de distribution — `/etc/os-release`, `/usr/lib/os-release`, `/etc/issue`, MOTD et login — présente la marque propre. Falsifier une version de Linux pour masquer des avertissements de systemd, comme le taint `old-kernel` que provoque une version `0.1.0`, rompt la confiance de l'identité ; ce qui est correct est de documenter l'exception et de maintenir l'avertissement.

| Source | Consommateur typique | Couche |
|---|---|---|
| `uname(2)` | libc, systemd, scripts | ABI du noyau |
| `/proc/version`, `/proc/sys/kernel/*` | utilitaires de userspace | ABI du noyau |
| `/etc/os-release`, `/usr/lib/os-release` | login, outils de distribution | Distribution |
| `/etc/issue`, MOTD | console d'accès | Présentation |

## 5. Surface d'appels système par domaines

| Domaine | Appels représentatifs | Exigence sémantique |
|---|---|---|
| Processus, threads et signaux | `clone`/`clone3`, `fork`, `vfork`, `execve`, `wait4`/`waitid`, `pidfd`, `rt_sig*`, `signalfd` | Flags `CLONE_*`, héritage, `siginfo`, `SA_RESTART` |
| Mémoire | `brk`, `mmap`, `munmap`, `mprotect`, `mremap`, `madvise`, `msync`, `memfd_create` | COW, demand paging, sealing, cohérence |
| Fichiers et montage | `openat`, `openat2`, `statx`, `getdents64`, `*at`, xattrs, `fsopen`/`fsconfig`/`fsmount`/`move_mount` | Résolution, permissions, atomicité |
| Réseau et IPC | `socket`, `AF_UNIX`, `AF_INET`, `AF_NETLINK`, `sendmsg`/`recvmsg`, `epoll`, `eventfd`, `timerfd` | Identifiants, `SCM_RIGHTS`, edge-triggered |
| Système, temps et contrôle | `uname`, `sysinfo`, `getrandom`, `clock_*`, capabilities, `seccomp`, `ioctl` | Identité, CSPRNG, filtres |

L'étendue n'équivaut pas à la capacité de bureau. DragonOS couvre namespaces, cgroup2, seccomp, eBPF et netns sans DRM ni Wayland ; Rux déclare 349 appels système, Asterinas plus de 240, Moss 109 en AArch64 et KontsnorOS 150+, tandis que le logiciel de bureau dépend d'un sous-ensemble très précis et de sa sémantique exacte.

## 6. vDSO, temps, ELF et pseudo-systèmes de fichiers

Une vDSO expose `clock_gettime`, `gettimeofday`, `time` et `getcpu` dans une page de données partagée entre le noyau et userspace, avec un protocole de séquence ; si elle n'existe pas, les appels système équivalents doivent conserver le résultat. Le temps est calibré avec TSC, HPET ou LAPIC, et les minuteurs POSIX et `nanosleep` doivent être réels, non des attentes actives.

Le chargeur ELF64 doit couvrir `PT_LOAD`, `PT_INTERP` pour `ld.so`, PIE/`ET_DYN` avec biais, static-PIE, `auxv` avec `AT_RANDOM`, `AT_EXECFN`, `AT_PLATFORM` et `AT_SYSINFO_EHDR`, et une pile initiale alignée. Dans les pseudo-systèmes de fichiers, `/proc` publie des états réels, `/sys` offre des symlinks, des attributs et un `uevent` inscriptible, et `/dev` apporte devtmpfs, consoles, PTY et `/dev/shm` ; il ne convient pas de forcer la lecture seule si systemd écrit, et `statx` doit informer `STATX_ATTR_MOUNT_ROOT` avec `st_dev`/`st_rdev` cohérents.

## 7. Vérification de la compatibilité et erreurs qui enseignent

La vérification combine des tests hôtes pour les structures et les parseurs, des tests en invité pour les appels système, une comparaison différentielle du même binaire sur Linux hôte et sur le noyau cible — sortie, `errno`, champs et effets — et des sous-ensembles de LTP (`syscalls/`, `fs/`, `mm/`, `sched/`). Ferrite utilise cette comparaison dans `compare.sh` ; Rux rapporte 1.139/1.869 cas LTP, 2.706 cas propres et 38 divergences enregistrées ; Moss emploie `usertest`. `strace` et les vrais logs indiquent quoi implémenter au lieu de deviner.

| Cas | Cause | Leçon |
|---|---|---|
| `poll`/`epoll`/deadlines | Completion dans le slot du thread appelant | Associer l'attente au leader du groupe (`resource_slot_for`) |
| `/proc/<pid>/status` | Masques `SigPnd`, `SigBlk` vides | Publier l'état réel ; systemd échouait au démarrage |
| `brk` shrink | Ne libérait pas totalement les frames libres | Corruption du heap dans PID 1 |
| `mremap` absent | Mesa et LLVM en dépendent | Le triage d'`ENOSYS` a guidé son implémentation |
| AF_UNIX | `SEQPACKET`, sockaddr sans NUL, `SCM_RIGHTS` superficiel, `SIOCOUTQ` avec `ENOTTY` | dbus-broker et systemd-coredump exigent le détail |
| Static-PIE et `ld.so` | `ET_DYN` sans `PT_INTERP` sans biais ni `auxv` complet | `ldconfig` et glibc dynamique en dépendent |
| Netlink ACK | `nlmsg_pid` et padding incorrects | iproute2 et NetworkManager échouent |

## 8. Comparaison entre approches

| Projet | ABI | Stratégie et userland | Leçon de compatibilité |
|---|---|---|---|
| Rux | Linux comme spécification (349 appels système) | Ubuntu 22.04 GNOME et 24.04 avec systemd | LTP en invité, divergences enregistrées |
| Ferrite | Linux x86_64 directe (glibc/musl) | Style Arch avec PKGBUILDs, labwc | Suite différentielle et self-host comme stress |
| Zinnia | POSIX + extensions Linux/BSD | Bootstrap propre type Void/XFCE | Modules ELF partagés et coût de la chaîne d'outils |
| justOS | Traduction Linux + Wine | Paquets Debian sur JustFS | Test de client Wayland stock |
| Scarlet | Multi-ABI sur objets communs | Bundles Debian/Android, `wayland-bridge` | Isoler la traduction en userspace |
| Asterinas | 240+ appels système Linux, sans modules Linux | AsterNixOS, OSDK | Framekernel ; Wayland encore ouvert |
| Ferrix | Sous-ensemble Linux + ABI native | Userland propre et binaires Debian | Personnalité Linux séparable pour mesurer son coût |
| Moss | Linux AArch64, 109 appels système | Arch/Alpine AArch64 | `async fn` dans les appels système bloquants |

## 9. Cas d'étude : Kavrion et X

Kavrion réimplémente l'ABI de userspace de Linux x86_64 et non le KABI ; il ne charge pas de modules `.ko`. L'identité vit dans `kernel-abi/src/identity.rs` : `SYSNAME=Linux`, `PRODUCT=Kavrion`, `PRODUCT_VERSION=0.1.0`, `RELEASE=0.1.0-kavrion` et `VERSION=#1 Kavrion 0.1.0`, consommés par `uname(2)`, `/proc/version` et `/proc/sys/kernel/{ostype,osrelease,version}`. La couche de distribution (`/etc/os-release`, `/etc/issue`, MOTD, login) affiche X + Kavrion ; la politique en vigueur retire « Linux » de la marque visible et le réserve à la compatibilité. Le taint `old-kernel` de systemd dû à la version `0.1.0` est accepté comme bénin et n'est pas masqué par une fausse version.

La distribution des appels s'organise dans `repos/kernel/src/syscall/` avec les sous-répertoires `fs/`, `fs_extra/`, `misc_extra/`, `net/`, `time/`, `xattr/` et `namespace/`, plus `numbers.rs` et `mount_api.rs`. Les structures ABI utilisent `#[repr(C)]` avec des tests de `size_of`/`offset_of` ; les pointeurs et longueurs utilisateur sont validés et copiés avec `copy_from_user`/`copy_to_user` ; ce qui n'est pas implémenté renvoie `-ENOSYS`, ou `EINVAL`/`ENOTTY` le cas échéant. Le triage des logs `kernel: enosys NNN` classe chaque cas entre implémenter, stub correct ou bénin ; les numéros historiques sont 25 (`mremap`), 81 (`fchdir`), 164, 221, 248, 251/252 (`ioprio_*`), 275 (`splice`), 303, 321, 326, 334, 437 (`openat2`), 463 et 467 (`open_tree_attr`), dont l'état actuel doit être confirmé dans `numbers.rs` et dans des logs récents.

| Niveau | État 2026-12 dans Kavrion |
|---|---|
| L0–L3 | Validés dans QEMU, y compris systemd 262 comme PID 1 |
| L4 | Partiel : Wayland logiciel avec Hyprland/Quickshell comme cas de test |
| L5–L6 | Hors du MVP |

Les tests sont des tests hôtes (structures, parseurs, permissions, appels système purs) et des tests en invité, avec des fixtures qui exécutent la même opération sur Linux hôte et sur Kavrion et comparent sortie et `errno`, plus `strace` lorsqu'il est disponible. Les smokes couvrent systemd 262 jusqu'à multi-user/login, NetworkManager, dbus-broker, udev, bac à sable, TPM/Secure Boot dans QEMU/OVMF et KMA. Chaque divergence est liée à un test et chaque `ENOSYS` est classé. Limites déclarées : sans KABI ni `.ko`, `ptrace` partiel, des cas comme 467 documentés comme bénins ou non implémentés, et une vaste suite différentielle avec sous-ensembles LTP et xfstests locaux reste en attente.

## Conclusions

La compatibilité Linux est un contrat observable et cumulatif : numéros, structures, flags, erreurs et effets doivent coïncider même si l'architecture interne diffère. La séparation entre ABI de userspace, KABI et identité de distribution permet d'exécuter des binaires existants sans falsifier la marque ni assumer le modèle interne de Linux. Les niveaux L0–L6, l'enregistrement des divergences et la vérification différentielle transforment la compatibilité en preuve mesurable ; les échecs de sémantique dans les signaux, `poll`, `brk`, `mremap` ou AF_UNIX montrent que l'interface étendue ne suffit pas si les détails ne sont pas respectés. Il reste à comparer de manière homogène les suites LTP, xfstests et différentielles.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [Modèles d'organisation et frontière de confiance — La frontière du noyau — II](../modelos-de-kernel-y-frontera-de-confianza/) · suivant : [Mémoire, processus et IPC — La frontière du noyau — IV](../memoria-procesos-e-ipc/).*
