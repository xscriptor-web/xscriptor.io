---
title: "Modèles d'organisation et frontière de confiance — La frontière du noyau — II"
description: "Étude comparée des modèles de noyau — monolithique, micronoyau, framekernel, unikernel, hybride et userspace —, du noyau de confiance, des handles avec droits, du modèle d'objets et des compromis."
keywords: ["conception de noyaux", "framekernel", "micronoyau", "noyau de confiance", "budget d'unsafe", "handles et droits", "modèle d'objets", "ABI de userspace", "Kavrion", "Asterinas", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 2
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Conception de noyaux"]
image: "/images/blog/nucleo-frontera-2.webp"
---

# Modèles d'organisation et frontière de confiance — La frontière du noyau — II

## Résumé

Cette partie compare les modèles d'organisation — monolithique, micronoyau, framekernel, unikernel, hybride/multi-ABI et noyau en userspace — et la frontière de confiance que chacun fixe. On y détaille le framekernel et ses conditions, la séparation entre ABI de userspace et KABI, le TCB et le budget d'`unsafe`, les handles avec droits, le modèle d'objets et les compromis entre performance, isolation et vérifiabilité. Données externes : instantané 2026-12-18 ; Kavrion : relevé 2026-12-20.

## 1. Modèles d'organisation

Les modèles décrivent où résident les services et où repose le privilège ; ce ne sont pas des types purs, mais ils ordonnent les questions sur l'isolation, la performance et le TCB.

| Modèle | Organisation | Avantages | Coûts | Exemples |
|---|---|---|---|---|
| Monolithique | Services et pilotes avec espace et privilèges partagés | Appels directs, performance, démarrage simple | Grand TCB ; un pilote défectueux affecte tout | Linux, BSD, Ferrite, Rux |
| Micronoyau | Seuls IPC, ordonnancement et mémoire dans le noyau ; pilotes et FS en userspace | Isolation et redémarrage des services | Coût de l'IPC, changements de contexte, protocoles | seL4, Redox, QNX |
| Framekernel | Un espace d'adressage ; un cadre (TCB) encapsule l'`unsafe` ; services en Rust sûr | Performance proche du monolithique, petit TCB, API sûres | Discipline des API et dépendances ; risque de croissance du TCB | Asterinas, Kavrion |
| Unikernel | Noyau et application dans une image unique | Taille et surface minimales | N'exécute pas d'userspace général ni de bureaux | MirageOS, applications spécialisées |
| Hybride / multi-ABI | Noyau commun avec des personnalités pour plusieurs ABI | Réutilise des objets entre ABI | Traduction et tests multipliés | Scarlet, Windows NT, couches de compatibilité |
| Noyau en userspace | La couche de compatibilité s'exécute sur un autre noyau | Isolation et portabilité | Dépendance de l'hôte ; performance et matériel limités | gVisor, WSL1, FTL |

Dans la comparaison, Ferrite et Rux sont monolithiques en Rust ; Ferrix déplace les pilotes en ring 3 avec IOMMU ; Asterinas et Kavrion sont des framekernel ; Zinnia est modulaire avec des pilotes ELF ; Scarlet est multi-ABI avec des objets communs ; justOS est monolithique avec FS et GUI propres ; Redox est un micronoyau ; FTL sépare la couche Linux en userspace. La famille ne détermine pas à elle seule l'isolation ni la vérifiabilité.

## 2. Framekernel : cadre minimal et services sûrs

Le framekernel cherche l'équilibre entre monolithique et micronoyau : un espace d'adressage unique évite le coût de l'IPC sur les chemins chauds — appels système, défauts de page, réseau, VFS — et un cadre concentre les opérations intrinsèquement dangereuses qui forment le TCB : tables de pages, entrée et sortie CPU, changement de contexte, interruptions, MMIO, DMA, synchronisation de bas niveau et copie depuis et vers l'utilisateur. Les services (VFS, pilotes, réseau, ordonnancement) utilisent du Rust sûr au-dessus des API du cadre.

Il dépend de quatre conditions : la solidité (les API sûres ne doivent pas permettre de comportement indéfini depuis du code sûr), l'expressivité (elles doivent suffire aux pilotes et services réels sans sortir du cadre), le minimalisme (rien dans le TCB s'il peut vivre en dehors) et l'efficacité (sans copies ni indirections inutiles). Le risque principal est la croissance du TCB par commodité ou par fuite de types internes ; il est maîtrisé par des listes d'autorisation, `#![forbid(unsafe_code)]`, des contrats `// SAFETY:` et la vérification formelle. Si un service a besoin d'un pointeur brut ou d'`unsafe`, soit le cadre n'est pas expressif, soit le service est mal placé.

Asterinas est la référence publique : son cadre OSTD concentre l'`unsafe` et représente environ 14 % du code (article ATC'25 repris dans l'instantané), avec des services et pilotes en Rust sûr, plus de 240 appels système, quatre architectures, 250k+ lignes et les outils OSDK/ktest.

## 3. ABI de userspace, KABI et stratégies de compatibilité

L'ABI de userspace est le contrat permettant d'exécuter des binaires : numéros d'appel système, convention d'appel, structures, `errno`, flags, ioctls, `/proc`, `/sys`, netlink, ELF, signaux et futex. Le KABI interne de Linux — structures, symboles exportés et modules `.ko` — est instable et ne doit pas être émulé. Un noyau peut réimplémenter cette ABI sans code de Linux, et cela se vérifie en exécutant de vrais programmes : glibc, systemd, NetworkManager, Mesa et compositeurs.

| Stratégie | Mécanisme | Exemples | Risque |
|---|---|---|---|
| Réimplémentation directe des appels système | Interface Linux native sur des objets propres | Kavrion, Ferrite, Rux, Asterinas | Surface étendue ; sémantique nuancée |
| Traduction vers des objets natifs | Chaque appel système Linux est traduit vers des primitives propres | justOS, Scarlet | Double modèle mental ; flags et erreurs |
| Couche de personnalité | Module ABI séparé du noyau | Scarlet (`abi-*`) | Plus de tests par ABI ; limites entre couches |
| ABI comme spécification générée | Tables dérivées d'en-têtes ou de sources Linux et tests différentiels | rukernel (conception) | Dépendance de la source ; vérification incomplète |
| Libc propre et portages | Userland propre | Ferrix (`ferrousli`), Redox (`relibc`) | N'exécute pas les binaires existants sans travail supplémentaire |

La politique d'erreurs fait partie du contrat : `-ENOSYS` pour ce qui n'est pas implémenté, jamais un faux succès ; un stub correct a une sémantique suffisante et vérifiée, et une approximation dangereuse renvoie des valeurs plausibles sans comportement réel. Chaque divergence délibérée par rapport à Linux est enregistrée avec sa raison, son impact, les tests affectés et sa date. On ne falsifie ni `uname` ni la version pour calmer les vérifications de userspace ; si l'une exige une version, l'exception est documentée. Charger des `.ko` ou DKMS via un LinuxKPI est l'antipatron du KABI « pour plus tard ». Le multi-ABI n'implique pas le KABI : Scarlet partage des objets entre ABI native, Linux partiel, Android et xv6 avec des couches de personnalité.

## 4. Noyau de confiance et budget d'unsafe

Le TCB doit inclure uniquement l'indispensable à la sécurité : tables de pages et TLB ; changement de contexte et entrée et sortie des interruptions ; synchronisation de bas niveau (spinlocks, atomiques, barrières) ; MMIO et DMA ; copie depuis et vers l'utilisateur avec validation ; chargement de modules et vérification de signatures ; démarrage précoce et passage à `init`. VFS, réseau, pilotes de protocole, politique d'ordonnancement, appels système et sécurité de haut niveau peuvent et doivent rester en dehors. Le framekernel rend ce partage opérationnel.

Le budget d'`unsafe` se démontre par des mécanismes : `#![forbid(unsafe_code)]` hors d'une liste auditée, verrous machine qui échouent si `unsafe` apparaît ailleurs, mesure des lignes `unsafe` sur le total et contrats `// SAFETY:`. La discipline culturelle a besoin de verrous mécaniques pour ne pas s'éroder. Rux déclare 4.427 lignes `unsafe` de 382.803 (1,16 %), dans 21 fichiers audités, 412 fichiers avec `#![forbid(unsafe_code)]`, 164 tests Kani, des modèles Loom/SPIN, Miri nocturne et 38 divergences enregistrées. Ferrix attribue des anneaux et des rôles aux fichiers, interdit `#[path]` et `#[cfg(target_arch)]` hors de `arch/`, limite le MMIO par allowlist et déplace la logique pure vers `src/lib/` pour fuzz, Miri et Loom. Ferrite combine neuf suites (ABI différentielle, audio, réseau, ext4/JBD2, USB, CUDA, lockdep SMP, parseurs, Loom/Kani) dans ~60k lignes de noyau `#![no_std]` x86_64, chargeur UEFI et vDSO. Asterinas situe ~14 % du code dans OSTD ; vibeOS maintient 739 KiB de noyau et 10,8 MiB d'image sans crates de tiers.

La vérification formelle est priorisée là où un échec est catastrophique et difficile à reproduire : futex, mutex avec héritage de priorité, tables de pages, minuteurs et allocateurs, pas le noyau entier. La preuve couvre aussi le comportement observable : ABI différentielle, suites en invité, contrôles négatifs et soak. Zinnia avertit que moins d'`unsafe` n'équivaut pas à la sécurité : synchronisation, scheduler, mémoire virtuelle et DMA restent délicats ; son passage à C23 (2026-10-21) a en outre documenté la friction de Cargo et rustc avec des modules partagés et des cibles personnalisées.

## 5. Handles, droits et modèle d'objets

Le modèle d'objets de type handle avec droits remplace les pointeurs globaux par des références bornées et vérifiables. Chaque objet est référencé par un handle validé dans une table par processus ; chaque opération vérifie les droits à l'usage ; `fork` et `exec` définissent ce qui est partagé et ce qui est fermé ; les droits se délèguent, ils ne s'élèvent pas.

| Objet | Contenu | Droits typiques |
|---|---|---|
| `Process` | Espace d'adressage, handles, identifiants | `SIGNAL`, `WAIT`, `VM`, `SPAWN` |
| `Thread` | Contexte, pile, TLS | `SIGNAL`, `JOIN` |
| `VmObject` | Pages, flags de mappage | `READ`, `WRITE`, `EXEC`, `MAP` |
| `Channel` | File de messages et handles | `SEND`, `RECV`, `CLOSE` |
| `File` | Inode, offset, flags | `READ`, `WRITE`, `SEEK`, `IOCTL` |
| `Socket` | Protocole, files | `CONNECT`, `BIND`, `SEND`, `RECV` |
| `Device` | Bus, ressources, IRQ | `MMIO`, `DMA`, `IRQ` |
| `Secret` | Clé ou magasin | `USE`, `ROTATE` |

Ferrix définit neuf objets natifs (`Vmo`, `AddressSpace`, `Channel`, `Port`, `Interrupt`, `IoMapping`, `Task`, `Process`, `Job`) pour des pilotes en ring 3 : `devmgr` lance le pilote dans un processus avec `IoMapping` par BAR, `Interrupt` liée à `Port`, `Vmo` pour le DMA avec domaine IOMMU et `Channel` vers le noyau ; le chemin de données utilise des anneaux de descripteurs dans un `Vmo` partagé et une porte de cloche, et un `Job` permet de tuer et redémarrer un pilote bloqué. L'IOMMU n'est pas optionnel dans ce modèle. Scarlet utilise des handles avec droits et des objets communs entre personnalités ; vibeOS, des handles avec droits et un compositeur propre ; Ferrite et Rux, des descripteurs POSIX ; Zinnia, des fds POSIX avec des modules ELF ; justOS, des fds propres.

À la frontière ABI, Ferrite, Scarlet et Rux typent l'UAPI : des structures avec des types forts au lieu de `usize` magiques, `#[repr(C)]` avec des tests de taille, d'offset et d'alignement, une conversion unique d'`errno` interne vers `-errno`, et une frontière C propre pour des modules sans types Rust, `Result`, traits ni allocateurs internes. Répartir les numéros et les layouts à travers le code produit des divergences silencieuses avec glibc ou systemd.

## 6. Compromis entre performance, isolation et vérifiabilité

Chaque modèle attribue des coûts distincts. Le monolithique obtient de la performance par des appels directs et un démarrage simple, avec un grand TCB et un effet d'un pilote défectueux sur tout le noyau. Le micronoyau gagne en isolation et en redémarrage des services en échange de l'IPC, de changements de contexte et de protocoles ; sans budget d'IPC, la performance se dégrade. Le framekernel cherche une performance proche du monolithique avec un TCB circonscrit, sous réserve de la solidité et de l'expressivité du cadre et de la non-croissance du TCB. L'unikernel réduit la surface au prix de ne pas exécuter d'userspace général. L'hybride multi-ABI réutilise des objets et isole des personnalités, mais multiplie la traduction et les tests. Le noyau en userspace offre isolation et portabilité, avec une dépendance à l'hôte et des limites de performance et de matériel ; FTL, WSL1 et Trames ne sont pas des noyaux bare-metal.

Les pilotes concentrent le compromis. Ferrite et Rux les intègrent au noyau ; Ferrix les isole en ring 3 avec IOMMU et exige ABI, cycle de vie et politiques de redémarrage ; Asterinas utilise un modèle de périphérique typé (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`) ; Zinnia charge des modules ELF partagés et paie cette flexibilité en outils et en stacks de grande taille. La vérification est une autre dimension : Rux combine monolithique et vérification formelle, et un petit TCB ne dispense pas de tests sémantiques d'ABI, de concurrence ni de performance.

## 7. Cas d'étude : Kavrion et X

Kavrion, avec la distribution X, adopte un framekernel adapté (relevé 2026-12-20). Il situe le TCB dans `kernel-core` et `arch/x86_64` : MMU et pagination, IRQ, DMA, contexte, synchronisation de bas niveau, MMIO, primitives CPU, timers, chargeur KMA et copies utilisateur (`user_space`). C'est le seul endroit avec de l'`unsafe`, avec des blocs `// SAFETY:` et des API sûres autour. Appels système, processus, VFS et systèmes de fichiers, réseau, pilotes, DRM, ordonnancement et sécurité utilisent du Rust sûr ; `libs/*` (`ext4-ro`, `free-list-alloc`) sont des bibliothèques pures avec des tests hôtes ; KMA est une ABI de modules propre.

Les règles strictes visent à empêcher l'érosion du cadre : Rust 2024, chaîne d'outils figée à 1.100.0, `no_std` + `alloc`, zéro crate externe dans le noyau sauf le stub UEFI avec `uefi = "=0.42.0"` vendorisé, interdiction de `unwrap()`, `expect()` et des macros `todo!()`/`unimplemented!()` hors des tests, erreurs typées (`Result`, `NotSupported`), limites de 600 lignes par fichier (souple) et 800 (dure), et `unsafe` uniquement dans le TCB avec une dette circonscrite dans loader, copies et init de `kernel/src`. La logique d'un compositeur particulier (Hyprland, wlroots) est interdite dans le noyau ou dans l'image de base.

Le workspace compte 14 membres et un DAG vérifié avec `cargo metadata` : seul `kernel` compose des services ; `kernel-abi` et `kernel-boot` ne dépendent de rien ; `kernel-core` dépend des deux ; `kernel-fs`, `kernel-net` et `kernel-drivers` de abi et core ; `kernel-gfx` et `kernel-libs` ne dépendent de rien ; `kernel-user` de abi ; aucune bibliothèque ne dépend du noyau ni du matériel.

Le modèle d'objets distingue huit types avec droits (`Process`, `Thread`, `VmObject`, `Channel`, `File`, `Socket`, `Device`, `Secret`), mais l'ABI Linux utilise des descripteurs POSIX et des tables par processus ; la conception guide KMA, la mémoire partagée et une éventuelle isolation des pilotes. Frontières : copies utilisateur avec `EFAULT` et défauts récupérables ; IOMMU/VT-d par BDF et validation de descripteurs, avec une isolation DMA stricte en évolution ; parseurs bornés ; ACPI et sommes de contrôle ; KMA avec signature Ed25519, version et symboles limités. Limites : pilotes dans le noyau avec KMA, ring 3 à long terme, focus historique UP et SMP en évolution, et uniquement des namespaces de montage et UTS (le reste, `EINVAL` ou `ENOSYS`).

Kavrion combine un TCB séparé, une ABI Linux étendue et un smoke Wayland générique ; Asterinas a un DRM et un modèle de périphérique plus matures mais Wayland ouvert (issue #4070 ; dma-buf/PRIME PR #4518). Rux et Ferrite ont des budgets et des suites plus développés ; Ferrix isole les pilotes en ring 3 et Zinnia exécute Wayland et X11 sur du matériel réel.

## Conclusions

Le modèle fixe où se concentre le privilège et avec lui le TCB et le coût de communication. Le framekernel équilibre un espace d'adressage, un cadre avec `unsafe` circonscrit et des services sûrs, conditionné à la solidité et à l'expressivité de ses API, au minimalisme et à des verrous contre la croissance du TCB. L'ABI de userspace et le KABI sont des problèmes distincts ; la compatibilité Linux et le multi-ABI n'exigent pas de charger des modules de Linux. Les handles avec droits, l'UAPI typée et l'enregistrement des divergences réduisent des classes d'erreurs, mais ne remplacent pas la vérification de la sémantique, de la concurrence et de la performance. La preuve comparée montre qu'aucun modèle n'élimine les défaillances à lui seul ; les décisions se valident par des mesures.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [Conception de noyaux : cadre d'analyse et méthode — La frontière du noyau — I](../introduccion-y-metodo/) · suivant : [ABI, appels système et compatibilité — La frontière du noyau — III](../abi-syscalls-y-compatibilidad/).*
