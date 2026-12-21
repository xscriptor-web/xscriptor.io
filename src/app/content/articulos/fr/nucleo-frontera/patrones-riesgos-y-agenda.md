---
title: "Patrons, risques et agenda ouvert — La frontière du noyau — XII"
description: "Catalogue de patrons et d'antipatrons dans les noyaux à ABI Linux, risques et agenda de recherche, glossaire compact, licences, méthode de mise à jour et critères d'acceptation."
keywords: ["patrons de conception", "antipatrons", "noyaux en Rust", "ABI Linux", "unsafe", "framekernel", "IOMMU", "concurrence", "vérification formelle", "agenda de recherche", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 12
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Patrons et risques"]
image: "/images/blog/nucleo-frontera-12.webp"
---

# Patrons, risques et agenda ouvert — La frontière du noyau — XII

## Résumé

Cette partie clôt la série avec des patrons par domaine, des antipatrons et des alternatives, les risques des noyaux Rust à ABI Linux, l'agenda, le glossaire, les licences, la mise à jour et les critères de « prêt à l'emploi » ; Kavrion/X est un cas circonscrit.

## 1. Patrons par domaines de conception

Patrons distillés de Ferrix, Ferrite, Rux, Zinnia, Asterinas, Scarlet, justOS, vibeOS et Kavrion.

### 1.1 TCB et `unsafe`

- **Framekernel avec API solides (Asterinas, Kavrion).** `unsafe` dans un cadre minimal (OSTD ; `kernel-core`/`arch`) ; demander un pointeur brut trahit une API insuffisante.
- **Budget et barrière mécanique d'`unsafe` (Rux, OchraOS).** `forbid(unsafe_code)` hors liste auditée, barrière automatique et `SAFETY:` avec `INV-*` ; Rux : 1,16 %.
- **Couches vérifiées et accès restreint aux périphériques (Ferrix).** Rôle par fichier, allowlist MMIO et logique pure dans `src/lib/`.
- **Vérification formelle et modèles de concurrence (Rux, Ferrite, SaeOS).** Kani/CBMC pour `unsafe` et refcounts, Loom/SPIN pour la concurrence ; focus sur futex.

### 1.2 Objets et ABI

- **Handles avec droits (vibeOS, Ferrix, Scarlet).** Handle par processus ; `fork`/`exec` délèguent sans élever les privilèges ; `Job` tue les groupes. Kavrion : fds POSIX et droits KMA/DMA.
- **UAPI typée et répartition explicite (Ferrite, Scarlet, Rux).** Structs dans `uapi`, conversion unique d'`errno`, `#[repr(C)]` avec tests et frontière C.
- **Registre des divergences (Rux).** Chaque différence délibérée par rapport à Linux conserve motif, impact, tests et date.

### 1.3 Concurrence et ordonnancement

- **Invariants dans les types (Rux).** Clés de verrou dont l'imbrication invalide ne compile pas, timers typés et per-CPU uniquement avec `with(f)`.
- **Async dans le noyau (Moss).** Appels système bloquants en `async fn` ; `.await` empêche de retenir des spinlocks et `.interruptable()` traite les signaux.
- **Domaines d'ordonnancement (Ferrix).** Throughput (EEVDF), SoftRt (FIFO/RR) et HardRt (EDF+CBS avec admission) ; changement en quiescence.
- **Run queues par CPU face à file globale.** Rux : file globale de cinq classes ; Ferrite et vibeOS : run queues par CPU avec vol ; mesurer la latence.
- **Completions et ressources (Kavrion).** En attente par ressource logique (leader de groupe) ; changements dans `pending` exigent une régression de poll/epoll et des signaux.

### 1.4 Mémoire et VFS

- **VMO unifié (Ferrix, vibeOS).** Un objet pour l'anonyme, le page cache, `shm` et DMA ; `AddressSpace` mappe les VMAs sur des VMOs ; le pilote de bloc remplit ce VMO.
- **Path walk léger et dcache (Rux, Kavrion).** Rux : réclamations typées par CPU et dentry négative ; Kavrion : `dir_cache` LRU avec invalidation et inodes `Weak`.
- **Reclaim et writeback.** LRU global avec bypass des grosses lectures, watermark de pages sales, pins DMA/mmap et tmpfs avec writeback dans `msync`.
- **Tests de FS.** Hôte : parseurs et checksums ; invité : POSIX, xattrs/ACL, montages et overlay ; chaos : power-cut avec `e2fsck`/`btrfs check` ; Asterinas et Rux : xfstests.

### 1.5 Pilotes

- **Pilotes en userspace avec IOMMU (Ferrix, Redox, qunix).** Le noyau énumère les bus ; `devmgr` lance le pilote isolé avec anneaux partagés, IOMMU et redémarrage.
- **Modules avec ABI propre (Kavrion KMA, Zinnia).** ELF `ET_REL`, sans constructeurs ni TLS, métadonnées, signature, symboles versionnés ; Kavrion : crates et KMA.
- **Modèle de périphérique typé (Asterinas).** `Driver<B>`, `ClassDevice<C>` et `Attr<D>` relient bus, classe et attribut sysfs ; registre unique et sans downcasts.
- **Sécurité matérielle (Ferrite).** Blocklist PCI, écriture en bloc désactivée avant vérification du GPT, allowlist administrative et arrêt ordonné en panique.

### 1.6 Démarrage et distribution

- **Démarrage vérifiable et fallback (Ferrix, justOS, Kavrion).** Vérifier checksums ou signatures avant de changer `default`, conserver l'entrée précédente et tester le rollback ; justOS A/B ; Kavrion KBI.
- **Initramfs minimal et rootfs réel.** Monter la racine et exécuter init ; pilotes embarqués ou dans l'initrd ; monter les pseudo-filesystems ; `argv` avec NUL.
- **Distribution native avec paquets standard.** Kavrion (xpm, politique, xinstall, ISO en ligne), Ferrite (PKGBUILDs Arch), Ferrix (userland et Debian) ; réduit le portage.
- **Marque et compatibilité séparées.** `SYSNAME=Linux` peut être exigé pour glibc/systemd ; la marque visible est X + Kavrion, sans « Linux » dans login, MOTD ou GRUB.

### 1.7 Vérification et livraison

- **Preuve par affirmation et contrôles négatifs.** Test et log par fonction critique ; le contrôle négatif doit la faire échouer ; sans commande, environnement, timeout et log, ce n'est pas une preuve.
- **ABI différentielle (Ferrite, Lynux, OchraOS).** Même binaire sur Linux hôte et invité, en comparant sortie, `errno` et effets ; chaque divergence reste un cas.
- **Suite en invité avec LTP et xfstests.** Rux (2.706 cas ; LTP 1.139/1.869), Asterinas (xfstests de FS et overlay) ; Kavrion : smokes, sans suite différentielle.
- **Barrières de performance et soak.** Lignes de base et bandes (scheduler, FS, IRQ, IPC), soak de plusieurs heures avec plusieurs CPUs et zéro panique ; régressions >10 % bloquent la release.
- **Documentation opérationnelle et limites honnêtes.** README, technique, structure et état par dépôt, log par affirmation et « non terminé » visible.

## 2. Matrice récapitulative

| Domaine | Patrons et références | Leçon |
|---|---|---|
| TCB et `unsafe` | Framekernel, barrière, couches, modèles (Asterinas, Rux) | API et barrières |
| Objets et ABI | Handles, UAPI typée, divergences (Ferrix, Rux) | Contrat et traçabilité |
| Concurrence | Invariants, async, domaines, run queues (Rux, Moss) | Politique mesurée |
| Mémoire et VFS | VMO, path walk, dcache, reclaim (Ferrix, Kavrion) | Cohérence et invalidation |
| Pilotes | Userspace + IOMMU, modules, périphérique typé (Ferrix, Asterinas) | Isolation et cycle de vie |
| Démarrage et distribution | Fallback, initramfs minimal, paquets, marque (Kavrion, Ferrite) | Rollback et identité |
| Vérification et livraison | Preuve, contrôle négatif, ABI différentielle, LTP/xfstests (Ferrix, Rux) | Environnement et limites |

## 3. Antipatrons

### 3.1 Architecture

| Antipatron | Pourquoi il échoue ; alternative |
|---|---|
| TCB gonflé par commodité | Pilotes ou services en `unsafe` ; API sûre ou service à l'extérieur |
| Micronoyau sans budget d'IPC | Sans anneaux ni chemin rapide ; concevoir d'abord un IPC rapide |
| Monolithique sans frontières | `unsafe` et pointeurs globaux ; confiner avec des barrières |
| KABI Linux « pour plus tard » | `.ko`/DKMS exige LinuxKPI ; refuser ; ABI propre (KMA) |
| Noyau couplé au bureau | Code de Hyprland/wlroots ; interfaces génériques ; compositeur en userspace |

### 3.2 ABI et sémantique

| Antipatron | Pourquoi il échoue ; alternative |
|---|---|
| Faux succès ou `ENOSYS` silencieux | Trompe userspace et corrompt ; `-ENOSYS` classifié ou implémenter |
| Ignorer les flags | `O_CLOEXEC`, `O_NONBLOCK`, `SA_RESTART`, `CLONE_*`, `SO_*`, `RESOLVE_*`, `EPOLLET`/`EPOLLONESHOT` changent la sémantique ; implémenter et tester |
| Falsifier `uname` ou la version | Masque le taint de systemd ; documenter l'avertissement `old-kernel` |
| Confondre fd et objet | `dup`/`SCM_RIGHTS` partagent l'état ; partager l'objet, pas le copier |
| Ignorer l'`errno` exact | `EINTR`, `EAGAIN`, `ENOTTY`, `EEXIST`, `EINVAL` sont un contrat ; respecter et tester |
| Ne pas consigner les divergences | Réapparaissent comme bugs ; registre avec motif, impact, tests et date |

### 3.3 Mémoire et concurrence

| Antipatron | Pourquoi il échoue ; alternative |
|---|---|
| Paniques pour OOM (`unwrap`/`expect`) | Une défaillance fait tomber le système ; allocation faillible |
| Verrous en dormant ou dans `.await` | Deadlocks ; discipline sync/async |
| Ignorer l'invalidation du cache | Défaillances intermittentes ; invalider à chaque mutation |
| Gros objets sur la pile | Zinnia : ≥28 KiB, 128 KiB debug ; `Box`, arènes ou constructeurs sur place |
| UP déguisé en SMP | Manquent run queues, migration, IPIs et TLB shootdown ; SMP réel avec 4/8 CPU et soak |
| Faire confiance au DMA | Un pilote défectueux corrompt la mémoire ; IOMMU et descripteurs validés |

### 3.4 Processus d'ingénierie

| Antipatron | Pourquoi il échoue ; alternative |
|---|---|
| Tests infaillibles | Sans contrôle négatif, ils ne prouvent rien ; casser et voir échouer |
| « Vert » sans environnement | Non reproductible ; consigner release, KVM/TCG, CPUs, RAM, timeout et log |
| Optimiser sans mesurer | Le noyau <10 % du démarrage ; FS et systemd pèsent ; mesurer les phases avec le même matériel et rootfs |
| Copier sans licence | GPL-2.0-only, AGPL ou sans licence ; les idées oui ; le code seulement compatible |
| Faire confiance aux titres | Chiffres sans tests, releases ni logs ; preuve primaire et limites |
| Changer de langage par mode | Zinnia pour modules partagés et nightly ; Kavrion utilise une toolchain stable et KMA ; évaluer ses propres contraintes |
| Retrofit de namespaces/globales | Des tables globales sans plan coûtent des années après ; namespaces dès le début |

## 4. Risques et agenda ouvert

### 4.1 Risques généraux des noyaux Rust à ABI Linux

| Risque | Constat | Direction de travail |
|---|---|---|
| Matériel réel | Presque tout en QEMU/OVMF | Matrice Intel/AMD, NVMe, xHCI, NIC, ACPI |
| GPU accéléré | Dominent llvmpipe et virtio-gpu 2D | DRM atomique, GBM, dma-buf/PRIME ; sans GPU réel en MVP |
| IOMMU/DMA strict | IOMMU par BDF ; ring 3 de Ferrix exige VT-d/SMMUv3 | Domaines par périphérique, descripteurs validés, allowlist MMIO |
| SMP | Run queues, migration, IPIs, TLB shootdown, lockdep ; Ferrite 24 CPU | 4/8 CPU, latence de réveil, soak |
| Durabilité/LUKS | ext4 sans journal ; Ferrite JBD2 ; Ferrix btrfs avec replay | JBD2 ou récupération, power-cut, décider LUKS/btrfs |
| Conformité ABI | LTP/xfstests incomplets ; divergences non consignées | Suite différentielle, LTP/xfstests locaux, registre |
| Média live | Dépend d'un autre noyau (squashfs/ISO9660) | Formats propres ou rootfs alternatif dans l'initramfs |
| Chaîne d'approvisionnement | Sans clés, signature reproductible, Secure Boot ni SBOM | Politique de clés, builds reproductibles, SBOM |
| Vérification formelle | Prouver tout le noyau n'est pas viable | Kani/CBMC, Loom/SPIN, Miri, fuzzing, budget `unsafe` |
| Performance soutenue | Un démarrage rapide ne prouve pas la stabilité | Lignes de base, gardes de régression, soak |

### 4.2 Étude de cas : chantiers et risques de Kavrion et X

Instantané 2026-12-20 : Kavrion/X montre l'écart entre MVP et usage réel. Les E2E en ligne (`core`, `core` + `cowsay`) et le démarrage UEFI/GRUB de l'ISO sont vérifiés ; il manque `xinstall` interactif en VM réelle. Le noyau live d'Arch imprime « Linux version… » et `7.3.9-arch1-1` : dette de marque.

| Front | État | Prochaine étape |
|---|---|---|
| Installateur interactif | E2E automatiques ; flux manuel non finalisé | Reproduire, corriger et valider jusqu'au login |
| Marque sans « Linux » | L'ABI peut exiger `SYSNAME=Linux` ; chaînes héritées | Inventorier GRUB, console, `uname`, `os-release`, login |
| Validation full/bureau | Dernière `full` + Hyprland sur build antérieure | E2E sur ISO 2026-12-20 ou postérieure ; Wayland réel, démarrage graphique |
| Matériel physique | Presque tout en QEMU/OVMF | Matrice minimale Intel/AMD et périphériques |
| GPU/Wayland production | llvmpipe, virtio-gpu 2D ; sans render node/GBM/PRIME | DRM atomique, dma-buf/PRIME, syncobj |
| Persistance/récupération | ext4 sans journal ; sans LUKS/btrfs ; rollback testé | JBD2 ou récupération ; power-cut avec `e2fsck` |
| Concurrence/passage à l'échelle | Focus UP ; SMP en attente ; IOMMU par BDF | Run queues, migration, IPIs, TLB shootdown, domaines IOMMU |
| ABI/conformité | Sans suite différentielle ni LTP/xfstests local | Suite différentielle, LTP/xfstests, registre de `ENOSYS` |
| Chaîne de production | Sans clés, signature reproductible, Secure Boot ni SBOM | Politique de clés, release reproductible, SBOM |

Phases : immédiate (installateur, marque, E2E `full`, ISO avec hash) ; robustesse (suite ABI, power-cut, SMP/soak, IOMMU, TCB, barrières) ; plateforme (matériel, GPU, noyau live propre, signatures, self-hosting `rustc`/`cargo`/QEMU).

### 4.3 Questions de recherche ouvertes

- Noyau Linux hors du média live sans squashfs/ISO9660.
- DRM/KMS atomique, GBM et PRIME minimaux.
- TCB petit avec pilotes, KMA et namespaces.
- Ordonnanceur SMP équitable et à faible latence.
- Suite ABI locale : LTP, xfstests ou différentielles.
- Mesure équitable face à Linux, même rootfs.
- Garantie de données pour MVP et release.
- Marque X/Kavrion séparée des chaînes ABI.

### 4.4 Critères d'acceptation de « prêt à l'emploi »

1. Installation interactive complète et démarrage installé.
2. Marque visible X + Kavrion, sans « Linux »/« Arch ».
3. Réseau, Wayland logiciel et Arch/AUR opérationnels.
4. Rollback de noyau/KBI avec fallback.
5. Coupure d'énergie documentée et sans corruption.
6. Suite verte, reproductible, avec preuve et limites.
7. Matériel réel dans la matrice minimale convenue.
8. Release : clés, signatures, reproductibilité, SBOM.

## 5. Glossaire compact

| Terme | Définition |
|---|---|
| ABI | Contrat binaire : appels système, layouts, `errno`, flags. |
| dcache | Cache de dentries pour les chemins. |
| DRM/KMS/GEM | Graphismes, modes et buffers GPU. |
| dma-buf/PRIME | Buffers partagés entre périphériques. |
| EEVDF | Ordonnancement équitable par échéances virtuelles. |
| ENOSYS | Erreur d'appel système non implémenté. |
| framekernel | Monolithe avec cadre de TCB pour `unsafe`. |
| futex | Attente/réveil en mémoire partagée. |
| handle/droits | Référence opaque avec permissions par usage. |
| IOMMU/VT-d | Isolation du DMA des périphériques. |
| initramfs | FS initial qui monte la racine. |
| KABI | ABI interne de Linux pour `.ko`. |
| KBI | Image EFI de Kavrion avec initramfs. |
| KMA | Module ABI : `.kmod` signé et versionné. |
| LTP | Linux Test Project de conformité. |
| memfd | Fichier anonyme en mémoire avec scellés. |
| page cache | Cache de pages de fichiers. |
| run queue | File de tâches prêtes. |
| SMP | Plusieurs CPUs avec mémoire partagée. |
| TCB | Code dont la correction soutient la sécurité. |
| VFS | Couche commune de fichiers, inodes et montages. |
| VMO | Mémoire unifiée : anonyme, shm, page cache, DMA. |
| W^X | Page non inscriptible ni exécutable en même temps. |
| xfstests | Suite de référence de filesystems. |
| xpm/xpkg/xpm-aur | Gestionnaire, constructeur et helper AUR. |

## 6. Licences et conventions de réutilisation

Instantané 2026-12-18. Licences selon les métadonnées ; vérifier `LICENSE`, `NOTICE` et la compatibilité avec GPL-3.0-or-later/commercial de Kavrion. Ce n'est pas un avis juridique.

| Licence | Compatibilité pratique | Précautions |
|---|---|---|
| MIT/BSD/Apache-2.0 | Attribution et avis ; Apache ajoute les brevets | Conserver copyright et `NOTICE` |
| MPL-2.0 | Copyleft par fichier | Avis dans les fichiers modifiés |
| GPL-2.0-only | Incompatible avec GPL-3.0-only | Réimplémenter ; revue juridique |
| AGPL-3.0-only | Copyleft fort même en réseau | Idées seules sans revue juridique |
| Sans licence | Non réutilisable | Lecture seule ; idées, jamais le code |

Dépôts : Ferrix (https://github.com/ferrix-os/ferrix), Ferrite (https://github.com/lxe/ferrite), Rux (https://github.com/topkernel/Rux), Zinnia (https://github.com/zinnia-os/zinnia), Asterinas (https://github.com/asterinas/asterinas), Scarlet (https://github.com/petitstrawberry/Scarlet) et justOS (https://github.com/justapps-it/justOS). Chiffres externes auto-déclarés.

## 7. Comment mettre à jour le compendium

Sources A (code, documentation, mesures), B (dépôts publics), C (découverte) ; preuve E1 (log local) à E5 (rumeur). Une affirmation vérifiée exige une procédure reproductible, un environnement daté, un test qui échoue quand on casse la fonction et des limites écrites. Mettre à jour : détecter le changement, corriger le document thématique, actualiser les chiffres avec date et commande, refléter l'état dans les risques et questions, vérifier les liens et l'index et consigner les sources avec URL/date.

## 8. Conclusions

Le catalogue montre des convergences : le TCB petit se soutient par des API sûres et des barrières mécaniques ; l'ABI exige une preuve différentielle et un registre des divergences ; la concurrence s'améliore avec des invariants dans les types et une mesure sur des charges réelles ; mémoire et VFS dépendent de cohérence et d'invalidation ; et des pilotes isolés, un démarrage réversible et des barrières de performance sont des exigences de maturité. Les antipatrons concentrent la dette : TCB gonflé, faux succès, flags ignorés, paniques pour OOM et verrous retenus.

Dans Kavrion/X, les E2E ne remplacent pas l'installateur interactif, le noyau live introduit une marque étrangère, l'absence de journal limite la durabilité et la conformité ABI et la sécurité de release restent en attente. Aucun projet comparé ne réunit TCB petit, Wayland accéléré, paquets standard et validation reproductible. Limites : instantané daté, sans campagnes nouvelles et critères différents. Travail futur : matériel réel, GPU, IOMMU stricte, SMP, durabilité et reproductibilité avec des tests faillibles, comparaison avec Linux et limites publiées.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [État de l'art : noyaux Rust — La frontière du noyau — XI](../estado-del-arte-kernels-rust/).*

**Parties de la série**

1. [Conception de noyaux : cadre d'analyse et méthode — La frontière du noyau — I](../introduccion-y-metodo/) — Ce qu'est un noyau, quels problèmes il résout, avec quels critères il est évalué et comment on a enquêté ; portée et méthode de la série.
2. [Modèles d'organisation et frontière de confiance — La frontière du noyau — II](../modelos-de-kernel-y-frontera-de-confianza/) — Comparaison des modèles d'organisation, noyau de confiance, handles et droits, et compromis entre performance, isolation et vérifiabilité.
3. [ABI, appels système et compatibilité — La frontière du noyau — III](../abi-syscalls-y-compatibilidad/) — Ce qu'est l'ABI de userspace, comment le contrat Linux x86_64 est implémenté, niveaux L0–L6, ENOSYS honnête et vérification de compatibilité.
4. [Mémoire, processus et IPC — La frontière du noyau — IV](../memoria-procesos-e-ipc/) — Mémoire physique et virtuelle, page cache, processus et threads, signaux, ordonnancement, IPC et mécanismes d'isolation.
5. [Sécurité et isolation — La frontière du noyau — V](../seguridad-y-aislamiento/) — Modèle de menaces, TCB et unsafe, protections mémoire, contrôle d'accès, IOMMU et méthodes de vérification.
6. [Systèmes de fichiers et VFS — La frontière du noyau — VI](../filesystems-y-vfs/) — VFS, résolution de chemins et montages, ext4, tmpfs, overlay, cohérence, page cache, permissions et notifications.
7. [Réseau, pilotes et matériel — La frontière du noyau — VII](../red-drivers-y-hardware/) — Pile réseau et TCP/IP, DHCP et netlink, modèles de pilotes, modules KMA, IOMMU/DMA et tests matériels.
8. [Graphismes et session Wayland — La frontière du noyau — VIII](../graficos-y-wayland/) — DRM/KMS, GEM, evdev, Mesa llvmpipe, session Wayland, exigences de bureau et comparaison entre noyaux.
9. [Démarrage, empaquetage et cycle de vie — La frontière du noyau — IX](../arranque-empaquetado-e-instalacion/) — UEFI, initramfs, formats d'image, empaquetage, installateur, ISO en ligne, mise à jour et cycle de vie.
10. [Tailles, performance et validation — La frontière du noyau — X](../tamanos-rendimiento-y-validacion/) — Mesure des tailles, du démarrage et des performances ; pyramide de tests, ABI différentielle, fuzzing et reproductibilité.
11. [État de l'art : noyaux Rust — La frontière du noyau — XI](../estado-del-arte-kernels-rust/) — Ferrix, Ferrite, Rux, Zinnia, Asterinas, Scarlet, justOS et d'autres : comparaison, leçons et écarts pour exécuter des bureaux.
12. [Patrons, risques et agenda ouvert — La frontière du noyau — XII](../patrones-riesgos-y-agenda/) — Patrons et antipatrons, risques ouverts, agenda de recherche, glossaire, licences et conclusions.
